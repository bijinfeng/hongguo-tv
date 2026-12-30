use anyhow::{Result, bail};

use crate::cli::{Target, VerifyArgs};
use crate::scheduler::{ResourceClass, ScheduleBudget};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum VerifyStage {
    Doctor,
    ReadOnly,
    Check,
    Build,
    Test,
    UiTest,
    IsolatedNodeSuites,
}

impl VerifyStage {
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Doctor => "doctor",
            Self::ReadOnly => "read-only",
            Self::Check => "check",
            Self::Build => "build",
            Self::Test => "test",
            Self::UiTest => "ui-test",
            Self::IsolatedNodeSuites => "isolated-node",
        }
    }

    pub(crate) fn resource(self) -> ResourceClass {
        match self {
            Self::Doctor | Self::ReadOnly => ResourceClass::Light,
            Self::Check | Self::Build | Self::Test | Self::UiTest => ResourceClass::Compile,
            Self::IsolatedNodeSuites => ResourceClass::Device,
        }
    }
}

pub(crate) fn stages(args: &VerifyArgs) -> Result<Vec<VerifyStage>> {
    if args.quick && args.all {
        bail!("--quick and --all are mutually exclusive");
    }
    let mut stages = vec![VerifyStage::Doctor, VerifyStage::ReadOnly];
    if args.quick {
        if args.target.is_some() {
            stages.push(VerifyStage::Check);
        }
        return Ok(stages);
    }
    stages.push(VerifyStage::Check);
    stages.push(VerifyStage::Build);
    stages.push(VerifyStage::Test);
    if args.target != Some(Target::Harness) {
        stages.push(VerifyStage::UiTest);
    }
    if args.all {
        stages.push(VerifyStage::IsolatedNodeSuites);
    }
    Ok(stages)
}

pub(crate) fn print(args: &VerifyArgs) -> Result<()> {
    let stages = stages(args)?;
    let budget = ScheduleBudget::from_environment(stages.len());
    println!("Verification plan:");
    let max_units = if budget.max_weight == usize::MAX {
        "unbounded".to_string()
    } else {
        budget.max_weight.to_string()
    };
    println!(
        "Resource budget: max_tasks={}, max_units={max_units}",
        budget.max_tasks
    );
    for (index, stage) in stages.iter().enumerate() {
        println!("{}. {} ({:?})", index + 1, stage.label(), stage.resource());
    }
    Ok(())
}
