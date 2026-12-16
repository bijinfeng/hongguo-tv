use super::*;

#[test]
fn app_search_query_keeps_complete_continuation_context() {
    let term = "钢铁";
    let cursor = crate::catalog::search::AppSearchCursor::new(
        term,
        "####11@20261215150120AD9F2FCBF77D88D7D105",
        "6",
        6,
    )
    .unwrap()
    .encode()
    .unwrap();
    let query = SearchQuery::with_cursor(term, 0, Some("app"), Some(&cursor)).unwrap();
    let cookie = String::new();
    let identity = super::super::identity::Identity {
        device_id: "7000000000000000001".into(),
        install_id: "7000000000000000002".into(),
        cdid: "00000000-0000-4000-8000-000000000001".into(),
        openudid: "0011223344556677".into(),
        cookie,
        revision: 1,
    };
    let route = search_route(&query).unwrap();
    let params = search_params(&query, &route, &identity);
    assert_eq!(params["offset"], "6");
    assert_eq!(params["tab_type"], "11");
    assert_eq!(
        params["search_id"],
        "####11@20261215150120AD9F2FCBF77D88D7D105"
    );
    assert_eq!(params["passback"], "6");
}
