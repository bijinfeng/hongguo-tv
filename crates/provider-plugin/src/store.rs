use crate::manifest::{PluginManifestExt, verify_manifest};
use hongguo_core::providers::{ProviderTrust, plugin::PluginManifest};
use hongguo_provider_runtime::providers::ProviderError;
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeSet,
    fs,
    io::Write,
    path::{Path, PathBuf},
};

const STORE_VERSION: u32 = 1;
const MAX_STORE: usize = 4 * 1024 * 1024;
const MAX_PLUGINS: usize = 32;

#[derive(Clone, Debug)]
/// One verified plugin record loaded from the host-owned store.
pub struct LoadedPlugin {
    /// Parsed manifest whose signature produced the recorded fingerprint.
    pub manifest: PluginManifest,
    /// SHA-256 fingerprint of the signing key.
    pub fingerprint: String,
    /// Signature trust state.
    pub trust: ProviderTrust,
    /// Whether the user has enabled the plugin.
    pub enabled: bool,
    /// Hash of the permission set approved by the user.
    pub approved_permissions: Option<String>,
}

impl LoadedPlugin {
    /// Whether enabling this plugin requires renewed user consent.
    pub fn pending_consent(&self) -> Result<bool, ProviderError> {
        Ok(self.approved_permissions.as_deref() != Some(self.manifest.permission_hash()?.as_str()))
    }
}

#[derive(Clone, Debug)]
/// Host-owned installation state for external Provider manifests.
pub struct PluginStore {
    path: PathBuf,
    records: Vec<StoredPlugin>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoreFile {
    version: u32,
    plugins: Vec<StoredPlugin>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct StoredPlugin {
    manifest: String,
    signature: String,
    fingerprint: String,
    enabled: bool,
    approved_permissions: Option<String>,
}

impl PluginStore {
    /// Open or initialize the private plugin store under one application data directory.
    pub fn open(dir: &Path) -> Result<Self, ProviderError> {
        let directory = dir.join("providers");
        create_private_dir(&directory)?;
        let path = directory.join("plugins.json");
        let records = match fs::symlink_metadata(&path) {
            Ok(metadata) => {
                if !metadata.file_type().is_file() || metadata.len() > MAX_STORE as u64 {
                    return Err(ProviderError::Configuration);
                }
                let bytes = fs::read(&path).map_err(|_| ProviderError::Configuration)?;
                let file: StoreFile =
                    serde_json::from_slice(&bytes).map_err(|_| ProviderError::Configuration)?;
                if file.version != STORE_VERSION || file.plugins.len() > MAX_PLUGINS {
                    return Err(ProviderError::Configuration);
                }
                file.plugins
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(_) => return Err(ProviderError::Configuration),
        };
        let store = Self { path, records };
        store.validate_records()?;
        if !store.path.exists() {
            store.persist()?;
        }
        Ok(store)
    }

    /// Load every record whose signature and fingerprint still verify.
    pub fn load(&self, debug_unsigned: bool) -> Vec<LoadedPlugin> {
        self.records
            .iter()
            .filter_map(|record| {
                let (manifest, fingerprint, trust) = verify_manifest(
                    record.manifest.as_bytes(),
                    &record.signature,
                    debug_unsigned,
                )
                .ok()?;
                (fingerprint == record.fingerprint).then_some(LoadedPlugin {
                    manifest,
                    fingerprint,
                    trust,
                    enabled: record.enabled,
                    approved_permissions: record.approved_permissions.clone(),
                })
            })
            .collect()
    }

    /// Load one verified plugin by Provider ID.
    pub fn get(&self, provider_id: &str, debug_unsigned: bool) -> Option<LoadedPlugin> {
        let record = self
            .records
            .iter()
            .find(|record| parsed_provider_id(&record.manifest).as_deref() == Some(provider_id))?;
        let (manifest, fingerprint, trust) = verify_manifest(
            record.manifest.as_bytes(),
            &record.signature,
            debug_unsigned,
        )
        .ok()?;
        (fingerprint == record.fingerprint).then_some(LoadedPlugin {
            manifest,
            fingerprint,
            trust,
            enabled: record.enabled,
            approved_permissions: record.approved_permissions.clone(),
        })
    }

    /// Install a signed manifest in disabled state.
    pub fn install(
        &mut self,
        manifest_raw: &str,
        signature: &str,
        debug_unsigned: bool,
    ) -> Result<LoadedPlugin, ProviderError> {
        let (manifest, fingerprint, trust) =
            verify_manifest(manifest_raw.as_bytes(), signature, debug_unsigned)?;
        if self.records.iter().any(|record| {
            parsed_provider_id(&record.manifest).as_deref()
                == Some(manifest.provider.provider_id.as_str())
        }) {
            return Err(ProviderError::DuplicateRegistration);
        }
        if self.records.len() >= MAX_PLUGINS {
            return Err(ProviderError::Configuration);
        }
        let record = StoredPlugin {
            manifest: manifest_raw.into(),
            signature: signature.trim().into(),
            fingerprint: fingerprint.clone(),
            enabled: false,
            approved_permissions: None,
        };
        self.records.push(record);
        if let Err(error) = self.persist() {
            self.records.pop();
            return Err(error);
        }
        Ok(LoadedPlugin {
            manifest,
            fingerprint,
            trust,
            enabled: false,
            approved_permissions: None,
        })
    }

    /// Update a manifest while preserving or revoking prior consent as required.
    pub fn update(
        &mut self,
        manifest_raw: &str,
        signature: &str,
        debug_unsigned: bool,
        approve_key_change: bool,
    ) -> Result<LoadedPlugin, ProviderError> {
        let (manifest, fingerprint, trust) =
            verify_manifest(manifest_raw.as_bytes(), signature, debug_unsigned)?;
        let index = self
            .records
            .iter()
            .position(|record| {
                parsed_provider_id(&record.manifest).as_deref()
                    == Some(manifest.provider.provider_id.as_str())
            })
            .ok_or(ProviderError::UnsupportedProvider)?;
        let previous = self.records[index].clone();
        if previous.fingerprint != fingerprint && !approve_key_change {
            return Err(ProviderError::PluginSignature);
        }
        let next_hash = manifest.permission_hash()?;
        let same_permissions = previous.approved_permissions.as_deref() == Some(next_hash.as_str());
        let next = StoredPlugin {
            manifest: manifest_raw.into(),
            signature: signature.trim().into(),
            fingerprint: fingerprint.clone(),
            enabled: same_permissions && previous.enabled,
            approved_permissions: if same_permissions {
                previous.approved_permissions.clone()
            } else {
                None
            },
        };
        self.records[index] = next;
        if let Err(error) = self.persist() {
            self.records[index] = previous;
            return Err(error);
        }
        let record = &self.records[index];
        Ok(LoadedPlugin {
            manifest,
            fingerprint,
            trust,
            enabled: record.enabled,
            approved_permissions: record.approved_permissions.clone(),
        })
    }

    /// Enable a plugin only after its current permission set is approved.
    pub fn enable(
        &mut self,
        provider_id: &str,
        approve_permissions: bool,
        debug_unsigned: bool,
    ) -> Result<(), ProviderError> {
        let index = self.index(provider_id)?;
        let (manifest, _, _) = verify_manifest(
            self.records[index].manifest.as_bytes(),
            &self.records[index].signature,
            debug_unsigned,
        )?;
        if !approve_permissions
            && self.records[index].approved_permissions.as_deref()
                != Some(manifest.permission_hash()?.as_str())
        {
            return Err(ProviderError::PermissionRequired);
        }
        let previous = self.records[index].clone();
        self.records[index].approved_permissions = Some(manifest.permission_hash()?);
        self.records[index].enabled = true;
        if let Err(error) = self.persist() {
            self.records[index] = previous;
            return Err(error);
        }
        Ok(())
    }

    /// Disable a plugin without deleting its install record.
    pub fn disable(&mut self, provider_id: &str) -> Result<(), ProviderError> {
        let index = self.index(provider_id)?;
        let previous = self.records[index].clone();
        self.records[index].enabled = false;
        if let Err(error) = self.persist() {
            self.records[index] = previous;
            return Err(error);
        }
        Ok(())
    }

    /// Remove one install record and return its last verified state.
    pub fn remove(&mut self, provider_id: &str) -> Result<LoadedPlugin, ProviderError> {
        let index = self.index(provider_id)?;
        let previous = self.records.remove(index);
        if let Err(error) = self.persist() {
            self.records.insert(index, previous);
            return Err(error);
        }
        let (manifest, fingerprint, trust) =
            verify_manifest(previous.manifest.as_bytes(), &previous.signature, true)?;
        Ok(LoadedPlugin {
            manifest,
            fingerprint,
            trust,
            enabled: false,
            approved_permissions: previous.approved_permissions,
        })
    }

    fn index(&self, provider_id: &str) -> Result<usize, ProviderError> {
        self.records
            .iter()
            .position(|record| parsed_provider_id(&record.manifest).as_deref() == Some(provider_id))
            .ok_or(ProviderError::UnsupportedProvider)
    }

    fn validate_records(&self) -> Result<(), ProviderError> {
        if self.records.len() > MAX_PLUGINS {
            return Err(ProviderError::Configuration);
        }
        let mut providers = BTreeSet::new();
        for record in &self.records {
            let manifest: PluginManifest =
                serde_json::from_str(&record.manifest).map_err(|_| ProviderError::Configuration)?;
            manifest.validate()?;
            if !providers.insert(manifest.provider.provider_id)
                || record.manifest.len() > 512 * 1024
                || record.signature.len() > 1024
                || record.fingerprint.len() != 64
            {
                return Err(ProviderError::Configuration);
            }
        }
        Ok(())
    }

    fn persist(&self) -> Result<(), ProviderError> {
        let bytes = serde_json::to_vec(&StoreFile {
            version: STORE_VERSION,
            plugins: self.records.clone(),
        })
        .map_err(|_| ProviderError::Configuration)?;
        if bytes.len() > MAX_STORE {
            return Err(ProviderError::Configuration);
        }
        let parent = self.path.parent().ok_or(ProviderError::Configuration)?;
        let mut random = [0_u8; 16];
        SystemRandom::new()
            .fill(&mut random)
            .map_err(|_| ProviderError::Configuration)?;
        let temporary = parent.join(format!(
            ".plugins-{}.tmp",
            random
                .iter()
                .map(|byte| format!("{byte:02x}"))
                .collect::<String>()
        ));
        let result = (|| {
            let mut options = fs::OpenOptions::new();
            options.create_new(true).write(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            let mut file = options.open(&temporary)?;
            file.write_all(&bytes)?;
            file.sync_all()?;
            drop(file);
            fs::rename(&temporary, &self.path)?;
            Ok::<(), std::io::Error>(())
        })();
        if result.is_err() {
            let _ = fs::remove_file(&temporary);
            return Err(ProviderError::Configuration);
        }
        Ok(())
    }
}

fn parsed_provider_id(raw: &str) -> Option<String> {
    let parsed: serde_json::Value = serde_json::from_str(raw).ok()?;
    parsed
        .get("provider")
        .and_then(|provider| provider.get("provider_id"))
        .and_then(serde_json::Value::as_str)
        .map(str::to_owned)
}

fn create_private_dir(path: &Path) -> Result<(), ProviderError> {
    if fs::symlink_metadata(path).is_ok_and(|metadata| !metadata.file_type().is_dir()) {
        return Err(ProviderError::Configuration);
    }
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(path)
        .map_err(|_| ProviderError::Configuration)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::manifest::fingerprint;
    use base64::{Engine, engine::general_purpose::STANDARD};
    use hongguo_core::providers::{
        ProviderCapabilities,
        plugin::{PluginIdentity, PluginPermissions, PluginProvider, PluginRoute},
    };
    use ring::signature::{Ed25519KeyPair, KeyPair};
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT: AtomicU64 = AtomicU64::new(0);
    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!(
                "hongguo-plugin-{}-{}",
                std::process::id(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn signed(seed: u8, version: &str, domain: &str) -> (String, String) {
        let pair = Ed25519KeyPair::from_seed_unchecked(&[seed; 32]).unwrap();
        let manifest = PluginManifest {
            manifest_version: 1,
            provider: PluginProvider {
                provider_id: "xifan".into(),
                display_name: "西饭".into(),
                capabilities: ProviderCapabilities {
                    search: true,
                    detail: true,
                    episodes: true,
                    ..Default::default()
                },
            },
            plugin: PluginIdentity {
                version: version.into(),
                publisher: "Example".into(),
                public_key: STANDARD.encode(pair.public_key().as_ref()),
                host_protocol_min: 1,
                host_protocol_max: 1,
            },
            permissions: PluginPermissions {
                network_domains: vec![domain.into()],
            },
            routes: vec![PluginRoute::Remote {
                route_id: "xifan.remote".into(),
                priority: 0,
                base_url: format!("https://{domain}/v1/"),
            }],
        };
        let raw = serde_json::to_string(&manifest).unwrap();
        let signature = STANDARD.encode(pair.sign(raw.as_bytes()).as_ref());
        (raw, signature)
    }

    #[test]
    fn install_is_disabled_enable_requires_consent_and_update_revokes_expansion() {
        let temp = Temp::new();
        let mut store = PluginStore::open(&temp.0).unwrap();
        let (raw, signature) = signed(1, "1.0.0", "api.example.com");
        let installed = store.install(&raw, &signature, false).unwrap();
        assert!(!installed.enabled);
        assert_eq!(
            store.enable("xifan", false, false),
            Err(ProviderError::PermissionRequired)
        );
        store.enable("xifan", true, false).unwrap();
        assert!(store.load(false)[0].enabled);

        let (same_raw, same_signature) = signed(1, "1.1.0", "api.example.com");
        let updated = store
            .update(&same_raw, &same_signature, false, false)
            .unwrap();
        assert!(updated.enabled);

        let (wider_raw, wider_signature) = signed(1, "1.2.0", "cdn.example.com");
        let updated = store
            .update(&wider_raw, &wider_signature, false, false)
            .unwrap();
        assert!(!updated.enabled);
        assert!(updated.pending_consent().unwrap());
        assert_eq!(
            store.enable("xifan", false, false),
            Err(ProviderError::PermissionRequired)
        );
    }

    #[test]
    fn update_rejects_signing_key_change_and_remove_preserves_no_record() {
        let temp = Temp::new();
        let mut store = PluginStore::open(&temp.0).unwrap();
        let (raw, signature) = signed(1, "1.0.0", "api.example.com");
        store.install(&raw, &signature, false).unwrap();
        let (changed, changed_signature) = signed(2, "2.0.0", "api.example.com");
        assert_eq!(
            store
                .update(&changed, &changed_signature, false, false)
                .map(|_| ()),
            Err(ProviderError::PluginSignature)
        );
        assert!(
            store
                .update(&changed, &changed_signature, false, true)
                .is_ok()
        );
        store.remove("xifan").unwrap();
        let reopened = PluginStore::open(&temp.0).unwrap();
        assert!(reopened.load(false).is_empty());
    }

    #[test]
    fn corrupt_store_is_rejected_instead_of_silently_replaced() {
        let temp = Temp::new();
        let directory = temp.0.join("providers");
        fs::create_dir(&directory).unwrap();
        fs::write(directory.join("plugins.json"), b"{not json").unwrap();
        assert_eq!(
            PluginStore::open(&temp.0).map(|_| ()),
            Err(ProviderError::Configuration)
        );
    }

    #[test]
    fn fingerprint_is_never_derived_from_publisher_text() {
        let pair = Ed25519KeyPair::from_seed_unchecked(&[7; 32]).unwrap();
        let value = fingerprint(pair.public_key().as_ref());
        assert_eq!(value.len(), 64);
        assert!(value.bytes().all(|byte| byte.is_ascii_hexdigit()));
    }
}
