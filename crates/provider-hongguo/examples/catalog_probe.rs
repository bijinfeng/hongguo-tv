//! Opt-in registered anonymous App search/continuation/detail smoke.
use hongguo_provider_hongguo::CatalogClient;
use hongguo_provider_runtime::catalog::SearchQuery;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let term = std::env::args().nth(1).unwrap_or_else(|| "钢铁".into());
    let client = CatalogClient::new()?;
    let results = client.search(&SearchQuery::new(&term, 0, None)?).await?;
    println!(
        "source=app offset=0 items={} has_more={} next_offset={}",
        results.items.len(),
        results.has_more,
        results.next_offset,
    );
    if results.has_more {
        let offset = results.next_offset;
        let next = client
            .search(&SearchQuery::with_cursor(
                &term,
                0,
                Some("app"),
                results.cursor.as_deref(),
            )?)
            .await?;
        if next.next_offset <= offset || next.source != results.source {
            return Err("Continuation changed source or failed to advance".into());
        }
        let distinct = next
            .items
            .iter()
            .filter(|item| {
                !results
                    .items
                    .iter()
                    .any(|old| old.series_id == item.series_id)
            })
            .count();
        println!(
            "source=app offset={offset} items={} distinct={distinct} has_more={} next_offset={}",
            next.items.len(),
            next.has_more,
            next.next_offset,
        );
    }
    if let Some(first) = results.items.first() {
        let detail = client
            .detail(&first.series_id, first.content_type.as_deref())
            .await?;
        println!(
            "series_id={} episodes={}",
            detail.series_id,
            detail.episodes.unwrap_or_default().len()
        );
    }
    Ok(())
}
