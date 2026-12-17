//! Bounded endpoint probe using the same plugin adapter and network guard as the host.

use crate::{
    AuthorError, MAX_MANIFEST_BYTES, MAX_SIGNATURE_BYTES, read_bounded, verified_manifest,
};
use futures_util::StreamExt;
use hongguo_core::playback::MediaKind;
use hongguo_provider_plugin::{LoadedPlugin, PluginBackend};
use hongguo_provider_runtime::{
    catalog::{CatalogBackend, CatalogError, SearchQuery},
    playback::{PlaybackBackend, PlaybackError, PlaybackRequest},
    providers::{ProviderError, valid_native_id},
};
use serde::Serialize;
use std::{path::Path, time::Duration};

const PROBE_DEADLINE: Duration = Duration::from_secs(15);

/// Inputs for one explicit, read-only Provider probe.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProbeOptions {
    /// Search term for a search request.
    pub query: Option<String>,
    /// Exact Provider-native series ID for detail, and for playback when paired with a video ID.
    pub series_id: Option<String>,
    /// Exact Provider-native video ID; requires `series_id`.
    pub video_id: Option<String>,
    /// Optional exact requested quality for playback.
    pub quality: Option<String>,
    /// Number of sequential search pages to request, from 1 through 2.
    pub search_pages: u8,
}

impl Default for ProbeOptions {
    fn default() -> Self {
        Self {
            query: None,
            series_id: None,
            video_id: None,
            quality: None,
            search_pages: 1,
        }
    }
}

/// One sanitized result or stable failure code from a probe operation.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct ProbeOutcome<T> {
    /// Whether this requested operation produced usable normalized output.
    pub ok: bool,
    /// Bounded normalized summary; never contains a media address or raw response body.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<T>,
    /// Stable failure code when no usable output was produced.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Sanitized search result summary.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct SearchProbe {
    /// Sequential pages normalized for this search.
    pub pages: Vec<SearchPageProbe>,
    /// Whether a requested continuation advanced or terminated; absent for a single page.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cursor_advanced: Option<bool>,
    /// Whether the last normalized page reported no further results.
    pub reached_end: bool,
}

/// Sanitized summary of one normalized search page.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct SearchPageProbe {
    /// Number of normalized search items.
    pub item_count: usize,
    /// Whether the Provider reported another page.
    pub has_more: bool,
    /// Whether a Provider cursor was returned; its contents are not printed.
    pub has_next_cursor: bool,
    /// Winning diagnostic route ID.
    pub route_id: String,
}

/// Sanitized detail result summary.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct DetailProbe {
    /// Number of normalized episodes.
    pub episode_count: usize,
    /// Whether a non-empty cover was mapped.
    pub has_cover: bool,
    /// Whether a non-empty introduction was mapped.
    pub has_intro: bool,
}

/// One normalized media candidate without its URL, key or headers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct ProbeCandidate {
    /// Route that produced the candidate.
    pub route_id: String,
    /// Media container; host delivery still applies feature and resource limits.
    pub media_kind: String,
    /// Normalized ordinary codec hint.
    pub codec: String,
    /// Normalized resolution label or an empty string.
    pub quality: String,
}

/// Sanitized playback attempt summary across all declared routes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PlaybackProbe {
    /// Validated candidates produced by the plugin adapter.
    pub candidates: Vec<ProbeCandidate>,
    /// Stable codes from routes that failed before producing a usable candidate.
    pub failures: Vec<String>,
}

/// Result of the explicitly requested search, detail and playback probes.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct ProbeReport {
    /// Provider identity bound by the verified manifest.
    pub provider_id: String,
    /// Search result when `query` was supplied.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub search: Option<ProbeOutcome<SearchProbe>>,
    /// Detail result when `series_id` was supplied.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<ProbeOutcome<DetailProbe>>,
    /// Playback result when both `series_id` and `video_id` were supplied.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub playback: Option<ProbeOutcome<PlaybackProbe>>,
}

impl ProbeReport {
    /// Whether every operation requested by this probe produced usable output.
    pub fn passed(&self) -> bool {
        self.search.as_ref().is_none_or(|result| result.ok)
            && self.detail.as_ref().is_none_or(|result| result.ok)
            && self.playback.as_ref().is_none_or(|result| result.ok)
    }
}

struct ValidatedProbe {
    query: Option<SearchQuery>,
    series_id: Option<String>,
    playback: Option<PlaybackRequest>,
    search_pages: u8,
}

/// Probe allowed HTTPS endpoints without installing or enabling the manifest.
pub fn probe_manifest_bytes(
    raw: &[u8],
    signature: Option<&str>,
    allow_unsigned: bool,
    options: &ProbeOptions,
) -> Result<ProbeReport, AuthorError> {
    let (manifest, fingerprint, trust) = verified_manifest(raw, signature, allow_unsigned)?;
    let provider_id = manifest.provider.provider_id.clone();
    let input = validate_probe_options(&provider_id, options)?;
    let loaded = LoadedPlugin {
        manifest,
        fingerprint,
        trust,
        enabled: true,
        approved_permissions: None,
    };
    let backend = PluginBackend::build(&loaded, false).map_err(AuthorError::InvalidManifest)?;
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|_| AuthorError::Runtime)?;
    Ok(runtime.block_on(probe_backend(&backend, &provider_id, &input)))
}

/// Read and verify a manifest, then probe its explicitly requested operations.
pub fn probe_manifest_file(
    manifest_path: &Path,
    signature_path: Option<&Path>,
    allow_unsigned: bool,
    options: &ProbeOptions,
) -> Result<ProbeReport, AuthorError> {
    let raw = read_bounded(manifest_path, MAX_MANIFEST_BYTES, "cannot read manifest")?;
    let signature = signature_path
        .map(|path| {
            read_bounded(path, MAX_SIGNATURE_BYTES, "cannot read signature").and_then(|value| {
                String::from_utf8(value).map_err(|_| AuthorError::InvalidSignature)
            })
        })
        .transpose()?;
    probe_manifest_bytes(&raw, signature.as_deref(), allow_unsigned, options)
}

fn validate_probe_options(
    provider_id: &str,
    options: &ProbeOptions,
) -> Result<ValidatedProbe, AuthorError> {
    if !(1..=2).contains(&options.search_pages) {
        return Err(AuthorError::Usage("--search-pages must be 1 or 2"));
    }
    if options.query.is_none() && options.series_id.is_none() {
        return Err(AuthorError::Usage(
            "probe requires --query, --series-id or --series-id with --video-id",
        ));
    }
    if options.video_id.is_some() && options.series_id.is_none() {
        return Err(AuthorError::Usage("--video-id requires --series-id"));
    }
    if options.quality.is_some() && options.video_id.is_none() {
        return Err(AuthorError::Usage("--quality requires playback IDs"));
    }
    if options.search_pages > 1 && options.query.is_none() {
        return Err(AuthorError::Usage(
            "--search-pages above 1 requires --query",
        ));
    }
    let query = options
        .query
        .as_deref()
        .map(|term| SearchQuery::with_cursor(term, 0, None, None))
        .transpose()
        .map_err(|_| AuthorError::Usage("query must be 1-80 non-control characters"))?;
    let series_id = options
        .series_id
        .as_deref()
        .map(|series_id| {
            valid_native_id(series_id)
                .then(|| series_id.to_owned())
                .ok_or(AuthorError::Usage("series ID is invalid"))
        })
        .transpose()?;
    let playback = match (series_id.as_deref(), options.video_id.as_deref()) {
        (Some(series_id), Some(video_id)) => Some(
            PlaybackRequest::with_provider(
                provider_id,
                series_id,
                video_id,
                "",
                options.quality.as_deref().unwrap_or(""),
                "default",
            )
            .map_err(|_| AuthorError::Usage("playback quality or ID is invalid"))?,
        ),
        _ => None,
    };
    Ok(ValidatedProbe {
        query,
        series_id,
        playback,
        search_pages: options.search_pages,
    })
}

async fn probe_backend<B>(backend: &B, provider_id: &str, input: &ValidatedProbe) -> ProbeReport
where
    B: CatalogBackend + PlaybackBackend,
{
    let search = match input.query.as_ref() {
        Some(query) => Some(probe_search(backend, query, input.search_pages).await),
        None => None,
    };
    let detail = match input.series_id.as_deref() {
        Some(series_id) => Some(
            match tokio::time::timeout(PROBE_DEADLINE, backend.detail(series_id, None)).await {
                Ok(Ok(detail)) => ProbeOutcome::success(DetailProbe {
                    episode_count: detail.drama.episodes.as_ref().map_or(0, Vec::len),
                    has_cover: !detail.drama.cover.trim().is_empty(),
                    has_intro: !detail.drama.intro.trim().is_empty(),
                }),
                Ok(Err(error)) => ProbeOutcome::failed(error.code()),
                Err(_) => ProbeOutcome::failed(CatalogError::Timeout.code()),
            },
        ),
        None => None,
    };
    let playback = match input.playback.as_ref() {
        Some(request) => Some(probe_playback(backend, request).await),
        None => None,
    };
    ProbeReport {
        provider_id: provider_id.to_owned(),
        search,
        detail,
        playback,
    }
}

async fn probe_search<B>(
    backend: &B,
    query: &SearchQuery,
    search_pages: u8,
) -> ProbeOutcome<SearchProbe>
where
    B: CatalogBackend,
{
    let mut pages = Vec::new();
    let mut cursor: Option<String> = None;
    let mut cursor_advanced = None;
    for page_index in 0..search_pages {
        let result = match tokio::time::timeout(
            PROBE_DEADLINE,
            backend.search(query.term(), cursor.as_deref()),
        )
        .await
        {
            Ok(Ok(page)) => page,
            Ok(Err(error)) => {
                return probe_outcome_with_error(
                    SearchProbe {
                        pages,
                        cursor_advanced,
                        reached_end: false,
                    },
                    error.code(),
                );
            }
            Err(_) => {
                return probe_outcome_with_error(
                    SearchProbe {
                        pages,
                        cursor_advanced,
                        reached_end: false,
                    },
                    CatalogError::Timeout.code(),
                );
            }
        };
        let next_cursor = result.next_cursor.filter(|value| !value.is_empty());
        let current_valid = !result.has_more
            || next_cursor
                .as_deref()
                .is_some_and(|next| next.len() <= 64 * 1024 && cursor.as_deref() != Some(next));
        pages.push(SearchPageProbe {
            item_count: result.items.len(),
            has_more: result.has_more,
            has_next_cursor: next_cursor.is_some(),
            route_id: result.route_id,
        });
        if !current_valid {
            return probe_outcome_with_error(
                SearchProbe {
                    pages,
                    cursor_advanced,
                    reached_end: false,
                },
                ProviderError::InvalidData.code(),
            );
        }
        if page_index > 0 {
            cursor_advanced = Some(true);
        }
        if !result.has_more {
            return ProbeOutcome::success(SearchProbe {
                pages,
                cursor_advanced,
                reached_end: true,
            });
        }
        cursor = next_cursor;
    }
    ProbeOutcome::success(SearchProbe {
        pages,
        cursor_advanced,
        reached_end: false,
    })
}

async fn probe_playback<B>(backend: &B, request: &PlaybackRequest) -> ProbeOutcome<PlaybackProbe>
where
    B: PlaybackBackend,
{
    let results = match tokio::time::timeout(PROBE_DEADLINE, async {
        backend.resolve(request).collect::<Vec<_>>().await
    })
    .await
    {
        Ok(results) => results,
        Err(_) => {
            return ProbeOutcome::failed(PlaybackError::Timeout.code());
        }
    };
    let mut candidates = Vec::new();
    let mut failures = Vec::new();
    for result in results {
        match result {
            Ok(candidate) => candidates.push(ProbeCandidate {
                route_id: candidate.route_id().to_owned(),
                media_kind: match candidate.kind() {
                    MediaKind::Mp4 => "mp4",
                    MediaKind::Hls => "hls",
                }
                .into(),
                codec: candidate.representation().codec().to_owned(),
                quality: candidate.representation().quality(),
            }),
            Err(error) => failures.push(error.code().to_owned()),
        }
    }
    let usable = !candidates.is_empty();
    if !usable && failures.is_empty() {
        failures.push(PlaybackError::EmptySource.code().into());
    }
    let error = (!usable).then(|| {
        failures
            .first()
            .cloned()
            .unwrap_or_else(|| PlaybackError::EmptySource.code().into())
    });
    ProbeOutcome {
        ok: usable,
        data: Some(PlaybackProbe {
            candidates,
            failures,
        }),
        error,
    }
}

impl<T> ProbeOutcome<T> {
    fn success(data: T) -> Self {
        Self {
            ok: true,
            data: Some(data),
            error: None,
        }
    }

    fn failed(code: &'static str) -> Self {
        Self {
            ok: false,
            data: None,
            error: Some(code.into()),
        }
    }
}

fn probe_outcome_with_error<T>(data: T, code: &'static str) -> ProbeOutcome<T> {
    ProbeOutcome {
        ok: false,
        data: Some(data),
        error: Some(code.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use futures_util::stream;
    use hongguo_core::catalog::{Drama, SeriesDetail};
    use hongguo_provider_runtime::{
        catalog::ProviderSearchPage,
        playback::{
            MediaNetworkPolicy, MediaRepresentation, PlaybackCandidate, PlaybackCandidateStream,
        },
    };
    use std::{future::Future, pin::Pin};

    #[derive(Clone, Copy)]
    enum Behavior {
        Advancing,
        Stalled,
        MissingCursor,
        Failed,
    }

    struct FakeBackend(Behavior);

    impl CatalogBackend for FakeBackend {
        fn search<'a>(
            &'a self,
            _term: &'a str,
            cursor: Option<&'a str>,
        ) -> Pin<Box<dyn Future<Output = Result<ProviderSearchPage, CatalogError>> + Send + 'a>>
        {
            Box::pin(async move {
                if matches!(self.0, Behavior::Failed) {
                    return Err(CatalogError::NetworkDenied);
                }
                let next_cursor = match (self.0, cursor) {
                    (Behavior::Advancing, None) => Some("private-next-cursor-1"),
                    (Behavior::Advancing, Some(_)) => Some("private-next-cursor-2"),
                    (Behavior::Stalled, _) => Some("private-stalled-cursor"),
                    (Behavior::MissingCursor, _) => None,
                    (Behavior::Failed, _) => unreachable!(),
                };
                Ok(ProviderSearchPage {
                    items: vec![Drama::default()],
                    has_more: true,
                    route_id: "sample.web".into(),
                    next_cursor: next_cursor.map(str::to_owned),
                })
            })
        }

        fn detail<'a>(
            &'a self,
            _series_id: &'a str,
            _content_type: Option<&'a str>,
        ) -> Pin<Box<dyn Future<Output = Result<SeriesDetail, CatalogError>> + Send + 'a>> {
            Box::pin(async move {
                if matches!(self.0, Behavior::Failed) {
                    return Err(CatalogError::Timeout);
                }
                Ok(SeriesDetail {
                    drama: Drama {
                        cover: "https://images.example.test/secret-cover".into(),
                        intro: "described".into(),
                        episodes: Some(vec![]),
                        ..Drama::default()
                    },
                    actors: vec![],
                    related: vec![],
                })
            })
        }
    }

    impl PlaybackBackend for FakeBackend {
        fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
            if matches!(self.0, Behavior::Failed) {
                return Box::pin(stream::iter([
                    Err(PlaybackError::NetworkDenied),
                    Err(PlaybackError::EmptySource),
                ]));
            }
            let mp4 = PlaybackCandidate::new(
                request.provider_id().into(),
                request.series_id().into(),
                request.vid().into(),
                "sample.primary".into(),
                MediaKind::Mp4,
                MediaRepresentation::new(
                    "https://media.example.test/video.mp4?token=never-print".into(),
                    None,
                    "h264".into(),
                    720,
                ),
                vec!["720P".into()],
            );
            let hls = PlaybackCandidate::new(
                request.provider_id().into(),
                request.series_id().into(),
                request.vid().into(),
                "sample.fallback".into(),
                MediaKind::Hls,
                MediaRepresentation::new(
                    "https://media.example.test/master.m3u8?token=never-print".into(),
                    None,
                    "hevc".into(),
                    1080,
                ),
                vec!["1080P".into()],
            );
            Box::pin(stream::iter([Ok(mp4), Ok(hls)]))
        }

        fn media_policy(&self) -> MediaNetworkPolicy {
            MediaNetworkPolicy::HostManaged
        }
    }

    fn runtime() -> tokio::runtime::Runtime {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
    }

    fn probe_ids() -> ValidatedProbe {
        ValidatedProbe {
            query: Some(SearchQuery::new("term", 0, None).unwrap()),
            series_id: Some("series-1".into()),
            playback: Some(
                PlaybackRequest::with_provider("sample", "series-1", "video-1", "", "", "default")
                    .unwrap(),
            ),
            search_pages: 1,
        }
    }

    #[test]
    fn report_summarizes_results_without_exposing_urls_or_cursors() {
        let report = runtime().block_on(probe_backend(
            &FakeBackend(Behavior::Advancing),
            "sample",
            &probe_ids(),
        ));
        assert!(report.passed());
        let candidate_counts = report
            .playback
            .as_ref()
            .unwrap()
            .data
            .as_ref()
            .unwrap()
            .candidates
            .len();
        assert_eq!(candidate_counts, 2);
        let output = serde_json::to_string(&report).unwrap();
        assert!(output.contains("\"media_kind\":\"mp4\""));
        assert!(output.contains("\"media_kind\":\"hls\""));
        assert!(!output.contains("never-print"));
        assert!(!output.contains("media.example.test"));
        assert!(!output.contains("secret-cover"));
        assert!(!output.contains("private-next-cursor"));
    }

    #[test]
    fn search_continuation_requires_a_new_cursor_without_printing_it() {
        let mut input = probe_ids();
        input.series_id = None;
        input.playback = None;
        input.search_pages = 2;
        let report = runtime().block_on(probe_backend(
            &FakeBackend(Behavior::Advancing),
            "sample",
            &input,
        ));
        assert!(report.passed());
        let search = report.search.unwrap();
        let summary = search.data.unwrap();
        assert_eq!(summary.pages.len(), 2);
        assert_eq!(summary.cursor_advanced, Some(true));
        let output = serde_json::to_string(&summary).unwrap();
        assert!(!output.contains("private-next-cursor"));

        let report = runtime().block_on(probe_backend(
            &FakeBackend(Behavior::Stalled),
            "sample",
            &input,
        ));
        assert!(!report.passed());
        let output = serde_json::to_string(&report).unwrap();
        let search = report.search.unwrap();
        assert_eq!(
            search.error.as_deref(),
            Some(ProviderError::InvalidData.code())
        );
        assert_eq!(search.data.unwrap().pages.len(), 2);
        assert!(!output.contains("private-stalled-cursor"));

        let report = runtime().block_on(probe_backend(
            &FakeBackend(Behavior::MissingCursor),
            "sample",
            &input,
        ));
        let search = report.search.unwrap();
        assert_eq!(
            search.error.as_deref(),
            Some(ProviderError::InvalidData.code())
        );
        assert_eq!(search.data.unwrap().pages.len(), 1);
    }

    #[test]
    fn failed_routes_keep_stable_codes_and_fail_overall_verification() {
        let report = runtime().block_on(probe_backend(
            &FakeBackend(Behavior::Failed),
            "sample",
            &probe_ids(),
        ));
        assert!(!report.passed());
        assert_eq!(
            report.search.unwrap().error.as_deref(),
            Some(CatalogError::NetworkDenied.code())
        );
        assert_eq!(
            report.detail.unwrap().error.as_deref(),
            Some(CatalogError::Timeout.code())
        );
        let playback = report.playback.unwrap();
        assert!(!playback.ok);
        assert_eq!(
            playback.error.as_deref(),
            Some(PlaybackError::NetworkDenied.code())
        );
        assert_eq!(
            playback.data.unwrap().failures,
            vec![
                PlaybackError::NetworkDenied.code(),
                PlaybackError::EmptySource.code()
            ]
        );
    }

    #[test]
    fn probe_requires_explicit_bounded_operation_inputs() {
        assert!(validate_probe_options("sample", &ProbeOptions::default()).is_err());
        assert!(
            validate_probe_options(
                "sample",
                &ProbeOptions {
                    video_id: Some("video-1".into()),
                    ..ProbeOptions::default()
                }
            )
            .is_err()
        );
        assert!(
            validate_probe_options(
                "sample",
                &ProbeOptions {
                    series_id: Some("series-1".into()),
                    quality: Some("720P".into()),
                    ..ProbeOptions::default()
                }
            )
            .is_err()
        );
        assert!(
            validate_probe_options(
                "sample",
                &ProbeOptions {
                    query: Some("example".into()),
                    search_pages: 3,
                    ..ProbeOptions::default()
                }
            )
            .is_err()
        );
        assert!(
            validate_probe_options(
                "sample",
                &ProbeOptions {
                    series_id: Some("series-1".into()),
                    search_pages: 2,
                    ..ProbeOptions::default()
                }
            )
            .is_err()
        );
        let valid = validate_probe_options(
            "sample",
            &ProbeOptions {
                query: Some("示例".into()),
                series_id: Some("series-1".into()),
                video_id: Some("video-1".into()),
                quality: Some("720P".into()),
                ..ProbeOptions::default()
            },
        )
        .unwrap();
        assert_eq!(valid.query.unwrap().term(), "示例");
        assert!(valid.playback.is_some());
        assert_eq!(valid.search_pages, 1);
    }

    #[test]
    fn public_probe_path_rejects_undeclared_loopback_before_network_access() {
        let mut manifest: serde_json::Value =
            serde_json::from_str(include_str!("../tests/fixtures/declarative-v2.json")).unwrap();
        manifest["permissions"]["network_domains"] = serde_json::json!(["127.0.0.1"]);
        let raw = serde_json::to_string(&manifest)
            .unwrap()
            .replace("https://api.example.com", "https://127.0.0.1:9");
        let report = probe_manifest_bytes(
            raw.as_bytes(),
            None,
            true,
            &ProbeOptions {
                query: Some("example".into()),
                ..ProbeOptions::default()
            },
        )
        .unwrap();
        assert!(!report.passed());
        assert_eq!(
            report.search.unwrap().error.as_deref(),
            Some(CatalogError::NetworkDenied.code())
        );
    }
}
