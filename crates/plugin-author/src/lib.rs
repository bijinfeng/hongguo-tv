//! Local manifest validation and signing for Provider plugin authors.
//!
//! This crate is a development tool. Product hosts use `hongguo-provider-plugin`
//! to verify and execute installed manifests; they never need a signing key.

use base64::{
    Engine,
    engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD},
};
use hongguo_core::providers::{ProviderTrust, plugin::PluginManifest};
use hongguo_provider_plugin::{PluginManifestExt, verify_manifest};
use hongguo_provider_runtime::providers::ProviderError;
use ring::{
    rand::SystemRandom,
    signature::{Ed25519KeyPair, KeyPair},
};
use serde::Serialize;
use std::{
    fmt, fs,
    io::{self, Write},
    path::Path,
};

mod probe;

pub use probe::{
    DetailProbe, PlaybackProbe, ProbeCandidate, ProbeOptions, ProbeOutcome, ProbeReport,
    SearchPageProbe, SearchProbe, probe_manifest_bytes, probe_manifest_file,
};

const MAX_MANIFEST_BYTES: u64 = 512 * 1024;
const MAX_SIGNATURE_BYTES: u64 = 1024;
const MAX_PRIVATE_KEY_BYTES: u64 = 16 * 1024;
const PUBLIC_KEY_BYTES: usize = 32;

/// Successful manifest check rendered by the command-line tool.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct CheckedManifest {
    /// Stable Provider namespace from the manifest.
    pub provider_id: String,
    /// Manifest schema version understood by the host.
    pub manifest_version: u32,
    /// Whether the manifest carries a valid signature or explicit development trust.
    pub trust: String,
    /// SHA-256 fingerprint of the embedded Ed25519 public key.
    pub fingerprint: String,
    /// Number of declared Provider routes.
    pub routes: usize,
}

/// Authoring failure without private-key or manifest body disclosure.
#[derive(Debug, PartialEq, Eq)]
pub enum AuthorError {
    /// A command or option is missing or malformed.
    Usage(&'static str),
    /// A local file could not be read within its public size limit.
    Read(&'static str),
    /// A local file could not be written safely.
    Write(&'static str),
    /// The generated private-key file already exists and was not overwritten.
    KeyFileExists,
    /// The private key is not a supported Ed25519 PKCS#8 value.
    InvalidPrivateKey,
    /// The manifest does not match the versioned JSON schema.
    Json {
        /// One-based source line from the JSON parser.
        line: usize,
        /// One-based source column from the JSON parser.
        column: usize,
        /// Parser category without manifest source contents.
        message: String,
    },
    /// The manifest failed host-owned semantic and permission validation.
    InvalidManifest(ProviderError),
    /// The detached signature does not verify the exact manifest bytes.
    InvalidSignature,
    /// No signature was supplied outside the explicit unsigned-development mode.
    SignatureRequired,
    /// The private key does not match the public key embedded in the manifest.
    PublicKeyMismatch,
    /// The local async runtime needed for an endpoint probe could not start.
    Runtime,
}

impl fmt::Display for AuthorError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Usage(message) => write!(formatter, "{message}"),
            Self::Read(message) | Self::Write(message) => formatter.write_str(message),
            Self::KeyFileExists => formatter.write_str("private-key file already exists"),
            Self::InvalidPrivateKey => {
                formatter.write_str("private key is not a supported Ed25519 PKCS#8 key")
            }
            Self::Json {
                line,
                column,
                message,
            } => write!(
                formatter,
                "manifest JSON is invalid at line {line}, column {column}: {message}"
            ),
            Self::InvalidManifest(error) => {
                write!(
                    formatter,
                    "manifest failed host validation ({})",
                    error.code()
                )
            }
            Self::InvalidSignature => formatter.write_str("signature verification failed"),
            Self::SignatureRequired => {
                formatter.write_str("a signature is required unless --allow-unsigned is explicit")
            }
            Self::PublicKeyMismatch => {
                formatter.write_str("signing key does not match the manifest public key")
            }
            Self::Runtime => formatter.write_str("cannot start the local probe runtime"),
        }
    }
}

impl std::error::Error for AuthorError {}

/// Generate a private key and return its public half for the manifest.
pub fn write_signing_key(path: &Path) -> Result<String, AuthorError> {
    let private = generate_private_key()?;
    let public = key_pair_from_base64(&private)?
        .public_key()
        .as_ref()
        .to_vec();
    create_private_file(path, format!("{private}\n"))?;
    Ok(STANDARD.encode(public))
}

/// Validate the manifest and sign its exact bytes with the declared private key.
pub fn sign_manifest_bytes(raw: &[u8], private_key: &str) -> Result<String, AuthorError> {
    let manifest = parse_manifest(raw)?;
    manifest.validate().map_err(AuthorError::InvalidManifest)?;
    let key_pair = key_pair_from_base64(private_key)?;
    let declared = decode_public_key(&manifest.plugin.public_key)?;
    if key_pair.public_key().as_ref() != declared.as_slice() {
        return Err(AuthorError::PublicKeyMismatch);
    }
    Ok(STANDARD.encode(key_pair.sign(raw).as_ref()))
}

/// Validate one exact manifest byte sequence against its detached signature.
pub fn check_manifest_bytes(
    raw: &[u8],
    signature: Option<&str>,
    allow_unsigned: bool,
) -> Result<CheckedManifest, AuthorError> {
    let (manifest, fingerprint, trust) = verified_manifest(raw, signature, allow_unsigned)?;
    Ok(CheckedManifest {
        provider_id: manifest.provider.provider_id,
        manifest_version: manifest.manifest_version,
        trust: match trust {
            ProviderTrust::Builtin => "builtin",
            ProviderTrust::Verified => "verified",
            ProviderTrust::Unsigned => "unsigned",
            ProviderTrust::Untrusted => "untrusted",
        }
        .into(),
        fingerprint,
        routes: manifest.routes.len(),
    })
}

fn verified_manifest(
    raw: &[u8],
    signature: Option<&str>,
    allow_unsigned: bool,
) -> Result<(PluginManifest, String, ProviderTrust), AuthorError> {
    parse_manifest(raw)?;
    match signature {
        Some(signature) => verify_manifest(raw, signature, false).map_err(map_verification_error),
        None if allow_unsigned => verify_manifest(raw, "", true).map_err(map_verification_error),
        None => Err(AuthorError::SignatureRequired),
    }
}

/// Read a manifest from disk, validate it and return its detached signature.
pub fn sign_manifest_file(
    manifest_path: &Path,
    private_key_path: &Path,
) -> Result<String, AuthorError> {
    let raw = read_bounded(manifest_path, MAX_MANIFEST_BYTES, "cannot read manifest")?;
    let private_key = read_bounded(
        private_key_path,
        MAX_PRIVATE_KEY_BYTES,
        "cannot read private key",
    )?;
    let private_key =
        std::str::from_utf8(&private_key).map_err(|_| AuthorError::InvalidPrivateKey)?;
    sign_manifest_bytes(&raw, private_key)
}

/// Read a manifest and signature from disk and validate the exact manifest bytes.
pub fn check_manifest_file(
    manifest_path: &Path,
    signature_path: Option<&Path>,
    allow_unsigned: bool,
) -> Result<CheckedManifest, AuthorError> {
    let raw = read_bounded(manifest_path, MAX_MANIFEST_BYTES, "cannot read manifest")?;
    let signature = signature_path
        .map(|path| {
            read_bounded(path, MAX_SIGNATURE_BYTES, "cannot read signature").and_then(|value| {
                String::from_utf8(value).map_err(|_| AuthorError::InvalidSignature)
            })
        })
        .transpose()?;
    check_manifest_bytes(&raw, signature.as_deref(), allow_unsigned)
}

fn parse_manifest(raw: &[u8]) -> Result<PluginManifest, AuthorError> {
    if raw.is_empty() || raw.len() > MAX_MANIFEST_BYTES as usize {
        return Err(AuthorError::Json {
            line: 1,
            column: 1,
            message: "manifest is empty or exceeds the host limit".into(),
        });
    }
    serde_json::from_slice(raw).map_err(|error| AuthorError::Json {
        line: error.line(),
        column: error.column(),
        message: error.to_string(),
    })
}

fn map_verification_error(error: ProviderError) -> AuthorError {
    match error {
        ProviderError::PluginSignature => AuthorError::InvalidSignature,
        error => AuthorError::InvalidManifest(error),
    }
}

fn generate_private_key() -> Result<String, AuthorError> {
    let random = SystemRandom::new();
    let key =
        Ed25519KeyPair::generate_pkcs8(&random).map_err(|_| AuthorError::InvalidPrivateKey)?;
    Ok(STANDARD.encode(key.as_ref()))
}

fn key_pair_from_base64(value: &str) -> Result<Ed25519KeyPair, AuthorError> {
    let decoded = STANDARD
        .decode(value.trim().as_bytes())
        .or_else(|_| URL_SAFE_NO_PAD.decode(value.trim().as_bytes()))
        .map_err(|_| AuthorError::InvalidPrivateKey)?;
    Ed25519KeyPair::from_pkcs8(&decoded).map_err(|_| AuthorError::InvalidPrivateKey)
}

fn decode_public_key(value: &str) -> Result<Vec<u8>, AuthorError> {
    let decoded = STANDARD
        .decode(value.as_bytes())
        .or_else(|_| URL_SAFE_NO_PAD.decode(value.as_bytes()))
        .map_err(|_| AuthorError::InvalidManifest(ProviderError::PluginSignature))?;
    if decoded.len() != PUBLIC_KEY_BYTES {
        return Err(AuthorError::InvalidManifest(ProviderError::PluginSignature));
    }
    Ok(decoded)
}

fn read_bounded(path: &Path, limit: u64, message: &'static str) -> Result<Vec<u8>, AuthorError> {
    let metadata = fs::symlink_metadata(path).map_err(|_| AuthorError::Read(message))?;
    if !metadata.file_type().is_file() || metadata.len() > limit {
        return Err(AuthorError::Read(message));
    }
    fs::read(path).map_err(|_| AuthorError::Read(message))
}

fn create_private_file(path: &Path, contents: String) -> Result<(), AuthorError> {
    let mut options = fs::OpenOptions::new();
    options.create_new(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = match options.open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {
            return Err(AuthorError::KeyFileExists);
        }
        Err(_) => return Err(AuthorError::Write("cannot create private-key file")),
    };
    if file.write_all(contents.as_bytes()).is_err() || file.sync_all().is_err() {
        drop(file);
        let _ = fs::remove_file(path);
        return Err(AuthorError::Write("cannot write private-key file"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};
    use std::time::{SystemTime, UNIX_EPOCH};

    const SAMPLE: &str = include_str!("../tests/fixtures/declarative-v2.json");

    fn generated() -> (String, String) {
        let private = generate_private_key().unwrap();
        let public = key_pair_from_base64(&private)
            .unwrap()
            .public_key()
            .as_ref()
            .to_vec();
        (private, STANDARD.encode(public))
    }

    fn signed_sample() -> (Vec<u8>, String) {
        let (private, public) = generated();
        let mut value: Value = serde_json::from_str(SAMPLE).unwrap();
        value["plugin"]["public_key"] = json!(public);
        let raw = serde_json::to_vec(&value).unwrap();
        let signature = sign_manifest_bytes(&raw, &private).unwrap();
        (raw, signature)
    }

    #[test]
    fn remote_sample_manifest_passes_host_validation_unsigned() {
        let sample = include_str!("../tests/fixtures/remote-v1.json");
        let checked = check_manifest_bytes(sample.as_bytes(), None, true).unwrap();
        assert_eq!(checked.provider_id, "remote-sample");
        assert_eq!(checked.manifest_version, 1);
        assert_eq!(checked.trust, "unsigned");
        assert_eq!(checked.routes, 1);
    }

    #[test]
    fn sample_manifest_requires_signature_outside_unsigned_development_mode() {
        assert_eq!(
            check_manifest_bytes(SAMPLE.as_bytes(), None, false),
            Err(AuthorError::SignatureRequired)
        );
        let checked = check_manifest_bytes(SAMPLE.as_bytes(), None, true).unwrap();
        assert_eq!(checked.provider_id, "sample");
        assert_eq!(checked.manifest_version, 2);
        assert_eq!(checked.trust, "unsigned");
        assert_eq!(checked.routes, 1);
    }

    #[test]
    fn exact_bytes_verify_until_the_manifest_changes() {
        let (raw, signature) = signed_sample();
        let checked = check_manifest_bytes(&raw, Some(&signature), false).unwrap();
        assert_eq!(checked.trust, "verified");
        assert_eq!(checked.provider_id, "sample");

        let mut tampered = raw.clone();
        let position = tampered
            .windows("Example Publisher".len())
            .position(|window| window == b"Example Publisher")
            .unwrap();
        tampered[position] = b'F';
        assert_eq!(
            check_manifest_bytes(&tampered, Some(&signature), false),
            Err(AuthorError::InvalidSignature)
        );
    }

    #[test]
    fn signing_rejects_a_key_not_declared_by_the_manifest() {
        let (private, _) = generated();
        assert_eq!(
            sign_manifest_bytes(SAMPLE.as_bytes(), &private),
            Err(AuthorError::PublicKeyMismatch)
        );
    }

    #[test]
    fn key_files_are_private_and_never_overwritten() {
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "hongguo-plugin-author-{}-{nonce}",
            std::process::id()
        ));
        fs::create_dir(&directory).unwrap();
        let path = directory.join("signing-key.txt");
        let public = write_signing_key(&path).unwrap();
        assert_eq!(decode_public_key(&public).unwrap().len(), PUBLIC_KEY_BYTES);
        assert_eq!(write_signing_key(&path), Err(AuthorError::KeyFileExists));
        let manifest_path = directory.join("manifest.json");
        let mut value: Value = serde_json::from_str(SAMPLE).unwrap();
        value["plugin"]["public_key"] = json!(public);
        fs::write(&manifest_path, serde_json::to_vec(&value).unwrap()).unwrap();
        let signature = sign_manifest_file(&manifest_path, &path).unwrap();
        assert_eq!(
            check_manifest_file(&manifest_path, None, false),
            Err(AuthorError::SignatureRequired)
        );
        let signature_path = directory.join("manifest.sig");
        fs::write(&signature_path, signature).unwrap();
        assert_eq!(
            check_manifest_file(&manifest_path, Some(&signature_path), false)
                .unwrap()
                .trust,
            "verified"
        );
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                fs::metadata(&path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        fs::remove_dir_all(directory).unwrap();
    }
}
