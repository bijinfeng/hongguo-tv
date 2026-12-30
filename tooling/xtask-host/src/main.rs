#![allow(missing_docs)]

#[path = "../../xtask/src/agent_contract.rs"]
mod agent_contract;
#[path = "../../xtask/src/boundaries.rs"]
mod boundaries;
mod build;
#[path = "../../xtask/src/ci.rs"]
mod ci;
#[path = "../../xtask/src/cli.rs"]
mod cli;
#[path = "../../xtask/src/codegen.rs"]
mod codegen;
#[path = "../../xtask/src/deps.rs"]
mod deps;
mod design_tokens;
mod dev;
mod doctor;
#[path = "../../xtask/src/executor.rs"]
mod executor;
mod fixtures;
#[path = "../../xtask/src/format.rs"]
mod format;
#[path = "../../xtask/src/hooks.rs"]
mod hooks;
mod hosts;
#[path = "../../xtask/src/i18n.rs"]
mod i18n;
#[path = "../../xtask/src/lint.rs"]
mod lint;
mod live;
#[path = "../../xtask/src/process.rs"]
mod process;
mod product_rules;
mod release;
#[path = "../../xtask/src/scheduler.rs"]
mod scheduler;
#[path = "../../xtask/src/tool_manifest.rs"]
mod tool_manifest;
mod tools;
mod tv;
mod ui;
#[path = "../../xtask/src/verify_plan.rs"]
mod verify_plan;
#[path = "../../xtask/src/workflows.rs"]
mod workflows;

use anyhow::Result;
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
    let cli = Cli::parse();
    scheduler::configure(cli.profile, cli.jobs);
    match cli.command {
        Command::Setup(args) => tools::setup(args),
        Command::Doctor(args) => doctor::run(args),
        Command::Tools(args) => tools::run(args),
        Command::Prepare(args) => tools::prepare(args),
        Command::Fmt(args) => format::run(args),
        Command::Lint => lint::run(),
        Command::Check(args) => build::check(args),
        Command::Build(args) => build::build(args),
        Command::Test(args) => build::test(args),
        Command::Coverage(args) => build::coverage(args),
        Command::Verify(args) => build::verify(args),
        Command::Security => build::security(),
        Command::Codegen(args) => build::codegen(args),
        Command::Deps(args) => deps::run(args),
        Command::I18n(args) => i18n::run(args),
        Command::Ci(args) => ci::run(args),
        Command::Hooks(args) => hooks::run(args),
        Command::Dev(args) => dev::dev(args),
        Command::Api(args) => dev::api(args),
        Command::Ui(args) => ui::run(args),
        Command::Package(args) => release::package(args),
        Command::Release(args) => release::run(args),
        Command::Tv(args) => tv::run(args),
        Command::Host(args) => hosts::run(args),
        Command::Workflows(args) => workflows::run(args),
        Command::Fuzz => build::fuzz(),
    }
}
