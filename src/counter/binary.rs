use std::fs;
use std::path::Path;

use super::types::{format_file_size, BinaryInspection, HexRow};

const MAX_INLINE_MEDIA_BYTES: u64 = 25 * 1024 * 1024;
const HEX_DUMP_LIMIT: usize = 4096;
const STRINGS_SCAN_LIMIT: usize = 2 * 1024 * 1024;
const MAX_EXTRACTED_STRINGS: usize = 250;


pub fn compute_sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut padded = data.to_vec();
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            let j = i * 4;
            w[i] = u32::from_be_bytes([chunk[j], chunk[j + 1], chunk[j + 2], chunk[j + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = String::with_capacity(64);
    for word in h {
        out.push_str(&format!("{:08x}", word));
    }
    out
}

pub fn encode_base64(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((data.len() + 2) / 3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3f) as usize] as char);
        out.push(if chunk.len() > 1 { TABLE[((n >> 6) & 0x3f) as usize] as char } else { '=' });
        out.push(if chunk.len() > 2 { TABLE[(n & 0x3f) as usize] as char } else { '=' });
    }
    out
}

pub fn compute_shannon_entropy(data: &[u8]) -> f64 {
    if data.is_empty() {
        return 0.0;
    }
    let mut counts = [0usize; 256];
    for &b in data {
        counts[b as usize] += 1;
    }
    let len = data.len() as f64;
    let mut entropy = 0.0f64;
    for &c in &counts {
        if c > 0 {
            let p = c as f64 / len;
            entropy -= p * p.log2();
        }
    }
    (entropy * 100.0).round() / 100.0
}

fn format_duration_secs(secs: f64) -> String {
    if !secs.is_finite() || secs <= 0.0 {
        return "0:00".to_string();
    }
    let total = secs.round() as u64;
    let mins = total / 60;
    let rem = total % 60;
    if mins >= 60 {
        let hrs = mins / 60;
        let m = mins % 60;
        format!("{}:{:02}:{:02}", hrs, m, rem)
    } else {
        format!("{}:{:02}", mins, rem)
    }
}

fn detect_format_info(bytes: &[u8], ext: &str) -> (&'static str, &'static str, &'static str) {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return ("image", "image/png", "PNG Image");
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        return ("image", "image/jpeg", "JPEG Image");
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return ("image", "image/gif", "GIF Image");
    }
    if bytes.starts_with(b"BM") && bytes.len() >= 14 {
        return ("image", "image/bmp", "BMP Bitmap");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        return ("image", "image/webp", "WebP Image");
    }
    if bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        return ("image", "image/x-icon", "ICO Icon");
    }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WAVE" {
        return ("audio", "audio/wav", "WAV Audio");
    }
    if bytes.starts_with(b"fLaC") {
        return ("audio", "audio/flac", "FLAC Audio");
    }
    if bytes.starts_with(b"ID3") || (bytes.len() >= 2 && bytes[0] == 0xFF && (bytes[1] & 0xE0) == 0xE0) {
        return ("audio", "audio/mpeg", "MP3 Audio");
    }
    if bytes.starts_with(b"OggS") {
        if ext == "ogv" {
            return ("video", "video/ogg", "OGV Video");
        }
        return ("audio", "audio/ogg", "OGG Audio");
    }
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        let brand = &bytes[8..12];
        if brand == b"M4A " || ext == "m4a" {
            return ("audio", "audio/mp4", "M4A Audio");
        }
        if brand == b"avif" || brand == b"avis" || ext == "avif" {
            return ("image", "image/avif", "AVIF Image");
        }
        return ("video", "video/mp4", "MP4 / QuickTime Video");
    }
    if bytes.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        if ext == "webm" {
            return ("video", "video/webm", "WebM Video");
        }
        return ("video", "video/x-matroska", "Matroska Video");
    }
    if bytes.starts_with(b"%PDF-") {
        return ("pdf", "application/pdf", "PDF Document");
    }
    if bytes.starts_with(b"PK\x03\x04") || bytes.starts_with(b"PK\x05\x06") {
        let label = match ext {
            "docx" => "Word Document (DOCX)",
            "xlsx" => "Excel Workbook (XLSX)",
            "pptx" => "PowerPoint (PPTX)",
            "apk" => "Android Package (APK)",
            "jar" => "Java Archive (JAR)",
            _ => "ZIP Archive",
        };
        return ("archive", "application/zip", label);
    }
    if bytes.starts_with(b"SQLite format 3\0") {
        return ("database", "application/vnd.sqlite3", "SQLite 3 Database");
    }
    if bytes.starts_with(b"MZ") {
        return ("executable", "application/vnd.microsoft.portable-executable", "Windows PE Executable");
    }
    if bytes.starts_with(b"\x7fELF") {
        return ("executable", "application/x-elf", "Linux ELF Binary");
    }
    if bytes.starts_with(b"\0asm") {
        return ("executable", "application/wasm", "WebAssembly Module");
    }
    if bytes.starts_with(b"wOFF") || bytes.starts_with(b"wOF2") {
        return ("binary", "font/woff", "Web Font (WOFF/WOFF2)");
    }

    match ext {
        "png" => ("image", "image/png", "PNG Image"),
        "jpg" | "jpeg" => ("image", "image/jpeg", "JPEG Image"),
        "gif" => ("image", "image/gif", "GIF Image"),
        "webp" => ("image", "image/webp", "WebP Image"),
        "avif" => ("image", "image/avif", "AVIF Image"),
        "bmp" => ("image", "image/bmp", "BMP Image"),
        "ico" => ("image", "image/x-icon", "ICO Icon"),
        "mp3" => ("audio", "audio/mpeg", "MP3 Audio"),
        "wav" => ("audio", "audio/wav", "WAV Audio"),
        "ogg" => ("audio", "audio/ogg", "OGG Audio"),
        "flac" => ("audio", "audio/flac", "FLAC Audio"),
        "m4a" | "aac" => ("audio", "audio/mp4", "AAC / M4A Audio"),
        "mp4" | "m4v" => ("video", "video/mp4", "MP4 Video"),
        "webm" => ("video", "video/webm", "WebM Video"),
        "mov" => ("video", "video/quicktime", "QuickTime Video"),
        "pdf" => ("pdf", "application/pdf", "PDF Document"),
        _ => ("binary", "application/octet-stream", "Binary File"),
    }
}

fn parse_binary_metadata(bytes: &[u8], media_kind: &str, format_label: &str) -> Vec<(String, String)> {
    let mut meta: Vec<(String, String)> = Vec::new();
    meta.push(("Format".to_string(), format_label.to_string()));

    // PNG
    if bytes.len() >= 26 && bytes.starts_with(b"\x89PNG\r\n\x1a\n") && &bytes[12..16] == b"IHDR" {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        let depth = bytes[24];
        let color_type = match bytes[25] {
            0 => "Grayscale",
            2 => "RGB",
            3 => "Indexed Palette",
            4 => "Grayscale + Alpha",
            6 => "RGBA",
            _ => "Unknown",
        };
        meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
        meta.push(("Bit Depth".to_string(), format!("{}-bit", depth)));
        meta.push(("Color Type".to_string(), color_type.to_string()));
        return meta;
    }

    // JPEG SOF0..SOF2
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        let mut i = 2usize;
        while i + 9 < bytes.len() {
            if bytes[i] != 0xFF {
                i += 1;
                continue;
            }
            while i < bytes.len() && bytes[i] == 0xFF {
                i += 1;
            }
            if i >= bytes.len() {
                break;
            }
            let marker = bytes[i];
            i += 1;
            if marker == 0xD9 || marker == 0xDA {
                break;
            }
            if marker == 0x00 || (0xD0..=0xD8).contains(&marker) {
                continue;
            }
            if i + 2 > bytes.len() {
                break;
            }
            let seg_len = u16::from_be_bytes([bytes[i], bytes[i + 1]]) as usize;
            if seg_len < 2 || i + seg_len > bytes.len() {
                break;
            }
            if matches!(marker, 0xC0 | 0xC1 | 0xC2) && seg_len >= 7 {
                let bits = bytes[i + 2];
                let h = u16::from_be_bytes([bytes[i + 3], bytes[i + 4]]);
                let w = u16::from_be_bytes([bytes[i + 5], bytes[i + 6]]);
                let comps = bytes[i + 7];
                meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
                meta.push(("Precision".to_string(), format!("{}-bit ({} ch)", bits, comps)));
                break;
            }
            i += seg_len;
        }
        return meta;
    }

    // GIF
    if bytes.len() >= 10 && (bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a")) {
        let ver = String::from_utf8_lossy(&bytes[0..6]).to_string();
        let w = u16::from_le_bytes([bytes[6], bytes[7]]);
        let h = u16::from_le_bytes([bytes[8], bytes[9]]);
        meta.push(("Version".to_string(), ver));
        meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
        return meta;
    }

    // BMP
    if bytes.len() >= 30 && bytes.starts_with(b"BM") {
        let w = i32::from_le_bytes([bytes[18], bytes[19], bytes[20], bytes[21]]).abs();
        let h = i32::from_le_bytes([bytes[22], bytes[23], bytes[24], bytes[25]]).abs();
        let bpp = u16::from_le_bytes([bytes[28], bytes[29]]);
        meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
        meta.push(("Bits Per Pixel".to_string(), format!("{}-bit", bpp)));
        return meta;
    }

    // WebP
    if bytes.len() >= 30 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        let chunk = &bytes[12..16];
        if chunk == b"VP8X" && bytes.len() >= 30 {
            let w = 1 + (u32::from_le_bytes([bytes[24], bytes[25], bytes[26], 0]));
            let h = 1 + (u32::from_le_bytes([bytes[27], bytes[28], bytes[29], 0]));
            meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
        } else if chunk == b"VP8L" && bytes.len() >= 25 {
            let bits = u32::from_le_bytes([bytes[21], bytes[22], bytes[23], bytes[24]]);
            let w = (bits & 0x3FFF) + 1;
            let h = ((bits >> 14) & 0x3FFF) + 1;
            meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
        } else if chunk == b"VP8 " && bytes.len() >= 30 {
            let w = u16::from_le_bytes([bytes[26], bytes[27]]) & 0x3FFF;
            let h = u16::from_le_bytes([bytes[28], bytes[29]]) & 0x3FFF;
            meta.push(("Dimensions".to_string(), format!("{} × {} px", w, h)));
        }
        return meta;
    }

    // ICO
    if bytes.len() >= 8 && bytes.starts_with(&[0x00, 0x00, 0x01, 0x00]) {
        let count = u16::from_le_bytes([bytes[4], bytes[5]]);
        let w = if bytes[6] == 0 { 256 } else { bytes[6] as u16 };
        let h = if bytes[7] == 0 { 256 } else { bytes[7] as u16 };
        meta.push(("Icons Count".to_string(), count.to_string()));
        meta.push(("Primary Size".to_string(), format!("{} × {} px", w, h)));
        return meta;
    }

    // WAV
    if bytes.len() >= 44 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WAVE" {
        let mut pos = 12usize;
        let mut channels = 0u16;
        let mut sample_rate = 0u32;
        let mut byte_rate = 0u32;
        let mut bits_per_sample = 0u16;
        let mut data_size = 0u32;
        while pos + 8 <= bytes.len() {
            let id = &bytes[pos..pos + 4];
            let sz = u32::from_le_bytes([bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]]) as usize;
            let body_start = pos + 8;
            if id == b"fmt " && body_start + 16 <= bytes.len() {
                channels = u16::from_le_bytes([bytes[body_start + 2], bytes[body_start + 3]]);
                sample_rate = u32::from_le_bytes([
                    bytes[body_start + 4],
                    bytes[body_start + 5],
                    bytes[body_start + 6],
                    bytes[body_start + 7],
                ]);
                byte_rate = u32::from_le_bytes([
                    bytes[body_start + 8],
                    bytes[body_start + 9],
                    bytes[body_start + 10],
                    bytes[body_start + 11],
                ]);
                bits_per_sample = u16::from_le_bytes([bytes[body_start + 14], bytes[body_start + 15]]);
            } else if id == b"data" {
                data_size = sz as u32;
            }
            let step = 8 + sz + (sz % 2);
            if step == 0 || pos + step > bytes.len() {
                break;
            }
            pos += step;
        }
        if sample_rate > 0 {
            meta.push(("Sample Rate".to_string(), format!("{} Hz", sample_rate)));
            meta.push(("Channels".to_string(), if channels == 1 { "Mono (1)".to_string() } else if channels == 2 { "Stereo (2)".to_string() } else { channels.to_string() }));
            meta.push(("Bit Depth".to_string(), format!("{}-bit PCM", bits_per_sample)));
            if byte_rate > 0 && data_size > 0 {
                let secs = data_size as f64 / byte_rate as f64;
                meta.push(("Duration".to_string(), format_duration_secs(secs)));
            }
        }
        return meta;
    }

    // FLAC STREAMINFO
    if bytes.len() >= 26 && bytes.starts_with(b"fLaC") {
        let raw_sr_ch_bps = u64::from_be_bytes([
            bytes[18], bytes[19], bytes[20], bytes[21], bytes[22], bytes[23], bytes[24], bytes[25],
        ]);
        let sample_rate = ((raw_sr_ch_bps >> 44) & 0xFFFFF) as u32;
        let channels = (((raw_sr_ch_bps >> 41) & 0x7) + 1) as u8;
        let bps = (((raw_sr_ch_bps >> 36) & 0x1F) + 1) as u8;
        let total_samples = raw_sr_ch_bps & 0xFFFFFFFFF;
        if sample_rate > 0 {
            meta.push(("Sample Rate".to_string(), format!("{} Hz", sample_rate)));
            meta.push(("Channels".to_string(), channels.to_string()));
            meta.push(("Bit Depth".to_string(), format!("{}-bit", bps)));
            if total_samples > 0 {
                meta.push(("Duration".to_string(), format_duration_secs(total_samples as f64 / sample_rate as f64)));
            }
        }
        return meta;
    }

    // MP3 ID3
    if bytes.len() >= 10 && bytes.starts_with(b"ID3") {
        let major = bytes[3];
        let rev = bytes[4];
        meta.push(("ID3 Tag".to_string(), format!("ID3v2.{}.{}", major, rev)));
        let tag_size = (((bytes[6] as usize) & 0x7F) << 21)
            | (((bytes[7] as usize) & 0x7F) << 14)
            | (((bytes[8] as usize) & 0x7F) << 7)
            | ((bytes[9] as usize) & 0x7F);
        let end = (10 + tag_size).min(bytes.len());
        let mut pos = 10usize;
        if major >= 3 {
            while pos + 10 <= end {
                let frame_id = &bytes[pos..pos + 4];
                if frame_id == [0, 0, 0, 0] || !frame_id.iter().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit()) {
                    break;
                }
                let fsize = if major == 4 {
                    (((bytes[pos + 4] as usize) & 0x7F) << 21)
                        | (((bytes[pos + 5] as usize) & 0x7F) << 14)
                        | (((bytes[pos + 6] as usize) & 0x7F) << 7)
                        | ((bytes[pos + 7] as usize) & 0x7F)
                } else {
                    u32::from_be_bytes([bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]]) as usize
                };
                if fsize == 0 || pos + 10 + fsize > end {
                    break;
                }
                let label = match frame_id {
                    b"TIT2" => Some("Title"),
                    b"TPE1" => Some("Artist"),
                    b"TALB" => Some("Album"),
                    b"TYER" | b"TDRC" => Some("Year"),
                    _ => None,
                };
                if let Some(lbl) = label {
                    let payload = &bytes[pos + 10..pos + 10 + fsize];
                    if payload.len() > 1 {
                        let txt = if payload[0] == 0 || payload[0] == 3 {
                            String::from_utf8_lossy(&payload[1..]).trim_end_matches('\0').trim().to_string()
                        } else {
                            String::new()
                        };
                        if !txt.is_empty() {
                            meta.push((lbl.to_string(), txt));
                        }
                    }
                }
                pos += 10 + fsize;
            }
        }
        return meta;
    }

    // OGG
    if bytes.starts_with(b"OggS") {
        let scan_end = bytes.len().min(256);
        if bytes[..scan_end].windows(8).any(|w| w == b"OpusHead") {
            meta.push(("Codec".to_string(), "Opus".to_string()));
        } else if bytes[..scan_end].windows(7).any(|w| w == b"\x01vorbis") {
            meta.push(("Codec".to_string(), "Vorbis".to_string()));
        }
        return meta;
    }

    // MP4 / M4A / MOV
    if bytes.len() >= 12 && &bytes[4..8] == b"ftyp" {
        let brand = String::from_utf8_lossy(&bytes[8..12]).trim().to_string();
        meta.push(("Container Brand".to_string(), brand));
        return meta;
    }

    // PDF
    if bytes.starts_with(b"%PDF-") {
        let ver_end = bytes.len().min(16);
        let ver_line = String::from_utf8_lossy(&bytes[5..ver_end]);
        let ver = ver_line.lines().next().unwrap_or("").trim().to_string();
        if !ver.is_empty() {
            meta.push(("PDF Version".to_string(), ver));
        }
        let scan_slice = &bytes[..bytes.len().min(STRINGS_SCAN_LIMIT)];
        let page_hits = scan_slice
            .windows(10)
            .filter(|w| *w == b"/Type /Pag" || *w == b"/Type/Page")
            .count();
        let pages_hits = scan_slice
            .windows(12)
            .filter(|w| *w == b"/Type /Pages" || *w == b"/Type/Pages ")
            .count();
        let est_pages = page_hits.saturating_sub(pages_hits);
        if est_pages > 0 {
            meta.push(("Pages (est.)".to_string(), est_pages.to_string()));
        }
        let encrypted = scan_slice.windows(8).any(|w| w == b"/Encrypt");
        meta.push(("Encrypted".to_string(), if encrypted { "Yes".to_string() } else { "No".to_string() }));
        return meta;
    }

    // ZIP local file headers
    if bytes.starts_with(b"PK\x03\x04") {
        let mut names: Vec<String> = Vec::new();
        let mut total_entries = 0usize;
        let scan_limit = bytes.len().min(STRINGS_SCAN_LIMIT);
        let mut pos = 0usize;
        while pos + 30 <= scan_limit {
            if &bytes[pos..pos + 4] == b"PK\x03\x04" {
                total_entries += 1;
                let name_len = u16::from_le_bytes([bytes[pos + 26], bytes[pos + 27]]) as usize;
                let extra_len = u16::from_le_bytes([bytes[pos + 28], bytes[pos + 29]]) as usize;
                let comp_sz = u32::from_le_bytes([bytes[pos + 18], bytes[pos + 19], bytes[pos + 20], bytes[pos + 21]]) as usize;
                let name_start = pos + 30;
                if name_start + name_len <= scan_limit && names.len() < 15 && name_len > 0 {
                    names.push(String::from_utf8_lossy(&bytes[name_start..name_start + name_len]).to_string());
                }
                let jump = 30usize.saturating_add(name_len).saturating_add(extra_len).saturating_add(comp_sz);
                if comp_sz > 0 && pos.saturating_add(jump) <= scan_limit {
                    pos += jump;
                    continue;
                }
            }
            pos += 1;
        }
        if total_entries > 0 {
            meta.push(("Archive Entries".to_string(), total_entries.to_string()));
        }
        if !names.is_empty() {
            meta.push(("First Entries".to_string(), names.join(", ")));
        }
        return meta;
    }

    // SQLite
    if bytes.len() >= 100 && bytes.starts_with(b"SQLite format 3\0") {
        let raw_page = u16::from_be_bytes([bytes[16], bytes[17]]);
        let page_size = if raw_page == 1 { 65536u32 } else { raw_page as u32 };
        meta.push(("Page Size".to_string(), format!("{} bytes", page_size)));
        return meta;
    }

    // ELF
    if bytes.len() >= 20 && bytes.starts_with(b"\x7fELF") {
        let bits = match bytes[4] {
            1 => "32-bit",
            2 => "64-bit",
            _ => "Unknown",
        };
        let endian = match bytes[5] {
            1 => "Little Endian",
            2 => "Big Endian",
            _ => "Unknown",
        };
        meta.push(("Class".to_string(), bits.to_string()));
        meta.push(("Endianness".to_string(), endian.to_string()));
        return meta;
    }

    // PE
    if bytes.len() >= 64 && bytes.starts_with(b"MZ") {
        let pe_off = u32::from_le_bytes([bytes[60], bytes[61], bytes[62], bytes[63]]) as usize;
        if pe_off + 6 <= bytes.len() && &bytes[pe_off..pe_off + 4] == b"PE\0\0" {
            let machine = u16::from_le_bytes([bytes[pe_off + 4], bytes[pe_off + 5]]);
            let arch = match machine {
                0x8664 => "x86_64 (64-bit)",
                0x014c => "x86 (32-bit)",
                0xAA64 => "ARM64",
                _ => "Other",
            };
            meta.push(("Architecture".to_string(), arch.to_string()));
        }
        return meta;
    }

    if media_kind == "binary" {
        meta.push(("Classification".to_string(), "Raw Binary / Non-UTF8".to_string()));
    }
    meta
}

fn extract_hex_rows(bytes: &[u8], max_bytes: usize) -> Vec<HexRow> {
    let slice = &bytes[..bytes.len().min(max_bytes)];
    slice
        .chunks(16)
        .enumerate()
        .map(|(row_idx, chunk)| {
            let offset = format!("{:08x}", row_idx * 16);
            let mut hex_parts = Vec::with_capacity(16);
            let mut ascii = String::with_capacity(16);
            for (i, &b) in chunk.iter().enumerate() {
                if i == 8 {
                    hex_parts.push(String::new());
                }
                hex_parts.push(format!("{:02x}", b));
                ascii.push(if (0x20..=0x7E).contains(&b) { b as char } else { '.' });
            }
            HexRow {
                offset,
                hex: hex_parts.join(" "),
                ascii,
            }
        })
        .collect()
}

fn extract_printable_strings(bytes: &[u8], min_len: usize, max_count: usize) -> Vec<String> {
    let slice = &bytes[..bytes.len().min(STRINGS_SCAN_LIMIT)];
    let mut out = Vec::new();
    let mut current = Vec::new();

    for &b in slice {
        if (0x20..=0x7E).contains(&b) || b == b'\t' {
            current.push(b);
        } else {
            if current.len() >= min_len {
                out.push(String::from_utf8_lossy(&current).into_owned());
                if out.len() >= max_count {
                    return out;
                }
            }
            current.clear();
        }
    }
    if current.len() >= min_len && out.len() < max_count {
        out.push(String::from_utf8_lossy(&current).into_owned());
    }
    out
}

pub fn inspect_binary_file(path: &Path) -> Result<BinaryInspection, String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    let file_size_bytes = metadata.len();
    let filename = path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown".to_string());
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();

    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let (media_kind, mime_type, format_label) = detect_format_info(&bytes, &ext);
    let magic_hex = bytes
        .iter()
        .take(12)
        .map(|b| format!("{:02X}", b))
        .collect::<Vec<_>>()
        .join(" ");
    let sha256 = compute_sha256_hex(&bytes);
    let entropy = compute_shannon_entropy(&bytes);
    let parsed_meta = parse_binary_metadata(&bytes, media_kind, format_label);

    let supports_preview = matches!(media_kind, "image" | "audio" | "video" | "pdf");
    let preview_too_large = supports_preview && file_size_bytes > MAX_INLINE_MEDIA_BYTES;
    let preview_base64 = if supports_preview && !preview_too_large {
        Some(encode_base64(&bytes))
    } else {
        None
    };

    let hex_rows = extract_hex_rows(&bytes, HEX_DUMP_LIMIT);
    let strings = extract_printable_strings(&bytes, 4, MAX_EXTRACTED_STRINGS);

    Ok(BinaryInspection {
        filename,
        media_kind: media_kind.to_string(),
        mime_type: mime_type.to_string(),
        format_label: format_label.to_string(),
        file_size_bytes,
        file_size_formatted: format_file_size(file_size_bytes),
        magic_hex,
        sha256,
        entropy,
        metadata: parsed_meta,
        preview_base64,
        preview_too_large,
        hex_rows,
        strings,
    })
}

