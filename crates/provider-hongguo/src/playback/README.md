# Playback ownership

`PlaybackRequest` in `hongguo-provider-runtime` validates generic identities, quality and codec options before network work; `HongguoPlaybackBackend` then validates the exact decimal episode/series IDs and supported Hongguo content families and exposes the existing source sequence as host-owned candidates. The generic `hongguo-playback-host::PlaybackService` owns task deduplication, cancellation, media preparation and opaque handles; the compatibility `PlaybackService` in this crate delegates to it. Neither layer saves viewing history. Account cookies, legacy client state and arbitrary user endpoints are excluded.

Model identity is established by the exact outer episode key or a matching direct episode ID. An exact keyed episode can carry a distinct 32-character alphanumeric internal CDN video ID. A different decimal episode, malformed identity or unbound direct CDN identity is rejected. Fallback media must retain that internal ID and the original duration. Bytevc2 remains unsupported even with an hvc1 wrapper.

## Mobile-v5 source

`provider/mobile_v5.rs` is the second model source, ordered after `video_tab` and before legacy `multi_video_model`. It exists because some anonymous identities receive HTTP 200 with an empty body from the earlier sources; only that confirmed case rotates the Mobile-v5 identity once.

- The original profile posts to `https://api5-normal-sinfonlinea.fqnovel.com/novel/player/multi_video_model/player/v1` with a gzip JSON body. Its final query keeps the selected content type and the fixed mobile fields; `manifest_version_code=74332` participates in signing, and proof field 21 uses wire value `738`; reverting either yields an empty HTTP 200 body.
- After both original-profile attempts return an empty 200, the same source tries the MyDouyin-compatible v5 device envelope: `POST` to `sinfonlineb` first and `sinfonlinea` second with the ordered 29-field Xiaomi profile (`channel=xiaomi_8662_64`, `device_type=23127PN0CC`, `resolution=1200*2670`), `device_level=1` gzip body, and `X-SS-DP=8662` / `Lc=101` / `X-XS-From-Web=0` / `X-Reading-Request` headers. Its Medusa payload derives stable device statistics from `device_id` and uses the mobile branch with proof field 21 at `738`.
- Empty model responses include both confirmed empty bodies and parsed envelopes without a model. A rejected-identity cooldown never aborts the fallback: it continues with the current identity instead of starting another registration. If both hosts still return an empty model, the same envelope is retried on both hosts with the already-cached `video_tab` identity. Registration is never started for that retry, and account cookies are never sent.
- `X-SS-STUB` is the MD5 of the actual compressed bytes. Signing adjusts only `_rticket`, using F13 branch low nibble 12.
- Mobile-v5 owns a separate identity slot. It does not reuse account cookies, tab identity or legacy multi identity.

Focused tests:

```sh
cargo test -p hongguo-provider-hongguo --lib playback::sign_v5
```

The fixed vectors cover F13 time rotation, carrier time variants and complete wire requests. A live request can be made with the preparation probe:

```sh
cargo run -p hongguo-provider-hongguo --example playback_probe -- --live <query> .local/playback-probe
```

The 2026-11-24 live comparison resolved and prepared HEVC media for four real queries; the HTTP path returned 1080P/720P and Range `206`. On 2026-12-25, after the old v5 profile returned empty bodies for every host and route, the MyDouyin fallback prepared HEVC 720P media for five real queries (`荒年全村饿我家满谷仓`, `重生`, `甜宠`, `逆袭`, `穿越`, 3.5-8.6 MB) and read the first and tail bytes. This proves source resolution and media preparation only, not installed host decoding or first frame.

Interoperability constants and protocol shape came from the reference implementation; see `THIRD_PARTY_NOTICES.md`. `sign_v5.rs` and `provider/mobile_v5.rs` are not clean-room implementations, so their license status must be confirmed before public release.

The generic host may run two preparation jobs per instance. Equal requests share a revision-fenced job; every waiter has an owner lease. Dropping the last owner aborts owned network/preparation work. Shutdown aborts all jobs; an obsolete registry revision cannot publish. Successful waiters receive independent random local handles, so releasing one does not invalidate another. Media leases, limits and expiry are documented in [`crates/media/README.md`](../../../media/README.md).

Only time spent resolving models consumes the 30-second source budget: video_tab 8 seconds, the mobile-v5 and registered-legacy family 14 seconds, single profiles 8 seconds. Mobile-v5 bounds its own attempts at 8 seconds inside that family; the registered single variant has a 4-second sub-budget; attempts and anonymous refreshes remain finite. The complete job has a 95-second deadline. A parsed model is only a candidate: failed media preparation may advance the finite sequence, while explicit access denial, identity mismatch, storage/capacity failure, invalid selection or unsupported requested quality stops recovery. Nothing bypasses a business or CDN access rejection.

Failed model and media-preparation attempts emit secret-free JSON to stderr with a fixed phase, provider enum and `PlaybackError.code()`. These attempts may recover through the existing fallback sequence; they do not establish a final playback failure. HTTP `play/info` failures separately log the final API status and stable code. Neither record includes request queries, media URLs, keys, handles, raw errors or filesystem paths; the API status is not the original upstream HTTP status. Readiness remains on stdout.

Identity rejection additionally emits `playback_identity_rejection` with one fixed reason: `outer_episode_key`, `model_episode_id`, `direct_unbound`, `fallback_media_id` or `fallback_duration`. The client emits a separate fixed warning when its prepared response does not match the selected episode; neither diagnostic includes IDs or response content. A host media error is a separate failure and must not be inferred from a preparation error in the same log.

Default tests use loopback sources and synthetic metadata/NIST vectors. An opt-in preparation probe is separate:

```sh
cargo run -p hongguo-provider-hongguo --example playback_probe -- --live 重生 .local/playback-probe
```

The probe reports only stage, codec, quality and byte counts, and releases the local handle. It neither prints signed URLs, keys or identities nor proves host decoding, first frame, watching progress or installed native behavior.
