//! Development and acceptance API. Binds loopback only; never accesses legacy user data.
//!
//! Serves the shared HTTP contract to the harness and to native `http-preview` runs, which are
//! the only callers: it is not a shipped server and no product entry depends on it.
use hongguo_http_api::{DevPolicy, router_with_provider_service};
use hongguo_library::LibraryStore;
use hongguo_media::MediaStore;
use hongguo_playback_host::PlaybackService;
use hongguo_provider_hema::registration as hema_registration;
use hongguo_provider_hongguo::{
    AccountService, CatalogClient, registration as hongguo_registration,
};
use hongguo_provider_host::ProviderService;
use hongguo_provider_xifan::registration as xifan_registration;
use hongguo_radar::RadarService;
use std::{error::Error, io::Write};

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let mut port = 0_u16;
    let mut origin = None;
    let mut loopback_origins = false;
    let mut data_dir = None;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--port" => port = args.next().ok_or("--port needs a value")?.parse()?,
            "--data-dir" => {
                data_dir = Some(std::path::PathBuf::from(
                    args.next().ok_or("--data-dir needs a value")?,
                ))
            }
            "--allow-origin" => {
                let value = args.next().ok_or("--allow-origin needs a value")?;
                let raw_port = value
                    .strip_prefix("http://127.0.0.1:")
                    .ok_or("only loopback development origins are supported")?;
                if raw_port.parse::<u16>()? == 0 {
                    return Err("origin port must be nonzero".into());
                }
                origin = Some(value.parse()?);
            }
            "--allow-loopback-origins" => loopback_origins = true,
            _ => return Err(format!("Unknown argument: {arg}").into()),
        }
    }
    let data_dir = data_dir.ok_or("--data-dir is required; legacy data is never imported")?;
    if data_dir.as_os_str().is_empty() {
        return Err("--data-dir must not be empty".into());
    }
    let library = LibraryStore::open(data_dir.join("guest.sqlite3")).await?;
    let account = AccountService::open(&data_dir, library.clone()).await?;
    let catalog = CatalogClient::new()?;
    let registration = hongguo_registration(catalog.clone())?;
    let providers = ProviderService::with_plugins(
        vec![registration, xifan_registration()?, hema_registration()?],
        &data_dir,
        false,
    )?;
    let playback = PlaybackService::new(providers.clone(), MediaStore::new(&data_dir)?);
    let radar = RadarService::open(&data_dir)?;
    let listener = tokio::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, port)).await?;
    let address = listener.local_addr()?;
    if loopback_origins && origin.is_some() {
        return Err("--allow-origin and --allow-loopback-origins are mutually exclusive".into());
    }
    let policy = if loopback_origins {
        DevPolicy::new_loopback(address.port())
    } else {
        DevPolicy::new(address.port(), origin)
    };
    let app = router_with_provider_service(
        policy,
        catalog,
        providers,
        Some(library),
        Some(playback.clone()),
        Some(radar),
        Some(account.clone()),
    );
    let (sync_shutdown, sync_stopped) = tokio::sync::watch::channel(false);
    let sync_account = account.clone();
    let sync_worker = tokio::spawn(async move { sync_account.run_sync(sync_stopped).await });
    println!(
        "{}",
        serde_json::json!({"event":"ready", "origin":format!("http://{address}")})
    );
    std::io::stdout().flush()?;
    let shutdown_account = account.clone();
    let shutdown_sync = sync_shutdown.clone();
    let result = axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            shutdown().await;
            shutdown_account.stop_sync();
            shutdown_sync.send_replace(true);
            playback.close();
        })
        .await;
    account.stop_sync();
    sync_shutdown.send_replace(true);
    sync_worker.await??;
    result?;
    Ok(())
}

async fn shutdown() {
    #[cfg(unix)]
    {
        if let Ok(mut term) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            tokio::select! { _ = tokio::signal::ctrl_c() => {}, _ = term.recv() => {} }
            return;
        }
    }
    let _ = tokio::signal::ctrl_c().await;
}
