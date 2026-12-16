//! Anonymous new releases and full-day released/upcoming discovery.
use super::{
    CalendarEntry, CalendarItem, CalendarQuery, CalendarResult, CalendarSchema, CatalogError,
    NewSeriesQuery, NewSeriesResult, valid_id,
};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};

pub(crate) const NEW_ENDPOINT: &str =
    "https://api5-normal-lq.fqnovel.com/reading/bookapi/bookmall/cell/change/v1/";
pub(crate) const CALENDAR_ENDPOINT: &str =
    "https://api5-normal-lq.fqnovel.com/reading/user/subscribe/list/v1/";
const BODY_LIMIT: usize = 4 * 1024 * 1024;

fn session(value: &str) -> bool {
    value.len() <= 1024 && !value.chars().any(char::is_control)
}

fn date(value: &str) -> bool {
    if value.len() != 8 || !value.bytes().all(|b| b.is_ascii_digit()) {
        return false;
    }
    let year: u32 = value[..4].parse().unwrap_or(0);
    let month: u32 = value[4..6].parse().unwrap_or(0);
    let day: u32 = value[6..].parse().unwrap_or(0);
    let days = match month {
        2 if year.is_multiple_of(400) || (year.is_multiple_of(4) && !year.is_multiple_of(100)) => {
            29
        }
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        _ => 0,
    };
    year > 0 && day > 0 && day <= days
}

/// Build the fixed hongguo new-release request from the generic query contract.
pub(crate) fn new_series_params(
    query: &NewSeriesQuery,
) -> Result<BTreeMap<String, String>, CatalogError> {
    let gender = query.gender().unwrap_or("2");
    if !["0", "1", "2"].contains(&gender) {
        return Err(CatalogError::InvalidInput);
    }
    let mut params: BTreeMap<String, String> = [
        ("change_type", "1"),
        ("selected_items", "firstonlinetime_new"),
        ("client_req_type", "1"),
        ("cell_id", "7431550523368554558"),
        ("limit", "20"),
        ("cell_gender", gender),
        ("session_id", query.session().unwrap_or_default()),
    ]
    .into_iter()
    .map(|(key, value)| (key.into(), value.into()))
    .collect();
    params.insert("offset".into(), query.offset().to_string());
    Ok(params)
}

/// Build the fixed hongguo calendar request while preserving either cursor's omission.
pub(crate) fn calendar_params(
    query: &CalendarQuery,
) -> Result<BTreeMap<String, String>, CatalogError> {
    if query.date().is_some_and(|value| !date(value)) {
        return Err(CatalogError::InvalidInput);
    }
    let mut params: BTreeMap<String, String> = [
        ("tab_type", "5"),
        ("tab_style", "2"),
        ("active_panel", "6"),
        ("gender_type", "2"),
        ("need_calendar_schema", "true"),
    ]
    .into_iter()
    .map(|(key, value)| (key.into(), value.into()))
    .collect();
    params.insert("offset".into(), query.offset().to_string());
    params.insert(
        "session_id".into(),
        query.session().unwrap_or_default().into(),
    );
    if let Some(date) = query.date() {
        params.insert("target_date".into(), date.into());
    }
    if let Some(offset) = query.subscribe_offset() {
        params.insert("subscribe_offset".into(), offset.to_string());
    }
    Ok(params)
}

fn number(v: &Value) -> Option<u64> {
    match v {
        Value::Number(n) => n.as_u64(),
        Value::String(s) if s.len() <= 20 && s.bytes().all(|b| b.is_ascii_digit()) => {
            s.parse().ok()
        }
        _ => None,
    }
}
fn boolean(v: &Value) -> Option<bool> {
    v.as_bool().or_else(|| match number(v) {
        Some(0) => Some(false),
        Some(1) => Some(true),
        _ => None,
    })
}
fn text(v: &Value, limit: usize) -> Option<String> {
    let s = v.as_str()?;
    (!s.trim().is_empty()
        && s.len() <= limit * 4
        && !s.chars().any(char::is_control)
        && s.chars().count() <= limit)
        .then(|| s.trim().into())
}
fn scalar(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}
fn rows(v: &Value) -> Result<&[Value], CatalogError> {
    let rows = v.as_array().ok_or(CatalogError::InvalidData)?;
    if rows.len() > 128 {
        return Err(CatalogError::TooLarge);
    }
    Ok(rows)
}
fn envelope(body: &[u8]) -> Result<Value, CatalogError> {
    if body.len() > BODY_LIMIT {
        return Err(CatalogError::TooLarge);
    }
    let root: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    if number(&root["code"]) != Some(0)
        || !root["data"].is_object()
        || [&root, &root["data"]]
            .into_iter()
            .any(|v| v.get("error_code").is_some_and(|v| number(v) != Some(0)))
    {
        return Err(CatalogError::InvalidData);
    }
    Ok(root)
}
fn cursor(v: Option<&Value>, more: bool) -> Result<u32, CatalogError> {
    match v {
        None if !more => Ok(0),
        Some(v) => number(v)
            .filter(|n| *n <= 100_000)
            .map(|n| n as u32)
            .ok_or(CatalogError::InvalidData),
        _ => Err(CatalogError::InvalidData),
    }
}
fn response_session(data: &Value, prior: &str) -> Result<String, CatalogError> {
    let s = match data.get("session_id") {
        None => prior,
        Some(v) => v.as_str().ok_or(CatalogError::InvalidData)?,
    };
    if !session(s) {
        return Err(CatalogError::InvalidData);
    }
    Ok(s.into())
}
/// Parse one fixed new-release page with raw service cursor and bounded summaries.
pub fn parse_new_series(
    body: &[u8],
    query: &NewSeriesQuery,
) -> Result<NewSeriesResult, CatalogError> {
    let root = envelope(body)?;
    let data = &root["data"];
    let has_more = boolean(&data["has_more"]).ok_or(CatalogError::InvalidData)?;
    let next_offset = cursor(data.get("next_offset"), has_more)?;
    if has_more && next_offset <= query.offset() {
        return Err(CatalogError::InvalidData);
    }
    let mut seen = HashSet::new();
    let items = rows(&data["cell_view"]["video_data"])?
        .iter()
        .filter(|v| {
            !v.get("disable_play")
                .is_some_and(|v| boolean(v) != Some(false))
        })
        .filter_map(super::actor_works::summary)
        .filter(|d| seen.insert(d.series_id.clone()))
        .collect();
    Ok(NewSeriesResult {
        items,
        has_more,
        next_offset,
        session_id: response_session(data, query.session().unwrap_or_default())?,
    })
}
fn schema(v: &Value) -> Result<CalendarSchema, CatalogError> {
    if !v.is_object() {
        return Err(CatalogError::InvalidData);
    }
    let raw = v["date_list"].as_array().ok_or(CatalogError::InvalidData)?;
    if raw.len() > 366 {
        return Err(CatalogError::TooLarge);
    }
    let mut seen = HashSet::new();
    let mut dates = Vec::new();
    for v in raw {
        let s = scalar(v)
            .filter(|s| date(s))
            .ok_or(CatalogError::InvalidData)?;
        if seen.insert(s.clone()) {
            dates.push(s);
        }
    }
    let default_date = scalar(&v["default_date"])
        .filter(|s| date(s))
        .ok_or(CatalogError::InvalidData)?;
    let current_date = scalar(&v["current_date"])
        .filter(|s| date(s))
        .ok_or(CatalogError::InvalidData)?;
    Ok(CalendarSchema {
        dates,
        default_date,
        current_date,
    })
}
fn calendar_item(row: &Value) -> Result<Option<CalendarItem>, CatalogError> {
    if !row.is_object() {
        return Err(CatalogError::InvalidData);
    }
    let Some(online) = boolean(&row["is_online"]) else {
        return Ok(None);
    };
    let reservation_id = scalar(&row["item_id"]).filter(|s| valid_id(s));
    let drama = super::actor_works::summary(&row["subscribe_data"]);
    let entry = if online {
        let Some(drama) = drama else { return Ok(None) };
        CalendarEntry::Released { drama }
    } else {
        if reservation_id.is_none() {
            return Ok(None);
        }
        let title = drama
            .as_ref()
            .map(|d| d.title.clone())
            .or_else(|| text(&row["name"], 100));
        let Some(title) = title else { return Ok(None) };
        let cover = drama
            .as_ref()
            .map(|d| d.cover.clone())
            .unwrap_or_else(|| super::parse::public_cover(row));
        CalendarEntry::Upcoming {
            title,
            cover_fallback: super::parse::cover_fallback(&cover),
            cover,
            intro: drama
                .as_ref()
                .map(|d| d.intro.clone())
                .or_else(|| text(&row["item_desc"], 1024))
                .unwrap_or_default(),
            series_id: drama.map(|d| d.series_id),
        }
    };
    let mut publish_time = None;
    for key in ["schedule_publish_time", "expected_publish_time"] {
        if let Some(v) = row.get(key) {
            let n = number(v)
                .filter(|n| *n <= 253_402_300_799)
                .ok_or(CatalogError::InvalidData)?;
            if n > 0 {
                publish_time = Some(n);
                break;
            }
        }
    }
    let mut tags = Vec::new();
    if let Some(v) = row.get("categories") {
        tags = rows(v)?
            .iter()
            .filter_map(|v| text(v, 24))
            .take(8)
            .collect();
    }
    if tags.is_empty()
        && let Some(v) = row.get("sub_title_list")
    {
        tags = rows(v)?
            .iter()
            .filter_map(|v| text(&v["content"], 24))
            .take(8)
            .collect();
    }
    Ok(Some(CalendarItem {
        entry,
        reservation_id,
        publish_time,
        publish_text: text(&row["sub_info"], 100).or_else(|| text(&row["expected_rec_text"], 100)),
        tags,
    }))
}
/// Parse the complete calendar phase pair, including upcoming-only empty advancing pages.
pub fn parse_calendar(body: &[u8], query: &CalendarQuery) -> Result<CalendarResult, CatalogError> {
    let root = envelope(body)?;
    let data = &root["data"];
    let released_more = boolean(&data["has_more"]).ok_or(CatalogError::InvalidData)?;
    let loc = &data["calendar_loc_info"];
    if !loc.is_null() && !loc.is_object() {
        return Err(CatalogError::InvalidData);
    }
    let upcoming_more = match loc.get("down_has_more") {
        None => false,
        Some(v) => boolean(v).ok_or(CatalogError::InvalidData)?,
    };
    let has_more = released_more || upcoming_more;
    let next_offset = cursor(data.get("next_offset"), released_more)?;
    let next_subscribe_offset = match loc.get("subscribe_offset") {
        None => query.subscribe_offset(),
        Some(v) => Some(cursor(Some(v), false)?),
    };
    let advances = next_offset > query.offset()
        || next_subscribe_offset
            .is_some_and(|n| query.subscribe_offset().is_none_or(|old| n > old));
    if has_more && !advances {
        return Err(CatalogError::InvalidData);
    }
    let calendar = data.get("calendar_schema").map(schema).transpose()?;
    let mut seen = HashSet::new();
    let mut items = Vec::new();
    for row in rows(&data["subscribe_items"])? {
        if let Some(item) = calendar_item(row)? {
            let key = match &item.entry {
                CalendarEntry::Released { drama } => format!("released:{}", drama.series_id),
                CalendarEntry::Upcoming { .. } => format!(
                    "upcoming:{}",
                    item.reservation_id.as_deref().unwrap_or_default()
                ),
            };
            if seen.insert(key) {
                items.push(item);
            }
        }
    }
    Ok(CalendarResult {
        items,
        has_more,
        next_offset,
        next_subscribe_offset,
        session_id: response_session(data, query.session().unwrap_or_default())?,
        calendar,
    })
}

#[cfg(test)]
mod tests;
