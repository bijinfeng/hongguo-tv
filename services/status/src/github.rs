//! GitHub release manifest checks through the public Release API.

use hongguo_core::diagnostic::{DiagnosticStep, StepOutcome};
use serde::Deserialize;
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};

const RELEASE_URL: &str = "https://api.github.com/repos/bijinfeng/hongguo-tv/releases/latest";
const ASSET_URL_PREFIX: &str = "https://api.github.com/repos/bijinfeng/hongguo-tv/releases/assets/";
const CACHE_TTL: Duration = Duration::from_secs(5 * 60);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(12);
const MAX_MANIFEST_BYTES: u64 = 1024 * 1024;
const DESKTOP_MANIFEST: &str = "latest.json";
const TV_MANIFEST: &str = "tv-latest.json";
const DESKTOP_ID: &str = "dev.hongguo.desktop";
const TV_ID: &str = "dev.hongguo.tv";

pub(crate) struct Checker {
    release_url: String,
    asset_url_prefix: String,
    cache: Mutex<Option<CachedManifest>>,
}

struct CachedManifest {
    version: String,
    checked_at: Instant,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    assets: Vec<ReleaseAsset>,
}

#[derive(Deserialize)]
struct ReleaseAsset {
    id: u64,
    name: String,
}

#[derive(Deserialize)]
struct Manifest {
    id: String,
    version: String,
}

struct Failure {
    status: Option<u16>,
    code: &'static str,
}

impl Checker {
    pub(crate) fn production() -> Self {
        Self::new(RELEASE_URL, ASSET_URL_PREFIX)
    }

    fn new(release_url: impl Into<String>, asset_url_prefix: impl Into<String>) -> Self {
        Self {
            release_url: release_url.into(),
            asset_url_prefix: asset_url_prefix.into(),
            cache: Mutex::new(None),
        }
    }

    pub(crate) async fn check(&self) -> DiagnosticStep {
        let started = Instant::now();
        if let Some(version) = self.cached_version() {
            return success(started, None, version);
        }
        let version = match self.fetch().await {
            Ok(version) => version,
            Err(failure) => {
                return DiagnosticStep {
                    id: "github",
                    outcome: StepOutcome::Failed,
                    latency_ms: started.elapsed().as_millis() as u64,
                    http_status: failure.status,
                    error_code: Some(failure.code),
                    detail: None,
                };
            }
        };
        if let Ok(mut cache) = self.cache.lock() {
            *cache = Some(CachedManifest {
                version: version.clone(),
                checked_at: Instant::now(),
            });
        }
        success(started, Some(200), version)
    }

    fn cached_version(&self) -> Option<String> {
        let mut cache = self.cache.lock().ok()?;
        if let Some(cached) = cache.as_ref()
            && cached.checked_at.elapsed() <= CACHE_TTL
        {
            return Some(cached.version.clone());
        }
        *cache = None;
        None
    }

    async fn fetch(&self) -> Result<String, Failure> {
        let client = reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .connect_timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::limited(5))
            .build()
            .map_err(|_| Failure {
                status: None,
                code: "GITHUB_CONFIGURATION_ERROR",
            })?;
        let (_, release_body) = fetch(
            &client,
            &self.release_url,
            "application/vnd.github+json",
            "GITHUB_RELEASE_TRANSPORT",
            "GITHUB_RELEASE_HTTP",
        )
        .await?;
        let release: Release =
            serde_json::from_slice(&release_body).map_err(|_| invalid_manifest(Some(200)))?;
        let release_version = release
            .tag_name
            .strip_prefix('v')
            .filter(|version| valid_version(version))
            .ok_or_else(|| invalid_manifest(Some(200)))?;
        let desktop_id = asset_id(&release.assets, DESKTOP_MANIFEST)
            .ok_or_else(|| invalid_manifest(Some(200)))?;
        let tv_id =
            asset_id(&release.assets, TV_MANIFEST).ok_or_else(|| invalid_manifest(Some(200)))?;
        let desktop = self.fetch_manifest(&client, desktop_id, DESKTOP_ID).await?;
        let tv = self.fetch_manifest(&client, tv_id, TV_ID).await?;
        if desktop.version != release_version || tv.version != release_version {
            return Err(invalid_manifest(Some(200)));
        }
        Ok(desktop.version)
    }

    async fn fetch_manifest(
        &self,
        client: &reqwest::Client,
        asset_id: u64,
        expected_id: &str,
    ) -> Result<Manifest, Failure> {
        let url = format!("{}{asset_id}", self.asset_url_prefix);
        let (_, body) = fetch(
            client,
            &url,
            "application/octet-stream",
            "GITHUB_MANIFEST_TRANSPORT",
            "GITHUB_MANIFEST_HTTP",
        )
        .await?;
        let manifest: Manifest =
            serde_json::from_slice(&body).map_err(|_| invalid_manifest(Some(200)))?;
        if manifest.id != expected_id || !valid_version(&manifest.version) {
            return Err(invalid_manifest(Some(200)));
        }
        Ok(manifest)
    }
}

fn asset_id(assets: &[ReleaseAsset], name: &str) -> Option<u64> {
    assets
        .iter()
        .find(|asset| asset.name == name)
        .map(|asset| asset.id)
}

fn valid_version(version: &str) -> bool {
    !version.is_empty()
        && version.len() <= 64
        && version
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'-' | b'+'))
}

fn invalid_manifest(status: Option<u16>) -> Failure {
    Failure {
        status,
        code: "GITHUB_MANIFEST_INVALID",
    }
}

async fn fetch(
    client: &reqwest::Client,
    url: &str,
    accept: &str,
    transport_code: &'static str,
    http_code: &'static str,
) -> Result<(u16, Vec<u8>), Failure> {
    let response = client
        .get(url)
        .header(reqwest::header::ACCEPT, accept)
        .header(reqwest::header::USER_AGENT, "hongguo-status")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|_| Failure {
            status: None,
            code: transport_code,
        })?;
    let status = response.status().as_u16();
    if !response.status().is_success() {
        return Err(Failure {
            status: Some(status),
            code: http_code,
        });
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_MANIFEST_BYTES)
    {
        return Err(invalid_manifest(Some(status)));
    }
    let body = response.bytes().await.map_err(|_| Failure {
        status: Some(status),
        code: transport_code,
    })?;
    if body.len() as u64 > MAX_MANIFEST_BYTES {
        return Err(invalid_manifest(Some(status)));
    }
    Ok((status, body.to_vec()))
}

fn success(started: Instant, status: Option<u16>, version: String) -> DiagnosticStep {
    DiagnosticStep {
        id: "github",
        outcome: StepOutcome::Ok,
        latency_ms: started.elapsed().as_millis() as u64,
        http_status: status,
        error_code: None,
        detail: Some(format!("清单 {version}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        Router,
        extract::{Path, State},
        http::{HeaderMap, StatusCode, header},
        response::{IntoResponse, Response},
        routing::get,
    };
    use serde_json::json;
    use std::sync::{
        Arc,
        atomic::{AtomicUsize, Ordering},
    };
    use tokio::net::TcpListener;

    #[derive(Clone)]
    struct FixtureConfig {
        release_status: StatusCode,
        release_body: String,
        latest_status: StatusCode,
        latest_body: String,
        tv_status: StatusCode,
        tv_body: String,
    }

    impl FixtureConfig {
        fn success() -> Self {
            Self {
                release_status: StatusCode::OK,
                release_body: release_body(11, 12, "v0.1.12"),
                latest_status: StatusCode::OK,
                latest_body: manifest_body(DESKTOP_ID, "0.1.12"),
                tv_status: StatusCode::OK,
                tv_body: manifest_body(TV_ID, "0.1.12"),
            }
        }
    }

    #[derive(Default)]
    struct FixtureState {
        release_hits: AtomicUsize,
        asset_hits: AtomicUsize,
        release_accept: Mutex<Vec<String>>,
        asset_accept: Mutex<Vec<String>>,
    }

    #[derive(Clone)]
    struct Fixture {
        config: Arc<FixtureConfig>,
        state: Arc<FixtureState>,
    }

    async fn release(State(fixture): State<Fixture>, headers: HeaderMap) -> Response {
        fixture.state.release_hits.fetch_add(1, Ordering::SeqCst);
        if let Some(value) = header_value(&headers, header::ACCEPT) {
            fixture.state.release_accept.lock().unwrap().push(value);
        }
        (
            fixture.config.release_status,
            fixture.config.release_body.clone(),
        )
            .into_response()
    }

    async fn asset(
        Path(id): Path<u64>,
        State(fixture): State<Fixture>,
        headers: HeaderMap,
    ) -> Response {
        fixture.state.asset_hits.fetch_add(1, Ordering::SeqCst);
        if let Some(value) = header_value(&headers, header::ACCEPT) {
            fixture.state.asset_accept.lock().unwrap().push(value);
        }
        match id {
            11 => (
                fixture.config.latest_status,
                fixture.config.latest_body.clone(),
            )
                .into_response(),
            12 => (fixture.config.tv_status, fixture.config.tv_body.clone()).into_response(),
            _ => StatusCode::NOT_FOUND.into_response(),
        }
    }

    fn header_value(headers: &HeaderMap, name: header::HeaderName) -> Option<String> {
        headers
            .get(name)
            .and_then(|value| value.to_str().ok())
            .map(str::to_owned)
    }

    async fn start(
        config: FixtureConfig,
    ) -> (Checker, Arc<FixtureState>, tokio::task::JoinHandle<()>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let root = format!("http://{}", listener.local_addr().unwrap());
        let state = Arc::new(FixtureState::default());
        let fixture = Fixture {
            config: Arc::new(config),
            state: Arc::clone(&state),
        };
        let task = tokio::spawn(async move {
            axum::serve(
                listener,
                Router::new()
                    .route("/releases/latest", get(release))
                    .route("/releases/assets/{id}", get(asset))
                    .with_state(fixture),
            )
            .await
            .unwrap();
        });
        let checker = Checker::new(
            format!("{root}/releases/latest"),
            format!("{root}/releases/assets/"),
        );
        (checker, state, task)
    }

    fn release_body(latest_id: u64, tv_id: u64, tag: &str) -> String {
        json!({
            "tag_name": tag,
            "assets": [
                {"id": latest_id, "name": DESKTOP_MANIFEST},
                {"id": tv_id, "name": TV_MANIFEST}
            ]
        })
        .to_string()
    }

    fn manifest_body(id: &str, version: &str) -> String {
        json!({"id": id, "version": version}).to_string()
    }

    #[tokio::test]
    async fn release_api_assets_and_success_cache_are_bounded() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let (checker, state, task) = start(FixtureConfig::success()).await;
        let first = checker.check().await;
        assert_eq!(first.outcome, StepOutcome::Ok);
        assert_eq!(first.http_status, Some(200));
        assert_eq!(first.detail.as_deref(), Some("清单 0.1.12"));
        assert_eq!(state.release_hits.load(Ordering::SeqCst), 1);
        assert_eq!(state.asset_hits.load(Ordering::SeqCst), 2);
        assert_eq!(
            state.release_accept.lock().unwrap().as_slice(),
            ["application/vnd.github+json"]
        );
        assert_eq!(
            state.asset_accept.lock().unwrap().as_slice(),
            ["application/octet-stream", "application/octet-stream"]
        );

        let second = checker.check().await;
        assert_eq!(second.outcome, StepOutcome::Ok);
        assert_eq!(second.http_status, None);
        assert_eq!(second.detail.as_deref(), Some("清单 0.1.12"));
        assert_eq!(state.release_hits.load(Ordering::SeqCst), 1);
        assert_eq!(state.asset_hits.load(Ordering::SeqCst), 2);
        task.abort();
    }

    #[tokio::test]
    async fn release_and_manifest_failures_keep_stable_codes() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let cases = [
            (
                {
                    let mut config = FixtureConfig::success();
                    config.release_status = StatusCode::NOT_FOUND;
                    config
                },
                "GITHUB_RELEASE_HTTP",
                Some(404),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.release_body = "{".into();
                    config
                },
                "GITHUB_MANIFEST_INVALID",
                Some(200),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.release_body = release_body(11, 99, "v0.1.12");
                    config
                },
                "GITHUB_MANIFEST_HTTP",
                Some(404),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.latest_body = "{".into();
                    config
                },
                "GITHUB_MANIFEST_INVALID",
                Some(200),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.latest_body = manifest_body("dev.hongguo.other", "0.1.12");
                    config
                },
                "GITHUB_MANIFEST_INVALID",
                Some(200),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.tv_body = manifest_body(TV_ID, "0.1.11");
                    config
                },
                "GITHUB_MANIFEST_INVALID",
                Some(200),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.release_body = release_body(11, 12, "v0.1.11");
                    config
                },
                "GITHUB_MANIFEST_INVALID",
                Some(200),
            ),
            (
                {
                    let mut config = FixtureConfig::success();
                    config.release_body = json!({"tag_name":"v0.1.12","assets":[]}).to_string();
                    config
                },
                "GITHUB_MANIFEST_INVALID",
                Some(200),
            ),
        ];
        for (config, code, status) in cases {
            let (checker, _, task) = start(config).await;
            let step = checker.check().await;
            assert_eq!(step.outcome, StepOutcome::Failed);
            assert_eq!(step.error_code, Some(code));
            assert_eq!(step.http_status, status);
            assert_eq!(step.detail, None);
            task.abort();
        }
    }
}
