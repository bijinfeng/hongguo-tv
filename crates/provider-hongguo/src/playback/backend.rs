use super::{PlaybackClient, PlaybackError, PlaybackRequest, PlaybackSource};
use futures_util::stream;
use hongguo_core::playback::MediaKind;
use hongguo_provider_runtime::playback::{
    PlaybackBackend, PlaybackCandidate, PlaybackCandidateStream,
};
use std::time::Duration;
use tokio::time::{Instant, timeout};

const MODEL_BUDGET: Duration = Duration::from_secs(30);
const FAMILIES: &[(u64, &[PlaybackSource])] = &[
    (8, &[PlaybackSource::VideoTab]),
    (
        14,
        &[
            PlaybackSource::MobileV5,
            PlaybackSource::RegisteredLegacy,
            PlaybackSource::RegisteredLegacyAlternate,
            PlaybackSource::RegisteredLegacy,
            PlaybackSource::RegisteredLegacyAlternate,
        ],
    ),
    (
        8,
        &[
            PlaybackSource::RegisteredSingle,
            PlaybackSource::LegacySingle,
            PlaybackSource::LegacySingle,
        ],
    ),
];

/// Host-wrapped hongguo resolver that keeps the existing source order and family budgets.
#[derive(Clone)]
pub struct HongguoPlaybackBackend {
    client: PlaybackClient,
}

impl HongguoPlaybackBackend {
    /// Wrap the anonymous playback client without exposing its endpoints or model details.
    pub fn new(client: PlaybackClient) -> Self {
        Self { client }
    }
}

impl PlaybackBackend for HongguoPlaybackBackend {
    fn resolve<'a>(&'a self, request: &'a PlaybackRequest) -> PlaybackCandidateStream<'a> {
        let client = self.client.clone();
        let request = request.clone();
        let stream = stream::unfold(
            (client, request, Schedule::default()),
            |(client, request, mut schedule)| async move {
                let attempt = schedule.next()?;
                let started = Instant::now();
                let result = timeout(
                    attempt.remaining,
                    client.candidates(&request, attempt.source),
                )
                .await
                .unwrap_or(Err(PlaybackError::Timeout));
                schedule.record(attempt.family, started.elapsed());
                let candidate = result.and_then(|model| {
                    let qualities = model.qualities();
                    let representation = model.select(&request)?.clone();
                    Ok(PlaybackCandidate::new(
                        request.provider_id().into(),
                        request.series_id().into(),
                        request.vid().into(),
                        format!("{}.app", crate::PROVIDER_ID),
                        MediaKind::Mp4,
                        representation,
                        qualities,
                    ))
                });
                Some((candidate, (client, request, schedule)))
            },
        );
        Box::pin(stream)
    }
}

struct Attempt {
    family: usize,
    source: PlaybackSource,
    remaining: Duration,
}

#[derive(Default)]
struct Schedule {
    family: usize,
    source: usize,
    spent: Duration,
    family_spent: Duration,
}

impl Schedule {
    fn next(&mut self) -> Option<Attempt> {
        loop {
            let (limit, sources) = FAMILIES.get(self.family)?;
            let limit = Duration::from_secs(*limit);
            if self.source >= sources.len() || self.family_spent >= limit {
                self.family += 1;
                self.source = 0;
                self.family_spent = Duration::ZERO;
                continue;
            }
            let remaining = MODEL_BUDGET
                .saturating_sub(self.spent)
                .min(limit.saturating_sub(self.family_spent));
            if remaining.is_zero() {
                self.family += 1;
                self.source = 0;
                self.family_spent = Duration::ZERO;
                continue;
            }
            let source = sources[self.source];
            self.source += 1;
            return Some(Attempt {
                family: self.family,
                source,
                remaining,
            });
        }
    }

    fn record(&mut self, family: usize, elapsed: Duration) {
        self.spent = self.spent.saturating_add(elapsed);
        if family == self.family {
            self.family_spent = self.family_spent.saturating_add(elapsed);
        }
    }
}
