//! Deterministic fixtures for the read-only diagnostic report.

use super::*;
use crate::catalog::{Drama, Episode, FeedDiagnostics, FeedResult};
use crate::playback::PlaybackError;

struct Fixture {
    discovery: Result<(), CatalogError>,
    feed: Result<FeedResult, CatalogError>,
    detail: Result<Drama, CatalogError>,
    media: Result<MediaProbe, PlaybackError>,
}

impl DiagnosticSource for Fixture {
    async fn discovery(&self) -> Result<(), CatalogError> {
        self.discovery
    }

    async fn feed(&self) -> Result<FeedResult, CatalogError> {
        self.feed.clone()
    }

    async fn detail(&self, _series_id: &str) -> Result<Drama, CatalogError> {
        self.detail.clone()
    }

    async fn probe_media(
        &self,
        _series_id: &str,
        _video_id: &str,
    ) -> Result<MediaProbe, PlaybackError> {
        self.media.clone()
    }
}

fn feed_with(items: Vec<Drama>) -> FeedResult {
    FeedResult {
        channel: String::new(),
        items,
        has_more: false,
        next_offset: 0,
        session_id: String::new(),
        feed_cell: String::new(),
        feed_plan: String::new(),
        diagnostics: FeedDiagnostics::default(),
    }
}

fn drama(series_id: &str, episodes: Option<Vec<Episode>>) -> Drama {
    Drama {
        provider_id: "hongguo".into(),
        series_id: series_id.into(),
        title: "测试剧集".into(),
        cover: "https://secret.example/media?key=SECRET-KEY&device_id=SECRET-DEVICE".into(),
        intro: String::new(),
        episodes,
        ..Drama::default()
    }
}

fn unlocked_episode(video_id: &str) -> Episode {
    Episode {
        index: 1,
        provider_id: "hongguo".into(),
        video_id: video_id.into(),
        title: None,
        locked: false,
    }
}

fn ok_fixture() -> Fixture {
    Fixture {
        discovery: Ok(()),
        feed: Ok(feed_with(vec![drama("123", None)])),
        detail: Ok(drama("123", Some(vec![unlocked_episode("456")]))),
        media: Ok(MediaProbe {
            codec: "h264".into(),
            quality: "720P".into(),
            length: 4096,
            bytes: 64,
        }),
    }
}

fn step<'a>(report: &'a DiagnosticReport, id: &str) -> &'a DiagnosticStep {
    report
        .steps
        .iter()
        .find(|step| step.id == id)
        .expect("diagnostic step")
}

#[tokio::test]
async fn fixture_success_reports_all_steps_without_media_or_secret_leaks() {
    let report = run_source(&ok_fixture()).await;
    assert_eq!(
        report.steps.iter().map(|step| step.id).collect::<Vec<_>>(),
        [
            "content-site",
            "catalog-feed",
            "catalog-detail",
            "playback",
            "media"
        ]
    );
    assert!(
        report
            .steps
            .iter()
            .all(|step| step.outcome == StepOutcome::Ok)
    );
    assert_eq!(
        step(&report, "catalog-feed").detail.as_deref(),
        Some("1 条公开内容")
    );
    assert_eq!(
        step(&report, "catalog-detail").detail.as_deref(),
        Some("1 集")
    );
    assert_eq!(
        step(&report, "playback").detail.as_deref(),
        Some("720P · h264")
    );
    assert_eq!(
        step(&report, "media").detail.as_deref(),
        Some("64 bytes read · 解码未验证")
    );
    assert_eq!(
        report.media,
        Some(MediaProbe {
            codec: "h264".into(),
            quality: "720P".into(),
            length: 4096,
            bytes: 64,
        })
    );
    let serialized = serde_json::to_string(&report).expect("report JSON");
    for secret in [
        "secret.example",
        "SECRET-KEY",
        "SECRET-DEVICE",
        "device_id",
        "http://",
        "https://",
    ] {
        assert!(!serialized.contains(secret), "report leaked {secret}");
    }
}

#[tokio::test]
async fn fixture_catalog_status_and_timeout_errors_are_sanitized() {
    for status in [404_u16, 500] {
        let report = run_source(&Fixture {
            discovery: Err(CatalogError::UpstreamStatus(status)),
            ..ok_fixture()
        })
        .await;
        assert_eq!(report.steps.len(), 1);
        let step = &report.steps[0];
        assert_eq!(step.outcome, StepOutcome::Failed);
        assert_eq!(step.http_status, Some(status));
        assert_eq!(step.error_code, Some("UPSTREAM_HTTP_ERROR"));
        assert!(report.media.is_none());
    }
    let feed_error = run_source(&Fixture {
        feed: Err(CatalogError::UpstreamStatus(500)),
        ..ok_fixture()
    })
    .await;
    assert_eq!(step(&feed_error, "content-site").outcome, StepOutcome::Ok);
    assert_eq!(
        step(&feed_error, "catalog-feed").error_code,
        Some("UPSTREAM_HTTP_ERROR")
    );
    assert_eq!(step(&feed_error, "catalog-feed").http_status, Some(500));

    let feed_timeout = run_source(&Fixture {
        feed: Err(CatalogError::Timeout),
        ..ok_fixture()
    })
    .await;
    assert_eq!(
        step(&feed_timeout, "catalog-feed").error_code,
        Some("UPSTREAM_TIMEOUT")
    );

    let detail_timeout = run_source(&Fixture {
        detail: Err(CatalogError::Timeout),
        ..ok_fixture()
    })
    .await;
    assert_eq!(
        step(&detail_timeout, "catalog-detail").error_code,
        Some("UPSTREAM_TIMEOUT")
    );
    assert_eq!(
        step(&detail_timeout, "playback").outcome,
        StepOutcome::Skipped
    );
    assert_eq!(step(&detail_timeout, "media").outcome, StepOutcome::Skipped);

    for status in [404_u16, 500] {
        let detail_status = run_source(&Fixture {
            detail: Err(CatalogError::UpstreamStatus(status)),
            ..ok_fixture()
        })
        .await;
        assert_eq!(
            step(&detail_status, "catalog-detail").http_status,
            Some(status)
        );
        assert_eq!(
            step(&detail_status, "playback").outcome,
            StepOutcome::Skipped
        );
    }
    let detail_type = run_source(&Fixture {
        detail: Err(CatalogError::UnsupportedContent),
        ..ok_fixture()
    })
    .await;
    assert_eq!(
        step(&detail_type, "catalog-detail").error_code,
        Some("UNSUPPORTED_CONTENT_TYPE")
    );
}

#[tokio::test]
async fn fixture_empty_content_and_locked_episodes_skip_later_steps() {
    let empty_feed = run_source(&Fixture {
        feed: Ok(feed_with(Vec::new())),
        ..ok_fixture()
    })
    .await;
    assert_eq!(step(&empty_feed, "catalog-feed").outcome, StepOutcome::Ok);
    assert_eq!(
        step(&empty_feed, "catalog-detail").outcome,
        StepOutcome::Skipped
    );
    assert_eq!(step(&empty_feed, "playback").outcome, StepOutcome::Skipped);
    assert_eq!(step(&empty_feed, "media").outcome, StepOutcome::Skipped);
    assert!(empty_feed.media.is_none());

    let locked = Episode {
        locked: true,
        ..unlocked_episode("456")
    };
    let locked_detail = run_source(&Fixture {
        detail: Ok(drama("123", Some(vec![locked]))),
        ..ok_fixture()
    })
    .await;
    assert_eq!(
        step(&locked_detail, "catalog-detail").outcome,
        StepOutcome::Ok
    );
    assert_eq!(
        step(&locked_detail, "playback").detail.as_deref(),
        Some("no unlocked episode")
    );
    assert_eq!(step(&locked_detail, "media").outcome, StepOutcome::Skipped);
    assert!(locked_detail.media.is_none());
}

#[tokio::test]
async fn fixture_playback_and_range_failures_are_classified_without_media() {
    for error in [
        PlaybackError::Timeout,
        PlaybackError::EmptySource,
        PlaybackError::UnsupportedMedia,
        PlaybackError::InvalidMedia,
        PlaybackError::Transport,
    ] {
        let report = run_source(&Fixture {
            media: Err(error),
            ..ok_fixture()
        })
        .await;
        let playback = step(&report, "playback");
        assert_eq!(playback.outcome, StepOutcome::Failed);
        assert_eq!(playback.error_code, Some(error.code()));
        assert_eq!(step(&report, "media").outcome, StepOutcome::Skipped);
        assert!(report.media.is_none());
        let serialized = serde_json::to_string(&report).expect("report JSON");
        assert!(!serialized.contains("secret.example"));
        assert!(!serialized.contains("SECRET-KEY"));
        assert!(!serialized.contains("SECRET-DEVICE"));
    }
}
