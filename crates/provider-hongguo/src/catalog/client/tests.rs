use super::*;
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::mpsc,
};

const SEARCH: &str = include_str!("../../../../../contracts/fixtures/catalog/search.input.json");
const APP_SEARCH: &str =
    include_str!("../../../../../contracts/fixtures/catalog/app-search.input.json");
const DETAIL: &str = include_str!("../../../../../contracts/fixtures/catalog/detail.input.html");
const SUGGESTIONS: &str =
    include_str!("../../../../../contracts/fixtures/catalog/suggestions.input.json");

struct Server {
    origin: String,
    requests: mpsc::UnboundedReceiver<String>,
    count: Arc<AtomicUsize>,
    task: tokio::task::JoinHandle<()>,
}
impl Drop for Server {
    fn drop(&mut self) {
        self.task.abort();
    }
}
async fn server(responses: Vec<String>) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let (tx, requests) = mpsc::unbounded_channel();
    let count = Arc::new(AtomicUsize::new(0));
    let captured = count.clone();
    let task = tokio::spawn(async move {
        for response in responses {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = Vec::new();
            let mut byte = [0];
            while !request.ends_with(b"\r\n\r\n") && request.len() < 8192 {
                if socket.read(&mut byte).await.unwrap_or(0) == 0 {
                    break;
                }
                request.push(byte[0]);
            }
            let headers = String::from_utf8_lossy(&request).to_ascii_lowercase();
            if let Some(length) = headers
                .lines()
                .find_map(|line| line.strip_prefix("content-length:"))
                .and_then(|value| value.trim().parse::<usize>().ok())
            {
                let mut body = vec![0; length];
                if socket.read_exact(&mut body).await.is_ok() {
                    request.extend_from_slice(&body);
                }
            }
            captured.fetch_add(1, Ordering::SeqCst);
            tx.send(String::from_utf8_lossy(&request).into_owned())
                .unwrap();
            let _ = socket.write_all(response.as_bytes()).await;
        }
    });
    Server {
        origin,
        requests,
        count,
        task,
    }
}
fn response(status: u16, body: &str, headers: &str) -> String {
    format!(
        "HTTP/1.1 {status} Test\r\nConnection: close\r\nContent-Length: {}\r\n{headers}\r\n{body}",
        body.len()
    )
}
fn query() -> SearchQuery {
    SearchQuery::new("字 &?=+", 0, Some("web")).unwrap()
}
fn client(server: &Server) -> CatalogClient {
    let mut client = CatalogClient::for_loopback_tests(&server.origin).unwrap();
    client.attempt_timeout = Duration::from_millis(150);
    client.total_timeout = Duration::from_millis(400);
    client.retry_delay = Duration::from_millis(5);
    client
}

#[test]
fn production_tls_initializes_and_fixture_origins_are_restricted() {
    assert!(CatalogClient::new().is_ok());
    for origin in [
        "https://evil.test",
        "http://localhost:8080",
        "http://192.168.1.1",
        "http://127.0.0.1:0",
        "http://u:p@127.0.0.1",
        "http://127.0.0.1/path",
        "http://127.0.0.1?x=1",
        "http://127.0.0.1#x",
    ] {
        assert!(
            matches!(
                CatalogClient::for_loopback_tests(origin),
                Err(CatalogError::Configuration)
            ),
            "{origin}"
        );
    }
    assert!(CatalogClient::for_loopback_tests("http://[::1]:1234").is_ok());
}

#[tokio::test]
async fn full_series_detail_uses_the_existing_anonymous_bounded_transport() {
    let input = include_str!("../../../../../contracts/fixtures/catalog/series-detail.input.html");
    let mut server = server(vec![
        response(200, input, "Set-Cookie: private=fixture\r\n"),
        response(200, &upcoming_page("1"), ""),
    ])
    .await;
    let client = client(&server);
    assert_eq!(
        client.series_detail("0", None).await,
        Err(CatalogError::InvalidInput)
    );
    assert_eq!(
        client.series_detail("1", Some("1003")).await,
        Err(CatalogError::UnsupportedContent)
    );
    assert_eq!(server.count.load(Ordering::SeqCst), 0);
    let result = client
        .series_detail("7690163276214176792", None)
        .await
        .unwrap();
    assert_eq!(result.actors.len(), 4);
    assert_eq!(result.related[0].series_id, "2234567890123456789");
    let request = server.requests.recv().await.unwrap().to_ascii_lowercase();
    assert!(request.starts_with("get /detail?series_id=7690163276214176792 http/1.1"));
    assert!(!request.contains("\r\ncookie:") && !request.contains("\r\nauthorization:"));
    let upcoming = client.series_detail("1", None).await.unwrap();
    assert_eq!(upcoming.drama.episode_count, Some(0));
    assert!(upcoming.drama.episodes.unwrap().is_empty());
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn encodes_queries_and_preserves_anonymous_page_and_detail_contracts() {
    let page2 = SEARCH.replace("\"pageNum\": 1", "\"pageNum\": 2");
    let mut server = server(vec![
        response(200, SEARCH, "Set-Cookie: session=synthetic\r\n"),
        response(200, &page2, ""),
        response(200, DETAIL, ""),
    ])
    .await;
    let client = client(&server);
    assert_eq!(client.search(&query()).await.unwrap().items.len(), 1);
    let second = SearchQuery::new(query().term(), 1, Some("web")).unwrap();
    assert_eq!(client.search(&second).await.unwrap().next_offset, 2);
    assert_eq!(
        client
            .detail("7690163276214176792", None)
            .await
            .unwrap()
            .episodes
            .unwrap()
            .len(),
        5
    );
    let first = server.requests.recv().await.unwrap();
    assert!(
        first.starts_with("GET /api/search/result?query=%E5%AD%97+%26%3F%3D%2B HTTP/1.1"),
        "{first}"
    );
    let second = server.requests.recv().await.unwrap().to_ascii_lowercase();
    assert!(second.contains("&page=2 "));
    for request in [
        first.to_ascii_lowercase(),
        second,
        server.requests.recv().await.unwrap().to_ascii_lowercase(),
    ] {
        assert!(!request.contains("\r\ncookie:"));
        assert!(!request.contains("\r\nauthorization:"));
        assert!(request.contains("\r\nreferer: http://127.0.0.1:"));
    }
}

#[tokio::test]
async fn registered_app_search_carries_the_complete_cursor_and_supported_families() {
    let registration =
        r#"{"device_id_str":"90071992547409931234","install_id_str":"90071992547409939999"}"#;
    let page2 = APP_SEARCH
        .replace("\"next_offset\": 6", "\"next_offset\": 26")
        .replace("\"passback\": \"6\"", "\"passback\": \"26\"");
    let mut server = server(vec![
        response(200, registration, ""),
        response(200, APP_SEARCH, ""),
        response(200, &page2, ""),
    ])
    .await;
    let client = client(&server);
    let first = client
        .search(&SearchQuery::new("测试", 0, None).unwrap())
        .await
        .unwrap();
    assert_eq!(first.source.as_deref(), Some("app"));
    assert_eq!(first.items.len(), 2);
    assert!(first.cursor.is_some());
    let second = client
        .search(&SearchQuery::with_cursor("测试", 0, Some("app"), first.cursor.as_deref()).unwrap())
        .await
        .unwrap();
    assert_eq!(second.next_offset, 26);
    let registration = server.requests.recv().await.unwrap().to_ascii_lowercase();
    assert!(registration.starts_with("post /service/2/device_register/"));
    let first = server.requests.recv().await.unwrap();
    assert!(
        first.starts_with("GET /reading/bookapi/search/tab/v?"),
        "{first}"
    );
    assert!(first.contains("&ac=wifi&aid=8662&app_name=novelread&"));
    assert!(first.contains("&count=20&"));
    assert!(first.contains("&offset=0&"));
    assert!(first.contains("&tab_type=11&"));
    assert!(first.contains("&query=%E6%B5%8B%E8%AF%95&"));
    let first_lower = first.to_ascii_lowercase();
    for header in [
        "\r\nx-khronos:",
        "\r\nx-ss-req-ticket:",
        "\r\nx-helios:",
        "\r\nx-ladon:",
        "\r\nx-argus:",
        "\r\nx-gorgon:",
        "\r\nx-medusa:",
    ] {
        assert!(first_lower.contains(header), "{header}");
    }
    assert!(!first_lower.contains("\r\ncookie:"));
    assert!(!first_lower.contains("\r\nauthorization:"));
    let second = server.requests.recv().await.unwrap();
    assert!(second.contains("&offset=6&"), "{second}");
    assert!(second.contains("&search_id=%23%23%23%2311%40synthetic&"));
    assert!(second.contains("&passback=6&"));
}

#[tokio::test]
async fn retries_only_transport_read_timeout_and_server_failures() {
    for first in [
        response(503, "temporary secret", ""),
        "HTTP/1.1 200 Test\r\nContent-Length: 100\r\n\r\ntruncated".into(),
        "".into(),
    ] {
        let mut server = server(vec![first, response(200, SEARCH, "")]).await;
        assert!(client(&server).search(&query()).await.is_ok());
        let one = server.requests.recv().await.unwrap();
        assert_eq!(one, server.requests.recv().await.unwrap());
        assert_eq!(server.count.load(Ordering::SeqCst), 2);
    }
    let server = server(vec![response(503, "", ""); 3]).await;
    assert_eq!(
        client(&server).search(&query()).await,
        Err(CatalogError::UpstreamStatus(503))
    );
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn challenges_redirects_bad_data_and_oversize_never_retry() {
    let cases = [
        (
            response(
                403,
                r#"{"code":"search_verification_required","secret":"hidden"}"#,
                "",
            ),
            CatalogError::VerificationRequired,
        ),
        (
            response(403, "hidden", ""),
            CatalogError::UpstreamStatus(403),
        ),
        (
            response(302, "", "Location: http://127.0.0.1:1/leak\r\n"),
            CatalogError::UpstreamStatus(302),
        ),
        (response(200, "{", ""), CatalogError::InvalidData),
        (
            response(200, SEARCH, "Content-Type: text/html\r\n"),
            CatalogError::InvalidData,
        ),
        (
            format!(
                "HTTP/1.1 200 Test\r\nContent-Length: {}\r\n\r\n",
                SEARCH_LIMIT + 1
            ),
            CatalogError::TooLarge,
        ),
        (
            format!(
                "HTTP/1.1 200 Test\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{}\r\n0\r\n\r\n",
                SEARCH_LIMIT + 1,
                "x".repeat(SEARCH_LIMIT + 1)
            ),
            CatalogError::TooLarge,
        ),
    ];
    for (first, expected) in cases {
        let server = server(vec![first, response(200, SEARCH, "")]).await;
        let result = client(&server).search(&query()).await;
        assert_eq!(result, Err(expected));
        assert_eq!(server.count.load(Ordering::SeqCst), 1);
        assert!(!expected.to_string().contains("hidden"));
    }
    let server = server(vec![response(200, &upcoming_page("1"), "")]).await;
    assert!(
        client(&server)
            .detail("1", None)
            .await
            .unwrap()
            .episodes
            .unwrap_or_default()
            .is_empty()
    );
}

#[tokio::test]
async fn deadlines_bound_attempts_and_total_operation() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    client.attempt_timeout = Duration::from_millis(20);
    client.total_timeout = Duration::from_millis(80);
    client.retry_delay = Duration::from_millis(5);
    let start = tokio::time::Instant::now();
    assert_eq!(client.search(&query()).await, Err(CatalogError::Timeout));
    assert!(start.elapsed() < Duration::from_millis(500));
    client.attempt_timeout = Duration::from_secs(1);
    client.total_timeout = Duration::from_millis(20);
    assert_eq!(client.search(&query()).await, Err(CatalogError::Timeout));
}

#[tokio::test]
async fn dropping_pending_response_closes_connection_and_prevents_retry() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            socket.read_exact(&mut byte).await.unwrap();
            request.push(byte[0]);
        }
        socket
            .write_all(b"HTTP/1.1 200 Test\r\nContent-Length: 100000\r\n\r\n{")
            .await
            .unwrap();
        tx.send(()).unwrap();
        let closed = timeout(Duration::from_secs(1), socket.read(&mut byte))
            .await
            .unwrap();
        assert!(
            matches!(closed, Ok(0))
                || closed.is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset)
        );
        assert!(
            timeout(Duration::from_millis(300), listener.accept())
                .await
                .is_err()
        );
    });
    let query = query();
    let mut pending = Box::pin(client.search(&query));
    tokio::select! { _ = rx => {}, _ = &mut pending => panic!("response should remain pending") }
    drop(pending);
    server.await.unwrap();
}

#[tokio::test]
async fn suggestions_use_only_the_fixed_public_query_without_history_registration_or_cache() {
    let mut server = server(vec![
        response(200, SUGGESTIONS, "Set-Cookie: account=synthetic\r\n"),
        response(200, SUGGESTIONS, ""),
    ])
    .await;
    let client = client(&server);
    let empty = super::super::SuggestionQuery::new(" \n ").unwrap();
    assert!(client.suggestions(&empty).await.unwrap().items.is_empty());
    assert_eq!(server.count.load(Ordering::SeqCst), 0);
    let query = super::super::SuggestionQuery::new(" 字 &?=+ ").unwrap();
    for _ in 0..2 {
        assert_eq!(client.suggestions(&query).await.unwrap().items.len(), 6);
        let request = server.requests.recv().await.unwrap().to_ascii_lowercase();
        assert!(request.starts_with("get /incent_resource/suggestion?app_id=8662&query=%e5%ad%97+%26%3f%3d%2b&count=10 http/1.1"), "{request}");
        for forbidden in [
            "\r\ncookie:",
            "\r\nauthorization:",
            "history",
            "device_id",
            "install_id",
            "/service/",
        ] {
            assert!(!request.contains(forbidden), "{request}");
        }
        assert!(request.contains("\r\naccept: application/json\r\n"));
    }
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn suggestions_enforce_response_limit_error_categories_and_bounded_retries() {
    let query = super::super::SuggestionQuery::new("typed").unwrap();
    let limit = super::super::suggestions::BODY_LIMIT;
    for (first, expected) in [
        (
            response(
                403,
                r#"{"code":"search_verification_required","secret":"hidden"}"#,
                "",
            ),
            CatalogError::VerificationRequired,
        ),
        (
            response(302, "hidden", "Location: http://127.0.0.1:1/leak\r\n"),
            CatalogError::UpstreamStatus(302),
        ),
        (
            response(403, "hidden", ""),
            CatalogError::UpstreamStatus(403),
        ),
        (response(200, "{", ""), CatalogError::InvalidData),
        (
            response(200, r#"{"code":1,"suggest_list":[]}"#, ""),
            CatalogError::InvalidData,
        ),
        (
            response(200, SUGGESTIONS, "Content-Type: text/html\r\n"),
            CatalogError::InvalidData,
        ),
        (
            format!("HTTP/1.1 200 Test\r\nContent-Length: {}\r\n\r\n", limit + 1),
            CatalogError::TooLarge,
        ),
        (
            format!(
                "HTTP/1.1 200 Test\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{}\r\n0\r\n\r\n",
                limit + 1,
                "x".repeat(limit + 1)
            ),
            CatalogError::TooLarge,
        ),
    ] {
        let server = server(vec![first, response(200, SUGGESTIONS, "")]).await;
        assert_eq!(client(&server).suggestions(&query).await, Err(expected));
        assert_eq!(server.count.load(Ordering::SeqCst), 1);
        assert!(!expected.to_string().contains("hidden"));
    }
    for first in [
        response(503, "hidden", ""),
        "HTTP/1.1 200 Test\r\nContent-Length: 100\r\n\r\ntruncated".into(),
    ] {
        let mut server = server(vec![first, response(200, SUGGESTIONS, "")]).await;
        assert!(client(&server).suggestions(&query).await.is_ok());
        assert_eq!(
            server.requests.recv().await.unwrap(),
            server.requests.recv().await.unwrap()
        );
        assert_eq!(server.count.load(Ordering::SeqCst), 2);
    }
    let server = server(vec![response(500, "hidden", ""); 3]).await;
    assert_eq!(
        client(&server).suggestions(&query).await,
        Err(CatalogError::UpstreamStatus(500))
    );
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn suggestion_deadlines_and_owner_drop_terminate_pending_work() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    let query = super::super::SuggestionQuery::new("typed").unwrap();
    client.attempt_timeout = Duration::from_millis(10);
    client.total_timeout = Duration::from_millis(50);
    client.retry_delay = Duration::from_millis(1);
    assert_eq!(client.suggestions(&query).await, Err(CatalogError::Timeout));
    client.attempt_timeout = Duration::from_secs(1);
    client.total_timeout = Duration::from_millis(20);
    let start = tokio::time::Instant::now();
    assert_eq!(client.suggestions(&query).await, Err(CatalogError::Timeout));
    assert!(start.elapsed() < Duration::from_millis(500));
    drop(listener);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            socket.read_exact(&mut byte).await.unwrap();
            request.push(byte[0]);
        }
        socket
            .write_all(b"HTTP/1.1 200 Test\r\nContent-Length: 100000\r\n\r\n{")
            .await
            .unwrap();
        tx.send(()).unwrap();
        let closed = timeout(Duration::from_secs(1), socket.read(&mut byte))
            .await
            .unwrap();
        assert!(
            matches!(closed, Ok(0))
                || closed.is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset)
        );
        assert!(
            timeout(Duration::from_millis(300), listener.accept())
                .await
                .is_err()
        );
    });
    let mut pending = Box::pin(client.suggestions(&query));
    tokio::select! { _ = rx => {}, _ = &mut pending => panic!("suggestions must still be pending") }
    drop(pending);
    server.await.unwrap();
}

const ACTOR_WORKS: &str =
    include_str!("../../../../../contracts/fixtures/catalog/actor-works.input.html");
#[tokio::test]
async fn actor_works_enforce_response_limit_error_categories_and_bounded_retries() {
    let query = super::super::ActorQuery::new("99999999999999999999").unwrap();
    let limit = super::super::actor_works::BODY_LIMIT;
    for (first, expected) in [
        (
            response(
                403,
                r#"{"code":"search_verification_required","secret":"hidden"}"#,
                "",
            ),
            CatalogError::VerificationRequired,
        ),
        (
            response(302, "hidden", "Location: http://127.0.0.1:1/leak\r\n"),
            CatalogError::UpstreamStatus(302),
        ),
        (
            response(403, "hidden", ""),
            CatalogError::UpstreamStatus(403),
        ),
        (response(200, "{", ""), CatalogError::InvalidData),
        (
            response(200, r#"{"code":1,"suggest_list":[]}"#, ""),
            CatalogError::InvalidData,
        ),
        (
            format!("HTTP/1.1 200 Test\r\nContent-Length: {}\r\n\r\n", limit + 1),
            CatalogError::TooLarge,
        ),
        (
            format!(
                "HTTP/1.1 200 Test\r\nTransfer-Encoding: chunked\r\n\r\n{:x}\r\n{}\r\n0\r\n\r\n",
                limit + 1,
                "x".repeat(limit + 1)
            ),
            CatalogError::TooLarge,
        ),
    ] {
        let server = server(vec![first, response(200, ACTOR_WORKS, "")]).await;
        assert_eq!(client(&server).actor_works(&query).await, Err(expected));
        assert_eq!(server.count.load(Ordering::SeqCst), 1);
        assert!(!expected.to_string().contains("hidden"));
    }
    for first in [
        response(503, "hidden", ""),
        "HTTP/1.1 200 Test\r\nContent-Length: 100\r\n\r\ntruncated".into(),
    ] {
        let mut server = server(vec![first, response(200, ACTOR_WORKS, "")]).await;
        assert!(client(&server).actor_works(&query).await.is_ok());
        assert_eq!(
            server.requests.recv().await.unwrap(),
            server.requests.recv().await.unwrap()
        );
        assert_eq!(server.count.load(Ordering::SeqCst), 2);
    }
    let server = server(vec![response(500, "hidden", ""); 3]).await;
    assert_eq!(
        client(&server).actor_works(&query).await,
        Err(CatalogError::UpstreamStatus(500))
    );
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn actor_deadlines_and_owner_drop_terminate_pending_work() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    let query = super::super::ActorQuery::new("99999999999999999999").unwrap();
    client.attempt_timeout = Duration::from_millis(10);
    client.total_timeout = Duration::from_millis(50);
    client.retry_delay = Duration::from_millis(1);
    assert_eq!(client.actor_works(&query).await, Err(CatalogError::Timeout));
    client.attempt_timeout = Duration::from_secs(1);
    client.total_timeout = Duration::from_millis(20);
    let start = tokio::time::Instant::now();
    assert_eq!(client.actor_works(&query).await, Err(CatalogError::Timeout));
    assert!(start.elapsed() < Duration::from_millis(500));
    drop(listener);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let client =
        CatalogClient::for_loopback_tests(&format!("http://{}", listener.local_addr().unwrap()))
            .unwrap();
    let (tx, rx) = tokio::sync::oneshot::channel();
    let server = tokio::spawn(async move {
        let (mut socket, _) = listener.accept().await.unwrap();
        let mut request = Vec::new();
        let mut byte = [0];
        while !request.ends_with(b"\r\n\r\n") {
            socket.read_exact(&mut byte).await.unwrap();
            request.push(byte[0]);
        }
        socket
            .write_all(b"HTTP/1.1 200 Test\r\nContent-Length: 100000\r\n\r\n{")
            .await
            .unwrap();
        tx.send(()).unwrap();
        let closed = timeout(Duration::from_secs(1), socket.read(&mut byte))
            .await
            .unwrap();
        assert!(
            matches!(closed, Ok(0))
                || closed.is_err_and(|e| e.kind() == std::io::ErrorKind::ConnectionReset)
        );
        assert!(
            timeout(Duration::from_millis(300), listener.accept())
                .await
                .is_err()
        );
    });
    let mut pending = Box::pin(client.actor_works(&query));
    tokio::select! { _ = rx => {}, _ = &mut pending => panic!("actor works must still be pending") }
    drop(pending);
    server.await.unwrap();
}

#[tokio::test]
async fn actor_works_pin_exact_path_accept_html_and_never_send_credentials() {
    let mut server = server(vec![
        response(
            200,
            ACTOR_WORKS,
            "Set-Cookie: session=synthetic\r\n"
        );
        2
    ])
    .await;
    let client = client(&server);
    let query = super::super::ActorQuery::new(" 99999999999999999999 ").unwrap();
    for _ in 0..2 {
        let result = client.actor_works(&query).await.unwrap();
        assert_eq!(result.actor.id, query.id());
        let request = server.requests.recv().await.unwrap().to_ascii_lowercase();
        assert!(request.starts_with("get /character/99999999999999999999 http/1.1\r\n"));
        assert!(request.contains("\r\naccept: text/html\r\n"));
        assert!(request.contains("\r\nreferer: http://127.0.0.1:"));
        assert!(!request.contains("\r\ncookie:"));
        assert!(!request.contains("\r\nauthorization:"));
    }
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

const APP_DIRECTORY: &str =
    include_str!("../../../../../contracts/fixtures/catalog/app-directory.input.json");
const PREVIEW_SERIES: &str = "9000000000000000001";

fn upcoming_page(series_id: &str) -> String {
    let router = serde_json::json!({
        "loaderData": {
            "detail_page": {
                "seriesDetail": {
                    "series_id": series_id,
                    "series_name": "待上线",
                    "episode_cnt": 0,
                    "vid_list": []
                }
            }
        }
    });
    format!("<script>window._ROUTER_DATA = {router};</script>")
}

fn preview_page() -> String {
    let router = serde_json::json!({
        "loaderData": {
            "detail_page": {
                "seriesDetail": {
                    "series_id": PREVIEW_SERIES,
                    "series_name": "网页片名",
                    "series_intro": "网页简介",
                    "series_cover": "https://p3-novel.byteimg.com/novel-pic/web~tplv-shrink:640:0.image",
                    "episode_cnt": 5,
                    "accessible_episode_cnt": 3,
                    "vid_list": [
                        "v1_ymc4M7PKSVR33DXdd4I32IeftDI",
                        "v1_iZc4iZPtP34b7oxAXwKAFok610g",
                        "v1_0qTmmSGQTxX6gbXyVIgLVwJu754"
                    ],
                    "tags": ["年代"]
                }
            }
        }
    });
    format!("<script>window._ROUTER_DATA = {router};</script>")
}

fn app_directory() -> String {
    APP_DIRECTORY.replace(
        "\"series_title\": \"完整目录样例\"",
        "\"series_title\": \"App 片名\"",
    )
}

#[tokio::test]
async fn detail_completes_a_website_preview_from_the_anonymous_app_directory() {
    let mut server = server(vec![
        response(200, &preview_page(), ""),
        response(200, &app_directory(), ""),
    ])
    .await;
    let client = client(&server);
    let drama = client.detail(PREVIEW_SERIES, None).await.unwrap();
    assert_eq!(drama.title, "网页片名");
    assert_eq!(drama.episode_count, Some(5));
    let episodes = drama.episodes.unwrap();
    assert_eq!(episodes.len(), 5);
    assert_eq!(episodes[3].video_id, "9000000000000000014");
    assert!(episodes[4].locked);

    let detail = server.requests.recv().await.unwrap().to_ascii_lowercase();
    assert!(detail.starts_with(&format!("get /detail?series_id={PREVIEW_SERIES} ")));
    let app = server.requests.recv().await.unwrap().to_ascii_lowercase();
    assert!(app.starts_with("post /novel/player/multi_video_detail/v1?"));
    assert!(app.contains("\r\naccept-encoding: identity\r\n"));
    assert!(app.contains("\"dr_scene\":\"preload\""));
    assert!(app.contains("\"series_id\":\"9000000000000000001\""));
    assert!(app.contains("&device_id=") && app.contains("&iid="));
    assert!(!app.contains("&cdid=") && !app.contains("&openudid="));
    assert!(!app.contains("\r\ncookie:"));
    assert!(!app.contains("\r\nauthorization:"));
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn detail_skips_the_app_directory_for_a_complete_website_directory() {
    let server = server(vec![response(200, DETAIL, "")]).await;
    let drama = client(&server)
        .detail("7690163276214176792", None)
        .await
        .unwrap();
    assert_eq!(drama.episodes.unwrap().len(), 5);
    assert_eq!(server.count.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn detail_never_returns_a_preview_when_the_app_directory_fails() {
    let server = server(vec![
        response(200, &preview_page(), ""),
        response(200, "", ""),
    ])
    .await;
    assert_eq!(
        client(&server).detail(PREVIEW_SERIES, None).await,
        Err(CatalogError::InvalidData)
    );
}

#[tokio::test]
async fn series_detail_completes_a_preview_and_keeps_website_metadata() {
    let server = server(vec![
        response(200, &preview_page(), ""),
        response(200, &app_directory(), ""),
    ])
    .await;
    let detail = client(&server)
        .series_detail(PREVIEW_SERIES, None)
        .await
        .unwrap();
    assert_eq!(detail.drama.title, "网页片名");
    assert_eq!(detail.drama.tags.as_deref(), Some(&["年代".to_owned()][..]));
    assert_eq!(detail.drama.episodes.unwrap().len(), 5);
    assert_eq!(server.count.load(Ordering::SeqCst), 2);
}

#[tokio::test]
async fn series_detail_uses_app_metadata_when_the_website_detail_is_invalid() {
    let server = server(vec![
        response(200, "<html></html>", ""),
        response(200, &app_directory(), ""),
    ])
    .await;
    let detail = client(&server)
        .series_detail(PREVIEW_SERIES, None)
        .await
        .unwrap();
    assert_eq!(detail.drama.title, "App 片名");
    assert_eq!(detail.drama.episodes.unwrap().len(), 5);
    assert!(detail.actors.is_empty());
    assert!(detail.related.is_empty());
}

#[tokio::test]
async fn detail_identity_mismatch_is_never_repaired_from_app_data() {
    let server = server(vec![
        response(200, &preview_page(), ""),
        response(200, &app_directory(), ""),
    ])
    .await;
    assert_eq!(
        client(&server).series_detail("1", None).await,
        Err(CatalogError::InvalidData)
    );
    assert_eq!(server.count.load(Ordering::SeqCst), 1);
}
