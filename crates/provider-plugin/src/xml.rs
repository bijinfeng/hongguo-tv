use serde_json::{Map, Value};

const MAX_DEPTH: usize = 32;
const MAX_NODES: usize = 20_000;
const MAX_ATTRIBUTES: usize = 64;
const MAX_TEXT: usize = 1024 * 1024;

#[derive(Default)]
struct Node {
    name: String,
    attributes: Vec<(String, String)>,
    text: String,
    children: Vec<Node>,
}

pub(crate) fn parse(input: &[u8]) -> Result<Value, ()> {
    if input.is_empty() || input.len() > 12 * 1024 * 1024 {
        return Err(());
    }
    let text = std::str::from_utf8(input).map_err(|_| ())?;
    let lower = text.to_ascii_lowercase();
    if lower.contains("<!doctype") || lower.contains("<!entity") || text.contains('\0') {
        return Err(());
    }
    let mut parser = Parser {
        input: text,
        position: 0,
        nodes: 0,
    };
    let (root, trailing) = parser.document()?;
    if !trailing.trim().is_empty() {
        return Err(());
    }
    let value = to_value(root)?;
    Ok(value)
}

struct Parser<'a> {
    input: &'a str,
    position: usize,
    nodes: usize,
}

impl Parser<'_> {
    fn document(&mut self) -> Result<(Node, &str), ()> {
        let mut root = None;
        loop {
            self.skip_misc()?;
            if self.position >= self.input.len() {
                return root.map(|root| (root, "")).ok_or(());
            }
            if let Some(root) = root {
                return Ok((root, &self.input[self.position..]));
            }
            root = Some(self.element(0)?);
        }
    }

    fn element(&mut self, depth: usize) -> Result<Node, ()> {
        if depth > MAX_DEPTH {
            return Err(());
        }
        self.expect("<")?;
        if self.peek() == Some('/') || self.peek() == Some('!') || self.peek() == Some('?') {
            return Err(());
        }
        let name = self.name()?;
        let mut attributes = Vec::new();
        loop {
            self.whitespace();
            match self.peek() {
                Some('/') => {
                    self.position += 1;
                    self.expect(">")?;
                    return Ok(Node {
                        name,
                        attributes,
                        ..Node::default()
                    });
                }
                Some('>') => {
                    self.position += 1;
                    break;
                }
                Some(_) => {
                    if attributes.len() >= MAX_ATTRIBUTES {
                        return Err(());
                    }
                    let attribute = self.name()?;
                    self.whitespace();
                    self.expect("=")?;
                    self.whitespace();
                    let value = self.attribute_value()?;
                    if attributes.iter().any(|(name, _)| name == &attribute) {
                        return Err(());
                    }
                    attributes.push((attribute, value));
                }
                None => return Err(()),
            }
        }
        self.nodes += 1;
        if self.nodes > MAX_NODES {
            return Err(());
        }
        let mut node = Node {
            name,
            attributes,
            ..Node::default()
        };
        loop {
            if self.position >= self.input.len() {
                return Err(());
            }
            let rest = &self.input[self.position..];
            if rest.starts_with("</") {
                self.position += 2;
                let close = self.name()?;
                if close != node.name {
                    return Err(());
                }
                self.whitespace();
                self.expect(">")?;
                return Ok(node);
            }
            if rest.starts_with("<!--") {
                self.comment()?;
            } else if rest.starts_with("<![CDATA[") {
                self.position += "<![CDATA[".len();
                let end = self.input[self.position..].find("]]>").ok_or(())?;
                append_text(
                    &mut node.text,
                    &self.input[self.position..self.position + end],
                )?;
                self.position += end + 3;
            } else if rest.starts_with("<?") {
                self.processing_instruction()?;
            } else if rest.starts_with("<!") {
                return Err(());
            } else if rest.starts_with('<') {
                let child = self.element(depth + 1)?;
                node.children.push(child);
            } else {
                let end = rest.find('<').unwrap_or(rest.len());
                let decoded = decode_entities(&rest[..end])?;
                append_text(&mut node.text, &decoded)?;
                self.position += end;
            }
        }
    }

    fn name(&mut self) -> Result<String, ()> {
        let start = self.position;
        while let Some(byte) = self.input.as_bytes().get(self.position) {
            if byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.' | b':') {
                self.position += 1;
            } else {
                break;
            }
        }
        if start == self.position || self.position - start > 128 {
            return Err(());
        }
        Ok(self.input[start..self.position].to_owned())
    }

    fn attribute_value(&mut self) -> Result<String, ()> {
        let quote = self.peek().ok_or(())?;
        if quote != '"' && quote != '\'' {
            return Err(());
        }
        self.position += 1;
        let start = self.position;
        while self.peek().is_some_and(|value| value != quote) {
            self.position += 1;
        }
        if self.peek() != Some(quote) || self.position - start > 4096 {
            return Err(());
        }
        let value = decode_entities(&self.input[start..self.position])?;
        self.position += 1;
        Ok(value)
    }

    fn skip_misc(&mut self) -> Result<(), ()> {
        loop {
            self.whitespace();
            let rest = &self.input[self.position..];
            if rest.starts_with("<?") {
                self.processing_instruction()?;
            } else if rest.starts_with("<!--") {
                self.comment()?;
            } else {
                return Ok(());
            }
        }
    }

    fn processing_instruction(&mut self) -> Result<(), ()> {
        let end = self.input[self.position + 2..].find("?>").ok_or(())?;
        self.position += end + 4;
        Ok(())
    }

    fn comment(&mut self) -> Result<(), ()> {
        let end = self.input[self.position + 4..].find("-->").ok_or(())?;
        self.position += end + 7;
        Ok(())
    }

    fn whitespace(&mut self) {
        while self.peek().is_some_and(char::is_whitespace) {
            self.position += self.peek().unwrap().len_utf8();
        }
    }

    fn expect(&mut self, value: &str) -> Result<(), ()> {
        if self.input[self.position..].starts_with(value) {
            self.position += value.len();
            Ok(())
        } else {
            Err(())
        }
    }

    fn peek(&self) -> Option<char> {
        self.input[self.position..].chars().next()
    }
}

fn decode_entities(value: &str) -> Result<String, ()> {
    let mut output = String::with_capacity(value.len());
    let mut rest = value;
    while let Some(index) = rest.find('&') {
        output.push_str(&rest[..index]);
        rest = &rest[index..];
        let end = rest.find(';').ok_or(())?;
        let entity = &rest[1..end];
        let character = match entity {
            "amp" => '&',
            "lt" => '<',
            "gt" => '>',
            "quot" => '"',
            "apos" => '\'',
            value if value.starts_with("#x") => {
                let code = u32::from_str_radix(&value[2..], 16).map_err(|_| ())?;
                char::from_u32(code)
                    .filter(|value| !value.is_control())
                    .ok_or(())?
            }
            value if value.starts_with('#') => {
                let code = value[1..].parse::<u32>().map_err(|_| ())?;
                char::from_u32(code)
                    .filter(|value| !value.is_control())
                    .ok_or(())?
            }
            _ => return Err(()),
        };
        output.push(character);
        rest = &rest[end + 1..];
    }
    output.push_str(rest);
    if output.len() > MAX_TEXT {
        return Err(());
    }
    Ok(output)
}

fn append_text(target: &mut String, value: &str) -> Result<(), ()> {
    if value.len() > MAX_TEXT.saturating_sub(target.len()) {
        return Err(());
    }
    target.push_str(value);
    Ok(())
}

fn to_value(node: Node) -> Result<Value, ()> {
    if node.children.is_empty() && node.attributes.is_empty() {
        return Ok(Value::String(node.text));
    }
    let mut object = Map::new();
    for (name, value) in node.attributes {
        object.insert(format!("@{name}"), Value::String(value));
    }
    if !node.text.trim().is_empty() {
        object.insert("#text".into(), Value::String(node.text));
    }
    let mut grouped: Vec<(String, Vec<Node>)> = Vec::new();
    for child in node.children {
        if let Some((_, values)) = grouped.iter_mut().find(|(name, _)| name == &child.name) {
            values.push(child);
        } else {
            grouped.push((child.name.clone(), vec![child]));
        }
    }
    for (name, values) in grouped {
        let mut converted = values
            .into_iter()
            .map(to_value)
            .collect::<Result<Vec<_>, _>>()?;
        object.insert(
            name,
            if converted.len() == 1 {
                converted.pop().unwrap()
            } else {
                Value::Array(converted)
            },
        );
    }
    Ok(Value::Object(object))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xml_becomes_a_bounded_json_tree_without_dtd_expansion() {
        let value = parse(
            br#"<?xml version="1.0"?><rss><item id="1"><title>A &amp; B</title></item><item><title>C</title></item></rss>"#,
        )
        .unwrap();
        assert_eq!(value["item"][0]["@id"], "1");
        assert_eq!(value["item"][0]["title"], "A & B");
        assert_eq!(value["item"][1]["title"], "C");
        let error = b"<!DOCTYPE rss [<!ENTITY x \"boom\">]><rss/>";
        assert_eq!(parse(error), Err(()));
    }
}
