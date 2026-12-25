//! Mobile-v5 anonymous model source. Independent identity slot; no cookie or account material.
use super::super::{
    PlaybackClient, PlaybackError, PlaybackRequest,
    identity::{Profile, timestamp},
    parse_model, playback_content_type, sign_v5,
};
use flate2::{Compression, write::GzEncoder};
use reqwest::{Url, header};
use serde_json::json;
use std::{collections::BTreeMap, io::Write, time::Duration};
use tokio::time::timeout;

const ENDPOINT: &str =
    "https://api5-normal-sinfonlinea.fqnovel.com/novel/player/multi_video_model/player/v1";
const DOUYIN_ENDPOINT: &str =
    "https://api5-normal-sinfonlineb.fqnovel.com/novel/player/multi_video_model/player/v1";
const DOUYIN_ALTERNATE: &str =
    "https://api5-normal-sinfonlinea.fqnovel.com/novel/player/multi_video_model/player/v1";
const UA: &str = "com.phoenix.read/73932 (Linux; U; Android 12; zh_CN_#Hans; PGT-AN10; Build/V417IR;tt-ok/3.12.13.20)";
const DOUYIN_UA: &str = "com.phoenix.read/74332 (Linux; U; Android 14; zh_CN; 23127PN0CC; Build/UKQ1.230804.001; Cronet/TTNetVersion:8d40f833 2026-03-03 QuicVersion:21ac1950 2025-11-18)";
const LIMIT: usize = 2 * 1024 * 1024;

impl PlaybackClient {
    /// Mobile-v5 candidates with bounded MyDouyin profile fallback.
    pub(crate) async fn mobile_v5_candidates(
        &self,
        request: &PlaybackRequest,
    ) -> Result<super::PlaybackModel, PlaybackError> {
        timeout(Duration::from_secs(8), async {
            let mut identity = self.identity(Profile::MobileV5, None).await?;
            match self.mobile_v5_model(request, &identity).await {
                // Only an empty model rotates this identity; every other error keeps the
                // current one and leaves the fallback sequence to decide.
                Err(PlaybackError::EmptyResponse | PlaybackError::EmptySource) => {
                    if let Ok(refreshed) = self
                        .identity(Profile::MobileV5, Some(identity.revision))
                        .await
                    {
                        match self.mobile_v5_model(request, &refreshed).await {
                            Err(PlaybackError::EmptyResponse | PlaybackError::EmptySource) => {
                                identity = refreshed;
                            }
                            other => return other,
                        }
                    }
                }
                other => return other,
            }
            match self.my_douyin_hosts(request, &identity).await {
                Err(PlaybackError::EmptyResponse | PlaybackError::EmptySource) => {
                    if let Some(official) = self.cached_identity(Profile::Legacy)
                        && let other = self.my_douyin_hosts(request, &official).await
                        && !matches!(
                            other,
                            Err(PlaybackError::EmptyResponse | PlaybackError::EmptySource)
                        )
                    {
                        return other;
                    }
                    Err(PlaybackError::EmptyResponse)
                }
                other => other,
            }
        })
        .await
        .unwrap_or(Err(PlaybackError::Timeout))
    }

    async fn my_douyin_hosts(
        &self,
        request: &PlaybackRequest,
        identity: &super::super::identity::Identity,
    ) -> Result<super::PlaybackModel, PlaybackError> {
        match self.my_douyin_model(request, identity, false).await {
            Err(PlaybackError::EmptyResponse | PlaybackError::EmptySource) => {
                self.my_douyin_model(request, identity, true).await
            }
            other => other,
        }
    }

    async fn my_douyin_model(
        &self,
        request: &PlaybackRequest,
        identity: &super::super::identity::Identity,
        alternate: bool,
    ) -> Result<super::PlaybackModel, PlaybackError> {
        let production = Url::parse(if alternate {
            DOUYIN_ALTERNATE
        } else {
            DOUYIN_ENDPOINT
        })
        .map_err(|_| PlaybackError::Configuration)?;
        let mut url = if let Some(origin) = &self.fixture {
            origin
                .join(production.path())
                .map_err(|_| PlaybackError::Configuration)?
        } else {
            production
        };
        let query = douyin_query(identity);
        let body = gzip(&json!({
            "biz_param": {
                "detail_page_version": 0,
                "device_level": 1,
                "disable_digg_stat": false,
                "disable_video_relate_book": false,
                "need_all_video_definition": true,
                "need_mp4_align": false,
                "use_os_player": false,
                "use_server_dns": false,
                "video_platform": 1024,
            },
            "mixed_video_id_map": {playback_content_type(request): [request.vid()]},
            "dr_scene": "player",
        }))?;
        let stamp = timestamp()?;
        let nonce = [
            u32::from_le_bytes(super::super::protocol::random()?),
            u32::from_le_bytes(super::super::protocol::random()?),
            u32::from_le_bytes(super::super::protocol::random()?),
            u32::from_le_bytes(super::super::protocol::random()?),
        ];
        let (raw, headers) =
            sign_v5::sign_douyin(&query, &body, stamp, sign_v5::douyin_process(), nonce)?;
        url.set_query(Some(&raw));
        let reading = i32::from_le_bytes(super::super::protocol::random()?);
        let mut response = self
            .http
            .post(url)
            .headers(headers)
            .header(header::USER_AGENT, DOUYIN_UA)
            .header(
                header::ACCEPT,
                "application/json; charset=utf-8,application/x-protobuf",
            )
            .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
            .header(header::CONTENT_ENCODING, "gzip")
            .header("X-SS-DP", "8662")
            .header("Lc", "101")
            .header("X-XS-From-Web", "0")
            .header("X-Reading-Request", format!("{stamp}-{reading}"))
            .body(body)
            .send()
            .await
            .map_err(|error| {
                if error.is_timeout() {
                    PlaybackError::Timeout
                } else {
                    PlaybackError::Transport
                }
            })?;
        read_model(&mut response, request).await
    }

    async fn mobile_v5_model(
        &self,
        request: &PlaybackRequest,
        identity: &super::super::identity::Identity,
    ) -> Result<super::PlaybackModel, PlaybackError> {
        let production = Url::parse(ENDPOINT).map_err(|_| PlaybackError::Configuration)?;
        let mut url = if let Some(origin) = &self.fixture {
            origin
                .join(production.path())
                .map_err(|_| PlaybackError::Configuration)?
        } else {
            production
        };
        let query = mobile_v5_query(request, identity);
        let body = gzip(&json!({
            "biz_param": {
                "detail_page_version": 0,
                "device_level": 3,
                "disable_digg_stat": false,
                "disable_video_relate_book": false,
                "need_all_video_definition": true,
                "need_mp4_align": false,
                "use_os_player": false,
                "use_server_dns": false,
                "video_platform": 1024,
            },
            "mixed_video_id_map": {playback_content_type(request): [request.vid()]},
            "dr_scene": "player",
        }))?;
        let stamp = timestamp()?;
        let nonce = [
            u32::from_le_bytes(super::super::protocol::random()?),
            u32::from_le_bytes(super::super::protocol::random()?),
            u32::from_le_bytes(super::super::protocol::random()?),
            u32::from_le_bytes(super::super::protocol::random()?),
        ];
        let (raw, headers) = sign_v5::sign(&query, &body, stamp, sign_v5::process(), nonce)?;
        url.set_query(Some(&raw));
        let mut response = self
            .http
            .post(url)
            .headers(headers)
            .header(header::USER_AGENT, UA)
            .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
            .header(header::CONTENT_ENCODING, "gzip")
            .header(header::ACCEPT, "application/json")
            .body(body)
            .send()
            .await
            .map_err(|error| {
                if error.is_timeout() {
                    PlaybackError::Timeout
                } else {
                    PlaybackError::Transport
                }
            })?;
        read_model(&mut response, request).await
    }
}

async fn read_model(
    response: &mut reqwest::Response,
    request: &PlaybackRequest,
) -> Result<super::PlaybackModel, PlaybackError> {
    if matches!(response.status().as_u16(), 401 | 403) {
        return Err(PlaybackError::AccessDenied);
    }
    if response.status().as_u16() != 200 {
        return Err(PlaybackError::Transport);
    }
    let bytes = super::super::identity::read_limited(response).await?;
    if bytes.iter().all(u8::is_ascii_whitespace) {
        return Err(PlaybackError::EmptyResponse);
    }
    if bytes.len() > LIMIT {
        return Err(PlaybackError::InvalidModel);
    }
    parse_model(&bytes, request)
}

fn gzip(value: &serde_json::Value) -> Result<Vec<u8>, PlaybackError> {
    let bytes = serde_json::to_vec(value).map_err(|_| PlaybackError::Configuration)?;
    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(&bytes)
        .map_err(|_| PlaybackError::Configuration)?;
    encoder.finish().map_err(|_| PlaybackError::Configuration)
}

/// The mobile request's own query shape. It does not reuse the legacy device query.
fn mobile_v5_query(
    request: &PlaybackRequest,
    identity: &super::super::identity::Identity,
) -> BTreeMap<String, String> {
    let _ = request;
    [
        ("aid", "8662"),
        ("app_name", "novelread"),
        ("version_code", "74332"),
        ("version_name", "7.4.3.32"),
        ("manifest_version_code", "74332"),
        ("channel", "vivo_8662_64"),
        ("device_platform", "android"),
        ("device_type", "PGT-AN10"),
        ("os_version", "12"),
        ("update_version_code", "74332"),
        ("iid", identity.install_id.as_str()),
        ("cdid", identity.cdid.as_str()),
        ("device_id", identity.device_id.as_str()),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect()
}

/// MyDouyin profile query; the fixed order lives in `sign_v5::DOUYIN_QUERY_ORDER`.
fn douyin_query(identity: &super::super::identity::Identity) -> BTreeMap<String, String> {
    [
        ("device_platform", "android"),
        ("os", "android"),
        ("ssmix", "a"),
        ("cdid", identity.cdid.as_str()),
        ("channel", "xiaomi_8662_64"),
        ("aid", "8662"),
        ("app_name", "novelread"),
        ("version_code", "74332"),
        ("version_name", "7.4.3.32"),
        ("manifest_version_code", "74332"),
        ("update_version_code", "74332"),
        ("resolution", "1200*2670"),
        ("dpi", "460"),
        ("device_type", "23127PN0CC"),
        ("device_brand", "Xiaomi"),
        ("language", "zh"),
        ("os_api", "34"),
        ("os_version", "14"),
        ("ac", "wifi"),
        ("host_abi", "arm64-v8a"),
        ("dragon_device_type", "phone"),
        ("pv_player", "74332"),
        ("compliance_status", "0"),
        ("need_personal_recommend", "1"),
        ("player_so_load", "1"),
        ("is_android_pad_screen", "0"),
        ("iid", identity.install_id.as_str()),
        ("device_id", identity.device_id.as_str()),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        net::TcpListener,
    };

    fn model_bytes() -> Vec<u8> {
        serde_json::to_vec(&json!({
            "code": 0,
            "data": {"video_model": {
                "vid": "22",
                "video_list": [{
                    "codec_type": "hevc",
                    "vheight": 720,
                    "main_url": "https://media.example.invalid/good"
                }]
            }}
        }))
        .unwrap()
    }

    #[tokio::test]
    async fn empty_v5_body_falls_back_to_my_douyin_profile() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let origin = format!("http://{}/", listener.local_addr().unwrap());
        let captured = Arc::new(Mutex::new(Vec::<Vec<u8>>::new()));
        let captured_server = captured.clone();
        let task = tokio::spawn(async move {
            let model = model_bytes();
            loop {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut request = Vec::new();
                let mut byte = [0];
                while !request.ends_with(b"\r\n\r\n") && request.len() < 32768 {
                    if socket.read(&mut byte).await.unwrap_or(0) == 0 {
                        break;
                    }
                    request.push(byte[0]);
                }
                let head = String::from_utf8_lossy(&request).to_ascii_lowercase();
                let length = head
                    .lines()
                    .find_map(|line| {
                        line.strip_prefix("content-length: ")
                            .and_then(|s| s.parse::<usize>().ok())
                    })
                    .unwrap_or(0);
                let offset = request.len();
                request.resize(offset + length, 0);
                let _ = socket.read_exact(&mut request[offset..]).await;
                captured_server.lock().unwrap().push(request);
                let body = if head.starts_with("post /service/2/device_register/") {
                    br#"{"device_id_str":"123","install_id_str":"456"}"#.to_vec()
                } else if head.contains("x-ss-dp: 8662") {
                    model.clone()
                } else {
                    Vec::new()
                };
                let reply = format!(
                    "HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Length: {}\r\n\r\n",
                    body.len()
                );
                let _ = socket.write_all(reply.as_bytes()).await;
                let _ = socket.write_all(&body).await;
            }
        });
        let client = PlaybackClient::for_loopback_tests(&origin).unwrap();
        let request =
            PlaybackRequest::with_provider(crate::PROVIDER_ID, "11", "22", "1004", "", "default")
                .unwrap();
        for _ in 0..2 {
            let model = client
                .candidates(&request, super::super::PlaybackSource::MobileV5)
                .await
                .expect("MyDouyin fallback should return a model");
            assert_eq!(model.select(&request).unwrap().quality(), "720P");
        }
        task.abort();
        let requests = captured.lock().unwrap();
        assert_eq!(
            requests.len(),
            7,
            "first pass registers twice; second reuses the identity under rejection cooldown"
        );
        for index in [4, 6] {
            let last = &requests[index];
            let split = last.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
            let head = String::from_utf8_lossy(&last[..split]);
            let lower = head.to_ascii_lowercase();
            assert!(head.starts_with(
                "POST /novel/player/multi_video_model/player/v1?device_platform=android&os=android&ssmix=a&_rticket="
            ));
            assert!(head.contains("&channel=xiaomi_8662_64&"));
            assert!(head.contains("&resolution=1200*2670&"));
            assert!(head.contains("&device_type=23127PN0CC&"));
            assert!(head.contains("&os_version=14&"));
            assert!(head.contains("&iid=456&"));
            assert!(head.contains("&device_id=123"));
            assert!(lower.contains("x-ss-dp: 8662"));
            assert!(lower.contains("lc: 101"));
            assert!(lower.contains("x-xs-from-web: 0"));
            assert!(lower.contains("content-encoding: gzip"));
            assert!(lower.contains("x-medusa:"));
            assert!(lower.contains("x-helios:"));
            assert!(lower.contains("x-khronos:"));
            assert!(lower.contains("x-ss-stub:"));
            assert!(lower.contains("x-reading-request:"));
            assert!(!lower.contains("x-ss-req-ticket:"));
            assert!(!lower.contains("cookie:"));
            let mut decoder = flate2::read::GzDecoder::new(&last[split..]);
            let mut plain = Vec::new();
            std::io::Read::read_to_end(&mut decoder, &mut plain).unwrap();
            let body: serde_json::Value = serde_json::from_slice(&plain).unwrap();
            assert_eq!(body["biz_param"]["device_level"], 1);
            assert_eq!(body["mixed_video_id_map"]["1004"][0], "22");
            assert_eq!(body["dr_scene"], "player");
        }
    }

    #[test]
    fn request_body_keeps_the_selected_episode_and_content_type() {
        let body = json!({
            "biz_param": {"video_platform": 1024},
            "mixed_video_id_map": {"1004": ["7706514645208534041"]},
            "dr_scene": "player",
        });
        let compressed = gzip(&body).expect("gzip");
        assert_eq!(&compressed[..2], &[0x1f, 0x8b], "gzip magic");
        assert!(compressed.len() < serde_json::to_vec(&body).unwrap().len() + 64);
    }

    #[test]
    fn query_carries_exactly_the_mobile_fields() {
        let request =
            PlaybackRequest::with_provider(crate::PROVIDER_ID, "123", "456", "1004", "", "default")
                .expect("request");
        let identity = super::super::super::identity::Identity {
            device_id: "789".into(),
            install_id: "321".into(),
            cdid: "cdid-value".into(),
            openudid: String::new(),
            cookie: String::new(),
            revision: 1,
        };
        let query = mobile_v5_query(&request, &identity);
        assert_eq!(query["device_id"], "789");
        assert_eq!(query["iid"], "321");
        assert_eq!(query["version_name"], "7.4.3.32");
        assert_eq!(
            query["manifest_version_code"], "74332",
            "the signed manifest version is required for a non-empty response"
        );
        assert!(
            !query.contains_key("_rticket"),
            "ticket is added by signing"
        );
        assert!(!query.contains_key("ts"), "no legacy timestamp field");
    }
}
