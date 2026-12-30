use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, OnceLock};

use anyhow::{Result, anyhow, bail};
use axum::Router;
use axum::extract::State;
use axum::response::Response;
use serde::Serialize;
use serde_json::{Value, json};

use super::*;

#[derive(Clone, Copy, Debug, Default, Eq, PartialEq)]
pub enum DiscoveryScenario {
    #[default]
    Populated,
    FailureThenEmpty,
}

#[derive(Clone, Debug, Default)]
pub struct BrowsingOptions {
    pub discovery: DiscoveryScenario,
    pub feed: bool,
    pub detail_extras: bool,
    pub port: u16,
}

#[derive(Default)]
struct StateData {
    requests: Vec<FixtureRequest>,
    continuations: HashMap<String, u64>,
    keywords: Vec<String>,
    clear_attempts: u64,
    discovery_reads: u64,
    category_retries: HashSet<String>,
    feed_retries: HashSet<String>,
    writes: Vec<FixtureRequest>,
    library_session: u64,
    next_library_operation: u64,
    library_receipts: BTreeMap<String, (String, Value)>,
    unknown: Vec<FixtureRequest>,
    media: Vec<FixtureRequest>,
    known_drama_ids: BTreeSet<String>,
}

#[derive(Clone)]
struct AppState {
    data: Arc<Mutex<StateData>>,
    origin: Arc<OnceLock<String>>,
    discovery: DiscoveryScenario,
    feed: bool,
    detail_extras: bool,
}

pub struct BrowsingFixture {
    pub origin: String,
    pub port: u16,
    state: Arc<Mutex<StateData>>,
    server: ServerHandle,
}

impl BrowsingFixture {
    pub fn requests(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("browsing fixture state")
            .requests
            .clone()
    }

    pub fn writes(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("browsing fixture state")
            .writes
            .clone()
    }

    pub fn unknown(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("browsing fixture state")
            .unknown
            .clone()
    }

    pub fn media(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("browsing fixture state")
            .media
            .clone()
    }

    pub fn close(&mut self) {
        self.server.close();
    }
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DetailExtrasEvidence {
    pub suite: &'static str,
    pub passed: bool,
    pub detail_reads: usize,
    pub actor_reads: usize,
    pub writes: usize,
    pub media: usize,
    pub unknown: usize,
}

fn cover_path(index: u64) -> PathBuf {
    let names = ["home", "night", "return", "spring"];
    let directory = root().join("tooling/fixtures/covers");
    let selected = directory.join(format!("{}.jpg", names[(index % 4) as usize]));
    if selected.is_file() {
        selected
    } else {
        directory.join("night.jpg")
    }
}

fn cover_reply(index: u64) -> Reply {
    match std::fs::read(cover_path(index)) {
        Ok(bytes) => Reply::Raw {
            status: 200,
            content_type: "image/jpeg".to_string(),
            bytes,
            extra_headers: vec![("Cache-Control".to_string(), "no-store".to_string())],
            delay_ms: 0,
        },
        Err(_) => Reply::fixture_error("Missing fixture cover", 500),
    }
}

fn reply_error(message: &str, status: u16) -> Reply {
    Reply::error(message, status)
}

fn reject_unknown(
    record: FixtureRequest,
    state: &mut StateData,
    message: &str,
) -> (Reply, FixtureRequest) {
    state.unknown.push(record.clone());
    (Reply::fixture_error(message, 400), record)
}

fn drama(origin: &str, state: &mut StateData, index: u64) -> Value {
    let series_id = (123 + index).to_string();
    state.known_drama_ids.insert(series_id.clone());
    json!({
        "series_id": series_id,
        "title": if index > 0 { format!("重生之后 {}", index + 1) } else { "重生之后".to_string() },
        "cover": format!("{origin}/cover/{}", index % 4),
        "intro": "重新开始的故事。面对熟悉的选择，这一次她决定走自己的路。",
        "episode_count": 75,
        "episodes": (0..75).map(|offset| json!({
            "index": offset + 1,
            "video_id": (1000 + offset).to_string(),
            "locked": offset == 59
        })).collect::<Vec<_>>()
    })
}

fn summary(origin: &str, state: &mut StateData, index: u64) -> Value {
    let mut value = drama(origin, state, index);
    if let Some(object) = value.as_object_mut() {
        object.remove("episodes");
    }
    value
}

fn filters() -> Value {
    json!([
        {
            "type": "genre",
            "label": "体裁",
            "options": [
                { "id": "short_play", "label": "短剧" },
                { "id": "comic_series", "label": "漫剧" }
            ]
        },
        {
            "type": "category_dim_theme",
            "label": "主题",
            "options": [
                { "id": "cate_165", "label": "悬疑" },
                { "id": "cate_2", "label": "都市" },
                { "id": "cate_3", "label": "家庭" },
                { "id": "cate_4", "label": "古装" },
                { "id": "cate_5", "label": "重生" },
                { "id": "cate_6", "label": "古装穿越重生复仇" }
            ]
        },
        {
            "type": "sort",
            "label": "推荐",
            "options": [
                { "id": "hot_collect", "label": "最高收藏" },
                { "id": "online_time", "label": "最新" },
                { "id": "hot_score", "label": "最热门" }
            ]
        }
    ])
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

fn record_for(incoming: &Incoming) -> FixtureRequest {
    FixtureRequest {
        method: incoming.method.to_string(),
        url: incoming.url(),
        ..FixtureRequest::default()
    }
}

fn set_status(record: &mut FixtureRequest, reply: &Reply) {
    record.status = Some(match reply {
        Reply::Json { status, .. } | Reply::Raw { status, .. } | Reply::Empty { status } => *status,
    });
}

fn known_detail_id(id: &str) -> bool {
    !id.is_empty()
        && id.chars().all(|character| character.is_ascii_digit())
        && id
            .parse::<u64>()
            .is_ok_and(|value| (123..=204).contains(&value) || (300..=343).contains(&value))
}

fn detail_summary(origin: &str, id: &str) -> Value {
    let title = if id == "123" {
        "重生之后".to_string()
    } else if id == "124" {
        "重生之后 · 第2季".to_string()
    } else {
        format!("归途与春山 {id}")
    };
    let number = id.parse::<u64>().unwrap_or(0);
    json!({
        "series_id": id,
        "title": title,
        "cover": format!("{origin}/cover/{}", number % 4),
        "intro": "重新开始的故事。面对熟悉的选择，这一次她决定走自己的路。",
        "episode_count": 2
    })
}

fn detail_value(origin: &str, id: &str) -> Value {
    let actors = if id == "123" {
        json!([
            {
                "actor_id": "9007199254740993",
                "name": "林初与山海之间的漫长旅程还有那些未曾说完的故事在岁月流转之后再次走向春天的约定",
                "avatar": format!("{origin}/cover/0")
            },
            { "name": "没有演员编号的特别出演与漫长中文姓名", "avatar": "" }
        ])
    } else if id == "300" {
        json!([{
            "name": "只有姓名也应能安静读完的特别出演".repeat(7).chars().take(100).collect::<String>(),
            "avatar": ""
        }])
    } else {
        json!([])
    };
    let related = if id == "123" {
        Value::Array(
            (0..44)
                .map(|index| detail_summary(origin, &(300 + index).to_string()))
                .collect(),
        )
    } else {
        json!([])
    };
    let mut value = detail_summary(origin, id);
    if let Some(object) = value.as_object_mut() {
        object.insert(
            "episodes".to_string(),
            json!([
                { "index": 1, "video_id": format!("{id}1"), "locked": false },
                { "index": 2, "video_id": format!("{id}2"), "locked": false }
            ]),
        );
        object.insert("actors".to_string(), actors);
        object.insert("related".to_string(), related);
    }
    value
}

fn handle_detail_extras(
    incoming: &Incoming,
    origin: &str,
    record: &mut FixtureRequest,
    state: &mut StateData,
) -> Reply {
    if incoming.path.contains("/play/")
        || incoming.path.contains("/media/")
        || incoming.path.contains("/minireel-proxy/")
    {
        state.media.push(record.clone());
        return reply_error("Detail browsing must not prepare or read media", 409);
    }
    let exact = |entries: &[(&str, Option<&str>)]| incoming.exact_query(entries);
    let exact_provider = |entries: &[(&str, Option<&str>)]| {
        let provider = incoming.get("provider_id");
        if provider.is_some_and(|value| value != "hongguo") {
            return false;
        }
        let mut expected = entries.to_vec();
        if provider.is_some() {
            expected.push(("provider_id", Some("hongguo")));
        }
        incoming.exact_query(&expected)
    };

    if incoming.path == "/api/v1/library" && exact(&[]) {
        let summary = detail_summary(origin, "123");
        Reply::ok(json!({
            "owner_id": "",
            "favorites": [],
            "entries": [{
                "drama": summary,
                "episode": 1,
                "video_id": "1231",
                "position": 15,
                "last_played_at": 123
            }]
        }))
    } else if incoming.path == "/api/v1/account" && exact(&[]) {
        Reply::ok(json!({
            "logged_in": false,
            "sync": { "state": "local", "pending": 0 },
            "qr_login_available": false
        }))
    } else if incoming.path == "/api/v1/search/history" && exact(&[]) {
        Reply::ok(json!({ "items": [] }))
    } else if incoming.path == "/api/v1/category"
        && exact(&[
            ("genre", Some("")),
            ("category_dim_theme", Some("")),
            ("sort", Some("")),
            ("selectors", Some("1")),
        ])
    {
        Reply::ok(json!({
            "items": [],
            "filters": [],
            "has_more": false,
            "session_id": "",
            "next_offset": 0
        }))
    } else if incoming.path == "/api/v1/series/detail" {
        let id = incoming.get("series_id").unwrap_or("");
        if known_detail_id(id)
            && exact_provider(&[("series_id", Some(id)), ("content_type", Some(""))])
        {
            Reply::ok(detail_value(origin, id))
        } else {
            reject_unknown(
                record.clone(),
                state,
                "Unexpected detail identity or parameters",
            )
            .0
        }
    } else if incoming.path == "/api/v1/series/seasons" {
        let id = incoming.get("series_id").unwrap_or("");
        if known_detail_id(id) && exact_provider(&[("series_id", Some(id))]) {
            let items = if id == "123" || id == "124" {
                ["123", "124"]
                    .iter()
                    .enumerate()
                    .map(|(index, season)| {
                        json!({
                            "drama": detail_summary(origin, season),
                            "season_index": index + 1,
                            "label": format!("第{}季", index + 1),
                            "playable": true,
                            "upcoming": false,
                            "first_video_id": format!("{season}1")
                        })
                    })
                    .collect::<Vec<_>>()
            } else {
                Vec::new()
            };
            Reply::ok(json!({ "items": items }))
        } else {
            reject_unknown(
                record.clone(),
                state,
                "Unexpected season identity or parameters",
            )
            .0
        }
    } else if incoming.path == "/api/v1/actors/works"
        && exact_provider(&[("actor_id", Some("9007199254740993"))])
    {
        Reply::ok(json!({
            "actor": {
                "id": "9007199254740993",
                "name": "林初与山海之间的漫长旅程还有那些未曾说完的故事在岁月流转之后再次走向春天的约定",
                "avatar": format!("{origin}/cover/0"),
                "description": ""
            },
            "items": (0..82)
                .map(|index| detail_summary(origin, &(123 + index).to_string()))
                .collect::<Vec<_>>()
        }))
    } else {
        reject_unknown(
            record.clone(),
            state,
            "Unknown detail extras acceptance route",
        )
        .0
    }
}

fn handle_feed_library(
    incoming: &Incoming,
    record: &mut FixtureRequest,
    state: &mut StateData,
) -> Option<Reply> {
    if incoming.method != Method::POST
        || (incoming.path != "/api/v1/library/session"
            && incoming.path != "/api/v1/library/operation")
    {
        return None;
    }
    if incoming.body.len() > MAX_FIXTURE_BODY {
        return Some(reply_error("Fixture request too large", 413));
    }
    let Ok(change) = json_body(&incoming.body) else {
        return Some(reply_error("Invalid fixture JSON", 400));
    };
    record.body = Some(change.clone());
    if incoming.path == "/api/v1/library/session" {
        if !incoming.query.is_empty() || change != json!({ "owner_id": "" }) {
            return Some(reply_error("Invalid fixture guest session", 400));
        }
        state.library_session += 1;
        state.next_library_operation = 1;
        state.library_receipts.clear();
        return Some(Reply::ok(json!({
            "session_id": session_id(state.library_session)
        })));
    }
    let session = session_id(state.library_session);
    let operation = incoming.get("operation_id").map(str::to_string);
    let valid_operation = operation.as_deref().is_some_and(|value| {
        !value.is_empty()
            && value.chars().all(|character| character.is_ascii_digit())
            && !value.starts_with('0')
    });
    if state.library_session == 0
        || incoming.get("session_id") != Some(session.as_str())
        || incoming.all("session_id").len() != 1
        || incoming.all("operation_id").len() != 1
        || incoming.query.len() != 2
        || !valid_operation
    {
        return Some(reply_error("Invalid fixture operation identity", 409));
    }
    let operation = operation.expect("validated operation");
    let payload = serde_json::to_string(&change).unwrap_or_default();
    if let Some((previous_payload, previous_receipt)) = state.library_receipts.get(&operation) {
        return Some(if previous_payload == &payload {
            Reply::ok(previous_receipt.clone())
        } else {
            reply_error("Conflicting fixture operation payload", 409)
        });
    }
    if operation != state.next_library_operation.to_string() {
        return Some(reply_error(
            "Non-continuous fixture operation identity",
            409,
        ));
    }
    let valid = change.get("action").and_then(Value::as_str) == Some("progress")
        && change
            .get("owner_id")
            .and_then(Value::as_str)
            .is_none_or(str::is_empty)
        && change.get("drama").is_some_and(Value::is_object)
        && change.pointer("/drama/episodes").is_none()
        && change.pointer("/drama/comments").is_none();
    if !valid {
        return Some(reply_error(
            "Feed fixture accepts compact guest progress only",
            400,
        ));
    }
    state.writes.push(FixtureRequest {
        body: Some(change.clone()),
        ..record.clone()
    });
    state.next_library_operation += 1;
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
    let receipt = json!({
        "session_id": session,
        "operation_id": operation,
        "outcome": {
            "status": "committed",
            "library": {
                "owner_id": "",
                "favorites": [],
                "entries": [entry]
            }
        }
    });
    state
        .library_receipts
        .insert(operation, (payload, receipt.clone()));
    Some(Reply::ok(receipt))
}

fn handle_browsing(
    incoming: &Incoming,
    origin: &str,
    record: &mut FixtureRequest,
    state: &mut StateData,
    discovery: DiscoveryScenario,
    feed: bool,
) -> Reply {
    if incoming.path == "/api/v1/series/seasons" {
        let series = incoming.get("series_id").unwrap_or("");
        if incoming.method != Method::GET
            || incoming.query.len() != 1
            || !state.known_drama_ids.contains(series)
        {
            return reply_error(
                "Unexpected seasonless browsing drama identity or parameters",
                400,
            );
        }
        return Reply::ok(json!({ "items": [] }));
    }
    if feed && incoming.path.starts_with("/minireel-proxy/media/") {
        let token = incoming.path.rsplit('/').next().unwrap_or("");
        let samples = media_samples().unwrap_or_default();
        let sample = if token == "a".repeat(64) {
            samples.first()
        } else if token == "b".repeat(64) {
            samples.get(1)
        } else {
            None
        };
        return match sample {
            Some(sample) if incoming.method == Method::GET || incoming.method == Method::HEAD => {
                media_reply(&incoming.method, incoming.header("range"), sample)
            }
            _ => reply_error("Unknown fixture media", 404),
        };
    }
    if feed && incoming.path == "/api/v1/lists/recommend" {
        let channel = incoming.get("channel").unwrap_or("").to_string();
        let more = incoming.has("offset");
        let offset = incoming
            .get("offset")
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(0);
        let retry_key = format!("{channel}:{offset}");
        if channel == "16" && !more {
            state.feed_retries.clear();
        }
        let should_fail = ((channel == "39" && !more) || (channel == "16" && offset == 6))
            && !state.feed_retries.contains(&retry_key);
        if should_fail {
            state.feed_retries.insert(retry_key);
            return reply_error("推荐暂时不可用", 503).with_delay(300);
        }
        let ids: Vec<u64> = if channel == "39" {
            if more { vec![300] } else { Vec::new() }
        } else if channel == "36" {
            if more { vec![101, 102] } else { vec![100, 101] }
        } else if !more {
            vec![0, 1]
        } else if offset == 6 {
            Vec::new()
        } else {
            vec![1, 2]
        };
        let items = ids
            .into_iter()
            .map(|index| summary(origin, state, index))
            .collect::<Vec<_>>();
        let next_offset = if channel != "16" && !more {
            0
        } else {
            offset + 6
        };
        return Reply::ok(json!({
            "channel": channel,
            "items": items,
            "has_more": if channel == "16" { offset < 12 } else { !more },
            "next_offset": next_offset,
            "feed_cell": "123",
            "feed_plan": "456",
            "session_id": format!("fixture-feed-{channel}-{offset}"),
            "diagnostics": {}
        }))
        .with_delay(300);
    }
    if feed && incoming.path == "/api/v1/play/info" {
        let vid = incoming.get("vid");
        let token = if vid == Some("1001") { "b" } else { "a" }.repeat(64);
        return Reply::ok(json!({
            "path": format!("/minireel-proxy/media/{token}"),
            "vid": vid,
            "quality": "720P",
            "qualities": ["720P"]
        }));
    }
    if feed && incoming.path == "/api/v1/play/release" {
        return Reply::ok(json!({ "released": true }));
    }
    if feed && let Some(reply) = handle_feed_library(incoming, record, state) {
        return reply;
    }
    if incoming.path == "/api/v1/category" {
        if incoming.method != Method::GET || incoming.has("q") {
            return reply_error("Invalid category input", 400);
        }
        let genre = incoming.get("genre").unwrap_or("").to_string();
        let theme = incoming.get("category_dim_theme").unwrap_or("").to_string();
        let sort = incoming.get("sort").unwrap_or("").to_string();
        let offset = incoming
            .get("offset")
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(0);
        let selection = format!("{genre}:{theme}:{sort}");
        if offset == 0 {
            state.category_retries.remove(&selection);
        }
        if offset == 30 && !state.category_retries.contains(&selection) {
            state.category_retries.insert(selection.clone());
            return reply_error("分类续页暂时不可用", 503).with_delay(180);
        }
        let family = if genre == "comic_series" { 100 } else { 0 };
        let base = match theme.as_str() {
            "cate_165" => 50,
            "cate_2" => 70,
            _ => 0,
        };
        let items = if offset == 30 || theme == "cate_3" {
            Vec::new()
        } else {
            let count = if offset > 0 { 12 } else { 18 };
            (0..count)
                .map(|index| {
                    summary(
                        origin,
                        state,
                        family + base + if offset > 0 { 16 } else { 0 } + index,
                    )
                })
                .collect::<Vec<_>>()
        };
        let mut body = json!({
            "items": items,
            "has_more": offset < 45 && theme != "cate_3",
            "next_offset": if offset > 0 { offset + 15 } else { 30 },
            "session_id": format!("fixture-{selection}-{}", offset + 15)
        });
        if incoming.get("selectors") == Some("1") {
            body.as_object_mut()
                .expect("category body object")
                .insert("filters".to_string(), filters());
        }
        return Reply::ok(body).with_delay(if offset > 0 { 180 } else { 450 });
    }
    if incoming.path == "/api/v1/search/discovery" {
        if !incoming.query.is_empty() || incoming.method != Method::GET {
            return reply_error("Discovery rejects inputs", 400);
        }
        state.discovery_reads += 1;
        if discovery == DiscoveryScenario::FailureThenEmpty {
            if state.discovery_reads % 2 == 1 {
                return reply_error("合成发现失败", 503).with_delay(1400);
            }
            return Reply::ok(json!({ "guesses": [], "boards": [] }));
        }
        let guesses = [
            format!("推荐词{}", state.discovery_reads),
            "山海归来".to_string(),
        ]
        .into_iter()
        .map(|query| {
            json!({
                "series_id": "",
                "title": query,
                "query": query,
                "cover": "",
                "intro": ""
            })
        })
        .collect::<Vec<_>>();
        let short = (0..6)
            .map(|index| {
                let mut item = drama(origin, state, index + 40);
                item.as_object_mut()
                    .expect("drama object")
                    .insert("content_type".to_string(), json!("1"));
                item
            })
            .collect::<Vec<_>>();
        let comic = (0..6)
            .map(|index| {
                let mut item = drama(origin, state, index + 46);
                item.as_object_mut()
                    .expect("drama object")
                    .insert("content_type".to_string(), json!("1004"));
                item
            })
            .collect::<Vec<_>>();
        return Reply::ok(json!({
            "guesses": guesses,
            "boards": [
                { "id": "short", "items": short },
                { "id": "comic", "items": comic }
            ]
        }));
    }
    if incoming.path == "/api/v1/search/suggestions" {
        let query = incoming.get("q");
        if query == Some("建议失败") {
            return reply_error("合成联想失败", 503);
        }
        if query == Some("无建议") {
            return Reply::ok(json!({ "items": [] }));
        }
        return Reply::ok(json!({
            "items": [
                {
                    "kind": "short_play_actor",
                    "key": "actor-opaque",
                    "name": "林初",
                    "actor_id": "9007199254740993",
                    "meta": "演员"
                },
                {
                    "kind": "short_play_name",
                    "key": "series-opaque",
                    "name": "重生之后",
                    "drama": drama(origin, state, 0),
                    "meta": "75 集"
                },
                { "kind": "common_query", "key": "keyword-opaque", "name": "山海归来" },
                { "kind": "common_query", "key": "long-opaque", "name": "词".repeat(81) }
            ]
        }));
    }
    if incoming.path == "/api/v1/actors/works" {
        if incoming.get("actor_id") != Some("9007199254740993") {
            return reply_error("Wrong actor identity", 400);
        }
        return Reply::ok(json!({
            "actor": {
                "id": "9007199254740993",
                "name": "林初",
                "description": "用故事连接每一种生活。",
                "avatar": format!("{origin}/cover/0")
            },
            "items": (0..82).map(|index| drama(origin, state, index)).collect::<Vec<_>>()
        }))
        .with_delay(360);
    }
    if incoming.path == "/api/v1/search/history" {
        if incoming.method == Method::POST {
            if incoming.body.len() > 4096 {
                return reply_error("Fixture keyword request too large", 413);
            }
            let Ok(action) = json_body(&incoming.body) else {
                return reply_error("Invalid fixture JSON", 400);
            };
            record.body = Some(action.clone());
            if action.get("action").and_then(Value::as_str) == Some("clear") {
                state.clear_attempts += 1;
                if state.clear_attempts % 2 == 1 {
                    return reply_error("合成清空失败", 503).with_delay(500);
                }
                state.keywords.clear();
            } else if action.get("action").and_then(Value::as_str) == Some("add")
                && action.get("query").and_then(Value::as_str).is_some()
            {
                let query = action
                    .get("query")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                state.keywords.retain(|term| term != &query);
                state.keywords.insert(0, query);
                state.keywords.truncate(10);
            } else {
                return reply_error("Invalid fixture keyword action", 400);
            }
        }
        return Reply::ok(json!({ "items": state.keywords }));
    }
    if incoming.method == Method::POST {
        return reply_error("Acceptance fixture rejects writes", 409);
    }
    if incoming.path == "/api/v1/library" {
        return Reply::ok(json!({
            "owner_id": "",
            "favorites": [],
            "entries": [{
                "drama": summary(origin, state, 0),
                "episode": 59,
                "video_id": "1058",
                "position": 15,
                "last_played_at": 123
            }]
        }));
    }
    if incoming.path == "/api/v1/account" {
        return Reply::ok(json!({
            "logged_in": false,
            "sync": { "state": "local", "pending": 0 },
            "qr_login_available": false
        }));
    }
    if incoming.path == "/api/v1/search" {
        let cursor = incoming.get("cursor");
        let offset = cursor
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(0);
        let term = incoming.get("q").unwrap_or("").to_string();
        if offset == 0 {
            state.continuations.insert(term.clone(), 0);
        } else {
            let attempt = state.continuations.get(&term).copied().unwrap_or(0) + 1;
            state.continuations.insert(term.clone(), attempt);
            if offset == 1 && attempt == 1 {
                return reply_error("合成分页失败", 503).with_delay(1200);
            }
        }
        let (start, count) = match offset {
            0 => (0, 40),
            1 => (39, 25),
            _ => (63, 17),
        };
        let items = (0..count)
            .map(|index| drama(origin, state, start + index))
            .collect::<Vec<_>>();
        let mut body = json!({
            "provider_id": "hongguo",
            "items": items,
            "has_more": offset < 2,
            "next_offset": offset + 1,
            "source": "app"
        });
        if offset < 2 {
            body.as_object_mut()
                .expect("search body object")
                .insert("cursor".to_string(), json!((offset + 1).to_string()));
        }
        return Reply::ok(body).with_delay(if offset > 0 { 1200 } else { 0 });
    }
    if incoming.path == "/api/v1/series/detail" {
        let series = incoming.get("series_id").unwrap_or("");
        if !state.known_drama_ids.contains(series) {
            return reply_error("Unknown browsing drama identity", 404);
        }
        let index = series.parse::<u64>().unwrap_or(123).saturating_sub(123);
        return Reply::ok(drama(origin, state, index));
    }
    if incoming.path == "/api/v1/play/info" {
        return reply_error("CORE_NOT_IMPLEMENTED", 501);
    }
    reply_error("Unknown acceptance route", 404)
}

async fn handle(State(app): State<AppState>, request: axum::extract::Request) -> Response {
    let incoming = match incoming(request).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    let method = incoming.method.clone();
    let mut record = record_for(&incoming);
    let origin = app.origin.get().cloned().unwrap_or_default();
    let reply = {
        let mut state = app.data.lock().expect("browsing fixture state");
        if method == Method::OPTIONS {
            Reply::Empty { status: 204 }
        } else if app.detail_extras && method != Method::GET {
            record.body = Some(Value::String(
                String::from_utf8_lossy(&incoming.body).into_owned(),
            ));
            state.writes.push(record.clone());
            reply_error("Detail browsing must not write", 409)
        } else if incoming.path.starts_with("/cover/") {
            let index = incoming
                .path
                .rsplit('/')
                .next()
                .and_then(|value| value.parse::<u64>().ok())
                .unwrap_or(0);
            cover_reply(index)
        } else if incoming.path == "/api/v1/providers" {
            if !incoming.query.is_empty() || method != Method::GET {
                reply_error("Providers reject inputs", 400)
            } else {
                Reply::ok(provider_payload())
            }
        } else if app.detail_extras {
            handle_detail_extras(&incoming, &origin, &mut record, &mut state)
        } else {
            handle_browsing(
                &incoming,
                &origin,
                &mut record,
                &mut state,
                app.discovery,
                app.feed,
            )
        }
    };
    set_status(&mut record, &reply);
    app.data
        .lock()
        .expect("browsing fixture state")
        .requests
        .push(record);
    render_reply(reply, method == Method::HEAD).await
}

pub fn browsing_fixture(options: BrowsingOptions) -> Result<BrowsingFixture> {
    let data = Arc::new(Mutex::new(StateData::default()));
    let origin = Arc::new(OnceLock::new());
    let app = AppState {
        data: data.clone(),
        origin: origin.clone(),
        discovery: options.discovery,
        feed: options.feed,
        detail_extras: options.detail_extras,
    };
    let router = Router::new().fallback(handle).with_state(app);
    let server = spawn_router(router, options.port)?;
    origin
        .set(server.origin.clone())
        .map_err(|_| anyhow!("browsing fixture origin was already initialized"))?;
    Ok(BrowsingFixture {
        origin: server.origin.clone(),
        port: server.port,
        state: data,
        server,
    })
}

pub fn detail_extras_fixture() -> Result<BrowsingFixture> {
    browsing_fixture(BrowsingOptions {
        detail_extras: true,
        ..BrowsingOptions::default()
    })
}

pub fn verify_detail_extras_requests(
    fixture: &BrowsingFixture,
    completed: bool,
) -> Result<DetailExtrasEvidence> {
    let state = fixture.state.lock().expect("browsing fixture state");
    if !state.writes.is_empty() {
        bail!("Detail browsing must never write");
    }
    if !state.media.is_empty() {
        bail!("Detail browsing must never prepare or fetch media");
    }
    if !state.unknown.is_empty() {
        bail!("Every detail browsing request must match a known exact route");
    }
    if state.requests.iter().any(|request| request.method != "GET") {
        bail!("Only GET is allowed");
    }
    if state.requests.iter().any(|request| {
        request.url.contains("/play/")
            || request.url.contains("/media/")
            || request.url.contains("/minireel-proxy/")
    }) {
        bail!("Detail browsing must never prepare or fetch media");
    }
    let details = state
        .requests
        .iter()
        .filter(|request| {
            request
                .url
                .split('?')
                .next()
                .is_some_and(|path| path == "/api/v1/series/detail")
        })
        .collect::<Vec<_>>();
    let actors = state
        .requests
        .iter()
        .filter(|request| {
            request
                .url
                .split('?')
                .next()
                .is_some_and(|path| path == "/api/v1/actors/works")
        })
        .collect::<Vec<_>>();
    if completed {
        for id in ["123", "124", "204", "343"] {
            if !details
                .iter()
                .any(|request| request.url.contains(&format!("series_id={id}")))
            {
                bail!("Detail {id} must be read");
            }
        }
        if actors.is_empty() {
            bail!("Actor works must be read");
        }
    }
    if actors.iter().any(|request| {
        let Some(query) = request.url.split_once('?').map(|(_, query)| query) else {
            return true;
        };
        let entries = form_urlencoded::parse(query.as_bytes()).collect::<Vec<_>>();
        !entries
            .iter()
            .any(|(key, value)| key == "actor_id" && value == "9007199254740993")
            || entries.iter().any(|(key, value)| {
                (key == "actor_id" && value != "9007199254740993")
                    || (key == "provider_id" && value != "hongguo")
                    || (key != "actor_id" && key != "provider_id")
            })
    }) {
        bail!("Actor identity must stay an exact decimal string");
    }
    if details.iter().any(|request| {
        let Some(query) = request.url.split_once('?').map(|(_, query)| query) else {
            return true;
        };
        let entries = form_urlencoded::parse(query.as_bytes()).collect::<Vec<_>>();
        !(entries.len() == 2 || entries.len() == 3)
            || !entries
                .iter()
                .any(|(key, value)| key == "content_type" && value.is_empty())
            || entries.iter().any(|(key, value)| {
                (key == "provider_id" && value != "hongguo")
                    || !["series_id", "content_type", "provider_id"].contains(&key.as_ref())
            })
    }) {
        bail!("Detail requests must preserve the empty content type");
    }
    Ok(DetailExtrasEvidence {
        suite: "detail-extras",
        passed: true,
        detail_reads: details.len(),
        actor_reads: actors.len(),
        writes: state.writes.len(),
        media: state.media.len(),
        unknown: state.unknown.len(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detail_extras_fixture_is_read_only_and_preserves_large_actor_ids() {
        let mut fixture = detail_extras_fixture().unwrap();
        let client = reqwest::blocking::Client::new();
        let detail: Value = client
            .get(format!(
                "{}/api/v1/series/detail?series_id=123&content_type=",
                fixture.origin
            ))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(
            detail["data"]["actors"][0]["actor_id"],
            json!("9007199254740993")
        );
        assert_eq!(detail["data"]["related"].as_array().unwrap().len(), 44);
        let evidence = verify_detail_extras_requests(&fixture, false).unwrap();
        assert!(evidence.passed);
        fixture.close();
    }

    #[test]
    fn browsing_search_retries_cursor_and_keeps_exact_ids() {
        let mut fixture = browsing_fixture(BrowsingOptions::default()).unwrap();
        let client = reqwest::blocking::Client::new();
        let first: Value = client
            .get(format!(
                "{}/api/v1/search?q=story&source=app",
                fixture.origin
            ))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(first["data"]["cursor"], "1");
        let retry = client
            .get(format!(
                "{}/api/v1/search?q=story&source=app&cursor=1",
                fixture.origin
            ))
            .send()
            .unwrap();
        assert_eq!(retry.status().as_u16(), 503);
        let second: Value = client
            .get(format!(
                "{}/api/v1/search?q=story&source=app&cursor=1",
                fixture.origin
            ))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(second["data"]["next_offset"], 2);
        assert_eq!(second["data"]["items"][24]["series_id"], "186");
        fixture.close();
    }

    #[test]
    fn feed_playback_fixture_serves_the_production_writer_and_keeps_receipts_on_replay() {
        let mut fixture = browsing_fixture(BrowsingOptions {
            feed: true,
            ..BrowsingOptions::default()
        })
        .unwrap();
        let client = reqwest::blocking::Client::new();
        let origin = fixture.origin.clone();
        let library: Value = client
            .get(format!("{origin}/api/v1/library"))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(library["data"]["entries"].as_array().unwrap().len(), 1);
        let detail: Value = client
            .get(format!(
                "{origin}/api/v1/series/detail?series_id=123&content_type="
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
            "video_id": "1000",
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
        assert_eq!(library_post.status().as_u16(), 409);
        fixture.close();
    }

    #[test]
    fn pure_browsing_rejects_session_creation_and_operation_writes() {
        let mut fixture = browsing_fixture(BrowsingOptions::default()).unwrap();
        let client = reqwest::blocking::Client::new();
        let origin = fixture.origin.clone();
        for path in [
            "/api/v1/library/session".to_string(),
            format!(
                "/api/v1/library/operation?session_id={}&operation_id=1",
                "a".repeat(32)
            ),
        ] {
            let response = client
                .post(format!("{origin}{path}"))
                .header("content-type", "application/json")
                .body("{}")
                .send()
                .unwrap();
            assert_eq!(response.status().as_u16(), 409);
        }
        assert!(fixture.writes().is_empty());
        assert_eq!(
            fixture
                .requests()
                .iter()
                .filter(|request| request.method == "POST")
                .count(),
            2
        );
        fixture.close();
    }
}
