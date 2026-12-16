use super::{CatalogError, Drama, Episode, SearchResult, search::AppSearchCursor, valid_id};
use serde_json::Value;
use std::collections::HashSet;

/// Normalize one website search page, rejecting mismatched pagination and trailing data.
pub fn parse_search(body: &[u8], page: u32) -> Result<SearchResult, CatalogError> {
    let data: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    let rows = data["searchList"]
        .as_array()
        .ok_or(CatalogError::InvalidData)?;
    let more = data["hasMore"].as_bool().ok_or(CatalogError::InvalidData)?;
    let total = number(&data["totalPages"]).ok_or(CatalogError::InvalidData)?;
    if page == 0 || number(&data["pageNum"]) != Some(page) {
        return Err(CatalogError::InvalidData);
    }
    let mut seen = HashSet::new();
    let items = rows
        .iter()
        .filter_map(|row| normalize(&row["video_data"]))
        .filter(|drama| seen.insert(drama.series_id.clone()))
        .collect();
    Ok(SearchResult {
        provider_id: crate::PROVIDER_ID.into(),
        items,
        has_more: more && !rows.is_empty() && (total == 0 || page < total),
        next_offset: page,
        source: Some("web".into()),
        cursor: None,
    })
}

/// Normalize the registered App short-play tab and construct a complete continuation cursor.
pub fn parse_app_search(
    body: &[u8],
    term: &str,
    offset: u32,
) -> Result<SearchResult, CatalogError> {
    let data: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    let code = first(&data, &["code", "Code"]).unwrap_or_else(|| "0".into());
    if code != "0" {
        return Err(CatalogError::InvalidData);
    }
    let tabs = data
        .get("search_tabs")
        .or_else(|| data.get("data")?.get("search_tabs"))
        .and_then(Value::as_array)
        .ok_or(CatalogError::InvalidData)?;
    let mut matching = tabs
        .iter()
        .filter(|tab| number(&tab["tab_type"]) == Some(11));
    let tab = matching.next().ok_or(CatalogError::InvalidData)?;
    if matching.next().is_some() {
        return Err(CatalogError::InvalidData);
    }
    let upstream_more = tab["has_more"].as_bool().ok_or(CatalogError::InvalidData)?;
    let reported_next = tab
        .get("next_offset")
        .filter(|value| !value.is_null())
        .and_then(number);
    let rows = tab["data"].as_array().ok_or(CatalogError::InvalidData)?;
    if rows.len() > 2_048 {
        return Err(CatalogError::InvalidData);
    }
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    for cell in rows {
        let fallback_title = cell["search_high_light"]["title"]["text"]
            .as_str()
            .map(str::trim)
            .filter(|title| !title.is_empty());
        let videos: Vec<&Value> = match &cell["video_data"] {
            Value::Array(values) => values.iter().collect(),
            Value::Object(_) => vec![&cell["video_data"]],
            _ => continue,
        };
        if videos.len() > 64 {
            return Err(CatalogError::InvalidData);
        }
        for video in videos {
            let Some(mut drama) = normalize_app_search(video) else {
                continue;
            };
            if drama.title == "未命名短剧"
                && let Some(title) = fallback_title
            {
                drama.title = title.into();
            }
            if seen.insert(drama.series_id.clone()) {
                items.push(drama);
            }
        }
    }
    // The App can keep has_more=true with an empty remainder. Stop there instead of
    // handing clients a cursor that only produces empty pages.
    let more = upstream_more && !rows.is_empty();
    let next_offset = if more {
        reported_next
            .filter(|next| *next > offset && *next <= 100_000)
            .ok_or(CatalogError::InvalidData)?
    } else {
        reported_next
            .filter(|next| *next >= offset)
            .unwrap_or(offset)
    };
    let cursor = if more {
        Some(
            AppSearchCursor::new(
                term,
                tab["search_id"].as_str().ok_or(CatalogError::InvalidData)?,
                tab["passback"].as_str().ok_or(CatalogError::InvalidData)?,
                next_offset,
            )?
            .encode()?,
        )
    } else {
        None
    };
    Ok(SearchResult {
        provider_id: crate::PROVIDER_ID.into(),
        items,
        has_more: more,
        next_offset,
        source: Some("app".into()),
        cursor,
    })
}

/// Search returns unrelated 1003 creator albums and other families; only ordinary
/// 1004 dramas are navigable through this service.
fn normalize_app_search(video: &Value) -> Option<Drama> {
    let content_type = first(video, &["content_type", "contentType"]);
    if content_type.as_deref().is_some_and(|value| value != "1004") {
        return None;
    }
    normalize(video)
}

/// Read JSON from router data without executing scripts, and check requested identity.
pub fn parse_detail(body: &[u8], series_id: &str) -> Result<Drama, CatalogError> {
    super::search::validate_detail(series_id, None)?;
    let router = router_json(body)?;
    let data = find_object(&router, "seriesDetail").ok_or(CatalogError::InvalidData)?;
    detail_data(data, series_id)
}

pub(super) fn detail_data(data: &Value, series_id: &str) -> Result<Drama, CatalogError> {
    let mut drama = normalize(data).ok_or(CatalogError::InvalidData)?;
    if drama.series_id != series_id {
        return Err(CatalogError::InvalidData);
    }
    let vids = strings(data.get("vid_list").or_else(|| data.get("episodeVids")));
    let count = u32::try_from(vids.len()).map_err(|_| CatalogError::InvalidData)?;
    if drama.episode_count.unwrap_or(0) == 0 {
        drama.episode_count = Some(count);
    }
    let accessible = number(&data["accessible_episode_cnt"])
        .filter(|n| *n > 0 && *n <= count)
        .unwrap_or(count);
    drama.episodes = Some(
        vids.into_iter()
            .zip(1..)
            .map(|(video_id, index)| Episode {
                index,
                provider_id: crate::PROVIDER_ID.into(),
                video_id,
                title: Some(format!("第{index}集")),
                locked: index > accessible,
            })
            .collect(),
    );
    Ok(drama)
}

pub(super) fn router_json(body: &[u8]) -> Result<Value, CatalogError> {
    let html = std::str::from_utf8(body).map_err(|_| CatalogError::InvalidData)?;
    let (_, suffix) = html.split_once("_ROUTER_DATA").ok_or_else(|| {
        // The website sometimes answers an anonymous page request with its JS bot
        // challenge. It carries no router data; report verification instead of
        // pretending the page was malformed, and never execute the challenge.
        if challenge_page(html) {
            CatalogError::VerificationRequired
        } else {
            CatalogError::InvalidData
        }
    })?;
    let json = suffix
        .trim_start()
        .strip_prefix('=')
        .ok_or(CatalogError::InvalidData)?
        .trim_start();
    // The stream consumes exactly one JSON value; surrounding scripts are never evaluated.
    serde_json::Deserializer::from_str(json)
        .into_iter::<Value>()
        .next()
        .ok_or(CatalogError::InvalidData)?
        .map_err(|_| CatalogError::InvalidData)
}

/// The website explicitly identifies another series. App directory repair must never mask
/// that mismatch, because it would bind the wrong episode list to the requested page.
pub(super) fn mismatched_detail_identity(body: &[u8], series_id: &str) -> bool {
    let Ok(router) = router_json(body) else {
        return false;
    };
    let Some(data) = find_object(&router, "seriesDetail") else {
        return false;
    };
    first(
        data,
        &["series_id_str", "series_id", "seriesId", "book_id", "id"],
    )
    .is_some_and(|reported| reported != series_id)
}

/// The SDK-glue pre-handler is the marker this site's JS challenge page carries before
/// setting its clearance cookie. It is never evaluated or solved here.
fn challenge_page(html: &str) -> bool {
    html.contains("data-sdk-glue-default")
}

fn find_object<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    if let Some(found) = value.get(key).filter(|v| v.is_object()) {
        return Some(found);
    }
    match value {
        Value::Object(fields) => fields.values().find_map(|v| find_object(v, key)),
        Value::Array(values) => values.iter().find_map(|v| find_object(v, key)),
        _ => None,
    }
}
fn text(value: &Value) -> Option<String> {
    let value = match value {
        Value::String(value) => value.trim().to_owned(),
        Value::Number(value) => value.to_string(),
        _ => return None,
    };
    (!value.is_empty()).then_some(value)
}
fn first(data: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| text(&data[*key]))
}
fn number(value: &Value) -> Option<u32> {
    text(value)?.parse().ok()
}
fn strings(value: Option<&Value>) -> Vec<String> {
    value
        .and_then(Value::as_array)
        .map(|values| values.iter().filter_map(text).collect())
        .unwrap_or_default()
}
pub(crate) fn normalize(data: &Value) -> Option<Drama> {
    let series_id = first(
        data,
        &["series_id_str", "series_id", "seriesId", "book_id", "id"],
    )?;
    if !valid_id(&series_id) {
        return None;
    }
    let content_type = first(data, &["content_type", "contentType"]);
    if content_type.as_deref() == Some("1003") {
        return None;
    }
    let vids = strings(data.get("vid_list").or_else(|| data.get("episodeVids")));
    let episode_count = ["episode_cnt", "episode_count", "episode_total_cnt"]
        .iter()
        .filter_map(|key| number(&data[*key]))
        .find(|n| *n > 0)
        .or_else(|| number(&data["series_episode_info"]["episode_cnt"]).filter(|n| *n > 0))
        .or_else(|| (!vids.is_empty()).then_some(vids.len() as u32));
    let cover = first(data, &["series_cover", "cover", "cover_url"]).unwrap_or_default();
    let tags = {
        let direct = strings(data.get("tags"));
        if direct.is_empty() {
            category_tags(data)
        } else {
            direct
        }
    };
    Some(Drama {
        provider_id: crate::PROVIDER_ID.into(),
        series_id,
        title: first(data, &["series_title", "series_name", "title"])
            .unwrap_or_else(|| "未命名短剧".into()),
        cover_fallback: cover_fallback(&cover),
        cover,
        intro: first(
            data,
            &["series_intro", "video_desc", "description", "intro"],
        )
        .unwrap_or_default(),
        episode_count,
        series_status: series_status(data),
        content_type,
        tags: (!tags.is_empty()).then_some(tags),
        episodes: None,
    })
}
/// App detail rows carry categories as a JSON string rather than a `tags` array.
fn category_tags(data: &Value) -> Vec<String> {
    let Some(raw) = data.get("category_schema").and_then(Value::as_str) else {
        return Vec::new();
    };
    if raw.len() > 65_536 {
        return Vec::new();
    }
    let Ok(rows) = serde_json::from_str::<Vec<Value>>(raw) else {
        return Vec::new();
    };
    let mut seen = HashSet::new();
    rows.iter()
        .filter_map(|row| row.get("name").and_then(Value::as_str))
        .map(str::trim)
        .filter(|name| !name.is_empty() && name.chars().count() <= 40)
        .filter(|name| seen.insert((*name).to_owned()))
        .take(8)
        .map(str::to_owned)
        .collect()
}
pub(crate) fn series_status(data: &Value) -> Option<super::SeriesStatus> {
    let value = data
        .get("series_status")
        .filter(|v| !v.is_null())
        .or_else(|| data.get("series_episode_info")?.get("series_status"));
    match value.and_then(text).as_deref() {
        Some("0" | "ongoing" | "serial" | "updating" | "连载" | "更新中") => {
            Some(super::SeriesStatus::Ongoing)
        }
        Some(
            "1" | "ended" | "finished" | "complete" | "completed" | "已完结" | "完结" | "已结束",
        ) => Some(super::SeriesStatus::Ended),
        _ => None,
    }
}
pub(crate) fn cover_fallback(cover: &str) -> Option<String> {
    let url = reqwest::Url::parse(cover).ok()?;
    let host = url.host_str()?;
    let path = url.path();
    if !(host.ends_with(".fqnovelpic.com") || host.ends_with(".byteimg.com"))
        || !path.to_ascii_lowercase().ends_with(".heic")
        || !path.starts_with("/novel-pic/")
    {
        return None;
    }
    let (object, _) = path.split_once('~')?;
    Some(format!(
        "https://p3-novel.byteimg.com{object}~tplv-shrink:640:0.image"
    ))
}

pub(crate) fn public_cover(row: &Value) -> String {
    for key in ["series_cover", "cover", "cover_url"] {
        let Some(text) = row[key].as_str().filter(|s| s.len() <= 2048) else {
            continue;
        };
        let Ok(url) = reqwest::Url::parse(text) else {
            continue;
        };
        if url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.port().is_none()
            && url
                .host_str()
                .is_some_and(|h| h.ends_with(".byteimg.com") || h.ends_with(".fqnovelpic.com"))
        {
            return text.into();
        }
    }
    String::new()
}
