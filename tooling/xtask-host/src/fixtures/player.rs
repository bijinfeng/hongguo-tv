use std::sync::{Arc, Mutex};

use anyhow::Result;
use axum::Router;
use axum::extract::State;
use axum::response::Response;
use serde_json::{Value, json};

use super::*;

#[derive(Default)]
struct StateData {
    requests: Vec<FixtureRequest>,
    writes: Vec<Value>,
    library_session: u64,
    next_library_operation: u64,
    entries: Vec<Value>,
    receipts: std::collections::BTreeMap<String, (String, Value)>,
}

#[derive(Clone)]
struct PlayerState {
    data: Arc<Mutex<StateData>>,
    samples: Arc<Vec<Vec<u8>>>,
}

pub struct PlayerFixture {
    pub origin: String,
    pub port: u16,
    state: Arc<Mutex<StateData>>,
    server: ServerHandle,
}

impl PlayerFixture {
    pub fn requests(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("player fixture state")
            .requests
            .clone()
    }

    pub fn writes(&self) -> Vec<Value> {
        self.state
            .lock()
            .expect("player fixture state")
            .writes
            .clone()
    }

    pub fn close(&mut self) {
        self.server.close();
    }
}

fn drama() -> Value {
    json!({
        "series_id": "123",
        "title": "自制媒体验收",
        "cover": "",
        "intro": "",
        "episode_count": 3,
        "episodes": [
            { "index": 1, "video_id": "456", "locked": false },
            { "index": 2, "video_id": "457", "locked": false },
            { "index": 3, "video_id": "458", "locked": true }
        ]
    })
}

fn provider_payload() -> Value {
    json!({
        "providers": [{
            "provider_id": "hongguo",
            "display_name": "红果",
            "protocol_version": 1,
            "enabled": true,
            "trust": "builtin",
            "publisher": "host",
            "version": "1.0.0",
            "capabilities": {
                "detail": true,
                "episodes": true,
                "playback_resolve": true,
                "search": true,
                "browse": true,
                "suggestions": true,
                "seasons": true,
                "rankings": true,
                "calendar": true,
                "account": true,
                "share_resolve": false
            },
            "routes": [{ "route_id": "hongguo.app", "kind": "app", "priority": 1, "enabled": true }]
        }]
    })
}

fn library_snapshot(state: &StateData) -> Value {
    json!({
        "owner_id": "",
        "entries": state.entries,
        "favorites": []
    })
}

fn reply_ok(data: Value) -> Reply {
    Reply::ok(data)
}

fn reply_error(message: &str, status: u16) -> Reply {
    Reply::Json {
        status,
        body: json!({ "ok": false, "error": message }),
        delay_ms: 0,
    }
}

fn handle_request(player: &PlayerState, incoming: Incoming) -> (Reply, bool) {
    let state = &player.data;
    let samples = &player.samples;
    let method = incoming.method.clone();
    let path = incoming.path.clone();
    let url = incoming.url();
    let mut record = FixtureRequest {
        method: method.to_string(),
        url: url.clone(),
        ..FixtureRequest::default()
    };

    if let Some(token) = path.strip_prefix("/minireel-proxy/media/") {
        let sample = if token == "a".repeat(64) {
            samples.first()
        } else if token == "b".repeat(64) {
            samples.get(1)
        } else {
            None
        };
        let reply = match sample {
            Some(sample) => media_reply(&method, incoming.header("range"), sample),
            None => reply_error("Unknown media fixture", 404),
        };
        record.status = Some(match &reply {
            Reply::Json { status, .. } | Reply::Raw { status, .. } | Reply::Empty { status } => {
                *status
            }
        });
        state.lock().unwrap().requests.push(record);
        return (reply, method == Method::HEAD);
    }

    let mut state_guard = state.lock().expect("player fixture state");
    let reply = if (path == "/api/v1/library/session" || path == "/api/v1/library/operation")
        && method == Method::POST
    {
        if incoming.body.len() > MAX_FIXTURE_BODY {
            reply_error("Fixture request too large", 413)
        } else {
            match json_body(&incoming.body) {
                Err(_) => reply_error("Invalid fixture JSON", 400),
                Ok(change) => {
                    record.body = Some(change.clone());
                    if path == "/api/v1/library/session" {
                        if !incoming.query.is_empty() || change != json!({ "owner_id": "" }) {
                            reply_error("Invalid fixture guest session", 400)
                        } else {
                            state_guard.library_session += 1;
                            state_guard.next_library_operation = 1;
                            state_guard.receipts.clear();
                            reply_ok(json!({
                                "session_id": session_id(state_guard.library_session)
                            }))
                        }
                    } else {
                        let session = session_id(state_guard.library_session);
                        let operation = incoming.get("operation_id").map(str::to_string);
                        if state_guard.library_session == 0
                            || incoming.get("session_id") != Some(session.as_str())
                            || incoming.all("session_id").len() != 1
                            || incoming.all("operation_id").len() != 1
                            || incoming.query.len() != 2
                            || operation.as_deref().is_none_or(|value| {
                                value.is_empty()
                                    || !value.chars().all(|character| character.is_ascii_digit())
                                    || value.starts_with('0')
                            })
                        {
                            reply_error("Invalid fixture operation identity", 409)
                        } else {
                            let operation = operation.unwrap();
                            let payload = serde_json::to_string(&change).unwrap_or_default();
                            if let Some((previous_payload, previous_receipt)) =
                                state_guard.receipts.get(&operation)
                            {
                                if previous_payload == &payload {
                                    reply_ok(previous_receipt.clone())
                                } else {
                                    reply_error("Conflicting fixture operation payload", 409)
                                }
                            } else if operation != state_guard.next_library_operation.to_string() {
                                reply_error("Non-continuous fixture operation identity", 409)
                            } else if change.get("action").and_then(Value::as_str)
                                != Some("progress")
                                || change
                                    .get("owner_id")
                                    .and_then(Value::as_str)
                                    .is_some_and(|value| !value.is_empty())
                                || change.pointer("/drama/episodes").is_some()
                                || change.pointer("/drama/series_id").and_then(Value::as_str)
                                    != Some("123")
                                || change
                                    .get("episode")
                                    .and_then(Value::as_u64)
                                    .zip(change.get("video_id").and_then(Value::as_str))
                                    .is_none_or(|(episode, video)| {
                                        !matches!((episode, video), (1, "456") | (2, "457"))
                                    })
                            {
                                reply_error(
                                    "Player fixture accepts compact matching guest progress only",
                                    400,
                                )
                            } else {
                                state_guard.writes.push(change.clone());
                                state_guard.next_library_operation += 1;
                                let mut entry = change;
                                if let Some(object) = entry.as_object_mut() {
                                    object.remove("action");
                                    object.remove("owner_id");
                                    object.insert(
                                        "last_played_at".to_string(),
                                        Value::Number(
                                            std::time::SystemTime::now()
                                                .duration_since(std::time::UNIX_EPOCH)
                                                .map(|duration| duration.as_millis() as u64)
                                                .unwrap_or(0)
                                                .into(),
                                        ),
                                    );
                                }
                                state_guard.entries = vec![entry];
                                let receipt = json!({
                                    "session_id": session,
                                    "operation_id": operation,
                                    "outcome": {
                                        "status": "committed",
                                        "library": library_snapshot(&state_guard)
                                    }
                                });
                                state_guard
                                    .receipts
                                    .insert(operation, (payload, receipt.clone()));
                                reply_ok(receipt)
                            }
                        }
                    }
                }
            }
        }
    } else if path == "/api/v1/library" && method == Method::GET {
        reply_ok(library_snapshot(&state_guard))
    } else if path.starts_with("/api/v1/library") {
        reply_error("Unexpected library write", 409)
    } else if path == "/api/v1/search/history" || path == "/api/v1/search/suggestions" {
        reply_ok(json!({ "items": [] }))
    } else if path == "/api/v1/search/discovery" {
        reply_ok(json!({ "guesses": [], "boards": [] }))
    } else if path == "/api/v1/providers" {
        if !incoming.query.is_empty() || method != Method::GET {
            reply_error("Providers reject inputs", 400)
        } else {
            reply_ok(provider_payload())
        }
    } else if path == "/api/v1/account" {
        reply_ok(json!({
            "logged_in": false,
            "sync": { "state": "local", "pending": 0 },
            "qr_login_available": false
        }))
    } else if path == "/api/v1/search" {
        reply_ok(json!({
            "provider_id": "hongguo",
            "items": [drama()],
            "has_more": false,
            "next_offset": 0,
            "source": "app"
        }))
    } else if path == "/api/v1/series/detail" {
        reply_ok(drama())
    } else if path == "/api/v1/series/seasons"
        && method == Method::GET
        && incoming.get("series_id") == Some("123")
        && incoming.all("series_id").len() == 1
        && incoming.all("provider_id").len() <= 1
        && incoming
            .all("provider_id")
            .iter()
            .all(|provider| *provider == "hongguo")
        && incoming.query.len() == 1 + incoming.all("provider_id").len()
    {
        reply_ok(json!({ "items": [] }))
    } else if path == "/api/v1/play/info" {
        let vid = incoming.get("vid");
        let token = if vid == Some("457") { "b" } else { "a" }.repeat(64);
        reply_ok(json!({
            "path": format!("/minireel-proxy/media/{token}"),
            "vid": vid,
            "video_codec": "h264",
            "quality": "720P",
            "qualities": ["720P"]
        }))
    } else if path == "/api/v1/play/release" {
        reply_ok(json!({ "released": true }))
    } else {
        reply_error("Unknown player fixture route", 404)
    };
    record.status = Some(match &reply {
        Reply::Json { status, .. } | Reply::Raw { status, .. } | Reply::Empty { status } => *status,
    });
    state_guard.requests.push(record);
    (reply, false)
}

async fn handle(State(player): State<PlayerState>, request: axum::extract::Request) -> Response {
    let incoming = match incoming(request).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    let (reply, head) = handle_request(&player, incoming);
    render_reply(reply, head).await
}

pub fn player_fixture_on(port: u16) -> Result<PlayerFixture> {
    let samples = Arc::new(media_samples()?);
    let state = Arc::new(Mutex::new(StateData::default()));
    let router = Router::new().fallback(handle).with_state(PlayerState {
        data: state.clone(),
        samples,
    });
    let server = spawn_router(router, port)?;
    Ok(PlayerFixture {
        origin: server.origin.clone(),
        port: server.port,
        state,
        server,
    })
}

pub fn player_fixture() -> Result<PlayerFixture> {
    player_fixture_on(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn player_fixture_serves_original_ranges_and_records_only_explicit_progress() {
        let mut fixture = player_fixture().unwrap();
        let client = reqwest::blocking::Client::new();
        let origin = fixture.origin.clone();
        let get = |path: &str| client.get(format!("{origin}{path}")).send().unwrap();
        let json = |path: &str| -> Value { get(path).json().unwrap() };
        let detail = json("/api/v1/series/detail?series_id=123");
        let mut drama = detail["data"].clone();
        assert_eq!(drama["intro"], "");
        drama.as_object_mut().unwrap().remove("episodes");
        assert_eq!(
            json("/api/v1/series/seasons?series_id=123"),
            json!({ "ok": true, "data": { "items": [] } })
        );
        assert_eq!(
            json("/api/v1/series/seasons?series_id=123&provider_id=hongguo"),
            json!({ "ok": true, "data": { "items": [] } })
        );
        assert_eq!(
            json("/api/v1/providers")["data"]["providers"][0]["provider_id"],
            "hongguo"
        );
        let search = json("/api/v1/search?q=自制媒体&source=app");
        let search = &search["data"];
        assert_eq!(search["provider_id"], "hongguo");
        assert_eq!(search["source"], "app");
        assert_eq!(search["has_more"], false);
        assert_eq!(search["next_offset"], 0);
        assert_eq!(search["items"][0]["series_id"], drama["series_id"]);
        assert_eq!(get("/api/v1/series/not-a-route").status().as_u16(), 404);
        let info = json("/api/v1/play/info?vid=456");
        let path = info["data"]["path"].as_str().unwrap().to_string();
        assert_eq!(path, format!("/minireel-proxy/media/{}", "a".repeat(64)));
        let full = get(&path);
        assert_eq!(full.headers().get("content-type").unwrap(), "video/mp4");
        let bytes = full.bytes().unwrap().to_vec();
        let range = client
            .get(format!("{origin}{path}"))
            .header("Range", "bytes=8-15")
            .send()
            .unwrap();
        assert_eq!(range.status().as_u16(), 206);
        assert_eq!(
            range
                .headers()
                .get("content-range")
                .unwrap()
                .to_str()
                .unwrap(),
            format!("bytes 8-15/{}", bytes.len())
        );
        assert_eq!(range.bytes().unwrap().as_ref(), &bytes[8..16]);
        let invalid = client
            .get(format!("{origin}{path}"))
            .header("Range", "bytes=99-1")
            .send()
            .unwrap();
        assert_eq!(invalid.status().as_u16(), 416);
        let head = client.head(format!("{origin}{path}")).send().unwrap();
        assert_eq!(
            head.headers()
                .get("content-length")
                .unwrap()
                .to_str()
                .unwrap(),
            bytes.len().to_string()
        );
        assert!(fixture.writes().is_empty());
        let session: Value = client
            .post(format!("{origin}/api/v1/library/session"))
            .json(&json!({ "owner_id": "" }))
            .send()
            .unwrap()
            .json()
            .unwrap();
        let session_id = session["data"]["session_id"].as_str().unwrap().to_string();
        let write = json!({
            "action": "progress",
            "drama": drama,
            "episode": 1,
            "position": 2,
            "duration": 12,
            "video_id": "456",
            "completed": false
        });
        let operation = |id: &str| {
            format!("{origin}/api/v1/library/operation?session_id={session_id}&operation_id={id}")
        };
        let saved: Value = client
            .post(operation("1"))
            .json(&write)
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(fixture.writes(), vec![write.clone()]);
        let replay: Value = client
            .post(operation("1"))
            .json(&write)
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(
            replay["data"]["outcome"]["library"],
            saved["data"]["outcome"]["library"]
        );
        let mut conflict = write.clone();
        conflict["position"] = json!(3);
        assert_eq!(
            client
                .post(operation("1"))
                .json(&conflict)
                .send()
                .unwrap()
                .status()
                .as_u16(),
            409
        );
        let bad = client
            .post(operation("1"))
            .header("content-type", "application/json")
            .body("{")
            .send()
            .unwrap();
        assert_eq!(bad.status().as_u16(), 400);
        assert_eq!(
            client
                .post(format!("{origin}/api/v1/library"))
                .json(&write)
                .send()
                .unwrap()
                .status()
                .as_u16(),
            409
        );
        assert_eq!(fixture.writes().len(), 1);
        fixture.close();
    }
}
