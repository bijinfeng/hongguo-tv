use hongguo_provider_runtime::providers::ProviderError;
use reqwest::{
    Client, Method, Url,
    header::{ACCEPT, CONTENT_TYPE, HeaderMap, HeaderName, HeaderValue, LOCATION, USER_AGENT},
};
use std::{
    collections::BTreeSet,
    net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr},
    sync::Arc,
    time::Duration,
};
use tokio::{
    sync::Semaphore,
    time::{Instant, timeout, timeout_at},
};

const CONNECTIONS: usize = 4;
const REDIRECTS: usize = 4;
const MAX_HEADER_VALUE: usize = 2048;

#[derive(Clone)]
/// Shared allowlist and address validation for plugin and remote Provider requests.
pub struct NetworkGuard {
    domains: Arc<BTreeSet<String>>,
    allow_loopback: bool,
    permits: Arc<Semaphore>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
/// Restricted HTTP methods that declarative plugins may request.
pub enum NetworkMethod {
    /// Read-only request.
    Get,
    /// JSON or XML query request.
    Post,
}

#[derive(Debug)]
/// One bounded request accepted by [`NetworkGuard`].
pub struct NetworkRequest {
    /// Absolute HTTPS URL, or an explicitly allowed loopback test URL.
    pub url: String,
    /// Restricted request method.
    pub method: NetworkMethod,
    /// Allowlisted request headers.
    pub headers: Vec<(String, String)>,
    /// Optional bounded request body.
    pub body: Option<Vec<u8>>,
    /// Maximum accepted response body size.
    pub max_body: usize,
    /// Overall deadline for redirects and body reads.
    pub timeout: Duration,
}

#[derive(Debug)]
/// Bounded response bytes returned by [`NetworkGuard`].
pub struct NetworkResponse {
    /// HTTP status code.
    pub status: u16,
    /// Response body after the configured size limit.
    pub body: Vec<u8>,
}

impl NetworkGuard {
    /// Create a guard for exact or wildcard manifest-declared domains.
    pub fn new(
        domains: impl IntoIterator<Item = String>,
        allow_loopback: bool,
    ) -> Result<Self, ProviderError> {
        let mut allowed = BTreeSet::new();
        for domain in domains {
            if !valid_domain_pattern(&domain) {
                return Err(ProviderError::PluginInvalid);
            }
            allowed.insert(domain);
        }
        if allowed.is_empty() {
            return Err(ProviderError::PluginInvalid);
        }
        Ok(Self {
            domains: Arc::new(allowed),
            allow_loopback,
            permits: Arc::new(Semaphore::new(CONNECTIONS)),
        })
    }

    /// Execute one request while validating every redirect and resolved address.
    pub async fn execute(&self, request: NetworkRequest) -> Result<NetworkResponse, ProviderError> {
        if request.max_body == 0
            || request.max_body > 16 * 1024 * 1024
            || request.timeout.is_zero()
            || request.timeout > Duration::from_secs(30)
            || request.headers.len() > 8
        {
            return Err(ProviderError::InvalidInput);
        }
        let permit = timeout(Duration::from_secs(2), self.permits.acquire())
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(|_| ProviderError::Configuration)?;
        let deadline = Instant::now() + request.timeout;
        let mut method = match request.method {
            NetworkMethod::Get => Method::GET,
            NetworkMethod::Post => Method::POST,
        };
        let mut url = Url::parse(&request.url).map_err(|_| ProviderError::NetworkDenied)?;
        let mut body = request.body;
        let headers = request_headers(&request.headers)?;
        for redirect in 0..=REDIRECTS {
            self.validate_url(&url)?;
            let target = resolve_target(&url, self.allow_loopback).await?;
            let remaining = deadline
                .checked_duration_since(Instant::now())
                .ok_or(ProviderError::Timeout)?;
            let client = self.pinned_client(&url, target, remaining)?;
            let response = timeout_at(
                deadline,
                self.send(
                    &client,
                    method.clone(),
                    url.clone(),
                    &headers,
                    body.as_deref(),
                ),
            )
            .await
            .map_err(|_| ProviderError::Timeout)??;
            if matches!(response.status().as_u16(), 301 | 302 | 303 | 307 | 308) {
                if redirect == REDIRECTS {
                    return Err(ProviderError::NetworkDenied);
                }
                let location = response
                    .headers()
                    .get(LOCATION)
                    .and_then(|value| value.to_str().ok())
                    .ok_or(ProviderError::NetworkDenied)?;
                url = url
                    .join(location)
                    .map_err(|_| ProviderError::NetworkDenied)?;
                if response.status().as_u16() == 303
                    || (matches!(response.status().as_u16(), 301 | 302) && method == Method::POST)
                {
                    method = Method::GET;
                    body = None;
                }
                continue;
            }
            let status = response.status().as_u16();
            let body = read_body(response, request.max_body, deadline).await?;
            drop(permit);
            return Ok(NetworkResponse { status, body });
        }
        Err(ProviderError::NetworkDenied)
    }

    async fn send(
        &self,
        client: &Client,
        method: Method,
        url: Url,
        headers: &HeaderMap,
        body: Option<&[u8]>,
    ) -> Result<reqwest::Response, ProviderError> {
        let mut request = client.request(method, url).headers(headers.clone());
        if let Some(body) = body {
            request = request.body(body.to_vec());
        }
        request.send().await.map_err(network_error)
    }

    /// Validate scheme, credentials, fragment and the Provider's declared domain allowlist.
    pub fn validate_url(&self, url: &Url) -> Result<(), ProviderError> {
        let loopback = url
            .host_str()
            .and_then(|host| host.trim_matches(['[', ']']).parse::<IpAddr>().ok())
            .is_some_and(|ip| ip.is_loopback());
        if !url.username().is_empty()
            || url.password().is_some()
            || url.fragment().is_some()
            || url.port_or_known_default().is_none()
            || (url.scheme() != "https"
                && !(self.allow_loopback && loopback && url.scheme() == "http"))
        {
            return Err(ProviderError::NetworkDenied);
        }
        let host = url.host_str().ok_or(ProviderError::NetworkDenied)?;
        if self.host_allowed(host) {
            Ok(())
        } else {
            Err(ProviderError::NetworkDenied)
        }
    }

    fn host_allowed(&self, host: &str) -> bool {
        let normalized = host.trim_end_matches('.').to_ascii_lowercase();
        if normalized.parse::<IpAddr>().is_ok() {
            return self.allow_loopback
                && normalized
                    .trim_matches(['[', ']'])
                    .parse::<IpAddr>()
                    .is_ok_and(|ip| ip.is_loopback());
        }
        self.domains.iter().any(|pattern| {
            pattern == &normalized
                || pattern
                    .strip_prefix("*.")
                    .is_some_and(|suffix| normalized.ends_with(&format!(".{suffix}")))
        })
    }

    /// Resolve and validate one safe address for a media or API request.
    ///
    /// The caller must pin the supplied client to this target so DNS cannot change between
    /// validation and connection.
    pub async fn resolve_target(&self, url: &Url) -> Result<SocketAddr, ProviderError> {
        self.validate_url(url)?;
        resolve_target(url, self.allow_loopback).await
    }

    /// Build a bounded client pinned to one validated address.
    pub fn pinned_client(
        &self,
        url: &Url,
        target: SocketAddr,
        timeout: Duration,
    ) -> Result<Client, ProviderError> {
        if timeout.is_zero() || timeout > Duration::from_secs(30) {
            return Err(ProviderError::InvalidInput);
        }
        self.validate_url(url)?;
        let mut builder = crate::http::client_builder()
            .http1_only()
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .retry(reqwest::retry::never())
            .connect_timeout(timeout.min(Duration::from_secs(5)))
            .timeout(timeout);
        if let Some(host) = url.host_str()
            && host.parse::<IpAddr>().is_err()
        {
            builder = builder.resolve(host, target);
        }
        builder.build().map_err(|_| ProviderError::Configuration)
    }
}

fn valid_domain_pattern(value: &str) -> bool {
    let value = value.trim();
    if value.is_empty()
        || value.len() > 253
        || value.contains(['/', ':', '@', '?', '#', '\\'])
        || value.chars().any(char::is_control)
    {
        return false;
    }
    let host = value.strip_prefix("*.").unwrap_or(value);
    !host.is_empty()
        && host.split('.').count() >= 2
        && host.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        })
}

fn request_headers(values: &[(String, String)]) -> Result<HeaderMap, ProviderError> {
    let mut headers = HeaderMap::new();
    for (name, value) in values {
        let name =
            HeaderName::from_bytes(name.as_bytes()).map_err(|_| ProviderError::NetworkDenied)?;
        if !matches!(name, ACCEPT | CONTENT_TYPE | USER_AGENT)
            || value.len() > MAX_HEADER_VALUE
            || value.chars().any(char::is_control)
        {
            return Err(ProviderError::NetworkDenied);
        }
        let value = HeaderValue::from_str(value).map_err(|_| ProviderError::NetworkDenied)?;
        headers.append(name, value);
    }
    Ok(headers)
}

async fn resolve_target(url: &Url, allow_loopback: bool) -> Result<SocketAddr, ProviderError> {
    let host = url.host_str().ok_or(ProviderError::NetworkDenied)?;
    let port = url
        .port_or_known_default()
        .ok_or(ProviderError::NetworkDenied)?;
    if let Ok(ip) = host.trim_matches(['[', ']']).parse::<IpAddr>() {
        if safe_address(ip, allow_loopback) {
            return Ok(SocketAddr::new(ip, port));
        }
        return Err(ProviderError::NetworkDenied);
    }
    let mut addresses = tokio::net::lookup_host((host, port))
        .await
        .map_err(|_| ProviderError::Transport)?;
    addresses
        .find(|address| safe_address(address.ip(), allow_loopback))
        .ok_or(ProviderError::NetworkDenied)
}

fn safe_address(ip: IpAddr, allow_loopback: bool) -> bool {
    if ip.is_loopback() {
        return allow_loopback;
    }
    match ip {
        IpAddr::V4(ip) => safe_v4(ip),
        IpAddr::V6(ip) => {
            if let Some(mapped) = ip.to_ipv4_mapped() {
                if mapped.is_loopback() {
                    return allow_loopback;
                }
                return safe_v4(mapped);
            }
            safe_v6(ip)
        }
    }
}

fn safe_v4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    !(a == 0
        || a == 10
        || a == 127
        || a >= 224
        || (a == 100 && (64..=127).contains(&b))
        || (a == 169 && b == 254)
        || (a == 172 && (16..=31).contains(&b))
        || (a == 192 && b == 0 && c == 0)
        || (a == 192 && b == 0 && c == 2)
        || (a == 192 && b == 168)
        || (a == 198 && (b == 18 || b == 19))
        || (a == 198 && b == 51 && c == 100)
        || (a == 203 && b == 0 && c == 113)
        || (a == 192 && b == 31 && c == 196)
        || (a == 192 && b == 52 && c == 193)
        || (a == 192 && b == 175 && c == 48)
        || (a == 198 && b == 51 && c == 100)
        || (a == 203 && b == 0 && c == 113))
}

fn safe_v6(ip: Ipv6Addr) -> bool {
    if let Some(ip) = ip.to_ipv4_mapped() {
        return safe_v4(ip);
    }
    let segments = ip.segments();
    !(ip.is_unspecified()
        || ip.is_loopback()
        || ip.is_multicast()
        || (segments[0] & 0xfe00) == 0xfc00
        || (segments[0] & 0xffc0) == 0xfe80
        || (segments[0] & 0xffc0) == 0xfec0
        || (segments[0] == 0x2001 && segments[1] == 0x0db8))
}

async fn read_body(
    mut response: reqwest::Response,
    limit: usize,
    deadline: Instant,
) -> Result<Vec<u8>, ProviderError> {
    if response
        .content_length()
        .is_some_and(|length| length > limit as u64)
    {
        return Err(ProviderError::ResponseTooLarge);
    }
    let mut body = Vec::new();
    loop {
        let chunk = timeout_at(deadline, response.chunk())
            .await
            .map_err(|_| ProviderError::Timeout)?
            .map_err(network_error)?;
        let Some(chunk) = chunk else {
            return Ok(body);
        };
        if chunk.len() > limit.saturating_sub(body.len()) {
            return Err(ProviderError::ResponseTooLarge);
        }
        body.extend_from_slice(&chunk);
    }
}

fn network_error(error: reqwest::Error) -> ProviderError {
    if error.is_timeout() {
        ProviderError::Timeout
    } else if error.is_redirect() {
        ProviderError::NetworkDenied
    } else {
        ProviderError::Transport
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    async fn serve(response: &'static [u8]) -> (String, tokio::task::JoinHandle<()>) {
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let task = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = [0_u8; 4096];
            let _ = socket.read(&mut request).await;
            socket.write_all(response).await.unwrap();
        });
        (format!("http://{address}/"), task)
    }

    fn request(url: String, max_body: usize) -> NetworkRequest {
        NetworkRequest {
            url,
            method: NetworkMethod::Get,
            headers: vec![],
            body: None,
            max_body,
            timeout: Duration::from_secs(3),
        }
    }

    #[test]
    fn domain_and_address_rules_reject_public_http_private_and_credentials() {
        let guard = NetworkGuard::new(["api.example.com".into()], false).unwrap();
        assert!(
            guard
                .validate_url(&Url::parse("https://api.example.com/search").unwrap())
                .is_ok()
        );
        for value in [
            "http://api.example.com/search",
            "https://user@api.example.com/search",
            "https://api.example.com/search#fragment",
            "https://other.example.com/search",
            "https://10.0.0.1/search",
        ] {
            assert_eq!(
                guard.validate_url(&Url::parse(value).unwrap()),
                Err(ProviderError::NetworkDenied)
            );
        }
        assert!(!safe_address("127.0.0.1".parse().unwrap(), false));
        assert!(!safe_address("192.168.1.1".parse().unwrap(), true));
        assert!(!safe_address("169.254.1.1".parse().unwrap(), true));
        assert!(safe_address("8.8.8.8".parse().unwrap(), false));
    }

    #[tokio::test]
    async fn loopback_is_available_only_to_explicit_fixture_mode() {
        let response = b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}";
        let (url, server) = serve(response).await;
        let denied = NetworkGuard::new(["127.0.0.1".into()], false).unwrap();
        assert_eq!(
            denied
                .execute(request(url.clone(), 1024))
                .await
                .unwrap_err(),
            ProviderError::NetworkDenied
        );
        let allowed = NetworkGuard::new(["127.0.0.1".into()], true).unwrap();
        let reply = allowed.execute(request(url, 1024)).await.unwrap();
        assert_eq!(reply.status, 200);
        assert_eq!(reply.body, b"{}");
        server.await.unwrap();
    }

    #[test]
    fn header_allowlist_rejects_credentials_and_control_characters() {
        for (name, value) in [
            ("cookie", "session=secret"),
            ("authorization", "Bearer secret"),
            ("host", "evil.example"),
            ("x-forwarded-for", "127.0.0.1"),
            ("accept", "text/plain\r\nX-Injected: 1"),
        ] {
            assert_eq!(
                request_headers(&[(name.into(), value.into())]).unwrap_err(),
                ProviderError::NetworkDenied,
                "{name}"
            );
        }
        let headers = request_headers(&[
            ("accept".into(), "application/json".into()),
            ("content-type".into(), "application/json".into()),
            ("user-agent".into(), "hongguo-plugin/1".into()),
        ])
        .unwrap();
        assert_eq!(headers.len(), 3);
    }

    #[test]
    fn private_and_mapped_addresses_are_rejected() {
        for value in [
            "0.0.0.0",
            "10.0.0.1",
            "100.64.0.1",
            "127.0.0.1",
            "169.254.169.254",
            "172.16.0.1",
            "192.0.2.1",
            "192.168.1.1",
            "198.18.0.1",
            "224.0.0.1",
            "255.255.255.255",
        ] {
            let ip = value.parse::<IpAddr>().unwrap();
            assert!(!safe_address(ip, false), "{value}");
        }
        for value in ["::", "fd00::1", "fe80::1", "ff02::1", "::ffff:10.0.0.1"] {
            let ip = value.parse::<IpAddr>().unwrap();
            assert!(!safe_address(ip, false), "{value}");
            assert!(!safe_address(ip, true), "{value}");
        }
        for value in ["::1", "127.0.0.1", "::ffff:127.0.0.1"] {
            let ip = value.parse::<IpAddr>().unwrap();
            assert!(!safe_address(ip, false), "{value}");
            assert!(safe_address(ip, true), "{value}");
        }
        assert!(safe_address("8.8.8.8".parse().unwrap(), false));
    }

    #[tokio::test]
    async fn cross_origin_redirect_and_deadline_are_rejected() {
        let redirect = b"HTTP/1.1 302 Found\r\nLocation: https://evil.example/escape\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        let (url, server) = serve(redirect).await;
        let guard = NetworkGuard::new(["127.0.0.1".into()], true).unwrap();
        assert_eq!(
            guard.execute(request(url, 1024)).await.unwrap_err(),
            ProviderError::NetworkDenied
        );
        server.await.unwrap();

        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let task = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = [0_u8; 4096];
            let _ = socket.read(&mut request).await;
            tokio::time::sleep(Duration::from_secs(2)).await;
            let _ = socket
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}")
                .await;
        });
        let mut slow = request(format!("http://{address}/"), 1024);
        slow.timeout = Duration::from_millis(80);
        assert_eq!(
            guard.execute(slow).await.unwrap_err(),
            ProviderError::Timeout
        );
        task.abort();
        let _ = task.await;
    }

    #[tokio::test]
    async fn body_limit_and_redirect_loop_are_bounded() {
        let response = b"HTTP/1.1 200 OK\r\nContent-Length: 5\r\nConnection: close\r\n\r\n12345";
        let (url, server) = serve(response).await;
        let guard = NetworkGuard::new(["127.0.0.1".into()], true).unwrap();
        assert_eq!(
            guard.execute(request(url, 4)).await.unwrap_err(),
            ProviderError::ResponseTooLarge
        );
        server.await.unwrap();

        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).await.unwrap();
        let address = listener.local_addr().unwrap();
        let location = format!("http://{address}/loop");
        let served_location = location.clone();
        let task = tokio::spawn(async move {
            for _ in 0..=REDIRECTS {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut request = [0_u8; 4096];
                let _ = socket.read(&mut request).await;
                let response = format!(
                    "HTTP/1.1 302 Found\r\nLocation: {served_location}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                );
                socket.write_all(response.as_bytes()).await.unwrap();
            }
        });
        assert_eq!(
            guard.execute(request(location, 1024)).await.unwrap_err(),
            ProviderError::NetworkDenied
        );
        task.await.unwrap();
    }
}
