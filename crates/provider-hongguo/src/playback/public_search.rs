//! Registered anonymous App search; fixed endpoint, bounded reads and no account data.
use super::{
    PlaybackClient, PlaybackError,
    identity::{Profile, network_error, read_limited, timestamp},
    public_sign,
};
use crate::catalog::{CatalogError, SearchQuery, SearchResult, parse_app_search, search_route};
use reqwest::{Url, header};
use std::{collections::BTreeMap, time::Duration};
use tokio::time::{sleep, timeout};

const ENDPOINT: &str = "https://api5-normal-sinfonlinea.fqnovel.com/reading/bookapi/search/tab/v";
const UA: &str =
    "com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)";

impl PlaybackClient {
    pub(crate) async fn public_app_search(
        &self,
        query: &SearchQuery,
    ) -> Result<SearchResult, CatalogError> {
        timeout(Duration::from_secs(12), async {
            for index in 0..3 {
                let body = timeout(
                    Duration::from_secs(5),
                    self.public_app_search_attempt(query),
                )
                .await
                .unwrap_or(Err(CatalogError::Timeout))?;
                if !body.is_empty() {
                    return parse_app_search(
                        &body,
                        query.term(),
                        search_route(query)?.app_offset(),
                    );
                }
                if index < 2 {
                    sleep(Duration::from_millis(100)).await;
                }
            }
            Err(CatalogError::InvalidData)
        })
        .await
        .unwrap_or(Err(CatalogError::Timeout))
    }

    async fn public_app_search_attempt(
        &self,
        query: &SearchQuery,
    ) -> Result<Vec<u8>, CatalogError> {
        let route = search_route(query)?;
        let identity = self
            .identity(Profile::Legacy, None)
            .await
            .map_err(map_error)?;
        let params = search_params(query, &route, &identity);
        let (raw, headers) =
            public_sign::sign_search(params, timestamp().map_err(map_error)?, &identity.device_id)
                .map_err(map_error)?;
        let mut url = Url::parse(ENDPOINT).map_err(|_| CatalogError::Configuration)?;
        if let Some(origin) = &self.fixture {
            url = origin
                .join(url.path())
                .map_err(|_| CatalogError::Configuration)?;
        }
        url.set_query(Some(&raw));
        let mut response = self
            .http
            .get(url)
            .headers(headers)
            .header(header::USER_AGENT, UA)
            .header(
                header::ACCEPT,
                "application/json; charset=utf-8,application/x-protobuf",
            )
            .header("x-tt-request-tag", "t=0;n=0")
            .header("sdk-version", "2")
            .header("passport-sdk-version", "50561")
            .header("x-xs-from-web", "0")
            .header("x-ss-dp", "8662")
            .send()
            .await
            .map_err(network_error)
            .map_err(map_error)?;
        let status = response.status().as_u16();
        if matches!(status, 401 | 403) {
            return Err(CatalogError::VerificationRequired);
        }
        if status != 200 {
            return Err(CatalogError::UpstreamStatus(status));
        }
        read_limited(&mut response)
            .await
            .map_err(|error| match error {
                PlaybackError::InvalidModel => CatalogError::TooLarge,
                PlaybackError::Timeout => CatalogError::Timeout,
                _ => CatalogError::Transport,
            })
    }
}

fn search_params(
    query: &SearchQuery,
    route: &crate::catalog::SearchRoute,
    identity: &super::identity::Identity,
) -> BTreeMap<String, String> {
    let mut params = BTreeMap::new();
    for (key, value) in [
        ("ac", "wifi"),
        ("aid", "8662"),
        ("app_name", "novelread"),
        ("channel", "update_64"),
        ("device_brand", "Redmi"),
        ("device_platform", "android"),
        ("device_type", "25053RT47C"),
        ("dpi", "520"),
        ("host_abi", "arm64-v8a"),
        ("dragon_device_type", "phone"),
        ("pv_player", "72232"),
        ("compliance_status", "0"),
        ("need_personal_recommend", "1"),
        ("player_so_load", "1"),
        ("is_android_pad_screen", "0"),
        ("language", "zh"),
        ("manifest_version_code", "72232"),
        ("os", "android"),
        ("os_api", "36"),
        ("os_version", "16"),
        ("resolution", "1280*2772"),
        ("ssmix", "a"),
        ("update_version_code", "72232"),
        ("version_code", "72232"),
        ("version_name", "7.2.2.32"),
        ("bookshelf_search_plan", "4"),
        ("count", "20"),
        ("tab_type", "11"),
        ("use_correct", "true"),
        ("user_is_login", "0"),
    ] {
        params.insert(key.into(), value.into());
    }
    params.insert("cdid".into(), identity.cdid.clone());
    params.insert("device_id".into(), identity.device_id.clone());
    params.insert("iid".into(), identity.install_id.clone());
    params.insert("query".into(), query.term().into());
    params.insert("offset".into(), route.app_offset().to_string());
    if let Some(cursor) = route.app_cursor() {
        params.insert("search_id".into(), cursor.search_id.clone());
        params.insert("passback".into(), cursor.passback.clone());
    }
    params
}

fn map_error(error: PlaybackError) -> CatalogError {
    match error {
        PlaybackError::Timeout => CatalogError::Timeout,
        PlaybackError::Configuration => CatalogError::Configuration,
        _ => CatalogError::Transport,
    }
}

#[cfg(test)]
mod tests;
