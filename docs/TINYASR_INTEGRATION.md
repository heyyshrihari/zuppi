# TinyASR integration

Checked on 31 December 2026.

## Pinned versions

| What                                                                                  | Revision                                                                 |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Engine, [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr)                       | `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (29 Dec 2026), API version 10 |
| Models, [TelegramMessenger/TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) | `0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239`                               |
| Rust / wasm-bindgen                                                                   | 1.101.0 / 0.2.132                                                        |

The engine source is vendored in `rust/vendor/tinyasr` because a Cargo git dependency would clone about 2 GB of model history. `scripts/vendor-tinyasr.mjs` downloads exactly the pinned files and verifies each against its git object id.

## License

- The repository was GPL-3.0 until commit `ded454fb883c967cbb970a866170ada4b7f85fc9` ("License update from GPL-v3 to Apache 2.0", 29 Dec 2026). At the pinned revision `LICENSE`, `Cargo.toml` and the README all say Apache-2.0, and the README includes the model files.
- The crates.io package `tinyasr 0.1.0` was published on 16 Dec 2026, before that change, and is GPL-3.0-or-later. **This project does not use it.** Do not replace the vendored source with the crate.
- The Hugging Face model repository says Apache-2.0.

**Decision:** this project relies on the Apache-2.0 license that TinyASR publishes at the pinned revision. That license text, the notices and the exact source are included here, and the complete source of this project is public. The license change is recent and the repository contains contributions from several people; if TinyASR ever changes its statement, this decision has to be reviewed. This is a project decision, not legal advice.

## API used

There is no official JavaScript package. `rust/tinyasr-wasm` is a small adapter without unsafe code:

| Adapter                            | TinyASR                                    |
| ---------------------------------- | ------------------------------------------ |
| `new Engine(asr, vad)`             | `Models::load(Files { asr, vad })`         |
| `languages()`                      | `Models::langs()`                          |
| `start(language)`                  | `Session::new(&models, language, options)` |
| `push(samples)`                    | `Session::push(&[f32])`, 16 kHz mono       |
| `finish()`                         | `Session::finish()`                        |
| `new LanguageDetector(model, vad)` | `lid::Model::from_bytes`, `set_vad`        |
| `detect(samples, candidates)`      | `lid::Model::speech`, `detect`             |
| `cancel()`                         | drops the session                          |

- `Session` borrows `Models`, so the adapter leaks the models once per worker to get a `'static` borrow. Ending the worker frees them.
- A session takes exactly one language. Events are `Commit`, `Partial`, `Replace` and `Eou`; the published docs also mention `Language`, which no longer exists. `Replace` only occurs with the optional paragraph model, which is not used.
- WebAssembly has no clock, so the adapter passes `performance.now()`. The engine uses it to limit repeated decoding on slow devices.
- Everything runs on one thread. No `SharedArrayBuffer` or special headers are needed.

Two binaries are built, with and without relaxed SIMD. The worker picks one by feature detection.

## Models

English uses `en-es-it-pt`. Compared with `en-ru-uk` on five synthetic clips, the text was equivalent (they differed by one comma), and the pack is smaller and faster.

| File                 | Download     | Unpacked     | SHA-256                                                            |
| -------------------- | ------------ | ------------ | ------------------------------------------------------------------ |
| `en-es-it-pt.tzf.gz` | 32,201,841 B | 36,923,569 B | `7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20` |
| `silero_vad.onnx.gz` | 1,936,861 B  | 2,204,103 B  | `4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13` |
| `hi-mr-ur.tzf.gz`    | 31,845,582 B | 42,916,681 B | `e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed` |
| `ta-te-kn-ml.tzf.gz` | 38,749,394 B | 43,324,246 B | `650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853` |
| `tinylid.bin.gz`     | 3,877,996 B  | 4,443,098 B  | `40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876` |

The checksums come from the repository's LFS metadata and match the downloaded files. Files are verified after download and again each time they are read from the cache; a damaged entry is downloaded again.

The last file detects the language. It is downloaded with the second language.

The desktop app contains the two files for English, so that it works at once and offline. `apps/desktop/build.mjs` downloads and verifies them while building, and the app checks them again when it loads them. They are published under the Apache License 2.0 (TinyASR) and the MIT License (Silero VAD); both texts are in `THIRD_PARTY_NOTICES.md`.

To add a language: add its pack to `packages/asr/src/registry.ts`, test it, then add it to `LANGUAGES`. The packs already contain Marathi, Urdu, Tamil, Kannada and Malayalam, which have not been tested here.

## Language detection

A session recognizes exactly one language. With Auto-detect, the worker decides which (`language-choice.ts`):

1. It starts with the language of the last recording, so that words appear at once.
2. It keeps the audio in memory and asks the detector after 1, 2, 5, 10 and 20 seconds of speech, pauses not counted. The less speech, the surer the answer has to be (85%, 75%, then 60%). These values come from TinyASR's own demo.
3. If it is another language, the recording so far is recognized again in that one.
4. Once it is sure after about 5 seconds, the language stays and the kept audio is dropped.
5. A recording that ends earlier is decided at its end, if the answer is at least 40% likely. Otherwise the first guess stays.

**Only the user's languages are candidates.** [Research on dictation](https://arxiv.org/pdf/2001.11019) shows that this prior knowledge makes detection much better, and cloud services such as [Azure](https://learn.microsoft.com/azure/ai-services/speech-service/language-identification) ask for a short candidate list too. Measured on 15 synthetic sentences:

| Candidates                           | After 1 s | After 2 s | After 3 s |
| ------------------------------------ | --------- | --------- | --------- |
| English, Hindi, Telugu (9 sentences) | 9 of 9    | 9 of 9    | 9 of 9    |
| All six (15 sentences)               | 14 of 15  | 14 of 15  | 15 of 15  |

One check takes 10 to 40 ms. Real speech, accents and noise will give lower numbers.

## Measurements

MacBook with Apple M4 and 16 GB, macOS 26.5, Electron 45.8.3, synthetic speech. Single measurements for orientation, not guarantees.

| Measurement                                                                      | Result                   |
| -------------------------------------------------------------------------------- | ------------------------ |
| Model download, check and load                                                   | 5.4 s on this connection |
| App launch to ready, model cached                                                | 0.6 s                    |
| Click to recording                                                               | 30 ms                    |
| First words after speech begins                                                  | about 0.3 s              |
| Stop to text on the clipboard (short sentence, 3 runs)                           | 0.20 to 0.22 s           |
| Longest interface frame while dictating                                          | 18 ms                    |
| Engine speed, 141 s of speech pushed as fast as possible (Node.js, relaxed SIMD) | 2.5 times real time      |
| Engine memory during that run                                                    | 87 MiB, constant         |
| Gain from relaxed SIMD (10 s clip)                                               | about 25% less time      |
| Auto-detect with three languages: switching it on                                | 0.8 s                    |
| Auto-detect: stop to text on the clipboard                                       | 0.25 to 0.27 s           |
| Memory of the app's page: English only, then three languages                     | 440 MB, 750 MB           |
