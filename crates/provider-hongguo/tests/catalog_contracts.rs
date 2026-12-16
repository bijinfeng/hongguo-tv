//! Offline normalization and query validation contracts.
use hongguo_provider_hongguo::catalog::{
    parse_app_search, parse_detail, parse_search, search_page, validate_detail, validate_search,
};
use hongguo_provider_runtime::catalog::{CatalogError, SearchQuery};
use serde_json::{Value, json};

const SEARCH: &[u8] = include_bytes!("../../../contracts/fixtures/catalog/search.input.json");
const APP_SEARCH: &[u8] =
    include_bytes!("../../../contracts/fixtures/catalog/app-search.input.json");
const DETAIL: &[u8] = include_bytes!("../../../contracts/fixtures/catalog/detail.input.html");
const ID: &str = "7690163276214176792";

#[test]
fn fixtures_preserve_catalog_contract() {
    let expected: Value = serde_json::from_slice(include_bytes!(
        "../../../contracts/fixtures/catalog/search.expected.json"
    ))
    .unwrap();
    assert_eq!(
        serde_json::to_value(parse_search(SEARCH, 1).unwrap()).unwrap(),
        expected
    );
    let expected: Value = serde_json::from_slice(include_bytes!(
        "../../../contracts/fixtures/catalog/app-search.expected.json"
    ))
    .unwrap();
    let parsed = parse_app_search(APP_SEARCH, "测试", 0).unwrap();
    assert!(
        parsed
            .cursor
            .as_deref()
            .is_some_and(|cursor| !cursor.is_empty())
    );
    let mut actual = serde_json::to_value(parsed).unwrap();
    actual.as_object_mut().unwrap().remove("cursor");
    assert_eq!(actual, expected);
    let expected: Value = serde_json::from_slice(include_bytes!(
        "../../../contracts/fixtures/catalog/detail.expected.json"
    ))
    .unwrap();
    assert_eq!(
        serde_json::to_value(parse_detail(DETAIL, ID).unwrap()).unwrap(),
        expected
    );
}

#[test]
fn validates_queries_before_transport() {
    let parsed = parse_app_search(APP_SEARCH, "测试", 0).unwrap();
    let cursor = parsed.cursor.as_deref().unwrap();
    for term in ["".into(), " \n ".into(), "字".repeat(81)] {
        assert!(matches!(
            SearchQuery::new(&term, 0, None),
            Err(CatalogError::InvalidInput)
        ));
    }
    assert_eq!(
        search_page(&SearchQuery::new(" 字 ", 100_000, Some("web")).unwrap()),
        Ok(100_001)
    );
    assert_eq!(SearchQuery::new(" 字 ", 0, None).unwrap().term(), "字");
    assert!(SearchQuery::new("字", 100_001, Some("web")).is_err());
    assert!(validate_search(&SearchQuery::new("字", 1, None).unwrap()).is_err());
    assert!(SearchQuery::new("字", 0, Some("unknown")).is_ok());
    assert!(matches!(
        validate_search(&SearchQuery::new("字", 0, Some("unknown")).unwrap()),
        Err(CatalogError::UnsupportedSource)
    ));
    assert!(
        validate_search(&SearchQuery::with_cursor("测试", 0, Some("app"), Some(cursor)).unwrap())
            .is_ok()
    );
    assert!(
        validate_search(&SearchQuery::with_cursor("别的", 0, Some("app"), Some(cursor)).unwrap())
            .is_err()
    );
    assert!(
        validate_search(&SearchQuery::with_cursor("测试", 1, Some("app"), Some(cursor)).unwrap())
            .is_err()
    );
    assert!(
        validate_search(&SearchQuery::with_cursor("测试", 0, Some("web"), Some(cursor)).unwrap())
            .is_err()
    );
    for cursor in ["not-a-cursor", "e30", &"a".repeat(4_097)] {
        assert!(
            SearchQuery::with_cursor("测试", 0, Some("app"), Some(cursor))
                .and_then(|query| validate_search(&query))
                .is_err(),
            "{cursor}"
        );
    }
    assert!(validate_search(&SearchQuery::new("字", 0, Some("app")).unwrap()).is_ok());
    assert!(matches!(
        validate_search(&SearchQuery::new("字", 0, Some("website")).unwrap()),
        Err(CatalogError::UnsupportedSource)
    ));
    for id in [
        "",
        "0",
        "000",
        "1/2",
        "-1",
        "１２",
        "123456789012345678901234567890123",
    ] {
        assert_eq!(validate_detail(id, None), Err(CatalogError::InvalidInput));
    }
    assert_eq!(
        validate_detail(ID, Some("1003")),
        Err(CatalogError::UnsupportedContent)
    );
}

#[test]
fn app_search_requires_complete_advancing_cursor_context() {
    for body in [b"null".as_slice(), b"{}", b"{\"search_tabs\":[]}"] {
        assert_eq!(
            parse_app_search(body, "测试", 0),
            Err(CatalogError::InvalidData)
        );
    }
    for body in [
        b"{\"search_tabs\":[{\"tab_type\":11,\"has_more\":true,\"next_offset\":6,\"data\":[]}]}".as_slice(),
        b"{\"search_tabs\":[{\"tab_type\":11,\"has_more\":true,\"next_offset\":6,\"search_id\":\"id\",\"data\":[]}]}",
    ] {
        let empty = parse_app_search(body, "测试", 0).unwrap();
        assert!(!empty.has_more);
        assert!(empty.cursor.is_none());
    }
    let mut data: Value = serde_json::from_slice(APP_SEARCH).unwrap();
    data["search_tabs"][1]["next_offset"] = json!(0);
    assert!(parse_app_search(&serde_json::to_vec(&data).unwrap(), "测试", 0).is_err());
    data["search_tabs"][1]["next_offset"] = json!(6);
    data["search_tabs"][1]["search_id"] = json!(11);
    assert!(parse_app_search(&serde_json::to_vec(&data).unwrap(), "测试", 0).is_err());
    data["search_tabs"][1]["search_id"] = json!("####11@synthetic");
    data["search_tabs"][1]["has_more"] = json!(false);
    let terminal = parse_app_search(&serde_json::to_vec(&data).unwrap(), "测试", 0).unwrap();
    assert!(!terminal.has_more);
    assert!(terminal.cursor.is_none());
    data["search_tabs"][1]["has_more"] = json!(true);
    data["search_tabs"][1]["data"] = json!([]);
    let empty = parse_app_search(&serde_json::to_vec(&data).unwrap(), "测试", 0).unwrap();
    assert!(empty.items.is_empty());
    assert!(!empty.has_more);
    assert!(empty.cursor.is_none());
    data["search_tabs"][1]["data"] = json!([{
        "video_data": {
            "series_id": "7700000000000000009",
            "title": "创作者合集",
            "content_type": 1003
        }
    }]);
    let filtered = parse_app_search(&serde_json::to_vec(&data).unwrap(), "测试", 0).unwrap();
    assert!(filtered.items.is_empty());
    assert!(filtered.has_more);
    assert!(filtered.cursor.is_some());
}

#[test]
fn strict_pagination_and_json_failures() {
    for body in [
        b"null".as_slice(),
        b"{}",
        b"{",
        b"<html>verification</html>",
        b"{} {}",
    ] {
        assert_eq!(parse_search(body, 1), Err(CatalogError::InvalidData));
    }
    let mut data: Value = serde_json::from_slice(SEARCH).unwrap();
    data["pageNum"] = json!(2);
    assert!(parse_search(&serde_json::to_vec(&data).unwrap(), 1).is_err());
    data["pageNum"] = json!(1);
    data["totalPages"] = json!(1);
    assert!(
        !parse_search(&serde_json::to_vec(&data).unwrap(), 1)
            .unwrap()
            .has_more
    );
    data["totalPages"] = json!(-1);
    assert!(parse_search(&serde_json::to_vec(&data).unwrap(), 1).is_err());
    let empty = br#"{"searchList":[],"pageNum":2,"totalPages":0,"hasMore":true}"#;
    let result = parse_search(empty, 2).unwrap();
    assert!(result.items.is_empty());
    assert!(!result.has_more);
    assert_eq!(result.next_offset, 2);
}

#[test]
fn detail_identity_access_defaults_and_invalid_router() {
    assert_eq!(parse_detail(DETAIL, "999"), Err(CatalogError::InvalidData));
    for html in [
        "",
        "_ROUTER_DATA = {",
        "_ROUTER_DATA = {}",
        "_ROUTER_DATA = alert(1)",
        "_ROUTER_DATA = null",
    ] {
        assert_eq!(
            parse_detail(html.as_bytes(), ID),
            Err(CatalogError::InvalidData)
        );
    }
    for count in [None, Some(0), Some(99)] {
        let mut data = json!({"series_id": ID, "vid_list": ["1", "2"]});
        if let Some(count) = count {
            data["accessible_episode_cnt"] = json!(count);
        }
        let html = format!("_ROUTER_DATA = {{\"seriesDetail\":{data}}};");
        let result = parse_detail(html.as_bytes(), ID).unwrap();
        assert_eq!(result.episode_count, Some(2));
        assert!(result.episodes.unwrap().iter().all(|e| !e.locked));
    }
}

#[test]
fn numeric_identifiers_and_heic_fallback_are_exact_and_restricted() {
    let body = br#"{"searchList":[{"video_data":{"series_id":99999999999999999999999999999999,"series_cover":"https://p9.fqnovelpic.com/novel-pic/object~signed.heic?token=synthetic"}}],"pageNum":1,"totalPages":1,"hasMore":false}"#;
    let result = parse_search(body, 1).unwrap();
    assert_eq!(
        result.items[0].series_id,
        "99999999999999999999999999999999"
    );
    assert_eq!(
        result.items[0].cover_fallback.as_deref(),
        Some("https://p3-novel.byteimg.com/novel-pic/object~tplv-shrink:640:0.image")
    );
    let body = String::from_utf8(body.to_vec())
        .unwrap()
        .replace("p9.fqnovelpic.com", "evil.invalid");
    assert_eq!(
        parse_search(body.as_bytes(), 1).unwrap().items[0].cover_fallback,
        None
    );
}
