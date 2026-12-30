use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use anyhow::{Context, Result, bail};
use serde::Deserialize;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolsManifest {
    pub schema_version: u32,
    pub tools: BTreeMap<String, ToolSpec>,
}

impl ToolsManifest {
    pub fn tool(&self, name: &str) -> Option<&ToolSpec> {
        self.tools.get(name)
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolSpec {
    pub version: String,
    pub kind: String,
    #[serde(default)]
    pub package: Option<String>,
    pub source: String,
    #[serde(default)]
    pub platforms: Vec<String>,
    #[serde(default)]
    pub checksum: Option<String>,
    #[serde(default)]
    pub assets: BTreeMap<String, ToolAsset>,
    #[serde(default)]
    pub required_for: Vec<String>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ToolAsset {
    pub url: String,
    pub sha256: String,
    #[serde(default)]
    pub archive: Option<String>,
    #[serde(default)]
    pub binary: Option<String>,
}

pub fn tools_manifest(base: &Path) -> Result<ToolsManifest> {
    let path = base.join("tooling/tools.json");
    let text =
        fs::read_to_string(&path).with_context(|| format!("cannot read {}", path.display()))?;
    let manifest: ToolsManifest =
        serde_json::from_str(&text).with_context(|| format!("cannot parse {}", path.display()))?;
    if manifest.schema_version != 1 {
        bail!(
            "{}: unsupported tools schema {}",
            path.display(),
            manifest.schema_version
        );
    }
    for (name, spec) in &manifest.tools {
        if spec.version.trim().is_empty() {
            bail!("tooling/tools.json: {name} has no pinned version");
        }
        if spec.source.trim().is_empty() {
            bail!("tooling/tools.json: {name} has no installation source");
        }
        if let Some(checksum) = &spec.checksum
            && (checksum.len() != 64
                || !checksum
                    .chars()
                    .all(|character| character.is_ascii_hexdigit()))
        {
            bail!("tooling/tools.json: {name} has an invalid SHA256");
        }
        for (platform, asset) in &spec.assets {
            if asset.sha256.len() != 64
                || !asset
                    .sha256
                    .chars()
                    .all(|character| character.is_ascii_hexdigit())
            {
                bail!("tooling/tools.json: {name} asset for {platform} has an invalid SHA256");
            }
        }
    }
    Ok(manifest)
}
