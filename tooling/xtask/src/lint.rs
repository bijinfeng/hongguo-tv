use anyhow::{Result, bail};

use crate::process::root;

pub fn run() -> Result<()> {
    let mut failures = Vec::new();
    if let Err(error) = crate::boundaries::check(root()) {
        failures.push(format!("boundaries: {error:#}"));
    } else {
        println!("Package boundaries passed");
    }
    if let Err(error) = crate::agent_contract::check(root()) {
        failures.push(format!("agent contract: {error:#}"));
    } else {
        println!("Agent contract passed");
    }
    if failures.is_empty() {
        Ok(())
    } else {
        bail!("lint failed:\n{}", failures.join("\n"))
    }
}
