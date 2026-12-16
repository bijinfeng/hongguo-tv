//! Validated Provider-neutral query inputs.

use super::CatalogError;
use hongguo_core::catalog::{
    CalendarParams, CategoryParams, FeedParams, NewSeriesParams, RankParams,
};

/// Generic search input shared by all transports.
#[derive(Debug, Clone)]
pub struct SearchQuery {
    term: String,
    offset: u32,
    source: Option<String>,
    cursor: Option<String>,
}

impl SearchQuery {
    /// Validate a first-page search without applying a Provider route policy.
    pub fn new(term: &str, offset: u32, source: Option<&str>) -> Result<Self, CatalogError> {
        Self::with_cursor(term, offset, source, None)
    }

    /// Validate bounded generic search fields; Provider-specific cursor semantics stay outside.
    pub fn with_cursor(
        term: &str,
        offset: u32,
        source: Option<&str>,
        cursor: Option<&str>,
    ) -> Result<Self, CatalogError> {
        let term = term.trim();
        if term.is_empty() || term.chars().count() > 80 || offset > 100_000 {
            return Err(CatalogError::InvalidInput);
        }
        let source = source
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_owned);
        let cursor = cursor.filter(|value| !value.is_empty()).map(str::to_owned);
        if source
            .as_ref()
            .is_some_and(|value| value.len() > 32 || value.chars().any(char::is_control))
            || cursor
                .as_ref()
                .is_some_and(|value| value.len() > 4_096 || value.chars().any(char::is_control))
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            term: term.into(),
            offset,
            source,
            cursor,
        })
    }

    /// Trimmed term.
    pub fn term(&self) -> &str {
        &self.term
    }

    /// Optional route label supplied by the caller.
    pub fn source(&self) -> Option<&str> {
        self.source.as_deref()
    }

    /// Generic caller offset.
    pub fn offset(&self) -> u32 {
        self.offset
    }

    /// Opaque continuation retained for the Provider implementation.
    pub fn cursor(&self) -> Option<&str> {
        self.cursor.as_deref()
    }
}

/// Validated exact actor identity, independent of series and suggestion keys.
#[derive(Debug, Clone)]
pub struct ActorQuery(String);

impl ActorQuery {
    /// Trim and validate a bounded opaque Provider-native identity.
    pub fn new(actor_id: &str) -> Result<Self, CatalogError> {
        let actor_id = actor_id.trim();
        if !super::valid_native_id(actor_id) {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self(actor_id.into()))
    }

    /// Exact requested actor identity.
    pub fn id(&self) -> &str {
        &self.0
    }
}

/// Generic new-release input after transport-level bounds have been applied.
#[derive(Debug, Clone)]
pub struct NewSeriesQuery {
    gender: Option<String>,
    offset: u32,
    session: Option<String>,
}

/// Generic calendar input after transport-level bounds have been applied.
#[derive(Debug, Clone)]
pub struct CalendarQuery {
    date: Option<String>,
    offset: u32,
    subscribe_offset: Option<u32>,
    session: Option<String>,
}

fn opaque(value: &str, limit: usize) -> bool {
    value.len() <= limit && !value.chars().any(char::is_control)
}

impl NewSeriesQuery {
    /// Validate generic bounds; the provider owns its audience vocabulary and request fields.
    pub fn new(input: NewSeriesParams) -> Result<Self, CatalogError> {
        if input.offset > 100_000
            || input
                .gender
                .as_deref()
                .is_some_and(|value| !opaque(value, 32))
            || input
                .session_id
                .as_deref()
                .is_some_and(|value| !opaque(value, 1024))
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            gender: input.gender,
            offset: input.offset,
            session: input.session_id,
        })
    }

    /// Provider-defined audience selector, when supplied.
    #[doc(hidden)]
    pub fn gender(&self) -> Option<&str> {
        self.gender.as_deref()
    }

    /// Original consumed offset.
    pub fn offset(&self) -> u32 {
        self.offset
    }

    /// Opaque continuation session.
    #[doc(hidden)]
    pub fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }
}

impl CalendarQuery {
    /// Validate generic bounds; the provider owns date syntax and filter semantics.
    pub fn new(input: CalendarParams) -> Result<Self, CatalogError> {
        if input.offset > 100_000
            || input.subscribe_offset.is_some_and(|n| n > 100_000)
            || input
                .date
                .as_deref()
                .is_some_and(|value| !opaque(value, 32))
            || input
                .session_id
                .as_deref()
                .is_some_and(|value| !opaque(value, 1024))
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            date: input.date,
            offset: input.offset,
            subscribe_offset: input.subscribe_offset,
            session: input.session_id,
        })
    }

    /// Provider-defined date selector, when supplied.
    #[doc(hidden)]
    pub fn date(&self) -> Option<&str> {
        self.date.as_deref()
    }

    /// Original released offset.
    pub fn offset(&self) -> u32 {
        self.offset
    }

    /// Original upcoming offset.
    pub fn subscribe_offset(&self) -> Option<u32> {
        self.subscribe_offset
    }

    /// Opaque continuation session.
    #[doc(hidden)]
    pub fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }
}

/// Validated anonymous category selection; never accepts an upstream destination or account.
#[derive(Debug, Clone)]
pub struct CategoryQuery {
    params: CategoryParams,
    offset: u32,
}

impl CategoryQuery {
    /// Validate generic bounds before networking; Provider field policy stays in its adapter.
    pub fn new(params: CategoryParams) -> Result<Self, CatalogError> {
        let session = params.session_id.as_deref().unwrap_or_default();
        let shown = params.shown.as_deref().unwrap_or_default();
        if params.offset > 100_000
            || !opaque(session, 1024)
            || params
                .path
                .as_deref()
                .is_some_and(|value| !opaque(value, 256))
            || (!shown.is_empty()
                && (shown.split(',').count() > 128
                    || !shown.split(',').all(super::valid_native_id)))
            || [
                params.genre.as_deref(),
                params.category_dim_theme.as_deref(),
                params.category_dim_role.as_deref(),
                params.category_dim_epoch.as_deref(),
                params.sort.as_deref(),
                params.gender.as_deref(),
                params.online_time.as_deref(),
                params.creation_status.as_deref(),
                params.selectors.as_deref(),
            ]
            .into_iter()
            .flatten()
            .any(|value| !opaque(value, 128))
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            offset: params.offset,
            params,
        })
    }

    /// Raw bounded query fields for the Provider adapter.
    pub fn params(&self) -> &CategoryParams {
        &self.params
    }

    /// Original consumed offset.
    pub fn offset(&self) -> u32 {
        self.offset
    }

    /// Provider-defined selector flag.
    pub fn selectors(&self) -> Option<&str> {
        self.params.selectors.as_deref()
    }
}

/// Generic feed input after transport-level bounds have been applied.
#[derive(Debug, Clone)]
pub struct FeedQuery {
    channel: Option<String>,
    offset: u32,
    cell: Option<String>,
    plan: Option<String>,
    session: Option<String>,
    shown: Option<String>,
}

impl FeedQuery {
    /// Validate generic bounds before any network request.
    pub fn new(params: FeedParams) -> Result<Self, CatalogError> {
        let shown = params.shown.as_deref().unwrap_or_default();
        if params.offset > 100_000
            || params
                .channel
                .as_deref()
                .is_some_and(|value| !opaque(value, 32))
            || params
                .feed_cell
                .as_deref()
                .is_some_and(|value| !opaque(value, 256))
            || params
                .feed_plan
                .as_deref()
                .is_some_and(|value| !opaque(value, 256))
            || params
                .session_id
                .as_deref()
                .is_some_and(|value| !opaque(value, 1024))
            || (!shown.is_empty()
                && (shown.split(',').count() > 128
                    || !shown.split(',').all(super::valid_native_id)))
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            channel: params.channel,
            offset: params.offset,
            cell: params.feed_cell,
            plan: params.feed_plan,
            session: params.session_id,
            shown: params.shown,
        })
    }

    /// Provider-defined channel label, when supplied.
    #[doc(hidden)]
    pub fn channel(&self) -> Option<&str> {
        self.channel.as_deref()
    }

    /// Consumed continuation offset.
    #[doc(hidden)]
    pub fn offset(&self) -> u32 {
        self.offset
    }

    /// Provider-native page token, when supplied.
    #[doc(hidden)]
    pub fn cell(&self) -> Option<&str> {
        self.cell.as_deref()
    }

    /// Provider-native companion token, when supplied.
    #[doc(hidden)]
    pub fn plan(&self) -> Option<&str> {
        self.plan.as_deref()
    }

    /// Opaque continuation session.
    #[doc(hidden)]
    pub fn session(&self) -> Option<&str> {
        self.session.as_deref()
    }

    /// Already-shown native identities.
    #[doc(hidden)]
    pub fn shown(&self) -> Option<&str> {
        self.shown.as_deref()
    }
}

/// Validated stateless official-ranking selection, with no account or destination input.
#[derive(Debug, Clone)]
pub struct RankQuery {
    rank: String,
    rank_sub: String,
    rank_panel: String,
    offset: u32,
    session: String,
    shown: String,
}

impl RankQuery {
    /// Validate all fields before networking; dynamic selector IDs are never rewritten.
    pub fn new(input: RankParams) -> Result<Self, CatalogError> {
        let rank = input.rank.unwrap_or_default();
        let sub = input.rank_sub.unwrap_or_default();
        let panel = input.rank_panel.unwrap_or_default();
        let session = input.session_id.unwrap_or_default();
        let shown = input.shown.unwrap_or_default();
        if input.offset > 100_000
            || [&rank, &sub, &panel].iter().any(|s| !opaque(s, 256))
            || !opaque(&session, 1024)
            || (!shown.is_empty()
                && (shown.split(',').count() > 128
                    || !shown.split(',').all(super::valid_native_id)))
        {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self {
            rank,
            rank_sub: sub,
            rank_panel: panel,
            offset: input.offset,
            session,
            shown,
        })
    }

    /// Top-level ranking selector.
    pub fn rank(&self) -> &str {
        &self.rank
    }

    /// Ranking sub-selector.
    pub fn rank_sub(&self) -> &str {
        &self.rank_sub
    }

    /// Ranking panel selector.
    pub fn rank_panel(&self) -> &str {
        &self.rank_panel
    }

    /// Opaque continuation session.
    pub fn session(&self) -> &str {
        &self.session
    }

    /// Comma-separated already shown identities.
    pub fn shown(&self) -> &str {
        &self.shown
    }

    /// Original consumed offset.
    pub fn offset(&self) -> u32 {
        self.offset
    }
}

/// Validated exact series identity, with no caller-controlled upstream destination.
#[derive(Debug, Clone)]
pub struct SeriesQuery(String);

impl SeriesQuery {
    /// Reject empty, control-containing or oversized opaque identities before networking.
    pub fn new(series_id: &str) -> Result<Self, CatalogError> {
        if !super::valid_native_id(series_id) {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self(series_id.into()))
    }

    /// Exact requested series identity.
    pub fn id(&self) -> &str {
        &self.0
    }
}

/// Validated current suggestion input; no history, page, account or upstream URL is accepted.
#[derive(Debug, Clone)]
pub struct SuggestionQuery(String);

impl SuggestionQuery {
    /// Trim the current term, allow empty, and reject more than 100 characters or controls.
    pub fn new(term: &str) -> Result<Self, CatalogError> {
        let term = term.trim();
        if term.chars().count() > 100 || term.chars().any(char::is_control) {
            return Err(CatalogError::InvalidInput);
        }
        Ok(Self(term.into()))
    }

    /// Trimmed term; an empty term must not issue an upstream request.
    pub fn term(&self) -> &str {
        &self.0
    }
}
