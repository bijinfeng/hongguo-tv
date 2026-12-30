use std::collections::BTreeSet;
use std::env;
use std::fs;
use std::path::Path;
use std::process::{Child, Stdio};
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use serde_json::{Map, Value, json};
use url::Url;

use crate::cli::Target;
use crate::live::{
    Interrupt, STOP_GRACE, api_binary, append_host_line, browser_ack_deadline,
    browser_startup_deadline, consume_host, encode_uri_component, host_environment, iso_now,
    now_millis, random_uuid, sha256_path, slug_now, stop_live_host, stream_child_lines,
    wait_for_browser_request, wait_for_ready_origin, wrapper_binary, write_json_file,
};
use crate::process::{
    SpawnOptions, executable, root, run_cargo, runtime_config, spawn_in, terminate_child,
};
const REQUIREMENT: &str =
    "Expected macos|web --anonymous-live on macOS; requires a real host and real network";
const DEFAULT_BROWSER: &str = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const DISCOVERY_TEMPLATE: &str = r#"import {expect,open,test} from 'nsh/test';
const artifacts=__ARTIFACTS__;
const searchCandidates=__SEARCH_CANDIDATES__;
const candidates=__CANDIDATES__;
test('real anonymous search discover detail actors return',async()=>{
 const app=await open('../App.tsx',{width:1440,height:1000,colorScheme:'light',locale:'zh-CN',network:'live'});
 __START_WAIT__
 try{
 for(const colorScheme of ['light','dark'] as const){
  if(colorScheme==='dark'){
   await app.setColorScheme('dark');
   await app.press('id:nav-search');
   await app.waitFor('id:results',{timeout:35000});
   await app.waitFor('id:search-provider-all',{timeout:35000});
   await app.clear('id:search-input');
  }
  const capture=async(name:string)=>{await app.wait(600);await app.screenshot(artifacts+'/'+name+'-'+colorScheme+'.png');};
  const searchCardId=(provider:string,seriesId:string)=>app.shows('id:drama-'+provider+'-'+seriesId)?'id:drama-'+provider+'-'+seriesId:'id:drama-'+seriesId;
  const waitSearchCard=async(candidate:{series_id:string;provider_id?:string},timeout=35000)=>{
   const provider=candidate.provider_id||'hongguo';
   await app.waitUntil(()=>app.shows('id:drama-'+provider+'-'+candidate.series_id)||app.shows('id:drama-'+candidate.series_id),{timeout});
   return searchCardId(provider,candidate.series_id);
  };
  let accepted:{seriesId:string;title:string;actorId:string;actorWorks:boolean;relatedReal:boolean;seasonId:string}|undefined;
  try {
   if(colorScheme==='light'){
    await app.press('id:nav-search');
    await app.waitFor('id:results',{timeout:35000});
    await app.waitFor('id:search-provider-all',{timeout:35000});
   }
   await app.type('id:search-input',__TERM__);
   await app.submit('id:search-input');
   await waitSearchCard(searchCandidates[0]);
  await capture('search');
  await app.press('id:nav-calendar');
  await app.waitFor('id:calendar-results',{timeout:35000});
  await capture('calendar');
  let source:typeof candidates[number]|undefined;
  for(const candidate of candidates){
   const card='id:calendar-released-'+candidate.series_id;
   await app.waitFor(card,{timeout:35000});
   await app.press(card);
   await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
   await capture('detail-'+candidate.series_id);
   for(let step=0;step<12 && !app.shows('id:detail-actors');step++) await app.scroll('id:detail-scroll',500);
   if(app.count('id:detail-actors')){source=candidate;break;}
   await app.back();
   await app.waitFor('id:calendar-results',{timeout:35000});
  }
  if(!source) throw new Error('No real anonymous calendar detail exposed actors; no fabricated replacement');
  await app.waitFor('id:detail-actors',{timeout:35000});
  for(let step=0;step<12 && !app.shows('id:detail-actor-'+source.actor_id);step++) await app.scroll('id:detail-scroll',400);
  await app.waitFor('id:detail-actor-'+source.actor_id,{timeout:35000});
  await capture('actors');
  const beforeActor=app.requests().length;
  await app.press('id:detail-actor-'+source.actor_id);
  await app.waitFor('id:actor-works',{timeout:35000});
  await app.waitUntil(()=>app.requests().slice(beforeActor).some(r=>{
   const url=new URL(r.url);return url.pathname==='/api/v1/actors/works'&&url.searchParams.get('actor_id')===source.actor_id;
  }),{timeout:35000});
  await capture('actor-works');
  await app.back();
  await app.waitFor('id:detail-actor-'+source.actor_id,{timeout:35000});
  await capture('actor-source-return');
  let seasonId='';
  if(source.other_season){
   seasonId=source.other_season.series_id;
   for(let step=0;step<12;step++) await app.scroll('id:detail-scroll',-500);
   await app.waitFor('id:season-'+seasonId,{timeout:35000});
   const beforeSeason=app.requests().length;
   await app.press('id:season-'+seasonId);
   await app.waitUntil(()=>app.requests().slice(beforeSeason).some(r=>{
    const url=new URL(r.url);return url.pathname==='/api/v1/series/detail'&&url.searchParams.get('series_id')===seasonId;
   }),{timeout:35000});
   await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
   await capture('season-detail');
   await app.press(app.count('id:season-'+source.series_id)?'id:season-'+source.series_id:'id:season-source');
   await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
   await capture('season-return');
  }
  if(source.has_related){
   for(let step=0;step<12 && !app.shows('相关作品');step++) await app.scroll('id:detail-scroll',300);
   await app.scroll('id:detail-scroll',450);
   await app.waitUntil(()=>app.texts().includes('相关作品')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
   const texts=app.texts();
   const heading=texts.indexOf('相关作品');
   const relatedTitle=texts[heading+1];
   if(heading<0||!relatedTitle) throw new Error('Real related title is not reachable');
   await capture('related');
   const before=app.requests().length;
   await app.press('text:'+relatedTitle);
   await app.waitUntil(()=>app.requests().slice(before).some(r=>{
    const url=new URL(r.url);const id=url.searchParams.get('series_id');
    return url.pathname==='/api/v1/series/detail'&&!!id&&id!==source.series_id;
   }),{timeout:35000});
   await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
   const detailRequest=app.requests().slice(before).find(r=>{
    const url=new URL(r.url);return url.pathname==='/api/v1/series/detail'&&url.searchParams.get('series_id')!==source.series_id;
   });
   const relatedId=detailRequest&&new URL(detailRequest.url).searchParams.get('series_id');
   if(!relatedId) throw new Error('Related navigation did not request a distinct exact identity');
   await capture('related-detail');
   await app.back();
   await app.waitFor('id:detail-related',{timeout:35000});
   await app.waitFor('id:drama-'+relatedId,{timeout:35000});
   await capture('related-return');
  }
  await app.back();
  await app.waitFor('id:calendar-results',{timeout:35000});
  await app.waitFor('id:calendar-released-'+source.series_id,{timeout:35000});
  await capture('calendar-return');
  accepted={seriesId:source.series_id,title:source.title,actorId:source.actor_id,actorWorks:true,relatedReal:!!source.has_related,seasonId};
  expect(app.requests().some(r=>r.method==='POST' && new URL(r.url).pathname!=='/api/v1/search/history')).toBe(false);
  } finally {
   try{await capture('final');}
   finally{console.log('LIVE_DISCOVERY_REQUESTS:'+JSON.stringify({colorScheme,accepted,requests:app.requests()}));}
  }
 }
 } finally { app.dispose(); }
},360000);
"#;

fn discovery_stage(
    artifacts: &std::path::Path,
    search_candidates: &[Value],
    candidates: &[Value],
    term: &str,
    target: &str,
) -> Result<String> {
    let artifacts_json = serde_json::to_string(&artifacts.to_string_lossy())?;
    let search_candidates_json = serde_json::to_string(search_candidates)?;
    let candidates_json = serde_json::to_string(candidates)?;
    let term_json = serde_json::to_string(term)?;
    let start_wait = if target == "macos" {
        "await app.waitUntil(()=>app.window('main').state()?.focused===true,{timeout:60000});"
    } else {
        "await app.waitFor('id:search-input',{timeout:60000});"
    };
    Ok(DISCOVERY_TEMPLATE
        .replace("__ARTIFACTS__", &artifacts_json)
        .replace("__SEARCH_CANDIDATES__", &search_candidates_json)
        .replace("__CANDIDATES__", &candidates_json)
        .replace("__TERM__", &term_json)
        .replace("__START_WAIT__", start_wait))
}

fn get_json(
    client: &reqwest::blocking::Client,
    interrupt: &Interrupt,
    origin: &str,
    path: &str,
    name: &str,
    artifacts: &std::path::Path,
) -> Result<Value> {
    if interrupt.is_set() {
        bail!("Live acceptance interrupted");
    }
    let response = client
        .get(format!("{origin}{path}"))
        .timeout(Duration::from_secs(35))
        .send()
        .with_context(|| format!("Live {path}: request failed"))?;
    let status = response.status();
    let json = response
        .json::<Value>()
        .with_context(|| format!("Live {path}: invalid JSON"))?;
    write_json_file(&artifacts.join(format!("{name}.json")), &json)?;
    if !status.is_success() || json.get("ok").and_then(Value::as_bool) != Some(true) {
        bail!("Live {path}: HTTP {}", status.as_u16());
    }
    Ok(json.get("data").cloned().unwrap_or(Value::Null))
}

fn is_loopback_origin(origin: &str) -> bool {
    let Ok(url) = Url::parse(origin) else {
        return false;
    };
    let Some(port) = url.port().filter(|port| *port > 0) else {
        return false;
    };
    url.scheme() == "http"
        && url.host_str() == Some("127.0.0.1")
        && url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && origin == format!("http://127.0.0.1:{port}")
}

fn start_api(
    binary: &Path,
    data_dir: &Path,
    port: Option<u16>,
    allow_origin: Option<&str>,
    interrupt: &Interrupt,
) -> Result<(Child, String)> {
    let mut args = vec![
        "--data-dir".to_string(),
        data_dir.to_string_lossy().into_owned(),
    ];
    if let Some(port) = port {
        args.push("--port".to_string());
        args.push(port.to_string());
    }
    if let Some(origin) = allow_origin {
        args.push("--allow-origin".to_string());
        args.push(origin.to_string());
    }
    let refs = args.iter().map(String::as_str).collect::<Vec<_>>();
    let mut child = spawn_in(
        binary,
        &refs,
        root(),
        &[],
        SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::inherit(), false),
    )
    .with_context(|| format!("cannot start Rust API {}", binary.display()))?;
    interrupt.track(child.id(), false);
    let origin = wait_for_ready_origin(&mut child, Duration::from_secs(15))?;
    Ok((child, origin))
}

pub fn run(args: &[String]) -> Result<()> {
    let target = args.first().map(String::as_str).unwrap_or("");
    if args.len() != 2 || !matches!(target, "macos" | "web") || args[1] != "--anonymous-live" {
        bail!(REQUIREMENT);
    }
    crate::live::require_macos(REQUIREMENT)?;

    let artifacts = root().join("artifacts/live-discovery").join(slug_now());
    fs::create_dir_all(&artifacts)?;
    let runtime = root().join("apps/harness/runtime.generated.json");
    let previous =
        fs::read(&runtime).with_context(|| format!("cannot read {}", runtime.display()))?;
    run_cargo(&["build", "--locked", "-p", "hongguo-core-api"])?;
    let binary = api_binary()?;
    let data_dir = artifacts.join("data");

    let interrupt = Interrupt::install()?;
    let mut api: Option<Child> = None;
    let mut evidence = Map::new();
    evidence.insert("startedAt".into(), json!(iso_now()));
    evidence.insert(
        "source".into(),
        json!("current anonymous upstream through production Rust API"),
    );
    evidence.insert("entry".into(), json!("apps/harness/App.tsx"));
    evidence.insert("host".into(), json!(target));
    evidence.insert("syntheticResponses".into(), json!(false));
    evidence.insert("passed".into(), json!(false));
    evidence.insert(
        "scope".into(),
        json!(if target == "macos" {
            "Production Web entry on a visible macOS NSH host through real Rust HTTP API; not Desktop native or TV acceptance"
        } else {
            "Production Web entry in Chromium with exact origin policy and live browser HTTP; not Desktop native, macOS native or TV acceptance"
        }),
    );
    evidence.insert(
        "sourceHead".into(),
        json!(crate::process::output("git", &["rev-parse", "HEAD"])?),
    );
    evidence.insert(
        "entrySha256".into(),
        json!(sha256_path(&root().join("apps/harness/App.tsx"))?),
    );

    let client = reqwest::blocking::Client::builder()
        .build()
        .context("cannot initialize HTTP client")?;
    let mut host: Option<Child> = None;
    let outcome: Result<()> = (|| {
        let (started, origin) = start_api(&binary, &data_dir, None, None, &interrupt)?;
        api = Some(started);
        let term = "重生";
        let search = get_json(
            &client,
            &interrupt,
            &origin,
            &format!("/api/v1/search?q={}", encode_uri_component(term)),
            "search",
            &artifacts,
        )?;
        let search_candidates = search
            .get("items")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .take(1)
                    .map(|item| {
                        json!({
                            "series_id": item.get("series_id").cloned().unwrap_or(Value::Null),
                            "provider_id": item.get("provider_id").and_then(Value::as_str).unwrap_or("hongguo"),
                            "title": item.get("title").cloned().unwrap_or(Value::Null),
                        })
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        if search_candidates.is_empty() {
            bail!("Real search returned no items; no fabricated replacement");
        }
        let calendar = get_json(
            &client,
            &interrupt,
            &origin,
            "/api/v1/lists/calendar",
            "calendar",
            &artifacts,
        )?;
        let mut candidates: Vec<Value> = Vec::new();
        evidence.insert("candidateChecks".into(), json!([]));
        for item in calendar
            .get("items")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
            .take(15)
        {
            if interrupt.is_set() {
                bail!("Live acceptance interrupted");
            }
            let entry = item.get("entry").cloned().unwrap_or(Value::Null);
            if entry.get("kind").and_then(Value::as_str) != Some("released") {
                continue;
            }
            let drama = entry.get("drama").cloned().unwrap_or(Value::Null);
            let series_id = drama.get("series_id").and_then(Value::as_str).unwrap_or("");
            let provider_id = drama
                .get("provider_id")
                .and_then(Value::as_str)
                .unwrap_or("hongguo");
            let title = drama.get("title").cloned().unwrap_or(Value::Null);
            let content_type = drama
                .get("content_type")
                .and_then(Value::as_str)
                .unwrap_or("");
            if series_id.is_empty() {
                continue;
            }
            let detail = match get_json(
                &client,
                &interrupt,
                &origin,
                &format!(
                    "/api/v1/series/detail?series_id={}&content_type={}",
                    encode_uri_component(series_id),
                    encode_uri_component(content_type)
                ),
                &format!("candidate-{series_id}"),
                &artifacts,
            ) {
                Ok(detail) => detail,
                Err(error) => {
                    if let Some(checks) = evidence
                        .get_mut("candidateChecks")
                        .and_then(Value::as_array_mut)
                    {
                        checks.push(json!({
                            "series_id": series_id,
                            "title": title,
                            "skipped": format!("{error:#}"),
                        }));
                    }
                    continue;
                }
            };
            let actors = detail
                .get("actors")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let Some(actor_id) = actors
                .iter()
                .filter_map(|actor| actor.get("actor_id").and_then(Value::as_str))
                .find(|id| !id.is_empty())
            else {
                continue;
            };
            let has_related = detail
                .get("related")
                .and_then(Value::as_array)
                .is_some_and(|related| !related.is_empty());
            let other_season = match get_json(
                &client,
                &interrupt,
                &origin,
                &format!(
                    "/api/v1/series/seasons?series_id={}",
                    encode_uri_component(series_id)
                ),
                &format!("seasons-{series_id}"),
                &artifacts,
            ) {
                Ok(seasons) => seasons
                    .get("items")
                    .and_then(Value::as_array)
                    .and_then(|items| {
                        items.iter().find(|season| {
                            season.get("playable").and_then(Value::as_bool) == Some(true)
                                && season.get("upcoming").and_then(Value::as_bool) != Some(true)
                                && season
                                    .get("drama")
                                    .and_then(|drama| drama.get("series_id"))
                                    .and_then(Value::as_str)
                                    .is_some_and(|id| id != series_id)
                        })
                    })
                    .map(|season| {
                        json!({
                            "series_id": season.pointer("/drama/series_id").cloned().unwrap_or(Value::Null),
                            "title": season.pointer("/drama/title").cloned().unwrap_or(Value::Null),
                        })
                    })
                    .unwrap_or(Value::Null),
                Err(_) => Value::Null,
            };
            if let Some(checks) = evidence
                .get_mut("candidateChecks")
                .and_then(Value::as_array_mut)
            {
                checks.push(json!({
                    "series_id": series_id,
                    "title": title,
                    "actors": actors.len(),
                    "has_related": has_related,
                    "other_season": !other_season.is_null(),
                }));
            }
            candidates.push(json!({
                "series_id": series_id,
                "provider_id": provider_id,
                "title": title,
                "actor_id": actor_id,
                "has_related": has_related,
                "other_season": other_season,
            }));
            if candidates.len() >= 3 {
                break;
            }
        }
        if candidates.is_empty() {
            bail!(
                "Real anonymous calendar returned no actor-bearing detail; no fabricated replacement"
            );
        }
        evidence.insert("term".into(), json!(term));
        evidence.insert(
            "searchCandidates".into(),
            Value::Array(search_candidates.clone()),
        );
        evidence.insert("candidates".into(), Value::Array(candidates.clone()));
        evidence.insert("actorActionsAccepted".into(), json!(false));
        runtime_config(Target::Harness, Some(&origin), None, root())?;
        let file = root().join("apps/harness/.nsh/LiveDiscovery.test.tsx");
        let generated = discovery_stage(&artifacts, &search_candidates, &candidates, term, target)?;
        if let Some(parent) = file.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&file, &generated).with_context(|| format!("cannot write {}", file.display()))?;
        if interrupt.is_set() {
            bail!("Live acceptance interrupted");
        }
        let handshake = artifacts
            .join("live-discovery-browser")
            .to_string_lossy()
            .into_owned();
        let nonce = random_uuid()?;
        let startup_deadline = browser_startup_deadline(u64::MAX, now_millis());
        let browser =
            env::var("HONGGUO_LIVE_BROWSER").unwrap_or_else(|_| DEFAULT_BROWSER.to_string());
        let group = target == "web";
        let mut nsh_args = vec![
            "test".to_string(),
            ".nsh/LiveDiscovery.test.tsx".to_string(),
            "--target".to_string(),
            target.to_string(),
        ];
        if target == "macos" {
            nsh_args.push("--foreground".to_string());
        } else {
            nsh_args.push("--browser".to_string());
            nsh_args.push(wrapper_binary()?.to_string_lossy().into_owned());
        }
        let environment = host_environment(&[
            ("HONGGUO_LIVE_HANDSHAKE", handshake.clone()),
            ("HONGGUO_LIVE_NONCE", nonce.clone()),
            ("HONGGUO_LIVE_BROWSER", browser),
            ("HONGGUO_LIVE_DEADLINE", startup_deadline.to_string()),
        ])?;
        let arg_refs = nsh_args.iter().map(String::as_str).collect::<Vec<_>>();
        let mut child = spawn_in(
            executable("nsh"),
            &arg_refs,
            &root().join("apps/harness"),
            &environment,
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::piped(), group),
        )?;
        interrupt.track(child.id(), group);
        let receiver = stream_child_lines(&mut child)?;
        host = Some(child);
        let log_path = artifacts.join("live-discovery.log");
        if target == "web" {
            let request = wait_for_browser_request(
                host.as_mut().expect("host child"),
                &receiver,
                Path::new(&format!("{handshake}.request.json")),
                startup_deadline,
                &interrupt,
                &log_path,
            )?;
            let ack_deadline = browser_ack_deadline(startup_deadline, now_millis());
            let request_nonce = request.get("nonce").and_then(Value::as_str).unwrap_or("");
            let request_pid = request.get("nshPid").and_then(Value::as_i64).unwrap_or(-1);
            let request_origin = request.get("origin").and_then(Value::as_str).unwrap_or("");
            if request_nonce != nonce
                || request_pid != host.as_ref().expect("host child").id() as i64
                || !is_loopback_origin(request_origin)
            {
                bail!("Browser origin handshake identity differs");
            }
            if let Some(mut old) = api.take() {
                terminate_child(&mut old, false, STOP_GRACE)?;
            }
            let port = Url::parse(&origin).ok().and_then(|url| url.port());
            let (restarted, next) =
                start_api(&binary, &data_dir, port, Some(request_origin), &interrupt)?;
            api = Some(restarted);
            if next != origin {
                bail!("Rust API origin changed");
            }
            let remaining = ack_deadline.saturating_sub(now_millis());
            if remaining == 0 {
                bail!("Browser origin authorization timed out");
            }
            let response = client
                .get(format!("{origin}/api/v1/library"))
                .header("Origin", request_origin)
                .timeout(Duration::from_millis(remaining.min(5000)))
                .send()
                .context("Browser origin policy request failed")?;
            if response.status().as_u16() != 200 {
                bail!("Browser origin was not accepted");
            }
            if now_millis() >= ack_deadline {
                bail!("Browser origin authorization timed out");
            }
            let temporary = format!("{handshake}.ack.tmp");
            fs::write(
                &temporary,
                serde_json::to_string(&json!({"nonce": nonce, "origin": request_origin}))?,
            )?;
            fs::rename(&temporary, format!("{handshake}.ack.json"))?;
        }
        let mut captured = BTreeSet::new();
        if let Some(child) = host.as_mut() {
            consume_host(
                child,
                &receiver,
                &interrupt,
                || {
                    if let Some(api) = api.as_mut()
                        && let Some(status) = api.try_wait()?
                    {
                        bail!("Rust API stopped during live discovery: {status}");
                    }
                    Ok(())
                },
                |event| {
                    println!("{}", event.line);
                    append_host_line(&log_path, &event.line)?;
                    let marker = "LIVE_DISCOVERY_REQUESTS:";
                    if let Some(index) = event.line.find(marker) {
                        let record: Value =
                            serde_json::from_str(&event.line[index + marker.len()..])
                                .context("LIVE_DISCOVERY_REQUESTS is not valid JSON")?;
                        let color = record
                            .get("colorScheme")
                            .and_then(Value::as_str)
                            .unwrap_or("");
                        if color != "light" && color != "dark" {
                            bail!("Unknown host theme");
                        }
                        write_json_file(
                            &artifacts.join(format!("requests-{color}.json")),
                            record.get("requests").unwrap_or(&Value::Null),
                        )?;
                        write_json_file(
                            &artifacts.join(format!("journey-{color}.json")),
                            record.get("accepted").unwrap_or(&Value::Null),
                        )?;
                        captured.insert(color.to_string());
                    }
                    Ok(())
                },
            )?;
        }
        if captured.len() != 2 {
            bail!("Missing live host request evidence");
        }
        if interrupt.is_set() {
            bail!("Live acceptance interrupted");
        }
        let library = get_json(
            &client,
            &interrupt,
            &origin,
            "/api/v1/library",
            "library-after",
            &artifacts,
        )?;
        let entries = library
            .get("entries")
            .and_then(Value::as_array)
            .ok_or_else(|| anyhow!("Browsing unexpectedly created viewing history"))?;
        if !entries.is_empty() {
            bail!("Browsing unexpectedly created viewing history");
        }
        let history = get_json(
            &client,
            &interrupt,
            &origin,
            "/api/v1/search/history",
            "search-history-after",
            &artifacts,
        )?;
        let persisted = history
            .get("items")
            .and_then(Value::as_array)
            .is_some_and(|items| items.iter().any(|item| item.as_str() == Some(term)));
        if !persisted {
            bail!("The actual UI search was not persisted");
        }
        evidence.insert("actorActionsAccepted".into(), json!(true));
        evidence.insert("passed".into(), json!(true));
        Ok(())
    })();

    let mut run_error = None;
    if let Err(error) = outcome {
        evidence.insert("error".into(), json!(format!("{error:#}")));
        run_error = Some(error);
    }

    let mut failures = Vec::new();
    if let Some(mut child) = host.take() {
        failures.extend(stop_live_host(&mut child, target == "web"));
    }
    match fs::write(&runtime, &previous) {
        Ok(()) => match fs::read(&runtime) {
            Ok(restored) if restored == previous => {}
            Ok(_) => failures.push("Runtime restoration bytes differ".to_string()),
            Err(error) => failures.push(format!("{error:#}")),
        },
        Err(error) => failures.push(format!("{error:#}")),
    }
    if let Some(mut api) = api.take()
        && let Err(error) = terminate_child(&mut api, false, STOP_GRACE)
    {
        failures.push(format!("{error:#}"));
    }
    if interrupt.is_set() || !failures.is_empty() {
        evidence.insert("passed".into(), json!(false));
    }
    evidence.insert("cleanupErrors".into(), json!(failures));
    evidence.insert("interrupted".into(), json!(interrupt.is_set()));
    evidence.insert("completedAt".into(), json!(iso_now()));
    write_json_file(&artifacts.join("result.json"), &Value::Object(evidence))?;
    println!("Live discovery evidence: {}", artifacts.display());

    if let Some(error) = run_error {
        return Err(error);
    }
    if !failures.is_empty() {
        bail!("Live acceptance cleanup failed: {}", failures.join("; "));
    }
    if interrupt.is_set() {
        bail!("Live acceptance interrupted");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discovery_template_replaces_every_token() {
        let artifacts = std::path::Path::new("/tmp/artifacts/live-discovery/test");
        let search_candidates =
            vec![json!({"series_id": "42", "provider_id": "hongguo", "title": "重生"})];
        let candidates = vec![json!({
            "series_id": "42",
            "provider_id": "hongguo",
            "title": "重生",
            "actor_id": "7",
            "has_related": false,
            "other_season": null
        })];
        let generated =
            discovery_stage(artifacts, &search_candidates, &candidates, "重生", "web").unwrap();
        assert!(!generated.contains("__ARTIFACTS__"));
        assert!(!generated.contains("__SEARCH_CANDIDATES__"));
        assert!(!generated.contains("__CANDIDATES__"));
        assert!(!generated.contains("__TERM__"));
        assert!(!generated.contains("__START_WAIT__"));
        assert!(generated.contains(r#"const artifacts="/tmp/artifacts/live-discovery/test";"#));
        assert!(generated.contains(r#"await app.type('id:search-input',"重生");"#));
    }
}
