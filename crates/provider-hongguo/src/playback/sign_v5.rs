//! Fixed anonymous mobile-v5 playback profile. Never touches the account or passport profile.
//!
//! Interoperability constants and protocol semantics are described in `THIRD_PARTY_NOTICES.md`
//! and `crates/provider-hongguo/src/playback/README.md`; the implementation here is this project's own Rust expression.
use super::{
    PlaybackError,
    identity::{encode_query, timestamp},
    protocol::{hex, md5, random},
    sign::{blob, sm3, text, unhex, varint},
};
use base64::{Engine, engine::general_purpose};
use reqwest::header::{HeaderMap, HeaderValue};
use ring::digest as ring_digest;
use std::{
    collections::BTreeMap,
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicI64, Ordering},
    },
};

include!("sign_v5/tables.rs");

/// Fixed mobile-v5 license id; distinct from the account passport license.
const LICENSE: &str = "646637794";
/// Low nibble this profile must select for the F13 branch.
const BRANCH: u8 = 12;

fn le_bytes(n: u32) -> [u8; 4] {
    n.to_le_bytes()
}

fn iv_hash(data: &[u8], mut iv: u32) -> u32 {
    for (i, byte) in data.iter().enumerate() {
        iv = if i & 1 == 0 {
            (iv >> 4) ^ iv ^ (iv << 6) ^ u32::from(*byte)
        } else {
            !((iv >> 7) ^ iv ^ (u32::from(*byte) | (iv << 12)))
        };
    }
    iv
}

/// Branch selection shared with the generated wire vectors.
fn branch(query: &str, body: &[u8], ts: u32) -> (u32, [u8; 32], [u8; 16]) {
    let q = sm3(query.as_bytes());
    // Blob digest of the exact body; an empty GET body hashes to `md5("")`, never an all-zero block.
    let m = md5(body);
    let iv = iv_hash(&le_bytes(ts), iv_hash(&m, iv_hash(&q, 0x20230928)));
    (iv, q, m)
}

/// F13 digest for the fixed mobile-v5 seed.
fn f13(q: &[u8; 32], m: &[u8; 16], ts: u32) -> [u8; 20] {
    let count = F13_SEED.wrapping_add(ts);
    let mut data = q.to_vec();
    data.extend_from_slice(m);
    data.extend_from_slice(&le_bytes(ts));
    for byte in [0xfau8, 0x45, 0x61, 0xd7] {
        data.push(((u16::from(byte) * 257) >> (count.wrapping_add(2) & 7)) as u8);
    }
    data.extend_from_slice(&[0, 0, 0, 0, 0, 0, 1, 0xa0]);
    let mut words = [0u32; 128];
    for (i, word) in data.chunks_exact(4).take(16).enumerate() {
        words[i] = u32::from_be_bytes(word.try_into().expect("four-byte word"));
    }
    for i in 0..112 {
        let x = words[i + 1];
        let y = words[i + 14];
        words[i + 16] = words[i]
            .wrapping_add(words[i + 9])
            .wrapping_add(x.rotate_left(14) ^ x.rotate_left(25) ^ (x >> 3))
            .wrapping_add(y.rotate_left(13) ^ y.rotate_left(15) ^ (y >> 10));
    }
    let initial = F13_INITIAL.map(|x| x.rotate_right(count & 31));
    let mut d = initial;
    for i in 0..96u32 {
        let base = F13_SEED.wrapping_add(i);
        let n1 = ((d[4] ^ d[0]) & d[1]) ^ d[4];
        let n2 = d[1].rotate_left(26) ^ d[1].rotate_left(21) ^ d[1].rotate_left(7);
        let n4 = words[(base & 127) as usize]
            .wrapping_add(n1)
            .wrapping_add(n2)
            .wrapping_add(
                HASH_TABLE[(base & 63) as usize].rotate_right((count.wrapping_add(1)) & 31),
            )
            .wrapping_add(d[6]);
        let n5 = d[3].rotate_left(30) ^ d[3].rotate_left(19) ^ d[3].rotate_left(10);
        let n6 = (d[3] & d[5]) | ((d[3] | d[5]) & d[2]);
        let old = d[7];
        d.copy_within(0..7, 1);
        d[7] = n5.wrapping_add(n6).wrapping_add(n4);
        d[0] = old.wrapping_add(n4);
    }
    let mut ret = [0u8; 32];
    for (i, word) in d.iter().enumerate() {
        ret[i * 4..(i + 1) * 4].copy_from_slice(&word.wrapping_add(initial[i]).to_be_bytes());
    }
    let mut out = [0u8; 20];
    for (i, byte) in out[..16].iter_mut().enumerate() {
        *byte = ret[i] ^ ret[i + 16];
    }
    let mut check = 0x20220420u32;
    for (i, byte) in out[..12].iter().enumerate() {
        check = if i & 1 == 0 {
            (check >> 3) ^ check ^ u32::from(*byte) ^ (check << 7)
        } else {
            (check >> 5) ^ check ^ !(u32::from(*byte) | (check << 11))
        };
    }
    out[16..].copy_from_slice(&(((check | 4) ^ 0x1000000) | 0x20).to_le_bytes());
    out
}

/// Variant-12 digest selected by the registered search profile.
pub(super) fn search_digest(q: &[u8; 32], m: &[u8; 16], ts: u32) -> [u8; 20] {
    f13(q, m, ts)
}

fn sint(out: &mut Vec<u8>, field: u64, n: i64) {
    varint(out, field << 3);
    varint(out, ((n as u64) << 1) ^ ((n >> 63) as u64));
}

fn empty_field(out: &mut Vec<u8>, field: u64) {
    varint(out, (field << 3) | 2);
    varint(out, 0);
}

fn float32(out: &mut Vec<u8>, field: u64, value: f32) {
    varint(out, (field << 3) | 5);
    out.extend_from_slice(&value.to_le_bytes());
}

fn request_proto(
    query: &BTreeMap<String, String>,
    ts: u32,
    nonce: u32,
    q: &[u8; 32],
    digest: &[u8; 20],
    process: &Process,
) -> Vec<u8> {
    let get = |name: &str| query.get(name).map(String::as_str).unwrap_or("");
    let (mut device, mut env, mut count, mut p) = (Vec::new(), Vec::new(), Vec::new(), Vec::new());
    sint(&mut device, 1, 1);
    sint(&mut device, 2, 2);
    text(&mut device, 3, "8662");
    text(&mut device, 4, get("device_id"));
    text(&mut device, 5, &process.nonce);
    text(&mut device, 6, "!noperm!");
    text(&mut device, 12, "Asia/Shanghai,8");
    text(&mut device, 13, "zh_CN");
    text(&mut device, 22, get("os_version"));
    sint(&mut device, 25, process.started);
    text(&mut device, 30, get("device_type"));
    text(&mut device, 31, "HONOR");
    text(&mut device, 32, get("device_type"));
    text(&mut device, 34, "HONOR");
    text(&mut env, 6, "v04.10.03.04-bugfix");
    text(&mut env, 8, get("channel"));
    blob(&mut env, 12, &device);
    text(&mut env, 14, get("version_name"));
    for field in [1, 2, 3, 5] {
        sint(&mut count, field, 1);
    }
    blob(&mut p, 1, &unhex(MAGIC));
    sint(&mut p, 2, 5);
    sint(&mut p, 3, i64::from(nonce));
    text(&mut p, 4, "8662");
    text(&mut p, 5, get("device_id"));
    text(&mut p, 6, LICENSE);
    text(&mut p, 7, get("version_name"));
    text(&mut p, 8, "v04.10.03-ml-android");
    sint(&mut p, 9, 0x040a0300);
    blob(&mut p, 10, &[0; 8]);
    sint(&mut p, 12, i64::from(ts));
    blob(&mut p, 13, digest);
    blob(&mut p, 14, &q[..6]);
    blob(&mut p, 15, &count);
    sint(&mut p, 17, i64::from(ts));
    text(&mut p, 20, "none");
    // v04.10.03 expects wire value 738; the former 754 returns HTTP 200 with an empty body.
    sint(&mut p, 21, 369);
    blob(&mut p, 23, &env);
    text(
        &mut p,
        24,
        r#"{"cmr":16777216,"cmr2":16777216,"un_h":11,"vpn":0,"kd":0,"dyn":"","do":1,"tk":true}"#,
    );
    p
}

/// MyDouyin-compatible device envelope for the refreshed v5 profile.
fn my_douyin_device(
    query: &BTreeMap<String, String>,
    ts: u32,
    nonce: u32,
    process: &DouyinProcess,
) -> Vec<u8> {
    let get = |name: &str| query.get(name).map(String::as_str).unwrap_or("");
    let device_id = get("device_id");
    let mut material = b"medusa-device\0".to_vec();
    material.extend_from_slice(device_id.as_bytes());
    let digest = ring_digest::digest(&ring_digest::SHA256, &material);
    let hash = digest.as_ref();
    let pick = |i: usize, n: u32| -> u32 {
        u32::from_le_bytes(hash[i * 4..i * 4 + 4].try_into().expect("four-byte word")) % n
    };
    let storage_base = [106.83, 108.57, 229.36, 233.91, 487.62][pick(0, 5) as usize];
    let storage = (storage_base + f64::from((f64::from(pick(1, 400)) / 1000.0) as f32)) as f32;
    let memory_base = [5.37, 7.42, 11.18, 15.07][pick(2, 4) as usize];
    let memory = (memory_base + f64::from((f64::from(pick(3, 90)) / 1000.0) as f32)) as f32;
    let install = 1_795_440_816_000i64 - 86_400_000 - i64::from(pick(4, 20 * 86_400_000));
    let storage_part = (f64::from(storage)
        * f64::from((0.25 + f64::from((f64::from(pick(5, 500)) / 1000.0) as f32)) as f32))
        as f32;
    let now_ms = i64::from(ts) * 1000 + i64::from(nonce % 1000);
    let mut device = Vec::new();
    sint(&mut device, 1, 1);
    text(&mut device, 3, "8662");
    text(&mut device, 4, device_id);
    text(&mut device, 5, "!notset!");
    text(&mut device, 6, "!noperm!");
    sint(&mut device, 7, -888888);
    sint(&mut device, 8, -888888);
    sint(&mut device, 9, 2);
    sint(&mut device, 10, -888888);
    text(&mut device, 11, "!notset!");
    text(&mut device, 12, "Asia/Shanghai,8");
    text(&mut device, 13, "zh_CN");
    sint(&mut device, 14, 8);
    float32(&mut device, 16, storage);
    float32(&mut device, 17, storage_part);
    float32(&mut device, 18, memory);
    float32(
        &mut device,
        19,
        (0.35 + f64::from((f64::from(pick(6, 900)) / 1000.0) as f32)) as f32,
    );
    float32(&mut device, 20, (f64::from(storage) * 2.0) as f32);
    float32(&mut device, 21, (f64::from(storage_part) * 2.0) as f32);
    text(&mut device, 22, get("os_version"));
    sint(&mut device, 23, 60);
    sint(&mut device, 24, 10);
    sint(&mut device, 25, install);
    sint(&mut device, 26, process.started + 540);
    sint(&mut device, 27, install);
    sint(&mut device, 28, now_ms);
    sint(&mut device, 29, 1);
    text(&mut device, 30, get("device_type"));
    text(&mut device, 31, get("device_brand"));
    text(&mut device, 32, "!notset!");
    text(&mut device, 33, "!notset!");
    text(&mut device, 34, "!notset!");
    text(&mut device, 35, get("device_brand"));
    text(&mut device, 36, "!notset!");
    sint(&mut device, 38, 3);
    sint(&mut device, 40, process.started);
    device
}

fn my_douyin_proto(
    query: &BTreeMap<String, String>,
    ts: u32,
    nonce: u32,
    q: &[u8; 32],
    digest: &[u8; 20],
    process: &DouyinProcess,
) -> Vec<u8> {
    let get = |name: &str| query.get(name).map(String::as_str).unwrap_or("");
    let device = my_douyin_device(query, ts, nonce, process);
    let mut env = Vec::new();
    let uptime = (i64::from(ts) - process.started / 1000).max(1);
    sint(&mut env, 1, uptime);
    text(&mut env, 6, "v04.10.03.04-bugfix");
    sint(&mut env, 7, process.pid);
    text(&mut env, 8, get("channel"));
    blob(&mut env, 12, &device);
    empty_field(&mut env, 13);
    text(&mut env, 14, get("version_name"));
    sint(&mut env, 15, process.ppid);
    sint(&mut env, 18, i64::from(ts) + 766_353_820);
    sint(&mut env, 19, i64::from(ts) + 16);
    sint(&mut env, 20, i64::from(ts) - 1_072_050_540);
    let mut counters = Vec::new();
    sint(
        &mut counters,
        1,
        process.counter.fetch_add(1, Ordering::SeqCst) + 1,
    );
    sint(&mut counters, 2, 5);
    sint(&mut counters, 3, 694_367);
    sint(&mut counters, 5, 694_367);
    let mut p = Vec::new();
    blob(&mut p, 1, &unhex(MAGIC));
    sint(&mut p, 2, 5);
    sint(&mut p, 3, i64::from(nonce & 0x7fff_ffff));
    text(&mut p, 4, "8662");
    text(&mut p, 5, get("device_id"));
    text(&mut p, 6, LICENSE);
    text(&mut p, 7, get("version_name"));
    text(&mut p, 8, "v04.10.03-ml-android");
    sint(&mut p, 9, 0x040a0300);
    blob(&mut p, 10, &[0; 8]);
    sint(&mut p, 12, i64::from(ts));
    blob(&mut p, 13, digest);
    blob(&mut p, 14, &q[..6]);
    blob(&mut p, 15, &counters);
    sint(&mut p, 17, i64::from(ts));
    text(&mut p, 20, "none");
    sint(&mut p, 21, 369);
    blob(&mut p, 23, &env);
    text(
        &mut p,
        24,
        r#"{"cmr":16777216,"cmr2":16777216,"un_h":2398682137,"vpn":0,"sts":27,"kd":0,"fkd":1963693275,"pd":1442983616,"lp":"2|520830913092|521433182354|2078052786776|1081701896","fl":"0|0|2523408538|2586339478|997724116|0|0|0|0|606600138","dyn":"","do":0,"tk":true}"#,
    );
    p
}

fn xm_xor(data: &[u8], key: &[u8; 32]) -> Vec<u8> {
    let mut out = vec![0u8; data.len()];
    for (i, byte) in data.iter().enumerate() {
        let k = (i * 4) & 28;
        let (a, b) = (key[k], key[k + 1]);
        let v = (!byte.rotate_left(4).wrapping_add(a)) ^ b;
        let v = v.rotate_left(3).wrapping_add(b);
        out[data.len() - 1 - i] = !(v ^ a);
    }
    let n = out.len();
    let flag = out[n - 1] ^ out[n - 2];
    let old = out[0];
    out[0] = out[0].wrapping_add(!flag);
    out[1] = out[1].wrapping_add(out[0] ^ out[n - 1] ^ 254);
    out[2] = out[2].wrapping_add(flag.wrapping_sub(old) ^ out[1].rotate_left(3) ^ 2);
    for i in 0..n - 4 {
        out[i + 3] =
            out[i + 3].wrapping_add(!(out[i + 2].rotate_left(3) ^ out[i + 1] ^ ((i + 3) as u8)));
    }
    out[n - 1] ^= out[n - 2];
    let sum = out[1..].iter().fold(0u8, |sum, x| sum.wrapping_add(*x));
    out[0] = (out[0] ^ out[1]).wrapping_add(sum);
    out
}

/// Carrier transform; not standard AES, despite the block shape.
fn carrier(data: &[u8], ts: u32, key: &[u8; 16], iv: &[u8; 16]) -> Result<Vec<u8>, PlaybackError> {
    if data.len() < 248 {
        return Err(PlaybackError::Configuration);
    }
    let i = (ts & 3) as usize;
    let table = unhex(SBOX);
    let bx = &table[i * 256..(i + 1) * 256];
    let con = [[2, 0, 3, 1], [1, 3, 2, 0], [3, 2, 1, 0], [2, 3, 1, 0]][i];
    let order = [
        [0, 9, 14, 15, 4, 13, 2, 7, 8, 1, 6, 3, 12, 5, 10, 11],
        [0, 9, 14, 11, 4, 13, 2, 3, 8, 1, 6, 15, 12, 5, 10, 7],
        [0, 9, 14, 3, 4, 13, 2, 15, 8, 1, 6, 11, 12, 5, 10, 7],
        [0, 9, 14, 15, 4, 13, 2, 3, 8, 1, 6, 11, 12, 5, 10, 7],
    ][i];
    let init = [0xbbb5de72u32, 0xd4638d5b, 0x92a5f73b, 0x89f8a1c9][i];
    let mut mk = [0u8; 48];
    for (j, byte) in mk.iter_mut().take(16).enumerate() {
        *byte = key[j] ^ ((init >> ((j % 4) * 8)) as u8);
    }
    let mut r = 8;
    for j in 4..12 {
        let mut prev = [mk[j * 4 - 4], mk[j * 4 - 3], mk[j * 4 - 2], mk[j * 4 - 1]];
        if j % 4 == 0 {
            prev = [
                ((init >> (r & 24)) as u8) ^ bx[usize::from(prev[1])],
                bx[usize::from(prev[2])],
                bx[usize::from(prev[3])],
                bx[usize::from(prev[0])],
            ];
        }
        r += 2;
        for k in 0..4 {
            mk[j * 4 + k] = prev[k] ^ mk[j * 4 + k - 16];
        }
    }
    let block = |src: &[u8]| {
        let mut b = src.to_vec();
        let add = |b: &mut [u8], base: usize| {
            for (j, x) in b.iter_mut().enumerate() {
                *x ^= mk[base + (j / 4) * 4 + con[j % 4]];
            }
        };
        add(&mut b, 0);
        for round in 1..=2 {
            let prev = b.clone();
            for j in 0..16 {
                let index = order[j];
                b[j] = bx[usize::from(prev[con[index / 4] * 4 + index % 4])];
            }
            if round == 1 {
                let prev = b.clone();
                for j in 0..16 {
                    b[j] = prev[(j / 4) * 4 + con[j % 4]];
                }
                let xt = |x: u8| {
                    if x & 128 != 0 {
                        (x << 1) ^ 0x1b
                    } else {
                        x << 1
                    }
                };
                for col in 0..4 {
                    let (a, c, d, e) = (b[col], b[4 + col], b[8 + col], b[12 + col]);
                    let t = a ^ c ^ d ^ e;
                    b[col] ^= t ^ xt(a ^ c);
                    b[4 + col] ^= t ^ xt(c ^ d);
                    b[8 + col] ^= t ^ xt(d ^ e);
                    b[12 + col] ^= t ^ xt(e ^ a);
                }
            }
            add(&mut b, round * 16);
        }
        for j in 0..16 {
            b[j] ^= mk[16 + j];
        }
        b
    };
    let wire = [6u8, 5, 3, 4, 2, 7, 1, 0];
    let compact = [1u8, 7, 3, 6, 2, 0, 4, 5];
    let mut plain = [0u8; 32];
    for j in 0..31 {
        for k in 0..8 {
            plain[j] |= ((data[j * 8 + k] >> wire[k]) & 1) << compact[k];
        }
    }
    plain[31] = 1;
    let mut previous = *iv;
    let mut encrypted = Vec::with_capacity(32);
    for chunk in plain.chunks_exact_mut(16) {
        for (byte, prev) in chunk.iter_mut().zip(previous.iter()) {
            *byte ^= prev;
        }
        previous = block(chunk)
            .try_into()
            .map_err(|_| PlaybackError::Configuration)?;
        encrypted.extend_from_slice(&previous);
    }
    let mut out = vec![0u8; data.len() + 1];
    out[0] = encrypted[31];
    out[1..].copy_from_slice(data);
    for (j, byte) in encrypted.iter().take(31).enumerate() {
        for k in 0..8 {
            let at = 1 + j * 8 + k;
            out[at] = (out[at] & !(1 << wire[k])) | (((byte >> compact[k]) & 1) << wire[k]);
        }
    }
    Ok(out)
}

fn medusa(
    query: &BTreeMap<String, String>,
    ts: u32,
    q: &[u8; 32],
    m: &[u8; 16],
    nonce: [u32; 3],
    process: &Process,
) -> Result<String, PlaybackError> {
    let digest = f13(q, m, ts);
    let message = request_proto(query, ts, nonce[0], q, &digest, process);
    medusa_message(&message, ts, q, &digest, nonce)
}

fn medusa_douyin(
    query: &BTreeMap<String, String>,
    ts: u32,
    q: &[u8; 32],
    m: &[u8; 16],
    nonce: [u32; 3],
    process: &DouyinProcess,
) -> Result<String, PlaybackError> {
    let digest = f13(q, m, ts);
    let message = my_douyin_proto(query, ts, nonce[0], q, &digest, process);
    medusa_message(&message, ts, q, &digest, nonce)
}

fn medusa_message(
    message: &[u8],
    ts: u32,
    q: &[u8; 32],
    digest: &[u8; 20],
    nonce: [u32; 3],
) -> Result<String, PlaybackError> {
    let key_bytes = unhex(KEY);
    let mut key_input = key_bytes.clone();
    key_input.extend_from_slice(&le_bytes(nonce[1]));
    key_input.extend_from_slice(&key_bytes);
    let key = sm3(&key_input);
    let high = (nonce[1] >> 16) & 255;
    let seed = le_bytes(!(((high << 11) | (nonce[1] >> 24)) ^ (high >> 5) ^ high));
    let mut p = vec![0u8; 8];
    p.extend_from_slice(&xm_xor(message, &key));
    p.reverse();
    for (i, byte) in p.iter_mut().enumerate() {
        *byte ^= seed[(!i) & 3];
    }
    let check = 0x18000001u32 | (u32::from(q[0] & 63) << 14) | (u32::from(digest[0] & 63) << 8);
    let mut packed = vec![0xca];
    packed.extend_from_slice(&le_bytes(nonce[2]));
    packed.extend_from_slice(&le_bytes(check));
    packed.extend_from_slice(&p);
    packed.extend_from_slice(&le_bytes(nonce[1])[2..]);
    let aes_key: [u8; 16] = md5(&key_bytes[..16]);
    let aes_iv: [u8; 16] = md5(&key_bytes[16..]);
    let encrypted = carrier(&packed, ts, &aes_key, &aes_iv)?;
    let mut header = le_bytes(5).to_vec();
    header.extend_from_slice(&unhex(MAGIC));
    let stamp = le_bytes(ts);
    for (i, byte) in header.iter_mut().enumerate() {
        *byte ^= stamp[i & 3];
    }
    header.extend_from_slice(&[nonce[1] as u8, (nonce[1] >> 8) as u8, 0, 1]);
    header.extend_from_slice(&encrypted);
    Ok(general_purpose::STANDARD.encode(header))
}

fn pad(data: &[u8]) -> Vec<u8> {
    let n = 16 - data.len() % 16;
    let mut out = data.to_vec();
    out.resize(out.len() + n, n as u8);
    out
}

fn helios(ts: u32, nonce: u32) -> String {
    let mut input = le_bytes(nonce).to_vec();
    input.extend_from_slice(b"8662");
    let raw = hex(&md5(&input)).into_bytes();
    let mut k = u64::from_le_bytes(raw[..8].try_into().expect("eight-byte word"));
    let mut pending = [
        u64::from_le_bytes(raw[8..16].try_into().expect("eight-byte word")),
        u64::from_le_bytes(raw[16..24].try_into().expect("eight-byte word")),
        u64::from_le_bytes(raw[24..32].try_into().expect("eight-byte word")),
    ];
    let mut rounds = [0u64; 34];
    for (i, slot) in rounds.iter_mut().enumerate() {
        *slot = k;
        let x = (pending[0].rotate_right(8).wrapping_add(k)) ^ (i as u64);
        pending = [pending[1], pending[2], x];
        k = x ^ k.rotate_left(3);
    }
    let plain = pad(format!("{ts}-{LICENSE}-8662").as_bytes());
    let mut out = le_bytes(nonce).to_vec();
    for chunk in plain.chunks_exact(16) {
        let mut a = u64::from_le_bytes(chunk[..8].try_into().expect("eight-byte word"));
        let mut b = u64::from_le_bytes(chunk[8..].try_into().expect("eight-byte word"));
        for r in rounds {
            b = r ^ a.wrapping_add(b.rotate_right(8));
            a = b ^ a.rotate_left(3);
        }
        out.extend_from_slice(&a.to_le_bytes());
        out.extend_from_slice(&b.to_le_bytes());
    }
    general_purpose::STANDARD.encode(out)
}

/// The mobile request's fixed query order; only `_rticket` is tuned.
const QUERY_ORDER: [&str; 14] = [
    "aid",
    "app_name",
    "version_code",
    "version_name",
    "manifest_version_code",
    "channel",
    "device_platform",
    "device_type",
    "os_version",
    "update_version_code",
    "iid",
    "cdid",
    "device_id",
    "_rticket",
];

/// MyDouyin profile query order; `_rticket` follows `ssmix`.
const DOUYIN_QUERY_ORDER: [&str; 29] = [
    "device_platform",
    "os",
    "ssmix",
    "_rticket",
    "cdid",
    "channel",
    "aid",
    "app_name",
    "version_code",
    "version_name",
    "manifest_version_code",
    "update_version_code",
    "resolution",
    "dpi",
    "device_type",
    "device_brand",
    "language",
    "os_api",
    "os_version",
    "ac",
    "host_abi",
    "dragon_device_type",
    "pv_player",
    "compliance_status",
    "need_personal_recommend",
    "player_so_load",
    "is_android_pad_screen",
    "iid",
    "device_id",
];

/// The tab GET's fixed field order: the shared device profile, then the tab query.
/// `klink_egdi` is omitted because this client never registers one (upstream skips it when empty).
const TAB_QUERY_ORDER: [&str; 39] = [
    "device_platform",
    "os",
    "ssmix",
    "cdid",
    "channel",
    "aid",
    "app_name",
    "version_code",
    "version_name",
    "manifest_version_code",
    "update_version_code",
    "resolution",
    "dpi",
    "device_type",
    "device_brand",
    "language",
    "os_api",
    "os_version",
    "ac",
    "host_abi",
    "dragon_device_type",
    "pv_player",
    "compliance_status",
    "need_personal_recommend",
    "player_so_load",
    "is_android_pad_screen",
    "rom_version",
    "iid",
    "device_id",
    "video_id",
    "video_id_type",
    "device_level",
    "need_all_video_definition",
    "need_mp4_align",
    "use_os_player",
    "video_platform",
    "source",
    "from_video_id",
    "_rticket",
];

fn ordered_query(order: &[&str], query: &BTreeMap<String, String>, ticket: u64) -> String {
    order
        .iter()
        .map(|name| {
            let value = if *name == "_rticket" {
                ticket.to_string()
            } else {
                query.get(*name).cloned().unwrap_or_default()
            };
            format!("{name}={}", encode_query_value(&value))
        })
        .collect::<Vec<_>>()
        .join("&")
}

fn encode_query_value(value: &str) -> String {
    let mut map = BTreeMap::new();
    map.insert("v".to_string(), value.to_string());
    let encoded = encode_query(&map);
    encoded
        .strip_prefix("v=")
        .unwrap_or(&encoded)
        .replace("+", "%20")
}

/// Process-independent registration values; stable for the life of the service instance.
pub(super) struct Process {
    nonce: String,
    started: i64,
}

impl Process {
    /// One random process nonce and start stamp, reusing the existing CSPRNG.
    pub(super) fn new() -> Result<Self, PlaybackError> {
        let raw = random::<18>()?;
        Ok(Self {
            nonce: general_purpose::URL_SAFE_NO_PAD.encode(raw),
            started: i64::try_from(timestamp()?).unwrap_or(0),
        })
    }
}

/// Process-stable nonce/start pair shared by every anonymous v5 request.
pub(super) fn process() -> &'static Process {
    static PROCESS: OnceLock<Option<Process>> = OnceLock::new();
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().unwrap_or_else(|error| error.into_inner());
    PROCESS
        .get_or_init(|| Process::new().ok())
        .as_ref()
        .expect("playback v5 process identity")
}

/// Process-stable values for the MyDouyin v5 envelope; the request counter advances per signature.
pub(super) struct DouyinProcess {
    started: i64,
    pid: i64,
    ppid: i64,
    counter: AtomicI64,
}

impl DouyinProcess {
    fn new() -> Result<Self, PlaybackError> {
        let random_u32 = || -> Result<u32, PlaybackError> { Ok(u32::from_le_bytes(random()?)) };
        Ok(Self {
            started: i64::try_from(timestamp()?).unwrap_or(0),
            pid: 3000 + i64::from(random_u32()? % 25_000),
            ppid: 500 + i64::from(random_u32()? % 700),
            counter: AtomicI64::new(20 + i64::from(random_u32()? % 100)),
        })
    }
}

/// Shared MyDouyin process values for all anonymous v5 fallback requests.
pub(super) fn douyin_process() -> &'static DouyinProcess {
    static PROCESS: OnceLock<Option<DouyinProcess>> = OnceLock::new();
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().unwrap_or_else(|error| error.into_inner());
    PROCESS
        .get_or_init(|| DouyinProcess::new().ok())
        .as_ref()
        .expect("playback douyin process identity")
}

/// Solved query parts: raw query, ticket, timestamp, `sm3(query)` and `md5(body)`.
type Solved = (String, u64, u32, [u8; 32], [u8; 16]);

/// Search the sub-second ticket whose signed query selects the F13 branch.
fn solve(
    order: &[&str],
    query: &BTreeMap<String, String>,
    body: &[u8],
    stamp: u64,
) -> Result<Solved, PlaybackError> {
    let ts = (stamp / 1000) as u32;
    for offset in 0..1024u64 {
        let ticket = stamp.saturating_add(offset);
        let raw = ordered_query(order, query, ticket);
        let (iv, q, m) = branch(&raw, body, ts);
        if iv & 15 == u32::from(BRANCH) {
            return Ok((raw, ticket, ts, q, m));
        }
    }
    Err(PlaybackError::Configuration)
}

fn signed_headers<const N: usize>(
    entries: [(&'static str, String); N],
) -> Result<HeaderMap, PlaybackError> {
    let mut headers = HeaderMap::new();
    for (name, value) in entries {
        headers.insert(
            name,
            HeaderValue::from_str(&value).map_err(|_| PlaybackError::Configuration)?,
        );
    }
    Ok(headers)
}

/// Signed mobile-v5 request parts. The caller adds the transport headers.
pub(super) fn sign(
    query: &BTreeMap<String, String>,
    body: &[u8],
    stamp: u64,
    process: &Process,
    nonce: [u32; 4],
) -> Result<(String, HeaderMap), PlaybackError> {
    let (raw, ticket, ts, q, m) = solve(&QUERY_ORDER, query, body, stamp)?;
    let headers = signed_headers([
        ("x-khronos", ts.to_string()),
        ("x-ss-req-ticket", ticket.to_string()),
        ("x-helios", helios(ts, nonce[3])),
        (
            "x-medusa",
            medusa(query, ts, &q, &m, [nonce[0], nonce[1], nonce[2]], process)?,
        ),
        ("x-ss-stub", hex(&m).to_ascii_uppercase()),
    ])?;
    Ok((raw, headers))
}

/// Signed MyDouyin mobile-v5 fallback request parts. The caller adds transport headers.
pub(super) fn sign_douyin(
    query: &BTreeMap<String, String>,
    body: &[u8],
    stamp: u64,
    process: &DouyinProcess,
    nonce: [u32; 4],
) -> Result<(String, HeaderMap), PlaybackError> {
    let (raw, _ticket, ts, q, m) = solve(&DOUYIN_QUERY_ORDER, query, body, stamp)?;
    let masked = [
        nonce[0] & 0x7fff_ffff,
        nonce[1] & 0x7fff_ffff,
        nonce[2] & 0x7fff_ffff,
    ];
    let headers = signed_headers([
        ("x-khronos", ts.to_string()),
        ("x-helios", helios(ts, nonce[3])),
        (
            "x-medusa",
            medusa_douyin(query, ts, &q, &m, masked, process)?,
        ),
        ("x-ss-stub", hex(&m).to_ascii_uppercase()),
    ])?;
    Ok((raw, headers))
}

/// Tab-gate variant of the same signer: a bodyless GET carries only the three fixed headers.
pub(super) fn sign_tab(
    query: &BTreeMap<String, String>,
    stamp: u64,
    process: &Process,
    nonce: [u32; 4],
) -> Result<(String, HeaderMap), PlaybackError> {
    let (raw, _ticket, ts, q, m) = solve(&TAB_QUERY_ORDER, query, &[], stamp)?;
    let headers = signed_headers([
        ("x-khronos", ts.to_string()),
        ("x-helios", helios(ts, nonce[3])),
        (
            "x-medusa",
            medusa(query, ts, &q, &m, [nonce[0], nonce[1], nonce[2]], process)?,
        ),
    ])?;
    Ok((raw, headers))
}

#[cfg(test)]
mod tests;
