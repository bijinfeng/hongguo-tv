use std::sync::mpsc;
use std::thread::{self, JoinHandle};

use anyhow::{Context, Result, anyhow, bail};
use axum::Router;
use axum::body::{Body, Bytes};
use axum::http::{HeaderMap, Method, StatusCode, Uri};
use axum::response::Response;
use serde::Serialize;
use serde_json::{Value, json};
use tokio::net::TcpListener;
use tokio::sync::oneshot;
use url::form_urlencoded;

use crate::process::root;

mod browsing;
mod calendar;
mod player;
mod rankings;
mod seasons;

pub use browsing::{
    BrowsingFixture, BrowsingOptions, browsing_fixture, detail_extras_fixture,
    verify_detail_extras_requests,
};
pub use calendar::{CalendarFixture, CalendarOptions, calendar_fixture};
pub use player::{PlayerFixture, player_fixture, player_fixture_on};
pub use rankings::{RankingsFixture, RankingsOptions, rankings_fixture};
pub use seasons::{FixtureQueue, SeasonsFixture, seasons_fixture, seasons_fixture_on};

pub(crate) const MAX_FIXTURE_BODY: usize = 65_536;

#[derive(Clone, Debug, Default, Serialize)]
pub struct FixtureRequest {
    pub method: String,
    pub url: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<u16>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub body: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub index: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub received_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub completed_at: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub aborted_at: Option<u64>,
}

#[derive(Clone, Debug)]
pub(crate) struct Incoming {
    pub method: Method,
    pub path: String,
    pub raw_url: String,
    pub query: Vec<(String, String)>,
    pub headers: HeaderMap,
    pub body: Bytes,
}

impl Incoming {
    pub fn url(&self) -> String {
        self.raw_url.clone()
    }

    pub fn get(&self, name: &str) -> Option<&str> {
        self.query
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    pub fn all(&self, name: &str) -> Vec<&str> {
        self.query
            .iter()
            .filter(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
            .collect()
    }

    pub fn has(&self, name: &str) -> bool {
        self.query.iter().any(|(key, _)| key == name)
    }

    pub fn exact_query(&self, entries: &[(&str, Option<&str>)]) -> bool {
        if self.query.len() != entries.len() {
            return false;
        }
        entries.iter().all(|(name, expected)| {
            let values = self.all(name);
            values.len() == 1 && expected.is_none_or(|expected| values[0] == expected)
        })
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.get(name).and_then(|value| value.to_str().ok())
    }
}

pub(crate) enum Reply {
    Json {
        status: u16,
        body: Value,
        delay_ms: u64,
    },
    Raw {
        status: u16,
        content_type: String,
        bytes: Vec<u8>,
        extra_headers: Vec<(String, String)>,
        delay_ms: u64,
    },
    Empty {
        status: u16,
    },
}

impl Reply {
    pub fn ok(data: Value) -> Self {
        Self::Json {
            status: 200,
            body: json!({ "ok": true, "data": data }),
            delay_ms: 0,
        }
    }

    pub fn error(message: impl Into<String>, status: u16) -> Self {
        Self::Json {
            status,
            body: json!({ "ok": false, "error": message.into() }),
            delay_ms: 0,
        }
    }

    pub fn fixture_error(message: impl Into<String>, status: u16) -> Self {
        Self::Json {
            status,
            body: json!({
                "ok": false,
                "code": "FIXTURE_UNEXPECTED",
                "error": message.into()
            }),
            delay_ms: 0,
        }
    }

    pub fn with_delay(mut self, delay_ms: u64) -> Self {
        match &mut self {
            Self::Json {
                delay_ms: value, ..
            }
            | Self::Raw {
                delay_ms: value, ..
            } => *value = delay_ms,
            Self::Empty { .. } => {}
        }
        self
    }
}

pub(crate) struct ServerHandle {
    pub origin: String,
    pub port: u16,
    shutdown: Option<oneshot::Sender<()>>,
    join: Option<JoinHandle<()>>,
}

impl ServerHandle {
    pub fn close(&mut self) {
        if let Some(sender) = self.shutdown.take() {
            let _ = sender.send(());
        }
        if let Some(join) = self.join.take() {
            let _ = join.join();
        }
    }
}

impl Drop for ServerHandle {
    fn drop(&mut self) {
        self.close();
    }
}

pub(crate) fn spawn_router(router: Router, port: u16) -> Result<ServerHandle> {
    crate::process::init_crypto_provider();
    let (shutdown_tx, shutdown_rx) = oneshot::channel::<()>();
    let (ready_tx, ready_rx) = mpsc::channel::<Result<u16, String>>();
    let join = thread::Builder::new()
        .name("xtask-fixture".to_string())
        .spawn(move || {
            let runtime = match tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            {
                Ok(runtime) => runtime,
                Err(error) => {
                    let _ = ready_tx.send(Err(error.to_string()));
                    return;
                }
            };
            runtime.block_on(async move {
                let listener = match TcpListener::bind(("127.0.0.1", port)).await {
                    Ok(listener) => listener,
                    Err(error) => {
                        let _ = ready_tx.send(Err(error.to_string()));
                        return;
                    }
                };
                let assigned = match listener.local_addr() {
                    Ok(address) => address.port(),
                    Err(error) => {
                        let _ = ready_tx.send(Err(error.to_string()));
                        return;
                    }
                };
                let _ = ready_tx.send(Ok(assigned));
                tokio::select! {
                    result = axum::serve(listener, router) => {
                        if let Err(error) = result {
                            eprintln!("fixture server stopped: {error}");
                        }
                    }
                    _ = shutdown_rx => {}
                }
            });
        })
        .context("cannot start fixture server thread")?;
    let assigned = ready_rx
        .recv()
        .context("fixture server exited before binding")?
        .map_err(|error| anyhow!("cannot bind fixture server on 127.0.0.1:{port}: {error}"))?;
    Ok(ServerHandle {
        origin: format!("http://127.0.0.1:{assigned}"),
        port: assigned,
        shutdown: Some(shutdown_tx),
        join: Some(join),
    })
}

pub(crate) async fn render_reply(reply: Reply, head: bool) -> Response {
    match reply {
        Reply::Json {
            status,
            body,
            delay_ms,
        } => {
            if delay_ms > 0 {
                tokio::time::sleep(std::time::Duration::from_millis(delay_ms)).await;
            }
            let bytes = serde_json::to_vec(&body).expect("fixture JSON serialization");
            Response::builder()
                .status(StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR))
                .header("Content-Type", "application/json")
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*")
                .header("Access-Control-Allow-Headers", "Content-Type, Range")
                .header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
                .body(if head {
                    Body::empty()
                } else {
                    Body::from(bytes)
                })
                .expect("fixture response")
        }
        Reply::Raw {
            status,
            content_type,
            bytes,
            extra_headers,
            delay_ms,
        } => {
            if delay_ms > 0 {
                tokio::time::sleep(std::time::Duration::from_millis(delay_ms)).await;
            }
            let mut builder = Response::builder()
                .status(StatusCode::from_u16(status).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR))
                .header("Content-Type", content_type)
                .header("Cache-Control", "no-store")
                .header("Access-Control-Allow-Origin", "*");
            for (name, value) in extra_headers {
                builder = builder.header(name, value);
            }
            builder
                .body(if head {
                    Body::empty()
                } else {
                    Body::from(bytes)
                })
                .expect("fixture response")
        }
        Reply::Empty { status } => Response::builder()
            .status(StatusCode::from_u16(status).unwrap_or(StatusCode::NO_CONTENT))
            .header("Access-Control-Allow-Origin", "*")
            .header("Access-Control-Allow-Headers", "Content-Type, Range")
            .header("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS")
            .body(Body::empty())
            .expect("fixture response"),
    }
}

pub(crate) async fn incoming(request: axum::extract::Request) -> Result<Incoming, Response> {
    let method = request.method().clone();
    let uri: Uri = request.uri().clone();
    let path = uri.path().to_string();
    let raw_url = uri
        .path_and_query()
        .map(|value| value.as_str().to_string())
        .unwrap_or_else(|| path.clone());
    let query = form_urlencoded::parse(uri.query().unwrap_or("").as_bytes())
        .into_owned()
        .collect::<Vec<_>>();
    let headers = request.headers().clone();
    let body = match axum::body::to_bytes(request.into_body(), MAX_FIXTURE_BODY).await {
        Ok(body) => body,
        Err(_) => {
            return Err(render_reply(Reply::error("Fixture request too large", 413), false).await);
        }
    };
    Ok(Incoming {
        method,
        path,
        raw_url,
        query,
        headers,
        body,
    })
}

pub(crate) fn json_body(bytes: &[u8]) -> Result<Value> {
    serde_json::from_slice(bytes).context("Invalid fixture JSON")
}

pub(crate) fn cover_images(names: &[&str]) -> Result<Vec<Vec<u8>>> {
    let directory = root().join("tooling/fixtures/covers");
    let mut present = Vec::new();
    for name in names {
        if let Ok(bytes) = std::fs::read(directory.join(format!("{name}.jpg"))) {
            present.push(bytes);
        }
    }
    if present.is_empty() {
        bail!(
            "No fixture cover images found in {}; acceptance fixtures need at least one",
            directory.display()
        );
    }
    Ok((0..names.len())
        .map(|index| present[index % present.len()].clone())
        .collect())
}

pub(crate) fn media_samples() -> Result<Vec<Vec<u8>>> {
    ["a", "b"]
        .iter()
        .map(|name| {
            let path = root().join(format!("apps/tv/fixtures/t0-{name}.mp4"));
            std::fs::read(&path).with_context(|| format!("cannot read {}", path.display()))
        })
        .collect()
}

pub(crate) fn media_reply(method: &Method, range: Option<&str>, sample: &[u8]) -> Reply {
    if method != Method::GET && method != Method::HEAD {
        return Reply::error("Unknown fixture media", 404);
    }
    if sample.is_empty() {
        return Reply::Raw {
            status: 200,
            content_type: "video/mp4".to_string(),
            bytes: Vec::new(),
            extra_headers: vec![
                ("Content-Length".to_string(), "0".to_string()),
                ("Accept-Ranges".to_string(), "bytes".to_string()),
            ],
            delay_ms: 0,
        };
    }
    let mut start = 0_usize;
    let mut end = sample.len().saturating_sub(1);
    let mut status = 200_u16;
    let mut extra_headers = Vec::new();
    if let Some(range) = range {
        let Some(spec) = range.strip_prefix("bytes=") else {
            return Reply::Raw {
                status: 416,
                content_type: "video/mp4".to_string(),
                bytes: Vec::new(),
                extra_headers: vec![(
                    "Content-Range".to_string(),
                    format!("bytes */{}", sample.len()),
                )],
                delay_ms: 0,
            };
        };
        let Some((start_text, end_text)) = spec.split_once('-') else {
            return Reply::Raw {
                status: 416,
                content_type: "video/mp4".to_string(),
                bytes: Vec::new(),
                extra_headers: vec![(
                    "Content-Range".to_string(),
                    format!("bytes */{}", sample.len()),
                )],
                delay_ms: 0,
            };
        };
        let parsed_start = start_text.parse::<usize>().ok();
        let parsed_end = if end_text.is_empty() {
            Some(None)
        } else {
            end_text.parse::<usize>().ok().map(Some)
        };
        if parsed_start.is_none()
            || parsed_start.is_some_and(|value| value >= sample.len())
            || parsed_end.is_none()
            || parsed_end
                .flatten()
                .zip(parsed_start)
                .is_some_and(|(end, start)| end < start)
        {
            return Reply::Raw {
                status: 416,
                content_type: "video/mp4".to_string(),
                bytes: Vec::new(),
                extra_headers: vec![(
                    "Content-Range".to_string(),
                    format!("bytes */{}", sample.len()),
                )],
                delay_ms: 0,
            };
        }
        start = parsed_start.unwrap_or(0);
        if let Some(requested_end) = parsed_end.flatten() {
            end = requested_end.min(end);
        }
        status = 206;
        extra_headers.push((
            "Content-Range".to_string(),
            format!("bytes {start}-{end}/{}", sample.len()),
        ));
        let length = end.saturating_sub(start) + 1;
        let bytes = sample[start..=end].to_vec();
        extra_headers.push(("Content-Length".to_string(), length.to_string()));
        extra_headers.push(("Accept-Ranges".to_string(), "bytes".to_string()));
        return Reply::Raw {
            status,
            content_type: "video/mp4".to_string(),
            bytes,
            extra_headers,
            delay_ms: 0,
        };
    }
    let bytes = sample[start..=end].to_vec();
    extra_headers.push((
        "Content-Length".to_string(),
        (end.saturating_sub(start) + 1).to_string(),
    ));
    extra_headers.push(("Accept-Ranges".to_string(), "bytes".to_string()));
    Reply::Raw {
        status,
        content_type: "video/mp4".to_string(),
        bytes,
        extra_headers,
        delay_ms: 0,
    }
}

pub(crate) fn session_id(session: u64) -> String {
    format!("{session:032x}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn generic_server_binds_loopback_and_serves_raw_bytes() {
        let router = Router::new().fallback(|| async { "ok" });
        let mut server = spawn_router(router, 0).unwrap();
        assert!(server.origin.starts_with("http://127.0.0.1:"));
        let body = reqwest::get(&server.origin)
            .await
            .unwrap()
            .text()
            .await
            .unwrap();
        assert_eq!(body, "ok");
        server.close();
        assert!(reqwest::get(&server.origin).await.is_err());
    }

    #[test]
    fn media_ranges_match_http_contract() {
        let sample = b"0123456789";
        let Reply::Raw {
            status,
            bytes,
            extra_headers,
            ..
        } = media_reply(&Method::GET, Some("bytes=2-4"), sample)
        else {
            panic!("expected raw");
        };
        assert_eq!(status, 206);
        assert_eq!(bytes, b"234");
        assert!(
            extra_headers
                .iter()
                .any(|(name, value)| name == "Content-Range" && value == "bytes 2-4/10")
        );
        let Reply::Raw { status, .. } = media_reply(&Method::GET, Some("bytes=9-1"), sample) else {
            panic!("expected raw");
        };
        assert_eq!(status, 416);
    }
}
