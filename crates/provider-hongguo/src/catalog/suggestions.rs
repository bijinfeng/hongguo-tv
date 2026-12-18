use super::{CatalogError, Drama, SearchSuggestion, SearchSuggestions, SuggestionKind, valid_id};
use serde_json::Value;
use std::collections::HashSet;

pub(super) const BODY_LIMIT: usize = 256 * 1024;

fn text(value: &Value, limit: usize) -> Option<String> {
    let value = value.as_str()?;
    if value.len() > limit * 4 || value.chars().any(char::is_control) {
        return None;
    }
    let value = value.trim();
    (!value.is_empty() && value.chars().count() <= limit).then(|| value.to_owned())
}
fn scalar(value: &Value) -> Option<String> {
    match value {
        Value::Number(n) => {
            let value = n.to_string();
            (value.len() <= 100).then_some(value)
        }
        _ => text(value, 100),
    }
}
fn first(row: &Value, keys: &[&str]) -> Option<String> {
    keys.iter().find_map(|key| scalar(&row[*key]))
}
fn count(row: &Value) -> Option<u32> {
    ["episode_cnt", "episode_total_cnt"]
        .iter()
        .filter_map(|key| scalar(&row[*key])?.parse::<u32>().ok())
        .find(|n| *n > 0)
}
fn summary(row: &Value, name: &str) -> Option<Drama> {
    let id = first(
        row,
        &["series_id_str", "series_id", "seriesId", "book_id", "id"],
    )?;
    if !valid_id(&id) {
        return None;
    }
    let raw_type = row.get("content_type").or_else(|| row.get("contentType"));
    let content_type = match raw_type {
        None | Some(Value::Null) => None,
        Some(value) => Some(scalar(value)?),
    };
    if content_type
        .as_deref()
        .is_some_and(|kind| !["1", "7", "1004"].contains(&kind))
    {
        return None;
    }
    let cover = super::parse::public_cover(row);
    Some(Drama {
        provider_id: crate::PROVIDER_ID.into(),
        series_id: id,
        title: ["series_title", "series_name", "title"]
            .iter()
            .find_map(|key| text(&row[*key], 100))
            .unwrap_or_else(|| name.into()),
        cover_fallback: super::parse::cover_fallback(&cover),
        cover,
        episode_count: count(row),
        content_type,
        ..Drama::default()
    })
}
fn metadata(row: &Value) -> Option<String> {
    let mut parts: Vec<String> = row["category_list"]
        .as_array()
        .into_iter()
        .flatten()
        .take(16)
        .filter_map(|category| text(&category["name"], 24))
        .take(3)
        .collect();
    if let Some(heat) = text(&row["hot_score_data"]["text"], 80) {
        parts.push(heat);
    }
    (!parts.is_empty()).then(|| parts.join(" · "))
}

/// Normalize the direct website envelope; never search recursively through unknown payloads.
pub fn parse_suggestions(body: &[u8]) -> Result<SearchSuggestions, CatalogError> {
    if body.len() > BODY_LIMIT {
        return Err(CatalogError::TooLarge);
    }
    let data: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    if data
        .get("code")
        .is_some_and(|code| scalar(code).as_deref() != Some("0"))
    {
        return Err(CatalogError::InvalidData);
    }
    let rows = data["suggest_list"]
        .as_array()
        .ok_or(CatalogError::InvalidData)?;
    let mut items = Vec::new();
    let mut seen = HashSet::new();
    for row in rows.iter().take(128) {
        let Some(name) = text(&row["name"], 100).or_else(|| {
            row["display_words"]
                .as_array()?
                .iter()
                .take(10)
                .find_map(|word| text(word, 100))
        }) else {
            continue;
        };
        let kind = match row["word_type"].as_str() {
            Some("short_play_name") => SuggestionKind::ShortPlayName,
            Some("short_play_actor") => SuggestionKind::ShortPlayActor,
            _ => SuggestionKind::CommonQuery,
        };
        let key = scalar(&row["keyword"]).unwrap_or_else(|| name.clone());
        let actor_id =
            (kind == SuggestionKind::ShortPlayActor && valid_id(&key)).then(|| key.clone());
        let drama = (kind == SuggestionKind::ShortPlayName)
            .then(|| summary(&row["video_data"], &name))
            .flatten();
        let identity = drama
            .as_ref()
            .map(|drama| drama.series_id.as_str())
            .or(actor_id.as_deref())
            .unwrap_or(&name);
        if !seen.insert((kind, identity.to_owned())) {
            continue;
        }
        let meta = drama.as_ref().and_then(|_| metadata(&row["video_data"]));
        let episode_count = drama.as_ref().and_then(|drama| drama.episode_count);
        items.push(SearchSuggestion {
            provider_id: crate::PROVIDER_ID.into(),
            kind,
            key,
            name,
            actor_id,
            meta,
            episode_count,
            drama,
        });
        if items.len() == 10 {
            break;
        }
    }
    Ok(SearchSuggestions { items })
}

#[cfg(test)]
mod tests;
