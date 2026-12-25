use std::env;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::thread;
use std::time::Duration;

use anyhow::{Context, Result, anyhow, bail};
use chrono::{Datelike, Local};
use serde_json::{Map, Value, json};
use url::Url;

use crate::cli::Target;
use crate::live::{
    Interrupt, STOP_GRACE, api_binary, encode_uri_component, host_environment, iso_now, now_millis,
    random_uuid, require_macos, sha256_hex, sha256_path, slug_now, stop_live_host,
    stream_child_lines, wait_child, wait_for_ready_origin, wrapper_binary, write_json_file,
};
use crate::process::{
    SpawnOptions, executable, nsh_version, output_path, root, runtime_config, rust_environment,
    spawn_in, terminate_child,
};

const REQUIREMENT: &str = "Expected macos|web --anonymous-live [--history-only] [--provider <id>] on a supported host; requires a real host, upstream and playable media";
const TERM: &str = "重生";
const DEFAULT_BROWSER: &str = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const HISTORY_TEMPLATE: &str = r#"import {expect,open,test} from 'nsh/test';
const artifacts=__ARTIFACTS__;
const candidates=__CANDIDATES__;
const term=__TERM__;
const colorScheme=__COLOR_SCHEME__;
const deadline=__DEADLINE__;
test(__IDENTITY__,async()=>{
 const budget=(limit=120000)=>{const remaining=deadline-Date.now();if(remaining<=0)throw new Error('Stage/theme deadline exceeded');return Math.min(limit,remaining);};
 const app=await open('../App.tsx',{width:1440,height:1000,colorScheme,locale:'zh-CN',network:'live'});
 const first=candidates[0].series_id,second=candidates[1].series_id;
 const providerOf=(c:any)=>c.provider_id||'hongguo';
 const searchCardVisible=(c:any)=>app.shows('id:drama-'+providerOf(c)+'-'+c.series_id)||app.shows('id:drama-'+c.series_id);
 const waitSearchCard=async(c:any,timeout=budget())=>{
  await app.waitUntil(()=>searchCardVisible(c),{timeout});
  return app.shows('id:drama-'+providerOf(c)+'-'+c.series_id)?'id:drama-'+providerOf(c)+'-'+c.series_id:'id:drama-'+c.series_id;
 };
 const historyId=(c:any)=>providerOf(c)==='hongguo'?'history-'+c.series_id:'history-'+providerOf(c)+'-'+c.series_id;
 const historySelectId=(c:any)=>providerOf(c)==='hongguo'?'history-select-'+c.series_id:'history-select-'+providerOf(c)+'-'+c.series_id;
 const historyRemoveId=(c:any)=>providerOf(c)==='hongguo'?'history-remove-'+c.series_id:'history-remove-'+providerOf(c)+'-'+c.series_id;
 const historyOpenId=(c:any)=>providerOf(c)==='hongguo'?'history-open-'+c.series_id:'history-open-'+providerOf(c)+'-'+c.series_id;
 const bySeries=(id:string)=>candidates.find((c:any)=>c.series_id===id);
 let current=__STAGE_NAME__;
 const record=(name:string,details:unknown={})=>console.log('LIVE_HISTORY:'+JSON.stringify({colorScheme,stage:name,at:new Date().toISOString(),details,requests:app.requests()}));
 const capture=async(name:string)=>{current=name;await app.wait(Math.min(300,budget()));await app.screenshot(artifacts+'/'+name+'-'+colorScheme+'.png');};
 const history=async()=>{
  for(let depth=0;!app.shows('id:nav-history')&&depth<5;depth++)await app.back();
  await app.waitFor('id:nav-history',{timeout:budget()});await app.press('id:nav-history');
  await app.waitFor('id:history-page',{timeout:budget()});
 };
 const manage=async(entry=candidates[0])=>{
  await history();await app.waitFor('id:'+historyId(entry),{timeout:budget()});
  await app.waitFor('id:history-manage',{timeout:budget()});await app.press('id:history-manage');
  await app.waitFor('id:'+historySelectId(entry),{timeout:budget()});
 };
 const clock=()=>{
  for(const text of app.texts()){
   const match=/^(\d{2,}):(\d{2})(?::(\d{2}))?\s*\/\s*/.exec(text);
   if(match)return match[3]===undefined?Number(match[1])*60+Number(match[2]):Number(match[1])*3600+Number(match[2])*60+Number(match[3]);
  }
  return -1;
 };
 const reveal=async()=>{
  if(!app.shows('id:player-timeline')){
   await app.keyboard.press('tab');
   await app.waitFor('id:player-timeline',{timeout:budget()});
  }
 };
 const play=async(index:number,name:string,expected:string[])=>{
  const seriesId=candidates[index].series_id;
  record(name+'-navigate');
  await app.waitFor('id:nav-discover',{timeout:budget()});await app.press('id:nav-discover');
  await capture(name+'-discover');record(name+'-discover-ready');
  await app.waitFor('id:search-input',{timeout:budget()});await app.clear('id:search-input');
  await app.type('id:search-input',term);await app.submit('id:search-input');
  await capture(name+'-search');record(name+'-search-submitted');
  for(let page=0;page<5 && candidates.some(candidate=>!searchCardVisible(candidate));page++){
   if(!app.shows('id:search-more'))break;
   await app.press('id:search-more');
   await app.wait(1000);
  }
  for(const candidate of candidates)await waitSearchCard(candidate,budget());
  record(name+'-search-ready');
  await app.press(await waitSearchCard(candidates[index],budget()));
  await capture(name+'-detail');record(name+'-detail-opened');
  await app.waitUntil(()=>app.shows('id:detail-episodes-error')||(app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading')),{timeout:budget()});
  if(app.shows('id:detail-episodes-error'))throw new Error('Real detail failed for '+seriesId+': '+app.texts().join(' | '));
  await capture(name+'-detail-ready');record(name+'-detail-ready',{texts:app.texts()});
  await app.press('id:detail-start');record(name+'-start-pressed');
  for(let attempt=0;attempt<2;attempt++){
   await app.waitUntil(()=>app.shows('text:播放遇到问题')||app.enabled('id:player-timeline'),{timeout:budget(35000)});
   if(!app.shows('text:播放遇到问题'))break;
   expect(app.texts().includes('播放中')).toBe(false);
   await capture(name+'-playback-error-'+attempt);
   record(name+'-playback-error',{series_id:seriesId,attempt,texts:app.texts()});
   if(attempt===1)throw new Error('Real playback failed after one explicit UI retry: '+seriesId);
   await app.press('label:重试');record(name+'-retry-pressed',{series_id:seriesId});
  }
  await reveal();
  await app.waitFor('id:player-timeline',{timeout:budget()});
  await capture(name+'-player');record(name+'-player-opened');
  await app.waitUntil(()=>app.enabled('id:player-timeline'),{timeout:budget()});
  record(name+'-media-ready');
  await app.wait(Math.min(3500,budget()));
  await reveal();
  const initial=0;
  const progressed=clock();
  if(progressed<3)throw new Error('Real media did not advance: '+progressed);
  if(app.shows('id:season-picker')){
   expect(app.texts().includes('播放中')).toBe(true);
   await capture(name+'-playing-season');record(name+'-playing-season',{inspected:true});
  }else record(name+'-playing-season',{inspected:false});
  await app.press('label:暂停');
  expect(app.texts().includes('播放中')).toBe(false);
  await capture(name+'-paused');record(name+'-media-progress',{series_id:seriesId,initial,progressed});
  const pausedAt=clock();await app.wait(Math.min(1500,budget()));
  await reveal();
  expect(clock()).toBe(pausedAt);
  await app.press('label:播放');
  await app.wait(Math.min(2500,budget()));
  await reveal();
  const resumedAt=clock();
  if(resumedAt<pausedAt+2)throw new Error('Real media did not resume: '+resumedAt);
  if(app.shows('id:season-picker'))expect(app.texts().includes('播放中')).toBe(true);
  await capture(name+'-resumed');record(name+'-media-resumed',{series_id:seriesId,pausedAt,resumedAt});
  __PLAY_WAIT__
  await reveal();
  await app.press('label:暂停');
  expect(app.texts().includes('播放中')).toBe(false);
  await app.back();await history();
  for(const id of expected){const entry=bySeries(id);if(!entry)throw new Error('Expected candidate missing '+id);await app.waitFor('id:'+historyId(entry),{timeout:budget()});}
  for(const candidate of candidates)expect(app.shows('id:'+historyId(candidate))).toBe(expected.includes(candidate.series_id));
  await capture(name+'-history');
 };
 const confirm=async(name:string,expected:string[]=[])=>{
  await app.waitFor('id:history-confirm-confirm',{timeout:budget()});await capture(name+'-confirm');
  await app.press('id:history-confirm-confirm');
  await app.waitUntil(()=>!app.shows('id:history-confirm-confirm'),{timeout:budget()});
  await app.waitUntil(()=>candidates.every(candidate=>app.shows('id:'+historyId(candidate))===expected.includes(candidate.series_id)),{timeout:budget()});
  if(expected.length===0)await app.waitFor('id:history-empty-discover',{timeout:budget()});
  await capture(name+(expected.length===0?'-empty':'-retained'));
 };
 try{
  await app.waitFor('id:nav-history',{timeout:budget(60000)});
  record(__WINDOW_STATE_KEY__,{window:__WINDOW_STATE__,driverTarget:__DRIVER_TARGET__});
  expect(app.clock).toBe(null);
  __STEPS__
  record(__COMPLETE_KEY__,{texts:app.texts()});
 }catch(error){record(__FAILED_KEY__,{stage:current,error:String(error),texts:app.texts()});throw error;}
 finally{
  try{await app.screenshot(artifacts+'/'+__IDENTITY__+'-final.png');record(__FINAL_KEY__,{stage:current,texts:app.texts()});}
  finally{app.dispose();}
 }
},__TIMEOUT__);
"#;

fn valid_stage(stage: &str) -> bool {
    !stage.is_empty()
        && stage.chars().all(|character| {
            character.is_ascii_lowercase() || character.is_ascii_digit() || character == '-'
        })
}

fn local_day() -> String {
    let now = Local::now();
    format!("{:04}-{:02}-{:02}", now.year(), now.month(), now.day())
}

fn statistics_duration(snapshot: &Value) -> i64 {
    snapshot
        .get("days")
        .and_then(Value::as_array)
        .map(|days| {
            days.iter()
                .map(|day| {
                    day.get("duration_ms")
                        .and_then(Value::as_f64)
                        .unwrap_or(0.0) as i64
                })
                .sum()
        })
        .unwrap_or(0)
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

fn append_line(path: &Path, line: &str) -> Result<()> {
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
        .with_context(|| format!("cannot open {}", path.display()))?;
    writeln!(file, "{line}").with_context(|| format!("cannot write {}", path.display()))
}

fn checkpoint(snapshot: &Value, index: usize, candidates: &[Value]) -> Result<()> {
    let series_id = candidates[index]
        .get("series_id")
        .and_then(Value::as_str)
        .unwrap_or("");
    let entry = snapshot
        .get("entries")
        .and_then(Value::as_array)
        .and_then(|entries| {
            entries.iter().find(|entry| {
                entry
                    .get("drama")
                    .and_then(|drama| drama.get("series_id"))
                    .and_then(Value::as_str)
                    == Some(series_id)
            })
        });
    let valid = entry.is_some_and(|entry| {
        entry.get("position").and_then(Value::as_f64).unwrap_or(0.0) >= 3.0
            && entry.get("duration").and_then(Value::as_f64).unwrap_or(0.0) > 0.0
    });
    if !valid {
        let entry = entry.cloned().unwrap_or(Value::Null);
        bail!(
            "Real media checkpoint was not persisted: {}",
            serde_json::to_string(&entry)?
        );
    }
    Ok(())
}

struct History {
    target: String,
    provider: String,
    playback_only: bool,
    history_only: bool,
    artifacts: PathBuf,
    runtime: PathBuf,
    evidence: Map<String, Value>,
    interrupt: Interrupt,
    client: reqwest::blocking::Client,
    api: Option<Child>,
    build: Option<Child>,
    host: Option<Child>,
    host_cleanup_errors: Vec<String>,
    theme_deadline: Option<u64>,
    origin: String,
    allowed_origin: Option<String>,
    api_port: Option<u16>,
}

impl History {
    fn ensure_active(&self) -> Result<()> {
        if self.interrupt.is_set() {
            bail!("Live history acceptance interrupted");
        }
        if let Some(deadline) = self.theme_deadline
            && now_millis() >= deadline
        {
            bail!("Theme exceeded 300 seconds");
        }
        Ok(())
    }

    fn push_evidence(&mut self, key: &str, value: Value) {
        match self.evidence.get_mut(key) {
            Some(Value::Array(items)) => items.push(value),
            _ => {
                self.evidence
                    .insert(key.to_string(), Value::Array(vec![value]));
            }
        }
    }

    fn stop_api(&mut self) -> Result<()> {
        if let Some(api) = self.api.as_mut() {
            terminate_child(api, false, STOP_GRACE)?;
        }
        Ok(())
    }

    fn start_api(&mut self, deadline: Option<u64>) -> Result<String> {
        self.ensure_active()?;
        let binary = api_binary()?;
        let starts = self
            .evidence
            .get("apiStarts")
            .and_then(Value::as_array)
            .map_or(0, Vec::len);
        let diagnostics = format!("api-{}.stderr.log", starts + 1);
        let log_path = self.artifacts.join(&diagnostics);
        let log = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&log_path)
            .with_context(|| format!("cannot open {}", log_path.display()))?;
        let data_dir = self.artifacts.join("data");
        let mut args = vec![
            "--data-dir".to_string(),
            data_dir.to_string_lossy().into_owned(),
        ];
        if let Some(port) = self.api_port {
            args.push("--port".to_string());
            args.push(port.to_string());
        }
        if let Some(origin) = &self.allowed_origin {
            args.push("--allow-origin".to_string());
            args.push(origin.clone());
        }
        let arg_refs = args.iter().map(String::as_str).collect::<Vec<_>>();
        let mut api = spawn_in(
            &binary,
            &arg_refs,
            root(),
            &[],
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::from(log), false),
        )
        .with_context(|| format!("cannot start Rust API {}", binary.display()))?;
        let attempt = json!({
            "pid": api.id(),
            "startedAt": iso_now(),
            "allowedOrigin": self.allowed_origin.clone().map(Value::String).unwrap_or(Value::Null),
            "diagnostics": diagnostics,
        });
        self.push_evidence("apiStarts", attempt);
        let deadline_ms = deadline
            .or(self.theme_deadline)
            .unwrap_or_else(|| now_millis() + 15000);
        let remaining = deadline_ms.saturating_sub(now_millis()).clamp(1, 15000);
        let origin = match wait_for_ready_origin(&mut api, Duration::from_millis(remaining)) {
            Ok(origin) => origin,
            Err(error) => {
                let _ = terminate_child(&mut api, false, STOP_GRACE);
                return Err(error);
            }
        };
        if let Some(Value::Array(starts)) = self.evidence.get_mut("apiStarts")
            && let Some(Value::Object(attempt)) = starts.last_mut()
        {
            attempt.insert("origin".to_string(), json!(origin));
        }
        if self.target == "web" {
            self.api_port = Url::parse(&origin).ok().and_then(|url| url.port());
        }
        self.api = Some(api);
        Ok(origin)
    }

    fn authorize_browser(&mut self, next_origin: &str, stage: &str, deadline: u64) -> Result<()> {
        let remaining = || -> Result<Duration> {
            let budget = deadline.saturating_sub(now_millis());
            if budget == 0 {
                bail!("Browser origin authorization timed out");
            }
            Ok(Duration::from_millis(budget.min(5000)))
        };
        self.stop_api()?;
        remaining()?;
        self.allowed_origin = Some(next_origin.to_string());
        let next = self.start_api(Some(deadline))?;
        if next != self.origin {
            bail!("Browser API origin changed");
        }
        let response = self
            .client
            .get(format!("{}/api/v1/library", self.origin))
            .header("Origin", next_origin)
            .timeout(remaining()?)
            .send()
            .context("browser origin policy request failed")?;
        let accepted = response.status().as_u16();
        let allow_origin = response
            .headers()
            .get("access-control-allow-origin")
            .and_then(|value| value.to_str().ok())
            .map(str::to_string);
        let denied = self
            .client
            .get(format!("{}/api/v1/library", self.origin))
            .header("Origin", "http://127.0.0.1:1")
            .timeout(remaining()?)
            .send()
            .context("browser denied-origin request failed")?
            .status()
            .as_u16();
        if accepted != 200 || allow_origin.as_deref() != Some(next_origin) || denied != 403 {
            bail!("Exact browser origin policy was not enforced");
        }
        remaining()?;
        write_json_file(
            &self.artifacts.join(format!("{stage}-origin-policy.json")),
            &json!({
                "origin": next_origin,
                "accepted": accepted,
                "denied": denied,
            }),
        )?;
        Ok(())
    }

    fn get(&mut self, path: &str, name: &str) -> Result<Value> {
        self.ensure_active()?;
        let remaining = match self.theme_deadline {
            Some(deadline) => {
                let budget = deadline.saturating_sub(now_millis());
                if budget == 0 {
                    bail!("Theme exceeded 300 seconds");
                }
                budget.min(35000)
            }
            None => 35000,
        };
        let response = self
            .client
            .get(format!("{}{}", self.origin, path))
            .timeout(Duration::from_millis(remaining))
            .send()
            .with_context(|| format!("Real {path}: request failed"))?;
        let status = response.status().as_u16();
        let json = response
            .json::<Value>()
            .with_context(|| format!("Real {path}: invalid JSON"))?;
        self.push_evidence(
            "apiReads",
            json!({
                "path": path,
                "name": name,
                "status": status,
                "at": iso_now(),
            }),
        );
        write_json_file(&self.artifacts.join(format!("{name}.json")), &json)?;
        if !(200..300).contains(&status) || json.get("ok").and_then(Value::as_bool) != Some(true) {
            bail!("Real {path}: HTTP {status}");
        }
        Ok(json.get("data").cloned().unwrap_or(Value::Null))
    }

    fn watch_statistics(&mut self, account: &Value, name: &str) -> Result<Value> {
        let owner_id = account
            .get("owner_id")
            .and_then(Value::as_str)
            .unwrap_or("");
        let owner_epoch = account
            .get("owner_epoch")
            .and_then(Value::as_str)
            .unwrap_or("");
        let day = local_day();
        let path = format!(
            "/api/v1/watch-statistics?owner_id={}&owner_epoch={}&day={}",
            encode_uri_component(owner_id),
            encode_uri_component(owner_epoch),
            encode_uri_component(&day)
        );
        self.get(&path, name)
    }

    fn wait_for_watch_statistics(&mut self, account: &Value, name: &str) -> Result<Value> {
        let deadline = now_millis() + 15_000;
        let mut attempt = 0;
        let mut snapshot = Value::Null;
        while now_millis() < deadline {
            snapshot = self.watch_statistics(account, &format!("{name}-{attempt}"))?;
            attempt += 1;
            if statistics_duration(&snapshot) > 0 {
                return Ok(snapshot);
            }
            thread::sleep(Duration::from_millis(500));
        }
        Ok(snapshot)
    }

    fn manifest(&self, name: &str) -> Result<Value> {
        let raw = crate::process::capture(
            executable("git"),
            &["ls-files", "-c", "-o", "--exclude-standard", "-z"],
            root(),
            &[],
        )?;
        if !raw.status.success() {
            bail!("git ls-files failed with {}", raw.status);
        }
        let text = String::from_utf8_lossy(&raw.stdout);
        let mut files = text
            .split('\0')
            .filter(|path| !path.is_empty())
            .filter(|path| {
                !path.starts_with("artifacts/")
                    && !path.starts_with("target/")
                    && !path.starts_with(".local/")
                    && !path.contains("/.nsh/")
                    && !path.ends_with("/runtime.generated.json")
            })
            .map(str::to_string)
            .collect::<Vec<_>>();
        files.sort();
        files.dedup();
        let mut entries = Vec::new();
        for path in files {
            match fs::read(root().join(&path)) {
                Ok(bytes) => entries.push(json!({
                    "path": path,
                    "sha256": sha256_hex(&bytes),
                })),
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(error) => return Err(error.into()),
            }
        }
        let result = json!({
            "head": output_path(&executable("git"), &["rev-parse", "HEAD"])?,
            "status": output_path(&executable("git"), &["status", "--porcelain"])?,
            "entries": entries,
        });
        write_json_file(&self.artifacts.join(format!("{name}.json")), &result)?;
        Ok(result)
    }

    fn stop_host(&mut self) -> Result<()> {
        let Some(mut owned) = self.host.take() else {
            return Ok(());
        };
        let errors = stop_live_host(&mut owned, self.target == "web");
        if errors.is_empty() {
            Ok(())
        } else {
            self.host_cleanup_errors.extend(errors.clone());
            self.host = Some(owned);
            bail!("{}", errors.join("; "))
        }
    }

    fn run_host(&mut self, file: &str, color_scheme: &str, deadline: u64) -> Result<()> {
        self.ensure_active()?;
        let handshake = self
            .artifacts
            .join(format!("{file}-browser"))
            .to_string_lossy()
            .into_owned();
        let nonce = random_uuid()?;
        let handshake_deadline = deadline.min(now_millis() + 20_000);
        let browser =
            env::var("HONGGUO_LIVE_BROWSER").unwrap_or_else(|_| DEFAULT_BROWSER.to_string());
        let group = self.target == "web";
        let mut args = vec![
            "test".to_string(),
            format!(".nsh/{file}"),
            "--target".to_string(),
            self.target.clone(),
        ];
        if self.target == "macos" {
            args.push("--foreground".to_string());
        } else {
            args.push("--browser".to_string());
            args.push(wrapper_binary()?.to_string_lossy().into_owned());
        }
        let arg_refs = args.iter().map(String::as_str).collect::<Vec<_>>();
        let environment = host_environment(&[
            ("HONGGUO_LIVE_HANDSHAKE", handshake.clone()),
            ("HONGGUO_LIVE_NONCE", nonce.clone()),
            ("HONGGUO_LIVE_BROWSER", browser),
            ("HONGGUO_LIVE_DEADLINE", handshake_deadline.to_string()),
        ])?;
        let mut host = spawn_in(
            executable("nsh"),
            &arg_refs,
            &root().join("apps/harness"),
            &environment,
            SpawnOptions::new(Stdio::null(), Stdio::piped(), Stdio::piped(), group),
        )?;
        self.interrupt.track(host.id(), group);
        let receiver = stream_child_lines(&mut host)?;
        let identity = file.strip_suffix(".test.tsx").unwrap_or(file);
        let complete_stage = format!("{identity}-complete");
        let log_path = self.artifacts.join(format!("{file}.log"));
        let mut completed = false;
        let loop_result: Result<()> = (|| {
            if self.target == "web" {
                let limit = handshake_deadline;
                let request_path = format!("{handshake}.request.json");
                let request = loop {
                    if now_millis() >= limit || host.try_wait()?.is_some() {
                        bail!("Browser origin handshake did not start");
                    }
                    match fs::read_to_string(&request_path) {
                        Ok(text) => {
                            break serde_json::from_str::<Value>(&text)
                                .context("Browser origin request is not valid JSON")?;
                        }
                        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                            thread::sleep(Duration::from_millis(25));
                        }
                        Err(error) => return Err(error.into()),
                    }
                };
                let request_nonce = request.get("nonce").and_then(Value::as_str).unwrap_or("");
                let request_pid = request.get("nshPid").and_then(Value::as_i64).unwrap_or(-1);
                let request_origin = request.get("origin").and_then(Value::as_str).unwrap_or("");
                if request_nonce != nonce
                    || request_pid != host.id() as i64
                    || !is_loopback_origin(request_origin)
                {
                    bail!("Browser origin handshake identity differs");
                }
                let origin = request_origin.to_string();
                self.authorize_browser(&origin, file, limit)?;
                let temporary = format!("{handshake}.ack.tmp");
                fs::write(
                    &temporary,
                    serde_json::to_string(&json!({ "nonce": nonce, "origin": origin }))?,
                )?;
                fs::rename(&temporary, format!("{handshake}.ack.json"))?;
            }
            let mut host_status = None;
            let mut stopping = false;
            loop {
                match receiver.recv_timeout(Duration::from_millis(25)) {
                    Ok(event) => {
                        println!("{}", event.line);
                        append_line(&log_path, &event.line)?;
                        let marker = "LIVE_HISTORY:";
                        if let Some(index) = event.line.find(marker) {
                            let record: Value =
                                serde_json::from_str(&event.line[index + marker.len()..])
                                    .context("LIVE_HISTORY is not valid JSON")?;
                            let record_color = record
                                .get("colorScheme")
                                .and_then(Value::as_str)
                                .unwrap_or("");
                            let stage = record.get("stage").and_then(Value::as_str).unwrap_or("");
                            if record_color != color_scheme || !valid_stage(stage) {
                                bail!("Invalid host evidence identity");
                            }
                            if stage.ends_with("-playback-error") {
                                let details = record.get("details").cloned().unwrap_or(Value::Null);
                                let mut failure = Map::new();
                                failure.insert("colorScheme".into(), json!(color_scheme));
                                failure.insert("stage".into(), json!(stage));
                                failure.insert(
                                    "at".into(),
                                    record.get("at").cloned().unwrap_or(Value::Null),
                                );
                                if let Value::Object(details) = details {
                                    for (key, value) in details {
                                        failure.insert(key, value);
                                    }
                                }
                                self.push_evidence("playbackFailures", Value::Object(failure));
                            }
                            let filename = if stage.ends_with("-playback-error") {
                                let attempt = record
                                    .get("details")
                                    .and_then(|details| details.get("attempt"))
                                    .map(|attempt| attempt.to_string())
                                    .unwrap_or_default();
                                format!("{stage}-{attempt}-{record_color}.json")
                            } else {
                                format!("{stage}-{record_color}.json")
                            };
                            write_json_file(&self.artifacts.join(filename), &record)?;
                            if stage == complete_stage {
                                completed = true;
                            }
                        }
                    }
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                }
                if host_status.is_none() {
                    host_status = host.try_wait()?;
                }
                if let Some(api) = self.api.as_mut()
                    && api.try_wait()?.is_some()
                {
                    bail!("Rust API stopped during the host journey");
                }
                if now_millis() >= deadline {
                    bail!("Live history host exceeded the stage/theme deadline");
                }
                if self.interrupt.is_set() && !stopping && host_status.is_none() {
                    stopping = true;
                    let _ = terminate_child(&mut host, false, Duration::from_millis(500));
                    host_status = host.try_wait()?;
                }
            }
            let status = match host_status {
                Some(status) => status,
                None => host.wait()?,
            };
            if !status.success() {
                bail!("host exited with {status}");
            }
            self.ensure_active()?;
            if !completed {
                bail!("Missing successful stage completion evidence: {file}");
            }
            Ok(())
        })();
        self.host = Some(host);
        let mut stage_error = loop_result.err();
        if let Err(error) = self.stop_host()
            && stage_error.is_none()
        {
            stage_error = Some(error);
        }
        if let Some(error) = stage_error {
            return Err(error);
        }
        Ok(())
    }

    fn stage(&mut self, name: &str, color_scheme: &str, deadline: u64, steps: &str) -> Result<()> {
        self.ensure_active()?;
        let stage_deadline = deadline.min(now_millis() + 120_000);
        if now_millis() >= stage_deadline {
            bail!("Theme exceeded 300 seconds");
        }
        let file = format!("live-history-{name}-{color_scheme}.test.tsx");
        let identity = file.strip_suffix(".test.tsx").unwrap_or(&file).to_string();
        let candidates = self
            .evidence
            .get("candidates")
            .cloned()
            .unwrap_or_else(|| json!([]));
        let play_wait = if name == "first-play" || name == "second-play" {
            "await app.wait(Math.min(32000,budget(35000)));"
        } else {
            ""
        };
        let window_state = if self.target == "macos" {
            "app.window('main').state()"
        } else {
            "null"
        };
        let timeout = stage_deadline.saturating_sub(now_millis()).max(1);
        let generated = HISTORY_TEMPLATE
            .replace(
                "__ARTIFACTS__",
                &serde_json::to_string(&self.artifacts.to_string_lossy())?,
            )
            .replace("__CANDIDATES__", &serde_json::to_string(&candidates)?)
            .replace("__TERM__", &serde_json::to_string(TERM)?)
            .replace("__COLOR_SCHEME__", &serde_json::to_string(color_scheme)?)
            .replace("__DEADLINE__", &stage_deadline.to_string())
            .replace("__IDENTITY__", &serde_json::to_string(&identity)?)
            .replace("__STAGE_NAME__", &serde_json::to_string(name)?)
            .replace(
                "__WINDOW_STATE_KEY__",
                &serde_json::to_string(&format!("{identity}-window-state"))?,
            )
            .replace("__WINDOW_STATE__", window_state)
            .replace("__DRIVER_TARGET__", &serde_json::to_string(&self.target)?)
            .replace("__STEPS__", steps)
            .replace("__PLAY_WAIT__", play_wait)
            .replace(
                "__COMPLETE_KEY__",
                &serde_json::to_string(&format!("{identity}-complete"))?,
            )
            .replace(
                "__FAILED_KEY__",
                &serde_json::to_string(&format!("{name}-failed"))?,
            )
            .replace(
                "__FINAL_KEY__",
                &serde_json::to_string(&format!("{identity}-final"))?,
            )
            .replace("__TIMEOUT__", &timeout.to_string());
        let generated_dir = root().join("apps/harness/.nsh");
        fs::create_dir_all(&generated_dir)?;
        fs::write(generated_dir.join(&file), &generated)?;
        fs::write(self.artifacts.join(&file), &generated)?;
        self.push_evidence(
            "generatedStages",
            json!({
                "file": file,
                "colorScheme": color_scheme,
                "sha256": sha256_hex(generated.as_bytes()),
                "deadline": stage_deadline,
            }),
        );
        self.run_host(&file, color_scheme, stage_deadline)
    }

    fn library(&mut self, name: &str, expected: &[&str]) -> Result<Value> {
        let snapshot = self.get("/api/v1/library", name)?;
        let mut actual = snapshot
            .get("entries")
            .and_then(Value::as_array)
            .map(|entries| {
                entries
                    .iter()
                    .map(|entry| {
                        entry
                            .get("drama")
                            .and_then(|drama| drama.get("series_id"))
                            .and_then(Value::as_str)
                            .unwrap_or("")
                            .to_string()
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();
        actual.sort();
        let mut expected = expected
            .iter()
            .map(|value| (*value).to_string())
            .collect::<Vec<_>>();
        expected.sort();
        if actual != expected {
            bail!("{name}: persistent history identities differ");
        }
        Ok(snapshot)
    }

    fn run_journey(&mut self) -> Result<()> {
        self.ensure_active()?;
        let sources = self.manifest("source-manifest")?;
        self.evidence.insert(
            "sourceManifestSha256".into(),
            json!(sha256_path(&self.artifacts.join("source-manifest.json"))?),
        );
        let nsh_version_output = output_path(&executable("nsh"), &["--version"])?;
        self.evidence
            .insert("nshVersion".into(), json!(nsh_version_output));
        let expected_nsh = nsh_version()?;
        if nsh_version_output.split_whitespace().nth(1) != Some(expected_nsh.as_str()) {
            bail!("Expected NSH {expected_nsh}: {nsh_version_output}");
        }
        let build = spawn_in(
            executable("cargo"),
            &["build", "--locked", "-p", "hongguo-core-api"],
            root(),
            &rust_environment()?,
            SpawnOptions::inherit(false),
        )?;
        self.build = Some(build);
        let build_result = wait_child(self.build.as_mut().expect("build child"), &self.interrupt);
        build_result?;
        self.ensure_active()?;
        let binary = api_binary()?;
        self.evidence
            .insert("apiBinarySha256".into(), json!(sha256_path(&binary)?));
        self.evidence.insert("apiStarts".into(), json!([]));
        self.origin = self.start_api(None)?;
        let provider = self.provider.clone();
        let provider_param = format!("&provider_id={}", encode_uri_component(&provider));
        let mut search_pages = Vec::new();
        let mut cursor: Option<String> = None;
        for page_index in 0..5 {
            let path = match &cursor {
                None => format!(
                    "/api/v1/search?q={}{}",
                    encode_uri_component(TERM),
                    provider_param
                ),
                Some(cursor) => format!(
                    "/api/v1/search?q={}&cursor={}{}",
                    encode_uri_component(TERM),
                    encode_uri_component(cursor),
                    provider_param
                ),
            };
            let name = if page_index == 0 {
                "search".to_string()
            } else {
                format!("search-page-{page_index}")
            };
            let page = self.get(&path, &name)?;
            let has_more = page.get("has_more").and_then(Value::as_bool) == Some(true);
            let next = page
                .get("cursor")
                .and_then(Value::as_str)
                .map(str::to_string);
            search_pages.push(page);
            if !has_more || provider != "hongguo" {
                break;
            }
            let Some(next) = next.filter(|next| cursor.as_deref() != Some(next.as_str())) else {
                break;
            };
            cursor = Some(next);
        }
        let search_items = search_pages
            .iter()
            .flat_map(|page| {
                page.get("items")
                    .and_then(Value::as_array)
                    .cloned()
                    .unwrap_or_default()
            })
            .collect::<Vec<_>>();
        let mut candidates: Vec<Value> = Vec::new();
        self.evidence.insert("candidateChecks".into(), json!([]));
        for item in &search_items {
            self.ensure_active()?;
            let series_id = item.get("series_id").and_then(Value::as_str).unwrap_or("");
            let title = item.get("title").cloned().unwrap_or(Value::Null);
            if candidates.iter().any(|candidate| {
                candidate.get("series_id").and_then(Value::as_str) == Some(series_id)
            }) {
                continue;
            }
            let content_type_hint = item
                .get("content_type")
                .and_then(Value::as_str)
                .unwrap_or("");
            let result: Result<()> = (|| {
                let detail = self.get(
                    &format!(
                        "/api/v1/series/detail?series_id={}&content_type={}&provider_id={}",
                        encode_uri_component(series_id),
                        encode_uri_component(content_type_hint),
                        encode_uri_component(&provider)
                    ),
                    &format!("candidate-{series_id}"),
                )?;
                let content_type = detail
                    .get("content_type")
                    .and_then(Value::as_str)
                    .unwrap_or(content_type_hint);
                let unlocked_episodes: Vec<String> = detail
                    .get("episodes")
                    .and_then(Value::as_array)
                    .map(|episodes| {
                        episodes
                            .iter()
                            .filter(|episode| {
                                episode.get("locked").and_then(Value::as_bool) != Some(true)
                            })
                            .filter_map(|episode| episode.get("video_id").and_then(Value::as_str))
                            .filter(|video_id| !video_id.is_empty())
                            .take(2)
                            .map(str::to_string)
                            .collect()
                    })
                    .unwrap_or_default();
                let playable = detail.get("series_id").and_then(Value::as_str) == Some(series_id)
                    && !unlocked_episodes.is_empty();
                self.push_evidence(
                    "candidateChecks",
                    json!({
                        "series_id": series_id,
                        "title": title,
                        "provider_id": provider,
                        "content_type": content_type,
                        "playable": playable,
                    }),
                );
                if playable {
                    candidates.push(json!({
                        "series_id": series_id,
                        "provider_id": provider,
                        "title": title,
                        "content_type": content_type,
                        "episodes": unlocked_episodes,
                    }));
                }
                Ok(())
            })();
            if let Err(error) = result {
                self.push_evidence(
                    "candidateChecks",
                    json!({
                        "series_id": series_id,
                        "title": title,
                        "playable": false,
                        "error": format!("{error}"),
                    }),
                );
                self.ensure_active()?;
            }
        }
        candidates.sort_by_key(|candidate| {
            candidate.get("content_type").and_then(Value::as_str) != Some("1004")
        });
        candidates.truncate(2);
        if candidates.len() != 2 || candidates[0].get("series_id") == candidates[1].get("series_id")
        {
            bail!(
                "Real search did not provide two distinct dramas with accessible episodes; no fabricated replacement"
            );
        }
        self.evidence
            .insert("candidates".into(), Value::Array(candidates.clone()));
        let library_before = self.get("/api/v1/library", "library-before")?;
        if library_before
            .get("entries")
            .and_then(Value::as_array)
            .is_some_and(|entries| !entries.is_empty())
        {
            bail!("Independent live history database was not empty");
        }
        runtime_config(Target::Harness, Some(&self.origin), None, root())?;
        self.evidence.insert(
            "runtimeMainSha256".into(),
            json!(sha256_path(&self.runtime)?),
        );
        self.evidence.insert(
            "uncovered".into(),
            if self.target == "macos" {
                json!([
                    "Desktop native, browser Web, TV, remote input and packaged installation",
                    "Foreground/key focus and manual keyboard input; native driver steps target the actual host",
                ])
            } else {
                json!([
                    "Desktop native, TV, remote input and packaged deployment",
                    "Foreground/key focus and manual keyboard input; native driver steps target the actual host",
                ])
            },
        );
        self.evidence.insert("generatedStages".into(), json!([]));
        self.evidence.insert("themes".into(), json!([]));
        if self.playback_only {
            let deadline = now_millis() + 300_000;
            self.theme_deadline = Some(deadline);
            self.run_playback_journey(&candidates, deadline)?;
            self.theme_deadline = None;
            self.evidence.insert("journeyCompleted".into(), json!(true));
            self.evidence.insert("passed".into(), json!(true));
            return Ok(());
        }
        for color_scheme in ["light", "dark"] {
            self.run_theme(color_scheme, &candidates)?;
        }
        self.theme_deadline = None;
        let after = self.manifest("source-manifest-after")?;
        let before_entries = sources
            .get("entries")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let after_entries = after
            .get("entries")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        let before_map = before_entries
            .iter()
            .map(|entry| {
                (
                    entry
                        .get("path")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                    entry
                        .get("sha256")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string(),
                )
            })
            .collect::<std::collections::BTreeMap<_, _>>();
        let mut changed = Vec::new();
        for entry in &after_entries {
            let path = entry.get("path").and_then(Value::as_str).unwrap_or("");
            let sha = entry.get("sha256").and_then(Value::as_str).unwrap_or("");
            if before_map.get(path).map(String::as_str) != Some(sha) {
                changed.push(path.to_string());
            }
        }
        for entry in &before_entries {
            let path = entry.get("path").and_then(Value::as_str).unwrap_or("");
            if !after_entries
                .iter()
                .any(|after| after.get("path").and_then(Value::as_str) == Some(path))
            {
                changed.push(path.to_string());
            }
        }
        if !changed.is_empty() || sources.get("head") != after.get("head") {
            bail!(
                "Sources changed during real acceptance: {}",
                changed.join(", ")
            );
        }
        self.evidence
            .insert("apiRestartVerified".into(), json!(true));
        self.evidence
            .insert("populatedRestartVerified".into(), json!(true));
        self.evidence
            .insert("selectedDeletionVerified".into(), json!(true));
        self.evidence
            .insert("uiReopenThemes".into(), json!(["light", "dark"]));
        self.ensure_active()?;
        self.evidence.insert("journeyCompleted".into(), json!(true));
        if self
            .evidence
            .get("playbackFailures")
            .and_then(Value::as_array)
            .is_some_and(|failures| !failures.is_empty())
        {
            bail!("Journey completed with recorded playback failures; no uninterrupted acceptance");
        }
        self.evidence.insert("passed".into(), json!(true));
        Ok(())
    }

    fn run_playback_journey(&mut self, candidates: &[Value], deadline: u64) -> Result<()> {
        let candidate = candidates
            .first()
            .ok_or_else(|| anyhow!("No real playback candidate"))?;
        let series_id = candidate
            .get("series_id")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("Real playback candidate has no series_id"))?;
        let episode2 = candidate
            .get("episodes")
            .and_then(Value::as_array)
            .and_then(|episodes| episodes.get(1))
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("Real playback candidate lacks a second unlocked episode"))?;
        self.stage("playback", "light", deadline, PLAYBACK_STEPS)?;
        let checkpoint = self.library("playback-checkpoint", &[series_id])?;
        let entry = checkpoint
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|entries| {
                entries.iter().find(|entry| {
                    entry.pointer("/drama/series_id").and_then(Value::as_str) == Some(series_id)
                })
            })
            .ok_or_else(|| anyhow!("Real playback did not persist history"))?;
        let position = entry.get("position").and_then(Value::as_f64).unwrap_or(0.0);
        let video_id = entry.get("video_id").and_then(Value::as_str).unwrap_or("");
        if position < 3.0 {
            bail!("Real playback checkpoint was not persisted: {position}");
        }
        if video_id != episode2 {
            bail!("Real episode switch checkpoint differs: {video_id} vs {episode2}");
        }
        self.evidence.insert(
            "playbackCheckpoint".into(),
            json!({"position": position, "video_id": video_id}),
        );
        self.stop_api()?;
        self.origin = self.start_api(None)?;
        runtime_config(Target::Harness, Some(&self.origin), None, root())?;
        let restarted = self.library("playback-restarted", &[series_id])?;
        if restarted != checkpoint {
            bail!("Rust API restart changed real playback history");
        }
        let minimum = (position - 1.0).max(0.0).floor() as i64;
        let steps = PLAYBACK_RESUME_STEPS.replace("__MIN__", &minimum.to_string());
        self.stage("playback-resume", "light", deadline, &steps)?;
        let resumed = self.library("playback-resumed-history", &[series_id])?;
        let resumed_entry = resumed
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|entries| {
                entries.iter().find(|entry| {
                    entry.pointer("/drama/series_id").and_then(Value::as_str) == Some(series_id)
                })
            })
            .ok_or_else(|| anyhow!("Real playback resume did not persist history"))?;
        let resumed_position = resumed_entry
            .get("position")
            .and_then(Value::as_f64)
            .unwrap_or(0.0);
        let resumed_video = resumed_entry
            .get("video_id")
            .and_then(Value::as_str)
            .unwrap_or("");
        if resumed_video != episode2 || resumed_position < position - 1.0 {
            bail!(
                "Real playback resume did not advance from checkpoint: {resumed_video}@{resumed_position} vs {episode2}@{position}"
            );
        }
        self.evidence.insert(
            "playbackResume".into(),
            json!({
                "savedPosition": position,
                "resumedPosition": resumed_position,
                "video_id": resumed_video,
            }),
        );
        self.evidence
            .insert("apiRestartVerified".into(), json!(true));
        Ok(())
    }

    fn run_theme(&mut self, color_scheme: &str, candidates: &[Value]) -> Result<()> {
        let began = now_millis();
        let deadline = began + 300_000;
        self.theme_deadline = Some(deadline);
        let first = candidates[0]
            .get("series_id")
            .and_then(Value::as_str)
            .unwrap_or("");
        let second = candidates[1]
            .get("series_id")
            .and_then(Value::as_str)
            .unwrap_or("");
        if !self.history_only {
            let account = self.get(
                "/api/v1/account",
                &format!("statistics-account-{color_scheme}"),
            )?;
            let initial =
                self.watch_statistics(&account, &format!("statistics-initial-{color_scheme}"))?;
            if statistics_duration(&initial) != 0 {
                bail!("Independent live watch statistics database was not empty");
            }
        }
        self.library(&format!("initial-empty-{color_scheme}"), &[])?;
        self.stage(
            "first-play",
            color_scheme,
            deadline,
            "await play(0,'first-play',[first]);",
        )?;
        let baseline = self.library(&format!("first-play-{color_scheme}"), &[first])?;
        checkpoint(&baseline, 0, candidates)?;
        let mut first_duration = 0_i64;
        if !self.history_only {
            let account = self.get(
                "/api/v1/account",
                &format!("statistics-account-first-play-{color_scheme}"),
            )?;
            let first_statistics = self.wait_for_watch_statistics(
                &account,
                &format!("statistics-first-play-{color_scheme}"),
            )?;
            first_duration = statistics_duration(&first_statistics);
            if first_duration <= 0 {
                bail!("Real playback did not produce watch statistics in {color_scheme}");
            }
            self.push_evidence(
                "watchStatistics",
                json!({
                    "colorScheme": color_scheme,
                    "stage": "first-play",
                    "durationMs": first_duration,
                    "days": statistics_days(&first_statistics),
                }),
            );
            let steps =
                statistics_panel_steps().replace("__FIRST_DURATION__", &first_duration.to_string());
            self.stage("statistics-panel", color_scheme, deadline, &steps)?;
        }
        self.stage("cancel", color_scheme, deadline, CANCEL_STEPS)?;
        let cancelled = self.library(&format!("cancel-single-{color_scheme}"), &[first])?;
        if cancelled != baseline {
            bail!("Cancel changed persistent history in {color_scheme}");
        }
        self.stage(
            "remove",
            color_scheme,
            deadline,
            "await manage(candidates[0]);await app.press('id:'+historyRemoveId(candidates[0]));await confirm('remove-first');",
        )?;
        self.library(&format!("removed-{color_scheme}"), &[])?;
        self.stage(
            "replay",
            color_scheme,
            deadline,
            "await play(0,'first-recreated',[first]);",
        )?;
        let recreated = self.library(&format!("recreated-{color_scheme}"), &[first])?;
        checkpoint(&recreated, 0, candidates)?;
        self.stage(
            "second-play",
            color_scheme,
            deadline,
            "await play(1,'second-play',[first,second]);",
        )?;
        let populated = self.library(&format!("two-played-{color_scheme}"), &[first, second])?;
        checkpoint(&populated, 0, candidates)?;
        checkpoint(&populated, 1, candidates)?;
        let mut populated_duration = 0_i64;
        if !self.history_only {
            let account = self.get(
                "/api/v1/account",
                &format!("statistics-account-two-played-{color_scheme}"),
            )?;
            let populated_statistics =
                self.watch_statistics(&account, &format!("statistics-two-played-{color_scheme}"))?;
            populated_duration = statistics_duration(&populated_statistics);
            if populated_duration < first_duration {
                bail!("Real watch statistics regressed after a second playback");
            }
            self.push_evidence(
                "watchStatistics",
                json!({
                    "colorScheme": color_scheme,
                    "stage": "two-played",
                    "durationMs": populated_duration,
                    "days": statistics_days(&populated_statistics),
                }),
            );
        }
        self.stop_api()?;
        self.origin = self.start_api(None)?;
        runtime_config(Target::Harness, Some(&self.origin), None, root())?;
        self.evidence.insert(
            format!("runtimePopulatedReopenSha256-{color_scheme}"),
            json!(sha256_path(&self.runtime)?),
        );
        let restarted_populated = self.library(
            &format!("restarted-populated-{color_scheme}"),
            &[first, second],
        )?;
        if restarted_populated != populated {
            bail!("Rust API restart changed real populated history in {color_scheme}");
        }
        if !self.history_only {
            let restarted_account = self.get(
                "/api/v1/account",
                &format!("statistics-account-restarted-{color_scheme}"),
            )?;
            let restarted_statistics = self.watch_statistics(
                &restarted_account,
                &format!("statistics-restarted-{color_scheme}"),
            )?;
            let restarted_duration = statistics_duration(&restarted_statistics);
            if restarted_duration != populated_duration {
                bail!("Rust API restart changed real watch statistics in {color_scheme}");
            }
            self.push_evidence(
                "watchStatistics",
                json!({
                    "colorScheme": color_scheme,
                    "stage": "restarted",
                    "durationMs": restarted_duration,
                    "days": statistics_days(&restarted_statistics),
                }),
            );
            self.stage(
                "statistics-reset",
                color_scheme,
                deadline,
                STATISTICS_RESET_STEPS,
            )?;
            let reset_account = self.get(
                "/api/v1/account",
                &format!("statistics-account-reset-{color_scheme}"),
            )?;
            let reset_statistics =
                self.watch_statistics(&reset_account, &format!("statistics-reset-{color_scheme}"))?;
            let reset_days = reset_statistics
                .get("days")
                .and_then(Value::as_array)
                .map_or(0, Vec::len);
            if statistics_duration(&reset_statistics) != 0 || reset_days != 0 {
                bail!("Real statistics reset did not clear statistics in {color_scheme}");
            }
            let history_after = self.library(
                &format!("history-after-statistics-reset-{color_scheme}"),
                &[first, second],
            )?;
            if history_after != restarted_populated {
                bail!("Statistics reset changed real viewing history in {color_scheme}");
            }
            self.push_evidence(
                "watchStatistics",
                json!({
                    "colorScheme": color_scheme,
                    "stage": "reset",
                    "durationMs": 0,
                    "historyEntries": history_after
                        .get("entries")
                        .and_then(Value::as_array)
                        .map(|entries| {
                            entries
                                .iter()
                                .map(|entry| {
                                    entry
                                        .get("drama")
                                        .and_then(|drama| drama.get("series_id"))
                                        .cloned()
                                        .unwrap_or(Value::Null)
                                })
                                .collect::<Vec<_>>()
                        })
                        .unwrap_or_default(),
                }),
            );
        }
        self.stage(
            "reopen-populated",
            color_scheme,
            deadline,
            REOPEN_POPULATED_STEPS,
        )?;
        if self.library(
            &format!("reopened-populated-{color_scheme}"),
            &[first, second],
        )? != populated
        {
            bail!("Reopening the formal app changed real populated history in {color_scheme}");
        }
        let first_title = populated
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|entries| entries.first())
            .and_then(|entry| entry.get("drama"))
            .and_then(|drama| drama.get("title"))
            .and_then(Value::as_str)
            .unwrap_or("");
        let single_title = serde_json::to_string(&format!("移除《{first_title}》的观看记录？"))?;
        let keyboard_steps = KEYBOARD_MANAGEMENT_STEPS.replace("__SINGLE_TITLE__", &single_title);
        self.stage(
            "keyboard-management",
            color_scheme,
            deadline,
            &keyboard_steps,
        )?;
        if self.library(
            &format!("keyboard-unchanged-{color_scheme}"),
            &[first, second],
        )? != populated
        {
            bail!("Keyboard cancellation changed real persistent history in {color_scheme}");
        }
        self.stage(
            "selected-remove",
            color_scheme,
            deadline,
            SELECTED_REMOVE_STEPS,
        )?;
        let selected = self.library(&format!("selected-removed-{color_scheme}"), &[second])?;
        checkpoint(&selected, 1, candidates)?;
        let retained = populated
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|entries| {
                entries.iter().find(|entry| {
                    entry
                        .get("drama")
                        .and_then(|drama| drama.get("series_id"))
                        .and_then(Value::as_str)
                        == Some(second)
                })
            })
            .cloned()
            .unwrap_or(Value::Null);
        let selected_first = selected
            .get("entries")
            .and_then(Value::as_array)
            .and_then(|entries| entries.first())
            .cloned()
            .unwrap_or(Value::Null);
        if selected_first != retained {
            bail!("Selected deletion changed the retained real entry in {color_scheme}");
        }
        self.stage(
            "clear",
            color_scheme,
            deadline,
            "await manage(candidates[1]);await app.press('id:history-clear');await confirm('clear-all');",
        )?;
        self.library(&format!("cleared-{color_scheme}"), &[])?;
        let searches = self.get(
            "/api/v1/search/history",
            &format!("searches-{color_scheme}"),
        )?;
        let retained_search = searches
            .get("items")
            .and_then(Value::as_array)
            .is_some_and(|items| items.iter().any(|item| item.as_str() == Some(TERM)));
        if !retained_search {
            bail!("Real search term was not retained");
        }
        self.stop_api()?;
        self.origin = self.start_api(None)?;
        runtime_config(Target::Harness, Some(&self.origin), None, root())?;
        self.evidence.insert(
            format!("runtimeReopenSha256-{color_scheme}"),
            json!(sha256_path(&self.runtime)?),
        );
        self.library(&format!("restarted-empty-{color_scheme}"), &[])?;
        let restarted_searches = self.get(
            "/api/v1/search/history",
            &format!("restarted-searches-{color_scheme}"),
        )?;
        if restarted_searches != searches {
            bail!("Rust API restart changed retained search history");
        }
        self.stage("reopen", color_scheme, deadline, REOPEN_STEPS)?;
        self.library(&format!("reopened-final-{color_scheme}"), &[])?;
        if now_millis() >= deadline {
            bail!("Theme exceeded 300 seconds: {color_scheme}");
        }
        self.push_evidence(
            "themes",
            json!({
                "colorScheme": color_scheme,
                "elapsedMs": now_millis().saturating_sub(began),
                "apiRestartVerified": true,
                "populatedRestartVerified": true,
                "selectedDeletionVerified": true,
            }),
        );
        Ok(())
    }
}

fn statistics_days(snapshot: &Value) -> Vec<Value> {
    snapshot
        .get("days")
        .and_then(Value::as_array)
        .map(|days| {
            days.iter()
                .map(|day| {
                    json!({
                        "day": day.get("day").cloned().unwrap_or(Value::Null),
                        "duration_ms": day.get("duration_ms").cloned().unwrap_or(Value::Null),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

const CANCEL_STEPS: &str = r#"  await manage(candidates[0]);const before=app.requests().length;
  await app.press('id:'+historyRemoveId(candidates[0]));await app.waitFor('id:history-confirm-cancel',{timeout:budget()});
  await capture('cancel-single-confirm');await app.keyboard.press('enter');
  await app.waitUntil(()=>!app.shows('id:history-confirm-cancel'),{timeout:budget()});
  await capture('cancel-single-source');await app.keyboard.press('enter');
  await app.waitFor('id:history-confirm-cancel',{timeout:budget()});
  await app.keyboard.press('escape');
  await app.waitUntil(()=>!app.shows('id:history-confirm-cancel'),{timeout:budget()});
  await app.wait(Math.min(600,budget()));
  expect(app.requests().slice(before).filter(request=>request.method==='POST'&&new URL(request.url).pathname.startsWith('/api/v1/library')).length).toBe(0);
  expect(app.shows('id:'+historyId(candidates[0]))).toBe(true);await capture('cancel-single-after');"#;

const STATISTICS_RESET_STEPS: &str = r#"  await history();await app.waitFor('id:history-statistics',{timeout:budget()});
  await app.press('id:history-statistics');await app.waitFor('id:watch-statistics-panel',{timeout:budget()});
  await app.waitUntil(()=>!app.shows('text:正在读取观看统计…'),{timeout:budget()});
  await app.press('id:watch-statistics-reset');await app.waitFor('id:watch-statistics-reset-confirm',{timeout:budget()});
  await app.press('id:watch-statistics-reset-confirm-confirm');await app.waitUntil(()=>!app.shows('id:watch-statistics-reset-confirm'),{timeout:budget()});
  await app.waitUntil(()=>app.shows('text:这个周期还没有观看统计。开始观看后会显示在这里。'),{timeout:budget()});
  await capture('statistics-reset-empty');record('statistics-reset-empty',{historyRetained:true});
  await app.press('id:watch-statistics-close');await app.waitFor('id:history-page',{timeout:budget()});"#;

const REOPEN_POPULATED_STEPS: &str = r#"  await history();
  for(const candidate of candidates)await app.waitFor('id:'+historyId(candidate),{timeout:budget()});
  expect(app.shows('id:history-empty-discover')).toBe(false);await capture('reopened-populated');"#;

const KEYBOARD_MANAGEMENT_STEPS: &str = r#"  await manage();const before=app.requests().length;
  await capture('select-all-focus');
  // The browser host can activate this native checkbox by its stable test ID;
  // its synthetic keyboard Space does not reach native Checkbox yet.
  await app.press('id:history-select-all');
  await app.waitFor('text:删除所选（2）',{timeout:budget()});
  await app.press('id:history-select-all');await app.waitFor('text:删除所选（0）',{timeout:budget()});
  const cancelScope=async(name:string,title:string)=>{
   await app.keyboard.press('enter');await app.waitFor('id:history-confirm',{timeout:budget()});
   expect(app.texts()).toContain(title);await capture(name+'-default-cancel');
   await app.keyboard.press('enter');await app.waitFor('id:history-confirm',{state:'gone',timeout:budget()});
   await capture(name+'-source');await app.keyboard.press('enter');
   await app.waitFor('id:history-confirm',{timeout:budget()});expect(app.texts()).toContain(title);
   await app.keyboard.press('escape');await app.waitFor('id:history-confirm',{state:'gone',timeout:budget()});
   await capture(name+'-escape-source');
  };
  await app.keyboard.press('tab');
  await cancelScope('keyboard-clear','清空本机观看记录？');
  await app.keyboard.press('tab');await app.keyboard.press('space');
  await app.waitFor('text:删除所选（1）',{timeout:budget()});await capture('keyboard-row-selected');
  await app.keyboard.press('shift+tab');await app.keyboard.press('shift+tab');
  await cancelScope('keyboard-selected','删除所选观看记录？');
  await app.keyboard.press('tab');await app.keyboard.press('tab');await app.keyboard.press('tab');await app.keyboard.press('tab');
  await cancelScope('keyboard-single',__SINGLE_TITLE__);
  await app.press('id:history-manage');await app.waitFor('id:history-select-all',{state:'gone',timeout:budget()});
  await capture('keyboard-finished');await app.press('id:history-manage');
  await app.waitFor('id:history-select-all',{timeout:budget()});
  await app.waitFor('text:删除所选（0）',{timeout:budget()});
  expect(app.requests().slice(before).filter(request=>request.method==='POST'&&new URL(request.url).pathname.startsWith('/api/v1/library')).length).toBe(0);
  record('keyboard-management-no-writes',{texts:app.texts()});"#;

const SELECTED_REMOVE_STEPS: &str = r#"  await manage(candidates[0]);await app.press('id:'+historySelectId(candidates[0]));
  await app.waitUntil(()=>app.enabled('id:history-delete-selected'),{timeout:budget()});
  await capture('selected-first');await app.press('id:history-delete-selected');
  await confirm('selected-remove-first',[second]);
  await app.press('id:'+historyOpenId(candidates[1]));
  await app.waitFor('id:detail-start',{timeout:budget()});
  await app.waitFor('text:'+candidates[1].title,{timeout:budget()});
  await app.waitUntil(()=>app.shows('id:detail-episodes-error')||(app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading')),{timeout:budget(35000)});
  if(app.shows('id:detail-episodes-error'))throw new Error('Retained real detail failed: '+app.texts().join(' | '));
  await capture('selected-remove-neighbor-detail');
  record('selected-remove-neighbor',{series_id:second,texts:app.texts()});"#;

const REOPEN_STEPS: &str = r#"  await history();await app.waitFor('id:history-empty-discover',{timeout:budget()});
  for(const candidate of candidates)expect(app.shows('id:'+historyId(candidate))).toBe(false);
  await capture('reopened-empty');await app.press('id:history-empty-discover');
  await app.waitFor('id:nav-search',{timeout:budget()});await app.press('id:nav-search');
  await app.waitFor('id:recent-search-'+term,{timeout:budget()});await capture('reopened-searches');"#;

fn statistics_panel_steps() -> &'static str {
    r#"  await history();await app.waitFor('id:history-statistics',{timeout:budget()});
  await app.press('id:history-statistics');await app.waitFor('id:watch-statistics-panel',{timeout:budget()});
  await app.waitUntil(()=>!app.shows('text:正在读取观看统计…'),{timeout:budget()});
  expect(app.texts().some(text=>text.includes('累计观看'))).toBe(true);
  await capture('statistics-panel-real');record('statistics-panel-real',{durationMs:__FIRST_DURATION__});
  await app.press('id:watch-statistics-close');await app.waitFor('id:history-page',{timeout:budget()});"#
}

const PLAYBACK_STEPS: &str = r#"  await app.waitFor('id:nav-discover',{timeout:budget()});await app.press('id:nav-discover');
  await app.waitFor('id:search-input',{timeout:budget()});await app.clear('id:search-input');
  await app.type('id:search-input',term);await app.submit('id:search-input');
  const candidate=candidates[0];
  await app.press(await waitSearchCard(candidate,budget()));
  await app.waitUntil(()=>app.shows('id:detail-episodes-error')||(app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading')),{timeout:budget()});
  if(app.shows('id:detail-episodes-error'))throw new Error('Real detail failed for '+candidate.series_id);
  await capture('playback-detail');
  await app.press('id:detail-start');
  for(let attempt=0;attempt<2;attempt++){
   await app.waitUntil(()=>app.shows('text:播放遇到问题')||app.shows('id:player-video'),{timeout:budget(35000)});
   if(!app.shows('text:播放遇到问题'))break;
   if(attempt===1)throw new Error('Real playback failed for '+candidate.series_id);
   await app.press('label:重试');
  }
  await app.waitFor('id:player-video',{timeout:budget()});
  await app.wait(Math.min(3500,budget()));
  await capture('playback-first-frame');
  await app.keyboard.press('right');
  await app.wait(Math.min(1200,budget()));
  await app.keyboard.press('space');
  await app.waitFor('label:播放',{timeout:budget()});
  const afterSeek=clock();
  if(afterSeek<10)throw new Error('Real seek did not advance playback: '+afterSeek);
  await capture('playback-seek-paused');
  record('playback-seek',{series_id:candidate.series_id,afterSeek});
  const second=candidate.episodes[1];
  await app.press('id:player-episode-'+second);
  await app.waitUntil(()=>app.texts().some(text=>text.includes('第 2 集')),{timeout:budget(35000)});
  await app.wait(Math.min(5000,budget()));
  await app.keyboard.press('space');
  await app.waitFor('label:播放',{timeout:budget()});
  const switched=clock();
  if(switched<0)throw new Error('Real episode switch did not expose playback position');
  await capture('playback-switched-paused');
  record('playback-switch',{series_id:candidate.series_id,episode:2,video_id:second,position:switched});
  await app.back();
  await app.waitFor('id:detail-start',{timeout:budget()});
  await capture('playback-return-detail');"#;

const PLAYBACK_RESUME_STEPS: &str = r#"  await app.press('id:nav-history');await app.waitFor('id:history-page',{timeout:budget()});
  const candidate=candidates[0];
  await app.waitFor('id:'+historyId(candidate),{timeout:budget()});
  await app.press('id:'+historyId(candidate));
  await app.waitFor('id:detail-start',{timeout:budget()});
  await app.waitUntil(()=>app.shows('id:detail-episodes-error')||(app.enabled('id:detail-start')&&!app.shows('id:detail-episodes-loading')),{timeout:budget()});
  if(app.shows('id:detail-episodes-error'))throw new Error('Real resume detail failed for '+candidate.series_id);
  await app.press('id:detail-start');
  await app.waitUntil(()=>app.shows('text:播放遇到问题')||app.shows('id:player-video'),{timeout:budget(35000)});
  if(app.shows('text:播放遇到问题'))throw new Error('Real resume playback failed for '+candidate.series_id);
  await app.waitFor('id:player-video',{timeout:budget()});
  await app.wait(Math.min(2500,budget()));
  await app.keyboard.press('space');
  await app.waitFor('label:播放',{timeout:budget()});
  const resumed=clock();
  if(resumed<__MIN__)throw new Error('Real playback did not resume from checkpoint: '+resumed);
  await capture('playback-resumed');
  record('playback-resumed',{series_id:candidate.series_id,resumed});
  await app.back();"#;

pub fn run(args: &[String]) -> Result<()> {
    run_internal(args, false)
}

pub fn run_playback(args: &[String]) -> Result<()> {
    run_internal(args, true)
}

fn run_internal(args: &[String], playback_only: bool) -> Result<()> {
    let target = args.first().map(String::as_str).unwrap_or("");
    let live_args = args.get(1..).unwrap_or(&[]);
    let mut anonymous = false;
    let mut history_only = false;
    let mut provider = "hongguo".to_string();
    let mut index = 0;
    while index < live_args.len() {
        match live_args[index].as_str() {
            "--anonymous-live" => anonymous = true,
            "--history-only" if !playback_only => history_only = true,
            "--provider" => {
                let value = live_args
                    .get(index + 1)
                    .filter(|value| !value.starts_with("--"))
                    .ok_or_else(|| anyhow!("--provider requires a value"))?;
                if value.is_empty()
                    || value.len() > 64
                    || !value
                        .chars()
                        .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-')
                {
                    bail!("Invalid live history provider: {value}");
                }
                provider = value.clone();
                index += 2;
                continue;
            }
            other => bail!("Unexpected live history option {other}"),
        }
        index += 1;
    }
    let valid = matches!(target, "macos" | "web")
        && anonymous
        && (cfg!(target_os = "macos") || target == "web");
    if !valid {
        bail!(REQUIREMENT);
    }
    if target == "macos" {
        require_macos(REQUIREMENT)?;
    }
    let artifacts = root().join("artifacts/live-history").join(slug_now());
    fs::create_dir_all(&artifacts)?;
    let runtime = root().join("apps/harness/runtime.generated.json");
    let previous =
        fs::read(&runtime).with_context(|| format!("cannot read {}", runtime.display()))?;
    let interrupt = Interrupt::install()?;
    let mut evidence = Map::new();
    evidence.insert("startedAt".into(), json!(iso_now()));
    evidence.insert("entry".into(), json!("apps/harness/App.tsx"));
    evidence.insert("host".into(), json!(target));
    evidence.insert("network".into(), json!("live"));
    evidence.insert("term".into(), json!(TERM));
    evidence.insert("provider".into(), json!(provider));
    evidence.insert("syntheticResponses".into(), json!(false));
    evidence.insert("directHistoryWrites".into(), json!(false));
    evidence.insert("manualClock".into(), json!(false));
    evidence.insert("historyOnly".into(), json!(history_only));
    evidence.insert("playbackOnly".into(), json!(playback_only));
    evidence.insert("apiReads".into(), json!([]));
    evidence.insert("watchStatistics".into(), json!([]));
    evidence.insert("playbackFailures".into(), json!([]));
    evidence.insert("passed".into(), json!(false));
    evidence.insert(
        "sourceHead".into(),
        json!(crate::process::output("git", &["rev-parse", "HEAD"])?),
    );
    evidence.insert("runtimeBeforeSha256".into(), json!(sha256_hex(&previous)));
    evidence.insert(
        "scope".into(),
        if target == "macos" {
            json!("Production Web entry on a visible macOS NSH host through real Rust HTTP API; not Desktop native, browser Web or TV acceptance")
        } else {
            json!("Production Web entry in Chromium with exact origin policy and live browser HTTP/media; not Desktop native, TV or packaged deployment acceptance")
        },
    );
    let mut history = History {
        target: target.to_string(),
        provider,
        playback_only,
        history_only,
        artifacts: artifacts.clone(),
        runtime: runtime.clone(),
        evidence,
        interrupt: interrupt.clone(),
        client: reqwest::blocking::Client::builder()
            .build()
            .context("cannot initialize HTTP client")?,
        api: None,
        build: None,
        host: None,
        host_cleanup_errors: Vec::new(),
        theme_deadline: None,
        origin: String::new(),
        allowed_origin: None,
        api_port: None,
    };
    let outcome = history.run_journey();
    if let Err(error) = &outcome {
        history
            .evidence
            .insert("error".into(), json!(format!("{error:#}")));
    }

    let mut failures = Vec::new();
    if let Err(error) = history.stop_host() {
        failures.push(format!("{error:#}"));
    }
    match fs::write(&runtime, &previous) {
        Ok(()) => match fs::read(&runtime) {
            Ok(restored) => {
                history
                    .evidence
                    .insert("runtimeRestoredSha256".into(), json!(sha256_hex(&restored)));
                if restored != previous {
                    failures.push("Runtime restoration bytes differ".to_string());
                }
            }
            Err(error) => failures.push(format!("{error:#}")),
        },
        Err(error) => failures.push(format!("{error:#}")),
    }
    if let Err(error) = history.stop_api() {
        failures.push(format!("{error:#}"));
    }
    if let Some(mut build) = history.build.take()
        && let Err(error) = terminate_child(&mut build, false, STOP_GRACE)
    {
        failures.push(format!("{error:#}"));
    }
    failures.extend(history.host_cleanup_errors.iter().cloned());
    let interrupted = history.interrupt.is_set();
    if interrupted || !failures.is_empty() {
        history.evidence.insert("passed".into(), json!(false));
    }
    let mut cleanup_errors = Vec::new();
    for failure in failures {
        if !cleanup_errors.contains(&failure) {
            cleanup_errors.push(failure);
        }
    }
    history
        .evidence
        .insert("cleanupErrors".into(), json!(cleanup_errors));
    history
        .evidence
        .insert("interrupted".into(), json!(interrupted));
    history
        .evidence
        .insert("completedAt".into(), json!(iso_now()));
    write_json_file(
        &artifacts.join("result.json"),
        &Value::Object(history.evidence),
    )?;
    println!("Live history evidence: {}", artifacts.display());

    outcome?;
    if !cleanup_errors.is_empty() {
        bail!("Live history cleanup failed: {}", cleanup_errors.join("; "));
    }
    if interrupted {
        bail!("Live history acceptance interrupted");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stage_template_replaces_every_token() {
        let generated = HISTORY_TEMPLATE
            .replace("__ARTIFACTS__", "\"/tmp/artifacts\"")
            .replace("__CANDIDATES__", "[]")
            .replace("__TERM__", "\"重生\"")
            .replace("__COLOR_SCHEME__", "\"light\"")
            .replace("__DEADLINE__", "1234")
            .replace("__IDENTITY__", "\"identity\"")
            .replace("__STAGE_NAME__", "\"first-play\"")
            .replace("__WINDOW_STATE_KEY__", "\"identity-window-state\"")
            .replace("__WINDOW_STATE__", "null")
            .replace("__DRIVER_TARGET__", "\"web\"")
            .replace("__STEPS__", "await play(0,'first-play',[first]);")
            .replace("__PLAY_WAIT__", "")
            .replace("__COMPLETE_KEY__", "\"identity-complete\"")
            .replace("__FAILED_KEY__", "\"first-play-failed\"")
            .replace("__FINAL_KEY__", "\"identity-final\"")
            .replace("__TIMEOUT__", "1000");
        assert!(!generated.contains("__"));
        assert!(
            generated
                .contains("const match=/^(\\d{2,}):(\\d{2})(?::(\\d{2}))?\\s*\\/\\s*/.exec(text);")
        );
    }

    #[test]
    fn stage_names_are_lowercase_slug_tokens() {
        assert!(valid_stage("first-play"));
        assert!(valid_stage("reopen"));
        assert!(!valid_stage("First Play"));
        assert!(!valid_stage(""));
        assert!(!valid_stage("a_b"));
    }

    #[test]
    fn loopback_origin_requires_exact_loopback_origin() {
        assert!(is_loopback_origin("http://127.0.0.1:43210"));
        assert!(!is_loopback_origin("http://127.0.0.1:0"));
        assert!(!is_loopback_origin("http://127.0.0.1:65536"));
        assert!(!is_loopback_origin("http://localhost:43210"));
        assert!(!is_loopback_origin("https://127.0.0.1:43210"));
        assert!(!is_loopback_origin("http://127.0.0.1:43210/"));
    }
}
