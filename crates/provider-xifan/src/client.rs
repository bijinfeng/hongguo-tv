//! Bounded anonymous client and parsers for the public Xifan catalog API.

use hongguo_core::catalog::{Drama, Episode, SeriesDetail, SeriesStatus};
use hongguo_provider_runtime::catalog::{CatalogError, ProviderSearchPage};
use hongguo_provider_runtime::playback::PlaybackError;
use reqwest::{Client, Url, header};
use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    net::IpAddr,
    time::Duration,
};

use crate::{PROVIDER_ID, ROUTE_ID};

const API_ORIGIN: &str = "https://xifan-api-cn.youlishipin.com";
const SEARCH_LIMIT: usize = 8 * 1024 * 1024;
const DETAIL_LIMIT: usize = 12 * 1024 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_PAGE: u32 = 100_000;
const MAX_SOURCE_CHARS: usize = 64;
const MAX_DRAMA_ID_CHARS: usize = 100;
const MAX_EPISODE_ID_CHARS: usize = 64;
const RELAY_HOST: &str = "dj.youlishipin.com";
const CDN_SUFFIX: &str = ".heytapdownload.com";

/// Media domains approved for the host's allowlisted media transport.
pub(crate) const MEDIA_DOMAINS: [&str; 2] = [RELAY_HOST, "*.heytapdownload.com"];

/// Sanitized detail failure that keeps identity mismatches distinguishable for playback.
pub(crate) enum DetailError {
    Catalog(CatalogError),
    IdentityMismatch,
}

impl From<CatalogError> for DetailError {
    fn from(error: CatalogError) -> Self {
        Self::Catalog(error)
    }
}

impl DetailError {
    pub(crate) fn into_catalog(self) -> CatalogError {
        match self {
            Self::Catalog(error) => error,
            Self::IdentityMismatch => CatalogError::InvalidData,
        }
    }

    pub(crate) fn into_playback(self) -> PlaybackError {
        match self {
            Self::Catalog(error) => playback_error(error),
            Self::IdentityMismatch => PlaybackError::IdentityMismatch,
        }
    }
}

/// Parsed detail plus host-private media fields returned by the same upstream read.
pub(crate) struct XifanDetail {
    pub(crate) series: SeriesDetail,
    pub(crate) media: HashMap<String, MediaInfo>,
}

pub(crate) struct MediaInfo {
    pub(crate) url: String,
    pub(crate) height: u32,
}

/// Anonymous client pinned to the production Xifan API origin.
#[derive(Clone)]
pub struct XifanClient {
    http: Client,
    origin: Url,
    loopback: bool,
}

impl XifanClient {
    /// Build the production client. Initialization errors are fatal to readiness.
    pub fn new() -> Result<Self, CatalogError> {
        Self::build(
            Url::parse(API_ORIGIN).map_err(|_| CatalogError::Configuration)?,
            false,
        )
    }

    /// Explicit fixture-only origin injection; accepts bare HTTP loopback IP origins only.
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
        Self::build(url, true)
    }

    fn build(origin: Url, loopback: bool) -> Result<Self, CatalogError> {
        let http = hongguo_network::client_builder()
            .http1_only()
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .retry(reqwest::retry::never())
            .user_agent("Mozilla/5.0")
            .timeout(REQUEST_TIMEOUT)
            .connect_timeout(Duration::from_secs(5))
            .build()
            .map_err(|_| CatalogError::Configuration)?;
        Ok(Self {
            http,
            origin,
            loopback,
        })
    }

    pub(crate) fn is_loopback(&self) -> bool {
        self.loopback
    }

    pub(crate) async fn search_page(
        &self,
        term: &str,
        cursor: Option<&str>,
    ) -> Result<ProviderSearchPage, CatalogError> {
        let term = validate_term(term)?;
        let page = parse_page(cursor)?;
        let mut url = self
            .origin
            .join("/xifan/search/getSearchList")
            .map_err(|_| CatalogError::Configuration)?;
        url.query_pairs_mut()
            .append_pair("keyword", term)
            .append_pair("pageIndex", &page.to_string())
            .append_pair("version", "2001001")
            .append_pair("androidVersionCode", "28");
        let body = self.fetch_json(url, SEARCH_LIMIT).await?;
        parse_search(&body, page)
    }

    pub(crate) async fn detail(&self, series_id: &str) -> Result<XifanDetail, DetailError> {
        let (source, drama_id) = parse_series_id(series_id).ok_or(CatalogError::InvalidInput)?;
        let mut url = self
            .origin
            .join("/xifan/drama/getDuanjuInfo")
            .map_err(|_| CatalogError::Configuration)?;
        url.query_pairs_mut()
            .append_pair("source", source)
            .append_pair("duanjuId", drama_id)
            .append_pair("version", "2001001")
            .append_pair("androidVersionCode", "28");
        let body = self.fetch_json(url, DETAIL_LIMIT).await?;
        parse_detail(&body, series_id, source, drama_id)
    }

    async fn fetch_json(&self, url: Url, limit: usize) -> Result<Vec<u8>, CatalogError> {
        let mut response = self
            .http
            .get(url)
            .header(header::ACCEPT, "application/json")
            .send()
            .await
            .map_err(network_error)?;
        if response.status().as_u16() != 200 {
            return Err(CatalogError::UpstreamStatus(response.status().as_u16()));
        }
        if response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.to_ascii_lowercase().contains("text/html"))
        {
            return Err(CatalogError::InvalidData);
        }
        if response
            .content_length()
            .is_some_and(|size| size > limit as u64)
        {
            return Err(CatalogError::TooLarge);
        }
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            if chunk.len() > limit - body.len() {
                return Err(CatalogError::TooLarge);
            }
            body.extend_from_slice(&chunk);
        }
        Ok(body)
    }
}

/// Convert a query-level failure into a stop-aware playback error.
pub(crate) fn playback_error(error: CatalogError) -> PlaybackError {
    match error {
        CatalogError::InvalidInput => PlaybackError::InvalidInput,
        CatalogError::UnsupportedContent => PlaybackError::UnsupportedContent,
        CatalogError::UnsupportedSource => PlaybackError::UnsupportedProvider,
        CatalogError::InvalidData => PlaybackError::InvalidModel,
        CatalogError::NetworkDenied => PlaybackError::NetworkDenied,
        CatalogError::TooLarge => PlaybackError::InvalidModel,
        CatalogError::Timeout => PlaybackError::Timeout,
        CatalogError::Transport => PlaybackError::Transport,
        CatalogError::VerificationRequired => PlaybackError::AccessDenied,
        CatalogError::UpstreamStatus(401 | 403) => PlaybackError::AccessDenied,
        CatalogError::UpstreamStatus(_) => PlaybackError::Transport,
        CatalogError::Configuration => PlaybackError::Configuration,
    }
}

fn validate_term(term: &str) -> Result<&str, CatalogError> {
    let term = term.trim();
    if term.is_empty() || term.chars().count() > 80 || term.chars().any(char::is_control) {
        return Err(CatalogError::InvalidInput);
    }
    Ok(term)
}

fn parse_page(cursor: Option<&str>) -> Result<u32, CatalogError> {
    match cursor.filter(|value| !value.is_empty()) {
        None => Ok(1),
        Some(value) => {
            let page = value
                .parse::<u32>()
                .map_err(|_| CatalogError::InvalidInput)?;
            if !(2..=MAX_PAGE).contains(&page) {
                return Err(CatalogError::InvalidInput);
            }
            Ok(page)
        }
    }
}

fn valid_part(value: &str, max: usize) -> bool {
    !value.is_empty()
        && value.len() <= max
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.'))
}

/// Parse a Provider-native series identity `xifan:<source>:<duanjuId>`.
pub(crate) fn parse_series_id(value: &str) -> Option<(&str, &str)> {
    let rest = value.strip_prefix("xifan:")?;
    let (source, drama_id) = rest.split_once(':')?;
    if drama_id.contains(':')
        || !valid_part(source, MAX_SOURCE_CHARS)
        || !valid_part(drama_id, MAX_DRAMA_ID_CHARS)
    {
        return None;
    }
    Some((source, drama_id))
}

/// Parse an episode identity belonging to the exact series identity.
pub(crate) fn parse_episode_id<'a>(series_id: &str, vid: &'a str) -> Option<&'a str> {
    let rest = vid.strip_prefix(series_id)?;
    let episode_id = rest.strip_prefix(':')?;
    valid_part(episode_id, MAX_EPISODE_ID_CHARS).then_some(episode_id)
}

fn parse_search(body: &[u8], page: u32) -> Result<ProviderSearchPage, CatalogError> {
    let root: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    if ret_code(&root["ret"]) != Some(0) {
        return Err(CatalogError::InvalidData);
    }
    let result = root
        .get("result")
        .and_then(Value::as_object)
        .ok_or(CatalogError::InvalidData)?;
    let more = result
        .get("hasMore")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let elements = match result.get("elements") {
        None | Some(Value::Null) => &[][..],
        Some(Value::Array(elements)) => elements.as_slice(),
        Some(_) => return Err(CatalogError::InvalidData),
    };
    if elements.len() > 64 {
        return Err(CatalogError::InvalidData);
    }
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    for element in elements {
        let contents = element
            .get("contents")
            .and_then(Value::as_array)
            .ok_or(CatalogError::InvalidData)?;
        if contents.len() > 64 {
            return Err(CatalogError::InvalidData);
        }
        for content in contents {
            let Some(row) = content.get("duanjuVo").and_then(Value::as_object) else {
                continue;
            };
            let Some(drama) = parse_summary(row) else {
                continue;
            };
            if seen.insert(drama.series_id.clone()) {
                if items.len() >= 2_048 {
                    return Err(CatalogError::InvalidData);
                }
                items.push(drama);
            }
        }
    }
    let has_more = more && !items.is_empty() && page < MAX_PAGE;
    Ok(ProviderSearchPage {
        items,
        has_more,
        route_id: ROUTE_ID.into(),
        next_cursor: has_more.then(|| (page + 1).to_string()),
    })
}

fn parse_detail(
    body: &[u8],
    series_id: &str,
    source: &str,
    drama_id: &str,
) -> Result<XifanDetail, DetailError> {
    let root: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    if ret_code(&root["ret"]) != Some(0) {
        return Err(CatalogError::InvalidData.into());
    }
    let result = root
        .get("result")
        .and_then(Value::as_object)
        .ok_or(CatalogError::InvalidData)?;
    let fetched_source = identifier(result.get("source")).ok_or(CatalogError::InvalidData)?;
    if fetched_source != source {
        return Err(DetailError::IdentityMismatch);
    }
    let fetched_id = identifier(result.get("duanjuId")).ok_or(CatalogError::InvalidData)?;
    if fetched_id != drama_id {
        return Err(DetailError::IdentityMismatch);
    }
    let title = plain_value(result.get("title"), 200);
    if title.is_empty() {
        return Err(CatalogError::InvalidData.into());
    }
    let rows = result
        .get("episodeList")
        .and_then(Value::as_array)
        .ok_or(CatalogError::InvalidData)?;
    if rows.len() > 4_096 {
        return Err(CatalogError::InvalidData.into());
    }
    let mut seen = HashSet::new();
    let mut episodes = Vec::new();
    for (position, row) in rows.iter().enumerate() {
        let Some(item) = row.as_object() else {
            continue;
        };
        let Some(episode_id) = identifier(item.get("episodeId")) else {
            continue;
        };
        if !valid_part(&episode_id, MAX_EPISODE_ID_CHARS) || !seen.insert(episode_id.clone()) {
            continue;
        }
        let order = u32_value(item.get("index"))
            .filter(|value| *value > 0)
            .unwrap_or(position as u32 + 1);
        let unlocked = item.get("unlock").and_then(Value::as_bool) == Some(true);
        let play_url = if unlocked {
            item.get("playUrl")
                .and_then(Value::as_str)
                .and_then(safe_media_url)
                .map(|url| url.to_string())
        } else {
            None
        };
        let height = u32_value(item.get("videoHeight"))
            .filter(|height| (1..=10_000).contains(height))
            .unwrap_or(0);
        let episode_title = plain_value(item.get("title"), 100);
        episodes.push(RawEpisode {
            episode_id,
            order,
            title: (!episode_title.is_empty()).then_some(episode_title),
            locked: !unlocked,
            play_url,
            height,
        });
    }
    if episodes.is_empty() {
        return Err(CatalogError::InvalidData.into());
    }
    episodes.sort_by_key(|episode| episode.order);
    let mut media = HashMap::new();
    let mut mapped = Vec::with_capacity(episodes.len());
    for (position, episode) in episodes.into_iter().enumerate() {
        let index = u32::try_from(position + 1).map_err(|_| CatalogError::InvalidData)?;
        let video_id = format!("{series_id}:{}", episode.episode_id);
        if !hongguo_provider_runtime::providers::valid_native_id(&video_id) {
            return Err(CatalogError::InvalidData.into());
        }
        if let Some(url) = episode.play_url {
            media.insert(
                video_id.clone(),
                MediaInfo {
                    url,
                    height: episode.height,
                },
            );
        }
        mapped.push(Episode {
            index,
            provider_id: PROVIDER_ID.into(),
            video_id,
            title: episode.title,
            locked: episode.locked,
        });
    }
    let tags = category_tags(result.get("categories"));
    let episode_count = u32_value(result.get("total"))
        .filter(|count| (1..=100_000).contains(count))
        .or_else(|| u32::try_from(mapped.len()).ok());
    let drama = Drama {
        provider_id: PROVIDER_ID.into(),
        series_id: series_id.into(),
        title,
        cover: cover_value(result.get("coverImageUrl")),
        cover_fallback: None,
        intro: plain_value(result.get("desc"), 4_000),
        episode_count,
        series_status: series_status(result.get("updateStatus")),
        content_type: None,
        episodes: Some(mapped),
        tags,
    };
    Ok(XifanDetail {
        series: SeriesDetail {
            drama,
            actors: Vec::new(),
            related: Vec::new(),
        },
        media,
    })
}

struct RawEpisode {
    episode_id: String,
    order: u32,
    title: Option<String>,
    locked: bool,
    play_url: Option<String>,
    height: u32,
}

fn parse_summary(row: &serde_json::Map<String, Value>) -> Option<Drama> {
    let source = identifier(row.get("source"))?;
    let drama_id = identifier(row.get("duanjuId"))?;
    let series_id = format!("xifan:{source}:{drama_id}");
    parse_series_id(&series_id)?;
    let title = plain_value(row.get("title"), 200);
    if title.is_empty() {
        return None;
    }
    Some(Drama {
        provider_id: PROVIDER_ID.into(),
        series_id,
        title,
        cover: cover_value(row.get("coverImageUrl")),
        cover_fallback: None,
        intro: plain_value(row.get("desc"), 4_000),
        episode_count: u32_value(row.get("total")).filter(|count| (1..=100_000).contains(count)),
        series_status: series_status(row.get("updateStatus")),
        content_type: None,
        episodes: None,
        tags: category_tags(row.get("categories")),
    })
}

fn series_status(value: Option<&Value>) -> Option<SeriesStatus> {
    let raw = value.and_then(Value::as_str)?.trim();
    match raw.to_ascii_lowercase().as_str() {
        "over" | "ended" | "finished" | "completed" | "完结" | "已完结" => {
            Some(SeriesStatus::Ended)
        }
        "up" | "ongoing" | "updating" | "serial" | "连载" | "更新中" => {
            Some(SeriesStatus::Ongoing)
        }
        _ => None,
    }
}

fn category_tags(value: Option<&Value>) -> Option<Vec<String>> {
    let rows = value?.as_array()?;
    let mut seen = HashSet::new();
    let mut tags = Vec::new();
    for row in rows {
        let name = plain_value(Some(row), 40);
        if !name.is_empty() && seen.insert(name.clone()) && tags.len() < 8 {
            tags.push(name);
        }
    }
    (!tags.is_empty()).then_some(tags)
}

fn ret_code(value: &Value) -> Option<u32> {
    u32_value(Some(value))
}

fn u32_value(value: Option<&Value>) -> Option<u32> {
    match value? {
        Value::Number(number) => number.as_u64().and_then(|value| u32::try_from(value).ok()),
        Value::String(value) => value.trim().parse().ok(),
        _ => None,
    }
}

fn identifier(value: Option<&Value>) -> Option<String> {
    let text = match value? {
        Value::String(value) => value.clone(),
        Value::Number(value) => value.to_string(),
        _ => return None,
    };
    (!text.is_empty() && !text.chars().any(char::is_control)).then_some(text)
}

fn plain_value(value: Option<&Value>, max_chars: usize) -> String {
    match value {
        Some(Value::String(value)) => plain_text(value, max_chars),
        Some(Value::Number(value)) => plain_text(&value.to_string(), max_chars),
        _ => String::new(),
    }
}

fn plain_text(input: &str, max_chars: usize) -> String {
    let mut without_tags = String::with_capacity(input.len());
    let mut in_tag = false;
    for character in input.chars() {
        if character == '<' {
            in_tag = true;
        } else if in_tag {
            if character == '>' {
                in_tag = false;
            }
        } else {
            without_tags.push(character);
        }
    }
    let decoded = without_tags
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    let collapsed = decoded.split_whitespace().collect::<Vec<_>>().join(" ");
    let cleaned: String = collapsed
        .chars()
        .filter(|character| !character.is_control())
        .take(max_chars)
        .collect();
    cleaned
}

fn cover_value(value: Option<&Value>) -> String {
    value
        .and_then(Value::as_str)
        .and_then(|raw| secure_https_url(raw.trim(), 4_096))
        .map(|url| url.to_string())
        .unwrap_or_default()
}

fn secure_https_url(raw: &str, max: usize) -> Option<Url> {
    if raw.is_empty() || raw.len() > max || raw.chars().any(char::is_control) {
        return None;
    }
    let url = Url::parse(raw).ok()?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || url.host_str().is_none()
        || url.port_or_known_default().is_none()
    {
        return None;
    }
    Some(url)
}

fn safe_media_url(raw: &str) -> Option<Url> {
    let url = secure_https_url(raw, 16 * 1024)?;
    let host = url.host_str()?.trim_end_matches('.').to_ascii_lowercase();
    let allowed =
        host == RELAY_HOST || (host.len() > CDN_SUFFIX.len() && host.ends_with(CDN_SUFFIX));
    allowed.then_some(url)
}

fn network_error(error: reqwest::Error) -> CatalogError {
    if error.is_timeout() {
        CatalogError::Timeout
    } else {
        CatalogError::Transport
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_are_namespaced_and_episode_must_match_series() {
        assert_eq!(
            parse_series_id("xifan:huasheng:42"),
            Some(("huasheng", "42"))
        );
        assert!(parse_series_id("xifan:huasheng").is_none());
        assert!(parse_series_id("xifan:huasheng:42:9").is_none());
        assert!(parse_series_id("hongguo:42").is_none());
        assert_eq!(
            parse_episode_id("xifan:huasheng:42", "xifan:huasheng:42:9"),
            Some("9")
        );
        assert!(parse_episode_id("xifan:huasheng:42", "xifan:huasheng:43:9").is_none());
        assert!(parse_episode_id("xifan:huasheng:42", "xifan:huasheng:42:9:1").is_none());
    }

    #[test]
    fn search_rejects_mismatched_envelopes_and_trims_markup() {
        let body = serde_json::json!({
            "ret": 0,
            "result": {
                "hasMore": true,
                "elements": [{"contents": [{"duanjuVo": {
                    "source": "src",
                    "duanjuId": "7",
                    "title": "剧<tag>名</tag>",
                    "coverImageUrl": "https://img.example/a.jpg",
                    "desc": "简介 &amp; 更多",
                    "total": 12,
                    "categories": ["都市", "都市", "悬疑"],
                    "updateStatus": "over"
                }}]}]
            }
        });
        let page = parse_search(body.to_string().as_bytes(), 1).unwrap();
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].series_id, "xifan:src:7");
        assert_eq!(page.items[0].title, "剧名");
        assert_eq!(page.items[0].intro, "简介 & 更多");
        assert_eq!(page.items[0].episode_count, Some(12));
        assert_eq!(page.items[0].tags, Some(vec!["都市".into(), "悬疑".into()]));
        assert_eq!(page.items[0].series_status, Some(SeriesStatus::Ended));
        assert!(page.has_more);
        assert_eq!(page.next_cursor.as_deref(), Some("2"));
        assert_eq!(
            parse_search(b"{\"ret\":1}", 1).unwrap_err(),
            CatalogError::InvalidData
        );
        assert!(
            !parse_search(b"{\"ret\":0,\"result\":{\"elements\":[]}}", 1)
                .unwrap()
                .has_more
        );
    }

    #[test]
    fn detail_orders_filters_and_keeps_locked_episodes_unplayable() {
        let body = serde_json::json!({
            "ret": 0,
            "result": {
                "source": "src",
                "duanjuId": "7",
                "title": "标题",
                "coverImageUrl": "https://img.example/a.jpg",
                "desc": "简介",
                "total": 2,
                "episodeList": [
                    {"episodeId": "20", "index": 2, "title": "第二集", "unlock": false,
                     "playUrl": "https://dj.youlishipin.com/play", "videoHeight": 1080},
                    {"episodeId": "10", "index": 1, "title": "第一集", "unlock": true,
                     "playUrl": "https://dj.youlishipin.com/play", "videoHeight": 1280},
                    {"episodeId": "10", "index": 1, "title": "重复", "unlock": true,
                     "playUrl": "https://dj.youlishipin.com/play", "videoHeight": 1280},
                    {"episodeId": "", "index": 3}
                ]
            }
        });
        let detail = parse_detail(body.to_string().as_bytes(), "xifan:src:7", "src", "7")
            .ok()
            .unwrap();
        let episodes = detail.series.drama.episodes.unwrap();
        assert_eq!(episodes.len(), 2);
        assert_eq!(episodes[0].index, 1);
        assert_eq!(episodes[0].video_id, "xifan:src:7:10");
        assert!(!episodes[0].locked);
        assert!(episodes[1].locked);
        assert!(!detail.media.contains_key("xifan:src:7:20"));
        assert_eq!(detail.media["xifan:src:7:10"].height, 1280);
        let wrong = serde_json::json!({
            "ret": 0,
            "result": {"source": "other", "duanjuId": "7", "title": "x", "episodeList": []}
        });
        assert!(matches!(
            parse_detail(wrong.to_string().as_bytes(), "xifan:src:7", "src", "7"),
            Err(DetailError::IdentityMismatch)
        ));
    }

    #[test]
    fn media_urls_are_https_and_limited_to_xifan_hosts() {
        assert!(safe_media_url("https://dj.youlishipin.com/duanju/video302?x=1").is_some());
        assert!(safe_media_url("https://xifan.heytapdownload.com/duanju/a.mp4").is_some());
        assert!(safe_media_url("http://dj.youlishipin.com/duanju/video302").is_none());
        assert!(safe_media_url("https://evil.heytapdownload.com.evil.test/a.mp4").is_none());
        assert!(safe_media_url("https://user@dj.youlishipin.com/a.mp4").is_none());
        assert!(safe_media_url("https://dj.youlishipin.com/a.mp4#frag").is_none());
    }
}
