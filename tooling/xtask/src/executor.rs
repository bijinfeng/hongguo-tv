#![allow(clippy::disallowed_methods)]

use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::Instant;

use anyhow::{Result, anyhow, bail};

use crate::process::root;
use crate::scheduler::{ResourceClass, ScheduleBudget, batches};

#[derive(Clone, Debug)]
pub(crate) struct Job {
    pub(crate) name: String,
    pub(crate) command: PathBuf,
    pub(crate) args: Vec<String>,
    pub(crate) cwd: PathBuf,
    pub(crate) env: Vec<(String, String)>,
    pub(crate) resource: ResourceClass,
}

impl Job {
    pub(crate) fn new(name: impl Into<String>, command: impl Into<PathBuf>, args: &[&str]) -> Self {
        Self {
            name: name.into(),
            command: command.into(),
            args: args.iter().map(|value| (*value).to_string()).collect(),
            cwd: root().to_path_buf(),
            env: Vec::new(),
            resource: ResourceClass::Light,
        }
    }

    pub(crate) fn cwd(mut self, cwd: impl Into<PathBuf>) -> Self {
        self.cwd = cwd.into();
        self
    }

    pub(crate) fn env(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.env.push((key.into(), value.into()));
        self
    }

    pub(crate) fn resource(mut self, resource: ResourceClass) -> Self {
        self.resource = resource;
        self
    }
}

fn run_job(job: &Job) -> (String, Result<()>, f64) {
    let started = Instant::now();
    let mut process = Command::new(&job.command);
    process
        .args(&job.args)
        .current_dir(&job.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit());
    for (key, value) in &job.env {
        process.env(key, value);
    }
    let result = match process.status() {
        Ok(status) => {
            if status.success() {
                Ok(())
            } else {
                Err(anyhow!("{} exited with {}", job.command.display(), status))
            }
        }
        Err(error) => Err(anyhow!("cannot start {}: {error}", job.command.display())),
    };
    (job.name.clone(), result, started.elapsed().as_secs_f64())
}

pub(crate) fn parallel(jobs: &[Job], serial_first: bool) -> Result<()> {
    if jobs.is_empty() {
        return Ok(());
    }
    let mut results = Vec::new();
    if serial_first {
        results.push(run_job(&jobs[0]));
    }
    let rest = if serial_first { &jobs[1..] } else { jobs };
    let budget = ScheduleBudget::from_environment(rest.len());
    for batch in batches(rest, budget, |job| job.resource.weight()) {
        let batch_results = thread::scope(|scope| {
            let handles = batch
                .iter()
                .map(|index| scope.spawn(move || run_job(&rest[*index])))
                .collect::<Vec<_>>();
            handles
                .into_iter()
                .map(|handle| handle.join().expect("parallel job thread panicked"))
                .collect::<Vec<_>>()
        });
        results.extend(batch_results);
    }
    for (name, result, seconds) in &results {
        println!(
            "{} {name} {seconds:.1}s",
            if result.is_ok() { "ok" } else { "FAILED" }
        );
    }
    let failures = results
        .iter()
        .filter_map(|(name, result, _)| {
            result
                .as_ref()
                .err()
                .map(|error| format!("{name}: {error:#}"))
        })
        .collect::<Vec<_>>();
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("failed tasks:\n{}", failures.join("\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parallel_runs_serial_first_and_collects_failures() {
        let ok = Job::new("ok", "sh", &["-c", "printf ok"]);
        let bad = Job::new("bad", "sh", &["-c", "exit 3"]);
        assert!(parallel(&[ok.clone(), bad.clone()], true).is_err());
        assert!(parallel(&[ok], false).is_ok());
    }
}
