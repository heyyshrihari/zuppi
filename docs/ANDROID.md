# Android app

A native app in Kotlin (`apps/android`) with a floating button over other apps. Tap it, speak, tap again, and paste. Android 10 and newer, phones with 64-bit ARM processors.

It shares two things with the desktop app: the speech engine and its language files. Everything else is its own.

## Build

You need a JDK 21, [rustup](https://rustup.rs), and the Android SDK with `platforms;android-37.1`, `build-tools;36.0.0` and `ndk;28.2.13676358`. Android Studio can install all of these.

```sh
cd apps/android
export ANDROID_HOME=~/Library/Android/sdk
./gradlew assembleDebug
```

The app is in `app/build/outputs/apk/debug`. The build compiles the Rust engine, generates the Kotlin code that calls it, and packs the English files into the app.

For a signed release, write a file **outside the repository** with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`, and run `./gradlew bundleRelease -Pzuppi.signing=/path/to/file`. Keep that key safe.

## Tests

| Command                               | What it checks                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------- |
| `./gradlew testDebugUnitTest`         | The logic, without a phone                                                         |
| `./gradlew lintDebug`                 | Android's own code check. Every warning is an error.                               |
| `./gradlew connectedDebugAndroidTest` | The real engine and the button over another app, on a connected or simulated phone |
| `cargo test --release`                | The engine, in `rust/tinyasr-native`                                               |

`connectedDebugAndroidTest` removes the app from the phone afterwards, with its settings.

The microphone of Google's emulator stops delivering sound after about three seconds on some versions. Test long recordings on a real phone.

## How it works

```
bubble/      the floating button, its service, notification and quick settings tile
dictation/   the flow: microphone, recognition, clipboard. No Android code.
engine/      the Rust engine on its own thread
audio/       the microphone
models/      languages: download, check, unpack
ui/          the app's screen (Compose)
```

**Why a service runs all the time.** Android allows the microphone over other apps only to a service that started while the app was on the screen. A tap on the floating button does not count. So the service starts when the button is switched on, and stays. The microphone itself is closed until a tap. After a restart of the phone, a notification offers to bring the button back.

**Why the button is not drawn with Compose.** It is there all day, so it should need as little as possible. It is a plain view that draws only when something changes.

**Why the model is not always in memory.** The microphone opens at once, and its sound waits while the model loads. Two minutes after the last recording, the memory is free again.

**Lost microphone.** During a call, Android does not report an error but delivers silence. The app watches for that, stops, and keeps what was said before.

**Hidden on purpose.** Android hides floating buttons over its settings, and other apps, such as banking apps, can ask for the same.

**Permissions.** Microphone, display over other apps, and optionally notifications. No accessibility permission: it would allow pasting automatically, but also reading the screen.

## Before publishing

- [ ] Real phones: a cheap one, a Samsung, a Xiaomi. Real voices, battery over a day, the button after a night.
- [ ] TalkBack, the screen reader, tried by hand.
- [ ] A signing key, kept in two safe places. The package name `com.heyyshrihari.voicetoclipboard` cannot change after publishing.
- [ ] `docs/PRIVACY.md` and the website's privacy page cover the phone app.
- [ ] The app shows the licenses of its parts (TinyASR, UniFFI, JNA, AndroidX, Kotlin), and `THIRD_PARTY_NOTICES.md` lists them.
- [ ] Google Play: declaration and video for the microphone service, 12 testers for 14 days.
