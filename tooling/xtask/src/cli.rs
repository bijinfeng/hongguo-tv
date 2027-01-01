use std::path::PathBuf;

use clap::{Args, Parser, Subcommand, ValueEnum};

#[derive(Debug, Parser)]
#[command(
    name = "xtask",
    version,
    about = "Repository engineering commands for Hongguo"
)]
pub struct Cli {
    /// Balance memory use and throughput for parallel tasks.
    #[arg(long, global = true, value_enum, default_value = "balanced")]
    pub profile: PerformanceProfile,
    /// Override the maximum number of concurrently scheduled tasks.
    #[arg(long, global = true)]
    pub jobs: Option<usize>,
    #[command(subcommand)]
    pub command: Command,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum PerformanceProfile {
    LowMemory,
    Balanced,
    Throughput,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum Target {
    Harness,
    Desktop,
    Tv,
    Mobile,
}

impl Target {
    pub const ALL: [Self; 4] = [Self::Harness, Self::Desktop, Self::Tv, Self::Mobile];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Harness => "harness",
            Self::Desktop => "desktop",
            Self::Tv => "tv",
            Self::Mobile => "mobile",
        }
    }

    pub fn is_product(self) -> bool {
        matches!(self, Self::Desktop | Self::Tv | Self::Mobile)
    }

    pub fn native_target(self) -> &'static str {
        match self {
            Self::Harness => "web",
            Self::Tv | Self::Mobile => "android",
            Self::Desktop => match std::env::consts::OS {
                "macos" => "macos",
                "windows" => "windows",
                "linux" => "linux",
                other => panic!("unsupported desktop platform: {other}"),
            },
        }
    }
}

#[derive(Clone, Debug, Default, Args)]
pub struct TargetArgs {
    #[arg(long, value_enum)]
    pub target: Option<Target>,
}

impl TargetArgs {
    pub fn selected(&self) -> Vec<Target> {
        self.target
            .map_or_else(|| Target::ALL.to_vec(), |target| vec![target])
    }
}

#[derive(Debug, Subcommand)]
pub enum Command {
    /// Check tools and prepare the selected app targets.
    Setup(TargetArgs),
    /// Report missing or mismatched tools.
    Doctor(DoctorArgs),
    /// Manage pinned engineering tools.
    Tools(ToolsArgs),
    /// Write runtime configuration without running checks.
    Prepare(TargetArgs),
    /// Format Rust, TypeScript, JSON, TOML and Markdown.
    Fmt(FormatArgs),
    /// Run static analysis and package boundary checks.
    Lint,
    /// Type-check Rust and selected NSH apps.
    Check(TargetArgs),
    /// Build Rust and selected NSH apps.
    Build(TargetArgs),
    /// Run workspace Rust suites and/or target TSX suites.
    Test(TestArgs),
    /// Generate coverage and JUnit reports.
    Coverage(CoverageArgs),
    /// Run the repository quality gate.
    Verify(VerifyArgs),
    /// Run the Rust supply-chain policy.
    Security,
    /// Regenerate or verify the OpenAPI and TypeScript contract files.
    Codegen(CodegenArgs),
    /// Validate dependency lockfiles.
    Deps(DepsArgs),
    /// Sync or check the app locale catalogs and untranslated Chinese copy.
    I18n(I18nArgs),
    /// Compute CI scope or evaluate the required gate.
    Ci(CiArgs),
    /// Install, verify or run Git hooks.
    Hooks(HooksArgs),
    /// Run a product host in development mode.
    Dev(DevArgs),
    /// Run the loopback Rust core API.
    Api(ApiArgs),
    /// Run Web UI previews, tests or screenshot sweeps.
    Ui(UiArgs),
    /// Package a desktop or TV release.
    Package(PackageArgs),
    /// Build and verify release metadata, archives and update manifests.
    Release(ReleaseArgs),
    /// Run an Android TV host suite.
    Tv(PassthroughSuite),
    /// Run a desktop or Web host suite.
    Host(PassthroughSuite),
    /// Check workflow invariants.
    Workflows(WorkflowsArgs),
    /// Run a bounded fuzz smoke test.
    Fuzz,
}

#[derive(Debug, Args)]
pub struct DoctorArgs {
    #[arg(long, value_enum)]
    pub target: Option<Target>,
    /// Also check pinned auxiliary tools and all target toolchains.
    #[arg(long)]
    pub all: bool,
    /// Emit the report as JSON.
    #[arg(long)]
    pub json: bool,
}

#[derive(Debug, Args)]
pub struct ToolsArgs {
    #[command(subcommand)]
    pub command: ToolsCommand,
}

#[derive(Debug, Subcommand)]
pub enum ToolsCommand {
    /// Install missing pinned tools into the user tool directory.
    Install(InstallToolsArgs),
    /// Print the pinned version of one tool.
    Version { tool: String },
    /// Print the installed executable path of one tool.
    Path { tool: String },
}

#[derive(Debug, Args)]
pub struct InstallToolsArgs {
    /// Install only one named tool.
    #[arg(long)]
    pub tool: Option<String>,
    /// Print the planned actions without downloading.
    #[arg(long)]
    pub dry_run: bool,
}

#[derive(Debug, Args)]
pub struct FormatArgs {
    /// Check without rewriting files.
    #[arg(long)]
    pub check: bool,
}

#[derive(Debug, Args)]
pub struct TestArgs {
    /// Run only the Rust workspace suites.
    #[arg(long)]
    pub rust: bool,
    #[arg(long, value_enum)]
    pub target: Option<Target>,
    /// Write a JUnit report for a single selected app.
    #[arg(long)]
    pub junit: Option<PathBuf>,
    /// Collect TSX coverage for the selected apps.
    #[arg(long)]
    pub coverage: bool,
    #[arg(long)]
    pub filter: Option<String>,
    #[arg(long)]
    pub jobs: Option<usize>,
    #[arg(long)]
    pub release: bool,
}

#[derive(Debug, Args)]
pub struct CoverageArgs {
    #[arg(value_enum)]
    pub suite: CoverageSuite,
    #[arg(long, value_enum)]
    pub target: Option<Target>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum CoverageSuite {
    Ui,
    Rust,
}

#[derive(Debug, Args)]
pub struct VerifyArgs {
    #[arg(long)]
    pub quick: bool,
    /// Include the isolated site and status Web Node checks.
    #[arg(long)]
    pub all: bool,
    /// Print the selected verification stages without running them.
    #[arg(long)]
    pub plan: bool,
    #[arg(long, value_enum)]
    pub target: Option<Target>,
}

#[derive(Debug, Args)]
pub struct CodegenArgs {
    #[arg(long)]
    pub check: bool,
}

#[derive(Debug, Args)]
pub struct DepsArgs {
    #[command(subcommand)]
    pub command: DepsCommand,
}

#[derive(Debug, Subcommand)]
pub enum DepsCommand {
    /// Validate NSH and Cargo lockfiles.
    Check,
}

#[derive(Debug, Args)]
pub struct I18nArgs {
    #[command(subcommand)]
    pub command: I18nCommand,
}

#[derive(Debug, Subcommand)]
pub enum I18nCommand {
    /// Copy the canonical catalogs in packages/app/locales to every app.
    Sync,
    /// Verify catalog parity, app copies and untranslated Chinese copy.
    Check,
}

#[derive(Debug, Args)]
pub struct CiArgs {
    #[command(subcommand)]
    pub command: CiCommand,
}

#[derive(Debug, Subcommand)]
pub enum CiCommand {
    /// Print GitHub Actions outputs and the selected job matrix.
    Jobs(CiJobsArgs),
    /// Evaluate the required job against the computed scope.
    Gate,
}

#[derive(Debug, Args)]
pub struct CiJobsArgs {
    #[arg(long)]
    pub base: Option<String>,
    #[arg(long, default_value = "HEAD")]
    pub head: String,
}

#[derive(Debug, Args)]
pub struct HooksArgs {
    #[command(subcommand)]
    pub command: HooksCommand,
}

#[derive(Debug, Subcommand)]
pub enum HooksCommand {
    /// Install repository hooks into .git/hooks.
    Install,
    /// Verify installed hooks match the expected content.
    Check,
    /// Execute one installed hook.
    Run {
        hook: String,
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        args: Vec<String>,
    },
}

#[derive(Debug, Args)]
pub struct DevArgs {
    #[arg(long, value_enum, default_value = "desktop")]
    pub target: Target,
    #[arg(long)]
    pub entry: Option<String>,
}

#[derive(Debug, Args)]
pub struct ApiArgs {
    #[arg(long)]
    pub data_dir: Option<PathBuf>,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum UiTarget {
    Desktop,
    Tv,
    /// Run the shared Desktop and TV suite in one invocation.
    DesktopTv,
    Mobile,
    All,
}

#[derive(Debug, Args)]
pub struct UiArgs {
    #[command(subcommand)]
    pub command: UiCommand,
}

#[derive(Debug, Subcommand)]
pub enum UiCommand {
    /// Open the Web UI against the real Rust API.
    Preview(UiRunArgs),
    /// Run Desktop/TV headless and Mobile Web suites against the real Rust API.
    Test(UiTestArgs),
    /// Capture explicit Web screenshots against the real Rust API.
    Capture(UiCaptureArgs),
}

#[derive(Debug, Args)]
pub struct UiRunArgs {
    #[arg(long, value_enum)]
    pub target: Option<UiTarget>,
    #[arg(long)]
    pub browser: Option<PathBuf>,
    #[arg(long)]
    pub port: Option<u16>,
}

#[derive(Debug, Args)]
pub struct UiTestArgs {
    #[arg(long, value_enum)]
    pub target: Option<UiTarget>,
    #[arg(long)]
    pub filter: Option<String>,
    #[arg(long = "suite")]
    pub suites: Vec<String>,
    #[arg(long)]
    pub jobs: Option<usize>,
}

#[derive(Debug, Args)]
pub struct UiCaptureArgs {
    #[arg(long, value_enum)]
    pub target: Option<UiTarget>,
    #[arg(long)]
    pub browser: Option<PathBuf>,
    #[arg(long)]
    pub filter: Option<String>,
}

#[derive(Debug, Args)]
pub struct PackageArgs {
    #[arg(long, value_enum)]
    pub target: Target,
    #[arg(long)]
    pub runtime_mode: Option<String>,
    #[arg(long)]
    pub core_origin: Option<String>,
    #[arg(long)]
    pub out: Option<PathBuf>,
    #[arg(long)]
    pub dry_run: bool,
    #[arg(long)]
    pub preview: bool,
}

#[derive(Debug, Args)]
pub struct ReleaseArgs {
    #[command(subcommand)]
    pub command: ReleaseCommand,
}

#[derive(Debug, Subcommand)]
pub enum ReleaseCommand {
    /// Verify product-version.json matches every app manifest.
    Check,
    /// Synchronize every app manifest to product-version.json.
    Sync,
    /// Print one field of the product version for release scripts.
    Version(ReleaseVersionArgs),
    /// Emit release artifact metadata.
    Metadata(ArtifactMetadataArgs),
    /// Build a deterministic release record from artifact descriptors.
    Record(RecordArgs),
    /// Write a release candidate descriptor for record generation.
    Candidate(CandidateArgs),
    /// Verify a release record and optionally the downloaded files.
    VerifyRecord(VerifyRecordArgs),
    /// Validate a generated release-notes file.
    Notes(NotesArgs),
    /// Build the desktop release record and official NSH update manifest.
    Desktop(DesktopReleaseArgs),
    /// Build the signed TV update manifest.
    Tv(TvReleaseArgs),
    /// Build the signed mobile update manifest.
    Mobile(TvReleaseArgs),
    /// Verify desktop, TV and mobile update assets.
    Verify(VerifyUpdateArgs),
    /// Verify one desktop release archive.
    VerifyArchive(VerifyArchiveArgs),
    /// Recompile an NSH-generated Windows installer with the localized language fragment.
    StageInstaller(StageInstallerArgs),
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, ValueEnum)]
pub enum ReleaseVersionField {
    Version,
    Build,
    Json,
}

#[derive(Debug, Args)]
pub struct ReleaseVersionArgs {
    #[arg(long, value_enum, default_value = "version")]
    pub field: ReleaseVersionField,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct VerifyArchiveArgs {
    #[arg(long)]
    pub archive: PathBuf,
    #[arg(long)]
    pub platform: String,
    #[arg(long)]
    pub policy: Option<PathBuf>,
    /// Verify a Windows desktop preview archive built with `package --preview`.
    #[arg(long)]
    pub preview: bool,
}

#[derive(Debug, Args)]
pub struct StageInstallerArgs {
    #[arg(long)]
    pub out: PathBuf,
    #[arg(long)]
    pub destination: PathBuf,
    #[arg(long)]
    pub entry: Option<PathBuf>,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
    #[arg(long)]
    pub compiler: Option<PathBuf>,
    /// Stage the preview installer built with `package --preview`.
    #[arg(long)]
    pub preview: bool,
}

#[derive(Debug, Args)]
pub struct ArtifactMetadataArgs {
    #[arg(long)]
    pub artifact: PathBuf,
    #[arg(long)]
    pub target: String,
    #[arg(long)]
    pub source_sha: Option<String>,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
    #[arg(long)]
    pub out: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct RecordArgs {
    #[arg(long)]
    pub input: PathBuf,
    #[arg(long)]
    pub repository: Option<String>,
    #[arg(long)]
    pub source_sha: Option<String>,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
    #[arg(long)]
    pub out: Option<PathBuf>,
    #[arg(long)]
    pub checksums: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct CandidateArgs {
    #[arg(long, default_value = "stable")]
    pub channel: String,
    #[arg(long)]
    pub url: String,
    #[arg(long)]
    pub signing_identity: Option<String>,
    /// One `target=kind=path` descriptor per artifact.
    #[arg(long = "artifact", required = true)]
    pub artifacts: Vec<String>,
    #[arg(long)]
    pub out: PathBuf,
}

#[derive(Debug, Args)]
pub struct VerifyRecordArgs {
    #[arg(long)]
    pub record: PathBuf,
    #[arg(long)]
    pub artifact_dir: Option<PathBuf>,
    #[arg(long)]
    pub repository: Option<String>,
    #[arg(long)]
    pub source_sha: Option<String>,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct NotesArgs {
    #[arg(long)]
    pub file: PathBuf,
}

#[derive(Debug, Args)]
pub struct DesktopReleaseArgs {
    #[arg(long)]
    pub dir: PathBuf,
    /// Desktop release archives from earlier versions; repeat for multiple directories.
    #[arg(long = "previous-dir")]
    pub previous_dir: Vec<PathBuf>,
    #[arg(long)]
    pub repository: String,
    #[arg(long)]
    pub source_sha: String,
    #[arg(long)]
    pub key: PathBuf,
    #[arg(long)]
    pub notes: PathBuf,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct TvReleaseArgs {
    #[arg(long)]
    pub dir: PathBuf,
    #[arg(long)]
    pub repository: String,
    #[arg(long)]
    pub source_sha: String,
    #[arg(long)]
    pub badging: PathBuf,
    #[arg(long)]
    pub certificates: PathBuf,
    #[arg(long)]
    pub key: PathBuf,
    #[arg(long)]
    pub notes: PathBuf,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct VerifyUpdateArgs {
    #[arg(long)]
    pub desktop_dir: Option<PathBuf>,
    #[arg(long)]
    pub tv_dir: Option<PathBuf>,
    #[arg(long)]
    pub mobile_dir: Option<PathBuf>,
    #[arg(long)]
    pub repository: String,
    #[arg(long)]
    pub source_sha: String,
    #[arg(long)]
    pub notes: PathBuf,
    #[arg(long)]
    pub version_file: Option<PathBuf>,
}

#[derive(Debug, Args)]
pub struct PassthroughSuite {
    pub suite: String,
    #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
    pub args: Vec<String>,
}

#[derive(Debug, Args)]
pub struct WorkflowsArgs {
    #[arg(long)]
    pub check: bool,
}
