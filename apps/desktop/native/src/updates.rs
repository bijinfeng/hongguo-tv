//! Persist the pending update and the last installed release across NSH's process restart.
use nsh_core::prelude::*;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

const MAX_VERSION_BYTES: usize = 128;
const MAX_NOTES_BYTES: usize = 16 * 1024;
const MAX_STATE_BYTES: u64 = 64 * 1024;

fn state_path() -> Result<PathBuf, String> {
    Ok(data_dir()
        .ok_or("应用数据目录不可用")?
        .join("update-state.json"))
}

fn legacy_receipt_path() -> Result<PathBuf, String> {
    Ok(data_dir()
        .ok_or("应用数据目录不可用")?
        .join("update-expected-version"))
}

/// What `nsh.json` can hold as a version, and nothing a path or log could be built from.
fn checked(version: &str) -> bool {
    !version.is_empty()
        && version.len() <= MAX_VERSION_BYTES
        && version
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-+".contains(&b))
}

#[derive(Serialize, Deserialize)]
struct Pending {
    version: String,
    #[serde(default)]
    notes: Option<String>,
}

#[derive(Serialize, Deserialize)]
struct Announcement {
    version: String,
    #[serde(default)]
    notes: Option<String>,
    #[serde(default)]
    seen: bool,
}

#[derive(Default, Serialize, Deserialize)]
struct State {
    #[serde(default)]
    pending: Option<Pending>,
    #[serde(default)]
    announcement: Option<Announcement>,
}

fn valid_notes(notes: Option<&String>) -> bool {
    notes.is_none_or(|value| value.len() <= MAX_NOTES_BYTES)
}

fn valid_state(state: &State) -> bool {
    state
        .pending
        .as_ref()
        .is_none_or(|pending| checked(&pending.version) && valid_notes(pending.notes.as_ref()))
        && state.announcement.as_ref().is_none_or(|announcement| {
            checked(&announcement.version) && valid_notes(announcement.notes.as_ref())
        })
}

fn read_state(path: &Path) -> Result<Option<State>, ()> {
    let meta = match fs::metadata(path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(()),
    };
    if !meta.is_file() || meta.len() > MAX_STATE_BYTES {
        return Err(());
    }
    let bytes = fs::read(path).map_err(|_| ())?;
    let state = serde_json::from_slice::<State>(&bytes).map_err(|_| ())?;
    valid_state(&state).then_some(Some(state)).ok_or(())
}

fn write_state(path: &Path, state: &State) -> Result<(), String> {
    if !valid_state(state) {
        return Err("更新状态不可用".to_owned());
    }
    let bytes = serde_json::to_vec(state).map_err(|_| "无法保存更新状态")?;
    if bytes.len() as u64 > MAX_STATE_BYTES {
        return Err("更新说明过长".to_owned());
    }
    let partial = path.with_extension("part");
    let mut file = fs::File::create(&partial).map_err(|_| "无法保存更新状态")?;
    file.write_all(&bytes)
        .and_then(|_| file.sync_all())
        .map_err(|_| "无法保存更新状态")?;
    #[cfg(windows)]
    if path.exists() {
        fs::remove_file(path).map_err(|_| "无法保存更新状态")?;
    }
    fs::rename(partial, path).map_err(|_| "无法保存更新状态".to_owned())
}

fn read_legacy(path: &Path) -> Result<Option<String>, ()> {
    let meta = match fs::metadata(path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err(()),
    };
    if !meta.is_file() || meta.len() > MAX_VERSION_BYTES as u64 {
        return Err(());
    }
    fs::read_to_string(path)
        .map(|version| checked(&version).then_some(version))
        .map_err(|_| ())?
        .ok_or(())
        .map(Some)
}

fn confirm(state_file: &Path, legacy_file: &Path, current: &str) -> Result<&'static str, String> {
    let (mut state, invalid) = match read_state(state_file) {
        Ok(Some(state)) => (state, false),
        Ok(None) => match read_legacy(legacy_file) {
            Ok(Some(expected)) => (
                State {
                    pending: Some(Pending {
                        version: expected,
                        notes: None,
                    }),
                    announcement: None,
                },
                false,
            ),
            Ok(None) => return Ok("none"),
            Err(()) => (State::default(), true),
        },
        Err(()) => (State::default(), true),
    };
    let Some(pending) = state.pending.take() else {
        if !invalid {
            return Ok("none");
        }
        write_state(state_file, &state)?;
        let _ = fs::remove_file(legacy_file);
        return Ok("interrupted");
    };
    let matched = pending.version == current;
    state.pending = None;
    if matched {
        state.announcement = Some(Announcement {
            version: pending.version,
            notes: pending.notes,
            seen: false,
        });
    }
    write_state(state_file, &state)?;
    let _ = fs::remove_file(legacy_file);
    Ok(if matched { "updated" } else { "interrupted" })
}

fn review(state_file: &Path, version: &str) -> Result<(), String> {
    let Ok(Some(mut state)) = read_state(state_file) else {
        return Ok(());
    };
    let Some(announcement) = state.announcement.as_mut() else {
        return Ok(());
    };
    if announcement.version != version || announcement.seen {
        return Ok(());
    }
    announcement.seen = true;
    write_state(state_file, &state)
}

fn clear_pending(state_file: &Path, legacy_file: &Path) -> Result<(), String> {
    let mut state = read_state(state_file).ok().flatten().unwrap_or_default();
    state.pending = None;
    if state_file.exists() || legacy_file.exists() || state.announcement.is_some() {
        write_state(state_file, &state)?;
    }
    let _ = fs::remove_file(legacy_file);
    Ok(())
}

/// An update is reported as successful only after the actual shell version matches the receipt.
#[module]
pub struct DesktopUpdateReceipt;
#[module]
impl DesktopUpdateReceipt {
    /// Save the version and its signed release notes before the shell is replaced.
    pub async fn expect(version: String, notes: Option<String>) -> Result<(), String> {
        if !checked(&version) || !valid_notes(notes.as_ref()) {
            return Err("更新版本或说明不可用".to_owned());
        }
        let path = state_path()?;
        background(async move {
            let mut state = read_state(&path).ok().flatten().unwrap_or_default();
            state.pending = Some(Pending { version, notes });
            write_state(&path, &state)
        })
        .await
        .map_err(|_| "无法保存更新状态")?
    }

    /// Confirm the pending install and retain its notes as the last installed announcement.
    pub async fn confirm(version: String) -> Result<String, String> {
        let state = state_path()?;
        let legacy = legacy_receipt_path()?;
        background(async move { confirm(&state, &legacy, &version).map(str::to_owned) })
            .await
            .map_err(|_| "无法确认更新版本")?
    }

    /// Return the last installed announcement as JSON; empty means there is no history.
    pub async fn announcement() -> Result<String, String> {
        let path = state_path()?;
        background(async move {
            let announcement = read_state(&path)
                .ok()
                .flatten()
                .and_then(|state| state.announcement);
            announcement
                .as_ref()
                .map(serde_json::to_string)
                .transpose()
                .map(|value| value.unwrap_or_default())
                .map_err(|_| "无法读取更新公告".to_owned())
        })
        .await
        .map_err(|_| "无法读取更新公告")?
    }

    /// Mark the matching installed announcement reviewed without discarding its history.
    pub async fn reviewed(version: String) -> Result<(), String> {
        let path = state_path()?;
        background(async move { review(&path, &version) })
            .await
            .map_err(|_| "无法保存更新公告状态")?
    }

    /// Remove an unsuccessful install's pending receipt while retaining the installed history.
    pub async fn clear() -> Result<(), String> {
        let path = state_path()?;
        let legacy = legacy_receipt_path()?;
        background(async move { clear_pending(&path, &legacy) })
            .await
            .map_err(|_| "无法清理更新状态")?
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    static NEXT: AtomicUsize = AtomicUsize::new(0);

    struct TestDir(PathBuf);

    impl TestDir {
        fn new() -> Self {
            let id = NEXT.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir()
                .join(format!("hongguo-update-state-{}-{id}", std::process::id()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn files(&self) -> (PathBuf, PathBuf) {
            (
                self.0.join("update-state.json"),
                self.0.join("update-expected-version"),
            )
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn confirms_notes_once_and_retains_reviewed_history() {
        let dir = TestDir::new();
        let (state, legacy) = dir.files();
        let notes = "## 本版更新\n\n### 播放体验\n\n- 修复选集切换。\n".to_owned();
        write_state(
            &state,
            &State {
                pending: Some(Pending {
                    version: "1.2.0".to_owned(),
                    notes: Some(notes.clone()),
                }),
                announcement: None,
            },
        )
        .unwrap();

        assert_eq!(confirm(&state, &legacy, "1.2.0").unwrap(), "updated");
        let saved = read_state(&state).unwrap().unwrap();
        let announcement = saved.announcement.unwrap();
        assert_eq!(announcement.version, "1.2.0");
        assert_eq!(announcement.notes.as_deref(), Some(notes.as_str()));
        assert!(!announcement.seen);
        assert!(saved.pending.is_none());

        assert_eq!(confirm(&state, &legacy, "1.2.0").unwrap(), "none");
        review(&state, "not-this-version").unwrap();
        assert!(
            !read_state(&state)
                .unwrap()
                .unwrap()
                .announcement
                .unwrap()
                .seen
        );
        review(&state, "1.2.0").unwrap();
        assert!(
            read_state(&state)
                .unwrap()
                .unwrap()
                .announcement
                .unwrap()
                .seen
        );
        assert_eq!(confirm(&state, &legacy, "1.2.0").unwrap(), "none");
        assert!(read_state(&state).unwrap().unwrap().announcement.is_some());
    }

    #[test]
    fn migrates_legacy_versions_and_clears_failed_installs() {
        let dir = TestDir::new();
        let (state, legacy) = dir.files();
        fs::write(&legacy, "1.1.0").unwrap();
        assert_eq!(confirm(&state, &legacy, "1.1.0").unwrap(), "updated");
        assert!(!legacy.exists());
        assert_eq!(
            read_state(&state)
                .unwrap()
                .unwrap()
                .announcement
                .unwrap()
                .version,
            "1.1.0"
        );

        write_state(
            &state,
            &State {
                pending: None,
                announcement: Some(Announcement {
                    version: "1.0.0".to_owned(),
                    notes: Some("旧版说明".to_owned()),
                    seen: true,
                }),
            },
        )
        .unwrap();
        let mut pending = read_state(&state).unwrap().unwrap();
        pending.pending = Some(Pending {
            version: "1.2.0".to_owned(),
            notes: Some("新说明".to_owned()),
        });
        write_state(&state, &pending).unwrap();
        clear_pending(&state, &legacy).unwrap();
        let saved = read_state(&state).unwrap().unwrap();
        assert!(saved.pending.is_none());
        assert_eq!(saved.announcement.unwrap().version, "1.0.0");
        assert_eq!(confirm(&state, &legacy, "1.2.0").unwrap(), "none");
    }

    #[test]
    fn wrong_version_and_corrupt_receipts_interrupt_without_losing_history() {
        let dir = TestDir::new();
        let (state, legacy) = dir.files();
        write_state(
            &state,
            &State {
                pending: Some(Pending {
                    version: "1.0.0".to_owned(),
                    notes: None,
                }),
                announcement: Some(Announcement {
                    version: "1.0.0".to_owned(),
                    notes: Some("旧版说明".to_owned()),
                    seen: true,
                }),
            },
        )
        .unwrap();
        assert_eq!(confirm(&state, &legacy, "1.1.0").unwrap(), "interrupted");
        let saved = read_state(&state).unwrap().unwrap();
        assert_eq!(saved.announcement.unwrap().version, "1.0.0");
        assert!(saved.pending.is_none());

        fs::write(&state, vec![b' '; MAX_STATE_BYTES as usize + 1]).unwrap();
        assert_eq!(confirm(&state, &legacy, "1.2.0").unwrap(), "interrupted");
    }

    #[test]
    fn rejects_oversized_notes_and_versions() {
        let dir = TestDir::new();
        let (state, legacy) = dir.files();
        assert!(
            write_state(
                &state,
                &State {
                    pending: Some(Pending {
                        version: "1.2.0".to_owned(),
                        notes: Some("x".repeat(MAX_NOTES_BYTES + 1)),
                    }),
                    announcement: None,
                },
            )
            .is_err()
        );
        fs::write(&legacy, "1.2.0 ".repeat(40)).unwrap();
        assert_eq!(confirm(&state, &legacy, "1.2.0").unwrap(), "interrupted");
    }
}
