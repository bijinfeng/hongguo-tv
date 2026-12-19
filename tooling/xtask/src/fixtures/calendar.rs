use std::sync::{Arc, Mutex, OnceLock};

use anyhow::{Result, anyhow};
use axum::Router;
use axum::extract::State;
use axum::response::Response;
use serde_json::{Value, json};

use super::*;

#[derive(Clone, Debug, Default)]
pub struct CalendarOptions {
    pub port: u16,
    pub terminal_delay_ms: u64,
    pub long_lists: bool,
    pub long_announcement: bool,
    pub empty_tomorrow: bool,
    pub dates: Option<Vec<String>>,
}

#[derive(Default)]
struct StateData {
    requests: Vec<FixtureRequest>,
    reads: Vec<String>,
    writes: Vec<FixtureRequest>,
    unknown: Vec<String>,
    terminal_reads: u64,
    failed_more: bool,
}

#[derive(Clone)]
struct AppState {
    data: Arc<Mutex<StateData>>,
    origin: Arc<OnceLock<String>>,
    options: CalendarOptions,
}

pub struct CalendarFixture {
    pub origin: String,
    pub port: u16,
    state: Arc<Mutex<StateData>>,
    server: ServerHandle,
}

impl CalendarFixture {
    pub fn requests(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("calendar fixture state")
            .requests
            .clone()
    }

    pub fn reads(&self) -> Vec<String> {
        self.state
            .lock()
            .expect("calendar fixture state")
            .reads
            .clone()
    }

    pub fn writes(&self) -> Vec<FixtureRequest> {
        self.state
            .lock()
            .expect("calendar fixture state")
            .writes
            .clone()
    }

    pub fn unknown(&self) -> Vec<String> {
        self.state
            .lock()
            .expect("calendar fixture state")
            .unknown
            .clone()
    }

    pub fn terminal_reads(&self) -> u64 {
        self.state
            .lock()
            .expect("calendar fixture state")
            .terminal_reads
    }

    pub fn close(&mut self) {
        self.server.close();
    }
}

fn schema(options: &CalendarOptions) -> Value {
    json!({
        "current_date": "20261114",
        "default_date": "20261114",
        "dates": options.dates.clone().unwrap_or_else(|| vec!["20261114".to_string(), "20261115".to_string()])
    })
}

fn known_drama(id: &str, options: &CalendarOptions) -> bool {
    if ["101", "102", "111", "201", "202", "211"].contains(&id) {
        return true;
    }
    options.long_lists
        && id.len() == 3
        && matches!(id.as_bytes()[0], b'5' | b'6' | b'7')
        && id[1..].parse::<u16>().is_ok_and(|value| value <= 51)
}

fn summary(origin: &str, _options: &CalendarOptions, id: &str) -> Value {
    let title = match id {
        "101" => "春山不负".to_string(),
        "111" => "明日春山".to_string(),
        "201" => "重返 1998".to_string(),
        other => format!("日历故事 {other}"),
    };
    let number = id.parse::<u64>().unwrap_or(0);
    let cover = if origin.is_empty() {
        String::new()
    } else {
        format!("{origin}/calendar-cover/{}", number % 4)
    };
    json!({
        "series_id": id,
        "title": title,
        "cover": cover,
        "intro": "用于验收的合成故事，不连接真实预约或账号。",
        "episode_count": 2
    })
}

fn released(origin: &str, options: &CalendarOptions, id: &str) -> Value {
    json!({
        "entry": { "kind": "released", "drama": summary(origin, options, id) },
        "tags": [],
        "publish_text": "已上线"
    })
}

fn upcoming(origin: &str, options: &CalendarOptions, id: &str) -> Value {
    let title = if options.long_announcement {
        "重返故乡之后与春山重逢的漫长故事".repeat(4)
    } else if id == "301" {
        "明日预告".to_string()
    } else {
        format!("待上线 {id}")
    };
    let intro = if options.long_announcement {
        "春山与故乡的故事，等待下一次相逢。".repeat(200)
    } else {
        "这是一条未上线公告，不能播放或预约。".to_string()
    };
    let cover = if origin.is_empty() {
        String::new()
    } else {
        format!("{origin}/calendar-cover/2")
    };
    json!({
        "entry": {
            "kind": "upcoming",
            "title": title,
            "cover": cover,
            "intro": intro
        },
        "reservation_id": id,
        "tags": [],
        "publish_text": "11月15日 18:00 上线"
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

fn reply_bad(message: &str, status: u16) -> Reply {
    Reply::error(message, status)
}

fn handle_route(
    incoming: &Incoming,
    origin: &str,
    options: &CalendarOptions,
    state: &mut StateData,
    record: &mut FixtureRequest,
) -> Reply {
    let path = incoming.url();
    if incoming.method != Method::GET {
        state.writes.push(record.clone());
        return reply_bad("Calendar acceptance permits GET only", 405);
    }
    state.reads.push(path.clone());
    if incoming.path == "/api/v1/providers" {
        return Reply::ok(provider_payload());
    }
    if incoming.path == "/api/v1/library" {
        return Reply::ok(json!({ "owner_id": "", "favorites": [], "entries": [] }));
    }
    if incoming.path == "/api/v1/account" {
        return Reply::ok(json!({
            "logged_in": false,
            "sync": { "state": "local", "pending": 0 },
            "qr_login_available": false
        }));
    }
    if incoming.path == "/api/v1/search/history" || incoming.path == "/api/v1/search/suggestions" {
        return Reply::ok(json!({ "items": [] }));
    }
    if incoming.path == "/api/v1/search/discovery" {
        return Reply::ok(json!({ "guesses": [], "boards": [] }));
    }
    if incoming.path == "/api/v1/category" {
        return Reply::ok(json!({
            "items": [summary(origin, options, "101")],
            "filters": [],
            "has_more": false,
            "session_id": "calendar-home-catalog",
            "next_offset": 0
        }));
    }
    if incoming.path == "/api/v1/lists/recommend" {
        return Reply::ok(json!({
            "channel": incoming.get("channel"),
            "items": [summary(origin, options, "101")],
            "has_more": false,
            "next_offset": 10,
            "feed_cell": "123",
            "feed_plan": "456",
            "session_id": "home-fixture"
        }));
    }
    if incoming.path == "/api/v1/series/seasons" {
        let series = incoming.all("series_id");
        let providers = incoming.all("provider_id");
        let valid = incoming.query.len() == series.len() + providers.len()
            && series.len() == 1
            && known_drama(series[0], options)
            && providers.len() <= 1
            && providers.iter().all(|provider| *provider == "hongguo");
        if !valid {
            state.unknown.push(path);
            return reply_bad(
                "Unexpected seasonless calendar drama identity or parameters",
                400,
            );
        }
        return Reply::ok(json!({ "items": [] }));
    }
    if incoming.path == "/api/v1/series/detail" {
        let id = incoming.get("series_id").unwrap_or("");
        if !known_drama(id, options) {
            return reply_bad("An announcement is not a playable drama", 404);
        }
        let mut detail = summary(origin, options, id);
        if let Some(object) = detail.as_object_mut() {
            object.insert(
                "episodes".to_string(),
                json!([
                    { "index": 1, "video_id": format!("{id}1"), "locked": false },
                    { "index": 2, "video_id": format!("{id}2"), "locked": false }
                ]),
            );
        }
        return Reply::ok(detail);
    }
    if incoming.path == "/api/v1/lists/calendar" {
        let dates = options
            .dates
            .clone()
            .unwrap_or_else(|| vec!["20261114".to_string(), "20261115".to_string()]);
        let date = incoming.get("date").unwrap_or("20261114").to_string();
        if !dates.contains(&date) {
            return reply_bad("Unexpected calendar date", 400);
        }
        let calendar = schema(options);
        if !incoming.has("offset") {
            if incoming.has("subscribe_offset") || incoming.has("session_id") {
                return reply_bad("First calendar page must omit continuation", 400);
            }
            let items = if options.empty_tomorrow && date == "20261115" {
                Vec::new()
            } else if options.long_lists {
                let first = if date == "20261114" {
                    vec![
                        released(origin, options, "101"),
                        upcoming(origin, options, "301"),
                    ]
                } else {
                    vec![
                        released(origin, options, "111"),
                        upcoming(origin, options, "311"),
                    ]
                };
                let base = if date == "20261114" { 500 } else { 600 };
                first
                    .into_iter()
                    .chain(
                        (0..52).map(|index| released(origin, options, &(base + index).to_string())),
                    )
                    .collect::<Vec<_>>()
            } else if date == "20261114" {
                vec![
                    released(origin, options, "101"),
                    upcoming(origin, options, "301"),
                ]
            } else {
                vec![
                    released(origin, options, "111"),
                    upcoming(origin, options, "311"),
                ]
            };
            return Reply::ok(json!({
                "items": items,
                "has_more": date == "20261114",
                "next_offset": 45,
                "session_id": if date == "20261114" { "calendar-14" } else { "calendar-15" },
                "calendar": calendar
            }));
        }
        if date != "20261114" || incoming.get("session_id") != Some("calendar-14") {
            return reply_bad("Unexpected calendar continuation owner", 400);
        }
        let offset = incoming.get("offset").unwrap_or("");
        if offset == "45" && !incoming.has("subscribe_offset") {
            if !state.failed_more {
                state.failed_more = true;
                return reply_bad("日历续页合成离线", 503);
            }
            return Reply::ok(json!({
                "items": [upcoming(origin, options, "302")],
                "has_more": true,
                "next_offset": 24,
                "next_subscribe_offset": 23,
                "session_id": "calendar-14",
                "calendar": calendar
            }));
        }
        if offset == "24" && incoming.get("subscribe_offset") == Some("23") {
            return Reply::ok(json!({
                "items": [],
                "has_more": true,
                "next_offset": 60,
                "next_subscribe_offset": 23,
                "session_id": "calendar-14",
                "calendar": calendar
            }));
        }
        if offset == "60" && incoming.get("subscribe_offset") == Some("23") {
            state.terminal_reads += 1;
            return Reply::ok(json!({
                "items": [released(origin, options, "102")],
                "has_more": false,
                "next_offset": 60,
                "next_subscribe_offset": 23,
                "session_id": "calendar-14",
                "calendar": calendar
            }))
            .with_delay(options.terminal_delay_ms);
        }
        return reply_bad("Unexpected independent calendar cursors", 400);
    }
    if incoming.path == "/api/v1/lists/new" {
        let gender = incoming.get("gender").unwrap_or("");
        if !["0", "1", "2"].contains(&gender) {
            return reply_bad("Unexpected new-series audience", 400);
        }
        if !incoming.has("offset") {
            let items = if options.long_lists {
                (0..52)
                    .map(|index| summary(origin, options, &(700 + index).to_string()))
                    .collect::<Vec<_>>()
            } else {
                vec![summary(
                    origin,
                    options,
                    if gender == "1" { "211" } else { "201" },
                )]
            };
            return Reply::ok(json!({
                "items": items,
                "has_more": gender == "2",
                "next_offset": 12,
                "session_id": format!("new-{gender}")
            }));
        }
        if incoming.get("offset") == Some("12")
            && incoming.get("session_id") == Some(format!("new-{gender}").as_str())
        {
            return Reply::ok(json!({
                "items": [summary(origin, options, "202")],
                "has_more": false,
                "next_offset": 24,
                "session_id": format!("new-{gender}")
            }));
        }
        return reply_bad("Unexpected new-series continuation", 400);
    }
    state.unknown.push(path);
    reply_bad("Unknown read-only calendar fixture route", 404)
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
    let origin = app.origin.get().cloned().unwrap_or_default();
    let reply = if incoming.method == Method::GET
        && incoming
            .path
            .strip_prefix("/calendar-cover/")
            .and_then(|value| value.parse::<u64>().ok())
            .is_some_and(|value| value <= 3)
    {
        let index = incoming
            .path
            .rsplit('/')
            .next()
            .and_then(|value| value.parse::<usize>().ok())
            .unwrap_or(0);
        match cover_images(&["home", "night", "return", "spring"])
            .ok()
            .and_then(|mut images| {
                (!images.is_empty()).then(|| images.swap_remove(index % images.len()))
            }) {
            Some(bytes) => Reply::Raw {
                status: 200,
                content_type: "image/png".to_string(),
                bytes,
                extra_headers: vec![("Cache-Control".to_string(), "no-store".to_string())],
                delay_ms: 0,
            },
            None => Reply::fixture_error("Missing fixture cover", 500),
        }
    } else {
        let mut state = app.data.lock().expect("calendar fixture state");
        handle_route(&incoming, &origin, &app.options, &mut state, &mut record)
    };
    record.status = Some(match &reply {
        Reply::Json { status, .. } | Reply::Raw { status, .. } | Reply::Empty { status } => *status,
    });
    app.data
        .lock()
        .expect("calendar fixture state")
        .requests
        .push(record);
    render_reply(reply, method == Method::HEAD).await
}

pub fn calendar_fixture(options: CalendarOptions) -> Result<CalendarFixture> {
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
        .map_err(|_| anyhow!("calendar fixture origin was already initialized"))?;
    Ok(CalendarFixture {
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
    fn calendar_fixture_accepts_only_registered_provider_and_known_drama() {
        let mut fixture = calendar_fixture(CalendarOptions::default()).unwrap();
        let client = reqwest::blocking::Client::new();
        let ok = client
            .get(format!(
                "{}/api/v1/series/seasons?series_id=101&provider_id=hongguo",
                fixture.origin
            ))
            .send()
            .unwrap();
        assert_eq!(ok.status().as_u16(), 200);
        let bad = client
            .get(format!(
                "{}/api/v1/series/seasons?series_id=101&provider_id=other",
                fixture.origin
            ))
            .send()
            .unwrap();
        assert_eq!(bad.status().as_u16(), 400);
        assert_eq!(fixture.unknown().len(), 1);
        fixture.close();
    }

    #[test]
    fn calendar_fixture_retries_independent_cursors() {
        let mut fixture = calendar_fixture(CalendarOptions::default()).unwrap();
        let client = reqwest::blocking::Client::new();
        let first: Value = client
            .get(format!("{}/api/v1/lists/calendar", fixture.origin))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(first["data"]["next_offset"], 45);
        let failed = client
            .get(format!(
                "{}/api/v1/lists/calendar?date=20261114&offset=45&session_id=calendar-14",
                fixture.origin
            ))
            .send()
            .unwrap();
        assert_eq!(failed.status().as_u16(), 503);
        let retried: Value = client
            .get(format!(
                "{}/api/v1/lists/calendar?date=20261114&offset=45&session_id=calendar-14",
                fixture.origin
            ))
            .send()
            .unwrap()
            .json()
            .unwrap();
        assert_eq!(retried["data"]["next_subscribe_offset"], 23);
        fixture.close();
    }
}
