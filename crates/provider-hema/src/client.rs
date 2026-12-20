//! Bounded anonymous client and parsers for the public Hema catalog pages.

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

const SITE_ORIGIN: &str = "https://www.kuaikaw.cn";
const SEARCH_LIMIT: usize = 8 * 1024 * 1024;
const DETAIL_LIMIT: usize = 8 * 1024 * 1024;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_PAGE: u32 = 100_000;
const MAX_BOOK_ID_CHARS: usize = 32;
const MAX_CHAPTER_ID_CHARS: usize = 32;
const CDN_DOMAIN: &str = "cbread.cn";

/// Media domains approved for the host's allowlisted media transport.
pub(crate) const MEDIA_DOMAINS: [&str; 2] = [CDN_DOMAIN, "*.cbread.cn"];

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
pub(crate) struct HemaDetail {
    pub(crate) series: SeriesDetail,
    pub(crate) media: HashMap<String, MediaInfo>,
}

pub(crate) struct MediaInfo {
    pub(crate) url: String,
    pub(crate) height: u32,
}

/// Anonymous client pinned to the production Hema site origin.
#[derive(Clone)]
pub struct HemaClient {
    http: Client,
    origin: Url,
    loopback: bool,
}

impl HemaClient {
    /// Build the production client. Initialization errors are fatal to readiness.
    pub fn new() -> Result<Self, CatalogError> {
        Self::build(
            Url::parse(SITE_ORIGIN).map_err(|_| CatalogError::Configuration)?,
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
        let url = self
            .origin
            .join("/seo/video/6007")
            .map_err(|_| CatalogError::Configuration)?;
        let payload = serde_json::to_vec(&serde_json::json!({
            "sourceType": 1,
            "keyword": term,
            "index": page
        }))
        .map_err(|_| CatalogError::Configuration)?;
        let request = self
            .http
            .post(url)
            .header(header::USER_AGENT, "Mozilla/5.0")
            .header(header::ACCEPT, "application/json")
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::ORIGIN, SITE_ORIGIN)
            .header(header::REFERER, "https://www.kuaikaw.cn/")
            .header("pname", "www.kuaikaw.cn")
            .body(payload);
        let body = self.read_body(request, SEARCH_LIMIT, true).await?;
        parse_search(&body, page)
    }

    pub(crate) async fn detail(&self, series_id: &str) -> Result<HemaDetail, DetailError> {
        let book_id = parse_series_id(series_id).ok_or(CatalogError::InvalidInput)?;
        let url = self
            .origin
            .join(&format!("/drama/{book_id}"))
            .map_err(|_| CatalogError::Configuration)?;
        let request = self
            .http
            .get(url)
            .header(header::USER_AGENT, "Mozilla/5.0")
            .header(header::ACCEPT, "text/html")
            .header(header::ORIGIN, SITE_ORIGIN)
            .header(header::REFERER, "https://www.kuaikaw.cn/")
            .header("pname", "www.kuaikaw.cn");
        let body = self.read_body(request, DETAIL_LIMIT, false).await?;
        parse_detail(&body, series_id, book_id)
    }

    async fn read_body(
        &self,
        request: reqwest::RequestBuilder,
        limit: usize,
        expect_json: bool,
    ) -> Result<Vec<u8>, CatalogError> {
        let mut response = request.send().await.map_err(network_error)?;
        if response.status().as_u16() != 200 {
            return Err(CatalogError::UpstreamStatus(response.status().as_u16()));
        }
        if expect_json
            && response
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

fn playback_error(error: CatalogError) -> PlaybackError {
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

fn valid_numeric_id(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && value.bytes().all(|byte| byte.is_ascii_digit())
}

/// Parse a Provider-native series identity `hema:<bookId>`.
pub(crate) fn parse_series_id(value: &str) -> Option<&str> {
    let book_id = value.strip_prefix("hema:")?;
    valid_numeric_id(book_id, MAX_BOOK_ID_CHARS).then_some(book_id)
}

/// Parse an episode identity belonging to the exact series identity.
pub(crate) fn parse_episode_id<'a>(series_id: &str, vid: &'a str) -> Option<&'a str> {
    let rest = vid.strip_prefix(series_id)?;
    let chapter_id = rest.strip_prefix(':')?;
    valid_numeric_id(chapter_id, MAX_CHAPTER_ID_CHARS).then_some(chapter_id)
}

fn parse_search(body: &[u8], page: u32) -> Result<ProviderSearchPage, CatalogError> {
    let root: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    if u32_value(root.get("retCode")) != Some(0) {
        return Err(CatalogError::InvalidData);
    }
    let data = root
        .get("data")
        .and_then(Value::as_object)
        .ok_or(CatalogError::InvalidData)?;
    let rows = match data.get("bookList") {
        None | Some(Value::Null) => &[][..],
        Some(Value::Array(rows)) => rows.as_slice(),
        Some(_) => return Err(CatalogError::InvalidData),
    };
    if rows.len() > 2_048 {
        return Err(CatalogError::InvalidData);
    }
    let more = match data.get("isMore") {
        Some(Value::Number(number)) => number.as_u64() == Some(1),
        Some(Value::Bool(value)) => *value,
        Some(Value::String(value)) => value == "1",
        _ => false,
    };
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    for row in rows {
        let Some(item) = row.as_object() else {
            continue;
        };
        let Some(drama) = parse_summary(item) else {
            continue;
        };
        if seen.insert(drama.series_id.clone()) {
            items.push(drama);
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

fn parse_summary(row: &serde_json::Map<String, Value>) -> Option<Drama> {
    let book_id = identifier(row.get("bookId"))?;
    if !valid_numeric_id(&book_id, MAX_BOOK_ID_CHARS) {
        return None;
    }
    let title = plain_value(row.get("bookName"), 200);
    if title.is_empty() {
        return None;
    }
    Some(Drama {
        provider_id: PROVIDER_ID.into(),
        series_id: format!("hema:{book_id}"),
        title,
        cover: cover_value(row.get("coverWap")),
        cover_fallback: None,
        intro: plain_value(row.get("introduction"), 4_000),
        episode_count: u32_value(row.get("totalChapterNum"))
            .filter(|count| (1..=100_000).contains(count)),
        series_status: series_status(row.get("statusDesc")),
        content_type: None,
        episodes: None,
        tags: book_tags(row.get("bookTypeThree")),
    })
}

fn parse_detail(body: &[u8], series_id: &str, book_id: &str) -> Result<HemaDetail, DetailError> {
    let html = std::str::from_utf8(body).map_err(|_| CatalogError::InvalidData)?;
    let script = extract_next_data(html)?;
    let root: Value = serde_json::from_str(script).map_err(|_| CatalogError::InvalidData)?;
    let page = root
        .get("props")
        .and_then(|props| props.get("pageProps"))
        .and_then(Value::as_object)
        .ok_or(CatalogError::InvalidData)?;
    let info = page
        .get("bookInfoVo")
        .and_then(Value::as_object)
        .ok_or(CatalogError::InvalidData)?;
    let fetched_book_id = identifier(info.get("bookId")).ok_or(CatalogError::InvalidData)?;
    if fetched_book_id != book_id {
        return Err(DetailError::IdentityMismatch);
    }
    let title = plain_value(info.get("bookName"), 200);
    if title.is_empty() {
        return Err(CatalogError::InvalidData.into());
    }
    let rows = page
        .get("chapterList")
        .and_then(Value::as_array)
        .ok_or(CatalogError::InvalidData)?;
    if rows.len() > 4_096 {
        return Err(CatalogError::InvalidData.into());
    }
    let mut seen = HashSet::new();
    let mut chapters = Vec::new();
    for (position, row) in rows.iter().enumerate() {
        let Some(item) = row.as_object() else {
            continue;
        };
        let Some(chapter_id) = identifier(item.get("chapterId")) else {
            continue;
        };
        if !valid_numeric_id(&chapter_id, MAX_CHAPTER_ID_CHARS) || !seen.insert(chapter_id.clone())
        {
            continue;
        }
        if let Some(chapter_book_id) = identifier(item.get("bookId"))
            && chapter_book_id != book_id
        {
            return Err(DetailError::IdentityMismatch);
        }
        let order = u32_value(item.get("chapterIndex"))
            .filter(|value| *value > 0)
            .unwrap_or(position as u32 + 1);
        let free = item.get("isCharge").and_then(Value::as_str) == Some("0");
        let media = if free {
            item.get("chapterVideoVo")
                .and_then(Value::as_object)
                .and_then(select_media)
        } else {
            None
        };
        let chapter_title = plain_value(item.get("chapterName"), 100);
        chapters.push(RawChapter {
            chapter_id,
            order,
            title: (!chapter_title.is_empty()).then_some(chapter_title),
            locked: !free,
            media,
        });
    }
    if chapters.is_empty() {
        return Err(CatalogError::InvalidData.into());
    }
    chapters.sort_by_key(|chapter| chapter.order);
    let mut media = HashMap::new();
    let mut mapped = Vec::with_capacity(chapters.len());
    for (position, chapter) in chapters.into_iter().enumerate() {
        let index = u32::try_from(position + 1).map_err(|_| CatalogError::InvalidData)?;
        let video_id = format!("{series_id}:{}", chapter.chapter_id);
        if !hongguo_provider_runtime::providers::valid_native_id(&video_id) {
            return Err(CatalogError::InvalidData.into());
        }
        if let Some(info) = chapter.media {
            media.insert(video_id.clone(), info);
        }
        mapped.push(Episode {
            index,
            provider_id: PROVIDER_ID.into(),
            video_id,
            title: chapter.title,
            locked: chapter.locked,
        });
    }
    let episode_count = u32_value(info.get("totalChapterNum"))
        .filter(|count| (1..=100_000).contains(count))
        .or_else(|| u32::try_from(mapped.len()).ok());
    let drama = Drama {
        provider_id: PROVIDER_ID.into(),
        series_id: series_id.into(),
        title,
        cover: cover_value(info.get("coverWap")),
        cover_fallback: None,
        intro: plain_value(info.get("introduction"), 4_000),
        episode_count,
        series_status: series_status(info.get("statusDesc")),
        content_type: None,
        episodes: Some(mapped),
        tags: book_tags(info.get("bookTypeThree")),
    };
    Ok(HemaDetail {
        series: SeriesDetail {
            drama,
            actors: Vec::new(),
            related: Vec::new(),
        },
        media,
    })
}

struct RawChapter {
    chapter_id: String,
    order: u32,
    title: Option<String>,
    locked: bool,
    media: Option<MediaInfo>,
}

fn select_media(video: &serde_json::Map<String, Value>) -> Option<MediaInfo> {
    if let Some(url) = video
        .get("mp4720p")
        .and_then(Value::as_str)
        .and_then(safe_media_url)
    {
        return Some(MediaInfo {
            url: url.to_string(),
            height: 720,
        });
    }
    video
        .get("mp4")
        .and_then(Value::as_str)
        .and_then(safe_media_url)
        .map(|url| MediaInfo {
            url: url.to_string(),
            height: 0,
        })
}

fn extract_next_data(html: &str) -> Result<&str, CatalogError> {
    let mut cursor = 0;
    while let Some(found) = html[cursor..].find("<script") {
        let tag_start = cursor + found;
        let after_tag = &html[tag_start + 7..];
        let Some(tag_end) = after_tag.find('>') else {
            return Err(CatalogError::InvalidData);
        };
        let attrs = &after_tag[..tag_end];
        let body_start = tag_start + 7 + tag_end + 1;
        let Some(close) = html[body_start..].find("</script>") else {
            return Err(CatalogError::InvalidData);
        };
        if script_has_next_data_id(attrs) {
            return Ok(html[body_start..body_start + close].trim());
        }
        cursor = body_start + close + "</script>".len();
    }
    Err(CatalogError::InvalidData)
}

fn script_has_next_data_id(attrs: &str) -> bool {
    let mut rest = attrs;
    loop {
        rest = rest.trim_start();
        if rest.is_empty() {
            return false;
        }
        let name_end = rest
            .find(|character: char| {
                character.is_whitespace() || matches!(character, '=' | '>' | '/')
            })
            .unwrap_or(rest.len());
        let name = &rest[..name_end];
        rest = rest[name_end..].trim_start();
        if let Some(after_eq) = rest.strip_prefix('=') {
            rest = after_eq.trim_start();
            let (value, next) = if let Some(quoted) = rest.strip_prefix('"') {
                let Some(end) = quoted.find('"') else {
                    return false;
                };
                (&quoted[..end], &quoted[end + 1..])
            } else if let Some(quoted) = rest.strip_prefix('\'') {
                let Some(end) = quoted.find('\'') else {
                    return false;
                };
                (&quoted[..end], &quoted[end + 1..])
            } else {
                let end = rest.find(char::is_whitespace).unwrap_or(rest.len());
                (&rest[..end], &rest[end..])
            };
            if name.eq_ignore_ascii_case("id") && value == "__NEXT_DATA__" {
                return true;
            }
            rest = next;
        } else if name.is_empty() {
            return false;
        }
    }
}

fn series_status(value: Option<&Value>) -> Option<SeriesStatus> {
    let raw = value.and_then(Value::as_str)?.trim();
    match raw {
        "完本" | "已完结" | "完结" | "已结束" => Some(SeriesStatus::Ended),
        "连载" | "连载中" | "更新中" => Some(SeriesStatus::Ongoing),
        _ => None,
    }
}

fn book_tags(value: Option<&Value>) -> Option<Vec<String>> {
    let rows = value?.as_array()?;
    let mut seen = HashSet::new();
    let mut tags = Vec::new();
    for row in rows {
        let name = plain_value(row.get("name"), 40);
        if !name.is_empty() && seen.insert(name.clone()) && tags.len() < 8 {
            tags.push(name);
        }
    }
    (!tags.is_empty()).then_some(tags)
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
    collapsed
        .chars()
        .filter(|character| !character.is_control())
        .take(max_chars)
        .collect()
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
    let allowed = host == CDN_DOMAIN
        || (host.len() > CDN_DOMAIN.len() && host.ends_with(&format!(".{CDN_DOMAIN}")));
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
    fn ids_are_numeric_and_episode_must_belong_to_series() {
        assert_eq!(parse_series_id("hema:12345"), Some("12345"));
        assert!(parse_series_id("hema:").is_none());
        assert!(parse_series_id("hema:12a").is_none());
        assert!(parse_series_id("hema:1:2").is_none());
        assert_eq!(parse_episode_id("hema:12345", "hema:12345:99"), Some("99"));
        assert!(parse_episode_id("hema:12345", "hema:12346:99").is_none());
        assert!(parse_episode_id("hema:12345", "hema:12345:9a").is_none());
    }

    #[test]
    fn next_data_extraction_accepts_quoted_and_unquoted_ids() {
        let html = r#"<html><script src="/a.js"></script><script data-x="1" id = '__NEXT_DATA__' type="application/json">{"props":{"pageProps":{"ok":1}}}</script></html>"#;
        let script = extract_next_data(html).unwrap();
        assert!(script.starts_with("{\"props\""));
        let html = r#"<script id=__NEXT_DATA__>{"props":{}}</script>"#;
        assert_eq!(extract_next_data(html).unwrap(), "{\"props\":{}}");
        assert!(extract_next_data("<html><script id=\"other\">x</script></html>").is_err());
        assert!(extract_next_data("<html>").is_err());
    }

    #[test]
    fn search_and_detail_parse_markup_without_trusting_charge_flags() {
        let search = serde_json::json!({
            "retCode": 0,
            "data": {
                "isMore": 1,
                "bookList": [{
                    "bookId": "9001",
                    "bookName": "剧<tag>名</tag>",
                    "coverWap": "https://img.example/a.jpg",
                    "introduction": "简介",
                    "totalChapterNum": "2",
                    "statusDesc": "完本",
                    "bookTypeThree": [{"id": 1, "name": "都市"}, {"id": 2, "name": "都市"}]
                }]
            }
        });
        let page = parse_search(search.to_string().as_bytes(), 1).unwrap();
        assert_eq!(page.items.len(), 1);
        assert_eq!(page.items[0].series_id, "hema:9001");
        assert_eq!(page.items[0].title, "剧名");
        assert_eq!(page.items[0].tags, Some(vec!["都市".into()]));
        assert_eq!(page.items[0].series_status, Some(SeriesStatus::Ended));
        assert!(page.has_more);

        let next = serde_json::json!({
            "props": {"pageProps": {
                "bookInfoVo": {"bookId": "9001", "bookName": "标题", "coverWap": "https://img.example/a.jpg"},
                "chapterList": [
                    {"chapterId": "20", "chapterIndex": 2, "chapterName": "第二集", "isCharge": "0",
                     "chapterVideoVo": {"mp4": "https://dzzt-video.cbread.cn/a.mp4"}},
                    {"chapterId": "10", "chapterIndex": 1, "chapterName": "第一集", "isCharge": 0,
                     "chapterVideoVo": {"mp4720p": "https://dzzt-video.cbread.cn/b.mp4"}},
                    {"chapterId": "30", "chapterIndex": 3, "chapterName": "第三集", "isCharge": "0",
                     "bookId": "9001", "chapterVideoVo": {"mp4720p": "https://dzzt-video.cbread.cn/c.mp4"}}
                ]
            }}
        });
        let html = format!(
            "<html><script id=\"__NEXT_DATA__\">{}</script></html>",
            next
        );
        let detail = parse_detail(html.as_bytes(), "hema:9001", "9001")
            .ok()
            .unwrap();
        let episodes = detail.series.drama.episodes.unwrap();
        assert_eq!(episodes.len(), 3);
        assert_eq!(episodes[0].video_id, "hema:9001:10");
        assert!(
            episodes[0].locked,
            "numeric zero must not unlock a charged episode"
        );
        assert_eq!(episodes[1].video_id, "hema:9001:20");
        assert!(!episodes[1].locked);
        assert!(detail.media.contains_key("hema:9001:20"));
        assert_eq!(detail.media["hema:9001:20"].height, 0);
        assert_eq!(detail.media["hema:9001:30"].height, 720);

        let wrong = format!(
            "<script id=\"__NEXT_DATA__\">{}</script>",
            serde_json::json!({"props":{"pageProps":{"bookInfoVo":{"bookId":"9002","bookName":"x"},"chapterList":[]}}})
        );
        assert!(matches!(
            parse_detail(wrong.as_bytes(), "hema:9001", "9001"),
            Err(DetailError::IdentityMismatch)
        ));
    }

    #[test]
    fn media_urls_are_https_and_limited_to_cbread() {
        assert!(safe_media_url("https://dzzt-video.cbread.cn/a.mp4").is_some());
        assert!(safe_media_url("https://cbread.cn/a.mp4").is_some());
        assert!(safe_media_url("http://dzzt-video.cbread.cn/a.mp4").is_none());
        assert!(safe_media_url("https://cbread.cn.evil.test/a.mp4").is_none());
        assert!(safe_media_url("https://u@dzzt-video.cbread.cn/a.mp4").is_none());
        assert!(safe_media_url("https://dzzt-video.cbread.cn/a.mp4#x").is_none());
    }
}
