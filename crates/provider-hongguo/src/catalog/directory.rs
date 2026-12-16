//! Complete an episode directory through the anonymous App directory read.
//!
//! The website can expose only a three-episode preview with opaque `v1_` episode
//! IDs. Those IDs are metadata; the numeric App directory is the only source that
//! may enter playback resolution. The working endpoint is
//! `POST /novel/player/multi_video_detail/v1`; the older `preload/v1` preview path
//! returns an empty body.
use super::{CatalogError, Drama, Episode};
use crate::account::passport::{CloudError, PassportClient, PassportError};
use serde_json::Value;
use std::collections::HashSet;

const MAX_EPISODES: usize = 10_000;

/// Whether the page already owns an exact, unique numeric directory.
pub(super) fn complete(drama: &Drama) -> bool {
    let Some(count) = drama.episode_count else {
        return false;
    };
    let Some(episodes) = &drama.episodes else {
        return false;
    };
    if count > MAX_EPISODES as u32 || episodes.len() != count as usize {
        return false;
    }
    let mut seen = HashSet::new();
    episodes.iter().enumerate().all(|(index, episode)| {
        episode.index as usize == index + 1
            && super::valid_id(&episode.video_id)
            && episode.video_id != "0"
            && seen.insert(episode.video_id.as_str())
    })
}

/// Keep the website's public metadata and replace only its episode directory.
pub(super) fn merge(mut web: Drama, app: Drama) -> Drama {
    web.episode_count = app.episode_count;
    web.episodes = app.episodes;
    if web.content_type.as_deref() != Some("1004") {
        // Playback accepts ordinary drama only; anything else stays absent and
        // therefore falls back to the default content family.
        web.content_type = app
            .content_type
            .filter(|content_type| content_type == "1004");
    }
    if web.tags.is_none() {
        web.tags = app.tags;
    }
    if web.series_status.is_none() {
        web.series_status = app.series_status;
    }
    web
}

/// Fetch and parse the App directory; an incomplete or mixed-identity directory
/// is an error, never a three-episode success.
pub(super) async fn fetch(series_id: &str, fixture: Option<&str>) -> Result<Drama, CatalogError> {
    let payload = PassportClient::anonymous_series_directory(series_id, fixture)
        .await
        .map_err(map_cloud)?;
    parse(&payload, series_id)
}

fn parse(payload: &Value, series_id: &str) -> Result<Drama, CatalogError> {
    if !super::valid_id(series_id) || series_id == "0" {
        return Err(CatalogError::InvalidInput);
    }
    let code = payload
        .get("code")
        .and_then(scalar)
        .ok_or(CatalogError::InvalidData)?;
    if code != "0" {
        return Err(CatalogError::InvalidData);
    }
    let entry = payload
        .get("data")
        .and_then(|data| data.get(series_id))
        .filter(|entry| entry.is_object())
        .ok_or(CatalogError::InvalidData)?;
    let video = entry
        .get("video_data")
        .filter(|video| video.is_object())
        .ok_or(CatalogError::InvalidData)?;
    if truthy(&entry["has_more"]) || truthy(&video["has_more"]) {
        return Err(CatalogError::InvalidData);
    }
    let mut drama = super::parse::normalize(video).ok_or(CatalogError::InvalidData)?;
    if drama.series_id != series_id {
        return Err(CatalogError::InvalidData);
    }
    let count = number(&video["episode_cnt"]).ok_or(CatalogError::InvalidData)?;
    let rows = video["video_list"]
        .as_array()
        .ok_or(CatalogError::InvalidData)?;
    if count as usize > MAX_EPISODES || count as usize != rows.len() {
        return Err(CatalogError::InvalidData);
    }
    let mut seen = HashSet::new();
    let mut episodes = Vec::with_capacity(rows.len());
    for (offset, row) in rows.iter().enumerate() {
        let row = row.as_object().ok_or(CatalogError::InvalidData)?;
        let vid = row
            .get("vid")
            .and_then(scalar)
            .ok_or(CatalogError::InvalidData)?;
        if !super::valid_id(&vid) || vid == "0" {
            return Err(CatalogError::InvalidData);
        }
        let index = row
            .get("vid_index")
            .and_then(scalar)
            .ok_or(CatalogError::InvalidData)?;
        if index != (offset + 1).to_string() || !seen.insert(vid.clone()) {
            return Err(CatalogError::InvalidData);
        }
        for key in ["series_id", "series_id_str"] {
            if let Some(reported) = row.get(key).filter(|value| !value.is_null())
                && scalar(reported).as_deref() != Some(series_id)
            {
                return Err(CatalogError::InvalidData);
            }
        }
        let index = (offset + 1) as u32;
        episodes.push(Episode {
            index,
            provider_id: crate::PROVIDER_ID.into(),
            video_id: vid,
            title: Some(format!("第{index}集")),
            locked: truthy(row.get("disable_play").unwrap_or(&Value::Null)),
        });
    }
    drama.episode_count = Some(count);
    drama.episodes = Some(episodes);
    // The App directory is not allowed to widen the ordinary-drama playback family.
    if drama.content_type.as_deref() != Some("1004") {
        drama.content_type = None;
    }
    Ok(drama)
}

fn scalar(value: &Value) -> Option<String> {
    match value {
        Value::String(value) if value.len() <= 128 => Some(value.trim().to_owned()),
        Value::Number(value) => Some(value.to_string()),
        _ => None,
    }
}

fn number(value: &Value) -> Option<u32> {
    scalar(value)?.parse().ok()
}

fn truthy(value: &Value) -> bool {
    match value {
        Value::Bool(value) => *value,
        Value::Number(value) => value.as_u64() == Some(1),
        Value::String(value) => matches!(value.trim(), "1" | "true"),
        _ => false,
    }
}

fn map_cloud(error: CloudError) -> CatalogError {
    match error {
        CloudError::Passport(PassportError::Timeout) => CatalogError::Timeout,
        CloudError::Passport(PassportError::Transport) => CatalogError::Transport,
        CloudError::Passport(PassportError::Configuration) => CatalogError::Configuration,
        CloudError::Passport(PassportError::UpstreamHttp { status, .. }) => {
            CatalogError::UpstreamStatus(status)
        }
        _ => CatalogError::InvalidData,
    }
}

#[cfg(test)]
mod tests;
