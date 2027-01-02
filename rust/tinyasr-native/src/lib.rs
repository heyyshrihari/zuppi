//! The whole surface Kotlin and Swift see of TinyASR: load one model pack, run one session at a time.
//!
//! A `Session` borrows its `Models`. Both live on one thread of their own, so that the borrow needs neither unsafe code
//! nor a leak, and closing the recognizer really frees its memory. Calls wait for that thread's answer: make them from
//! a background thread.

use std::sync::mpsc::{Receiver, Sender, channel};
use std::thread::JoinHandle;
use std::time::Instant;

use tinyasr::{Event, Models, Options, Session, Word};

uniffi::setup_scaffolding!();

/// What the recognizer expects: 16-bit little-endian mono samples at this rate.
#[uniffi::export]
pub fn sample_rate() -> u32 {
    tinyasr::SAMPLE_RATE
}

/// Version of the engine API and of the model formats it reads.
#[uniffi::export]
pub fn engine_version() -> u32 {
    tinyasr::version()
}

/// The messages are for diagnostics and never hold recognized text.
#[derive(Debug, Clone, PartialEq, uniffi::Error)]
#[uniffi(flat_error)]
pub enum SpeechError {
    /// A model file is missing, damaged or of an unknown version.
    Model(String),
    Language(String),
    NoSession,
    /// The engine failed in an unexpected way. This recognizer is of no further use.
    Crashed,
}

impl std::fmt::Display for SpeechError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SpeechError::Model(reason) => write!(f, "model: {reason}"),
            SpeechError::Language(reason) => write!(f, "language: {reason}"),
            SpeechError::NoSession => f.write_str("no active session"),
            SpeechError::Crashed => f.write_str("the engine crashed"),
        }
    }
}

impl std::error::Error for SpeechError {}

#[derive(Debug, Clone, PartialEq, uniffi::Record)]
pub struct SpeechWord {
    pub text: String,
    /// Written without a space before it.
    pub join: bool,
}

#[derive(Debug, Clone, PartialEq, uniffi::Enum)]
pub enum SpeechEvent {
    /// Final words, after all earlier ones.
    Commit { words: Vec<SpeechWord> },
    /// Replaces all final words of the session.
    Replace { words: Vec<SpeechWord> },
    /// Provisional words, replacing the previous provisional ones.
    Partial { words: Vec<SpeechWord> },
}

type Answer = Result<Vec<SpeechEvent>, SpeechError>;

enum Request {
    Start(String),
    Push(Vec<u8>),
    Finish,
    Cancel,
}

#[derive(uniffi::Object)]
pub struct Recognizer {
    languages: Vec<String>,
    /// None only while being dropped.
    requests: Option<Sender<(Request, Sender<Answer>)>>,
    thread: Option<JoinHandle<()>>,
}

#[uniffi::export]
impl Recognizer {
    /// Loads an uncompressed `.tzf` pack and the uncompressed Silero VAD `.onnx`. `threads` are used for the bigger
    /// steps.
    #[uniffi::constructor]
    pub fn new(asr_path: String, vad_path: String, threads: u32) -> Result<Self, SpeechError> {
        let mut models = Models::load_file(asr_path, vad_path).map_err(|reason| SpeechError::Model(reason.into()))?;
        models.set_threads(threads as usize);
        let languages = models.langs().into_iter().map(String::from).collect();
        let (requests, inbox) = channel();
        let thread = std::thread::Builder::new()
            .name("tinyasr".into())
            .spawn(move || serve(&models, &inbox))
            .map_err(|_| SpeechError::Crashed)?;
        Ok(Self { languages, requests: Some(requests), thread: Some(thread) })
    }

    pub fn languages(&self) -> Vec<String> {
        self.languages.clone()
    }

    /// Starts a session, discarding any unfinished one.
    pub fn start(&self, language: String) -> Result<(), SpeechError> {
        self.ask(Request::Start(language)).map(|_| ())
    }

    /// Feeds 16-bit little-endian samples and returns the events they caused.
    pub fn push(&self, pcm: Vec<u8>) -> Answer {
        self.ask(Request::Push(pcm))
    }

    /// Finalizes the remaining words and ends the session.
    pub fn finish(&self) -> Answer {
        self.ask(Request::Finish)
    }

    /// Ends the session without producing text.
    pub fn cancel(&self) -> Result<(), SpeechError> {
        self.ask(Request::Cancel).map(|_| ())
    }
}

impl Recognizer {
    fn ask(&self, request: Request) -> Answer {
        let (answer, answered) = channel();
        // Both fail only when the thread is gone.
        self.requests
            .as_ref()
            .and_then(|requests| requests.send((request, answer)).ok())
            .ok_or(SpeechError::Crashed)?;
        answered.recv().map_err(|_| SpeechError::Crashed)?
    }
}

impl Drop for Recognizer {
    fn drop(&mut self) {
        // Ends the thread's loop. Waiting for it means that the memory is free before another model is loaded.
        self.requests = None;
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

fn serve(models: &Models, inbox: &Receiver<(Request, Sender<Answer>)>) {
    let mut session: Option<Session> = None;
    for (request, answer) in inbox {
        let result = match request {
            Request::Start(language) => {
                let started = Instant::now();
                let clock = Box::new(move || started.elapsed().as_secs_f64());
                session = None;
                Session::new(models, &language, Options { clock: Some(clock), ..Options::default() })
                    .map(|new| session = Some(new))
                    .map(|()| Vec::new())
                    .map_err(SpeechError::Language)
            }
            Request::Push(pcm) => {
                session.as_mut().ok_or(SpeechError::NoSession).map(|s| s.push(&samples(&pcm))).map(events)
            }
            Request::Finish => session.take().ok_or(SpeechError::NoSession).map(|mut s| s.finish()).map(events),
            Request::Cancel => {
                session = None;
                Ok(Vec::new())
            }
        };
        // Nobody is waiting any more: nothing to do.
        let _ = answer.send(result);
    }
}

fn samples(pcm: &[u8]) -> Vec<f32> {
    pcm.as_chunks().0.iter().map(|b| f32::from(i16::from_le_bytes(*b)) / 32768.0).collect()
}

fn events(events: Vec<Event>) -> Vec<SpeechEvent> {
    events
        .into_iter()
        .filter_map(|event| match event {
            Event::Commit(new) => Some(SpeechEvent::Commit { words: words(new) }),
            Event::Replace(all) => Some(SpeechEvent::Replace { words: words(all) }),
            Event::Partial { open, tail } => {
                Some(SpeechEvent::Partial { words: words(open.into_iter().chain(tail).collect()) })
            }
            // Diagnostics.
            Event::Eou { .. } => None,
        })
        .collect()
}

fn words(words: Vec<Word>) -> Vec<SpeechWord> {
    words.into_iter().map(|Word { text, join, .. }| SpeechWord { text, join }).collect()
}
