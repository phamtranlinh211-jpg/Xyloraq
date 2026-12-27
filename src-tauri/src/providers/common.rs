use std::time::Duration;

use futures_util::StreamExt;
use reqwest::Client;
use serde::de::DeserializeOwned;
use serde_json::Value;
use tauri::{AppHandle, Emitter};
use tokio_util::sync::CancellationToken;

use super::types::{classify_status, ProviderError, ProviderId};

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct StreamDelta<'a> {
    request_id: &'a str,
    delta: &'a str,
}

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct StreamComplete<'a> {
    request_id: &'a str,
    response_id: Option<&'a str>,
}

pub fn emit_delta(app: &AppHandle, request_id: &str, delta: &str) {
    if !delta.is_empty() {
        let _ = app.emit("assistant-stream-delta", StreamDelta { request_id, delta });
    }
}

pub fn emit_complete(app: &AppHandle, request_id: &str, response_id: Option<&str>) {
    let _ = app.emit(
        "assistant-stream-complete",
        StreamComplete {
            request_id,
            response_id,
        },
    );
}

pub fn ensure_body_limit(
    provider: ProviderId,
    actual: usize,
    limit: usize,
) -> Result<(), ProviderError> {
    if actual > limit {
        return Err(ProviderError::new(
            provider,
            super::types::ProviderErrorKind::InvalidRequest,
            format!(
                "Provider response exceeded Xyloraq's {} byte safety limit.",
                limit
            ),
        ));
    }
    Ok(())
}

/// Read a successful JSON response with a strict byte limit before deserialization.
pub async fn read_json_bounded<T: DeserializeOwned>(
    provider: ProviderId,
    response: reqwest::Response,
    limit: usize,
) -> Result<T, ProviderError> {
    if let Some(length) = response.content_length() {
        if length > limit as u64 {
            return Err(ProviderError::new(
                provider,
                super::types::ProviderErrorKind::InvalidRequest,
                format!(
                    "Provider JSON response exceeded Xyloraq's {} byte safety limit.",
                    limit
                ),
            ));
        }
    }

    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| network_error(provider, &error))?;
        let next_len = body.len().saturating_add(chunk.len());
        ensure_body_limit(provider, next_len, limit)?;
        body.extend_from_slice(&chunk);
    }

    serde_json::from_slice(&body).map_err(|error| {
        ProviderError::new(
            provider,
            super::types::ProviderErrorKind::ProviderUnavailable,
            format!("Provider returned invalid JSON: {error}"),
        )
    })
}

pub async fn read_http_error(provider: ProviderId, response: reqwest::Response) -> ProviderError {
    const MAX_ERROR_BODY_BYTES: usize = 64 * 1024;
    let status = response.status();
    let mut stream = response.bytes_stream();
    let mut body = Vec::new();
    while let Some(chunk) = stream.next().await {
        let Ok(chunk) = chunk else {
            break;
        };
        let remaining = MAX_ERROR_BODY_BYTES.saturating_sub(body.len());
        if remaining == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..chunk.len().min(remaining)]);
        if body.len() >= MAX_ERROR_BODY_BYTES {
            break;
        }
    }
    let body = String::from_utf8_lossy(&body);
    let value = serde_json::from_str::<Value>(&body).ok();
    let message = value
        .as_ref()
        .and_then(|value| {
            value
                .pointer("/error/message")
                .or_else(|| value.pointer("/error/error/message"))
                .or_else(|| value.pointer("/message"))
                .or_else(|| value.pointer("/error"))
        })
        .and_then(|value| value.as_str())
        .unwrap_or("The provider rejected the request.")
        .to_string();
    let code = value
        .as_ref()
        .and_then(|value| {
            value
                .pointer("/error/code")
                .or_else(|| value.pointer("/error/type"))
                .or_else(|| value.pointer("/error/error_code"))
                .or_else(|| value.pointer("/code"))
        })
        .map(|value| {
            value
                .as_str()
                .map(ToString::to_string)
                .unwrap_or_else(|| value.to_string())
        });
    classify_status(provider, status, code.as_deref(), message)
}

pub fn network_error(provider: ProviderId, error: &reqwest::Error) -> ProviderError {
    let mut value = if error.is_timeout() {
        ProviderError::new(
            provider,
            super::types::ProviderErrorKind::Timeout,
            "The provider request timed out. Check the connection and try again.",
        )
    } else {
        ProviderError::new(
            provider,
            super::types::ProviderErrorKind::Network,
            "Could not connect to the provider. Check Internet, DNS and proxy settings.",
        )
    };
    value.http_status = error.status().map(|status| status.as_u16());
    value
}

/// Consume a bounded SSE stream. The callback receives each complete `data:` payload
/// and sets `finished` when it sees a provider-specific terminal event.
pub async fn consume_sse<F>(
    provider: ProviderId,
    client: &Client,
    response: reqwest::Response,
    cancellation: CancellationToken,
    mut on_data: F,
) -> Result<(), ProviderError>
where
    F: FnMut(&str, &mut bool) -> Result<(), ProviderError>,
{
    const MAX_BUFFER_BYTES: usize = 2 * 1024 * 1024;
    let mut stream = response.bytes_stream();
    let mut buffer = Vec::<u8>::new();
    let mut data_lines = Vec::<String>::new();
    let mut event_bytes = 0usize;
    let mut finished = false;

    loop {
        let next = tokio::select! {
            _ = cancellation.cancelled() => return Err(ProviderError::cancelled(provider)),
            chunk = stream.next() => chunk,
        };
        let Some(chunk_result) = next else {
            break;
        };
        let chunk = chunk_result.map_err(|error| network_error(provider, &error))?;
        buffer.extend_from_slice(&chunk);
        if buffer.len() > MAX_BUFFER_BYTES {
            return Err(ProviderError::new(
                provider,
                super::types::ProviderErrorKind::InvalidRequest,
                "Provider SSE buffer exceeded the 2 MiB safety limit.",
            ));
        }

        while let Some(newline) = buffer.iter().position(|byte| *byte == b'\n') {
            let mut line = buffer.drain(..=newline).collect::<Vec<u8>>();
            line.pop();
            if line.last() == Some(&b'\r') {
                line.pop();
            }
            if line.is_empty() {
                if !data_lines.is_empty() {
                    let data = data_lines.join("\n");
                    data_lines.clear();
                    event_bytes = 0;
                    if data == "[DONE]" {
                        finished = true;
                        break;
                    }
                    on_data(&data, &mut finished)?;
                    if finished {
                        break;
                    }
                }
                continue;
            }
            if line.starts_with(b":") {
                continue;
            }
            if let Some(raw) = line.strip_prefix(b"data:") {
                event_bytes = event_bytes.saturating_add(raw.len());
                if event_bytes > MAX_BUFFER_BYTES {
                    return Err(ProviderError::new(
                        provider,
                        super::types::ProviderErrorKind::InvalidRequest,
                        "A provider SSE event exceeded the 2 MiB safety limit.",
                    ));
                }
                let value = String::from_utf8_lossy(raw).trim().to_string();
                data_lines.push(value);
            }
        }
        if finished {
            break;
        }
    }

    if !finished && !data_lines.is_empty() {
        let data = data_lines.join("\n");
        if data == "[DONE]" {
            finished = true;
        } else {
            on_data(&data, &mut finished)?;
        }
    }

    if !finished {
        return Err(ProviderError::new(provider, super::types::ProviderErrorKind::ProviderUnavailable, "The provider stream ended before its completion event. The partial answer may be incomplete."));
    }
    let _ = client; // Keep the call signature symmetric for adapters and future shared instrumentation.
    Ok(())
}

pub fn validate_base_url(provider: ProviderId, input: &str) -> Result<String, String> {
    let value = input.trim().trim_end_matches('/');
    if value.is_empty() || value.len() > 500 {
        return Err("Enter a valid provider API base URL.".to_string());
    }
    let parsed =
        reqwest::Url::parse(value).map_err(|_| "The provider base URL is invalid.".to_string())?;
    if !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(
            "The provider base URL must not contain credentials, query parameters or fragments."
                .to_string(),
        );
    }
    let scheme_ok = parsed.scheme() == "https";
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let local_http = parsed.scheme() == "http"
        && (host == "localhost" || host == "127.0.0.1" || host == "[::1]");
    if !scheme_ok && !local_http {
        return Err(
            "Provider endpoints must use HTTPS. HTTP is allowed only for localhost endpoints."
                .to_string(),
        );
    }
    if provider != ProviderId::Custom
        && !matches!(provider, ProviderId::Groq | ProviderId::Openrouter)
    {
        return Err("A custom base URL is not allowed for this provider.".to_string());
    }
    Ok(value.to_string())
}

pub fn default_base_url(provider: ProviderId) -> Option<&'static str> {
    match provider {
        ProviderId::Openai => Some("https://api.openai.com/v1"),
        ProviderId::Gemini => Some("https://generativelanguage.googleapis.com/v1beta"),
        ProviderId::Anthropic => Some("https://api.anthropic.com"),
        ProviderId::Groq => Some("https://api.groq.com/openai/v1"),
        ProviderId::Openrouter => Some("https://openrouter.ai/api/v1"),
        ProviderId::Custom => None,
    }
}

pub fn bounded_page_limit() -> Duration {
    Duration::from_secs(40)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::providers::types::ProviderId;

    #[test]
    fn custom_http_is_only_allowed_for_loopback() {
        assert!(validate_base_url(ProviderId::Custom, "http://127.0.0.1:11434/v1").is_ok());
        assert!(validate_base_url(ProviderId::Custom, "http://example.com/v1").is_err());
        assert!(validate_base_url(ProviderId::Custom, "https://example.com/v1").is_ok());
    }

    #[test]
    fn custom_url_rejects_embedded_credentials() {
        assert!(validate_base_url(ProviderId::Custom, "https://user:pass@example.com/v1").is_err());
    }

    #[test]
    fn provider_json_body_limit_is_enforced() {
        assert!(ensure_body_limit(ProviderId::Openrouter, 10, 10).is_ok());
        assert!(ensure_body_limit(ProviderId::Openrouter, 11, 10).is_err());
    }
}
