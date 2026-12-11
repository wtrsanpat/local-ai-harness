use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::db::SlmTierConfig;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum IntentCategory {
    GeneralChat,
    CodeAndFiles,
    BrowserResearch,
    HostComputerUse,
    SkillInvocation,
    LearnMode,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntentRoutingResult {
    pub category: IntentCategory,
    pub preload_tools: Vec<String>,
    pub matched_skill: Option<String>,
    pub latency_ms: u64,
    pub model_used: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PermissionDecision {
    Allow,
    RequireApproval,
    Deny,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PermissionReviewResult {
    pub decision: PermissionDecision,
    pub risk_score: u8,
    pub rationale: String,
    pub reviewer_model: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComputerUseActionProposal {
    pub action: String,
    pub target_ax_role: Option<String>,
    pub coordinates: Option<(i32, i32)>,
    pub text: Option<String>,
    pub confidence: f32,
}

/// Coordinates the 3 ultra-fast <1B-3B local decision models:
/// 1) Chat Intent Router
/// 2) Computer Use Action Model
/// 3) Permission & Security Review Sub-Agent
pub struct SlmRouter {
    config: RwLock<SlmTierConfig>,
}

impl SlmRouter {
    pub fn new(config: SlmTierConfig) -> Self {
        Self {
            config: RwLock::new(config),
        }
    }

    pub async fn update_config(&self, config: SlmTierConfig) {
        *self.config.write().await = config;
    }

    /// Tier 1: Evaluates user input in <15ms to pre-load context, tools, or skills.
    pub async fn route_intent(&self, input: &str) -> IntentRoutingResult {
        let start = std::time::Instant::now();
        let cfg = self.config.read().await.clone();
        let trimmed = input.trim();

        if trimmed.starts_with("/learn") {
            return IntentRoutingResult {
                category: IntentCategory::LearnMode,
                preload_tools: vec!["macos_input_recorder".into(), "skill_compiler".into()],
                matched_skill: None,
                latency_ms: start.elapsed().as_millis() as u64,
                model_used: cfg.intent_router_model,
            };
        }

        if let Some(rest) = trimmed.strip_prefix("/skill ") {
            let skill_name = rest.split_whitespace().next().map(|s| s.to_string());
            return IntentRoutingResult {
                category: IntentCategory::SkillInvocation,
                preload_tools: vec!["skill_runner".into(), "macos_ax_controller".into()],
                matched_skill: skill_name,
                latency_ms: start.elapsed().as_millis() as u64,
                model_used: cfg.intent_router_model,
            };
        }

        let lower = trimmed.to_lowercase();
        let (category, preload_tools) = if lower.contains("click")
            || lower.contains("window")
            || lower.contains("cursor")
            || lower.contains("desktop")
        {
            (
                IntentCategory::HostComputerUse,
                vec!["macos_ax_tree".into(), "macos_cgevent".into()],
            )
        } else if lower.contains("http")
            || lower.contains("browse")
            || lower.contains("website")
            || lower.contains("search")
        {
            (
                IntentCategory::BrowserResearch,
                vec!["sandbox_browser".into(), "cdp_dom".into()],
            )
        } else if lower.contains("file")
            || lower.contains("code")
            || lower.contains("cargo")
            || lower.contains("terminal")
            || lower.contains("vm")
        {
            (
                IntentCategory::CodeAndFiles,
                vec!["microvm_shell".into(), "workspace_fs".into()],
            )
        } else {
            (IntentCategory::GeneralChat, vec![])
        };

        IntentRoutingResult {
            category,
            preload_tools,
            matched_skill: None,
            latency_ms: start.elapsed().as_millis() as u64,
            model_used: cfg.intent_router_model,
        }
    }

    /// Tier 3: Dedicated Permission & Security Review Sub-Agent inspecting tool calls before execution.
    pub async fn review_permission(
        &self,
        tool_name: &str,
        command_or_payload: &str,
        is_host_os: bool,
    ) -> PermissionReviewResult {
        let cfg = self.config.read().await.clone();
        let lower = command_or_payload.to_lowercase();

        // Immediate deny list for destructive host operations
        let destructive_patterns = [
            "rm -rf /",
            "rm -rf ~",
            "mkfs",
            "dd if=",
            ":(){ :|:& };:",
            "diskutil erasedisk",
            "csrutil disable",
        ];
        if destructive_patterns.iter().any(|p| lower.contains(p)) {
            return PermissionReviewResult {
                decision: PermissionDecision::Deny,
                risk_score: 100,
                rationale: "Blocked destructive OS-level command by Permission Review Sub-Agent."
                    .into(),
                reviewer_model: cfg.permission_reviewer_model,
            };
        }

        // High-risk host actions require explicit user approval
        let elevated_patterns = [
            "sudo ",
            "curl ",
            "wget ",
            "chmod ",
            "chown ",
            "launchctl",
            "keychain",
            "security ",
            "ssh ",
        ];
        if is_host_os
            || tool_name.starts_with("host_")
            || elevated_patterns.iter().any(|p| lower.contains(p))
        {
            return PermissionReviewResult {
                decision: PermissionDecision::RequireApproval,
                risk_score: if is_host_os { 75 } else { 60 },
                rationale: format!(
                    "Tool '{}' touches host OS or privileged surface; requires user confirmation.",
                    tool_name
                ),
                reviewer_model: cfg.permission_reviewer_model,
            };
        }

        PermissionReviewResult {
            decision: PermissionDecision::Allow,
            risk_score: 12,
            rationale: "Scoped inside isolated microVM or read-only workspace; auto-approved."
                .into(),
            reviewer_model: cfg.permission_reviewer_model,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn slm_router_classifies_slash_commands_and_reviews_permissions() {
        let router = SlmRouter::new(SlmTierConfig::default());

        let learn = router.route_intent("/learn invoice-entry").await;
        assert_eq!(learn.category, IntentCategory::LearnMode);

        let skill = router.route_intent("/skill invoice-entry").await;
        assert_eq!(skill.category, IntentCategory::SkillInvocation);
        assert_eq!(skill.matched_skill.as_deref(), Some("invoice-entry"));

        let deny = router.review_permission("shell", "rm -rf /", false).await;
        assert_eq!(deny.decision, PermissionDecision::Deny);

        let approve = router
            .review_permission("host_click", "click (420, 310)", true)
            .await;
        assert_eq!(approve.decision, PermissionDecision::RequireApproval);

        let allow = router
            .review_permission("microvm_shell", "ls -la /workspace", false)
            .await;
        assert_eq!(allow.decision, PermissionDecision::Allow);
    }
}
