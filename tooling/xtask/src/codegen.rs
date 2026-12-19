use std::fs;
use std::path::Path;

use anyhow::{Context, Result, anyhow, bail};
use serde_json::{Map, Value};

use crate::cli::CodegenArgs;
use crate::process::{capture, executable, root, rust_environment};

const OPENAPI_TARGET: &str = "contracts/openapi.json";
const GENERATED_TARGET: &str = "packages/contracts/src/generated.ts";
const HTTP_METHODS: [&str; 8] = [
    "get", "put", "post", "delete", "options", "head", "patch", "trace",
];

fn identifier(name: &str) -> String {
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return "\"\"".to_string();
    };
    let valid = (first == '_' || first == '$' || first.is_ascii_alphabetic())
        && chars.all(|character| {
            character == '_' || character == '$' || character.is_ascii_alphanumeric()
        });
    if valid {
        name.to_string()
    } else {
        serde_json::to_string(name).expect("JSON string serialization")
    }
}

fn string_literal(value: &str) -> String {
    serde_json::to_string(value).expect("JSON string serialization")
}

fn indent(level: usize) -> String {
    "    ".repeat(level)
}

fn ref_name(reference: &str) -> Result<String> {
    let Some(name) = reference.strip_prefix("#/components/schemas/") else {
        bail!("unsupported OpenAPI reference: {reference}");
    };
    if name.is_empty() || name.contains('/') {
        bail!("unsupported OpenAPI schema reference: {reference}");
    }
    Ok(name.replace("~1", "/").replace("~0", "~"))
}

fn union(types: Vec<String>) -> String {
    let mut unique = Vec::new();
    for value in types {
        if !unique.contains(&value) {
            unique.push(value);
        }
    }
    unique.join(" | ")
}

fn needs_parentheses(value: &str) -> bool {
    value.contains(" | ") && !(value.starts_with('(') && value.ends_with(')'))
}

fn schema_type(schema: &Value, level: usize) -> Result<String> {
    let Some(object) = schema.as_object() else {
        return Ok("unknown".to_string());
    };
    if let Some(reference) = object.get("$ref").and_then(Value::as_str) {
        return Ok(format!(
            "components[\"schemas\"][{}]",
            string_literal(&ref_name(reference)?)
        ));
    }
    if let Some(values) = object.get("oneOf").and_then(Value::as_array) {
        let mut types = Vec::new();
        for value in values {
            types.push(schema_type(value, level)?);
        }
        if types.is_empty() {
            return Ok("never".to_string());
        }
        return Ok(union(types));
    }
    if let Some(values) = object.get("allOf").and_then(Value::as_array) {
        let mut types = Vec::new();
        for value in values {
            types.push(schema_type(value, level)?);
        }
        if types.is_empty() {
            return Ok("unknown".to_string());
        }
        return Ok(types.join(" & "));
    }
    if let Some(values) = object.get("anyOf").and_then(Value::as_array) {
        let mut types = Vec::new();
        for value in values {
            types.push(schema_type(value, level)?);
        }
        if types.is_empty() {
            return Ok("never".to_string());
        }
        return Ok(union(types));
    }
    if let Some(enumeration) = object.get("enum").and_then(Value::as_array) {
        let values = enumeration
            .iter()
            .map(|value| match value {
                Value::String(text) => string_literal(text),
                Value::Null => "null".to_string(),
                Value::Bool(value) => value.to_string(),
                Value::Number(value) => value.to_string(),
                other => serde_json::to_string(other).expect("enum value serialization"),
            })
            .collect::<Vec<_>>();
        if !values.is_empty() {
            return Ok(values.join(" | "));
        }
    }
    if let Some(type_value) = object.get("type") {
        if let Some(types) = type_value.as_array() {
            let mut rendered = Vec::new();
            for value in types {
                let Some(name) = value.as_str() else {
                    continue;
                };
                rendered.push(schema_type(
                    &Value::Object(Map::from_iter([(
                        "type".to_string(),
                        Value::String(name.to_string()),
                    )])),
                    level,
                )?);
            }
            if !rendered.is_empty() {
                return Ok(union(rendered));
            }
        }
        if let Some(name) = type_value.as_str() {
            return match name {
                "string" => Ok("string".to_string()),
                "number" | "integer" => Ok("number".to_string()),
                "boolean" => Ok("boolean".to_string()),
                "null" => Ok("null".to_string()),
                "array" => {
                    let item = object
                        .get("items")
                        .map(|value| schema_type(value, level))
                        .transpose()?
                        .unwrap_or_else(|| "unknown".to_string());
                    if needs_parentheses(&item) {
                        Ok(format!("({item})[]"))
                    } else {
                        Ok(format!("{item}[]"))
                    }
                }
                "object" => object_type(object, level),
                other => bail!("unsupported OpenAPI schema type: {other}"),
            };
        }
    }
    if object.contains_key("properties") || object.contains_key("additionalProperties") {
        return object_type(object, level);
    }
    if object.is_empty() {
        return Ok("Record<string, unknown>".to_string());
    }
    Ok("unknown".to_string())
}

fn object_type(object: &Map<String, Value>, level: usize) -> Result<String> {
    let properties = object.get("properties").and_then(Value::as_object);
    let additional = object.get("additionalProperties");
    let allow_additional = match additional {
        Some(Value::Bool(value)) => *value,
        Some(Value::Object(_)) => true,
        _ => false,
    };
    let Some(properties) = properties else {
        if allow_additional {
            return Ok("Record<string, unknown>".to_string());
        }
        return Ok("Record<string, never>".to_string());
    };
    if properties.is_empty() && !allow_additional {
        return Ok("Record<string, never>".to_string());
    }
    let required = object
        .get("required")
        .and_then(Value::as_array)
        .map(|values| values.iter().filter_map(Value::as_str).collect::<Vec<_>>())
        .unwrap_or_default();
    let mut output = String::from("{\n");
    for (name, value) in properties {
        if let Some(description) = value
            .get("description")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
        {
            for line in description.lines() {
                output.push_str(&indent(level + 1));
                output.push_str("/** ");
                output.push_str(&line.replace("*/", "* /"));
                output.push_str(" */\n");
            }
        }
        output.push_str(&indent(level + 1));
        output.push_str(&identifier(name));
        if !required.contains(&name.as_str()) {
            output.push('?');
        }
        output.push_str(": ");
        output.push_str(&schema_type(value, level + 1)?);
        output.push_str(";\n");
    }
    if allow_additional {
        output.push_str(&indent(level + 1));
        output.push_str("[key: string]: unknown;\n");
    }
    output.push_str(&indent(level));
    output.push('}');
    Ok(output)
}

fn parameter_type(parameter: &Value, level: usize) -> Result<String> {
    parameter
        .get("schema")
        .map(|schema| schema_type(schema, level))
        .transpose()
        .map(|value| value.unwrap_or_else(|| "unknown".to_string()))
}

fn parameters_object(parameters: &[&Value], level: usize) -> Result<String> {
    if parameters.is_empty() {
        return Ok("never".to_string());
    }
    let required = parameters
        .iter()
        .any(|parameter| parameter.get("required").and_then(Value::as_bool) == Some(true));
    let mut output = String::from("{\n");
    for parameter in parameters {
        let name = parameter
            .get("name")
            .and_then(Value::as_str)
            .ok_or_else(|| anyhow!("OpenAPI parameter has no name"))?;
        if let Some(description) = parameter
            .get("description")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
        {
            for line in description.lines() {
                output.push_str(&indent(level + 1));
                output.push_str("/** ");
                output.push_str(&line.replace("*/", "* /"));
                output.push_str(" */\n");
            }
        }
        output.push_str(&indent(level + 1));
        output.push_str(&identifier(name));
        if parameter.get("required").and_then(Value::as_bool) != Some(true) {
            output.push('?');
        }
        output.push_str(": ");
        output.push_str(&parameter_type(parameter, level + 1)?);
        output.push_str(";\n");
    }
    output.push_str(&indent(level));
    output.push('}');
    let _ = required;
    Ok(output)
}

fn parameter_groups(parameters: &[Value], level: usize) -> Result<String> {
    let mut output = String::from("{\n");
    for location in ["query", "header", "path", "cookie"] {
        let values = parameters
            .iter()
            .filter(|parameter| parameter.get("in").and_then(Value::as_str) == Some(location))
            .collect::<Vec<_>>();
        output.push_str(&indent(level + 1));
        output.push_str(location);
        if values.is_empty() {
            output.push_str("?: never;\n");
            continue;
        }
        let all_required = values
            .iter()
            .all(|parameter| parameter.get("required").and_then(Value::as_bool) == Some(true));
        if !all_required {
            output.push('?');
        }
        output.push_str(": ");
        output.push_str(&parameters_object(&values, level + 1)?);
        output.push_str(";\n");
    }
    output.push_str(&indent(level));
    output.push('}');
    Ok(output)
}

fn operation_id(method: &str, path: &str, operation: &Value) -> String {
    if let Some(id) = operation.get("operationId").and_then(Value::as_str) {
        return id.to_string();
    }
    let sanitized = path
        .trim_matches('/')
        .replace(['/', '{', '}'], "_")
        .replace('-', "_");
    format!("{method}_{sanitized}")
}

fn operation_object(
    method: &str,
    path: &str,
    operation: &Value,
    path_parameters: &[Value],
    level: usize,
) -> Result<String> {
    let mut parameters = path_parameters.to_vec();
    if let Some(values) = operation.get("parameters").and_then(Value::as_array) {
        parameters.extend(values.iter().cloned());
    }
    let mut output = String::from("{\n");
    output.push_str(&indent(level + 1));
    output.push_str("parameters: ");
    output.push_str(&parameter_groups(&parameters, level + 1)?);
    output.push_str(";\n");
    match operation.get("requestBody") {
        Some(body) => {
            let required = body.get("required").and_then(Value::as_bool) == Some(true);
            output.push_str(&indent(level + 1));
            output.push_str("requestBody");
            if !required {
                output.push('?');
            }
            output.push_str(": ");
            if let Some(content) = body.get("content") {
                output.push_str("{\n");
                output.push_str(&indent(level + 2));
                output.push_str("content: {\n");
                let Some(mapping) = content.as_object() else {
                    bail!("requestBody content must be an object");
                };
                for (media, value) in mapping {
                    let schema = value
                        .get("schema")
                        .ok_or_else(|| anyhow!("requestBody media {media} has no schema"))?;
                    output.push_str(&indent(level + 3));
                    output.push_str(&string_literal(media));
                    output.push_str(": ");
                    output.push_str(&schema_type(schema, level + 3)?);
                    output.push_str(";\n");
                }
                output.push_str(&indent(level + 2));
                output.push_str("};\n");
                output.push_str(&indent(level + 1));
                output.push('}');
            } else {
                output.push_str("never");
            }
            output.push_str(";\n");
        }
        None => {
            output.push_str(&indent(level + 1));
            output.push_str("requestBody?: never;\n");
        }
    }
    output.push_str(&indent(level + 1));
    output.push_str("responses: {\n");
    let responses = operation
        .get("responses")
        .and_then(Value::as_object)
        .ok_or_else(|| anyhow!("OpenAPI operation {method} {path} has no responses"))?;
    for (status, response) in responses {
        output.push_str(&indent(level + 2));
        output.push_str(&identifier(status));
        output.push_str(": {\n");
        output.push_str(&indent(level + 3));
        output.push_str("headers: {\n");
        output.push_str(&indent(level + 4));
        output.push_str("[name: string]: unknown;\n");
        output.push_str(&indent(level + 3));
        output.push_str("};\n");
        output.push_str(&indent(level + 3));
        output.push_str("content");
        match response.get("content") {
            Some(content) if content.as_object().is_some_and(|value| !value.is_empty()) => {
                output.push_str(": {\n");
                let Some(mapping) = content.as_object() else {
                    unreachable!();
                };
                for (media, value) in mapping {
                    output.push_str(&indent(level + 4));
                    output.push_str(&string_literal(media));
                    output.push_str(": ");
                    if let Some(schema) = value.get("schema") {
                        output.push_str(&schema_type(schema, level + 4)?);
                    } else {
                        output.push_str("unknown");
                    }
                    output.push_str(";\n");
                }
                output.push_str(&indent(level + 3));
                output.push_str("};\n");
            }
            _ => output.push_str("?: never;\n"),
        }
        output.push_str(&indent(level + 2));
        output.push_str("};\n");
    }
    output.push_str(&indent(level + 1));
    output.push_str("};\n");
    output.push_str(&indent(level));
    output.push('}');
    Ok(output)
}

fn generate_typescript(openapi: &Value) -> Result<String> {
    let paths = openapi
        .get("paths")
        .and_then(Value::as_object)
        .ok_or_else(|| anyhow!("OpenAPI document has no paths"))?;
    let schemas = openapi
        .pointer("/components/schemas")
        .and_then(Value::as_object)
        .ok_or_else(|| anyhow!("OpenAPI document has no component schemas"))?;

    let mut output = String::from(
        "/**\n * This file was auto-generated by cargo xtask codegen.\n * Do not make direct changes to the file.\n */\n\n",
    );
    output.push_str("export interface paths {\n");
    for (path, item) in paths {
        let Some(item) = item.as_object() else {
            bail!("OpenAPI path {path} must be an object");
        };
        let path_parameters = item
            .get("parameters")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        output.push_str(&indent(1));
        output.push_str(&string_literal(path));
        output.push_str(": {\n");
        output.push_str(&indent(2));
        output.push_str("parameters: ");
        output.push_str(&parameter_groups(&path_parameters, 2)?);
        output.push_str(";\n");
        for method in HTTP_METHODS {
            output.push_str(&indent(2));
            output.push_str(method);
            match item.get(method).and_then(Value::as_object) {
                Some(operation) => {
                    output.push_str(": operations[");
                    output.push_str(&string_literal(&operation_id(
                        method,
                        path,
                        &Value::Object(operation.clone()),
                    )));
                    output.push_str("];\n");
                }
                None => output.push_str("?: never;\n"),
            }
        }
        output.push_str(&indent(1));
        output.push_str("};\n");
    }
    output.push_str("}\n\nexport type webhooks = Record<string, never>;\n\n");

    output.push_str("export interface components {\n");
    output.push_str("    schemas: {\n");
    for (name, schema) in schemas {
        if let Some(description) = schema
            .get("description")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
        {
            for line in description.lines() {
                output.push_str(&indent(2));
                output.push_str("/** ");
                output.push_str(&line.replace("*/", "* /"));
                output.push_str(" */\n");
            }
        }
        output.push_str(&indent(2));
        output.push_str(&identifier(name));
        output.push_str(": ");
        output.push_str(&schema_type(schema, 2)?);
        output.push_str(";\n");
    }
    output.push_str("    };\n}\n\nexport type $defs = Record<string, never>;\n\n");

    output.push_str("export interface operations {\n");
    let mut operations = Vec::new();
    for (path, item) in paths {
        let Some(item) = item.as_object() else {
            continue;
        };
        let path_parameters = item
            .get("parameters")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        for method in HTTP_METHODS {
            let Some(operation) = item.get(method).and_then(Value::as_object) else {
                continue;
            };
            let value = Value::Object(operation.clone());
            operations.push((
                operation_id(method, path, &value),
                method.to_string(),
                path.clone(),
                value,
                path_parameters.clone(),
            ));
        }
    }
    operations.sort_by(|left, right| left.0.cmp(&right.0));
    for (id, method, path, operation, path_parameters) in operations {
        output.push_str(&indent(1));
        output.push_str(&identifier(&id));
        output.push_str(": ");
        output.push_str(&operation_object(
            &method,
            &path,
            &operation,
            &path_parameters,
            1,
        )?);
        output.push_str(";\n");
    }
    output.push_str("}\n");
    Ok(output)
}

fn generate_openapi() -> Result<String> {
    let cargo = executable("cargo");
    let output = capture(
        &cargo,
        &[
            "run",
            "--locked",
            "--quiet",
            "-p",
            "hongguo-http-api",
            "--example",
            "openapi",
        ],
        root(),
        &rust_environment()?,
    )
    .context("cannot run the OpenAPI example")?;
    if !output.status.success() {
        bail!(
            "OpenAPI example failed ({}): {}",
            output.status,
            String::from_utf8_lossy(&output.stderr).trim()
        );
    }
    let text = String::from_utf8(output.stdout).context("OpenAPI output is not UTF-8")?;
    let trimmed = text.trim_end();
    if trimmed.is_empty() {
        bail!("OpenAPI example produced no document");
    }
    oas3::from_json(trimmed).map_err(|error| anyhow!("generated OpenAPI is invalid: {error}"))?;
    Ok(format!("{trimmed}\n"))
}

fn compare_or_write(target: &Path, expected: &str, check: bool) -> Result<()> {
    let existing = fs::read_to_string(target).ok();
    if check {
        if existing.as_deref() != Some(expected) {
            bail!(
                "Contract drift: {}; run `cargo xtask codegen`",
                target.strip_prefix(root()).unwrap_or(target).display()
            );
        }
    } else if existing.as_deref() != Some(expected) {
        crate::process::write_text(target, expected)?;
    }
    Ok(())
}

pub fn run(args: CodegenArgs) -> Result<()> {
    let openapi_text = generate_openapi()?;
    let openapi: Value = serde_json::from_str(&openapi_text)?;
    let generated = generate_typescript(&openapi)?;
    let base = root();
    compare_or_write(&base.join(OPENAPI_TARGET), &openapi_text, args.check)?;
    compare_or_write(&base.join(GENERATED_TARGET), &generated, args.check)?;
    if args.check {
        println!("Contract generation is up to date");
    } else {
        println!("Generated {OPENAPI_TARGET} and {GENERATED_TARGET}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn document() -> Value {
        json!({
            "openapi": "3.1.0",
            "info": { "title": "Test", "version": "1" },
            "paths": {
                "/api/v1/items/{id}": {
                    "get": {
                        "operationId": "read_item",
                        "parameters": [
                            { "name": "id", "in": "path", "required": true, "schema": { "type": "string" } },
                            { "name": "cursor", "in": "query", "schema": { "type": ["string", "null"] } }
                        ],
                        "responses": {
                            "200": {
                                "description": "ok",
                                "content": {
                                    "application/json": {
                                        "schema": { "$ref": "#/components/schemas/Item" }
                                    }
                                }
                            }
                        }
                    },
                    "post": {
                        "operationId": "change_item",
                        "requestBody": {
                            "required": true,
                            "content": {
                                "application/json": {
                                    "schema": { "$ref": "#/components/schemas/Change" }
                                }
                            }
                        },
                        "responses": {
                            "200": {
                                "description": "ok",
                                "content": {
                                    "application/json": {
                                        "schema": { "$ref": "#/components/schemas/Item" }
                                    }
                                }
                            }
                        }
                    }
                }
            },
            "components": {
                "schemas": {
                    "Item": {
                        "type": "object",
                        "required": ["id"],
                        "properties": {
                            "id": { "type": "string" },
                            "tags": { "type": "array", "items": { "type": "string" } },
                            "next": { "type": ["string", "null"] }
                        },
                        "additionalProperties": false
                    },
                    "Change": {
                        "oneOf": [
                            {
                                "type": "object",
                                "required": ["action"],
                                "properties": { "action": { "type": "string", "enum": ["add"] } }
                            },
                            {
                                "type": "object",
                                "required": ["action"],
                                "properties": { "action": { "type": "string", "enum": ["remove"] } }
                            }
                        ]
                    }
                }
            }
        })
    }

    #[test]
    fn emits_schema_refs_objects_enums_and_nullables() {
        let output = generate_typescript(&document()).unwrap();
        assert!(output.contains("Item: {"));
        assert!(output.contains("id: string;"));
        assert!(output.contains("tags?: string[];"));
        assert!(output.contains("next?: string | null;"));
        assert!(output.contains("action: \"add\";"));
        assert!(output.contains("action: \"remove\";"));
        assert!(output.contains("components[\"schemas\"][\"Item\"]"));
    }

    #[test]
    fn emits_paths_and_operations_with_required_containers() {
        let output = generate_typescript(&document()).unwrap();
        assert!(output.contains("\"/api/v1/items/{id}\": {"));
        assert!(output.contains("get: operations[\"read_item\"];"));
        assert!(output.contains("post: operations[\"change_item\"];"));
        assert!(output.contains("put?: never;"));
        assert!(output.contains("path: {"));
        assert!(output.contains("id: string;"));
        assert!(output.contains("query?: {"));
        assert!(output.contains("cursor?: string | null;"));
        assert!(output.contains("requestBody: {"));
        assert!(output.contains("read_item: {"));
        assert!(output.contains("requestBody?: never;"));
    }

    #[test]
    fn validates_references() {
        assert_eq!(
            ref_name("#/components/schemas/Foo").unwrap(),
            "Foo".to_string()
        );
        assert!(ref_name("#/components/responses/Nope").is_err());
    }
}
