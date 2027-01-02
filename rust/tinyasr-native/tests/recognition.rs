//! Runs the real models on the recordings of `pnpm fixtures`. Without them, as on a fresh clone, the tests are skipped.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::Instant;

use tinyasr_native::{Recognizer, SpeechError, SpeechEvent, SpeechWord, sample_rate};

const VAD: &str = "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13";
const ENGLISH: &str = "7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20";
const HINDI: &str = "e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed";

fn fixtures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.fixtures")
}

/// Unpacks a model once and returns its path.
fn model(sha256: &str) -> Option<String> {
    let packed = fs::read(fixtures().join("models").join(sha256)).ok()?;
    let path = Path::new(env!("CARGO_TARGET_TMPDIR")).join(format!("{sha256}-{:?}", std::thread::current().id()));
    let mut bytes = Vec::new();
    flate2::read::GzDecoder::new(&packed[..]).read_to_end(&mut bytes).unwrap();
    fs::write(&path, bytes).unwrap();
    Some(path.to_str().unwrap().into())
}

fn recognizer(asr: &str) -> Option<Recognizer> {
    let recognizer = Recognizer::new(model(asr)?, model(VAD)?, 2).unwrap();
    Some(recognizer)
}

/// 16-bit samples at the engine's rate.
fn recording(name: &str) -> Option<Vec<u8>> {
    let wav = fs::read(fixtures().join(format!("{name}.wav"))).ok()?;
    let rate = u32::from_le_bytes(wav[24..28].try_into().unwrap());
    let data = wav.windows(4).position(|w| w == b"data").unwrap() + 8;
    let samples: Vec<f32> =
        wav[data..].as_chunks().0.iter().map(|b| f32::from(i16::from_le_bytes(*b)) / 32768.0).collect();
    let samples = tinyasr::lid::resample(&samples, rate, sample_rate());
    Some(samples.iter().flat_map(|s| ((s * 32767.0) as i16).to_le_bytes()).collect())
}

fn transcribe(recognizer: &Recognizer, language: &str, pcm: &[u8]) -> String {
    recognizer.start(language.into()).unwrap();
    let mut text: Vec<SpeechWord> = Vec::new();
    let mut take = |events: Vec<SpeechEvent>| {
        for event in events {
            match event {
                SpeechEvent::Commit { words } => text.extend(words),
                SpeechEvent::Replace { words } => text = words,
                SpeechEvent::Partial { .. } => {}
            }
        }
    };
    // A tenth of a second at a time, as from a microphone.
    for chunk in pcm.chunks(3200) {
        take(recognizer.push(chunk.to_vec()).unwrap());
    }
    take(recognizer.finish().unwrap());
    text.iter().map(|w| if w.join { w.text.clone() } else { format!(" {}", w.text) }).collect::<String>().trim().into()
}

fn plain(text: &str) -> String {
    text.to_lowercase().chars().filter(|c| c.is_ascii_lowercase() || *c == ' ').collect()
}

#[test]
fn transcribes_english() {
    let Some(recognizer) = recognizer(ENGLISH) else { return };
    assert_eq!(recognizer.languages(), ["en", "es", "it", "pt"]);
    for (name, expected) in [
        ("short", "please send the updated project report to the marketing team before friday"),
        ("pauses", "i will review the design today then we can discuss the budget tomorrow morning"),
        ("slow", "the meeting starts at noon in the main conference room"),
    ] {
        let pcm = recording(name).unwrap();
        let started = Instant::now();
        assert_eq!(plain(&transcribe(&recognizer, "en", &pcm)), expected);
        let speed = pcm.len() as f32 / 32_000.0 / started.elapsed().as_secs_f32();
        println!("{name}: {speed:.0} times real time");
    }
    assert_eq!(transcribe(&recognizer, "en", &vec![0; 96_000]), "", "silence");
}

#[test]
fn transcribes_hindi() {
    let Some(recognizer) = recognizer(HINDI) else { return };
    let text = transcribe(&recognizer, "hi", &recording("hindi").unwrap());
    assert!(text.chars().filter(|c| ('\u{900}'..='\u{97f}').contains(c)).count() > 20, "{text}");
}

#[test]
fn starts_clean_after_a_cancelled_session() {
    let Some(recognizer) = recognizer(ENGLISH) else { return };
    let pcm = recording("short").unwrap();
    recognizer.start("en".into()).unwrap();
    recognizer.push(pcm[..64_000].to_vec()).unwrap();
    recognizer.cancel().unwrap();
    assert_eq!(recognizer.push(vec![0; 320]), Err(SpeechError::NoSession));
    assert_eq!(recognizer.finish(), Err(SpeechError::NoSession));
    assert!(plain(&transcribe(&recognizer, "en", &pcm)).starts_with("please send"));
}

#[test]
fn explains_what_is_wrong() {
    assert!(matches!(Recognizer::new("/nowhere".into(), "/nowhere".into(), 1), Err(SpeechError::Model(_))));
    let Some(recognizer) = recognizer(ENGLISH) else { return };
    assert!(matches!(recognizer.start("te".into()), Err(SpeechError::Language(_))));
    assert!(matches!(recognizer.start(String::new()), Err(SpeechError::Language(_))));
}
