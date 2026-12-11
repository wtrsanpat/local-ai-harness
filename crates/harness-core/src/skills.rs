use serde::{Deserialize, Serialize};

/// Raw demonstration event captured by `native-macos` (ScreenCaptureKit + CGEventTap + AXUIElement).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordedEvent {
    pub timestamp_ms: u64,
    pub kind: String, // "click" | "double_click" | "keypress" | "type" | "scroll"
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub text: Option<String>,
    pub key: Option<String>,
    pub ax_role: Option<String>,
    pub ax_title: Option<String>,
    pub app_bundle_id: Option<String>,
}

/// Declarative, replayable JSON skill step.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum SkillStep {
    Click {
        x: i32,
        y: i32,
        #[serde(default)]
        ax_role: Option<String>,
        #[serde(default)]
        ax_title: Option<String>,
    },
    TypeText {
        text: String,
    },
    Keypress {
        key: String,
    },
    MoveRelative {
        dx: i32,
        dy: i32,
    },
    Wait {
        ms: u64,
    },
    Repeat {
        times: u32,
        #[serde(default)]
        offset_per_pass_x: i32,
        #[serde(default)]
        offset_per_pass_y: i32,
        steps: Vec<SkillStep>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SkillScript {
    pub name: String,
    pub description: String,
    pub target_app: Option<String>,
    pub steps: Vec<SkillStep>,
    pub adaptation_history: Vec<String>,
}

/// Compiles a raw sequence of macOS demonstration events into a structured declarative JSON skill.
pub fn compile_demonstration(
    name: &str,
    description: &str,
    events: &[RecordedEvent],
) -> SkillScript {
    let mut steps = Vec::new();
    let mut last_ts: Option<u64> = None;
    let mut target_app = None;

    for ev in events {
        if target_app.is_none() && ev.app_bundle_id.is_some() {
            target_app = ev.app_bundle_id.clone();
        }
        if let Some(prev) = last_ts {
            let delta = ev.timestamp_ms.saturating_sub(prev);
            if delta >= 250 {
                steps.push(SkillStep::Wait {
                    ms: delta.min(5000),
                });
            }
        }
        last_ts = Some(ev.timestamp_ms);

        match ev.kind.as_str() {
            "click" | "double_click" => {
                if let (Some(x), Some(y)) = (ev.x, ev.y) {
                    steps.push(SkillStep::Click {
                        x,
                        y,
                        ax_role: ev.ax_role.clone(),
                        ax_title: ev.ax_title.clone(),
                    });
                }
            }
            "type" => {
                if let Some(text) = &ev.text {
                    steps.push(SkillStep::TypeText { text: text.clone() });
                }
            }
            "keypress" => {
                if let Some(key) = &ev.key {
                    steps.push(SkillStep::Keypress { key: key.clone() });
                }
            }
            _ => {}
        }
    }

    SkillScript {
        name: name.to_string(),
        description: description.to_string(),
        target_app,
        steps,
        adaptation_history: Vec::new(),
    }
}

/// Applies natural-language spatial and logic adaptations to a compiled skill.
/// Example: "After completing one pass of this skill, move the cursor down 3cm / ~115px and repeat 5 times"
pub fn adapt_skill_nl(skill: &SkillScript, instruction: &str) -> SkillScript {
    let mut updated = skill.clone();
    let lower = instruction.to_lowercase();

    let px = extract_pixels(&lower).unwrap_or(0);
    let (dx, dy) = if lower.contains("down") {
        (0, px)
    } else if lower.contains("up") {
        (0, -px)
    } else if lower.contains("right") {
        (px, 0)
    } else if lower.contains("left") {
        (-px, 0)
    } else {
        (0, px)
    };

    let wants_repeat = lower.contains("repeat") || lower.contains("loop") || lower.contains("times");
    let repeat_count = extract_repeat_count(&lower).unwrap_or(if wants_repeat { 3 } else { 1 });

    if wants_repeat {
        let inner = updated.steps.clone();
        updated.steps = vec![SkillStep::Repeat {
            times: repeat_count,
            offset_per_pass_x: dx,
            offset_per_pass_y: dy,
            steps: inner,
        }];
    } else if dx != 0 || dy != 0 {
        updated.steps.push(SkillStep::MoveRelative { dx, dy });
    }

    updated.adaptation_history.push(instruction.to_string());
    updated
}

fn extract_pixels(lower: &str) -> Option<i32> {
    // Check explicit px first (e.g. "115px" or "~115 px")
    for token in lower.split(|c: char| !c.is_ascii_alphanumeric()) {
        if let Some(num) = token.strip_suffix("px") {
            if let Ok(val) = num.parse::<i32>() {
                return Some(val);
            }
        }
    }
    // Check cm conversion (~38px per cm at 96 DPI logical macOS points)
    for token in lower.split(|c: char| !c.is_ascii_alphanumeric() && c != '.') {
        if let Some(num) = token.strip_suffix("cm") {
            if let Ok(cm) = num.parse::<f32>() {
                return Some((cm * 38.3).round() as i32);
            }
        }
    }
    None
}

fn extract_repeat_count(lower: &str) -> Option<u32> {
    let words: Vec<&str> = lower.split_whitespace().collect();
    for (i, w) in words.iter().enumerate() {
        if (*w == "times" || *w == "passes") && i > 0 {
            if let Ok(n) = words[i - 1].trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>() {
                return Some(n);
            }
        }
        if *w == "repeat" && i + 1 < words.len() {
            if let Ok(n) = words[i + 1].trim_matches(|c: char| !c.is_ascii_digit()).parse::<u32>() {
                return Some(n);
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compiles_demonstration_and_applies_spatial_repeat_adaptation() {
        let events = vec![
            RecordedEvent {
                timestamp_ms: 0,
                kind: "click".into(),
                x: Some(200),
                y: Some(300),
                text: None,
                key: None,
                ax_role: Some("AXButton".into()),
                ax_title: Some("Approve".into()),
                app_bundle_id: Some("com.apple.Finder".into()),
            },
            RecordedEvent {
                timestamp_ms: 400,
                kind: "type".into(),
                x: None,
                y: None,
                text: Some("OK".into()),
                key: None,
                ax_role: None,
                ax_title: None,
                app_bundle_id: Some("com.apple.Finder".into()),
            },
        ];

        let compiled = compile_demonstration("approve-row", "Approve a single row", &events);
        assert_eq!(compiled.steps.len(), 3); // Click, Wait(400), TypeText

        let adapted = adapt_skill_nl(
            &compiled,
            "After completing one pass of this skill, move the cursor down 3cm / ~115px and repeat 5 times",
        );
        assert_eq!(adapted.steps.len(), 1);
        match &adapted.steps[0] {
            SkillStep::Repeat {
                times,
                offset_per_pass_x,
                offset_per_pass_y,
                steps,
            } => {
                assert_eq!(*times, 5);
                assert_eq!(*offset_per_pass_x, 0);
                assert_eq!(*offset_per_pass_y, 115);
                assert_eq!(steps.len(), 3);
            }
            other => panic!("Expected Repeat step, got {:?}", other),
        }
    }
}
