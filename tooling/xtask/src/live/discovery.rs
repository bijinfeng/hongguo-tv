use std::collections::BTreeSet;
use std::fs;
use std::process::Stdio;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use serde_json::{Map, Value, json};

use crate::cli::Target;
use crate::live::{
    Interrupt, STOP_GRACE, api_binary, consume_host, encode_uri_component, iso_now, sha256_path,
    slug_now, stream_child_lines, wait_for_ready_origin, write_json_file,
};
use crate::process::{
    SpawnOptions, executable, root, run_cargo, runtime_config, rust_environment, spawn_in,
    terminate_child,
};

const REQUIREMENT: &str =
    "Expected macos --anonymous-live; requires a visible macOS host and real network";

const DISCOVERY_TEMPLATE: &str = r#"import {expect,open,test} from 'nsh/test';
const artifacts=__ARTIFACTS__;
const candidates=__CANDIDATES__;
const seasonsById:Record<string,{drama:{series_id:string;title:string};playable:boolean;upcoming:boolean}[]>=__SEASONS__;
for(const colorScheme of ['light','dark'] as const) test('real anonymous search detail related return '+colorScheme,async()=>{
 const app=await open('../App.tsx',{width:1440,height:1000,colorScheme,network:'live'});
 const capture=async(name:string)=>{await app.wait(600);await app.screenshot(artifacts+'/'+name+'-'+colorScheme+'.png');};
 let accepted:{seriesId:string;title:string;relatedId:string;relatedTitle:string;actorSection:boolean;seasonId:string}|undefined;
 try {
  await app.waitUntil(()=>app.window('main').state()?.focused===true,{timeout:60000});
  await app.type('id:search-input',__TERM__);
  await app.submit('id:search-input');
  await app.waitFor('id:drama-'+candidates[0].series_id,{timeout:35000});
  await capture('search');
  let source:typeof candidates[number]|undefined;
  for(const candidate of candidates){
   await app.waitFor('id:drama-'+candidate.series_id);
   await app.press('id:drama-'+candidate.series_id);
   await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
   await capture('detail-'+candidate.series_id);
   if(app.count('id:detail-related')){source=candidate;break;}
   await app.back();
  }
  if(!source) throw new Error('No real related works in the current first result; no fabricated replacement');
  const actorSection=app.count('id:detail-actors')>0;
  const season=seasonsById[source.series_id].find(row=>row.playable&&!row.upcoming&&row.drama.series_id!==source.series_id);
  if(!season) throw new Error('No other real playable season in the actual selected source; no fabricated replacement');
  const seasonId=season.drama.series_id;
  await app.waitFor('id:season-'+seasonId,{timeout:35000});
  const beforeSeason=app.requests().length;
  await app.press('id:season-'+seasonId);
  await app.waitUntil(()=>app.requests().slice(beforeSeason).some(r=>{
   const url=new URL(r.url);return url.pathname==='/api/v1/series/detail'&&url.searchParams.get('series_id')===seasonId;
  }),{timeout:35000});
  await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
  expect(app.shows('id:navigation-page-1 >> text:'+season.drama.title)).toBe(true);
  await capture('season-detail');
  await app.press(app.count('id:season-'+source.series_id)?'id:season-'+source.series_id:'id:season-source');
  await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
  expect(app.shows('id:navigation-page-1 >> text:'+source.title)).toBe(true);
  await capture('season-return');
  await app.waitFor('id:detail-related',{timeout:35000});
  await app.waitUntil(()=>!app.shows('id:detail-episodes-loading'),{timeout:35000});
  for(let step=0;step<12 && !app.shows('相关作品');step++) await app.scroll('id:detail-scroll',250);
  await app.scroll('id:detail-scroll',450);
  await app.waitUntil(()=>app.texts().includes('相关作品')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
  const texts=app.texts();
  const heading=texts.indexOf('相关作品');
  const relatedTitle=texts[heading+1];
  if(heading<0||!relatedTitle) throw new Error('Real related title is not reachable');
  await capture('related');
  const before=app.requests().length;
  await app.press('text:'+relatedTitle);
  await app.waitFor('id:navigation-page-2',{timeout:35000});
  await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
  const detailRequest=app.requests().slice(before).find(r=>new URL(r.url).pathname==='/api/v1/series/detail');
  const relatedId=detailRequest&&new URL(detailRequest.url).searchParams.get('series_id');
  if(!relatedId||relatedId===source.series_id) throw new Error('Related navigation did not request a distinct exact identity');
  expect(app.shows('id:navigation-page-2 >> text:'+relatedTitle)).toBe(true);
  accepted={seriesId:source.series_id,title:source.title,relatedId,relatedTitle,actorSection,seasonId};
  await capture('related-detail');
  await app.back();
  await app.waitFor('id:navigation-page-1');
  await app.waitFor('id:drama-'+relatedId);
  await capture('related-return');
  await app.setViewport(780,780);
  await app.waitFor('id:drama-'+relatedId);
  await capture('narrow-related-return');
  const beforeEnter=app.requests().length;
  await app.keyboard.press('enter');
  await app.waitFor('id:navigation-page-2',{timeout:35000});
  await app.waitUntil(()=>app.requests().slice(beforeEnter).some(r=>{
   const url=new URL(r.url);return url.pathname==='/api/v1/series/detail'&&url.searchParams.get('series_id')===relatedId;
  }),{timeout:35000});
  await app.waitUntil(()=>app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading'),{timeout:35000});
  expect(app.shows('id:navigation-page-2 >> text:'+relatedTitle)).toBe(true);
  await app.back();
  await app.waitFor('id:navigation-page-1');
  await app.setViewport(1440,1000);
  await app.waitFor('id:drama-'+relatedId);
  await capture('wide-related-return');
  await app.back();
  await app.waitFor('id:navigation-page-0');
  await app.waitFor('id:drama-'+source.series_id);
  await capture('search-return');
  expect(app.requests().some(r=>r.method==='POST' && new URL(r.url).pathname!=='/api/v1/search/history')).toBe(false);
 } finally {
  await capture('final');
  console.log('LIVE_DISCOVERY_REQUESTS:'+JSON.stringify({colorScheme,accepted,requests:app.requests()}));
 }
},180000);
"#;

fn discovery_stage(
    artifacts: &std::path::Path,
    candidates: &[Value],
    seasons_by_id: &Map<String, Value>,
    term: &str,
) -> Result<String> {
    let artifacts_json = serde_json::to_string(&artifacts.to_string_lossy())?;
    let candidates_json = serde_json::to_string(candidates)?;
    let seasons_json = serde_json::to_string(&Value::Object(seasons_by_id.clone()))?;
    let term_json = serde_json::to_string(term)?;
    Ok(DISCOVERY_TEMPLATE
        .replace("__ARTIFACTS__", &artifacts_json)
        .replace("__CANDIDATES__", &candidates_json)
        .replace("__SEASONS__", &seasons_json)
        .replace("__TERM__", &term_json))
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

pub fn run(args: &[String]) -> Result<()> {
    if args.len() != 2 || args[0] != "macos" || args[1] != "--anonymous-live" {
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
    let data_arg = data_dir.to_string_lossy().into_owned();
    let mut api = spawn_in(
        &binary,
        &["--data-dir", data_arg.as_str()],
        root(),
        &[],
        SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::inherit(), false),
    )
    .with_context(|| format!("cannot start Rust API {}", binary.display()))?;

    let interrupt = Interrupt::install()?;
    interrupt.track(api.id(), false);
    let mut evidence = Map::new();
    evidence.insert("startedAt".into(), json!(iso_now()));
    evidence.insert(
        "source".into(),
        json!("current anonymous upstream through production Rust API"),
    );
    evidence.insert("entry".into(), json!("apps/harness/App.tsx"));
    evidence.insert("host".into(), json!("macos"));
    evidence.insert("syntheticResponses".into(), json!(false));
    evidence.insert("passed".into(), json!(false));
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
    let mut host: Option<std::process::Child> = None;
    let outcome: Result<()> = (|| {
        let origin = wait_for_ready_origin(&mut api, Duration::from_secs(15))?;
        let term = "重生";
        let search = get_json(
            &client,
            &interrupt,
            &origin,
            &format!("/api/v1/search?q={}&source=web", encode_uri_component(term)),
            "search",
            &artifacts,
        )?;
        let candidates = search
            .get("items")
            .and_then(Value::as_array)
            .map(|items| {
                items
                    .iter()
                    .take(1)
                    .map(|item| {
                        json!({
                            "series_id": item.get("series_id").cloned().unwrap_or(Value::Null),
                            "title": item.get("title").cloned().unwrap_or(Value::Null),
                        })
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        if candidates.is_empty() {
            bail!("Real search returned no items; no fabricated replacement");
        }
        let mut seasons_by_id = Map::new();
        for candidate in &candidates {
            let series_id = candidate
                .get("series_id")
                .and_then(Value::as_str)
                .ok_or_else(|| anyhow!("Real search candidate has no series_id"))?;
            let seasons = get_json(
                &client,
                &interrupt,
                &origin,
                &format!(
                    "/api/v1/series/seasons?series_id={}",
                    encode_uri_component(series_id)
                ),
                &format!("seasons-{series_id}"),
                &artifacts,
            )?;
            seasons_by_id.insert(
                series_id.to_string(),
                seasons.get("items").cloned().unwrap_or_else(|| json!([])),
            );
        }
        evidence.insert("term".into(), json!(term));
        evidence.insert("candidates".into(), Value::Array(candidates.clone()));
        evidence.insert("actorActionsAccepted".into(), json!(false));
        runtime_config(Target::Harness, Some(&origin), None, root())?;
        let file = root().join("apps/harness/.nsh/LiveDiscovery.test.tsx");
        let generated = discovery_stage(&artifacts, &candidates, &seasons_by_id, term)?;
        if let Some(parent) = file.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(&file, &generated).with_context(|| format!("cannot write {}", file.display()))?;
        if interrupt.is_set() {
            bail!("Live acceptance interrupted");
        }
        let mut child = spawn_in(
            executable("nsh"),
            &[
                "test",
                ".nsh/LiveDiscovery.test.tsx",
                "--target",
                "macos",
                "--foreground",
            ],
            &root().join("apps/harness"),
            &rust_environment()?,
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::piped(), false),
        )?;
        interrupt.track(child.id(), false);
        let receiver = stream_child_lines(&mut child)?;
        host = Some(child);
        let mut captured = BTreeSet::new();
        if let Some(child) = host.as_mut() {
            consume_host(
                child,
                &receiver,
                &interrupt,
                || Ok(()),
                |event| {
                    println!("{}", event.line);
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
        evidence.insert("passed".into(), json!(true));
        Ok(())
    })();

    let mut run_error = None;
    if let Err(error) = outcome {
        evidence.insert("error".into(), json!(format!("{error:#}")));
        run_error = Some(error);
    }

    let mut failures = Vec::new();
    if let Some(mut child) = host.take()
        && let Err(error) = terminate_child(&mut child, false, STOP_GRACE)
    {
        failures.push(format!("{error:#}"));
    }
    match fs::write(&runtime, &previous) {
        Ok(()) => match fs::read(&runtime) {
            Ok(restored) if restored == previous => {}
            Ok(_) => failures.push("Runtime restoration bytes differ".to_string()),
            Err(error) => failures.push(format!("{error:#}")),
        },
        Err(error) => failures.push(format!("{error:#}")),
    }
    if let Err(error) = terminate_child(&mut api, false, STOP_GRACE) {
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
        let candidates = vec![json!({"series_id": "42", "title": "重生"})];
        let mut seasons = Map::new();
        seasons.insert("42".to_string(), json!([]));
        let generated = discovery_stage(artifacts, &candidates, &seasons, "重生").unwrap();
        assert!(!generated.contains("__ARTIFACTS__"));
        assert!(!generated.contains("__CANDIDATES__"));
        assert!(!generated.contains("__SEASONS__"));
        assert!(!generated.contains("__TERM__"));
        assert!(generated.contains(r#"const artifacts="/tmp/artifacts/live-discovery/test";"#));
        assert!(generated.contains(r#"await app.type('id:search-input',"重生");"#));
    }
}
