use super::{
    CatalogError, Drama, SearchQuery, SearchResult, parse_detail, parse_search, search_route,
    validate_detail,
};
use reqwest::{Client, Url, header};
use std::{net::IpAddr, time::Duration};
use tokio::time::{sleep, timeout};

const WEBSITE: &str = "https://hongguoduanju.com";
const SEARCH_LIMIT: usize = 4 * 1024 * 1024;
const DETAIL_LIMIT: usize = 12 * 1024 * 1024;

/// Anonymous catalog service, reusable across HTTP and native adapters.
#[derive(Clone)]
pub struct CatalogClient {
    http: Client,
    discovery: super::discovery::Discovery,
    public_catalog: crate::playback::PlaybackClient,
    origin: Url,
    attempt_timeout: Duration,
    total_timeout: Duration,
    retry_delay: Duration,
}
impl CatalogClient {
    /// Build a client pinned to the production website. Initialization errors are fatal to readiness.
    pub fn new() -> Result<Self, CatalogError> {
        Self::build(Url::parse(WEBSITE).map_err(|_| CatalogError::Configuration)?)
    }

    /// Explicit fixture-only origin injection; accepts bare HTTP loopback IP origins only.
    /// Never derive this value from an API request or product configuration.
    pub fn for_loopback_tests(origin: &str) -> Result<Self, CatalogError> {
        let url = Url::parse(origin).map_err(|_| CatalogError::Configuration)?;
        let loopback = url
            .host_str()
            .and_then(|host| host.trim_matches(['[', ']']).parse::<IpAddr>().ok())
            .is_some_and(|ip| ip.is_loopback());
        if url.scheme() != "http"
            || !loopback
            || url.port_or_known_default() == Some(0)
            || !url.username().is_empty()
            || url.password().is_some()
            || url.path() != "/"
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(CatalogError::Configuration);
        }
        Self::build(url)
    }

    fn build(origin: Url) -> Result<Self, CatalogError> {
        let http = crate::http::client_builder()
            .http1_only()
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .retry(reqwest::retry::never())
            .user_agent("Mozilla/5.0 (Android TV; HongguoTV)")
            .timeout(Duration::from_secs(5))
            .connect_timeout(Duration::from_secs(5))
            .build()
            .map_err(|_| CatalogError::Configuration)?;
        let discovery =
            super::discovery::Discovery::new((origin.scheme() == "http").then(|| origin.as_str()))?;
        Ok(Self {
            http,
            discovery,
            public_catalog: match origin.scheme() {
                "http" => crate::playback::PlaybackClient::for_loopback_tests(origin.as_str()),
                _ => crate::playback::PlaybackClient::new(),
            }
            .map_err(|_| CatalogError::Configuration)?,
            origin,
            attempt_timeout: Duration::from_secs(5),
            total_timeout: Duration::from_secs(12),
            retry_delay: Duration::from_millis(200),
        })
    }

    /// Read the independent anonymous public search-page snapshot.
    pub async fn search_discovery(&self) -> Result<super::SearchDiscovery, CatalogError> {
        self.discovery.get().await
    }

    /// Read complete public same-IP seasons without account state or media preparation.
    pub async fn series_seasons(
        &self,
        query: &super::SeriesQuery,
    ) -> Result<super::SeriesSeasonsResult, CatalogError> {
        self.public_catalog.public_series_seasons(query).await
    }
    /// Confirm current-season identity before selecting a public playable successor.
    pub async fn next_season(
        &self,
        query: &super::SeriesQuery,
    ) -> Result<super::NextSeasonResult, CatalogError> {
        self.public_catalog.public_next_season(query).await
    }

    /// Read one official anonymous ranking page; dropping the future cancels reads and retries.
    pub async fn rankings(
        &self,
        query: &super::RankQuery,
    ) -> Result<super::RankResult, CatalogError> {
        self.public_catalog.public_rankings(query).await
    }

    /// Read a real anonymous channel page; dropping the future cancels reads and retries.
    pub async fn feed(&self, query: &super::FeedQuery) -> Result<super::FeedResult, CatalogError> {
        self.public_catalog.public_feed(query).await
    }

    /// Read one anonymous new-release page without account state.
    pub async fn new_series(
        &self,
        query: &super::NewSeriesQuery,
    ) -> Result<super::NewSeriesResult, CatalogError> {
        self.public_catalog.public_new_series(query).await
    }

    /// Read a full calendar page with independent released/upcoming cursors.
    pub async fn calendar(
        &self,
        query: &super::CalendarQuery,
    ) -> Result<super::CalendarResult, CatalogError> {
        self.public_catalog.public_calendar(query).await
    }

    /// Read one anonymous category page. Dropping this future stops reads and retries.
    pub async fn category(
        &self,
        query: &super::CategoryQuery,
    ) -> Result<super::CategoryResult, CatalogError> {
        self.public_catalog.public_category(query).await
    }

    /// Anonymous current-term suggestions. Dropping the future cancels reads and retries.
    pub async fn suggestions(
        &self,
        query: &super::SuggestionQuery,
    ) -> Result<super::SearchSuggestions, CatalogError> {
        if query.term().is_empty() {
            return Ok(super::SearchSuggestions::default());
        }
        let mut url = self
            .origin
            .join("/incent_resource/suggestion")
            .map_err(|_| CatalogError::Configuration)?;
        url.query_pairs_mut()
            .append_pair("app_id", "8662")
            .append_pair("query", query.term())
            .append_pair("count", "10");
        let body = self
            .fetch(url, "application/json", super::suggestions::BODY_LIMIT)
            .await?;
        super::parse_suggestions(&body)
    }

    /// Read the exact anonymous actor page; dropping the future cancels pending reads and retries.
    pub async fn actor_works(
        &self,
        query: &super::ActorQuery,
    ) -> Result<super::ActorWorksResult, CatalogError> {
        if !super::valid_id(query.id()) {
            return Err(CatalogError::InvalidInput);
        }
        let url = self
            .origin
            .join(&format!("/character/{}", query.id()))
            .map_err(|_| CatalogError::Configuration)?;
        let body = self
            .fetch(url, "text/html", super::actor_works::BODY_LIMIT)
            .await?;
        super::parse_actor_works(&body, query)
    }

    /// Query one validated search page. App is the default; website stays explicit diagnostics.
    pub async fn search(&self, query: &SearchQuery) -> Result<SearchResult, CatalogError> {
        let route = search_route(query)?;
        if matches!(route, super::SearchRoute::App { .. }) {
            return self.public_catalog.public_app_search(query).await;
        }
        let super::SearchRoute::Web { page } = route else {
            unreachable!("non-App search route is Web");
        };
        let mut url = self
            .origin
            .join("/api/search/result")
            .map_err(|_| CatalogError::Configuration)?;
        url.query_pairs_mut().append_pair("query", query.term());
        if page > 1 {
            url.query_pairs_mut().append_pair("page", &page.to_string());
        }
        let body = self.fetch(url, "application/json", SEARCH_LIMIT).await?;
        parse_search(&body, page)
    }

    /// Read ordinary drama detail; unsupported families and invalid IDs fail before networking.
    /// A website preview is completed from the anonymous App directory before it is returned.
    pub async fn detail(
        &self,
        series_id: &str,
        content_type: Option<&str>,
    ) -> Result<Drama, CatalogError> {
        let web = match self.detail_body(series_id, content_type).await {
            Ok(body) => match parse_detail(&body, series_id) {
                Ok(drama) => Some(drama),
                Err(CatalogError::InvalidData)
                    if super::parse::mismatched_detail_identity(&body, series_id) =>
                {
                    return Err(CatalogError::InvalidData);
                }
                Err(_) => None,
            },
            Err(error) if fallback_eligible(&error) => None,
            Err(error) => return Err(error),
        };
        let Some(web) = web else {
            return super::directory::fetch(series_id, self.fixture_origin()).await;
        };
        if super::directory::complete(&web) {
            return Ok(web);
        }
        let app = super::directory::fetch(series_id, self.fixture_origin()).await?;
        Ok(super::directory::merge(web, app))
    }

    /// Read full anonymous detail, cast and recommendations through the same bounded transport.
    /// Only the episode directory may come from the App read; website metadata stays primary.
    pub async fn series_detail(
        &self,
        series_id: &str,
        content_type: Option<&str>,
    ) -> Result<super::SeriesDetail, CatalogError> {
        let web = match self.detail_body(series_id, content_type).await {
            Ok(body) => match super::parse_series_detail(&body, series_id) {
                Ok(detail) => Some(detail),
                Err(CatalogError::InvalidData)
                    if super::parse::mismatched_detail_identity(&body, series_id) =>
                {
                    return Err(CatalogError::InvalidData);
                }
                Err(_) => None,
            },
            Err(error) if fallback_eligible(&error) => None,
            Err(error) => return Err(error),
        };
        let Some(mut detail) = web else {
            let drama = super::directory::fetch(series_id, self.fixture_origin()).await?;
            return Ok(super::SeriesDetail {
                drama,
                ..Default::default()
            });
        };
        if super::directory::complete(&detail.drama) {
            return Ok(detail);
        }
        let app = super::directory::fetch(series_id, self.fixture_origin()).await?;
        detail.drama = super::directory::merge(detail.drama, app);
        Ok(detail)
    }

    /// Only loopback fixtures may share the website origin with the App directory read.
    fn fixture_origin(&self) -> Option<&str> {
        (self.origin.scheme() == "http").then(|| self.origin.as_str())
    }

    async fn detail_body(
        &self,
        series_id: &str,
        content_type: Option<&str>,
    ) -> Result<Vec<u8>, CatalogError> {
        validate_detail(series_id, content_type)?;
        let mut url = self
            .origin
            .join("/detail")
            .map_err(|_| CatalogError::Configuration)?;
        url.query_pairs_mut().append_pair("series_id", series_id);
        self.fetch(url, "text/html", DETAIL_LIMIT).await
    }

    async fn fetch(&self, url: Url, accept: &str, limit: usize) -> Result<Vec<u8>, CatalogError> {
        timeout(self.total_timeout, async {
            for attempt in 0..2 {
                let result = timeout(self.attempt_timeout, self.read(&url, accept, limit))
                    .await
                    .unwrap_or(Err(CatalogError::Timeout));
                let retry = matches!(
                    result,
                    Err(CatalogError::Timeout
                        | CatalogError::Transport
                        | CatalogError::UpstreamStatus(500..=599))
                );
                if attempt == 1 || !retry {
                    return result;
                }
                sleep(self.retry_delay).await;
            }
            unreachable!("bounded attempt loop returns on its final iteration")
        })
        .await
        .unwrap_or(Err(CatalogError::Timeout))
    }

    async fn read(&self, url: &Url, accept: &str, limit: usize) -> Result<Vec<u8>, CatalogError> {
        let mut response = self
            .http
            .get(url.clone())
            .header(header::ACCEPT, accept)
            .header(header::REFERER, self.origin.as_str())
            .send()
            .await
            .map_err(network_error)?;
        let status = response.status();
        if response
            .content_length()
            .is_some_and(|size| size > limit as u64)
        {
            return Err(CatalogError::TooLarge);
        }
        let html = response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| v.to_ascii_lowercase().contains("text/html"));
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            if chunk.len() > limit - body.len() {
                return Err(CatalogError::TooLarge);
            }
            body.extend_from_slice(&chunk);
        }
        if status.as_u16() == 403
            && serde_json::from_slice::<serde_json::Value>(&body)
                .is_ok_and(|data| data["code"] == "search_verification_required")
        {
            return Err(CatalogError::VerificationRequired);
        }
        if status.as_u16() != 200 {
            return Err(CatalogError::UpstreamStatus(status.as_u16()));
        }
        if accept == "application/json" && html {
            return Err(CatalogError::InvalidData);
        }
        Ok(body)
    }
}
/// Website failures may fall back to the App directory; invalid input and configuration may not.
fn fallback_eligible(error: &CatalogError) -> bool {
    matches!(
        error,
        CatalogError::Timeout
            | CatalogError::Transport
            | CatalogError::TooLarge
            | CatalogError::InvalidData
            | CatalogError::VerificationRequired
            | CatalogError::UpstreamStatus(_)
    )
}
fn network_error(error: reqwest::Error) -> CatalogError {
    if error.is_timeout() {
        CatalogError::Timeout
    } else {
        CatalogError::Transport
    }
}

#[cfg(test)]
mod tests;
