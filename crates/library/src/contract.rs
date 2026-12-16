//! Library-owned mutation policy, compaction and legacy JSON migration.

use crate::{LEGACY_PROVIDER_ID, LibraryError};
use hongguo_core::catalog::Drama;
use hongguo_core::library::{Entry, LibraryChange, LibraryKind, Progress};
use serde_json::Value;

/// Whether an unregistered compatibility endpoint may accept this history-only mutation.
pub fn is_history(change: &LibraryChange) -> bool {
    matches!(
        change,
        LibraryChange::Progress(_)
            | LibraryChange::Remove {
                kind: LibraryKind::History,
                ..
            }
            | LibraryChange::Clear {
                kind: LibraryKind::History,
                ..
            }
    )
}

/// Validate one mutation and resolve an omitted Provider namespace for this host.
pub(crate) fn prepare_change(
    mut change: LibraryChange,
    expected_owner: &str,
) -> Result<LibraryChange, LibraryError> {
    let owner = match &change {
        LibraryChange::Progress(progress) => &progress.owner_id,
        LibraryChange::Remove { owner_id, .. }
        | LibraryChange::Clear { owner_id, .. }
        | LibraryChange::Favorite { owner_id, .. } => owner_id,
    };
    if owner.as_deref().unwrap_or_default() != expected_owner {
        return Err(LibraryError::OwnerChanged);
    }
    match &mut change {
        LibraryChange::Progress(progress) => {
            progress.drama.provider_id = resolve_provider_id(&progress.drama.provider_id)?;
            validate_progress(progress)?;
        }
        LibraryChange::Remove {
            provider_id,
            series_id,
            ..
        } => {
            *provider_id = resolve_provider_id(provider_id)?;
            if !valid_series_id(provider_id, series_id) {
                return Err(LibraryError::InvalidInput);
            }
        }
        LibraryChange::Clear { provider_id, .. } => {
            *provider_id = resolve_provider_id(provider_id)?;
        }
        LibraryChange::Favorite { drama, .. } => {
            drama.provider_id = resolve_provider_id(&drama.provider_id)?;
            validate_drama(drama)?;
        }
    }
    Ok(change)
}

fn resolve_provider_id(value: &str) -> Result<String, LibraryError> {
    let value = value.trim();
    let value = if value.is_empty() {
        LEGACY_PROVIDER_ID
    } else {
        value
    };
    if hongguo_provider_runtime::providers::valid_provider_id(value) {
        Ok(value.into())
    } else {
        Err(LibraryError::InvalidInput)
    }
}

/// Validate a bounded progress mutation before conversion.
pub(crate) fn validate_progress(progress: &Progress) -> Result<(), LibraryError> {
    validate_drama(&progress.drama)?;
    if !(1..=10000).contains(&progress.episode)
        || !valid_series_id(&progress.drama.provider_id, &progress.video_id)
        || !valid_time(progress.position)
        || !valid_time(progress.duration)
    {
        return Err(LibraryError::InvalidInput);
    }
    Ok(())
}

/// Convert a validated checkpoint into one compact history entry.
pub(crate) fn progress_into_entry(progress: Progress, stamp: i64) -> Entry {
    Entry {
        drama: compact_drama(progress.drama),
        episode: Some(progress.episode),
        video_id: Some(progress.video_id),
        position: Some(progress.position),
        duration: Some(progress.duration),
        completed: Some(progress.completed),
        last_played_at: Some(stamp),
    }
}

/// Remove detail-only fields before persistence.
pub(crate) fn compact_drama(mut drama: Drama) -> Drama {
    drama.episodes = None;
    drama.intro = drama.intro.chars().take(1000).collect();
    drama.tags = drama.tags.map(|tags| {
        tags.into_iter()
            .take(8)
            .map(|tag| tag.chars().take(80).collect())
            .collect()
    });
    drama
}

/// Validate a compact drama summary.
pub(crate) fn validate_drama(drama: &Drama) -> Result<(), LibraryError> {
    if !hongguo_provider_runtime::providers::valid_provider_id(&drama.provider_id)
        || !valid_series_id(&drama.provider_id, &drama.series_id)
        || drama.title.trim().is_empty()
        || drama.title.chars().count() > 256
        || drama.cover.len() > 4096
        || drama
            .cover_fallback
            .as_ref()
            .is_some_and(|value| value.len() > 4096)
        || drama
            .content_type
            .as_ref()
            .is_some_and(|value| value.len() > 32)
    {
        return Err(LibraryError::InvalidInput);
    }
    Ok(())
}

/// Validate an opaque native identity for library storage.
pub(crate) fn valid_id(value: &str) -> bool {
    hongguo_provider_runtime::providers::valid_native_id(value)
}

/// Validate a Provider-qualified series identity.
pub(crate) fn valid_series_id(_provider_id: &str, id: &str) -> bool {
    valid_id(id)
}

/// Validate a finite playback checkpoint time.
pub(crate) fn valid_time(value: f64) -> bool {
    value.is_finite() && (0.0..=86400.0).contains(&value)
}

/// Decode stored history written before Provider-qualified drama JSON existed.
pub(crate) fn entry_from_json(json: &str, provider_id: &str) -> Result<Entry, LibraryError> {
    let mut value: Value = serde_json::from_str(json).map_err(|_| LibraryError::InvalidDatabase)?;
    fill_entry(&mut value, provider_id)?;
    serde_json::from_value(value).map_err(|_| LibraryError::InvalidDatabase)
}

/// Decode stored favorite drama JSON with the same legacy Provider fill.
pub(crate) fn drama_from_json(json: &str, provider_id: &str) -> Result<Drama, LibraryError> {
    let mut value: Value = serde_json::from_str(json).map_err(|_| LibraryError::InvalidDatabase)?;
    fill_drama(&mut value, provider_id)?;
    serde_json::from_value(value).map_err(|_| LibraryError::InvalidDatabase)
}

pub(crate) fn fill_entry(value: &mut Value, provider_id: &str) -> Result<(), LibraryError> {
    let drama = value
        .get_mut("drama")
        .ok_or(LibraryError::InvalidDatabase)?;
    fill_drama(drama, provider_id)
}

pub(crate) fn fill_drama(value: &mut Value, provider_id: &str) -> Result<(), LibraryError> {
    let drama = value.as_object_mut().ok_or(LibraryError::InvalidDatabase)?;
    fill_provider(drama, provider_id);
    Ok(())
}

fn fill_provider(drama: &mut serde_json::Map<String, Value>, provider_id: &str) {
    if drama
        .get("provider_id")
        .and_then(Value::as_str)
        .is_none_or(str::is_empty)
    {
        drama.insert("provider_id".into(), Value::String(provider_id.into()));
    }
}
