//! QEMU-backed isolated desktop transport.
//!
//! The guest is a separate virtual machine. All pointer events are sent over
//! QMP stdio and all frames are captured from the guest framebuffer. This
//! module deliberately has no Win32 SendInput, host-window, clipboard, shared
//! folder, or host-desktop fallback path.
use std::{
    collections::HashMap,
    fs,
    io::{BufRead, BufReader, Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde_json::{json, Value};

const MAX_FRAME_BYTES: usize = 64 * 1024 * 1024;
const MAX_FRAME_PIXELS: u64 = 16_000_000;
const QMP_LINE_LIMIT: usize = 1024 * 1024;

#[derive(Debug, Clone)]
pub(crate) struct QemuDesktopConfig {
    pub executable: PathBuf,
    pub disk_image: PathBuf,
    pub installation_iso: Option<PathBuf>,
    pub virtio_driver_iso: Option<PathBuf>,
    pub firmware: Option<PathBuf>,
    pub memory_mib: u32,
    pub cpu_count: u8,
    /// Persist guest disk writes only when the user explicitly opts in.
    pub persist_disk: bool,
}

impl QemuDesktopConfig {
    pub(crate) fn validate(&self) -> Result<(), String> {
        if !self.executable.is_file() {
            return Err("The configured QEMU executable does not exist.".into());
        }
        if !self.disk_image.is_file() {
            return Err("The configured isolated VM disk image does not exist.".into());
        }
        let accelerator_check = Command::new(&self.executable)
            .arg("-accel")
            .arg("help")
            .output()
            .map_err(|error| format!("Could not query QEMU accelerator support: {error}"))?;
        let accelerator_output = format!(
            "{}{}",
            String::from_utf8_lossy(&accelerator_check.stdout),
            String::from_utf8_lossy(&accelerator_check.stderr)
        );
        if !accelerator_check.status.success()
            || !accelerator_output.to_ascii_lowercase().contains("whpx")
        {
            return Err(
                "This QEMU build does not advertise the WHPX accelerator required for an isolated Windows guest."
                    .into(),
            );
        }
        if self
            .disk_image
            .extension()
            .and_then(|value| value.to_str())
            .is_none_or(|extension| !extension.eq_ignore_ascii_case("qcow2"))
        {
            return Err("The isolated VM disk must be a QCOW2 image.".into());
        }
        if self
            .installation_iso
            .as_ref()
            .is_some_and(|path| !path.is_file())
        {
            return Err("The configured guest installation ISO does not exist.".into());
        }
        if self
            .installation_iso
            .as_ref()
            .is_some_and(|path| path.to_string_lossy().contains(','))
        {
            return Err("The guest installation ISO path cannot contain a comma.".into());
        }
        if self
            .virtio_driver_iso
            .as_ref()
            .is_some_and(|path| !path.is_file())
        {
            return Err("The configured VirtIO driver ISO does not exist.".into());
        }
        if self
            .virtio_driver_iso
            .as_ref()
            .is_some_and(|path| path.to_string_lossy().contains(','))
        {
            return Err("The VirtIO driver ISO path cannot contain a comma.".into());
        }
        if self.firmware.as_ref().is_some_and(|path| !path.is_file()) {
            return Err("The configured UEFI firmware image does not exist.".into());
        }
        if self.memory_mib < 2048 || self.memory_mib > 16384 {
            return Err("Isolated VM memory must be between 2048 and 16384 MiB.".into());
        }
        if !(2..=16).contains(&self.cpu_count) {
            return Err("Isolated VM CPU count must be between 2 and 16.".into());
        }
        if self.disk_image.to_string_lossy().contains(',') {
            return Err("The VM disk path cannot contain a comma.".into());
        }
        Ok(())
    }
}

#[derive(Debug, Clone)]
pub(crate) struct GuestFrame {
    pub width: u32,
    pub height: u32,
    pub png: Vec<u8>,
}

struct GuestAgentChannel {
    listener: TcpListener,
    stream: Option<TcpStream>,
}

fn parse_guest_agent_frame(bytes: &[u8]) -> Result<Option<Value>, String> {
    let value: Value = serde_json::from_slice(bytes)
        .map_err(|error| format!("Guest agent returned invalid JSON: {error}"))?;
    if value.get("QGA").is_some() {
        return Ok(None);
    }
    Ok(Some(value))
}

impl GuestAgentChannel {
    fn read_response(stream: &mut TcpStream, max_bytes: usize) -> Result<Value, String> {
        // QEMU Guest Agent may emit a connection greeting before its first
        // command response. Ignore the greeting, but bound all consumed frames.
        for _ in 0..=2 {
            let mut response = Vec::with_capacity(512);
            let mut byte = [0_u8; 1];
            loop {
                match stream.read(&mut byte) {
                    Ok(0) => return Err("Guest-agent channel closed before replying.".into()),
                    Ok(_) if byte[0] == b'\n' => break,
                    Ok(_) if response.len() < max_bytes => response.push(byte[0]),
                    Ok(_) => return Err("Guest agent returned an oversized response.".into()),
                    Err(error) => return Err(format!("Guest-agent response read failed: {error}")),
                }
            }
            if let Some(value) = parse_guest_agent_frame(&response)? {
                return Ok(value);
            }
        }
        Err("Guest agent sent too many connection greetings without a command response.".into())
    }

    fn request(stream: &mut TcpStream, command: &str, arguments: Value) -> Result<Value, String> {
        stream
            .set_read_timeout(Some(Duration::from_millis(1500)))
            .and_then(|_| stream.set_write_timeout(Some(Duration::from_millis(1500))))
            .map_err(|error| format!("Could not configure guest-agent request timeout: {error}"))?;
        let request = json!({ "execute": command, "arguments": arguments });
        serde_json::to_writer(&mut *stream, &request)
            .map_err(|error| format!("Could not encode guest-agent request: {error}"))?;
        stream
            .write_all(b"\n")
            .and_then(|_| stream.flush())
            .map_err(|error| format!("Could not send guest-agent request: {error}"))?;
        let value = Self::read_response(stream, 64 * 1024)
            .map_err(|error| format!("Guest-agent request failed: {error}"))?;
        if let Some(error) = value.get("error") {
            return Err(format!("Guest agent rejected {command}: {error}"));
        }
        Ok(value)
    }

    fn bind() -> Result<Self, String> {
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|error| {
            format!("Could not reserve the isolated guest-agent loopback channel: {error}")
        })?;
        listener
            .set_nonblocking(true)
            .map_err(|error| format!("Could not configure the guest-agent listener: {error}"))?;
        Ok(Self {
            listener,
            stream: None,
        })
    }

    fn port(&self) -> Result<u16, String> {
        self.listener
            .local_addr()
            .map(|address| address.port())
            .map_err(|error| format!("Could not read the guest-agent channel port: {error}"))
    }

    fn ping(stream: &mut TcpStream) -> Result<Value, (String, bool)> {
        stream
            .set_read_timeout(Some(Duration::from_millis(400)))
            .and_then(|_| stream.set_write_timeout(Some(Duration::from_millis(400))))
            .and_then(|_| stream.write_all(b"{\"execute\":\"guest-ping\"}\n"))
            .and_then(|_| stream.flush())
            .map_err(|error| (format!("Guest-agent ping transport failed: {error}"), false))?;
        Self::read_response(stream, 4096).map_err(|error| {
            let timed_out = error.contains("timed out") || error.contains("WouldBlock");
            (
                if timed_out {
                    format!("Guest agent has not answered yet: {error}")
                } else {
                    error
                },
                timed_out,
            )
        })
    }

    fn read_file(&mut self, guest_path: &str) -> Result<(String, usize), String> {
        const TRANSFER_ROOT: &str = "C:\\Users\\Public\\Documents\\Xyloraq-";
        let file_name = guest_path.strip_prefix(TRANSFER_ROOT).ok_or_else(|| {
            "Guest-to-host transfer is restricted to Xyloraq files in Public Documents.".to_string()
        })?;
        if file_name.is_empty()
            || file_name.len() > 220
            || !file_name
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-'))
        {
            return Err(
                "The guest transfer path is invalid or outside the managed transfer namespace."
                    .into(),
            );
        }
        let stream = self.stream.as_mut().ok_or_else(|| {
            "Windows guest agent is not connected; install and start QEMU Guest Agent first."
                .to_string()
        })?;
        let opened = Self::request(
            stream,
            "guest-file-open",
            json!({ "path": guest_path, "mode": "rb" }),
        )?;
        let handle = opened
            .get("return")
            .and_then(Value::as_u64)
            .ok_or_else(|| "Guest agent did not return a valid file handle.".to_string())?;
        let read_result = (|| {
            let mut bytes = Vec::new();
            loop {
                let response = Self::request(
                    stream,
                    "guest-file-read",
                    json!({
                        "handle": handle,
                        "count": 48 * 1024
                    }),
                )?;
                let result = response
                    .get("return")
                    .ok_or_else(|| "Guest agent returned no file-read result.".to_string())?;
                let encoded = result.get("buf-b64").and_then(Value::as_str).unwrap_or("");
                if !encoded.is_empty() {
                    use base64::Engine as _;
                    let chunk = base64::engine::general_purpose::STANDARD
                        .decode(encoded)
                        .map_err(|error| {
                            format!("Guest file data contained invalid Base64: {error}")
                        })?;
                    if bytes.len().saturating_add(chunk.len()) > 2 * 1024 * 1024 {
                        return Err("Guest-to-host transfer is limited to 2 MiB.".into());
                    }
                    bytes.extend_from_slice(&chunk);
                }
                if result.get("eof").and_then(Value::as_bool) == Some(true) {
                    break;
                }
                if encoded.is_empty() {
                    return Err("Guest file read returned no data before end-of-file.".into());
                }
            }
            if bytes.is_empty() {
                return Err("The selected guest transfer file is empty.".into());
            }
            use base64::Engine as _;
            Ok((
                base64::engine::general_purpose::STANDARD.encode(&bytes),
                bytes.len(),
            ))
        })();
        let close_result = Self::request(stream, "guest-file-close", json!({ "handle": handle }));
        read_result.and_then(|result| close_result.map(|_| result))
    }

    fn write_file(&mut self, file_name: &str, content: &[u8]) -> Result<String, String> {
        if content.is_empty() || content.len() > 2 * 1024 * 1024 {
            return Err("Guest file transfer accepts files from 1 byte to 2 MiB.".into());
        }
        if file_name.is_empty() || file_name.len() > 120 {
            return Err("Guest transfer file name must contain 1–120 characters.".into());
        }
        let safe_name: String = file_name
            .chars()
            .map(|character| {
                if character.is_ascii_alphanumeric() || matches!(character, '.' | '_' | '-') {
                    character
                } else {
                    '_'
                }
            })
            .collect();
        let safe_name = safe_name.trim_matches(|character| character == '_' || character == '.');
        if safe_name.is_empty() || safe_name == "." || safe_name == ".." {
            return Err("Guest transfer file name is not valid.".into());
        }
        let guest_path = format!(
            "C:\\Users\\Public\\Documents\\Xyloraq-{}-{}",
            uuid::Uuid::new_v4(),
            safe_name
        );
        let stream = self.stream.as_mut().ok_or_else(|| {
            "Windows guest agent is not connected; install and start QEMU Guest Agent first."
                .to_string()
        })?;
        let opened = Self::request(
            stream,
            "guest-file-open",
            json!({ "path": guest_path, "mode": "wb" }),
        )?;
        let handle = opened
            .get("return")
            .and_then(Value::as_u64)
            .ok_or_else(|| "Guest agent did not return a valid file handle.".to_string())?;
        let write_result = (|| {
            for chunk in content.chunks(48 * 1024) {
                use base64::Engine as _;
                let encoded = base64::engine::general_purpose::STANDARD.encode(chunk);
                let response = Self::request(
                    stream,
                    "guest-file-write",
                    json!({
                        "handle": handle,
                        "buf-b64": encoded
                    }),
                )?;
                let written = response
                    .get("return")
                    .and_then(|value| value.get("count"))
                    .and_then(Value::as_u64)
                    .unwrap_or(0);
                if written != chunk.len() as u64 {
                    return Err("Guest agent wrote fewer bytes than requested; the transferred file may be incomplete.".into());
                }
            }
            Self::request(stream, "guest-file-flush", json!({ "handle": handle }))?;
            Ok(())
        })();
        let close_result = Self::request(stream, "guest-file-close", json!({ "handle": handle }));
        write_result.and_then(|_| close_result.map(|_| guest_path))
    }

    fn probe(&mut self) -> Value {
        if self.stream.is_none() {
            match self.listener.accept() {
                Ok((stream, peer)) if peer.ip().is_loopback() => {
                    let _ = stream.set_nodelay(true);
                    self.stream = Some(stream);
                }
                Ok((_stream, _peer)) => {
                    return json!({
                        "guestOsReady": false,
                        "guestAgentConnected": false,
                        "guestAgentStatus": "rejected-peer",
                        "message": "Guest-agent channel rejected a non-loopback peer."
                    });
                }
                Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                    return json!({
                        "guestOsReady": false,
                        "guestAgentConnected": false,
                        "guestAgentStatus": "waiting-for-agent",
                        "message": "Install and start QEMU Guest Agent inside the Windows VM to confirm guest OS readiness."
                    });
                }
                Err(error) => {
                    return json!({
                        "guestOsReady": false,
                        "guestAgentConnected": false,
                        "guestAgentStatus": "connection-error",
                        "message": format!("Could not accept the guest-agent connection: {error}")
                    });
                }
            }
        }

        let response = match self.stream.as_mut() {
            Some(stream) => Self::ping(stream),
            None => {
                return json!({ "guestOsReady": false, "guestAgentConnected": false, "guestAgentStatus": "disconnected" })
            }
        };
        match response {
            Ok(value) if value.get("return").is_some() => json!({
                "guestOsReady": true,
                "guestAgentConnected": true,
                "guestAgentStatus": "ready",
                "message": "QEMU Guest Agent answered guest-ping. The guest OS is responsive."
            }),
            Ok(value) => json!({
                "guestOsReady": false,
                "guestAgentConnected": true,
                "guestAgentStatus": "agent-error",
                "message": format!("Guest agent rejected its readiness ping: {}", value.get("error").unwrap_or(&Value::Null))
            }),
            Err((error, keep_connection)) => {
                if !keep_connection {
                    self.stream = None;
                }
                json!({
                    "guestOsReady": false,
                    "guestAgentConnected": keep_connection,
                    "guestAgentStatus": if keep_connection { "waiting-for-agent" } else { "no-response" },
                    "message": error
                })
            }
        }
    }
}

struct QmpSession {
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    next_id: u64,
    frame_path: PathBuf,
    guest_agent: GuestAgentChannel,
}

impl QmpSession {
    fn launch(config: &QemuDesktopConfig) -> Result<Self, String> {
        config.validate()?;
        let frame_path = std::env::temp_dir().join(format!(
            "xyloraq-guest-frame-{}-{}.ppm",
            std::process::id(),
            uuid::Uuid::new_v4()
        ));

        let drive = format!(
            "if=none,id=guestdisk,file={},format=qcow2",
            config.disk_image.to_string_lossy()
        );
        let guest_agent = GuestAgentChannel::bind()?;
        let guest_agent_port = guest_agent.port()?;
        let mut command = Command::new(&config.executable);
        command
            .arg("-machine")
            .arg("q35,accel=whpx")
            .arg("-cpu")
            .arg("max")
            .arg("-device")
            .arg("qemu-xhci,id=xhci")
            .arg("-device")
            .arg("usb-tablet,bus=xhci.0")
            .arg("-device")
            .arg("ich9-ahci,id=sata")
            .arg("-smp")
            .arg(config.cpu_count.to_string())
            .arg("-m")
            .arg(config.memory_mib.to_string())
            .arg("-drive")
            .arg(drive)
            .arg("-device")
            .arg("ide-hd,drive=guestdisk,bus=sata.0")
            .arg("-nic")
            .arg("none")
            .arg("-vga")
            .arg("std")
            .arg("-display")
            .arg("none")
            .arg("-name")
            .arg("Xyloraq-Isolated-Desktop")
            .arg("-monitor")
            .arg("none")
            .arg("-qmp")
            .arg("stdio")
            .arg("-chardev")
            .arg(format!("socket,id=xyloraq-qga,host=127.0.0.1,port={guest_agent_port},server=off,wait=off,reconnect=2"))
            .arg("-device")
            .arg("virtio-serial-pci,id=xyloraq-serial")
            .arg("-device")
            .arg("virtserialport,chardev=xyloraq-qga,name=org.qemu.guest_agent.0,bus=xyloraq-serial.0");
        if !config.persist_disk {
            command.arg("-snapshot");
        }
        if let Some(iso) = &config.installation_iso {
            command
                .arg("-drive")
                .arg(format!(
                    "if=none,id=installiso,file={},media=cdrom,readonly=on",
                    iso.to_string_lossy()
                ))
                .arg("-device")
                .arg("ide-cd,drive=installiso,bus=sata.1")
                .arg("-boot")
                .arg("order=dc");
        }
        if let Some(virtio_iso) = &config.virtio_driver_iso {
            command
                .arg("-drive")
                .arg(format!(
                    "if=none,id=virtioiso,file={},media=cdrom,readonly=on",
                    virtio_iso.to_string_lossy()
                ))
                .arg("-device")
                .arg("ide-cd,drive=virtioiso,bus=sata.2");
        }
        if let Some(firmware) = &config.firmware {
            command.arg("-bios").arg(firmware);
        }
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| format!("Could not start the isolated QEMU VM: {error}"))?;

        let input = match child.stdin.take() {
            Some(input) => input,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("QEMU did not expose its QMP input stream.".into());
            }
        };
        let output = match child.stdout.take() {
            Some(output) => output,
            None => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("QEMU did not expose its QMP output stream.".into());
            }
        };
        let mut session = Self {
            child,
            input,
            output: BufReader::new(output),
            next_id: 1,
            frame_path,
            guest_agent,
        };

        let handshake = (|| {
            let greeting = session.read_qmp_message()?;
            if greeting.get("QMP").is_none() {
                return Err("QEMU returned an invalid QMP greeting.".into());
            }
            session.execute("qmp_capabilities", json!({}))?;
            Ok(())
        })();
        if let Err(error) = handshake {
            let _ = session.child.kill();
            let _ = session.child.wait();
            return Err(error);
        }
        Ok(session)
    }

    fn read_qmp_message(&mut self) -> Result<Value, String> {
        let mut line = String::new();
        let bytes = (&mut self.output)
            .take(QMP_LINE_LIMIT as u64)
            .read_line(&mut line)
            .map_err(|error| format!("Could not read QEMU monitor response: {error}"))?;
        if bytes == 0 {
            return Err("The isolated QEMU monitor closed its output stream.".into());
        }
        if bytes >= QMP_LINE_LIMIT {
            return Err("QEMU returned an oversized monitor response.".into());
        }
        serde_json::from_str(&line)
            .map_err(|error| format!("QEMU returned invalid monitor JSON: {error}"))
    }

    fn execute(&mut self, command: &str, arguments: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id = self.next_id.saturating_add(1);
        let request = json!({ "execute": command, "arguments": arguments, "id": id });
        serde_json::to_writer(&mut self.input, &request)
            .map_err(|error| format!("Could not encode QEMU monitor command: {error}"))?;
        self.input
            .write_all(b"\n")
            .and_then(|_| self.input.flush())
            .map_err(|error| format!("Could not send QEMU monitor command: {error}"))?;

        loop {
            let response = self.read_qmp_message()?;
            if response.get("id").and_then(Value::as_u64) != Some(id) {
                // QMP events may be interleaved with command responses.
                if response.get("event").is_some() {
                    continue;
                }
                return Err("QEMU monitor response did not match the active command.".into());
            }
            if let Some(error) = response.get("error") {
                return Err(format!("QEMU monitor rejected {command}: {error}"));
            }
            return Ok(response.get("return").cloned().unwrap_or(Value::Null));
        }
    }

    fn capture_frame(&mut self) -> Result<GuestFrame, String> {
        let path = self.frame_path.to_string_lossy().to_string();
        self.execute("screendump", json!({ "filename": path, "format": "ppm" }))?;
        let metadata = fs::metadata(&self.frame_path)
            .map_err(|error| format!("QEMU did not create a guest screen frame: {error}"))?;
        if metadata.len() == 0 || metadata.len() as usize > MAX_FRAME_BYTES {
            let _ = fs::remove_file(&self.frame_path);
            return Err("The guest screen frame is empty or exceeds the size limit.".into());
        }
        let bytes = fs::read(&self.frame_path)
            .map_err(|error| format!("Could not read the isolated guest frame: {error}"))?;
        let _ = fs::remove_file(&self.frame_path);
        let (width, height, rgb) = parse_ppm(&bytes)?;
        let png = encode_png(width, height, rgb)?;
        Ok(GuestFrame { width, height, png })
    }

    fn click(
        &mut self,
        x: u32,
        y: u32,
        button: &str,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        if !matches!(button, "left" | "right" | "middle") {
            return Err("Only left, right and middle guest mouse buttons are supported.".into());
        }
        // Refresh guest geometry immediately before dispatch; coordinates are
        // never interpreted in host screen space.
        let frame = self.capture_frame()?;
        ensure_observed_geometry(&frame, expected_width, expected_height)?;
        if x >= frame.width || y >= frame.height {
            return Err("The requested point is outside the isolated guest display.".into());
        }
        let abs_x =
            ((u64::from(x) * 32767) / u64::from(frame.width.saturating_sub(1).max(1))) as i32;
        let abs_y =
            ((u64::from(y) * 32767) / u64::from(frame.height.saturating_sub(1).max(1))) as i32;
        self.dispatch_input_events(vec![
            json!({ "type": "abs", "data": { "axis": "x", "value": abs_x } }),
            json!({ "type": "abs", "data": { "axis": "y", "value": abs_y } }),
            json!({ "type": "btn", "data": { "down": true, "button": button } }),
            json!({ "type": "btn", "data": { "down": false, "button": button } }),
        ])
    }

    fn scroll(
        &mut self,
        x: u32,
        y: u32,
        delta_x: i32,
        delta_y: i32,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        if !(-10..=10).contains(&delta_x)
            || !(-10..=10).contains(&delta_y)
            || (delta_x == 0 && delta_y == 0)
        {
            return Err("Guest scroll must be between 1 and 10 wheel steps on either axis.".into());
        }
        let frame = self.capture_frame()?;
        ensure_observed_geometry(&frame, expected_width, expected_height)?;
        if x >= frame.width || y >= frame.height {
            return Err("The requested scroll point is outside the isolated guest display.".into());
        }
        let abs_x =
            ((u64::from(x) * 32767) / u64::from(frame.width.saturating_sub(1).max(1))) as i32;
        let abs_y =
            ((u64::from(y) * 32767) / u64::from(frame.height.saturating_sub(1).max(1))) as i32;
        let mut events = vec![
            json!({ "type": "abs", "data": { "axis": "x", "value": abs_x } }),
            json!({ "type": "abs", "data": { "axis": "y", "value": abs_y } }),
        ];
        for (button, steps) in [
            (
                if delta_y < 0 {
                    "wheel-up"
                } else {
                    "wheel-down"
                },
                delta_y.unsigned_abs(),
            ),
            (
                if delta_x < 0 {
                    "wheel-left"
                } else {
                    "wheel-right"
                },
                delta_x.unsigned_abs(),
            ),
        ] {
            for _ in 0..steps {
                events.push(json!({ "type": "btn", "data": { "down": true, "button": button } }));
                events.push(json!({ "type": "btn", "data": { "down": false, "button": button } }));
            }
        }
        self.dispatch_input_events(events)
    }

    fn type_text(&mut self, value: &str) -> Result<(), String> {
        let mut events = Vec::with_capacity(value.len().saturating_mul(8));
        for character in value.chars() {
            if let Some((qcode, shifted)) = ascii_qcode(character) {
                if shifted {
                    events.push(key_event("shift", true));
                }
                events.push(key_event(qcode, true));
                events.push(key_event(qcode, false));
                if shifted {
                    events.push(key_event("shift", false));
                }
                continue;
            }

            // Windows supports Unicode hexadecimal input when the guest has
            // EnableHexNumpad=1 under HKCU\\Control Panel\\Input Method.
            // This stays entirely inside the VM's virtual keyboard path.
            let codepoint = character as u32;
            if codepoint > 0xFFFF || (0xD800..=0xDFFF).contains(&codepoint) {
                return Err(format!(
                    "Guest Unicode input currently supports BMP characters only; U+{codepoint:04X} was not sent."
                ));
            }
            events.push(key_event("alt", true));
            events.push(key_event("kp_add", true));
            events.push(key_event("kp_add", false));
            for digit in format!("{codepoint:04X}").chars() {
                let qcode = match digit {
                    '0'..='9' => format!("kp_{digit}"),
                    'A'..='F' => digit.to_ascii_lowercase().to_string(),
                    _ => return Err("Could not encode guest Unicode input.".into()),
                };
                events.push(key_event(&qcode, true));
                events.push(key_event(&qcode, false));
            }
            events.push(key_event("alt", false));
        }
        self.send_key_events(events)
    }

    fn click_and_type(
        &mut self,
        x: u32,
        y: u32,
        value: &str,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        self.click(x, y, "left", expected_width, expected_height)?;
        self.type_text(value)
    }

    fn click_and_press_key(
        &mut self,
        x: u32,
        y: u32,
        key: &str,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        self.click(x, y, "left", expected_width, expected_height)?;
        self.press_key(key)
    }

    fn press_key(&mut self, key: &str) -> Result<(), String> {
        let parts = key.split('+').collect::<Vec<_>>();
        if parts.is_empty() || parts.len() > 3 {
            return Err("Unsupported guest key chord.".into());
        }
        let mut modifiers = Vec::new();
        let mut target = None;
        for part in parts {
            match part {
                "ctrl" | "alt" | "shift" | "meta" if target.is_none() => {
                    let qcode = match part {
                        "ctrl" => "ctrl",
                        "alt" => "alt",
                        "shift" => "shift",
                        _ => "meta",
                    };
                    if modifiers.contains(&qcode) {
                        return Err("Duplicate modifier in guest key chord.".into());
                    }
                    modifiers.push(qcode);
                }
                _ if target.is_none() => {
                    target = Some(match part {
                        "enter" => "ret",
                        "tab" => "tab",
                        "escape" => "esc",
                        "backspace" => "backspace",
                        "delete" => "delete",
                        "up" => "up",
                        "down" => "down",
                        "left" => "left",
                        "right" => "right",
                        "home" => "home",
                        "end" => "end",
                        "pageup" => "page_up",
                        "pagedown" => "page_down",
                        "space" => "spc",
                        "f4" => "f4",
                        "a" => "a",
                        "b" => "b",
                        "c" => "c",
                        "d" => "d",
                        "e" => "e",
                        "f" => "f",
                        "g" => "g",
                        "h" => "h",
                        "i" => "i",
                        "j" => "j",
                        "k" => "k",
                        "l" => "l",
                        "m" => "m",
                        "n" => "n",
                        "o" => "o",
                        "p" => "p",
                        "q" => "q",
                        "r" => "r",
                        "s" => "s",
                        "t" => "t",
                        "u" => "u",
                        "v" => "v",
                        "w" => "w",
                        "x" => "x",
                        "y" => "y",
                        "z" => "z",
                        _ => return Err("Unsupported guest key or chord target.".into()),
                    })
                }
                _ => return Err("Invalid guest key chord.".into()),
            }
        }
        let target =
            target.ok_or_else(|| "Guest key chord is missing its target key.".to_string())?;
        let mut events = Vec::with_capacity((modifiers.len() + 1) * 2);
        for modifier in &modifiers {
            events.push(key_event(modifier, true));
        }
        events.push(key_event(target, true));
        events.push(key_event(target, false));
        for modifier in modifiers.iter().rev() {
            events.push(key_event(modifier, false));
        }
        self.send_key_events(events)
    }

    fn send_key_events(&mut self, events: Vec<Value>) -> Result<(), String> {
        if events.is_empty() || events.len() > 8000 {
            return Err("Guest keyboard event batch is empty or exceeds its safety limit.".into());
        }
        self.dispatch_input_events(events)
    }

    fn dispatch_input_events(&mut self, events: Vec<Value>) -> Result<(), String> {
        self.execute("input-send-event", json!({ "events": events }))
            .map(|_| ())
            .map_err(|error| format!("Guest input may be uncertain after QMP dispatch; do not retry automatically. {error}"))
    }

    fn ensure_guest_running(&mut self) -> Result<(), String> {
        let status = self.query_status()?;
        if status != "running" {
            return Err("The isolated guest is paused or not running. Resume it and capture a fresh screen before sending input.".into());
        }
        Ok(())
    }

    fn guest_agent_status(&mut self) -> Value {
        self.guest_agent.probe()
    }

    fn query_status(&mut self) -> Result<String, String> {
        let response = self.execute("query-status", json!({}))?;
        response
            .get("status")
            .and_then(Value::as_str)
            .map(str::to_string)
            .ok_or_else(|| "QEMU did not report its virtual machine run state.".to_string())
    }

    fn pause(&mut self) -> Result<(), String> {
        self.execute("stop", json!({})).map(|_| ())
    }

    fn resume(&mut self) -> Result<(), String> {
        self.execute("cont", json!({})).map(|_| ())
    }

    fn reset(&mut self) -> Result<(), String> {
        self.execute("system_reset", json!({})).map(|_| ())
    }

    fn shutdown(&mut self) {
        if self.child.try_wait().ok().flatten().is_some() {
            let _ = fs::remove_file(&self.frame_path);
            return;
        }
        let _ = self.execute("quit", json!({}));
        let deadline = std::time::Instant::now() + Duration::from_secs(2);
        loop {
            match self.child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) if std::time::Instant::now() < deadline => {
                    std::thread::sleep(Duration::from_millis(50));
                }
                _ => {
                    let _ = self.child.kill();
                    let _ = self.child.wait();
                    break;
                }
            }
        }
        let _ = fs::remove_file(&self.frame_path);
    }
}

impl Drop for QmpSession {
    fn drop(&mut self) {
        self.shutdown();
    }
}

/// Application-owned lifecycle for the isolated QEMU guest.
#[derive(Default)]
pub(crate) struct QemuDesktopState {
    desktop: Mutex<Option<Arc<QemuDesktop>>>,
    observations: Mutex<HashMap<String, GuestObservation>>,
    disk_maintenance: Mutex<bool>,
}

struct DiskMaintenanceGuard<'a> {
    state: &'a QemuDesktopState,
}

impl Drop for DiskMaintenanceGuard<'_> {
    fn drop(&mut self) {
        if let Ok(mut active) = self.state.disk_maintenance.lock() {
            *active = false;
        }
    }
}

fn begin_exclusive_vm_operation(
    state: &QemuDesktopState,
) -> Result<DiskMaintenanceGuard<'_>, String> {
    let mut active = state
        .disk_maintenance
        .lock()
        .map_err(|_| "The isolated VM operation lock is unavailable.".to_string())?;
    if *active {
        return Err(
            "Another isolated VM start or disk recovery operation is already in progress.".into(),
        );
    }
    *active = true;
    drop(active);
    let current = match state.desktop.lock() {
        Ok(current) => current,
        Err(_) => {
            if let Ok(mut active) = state.disk_maintenance.lock() {
                *active = false;
            }
            return Err("The isolated desktop registry is unavailable.".into());
        }
    };
    if current.as_ref().is_some_and(|desktop| desktop.is_running()) {
        if let Ok(mut active) = state.disk_maintenance.lock() {
            *active = false;
        }
        return Err(
            "Stop the isolated VM before starting another VM operation or accessing its disk."
                .into(),
        );
    }
    drop(current);
    Ok(DiskMaintenanceGuard { state })
}

struct GuestObservation {
    task_id: String,
    desktop_id: String,
    captured_at: i64,
    width: u32,
    height: u32,
    expires_at: Instant,
}

impl QemuDesktopState {
    pub(crate) fn issue_observation(
        &self,
        task_id: &str,
        captured_at: i64,
        desktop_id: &str,
        width: u32,
        height: u32,
    ) -> Result<String, String> {
        if task_id.trim().is_empty() || task_id.len() > 128 || width == 0 || height == 0 {
            return Err("The isolated guest observation metadata is invalid.".into());
        }
        let current_desktop_id = self
            .desktop
            .lock()
            .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
            .as_ref()
            .filter(|desktop| desktop.is_running())
            .map(|desktop| desktop.id.clone())
            .ok_or_else(|| {
                "The isolated guest stopped before its observation could be authorized.".to_string()
            })?;
        if current_desktop_id != desktop_id {
            return Err(
                "The isolated VM changed while the guest frame was being analyzed. Capture it again."
                    .into(),
            );
        }
        let id = uuid::Uuid::new_v4().to_string();
        let mut observations = self
            .observations
            .lock()
            .map_err(|_| "The isolated guest observation registry is unavailable.".to_string())?;
        observations.retain(|_, item| item.expires_at > Instant::now());
        if observations.len() >= 64 {
            return Err(
                "Too many unexpired guest observations are pending; capture a fresh frame after previous actions finish."
                    .into(),
            );
        }
        observations.insert(
            id.clone(),
            GuestObservation {
                task_id: task_id.to_string(),
                desktop_id: desktop_id.to_string(),
                captured_at,
                width,
                height,
                expires_at: Instant::now() + Duration::from_secs(60),
            },
        );
        Ok(id)
    }

    fn consume_observation(
        &self,
        task_id: &str,
        observation_id: &str,
        captured_at: i64,
        x: u32,
        y: u32,
    ) -> Result<(Arc<QemuDesktop>, u32, u32), String> {
        // Always acquire the desktop lock before the observation lock. VM start,
        // stop and observation issuance follow the same lock order.
        let desktop = self
            .desktop
            .lock()
            .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
            .as_ref()
            .filter(|desktop| desktop.is_running())
            .cloned()
            .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
        let mut observations = self
            .observations
            .lock()
            .map_err(|_| "The isolated guest observation registry is unavailable.".to_string())?;
        let item = observations
            .get(observation_id)
            .ok_or_else(|| {
                "The guest observation is missing, expired or already used. Capture the guest screen again."
                    .to_string()
            })?;
        if item.task_id != task_id
            || item.desktop_id != desktop.id
            || item.captured_at != captured_at
            || item.expires_at <= Instant::now()
        {
            observations.remove(observation_id);
            return Err(
                "The guest observation does not belong to this task or VM, or is stale. Capture the guest screen again."
                    .into(),
            );
        }
        if x >= item.width || y >= item.height {
            return Err(
                "The requested point is outside the observed isolated guest display.".into(),
            );
        }
        let item = observations
            .remove(observation_id)
            .ok_or_else(|| "The guest observation was already consumed.".to_string())?;
        Ok((desktop, item.width, item.height))
    }

    pub(crate) async fn click_for_task(
        &self,
        task_id: &str,
        observation_id: &str,
        captured_at: i64,
        x: u32,
        y: u32,
        button: String,
    ) -> Result<(), String> {
        if !matches!(button.as_str(), "left" | "right" | "middle") {
            return Err("Only left, right and middle guest mouse buttons are supported.".into());
        }
        let (desktop, width, height) =
            self.consume_observation(task_id, observation_id, captured_at, x, y)?;
        tauri::async_runtime::spawn_blocking(move || desktop.click(x, y, &button, width, height))
            .await
            .map_err(|error| format!("Isolated guest input worker failed: {error}"))?
    }

    pub(crate) async fn scroll_for_task(
        &self,
        task_id: &str,
        observation_id: &str,
        captured_at: i64,
        x: u32,
        y: u32,
        delta_x: i32,
        delta_y: i32,
    ) -> Result<(), String> {
        if !(-10..=10).contains(&delta_x)
            || !(-10..=10).contains(&delta_y)
            || (delta_x == 0 && delta_y == 0)
        {
            return Err("Guest scroll must be between 1 and 10 wheel steps on either axis.".into());
        }
        let (desktop, width, height) =
            self.consume_observation(task_id, observation_id, captured_at, x, y)?;
        tauri::async_runtime::spawn_blocking(move || {
            desktop.scroll(x, y, delta_x, delta_y, width, height)
        })
        .await
        .map_err(|error| format!("Isolated guest scroll worker failed: {error}"))?
    }

    pub(crate) async fn type_text_for_task(
        &self,
        task_id: &str,
        observation_id: &str,
        captured_at: i64,
        x: u32,
        y: u32,
        value: String,
    ) -> Result<(), String> {
        if value.is_empty() || value.len() > 2000 || !value.chars().all(is_supported_guest_text) {
            return Err(
                "Guest text must contain 1–2000 supported characters. BMP Unicode requires EnableHexNumpad=1 in the Windows guest; supplementary-plane characters are not supported yet. Unsupported text was not sent."
                    .into(),
            );
        }
        let (desktop, width, height) =
            self.consume_observation(task_id, observation_id, captured_at, x, y)?;
        tauri::async_runtime::spawn_blocking(move || {
            desktop.click_and_type(x, y, &value, width, height)
        })
        .await
        .map_err(|error| format!("Isolated guest keyboard worker failed: {error}"))?
    }

    pub(crate) async fn press_key_for_task(
        &self,
        task_id: &str,
        observation_id: &str,
        captured_at: i64,
        x: u32,
        y: u32,
        key: String,
    ) -> Result<(), String> {
        let allowed = [
            "enter",
            "tab",
            "escape",
            "backspace",
            "delete",
            "up",
            "down",
            "left",
            "right",
            "home",
            "end",
            "pageup",
            "pagedown",
            "space",
            "ctrl+a",
            "ctrl+c",
            "ctrl+v",
            "ctrl+x",
            "ctrl+z",
            "ctrl+y",
            "ctrl+s",
            "ctrl+shift+s",
            "ctrl+tab",
            "ctrl+w",
            "ctrl+l",
            "ctrl+enter",
            "ctrl+backspace",
            "alt+f4",
            "shift+tab",
        ];
        if !allowed.contains(&key.as_str()) {
            return Err("Unsupported guest key or key chord.".into());
        }
        let (desktop, width, height) =
            self.consume_observation(task_id, observation_id, captured_at, x, y)?;
        tauri::async_runtime::spawn_blocking(move || {
            desktop.click_and_press_key(x, y, &key, width, height)
        })
        .await
        .map_err(|error| format!("Isolated guest keyboard worker failed: {error}"))?
    }

    pub(crate) fn is_running(&self) -> bool {
        self.desktop
            .lock()
            .ok()
            .and_then(|desktop| desktop.as_ref().map(|active| active.is_running()))
            .unwrap_or(false)
    }

    pub(crate) async fn capture_for_vision(
        &self,
    ) -> Result<(crate::computer::DesktopObservation, String), String> {
        let desktop = self
            .desktop
            .lock()
            .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
            .as_ref()
            .filter(|desktop| desktop.is_running())
            .cloned()
            .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
        let desktop_id = desktop.id.clone();
        let frame = tauri::async_runtime::spawn_blocking(move || {
            desktop.ensure_guest_ready()?;
            desktop.capture()
        })
        .await
        .map_err(|error| format!("Isolated frame capture worker failed: {error}"))??;
        let captured_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis()
            .min(i64::MAX as u128) as i64;
        use base64::Engine as _;
        let encoded = base64::engine::general_purpose::STANDARD.encode(frame.png);
        Ok((
            crate::computer::DesktopObservation {
                captured_at,
                screen: crate::computer::ScreenCapture {
                    data_url: format!("data:image/png;base64,{encoded}"),
                    width: frame.width,
                    height: frame.height,
                    origin_x: 0,
                    origin_y: 0,
                    captured_at,
                    format: "png",
                    monitors: Vec::new(),
                },
                ui_tree: crate::computer::UiTreeSnapshot {
                    captured_at,
                    item_count: 0,
                    truncated: false,
                    items: Vec::new(),
                },
            },
            desktop_id,
        ))
    }

    pub(crate) fn shutdown_for_exit(&self) {
        let active = self
            .desktop
            .lock()
            .ok()
            .and_then(|mut desktop| desktop.take());
        if let Ok(mut observations) = self.observations.lock() {
            observations.clear();
        }
        if let Some(active) = active {
            // App shutdown must not block the Tauri exit hook on QEMU process teardown.
            let _ = std::thread::Builder::new()
                .name("xyloraq-qemu-shutdown".into())
                .spawn(move || active.shutdown());
        }
    }
}

#[tauri::command]
pub(crate) async fn computer_vm_create_disk(
    executable_path: String,
    disk_image_path: String,
    size_gib: u16,
) -> Result<serde_json::Value, String> {
    if !(32..=512).contains(&size_gib) {
        return Err("New guest disk size must be between 32 and 512 GiB.".into());
    }
    let executable = PathBuf::from(executable_path)
        .canonicalize()
        .map_err(|error| format!("Could not resolve QEMU executable: {error}"))?;
    if !executable.is_file() {
        return Err("QEMU executable path must point to a file.".into());
    }
    let requested_image = PathBuf::from(disk_image_path);
    if !requested_image.is_absolute() {
        return Err("New QCOW2 disk destination must be an absolute path.".into());
    }
    if requested_image
        .extension()
        .and_then(|value| value.to_str())
        .is_none_or(|value| !value.eq_ignore_ascii_case("qcow2"))
    {
        return Err("New isolated disk must use the .qcow2 extension.".into());
    }
    if requested_image.to_string_lossy().contains(',')
        || std::fs::symlink_metadata(&requested_image).is_ok()
    {
        return Err("Disk path contains an unsupported comma or already exists; existing images are never overwritten.".into());
    }
    let parent = requested_image
        .parent()
        .ok_or_else(|| "Disk path must include a parent directory.".to_string())?
        .canonicalize()
        .map_err(|error| format!("Could not resolve disk destination directory: {error}"))?;
    let file_name = requested_image
        .file_name()
        .ok_or_else(|| "Disk path must include a file name.".to_string())?;
    let image = parent.join(file_name);
    if std::fs::symlink_metadata(&image).is_ok() {
        return Err("A file already exists at the canonical disk destination; existing images are never overwritten.".into());
    }
    let tool = executable
        .parent()
        .ok_or_else(|| "Could not locate the QEMU tools directory.".to_string())?
        .join(if cfg!(windows) {
            "qemu-img.exe"
        } else {
            "qemu-img"
        });
    if !tool.is_file() {
        return Err("qemu-img was not found beside the configured QEMU executable.".into());
    }
    let display_path = image.to_string_lossy().into_owned();
    let cleanup_image = image.clone();
    let output = tauri::async_runtime::spawn_blocking(move || {
        Command::new(tool)
            .arg("create")
            .arg("-f")
            .arg("qcow2")
            .arg(&image)
            .arg(format!("{size_gib}G"))
            .output()
            .map_err(|error| format!("Could not start qemu-img: {error}"))
    })
    .await
    .map_err(|error| format!("Disk creation worker failed: {error}"))??;
    if !output.status.success() {
        let _ = fs::remove_file(&cleanup_image);
        return Err(format!(
            "qemu-img could not create the guest disk: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(json!({ "path": display_path, "sizeGiB": size_gib, "format": "qcow2" }))
}

fn resolve_qemu_image_tools(
    executable_path: &str,
    disk_image_path: &str,
) -> Result<(PathBuf, PathBuf), String> {
    if executable_path.trim().is_empty() || executable_path.len() > 4096 {
        return Err("QEMU executable path is empty or too long.".into());
    }
    let executable = PathBuf::from(executable_path)
        .canonicalize()
        .map_err(|error| format!("Could not resolve QEMU executable: {error}"))?;
    if !executable.is_file() {
        return Err("QEMU executable path must point to a file.".into());
    }
    let supplied_image = PathBuf::from(disk_image_path);
    let image_metadata = fs::symlink_metadata(&supplied_image)
        .map_err(|error| format!("Could not inspect guest disk image: {error}"))?;
    if image_metadata.file_type().is_symlink() {
        return Err("Guest disk recovery refuses symbolic-link disk images.".into());
    }
    let image = supplied_image
        .canonicalize()
        .map_err(|error| format!("Could not resolve guest disk image: {error}"))?;
    if !image.is_file()
        || image
            .extension()
            .and_then(|value| value.to_str())
            .is_none_or(|value| !value.eq_ignore_ascii_case("qcow2"))
    {
        return Err("Recovery operations require an existing QCOW2 guest disk file.".into());
    }
    let qemu_img = executable
        .parent()
        .ok_or_else(|| "Could not locate the QEMU tools directory.".to_string())?
        .join(if cfg!(windows) {
            "qemu-img.exe"
        } else {
            "qemu-img"
        });
    if !qemu_img.is_file() {
        return Err("qemu-img was not found beside the configured QEMU executable.".into());
    }
    Ok((qemu_img, image))
}

fn ensure_guest_vm_stopped(state: &QemuDesktopState) -> Result<DiskMaintenanceGuard<'_>, String> {
    begin_exclusive_vm_operation(state)
}

#[tauri::command]
pub(crate) async fn computer_vm_check_disk(
    state: tauri::State<'_, QemuDesktopState>,
    executable_path: String,
    disk_image_path: String,
) -> Result<serde_json::Value, String> {
    let _maintenance = ensure_guest_vm_stopped(&state)?;
    let (qemu_img, image) = resolve_qemu_image_tools(&executable_path, &disk_image_path)?;
    let display_path = image.to_string_lossy().into_owned();
    let output = tauri::async_runtime::spawn_blocking(move || {
        Command::new(qemu_img)
            .arg("check")
            .arg("-f")
            .arg("qcow2")
            .arg(&image)
            .output()
            .map_err(|error| format!("Could not start qemu-img check: {error}"))
    })
    .await
    .map_err(|error| format!("Guest disk check worker failed: {error}"))??;
    let mut report = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr);
    if !stderr.is_empty() {
        if !report.is_empty() && !report.ends_with('\n') {
            report.push('\n');
        }
        report.push_str(&stderr);
    }
    if report.len() > 64 * 1024 {
        let mut end = 64 * 1024;
        while !report.is_char_boundary(end) {
            end -= 1;
        }
        report.truncate(end);
    }
    Ok(json!({
        "path": display_path,
        "consistent": output.status.success(),
        "exitCode": output.status.code(),
        "report": report,
        "repairAttempted": false
    }))
}

#[tauri::command]
pub(crate) async fn computer_vm_backup_disk(
    state: tauri::State<'_, QemuDesktopState>,
    executable_path: String,
    disk_image_path: String,
    backup_path: String,
) -> Result<serde_json::Value, String> {
    let _maintenance = ensure_guest_vm_stopped(&state)?;
    let (_qemu_img, image) = resolve_qemu_image_tools(&executable_path, &disk_image_path)?;
    if backup_path.trim().is_empty() || backup_path.len() > 4096 {
        return Err("Guest disk backup destination is empty or too long.".into());
    }
    let requested = PathBuf::from(&backup_path);
    if !requested.is_absolute()
        || requested
            .extension()
            .and_then(|value| value.to_str())
            .is_none_or(|value| !value.eq_ignore_ascii_case("qcow2"))
    {
        return Err("Guest disk backup destination must be an absolute .qcow2 path.".into());
    }
    if std::fs::symlink_metadata(&requested).is_ok() {
        return Err(
            "Guest disk backup destination already exists; backups are never overwritten.".into(),
        );
    }
    let parent = requested
        .parent()
        .ok_or_else(|| "Backup destination must include a parent directory.".to_string())?
        .canonicalize()
        .map_err(|error| format!("Could not resolve backup destination directory: {error}"))?;
    let destination = parent.join(
        requested
            .file_name()
            .ok_or_else(|| "Backup destination must include a file name.".to_string())?,
    );
    if destination == image || std::fs::symlink_metadata(&destination).is_ok() {
        return Err("Backup destination is the source image or already exists.".into());
    }
    let source = image.clone();
    let copied = destination.clone();
    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let mut input = fs::File::open(&source)
            .map_err(|error| format!("Could not open guest disk for backup: {error}"))?;
        let expected_bytes = input
            .metadata()
            .map_err(|error| format!("Could not inspect source guest disk size: {error}"))?
            .len();
        let mut output = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&copied)
            .map_err(|error| {
                format!("Could not create guest disk backup without overwriting: {error}")
            })?;
        match std::io::copy(&mut input, &mut output) {
            Ok(bytes) if bytes == expected_bytes => {
                if let Err(error) = output.sync_all() {
                    drop(output);
                    let _ = fs::remove_file(&copied);
                    return Err(format!(
                        "Could not flush guest disk backup; the partial file was removed: {error}"
                    ));
                }
                Ok(bytes)
            }
            Ok(_) => {
                drop(output);
                let _ = fs::remove_file(&copied);
                Err("Guest disk size changed during backup; the partial file was removed.".into())
            }
            Err(error) => {
                drop(output);
                let _ = fs::remove_file(&copied);
                Err(format!(
                    "Guest disk backup failed and the partial file was removed: {error}"
                ))
            }
        }
    })
    .await
    .map_err(|error| format!("Guest disk backup worker failed: {error}"))??;
    Ok(json!({ "path": destination.to_string_lossy(), "bytes": bytes, "copyCompleted": true }))
}

#[tauri::command]
pub(crate) async fn computer_vm_start(
    state: tauri::State<'_, QemuDesktopState>,
    executable_path: String,
    disk_image_path: String,
    firmware_path: Option<String>,
    installation_iso_path: Option<String>,
    virtio_driver_iso_path: Option<String>,
    memory_mib: u32,
    cpu_count: u8,
    persist_disk: bool,
) -> Result<serde_json::Value, String> {
    let config = QemuDesktopConfig {
        executable: PathBuf::from(executable_path),
        disk_image: PathBuf::from(disk_image_path),
        firmware: firmware_path
            .filter(|path| !path.trim().is_empty())
            .map(PathBuf::from),
        installation_iso: installation_iso_path
            .filter(|path| !path.trim().is_empty())
            .map(PathBuf::from),
        virtio_driver_iso: virtio_driver_iso_path
            .filter(|path| !path.trim().is_empty())
            .map(PathBuf::from),
        memory_mib,
        cpu_count,
        persist_disk,
    };
    config.validate()?;
    let _exclusive_operation = begin_exclusive_vm_operation(&state)?;
    let persist_disk = config.persist_disk;
    let desktop = tauri::async_runtime::spawn_blocking(move || QemuDesktop::launch(&config))
        .await
        .map_err(|error| format!("Isolated VM startup worker failed: {error}"))??;
    let desktop = Arc::new(desktop);
    let mut current = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?;
    if current.as_ref().is_some_and(|active| active.is_running()) {
        desktop.shutdown();
        return Err("Another isolated QEMU desktop started concurrently.".into());
    }
    *current = Some(desktop);
    // A fresh VM has a distinct instance ID; retire every observation from
    // any prior guest before exposing the new desktop as active.
    state
        .observations
        .lock()
        .map_err(|_| "The isolated guest observation registry is unavailable.".to_string())?
        .clear();
    Ok(json!({
        "running": true,
        "provider": "qemu",
        "isolation": "separate-virtual-machine",
        "inputTransport": "qmp-stdio",
        "hostInputFallback": false,
        "networkAttached": false,
        "diskWritesPersist": persist_disk
    }))
}

#[tauri::command]
pub(crate) async fn computer_vm_capture(
    state: tauri::State<'_, QemuDesktopState>,
) -> Result<serde_json::Value, String> {
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .as_ref()
        .filter(|desktop| desktop.is_running())
        .cloned()
        .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
    let frame = tauri::async_runtime::spawn_blocking(move || desktop.capture())
        .await
        .map_err(|error| format!("Isolated frame capture worker failed: {error}"))??;
    use base64::Engine as _;
    let encoded = base64::engine::general_purpose::STANDARD.encode(frame.png);
    Ok(json!({
        "width": frame.width,
        "height": frame.height,
        "dataUrl": format!("data:image/png;base64,{encoded}"),
        "source": "isolated-qemu-guest"
    }))
}

#[tauri::command]
pub(crate) async fn computer_vm_guest_read_file(
    state: tauri::State<'_, QemuDesktopState>,
    guest_path: String,
) -> Result<serde_json::Value, String> {
    if guest_path.len() > 300 {
        return Err("Guest transfer path is too long.".into());
    }
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .as_ref()
        .filter(|desktop| desktop.is_running())
        .cloned()
        .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
    let display_path = guest_path.clone();
    let (content_base64, bytes_read) =
        tauri::async_runtime::spawn_blocking(move || desktop.guest_read_file(&guest_path))
            .await
            .map_err(|error| format!("Guest file download worker failed: {error}"))??;
    let file_name = display_path
        .rsplit('\\')
        .next()
        .unwrap_or("guest-transfer.bin");
    Ok(json!({
        "fileName": file_name,
        "contentBase64": content_base64,
        "bytesRead": bytes_read,
        "sourceScope": "Xyloraq transfer files in Windows Public Documents"
    }))
}

#[tauri::command]
pub(crate) async fn computer_vm_guest_write_file(
    state: tauri::State<'_, QemuDesktopState>,
    file_name: String,
    content_base64: String,
) -> Result<serde_json::Value, String> {
    if content_base64.is_empty() || content_base64.len() > 3 * 1024 * 1024 || file_name.len() > 120
    {
        return Err("Guest file transfer payload exceeds the allowed size.".into());
    }
    use base64::Engine as _;
    let content = base64::engine::general_purpose::STANDARD
        .decode(&content_base64)
        .map_err(|error| format!("Guest file transfer payload is not valid Base64: {error}"))?;
    if content.is_empty() || content.len() > 2 * 1024 * 1024 {
        return Err("Guest file transfer accepts files from 1 byte to 2 MiB.".into());
    }
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .as_ref()
        .filter(|desktop| desktop.is_running())
        .cloned()
        .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
    let bytes = content.len();
    let guest_path = tauri::async_runtime::spawn_blocking(move || {
        desktop.guest_write_file(&file_name, &content)
    })
    .await
    .map_err(|error| format!("Guest file transfer worker failed: {error}"))??;
    Ok(
        json!({ "guestPath": guest_path, "bytesWritten": bytes, "destinationScope": "Windows Public Documents" }),
    )
}

#[tauri::command]
pub(crate) async fn computer_vm_pause(
    state: tauri::State<'_, QemuDesktopState>,
) -> Result<(), String> {
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .as_ref()
        .filter(|desktop| desktop.is_running())
        .cloned()
        .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
    if let Ok(mut observations) = state.observations.lock() {
        observations.clear();
    }
    tauri::async_runtime::spawn_blocking(move || desktop.pause())
        .await
        .map_err(|error| format!("Isolated VM pause worker failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn computer_vm_resume(
    state: tauri::State<'_, QemuDesktopState>,
) -> Result<(), String> {
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .as_ref()
        .filter(|desktop| desktop.is_running())
        .cloned()
        .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
    if let Ok(mut observations) = state.observations.lock() {
        observations.clear();
    }
    tauri::async_runtime::spawn_blocking(move || desktop.resume())
        .await
        .map_err(|error| format!("Isolated VM resume worker failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn computer_vm_reset(
    state: tauri::State<'_, QemuDesktopState>,
) -> Result<(), String> {
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .as_ref()
        .filter(|desktop| desktop.is_running())
        .cloned()
        .ok_or_else(|| "No isolated QEMU desktop is running.".to_string())?;
    if let Ok(mut observations) = state.observations.lock() {
        observations.clear();
    }
    tauri::async_runtime::spawn_blocking(move || desktop.reset())
        .await
        .map_err(|error| format!("Isolated VM reset worker failed: {error}"))?
}

#[tauri::command]
pub(crate) async fn computer_vm_stop(
    state: tauri::State<'_, QemuDesktopState>,
) -> Result<(), String> {
    let desktop = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?
        .take();
    if let Ok(mut observations) = state.observations.lock() {
        observations.clear();
    }
    if let Some(desktop) = desktop {
        tauri::async_runtime::spawn_blocking(move || desktop.shutdown())
            .await
            .map_err(|error| format!("Isolated VM shutdown worker failed: {error}"))?;
    }
    Ok(())
}

#[tauri::command]
pub(crate) fn computer_vm_status(
    state: tauri::State<'_, QemuDesktopState>,
) -> Result<serde_json::Value, String> {
    let current = state
        .desktop
        .lock()
        .map_err(|_| "The isolated desktop registry is unavailable.".to_string())?;
    let desktop = current.as_ref().filter(|desktop| desktop.is_running());
    let running = desktop.is_some();
    if !running {
        if let Ok(mut observations) = state.observations.lock() {
            observations.clear();
        }
    }
    let guest_status = desktop
        .map(|desktop| desktop.guest_status())
        .transpose()?
        .unwrap_or_else(|| {
            json!({
                "guestOsReady": false,
                "guestAgentConnected": false,
                "guestAgentStatus": "vm-stopped",
                "message": "The isolated VM is stopped."
            })
        });
    let vm_state = guest_status.get("vmState").cloned().unwrap_or(Value::Null);
    Ok(json!({
        "running": running,
        "provider": if running { "qemu" } else { "none" },
        "vmState": vm_state,
        "guestOsReady": guest_status.get("guestOsReady").and_then(Value::as_bool).unwrap_or(false),
        "guestAgentConnected": guest_status.get("guestAgentConnected").and_then(Value::as_bool).unwrap_or(false),
        "guestAgentStatus": guest_status.get("guestAgentStatus").and_then(Value::as_str).unwrap_or("unknown"),
        "guestMessage": guest_status.get("message").and_then(Value::as_str).unwrap_or("Guest readiness is unavailable."),
        "hostInputFallback": false
    }))
}

/// A managed QEMU guest. Its QMP transport is the only input channel exposed
/// by this provider; the host desktop is never used for pointer dispatch.
pub(crate) struct QemuDesktop {
    id: String,
    session: Mutex<QmpSession>,
}

impl QemuDesktop {
    fn ensure_guest_ready(&self) -> Result<(), String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        if session.query_status()? != "running" {
            return Err(
                "The isolated VM is not running. Resume it before Agent guest actions.".into(),
            );
        }
        let status = session.guest_agent_status();
        if status.get("guestOsReady").and_then(Value::as_bool) != Some(true) {
            return Err(status
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("Windows guest is not ready; install and start QEMU Guest Agent.")
                .to_string());
        }
        Ok(())
    }

    pub(crate) fn launch(config: &QemuDesktopConfig) -> Result<Self, String> {
        Ok(Self {
            id: uuid::Uuid::new_v4().to_string(),
            session: Mutex::new(QmpSession::launch(config)?),
        })
    }

    pub(crate) fn capture(&self) -> Result<GuestFrame, String> {
        self.session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?
            .capture_frame()
    }

    pub(crate) fn click(
        &self,
        x: u32,
        y: u32,
        button: &str,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        self.ensure_guest_ready()?;
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        session.ensure_guest_running()?;
        session.click(x, y, button, expected_width, expected_height)
    }

    pub(crate) fn scroll(
        &self,
        x: u32,
        y: u32,
        delta_x: i32,
        delta_y: i32,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        self.ensure_guest_ready()?;
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        session.ensure_guest_running()?;
        session.scroll(x, y, delta_x, delta_y, expected_width, expected_height)
    }

    pub(crate) fn click_and_type(
        &self,
        x: u32,
        y: u32,
        value: &str,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        self.ensure_guest_ready()?;
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        session.ensure_guest_running()?;
        session.click_and_type(x, y, value, expected_width, expected_height)
    }

    pub(crate) fn click_and_press_key(
        &self,
        x: u32,
        y: u32,
        key: &str,
        expected_width: u32,
        expected_height: u32,
    ) -> Result<(), String> {
        self.ensure_guest_ready()?;
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        session.ensure_guest_running()?;
        session.click_and_press_key(x, y, key, expected_width, expected_height)
    }

    pub(crate) fn run_state(&self) -> Result<String, String> {
        self.session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?
            .query_status()
    }

    pub(crate) fn guest_read_file(&self, guest_path: &str) -> Result<(String, usize), String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        if session.query_status()? != "running" {
            return Err("Resume the isolated VM before transferring a file.".into());
        }
        let status = session.guest_agent_status();
        if status.get("guestOsReady").and_then(Value::as_bool) != Some(true) {
            return Err("Windows guest is not ready. Install and start QEMU Guest Agent before transferring files.".into());
        }
        session.guest_agent.read_file(guest_path)
    }

    pub(crate) fn guest_write_file(
        &self,
        file_name: &str,
        content: &[u8],
    ) -> Result<String, String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        if session.query_status()? != "running" {
            return Err("Resume the isolated VM before transferring a file.".into());
        }
        let status = session.guest_agent_status();
        if status.get("guestOsReady").and_then(Value::as_bool) != Some(true) {
            return Err("Windows guest is not ready. Install and start QEMU Guest Agent before transferring files.".into());
        }
        session.guest_agent.write_file(file_name, content)
    }

    pub(crate) fn guest_status(&self) -> Result<Value, String> {
        let mut session = self
            .session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?;
        let vm_state = session.query_status()?;
        if vm_state != "running" {
            return Ok(json!({
                "guestOsReady": false,
                "guestAgentConnected": false,
                "guestAgentStatus": "vm-not-running",
                "vmState": vm_state,
                "message": "Resume the isolated VM before checking guest OS readiness."
            }));
        }
        let mut status = session.guest_agent_status();
        if let Some(object) = status.as_object_mut() {
            object.insert("vmState".into(), json!(vm_state));
        }
        Ok(status)
    }

    pub(crate) fn pause(&self) -> Result<(), String> {
        self.session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?
            .pause()
    }

    pub(crate) fn resume(&self) -> Result<(), String> {
        self.session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?
            .resume()
    }

    pub(crate) fn reset(&self) -> Result<(), String> {
        self.session
            .lock()
            .map_err(|_| "The isolated QEMU session is unavailable.".to_string())?
            .reset()
    }

    pub(crate) fn is_running(&self) -> bool {
        self.session
            .lock()
            .ok()
            .and_then(|mut session| session.child.try_wait().ok())
            .is_some_and(|status| status.is_none())
    }

    pub(crate) fn shutdown(&self) {
        if let Ok(mut session) = self.session.lock() {
            session.shutdown();
        }
    }
}

fn ensure_observed_geometry(
    frame: &GuestFrame,
    expected_width: u32,
    expected_height: u32,
) -> Result<(), String> {
    if frame.width != expected_width || frame.height != expected_height {
        return Err("The isolated guest display resolution changed after observation. Capture a fresh guest screen before acting.".into());
    }
    Ok(())
}

fn key_event(qcode: &str, down: bool) -> Value {
    json!({
        "type": "key",
        "data": {
            "down": down,
            "key": { "type": "qcode", "data": qcode }
        }
    })
}

fn is_supported_guest_text(character: char) -> bool {
    if ascii_qcode(character).is_some() {
        return true;
    }
    let codepoint = character as u32;
    (0x00A0..=0xFFFF).contains(&codepoint)
        && !(0xD800..=0xDFFF).contains(&codepoint)
        && !character.is_control()
}

fn ascii_qcode(character: char) -> Option<(&'static str, bool)> {
    let lower = character.to_ascii_lowercase();
    let letter = match lower {
        'a' => Some("a"),
        'b' => Some("b"),
        'c' => Some("c"),
        'd' => Some("d"),
        'e' => Some("e"),
        'f' => Some("f"),
        'g' => Some("g"),
        'h' => Some("h"),
        'i' => Some("i"),
        'j' => Some("j"),
        'k' => Some("k"),
        'l' => Some("l"),
        'm' => Some("m"),
        'n' => Some("n"),
        'o' => Some("o"),
        'p' => Some("p"),
        'q' => Some("q"),
        'r' => Some("r"),
        's' => Some("s"),
        't' => Some("t"),
        'u' => Some("u"),
        'v' => Some("v"),
        'w' => Some("w"),
        'x' => Some("x"),
        'y' => Some("y"),
        'z' => Some("z"),
        _ => None,
    };
    if let Some(qcode) = letter {
        return Some((qcode, character.is_ascii_uppercase()));
    }
    let value = match character {
        '0' => ("0", false),
        '1' => ("1", false),
        '2' => ("2", false),
        '3' => ("3", false),
        '4' => ("4", false),
        '5' => ("5", false),
        '6' => ("6", false),
        '7' => ("7", false),
        '8' => ("8", false),
        '9' => ("9", false),
        ' ' => ("spc", false),
        '\n' | '\r' => ("ret", false),
        '\t' => ("tab", false),
        '!' => ("1", true),
        '@' => ("2", true),
        '#' => ("3", true),
        '$' => ("4", true),
        '%' => ("5", true),
        '^' => ("6", true),
        '&' => ("7", true),
        '*' => ("8", true),
        '(' => ("9", true),
        ')' => ("0", true),
        '-' => ("minus", false),
        '_' => ("minus", true),
        '=' => ("equal", false),
        '+' => ("equal", true),
        '[' => ("bracket_left", false),
        '{' => ("bracket_left", true),
        ']' => ("bracket_right", false),
        '}' => ("bracket_right", true),
        '\\' => ("backslash", false),
        '|' => ("backslash", true),
        ';' => ("semicolon", false),
        ':' => ("semicolon", true),
        '\'' => ("apostrophe", false),
        '"' => ("apostrophe", true),
        '\x60' => ("grave_accent", false),
        '~' => ("grave_accent", true),
        ',' => ("comma", false),
        '<' => ("comma", true),
        '.' => ("dot", false),
        '>' => ("dot", true),
        '/' => ("slash", false),
        '?' => ("slash", true),
        _ => return None,
    };
    Some(value)
}

fn parse_ppm(bytes: &[u8]) -> Result<(u32, u32, &[u8]), String> {
    let mut cursor = 0usize;
    let magic = ppm_token(bytes, &mut cursor)?;
    if magic != b"P6" {
        return Err("QEMU guest frame is not a binary PPM image.".into());
    }
    let width = parse_ppm_number(ppm_token(bytes, &mut cursor)?)?;
    let height = parse_ppm_number(ppm_token(bytes, &mut cursor)?)?;
    let max_value = parse_ppm_number(ppm_token(bytes, &mut cursor)?)?;
    if width == 0 || height == 0 || max_value != 255 {
        return Err("QEMU guest frame has unsupported dimensions or color depth.".into());
    }
    let pixels = u64::from(width) * u64::from(height);
    if pixels > MAX_FRAME_PIXELS {
        return Err("QEMU guest frame exceeds the pixel limit.".into());
    }
    // The final token is followed by one whitespace separator before pixel data.
    if cursor >= bytes.len() || !bytes[cursor].is_ascii_whitespace() {
        return Err("QEMU guest frame has an invalid PPM header separator.".into());
    }
    if bytes[cursor] == b'\r' && bytes.get(cursor + 1) == Some(&b'\n') {
        cursor += 2;
    } else {
        cursor += 1;
    }
    let expected = pixels as usize * 3;
    if bytes.len().saturating_sub(cursor) != expected {
        return Err("QEMU guest frame pixel data has an unexpected length.".into());
    }
    Ok((width, height, &bytes[cursor..]))
}

fn ppm_token<'a>(bytes: &'a [u8], cursor: &mut usize) -> Result<&'a [u8], String> {
    loop {
        while *cursor < bytes.len() && bytes[*cursor].is_ascii_whitespace() {
            *cursor += 1;
        }
        if *cursor < bytes.len() && bytes[*cursor] == b'#' {
            while *cursor < bytes.len() && bytes[*cursor] != b'\n' {
                *cursor += 1;
            }
            continue;
        }
        break;
    }
    let start = *cursor;
    while *cursor < bytes.len() && !bytes[*cursor].is_ascii_whitespace() && bytes[*cursor] != b'#' {
        *cursor += 1;
    }
    if start == *cursor {
        return Err("QEMU guest frame has an incomplete PPM header.".into());
    }
    Ok(&bytes[start..*cursor])
}

fn parse_ppm_number(token: &[u8]) -> Result<u32, String> {
    let value = std::str::from_utf8(token)
        .map_err(|_| "QEMU guest frame contains an invalid PPM number.".to_string())?;
    value
        .parse::<u32>()
        .map_err(|_| "QEMU guest frame contains an invalid PPM number.".to_string())
}

fn encode_png(width: u32, height: u32, rgb: &[u8]) -> Result<Vec<u8>, String> {
    let mut output = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut output, width, height);
        encoder.set_color(png::ColorType::Rgb);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|error| format!("Could not encode isolated guest frame: {error}"))?;
        writer
            .write_image_data(rgb)
            .map_err(|error| format!("Could not encode isolated guest pixels: {error}"))?;
    }
    Ok(output)
}

#[cfg(test)]
mod tests {
    use super::{
        ascii_qcode, ensure_observed_geometry, is_supported_guest_text, parse_guest_agent_frame,
        parse_ppm, GuestFrame, QemuDesktopConfig,
    };
    use std::path::PathBuf;

    #[test]
    fn guest_text_accepts_bmp_unicode_but_rejects_surrogate_plane_and_controls() {
        assert!(is_supported_guest_text('a'));
        assert!(is_supported_guest_text('ế'));
        assert!(is_supported_guest_text('中'));
        assert!(!is_supported_guest_text('😀'));
        assert!(!is_supported_guest_text('\u{0001}'));
    }

    #[test]
    fn guest_agent_connection_greeting_is_not_mistaken_for_rpc_reply() {
        let greeting = br#"{"QGA":{"version":"8.2.0","supported_commands":[]}}"#;
        assert!(parse_guest_agent_frame(greeting).unwrap().is_none());

        let response = br#"{"return":{} }"#;
        assert_eq!(
            parse_guest_agent_frame(response).unwrap(),
            Some(serde_json::json!({"return":{}}))
        );
        assert!(parse_guest_agent_frame(b"not-json").is_err());
    }

    #[test]
    fn parses_binary_ppm_guest_frames() {
        let frame = b"P6\n2 1\n255\n\x01\x02\x03\x04\x05\x06";
        let (width, height, pixels) = parse_ppm(frame).expect("valid PPM should parse");
        assert_eq!((width, height), (2, 1));
        assert_eq!(pixels, b"\x01\x02\x03\x04\x05\x06");
    }

    #[test]
    fn rejects_ppm_frames_with_trailing_or_missing_pixels() {
        assert!(parse_ppm(b"P6\n1 1\n255\n\x00\x00").is_err());
        assert!(parse_ppm(b"P6\n1 1\n255\n\x00\x00\x00x").is_err());
    }

    #[test]
    fn rejects_oversized_guest_frame_dimensions() {
        assert!(parse_ppm(b"P6\n5000 5000\n255\n").is_err());
    }

    #[test]
    fn maps_guest_ascii_text_to_qcodes_without_unicode_guessing() {
        assert_eq!(ascii_qcode('a'), Some(("a", false)));
        assert_eq!(ascii_qcode('Z'), Some(("z", true)));
        assert_eq!(ascii_qcode('!'), Some(("1", true)));
        assert_eq!(ascii_qcode(' '), Some(("spc", false)));
        assert_eq!(ascii_qcode('\n'), Some(("ret", false)));
        assert_eq!(ascii_qcode('é'), None);
    }

    #[test]
    fn guest_input_rejects_resolution_changes_since_approved_observation() {
        let frame = GuestFrame {
            width: 1280,
            height: 720,
            png: Vec::new(),
        };
        assert!(ensure_observed_geometry(&frame, 1280, 720).is_ok());
        assert!(ensure_observed_geometry(&frame, 1920, 1080).is_err());
        assert!(ensure_observed_geometry(&frame, 1280, 800).is_err());
    }

    #[test]
    fn validates_qemu_vm_resource_limits_before_launch() {
        let config = QemuDesktopConfig {
            executable: PathBuf::from("missing-qemu.exe"),
            disk_image: PathBuf::from("missing-guest.qcow2"),
            installation_iso: None,
            virtio_driver_iso: None,
            firmware: None,
            memory_mib: 1024,
            cpu_count: 1,
            persist_disk: false,
        };
        assert!(config.validate().is_err());
    }
}
