# Zuppi

**Just Don’t Type.**

Private voice dictation for Mac, Windows, Linux and the web. Speak, and the text is on your clipboard.

![Four windows: the start screen with the name and tagline, words appearing while listening, the finished text marked as copied, and the list of recently copied texts](docs/images/screenshots.png)

Press a shortcut in any app, say what you want to write, press it again, and paste. Speech is recognized on your own device: no account, no subscription, no audio sent to a server. It is free and open source, made to make everyday writing easier.

- **Works everywhere.** One global shortcut, in every app that accepts text.
- **Private.** Audio never leaves the device and is never saved. There is no tracking.
- **Your languages.** Choose one, or let the app detect which of yours you speak.
- **Works offline.** The desktop app brings English along. Other languages are one download of up to 43 MB each.
- **Fast.** About 0.2 seconds from stopping to copied text on an Apple M4, for a short sentence.
- **Clipboard history** (macOS). The last five texts you copied, one key away.

## Status

This is an early version. It works, and it has limits you should know:

- **Six languages:** English, Hindi, Telugu, Spanish, Italian and Portuguese. One language per recording; sentences that mix languages are not supported.
- The desktop app is used and tested mainly on **Macs with Apple silicon**. Windows and Linux versions can be built, but need testing by people who use them.
- There is **no ready-made download yet**, because the app is not signed with an Apple certificate. You build it yourself, as shown below.
- Accuracy has been tested with synthetic speech, not systematically with real speakers.

## Install

You need [Node.js](https://nodejs.org) 22.12 or newer, [pnpm](https://pnpm.io/installation) 10. On a Mac, also install Apple's Command Line Tools (`xcode-select --install`).

Clone this repository, open a terminal in its folder, and run:

```sh
pnpm install
pnpm build:desktop
```

The result is in `apps/desktop/release`:

- **Mac** (macOS 13 or newer): open the `.dmg` file and drag the app to Applications.
- **Windows** (10 or newer): open the `.exe` file.
- **Linux:** make the `.AppImage` file executable and open it.

## Use

1. Open the app once. English is ready at once; other languages are in Settings.
2. In any app, press <kbd>⌥</kbd> <kbd>D</kbd> and speak. The first time, macOS asks for the microphone. A small indicator shows that it is listening.
3. Press <kbd>⌥</kbd> <kbd>D</kbd> again. When the indicator says "Copied", paste with <kbd>⌘</kbd> <kbd>V</kbd>.

| To do this                   | Do this                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------- |
| Discard a recording          | <kbd>Esc</kbd> in the window, or **Discard Recording** in the menu bar                          |
| Copy an earlier text again   | <kbd>⌘</kbd> <kbd>Y</kbd> in the window, then <kbd>1</kbd> to <kbd>5</kbd>, or use the menu bar |
| Change the shortcut or theme | Settings. A shortcut can have several keys, such as <kbd>⌃</kbd> <kbd>⌥</kbd> <kbd>K</kbd>      |
| Stop with a different key    | Settings → Stop shortcut. Without one, the same shortcut starts and stops                       |
| See or change the keys       | The **?** button, or <kbd>⌘</kbd> <kbd>/</kbd>                                                  |
| See where your voice goes    | The **?** button, then **How it works**                                                         |

On Windows and Linux, the shortcut is <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>Space</kbd>, and you paste with <kbd>Ctrl</kbd> <kbd>V</kbd>.

Closing the window keeps the app in the menu bar. **The shortcut works only while the app is running**, so turn on **Open at login** in Settings.

### Languages

Turn on the languages you speak in Settings, then choose one below the microphone button, or **Auto-detect**. Auto-detect starts with the language of your last recording, listens to the first seconds and keeps to one language. It needs a second or two of speech: for very short phrases, choose the language yourself. The fewer languages are turned on, the more reliable it is.

While it is listening, the app keeps the screen on. If you close the lid or lock the computer, the recording stops and your words are kept.

**If the shortcut does nothing,** check that the app's icon is in the menu bar.

**If the shortcut also triggers another app,** choose a different one in Settings. macOS does not tell apps about such conflicts.

**If the microphone does not work,** turn the app on in System Settings → Privacy & Security → Microphone, then reopen it.

## Work on the website

`pnpm dev:site` shows the download page (`apps/website`) at <http://localhost:5174>. Pushing to `main` publishes it; see [Maintaining](docs/MAINTAINING.md#website).

## Android app

A native app with a floating button over other apps is in development and not published yet. See [Android app](docs/ANDROID.md).

## Try the web version

```sh
pnpm install
pnpm dev:web
```

Open <http://localhost:5173>. It runs in current versions of Chrome, Firefox and Safari. Browsers do not allow a shortcut that works in other apps, and some block automatic copying; there is a Copy button for that. The web version downloads its speech model (34 MB) at the start.

## How it works

The interface is written in React and shared by the Electron app and the web version. Speech recognition is [TinyASR](https://github.com/dkaraush/tinyasr), compiled from Rust to WebAssembly and running in a Web Worker.

- [Architecture](docs/ARCHITECTURE.md): the parts and how audio becomes text
- [Privacy](docs/PRIVACY.md): what is stored and every network request
- [Design](docs/DESIGN.md): the research and rules behind the interface
- [Speech engine](docs/TINYASR_INTEGRATION.md): versions, models, measurements
- [Clipboard history](docs/CLIPBOARD_HISTORY.md): how it works on macOS
- [Implementation status](IMPLEMENTATION_STATUS.md): what is tested and what is not

## Feedback and contributing

- **Something does not work, or you have an idea?** Open an issue. Please leave out private text.
- **Does it help you?** Use the "Share your experience" form under Issues. With your permission, we show it on the website.
- **Want to improve the code?** Pull requests are welcome; start with [CONTRIBUTING.md](CONTRIBUTING.md). Every change is reviewed by the maintainer before it is merged.
- **Found a security problem?** Follow [SECURITY.md](SECURITY.md).

## License

Free and open source under the [Apache License 2.0](LICENSE). You may use, change and share it, also commercially, if you keep the license and the notices.

It is built on [TinyASR](https://github.com/dkaraush/tinyasr), which is under the same license. All third-party licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
