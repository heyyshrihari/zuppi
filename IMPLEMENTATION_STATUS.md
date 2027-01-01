# Implementation status

Last updated: 1 January 2027. The Mac app and the web version are complete, with six languages and automatic detection. The design is described in `docs/DESIGN.md`. The macOS app also has a clipboard history; see `docs/CLIPBOARD_HISTORY.md`.

## Before offering a download

**Signing:** public macOS builds need an Apple Developer ID and notarization. Current builds are signed ad hoc.

## Verified by automated tests

| Check                                                     | Result                                                                                                     |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`, `pnpm lint`, `cargo clippy -D warnings` | clean                                                                                                      |
| `pnpm test`                                               | 213 passed, including the real models for English, Hindi, Telugu and Spanish                               |
| `pnpm test:e2e`                                           | 29 passed: 14 Chromium, 1 Firefox, 1 WebKit, 12 Electron                                                   |
| Packaged app with its sandbox on                          | starts, loads the model, registers the shortcut, records, reads the clipboard history                      |
| Linux (Debian 12, ARM, X11)                               | unit and desktop tests passed; also dictated with the real system-wide shortcut pressed by another program |
| Installers                                                | the Windows installer and the Linux AppImage build; neither has been run                                   |
| Renamed build                                             | no trace of the old name                                                                                   |

The tests cover the real download, dictation to the clipboard, offline restart, corrupt cache, failed download, denied clipboard, denied microphone, silence, discarding, changing the shortcut, a separate stop shortcut, the guide for each system, staying awake while listening and stopping when locked, conflicts with macOS and other apps, the three themes, adding, detecting and removing a language, the clipboard history with real copies from another process, quitting while recording, a crashed page, and that the desktop app does not take focus while dictating.

## Not verified yet

- **A person using a real microphone.** All tests use synthetic speech. Accents, noise and distance from the microphone will affect accuracy.
- **Physically pressing the global shortcut.** Tests confirm that it is registered, and trigger the same action it triggers. macOS does not let the tests press system-wide keys.
- **The macOS microphone prompt**, and denying it. The tests replace the microphone.
- **Unplugging a microphone while recording.** Covered by a unit test only.
- **Real sleep or a real lock during a recording.** The tests only send the app the same signal.
- **Clipboard history with a real password manager, and with real sleep and screen lock.** Covered by tests that simulate them.
- **The clipboard alert of macOS.** Simulated with Apple's developer switch; it is not enforced on the development Mac.
- **Hindi, Telugu, Spanish, Italian and Portuguese with real speakers**, and how often detection is wrong with real voices.
- **Open at login.** Turning it on changes the system's login items, so the tests do not do it.
- **Windows.** The installer builds, but the app has never run there. The checks on GitHub will be the first test.
- **Linux on a real desktop**, with Wayland, a tray and a real microphone.
- **Macs with Intel chips.** The app contains the code for them.

## Known limitations

- `pnpm audit` reports issues in `electron-builder`'s own dependencies (`tar`, `minimatch`, `semver`). They run only while packaging and are not part of the app. Update when electron-builder does.
- macOS does not say when another app uses the same shortcut; then both react. The app refuses shortcuts of macOS itself and warns about popular ones. See "The shortcut" in `docs/DESIGN.md`.
- The clipboard history keeps plain text only, and only the last of several copies within half a second. See `docs/CLIPBOARD_HISTORY.md`.
- The web page itself does not load offline; only the model is cached.

## Next steps

1. Dictate with a real voice in the packaged app, using another app at the same time.
2. Sign the app with an Apple Developer ID, so that it can be offered as a download.
3. Test every language with real speakers.
4. A custom vocabulary (the engine supports it).
