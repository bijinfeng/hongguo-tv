// Read-only service diagnostics that use the same catalog and playback paths as the client.
//
// The diagnostic never persists media, never returns upstream addresses or keys, and does not
// claim that a fetched media range proves decoding or playback success.

use crate::{
    catalog::{CatalogClient, CatalogError, FeedParams, FeedQuery},
    media::MediaStore,
    playback::{PlaybackClient, PlaybackError, PlaybackRequest, PlaybackSource},
};
use serde::Serialize;
use std::{
    path::Path,
    time::{Instant, SystemTime, UNIX_EPOCH},
};

const MEDIA_PROBE_BYTES: u64 = 64 * 1024;
const PLAYBACK_SOURCES: &[PlaybackSource] = &[
    PlaybackSource::VideoTab,
    PlaybackSource::MobileV5,
    PlaybackSource::RegisteredLegacy,
    PlaybackSource::RegisteredLegacyAlternate,
    PlaybackSource::RegisteredSingle,
    PlaybackSource::LegacySingle,
];

/// One bounded diagnostic step.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum StepOutcome {
    /// The step completed and its result passed validation.
    Ok,
    /// The step completed with a partial or degraded result.
    Degraded,
    /// The step failed.
    Failed,
    /// The step was not attempted because a prerequisite failed.
    Skipped,
}

/// A single step result with bounded metadata only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticStep {
    /// Stable step identity used by the status page.
    pub id: &'static str,
    /// Step outcome.
    pub outcome: StepOutcome,
    /// Wall-clock duration of the step.
    pub latency_ms: u64,
    /// Upstream HTTP status when the transport exposed one.
    pub http_status: Option<u16>,
    /// Stable machine error code when the step failed.
    pub error_code: Option<&'static str>,
    /// Bounded human-readable observation; never contains a URL, key or body.
    pub detail: Option<String>,
}

/// Media source metadata and the bounded bytes actually read.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaProbe {
    /// Selected codec reported by the MP4 metadata.
    pub codec: String,
    /// Selected quality label.
    pub quality: String,
    /// Validated total media length.
    pub length: u64,
    /// Bytes read by the bounded range probe.
    pub bytes: u64,
}

/// Complete diagnostic report for one run.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticReport {
    /// Report creation time in Unix milliseconds.
    pub checked_at_ms: u64,
    /// Ordered step results.
    pub steps: Vec<DiagnosticStep>,
    /// Media probe summary when playback preparation and range reading succeeded.
    pub media: Option<MediaProbe>,
}

/// Reusable production clients for the diagnostic.
pub struct DiagnosticClients {
    catalog: CatalogClient,
    playback: PlaybackClient,
    media: MediaStore,
}

impl DiagnosticClients {
    /// Build production clients rooted at the given private app data directory.
    pub fn production(app_state: &Path) -> Result<Self, DiagnosticError> {
        Ok(Self {
            catalog: CatalogClient::new().map_err(|_| DiagnosticError::Configuration)?,
            playback: PlaybackClient::new().map_err(|_| DiagnosticError::Configuration)?,
            media: MediaStore::new(app_state).map_err(|_| DiagnosticError::Configuration)?,
        })
    }
}

/// Initialization failure for the diagnostic clients.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DiagnosticError {
    /// The core clients could not be initialized.
    Configuration,
}

impl std::fmt::Display for DiagnosticError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("diagnostic clients could not be initialized")
    }
}

impl std::error::Error for DiagnosticError {}

/// Run the complete read-only diagnostic against the production clients.
pub async fn run(clients: &DiagnosticClients) -> DiagnosticReport {
    let mut steps = Vec::with_capacity(5);

    let started = Instant::now();
    match clients.catalog.search_discovery().await {
        Ok(_) => steps.push(ok_step(
            "content-site",
            elapsed(started),
            Some("页面解析通过".into()),
        )),
        Err(error) => {
            steps.push(catalog_error("content-site", elapsed(started), error));
            return finish(steps, None);
        }
    }

    let query = match FeedQuery::new(FeedParams::default()) {
        Ok(query) => query,
        Err(error) => {
            steps.push(catalog_error("catalog-feed", 0, error));
            return finish(steps, None);
        }
    };
    let started = Instant::now();
    let feed = match clients.catalog.feed(&query).await {
        Ok(feed) => feed,
        Err(error) => {
            steps.push(catalog_error("catalog-feed", elapsed(started), error));
            return finish(steps, None);
        }
    };
    steps.push(ok_step(
        "catalog-feed",
        elapsed(started),
        Some(format!("{} 条公开内容", feed.items.len())),
    ));
    let Some(series_id) = feed
        .items
        .iter()
        .find(|drama| !drama.series_id.is_empty())
        .map(|drama| drama.series_id.clone())
    else {
        steps.push(skipped("catalog-detail", "no playable series"));
        steps.push(skipped("playback", "no playable series"));
        steps.push(skipped("media", "no playable series"));
        return finish(steps, None);
    };

    let started = Instant::now();
    let drama = match clients.catalog.detail(&series_id, None).await {
        Ok(drama) => drama,
        Err(error) => {
            steps.push(catalog_error("catalog-detail", elapsed(started), error));
            steps.push(skipped("playback", "detail failed"));
            steps.push(skipped("media", "detail failed"));
            return finish(steps, None);
        }
    };
    steps.push(ok_step(
        "catalog-detail",
        elapsed(started),
        Some(format!(
            "{} 集",
            drama.episodes.as_ref().map_or(0, Vec::len)
        )),
    ));
    let Some(video_id) = drama
        .episodes
        .as_ref()
        .and_then(|episodes| {
            episodes
                .iter()
                .find(|episode| !episode.locked && !episode.video_id.is_empty())
        })
        .map(|episode| episode.video_id.clone())
    else {
        steps.push(skipped("playback", "no unlocked episode"));
        steps.push(skipped("media", "no unlocked episode"));
        return finish(steps, None);
    };
    let request = match PlaybackRequest::with_provider(
        hongguo_provider_hongguo::PROVIDER_ID,
        &series_id,
        &video_id,
        "1004",
        "",
        "default",
    ) {
        Ok(request) => request,
        Err(error) => {
            steps.push(DiagnosticStep {
                id: "playback",
                outcome: StepOutcome::Failed,
                latency_ms: 0,
                http_status: None,
                error_code: Some(error.code()),
                detail: Some("上游选集 ID 格式不受播放请求支持".into()),
            });
            steps.push(skipped("media", "invalid playback request"));
            return finish(steps, None);
        }
    };

    let started = Instant::now();
    match resolve_media(clients, &request).await {
        Ok(media) => {
            let latency = elapsed(started);
            steps.push(ok_step(
                "playback",
                latency,
                Some(format!("{}P · {}", media.quality, media.codec)),
            ));
            steps.push(ok_step(
                "media",
                latency,
                Some(format!("{} bytes read · 解码未验证", media.bytes)),
            ));
            finish(steps, Some(media))
        }
        Err(error) => {
            steps.push(playback_error("playback", elapsed(started), error));
            steps.push(skipped("media", "playback preparation failed"));
            finish(steps, None)
        }
    }
}

fn finish(steps: Vec<DiagnosticStep>, media: Option<MediaProbe>) -> DiagnosticReport {
    DiagnosticReport {
        checked_at_ms: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0),
        steps,
        media,
    }
}

async fn resolve_media(
    clients: &DiagnosticClients,
    request: &PlaybackRequest,
) -> Result<MediaProbe, PlaybackError> {
    let mut last = PlaybackError::EmptySource;
    for source in PLAYBACK_SOURCES {
        let model = match clients.playback.candidates(request, *source).await {
            Ok(model) => model,
            Err(error) => {
                if stops_recovery(error) {
                    return Err(error);
                }
                last = error;
                continue;
            }
        };
        let representation = match model.select(request) {
            Ok(representation) => representation,
            Err(error) => {
                last = error;
                continue;
            }
        };
        let prepared = match clients.media.prepare(representation).await {
            Ok(prepared) => prepared,
            Err(error) => {
                if stops_recovery(error) {
                    return Err(error);
                }
                last = error;
                continue;
            }
        };
        let codec = prepared.codec().to_owned();
        let length = prepared.length();
        if length == 0 {
            last = PlaybackError::InvalidMedia;
            continue;
        }
        let end = (MEDIA_PROBE_BYTES - 1).min(length - 1);
        let path = clients.media.publish(prepared)?;
        let token = path.rsplit('/').next().unwrap_or(&path);
        let lease = match clients.media.lease(token) {
            Ok(lease) => lease,
            Err(error) => {
                let _ = clients.media.release(token);
                return Err(error);
            }
        };
        let bytes = match lease.chunk(0, end).await {
            Ok(bytes) => bytes,
            Err(error) => {
                drop(lease);
                let _ = clients.media.release(token);
                return Err(error);
            }
        };
        drop(lease);
        clients
            .media
            .release(token)
            .map_err(|_| PlaybackError::Storage)?;
        return Ok(MediaProbe {
            codec,
            quality: representation.quality(),
            length,
            bytes: bytes.len() as u64,
        });
    }
    Err(last)
}

fn stops_recovery(error: PlaybackError) -> bool {
    matches!(
        error,
        PlaybackError::InvalidInput
            | PlaybackError::UnsupportedContent
            | PlaybackError::AccessDenied
            | PlaybackError::IdentityMismatch
            | PlaybackError::InvalidModel
            | PlaybackError::InvalidMedia
            | PlaybackError::MediaTooLarge
            | PlaybackError::UnsupportedMedia
            | PlaybackError::QualityUnavailable
            | PlaybackError::Configuration
            | PlaybackError::Expired
            | PlaybackError::Capacity
    )
}

fn elapsed(started: Instant) -> u64 {
    started.elapsed().as_millis() as u64
}

fn ok_step(id: &'static str, latency_ms: u64, detail: Option<String>) -> DiagnosticStep {
    DiagnosticStep {
        id,
        outcome: StepOutcome::Ok,
        latency_ms,
        http_status: None,
        error_code: None,
        detail,
    }
}

fn catalog_error(id: &'static str, latency_ms: u64, error: CatalogError) -> DiagnosticStep {
    DiagnosticStep {
        id,
        outcome: StepOutcome::Failed,
        latency_ms,
        http_status: match error {
            CatalogError::UpstreamStatus(status) => Some(status),
            _ => None,
        },
        error_code: Some(error.code()),
        detail: None,
    }
}

fn playback_error(id: &'static str, latency_ms: u64, error: PlaybackError) -> DiagnosticStep {
    DiagnosticStep {
        id,
        outcome: StepOutcome::Failed,
        latency_ms,
        http_status: None,
        error_code: Some(error.code()),
        detail: None,
    }
}

fn skipped(id: &'static str, detail: &'static str) -> DiagnosticStep {
    DiagnosticStep {
        id,
        outcome: StepOutcome::Skipped,
        latency_ms: 0,
        http_status: None,
        error_code: None,
        detail: Some(detail.into()),
    }
}
