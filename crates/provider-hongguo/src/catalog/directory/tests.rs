use super::*;
use serde_json::json;

const DIRECTORY: &str =
    include_str!("../../../../../contracts/fixtures/catalog/app-directory.input.json");
const SERIES: &str = "9000000000000000001";

fn payload() -> Value {
    serde_json::from_str(DIRECTORY).unwrap()
}
fn video(payload: &mut Value) -> &mut Value {
    &mut payload["data"][SERIES]["video_data"]
}

#[test]
fn complete_requires_exact_unique_numeric_episode_directory() {
    let app = parse(&payload(), SERIES).unwrap();
    assert!(complete(&app));
    assert_eq!(app.episode_count, Some(5));
    let episodes = app.episodes.clone().unwrap();
    assert_eq!(episodes[3].video_id, "9000000000000000014");
    assert!(!episodes[3].locked);
    assert!(episodes[4].locked);
    assert_eq!(
        app.tags.as_deref(),
        Some(&["悬疑".to_owned(), "都市".to_owned()][..])
    );
    assert_eq!(app.content_type.as_deref(), Some("1004"));

    let mut preview = app.clone();
    preview.episode_count = Some(5);
    preview.episodes = Some(episodes[..3].to_vec());
    assert!(!complete(&preview));

    let mut opaque = app.clone();
    opaque.episodes.as_mut().unwrap()[0].video_id = "v1_ymc4M7PKSVR33DXdd4I32IeftDI".into();
    assert!(!complete(&opaque));

    let mut upcoming = Drama {
        provider_id: crate::PROVIDER_ID.into(),
        episode_count: Some(0),
        episodes: Some(Vec::new()),
        ..Drama::default()
    };
    assert!(complete(&upcoming));
    upcoming.episodes = None;
    assert!(!complete(&upcoming));
}

#[test]
fn parse_rejects_preview_partial_mixed_and_repeated_directories() {
    for (name, change) in [
        (
            "business",
            (|p: &mut Value| p["code"] = json!(403)) as fn(&mut Value),
        ),
        ("wrong-series", |p| {
            p["data"][SERIES]["video_data"]["series_id_str"] = json!("9000000000000000002")
        }),
        ("preview", |p| {
            p["data"][SERIES]["video_data"]["video_list"] = json!(
                p["data"][SERIES]["video_data"]["video_list"]
                    .as_array()
                    .unwrap()[..3]
                    .to_vec()
            )
        }),
        ("missing-count", |p| {
            p["data"][SERIES]["video_data"]
                .as_object_mut()
                .unwrap()
                .remove("episode_cnt");
        }),
        ("more", |p| p["data"][SERIES]["has_more"] = json!(true)),
        ("more-video", |p| {
            p["data"][SERIES]["video_data"]["has_more"] = json!(true)
        }),
        ("duplicate", |p| {
            p["data"][SERIES]["video_data"]["video_list"][1]["vid"] = json!(9000000000000000011u64)
        }),
        ("opaque", |p| {
            p["data"][SERIES]["video_data"]["video_list"][1]["vid"] = json!("v1_preview")
        }),
        ("zero", |p| {
            p["data"][SERIES]["video_data"]["video_list"][1]["vid"] = json!(0)
        }),
        ("wrong-index", |p| {
            p["data"][SERIES]["video_data"]["video_list"][1]["vid_index"] = json!(5)
        }),
        ("missing-index", |p| {
            p["data"][SERIES]["video_data"]["video_list"][1]
                .as_object_mut()
                .unwrap()
                .remove("vid_index");
        }),
        ("foreign-row", |p| {
            p["data"][SERIES]["video_data"]["video_list"][1]["series_id"] =
                json!(9000000000000000002u64)
        }),
    ] {
        let mut payload = payload();
        change(&mut payload);
        assert!(
            matches!(parse(&payload, SERIES), Err(CatalogError::InvalidData)),
            "{name}"
        );
    }
}

#[test]
fn parse_does_not_widen_the_ordinary_drama_content_family() {
    let mut payload = payload();
    video(&mut payload)["content_type"] = json!(1);
    let drama = parse(&payload, SERIES).unwrap();
    assert_eq!(drama.content_type, None);
}

#[test]
fn merge_keeps_website_metadata_and_replaces_only_the_directory() {
    let app = parse(&payload(), SERIES).unwrap();
    let web = Drama {
        provider_id: crate::PROVIDER_ID.into(),
        series_id: SERIES.into(),
        title: "网页片名".into(),
        intro: "网页简介".into(),
        cover: "https://p3-novel.byteimg.com/novel-pic/web~tplv-shrink:640:0.image".into(),
        episode_count: Some(5),
        episodes: Some(
            ["v1_first", "v1_second", "v1_third"]
                .into_iter()
                .zip(1..)
                .map(|(video_id, index)| Episode {
                    index,
                    provider_id: crate::PROVIDER_ID.into(),
                    video_id: video_id.into(),
                    title: Some(format!("第{index}集")),
                    locked: false,
                })
                .collect(),
        ),
        ..Drama::default()
    };
    let merged = merge(web, app);
    assert_eq!(merged.title, "网页片名");
    assert_eq!(merged.intro, "网页简介");
    assert_eq!(
        merged.episodes.as_ref().unwrap()[0].video_id,
        "9000000000000000011"
    );
    assert_eq!(
        merged.tags.as_deref(),
        Some(&["悬疑".to_owned(), "都市".to_owned()][..])
    );
}

#[test]
fn merge_does_not_forward_an_unsupported_web_content_type() {
    let app = parse(&payload(), SERIES).unwrap();
    let web = Drama {
        provider_id: crate::PROVIDER_ID.into(),
        series_id: SERIES.into(),
        content_type: Some("1".into()),
        episode_count: Some(5),
        episodes: Some(Vec::new()),
        ..Drama::default()
    };
    assert_eq!(merge(web, app).content_type.as_deref(), Some("1004"));
}
