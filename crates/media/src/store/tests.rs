use super::*;
use crate::playback::{MediaRepresentation, PlaybackError, PlaybackRequest};
use std::sync::atomic::AtomicUsize;
use tokio::{net::TcpListener, task::JoinSet};

#[derive(Clone, Copy)]
enum Mode {
    Range,
    Full,
    Weak,
    Wrong,
    Changed,
    Truncated,
    TruncatedOnce,
    Redirect,
    Oversized,
    SlowFull,
    SlowRange,
    Gated,
    Encoding,
}
struct Server {
    origin: String,
    requests: Arc<AtomicUsize>,
    truncate: Arc<std::sync::atomic::AtomicBool>,
    started: Arc<tokio::sync::Notify>,
    gate: Arc<tokio::sync::Notify>,
    gate_started: Arc<tokio::sync::Notify>,
    task: tokio::task::JoinHandle<()>,
}
impl Drop for Server {
    fn drop(&mut self) {
        self.task.abort();
    }
}
async fn origin_server(bytes: Vec<u8>, mode: Mode) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let requests = Arc::new(AtomicUsize::new(0));
    let truncate = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let started = Arc::new(tokio::sync::Notify::new());
    let gate = Arc::new(tokio::sync::Notify::new());
    let gate_started = Arc::new(tokio::sync::Notify::new());
    let (count, signal, truncate_shared, gate_shared, gate_started_shared) = (
        requests.clone(),
        started.clone(),
        truncate.clone(),
        gate.clone(),
        gate_started.clone(),
    );
    let bytes = Arc::new(bytes);
    let task = tokio::spawn(async move {
        let mut tasks = JoinSet::new();
        loop {
            tokio::select! {
                connection = listener.accept() => {
                    let (mut socket, _) = connection.unwrap();
                    let (bytes, count, signal, truncate, gate, gate_started) = (
                        bytes.clone(),
                        count.clone(),
                        signal.clone(),
                        truncate_shared.clone(),
                        gate_shared.clone(),
                        gate_started_shared.clone(),
                    );
                    tasks.spawn(async move {
                        let mut request=Vec::new();let mut b=[0];
                        while request.len()<16384 && !request.ends_with(b"\r\n\r\n") {
                            if socket.read(&mut b).await.unwrap_or(0)==0 { return; }request.push(b[0]);
                        }
                        let head=String::from_utf8_lossy(&request).to_ascii_lowercase();
                        let n=count.fetch_add(1,Ordering::SeqCst);
                        let range=head.lines().find_map(|l|l.strip_prefix("range: bytes="));
                        let (start,end)=range.and_then(|r|r.split_once('-')).map(|(s,e)|(s.parse::<usize>().unwrap(),e.parse::<usize>().unwrap().min(bytes.len()-1))).unwrap_or((0,bytes.len()-1));
                        let full=range.is_none() || matches!(mode,Mode::Full|Mode::SlowFull|Mode::Encoding|Mode::Oversized);
                        let status=if matches!(mode,Mode::Redirect){302}else if full {200}else{206};
                        let body=if full{bytes.as_slice()}else{&bytes[start..=end]};
                        let length=if matches!(mode,Mode::Oversized){MAX_FILE+1}else{body.len()as u64};
                        let etag=if matches!(mode,Mode::Weak){"W/\"v1\""}else if matches!(mode,Mode::Changed)&&n>0{"\"v2\""}else{"\"v1\""};
                        let extra=if matches!(mode,Mode::Encoding){"Content-Encoding: gzip\r\n"}else if matches!(mode,Mode::Redirect){"Location: https://example.invalid/secret\r\n"}else{""};
                        let offset=if matches!(mode,Mode::Wrong){start+1}else{start};
                        let range_header=if full{String::new()}else{format!("Content-Range: bytes {offset}-{end}/{}\r\n",bytes.len())};
                        let header=format!("HTTP/1.1 {status} Test\r\nConnection: close\r\nContent-Length: {length}\r\nETag: {etag}\r\n{extra}{range_header}\r\n");
                        if socket.write_all(header.as_bytes()).await.is_err(){return;}
                        if matches!(mode, Mode::Gated) && n == 0 {
                            gate_started.notify_one();
                            gate.notified().await;
                        }
                        if matches!(mode,Mode::SlowFull)&&range.is_none() || matches!(mode,Mode::SlowRange) {
                            let _=socket.write_all(&body[..body.len().min(16)]).await;
                            signal.notify_one();
                            let _=socket.read(&mut b).await;
                            return;
                        }
                        let truncate_once = matches!(mode, Mode::TruncatedOnce)
                            && truncate.swap(false, Ordering::SeqCst);
                        let body = if matches!(mode, Mode::Truncated) || truncate_once {
                            &body[..body.len() / 2]
                        } else {
                            body
                        };
                        let _=socket.write_all(body).await;
                    });
                }
                _ = tasks.join_next(), if !tasks.is_empty() => {}
            }
        }
    });
    Server {
        origin,
        requests,
        truncate,
        started,
        gate,
        gate_started,
        task,
    }
}

struct MapServer {
    origin: String,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for MapServer {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn map_server(routes: Vec<(&'static str, Vec<u8>)>) -> MapServer {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}/", listener.local_addr().unwrap());
    let routes = Arc::new(
        routes
            .into_iter()
            .map(|(path, body)| (path.to_owned(), body))
            .collect::<HashMap<_, _>>(),
    );
    let task = tokio::spawn(async move {
        let mut tasks = JoinSet::new();
        loop {
            tokio::select! {
                connection = listener.accept() => {
                    let (mut socket, _) = connection.unwrap();
                    let routes = routes.clone();
                    tasks.spawn(async move {
                        let mut request = Vec::new();
                        let mut byte = [0];
                        while request.len() < 16384 && !request.ends_with(b"\r\n\r\n") {
                            if socket.read(&mut byte).await.unwrap_or(0) == 0 {
                                return;
                            }
                            request.push(byte[0]);
                        }
                        let head = String::from_utf8_lossy(&request);
                        let path = head
                            .lines()
                            .next()
                            .and_then(|line| line.split_whitespace().nth(1))
                            .unwrap_or("")
                            .split('?')
                            .next()
                            .unwrap_or("");
                        let body = routes.get(path);
                        let status = if body.is_some() { "200 OK" } else { "404 Not Found" };
                        let body = body.map(Vec::as_slice).unwrap_or(&[]);
                        let header = format!(
                            "HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {}\r\n\r\n",
                            body.len()
                        );
                        let _ = socket.write_all(header.as_bytes()).await;
                        let _ = socket.write_all(body).await;
                    });
                }
                _ = tasks.join_next(), if !tasks.is_empty() => {}
            }
        }
    });
    MapServer { origin, task }
}
struct Temp(PathBuf);
impl Temp {
    fn new() -> Self {
        let path = std::env::temp_dir().join(format!("hongguo-media-{}", token().unwrap()));
        fs::create_dir(&path).unwrap();
        Self(path)
    }
}
impl Drop for Temp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn request() -> PlaybackRequest {
    PlaybackRequest::with_provider("hongguo", "11", "22", "1004", "", "default").unwrap()
}
struct TestModel(MediaRepresentation);
impl TestModel {
    fn select(&self, _: &PlaybackRequest) -> Result<&MediaRepresentation, PlaybackError> {
        Ok(&self.0)
    }
}
fn model() -> TestModel {
    TestModel(MediaRepresentation::new(
        "https://media.example.invalid/video?secret=signed".into(),
        None,
        "hevc".into(),
        720,
    ))
}
fn token_from(path: &str) -> &str {
    let value = path.strip_prefix("/minireel-proxy/media/").unwrap();
    value.strip_suffix(".m3u8").unwrap_or(value)
}

fn hls_child(path: &str) -> (&str, &str) {
    let parts = path.split('/').collect::<Vec<_>>();
    assert_eq!(parts.len(), 7);
    assert_eq!(&parts[..3], ["", "minireel-proxy", "media"]);
    assert!(valid_token(parts[3]));
    assert_eq!(parts[4], "hls");
    let resource = parts[6];
    let token = resource
        .get(..64)
        .expect("HLS resources need an opaque token prefix");
    assert!(valid_token(token));
    let suffix = &resource[64..];
    assert!(matches!(
        suffix,
        "" | ".m3u8"
            | ".ts"
            | ".m4s"
            | ".mp4"
            | ".m4a"
            | ".m4v"
            | ".aac"
            | ".mp3"
            | ".ac3"
            | ".vtt"
    ));
    if parts[5] == "playlist" {
        assert_eq!(suffix, ".m3u8");
    } else if parts[5] == "key" {
        assert!(suffix.is_empty());
    } else {
        assert!(!suffix.is_empty());
    }
    (parts[5], resource)
}

#[tokio::test]
async fn hls_vod_rewrites_playlists_and_resolves_children_only_through_the_root_handle() {
    let server = map_server(vec![
        (
            "/master.m3u8",
            "\u{feff}#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1280x720\nmedia.m3u8\n"
                .as_bytes()
                .to_vec(),
        ),
        (
            "/media.m3u8",
            br#"#EXTM3U
#EXT-X-MAP:URI="init.mp4"
#EXT-X-KEY:METHOD=AES-128,URI="key.bin"
#EXTINF:4,
segment.mp4
#EXT-X-ENDLIST
"#
            .to_vec(),
        ),
        ("/init.mp4", b"initialization".to_vec()),
        ("/key.bin", vec![7; 16]),
        ("/segment.mp4", b"encrypted-segment".to_vec()),
    ])
    .await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let candidate = MediaRepresentation::new(
        "https://media.example.invalid/master.m3u8?signed=secret".into(),
        None,
        "".into(),
        720,
    );
    let policy = MediaNetworkPolicy::allowlisted(["media.example.invalid"], true);
    let prepared = store
        .prepare_candidate(&candidate, &policy, MediaKind::Hls)
        .await
        .unwrap();
    assert_eq!(prepared.content_length_bytes(), None);
    let root_budget = store.cache_usage().used_bytes;
    assert!(root_budget > 0);
    let path = store.publish(prepared).unwrap();
    assert!(path.ends_with(".m3u8"));
    let token = token_from(&path);
    let lease = store.lease(token).unwrap();
    assert_eq!(lease.kind(), MediaKind::Hls);
    assert_eq!(lease.content_type(), "application/vnd.apple.mpegurl");
    let root = lease.chunk(0, lease.length() - 1).await.unwrap();
    let root = std::str::from_utf8(&root).unwrap();
    assert!(root.starts_with("#EXTM3U\n"));
    assert!(!root.contains("media.example.invalid"));
    assert!(!root.contains("signed=secret"));
    let child = root
        .lines()
        .find(|line| line.starts_with("/minireel-proxy/media/"))
        .unwrap();
    let (kind, id) = hls_child(child);
    assert_eq!(kind, "playlist");
    assert!(child.ends_with(".m3u8"));

    let playlist = store
        .lease(token)
        .unwrap()
        .into_hls(kind, id)
        .unwrap()
        .read()
        .await
        .unwrap();
    let playlist = std::str::from_utf8(playlist.bytes()).unwrap();
    assert!(playlist.contains("#EXT-X-ENDLIST"));
    assert!(!playlist.contains("init.mp4"));
    assert!(!playlist.contains("key.bin"));
    assert!(!playlist.contains("segment.mp4"));
    let mut resources = std::collections::BTreeMap::new();
    for line in playlist.lines() {
        let Some(at) = line.find("/minireel-proxy/media/") else {
            continue;
        };
        let path = line[at..].trim_end_matches('"');
        let (kind, id) = hls_child(path);
        resources.insert(kind, id);
    }
    assert!(resources["init"].ends_with(".mp4"));
    assert!(resources["segment"].ends_with(".mp4"));
    assert_eq!(resources["key"].len(), 64);
    for (kind, expected) in [
        ("init", b"initialization".to_vec()),
        ("key", vec![7; 16]),
        ("segment", b"encrypted-segment".to_vec()),
    ] {
        let resource = store
            .lease(token)
            .unwrap()
            .into_hls(kind, resources[kind])
            .unwrap()
            .read()
            .await
            .unwrap();
        assert_eq!(resource.bytes(), expected.as_slice());
    }
    assert!(store.cache_usage().used_bytes > root_budget);

    let rejected = store
        .lease(token)
        .unwrap()
        .into_hls("segment", &"0".repeat(64));
    assert!(matches!(rejected, Err(PlaybackError::Expired)));
    store.release(token).unwrap();
    assert!(matches!(store.lease(token), Err(PlaybackError::Expired)));
    drop(lease);
    assert_eq!(store.inner.budget.load(Ordering::Acquire), 0);
}

#[tokio::test]
async fn cache_usage_tracks_range_and_file_budgets_and_releases_to_zero() {
    for mode in [Mode::Range, Mode::Full] {
        let bytes = mp4::tests::fixture(false, false);
        let server = origin_server(bytes.clone(), mode).await;
        let temp = Temp::new();
        let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
        assert_eq!(store.cache_usage(), PlaybackCacheUsage::default());
        assert_eq!(store.clear_idle(), PlaybackCacheClearResult::default());

        let prepared = store
            .prepare(model().select(&request()).unwrap())
            .await
            .unwrap();
        assert_eq!(prepared.content_length_bytes(), Some(bytes.len() as u64));
        let prepared_budget = store.cache_usage();
        assert!(prepared_budget.used_bytes > 0);
        assert_eq!(prepared_budget.reclaimable_entries, 0);

        let path = store.publish(prepared).unwrap();
        let token = token_from(&path);
        let published = store.cache_usage();
        assert_eq!(published.used_bytes, prepared_budget.used_bytes);
        assert_eq!(published.reclaimable_entries, 0);
        assert_eq!(store.clear_idle().removed_entries, 0);

        let lease = store.lease(token).unwrap();
        assert_eq!(lease.chunk(0, 15).await.unwrap(), bytes[..16]);
        store
            .inner
            .entries
            .lock()
            .unwrap()
            .get_mut(token)
            .unwrap()
            .accessed = Instant::now() - IDLE - Duration::from_secs(1);
        assert_eq!(store.cache_usage().reclaimable_entries, 0);
        assert_eq!(store.clear_idle().removed_entries, 0);
        store.release(token).unwrap();
        assert_eq!(store.cache_usage().used_bytes, published.used_bytes);
        drop(lease);
        assert_eq!(store.cache_usage().used_bytes, 0);
    }
}

#[tokio::test]
async fn manual_clear_reclaims_only_idle_entries_and_is_idempotent() {
    let server = origin_server(mp4::tests::fixture(false, false), Mode::Full).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let unrelated = store
        .inner
        .directory
        .path
        .parent()
        .unwrap()
        .join("unrelated");
    fs::create_dir(&unrelated).unwrap();
    fs::write(unrelated.join("keep"), b"keep").unwrap();
    let prepared = store
        .prepare(model().select(&request()).unwrap())
        .await
        .unwrap();
    let path = store.publish(prepared).unwrap();
    let token = token_from(&path);
    let before = store.cache_usage();
    assert!(before.used_bytes > 0);
    assert_eq!(before.reclaimable_entries, 0);
    assert_eq!(
        fs::read_dir(&store.inner.directory.path).unwrap().count(),
        2
    );

    store
        .inner
        .entries
        .lock()
        .unwrap()
        .get_mut(token)
        .unwrap()
        .accessed = Instant::now() - IDLE - Duration::from_secs(1);
    assert_eq!(store.cache_usage().reclaimable_entries, 1);
    let cleared = store.clear_idle();
    assert_eq!(cleared.removed_entries, 1);
    assert_eq!(cleared.usage, PlaybackCacheUsage::default());
    assert_eq!(store.clear_idle().removed_entries, 0);
    assert!(matches!(store.lease(token), Err(PlaybackError::Expired)));
    assert_eq!(
        fs::read_dir(&store.inner.directory.path).unwrap().count(),
        1
    );
    assert_eq!(fs::read(unrelated.join("keep")).unwrap(), b"keep");
    fs::remove_dir_all(unrelated).unwrap();
}

#[tokio::test]
async fn active_readers_survive_manual_clear_until_their_final_lease_ends() {
    let bytes = mp4::tests::fixture(false, false);
    let server = origin_server(bytes.clone(), Mode::Range).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let prepared = store
        .prepare(model().select(&request()).unwrap())
        .await
        .unwrap();
    let path = store.publish(prepared).unwrap();
    let token = token_from(&path);
    let first = store.lease(token).unwrap();
    let second = store.lease(token).unwrap();
    store
        .inner
        .entries
        .lock()
        .unwrap()
        .get_mut(token)
        .unwrap()
        .accessed = Instant::now() - IDLE - Duration::from_secs(1);
    assert_eq!(store.cache_usage().reclaimable_entries, 0);
    assert_eq!(store.clear_idle().removed_entries, 0);
    drop(first);
    assert_eq!(store.cache_usage().reclaimable_entries, 0);
    assert_eq!(second.chunk(0, 15).await.unwrap(), bytes[..16]);
    store
        .inner
        .entries
        .lock()
        .unwrap()
        .get_mut(token)
        .unwrap()
        .accessed = Instant::now() - IDLE - Duration::from_secs(1);
    assert_eq!(store.cache_usage().reclaimable_entries, 0);
    drop(second);
    let after = store.cache_usage();
    assert_eq!(after.reclaimable_entries, 1);
    assert!(after.used_bytes > 0);
    let cleared = store.clear_idle();
    assert_eq!(cleared.removed_entries, 1);
    assert_eq!(cleared.usage.used_bytes, 0);
}

#[tokio::test]
async fn clear_during_preparation_does_not_cancel_or_invalidate_the_later_handle() {
    let bytes = mp4::tests::fixture(false, false);
    let server = origin_server(bytes.clone(), Mode::Gated).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let preparing = {
        let store = store.clone();
        tokio::spawn(async move { store.prepare(model().select(&request()).unwrap()).await })
    };
    timeout(Duration::from_secs(2), server.gate_started.notified())
        .await
        .unwrap();
    assert_eq!(store.clear_idle().removed_entries, 0);
    assert!(!preparing.is_finished());
    server.gate.notify_one();
    let prepared = timeout(Duration::from_secs(2), preparing)
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    let path = store.publish(prepared).unwrap();
    let lease = store.lease(token_from(&path)).unwrap();
    assert_eq!(lease.chunk(0, 15).await.unwrap(), bytes[..16]);
}

#[tokio::test]
async fn hls_rejects_unbounded_playlists_drm_and_links_outside_the_provider_domains() {
    let server = map_server(vec![
        (
            "/live.m3u8",
            b"#EXTM3U\n#EXTINF:4,\nsegment.mp4\n".to_vec(),
        ),
        (
            "/drm.m3u8",
            b"#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI=\"key.bin\"\n#EXTINF:4,\nsegment.mp4\n#EXT-X-ENDLIST\n"
                .to_vec(),
        ),
        (
            "/external.m3u8",
            b"#EXTM3U\n#EXTINF:4,\nhttps://outside.invalid/segment.mp4\n#EXT-X-ENDLIST\n".to_vec(),
        ),
        (
            "/duplicate-uri.m3u8",
            br#"#EXTM3U
#EXTINF:4,
segment.mp4
#EXT-X-KEY:METHOD=AES-128,URI="key.bin",uri="other.bin"
#EXT-X-ENDLIST
"#
            .to_vec(),
        ),
        (
            "/duplicate-method.m3u8",
            br#"#EXTM3U
#EXT-X-KEY:METHOD=NONE,method=AES-128,URI="key.bin"
#EXTINF:4,
segment.mp4
#EXT-X-ENDLIST
"#
            .to_vec(),
        ),
    ])
    .await;
    let policy = MediaNetworkPolicy::allowlisted(["media.example.invalid"], true);
    for (name, expected) in [
        ("live.m3u8", PlaybackError::UnsupportedMediaKind),
        ("drm.m3u8", PlaybackError::UnsupportedMediaKind),
        ("external.m3u8", PlaybackError::NetworkDenied),
        ("duplicate-uri.m3u8", PlaybackError::InvalidMedia),
        ("duplicate-method.m3u8", PlaybackError::InvalidMedia),
    ] {
        let temp = Temp::new();
        let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
        let candidate = MediaRepresentation::new(
            format!("https://media.example.invalid/{name}"),
            None,
            "".into(),
            0,
        );
        assert!(matches!(
            store
                .prepare_candidate(&candidate, &policy, MediaKind::Hls)
                .await,
            Err(error) if error == expected
        ));
    }
}

#[tokio::test]
async fn range_and_full_paths_return_exact_bytes_at_every_boundary() {
    for mode in [Mode::Range, Mode::Full, Mode::Weak] {
        let bytes = mp4::tests::fixture(false, false);
        let server = origin_server(bytes.clone(), mode).await;
        let temp = Temp::new();
        let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
        let model = model();
        let prepared = store
            .prepare(model.select(&request()).unwrap())
            .await
            .unwrap();
        assert_eq!(prepared.length(), bytes.len() as u64);
        assert_eq!(prepared.codec(), "hevc");
        let path = store.publish(prepared).unwrap();
        let lease = store.lease(token_from(&path)).unwrap();
        for start in 0..bytes.len() {
            let end = (start + 29).min(bytes.len() - 1);
            assert_eq!(
                lease.chunk(start as u64, end as u64).await.unwrap(),
                bytes[start..=end]
            );
        }
        assert_eq!(lease.chunk(10, 9).await, Err(PlaybackError::InvalidInput));
        assert_eq!(
            lease.chunk(0, bytes.len() as u64).await,
            Err(PlaybackError::InvalidInput)
        );
        store.release(token_from(&path)).unwrap();
        store.release(token_from(&path)).unwrap();
        assert!(matches!(
            store.lease(token_from(&path)),
            Err(PlaybackError::Expired)
        ));
        assert_eq!(lease.chunk(0, 15).await.unwrap(), bytes[..16]); // Release does not destroy an active read.
        drop(lease);
        assert_eq!(store.inner.budget.load(Ordering::Acquire), 0);
    }
}

#[tokio::test]
async fn guarded_candidates_use_the_allowlist_for_initial_and_redirected_requests() {
    let private_temp = Temp::new();
    let private = MediaStore::new(&private_temp.0).unwrap();
    let candidate =
        MediaRepresentation::new("https://127.0.0.1/private".into(), None, "hevc".into(), 720);
    assert!(matches!(
        private
            .prepare_with_policy(
                &candidate,
                &MediaNetworkPolicy::allowlisted(["media.example.invalid"], false),
            )
            .await,
        Err(PlaybackError::NetworkDenied)
    ));

    let bytes = mp4::tests::fixture(false, false);
    let server = origin_server(bytes.clone(), Mode::Range).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let policy = MediaNetworkPolicy::allowlisted(["media.example.invalid"], true);
    let prepared = store
        .prepare_with_policy(model().select(&request()).unwrap(), &policy)
        .await
        .unwrap();
    let path = store.publish(prepared).unwrap();
    let lease = store.lease(token_from(&path)).unwrap();
    assert_eq!(lease.chunk(0, 15).await.unwrap(), bytes[..16]);

    let redirected = origin_server(bytes, Mode::Redirect).await;
    let redirect_temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&redirect_temp.0, &redirected.origin).unwrap();
    assert!(matches!(
        store
            .prepare_with_policy(model().select(&request()).unwrap(), &policy)
            .await,
        Err(PlaybackError::NetworkDenied)
    ));
}

#[tokio::test]
async fn changed_representation_invalidates_handle_instead_of_mixing_versions() {
    let bytes = mp4::tests::fixture(false, false);
    let length = bytes.len() as u64;
    let server = origin_server(bytes, Mode::Changed).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let model = model();
    let ready = store
        .prepare(model.select(&request()).unwrap())
        .await
        .unwrap();
    let path = store.publish(ready).unwrap();
    let lease = store.lease(token_from(&path)).unwrap();
    assert_eq!(
        lease.chunk(length - 1, length - 1).await,
        Err(PlaybackError::MediaChanged)
    );
    assert_eq!(lease.chunk(0, 15).await, Err(PlaybackError::Expired));
    assert!(matches!(
        store.lease(token_from(&path)),
        Err(PlaybackError::Expired)
    ));
}

#[tokio::test]
async fn one_truncated_range_is_retried_once() {
    let bytes = mp4::tests::fixture(false, false);
    let server = origin_server(bytes.clone(), Mode::TruncatedOnce).await;
    let url = Url::parse(&format!("{}video", server.origin)).unwrap();
    let start = 0;
    let end = 15;
    let before = server.requests.load(Ordering::SeqCst);
    server.truncate.store(true, Ordering::SeqCst);
    let client = crate::http::client_builder().build().unwrap();
    let got = read_range_with_retry(
        MediaTransport {
            http: &client,
            guard: None,
        },
        &url,
        start,
        end,
        bytes.len() as u64,
        "\"v1\"",
    )
    .await
    .unwrap();
    assert_eq!(got, bytes[..16]);
    assert_eq!(server.requests.load(Ordering::SeqCst), before + 2);
}

#[tokio::test]
async fn bad_origins_never_publish_or_leave_partial_files() {
    for mode in [Mode::Wrong, Mode::Truncated, Mode::Redirect, Mode::Encoding] {
        let server = origin_server(mp4::tests::fixture(false, false), mode).await;
        let temp = Temp::new();
        let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
        let model = model();
        assert!(
            store
                .prepare(model.select(&request()).unwrap())
                .await
                .is_err()
        );
        assert!(store.inner.entries.lock().unwrap().is_empty());
        assert_eq!(store.inner.budget.load(Ordering::Acquire), 0);
        assert_eq!(
            fs::read_dir(&store.inner.directory.path).unwrap().count(),
            1
        );
        assert_eq!(
            server.requests.load(Ordering::SeqCst),
            if matches!(mode, Mode::Encoding) { 2 } else { 1 }
        );
    }
}

#[tokio::test]
async fn full_size_limit_storage_and_cross_instance_boundaries() {
    let temp = Temp::new();
    let server = origin_server(mp4::tests::fixture(false, false), Mode::Oversized).await;
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let model = model();
    // A separately prepared full response is rejected before its oversized body is read.
    assert_eq!(
        store.prepare(model.select(&request()).unwrap()).await.err(),
        Some(PlaybackError::MediaTooLarge)
    );
    fs::write(temp.0.join("not-directory"), b"history").unwrap();
    assert!(matches!(
        MediaStore::new(&temp.0.join("not-directory")),
        Err(PlaybackError::Storage)
    ));
    let other = MediaStore::new(&temp.0).unwrap();
    assert!(store.inner.directory.path.exists());
    let server2 = origin_server(mp4::tests::fixture(false, false), Mode::Full).await;
    let third = MediaStore::for_loopback_tests(&temp.0, &server2.origin).unwrap();
    let prepared = third
        .prepare(model.select(&request()).unwrap())
        .await
        .unwrap();
    assert_eq!(
        store.publish(prepared).unwrap_err(),
        PlaybackError::InvalidInput
    );
    drop(other);
}

#[tokio::test]
async fn last_prepare_cancellation_reclaims_file_budget_and_permit() {
    let server = origin_server(mp4::tests::fixture(false, false), Mode::SlowFull).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let cloned = store.clone();
    let task = tokio::spawn(async move {
        let model = model();
        cloned.prepare(model.select(&request()).unwrap()).await
    });
    timeout(Duration::from_secs(2), server.started.notified())
        .await
        .unwrap();
    task.abort();
    let _ = task.await;
    assert_eq!(store.inner.preparing.available_permits(), 2);
    assert_eq!(store.inner.budget.load(Ordering::Acquire), 0);
    assert_eq!(
        fs::read_dir(&store.inner.directory.path).unwrap().count(),
        1
    );
}

#[tokio::test]
async fn preparation_capacity_is_two_and_close_discards_pending_results() {
    let server = origin_server(mp4::tests::fixture(false, false), Mode::SlowRange).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let mut tasks = Vec::new();
    for _ in 0..2 {
        let store = store.clone();
        tasks.push(tokio::spawn(async move {
            let model = model();
            store.prepare(model.select(&request()).unwrap()).await
        }));
        timeout(Duration::from_secs(2), server.started.notified())
            .await
            .unwrap();
    }
    let model = model();
    assert_eq!(
        store.prepare(model.select(&request()).unwrap()).await.err(),
        Some(PlaybackError::Capacity)
    );
    store.close();
    assert_eq!(
        store.prepare(model.select(&request()).unwrap()).await.err(),
        Some(PlaybackError::Expired)
    );
    for task in tasks {
        task.abort();
        let _ = task.await;
    }
    assert_eq!(store.inner.preparing.available_permits(), 2);
}

#[tokio::test]
async fn opaque_handles_expiration_eviction_and_active_leases() {
    let server = origin_server(mp4::tests::fixture(false, false), Mode::Full).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let model = model();
    let prepared = store
        .prepare(model.select(&request()).unwrap())
        .await
        .unwrap();
    let mut paths = Vec::new();
    let mut leases = Vec::new();
    for _ in 0..MAX_HANDLES {
        let path = store.publish(prepared.clone()).unwrap();
        leases.push(store.lease(token_from(&path)).unwrap());
        paths.push(path);
    }
    assert_eq!(
        store.publish(prepared.clone()).unwrap_err(),
        PlaybackError::Capacity
    );
    for token in [
        "../../history.sqlite",
        "https://example.invalid",
        "",
        &"0".repeat(64),
    ] {
        assert!(store.lease(token).is_err());
    }
    assert_eq!(server.requests.load(Ordering::SeqCst), 2);
    // All handles share this representation; no active resource may be evicted.
    drop(leases);
    let fresh = store.publish(prepared.clone()).unwrap();
    assert_eq!(store.inner.entries.lock().unwrap().len(), MAX_HANDLES);
    {
        let mut entries = store.inner.entries.lock().unwrap();
        for e in entries.values_mut() {
            e.accessed = Instant::now() - IDLE - Duration::from_secs(1);
        }
        prune(&mut entries);
        assert!(entries.is_empty());
    }
    assert!(store.lease(token_from(&fresh)).is_err());
    drop(prepared);
    assert_eq!(store.inner.budget.load(Ordering::Acquire), 0);
    let directory = store.inner.directory.path.clone();
    store.close();
    drop(store);
    tokio::task::yield_now().await;
    assert!(!directory.exists());
}

#[test]
fn registry_contention_fails_without_reclaiming_live_media_and_retries_after_release() {
    let temp = Temp::new();
    let live = MediaStore::new(&temp.0).unwrap();
    let registry = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .open(temp.0.join("media/.instances.lock"))
        .unwrap();
    try_lock(&registry).unwrap();
    assert!(matches!(
        MediaStore::new(&temp.0),
        Err(PlaybackError::Capacity)
    ));
    assert!(live.inner.directory.path.exists());
    drop(registry);
    let next = MediaStore::new(&temp.0).unwrap();
    assert!(live.inner.directory.path.exists());
    assert!(next.inner.directory.path.exists());
}

#[test]
fn stale_cleanup_never_deletes_live_or_unrelated_directories_and_budget_is_atomic() {
    let temp = Temp::new();
    let base = temp.0.join("media");
    fs::create_dir(&base).unwrap();
    let stale = base.join(format!("nsh-{}", "a".repeat(64)));
    fs::create_dir(&stale).unwrap();
    fs::write(stale.join("lease"), b"").unwrap();
    fs::write(stale.join("partial.mp4"), b"partial").unwrap();
    let unrelated = base.join("legacy");
    fs::create_dir(&unrelated).unwrap();
    fs::write(unrelated.join("history"), b"keep").unwrap();
    let first = MediaStore::new(&temp.0).unwrap();
    let second = MediaStore::new(&temp.0).unwrap();
    assert!(!stale.exists());
    assert!(first.inner.directory.path.exists());
    assert!(second.inner.directory.path.exists());
    assert!(unrelated.join("history").exists());
    let total = Arc::new(AtomicU64::new(0));
    let mut a = Budget {
        total: total.clone(),
        bytes: 0,
    };
    let mut b = Budget {
        total: total.clone(),
        bytes: 0,
    };
    a.grow(MAX_CACHE - 1).unwrap();
    b.grow(1).unwrap();
    assert_eq!(b.grow(1), Err(PlaybackError::Capacity));
    drop(a);
    b.grow(MAX_CACHE - 1).unwrap();
    drop(b);
    assert_eq!(total.load(Ordering::Acquire), 0);
}

#[tokio::test]
async fn whole_sample_cenc_is_patched_and_decrypted_on_both_paths() {
    let key = [
        0x2b, 0x7e, 0x15, 0x16, 0x28, 0xae, 0xd2, 0xa6, 0xab, 0xf7, 0x15, 0x88, 0x09, 0xcf, 0x4f,
        0x3c,
    ];
    for mode in [Mode::Range, Mode::Full] {
        let mut bytes = mp4::tests::fixture(true, false);
        let end = mp4::prefix_end(&bytes, bytes.len() as u64)
            .unwrap()
            .unwrap();
        let len = bytes.len() as u64;
        let index = mp4::initialize(&mut bytes[..end], 0, len, Some(&key)).unwrap();
        mp4::transform(&mut bytes, 0, &index.samples, &key).unwrap();
        let server = origin_server(mp4::tests::fixture(true, false), mode).await;
        let temp = Temp::new();
        let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
        let candidate = MediaRepresentation::new(
            "https://media.example.invalid/video?secret=signed".into(),
            Some(key),
            "hevc".into(),
            720,
        );
        let prepared = store.prepare(&candidate).await.unwrap();
        let path = store.publish(prepared).unwrap();
        let lease = store.lease(token_from(&path)).unwrap();
        for start in [0, end - 3, end, end + 9, bytes.len() - 1] {
            let finish = (start + 35).min(bytes.len() - 1);
            assert_eq!(
                lease.chunk(start as u64, finish as u64).await.unwrap(),
                bytes[start..=finish]
            );
        }
    }
}

#[tokio::test]
async fn large_initialization_and_late_moov_use_bounded_separate_paths() {
    let original = mp4::tests::fixture(false, false);
    let moov_end = mp4::prefix_end(&original, original.len() as u64)
        .unwrap()
        .unwrap();
    let ftyp_end = u32::from_be_bytes(original[..4].try_into().unwrap()) as usize;
    let padding = mp4::tests::atom(b"free", &vec![0; PROBE as usize + 100]);
    let mut moov = original[ftyp_end..moov_end].to_vec();
    let size = moov.len() + padding.len();
    moov[..4].copy_from_slice(&(size as u32).to_be_bytes());
    moov.extend_from_slice(&padding);
    let at = moov.windows(4).position(|w| w == b"stco").unwrap() + 12;
    let offset = (ftyp_end + moov.len() + 8) as u32;
    moov[at..at + 4].copy_from_slice(&offset.to_be_bytes());
    let large = [
        &original[..ftyp_end],
        moov.as_slice(),
        &original[moov_end..],
    ]
    .concat();
    let mut late_moov = original[ftyp_end..moov_end].to_vec();
    let at = late_moov.windows(4).position(|w| w == b"stco").unwrap() + 12;
    late_moov[at..at + 4].copy_from_slice(&((ftyp_end + 8) as u32).to_be_bytes());
    let late = [
        &original[..ftyp_end],
        &original[moov_end..],
        late_moov.as_slice(),
    ]
    .concat();
    for bytes in [large, late] {
        let server = origin_server(bytes.clone(), Mode::Range).await;
        let temp = Temp::new();
        let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
        let model = model();
        let ready = store
            .prepare(model.select(&request()).unwrap())
            .await
            .unwrap();
        let path = store.publish(ready).unwrap();
        let lease = store.lease(token_from(&path)).unwrap();
        assert_eq!(lease.chunk(0, bytes.len() as u64 - 1).await.unwrap(), bytes);
        assert!(server.requests.load(Ordering::SeqCst) >= 2);
    }
}

#[tokio::test]
async fn janitor_expires_idle_handles_without_an_incoming_request() {
    let server = origin_server(mp4::tests::fixture(false, false), Mode::Full).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let model = model();
    let ready = store
        .prepare(model.select(&request()).unwrap())
        .await
        .unwrap();
    let path = store.publish(ready).unwrap();
    store
        .inner
        .entries
        .lock()
        .unwrap()
        .get_mut(token_from(&path))
        .unwrap()
        .accessed = Instant::now() - IDLE - Duration::from_secs(1);
    timeout(Duration::from_secs(2), async {
        loop {
            if store.inner.entries.lock().unwrap().is_empty() {
                break;
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap();
    assert_eq!(store.inner.budget.load(Ordering::Acquire), 0);
}

#[tokio::test]
async fn fixture_paths_cannot_replace_the_loopback_authority() {
    let server = origin_server(mp4::tests::fixture(false, false), Mode::Range).await;
    let temp = Temp::new();
    let store = MediaStore::for_loopback_tests(&temp.0, &server.origin).unwrap();
    let candidate = MediaRepresentation::new(
        "https://media.example.invalid//example.invalid/video".into(),
        None,
        "hevc".into(),
        720,
    );
    assert!(store.prepare(&candidate).await.is_ok());
    assert_eq!(server.requests.load(Ordering::SeqCst), 1);
    for origin in [
        "https://127.0.0.1/",
        "http://localhost/",
        "http://127.0.0.1/x",
        "http://127.0.0.1/?target=x",
    ] {
        assert!(MediaStore::for_loopback_tests(&temp.0, origin).is_err());
    }
}
