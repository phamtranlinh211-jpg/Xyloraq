use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProviderId {
    Openai,
    Gemini,
    Anthropic,
    Groq,
    Openrouter,
    Custom,
}

impl ProviderId {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Openai => "openai",
            Self::Gemini => "gemini",
            Self::Anthropic => "anthropic",
            Self::Groq => "groq",
            Self::Openrouter => "openrouter",
            Self::Custom => "custom",
        }
    }

    pub fn parse(value: &str) -> Result<Self, String> {
        match value.trim().to_ascii_lowercase().as_str() {
            "openai" => Ok(Self::Openai),
            "gemini" => Ok(Self::Gemini),
            "anthropic" => Ok(Self::Anthropic),
            "groq" => Ok(Self::Groq),
            "openrouter" => Ok(Self::Openrouter),
            "custom" => Ok(Self::Custom),
            _ => Err("Unsupported provider. Choose OpenAI, Gemini, Anthropic, Groq, OpenRouter or Custom.".to_string()),
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            Self::Openai => "OpenAI",
            Self::Gemini => "Google Gemini",
            Self::Anthropic => "Anthropic Claude",
            Self::Groq => "Groq",
            Self::Openrouter => "OpenRouter",
            Self::Custom => "Custom endpoint",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelCapabilities {
    pub text_input: Option<bool>,
    pub text_output: Option<bool>,
    pub streaming: Option<bool>,
    pub tools: Option<bool>,
    pub vision: Option<bool>,
    pub audio_input: Option<bool>,
    pub audio_output: Option<bool>,
}

impl ModelCapabilities {
    pub fn unknown() -> Self {
        Self {
            text_input: None,
            text_output: None,
            streaming: None,
            tools: None,
            vision: None,
            audio_input: None,
            audio_output: None,
        }
    }

    #[cfg(test)]
    pub fn text_streaming() -> Self {
        Self {
            text_input: Some(true),
            text_output: Some(true),
            streaming: Some(true),
            tools: None,
            vision: None,
            audio_input: None,
            audio_output: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    pub key: String,
    pub id: String,
    pub name: String,
    pub provider: String,
    pub provider_name: String,
    pub account_id: String,
    pub account_label: String,
    pub owned_by: Option<String>,
    pub context_length: Option<u64>,
    pub input_modalities: Vec<String>,
    pub output_modalities: Vec<String>,
    pub capabilities: ModelCapabilities,
    pub prompt_price: Option<String>,
    pub completion_price: Option<String>,
    pub deprecated: Option<bool>,
}

impl CatalogModel {
    pub fn new(
        provider: ProviderId,
        account_id: &str,
        account_label: &str,
        id: impl Into<String>,
        name: impl Into<String>,
    ) -> Self {
        let id = id.into();
        Self {
            key: format!("{}:{}:{}", provider.as_str(), account_id, id),
            id,
            name: name.into(),
            provider: provider.as_str().to_string(),
            provider_name: provider.display_name().to_string(),
            account_id: account_id.to_string(),
            account_label: account_label.to_string(),
            owned_by: None,
            context_length: None,
            input_modalities: Vec::new(),
            output_modalities: Vec::new(),
            capabilities: ModelCapabilities::unknown(),
            prompt_price: None,
            completion_price: None,
            deprecated: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct AgentToolCallResponse {
    pub decision: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub usage_available: bool,
    pub provider_cost_microusd: Option<i64>,
}

impl AgentToolCallResponse {
    pub fn from_usage(
        decision: String,
        input_tokens: Option<i64>,
        output_tokens: Option<i64>,
        provider_cost_usd: Option<f64>,
    ) -> Self {
        let usage_available = input_tokens.is_some() && output_tokens.is_some();
        Self {
            decision,
            input_tokens: input_tokens.unwrap_or(0).max(0),
            output_tokens: output_tokens.unwrap_or(0).max(0),
            usage_available,
            provider_cost_microusd: provider_cost_usd
                .filter(|cost| cost.is_finite() && *cost >= 0.0)
                .map(|cost| (cost * 1_000_000.0).round().clamp(0.0, i64::MAX as f64) as i64),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderChatRequest {
    pub request_id: String,
    pub provider: String,
    pub account_id: String,
    pub model: String,
    pub messages: Vec<ProviderMessage>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProviderErrorKind {
    Authentication,
    Permission,
    RateLimit,
    Quota,
    ModelUnavailable,
    InvalidRequest,
    ContextLength,
    Overloaded,
    ProviderUnavailable,
    Timeout,
    Network,
    Cancelled,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderError {
    pub provider: String,
    pub kind: ProviderErrorKind,
    pub http_status: Option<u16>,
    pub provider_code: Option<String>,
    pub message: String,
    pub retryable_before_output: bool,
}

impl ProviderError {
    pub fn new(provider: ProviderId, kind: ProviderErrorKind, message: impl Into<String>) -> Self {
        let retryable_before_output = matches!(
            kind,
            ProviderErrorKind::RateLimit
                | ProviderErrorKind::Quota
                | ProviderErrorKind::ModelUnavailable
                | ProviderErrorKind::Overloaded
                | ProviderErrorKind::ProviderUnavailable
                | ProviderErrorKind::Timeout
                | ProviderErrorKind::Network
        );
        Self {
            provider: provider.as_str().to_string(),
            kind,
            http_status: None,
            provider_code: None,
            message: message.into(),
            retryable_before_output,
        }
    }

    pub fn cancelled(provider: ProviderId) -> Self {
        Self::new(
            provider,
            ProviderErrorKind::Cancelled,
            "Request cancelled by the user.",
        )
    }
}

pub fn validate_chat_request(request: &ProviderChatRequest) -> Result<(), String> {
    if request.request_id.trim().is_empty() || request.request_id.len() > 128 {
        return Err("Invalid request ID.".to_string());
    }
    if request.account_id.trim().is_empty() || request.account_id.len() > 80 {
        return Err("Invalid provider account ID.".to_string());
    }
    if request.model.trim().is_empty() || request.model.len() > 300 {
        return Err("Choose a valid model before sending a message.".to_string());
    }
    if request.messages.is_empty() || request.messages.len() > 50 {
        return Err("A request must contain between 1 and 50 conversation messages.".to_string());
    }

    let mut total_chars = 0usize;
    for message in &request.messages {
        if message.role != "user" && message.role != "assistant" {
            return Err(
                "Only user and assistant messages are accepted in chat requests.".to_string(),
            );
        }
        if message.content.trim().is_empty() {
            return Err("Conversation messages cannot be empty.".to_string());
        }
        total_chars = total_chars.saturating_add(message.content.chars().count());
    }
    if total_chars > 200_000 {
        return Err(
            "The conversation is too large. Start a new chat or shorten its history.".to_string(),
        );
    }
    Ok(())
}

pub fn classify_status(
    provider: ProviderId,
    status: reqwest::StatusCode,
    code: Option<&str>,
    message: impl Into<String>,
) -> ProviderError {
    let message = message.into();
    let normalized_code = code.unwrap_or_default().to_ascii_lowercase();
    let quota_code = [
        "quota",
        "credit",
        "billing",
        "insufficient_balance",
        "payment_required",
        "resource_exhausted",
    ]
    .iter()
    .any(|needle| normalized_code.contains(needle));
    let kind = if status == reqwest::StatusCode::PAYMENT_REQUIRED || quota_code {
        ProviderErrorKind::Quota
    } else if status == reqwest::StatusCode::UNAUTHORIZED
        || normalized_code.contains("authentication")
        || normalized_code.contains("unauthorized")
    {
        ProviderErrorKind::Authentication
    } else if status == reqwest::StatusCode::FORBIDDEN
        || normalized_code.contains("permission_denied")
        || normalized_code.contains("forbidden")
    {
        ProviderErrorKind::Permission
    } else if status == reqwest::StatusCode::TOO_MANY_REQUESTS
        || normalized_code.contains("rate_limit")
    {
        ProviderErrorKind::RateLimit
    } else if status == reqwest::StatusCode::NOT_FOUND
        || normalized_code.contains("model_not_found")
        || normalized_code.contains("model_unavailable")
    {
        ProviderErrorKind::ModelUnavailable
    } else if normalized_code.contains("context_length") || normalized_code.contains("token_limit")
    {
        ProviderErrorKind::ContextLength
    } else if status == reqwest::StatusCode::BAD_REQUEST {
        ProviderErrorKind::InvalidRequest
    } else if status == reqwest::StatusCode::REQUEST_TIMEOUT
        || status == reqwest::StatusCode::GATEWAY_TIMEOUT
    {
        ProviderErrorKind::Timeout
    } else if status == reqwest::StatusCode::SERVICE_UNAVAILABLE
        || status == reqwest::StatusCode::BAD_GATEWAY
        || normalized_code.contains("overloaded")
        || normalized_code.contains("overload")
    {
        ProviderErrorKind::Overloaded
    } else if status.is_server_error() {
        ProviderErrorKind::ProviderUnavailable
    } else {
        ProviderErrorKind::Unknown
    };
    let mut error = ProviderError::new(provider, kind, message);
    error.http_status = Some(status.as_u16());
    error.provider_code = code.map(ToString::to_string);
    error
}

pub fn classify_text(provider: ProviderId, message: &str) -> ProviderError {
    let lower = message.to_ascii_lowercase();
    let kind = if lower.contains("cancelled by the user") {
        ProviderErrorKind::Cancelled
    } else if lower.contains("quota")
        || lower.contains("insufficient_credit")
        || lower.contains("insufficient balance")
        || lower.contains("billing limit")
        || lower.contains("payment required")
    {
        ProviderErrorKind::Quota
    } else if lower.contains("429") || lower.contains("rate limit") || lower.contains("rate_limit")
    {
        ProviderErrorKind::RateLimit
    } else if lower.contains("401")
        || lower.contains("unauthorized")
        || lower.contains("authentication failed")
    {
        ProviderErrorKind::Authentication
    } else if lower.contains("403") || lower.contains("access denied") {
        ProviderErrorKind::Permission
    } else if lower.contains("model")
        && (lower.contains("not found") || lower.contains("unavailable"))
    {
        ProviderErrorKind::ModelUnavailable
    } else if lower.contains("timeout") || lower.contains("timed out") {
        ProviderErrorKind::Timeout
    } else if lower.contains("connect") || lower.contains("network") {
        ProviderErrorKind::Network
    } else if lower.contains("5xx") || lower.contains("service error") {
        ProviderErrorKind::ProviderUnavailable
    } else {
        ProviderErrorKind::Unknown
    };
    ProviderError::new(provider, kind, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_key_is_provider_account_scoped() {
        let model = CatalogModel::new(
            ProviderId::Groq,
            "account-1",
            "Groq primary",
            "llama-example",
            "Llama Example",
        );
        assert_eq!(model.key, "groq:account-1:llama-example");
    }

    #[test]
    fn quota_and_rate_limit_are_distinguished() {
        let quota = classify_status(
            ProviderId::Openrouter,
            reqwest::StatusCode::TOO_MANY_REQUESTS,
            Some("insufficient_credits"),
            "No credits",
        );
        let rate = classify_status(
            ProviderId::Groq,
            reqwest::StatusCode::TOO_MANY_REQUESTS,
            Some("rate_limit_exceeded"),
            "Slow down",
        );
        assert_eq!(quota.kind, ProviderErrorKind::Quota);
        assert_eq!(rate.kind, ProviderErrorKind::RateLimit);
        assert!(quota.retryable_before_output);
        assert!(rate.retryable_before_output);
    }

    #[test]
    fn payment_and_billing_codes_are_classified_as_quota() {
        let payment = classify_status(
            ProviderId::Openrouter,
            reqwest::StatusCode::PAYMENT_REQUIRED,
            None,
            "Payment required",
        );
        let billing = classify_status(
            ProviderId::Groq,
            reqwest::StatusCode::FORBIDDEN,
            Some("billing_limit_exceeded"),
            "Billing limit reached",
        );
        assert_eq!(payment.kind, ProviderErrorKind::Quota);
        assert_eq!(billing.kind, ProviderErrorKind::Quota);
    }

    #[test]
    fn unknown_capabilities_are_not_assumed_for_generic_catalog_entries() {
        let model = CatalogModel::new(
            ProviderId::Openai,
            "default",
            "OpenAI default",
            "unknown-model",
            "Unknown model",
        );
        assert_eq!(model.capabilities.text_input, None);
        assert_eq!(model.capabilities.streaming, None);
    }

    #[test]
    fn provider_error_code_strings_are_classified_without_status_fabrication() {
        let rate = classify_status(
            ProviderId::Groq,
            reqwest::StatusCode::BAD_GATEWAY,
            Some("rate_limit_exceeded"),
            "Rate limited",
        );
        let permission = classify_status(
            ProviderId::Custom,
            reqwest::StatusCode::BAD_GATEWAY,
            Some("permission_denied"),
            "Not allowed",
        );
        let overloaded = classify_status(
            ProviderId::Anthropic,
            reqwest::StatusCode::BAD_GATEWAY,
            Some("overloaded_error"),
            "Busy",
        );
        assert_eq!(rate.kind, ProviderErrorKind::RateLimit);
        assert_eq!(permission.kind, ProviderErrorKind::Permission);
        assert_eq!(overloaded.kind, ProviderErrorKind::Overloaded);
    }

    #[test]
    fn authentication_is_not_retryable() {
        let error = classify_status(
            ProviderId::Gemini,
            reqwest::StatusCode::UNAUTHORIZED,
            None,
            "Bad key",
        );
        assert_eq!(error.kind, ProviderErrorKind::Authentication);
        assert!(!error.retryable_before_output);
    }
}
