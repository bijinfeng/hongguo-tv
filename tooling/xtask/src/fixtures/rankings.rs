use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex, OnceLock};

use anyhow::{Result, anyhow, bail};
use axum::Router;
use axum::extract::State;
use axum::response::Response;
use serde::Serialize;
use serde_json::{Value, json};

use super::*;

#[derive(Clone, Debug)]
pub struct RankingsOptions {
    pub port: u16,
    pub terminal_delay_ms: u64,
    pub destination_faults: bool,
    pub detail_delay_ms: u64,
}

impl Default for RankingsOptions {
    fn default() -> Self {
        Self {
            port: 0,
            terminal_delay_ms: 1600,
            destination_faults: false,
            detail_delay_ms: 1600,
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct RankingsViolation {
    pub path: String,
    pub reason: String,
}

#[derive(Clone)]
struct Session {
    session: String,
    ids: Vec<String>,
}

#[derive(Default)]
struct StateData {
    requests: Vec<FixtureRequest>,
    writes: Vec<FixtureRequest>,
    unknown: Vec<RankingsViolation>,
    epoch: u64,
    sessions: HashMap<String, Session>,
    attempts: HashMap<String, u64>,
    destination_attempts: HashMap<String, u64>,
}

#[derive(Clone)]
struct AppState {
    data: Arc<Mutex<StateData>>,
    origin: Arc<OnceLock<String>>,
    options: RankingsOptions,
}

pub struct RankingsFixture {
    pub origin: String,
    pub port: u16,
    state: Arc<Mutex<StateData>>,
    server: ServerHandle,
}

impl RankingsFixture {
    pub fn requests(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("rankings fixture state")
            .requests
            .clone()
    }

    pub fn writes(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("rankings fixture state")
            .writes
            .clone()
    }

    pub fn unknown(&self) -> Vec<RankingsViolation> {
        self.state
            .lock()
            .expect("rankings fixture state")
            .unknown
            .clone()
    }

    pub fn close(&mut self) {
        self.server.close();
    }

    pub fn assert_read_only(&self) -> Result<()> {
        let state = self.state.lock().expect("rankings fixture state");
        if !state.writes.is_empty() {
            bail!("Rankings acceptance must not write business data");
        }
        if !state.unknown.is_empty() {
            bail!("Rankings acceptance made an unexpected request");
        }
        if state.requests.iter().any(|request| {
            request.url.contains("/play/")
                || request
                    .url
                    .split(['?', '&'])
                    .any(|part| part == "series_id=202")
        }) {
            bail!("Actor-only identities must never enter drama or playback requests");
        }
        for request in state
            .requests
            .iter()
            .filter(|request| request.url.starts_with("/api/v1/series/seasons"))
        {
            let (path, query) = request
                .url
                .split_once('?')
                .map_or((request.url.as_str(), ""), |(path, query)| (path, query));
            let entries = form_urlencoded::parse(query.as_bytes()).collect::<Vec<_>>();
            let series = entries
                .iter()
                .find(|(key, _)| key == "series_id")
                .map(|(_, value)| value.as_ref());
            if request.method != "GET"
                || path != "/api/v1/series/seasons"
                || entries.len() != 1
                || series.is_none_or(|id| !known_drama(id))
            {
                bail!("Only exact known seasonless drama reads are allowed");
            }
        }
        Ok(())
    }
}

const WEEKLY: &str = "weekly & raw";
const ACTOR: &str = "actor/榜 & 9";
const LATER: &str = "later/榜 & 48";
const DENSE: &str = "dense/32 & raw";
const SUB: &str = "sub & 2";
const DEEP: &str = "deep/子榜 & 3";
const PANEL: &str = "panel/7 & raw";

fn option(id: &str, label: &str, selected: bool) -> Value {
    json!({
        "id": id,
        "label": label,
        "selected": selected,
        "children": [],
        "panels": []
    })
}

fn with_children(mut value: Value, children: Vec<Value>) -> Value {
    value
        .as_object_mut()
        .expect("option object")
        .insert("children".to_string(), Value::Array(children));
    value
}

fn with_panels(mut value: Value, panels: Vec<Value>) -> Value {
    value
        .as_object_mut()
        .expect("option object")
        .insert("panels".to_string(), Value::Array(panels));
    value
}

fn menus() -> Value {
    let mut child = option("sub/8 & raw", "第八层子榜", true);
    for depth in (1..=7).rev() {
        child = with_children(
            option(
                &format!("sub/{depth} & raw"),
                &format!("第{depth}层子榜"),
                true,
            ),
            vec![child],
        );
    }
    let default_child = option("sub/default", "默认子榜", true);
    let sub_child = with_children(
        option(SUB, "服务端第二子榜", false),
        vec![option(DEEP, "更深子榜", true)],
    );
    let weekly = with_panels(
        with_children(
            option(WEEKLY, "服务端周榜", true),
            vec![default_child, sub_child],
        ),
        vec![json!({
            "type": "period & raw",
            "label": "服务端时段",
            "options": [
                option("", "默认时段", true),
                option(PANEL, "近七天", false)
            ]
        })],
    );
    let panels = (0..32)
        .map(|index| {
            json!({
                "type": format!("group/{index}"),
                "label": format!("具名筛选组 {}", index + 1),
                "options": [option(
                    &format!("choice/{index} & raw"),
                    &format!("筛选值 {}", index + 1),
                    true
                )]
            })
        })
        .collect::<Vec<_>>();
    let dense = with_panels(
        with_children(option(DENSE, "密集动态榜单", false), vec![child]),
        panels,
    );
    json!([
        weekly,
        option(ACTOR, "服务端演员榜", false),
        option(LATER, "长列表榜单", false),
        dense,
        option("", "服务端空值榜", false)
    ])
}

fn default_sub(rank: &str) -> Option<String> {
    menus()
        .as_array()
        .and_then(|items| items.iter().find(|item| item["id"] == rank))
        .and_then(|item| item["children"].as_array())
        .and_then(|children| {
            children
                .iter()
                .find(|child| child["selected"] == true)
                .and_then(|child| child["id"].as_str())
                .map(str::to_string)
        })
}

fn known_drama(id: &str) -> bool {
    if ["101", "102", "201", "501", "901", "902"].contains(&id) {
        return true;
    }
    id.len() == 3
        && id.chars().all(|character| character.is_ascii_digit())
        && id
            .parse::<u16>()
            .is_ok_and(|value| (500..=551).contains(&value))
}

fn picture(origin: &str, id: &str, images: usize) -> String {
    let number = id.parse::<u64>().unwrap_or(0);
    format!("{origin}/rankings-cover/{}", number % images.max(1) as u64)
}

fn drama(origin: &str, id: &str, images: usize) -> Value {
    let long = id == "102" || id == "540";
    json!({
        "series_id": id,
        "title": if long {
            format!("归乡之后仍然记得那年春山与故人的漫长故事 {id}")
        } else {
            format!("榜单故事 {id}")
        },
        "cover": if long { String::new() } else { picture(origin, id, images) },
        "intro": "榜单合成故事，只提供公开详情，不触发播放或账号操作。",
        "episode_count": 2,
        "tags": ["都市"]
    })
}

fn ranked_drama(origin: &str, id: &str, rank: Option<u64>, images: usize) -> Value {
    let mut value = json!({
        "entry": { "kind": "drama", "drama": drama(origin, id, images) },
        "heat": "公开热度 1234"
    });
    if let Some(rank) = rank {
        value
            .as_object_mut()
            .expect("ranked drama object")
            .insert("rank".to_string(), json!(rank));
    }
    value
}

fn ranked_actor(origin: &str, id: &str, rank: u64, images: usize) -> Value {
    json!({
        "entry": {
            "kind": "actor",
            "actor": {
                "id": id,
                "name": format!("榜单演员 {id}"),
                "avatar": picture(origin, id, images),
                "description": "公开演员资料"
            },
            "tags": ["演员"]
        },
        "rank": rank,
        "badge": "人气演员"
    })
}

fn invalid(state: &mut StateData, path: &str, reason: &str) -> (Reply, Option<(u64, usize)>) {
    state.unknown.push(RankingsViolation {
        path: path.to_string(),
        reason: reason.to_string(),
    });
    (
        Reply::Json {
            status: 400,
            body: json!({
                "ok": false,
                "code": "FIXTURE_UNEXPECTED",
                "error": reason
            }),
            delay_ms: 0,
        },
        None,
    )
}

fn ok(data: Value) -> Reply {
    Reply::ok(data)
}

fn handle_rank(
    incoming: &Incoming,
    origin: &str,
    options: &RankingsOptions,
    state: &mut StateData,
    images: usize,
) -> Reply {
    let path = incoming.url();
    if incoming.query.is_empty() {
        state.epoch += 1;
        state.sessions.clear();
        state.attempts.clear();
        state.destination_attempts.clear();
    }
    let allowed = [
        "rank",
        "rank_sub",
        "rank_panel",
        "offset",
        "session_id",
        "shown",
    ];
    let has_duplicates = incoming
        .query
        .iter()
        .any(|(key, _)| incoming.all(key).len() > 1);
    if incoming
        .query
        .iter()
        .any(|(key, _)| !allowed.contains(&key.as_str()))
        || has_duplicates
    {
        return invalid(state, &path, "Unknown or duplicate ranking parameters").0;
    }
    let rank = incoming.get("rank").unwrap_or(WEEKLY).to_string();
    let panel = incoming.get("rank_panel").map(str::to_string);
    let sub = incoming
        .get("rank_sub")
        .map(str::to_string)
        .or_else(|| default_sub(&rank));
    if (incoming.has("rank_sub") || incoming.has("rank_panel")) && !incoming.has("rank") {
        return invalid(
            state,
            &path,
            "An explicit descendant must preserve its root identity",
        )
        .0;
    }
    if ![WEEKLY, ACTOR, LATER, DENSE, ""].contains(&rank.as_str()) {
        return invalid(state, &path, "A ranking ID was invented or normalized").0;
    }
    let valid_sub = match rank.as_str() {
        WEEKLY => sub
            .as_deref()
            .is_none_or(|value| ["sub/default", SUB, DEEP].contains(&value)),
        DENSE => sub
            .as_deref()
            .is_none_or(|value| value.starts_with("sub/") && value.ends_with(" & raw")),
        _ => sub.is_none(),
    };
    let valid_panel = match rank.as_str() {
        WEEKLY => panel
            .as_deref()
            .is_none_or(|value| value.is_empty() || value == PANEL),
        DENSE => panel.as_deref().is_none_or(|value| {
            value
                .strip_prefix("choice/")
                .and_then(|rest| rest.strip_suffix(" & raw"))
                .is_some_and(|number| {
                    !number.is_empty()
                        && number.chars().all(|character| character.is_ascii_digit())
                        && number.parse::<u8>().is_ok_and(|value| value <= 31)
                })
        }),
        _ => panel.is_none(),
    };
    if !valid_sub || !valid_panel {
        return invalid(
            state,
            &path,
            "A selector escaped its server-provided parent",
        )
        .0;
    }
    let key = serde_json::to_string(&json!([rank, sub, panel])).unwrap_or_default();
    if !incoming.has("offset") {
        if incoming.has("shown") || incoming.has("session_id") {
            return invalid(state, &path, "First page must omit continuation context").0;
        }
        let items = match rank.as_str() {
            "" => Vec::new(),
            ACTOR => vec![ranked_actor(origin, "202", 7, images)],
            LATER => (0..52)
                .map(|index| {
                    ranked_drama(origin, &(500 + index).to_string(), Some(index + 11), images)
                })
                .collect(),
            DENSE => vec![ranked_drama(origin, "901", Some(21), images)],
            _ => vec![
                ranked_drama(origin, "101", Some(9), images),
                ranked_actor(origin, "101", 13, images),
                ranked_drama(origin, "102", None, images),
            ],
        };
        let session = format!("rankings-{}-{}", state.epoch, state.sessions.len() + 1);
        let mut seen = HashSet::new();
        let ids = items
            .iter()
            .filter_map(|item| {
                item.pointer("/entry/drama/series_id")
                    .or_else(|| item.pointer("/entry/actor/id"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
            })
            .filter(|id| seen.insert(id.clone()))
            .collect::<Vec<_>>();
        state.sessions.insert(
            key,
            Session {
                session: session.clone(),
                ids,
            },
        );
        let more = rank == WEEKLY || rank == DENSE;
        return ok(json!({
            "items": items,
            "ranks": menus(),
            "has_more": more,
            "next_offset": if more { 20 } else { 0 },
            "session_id": session
        }));
    }
    let owner = state.sessions.get(&key).cloned();
    let Some(owner) = owner else {
        return invalid(
            state,
            &path,
            "Continuation lost its exact owner, session or raw shown IDs",
        )
        .0;
    };
    if incoming.get("session_id") != Some(owner.session.as_str())
        || incoming.get("shown") != Some(owner.ids.join(",").as_str())
    {
        return invalid(
            state,
            &path,
            "Continuation lost its exact owner, session or raw shown IDs",
        )
        .0;
    }
    if rank != WEEKLY && rank != DENSE {
        return invalid(state, &path, "Terminal list requested another page").0;
    }
    let offset = incoming.get("offset").unwrap_or("");
    if offset == "20" {
        let attempt = state.attempts.get(&path).copied().unwrap_or(0) + 1;
        state.attempts.insert(path.clone(), attempt);
        if attempt == 1 {
            return Reply::Json {
                status: 503,
                body: json!({
                    "ok": false,
                    "code": "FIXTURE_OFFLINE",
                    "error": "服务暂时不可用，请稍后重试"
                }),
                delay_ms: 0,
            };
        }
        return ok(json!({
            "items": [],
            "ranks": [],
            "has_more": true,
            "next_offset": 45,
            "session_id": owner.session
        }));
    }
    if offset != "45" {
        return invalid(
            state,
            &path,
            "Continuation offset was derived from item count",
        )
        .0;
    }
    ok(json!({
        "items": [ranked_drama(origin, if rank == DENSE { "902" } else { "201" }, Some(30), images)],
        "ranks": [],
        "has_more": false,
        "next_offset": 80,
        "session_id": owner.session
    }))
    .with_delay(options.terminal_delay_ms)
}

fn handle_route(
    incoming: &Incoming,
    origin: &str,
    options: &RankingsOptions,
    state: &mut StateData,
    images: usize,
) -> Reply {
    let path = incoming.url();
    if incoming.path == "/api/v1/library" {
        return ok(json!({ "owner_id": "rankings-fixture", "entries": [], "favorites": [] }));
    }
    if incoming.path == "/api/v1/account" {
        return ok(json!({
            "logged_in": false,
            "qr_login_available": false,
            "sync": { "state": "local", "pending": 0 }
        }));
    }
    if incoming.path == "/api/v1/search/history" || incoming.path == "/api/v1/search/suggestions" {
        return ok(json!({ "items": [] }));
    }
    if incoming.path == "/api/v1/search/discovery" {
        return ok(json!({ "guesses": [], "boards": [] }));
    }
    if incoming.path == "/api/v1/lists/recommend" {
        return ok(json!({
            "channel": incoming.get("channel"),
            "items": [drama(origin, "101", images)],
            "has_more": false,
            "next_offset": 0,
            "feed_cell": "123",
            "feed_plan": "456",
            "session_id": "rankings-home"
        }));
    }
    if incoming.path == "/api/v1/series/seasons" {
        let id = incoming.get("series_id").unwrap_or("");
        if incoming.query.len() != 1 || !known_drama(id) {
            return invalid(
                state,
                &path,
                "Unexpected seasonless drama identity or parameters",
            )
            .0;
        }
        return ok(json!({ "items": [] }));
    }
    if incoming.path == "/api/v1/series/detail" {
        let id = incoming.get("series_id").unwrap_or("").to_string();
        if !known_drama(&id) {
            return invalid(
                state,
                &path,
                "Actor identity or unknown ID was used as a drama",
            )
            .0;
        }
        let valid_keys = incoming
            .query
            .iter()
            .all(|(key, _)| key == "series_id" || key == "content_type");
        if !valid_keys
            || incoming.all("series_id").len() != 1
            || incoming.all("content_type").len() != 1
            || incoming.get("content_type") != Some("")
        {
            return invalid(state, &path, "Unexpected detail parameters").0;
        }
        if options.destination_faults && id == "102" {
            let attempt = state.destination_attempts.get(&id).copied().unwrap_or(0) + 1;
            state.destination_attempts.insert(id.clone(), attempt);
            if attempt == 1 {
                return ok(json!({
                    "series_id": "101",
                    "title": "错误身份",
                    "cover": "",
                    "intro": "",
                    "episodes": []
                }));
            }
            if attempt == 2 {
                return Reply::Json {
                    status: 503,
                    body: json!({
                        "ok": false,
                        "code": "FIXTURE_OFFLINE",
                        "error": "详情暂时不可用，请稍后重试"
                    }),
                    delay_ms: 0,
                };
            }
        }
        let mut detail = drama(origin, &id, images);
        if let Some(object) = detail.as_object_mut() {
            object.insert(
                "episodes".to_string(),
                json!([
                    { "index": 1, "video_id": format!("{id}1"), "locked": false },
                    { "index": 2, "video_id": format!("{id}2"), "locked": false }
                ]),
            );
        }
        let reply = ok(detail);
        return if options.destination_faults && id == "201" {
            reply.with_delay(options.detail_delay_ms)
        } else {
            reply
        };
    }
    if incoming.path == "/api/v1/category" {
        return ok(json!({
            "items": [],
            "filters": [],
            "has_more": false,
            "session_id": "",
            "next_offset": 0
        }));
    }
    if incoming.path == "/api/v1/actors/works" {
        let id = incoming.get("actor_id").unwrap_or("");
        if !["101", "202"].contains(&id) || incoming.query.iter().any(|(key, _)| key != "actor_id")
        {
            return invalid(state, &path, "Unexpected actor works identity").0;
        }
        return ok(json!({
            "actor": {
                "id": id,
                "name": format!("榜单演员 {id}"),
                "description": "公开演员作品",
                "avatar": picture(origin, id, images)
            },
            "items": [drama(origin, "501", images)]
        }));
    }
    if incoming.path != "/api/v1/lists/rank" {
        return invalid(state, &path, "Unknown fixture path").0;
    }
    handle_rank(incoming, origin, options, state, images)
}

async fn handle(State(app): State<AppState>, request: axum::extract::Request) -> Response {
    let incoming = match incoming(request).await {
        Ok(value) => value,
        Err(response) => return response,
    };
    let method = incoming.method.clone();
    let mut record = FixtureRequest {
        method: method.to_string(),
        url: incoming.url(),
        ..FixtureRequest::default()
    };
    if method != Method::GET {
        record.status = Some(405);
        app.data
            .lock()
            .expect("rankings fixture state")
            .writes
            .push(record.clone());
        return render_reply(Reply::Empty { status: 405 }, false).await;
    }
    let origin = app.origin.get().cloned().unwrap_or_default();
    let reply = if let Some(index) = incoming
        .path
        .strip_prefix("/rankings-cover/")
        .and_then(|value| value.parse::<usize>().ok())
        .filter(|index| *index <= 3)
    {
        let images = cover_images(&["home", "night", "return", "spring"]).unwrap_or_default();
        let bytes = images
            .get(index % images.len().max(1))
            .cloned()
            .unwrap_or_default();
        Reply::Raw {
            status: 200,
            content_type: "image/png".to_string(),
            bytes,
            extra_headers: vec![("Cache-Control".to_string(), "no-store".to_string())],
            delay_ms: 0,
        }
    } else {
        let images = cover_images(&["home", "night", "return", "spring"])
            .map(|values| values.len())
            .unwrap_or(1);
        let mut state = app.data.lock().expect("rankings fixture state");
        handle_route(&incoming, &origin, &app.options, &mut state, images)
    };
    record.status = Some(match &reply {
        Reply::Json { status, .. } | Reply::Raw { status, .. } | Reply::Empty { status } => *status,
    });
    app.data
        .lock()
        .expect("rankings fixture state")
        .requests
        .push(record);
    render_reply(reply, false).await
}

pub fn rankings_fixture(options: RankingsOptions) -> Result<RankingsFixture> {
    let port = options.port;
    let data = Arc::new(Mutex::new(StateData::default()));
    let origin = Arc::new(OnceLock::new());
    let router = Router::new().fallback(handle).with_state(AppState {
        data: data.clone(),
        origin: origin.clone(),
        options,
    });
    let server = spawn_router(router, port)?;
    origin
        .set(server.origin.clone())
        .map_err(|_| anyhow!("rankings fixture origin was already initialized"))?;
    Ok(RankingsFixture {
        origin: server.origin.clone(),
        port: server.port,
        state: data,
        server,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rankings_fixture_preserves_raw_ids_and_actor_boundary() {
        let mut fixture = rankings_fixture(RankingsOptions {
            terminal_delay_ms: 0,
            ..RankingsOptions::default()
        })
        .unwrap();
        let client = reqwest::blocking::Client::new();
        let first: Value = client
            .get(format!("{}/api/v1/lists/rank", fixture.origin))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(
            first["data"]["items"][0]["entry"]["drama"]["series_id"],
            "101"
        );
        assert_eq!(first["data"]["next_offset"], 20);
        let actor: Value = client
            .get(format!(
                "{}/api/v1/actors/works?actor_id=202",
                fixture.origin
            ))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(actor["data"]["actor"]["id"], "202");
        fixture.assert_read_only().unwrap();
        fixture.close();
    }
}
