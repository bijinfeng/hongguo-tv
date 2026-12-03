//! Export official resolved defaults for NSH's scalar-only TSX theme reader.
use nsh_core::Color;
use nsh_longbridge::theme::{
    DeclDefault, Token, default_theme_json, kind, registry, resolve_color_in, resolve_number_in,
};
use serde_json::{Map, Value, json};

fn export_theme() -> Value {
    let app = nsh_base::Theme::default().into_tokens();
    let mut numeric = Map::new();
    let mut light = Map::new();
    let mut dark = Map::new();
    for declaration in registry() {
        let name = declaration.name;
        let (pointer, touch) = match declaration.default {
            DeclDefault::Color(default) => {
                let color = resolve_color_in(&app, &[], true, Token::new(name, default));
                light.insert(
                    name.into(),
                    json!(format!("#{:08x}", Color::from(color.light).0)),
                );
                dark.insert(
                    name.into(),
                    json!(format!("#{:08x}", Color::from(color.dark).0)),
                );
                continue;
            }
            DeclDefault::Length(default) => {
                let token = Token::<kind::Length>::new(name, default);
                (
                    resolve_number_in(&app, &[], true, token),
                    resolve_number_in(&app, &[], false, token),
                )
            }
            DeclDefault::Number(default) => {
                let token = Token::<kind::Number>::new(name, default);
                (
                    resolve_number_in(&app, &[], true, token),
                    resolve_number_in(&app, &[], false, token),
                )
            }
        };
        numeric.insert(name.into(), json!(pointer));
        if pointer != touch {
            numeric.insert(format!("{name}-touch"), json!(touch));
        }
    }
    json!({
        "source": default_theme_json(),
        "theme": {"cssVars": {"theme": Value::Object(numeric), "light": Value::Object(light), "dark": Value::Object(dark)}}
    })
}

fn main() {
    println!("{}", export_theme());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exported_defaults_survive_nsh_theme_parsing_in_both_input_models() {
        let exported = export_theme();
        let parsed = nsh_base::Theme::from_json(&exported["theme"].to_string())
            .expect("scalar theme must be readable by NSH")
            .into_tokens();
        let base = nsh_base::Theme::default().into_tokens();
        for pointer in [true, false] {
            for declaration in registry() {
                let name = declaration.name;
                match declaration.default {
                    DeclDefault::Color(default) => {
                        let token = Token::new(name, default);
                        let expected = resolve_color_in(&base, &[], pointer, token);
                        let actual = resolve_color_in(&parsed, &[], pointer, token);
                        assert_eq!(
                            Color::from(actual.light),
                            Color::from(expected.light),
                            "{name}: light"
                        );
                        assert_eq!(
                            Color::from(actual.dark),
                            Color::from(expected.dark),
                            "{name}: dark"
                        );
                    }
                    DeclDefault::Length(default) => {
                        let token = Token::<kind::Length>::new(name, default);
                        // The official resolver gives <name>-touch priority; this seed's
                        // companion is also an explicit seed in the exported file.
                        let expected = if !pointer && name == "control-height" {
                            resolve_number_in(
                                &base,
                                &[],
                                pointer,
                                nsh_longbridge::theme::seeds::CONTROL_HEIGHT_TOUCH,
                            )
                        } else {
                            resolve_number_in(&base, &[], pointer, token)
                        };
                        assert_eq!(
                            resolve_number_in(&parsed, &[], pointer, token),
                            expected,
                            "{name}"
                        );
                    }
                    DeclDefault::Number(default) => {
                        let token = Token::<kind::Number>::new(name, default);
                        assert_eq!(
                            resolve_number_in(&parsed, &[], pointer, token),
                            resolve_number_in(&base, &[], pointer, token),
                            "{name}"
                        );
                    }
                }
            }
        }
    }
}
