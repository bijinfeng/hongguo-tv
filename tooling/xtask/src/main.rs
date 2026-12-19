#![allow(missing_docs)]

mod agent_contract;
mod boundaries;
mod build;
mod ci;
mod cli;
mod codegen;
mod deps;
mod design_tokens;
mod dev;
mod doctor;
mod fixtures;
mod format;
mod hooks;
mod hosts;
mod i18n;
mod lint;
mod live;
mod process;
mod product_rules;
mod release;
mod tools;
mod tv;
mod ui;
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
