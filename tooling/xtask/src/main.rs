#![allow(dead_code, missing_docs, unused_imports)]

mod agent_contract;
mod boundaries;
mod ci;
mod cli;
mod codegen;
mod deps;
mod executor;
mod format;
mod hooks;
mod i18n;
mod lint;
mod process;
mod scheduler;
mod tool_manifest;
mod verify_plan;
mod workflows;

use std::ffi::OsString;

use anyhow::{Context, Result};
use clap::Parser;

use crate::cli::{Cli, Command};

fn main() {
    if let Err(error) = run() {
        eprintln!("{error:#}");
        std::process::exit(1);
    }
}

fn run() -> Result<()> {
    process::init_crypto_provider();
    let raw_args = std::env::args_os().skip(1).collect::<Vec<_>>();
    let cli = Cli::parse();
    scheduler::configure(cli.profile, cli.jobs);
    match cli.command {
        Command::Fmt(args) => format::run(args),
        Command::Lint => lint::run(),
        Command::Codegen(args) => codegen::run(args),
        Command::Deps(args) => deps::run(args),
        Command::I18n(args) => i18n::run(args),
        Command::Ci(args) => ci::run(args),
        Command::Hooks(args) => hooks::run(args),
        Command::Workflows(args) => workflows::run(args),
        Command::Verify(args) if args.plan => verify_plan::print(&args),
        _ => run_host(&raw_args),
    }
}

fn run_host(raw_args: &[OsString]) -> Result<()> {
    let mut args = vec![
        OsString::from("run"),
        OsString::from("--locked"),
        OsString::from("--config"),
        OsString::from("build.jobs=2"),
        OsString::from("--package"),
        OsString::from("xtask-host"),
        OsString::from("--bin"),
        OsString::from("xtask-host"),
        OsString::from("--"),
    ];
    args.extend(raw_args.iter().cloned());
    process::run_in(
        process::executable("cargo"),
        &args,
        process::root(),
        &process::rust_environment()?,
    )
    .with_context(|| "host command runner failed")
}
