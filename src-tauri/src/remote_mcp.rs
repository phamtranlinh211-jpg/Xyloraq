use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::header::{ACCEPT, AUTHORIZATION, CONTENT_TYPE, LOCATION};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::FromRow;
use tauri::State;
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::{
    browser::{build_pinned_http_client, read_body_bounded, validate_remote_url},
    credentials,
    storage::DatabaseState,
};

const MAX_REMOTE_MCP_BODY_BYTES: usize = 512 * 1024;
const MAX_REMOTE_MCP_TOOLS: usize = 200;
const REMOTE_MCP_TIMEOUT: Duration = Duration::from_secs(30);
const REMOTE_MCP_CALL_TIMEOUT: Duration = Duration::from_secs(90);

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64
}

#[derive(Debug, Clone, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMcpEndpointRecord {
    pub server_id: String,
    pub name: String,
    pub endpoint_url: String,
    pub allowed_origin: String,
    pub allow_loopback: bool,
    pub credential_key: Option<String>,
    pub has_credential: bool,
    pub enabled: bool,
    pub trusted: bool,
    pub protocol_version: Option<String>,
    pub last_connected_at: Option<i64>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveRemoteMcpServerInput {
    pub name: String,
    pub endpoint_url: String,
    #[serde(default)]
    pub allow_loopback: bool,
    pub bearer_token: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteMcpToolCallResult {
    pub server_id: String,
    pub tool_name: String,
    pub result_json: String,
    pub untrusted_data: bool,
}

fn extract_json_rpc_payload(content_type: &str, body: &str) -> Result<Value, String> {
    if body.len() > MAX_REMOTE_MCP_BODY_BYTES {
        return Err("Remote MCP response exceeded the 512 KiB safety cap.".to_string());
    }
    if content_type.contains("text/event-stream") {
        let mut last_data = None;
        for line in body.lines() {
            let trimmed = line.trim();
            if let Some(data) = trimmed.strip_prefix("data:") {
                let candidate = data.trim();
                if !candidate.is_empty() && candidate != "[DONE]" {
                    last_data = Some(candidate);
                }
            }
        }
        let payload = last_data.ok_or_else(|| {
            "Remote MCP SSE response contained no JSON-RPC data payload.".to_string()
        })?;
        return serde_json::from_str::<Value>(payload)
            .map_err(|error| format!("Invalid remote MCP SSE JSON payload: {error}"));
    }
    serde_json::from_str::<Value>(body)
        .map_err(|error| format!("Invalid remote MCP JSON response: {error}"))
}

async fn send_json_rpc_request(
    endpoint_url: &str,
    allowed_origin: &str,
    allow_loopback: bool,
    credential_key: Option<&str>,
    session_id: Option<&str>,
    timeout: Duration,
    method: &str,
    params: Value,
) -> Result<(Value, Option<String>), String> {
    let (validated_url, origin) = validate_remote_url(endpoint_url, allow_loopback)?;
    if origin != allowed_origin {
        return Err(format!(
            "Remote MCP origin mismatch: expected pinned origin '{allowed_origin}', got '{origin}'."
        ));
    }
    let client = build_pinned_http_client(
        &validated_url,
        allow_loopback,
        timeout,
        "Xyloraq-MCP-Client/1.0",
    )
    .await?;
    let body = json!({
        "jsonrpc": "2.0",
        "id": Uuid::new_v4().to_string(),
        "method": method,
        "params": params,
    });
    let mut request = client
        .post(validated_url.clone())
        .header(ACCEPT, "application/json, text/event-stream")
        .header(CONTENT_TYPE, "application/json")
        .json(&body);
    if let Some(session_id) = session_id.filter(|v| !v.trim().is_empty()) {
        request = request.header("Mcp-Session-Id", session_id.trim());
    }
    if let Some(key) = credential_key.filter(|v| !v.trim().is_empty()) {
        if let Some(token) = credentials::get_remote_mcp_token_optional(key)? {
            request = request.header(AUTHORIZATION, format!("Bearer {}", token.as_str()));
        }
    }
    let response = request
        .send()
        .await
        .map_err(|error| format!("Remote MCP request failed: {error}"))?;
    if response.status().is_redirection() {
        let loc = response
            .headers()
            .get(LOCATION)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("(unknown)");
        return Err(format!(
            "Remote MCP refused cross-hop redirect to '{loc}'. Configure the exact canonical endpoint URL."
        ));
    }
    if !response.status().is_success() {
        return Err(format!(
            "Remote MCP endpoint returned HTTP {}.",
            response.status().as_u16()
        ));
    }
    let next_session_id = response
        .headers()
        .get("mcp-session-id")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && s.len() <= 256);
    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/json")
        .to_ascii_lowercase();
    let bytes = read_body_bounded(
        response,
        MAX_REMOTE_MCP_BODY_BYTES,
        "Remote MCP response body",
    )
    .await?;
    let text = String::from_utf8(bytes.to_vec())
        .map_err(|_| "Remote MCP response is not valid UTF-8.".to_string())?;
    let payload = extract_json_rpc_payload(&content_type, &text)?;
    if let Some(error) = payload.get("error") {
        let msg = error
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("Remote MCP server returned an error.");
        return Err(format!(
            "Remote MCP error: {}",
            msg.chars().take(400).collect::<String>()
        ));
    }
    let result = payload.get("result").cloned().unwrap_or(Value::Null);
    Ok((result, next_session_id))
}

#[tauri::command]
pub async fn save_remote_mcp_server(
    database: State<'_, DatabaseState>,
    input: SaveRemoteMcpServerInput,
) -> Result<RemoteMcpEndpointRecord, String> {
    let name = input.name.trim();
    if name.is_empty() || name.chars().count() > 80 {
        return Err("Remote MCP server name must be 1 to 80 characters.".to_string());
    }
    let (validated_url, origin) = validate_remote_url(&input.endpoint_url, input.allow_loopback)?;
    let server_id = Uuid::new_v4().to_string();
    let credential_key = if let Some(raw_token) = input.bearer_token.as_deref() {
        let trimmed = raw_token.trim();
        if !trimmed.is_empty() {
            let key = format!("srv_{}", server_id.replace('-', ""));
            credentials::save_remote_mcp_token(&key, Zeroizing::new(trimmed.to_string()))?;
            Some(key)
        } else {
            None
        }
    } else {
        None
    };

    let now = now_ms();
    let pool = database.pool().await?;
    let mut tx = pool
        .begin()
        .await
        .map_err(|error| format!("Could not start transaction: {error}"))?;
    // Reuse mcp_servers row with transport='stdio' placeholder? No — keep
    // mcp_servers CHECK intact by storing endpoint in mcp_remote_endpoints
    // and command as "streamable_http::<origin>" so existing stdio connect
    // refuses it unless explicitly launched as remote.
    let command_marker = format!("streamable_http:{origin}");
    sqlx::query(
        "INSERT INTO mcp_servers (id, name, transport, command, args_json, working_directory, env_keys_json, enabled, trusted, created_at, updated_at)
         VALUES (?, ?, 'stdio', ?, '[]', NULL, '[]', 0, 0, ?, ?)",
    )
    .bind(&server_id)
    .bind(name)
    .bind(&command_marker)
    .bind(now)
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|error| {
        if let Some(ref key) = credential_key {
            let _ = credentials::remove_remote_mcp_token(key);
        }
        format!("Could not save remote MCP server: {error}")
    })?;

    sqlx::query(
        "INSERT INTO mcp_remote_endpoints (server_id, endpoint_url, allowed_origin, credential_key, allow_loopback, protocol_version, last_session_id, last_connected_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, ?)",
    )
    .bind(&server_id)
    .bind(validated_url.as_str())
    .bind(&origin)
    .bind(&credential_key)
    .bind(if input.allow_loopback { 1_i64 } else { 0_i64 })
    .bind(now)
    .execute(&mut *tx)
    .await
    .map_err(|error| {
        if let Some(ref key) = credential_key {
            let _ = credentials::remove_remote_mcp_token(key);
        }
        format!("Could not save remote MCP endpoint metadata: {error}")
    })?;
    tx.commit().await.map_err(|error| {
        if let Some(ref key) = credential_key {
            let _ = credentials::remove_remote_mcp_token(key);
        }
        format!("Could not commit remote MCP server: {error}")
    })?;

    Ok(RemoteMcpEndpointRecord {
        server_id,
        name: name.to_string(),
        endpoint_url: validated_url.to_string(),
        allowed_origin: origin,
        allow_loopback: input.allow_loopback,
        has_credential: credential_key.is_some(),
        credential_key,
        enabled: false,
        trusted: false,
        protocol_version: None,
        last_connected_at: None,
        updated_at: now,
    })
}

#[tauri::command]
pub async fn list_remote_mcp_endpoints(
    database: State<'_, DatabaseState>,
) -> Result<Vec<RemoteMcpEndpointRecord>, String> {
    let pool = database.pool().await?;
    let rows = sqlx::query_as::<_, (String, String, String, String, i64, Option<String>, i64, i64, Option<String>, Option<i64>, i64)>(
        "SELECT r.server_id, s.name, r.endpoint_url, r.allowed_origin, r.allow_loopback, r.credential_key, s.enabled, s.trusted, r.protocol_version, r.last_connected_at, r.updated_at
         FROM mcp_remote_endpoints r
         JOIN mcp_servers s ON s.id = r.server_id
         ORDER BY r.updated_at DESC",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not list remote MCP endpoints: {error}"))?;

    Ok(rows
        .into_iter()
        .map(|row| RemoteMcpEndpointRecord {
            server_id: row.0,
            name: row.1,
            endpoint_url: row.2,
            allowed_origin: row.3,
            allow_loopback: row.4 == 1,
            has_credential: row.5.as_deref().is_some_and(|key| {
                credentials::get_remote_mcp_token_optional(key)
                    .ok()
                    .flatten()
                    .is_some()
            }),
            credential_key: row.5,
            enabled: row.6 == 1,
            trusted: row.7 == 1,
            protocol_version: row.8,
            last_connected_at: row.9,
            updated_at: row.10,
        })
        .collect())
}

#[tauri::command]
pub async fn refresh_remote_mcp_tools(
    database: State<'_, DatabaseState>,
    server_id: String,
) -> Result<usize, String> {
    let pool = database.pool().await?;
    let row = sqlx::query_as::<_, (String, String, i64, Option<String>, i64, i64, Option<String>)>(
        "SELECT r.endpoint_url, r.allowed_origin, r.allow_loopback, r.credential_key, s.trusted, s.enabled, r.last_session_id
         FROM mcp_remote_endpoints r JOIN mcp_servers s ON s.id = r.server_id WHERE r.server_id = ?",
    )
    .bind(server_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not load remote MCP endpoint: {error}"))?
    .ok_or_else(|| "Remote MCP endpoint was not found.".to_string())?;
    let (
        endpoint_url,
        allowed_origin,
        allow_loopback,
        credential_key,
        trusted,
        enabled,
        session_id,
    ) = row;
    if trusted != 1 || enabled != 1 {
        return Err("Trust and enable the remote MCP endpoint before connecting or refreshing its tool catalog.".to_string());
    }
    let (init_result, next_session) = send_json_rpc_request(
        &endpoint_url,
        &allowed_origin,
        allow_loopback == 1,
        credential_key.as_deref(),
        session_id.as_deref(),
        REMOTE_MCP_TIMEOUT,
        "initialize",
        json!({
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": { "name": "Xyloraq", "version": env!("CARGO_PKG_VERSION") }
        }),
    )
    .await?;
    let protocol_version = init_result
        .get("protocolVersion")
        .and_then(Value::as_str)
        .map(|s| s.chars().take(32).collect::<String>());
    let effective_session = next_session.or(session_id);
    let (tools_result, final_session) = send_json_rpc_request(
        &endpoint_url,
        &allowed_origin,
        allow_loopback == 1,
        credential_key.as_deref(),
        effective_session.as_deref(),
        REMOTE_MCP_TIMEOUT,
        "tools/list",
        json!({}),
    )
    .await?;
    let tools = tools_result
        .get("tools")
        .and_then(Value::as_array)
        .ok_or_else(|| "Remote MCP tools/list did not return a tools array.".to_string())?;
    let now = now_ms();
    let mut tx = pool
        .begin()
        .await
        .map_err(|error| format!("Could not start transaction: {error}"))?;
    sqlx::query("DELETE FROM mcp_tools WHERE server_id = ?")
        .bind(server_id.trim())
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not clear stale remote MCP tools: {error}"))?;
    let mut stored = 0usize;
    for tool in tools.iter().take(MAX_REMOTE_MCP_TOOLS) {
        let Some(name) = tool.get("name").and_then(Value::as_str) else {
            continue;
        };
        if name.is_empty() || name.len() > 128 {
            continue;
        }
        let title = tool
            .get("title")
            .and_then(Value::as_str)
            .map(|s| s.chars().take(120).collect::<String>());
        let description = tool
            .get("description")
            .and_then(Value::as_str)
            .map(|s| s.chars().take(1024).collect::<String>());
        let schema = tool
            .get("inputSchema")
            .cloned()
            .unwrap_or_else(|| json!({"type": "object", "properties": {}}));
        let schema_json = serde_json::to_string(&schema).unwrap_or_else(|_| "{}".to_string());
        sqlx::query(
            "INSERT INTO mcp_tools (id, server_id, tool_name, title, description, input_schema_json, annotations_json, discovered_at)
             VALUES (?, ?, ?, ?, ?, ?, NULL, ?)",
        )
        .bind(Uuid::new_v4().to_string())
        .bind(server_id.trim())
        .bind(name)
        .bind(title)
        .bind(description)
        .bind(schema_json)
        .bind(now)
        .execute(&mut *tx)
        .await
        .map_err(|error| format!("Could not store remote MCP tool: {error}"))?;
        stored += 1;
    }
    sqlx::query(
        "UPDATE mcp_remote_endpoints SET protocol_version = ?, last_session_id = ?, last_connected_at = ?, updated_at = ? WHERE server_id = ?",
    )
    .bind(protocol_version)
    .bind(final_session.or(effective_session))
    .bind(now)
    .bind(now)
    .bind(server_id.trim())
    .execute(&mut *tx)
    .await
    .map_err(|error| format!("Could not update remote MCP endpoint state: {error}"))?;
    tx.commit()
        .await
        .map_err(|error| format!("Could not commit remote MCP tool refresh: {error}"))?;
    Ok(stored)
}

pub(crate) async fn dispatch_remote_mcp_tool_call(
    pool: &sqlx::SqlitePool,
    server_id: &str,
    tool_name: &str,
    arguments_json: &str,
) -> Result<String, (&'static str, String)> {
    let arguments: Value = serde_json::from_str(arguments_json).map_err(|error| {
        (
            "failed",
            format!("Remote MCP tool arguments must be valid JSON: {error}"),
        )
    })?;
    if !arguments.is_object() {
        return Err((
            "failed",
            "Remote MCP tool arguments must be a JSON object.".to_string(),
        ));
    }
    let row = sqlx::query_as::<_, (String, String, i64, Option<String>, i64, i64, Option<String>)>(
        "SELECT r.endpoint_url, r.allowed_origin, r.allow_loopback, r.credential_key, s.trusted, s.enabled, r.last_session_id
         FROM mcp_remote_endpoints r JOIN mcp_servers s ON s.id = r.server_id WHERE r.server_id = ?",
    )
    .bind(server_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| ("failed", format!("Could not load remote MCP endpoint: {error}")))?
    .ok_or_else(|| ("failed", "Remote MCP endpoint was not found.".to_string()))?;
    let (
        endpoint_url,
        allowed_origin,
        allow_loopback,
        credential_key,
        trusted,
        enabled,
        session_id,
    ) = row;
    if trusted != 1 || enabled != 1 {
        return Err((
            "failed",
            "Remote MCP endpoint is not trusted and enabled; refusing tool call.".to_string(),
        ));
    }
    let (result, _) = send_json_rpc_request(
        &endpoint_url,
        &allowed_origin,
        allow_loopback == 1,
        credential_key.as_deref(),
        session_id.as_deref(),
        REMOTE_MCP_CALL_TIMEOUT,
        "tools/call",
        json!({ "name": tool_name, "arguments": arguments }),
    )
    .await
    .map_err(|error| {
        let status = if error.starts_with("Remote MCP error:")
            || error.starts_with("Remote MCP endpoint returned HTTP ")
            || error.starts_with("Remote MCP origin mismatch:")
            || error.starts_with("Remote MCP refused cross-hop redirect")
        {
            "failed"
        } else {
            "unknown"
        };
        (status, error)
    })?;
    let result_json = serde_json::to_string_pretty(&result).map_err(|error| {
        (
            "unknown",
            format!("Could not serialize remote MCP result: {error}"),
        )
    })?;
    if result_json.len() > MAX_REMOTE_MCP_BODY_BYTES {
        return Err((
            "failed",
            "Remote MCP tool result exceeded the 512 KiB safety cap.".to_string(),
        ));
    }
    Ok(result_json)
}

#[tauri::command]
pub async fn prepare_remote_mcp_tool_approval(
    database: State<'_, DatabaseState>,
    server_id: String,
    tool_name: String,
    arguments_json: String,
) -> Result<String, String> {
    let arguments: Value = serde_json::from_str(&arguments_json)
        .map_err(|error| format!("Remote MCP tool arguments must be valid JSON: {error}"))?;
    if !arguments.is_object() {
        return Err("Remote MCP tool arguments must be a JSON object.".to_string());
    }
    let tool_name = tool_name.trim();
    if tool_name.is_empty() || tool_name.len() > 128 {
        return Err("Remote MCP tool name must be 1 to 128 characters.".to_string());
    }
    let pool = database.pool().await?;
    let row: Option<(i64, i64)> = sqlx::query_as(
        "SELECT s.trusted, s.enabled FROM mcp_remote_endpoints r JOIN mcp_servers s ON s.id = r.server_id WHERE r.server_id = ?",
    )
    .bind(server_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not load remote MCP endpoint: {error}"))?;
    let Some((trusted, enabled)) = row else {
        return Err("Remote MCP endpoint was not found.".to_string());
    };
    if trusted != 1 || enabled != 1 {
        return Err(
            "Trust and enable the remote MCP endpoint before preparing a tool approval."
                .to_string(),
        );
    }
    let tool_exists: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM mcp_tools WHERE server_id = ? AND tool_name = ?")
            .bind(server_id.trim())
            .bind(tool_name)
            .fetch_one(pool)
            .await
            .map_err(|error| format!("Could not verify remote MCP tool catalog: {error}"))?;
    if tool_exists != 1 {
        return Err(format!(
            "Tool '{tool_name}' is not in the synced catalog for this remote MCP server. Sync tools first."
        ));
    }
    let canonical_args = serde_json::to_string(&arguments)
        .map_err(|error| format!("Could not serialize remote MCP arguments: {error}"))?;
    let now = now_ms();
    let approval_id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO mcp_tool_approvals (id, server_id, tool_name, arguments_json, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)",
    )
    .bind(&approval_id)
    .bind(server_id.trim())
    .bind(tool_name)
    .bind(&canonical_args)
    .bind(now)
    .bind(now)
    .execute(pool)
    .await
    .map_err(|error| format!("Could not create remote MCP approval record: {error}"))?;
    Ok(approval_id)
}

async fn claim_single_use_remote_approval(
    pool: &sqlx::SqlitePool,
    approval_id: &str,
    server_id: &str,
    tool_name: &str,
    arguments_json: &str,
    now: i64,
) -> Result<(), String> {
    let expected_args: Value = serde_json::from_str(arguments_json)
        .map_err(|error| format!("Remote MCP tool arguments must be valid JSON: {error}"))?;
    if !expected_args.is_object() {
        return Err("Remote MCP tool arguments must be a JSON object.".to_string());
    }
    let stored: Option<(String, String, String, String)> = sqlx::query_as(
        "SELECT server_id, tool_name, arguments_json, status FROM mcp_tool_approvals WHERE id = ?",
    )
    .bind(approval_id.trim())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not load remote MCP approval: {error}"))?;
    let Some((stored_server, stored_tool, stored_args_raw, stored_status)) = stored else {
        return Err("Remote MCP approval ID was not found. Create and approve an explicit tool approval first.".to_string());
    };
    if stored_status != "approved" {
        return Err(format!(
            "Remote MCP approval ID cannot be used (status is '{stored_status}', expected single-use 'approved')."
        ));
    }
    let stored_args: Value = serde_json::from_str(&stored_args_raw)
        .map_err(|_| "Stored approval arguments are invalid JSON.".to_string())?;
    if stored_server != server_id.trim()
        || stored_tool != tool_name.trim()
        || stored_args != expected_args
    {
        return Err(
            "Remote MCP approval does not match the exact server, tool, and arguments requested."
                .to_string(),
        );
    }
    let claimed = sqlx::query(
        "UPDATE mcp_tool_approvals SET status = 'running', started_at = ?, updated_at = ?
         WHERE id = ? AND status = 'approved'
           AND EXISTS (SELECT 1 FROM mcp_servers s WHERE s.id = mcp_tool_approvals.server_id AND s.enabled = 1 AND s.trusted = 1)",
    )
    .bind(now)
    .bind(now)
    .bind(approval_id.trim())
    .execute(pool)
    .await
    .map_err(|error| format!("Could not claim single-use remote MCP approval: {error}"))?;
    if claimed.rows_affected() != 1 {
        return Err("Remote MCP approval could not be claimed (already used or server trust/enabled was revoked).".to_string());
    }
    Ok(())
}

#[tauri::command]
pub async fn call_remote_mcp_tool(
    database: State<'_, DatabaseState>,
    approval_id: String,
    server_id: String,
    tool_name: String,
    arguments_json: String,
) -> Result<RemoteMcpToolCallResult, String> {
    if approval_id.trim().is_empty() {
        return Err(
            "Remote MCP tool calls require a single-use server-side approval ID; boolean approvals are not accepted."
                .to_string(),
        );
    }
    let pool = database.pool().await?;
    let tool_name = tool_name.trim();
    if tool_name.is_empty() || tool_name.len() > 128 {
        return Err("Remote MCP tool name must be 1 to 128 characters.".to_string());
    }
    let tool_exists: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM mcp_tools WHERE server_id = ? AND tool_name = ?")
            .bind(server_id.trim())
            .bind(tool_name)
            .fetch_one(pool)
            .await
            .map_err(|error| format!("Could not verify remote MCP tool catalog: {error}"))?;
    if tool_exists != 1 {
        return Err(format!(
            "Tool '{tool_name}' is not in the synced catalog for this remote MCP server. Sync tools first."
        ));
    }
    let now = now_ms();
    claim_single_use_remote_approval(
        pool,
        &approval_id,
        &server_id,
        tool_name,
        &arguments_json,
        now,
    )
    .await?;
    let result_json = match dispatch_remote_mcp_tool_call(
        pool,
        &server_id,
        tool_name,
        &arguments_json,
    )
    .await
    {
        Ok(json) => json,
        Err((status, error)) => {
            let finished = now_ms();
            let _ = sqlx::query(
                "UPDATE mcp_tool_approvals SET status = ?, error_message = ?, updated_at = ?, finished_at = ? WHERE id = ?",
            )
            .bind(status)
            .bind(error.chars().take(1000).collect::<String>())
            .bind(finished)
            .bind(finished)
            .bind(approval_id.trim())
            .execute(pool)
            .await;
            return Err(error);
        }
    };
    let finished = now_ms();
    let _ = sqlx::query(
        "UPDATE mcp_tool_approvals SET status = 'succeeded', result_json = ?, updated_at = ?, finished_at = ? WHERE id = ?",
    )
    .bind(&result_json)
    .bind(finished)
    .bind(finished)
    .bind(approval_id.trim())
    .execute(pool)
    .await;
    Ok(RemoteMcpToolCallResult {
        server_id: server_id.trim().to_string(),
        tool_name: tool_name.to_string(),
        result_json,
        untrusted_data: true,
    })
}

#[tauri::command]
pub async fn remove_remote_mcp_server(
    database: State<'_, DatabaseState>,
    server_id: String,
) -> Result<(), String> {
    let pool = database.pool().await?;
    let remote_row: Option<(Option<String>,)> =
        sqlx::query_as("SELECT credential_key FROM mcp_remote_endpoints WHERE server_id = ?")
            .bind(server_id.trim())
            .fetch_optional(pool)
            .await
            .map_err(|error| format!("Could not inspect remote MCP endpoint: {error}"))?;
    let Some((credential_key,)) = remote_row else {
        return Err("Remote MCP endpoint was not found.".to_string());
    };
    if let Some(key) = credential_key.as_deref() {
        let _ = credentials::remove_remote_mcp_token(key);
    }
    sqlx::query("DELETE FROM mcp_servers WHERE id = ?")
        .bind(server_id.trim())
        .execute(pool)
        .await
        .map_err(|error| format!("Could not remove remote MCP server: {error}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_sse_and_json_rpc_payloads() {
        let json_val = extract_json_rpc_payload(
            "application/json",
            r#"{"jsonrpc":"2.0","id":"1","result":{"ok":true}}"#,
        )
        .unwrap();
        assert_eq!(json_val["result"]["ok"], json!(true));
        let sse_val = extract_json_rpc_payload(
            "text/event-stream",
            "event: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":\"1\",\"result\":{\"tools\":[]}}\n\n",
        )
        .unwrap();
        assert_eq!(sse_val["result"]["tools"], json!([]));
    }

    #[tokio::test]
    async fn single_use_approval_enforces_exact_match_and_prevents_replay() {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        let now = now_ms();
        sqlx::query(
            "INSERT INTO mcp_servers (id, name, transport, command, args_json, env_keys_json, enabled, trusted, created_at, updated_at)
             VALUES ('srv-1', 'Remote Demo', 'stdio', 'streamable_http:https://example.com', '[]', '[]', 1, 1, ?, ?)",
        )
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO mcp_tool_approvals (id, server_id, tool_name, arguments_json, status, created_at, updated_at)
             VALUES ('appr-1', 'srv-1', 'echo', '{\"msg\":\"hi\"}', 'approved', ?, ?)",
        )
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

        // Mismatched arguments must fail.
        assert!(claim_single_use_remote_approval(
            &pool,
            "appr-1",
            "srv-1",
            "echo",
            r#"{"msg":"evil"}"#,
            now
        )
        .await
        .is_err());
        // Mismatched tool name must fail.
        assert!(claim_single_use_remote_approval(
            &pool,
            "appr-1",
            "srv-1",
            "other",
            r#"{"msg":"hi"}"#,
            now
        )
        .await
        .is_err());
        // Exact match claims once.
        assert!(claim_single_use_remote_approval(
            &pool,
            "appr-1",
            "srv-1",
            "echo",
            r#"{"msg":"hi"}"#,
            now
        )
        .await
        .is_ok());
        // Replay attempt must fail!
        assert!(claim_single_use_remote_approval(
            &pool,
            "appr-1",
            "srv-1",
            "echo",
            r#"{"msg":"hi"}"#,
            now
        )
        .await
        .is_err());
    }

    #[tokio::test]
    async fn full_remote_mcp_loopback_lifecycle_and_journal() {
        use std::io::{Read, Write};
        use std::net::TcpListener;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let endpoint_url = format!("http://{addr}/mcp");
        let origin = format!("http://{addr}");

        let server = std::thread::spawn(move || {
            for _ in 0..3 {
                let (mut stream, _) = listener.accept().unwrap();
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap();
                let req = String::from_utf8_lossy(&buf[..n]);
                let body = req.split("\r\n\r\n").nth(1).unwrap_or("");
                let parsed: Value = serde_json::from_str(body).unwrap_or(Value::Null);
                let method = parsed.get("method").and_then(Value::as_str).unwrap_or("");
                let id = parsed.get("id").cloned().unwrap_or(json!("0"));
                let result = match method {
                    "initialize" => json!({"protocolVersion": "2025-03-26", "capabilities": {}}),
                    "tools/list" => json!({
                        "tools": [{
                            "name": "echo",
                            "description": "Echoes a test message",
                            "inputSchema": {"type": "object", "properties": {"msg": {"type": "string"}}}
                        }]
                    }),
                    "tools/call" => {
                        let msg = parsed
                            .pointer("/params/arguments/msg")
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        json!({"content": [{"type": "text", "text": format!("echo:{msg}")}]})
                    }
                    _ => json!({}),
                };
                let resp_body = json!({"jsonrpc": "2.0", "id": id, "result": result}).to_string();
                let resp = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nMcp-Session-Id: sess-test-1\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    resp_body.len(),
                    resp_body
                );
                stream.write_all(resp.as_bytes()).unwrap();
                stream.flush().unwrap();
            }
        });

        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        let now = now_ms();

        // 1. Save endpoint untrusted & disabled, then trust & enable.
        sqlx::query(
            "INSERT INTO mcp_servers (id, name, transport, command, args_json, env_keys_json, enabled, trusted, created_at, updated_at)
             VALUES ('srv-live', 'Loopback MCP', 'stdio', ?, '[]', '[]', 1, 1, ?, ?)",
        )
        .bind(format!("streamable_http:{origin}"))
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO mcp_remote_endpoints (server_id, endpoint_url, allowed_origin, credential_key, allow_loopback, updated_at)
             VALUES ('srv-live', ?, ?, NULL, 1, ?)",
        )
        .bind(&endpoint_url)
        .bind(&origin)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

        // 2. Initialize & discover tools over real loopback HTTP.
        let (init_res, session_id) = send_json_rpc_request(
            &endpoint_url,
            &origin,
            true,
            None,
            None,
            REMOTE_MCP_TIMEOUT,
            "initialize",
            json!({"protocolVersion": "2025-03-26", "capabilities": {}}),
        )
        .await
        .unwrap();
        assert_eq!(init_res["protocolVersion"], json!("2025-03-26"));
        assert_eq!(session_id.as_deref(), Some("sess-test-1"));

        let (tools_res, _) = send_json_rpc_request(
            &endpoint_url,
            &origin,
            true,
            None,
            session_id.as_deref(),
            REMOTE_MCP_TIMEOUT,
            "tools/list",
            json!({}),
        )
        .await
        .unwrap();
        let tool_name = tools_res["tools"][0]["name"].as_str().unwrap();
        assert_eq!(tool_name, "echo");

        // 3. Single-use approval -> dispatch -> journal succeeded -> replay blocked.
        let args = r#"{"msg":"hello"}"#;
        sqlx::query(
            "INSERT INTO mcp_tool_approvals (id, server_id, tool_name, arguments_json, status, created_at, updated_at)
             VALUES ('appr-live', 'srv-live', 'echo', ?, 'approved', ?, ?)",
        )
        .bind(args)
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

        claim_single_use_remote_approval(&pool, "appr-live", "srv-live", "echo", args, now)
            .await
            .unwrap();
        let output = dispatch_remote_mcp_tool_call(&pool, "srv-live", "echo", args)
            .await
            .unwrap();
        assert!(output.contains("echo:hello"));
        sqlx::query(
            "UPDATE mcp_tool_approvals SET status = 'succeeded', result_json = ?, finished_at = ?, updated_at = ? WHERE id = 'appr-live'",
        )
        .bind(&output)
        .bind(now)
        .bind(now)
        .execute(&pool)
        .await
        .unwrap();

        let status: String =
            sqlx::query_scalar("SELECT status FROM mcp_tool_approvals WHERE id = 'appr-live'")
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(status, "succeeded");
        assert!(claim_single_use_remote_approval(
            &pool,
            "appr-live",
            "srv-live",
            "echo",
            args,
            now
        )
        .await
        .is_err());

        server.join().unwrap();
    }
}
