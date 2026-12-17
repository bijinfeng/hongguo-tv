use super::*;
use std::sync::atomic::AtomicBool;
use tokio::sync::Mutex as AsyncMutex;

const MAX_PLAYLIST: usize = 1024 * 1024;
const MAX_KEY: usize = 16 * 1024;
const MAX_RESOURCE: usize = 64 * 1024 * 1024;
const MAX_NODES: usize = 4096;

const PLAYLIST_TYPE: &str = "application/vnd.apple.mpegurl";

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub(super) enum HlsResourceKind {
    Playlist,
    Segment,
    Init,
    Key,
}

impl HlsResourceKind {
    fn parse(value: &str) -> Option<Self> {
        match value {
            "playlist" => Some(Self::Playlist),
            "segment" => Some(Self::Segment),
            "init" => Some(Self::Init),
            "key" => Some(Self::Key),
            _ => None,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Playlist => "playlist",
            Self::Segment => "segment",
            Self::Init => "init",
            Self::Key => "key",
        }
    }

    fn limit(self) -> usize {
        match self {
            Self::Playlist => MAX_PLAYLIST,
            Self::Key => MAX_KEY,
            Self::Segment | Self::Init => MAX_RESOURCE,
        }
    }
}

struct HlsNode {
    kind: HlsResourceKind,
    suffix: &'static str,
    url: Url,
    cached: AsyncMutex<Option<Arc<Cached>>>,
}

struct Cached {
    content: NodeContent,
    content_type: &'static str,
    _budget: Budget,
}

enum NodeContent {
    Playlist(Arc<PlaylistTemplate>),
    Bytes(Arc<Vec<u8>>),
}

struct PlaylistTemplate {
    lines: Vec<TemplateLine>,
}

enum TemplateLine {
    Text(String),
    Reference {
        before: String,
        kind: HlsResourceKind,
        id: String,
        suffix: &'static str,
        after: String,
    },
}

impl PlaylistTemplate {
    fn render(&self, root_token: &str) -> Vec<u8> {
        let capacity = self.lines.iter().map(TemplateLine::rendered_size).sum();
        let mut output = String::with_capacity(capacity);
        for line in &self.lines {
            match line {
                TemplateLine::Text(value) => output.push_str(value),
                TemplateLine::Reference {
                    before,
                    kind,
                    id,
                    suffix,
                    after,
                } => {
                    output.push_str(before);
                    output.push_str("/minireel-proxy/media/");
                    output.push_str(root_token);
                    output.push_str("/hls/");
                    output.push_str(kind.as_str());
                    output.push('/');
                    output.push_str(id);
                    output.push_str(suffix);
                    output.push_str(after);
                }
            }
            output.push('\n');
        }
        output.into_bytes()
    }

    fn rendered_size(&self) -> usize {
        self.lines.iter().map(TemplateLine::rendered_size).sum()
    }
}

impl TemplateLine {
    fn rendered_size(&self) -> usize {
        match self {
            Self::Text(value) => value.len() + 1,
            Self::Reference {
                before,
                kind,
                id,
                suffix,
                after,
            } => {
                before.len()
                    + "/minireel-proxy/media/".len()
                    + 64
                    + "/hls/".len()
                    + kind.as_str().len()
                    + 1
                    + id.len()
                    + suffix.len()
                    + after.len()
                    + 1
            }
        }
    }
}

struct Graph {
    nodes: HashMap<String, Arc<HlsNode>>,
    identities: HashMap<(HlsResourceKind, String, &'static str), String>,
}

pub(super) struct HlsSession {
    http: Client,
    fixture: Option<Url>,
    guard: Option<NetworkGuard>,
    closed: Arc<AtomicBool>,
    budget: Arc<AtomicU64>,
    valid: AtomicBool,
    graph: Mutex<Graph>,
    root: std::sync::RwLock<Option<Arc<PlaylistTemplate>>>,
    fetching: Semaphore,
}

/// Child HLS resource bound to one live root playback handle.
pub struct HlsLease {
    root: MediaLease,
    session: Arc<HlsSession>,
    node: Arc<HlsNode>,
}

impl HlsLease {
    /// Read one lazy HLS resource through the root handle that authorized it.
    pub async fn read(&self) -> Result<HlsResource, PlaybackError> {
        let cached = self.session.load_node(self.node.clone()).await?;
        match &cached.content {
            NodeContent::Playlist(template) => Ok(HlsResource {
                bytes: Arc::new(template.render(&self.root.token)),
                content_type: PLAYLIST_TYPE,
            }),
            NodeContent::Bytes(bytes) => Ok(HlsResource {
                bytes: bytes.clone(),
                content_type: cached.content_type,
            }),
        }
    }
}

impl HlsSession {
    pub(super) async fn prepare(
        http: Client,
        fixture: Option<Url>,
        guard: Option<NetworkGuard>,
        closed: Arc<AtomicBool>,
        budget: Arc<AtomicU64>,
        root_url: Url,
    ) -> Result<Arc<Self>, PlaybackError> {
        let root = Arc::new(HlsNode {
            kind: HlsResourceKind::Playlist,
            suffix: ".m3u8",
            url: root_url.clone(),
            cached: AsyncMutex::new(None),
        });
        let mut nodes = HashMap::new();
        nodes.insert("root".into(), root);
        let session = Arc::new(Self {
            http,
            fixture,
            guard,
            closed,
            budget,
            valid: AtomicBool::new(true),
            graph: Mutex::new(Graph {
                nodes,
                identities: HashMap::new(),
            }),
            root: std::sync::RwLock::new(None),
            fetching: Semaphore::new(4),
        });
        let cached = session
            .load_node(session.node("root").ok_or(PlaybackError::Configuration)?)
            .await?;
        let NodeContent::Playlist(template) = &cached.content else {
            return Err(PlaybackError::InvalidMedia);
        };
        *session
            .root
            .write()
            .map_err(|_| PlaybackError::Configuration)? = Some(template.clone());
        Ok(session)
    }

    pub(super) fn root_size(&self) -> Result<u64, PlaybackError> {
        let root = self
            .root
            .read()
            .map_err(|_| PlaybackError::Configuration)?
            .as_ref()
            .cloned()
            .ok_or(PlaybackError::Configuration)?;
        Ok(root.rendered_size() as u64)
    }

    pub(super) fn root_chunk(
        &self,
        token: &str,
        start: u64,
        end: u64,
    ) -> Result<Vec<u8>, PlaybackError> {
        let root = self
            .root
            .read()
            .map_err(|_| PlaybackError::Configuration)?
            .clone()
            .ok_or(PlaybackError::Configuration)?;
        let bytes = root.render(token);
        bytes
            .get(start as usize..=end as usize)
            .map(<[u8]>::to_vec)
            .ok_or(PlaybackError::InvalidInput)
    }

    pub(super) fn lease(
        self: &Arc<Self>,
        root: MediaLease,
        kind: &str,
        id: &str,
    ) -> Result<HlsLease, PlaybackError> {
        let kind = HlsResourceKind::parse(kind).ok_or(PlaybackError::InvalidInput)?;
        if id.len() < 64 {
            return Err(PlaybackError::Expired);
        }
        let (id, suffix) = id.split_at(64);
        if !valid_token(id) {
            return Err(PlaybackError::Expired);
        }
        let node = self.node(id).ok_or(PlaybackError::Expired)?;
        if node.kind != kind || node.suffix != suffix {
            return Err(PlaybackError::Expired);
        }
        Ok(HlsLease {
            root,
            session: self.clone(),
            node,
        })
    }

    fn node(&self, id: &str) -> Option<Arc<HlsNode>> {
        self.graph
            .lock()
            .ok()
            .and_then(|graph| graph.nodes.get(id).cloned())
    }

    fn bind(
        &self,
        kind: HlsResourceKind,
        url: Url,
        suffix: &'static str,
    ) -> Result<String, PlaybackError> {
        let identity = (kind, url.as_str().to_owned(), suffix);
        let mut graph = self
            .graph
            .lock()
            .map_err(|_| PlaybackError::Configuration)?;
        if let Some(id) = graph.identities.get(&identity) {
            return Ok(id.clone());
        }
        if graph.nodes.len() >= MAX_NODES {
            return Err(PlaybackError::Capacity);
        }
        let id = loop {
            let candidate = token()?;
            if !graph.nodes.contains_key(&candidate) {
                break candidate;
            }
        };
        graph.nodes.insert(
            id.clone(),
            Arc::new(HlsNode {
                kind,
                suffix,
                url,
                cached: AsyncMutex::new(None),
            }),
        );
        graph.identities.insert(identity, id.clone());
        Ok(id)
    }

    async fn load_node(self: &Arc<Self>, node: Arc<HlsNode>) -> Result<Arc<Cached>, PlaybackError> {
        if self.closed.load(Ordering::Acquire) || !self.valid.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        let mut cached = node.cached.lock().await;
        if let Some(value) = cached.as_ref() {
            return Ok(value.clone());
        }
        let _permit = self
            .fetching
            .try_acquire()
            .map_err(|_| PlaybackError::Capacity)?;
        let mut budget = Budget {
            total: self.budget.clone(),
            bytes: 0,
        };
        let fetched = self.fetch_raw(&node, &mut budget).await?;
        let (content, content_type) = match node.kind {
            HlsResourceKind::Playlist => {
                let base = if self.fixture.is_some() {
                    &node.url
                } else {
                    &fetched.resolved
                };
                (
                    NodeContent::Playlist(Arc::new(self.rewrite(&fetched.bytes, base)?)),
                    PLAYLIST_TYPE,
                )
            }
            HlsResourceKind::Key => (
                NodeContent::Bytes(Arc::new(fetched.bytes)),
                "application/octet-stream",
            ),
            HlsResourceKind::Segment | HlsResourceKind::Init => (
                NodeContent::Bytes(Arc::new(fetched.bytes)),
                allowed_content_type(&fetched.content_type, node.kind),
            ),
        };
        let size = match &content {
            NodeContent::Playlist(template) => template.rendered_size(),
            NodeContent::Bytes(bytes) => bytes.len(),
        } as u64;
        if size > budget.bytes {
            budget.grow(size - budget.bytes)?;
        }
        if self.closed.load(Ordering::Acquire) {
            return Err(PlaybackError::Expired);
        }
        let value = Arc::new(Cached {
            content,
            content_type,
            _budget: budget,
        });
        *cached = Some(value.clone());
        Ok(value)
    }

    async fn fetch_raw(
        &self,
        node: &HlsNode,
        budget: &mut Budget,
    ) -> Result<Fetched, PlaybackError> {
        let request_url = self.request_url(&node.url)?;
        let transport = MediaTransport {
            http: &self.http,
            guard: self.guard.as_ref(),
        };
        let (mut response, resolved) = media_response(transport, &request_url, None, None).await?;
        if matches!(response.status().as_u16(), 401 | 403) {
            return Err(PlaybackError::AccessDenied);
        }
        if response.status().as_u16() != 200 {
            return Err(PlaybackError::Transport);
        }
        if has_unsupported_content_encoding(response.headers()) {
            return Err(PlaybackError::InvalidMedia);
        }
        let limit = node.kind.limit();
        let declared = response.content_length();
        if declared.is_some_and(|length| length > limit as u64) {
            return Err(PlaybackError::MediaTooLarge);
        }
        let content_type = response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        let mut bytes = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(network_error)? {
            if self.closed.load(Ordering::Acquire) {
                return Err(PlaybackError::Expired);
            }
            if chunk.len() > limit - bytes.len() {
                return Err(PlaybackError::MediaTooLarge);
            }
            budget.grow(chunk.len() as u64)?;
            bytes.extend_from_slice(&chunk);
        }
        if bytes.is_empty() || declared.is_some_and(|length| length != bytes.len() as u64) {
            return Err(PlaybackError::InvalidMedia);
        }
        Ok(Fetched {
            bytes,
            resolved,
            content_type,
        })
    }

    fn request_url(&self, url: &Url) -> Result<Url, PlaybackError> {
        let Some(origin) = &self.fixture else {
            return Ok(url.clone());
        };
        let mut target = origin.clone();
        target.set_path(url.path());
        target.set_query(url.query());
        Ok(target)
    }

    fn rewrite(&self, bytes: &[u8], base: &Url) -> Result<PlaylistTemplate, PlaybackError> {
        let text = std::str::from_utf8(bytes).map_err(|_| PlaybackError::InvalidMedia)?;
        let text = text.strip_prefix('\u{feff}').unwrap_or(text);
        let mut lines = Vec::new();
        let mut header = false;
        let mut master = false;
        let mut segment = false;
        let mut ended = false;
        let mut variant = false;
        let mut segment_suffix = ".ts";
        for raw in text.lines() {
            let line = raw.trim_end_matches('\r');
            if line.chars().any(char::is_control) {
                return Err(PlaybackError::InvalidMedia);
            }
            if line == "#EXTM3U" {
                header = true;
                lines.push(TemplateLine::Text(line.into()));
                continue;
            }
            if line.starts_with("#EXT-X-DEFINE:") {
                return Err(PlaybackError::UnsupportedMediaKind);
            }
            if line.starts_with("#EXT-X-STREAM-INF:") {
                variant = true;
                lines.push(TemplateLine::Text(line.into()));
                continue;
            }
            if line.starts_with("#EXT-X-MEDIA:") {
                lines.push(if uri_attribute(line).is_some() {
                    master = true;
                    self.rewrite_uri_attribute(
                        line,
                        base,
                        HlsResourceKind::Playlist,
                        segment_suffix,
                    )?
                } else {
                    TemplateLine::Text(line.into())
                });
                continue;
            }
            if line.starts_with("#EXT-X-I-FRAME-STREAM-INF:") {
                master = true;
                lines.push(self.rewrite_uri_attribute(
                    line,
                    base,
                    HlsResourceKind::Playlist,
                    segment_suffix,
                )?);
                continue;
            }
            if line.starts_with("#EXT-X-MAP:") {
                segment_suffix = ".m4s";
                lines.push(self.rewrite_uri_attribute(
                    line,
                    base,
                    HlsResourceKind::Init,
                    segment_suffix,
                )?);
                continue;
            }
            if line.starts_with("#EXT-X-KEY:") || line.starts_with("#EXT-X-SESSION-KEY:") {
                lines.push(self.rewrite_key(line, base, segment_suffix)?);
                continue;
            }
            if line == "#EXT-X-ENDLIST" {
                ended = true;
                lines.push(TemplateLine::Text(line.into()));
                continue;
            }
            if line.starts_with("#EXTINF:") {
                segment = true;
                lines.push(TemplateLine::Text(line.into()));
                continue;
            }
            if line.starts_with('#') {
                if contains_uri_attribute(line) {
                    return Err(PlaybackError::UnsupportedMediaKind);
                }
                lines.push(TemplateLine::Text(line.into()));
                continue;
            }
            if line.trim().is_empty() {
                lines.push(TemplateLine::Text(String::new()));
                continue;
            }
            let kind = if variant {
                variant = false;
                master = true;
                HlsResourceKind::Playlist
            } else {
                HlsResourceKind::Segment
            };
            let (id, suffix) = self.bind_child(kind, base, line, segment_suffix)?;
            lines.push(TemplateLine::Reference {
                before: String::new(),
                kind,
                id,
                suffix,
                after: String::new(),
            });
        }
        if !header || variant || (!master && !ended) || (!master && !segment) {
            return Err(PlaybackError::UnsupportedMediaKind);
        }
        Ok(PlaylistTemplate { lines })
    }

    fn rewrite_uri_attribute(
        &self,
        line: &str,
        base: &Url,
        kind: HlsResourceKind,
        segment_suffix: &'static str,
    ) -> Result<TemplateLine, PlaybackError> {
        attribute_map(line.split_once(':').ok_or(PlaybackError::InvalidMedia)?.1)?;
        let (start, end, value) = uri_attribute(line).ok_or(PlaybackError::InvalidMedia)?;
        let (id, suffix) = self.bind_child(kind, base, &value, segment_suffix)?;
        Ok(TemplateLine::Reference {
            before: line[..start].into(),
            kind,
            id,
            suffix,
            after: line[end..].into(),
        })
    }

    fn rewrite_key(
        &self,
        line: &str,
        base: &Url,
        segment_suffix: &'static str,
    ) -> Result<TemplateLine, PlaybackError> {
        let attributes = attribute_map(line.split_once(':').ok_or(PlaybackError::InvalidMedia)?.1)?;
        let method = attributes
            .iter()
            .find(|(name, _)| name == "METHOD")
            .map(|(_, value)| value.as_str())
            .ok_or(PlaybackError::InvalidMedia)?;
        if method == "NONE" {
            if attributes.iter().any(|(name, _)| name == "URI") {
                return Err(PlaybackError::InvalidMedia);
            }
            return Ok(TemplateLine::Text(line.into()));
        }
        if method != "AES-128"
            || attributes
                .iter()
                .find(|(name, _)| name == "KEYFORMAT")
                .is_some_and(|(_, value)| value != "identity")
        {
            return Err(PlaybackError::UnsupportedMediaKind);
        }
        self.rewrite_uri_attribute(line, base, HlsResourceKind::Key, segment_suffix)
    }

    fn bind_child(
        &self,
        kind: HlsResourceKind,
        base: &Url,
        raw: &str,
        segment_suffix: &'static str,
    ) -> Result<(String, &'static str), PlaybackError> {
        if raw.is_empty() || raw.len() > 16 * 1024 || raw.chars().any(char::is_control) {
            return Err(PlaybackError::InvalidMedia);
        }
        let url = base.join(raw).map_err(|_| PlaybackError::InvalidMedia)?;
        parse_media_url(url.as_str()).map_err(|_| PlaybackError::NetworkDenied)?;
        if let Some(guard) = &self.guard {
            guard.validate_url(&url).map_err(media_network_error)?;
        }
        let suffix = match kind {
            HlsResourceKind::Playlist => ".m3u8",
            HlsResourceKind::Init => ".mp4",
            HlsResourceKind::Key => "",
            HlsResourceKind::Segment => media_suffix(&url, segment_suffix),
        };
        Ok((self.bind(kind, url, suffix)?, suffix))
    }
}

struct Fetched {
    bytes: Vec<u8>,
    resolved: Url,
    content_type: String,
}

fn contains_uri_attribute(line: &str) -> bool {
    let Some((_, attributes)) = line.split_once(':') else {
        return false;
    };
    match attribute_map(attributes) {
        Ok(values) => values
            .iter()
            .any(|(name, _)| name.eq_ignore_ascii_case("URI")),
        Err(_) => attributes.to_ascii_uppercase().contains("URI"),
    }
}

fn uri_attribute(line: &str) -> Option<(usize, usize, String)> {
    let colon = line.find(':')?;
    let attributes = &line[colon + 1..];
    let mut start = 0;
    let mut quoted = false;
    for (index, byte) in attributes.bytes().enumerate() {
        match byte {
            b'"' => quoted = !quoted,
            b',' if !quoted => {
                if let Some(found) = uri_in_part(attributes, start, index) {
                    return Some((colon + 1 + found.0, colon + 1 + found.1, found.2));
                }
                start = index + 1;
            }
            _ => {}
        }
    }
    uri_in_part(attributes, start, attributes.len())
        .map(|(begin, end, value)| (colon + 1 + begin, colon + 1 + end, value))
}

fn uri_in_part(value: &str, start: usize, end: usize) -> Option<(usize, usize, String)> {
    let part = &value[start..end];
    let (name, raw) = part.split_once('=')?;
    if !name.trim().eq_ignore_ascii_case("URI") {
        return None;
    }
    let quote = start + name.len() + 1;
    if !raw.starts_with('"') || !raw.ends_with('"') || raw.len() < 2 {
        return None;
    }
    Some((quote, start + end - start, raw[1..raw.len() - 1].to_owned()))
}

fn attribute_map(value: &str) -> Result<Vec<(String, String)>, PlaybackError> {
    let mut output: Vec<(String, String)> = Vec::new();
    let mut start = 0;
    let mut quoted = false;
    for (index, byte) in value.bytes().enumerate() {
        match byte {
            b'"' => quoted = !quoted,
            b',' if !quoted => {
                let pair = attribute_pair(&value[start..index])?;
                if output
                    .iter()
                    .any(|(existing, _)| existing.eq_ignore_ascii_case(&pair.0))
                {
                    return Err(PlaybackError::InvalidMedia);
                }
                output.push(pair);
                start = index + 1;
            }
            _ => {}
        }
    }
    if quoted {
        return Err(PlaybackError::InvalidMedia);
    }
    let pair = attribute_pair(&value[start..])?;
    if output
        .iter()
        .any(|(existing, _)| existing.eq_ignore_ascii_case(&pair.0))
    {
        return Err(PlaybackError::InvalidMedia);
    }
    output.push(pair);
    Ok(output)
}

fn attribute_pair(value: &str) -> Result<(String, String), PlaybackError> {
    let (name, value) = value.split_once('=').ok_or(PlaybackError::InvalidMedia)?;
    let name = name.trim();
    let value = value.trim();
    if name.is_empty() || value.is_empty() {
        return Err(PlaybackError::InvalidMedia);
    }
    let value = if value.starts_with('"') && value.ends_with('"') && value.len() >= 2 {
        value[1..value.len() - 1].to_owned()
    } else {
        value.to_owned()
    };
    Ok((name.to_owned(), value))
}

fn media_suffix(url: &Url, fallback: &'static str) -> &'static str {
    let name = url
        .path_segments()
        .and_then(|mut segments| segments.next_back())
        .unwrap_or("");
    let extension = name.rsplit_once('.').map(|(_, value)| value).unwrap_or("");
    if extension.eq_ignore_ascii_case("ts") {
        ".ts"
    } else if extension.eq_ignore_ascii_case("m4s") {
        ".m4s"
    } else if extension.eq_ignore_ascii_case("mp4") {
        ".mp4"
    } else if extension.eq_ignore_ascii_case("m4a") {
        ".m4a"
    } else if extension.eq_ignore_ascii_case("m4v") {
        ".m4v"
    } else if extension.eq_ignore_ascii_case("aac") {
        ".aac"
    } else if extension.eq_ignore_ascii_case("mp3") {
        ".mp3"
    } else if extension.eq_ignore_ascii_case("ac3") {
        ".ac3"
    } else if extension.eq_ignore_ascii_case("vtt") || extension.eq_ignore_ascii_case("webvtt") {
        ".vtt"
    } else {
        fallback
    }
}

fn allowed_content_type(value: &str, kind: HlsResourceKind) -> &'static str {
    match value {
        "video/mp2t" => "video/mp2t",
        "video/mp4" => "video/mp4",
        "audio/mp4" => "audio/mp4",
        "audio/mpeg" | "audio/mp3" => "audio/mpeg",
        "audio/aac" => "audio/aac",
        "application/mp4" => "application/mp4",
        "video/iso.segment" => "video/iso.segment",
        "text/vtt" | "text/webvtt" => "text/vtt",
        _ if kind == HlsResourceKind::Init => "video/mp4",
        _ => "application/octet-stream",
    }
}

fn has_unsupported_content_encoding(headers: &reqwest::header::HeaderMap) -> bool {
    headers
        .get_all(header::CONTENT_ENCODING)
        .iter()
        .any(|value| !value.as_bytes().eq_ignore_ascii_case(b"identity"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn common_hls_segment_types_survive_without_relaying_arbitrary_mime() {
        for (input, expected) in [
            ("video/mp2t", "video/mp2t"),
            ("video/mp4", "video/mp4"),
            ("audio/mp4", "audio/mp4"),
            ("audio/mpeg", "audio/mpeg"),
            ("audio/mp3", "audio/mpeg"),
            ("audio/aac", "audio/aac"),
            ("application/mp4", "application/mp4"),
            ("video/iso.segment", "video/iso.segment"),
            ("text/vtt", "text/vtt"),
            ("text/webvtt", "text/vtt"),
            ("text/html", "application/octet-stream"),
        ] {
            assert_eq!(
                allowed_content_type(input, HlsResourceKind::Segment),
                expected
            );
        }
        assert_eq!(
            allowed_content_type("text/html", HlsResourceKind::Init),
            "video/mp4"
        );
    }

    #[test]
    fn every_content_encoding_value_must_be_identity() {
        let mut headers = reqwest::header::HeaderMap::new();
        assert!(!has_unsupported_content_encoding(&headers));
        headers.insert(header::CONTENT_ENCODING, "identity".parse().unwrap());
        assert!(!has_unsupported_content_encoding(&headers));
        headers.insert(header::CONTENT_ENCODING, "Identity".parse().unwrap());
        assert!(!has_unsupported_content_encoding(&headers));
        headers.insert(header::CONTENT_ENCODING, "gzip".parse().unwrap());
        assert!(has_unsupported_content_encoding(&headers));
        headers.clear();
        headers.append(header::CONTENT_ENCODING, "identity".parse().unwrap());
        headers.append(header::CONTENT_ENCODING, "br".parse().unwrap());
        assert!(has_unsupported_content_encoding(&headers));
    }

    #[test]
    fn media_suffix_keeps_only_generic_player_extensions() {
        let suffix = |value: &str, fallback| media_suffix(&Url::parse(value).unwrap(), fallback);
        assert_eq!(
            suffix(
                "https://media.example.invalid/a/SEGMENT.TS?signed=secret",
                ".ts"
            ),
            ".ts"
        );
        assert_eq!(
            suffix("https://media.example.invalid/a/segment.m4s", ".ts"),
            ".m4s"
        );
        assert_eq!(
            suffix("https://media.example.invalid/a/captions.webvtt", ".ts"),
            ".vtt"
        );
        assert_eq!(
            suffix("https://media.example.invalid/a/private.json", ".m4s"),
            ".m4s"
        );
    }
}
