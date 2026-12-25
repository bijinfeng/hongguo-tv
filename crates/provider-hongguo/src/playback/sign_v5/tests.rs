use super::*;
use crate::playback::sign::unhex;

fn vector<T: serde::de::DeserializeOwned>(name: &str) -> Vec<T> {
    let path = concat!(env!("CARGO_MANIFEST_DIR"), "/src/playback/sign_v5/");
    let raw = std::fs::read(format!("{path}vectors-{name}.json")).expect("vector file");
    serde_json::from_slice(&raw).expect("vector json")
}

#[derive(serde::Deserialize)]
struct F13Row {
    #[serde(rename = "ts")]
    ts: u32,
    query: String,
    body: String,
    digest: String,
}

#[derive(serde::Deserialize)]
struct CarrierRow {
    ts: u32,
    source: String,
    key: String,
    iv: String,
    encrypted: String,
}

#[derive(serde::Deserialize)]
struct WireRow {
    query: String,
    body: String,
    medusa: String,
    helios: String,
    ts: u32,
}

fn fixed<const N: usize>(value: &str) -> [u8; N] {
    let bytes = unhex(value);
    bytes
        .try_into()
        .unwrap_or_else(|_| panic!("expected {N} bytes, found {}", value.len() / 2))
}

#[test]
fn f13_matches_every_recorded_rotation() {
    let rows: Vec<F13Row> = vector("f13");
    assert_eq!(rows.len(), 32, "recorded rotations");
    for row in rows {
        let digest = f13(&fixed(&row.query), &fixed(&row.body), row.ts);
        assert_eq!(
            hex(&digest[..16]),
            row.digest,
            "digest mismatch at timestamp {}",
            row.ts
        );
        assert_eq!(digest[16] & 0x24, 0x24, "branch marker at {}", row.ts);
    }
}

#[test]
fn carrier_matches_every_timestamp_variant() {
    let rows: Vec<CarrierRow> = vector("carrier");
    assert_eq!(rows.len(), 4, "recorded variants");
    for row in rows {
        let out = carrier(
            &unhex(&row.source),
            row.ts,
            &fixed(&row.key),
            &fixed(&row.iv),
        )
        .expect("carrier input");
        assert_eq!(
            hex(&out),
            row.encrypted,
            "carrier mismatch at timestamp {}",
            row.ts
        );
    }
}

#[test]
fn signatures_bind_the_final_query_body_and_identity() {
    let query: BTreeMap<String, String> = [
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
        ("iid", "456"),
        ("cdid", "synthetic"),
        ("device_id", "123"),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect();
    let body = [31, 139, 8, 0, 1, 2, 3, 4];
    let process = Process {
        nonce: "synthetic".into(),
        started: 1_800_000_000_000,
    };
    for ts in 1_800_000_000u32..1_800_000_032 {
        let (raw, headers) =
            sign(&query, &body, u64::from(ts) * 1000, &process, [1, 2, 3, 4]).expect("signature");
        let (iv, _, _) = branch(&raw, &body, ts);
        assert_eq!(iv & 15, u32::from(BRANCH), "branch at {ts}");
        assert_eq!(headers["x-khronos"], ts.to_string());
        assert_eq!(headers.len(), 5, "only the mobile profile headers");
        assert!(!raw.contains("&ts="), "no extra query fields");
        assert!(raw.starts_with("aid=8662&app_name=novelread&"));
        let ticket: u64 = raw
            .split('&')
            .find_map(|part| part.strip_prefix("_rticket="))
            .expect("ticket")
            .parse()
            .expect("numeric ticket");
        assert!(ticket >= u64::from(ts) * 1000 && ticket < u64::from(ts) * 1000 + 1024);
        assert!(raw.contains("device_id=123") && raw.contains("iid=456"));
        // A different identity or body must change the signature.
        let mut other = query.clone();
        other.insert("device_id".into(), "789".into());
        let (raw_other, _) =
            sign(&other, &body, u64::from(ts) * 1000, &process, [1, 2, 3, 4]).expect("signature");
        assert_ne!(raw, raw_other);
    }
}

#[test]
fn tab_signer_emits_only_the_three_gate_headers_over_the_tab_order() {
    let query: BTreeMap<String, String> = [
        ("device_platform", "android"),
        ("os", "android"),
        ("ssmix", "a"),
        ("cdid", "synthetic"),
        ("channel", "vivo_8662_64"),
        ("aid", "8662"),
        ("app_name", "novelread"),
        ("version_code", "74332"),
        ("version_name", "7.4.3.32"),
        ("manifest_version_code", "74332"),
        ("update_version_code", "74332"),
        ("resolution", "1920*1080"),
        ("dpi", "280"),
        ("device_type", "PGT-AN10"),
        ("device_brand", "HONOR"),
        ("language", "zh"),
        ("os_api", "31"),
        ("os_version", "12"),
        ("ac", "wifi"),
        ("host_abi", "arm64-v8a"),
        ("dragon_device_type", "phone"),
        ("pv_player", "74332"),
        ("compliance_status", "0"),
        ("need_personal_recommend", "1"),
        ("player_so_load", "1"),
        ("is_android_pad_screen", "0"),
        ("rom_version", "V417IR+release-keys"),
        ("iid", "456"),
        ("device_id", "123"),
        ("video_id", "789"),
        ("video_id_type", "0"),
        ("device_level", "1"),
        ("need_all_video_definition", "1"),
        ("need_mp4_align", "0"),
        ("use_os_player", "0"),
        ("video_platform", "1024"),
        ("source", "0"),
        ("from_video_id", ""),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect();
    let process = Process {
        nonce: "synthetic".into(),
        started: 1_800_000_000_000,
    };
    for ts in 1_800_000_000u32..1_800_000_032 {
        let (raw, headers) =
            sign_tab(&query, u64::from(ts) * 1000, &process, [1, 2, 3, 4]).expect("signature");
        // The tab request has no body; the empty-body branch selects on `md5("")`.
        let (iv, _, _) = branch(&raw, &[], ts);
        assert_eq!(iv & 15, u32::from(BRANCH), "branch at {ts}");
        assert_eq!(
            headers.len(),
            3,
            "the tab gate sends only the three profile headers"
        );
        assert!(headers.contains_key("x-khronos") && headers.contains_key("x-helios"));
        assert!(headers.contains_key("x-medusa"));
        assert!(
            raw.starts_with("device_platform=android&os=android&ssmix=a&cdid=synthetic&"),
            "device profile leads the tab query"
        );
        assert!(raw.contains("&rom_version=V417IR%2Brelease-keys&"));
        assert!(
            raw.contains("&resolution=1920*1080&"),
            "the asterisk stays literal"
        );
        assert!(raw.contains("&video_id=789&"));
        assert!(raw.contains("&from_video_id=&_rticket="));
        assert!(
            !raw.contains("klink_egdi"),
            "an empty klink_egdi is skipped"
        );
    }
}

#[test]
fn my_douyin_profile_matches_the_recorded_wire_vector() {
    let query: BTreeMap<String, String> = [
        ("device_platform", "android"),
        ("os", "android"),
        ("ssmix", "a"),
        ("cdid", "synthetic"),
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
        ("iid", "456"),
        ("device_id", "123"),
    ]
    .into_iter()
    .map(|(k, v)| (k.to_string(), v.to_string()))
    .collect();
    let body = [31, 139, 8, 0, 1, 2, 3, 4];
    let process = DouyinProcess {
        started: 1_800_000_000_000,
        pid: 4745,
        ppid: 1145,
        counter: std::sync::atomic::AtomicI64::new(65),
    };
    let (raw, headers) = sign_douyin(&query, &body, 1_800_000_000_000, &process, [0x4433_2211; 4])
        .expect("signature");
    assert_eq!(
        raw,
        "device_platform=android&os=android&ssmix=a&_rticket=1800000000017&cdid=synthetic&channel=xiaomi_8662_64&aid=8662&app_name=novelread&version_code=74332&version_name=7.4.3.32&manifest_version_code=74332&update_version_code=74332&resolution=1200*2670&dpi=460&device_type=23127PN0CC&device_brand=Xiaomi&language=zh&os_api=34&os_version=14&ac=wifi&host_abi=arm64-v8a&dragon_device_type=phone&pv_player=74332&compliance_status=0&need_personal_recommend=1&player_so_load=1&is_android_pad_screen=0&iid=456&device_id=123"
    );
    assert_eq!(headers["x-khronos"], "1800000000");
    assert_eq!(
        headers["x-helios"],
        "ESIzRLrGwiaah2gFdUlrQsosmpZuSZJoZukVPNtFxAmXgzie"
    );
    assert_eq!(
        headers["x-medusa"],
        "BdJJay2ZBqFJp0QoP2fnRyK/hT0RIgABJcoxKiNAgd8EWGnGyMUR/2TZQ4lNyNWrqhZvtfAGDgF9L42DAxLgXeXZctZzSYos2hHCzTxIhczVGbR4XFt047LrWxvNwxTvHM+78ffDEBFI8boMfm92jPsW4c1bFht69Aq/rSoF4ABzrRiKwnESswIOJu0BOhffqwI1szwc3J0yI332axTpRL2iwl2gdMkr/wiCInkRq8WUceyx3mjL+iF9ZhUKi6skbegPhJ9BWUG2RlY/Af0pS+0e9ShTQ7BgU+eKF4at3BGKgWV4MeVZRLITRev/hlH6WCO8RCf2S8qggQGJN52uN65N427DQ169NEsghkSW/Fw2t45xlxACZ/VaVPOtWeGS8d8E6kXBhe9HOzLw133AEnAtUhipXsi77uW5RF7XvrmZufd+qh9M+Trf0Aqxrp60zi+Nx1RntTnz5MqMy6//xNWsrNbb8SKYnGEJzejg/R/cEyA2+VwcdsV0g/p0rPQGvI3g5jnahd082dp3o7/NzCE70FFkvLGOmisTg8/jbCQw0MWIpmS3lN+/P19thPMQN3aO1KstnLYy+EMfCnRkHMW2ZHUxT1fE1/oV+N7Sa4vBVAlhOrqK549l6K0gPuwyQ4Q0IgXhT+0EB6Asd9v7wKwrtjEI1AP+L4j+d+0csU6DkwNP0bQ9KUCuDYzR8x/BuwaPrAmSeEl7cBs+YO0T8D3sIiMapnmDJBiG3XMlW1DA83+s03Me45ANYt8PH8alwWbieyHo5P59/C4I6Ei3PMKtqxA71gbeeEQW7gLjpX3D6+i863xzVlw60dp4NVpJM8aouZdpfDWnmH/5g7aCoe1Ystm/uNphvTbw52gSOBrRIJOZD+tzktM8tkCVqB/I0PNDXpI5nCvZrCs+fuSOH/XuaOLN1pNxDF9ym6Ro7Tz7ri9VxBx5TNKylY1H0Ry+UEL/WsS3KyibCrzzqy1VWdiZuvzCm7itfcxPMpzHAhumPIX/rHp5kGrLsXrQIcSNWW8iXBuUpA5QTZg23oyQ3Pd99Qae8ZTWZ4n//meJ//4zRA=="
    );
    assert_eq!(headers["x-ss-stub"], "8311EA30C1C81ED466F1C2D5BB128C5F");
    assert!(!headers.contains_key("x-ss-req-ticket"));
}

#[test]
fn wire_vectors_match_the_recorded_signer() {
    let rows: Vec<WireRow> = vector("wire");
    assert_eq!(rows.len(), 4, "recorded wire vectors");
    for row in rows {
        let query: BTreeMap<String, String> = [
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
            ("iid", "456"),
            ("cdid", "synthetic"),
            ("device_id", "123"),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        let body = unhex(&row.body);
        let process = Process {
            nonce: "synthetic".into(),
            started: 1_800_000_000_000,
        };
        let (raw, headers) = sign(
            &query,
            &body,
            u64::from(row.ts) * 1000,
            &process,
            [0x8000_0000; 4],
        )
        .expect("signature");
        // The recorded query is the tuned one; our ticket starts at the whole second.
        let recorded: BTreeMap<_, _> = row
            .query
            .split('&')
            .filter_map(|part| part.split_once('='))
            .collect();
        let actual: BTreeMap<_, _> = raw
            .split('&')
            .filter_map(|part| part.split_once('='))
            .collect();
        assert_eq!(
            recorded.get("aid"),
            actual.get("aid"),
            "query shape at {}",
            row.ts
        );
        assert!(
            raw.contains("&manifest_version_code=74332&"),
            "manifest version is signed at {}",
            row.ts
        );
        assert_eq!(headers["x-helios"], row.helios, "helios at {}", row.ts);
        let (iv, q, m) = branch(&row.query, &body, row.ts);
        assert_eq!(
            medusa(&query, row.ts, &q, &m, [0x8000_0000; 3], &process).expect("medusa"),
            row.medusa,
            "medusa at {}",
            row.ts
        );
        assert_eq!(iv & 15, u32::from(BRANCH));
    }
}
