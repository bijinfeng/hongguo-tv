//! Command-line entry for local Provider plugin manifest authoring.

use hongguo_plugin_author::{
    AuthorError, ProbeOptions, check_manifest_file, probe_manifest_file, sign_manifest_file,
    write_signing_key,
};
use std::{
    env,
    ffi::{OsStr, OsString},
    path::PathBuf,
    process::ExitCode,
};

const USAGE: &str = "usage:
  hongguo-plugin-author keygen --private-key <file>
  hongguo-plugin-author sign <manifest.json> --private-key <file>
  hongguo-plugin-author check <manifest.json> --signature <file>
  hongguo-plugin-author check <manifest.json> --allow-unsigned
  hongguo-plugin-author probe <manifest.json> (--signature <file> | --allow-unsigned)
    [--query <text>] [--search-pages <1|2>] [--series-id <id>] [--video-id <id>]
    [--quality <label>]";

fn main() -> ExitCode {
    match run(env::args_os().skip(1).collect()) {
        Ok(true) => ExitCode::SUCCESS,
        Ok(false) => ExitCode::from(1),
        Err(error) => {
            eprintln!("{error}");
            if matches!(error, AuthorError::Usage(_)) {
                eprintln!("{USAGE}");
            }
            ExitCode::from(2)
        }
    }
}

fn run(args: Vec<OsString>) -> Result<bool, AuthorError> {
    match parse(args)? {
        Command::Keygen(private_key) => {
            let public = write_signing_key(&private_key)?;
            println!("{public}");
        }
        Command::Sign {
            manifest,
            private_key,
        } => {
            let signature = sign_manifest_file(&manifest, &private_key)?;
            println!("{signature}");
        }
        Command::Check {
            manifest,
            signature,
            allow_unsigned,
        } => {
            let checked = check_manifest_file(&manifest, signature.as_deref(), allow_unsigned)?;
            println!(
                "{}",
                serde_json::to_string_pretty(&checked)
                    .map_err(|_| AuthorError::Write("cannot render manifest summary"))?
            );
        }
        Command::Probe {
            manifest,
            signature,
            allow_unsigned,
            options,
        } => {
            let report =
                probe_manifest_file(&manifest, signature.as_deref(), allow_unsigned, &options)?;
            println!(
                "{}",
                serde_json::to_string_pretty(&report)
                    .map_err(|_| AuthorError::Write("cannot render probe summary"))?
            );
            return Ok(report.passed());
        }
    }
    Ok(true)
}

enum Command {
    Keygen(PathBuf),
    Sign {
        manifest: PathBuf,
        private_key: PathBuf,
    },
    Check {
        manifest: PathBuf,
        signature: Option<PathBuf>,
        allow_unsigned: bool,
    },
    Probe {
        manifest: PathBuf,
        signature: Option<PathBuf>,
        allow_unsigned: bool,
        options: ProbeOptions,
    },
}

fn parse(args: Vec<OsString>) -> Result<Command, AuthorError> {
    let command = args
        .first()
        .and_then(|value| value.to_str())
        .ok_or(AuthorError::Usage("missing command"))?;
    if command == "probe" {
        return parse_probe(&args);
    }
    match (command, args.as_slice()) {
        ("keygen", [_, flag, path]) if flag == OsStr::new("--private-key") => {
            Ok(Command::Keygen(PathBuf::from(path)))
        }
        ("sign", [_, manifest, flag, private_key])
            if flag == OsStr::new("--private-key")
                && !manifest.to_string_lossy().starts_with('-') =>
        {
            Ok(Command::Sign {
                manifest: PathBuf::from(manifest),
                private_key: PathBuf::from(private_key),
            })
        }
        ("check", [_, manifest, flag])
            if flag == OsStr::new("--allow-unsigned")
                && !manifest.to_string_lossy().starts_with('-') =>
        {
            Ok(Command::Check {
                manifest: PathBuf::from(manifest),
                signature: None,
                allow_unsigned: true,
            })
        }
        ("check", [_, manifest, flag, signature])
            if flag == OsStr::new("--signature")
                && !manifest.to_string_lossy().starts_with('-') =>
        {
            Ok(Command::Check {
                manifest: PathBuf::from(manifest),
                signature: Some(PathBuf::from(signature)),
                allow_unsigned: false,
            })
        }
        ("keygen", _) => Err(AuthorError::Usage("invalid keygen arguments")),
        ("sign", _) => Err(AuthorError::Usage("invalid sign arguments")),
        ("check", _) => Err(AuthorError::Usage("invalid check arguments")),
        _ => Err(AuthorError::Usage("unknown command")),
    }
}

fn parse_probe(args: &[OsString]) -> Result<Command, AuthorError> {
    let Some(manifest) = args.get(1) else {
        return Err(AuthorError::Usage("invalid probe arguments"));
    };
    if manifest.to_string_lossy().starts_with('-') {
        return Err(AuthorError::Usage("invalid probe arguments"));
    }
    let mut signature = None;
    let mut allow_unsigned = false;
    let mut options = ProbeOptions::default();
    let mut index = 2;
    while index < args.len() {
        let flag = args[index]
            .to_str()
            .ok_or(AuthorError::Usage("invalid probe flag"))?;
        if flag == "--allow-unsigned" {
            allow_unsigned = true;
            index += 1;
            continue;
        }
        index += 1;
        let Some(value) = args.get(index).and_then(|value| value.to_str()) else {
            return Err(AuthorError::Usage("probe flag requires a value"));
        };
        index += 1;
        match flag {
            "--signature" => signature = Some(PathBuf::from(value)),
            "--query" => options.query = Some(value.into()),
            "--search-pages" => {
                options.search_pages = value
                    .parse()
                    .map_err(|_| AuthorError::Usage("--search-pages must be 1 or 2"))?;
            }
            "--series-id" => options.series_id = Some(value.into()),
            "--video-id" => options.video_id = Some(value.into()),
            "--quality" => options.quality = Some(value.into()),
            _ => return Err(AuthorError::Usage("unknown probe flag")),
        }
    }
    if allow_unsigned == signature.is_some() {
        return Err(AuthorError::Usage(
            "probe requires exactly one signature mode",
        ));
    }
    if options.query.is_none() && options.series_id.is_none() {
        return Err(AuthorError::Usage(
            "probe requires --query, --series-id or --series-id with --video-id",
        ));
    }
    Ok(Command::Probe {
        manifest: PathBuf::from(manifest),
        signature,
        allow_unsigned,
        options,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(values: &[&str]) -> Vec<OsString> {
        values.iter().map(OsString::from).collect()
    }

    #[test]
    fn parses_each_documented_command() {
        assert!(matches!(
            parse(args(&["keygen", "--private-key", "plugin.key"])).unwrap(),
            Command::Keygen(_)
        ));
        assert!(matches!(
            parse(args(&[
                "sign",
                "manifest.json",
                "--private-key",
                "plugin.key"
            ]))
            .unwrap(),
            Command::Sign { .. }
        ));
        assert!(matches!(
            parse(args(&["check", "manifest.json", "--allow-unsigned"])).unwrap(),
            Command::Check {
                allow_unsigned: true,
                ..
            }
        ));
        assert!(matches!(
            parse(args(&[
                "check",
                "manifest.json",
                "--signature",
                "manifest.sig"
            ]))
            .unwrap(),
            Command::Check {
                allow_unsigned: false,
                ..
            }
        ));
        let Command::Probe {
            allow_unsigned,
            options,
            ..
        } = parse(args(&[
            "probe",
            "manifest.json",
            "--allow-unsigned",
            "--query",
            "example",
            "--search-pages",
            "2",
            "--series-id",
            "s-1",
            "--video-id",
            "v-1",
        ]))
        .unwrap()
        else {
            panic!("probe command was not parsed");
        };
        assert!(allow_unsigned);
        assert_eq!(options.search_pages, 2);
        assert!(matches!(
            parse(args(&[
                "probe",
                "manifest.json",
                "--signature",
                "manifest.sig",
                "--query",
                "example"
            ]))
            .unwrap(),
            Command::Probe {
                allow_unsigned: false,
                ..
            }
        ));
    }

    #[test]
    fn rejects_ambiguous_or_incomplete_commands() {
        assert!(parse(Vec::new()).is_err());
        assert!(
            parse(args(&[
                "check",
                "manifest.json",
                "--allow-unsigned",
                "extra"
            ]))
            .is_err()
        );
        assert!(parse(args(&["sign", "--help"])).is_err());
        assert!(parse(args(&["probe", "manifest.json"])).is_err());
        assert!(
            parse(args(&[
                "probe",
                "manifest.json",
                "--signature",
                "manifest.sig",
                "--allow-unsigned",
                "--query",
                "example"
            ]))
            .is_err()
        );
    }
}
