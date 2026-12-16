//! Anonymous channel feeds have a tab → cell phase, independent of category/search cursors.
use super::{CatalogError, Drama, FeedDiagnostics, FeedQuery, FeedResult, valid_id};
use serde_json::Value;
use std::collections::{BTreeMap, HashSet};

pub(crate) const BODY_LIMIT: usize = 4 * 1024 * 1024;
const DEFAULT_CELL: &str = "7294257141911650341";
const DEFAULT_PLAN: &str = "7294257258253254693";

/// Hongguo anonymous feed channels.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum FeedChannel {
    /// General recommendation stream.
    Recommend,
    /// Comic dramas.
    Comic,
    /// Live-action dramas.
    Real,
}

impl FeedChannel {
    fn id(self) -> &'static str {
        match self {
            Self::Recommend => "16",
            Self::Comic => "36",
            Self::Real => "39",
        }
    }
}

/// Concrete hongguo request after channel and phase policy has been applied.
pub(crate) struct FeedRequest {
    pub(crate) channel: FeedChannel,
    params: BTreeMap<String, String>,
    is_tab: bool,
}

impl FeedRequest {
    pub(crate) fn is_tab(&self) -> bool {
        self.is_tab
    }

    pub(crate) fn params(&self) -> &BTreeMap<String, String> {
        &self.params
    }
}

/// Apply hongguo's channel defaults, page-token rules and phase-specific parameters.
pub(crate) fn request(query: &FeedQuery) -> Result<FeedRequest, CatalogError> {
    let channel = match query.channel().unwrap_or("16") {
        "16" => FeedChannel::Recommend,
        "36" => FeedChannel::Comic,
        "39" => FeedChannel::Real,
        _ => return Err(CatalogError::InvalidInput),
    };
    let mut cell = query.cell().unwrap_or_default().to_owned();
    let mut plan = query.plan().unwrap_or_default().to_owned();
    let session = query.session().unwrap_or_default();
    let shown = query.shown().unwrap_or_default();
    if cell.is_empty() != plan.is_empty()
        || (!cell.is_empty() && (!feed_id(&cell) || !feed_id(&plan)))
        || (!shown.is_empty() && !shown.split(',').all(valid_id))
    {
        return Err(CatalogError::InvalidInput);
    }
    if channel == FeedChannel::Recommend {
        if !cell.is_empty() && (cell != DEFAULT_CELL || plan != DEFAULT_PLAN) {
            return Err(CatalogError::InvalidInput);
        }
        cell = DEFAULT_CELL.into();
        plan = DEFAULT_PLAN.into();
    } else if cell.is_empty() && (query.offset() != 0 || !session.is_empty() || !shown.is_empty()) {
        return Err(CatalogError::InvalidInput);
    }
    let is_tab = cell.is_empty();
    let base = if is_tab {
        vec![
            ("landing_bottom_tab_type", "7"),
            ("device_level", "3"),
            ("screen_width_px", "1078"),
            ("is_horizontal_screen", "false"),
            ("disable_digg_stat", "false"),
            ("auth_aweme", "true"),
            ("auth_backward", "true"),
            ("has_video_cache", "false"),
            ("last_tab_type", "0"),
            ("last_tab_index", "0"),
            ("tab_index", "0"),
            ("req_rank_category_id", "0"),
            ("client_req_type", "1"),
        ]
    } else {
        vec![
            ("client_req_type", "2"),
            ("client_template", "7"),
            ("change_type", "0"),
            ("category_id", "0"),
            ("cell_sub_id", "0"),
            ("limit", "0"),
            ("cell_id", cell.as_str()),
            ("plan_id", plan.as_str()),
            ("filter_ids", shown),
        ]
    };
    let mut params: BTreeMap<String, String> = base
        .into_iter()
        .map(|(key, value)| (key.into(), value.into()))
        .collect();
    for (key, value) in [
        ("bottom_tab_type", "7"),
        ("need_personal_recommend", "1"),
        ("video_type_preferences_str", "[]"),
        ("tab_type", channel.id()),
        ("session_id", session),
    ] {
        params.insert(key.into(), value.into());
    }
    params.insert("offset".into(), query.offset().to_string());
    Ok(FeedRequest {
        channel,
        params,
        is_tab,
    })
}

fn feed_id(value: &str) -> bool {
    value.len() <= 30 && super::valid_id(value)
}

fn session(value: &str) -> bool {
    value.len() <= 1024 && !value.chars().any(char::is_control)
}

fn scalar(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}
fn number(v: &Value) -> Option<u32> {
    scalar(v)
        .filter(|s| s.len() <= 10 && s.bytes().all(|b| b.is_ascii_digit()))?
        .parse()
        .ok()
}
fn boolean(v: &Value) -> Option<bool> {
    v.as_bool().or_else(|| match number(v) {
        Some(0) => Some(false),
        Some(1) => Some(true),
        _ => None,
    })
}
fn disabled(row: &Value) -> bool {
    // An explicit malformed access flag must never grant playback.
    row.get("disable_play")
        .is_some_and(|value| boolean(value).unwrap_or(true))
}
fn rows(v: &Value) -> Result<&[Value], CatalogError> {
    let rows = v.as_array().ok_or(CatalogError::InvalidData)?;
    if rows.len() > 128 {
        return Err(CatalogError::TooLarge);
    }
    Ok(rows)
}
struct Parser {
    items: Vec<Drama>,
    seen: HashSet<String>,
    diagnostics: FeedDiagnostics,
}
impl Parser {
    fn record(&mut self, detail: Option<&Value>, disabled: bool) -> Result<(), CatalogError> {
        self.diagnostics.records_seen += 1;
        self.budget()?;
        let drama = detail
            .filter(|_| !disabled)
            .and_then(super::actor_works::summary)
            .filter(|d| d.episode_count.is_some_and(|n| n > 0));
        if let Some(drama) = drama {
            self.diagnostics.parsed += 1;
            if self.seen.insert(drama.series_id.clone()) {
                self.items.push(drama);
            }
        } else {
            self.diagnostics.filtered += 1;
        }
        Ok(())
    }
    fn budget(&self) -> Result<(), CatalogError> {
        if self.diagnostics.cells_seen + self.diagnostics.records_seen > 1024 {
            Err(CatalogError::TooLarge)
        } else {
            Ok(())
        }
    }
    fn walk(&mut self, cells: &[Value], depth: usize) -> Result<(), CatalogError> {
        if depth > 8 {
            return Err(CatalogError::TooLarge);
        }
        for cell in cells {
            if !cell.is_object() {
                return Err(CatalogError::InvalidData);
            }
            self.diagnostics.cells_seen += 1;
            self.budget()?;
            if let Some(detail) = cell.get("video_detail") {
                self.record(Some(detail), disabled(cell))?;
            }
            if let Some(videos) = cell.get("video_data") {
                for video in rows(videos)? {
                    self.record(video.get("video_detail"), disabled(video))?;
                }
            }
            if let Some(nested) = cell.get("cell_data") {
                self.walk(rows(nested)?, depth + 1)?;
            }
        }
        Ok(())
    }
}
/// Parse the exact requested channel/phase with finite raw-page budgets and service cursors.
pub fn parse_feed(body: &[u8], query: &FeedQuery) -> Result<FeedResult, CatalogError> {
    if body.len() > BODY_LIMIT {
        return Err(CatalogError::TooLarge);
    }
    let request = request(query)?;
    let root: Value = serde_json::from_slice(body).map_err(|_| CatalogError::InvalidData)?;
    if number(&root["code"]) != Some(0)
        || [&root, &root["data"]]
            .into_iter()
            .any(|v| v.get("error_code").is_some_and(|c| number(c) != Some(0)))
    {
        return Err(CatalogError::InvalidData);
    }
    let data = &root["data"];
    let (page, cells, cell, plan, has_more, next) = if request.is_tab() {
        let mut matches = rows(&data["tab_item"])?
            .iter()
            .filter(|t| scalar(&t["tab_type"]).as_deref() == Some(request.channel.id()));
        let tab = matches.next().ok_or(CatalogError::InvalidData)?;
        if matches.next().is_some() {
            return Err(CatalogError::InvalidData);
        }
        let cells = rows(&tab["cell_data"])?;
        let cell = cells
            .iter()
            .find_map(|c| {
                c.get("cell_id_str")
                    .or_else(|| c.get("cell_id"))
                    .and_then(scalar)
                    .filter(|id| feed_id(id))
            })
            .unwrap_or_default();
        let plan = match tab.get("bookstore_id") {
            None => String::new(),
            Some(value) => scalar(value).ok_or(CatalogError::InvalidData)?,
        };
        let more = boolean(&tab["bottom_unlimited"]).ok_or(CatalogError::InvalidData)?;
        if (!plan.is_empty() && !feed_id(&plan))
            || cell.is_empty() != plan.is_empty()
            || (more && cell.is_empty())
        {
            return Err(CatalogError::InvalidData);
        }
        (tab, cells, cell, plan, more, 0)
    } else {
        let more = boolean(&data["has_more"]).ok_or(CatalogError::InvalidData)?;
        let next = match data.get("next_offset") {
            None if !more => 0,
            Some(v) => number(v).ok_or(CatalogError::InvalidData)?,
            _ => return Err(CatalogError::InvalidData),
        };
        if next > 100_000 || (more && next <= query.offset()) {
            return Err(CatalogError::InvalidData);
        }
        (
            data,
            rows(&data["cell_view"]["cell_data"])?,
            query.cell().unwrap_or_default().to_owned(),
            query.plan().unwrap_or_default().to_owned(),
            more,
            next,
        )
    };
    let session_id = match page.get("session_id") {
        None => query.session().unwrap_or_default(),
        Some(v) => v.as_str().ok_or(CatalogError::InvalidData)?,
    };
    if !session(session_id) {
        return Err(CatalogError::InvalidData);
    }
    let mut parser = Parser {
        items: Vec::new(),
        seen: HashSet::new(),
        diagnostics: FeedDiagnostics::default(),
    };
    parser.walk(cells, 0)?;
    Ok(FeedResult {
        channel: request.channel.id().into(),
        items: parser.items,
        has_more,
        next_offset: next,
        session_id: session_id.into(),
        feed_cell: cell,
        feed_plan: plan,
        diagnostics: parser.diagnostics,
    })
}
#[cfg(test)]
mod tests;
