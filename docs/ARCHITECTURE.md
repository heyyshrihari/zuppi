# Architecture

One React page does all the work in the browser and in Electron. Electron adds the global shortcuts, the tray, the floating indicator, native clipboard access and, on macOS, a clipboard history.

```text
packages/core     state machine, transcript reducer, DictationController, desktop contract, branding, CSP
packages/audio    AudioWorklet capture, mono mixing, resampler
packages/asr      model registry, download and cache, worker protocol, worker, engine client, built WASM
apps/client       React UI, used by both products
apps/desktop      Electron main process, preload scripts, native clipboard module, packaging
rust/tinyasr-wasm wasm-bindgen adapter
rust/tinyasr-native Kotlin and Swift bindings (UniFFI)
rust/vendor       pinned TinyASR source
```

## Audio path

```text
microphone → AudioWorklet (mono, 2048-frame chunks) → main thread (level meter)
           → Web Worker: resampler to 16 kHz → TinyASR → events
           → transcript reducer → DictationController → clipboard
```

- Channels are averaged to mono in the worklet. Chunks are transferred, not copied.
- The resampler is a polyphase windowed-sinc filter that keeps its state between chunks. Its output does not depend on chunk boundaries.
- On stop, the worklet hands over its last partial chunk before the microphone is released and the engine finishes, so the end of a sentence is not lost.

With several languages, the worker holds one engine per model pack and decides on the language of each recording. See "Language detection" in [TINYASR_INTEGRATION.md](TINYASR_INTEGRATION.md#language-detection).

## Control

`DictationController` owns the flow and depends only on interfaces (`packages/core/src/ports.ts`), so tests run it without a browser. `machine.ts` lists every allowed transition; anything else is ignored. That makes double starts and double stops safe.

Every recording is a session object. Callbacks and awaited results compare themselves with the current session and drop out if it changed, so an old transcript can never be copied after a new recording began.

If the engine fails, its worker is terminated and the next attempt starts a new one from the cached model. A WebAssembly trap leaves memory in an unknown state, so nothing is reused.

## Desktop

- The renderer is served from the package through `app://bundle`, with the security policy as a response header.
- The page sees only `window.desktop` (`DesktopApi` in `packages/core/src/desktop.ts`). Each call is checked for its sender and its argument.
- Dictation keeps running in the hidden main window: background throttling is off, and audio may start without a click in the page because the shortcut is not a page gesture.
- `ShortcutManager` owns the shortcut that starts and stops, and the optional one that only stops. The second is registered only during a recording, except on Linux.
- `RecordingPower` keeps the computer awake during a recording, and ends the recording when the computer sleeps or is locked.
- The indicator is a separate window that takes neither focus nor clicks. It is hidden while the main window is focused.

## Clipboard history

`native/pasteboard.m` exposes the change count, types and text of the clipboard. `ClipboardMonitor` decides when to read, `ClipboardHistory` in `packages/core` keeps the five entries, and `history-service.ts` connects them to Electron. The page and the menu bar receive previews and refer to entries by number. The reasons are in [CLIPBOARD_HISTORY.md](CLIPBOARD_HISTORY.md).

## Appearance

Components use only the tokens in `apps/client/src/tokens.css`, where each color is a `light-dark()` pair. On the desktop, the main process sets `nativeTheme.themeSource`, which switches pages, menus and window frames together, and saves the choice in `settings.json`. In browsers, `data-theme` on the root element does it, set by `public/theme.js` before the first paint. Dark is the default (`DEFAULT_THEME` in `packages/core/src/desktop.ts`, repeated in `theme.js`). The reasons behind the design are in [DESIGN.md](DESIGN.md).

## Renaming the app

Edit `packages/core/branding.json` and rebuild. The UI, page title, menus, tray, permission prompt and installers all read it. Do not change `appId` after a release: it locates the user's settings and downloaded model. The icon is `apps/client/public/icon.svg`; run `node scripts/make-icons.mjs` after changing it.
