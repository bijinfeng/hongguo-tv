use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, OnceLock};

use anyhow::{Result, anyhow, bail};
use axum::Router;
use axum::extract::State;
use axum::response::Response;
use serde::Serialize;
use serde_json::{Map, Value, json};

use super::*;

const IDS: [&str; 4] = ["101", "201", "301", "401"];
const MEDIA_A: &str =
    "/minireel-proxy/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const MEDIA_B: &str =
    "/minireel-proxy/media/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const MAX_SEASONS_BODY: usize = 32_768;

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

fn video_ids(id: &str) -> &'static [&'static str] {
    match id {
        "101" => &["1001", "1002"],
        "201" => &["2001", "2002"],
        _ => &[],
    }
}

fn media_paths() -> [&'static str; 2] {
    [MEDIA_A, MEDIA_B]
}

#[derive(Clone, Debug)]
pub struct FixtureQueue {
    pub endpoint: String,
    pub series_id: String,
    pub status: u16,
    pub delay_ms: u64,
    pub data: Option<Value>,
    pub body: Option<Value>,
}

impl FixtureQueue {
    pub fn new(endpoint: impl Into<String>, series_id: impl Into<String>) -> Self {
        Self {
            endpoint: endpoint.into(),
            series_id: series_id.into(),
            status: 200,
            delay_ms: 0,
            data: None,
            body: None,
        }
    }

    pub fn status(mut self, status: u16) -> Self {
        self.status = status;
        self
    }

    pub fn delay_ms(mut self, delay_ms: u64) -> Self {
        self.delay_ms = delay_ms;
        self
    }

    pub fn data(mut self, data: Value) -> Self {
        self.data = Some(data);
        self
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct SeasonsViolation {
    pub index: usize,
    pub method: String,
    pub url: String,
    pub status: u16,
    pub reason: String,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
#[cfg(test)]
pub struct SeasonsFixtureSelfcheck {
    pub requests: usize,
    pub writes: usize,
    pub invalid_requests_rejected: usize,
}

#[derive(Default)]
struct StateData {
    requests: Vec<FixtureRequest>,
    writes: Vec<FixtureRequest>,
    unknown: Vec<SeasonsViolation>,
    plans: Vec<FixtureQueue>,
    entries: Vec<Value>,
    keywords: Vec<String>,
    library_session: u64,
    next_library_operation: u64,
    library_receipts: BTreeMap<String, (String, Value)>,
}

#[derive(Clone)]
struct AppState {
    data: Arc<Mutex<StateData>>,
    origin: Arc<OnceLock<String>>,
    samples: Arc<Vec<Vec<u8>>>,
    images: Arc<Vec<Vec<u8>>>,
}

pub struct SeasonsFixture {
    pub origin: String,
    pub port: u16,
    state: Arc<Mutex<StateData>>,
    server: ServerHandle,
    dramas: BTreeMap<String, Value>,
}

impl SeasonsFixture {
    pub fn requests(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("seasons fixture state")
            .requests
            .clone()
    }

    pub fn writes(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("seasons fixture state")
            .writes
            .clone()
    }

    pub fn unknown(&self) -> Vec<SeasonsViolation> {
        self.state
            .lock()
            .expect("seasons fixture state")
            .unknown
            .clone()
    }

    pub fn dramas(&self) -> &BTreeMap<String, Value> {
        &self.dramas
    }

    pub fn queue(&mut self, plan: FixtureQueue) -> Result<()> {
        if !["detail", "seasons", "next"].contains(&plan.endpoint.as_str())
            || !IDS.contains(&plan.series_id.as_str())
        {
            bail!("Unknown fixture control target");
        }
        if !(200..=599).contains(&plan.status) {
            bail!("Invalid fixture response control");
        }
        if plan.data.is_some() && plan.body.is_some() {
            bail!("Use either data or a complete body");
        }
        self.state
            .lock()
            .expect("seasons fixture state")
            .plans
            .push(plan);
        Ok(())
    }

    #[cfg(test)]
    pub fn assert_read_only(&self) -> Result<()> {
        self.assert_read_only_since(0)
    }

    pub fn assert_read_only_since(&self, since: usize) -> Result<()> {
        let state = self.state.lock().expect("seasons fixture state");
        if state
            .writes
            .iter()
            .any(|row| row.index.unwrap_or(0) >= since)
        {
            bail!("Browsing must not mutate history or release media");
        }
        if state.unknown.iter().any(|row| row.index >= since) {
            bail!("Unexpected fixture request");
        }
        if state.requests.iter().any(|row| {
            row.index.unwrap_or(0) >= since
                && (row.url.contains("/play/") || row.url.contains("/minireel-proxy/"))
        }) {
            bail!("Browsing must not prepare or fetch media");
        }
        Ok(())
    }

    pub fn close(&mut self) {
        self.server.close();
    }
}

fn drama(origin: &str, id: &str) -> Value {
    let index = IDS.iter().position(|value| *value == id).unwrap_or(0);
    json!({
        "series_id": id,
        "title": format!("春山不负 · 第{}季", index + 1),
        "cover": format!("{origin}/seasons-cover/{index}"),
        "intro": "合成系列故事，使用本地自制媒体。",
        "episode_count": if id == "301" { 0 } else { 2 },
        "tags": ["都市"],
        "content_type": ""
    })
}

fn seasons(origin: &str) -> Vec<Value> {
    IDS.iter()
        .enumerate()
        .map(|(index, id)| {
            let mut value = json!({
                "drama": drama(origin, id),
                "season_index": index + 1,
                "label": format!("第{}季", index + 1),
                "playable": !video_ids(id).is_empty(),
                "upcoming": *id == "301"
            });
            let object = value.as_object_mut().expect("season object");
            if let Some(first) = video_ids(id).first() {
                object.insert("first_video_id".to_string(), json!(first));
            }
            if *id == "301" {
                object.insert("reservation_id".to_string(), json!(id));
            }
            value
        })
        .collect()
}

fn detail(origin: &str, id: &str) -> Value {
    let mut value = drama(origin, id);
    value.as_object_mut().expect("detail object").insert(
        "episodes".to_string(),
        Value::Array(
            video_ids(id)
                .iter()
                .enumerate()
                .map(|(index, video)| {
                    json!({
                        "index": index + 1,
                        "video_id": video,
                        "locked": false
                    })
                })
                .collect(),
        ),
    );
    value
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

fn snapshot(entries: &[Value]) -> Value {
    json!({
        "owner_id": "",
        "favorites": [],
        "entries": entries
    })
}

fn ok(data: Value) -> Reply {
    Reply::ok(data)
}

struct Outcome {
    reply: Reply,
    write_body: Option<Value>,
    unknown_reason: Option<String>,
}

impl Outcome {
    fn ok(reply: Reply, write_body: Option<Value>) -> Self {
        Self {
            reply,
            write_body,
            unknown_reason: None,
        }
    }

    fn invalid(reason: &str, write_body: Option<Value>) -> Self {
        Self {
            reply: Reply::Json {
                status: 400,
                body: json!({
                    "ok": false,
                    "code": "FIXTURE_UNEXPECTED",
                    "error": reason
                }),
                delay_ms: 0,
            },
            write_body,
            unknown_reason: Some(reason.to_string()),
        }
    }
}

fn as_integer(value: Option<&Value>) -> Option<u64> {
    match value? {
        Value::Number(number) => number.as_u64().or_else(|| {
            number
                .as_f64()
                .filter(|value| value.fract() == 0.0 && *value >= 0.0)
                .map(|value| value as u64)
        }),
        _ => None,
    }
}

fn finite_number(value: Option<&Value>) -> Option<f64> {
    value
        .and_then(Value::as_f64)
        .filter(|value| value.is_finite())
}

fn exact_keys(object: &Map<String, Value>, allowed: &[&str]) -> bool {
    object.keys().all(|key| allowed.contains(&key.as_str()))
}

fn exact_keys_count(object: &Map<String, Value>, expected: &[&str]) -> bool {
    object.len() == expected.len() && expected.iter().all(|key| object.contains_key(*key))
}

fn exact_provider_query(incoming: &Incoming, entries: &[(&str, Option<&str>)]) -> bool {
    let provider = incoming.get("provider_id");
    if provider.is_some_and(|value| value != "hongguo") {
        return false;
    }
    let mut expected = entries.to_vec();
    if provider.is_some() {
        expected.push(("provider_id", Some("hongguo")));
    }
    incoming.exact_query(&expected)
}

fn handle_post(incoming: &Incoming, state: &mut StateData) -> Outcome {
    if incoming.body.len() > MAX_SEASONS_BODY {
        return Outcome::invalid("Fixture body exceeds 32 KiB", None);
    }
    let Ok(change) = json_body(&incoming.body) else {
        return Outcome::invalid("Invalid fixture JSON", None);
    };
    let write_body = Some(change.clone());
    let object = match change.as_object() {
        Some(object) => object,
        None => return Outcome::invalid("Unsupported fixture history mutation", write_body),
    };
    if incoming.path == "/api/v1/search/history" && incoming.query.is_empty() {
        let action = object.get("action").and_then(Value::as_str);
        if action == Some("add")
            && exact_keys_count(object, &["action", "query"])
            && object
                .get("query")
                .and_then(Value::as_str)
                .is_some_and(|query| {
                    let trimmed = query.trim();
                    !trimmed.is_empty() && trimmed.chars().count() <= 256
                })
        {
            let query = object
                .get("query")
                .and_then(Value::as_str)
                .expect("validated query")
                .trim()
                .to_string();
            state.keywords.retain(|item| item != &query);
            state.keywords.insert(0, query);
            state.keywords.truncate(10);
            return Outcome::ok(ok(json!({ "items": state.keywords })), write_body);
        }
        if action == Some("clear") && exact_keys_count(object, &["action"]) {
            state.keywords.clear();
            return Outcome::ok(ok(json!({ "items": state.keywords })), write_body);
        }
        return Outcome::invalid("Unexpected recent search mutation", write_body);
    }
    if incoming.path == "/api/v1/play/release"
        && exact_keys_count(object, &["path"])
        && object
            .get("path")
            .and_then(Value::as_str)
            .is_some_and(|path| media_paths().contains(&path))
    {
        return Outcome::ok(ok(json!({ "released": true })), write_body);
    }
    if incoming.path == "/api/v1/library/session" && incoming.query.is_empty() {
        if change != json!({ "owner_id": "" }) {
            return Outcome::invalid("Unexpected fixture session owner", write_body);
        }
        state.library_session += 1;
        state.next_library_operation = 1;
        state.library_receipts.clear();
        return Outcome::ok(
            ok(json!({ "session_id": session_id(state.library_session) })),
            write_body,
        );
    }
    let session = session_id(state.library_session);
    let operation = incoming.get("operation_id").map(str::to_string);
    let valid_identity = incoming.path == "/api/v1/library/operation"
        && state.library_session != 0
        && incoming.exact_query(&[
            ("session_id", Some(session.as_str())),
            ("operation_id", operation.as_deref()),
        ])
        && operation.as_deref().is_some_and(|value| {
            !value.is_empty()
                && value.chars().all(|character| character.is_ascii_digit())
                && !value.starts_with('0')
        })
        && object
            .get("owner_id")
            .is_none_or(|owner| owner.is_null() || owner.as_str() == Some(""));
    if !valid_identity {
        return Outcome::invalid("Unexpected fixture write or owner", write_body);
    }
    let operation = operation.expect("validated operation");
    let payload = serde_json::to_string(&change).unwrap_or_default();
    if let Some((previous_payload, previous_receipt)) = state.library_receipts.get(&operation) {
        return if previous_payload == &payload {
            Outcome::ok(ok(previous_receipt.clone()), write_body)
        } else {
            Outcome::invalid("Conflicting fixture operation payload", write_body)
        };
    }
    if operation != state.next_library_operation.to_string() {
        return Outcome::invalid("Non-continuous fixture operation identity", write_body);
    }
    let action = object.get("action").and_then(Value::as_str);
    if action == Some("progress") {
        let drama_value = object.get("drama").and_then(Value::as_object);
        let id = drama_value
            .and_then(|drama| drama.get("series_id"))
            .and_then(Value::as_str);
        let episode = as_integer(object.get("episode"));
        let video_id = object.get("video_id").and_then(Value::as_str);
        let position = finite_number(object.get("position"));
        let duration = finite_number(object.get("duration"));
        let completed_valid = object.get("completed").is_none_or(Value::is_boolean);
        let valid = action == Some("progress")
            && id.is_some_and(|id| !video_ids(id).is_empty())
            && episode.is_some()
            && video_id.is_some()
            && id
                .zip(episode)
                .zip(video_id)
                .is_some_and(|((id, episode), video)| {
                    episode >= 1
                        && video_ids(id)
                            .get((episode - 1) as usize)
                            .is_some_and(|expected| *expected == video)
                })
            && position.is_some_and(|value| (0.0..=86400.0).contains(&value))
            && duration.is_some_and(|value| (0.0..=86400.0).contains(&value))
            && completed_valid
            && exact_keys(
                object,
                &[
                    "action",
                    "owner_id",
                    "drama",
                    "episode",
                    "video_id",
                    "position",
                    "duration",
                    "completed",
                ],
            )
            && drama_value.is_some_and(|drama| {
                exact_keys(
                    drama,
                    &[
                        "provider_id",
                        "series_id",
                        "title",
                        "cover",
                        "cover_fallback",
                        "intro",
                        "episode_count",
                        "tags",
                        "content_type",
                    ],
                ) && drama
                    .get("provider_id")
                    .is_none_or(|provider| provider.as_str() == Some("hongguo"))
            });
        if !valid {
            return Outcome::invalid(
                "History must contain only compact, matching fixture progress",
                write_body,
            );
        }
        let id = id.expect("validated id");
        let mut entry = change.clone();
        if let Some(entry_object) = entry.as_object_mut() {
            entry_object.remove("action");
            entry_object.remove("owner_id");
            entry_object.insert("last_played_at".to_string(), json!(now_ms()));
        }
        let mut next = vec![entry];
        next.extend(
            state
                .entries
                .iter()
                .filter(|row| row.pointer("/drama/series_id").and_then(Value::as_str) != Some(id))
                .cloned(),
        );
        state.entries = next;
    } else if action == Some("remove")
        && object.get("kind").and_then(Value::as_str) == Some("history")
        && object
            .get("series_id")
            .and_then(Value::as_str)
            .is_some_and(|id| IDS.contains(&id))
    {
        let id = object
            .get("series_id")
            .and_then(Value::as_str)
            .expect("validated series id");
        state
            .entries
            .retain(|row| row.pointer("/drama/series_id").and_then(Value::as_str) != Some(id));
    } else if action == Some("clear")
        && object.get("kind").and_then(Value::as_str) == Some("history")
    {
        state.entries.clear();
    } else {
        return Outcome::invalid("Unsupported fixture history mutation", write_body);
    }
    state.next_library_operation += 1;
    let receipt = json!({
        "session_id": session,
        "operation_id": operation,
        "outcome": {
            "status": "committed",
            "library": snapshot(&state.entries)
        }
    });
    state
        .library_receipts
        .insert(operation, (payload, receipt.clone()));
    Outcome::ok(ok(receipt), write_body)
}

fn handle_route(
    incoming: &Incoming,
    origin: &str,
    state: &mut StateData,
    samples: &[Vec<u8>],
    images: &[Vec<u8>],
) -> Outcome {
    let method = &incoming.method;
    if *method == Method::OPTIONS
        && [
            "/api/v1/library/session",
            "/api/v1/library/operation",
            "/api/v1/play/release",
            "/api/v1/search/history",
        ]
        .contains(&incoming.path.as_str())
    {
        return Outcome::ok(Reply::Empty { status: 204 }, None);
    }
    if *method == Method::POST {
        return handle_post(incoming, state);
    }
    if *method != Method::GET && *method != Method::HEAD {
        return Outcome::invalid("Unexpected method", None);
    }
    if let Some(index) = media_paths()
        .iter()
        .position(|path| *path == incoming.path)
        .filter(|_| incoming.query.is_empty())
    {
        let reply = media_reply(
            method,
            incoming.header("range"),
            samples.get(index).map(Vec::as_slice).unwrap_or(&[]),
        );
        return Outcome::ok(reply, None);
    }
    if *method != Method::GET {
        return Outcome::invalid("HEAD is only valid for media", None);
    }
    if incoming.path == "/api/v1/providers" {
        if !incoming.query.is_empty() {
            return Outcome::invalid("Providers reject inputs", None);
        }
        return Outcome::ok(ok(provider_payload()), None);
    }
    if incoming.path == "/api/v1/category" {
        let valid = incoming.exact_query(&[
            ("genre", Some("")),
            ("category_dim_theme", Some("")),
            ("sort", Some("")),
            ("selectors", Some("1")),
        ]);
        if !valid {
            return Outcome::invalid("Unexpected home directory parameters", None);
        }
        return Outcome::ok(
            ok(json!({ "items": [], "filters": [], "has_more": false })),
            None,
        );
    }
    if let Some(index) = incoming
        .path
        .strip_prefix("/seasons-cover/")
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|index| *index <= 3)
        .filter(|_| incoming.query.is_empty())
    {
        let bytes = images
            .get(index % images.len().max(1))
            .cloned()
            .unwrap_or_default();
        return Outcome::ok(
            Reply::Raw {
                status: 200,
                content_type: "image/png".to_string(),
                bytes,
                extra_headers: Vec::new(),
                delay_ms: 0,
            },
            None,
        );
    }
    let endpoint = match incoming.path.as_str() {
        "/api/v1/series/detail" => Some("detail"),
        "/api/v1/series/seasons" => Some("seasons"),
        "/api/v1/series/next-season" => Some("next"),
        _ => None,
    };
    if let Some(endpoint) = endpoint {
        let id = incoming.get("series_id").unwrap_or("").to_string();
        let valid = IDS.contains(&id.as_str())
            && if endpoint == "detail" {
                exact_provider_query(
                    incoming,
                    &[("series_id", Some(id.as_str())), ("content_type", Some(""))],
                )
            } else {
                exact_provider_query(incoming, &[("series_id", Some(id.as_str()))])
            };
        if !valid {
            return Outcome::invalid("Unexpected series identity or parameters", None);
        }
        let plan = state
            .plans
            .iter()
            .position(|plan| plan.endpoint == endpoint && plan.series_id == id)
            .map(|index| state.plans.remove(index))
            .unwrap_or_else(|| FixtureQueue::new(endpoint, id.clone()));
        let data = match endpoint {
            "detail" => detail(origin, &id),
            "seasons" => json!({ "items": seasons(origin) }),
            _ => {
                let index = IDS.iter().position(|value| *value == id).unwrap_or(0);
                json!({
                    "current_season": index + 1,
                    "next": if id == "101" { seasons(origin).get(1).cloned() } else { None }
                })
            }
        };
        let body = if let Some(body) = plan.body {
            body
        } else if plan.status == 200 {
            json!({ "ok": true, "data": plan.data.unwrap_or(data) })
        } else {
            json!({
                "ok": false,
                "code": "FIXTURE_OFFLINE",
                "error": "服务暂时不可用，请稍后重试"
            })
        };
        return Outcome::ok(
            Reply::Json {
                status: plan.status,
                body,
                delay_ms: plan.delay_ms,
            },
            None,
        );
    }
    if incoming.path == "/api/v1/play/info" {
        let id = incoming.get("series_id").unwrap_or("");
        let vid = incoming.get("vid").unwrap_or("");
        let index = video_ids(id).iter().position(|value| *value == vid);
        let valid = exact_provider_query(
            incoming,
            &[
                ("series_id", Some(id)),
                ("vid", Some(vid)),
                ("mode", Some("range")),
                ("codec_mode", Some("default")),
                ("content_type", Some("")),
                ("quality", incoming.get("quality")),
            ],
        ) && index.is_some()
            && incoming
                .get("quality")
                .is_some_and(|quality| quality.is_empty() || quality == "720P");
        if !valid {
            return Outcome::invalid(
                "Media preparation escaped the selected playable fixture episode",
                None,
            );
        }
        return Outcome::ok(
            ok(json!({
                "path": media_paths()[index.expect("validated media index")],
                "vid": vid,
                "video_codec": "h264",
                "quality": "720P",
                "qualities": ["720P"]
            })),
            None,
        );
    }
    if incoming.path == "/api/v1/library" && incoming.query.is_empty() {
        return Outcome::ok(ok(snapshot(&state.entries)), None);
    }
    if incoming.path == "/api/v1/account" {
        return Outcome::ok(
            ok(json!({
                "logged_in": false,
                "sync": { "state": "local", "pending": 0 },
                "qr_login_available": false
            })),
            None,
        );
    }
    if incoming.path == "/api/v1/search/history" {
        return Outcome::ok(ok(json!({ "items": state.keywords })), None);
    }
    if incoming.path == "/api/v1/search/suggestions" {
        return Outcome::ok(ok(json!({ "items": [] })), None);
    }
    if incoming.path == "/api/v1/search/discovery" {
        return Outcome::ok(ok(json!({ "guesses": [], "boards": [] })), None);
    }
    if incoming.path == "/api/v1/search" {
        return Outcome::ok(
            ok(json!({
                "provider_id": "hongguo",
                "items": IDS.iter().map(|id| drama(origin, id)).collect::<Vec<_>>(),
                "has_more": false,
                "next_offset": 0,
                "source": "app"
            })),
            None,
        );
    }
    if incoming.path == "/api/v1/lists/recommend" {
        return Outcome::ok(
            ok(json!({
                "channel": incoming.get("channel"),
                "items": [drama(origin, "101")],
                "has_more": false,
                "next_offset": 0,
                "feed_cell": "123",
                "feed_plan": "456",
                "session_id": "seasons-home"
            })),
            None,
        );
    }
    Outcome::invalid("Unknown fixture path", None)
}

struct CompletionGuard {
    state: Arc<Mutex<StateData>>,
    index: usize,
    armed: bool,
}

impl CompletionGuard {
    fn complete(mut self) {
        if let Ok(mut state) = self.state.lock()
            && let Some(record) = state.requests.get_mut(self.index)
        {
            record.completed_at = Some(now_ms());
        }
        self.armed = false;
    }
}

impl Drop for CompletionGuard {
    fn drop(&mut self) {
        if self.armed
            && let Ok(mut state) = self.state.lock()
            && let Some(record) = state.requests.get_mut(self.index)
        {
            record.aborted_at = Some(now_ms());
        }
    }
}

async fn handle(State(app): State<AppState>, request: axum::extract::Request) -> Response {
    let incoming = match incoming(request).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    let method = incoming.method.clone();
    let index = {
        let mut state = app.data.lock().expect("seasons fixture state");
        let index = state.requests.len();
        state.requests.push(FixtureRequest {
            method: method.to_string(),
            url: incoming.url(),
            index: Some(index),
            received_at: Some(now_ms()),
            ..FixtureRequest::default()
        });
        index
    };
    let guard = CompletionGuard {
        state: app.data.clone(),
        index,
        armed: true,
    };
    let origin = app.origin.get().cloned().unwrap_or_default();
    let outcome = {
        let mut state = app.data.lock().expect("seasons fixture state");
        handle_route(&incoming, &origin, &mut state, &app.samples, &app.images)
    };
    let status = match &outcome.reply {
        Reply::Json { status, .. } | Reply::Raw { status, .. } | Reply::Empty { status } => *status,
    };
    {
        let mut state = app.data.lock().expect("seasons fixture state");
        if let Some(record) = state.requests.get_mut(index) {
            record.status = Some(status);
        }
        if let Some(body) = outcome.write_body {
            let mut write = state.requests.get(index).cloned().unwrap_or_default();
            write.body = Some(body);
            state.writes.push(write);
        }
        if let Some(reason) = outcome.unknown_reason {
            state.unknown.push(SeasonsViolation {
                index,
                method: method.to_string(),
                url: incoming.url(),
                status,
                reason,
            });
        }
    }
    render_reply_guarded(outcome.reply, method == Method::HEAD, guard).await
}

async fn render_reply_guarded(reply: Reply, head: bool, guard: CompletionGuard) -> Response {
    use axum::body::{Body, Bytes};
    use futures_util::stream;
    use std::convert::Infallible;
    use std::time::Duration;

    let delay_ms = match &reply {
        Reply::Json { delay_ms, .. } | Reply::Raw { delay_ms, .. } => *delay_ms,
        Reply::Empty { .. } => 0,
    };
    if delay_ms == 0 {
        let response = render_reply(reply, head).await;
        guard.complete();
        return response;
    }

    let (mut response, bytes) = match reply {
        Reply::Json { status, body, .. } => {
            let bytes = serde_json::to_vec(&body).expect("fixture JSON serialization");
            let response = Response::builder()
                .status(StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR))
                .header("Content-Type", "application/json")
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*")
                .header("Access-Control-Allow-Headers", "Content-Type, Range")
                .header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
                .body(Body::empty())
                .expect("fixture response");
            (response, bytes)
        }
        Reply::Raw {
            status,
            content_type,
            bytes,
            extra_headers,
            ..
        } => {
            let mut builder = Response::builder()
                .status(StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR))
                .header("Content-Type", content_type)
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*");
            for (name, value) in extra_headers {
                builder = builder.header(name, value);
            }
            let response = builder.body(Body::empty()).expect("fixture response");
            (response, bytes)
        }
        Reply::Empty { status } => {
            let response = render_reply(Reply::Empty { status }, head).await;
            guard.complete();
            return response;
        }
    };

    if head {
        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        guard.complete();
        return response;
    }

    let body = Body::from_stream(stream::once(async move {
        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        guard.complete();
        Ok::<Bytes, Infallible>(Bytes::from(bytes))
    }));
    *response.body_mut() = body;
    response
}

pub fn seasons_fixture_on(port: u16) -> Result<SeasonsFixture> {
    let samples = media_samples()?;
    let images = cover_images(&["spring", "home", "night", "return"])?;
    let data = Arc::new(Mutex::new(StateData::default()));
    let origin = Arc::new(OnceLock::new());
    let router = Router::new().fallback(handle).with_state(AppState {
        data: data.clone(),
        origin: origin.clone(),
        samples: Arc::new(samples),
        images: Arc::new(images),
    });
    let server = spawn_router(router, port)?;
    origin
        .set(server.origin.clone())
        .map_err(|_| anyhow!("seasons fixture origin was already initialized"))?;
    let dramas = IDS
        .iter()
        .map(|id| ((*id).to_string(), detail(&server.origin, id)))
        .collect();
    Ok(SeasonsFixture {
        origin: server.origin.clone(),
        port: server.port,
        state: data,
        server,
        dramas,
    })
}

pub fn seasons_fixture() -> Result<SeasonsFixture> {
    seasons_fixture_on(0)
}

#[cfg(test)]
async fn selfcheck() -> Result<SeasonsFixtureSelfcheck> {
    use std::time::{Duration, Instant};

    let mut fixture = seasons_fixture()?;
    let client = reqwest::Client::new();
    let origin = fixture.origin.clone();
    let get = |path: &str| {
        let client = client.clone();
        let url = format!("{origin}{path}");
        async move { client.get(url).send().await }
    };
    let selector = get("/api/v1/series/seasons?series_id=101")
        .await?
        .json::<Value>()
        .await?;
    let providers = get("/api/v1/providers").await?.json::<Value>().await?;
    assert_eq!(providers["data"]["providers"][0]["provider_id"], "hongguo");
    assert_eq!(
        providers["data"]["providers"][0]["capabilities"]["seasons"],
        true
    );
    assert_eq!(
        selector["data"]["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|item| item["drama"]["series_id"].as_str().unwrap())
            .collect::<Vec<_>>(),
        IDS
    );
    assert!(selector["data"]["items"][2].get("first_video_id").is_none());
    assert!(selector["data"]["items"][3].get("first_video_id").is_none());
    let scoped_selector = get("/api/v1/series/seasons?series_id=101&provider_id=hongguo")
        .await?
        .json::<Value>()
        .await?;
    assert_eq!(
        scoped_selector["data"]["items"][0]["drama"]["series_id"],
        "101"
    );
    let detail_value = get("/api/v1/series/detail?series_id=101&content_type=")
        .await?
        .json::<Value>()
        .await?;
    assert_eq!(
        detail_value["data"]["episodes"].as_array().unwrap().len(),
        2
    );
    assert_eq!(
        get("/api/v1/series/detail?series_id=101&content_type=&provider_id=hongguo")
            .await?
            .status()
            .as_u16(),
        200
    );
    fixture.queue(FixtureQueue::new("detail", "101").status(503))?;
    assert_eq!(
        get("/api/v1/series/detail?series_id=101&content_type=")
            .await?
            .status()
            .as_u16(),
        503
    );
    assert_eq!(
        get("/api/v1/series/detail?series_id=101&content_type=")
            .await?
            .status()
            .as_u16(),
        200
    );
    let mut wrong = fixture.dramas()["101"].clone();
    wrong
        .as_object_mut()
        .unwrap()
        .insert("series_id".to_string(), json!("999"));
    fixture.queue(FixtureQueue::new("detail", "101").data(wrong))?;
    let wrong_reply = get("/api/v1/series/detail?series_id=101&content_type=")
        .await?
        .json::<Value>()
        .await?;
    assert_eq!(wrong_reply["data"]["series_id"], "999");
    fixture.queue(FixtureQueue::new("next", "101").delay_ms(35))?;
    let started = Instant::now();
    let next_reply = get("/api/v1/series/next-season?series_id=101")
        .await?
        .json::<Value>()
        .await?;
    assert!(started.elapsed() >= Duration::from_millis(30));
    assert_eq!(next_reply["data"]["next"]["drama"]["series_id"], "201");
    fixture.queue(FixtureQueue::new("next", "101").status(503))?;
    assert_eq!(
        get("/api/v1/series/next-season?series_id=101")
            .await?
            .status()
            .as_u16(),
        503
    );
    assert_eq!(
        get("/api/v1/series/next-season?series_id=101")
            .await?
            .status()
            .as_u16(),
        200
    );
    fixture.queue(FixtureQueue::new("detail", "201").delay_ms(200))?;
    let pending = tokio::spawn({
        let client = client.clone();
        let url = format!(
            "{}/api/v1/series/detail?series_id=201&content_type=",
            origin
        );
        async move { client.get(url).send().await?.bytes().await }
    });
    let deadline = Instant::now() + Duration::from_secs(1);
    while !fixture
        .requests()
        .iter()
        .any(|row| row.url.contains("detail?series_id=201"))
    {
        if Instant::now() >= deadline {
            bail!("cancelled fixture request was not recorded");
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    pending.abort();
    let _ = pending.await;
    let cancelled_index = fixture
        .requests()
        .iter()
        .find(|row| row.url.contains("detail?series_id=201"))
        .and_then(|row| row.index)
        .ok_or_else(|| anyhow!("cancelled fixture request index missing"))?;
    let deadline = Instant::now() + Duration::from_secs(1);
    loop {
        if fixture
            .requests()
            .get(cancelled_index)
            .and_then(|row| row.aborted_at)
            .is_some()
        {
            break;
        }
        if Instant::now() >= deadline {
            bail!("cancelled fixture request was not marked aborted");
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    fixture.assert_read_only()?;
    let keyword = client
        .post(format!("{}/api/v1/search/history", fixture.origin))
        .json(&json!({ "action": "add", "query": "春山" }))
        .send()
        .await?
        .json::<Value>()
        .await?;
    assert_eq!(keyword["data"]["items"], json!(["春山"]));
    let after_search = fixture.requests().len();
    let history = get("/api/v1/search/history").await?.json::<Value>().await?;
    assert_eq!(history["data"]["items"], json!(["春山"]));
    fixture.assert_read_only_since(after_search)?;
    let info = get("/api/v1/play/info?series_id=201&vid=2002&mode=range&codec_mode=default&content_type=&quality=")
        .await?
        .json::<Value>()
        .await?;
    let media_path = info["data"]["path"].as_str().unwrap().to_string();
    let media = client
        .get(format!("{}{media_path}", fixture.origin))
        .header("Range", "bytes=1-8")
        .send()
        .await?;
    assert_eq!(media.status().as_u16(), 206);
    assert_eq!(media.bytes().await?.len(), 8);
    let head = client
        .head(format!("{}{media_path}", fixture.origin))
        .send()
        .await?;
    assert_eq!(head.headers().get("content-type").unwrap(), "video/mp4");
    let mut progress_drama = fixture.dramas()["201"].clone();
    progress_drama.as_object_mut().unwrap().remove("episodes");
    let progress = json!({
        "action": "progress",
        "drama": progress_drama,
        "episode": 2,
        "video_id": "2002",
        "position": 1,
        "duration": 6
    });
    let session = client
        .post(format!("{}/api/v1/library/session", fixture.origin))
        .json(&json!({ "owner_id": "" }))
        .send()
        .await?
        .json::<Value>()
        .await?;
    let session_id = session["data"]["session_id"].as_str().unwrap();
    let saved = client
        .post(format!(
            "{}/api/v1/library/operation?session_id={session_id}&operation_id=1",
            origin
        ))
        .json(&progress)
        .send()
        .await?
        .json::<Value>()
        .await?;
    assert_eq!(
        saved["data"]["outcome"]["library"]["entries"][0]["drama"]["series_id"],
        "201"
    );
    let library = get("/api/v1/library").await?.json::<Value>().await?;
    assert_eq!(library["data"]["entries"].as_array().unwrap().len(), 1);
    assert!(fixture.assert_read_only().is_err());
    assert!(fixture.unknown().is_empty());
    assert_eq!(
        get("/api/v1/series/detail?series_id=101&content_type=bad")
            .await?
            .status()
            .as_u16(),
        400
    );
    assert_eq!(
        get("/api/v1/series/seasons?series_id=101&extra=")
            .await?
            .status()
            .as_u16(),
        400
    );
    assert_eq!(
        get("/api/v1/series/seasons?series_id=101&provider_id=other")
            .await?
            .status()
            .as_u16(),
        400
    );
    assert_eq!(
        get("/api/v1/providers?enabled=true")
            .await?
            .status()
            .as_u16(),
        400
    );
    let result = SeasonsFixtureSelfcheck {
        requests: fixture.requests().len(),
        writes: fixture.writes().len(),
        invalid_requests_rejected: fixture.unknown().len(),
    };
    fixture.close();
    Ok(result)
}

#[cfg(test)]
pub fn seasons_fixture_selfcheck() -> Result<SeasonsFixtureSelfcheck> {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?;
    runtime.block_on(selfcheck())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn seasons_fixture_selfcheck_covers_failures_media_and_writes() {
        let result = seasons_fixture_selfcheck().unwrap();
        assert!(result.requests > 0);
        assert!(result.writes >= 3);
        assert_eq!(result.invalid_requests_rejected, 4);
    }

    #[test]
    fn seasons_fixture_accepts_only_the_production_home_directory_query() {
        let mut fixture = seasons_fixture().unwrap();
        let client = reqwest::blocking::Client::new();
        let origin = fixture.origin.clone();
        let path = "/api/v1/category?genre=&category_dim_theme=&sort=&selectors=1";
        let response = client.get(format!("{origin}{path}")).send().unwrap();
        assert_eq!(response.status().as_u16(), 200);
        let body: Value = response.json().unwrap();
        assert_eq!(
            body["data"],
            json!({ "items": [], "filters": [], "has_more": false })
        );
        assert!(fixture.unknown().is_empty());
        for query in [
            path.replace("selectors=1", "selectors=0"),
            format!("{path}&genre=other"),
        ] {
            let status = client
                .get(format!("{origin}{query}"))
                .send()
                .unwrap()
                .status()
                .as_u16();
            assert_eq!(status, 400);
        }
        assert_eq!(fixture.unknown().len(), 2);
        assert!(fixture.writes().is_empty());
        fixture.close();
    }

    #[test]
    fn seasons_playback_fixture_serves_the_production_writer_and_keeps_receipts_on_replay() {
        let mut fixture = seasons_fixture().unwrap();
        let client = reqwest::blocking::Client::new();
        let origin = fixture.origin.clone();
        let detail: Value = client
            .get(format!(
                "{origin}/api/v1/series/detail?series_id=101&content_type="
            ))
            .send()
            .unwrap()
            .json()
            .unwrap();
        let mut drama = detail["data"].clone();
        drama.as_object_mut().unwrap().remove("episodes");
        let progress = json!({
            "action": "progress",
            "drama": drama,
            "episode": 1,
            "video_id": "1001",
            "position": 1,
            "duration": 12
        });
        let session: Value = client
            .post(format!("{origin}/api/v1/library/session"))
            .json(&json!({ "owner_id": "" }))
            .send()
            .unwrap()
            .json()
            .unwrap();
        let session_id = session["data"]["session_id"].as_str().unwrap().to_string();
        let operation = |id: &str| {
            format!("{origin}/api/v1/library/operation?session_id={session_id}&operation_id={id}")
        };
        let first: Value = client
            .post(operation("1"))
            .json(&progress)
            .send()
            .unwrap()
            .json()
            .unwrap();
        let mut moved = progress.clone();
        moved["position"] = json!(5);
        let second: Value = client
            .post(operation("2"))
            .json(&moved)
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(
            first["data"]["outcome"]["library"]["entries"][0]["position"],
            1
        );
        assert_eq!(
            second["data"]["outcome"]["library"]["entries"][0]["position"],
            5
        );
        let replay: Value = client
            .post(operation("1"))
            .json(&progress)
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(
            replay["data"]["outcome"]["library"],
            first["data"]["outcome"]["library"]
        );
        let mut conflict = progress.clone();
        conflict["position"] = json!(9);
        let conflict_reply: Value = client
            .post(operation("1"))
            .json(&conflict)
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert!(
            conflict_reply["error"]
                .as_str()
                .unwrap()
                .contains("Conflicting")
        );
        let continuous: Value = client
            .post(operation("4"))
            .json(&progress)
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert!(continuous["error"].as_str().unwrap().contains("continuous"));
        let library_post = client
            .post(format!("{origin}/api/v1/library"))
            .json(&progress)
            .send()
            .unwrap();
        assert_eq!(library_post.status().as_u16(), 400);
        fixture.close();
    }
}
