//! The whole surface JavaScript sees of TinyASR: load one model pack, run one session at a time.
//!
//! Single-threaded by design. The engine must be owned by one Web Worker.

use js_sys::{Array, Object, Reflect};
use tinyasr::{Event, Files, Models, Options, SAMPLE_RATE, Session, Word, lid};
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
extern "C" {
    #[wasm_bindgen(js_namespace = performance, js_name = now)]
    fn performance_now() -> f64;
}

/// Version of the engine API and of the model formats it reads.
#[wasm_bindgen(js_name = engineVersion)]
pub fn engine_version() -> u32 {
    tinyasr::version()
}

#[wasm_bindgen]
pub struct Engine {
    // `Session` borrows `Models`. The models are leaked to get a `'static` borrow without unsafe code: a worker loads
    // one pack in its lifetime, and terminating the worker frees the whole WebAssembly memory.
    models: &'static Models,
    session: Option<Session<'static>>,
}

#[wasm_bindgen]
impl Engine {
    /// Loads an uncompressed `.tzf` pack and the uncompressed Silero VAD `.onnx`.
    #[wasm_bindgen(constructor)]
    pub fn new(asr: &[u8], vad: &[u8]) -> Result<Engine, JsError> {
        let models = Models::load(Files { asr, vad }).map_err(JsError::new)?;
        Ok(Engine { models: Box::leak(Box::new(models)), session: None })
    }

    pub fn languages(&self) -> Vec<String> {
        self.models.langs().into_iter().map(String::from).collect()
    }

    /// Starts a session, discarding any unfinished one.
    pub fn start(&mut self, language: &str) -> Result<(), JsError> {
        let options = Options { clock: Some(Box::new(|| performance_now() / 1000.0)), ..Options::default() };
        self.session = Some(Session::new(self.models, language, options).map_err(|e| JsError::new(&e))?);
        Ok(())
    }

    /// Feeds 16 kHz mono samples in [-1, 1] and returns the events they caused.
    pub fn push(&mut self, samples: &[f32]) -> Result<Array, JsError> {
        let session = self.session.as_mut().ok_or_else(no_session)?;
        Ok(session.push(samples).into_iter().map(event_to_js).collect())
    }

    /// Finalizes the remaining words and ends the session.
    pub fn finish(&mut self) -> Result<Array, JsError> {
        let mut session = self.session.take().ok_or_else(no_session)?;
        Ok(session.finish().into_iter().map(event_to_js).collect())
    }

    /// Ends the session without producing text.
    pub fn cancel(&mut self) {
        self.session = None;
    }
}

/// Tells which of a few languages is spoken.
#[wasm_bindgen]
pub struct LanguageDetector {
    model: lid::Model,
}

#[wasm_bindgen]
impl LanguageDetector {
    /// Loads the uncompressed `tinylid.bin` and Silero VAD, which leaves pauses and noise out of the decision.
    #[wasm_bindgen(constructor)]
    pub fn new(model: &[u8], vad: &[u8]) -> Result<LanguageDetector, JsError> {
        let mut model = lid::Model::from_bytes(model).map_err(JsError::new)?;
        model.set_vad(vad).map_err(JsError::new)?;
        Ok(LanguageDetector { model })
    }

    /// The likeliest of `candidates` in 16 kHz mono samples, its probability among them, and how many seconds of
    /// speech that is based on. Null without speech.
    pub fn detect(&self, samples: &[f32], candidates: Vec<String>) -> JsValue {
        let speech = self.model.speech(samples).unwrap_or_default();
        let candidates: Vec<&str> = candidates.iter().map(String::as_str).collect();
        let Some((language, probability)) = self.model.detect(&speech, &candidates) else { return JsValue::NULL };
        object(&[
            ("language", language.into()),
            ("probability", probability.into()),
            ("speechSeconds", (speech.len() as f32 / SAMPLE_RATE as f32).into()),
        ])
    }
}

fn no_session() -> JsError {
    JsError::new("no active session")
}

fn event_to_js(event: Event) -> JsValue {
    match event {
        Event::Commit(words) => object(&[("type", "commit".into()), ("words", words_to_js(words))]),
        Event::Replace(words) => object(&[("type", "replace".into()), ("words", words_to_js(words))]),
        Event::Partial { open, tail } => {
            object(&[("type", "partial".into()), ("open", words_to_js(open)), ("tail", words_to_js(tail))])
        }
        Event::Eou { at, p } => object(&[("type", "eou".into()), ("at", at.into()), ("probability", p.into())]),
    }
}

fn words_to_js(words: Vec<Word>) -> JsValue {
    let words = words.into_iter().map(|word| {
        object(&[
            ("text", word.text.into()),
            ("start", word.start.into()),
            ("end", word.end.into()),
            ("join", word.join.into()),
        ])
    });
    words.collect::<Array>().into()
}

fn object(fields: &[(&str, JsValue)]) -> JsValue {
    let object = Object::new();
    for (key, value) in fields {
        // Setting a data property on a fresh plain object cannot fail.
        let _ = Reflect::set(&object, &JsValue::from_str(key), value);
    }
    object.into()
}
