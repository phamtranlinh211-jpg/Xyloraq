use std::path::PathBuf;

use serde::Serialize;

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

#[tauri::command]
pub fn browser_get_capabilities() -> BrowserCapabilities {
    let found = find_chromium_binary();
    let (detected_browser, detected_executable_path) = match found {
        Some((name, path)) => (Some(name.to_string()), Some(path.display().to_string())),
        None => (None, None),
    };
    let notice = if detected_browser.is_some() {
        "Read-only SSRF-hardened HTTP document snapshots are active. Full isolated CDP interactive browser automation (JavaScript execution, click/fill/submit, screenshots, console/network inspection) is not enabled in this release."
    } else {
        "Read-only SSRF-hardened HTTP document snapshots are active. No Chromium/Edge browser binary was detected for future isolated CDP automation."
    };
    BrowserCapabilities {
        snapshot_mode: true,
        interactive_automation_ready: false,
        detected_browser,
        detected_executable_path,
        supported_features: vec![
            "https_only_or_explicit_loopback",
            "dns_pinned_ssrf_blocking",
            "redirect_downgrade_blocking",
            "bounded_2mib_document_snapshot",
            "script_stripping_untrusted_isolation",
            "navigation_history_audit",
        ],
        unsupported_features: vec![
            "javascript_execution",
            "dom_click_fill_submit",
            "browser_screenshot_capture",
            "console_and_network_inspection",
            "isolated_cdp_login_profile",
        ],
        notice: notice.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_honest_snapshot_only_capabilities() {
        let caps = browser_get_capabilities();
        assert!(caps.snapshot_mode);
        assert!(!caps.interactive_automation_ready);
        assert!(caps
            .unsupported_features
            .contains(&"javascript_execution"));
        assert!(caps
            .supported_features
            .contains(&"dns_pinned_ssrf_blocking"));
    }
}
