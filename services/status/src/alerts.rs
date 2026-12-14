//! Deduplicated webhook delivery for confirmed incident transitions.
//!
//! The state change is committed before this module runs. A webhook failure is recorded and
//! logged, but never rolls the component or incident state back.

use crate::{App, health::Transition};
use rusqlite::params;
use serde_json::{Value, json};
use std::time::Duration;
use tracing::warn;

const COOLDOWN_MS: u64 = 10 * 60 * 1000;

pub(crate) async fn deliver(app: &App, transitions: &[Transition]) {
    let Some(config) = app.config.alert.as_ref() else {
        return;
    };
    if transitions.is_empty() {
        return;
    }
    let Ok(client) = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::limited(2))
        .build()
    else {
        app.event("warn", "ALERT_CLIENT_FAILED", None, "alert", None);
        return;
    };
    for transition in transitions {
        if transition.maintenance {
            continue;
        }
        let Some(attempt) = claim(app, transition) else {
            continue;
        };
        let payload = payload(
            &config.provider,
            transition,
            &app.config.status_page_url,
            &app.config.vantage_label,
        );
        let result = client.post(&config.webhook_url).json(&payload).send().await;
        let (delivered, code) = match result {
            Ok(response) if response.status().is_success() => (true, None),
            Ok(response) => (
                false,
                Some(format!("ALERT_HTTP_{}", response.status().as_u16())),
            ),
            Err(_) => (false, Some("ALERT_TRANSPORT".to_owned())),
        };
        if let Ok(db) = app.db.lock() {
            let _ = db.execute(
                "UPDATE alert_deliveries SET delivered=?1, error_code=?2 WHERE id=?3",
                params![i64::from(delivered), code.as_deref(), attempt],
            );
        }
        if !delivered {
            warn!(
                component = transition.component,
                event = transition.event.as_str(),
                error_code = code.as_deref().unwrap_or("ALERT_UNKNOWN"),
                "webhook alert delivery failed"
            );
            app.event("warn", "ALERT_DELIVERY_FAILED", None, "alert", None);
        }
    }
}

fn claim(app: &App, transition: &Transition) -> Option<i64> {
    let db = app.db.lock().ok()?;
    let since = transition.at_ms.saturating_sub(COOLDOWN_MS) as i64;
    let duplicate: bool = db
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM alert_deliveries
             WHERE component=?1 AND event=?2 AND delivered=1 AND at_ms>=?3)",
            params![transition.component, transition.event.as_str(), since],
            |row| row.get(0),
        )
        .ok()?;
    if duplicate {
        return None;
    }
    db.execute(
        "INSERT INTO alert_deliveries(component, event, at_ms, delivered)
         VALUES (?1,?2,?3,0)",
        params![
            transition.component,
            transition.event.as_str(),
            transition.at_ms as i64
        ],
    )
    .ok()?;
    Some(db.last_insert_rowid())
}

fn payload(provider: &str, transition: &Transition, status_page_url: &str, vantage: &str) -> Value {
    let text = transition.message(vantage, status_page_url);
    match provider {
        "feishu" => json!({"msg_type":"text","content":{"text":text}}),
        "discord" => json!({"content":text}),
        "slack" => json!({"text":text}),
        _ => json!({
            "event": "status.transition",
            "transition": transition.event.as_str(),
            "component": transition.component,
            "from": transition.from.as_str(),
            "to": transition.to.as_str(),
            "occurredAt": transition.at_ms,
            "vantage": vantage,
            "statusPageUrl": status_page_url,
            "message": text,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::health::{Health, TransitionEvent};

    fn transition(event: TransitionEvent) -> Transition {
        Transition {
            component: "media",
            from: Health::Operational,
            to: Health::Outage,
            event,
            at_ms: 1,
            maintenance: false,
        }
    }

    #[test]
    fn provider_payloads_share_one_bounded_message_without_the_webhook() {
        let transition = transition(TransitionEvent::Opened);
        for provider in ["feishu", "discord", "slack", "webhook"] {
            let value = payload(
                provider,
                &transition,
                "https://site.example/status/",
                "VPS · 香港",
            );
            let text = value.to_string();
            assert!(text.contains("https://site.example/status/"));
            assert!(text.contains("media"));
            assert!(!text.contains("example.invalid"));
            assert!(text.len() < 2000);
        }
        assert_eq!(
            payload("feishu", &transition, "https://site.example/status/", "v")["msg_type"],
            "text"
        );
        assert!(
            payload("discord", &transition, "https://site.example/status/", "v")["content"]
                .as_str()
                .unwrap()
                .contains("红果")
        );
        assert_eq!(
            payload("webhook", &transition, "https://site.example/status/", "v")["transition"],
            "opened"
        );
    }
}
