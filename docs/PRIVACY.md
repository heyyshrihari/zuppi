# Privacy

Speech is turned into text on the user's device.

| Data                    | Where it goes                                                                                                                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Microphone audio        | Memory only, while recording. Never stored or sent.                                                                                                                                                                                                                                  |
| Transcript              | Memory only, until the next recording or until the app closes. Copied to the system clipboard when the user stops, if automatic copying is on, or when they press Copy.                                                                                                              |
| Copied text (macOS app) | The last five texts copied in any app and when they were copied, in memory only, until the app quits. Never stored or sent. Contents that other apps mark as secret, such as passwords from password managers, are not read. Can be cleared or turned off; turning it off erases it. |
| Speech model            | The desktop app contains English. Everything else is downloaded once per language, verified by SHA-256 and kept in the browser's or app's IndexedDB. Removable in Settings.                                                                                                          |
| Preferences             | Automatic copying, microphone, languages, the language of the last recording, whether the guide was shown and, in browsers, the theme are in local storage. The desktop shortcuts, the theme and the clipboard history switch are in `settings.json` in the app's data folder.       |

There are no accounts, analytics, crash reports or logs of speech or text.

## Network

The app only sends requests for its own files (web version) and for the model, to `huggingface.co` and its download hosts `*.hf.co`. The Content Security Policy enforces this list. As with any download, those hosts see the device's IP address.

## The website

The website sets no cookies and has no analytics. Its host, Vercel, and GitHub, which stores the installers, see the visitor's IP address. Its live demo is the web version of the app. The website explains all of this in plain words on `/privacy/` (`apps/website/privacy/index.html`); change both together.

## Permissions

- **Microphone:** used only between start and stop. A recording ends by itself after 30 minutes, and when the computer goes to sleep or, on macOS and Windows, is locked.
- **Clipboard:** written when text is copied. The macOS app also reads copied text for the clipboard history, unless it is turned off. The web version never reads the clipboard.

Other apps can read the system clipboard, and clipboard managers or Universal Clipboard may store or sync what is copied. That is outside this app's control.
