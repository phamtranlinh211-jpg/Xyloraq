use std::{
    collections::{HashMap, VecDeque},
    fs,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::STANDARD as BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;
use uuid::Uuid;

use crate::{browser::validate_remote_url, storage::DatabaseState};

const MAX_WS_FRAME_BYTES: usize = 8 * 1024 * 1024;
const MAX_CDP_LOG_ENTRIES: usize = 50;
const MAX_CDP_TEXT_CHARS: usize = 16_000;
const MAX_CDP_ELEMENTS: usize = 40;
const CDP_CONNECT_TIMEOUT: Duration = Duration::from_secs(12);
const CDP_IO_TIMEOUT: Duration = Duration::from_secs(15);

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrowserCapabilities {
    pub snapshot_mode: bool,
    pub interactive_automation_ready: bool,
    pub detected_browser: Option<String>,
    pub detected_executable_path: Option<String>,
    pub supported_features: Vec<&'static str>,
    pub unsupported_features: Vec<&'static str>,
    pub notice: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpSessionInfo {
    pub session_id: String,
    pub browser_name: String,
    pub headless: bool,
    pub persist_profile: bool,
    pub allow_loopback: bool,
    pub current_url: String,
    pub origin: String,
    pub title: String,
    pub untrusted_content: bool,
    pub security_notice: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpInteractiveElement {
    pub tag: String,
    pub role_or_type: String,
    pub text: String,
    pub selector: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpInspectionResult {
    pub session_id: String,
    pub url: String,
    pub origin: String,
    pub title: String,
    pub text_excerpt: String,
    pub elements: Vec<CdpInteractiveElement>,
    pub console_logs: Vec<String>,
    pub network_events: Vec<String>,
    pub untrusted_content: bool,
    pub security_notice: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpScreenshotResult {
    pub session_id: String,
    pub mime_type: String,
    pub base64_data: String,
    pub bytes_len: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpActionResult {
    pub approval_id: String,
    pub session_id: String,
    pub action_kind: String,
    pub status: String,
    pub output_json: String,
    pub untrusted_content: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpStartInput {
    pub url: String,
    #[serde(default)]
    pub allow_loopback: bool,
    #[serde(default = "default_true")]
    pub headless: bool,
    #[serde(default)]
    pub persist_profile: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpPrepareActionInput {
    pub session_id: String,
    pub action_kind: String,
    #[serde(default)]
    pub selector: String,
    #[serde(default)]
    pub value: String,
}

struct CdpWsClient {
    stream: TcpStream,
    next_id: u64,
    console_logs: VecDeque<String>,
    network_events: VecDeque<String>,
}

impl CdpWsClient {
    fn connect_loopback(port: u16, path: &str) -> Result<Self, String> {
        let addr = format!("127.0.0.1:{port}");
        let mut stream = TcpStream::connect(&addr)
            .map_err(|error| format!("Could not connect to isolated CDP socket: {error}"))?;
        let _ = stream.set_read_timeout(Some(CDP_IO_TIMEOUT));
        let _ = stream.set_write_timeout(Some(CDP_IO_TIMEOUT));

        let key = BASE64_STANDARD.encode(Uuid::new_v4().as_bytes());
        let handshake = format!(
            "GET {path} HTTP/1.1\r\n\
             Host: 127.0.0.1:{port}\r\n\
             Upgrade: websocket\r\n\
             Connection: Upgrade\r\n\
             Sec-WebSocket-Key: {key}\r\n\
             Sec-WebSocket-Version: 13\r\n\r\n"
        );
        stream
            .write_all(handshake.as_bytes())
            .map_err(|error| format!("Could not send CDP WebSocket handshake: {error}"))?;

        let mut header_buf = Vec::with_capacity(512);
        let mut byte = [0u8; 1];
        loop {
            stream
                .read_exact(&mut byte)
                .map_err(|error| format!("CDP WebSocket handshake read failed: {error}"))?;
            header_buf.push(byte[0]);
            if header_buf.len() > 8192 {
                return Err("CDP WebSocket handshake headers exceeded safety cap.".to_string());
            }
            if header_buf.ends_with(b"\r\n\r\n") {
                break;
            }
        }
        let header_text = String::from_utf8_lossy(&header_buf);
        if !header_text.starts_with("HTTP/1.1 101") && !header_text.starts_with("HTTP/1.0 101") {
            return Err(format!(
                "CDP WebSocket upgrade rejected: {}",
                header_text.lines().next().unwrap_or("(empty)")
            ));
        }

        Ok(Self {
            stream,
            next_id: 1,
            console_logs: VecDeque::with_capacity(MAX_CDP_LOG_ENTRIES),
            network_events: VecDeque::with_capacity(MAX_CDP_LOG_ENTRIES),
        })
    }

    fn send_frame(&mut self, opcode: u8, payload: &[u8]) -> Result<(), String> {
        let mut frame = Vec::with_capacity(payload.len() + 14);
        frame.push(0x80 | (opcode & 0x0f));
        let len = payload.len();
        if len < 126 {
            frame.push(0x80 | (len as u8));
        } else if len <= u16::MAX as usize {
            frame.push(0x80 | 126);
            frame.extend_from_slice(&(len as u16).to_be_bytes());
        } else {
            frame.push(0x80 | 127);
            frame.extend_from_slice(&(len as u64).to_be_bytes());
        }
        let mask_uuid = Uuid::new_v4();
        let mask = &mask_uuid.as_bytes()[..4];
        frame.extend_from_slice(mask);
        for (idx, b) in payload.iter().enumerate() {
            frame.push(b ^ mask[idx & 3]);
        }
        self.stream
            .write_all(&frame)
            .map_err(|error| format!("CDP WebSocket write failed: {error}"))?;
        Ok(())
    }

    fn read_frame(&mut self) -> Result<(bool, u8, Vec<u8>), String> {
        let mut first_two = [0u8; 2];
        self.stream
            .read_exact(&mut first_two)
            .map_err(|error| format!("CDP WebSocket read failed: {error}"))?;
        let fin = (first_two[0] & 0x80) != 0;
        let opcode = first_two[0] & 0x0f;
        let masked = (first_two[1] & 0x80) != 0;
        let mut payload_len = (first_two[1] & 0x7f) as u64;
        if payload_len == 126 {
            let mut ext = [0u8; 2];
            self.stream
                .read_exact(&mut ext)
                .map_err(|error| format!("CDP WebSocket length read failed: {error}"))?;
            payload_len = u16::from_be_bytes(ext) as u64;
        } else if payload_len == 127 {
            let mut ext = [0u8; 8];
            self.stream
                .read_exact(&mut ext)
                .map_err(|error| format!("CDP WebSocket length read failed: {error}"))?;
            payload_len = u64::from_be_bytes(ext);
        }
        if payload_len > MAX_WS_FRAME_BYTES as u64 {
            return Err("CDP WebSocket frame exceeded the 8 MiB safety cap.".to_string());
        }
        let mut mask = [0u8; 4];
        if masked {
            self.stream
                .read_exact(&mut mask)
                .map_err(|error| format!("CDP WebSocket mask read failed: {error}"))?;
        }
        let mut data = vec![0u8; payload_len as usize];
        self.stream
            .read_exact(&mut data)
            .map_err(|error| format!("CDP WebSocket payload read failed: {error}"))?;
        if masked {
            for (idx, b) in data.iter_mut().enumerate() {
                *b ^= mask[idx & 3];
            }
        }
        Ok((fin, opcode, data))
    }

    fn record_event(&mut self, msg: &Value) {
        let Some(method) = msg.get("method").and_then(Value::as_str) else {
            return;
        };
        if method == "Runtime.consoleAPICalled" {
            let kind = msg
                .pointer("/params/type")
                .and_then(Value::as_str)
                .unwrap_or("log");
            let text = msg
                .pointer("/params/args")
                .and_then(Value::as_array)
                .map(|args| {
                    args.iter()
                        .map(|a| {
                            a.get("value")
                                .map(|v| v.to_string())
                                .or_else(|| {
                                    a.get("description")
                                        .and_then(Value::as_str)
                                        .map(ToOwned::to_owned)
                                })
                                .unwrap_or_default()
                        })
                        .collect::<Vec<_>>()
                        .join(" ")
                })
                .unwrap_or_default();
            let entry = format!("[{kind}] {}", text.chars().take(300).collect::<String>());
            if self.console_logs.len() >= MAX_CDP_LOG_ENTRIES {
                self.console_logs.pop_front();
            }
            self.console_logs.push_back(entry);
        } else if method == "Network.responseReceived" {
            let status = msg
                .pointer("/params/response/status")
                .and_then(Value::as_u64)
                .unwrap_or(0);
            let url = msg
                .pointer("/params/response/url")
                .and_then(Value::as_str)
                .unwrap_or("");
            let entry = format!("{status} {}", url.chars().take(240).collect::<String>());
            if self.network_events.len() >= MAX_CDP_LOG_ENTRIES {
                self.network_events.pop_front();
            }
            self.network_events.push_back(entry);
        }
    }

    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let id = self.next_id;
        self.next_id = self.next_id.saturating_add(1);
        let payload = json!({ "id": id, "method": method, "params": params }).to_string();
        self.send_frame(0x1, payload.as_bytes())?;

        let deadline = Instant::now() + CDP_IO_TIMEOUT;
        let mut fragmented: Option<Vec<u8>> = None;
        loop {
            if Instant::now() > deadline {
                return Err(format!("CDP command '{method}' timed out."));
            }
            let (fin, opcode, data) = self.read_frame()?;
            let complete_text = match opcode {
                0x9 => {
                    let _ = self.send_frame(0xA, &data);
                    continue;
                }
                0x8 => {
                    return Err("CDP session closed by browser.".to_string());
                }
                0x1 => {
                    if fin {
                        fragmented = None;
                        data
                    } else {
                        if data.len() > MAX_WS_FRAME_BYTES {
                            return Err("Fragmented CDP message exceeded safety cap.".to_string());
                        }
                        fragmented = Some(data);
                        continue;
                    }
                }
                0x0 => {
                    if let Some(ref mut buf) = fragmented {
                        if buf.len().saturating_add(data.len()) > MAX_WS_FRAME_BYTES {
                            return Err("Fragmented CDP message exceeded safety cap.".to_string());
                        }
                        buf.extend_from_slice(&data);
                        if !fin {
                            continue;
                        }
                        fragmented.take().unwrap_or_default()
                    } else {
                        continue;
                    }
                }
                _ => {
                    continue;
                }
            };
            let text = match String::from_utf8(complete_text) {
                Ok(t) => t,
                Err(_) => continue,
            };
            let msg: Value = match serde_json::from_str(&text) {
                Ok(v) => v,
                Err(_) => continue,
            };
            if msg.get("id").and_then(Value::as_u64) == Some(id) {
                if let Some(err) = msg.get("error") {
                    let detail = err
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or("Unknown CDP error");
                    return Err(format!("CDP '{method}' error: {detail}"));
                }
                return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
            }
            self.record_event(&msg);
        }
    }

    fn close(&mut self) {
        let _ = self.send_frame(0x8, &[]);
    }
}

struct ManagedCdpSession {
    browser_name: String,
    headless: bool,
    persist_profile: bool,
    allow_loopback: bool,
    profile_dir: PathBuf,
    current_url: String,
    origin: String,
    child: Child,
    ws: CdpWsClient,
}

impl Drop for ManagedCdpSession {
    fn drop(&mut self) {
        self.ws.close();
        let _ = self.child.kill();
        let _ = self.child.wait();
        if !self.persist_profile {
            let _ = fs::remove_dir_all(&self.profile_dir);
        }
    }
}

#[derive(Clone, Default)]
pub struct BrowserRuntimeState {
    sessions: Arc<Mutex<HashMap<String, ManagedCdpSession>>>,
}

impl BrowserRuntimeState {
    pub fn shutdown_for_exit(&self) {
        if let Ok(mut guard) = self.sessions.lock() {
            guard.clear();
        }
    }

    pub(crate) async fn agent_start_or_navigate(
        &self,
        session_id: Option<&str>,
        url: &str,
        allow_loopback: bool,
    ) -> Result<Value, String> {
        let (validated_url, origin) = validate_remote_url(url, allow_loopback)?;
        if let Some(existing_id) = session_id.map(str::trim).filter(|s| !s.is_empty()) {
            let mut guard = self
                .sessions
                .lock()
                .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
            if let Some(session) = guard.get_mut(existing_id) {
                session
                    .ws
                    .call("Page.navigate", json!({ "url": validated_url.as_str() }))?;
                session.current_url = validated_url.to_string();
                session.origin = origin.clone();
                session.allow_loopback = allow_loopback;
                std::thread::sleep(Duration::from_millis(450));
                let title =
                    eval_string_expression(&mut session.ws, "document.title || '(untitled)'")
                        .ok()
                        .and_then(|v| v.as_str().map(ToOwned::to_owned))
                        .unwrap_or_else(|| "(untitled)".to_string());
                return Ok(json!({
                    "sessionId": existing_id,
                    "url": validated_url.as_str(),
                    "origin": origin,
                    "title": title,
                    "untrustedContent": true,
                }));
            }
        }
        let (browser_name, executable) = find_chromium_binary().ok_or_else(|| {
            "No Microsoft Edge or Google Chrome binary was found for isolated CDP automation."
                .to_string()
        })?;
        let port = reserve_loopback_port()?;
        let new_session_id = Uuid::new_v4().to_string();
        let profile_dir = std::env::temp_dir().join(format!("xyloraq-cdp-{new_session_id}"));
        fs::create_dir_all(&profile_dir)
            .map_err(|error| format!("Could not create isolated browser profile dir: {error}"))?;
        let mut cmd = Command::new(&executable);
        cmd.arg("--remote-debugging-address=127.0.0.1")
            .arg(format!("--remote-debugging-port={port}"))
            .arg(format!("--user-data-dir={}", profile_dir.display()))
            .arg("--no-first-run")
            .arg("--no-default-browser-check")
            .arg("--disable-extensions")
            .arg("--disable-background-networking")
            .arg("--disable-sync")
            .arg("--disable-component-update")
            .arg("--window-size=1280,800")
            .arg("--headless=new")
            .arg("about:blank")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let mut child = cmd
            .spawn()
            .map_err(|error| format!("Could not launch isolated {browser_name}: {error}"))?;
        let ws_path = match discover_page_ws_path(port).await {
            Ok(path) => path,
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = fs::remove_dir_all(&profile_dir);
                return Err(error);
            }
        };
        let mut ws = match CdpWsClient::connect_loopback(port, &ws_path) {
            Ok(client) => client,
            Err(error) => {
                let _ = child.kill();
                let _ = child.wait();
                let _ = fs::remove_dir_all(&profile_dir);
                return Err(error);
            }
        };
        let _ = ws.call("Page.enable", json!({}));
        let _ = ws.call("Runtime.enable", json!({}));
        let _ = ws.call("Network.enable", json!({}));
        let _ = ws.call("Log.enable", json!({}));
        let _ = ws.call("Browser.setDownloadBehavior", json!({ "behavior": "deny" }));
        ws.call("Page.navigate", json!({ "url": validated_url.as_str() }))?;
        tokio::time::sleep(Duration::from_millis(500)).await;
        let title = eval_string_expression(&mut ws, "document.title || '(untitled)'")
            .ok()
            .and_then(|v| v.as_str().map(ToOwned::to_owned))
            .unwrap_or_else(|| "(untitled)".to_string());
        let session = ManagedCdpSession {
            browser_name: browser_name.to_string(),
            headless: true,
            persist_profile: false,
            allow_loopback,
            profile_dir,
            current_url: validated_url.to_string(),
            origin: origin.clone(),
            child,
            ws,
        };
        self.sessions
            .lock()
            .map_err(|_| "Browser runtime registry unavailable.".to_string())?
            .insert(new_session_id.clone(), session);
        Ok(json!({
            "sessionId": new_session_id,
            "browserName": browser_name,
            "url": validated_url.as_str(),
            "origin": origin,
            "title": title,
            "downloadsDenied": true,
            "untrustedContent": true,
        }))
    }

    pub(crate) fn agent_inspect(&self, session_id: &str) -> Result<Value, String> {
        let mut guard = self
            .sessions
            .lock()
            .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
        let session = guard
            .get_mut(session_id.trim())
            .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
        let val = eval_string_expression(&mut session.ws, &build_inspection_script())?;
        let url = val
            .get("url")
            .and_then(Value::as_str)
            .unwrap_or(&session.current_url)
            .to_string();
        let title = val
            .get("title")
            .and_then(Value::as_str)
            .unwrap_or("(untitled)")
            .to_string();
        let text_excerpt: String = val
            .get("text")
            .and_then(Value::as_str)
            .unwrap_or("")
            .chars()
            .take(4000)
            .collect();
        let elements: Vec<Value> = val
            .get("elements")
            .and_then(Value::as_array)
            .map(|arr| arr.iter().take(25).cloned().collect())
            .unwrap_or_default();
        let console_logs: Vec<String> = session
            .ws
            .console_logs
            .iter()
            .rev()
            .take(15)
            .cloned()
            .collect();
        let network_events: Vec<String> = session
            .ws
            .network_events
            .iter()
            .rev()
            .take(15)
            .cloned()
            .collect();
        Ok(json!({
            "sessionId": session_id.trim(),
            "url": url,
            "title": title,
            "textExcerpt": text_excerpt,
            "elements": elements,
            "consoleLogs": console_logs,
            "networkEvents": network_events,
            "untrustedContent": true,
        }))
    }

    pub(crate) fn agent_screenshot(&self, session_id: &str) -> Result<(String, usize), String> {
        let mut guard = self
            .sessions
            .lock()
            .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
        let session = guard
            .get_mut(session_id.trim())
            .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
        let res = session
            .ws
            .call("Page.captureScreenshot", json!({ "format": "png" }))?;
        let data = res
            .get("data")
            .and_then(Value::as_str)
            .ok_or_else(|| "Browser screenshot returned no PNG data.".to_string())?
            .to_string();
        let bytes_len = data.len();
        if bytes_len > MAX_WS_FRAME_BYTES {
            return Err("Screenshot exceeded the 8 MiB safety cap.".to_string());
        }
        Ok((data, bytes_len))
    }

    pub(crate) fn agent_run_action(
        &self,
        session_id: &str,
        action_kind: &str,
        selector: &str,
        value: &str,
    ) -> Result<Value, String> {
        let script = build_action_script(action_kind, selector, value)?;
        let mut guard = self
            .sessions
            .lock()
            .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
        let session = guard
            .get_mut(session_id.trim())
            .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
        let output = eval_string_expression(&mut session.ws, &script)?;
        Ok(json!({
            "sessionId": session_id.trim(),
            "actionKind": action_kind,
            "output": output,
            "untrustedContent": true,
        }))
    }
}

fn find_chromium_binary() -> Option<(&'static str, PathBuf)> {
    let candidates: [(&'static str, &str); 3] = [
        (
            "Microsoft Edge",
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        ),
        (
            "Microsoft Edge",
            r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        ),
        (
            "Google Chrome",
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        ),
    ];
    for (name, path) in candidates {
        let candidate = PathBuf::from(path);
        if candidate.is_file() {
            return Some((name, candidate));
        }
    }
    None
}

fn reserve_loopback_port() -> Result<u16, String> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|error| format!("Could not reserve loopback port for browser: {error}"))?;
    let port = listener
        .local_addr()
        .map_err(|error| format!("Could not read reserved port: {error}"))?
        .port();
    Ok(port)
}

fn extract_ws_path(ws_url: &str, expected_port: u16) -> Result<String, String> {
    let parsed = reqwest::Url::parse(ws_url)
        .map_err(|error| format!("Invalid CDP WebSocket URL: {error}"))?;
    if parsed.scheme() != "ws" {
        return Err("Refused non-ws CDP endpoint.".to_string());
    }
    let host = parsed.host_str().unwrap_or("");
    if host != "127.0.0.1" && host != "localhost" {
        return Err("Refused non-loopback CDP debugger host.".to_string());
    }
    if parsed.port() != Some(expected_port) {
        return Err("CDP debugger port mismatch.".to_string());
    }
    Ok(parsed.path().to_string())
}

async fn discover_page_ws_path(port: u16) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(2))
        .build()
        .map_err(|error| format!("Could not build loopback probe client: {error}"))?;
    let list_url = format!("http://127.0.0.1:{port}/json/list");
    let deadline = Instant::now() + CDP_CONNECT_TIMEOUT;
    loop {
        if Instant::now() > deadline {
            return Err("Timed out waiting for isolated browser DevTools endpoint.".to_string());
        }
        if let Ok(resp) = client.get(&list_url).send().await {
            if let Ok(targets) = resp.json::<Vec<Value>>().await {
                if let Some(ws_url) = targets
                    .iter()
                    .find(|t| t.get("type").and_then(Value::as_str) == Some("page"))
                    .and_then(|t| t.get("webSocketDebuggerUrl"))
                    .and_then(Value::as_str)
                {
                    return extract_ws_path(ws_url, port);
                }
            }
        }
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
}

fn eval_string_expression(ws: &mut CdpWsClient, expression: &str) -> Result<Value, String> {
    let result = ws.call(
        "Runtime.evaluate",
        json!({
            "expression": expression,
            "returnByValue": true,
            "awaitPromise": true
        }),
    )?;
    if let Some(exc) = result.get("exceptionDetails") {
        let desc = exc
            .pointer("/exception/description")
            .and_then(Value::as_str)
            .or_else(|| exc.get("text").and_then(Value::as_str))
            .unwrap_or("JavaScript execution error");
        return Err(desc.chars().take(400).collect());
    }
    Ok(result
        .pointer("/result/value")
        .cloned()
        .unwrap_or(Value::Null))
}

fn build_inspection_script() -> String {
    r#"(() => {
  const esc = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const elements = [];
  const nodes = document.querySelectorAll('a[href], button, input, select, textarea');
  for (let i = 0; i < nodes.length && elements.length < 40; i++) {
    const el = nodes[i];
    const id = el.id ? '#' + CSS.escape(el.id) : '';
    const name = el.getAttribute('name') ? `[name="${el.getAttribute('name').replace(/"/g, '\\"')}"]` : '';
    const selector = id || (el.tagName.toLowerCase() + name) || el.tagName.toLowerCase();
    elements.push({
      tag: el.tagName.toLowerCase(),
      roleOrType: el.getAttribute('type') || el.getAttribute('role') || el.tagName.toLowerCase(),
      text: esc(el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').slice(0, 100),
      selector: selector.slice(0, 180)
    });
  }
  return {
    url: location.href,
    title: document.title || '(untitled)',
    text: esc(document.body ? document.body.innerText : '').slice(0, 16000),
    elements
  };
})()"#
        .to_string()
}

fn build_action_script(action_kind: &str, selector: &str, value: &str) -> Result<String, String> {
    let sel_json = serde_json::to_string(selector)
        .map_err(|error| format!("Could not encode selector: {error}"))?;
    let val_json = serde_json::to_string(value)
        .map_err(|error| format!("Could not encode action value: {error}"))?;
    match action_kind {
        "click" => Ok(format!(
            "(() => {{ const el = document.querySelector({sel_json}); if (!el) throw new Error('Element not found'); el.click(); return {{ clicked: true, tag: el.tagName }}; }})()"
        )),
        "fill" => Ok(format!(
            "(() => {{ const el = document.querySelector({sel_json}); if (!el) throw new Error('Element not found'); el.focus(); el.value = {val_json}; el.dispatchEvent(new Event('input', {{ bubbles: true }})); el.dispatchEvent(new Event('change', {{ bubbles: true }})); return {{ filled: true, tag: el.tagName }}; }})()"
        )),
        "submit" => Ok(format!(
            "(() => {{ const el = document.querySelector({sel_json}); if (!el) throw new Error('Form or element not found'); const form = el.tagName === 'FORM' ? el : el.form; if (form && form.requestSubmit) {{ form.requestSubmit(); return {{ submitted: true }}; }} if (form) {{ form.submit(); return {{ submitted: true }}; }} throw new Error('Target is not inside a form'); }})()"
        )),
        "eval_js" => Ok(value.to_string()),
        _ => Err("Unsupported browser action kind.".to_string()),
    }
}

#[tauri::command]
pub fn browser_get_capabilities() -> BrowserCapabilities {
    let found = find_chromium_binary();
    let (detected_browser, detected_executable_path) = match found {
        Some((name, path)) => (Some(name.to_string()), Some(path.display().to_string())),
        None => (None, None),
    };
    let interactive_ready = detected_browser.is_some();
    let notice = if interactive_ready {
        "Isolated Chromium/Edge CDP automation is available using a separate temporary browser profile (downloads denied, loopback-only debugger, approval-gated click/fill/submit/JS). Read-only HTTP snapshot mode remains available for lightweight fetches."
    } else {
        "Read-only SSRF-hardened HTTP document snapshots are active. No Microsoft Edge or Google Chrome binary was detected for isolated CDP automation."
    };
    BrowserCapabilities {
        snapshot_mode: true,
        interactive_automation_ready: interactive_ready,
        detected_browser,
        detected_executable_path,
        supported_features: if interactive_ready {
            vec![
                "https_only_or_explicit_loopback",
                "dns_pinned_ssrf_blocking",
                "redirect_downgrade_blocking",
                "bounded_2mib_document_snapshot",
                "isolated_cdp_browser_profile",
                "javascript_execution_approval_gated",
                "dom_click_fill_submit_approval_gated",
                "browser_screenshot_capture",
                "console_and_network_inspection",
                "downloads_denied_policy",
            ]
        } else {
            vec![
                "https_only_or_explicit_loopback",
                "dns_pinned_ssrf_blocking",
                "redirect_downgrade_blocking",
                "bounded_2mib_document_snapshot",
                "script_stripping_untrusted_isolation",
                "navigation_history_audit",
            ]
        },
        unsupported_features: if interactive_ready {
            vec!["silent_downloads", "unapproved_dom_mutations"]
        } else {
            vec![
                "isolated_cdp_browser_profile",
                "javascript_execution",
                "dom_click_fill_submit",
                "browser_screenshot_capture",
                "console_and_network_inspection",
            ]
        },
        notice: notice.to_string(),
    }
}

#[tauri::command]
pub async fn browser_cdp_start_session(
    state: State<'_, BrowserRuntimeState>,
    input: CdpStartInput,
) -> Result<CdpSessionInfo, String> {
    let (validated_url, origin) = validate_remote_url(&input.url, input.allow_loopback)?;
    let (browser_name, executable) = find_chromium_binary().ok_or_else(|| {
        "No Microsoft Edge or Google Chrome binary was found for isolated CDP automation."
            .to_string()
    })?;
    let port = reserve_loopback_port()?;
    let session_id = Uuid::new_v4().to_string();
    let profile_dir = if input.persist_profile {
        std::env::temp_dir().join("xyloraq-cdp-persistent-profile")
    } else {
        std::env::temp_dir().join(format!("xyloraq-cdp-{session_id}"))
    };
    fs::create_dir_all(&profile_dir)
        .map_err(|error| format!("Could not create isolated browser profile dir: {error}"))?;

    let mut cmd = Command::new(&executable);
    cmd.arg("--remote-debugging-address=127.0.0.1")
        .arg(format!("--remote-debugging-port={port}"))
        .arg(format!("--user-data-dir={}", profile_dir.display()))
        .arg("--no-first-run")
        .arg("--no-default-browser-check")
        .arg("--disable-extensions")
        .arg("--disable-background-networking")
        .arg("--disable-sync")
        .arg("--disable-component-update")
        .arg("--window-size=1280,800");
    if input.headless {
        cmd.arg("--headless=new");
    }
    cmd.arg("about:blank")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let mut child = cmd
        .spawn()
        .map_err(|error| format!("Could not launch isolated {browser_name}: {error}"))?;

    let ws_path = match discover_page_ws_path(port).await {
        Ok(path) => path,
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            if !input.persist_profile {
                let _ = fs::remove_dir_all(&profile_dir);
            }
            return Err(error);
        }
    };

    let mut ws = match CdpWsClient::connect_loopback(port, &ws_path) {
        Ok(client) => client,
        Err(error) => {
            let _ = child.kill();
            let _ = child.wait();
            if !input.persist_profile {
                let _ = fs::remove_dir_all(&profile_dir);
            }
            return Err(error);
        }
    };

    let _ = ws.call("Page.enable", json!({}));
    let _ = ws.call("Runtime.enable", json!({}));
    let _ = ws.call("Network.enable", json!({}));
    let _ = ws.call("Log.enable", json!({}));
    let _ = ws.call("Browser.setDownloadBehavior", json!({ "behavior": "deny" }));
    ws.call("Page.navigate", json!({ "url": validated_url.as_str() }))?;
    tokio::time::sleep(Duration::from_millis(600)).await;
    let title = eval_string_expression(&mut ws, "document.title || '(untitled)'")
        .ok()
        .and_then(|v| v.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| "(untitled)".to_string());

    let session = ManagedCdpSession {
        browser_name: browser_name.to_string(),
        headless: input.headless,
        persist_profile: input.persist_profile,
        allow_loopback: input.allow_loopback,
        profile_dir,
        current_url: validated_url.to_string(),
        origin: origin.clone(),
        child,
        ws,
    };
    state
        .sessions
        .lock()
        .map_err(|_| "Browser runtime registry unavailable.".to_string())?
        .insert(session_id.clone(), session);

    Ok(CdpSessionInfo {
        session_id,
        browser_name: browser_name.to_string(),
        headless: input.headless,
        persist_profile: input.persist_profile,
        allow_loopback: input.allow_loopback,
        current_url: validated_url.to_string(),
        origin,
        title,
        untrusted_content: true,
        security_notice: "Isolated browser content is untrusted data. Click, fill, submit, and JavaScript actions require explicit single-use approvals. Downloads are denied.".to_string(),
    })
}

#[tauri::command]
pub async fn browser_cdp_navigate(
    state: State<'_, BrowserRuntimeState>,
    session_id: String,
    url: String,
    allow_loopback: bool,
) -> Result<CdpSessionInfo, String> {
    let (validated_url, origin) = validate_remote_url(&url, allow_loopback)?;
    let mut guard = state
        .sessions
        .lock()
        .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
    let session = guard
        .get_mut(session_id.trim())
        .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
    session
        .ws
        .call("Page.navigate", json!({ "url": validated_url.as_str() }))?;
    session.current_url = validated_url.to_string();
    session.origin = origin.clone();
    session.allow_loopback = allow_loopback;
    std::thread::sleep(Duration::from_millis(500));
    let title = eval_string_expression(&mut session.ws, "document.title || '(untitled)'")
        .ok()
        .and_then(|v| v.as_str().map(ToOwned::to_owned))
        .unwrap_or_else(|| "(untitled)".to_string());
    Ok(CdpSessionInfo {
        session_id,
        browser_name: session.browser_name.clone(),
        headless: session.headless,
        persist_profile: session.persist_profile,
        allow_loopback: session.allow_loopback,
        current_url: session.current_url.clone(),
        origin,
        title,
        untrusted_content: true,
        security_notice: "Isolated browser content is untrusted data. Downloads are denied."
            .to_string(),
    })
}

#[tauri::command]
pub async fn browser_cdp_inspect(
    state: State<'_, BrowserRuntimeState>,
    session_id: String,
) -> Result<CdpInspectionResult, String> {
    let mut guard = state
        .sessions
        .lock()
        .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
    let session = guard
        .get_mut(session_id.trim())
        .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
    let val = eval_string_expression(&mut session.ws, &build_inspection_script())?;
    let url = val
        .get("url")
        .and_then(Value::as_str)
        .unwrap_or(&session.current_url)
        .to_string();
    let title = val
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("(untitled)")
        .to_string();
    let text_excerpt: String = val
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or("")
        .chars()
        .take(MAX_CDP_TEXT_CHARS)
        .collect();
    let elements = val
        .get("elements")
        .and_then(Value::as_array)
        .map(|arr| {
            arr.iter()
                .take(MAX_CDP_ELEMENTS)
                .map(|item| CdpInteractiveElement {
                    tag: item
                        .get("tag")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                    role_or_type: item
                        .get("roleOrType")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                    text: item
                        .get("text")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                    selector: item
                        .get("selector")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                })
                .collect()
        })
        .unwrap_or_default();
    let origin = reqwest::Url::parse(&url)
        .map(|u| u.origin().ascii_serialization())
        .unwrap_or_else(|_| session.origin.clone());
    session.current_url = url.clone();
    session.origin = origin.clone();

    Ok(CdpInspectionResult {
        session_id,
        url,
        origin,
        title,
        text_excerpt,
        elements,
        console_logs: session.ws.console_logs.iter().cloned().collect(),
        network_events: session.ws.network_events.iter().cloned().collect(),
        untrusted_content: true,
        security_notice: "DOM text, console logs, and network events are untrusted website data."
            .to_string(),
    })
}

#[tauri::command]
pub async fn browser_cdp_screenshot(
    state: State<'_, BrowserRuntimeState>,
    session_id: String,
) -> Result<CdpScreenshotResult, String> {
    let mut guard = state
        .sessions
        .lock()
        .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
    let session = guard
        .get_mut(session_id.trim())
        .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
    let res = session
        .ws
        .call("Page.captureScreenshot", json!({ "format": "png" }))?;
    let data = res
        .get("data")
        .and_then(Value::as_str)
        .ok_or_else(|| "Browser screenshot returned no PNG data.".to_string())?
        .to_string();
    let bytes_len = data.len();
    if bytes_len > MAX_WS_FRAME_BYTES {
        return Err("Screenshot exceeded the 8 MiB safety cap.".to_string());
    }
    Ok(CdpScreenshotResult {
        session_id,
        mime_type: "image/png".to_string(),
        base64_data: data,
        bytes_len,
    })
}

#[tauri::command]
pub async fn browser_cdp_prepare_action(
    database: State<'_, DatabaseState>,
    input: CdpPrepareActionInput,
) -> Result<String, String> {
    if !matches!(
        input.action_kind.as_str(),
        "click" | "fill" | "submit" | "eval_js"
    ) {
        return Err("Action kind must be click, fill, submit, or eval_js.".to_string());
    }
    if input.selector.len() > 512 || input.value.len() > 4096 {
        return Err("Action selector or value exceeds safety length limit.".to_string());
    }
    if matches!(input.action_kind.as_str(), "click" | "fill" | "submit")
        && input.selector.trim().is_empty()
    {
        return Err("A CSS selector is required for click, fill, and submit actions.".to_string());
    }
    if input.action_kind == "eval_js" && input.value.trim().is_empty() {
        return Err("JavaScript expression is required for eval_js.".to_string());
    }
    let approval_id = Uuid::new_v4().to_string();
    let pool = database.pool().await?;
    sqlx::query(
        "INSERT INTO browser_action_approvals (id, session_id, action_kind, selector, action_value, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?)",
    )
    .bind(&approval_id)
    .bind(input.session_id.trim())
    .bind(&input.action_kind)
    .bind(input.selector.trim())
    .bind(&input.value)
    .bind(now_ms())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not record browser action approval: {error}"))?;
    Ok(approval_id)
}

#[tauri::command]
pub async fn browser_cdp_approve_action(
    database: State<'_, DatabaseState>,
    approval_id: String,
    approved: bool,
) -> Result<(), String> {
    let next_status = if approved { "approved" } else { "denied" };
    let pool = database.pool().await?;
    let updated = sqlx::query(
        "UPDATE browser_action_approvals SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
    )
    .bind(next_status)
    .bind(now_ms())
    .bind(approval_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not decide browser action approval: {error}"))?;
    if updated.rows_affected() != 1 {
        return Err("Browser action approval is missing or already decided.".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn browser_cdp_execute_action(
    database: State<'_, DatabaseState>,
    state: State<'_, BrowserRuntimeState>,
    approval_id: String,
    session_id: String,
    action_kind: String,
    selector: String,
    value: String,
) -> Result<CdpActionResult, String> {
    let pool = database.pool().await?;
    let row: Option<(String, String, String, String, String)> = sqlx::query_as(
        "SELECT session_id, action_kind, selector, action_value, status FROM browser_action_approvals WHERE id = ?",
    )
    .bind(approval_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not load browser action approval: {error}"))?;
    let Some((stored_session, stored_kind, stored_selector, stored_value, stored_status)) = row
    else {
        return Err("Browser action approval ID was not found.".to_string());
    };
    if stored_status != "approved" {
        return Err(format!(
            "Browser action approval cannot execute (status is '{stored_status}')."
        ));
    }
    if stored_session != session_id.trim()
        || stored_kind != action_kind.trim()
        || stored_selector != selector.trim()
        || stored_value != value
    {
        return Err(
            "Browser action approval does not match the exact session, action, selector, and value."
                .to_string(),
        );
    }
    let claimed = sqlx::query(
        "UPDATE browser_action_approvals SET status = 'running' WHERE id = ? AND status = 'approved'",
    )
    .bind(approval_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not claim single-use browser action approval: {error}"))?;
    if claimed.rows_affected() != 1 {
        return Err("Browser action approval was already used.".to_string());
    }

    let script = build_action_script(action_kind.trim(), selector.trim(), &value)?;
    let outcome = {
        let mut guard = state
            .sessions
            .lock()
            .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
        let session = guard
            .get_mut(session_id.trim())
            .ok_or_else(|| "Isolated browser session was not found.".to_string())?;
        eval_string_expression(&mut session.ws, &script)
    };
    let finished_at = now_ms();
    match outcome {
        Ok(val) => {
            let output_json = serde_json::to_string(&val).unwrap_or_else(|_| "null".to_string());
            let _ = sqlx::query(
                "UPDATE browser_action_approvals SET status = 'succeeded', result_json = ?, finished_at = ? WHERE id = ?",
            )
            .bind(&output_json)
            .bind(finished_at)
            .bind(approval_id.trim())
            .execute(pool)
            .await;
            Ok(CdpActionResult {
                approval_id,
                session_id,
                action_kind,
                status: "succeeded".to_string(),
                output_json,
                untrusted_content: true,
            })
        }
        Err(error) => {
            let _ = sqlx::query(
                "UPDATE browser_action_approvals SET status = 'failed', error_message = ?, finished_at = ? WHERE id = ?",
            )
            .bind(error.chars().take(1000).collect::<String>())
            .bind(finished_at)
            .bind(approval_id.trim())
            .execute(pool)
            .await;
            Err(error)
        }
    }
}

#[tauri::command]
pub async fn browser_cdp_close_session(
    state: State<'_, BrowserRuntimeState>,
    session_id: String,
) -> Result<(), String> {
    let mut guard = state
        .sessions
        .lock()
        .map_err(|_| "Browser runtime registry unavailable.".to_string())?;
    guard.remove(session_id.trim());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_browser_capabilities_and_validates_loopback_ws() {
        let caps = browser_get_capabilities();
        assert!(caps.snapshot_mode);
        assert!(caps
            .supported_features
            .contains(&"dns_pinned_ssrf_blocking"));
        assert!(extract_ws_path("ws://127.0.0.1:9222/devtools/page/abc", 9222).is_ok());
        assert!(extract_ws_path("ws://evil.example.com:9222/devtools/page/abc", 9222).is_err());
        assert!(extract_ws_path("ws://127.0.0.1:9999/devtools/page/abc", 9222).is_err());
    }

    #[test]
    fn builds_safe_action_scripts_and_rejects_unknown_kinds() {
        let click = build_action_script("click", "#submit-btn", "").unwrap();
        assert!(click.contains("#submit-btn"));
        let fill = build_action_script("fill", "input[name=q]", "hello").unwrap();
        assert!(fill.contains("hello"));
        assert!(build_action_script("delete_everything", "#x", "").is_err());
    }
}
