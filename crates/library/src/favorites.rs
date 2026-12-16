use super::{FavoriteEntry, LibraryError};
use crate::catalog::Drama;
use rusqlite::{Connection, Transaction, params};

pub(super) fn snapshot(
    conn: &Connection,
    version: i64,
) -> Result<Vec<FavoriteEntry>, LibraryError> {
    let mut statement = conn.prepare(if version >= 5 {
        "SELECT provider_id,series_id,drama_json,favorite_at FROM favorites ORDER BY favorite_at DESC,provider_id,series_id"
    } else {
        "SELECT series_id,drama_json,favorite_at FROM favorites ORDER BY favorite_at DESC,series_id"
    })?;
    let mut rows = statement.query([])?;
    let mut entries = Vec::new();
    while let Some(row) = rows.next()? {
        let (stored_provider, id, json, favorite_at) = if version >= 5 {
            (
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, i64>(3)?,
            )
        } else {
            (
                super::LEGACY_PROVIDER_ID.into(),
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
            )
        };
        let drama = super::contract::drama_from_json(&json, &stored_provider)?;
        if super::validate_drama(&drama).is_err()
            || id != drama.series_id
            || stored_provider != drama.provider_id
            || favorite_at <= 0
            || super::compact_drama(drama.clone()) != drama
        {
            return Err(LibraryError::InvalidDatabase);
        }
        entries.push(FavoriteEntry { drama, favorite_at });
    }
    Ok(entries)
}

pub(super) fn set(
    tx: &Transaction<'_>,
    drama: Drama,
    value: bool,
    stamp: i64,
) -> Result<(), LibraryError> {
    if value {
        let drama = super::compact_drama(drama);
        let json = serde_json::to_string(&drama).map_err(|_| LibraryError::InvalidInput)?;
        // Replaying a desired state must not reorder an existing favorite.
        tx.execute(
            "INSERT INTO favorites(provider_id,series_id,drama_json,favorite_at) VALUES(?1,?2,?3,?4)
             ON CONFLICT(provider_id,series_id) DO UPDATE SET drama_json=excluded.drama_json",
            params![drama.provider_id, drama.series_id, json, stamp],
        )?;
    } else {
        remove(tx, &drama.provider_id, &drama.series_id)?;
    }
    Ok(())
}

pub(super) fn remove(
    tx: &Transaction<'_>,
    provider_id: &str,
    series_id: &str,
) -> Result<(), LibraryError> {
    tx.execute(
        "DELETE FROM favorites WHERE provider_id=?1 AND series_id=?2",
        params![provider_id, series_id],
    )?;
    Ok(())
}

pub(super) fn clear(tx: &Transaction<'_>, provider_id: &str) -> Result<(), LibraryError> {
    tx.execute("DELETE FROM favorites WHERE provider_id=?1", [provider_id])?;
    Ok(())
}
