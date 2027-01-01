use keyring::Entry;
use serde::Serialize;
use zeroize::Zeroizing;

const SERVICE_NAME: &str = "app.xyloraq.desktop";
const OPENAI_USERNAME: &str = "provider.openai.default";
// Windows Credential Manager limits CRED_TYPE_GENERIC CredentialBlob to
// 5 * 512 bytes. Leave headroom and measure in UTF-16 bytes for WinCred.
const MAX_CREDENTIAL_UTF16_BYTES: usize = 2400;

fn credential_value_fits(value: &str) -> bool {
    value.encode_utf16().count().saturating_mul(2) <= MAX_CREDENTIAL_UTF16_BYTES
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CredentialStatus {
    pub credential_store_available: bool,
    pub openai_configured: bool,
    pub credential_error: Option<String>,
}

fn provider_entry(provider: &str, account_id: &str) -> Result<Entry, String> {
    let provider = provider.trim().to_ascii_lowercase();
    let account_id = account_id.trim();
    let allowed = matches!(
        provider.as_str(),
        "openai" | "gemini" | "anthropic" | "groq" | "openrouter" | "custom"
    );
    if !allowed {
        return Err("Unsupported provider credential namespace.".to_string());
    }
    if account_id.is_empty()
        || account_id.len() > 80
        || !account_id.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        })
    {
        return Err("Invalid provider account identifier.".to_string());
    }
    let username = format!("provider.{provider}.{account_id}");
    Entry::new(SERVICE_NAME, &username)
        .map_err(|error| format!("Operating-system credential store is unavailable: {error}"))
}

pub fn save_provider_key(
    provider: &str,
    account_id: &str,
    api_key: Zeroizing<String>,
) -> Result<(), String> {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("Enter an API key.".to_string());
    }
    if !credential_value_fits(trimmed) || trimmed.chars().any(char::is_whitespace) {
        return Err(format!("The API key is invalid or exceeds the operating-system credential limit of {MAX_CREDENTIAL_UTF16_BYTES} UTF-16 bytes."));
    }
    let entry = provider_entry(provider, account_id)?;
    entry.set_password(trimmed).map_err(|error| {
        format!("Could not save the API key to the operating-system credential store: {error}")
    })
}

pub fn get_provider_key_optional(
    provider: &str,
    account_id: &str,
) -> Result<Option<Zeroizing<String>>, String> {
    match provider_entry(provider, account_id)?.get_password() {
        Ok(password) => Ok(Some(Zeroizing::new(password))),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!(
            "Could not read the API key from the operating-system credential store: {error}"
        )),
    }
}

pub fn get_provider_key(provider: &str, account_id: &str) -> Result<Zeroizing<String>, String> {
    get_provider_key_optional(provider, account_id)?
        .ok_or_else(|| "No API key is saved for this provider account.".to_string())
}

pub fn provider_key_exists(provider: &str, account_id: &str) -> Result<bool, String> {
    Ok(get_provider_key_optional(provider, account_id)?.is_some())
}

pub fn remove_provider_key(provider: &str, account_id: &str) -> Result<(), String> {
    match provider_entry(provider, account_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not remove the provider API key: {error}")),
    }
}

fn remote_mcp_entry(credential_key: &str) -> Result<Entry, String> {
    let key = credential_key.trim();
    if key.is_empty()
        || key.len() > 80
        || !key.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        })
    {
        return Err("Invalid remote MCP credential identifier.".to_string());
    }
    let username = format!("mcp.remote.{key}");
    Entry::new(SERVICE_NAME, &username)
        .map_err(|error| format!("Operating-system credential store is unavailable: {error}"))
}

pub fn save_remote_mcp_token(credential_key: &str, token: Zeroizing<String>) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Enter a bearer token.".to_string());
    }
    if !credential_value_fits(trimmed) || trimmed.chars().any(char::is_whitespace) {
        return Err(format!("The remote MCP token is invalid or exceeds the operating-system credential limit of {MAX_CREDENTIAL_UTF16_BYTES} UTF-16 bytes."));
    }
    remote_mcp_entry(credential_key)?
        .set_password(trimmed)
        .map_err(|error| {
            format!("Could not save the remote MCP token to the OS credential store: {error}")
        })
}

pub fn get_remote_mcp_token_optional(
    credential_key: &str,
) -> Result<Option<Zeroizing<String>>, String> {
    match remote_mcp_entry(credential_key)?.get_password() {
        Ok(token) => Ok(Some(Zeroizing::new(token))),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!(
            "Could not read the remote MCP token from the OS credential store: {error}"
        )),
    }
}

pub fn remove_remote_mcp_token(credential_key: &str) -> Result<(), String> {
    match remote_mcp_entry(credential_key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not remove the remote MCP token: {error}")),
    }
}

fn openai_entry() -> Result<Entry, String> {
    Entry::new(SERVICE_NAME, OPENAI_USERNAME)
        .map_err(|error| format!("Windows credential store is unavailable: {error}"))
}

pub fn save_openai_key(api_key: String) -> Result<(), String> {
    let api_key = Zeroizing::new(api_key);
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        return Err("Enter an OpenAI API key.".to_string());
    }
    if !credential_value_fits(trimmed) {
        return Err(format!("The API key exceeds the operating-system credential limit of {MAX_CREDENTIAL_UTF16_BYTES} UTF-16 bytes."));
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err("The API key must not contain whitespace.".to_string());
    }

    let entry = openai_entry()?;
    entry.set_password(trimmed).map_err(|error| {
        format!("Could not save the API key to the operating system credential store: {error}")
    })
}

pub fn get_openai_key() -> Result<Zeroizing<String>, String> {
    match openai_entry()?.get_password() {
        Ok(password) => Ok(Zeroizing::new(password)),
        Err(keyring::Error::NoEntry) => {
            Err("No OpenAI API key is saved. Add one in Accounts.".to_string())
        }
        Err(error) => Err(format!(
            "Could not read the OpenAI API key from the operating system credential store: {error}"
        )),
    }
}

pub fn remove_openai_key() -> Result<(), String> {
    match openai_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not remove the OpenAI API key: {error}")),
    }
}

pub fn get_status() -> CredentialStatus {
    if let Err(error) = Entry::store_status() {
        return CredentialStatus {
            credential_store_available: false,
            openai_configured: false,
            credential_error: Some(format!("Windows credential store is unavailable: {error}")),
        };
    }

    match openai_entry() {
        Err(error) => CredentialStatus {
            credential_store_available: true,
            openai_configured: false,
            credential_error: Some(error),
        },
        Ok(entry) => match entry.get_password() {
            Ok(password) => {
                let _secret = Zeroizing::new(password);
                CredentialStatus {
                    credential_store_available: true,
                    openai_configured: true,
                    credential_error: None,
                }
            }
            Err(keyring::Error::NoEntry) => CredentialStatus {
                credential_store_available: true,
                openai_configured: false,
                credential_error: None,
            },
            Err(error) => CredentialStatus {
                credential_store_available: true,
                openai_configured: false,
                credential_error: Some(format!("Could not inspect the OpenAI credential: {error}")),
            },
        },
    }
}

fn mcp_env_entry(server_id: &str, variable_name: &str) -> Result<Entry, String> {
    let server_id = server_id.trim();
    let variable_name = variable_name.trim();
    if server_id.is_empty()
        || server_id.len() > 80
        || !server_id.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        })
    {
        return Err("Invalid MCP server identifier.".to_string());
    }
    if variable_name.is_empty()
        || variable_name.len() > 80
        || !variable_name.chars().all(|character| {
            character.is_ascii_uppercase() || character.is_ascii_digit() || character == '_'
        })
        || !variable_name
            .chars()
            .next()
            .is_some_and(|character| character.is_ascii_uppercase() || character == '_')
    {
        return Err("Invalid MCP environment variable name.".to_string());
    }
    let username = format!("mcp.{server_id}.{variable_name}");
    Entry::new(SERVICE_NAME, &username)
        .map_err(|error| format!("Operating-system credential store is unavailable: {error}"))
}

pub fn save_mcp_environment_value(
    server_id: &str,
    variable_name: &str,
    value: Zeroizing<String>,
) -> Result<(), String> {
    if !credential_value_fits(&value) || value.contains('\0') {
        return Err(format!("MCP environment value exceeds the operating-system credential limit of {MAX_CREDENTIAL_UTF16_BYTES} UTF-16 bytes or contains an invalid character."));
    }
    mcp_env_entry(server_id, variable_name)?
        .set_password(value.as_str())
        .map_err(|error| format!("Could not save MCP environment value securely: {error}"))
}

pub fn get_mcp_environment_value(
    server_id: &str,
    variable_name: &str,
) -> Result<Option<Zeroizing<String>>, String> {
    match mcp_env_entry(server_id, variable_name)?.get_password() {
        Ok(value) => Ok(Some(Zeroizing::new(value))),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("Could not read MCP environment value: {error}")),
    }
}

pub fn remove_mcp_environment_value(server_id: &str, variable_name: &str) -> Result<(), String> {
    match mcp_env_entry(server_id, variable_name)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not remove MCP environment value: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credential_limit_uses_utf16_byte_length() {
        assert!(credential_value_fits(&"x".repeat(1200)));
        assert!(!credential_value_fits(&"x".repeat(1201)));
        assert!(!credential_value_fits(&"🦀".repeat(601)));
    }
}
