pub mod anthropic;
pub mod common;
pub mod compatible;
pub mod gemini;
pub mod openai;
pub mod types;

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sqlx::{Row, SqlitePool};
use tauri::AppHandle;
use tokio_util::sync::CancellationToken;
use zeroize::Zeroizing;

use crate::credentials;
use crate::storage::DatabaseState;

use self::types::{
    CatalogModel, ProviderChatRequest, ProviderError, ProviderErrorKind, ProviderId,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderAccount {
    pub id: String,
    pub provider: String,
    pub label: String,
    pub base_url: String,
    pub is_default: bool,
    pub credential_configured: bool,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveProviderAccountInput {
    pub id: Option<String>,
    pub provider: String,
    pub label: String,
    pub api_key: String,
    pub base_url: Option<String>,
    pub is_default: Option<bool>,
}

#[derive(Debug, Clone)]
pub struct ProviderAccountInternal {
    pub id: String,
    pub provider: ProviderId,
    pub label: String,
    pub base_url: String,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or_default()
}

async fn find_account(
    pool: &SqlitePool,
    provider: ProviderId,
    id: &str,
) -> Result<ProviderAccountInternal, String> {
    let row = sqlx::query(
        "SELECT id, provider, label, base_url FROM provider_accounts WHERE id = ? AND provider = ?",
    )
    .bind(id)
    .bind(provider.as_str())
    .fetch_optional(pool)
    .await
    .map_err(|error| format!("Could not read provider account: {error}"))?
    .ok_or_else(|| "Provider account not found. Refresh Accounts and try again.".to_string())?;

    let stored_provider: String = row.try_get("provider").map_err(|error| error.to_string())?;
    Ok(ProviderAccountInternal {
        id: row.try_get("id").map_err(|error| error.to_string())?,
        provider: ProviderId::parse(&stored_provider)?,
        label: row.try_get("label").map_err(|error| error.to_string())?,
        base_url: row.try_get("base_url").map_err(|error| error.to_string())?,
    })
}

pub async fn list_accounts(database: &DatabaseState) -> Result<Vec<ProviderAccount>, String> {
    let pool = database.pool().await?;
    let rows = sqlx::query(
        "SELECT id, provider, label, base_url, is_default, created_at, updated_at FROM provider_accounts ORDER BY provider, is_default DESC, created_at ASC",
    )
    .fetch_all(pool)
    .await
    .map_err(|error| format!("Could not list provider accounts: {error}"))?;

    let mut accounts = Vec::with_capacity(rows.len());
    for row in rows {
        let id: String = row.try_get("id").map_err(|error| error.to_string())?;
        let provider: String = row.try_get("provider").map_err(|error| error.to_string())?;
        let configured = tauri::async_runtime::spawn_blocking({
            let provider = provider.clone();
            let id = id.clone();
            move || credentials::provider_key_exists(&provider, &id)
        })
        .await
        .map_err(|error| format!("Credential worker failed: {error}"))??;

        accounts.push(ProviderAccount {
            id,
            provider,
            label: row.try_get("label").map_err(|error| error.to_string())?,
            base_url: row.try_get("base_url").map_err(|error| error.to_string())?,
            is_default: row
                .try_get::<i64, _>("is_default")
                .map_err(|error| error.to_string())?
                != 0,
            credential_configured: configured,
            created_at: row
                .try_get("created_at")
                .map_err(|error| error.to_string())?,
            updated_at: row
                .try_get("updated_at")
                .map_err(|error| error.to_string())?,
        });
    }
    Ok(accounts)
}

pub async fn save_account(
    database: &DatabaseState,
    mut input: SaveProviderAccountInput,
) -> Result<ProviderAccount, String> {
    // Zeroize the submitted key before any validation or database operation can return early.
    let api_key = Zeroizing::new(std::mem::take(&mut input.api_key));
    let provider = ProviderId::parse(&input.provider)?;
    let label = input.label.trim().to_string();
    if label.is_empty() || label.len() > 80 {
        return Err("Account name must contain between 1 and 80 characters.".to_string());
    }
    let id = input.id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    if id.trim().is_empty()
        || id.len() > 80
        || !id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '-' || ch == '_')
    {
        return Err("Invalid provider account identifier.".to_string());
    }
    let base_url = if provider == ProviderId::Custom {
        common::validate_base_url(provider, input.base_url.as_deref().unwrap_or_default())?
    } else {
        common::default_base_url(provider)
            .ok_or_else(|| "Provider base URL is not configured.".to_string())?
            .to_string()
    };

    let provider_name = provider.as_str().to_string();
    let credential_provider = provider_name.clone();
    let credential_account = id.clone();
    let previous_key = tauri::async_runtime::spawn_blocking(move || {
        credentials::get_provider_key_optional(&credential_provider, &credential_account)
    })
    .await
    .map_err(|error| format!("Credential worker failed: {error}"))??;

    let pool = database.pool().await?;
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
    let existing = sqlx::query(
        "SELECT created_at, is_default FROM provider_accounts WHERE id = ? AND provider = ?",
    )
    .bind(&id)
    .bind(&provider_name)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(|error| format!("Could not inspect provider account: {error}"))?;
    let exists = existing.is_some();
    let created_at = existing
        .as_ref()
        .and_then(|row| row.try_get::<i64, _>("created_at").ok())
        .unwrap_or_else(now_ms);
    let requested_default = input.is_default.unwrap_or_else(|| {
        existing
            .as_ref()
            .and_then(|row| row.try_get::<i64, _>("is_default").ok())
            .unwrap_or(0)
            != 0
    });
    let timestamp = now_ms();

    if requested_default {
        sqlx::query("UPDATE provider_accounts SET is_default = 0 WHERE provider = ?")
            .bind(&provider_name)
            .execute(&mut *transaction)
            .await
            .map_err(|error| format!("Could not clear the current default account: {error}"))?;
    }

    if exists {
        sqlx::query("UPDATE provider_accounts SET label = ?, base_url = ?, is_default = ?, updated_at = ? WHERE id = ? AND provider = ?")
            .bind(&label)
            .bind(&base_url)
            .bind(if requested_default { 1i64 } else { 0i64 })
            .bind(timestamp)
            .bind(&id)
            .bind(&provider_name)
            .execute(&mut *transaction)
            .await
            .map_err(|error| format!("Could not update provider account: {error}"))?;
    } else {
        sqlx::query("INSERT INTO provider_accounts (id, provider, label, base_url, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
            .bind(&id)
            .bind(&provider_name)
            .bind(&label)
            .bind(&base_url)
            .bind(if requested_default { 1i64 } else { 0i64 })
            .bind(created_at)
            .bind(timestamp)
            .execute(&mut *transaction)
            .await
            .map_err(|error| format!("Could not add provider account: {error}"))?;
    }

    // Save the secret while the metadata transaction is still open. If this fails,
    // dropping the transaction rolls back the metadata changes.
    let save_provider = provider_name.clone();
    let save_account = id.clone();
    let credential_result = tauri::async_runtime::spawn_blocking(move || {
        credentials::save_provider_key(&save_provider, &save_account, api_key)
    })
    .await
    .map_err(|error| format!("Credential worker failed: {error}"))?;
    if let Err(error) = credential_result {
        return Err(error);
    }

    if let Err(commit_error) = transaction.commit().await {
        let restore_provider = provider_name.clone();
        let restore_account = id.clone();
        let restore_result = tauri::async_runtime::spawn_blocking(move || match previous_key {
            Some(previous) => {
                credentials::save_provider_key(&restore_provider, &restore_account, previous)
            }
            None => credentials::remove_provider_key(&restore_provider, &restore_account),
        })
        .await
        .map_err(|error| format!("Credential rollback worker failed: {error}"))?;
        return match restore_result {
            Ok(()) => Err(format!("Could not commit provider account metadata; the previous credential was restored: {commit_error}")),
            Err(restore_error) => Err(format!("Could not commit provider account metadata ({commit_error}) and could not restore the previous credential ({restore_error}). Reopen Accounts and inspect this entry.")),
        };
    }

    Ok(ProviderAccount {
        id,
        provider: provider_name,
        label,
        base_url,
        is_default: requested_default,
        credential_configured: true,
        created_at,
        updated_at: timestamp,
    })
}

pub async fn set_default_account(
    database: &DatabaseState,
    provider_name: &str,
    account_id: &str,
) -> Result<(), String> {
    let provider = ProviderId::parse(provider_name)?;
    let pool = database.pool().await?;
    let _account = find_account(pool, provider, account_id).await?;
    let credential_provider = provider.as_str().to_string();
    let credential_account = account_id.to_string();
    let configured = tauri::async_runtime::spawn_blocking(move || {
        credentials::provider_key_exists(&credential_provider, &credential_account)
    })
    .await
    .map_err(|error| format!("Credential worker failed: {error}"))??;
    if !configured {
        return Err(
            "Save a valid API key for this account before making it the default.".to_string(),
        );
    }
    let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
    sqlx::query("UPDATE provider_accounts SET is_default = 0 WHERE provider = ?")
        .bind(provider.as_str())
        .execute(&mut *transaction)
        .await
        .map_err(|error| format!("Could not clear the current default account: {error}"))?;
    sqlx::query(
        "UPDATE provider_accounts SET is_default = 1, updated_at = ? WHERE id = ? AND provider = ?",
    )
    .bind(now_ms())
    .bind(account_id)
    .bind(provider.as_str())
    .execute(&mut *transaction)
    .await
    .map_err(|error| format!("Could not set the default provider account: {error}"))?;
    transaction
        .commit()
        .await
        .map_err(|error| error.to_string())
}

pub async fn remove_account(
    database: &DatabaseState,
    provider_name: &str,
    account_id: &str,
) -> Result<(), String> {
    let provider = ProviderId::parse(provider_name)?;
    let pool = database.pool().await?;
    let _account = find_account(pool, provider, account_id).await?;
    let was_default: i64 = sqlx::query_scalar(
        "SELECT is_default FROM provider_accounts WHERE id = ? AND provider = ?",
    )
    .bind(account_id)
    .bind(provider.as_str())
    .fetch_one(pool)
    .await
    .map_err(|error| format!("Could not inspect provider default state: {error}"))?;

    // Keep the previous secret so a failed metadata transaction cannot leave an
    // existing account row disconnected from its credential.
    let credential_provider = provider.as_str().to_string();
    let credential_account = account_id.to_string();
    let previous_key = tauri::async_runtime::spawn_blocking(move || {
        credentials::get_provider_key_optional(&credential_provider, &credential_account)
    })
    .await
    .map_err(|error| format!("Credential worker failed: {error}"))??;

    let fallback_id = if was_default != 0 {
        let candidates = sqlx::query("SELECT id FROM provider_accounts WHERE provider = ? AND id <> ? ORDER BY updated_at DESC, created_at ASC")
            .bind(provider.as_str()).bind(account_id).fetch_all(pool).await
            .map_err(|error| format!("Could not inspect remaining provider accounts: {error}"))?;
        let mut next_default = None;
        for row in candidates {
            let candidate_id: String = row.try_get("id").map_err(|error| error.to_string())?;
            let credential_provider = provider.as_str().to_string();
            let credential_account = candidate_id.clone();
            let configured = tauri::async_runtime::spawn_blocking(move || {
                credentials::provider_key_exists(&credential_provider, &credential_account)
            })
            .await
            .map_err(|error| format!("Credential worker failed: {error}"))?
            .map_err(|error| {
                format!("Could not inspect a remaining provider credential: {error}")
            })?;
            if configured {
                next_default = Some(candidate_id);
                break;
            }
        }
        next_default
    } else {
        None
    };

    let provider_key = provider.as_str().to_string();
    let account_key = account_id.to_string();
    tauri::async_runtime::spawn_blocking(move || {
        credentials::remove_provider_key(&provider_key, &account_key)
    })
    .await
    .map_err(|error| format!("Credential worker failed: {error}"))??;

    let metadata_result: Result<(), String> = async {
        let mut transaction = pool.begin().await.map_err(|error| error.to_string())?;
        let deleted = sqlx::query("DELETE FROM provider_accounts WHERE id = ? AND provider = ?")
            .bind(account_id).bind(provider.as_str()).execute(&mut *transaction).await
            .map_err(|error| format!("Could not delete account metadata: {error}"))?;
        if deleted.rows_affected() != 1 {
            return Err("Provider account metadata changed during removal; no account row was deleted.".to_string());
        }
        if was_default != 0 {
            sqlx::query("UPDATE provider_accounts SET is_default = 0 WHERE provider = ?")
                .bind(provider.as_str()).execute(&mut *transaction).await
                .map_err(|error| format!("Could not clear the removed default account: {error}"))?;
            if let Some(next_id) = fallback_id {
                let updated = sqlx::query("UPDATE provider_accounts SET is_default = 1, updated_at = ? WHERE id = ? AND provider = ?")
                    .bind(now_ms()).bind(next_id).bind(provider.as_str()).execute(&mut *transaction).await
                    .map_err(|error| format!("Could not select the next default account: {error}"))?;
                if updated.rows_affected() != 1 {
                    return Err("The next default provider account changed during removal. No replacement default was selected.".to_string());
                }
            }
        }
        transaction.commit().await.map_err(|error| error.to_string())?;
        Ok(())
    }.await;

    if let Err(metadata_error) = metadata_result {
        let restore_provider = provider.as_str().to_string();
        let restore_account = account_id.to_string();
        let restore_result = tauri::async_runtime::spawn_blocking(move || match previous_key {
            Some(previous) => {
                credentials::save_provider_key(&restore_provider, &restore_account, previous)
            }
            None => credentials::remove_provider_key(&restore_provider, &restore_account),
        })
        .await
        .map_err(|error| format!("Credential rollback worker failed: {error}"))?;
        return match restore_result {
            Ok(()) => Err(format!("Could not remove provider account metadata; the previous credential was restored: {metadata_error}")),
            Err(restore_error) => Err(format!("Could not remove provider account metadata ({metadata_error}) and could not restore the previous credential ({restore_error}). Reopen Accounts and inspect this entry.")),
        };
    }

    Ok(())
}

async fn load_key(account: &ProviderAccountInternal) -> Result<Zeroizing<String>, String> {
    let provider = account.provider.as_str().to_string();
    let id = account.id.clone();
    tauri::async_runtime::spawn_blocking(move || credentials::get_provider_key(&provider, &id))
        .await
        .map_err(|error| format!("Credential worker failed: {error}"))?
}

pub async fn fetch_account_models(
    database: &DatabaseState,
    client: &reqwest::Client,
    provider_name: &str,
    account_id: &str,
) -> Result<Vec<CatalogModel>, String> {
    let provider = ProviderId::parse(provider_name)?;
    let pool = database.pool().await?;
    let account = find_account(pool, provider, account_id).await?;
    let api_key = load_key(&account).await?;
    let result = match provider {
        ProviderId::Openai => {
            let rows = openai::fetch_models_with_key(client, api_key).await?;
            rows.into_iter()
                .map(|row| {
                    let mut model = CatalogModel::new(
                        provider,
                        account_id,
                        &account.label,
                        row.id.clone(),
                        row.id.clone(),
                    );
                    model.owned_by = row.owned_by;
                    model.deprecated = row.shutdown_date.map(|date| !date.is_empty());
                    model
                })
                .collect()
        }
        ProviderId::Gemini => gemini::fetch_models(client, account_id, &account.label, &api_key)
            .await
            .map_err(|error| format_provider_error(&error))?,
        ProviderId::Anthropic => {
            anthropic::fetch_models(client, account_id, &account.label, &api_key)
                .await
                .map_err(|error| format_provider_error(&error))?
        }
        ProviderId::Groq | ProviderId::Openrouter | ProviderId::Custom => compatible::fetch_models(
            client,
            provider,
            account_id,
            &account.label,
            &account.base_url,
            &api_key,
        )
        .await
        .map_err(|error| format_provider_error(&error))?,
    };
    Ok(result)
}

/// Generate one bounded text response for an Agent workflow using the selected account.
/// Provider-specific request formats remain isolated in their adapters.
pub async fn complete_text_for_account(
    database: &DatabaseState,
    client: &reqwest::Client,
    provider_name: &str,
    account_id: &str,
    model: &str,
    prompt: &str,
) -> Result<String, String> {
    if model.trim().is_empty() || model.len() > 300 {
        return Err("Choose a valid model before generating an Agent plan.".to_string());
    }
    if prompt.trim().is_empty() || prompt.len() > 40_000 {
        return Err(
            "The Agent planning prompt is empty or exceeds the 40,000-byte limit.".to_string(),
        );
    }
    let provider = ProviderId::parse(provider_name)?;
    let pool = database.pool().await?;
    let account = find_account(pool, provider, account_id).await?;
    let api_key = load_key(&account).await?;
    let result = match provider {
        ProviderId::Openai => openai::complete_text_with_key(client, model, prompt, api_key).await,
        ProviderId::Gemini => gemini::complete_text_with_key(client, model, prompt, api_key).await,
        ProviderId::Anthropic => {
            anthropic::complete_text_with_key(client, model, prompt, api_key).await
        }
        ProviderId::Groq | ProviderId::Openrouter | ProviderId::Custom => {
            compatible::complete_text_with_key(
                client,
                provider,
                &account.base_url,
                model,
                prompt,
                api_key,
            )
            .await
        }
    };
    result.map_err(|error| format_provider_error(&error))
}

/// Generate one native provider function/tool call for the Agent. This returns only
/// model output; all authorization, schema validation, approval and execution stay in agent.rs.
pub async fn complete_agent_tool_call_for_account(
    database: &DatabaseState,
    client: &reqwest::Client,
    provider_name: &str,
    account_id: &str,
    model: &str,
    prompt: &str,
    tools: &[serde_json::Value],
) -> Result<types::AgentToolCallResponse, String> {
    if model.trim().is_empty()
        || model.len() > 300
        || prompt.trim().is_empty()
        || prompt.len() > 48 * 1024
    {
        return Err(
            "The Agent tool-call request is invalid or exceeds its context limit.".to_string(),
        );
    }
    let provider = ProviderId::parse(provider_name)?;
    let pool = database.pool().await?;
    let account = find_account(pool, provider, account_id).await?;
    let api_key = load_key(&account).await?;
    let result = match provider {
        ProviderId::Openai => {
            openai::complete_agent_tool_call_with_key(client, model, prompt, tools, api_key).await
        }
        ProviderId::Anthropic => {
            anthropic::complete_agent_tool_call_with_key(client, model, prompt, tools, api_key)
                .await
        }
        ProviderId::Gemini => {
            gemini::complete_agent_tool_call_with_key(client, model, prompt, tools, api_key).await
        }
        ProviderId::Groq | ProviderId::Openrouter | ProviderId::Custom => {
            compatible::complete_agent_tool_call_with_key(
                client,
                provider,
                &account.base_url,
                model,
                prompt,
                tools,
                api_key,
            )
            .await
        }
    };
    result.map_err(|error| format_provider_error(&error))
}

pub async fn complete_vision_text_for_account(
    database: &DatabaseState,
    client: &reqwest::Client,
    provider_name: &str,
    account_id: &str,
    model: &str,
    prompt: &str,
    mime: &str,
    image_base64: &str,
) -> Result<String, String> {
    if model.trim().is_empty()
        || model.len() > 300
        || prompt.trim().is_empty()
        || prompt.len() > 40_000
    {
        return Err(
            "The desktop vision request is invalid or exceeds its safety limits.".to_string(),
        );
    }
    if image_base64.is_empty() || image_base64.len() > 12 * 1024 * 1024 {
        return Err("The desktop screenshot exceeds the 9 MiB encoded image limit.".to_string());
    }
    let provider = ProviderId::parse(provider_name)?;
    let pool = database.pool().await?;
    let account = find_account(pool, provider, account_id).await?;
    let api_key = load_key(&account).await?;
    let result = match provider {
        ProviderId::Openai => {
            openai::complete_vision_text_with_key(
                client,
                model,
                prompt,
                mime,
                image_base64,
                api_key,
            )
            .await
        }
        ProviderId::Gemini => {
            gemini::complete_vision_text_with_key(
                client,
                model,
                prompt,
                mime,
                image_base64,
                api_key,
            )
            .await
        }
        ProviderId::Anthropic => {
            anthropic::complete_vision_text_with_key(
                client,
                model,
                prompt,
                mime,
                image_base64,
                api_key,
            )
            .await
        }
        ProviderId::Groq | ProviderId::Openrouter | ProviderId::Custom => {
            compatible::complete_vision_text_with_key(
                client,
                provider,
                &account.base_url,
                model,
                prompt,
                mime,
                image_base64,
                api_key,
            )
            .await
        }
    };
    result.map_err(|error| format_provider_error(&error))
}

pub async fn stream_provider_chat(
    app: AppHandle,
    database: &DatabaseState,
    client: &reqwest::Client,
    request: ProviderChatRequest,
    cancellation: CancellationToken,
) -> Result<(), String> {
    types::validate_chat_request(&request)?;
    let provider = ProviderId::parse(&request.provider)?;
    let pool = database.pool().await?;
    let account = find_account(pool, provider, &request.account_id).await?;
    let api_key = load_key(&account).await?;

    let result: Result<(), ProviderError> = match provider {
        ProviderId::Openai => {
            let legacy_request = openai::ChatRequest {
                request_id: request.request_id.clone(),
                model: request.model.clone(),
                messages: request
                    .messages
                    .iter()
                    .map(|message| openai::ChatTurn {
                        role: message.role.clone(),
                        content: message.content.clone(),
                    })
                    .collect(),
            };
            openai::stream_chat_with_key(app, client.clone(), legacy_request, cancellation, api_key)
                .await
                .map_err(|message| {
                    let mut error = types::classify_text(provider, &message);
                    // The legacy OpenAI adapter returns text errors without output-start metadata.
                    // Fail closed until it is migrated to the typed stream-error contract.
                    error.retryable_before_output = false;
                    error
                })
        }
        ProviderId::Gemini => {
            gemini::stream_chat(app, client, request, api_key, cancellation).await
        }
        ProviderId::Anthropic => {
            anthropic::stream_chat(app, client, request, api_key, cancellation).await
        }
        ProviderId::Groq | ProviderId::Openrouter | ProviderId::Custom => {
            compatible::stream_chat(
                app,
                client,
                request,
                provider,
                &account.base_url,
                api_key,
                cancellation,
            )
            .await
        }
    };

    result.map_err(|error| format_provider_error(&error))
}

pub fn format_provider_error(error: &ProviderError) -> String {
    let kind = match error.kind {
        ProviderErrorKind::Authentication => "authentication",
        ProviderErrorKind::Permission => "permission",
        ProviderErrorKind::RateLimit => "rate_limit",
        ProviderErrorKind::Quota => "quota_or_billing",
        ProviderErrorKind::ModelUnavailable => "model_unavailable",
        ProviderErrorKind::InvalidRequest => "invalid_request",
        ProviderErrorKind::ContextLength => "context_length",
        ProviderErrorKind::Overloaded => "overloaded",
        ProviderErrorKind::ProviderUnavailable => "provider_unavailable",
        ProviderErrorKind::Timeout => "timeout",
        ProviderErrorKind::Network => "network",
        ProviderErrorKind::Cancelled => "cancelled",
        ProviderErrorKind::Unknown => "unknown",
    };
    format!(
        "[provider:{}][kind:{kind}][retryable_before_output:{}] {}",
        error.provider, error.retryable_before_output, error.message
    )
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FallbackCandidate {
    pub provider: String,
    pub account_id: String,
    pub account_label: String,
    pub model_id: String,
    pub model_name: String,
    pub reason: String,
}

/// Conservative local ranking. Only catalogued text-input/text-output streaming models
/// are candidates; no price or quality score is fabricated where provider metadata is absent.
pub fn rank_fallback_candidates(
    requested: &CatalogModel,
    catalog: &[CatalogModel],
    excluded_keys: &[String],
) -> Vec<FallbackCandidate> {
    let excluded: std::collections::HashSet<&str> =
        excluded_keys.iter().map(String::as_str).collect();
    let mut candidates: Vec<&CatalogModel> = catalog
        .iter()
        .filter(|model| {
            model.key != requested.key
                && !excluded.contains(model.key.as_str())
                && model.deprecated != Some(true)
                && model.capabilities.text_input == Some(true)
                && model.capabilities.text_output == Some(true)
                && model.capabilities.streaming == Some(true)
        })
        .collect();
    candidates.sort_by_key(|model| {
        let same_provider = model.provider == requested.provider;
        let same_account = same_provider && model.account_id == requested.account_id;
        (
            if same_account {
                0u8
            } else if same_provider {
                1u8
            } else {
                2u8
            },
            model.deprecated == Some(true),
            model.name.to_ascii_lowercase(),
        )
    });
    candidates
        .into_iter()
        .map(|model| FallbackCandidate {
            provider: model.provider.clone(),
            account_id: model.account_id.clone(),
            account_label: model.account_label.clone(),
            model_id: model.id.clone(),
            model_name: model.name.clone(),
            reason: if model.provider == requested.provider {
                "Same-provider alternate".to_string()
            } else {
                "Cross-provider text/stream compatible".to_string()
            },
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use self::types::ModelCapabilities;
    use super::*;

    fn test_model(provider: ProviderId, account_id: &str, id: &str) -> CatalogModel {
        let mut model = CatalogModel::new(provider, account_id, account_id, id, id);
        model.capabilities = ModelCapabilities::text_streaming();
        model
    }

    #[test]
    fn fallback_ranks_same_provider_before_cross_provider() {
        let requested = test_model(ProviderId::Openai, "a", "selected");
        let catalog = vec![
            test_model(ProviderId::Groq, "g", "groq-model"),
            test_model(ProviderId::Openai, "b", "openai-alt"),
        ];
        let ranked = rank_fallback_candidates(&requested, &catalog, &[]);
        assert_eq!(
            ranked.first().map(|item| item.model_id.as_str()),
            Some("openai-alt")
        );
    }

    #[test]
    fn matching_account_id_on_another_provider_is_not_same_account() {
        let requested = test_model(ProviderId::Openai, "shared-id", "selected");
        let catalog = vec![
            test_model(ProviderId::Groq, "shared-id", "groq-alt"),
            test_model(ProviderId::Openai, "other-id", "openai-alt"),
        ];
        let ranked = rank_fallback_candidates(&requested, &catalog, &[]);
        assert_eq!(
            ranked.first().map(|item| item.model_id.as_str()),
            Some("openai-alt")
        );
    }

    #[test]
    fn fallback_excludes_deprecated_models() {
        let requested = test_model(ProviderId::Openai, "a", "selected");
        let mut deprecated = test_model(ProviderId::Gemini, "g", "old-model");
        deprecated.deprecated = Some(true);
        let ranked = rank_fallback_candidates(&requested, &[deprecated], &[]);
        assert!(ranked.is_empty());
    }

    #[test]
    fn fallback_excludes_unknown_or_non_streaming_capabilities() {
        let requested = test_model(ProviderId::Openai, "a", "selected");
        let mut no_stream = test_model(ProviderId::Groq, "g", "no-stream");
        no_stream.capabilities.streaming = None;
        let ranked = rank_fallback_candidates(&requested, &[no_stream], &[]);
        assert!(ranked.is_empty());
    }

    #[test]
    fn fallback_prefers_same_account_before_other_accounts_of_same_provider() {
        let requested = test_model(ProviderId::Groq, "primary", "selected");
        let catalog = vec![
            test_model(ProviderId::Groq, "backup", "backup-model"),
            test_model(ProviderId::Groq, "primary", "same-account-model"),
        ];
        let ranked = rank_fallback_candidates(&requested, &catalog, &[]);
        assert_eq!(
            ranked.first().map(|item| item.model_id.as_str()),
            Some("same-account-model")
        );
    }

    #[test]
    fn fallback_honors_caller_exclusions() {
        let requested = test_model(ProviderId::Openai, "a", "selected");
        let candidate = test_model(ProviderId::Gemini, "g", "candidate");
        let ranked = rank_fallback_candidates(
            &requested,
            &[candidate],
            &["gemini:g:candidate".to_string()],
        );
        assert!(ranked.is_empty());
    }
}
