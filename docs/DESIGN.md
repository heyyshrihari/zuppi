# Design research and design system

Research date: 31 December 2026. This document explains why the interface looks and behaves the way it does.

## 1. What Apple's current design offers

Apple's current language is Liquid Glass (iOS and macOS 26), refined in version 27. The guidance that matters here:

| Topic                                                                                                  | What Apple says                                                                                                                              |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [Liquid Glass](https://developer.apple.com/design/human-interface-guidelines/materials)                | A separate layer for controls and navigation that floats above content. "Don't use Liquid Glass in the content layer", and use it sparingly. |
| Variants                                                                                               | _Regular_ blurs and protects legibility. _Clear_ is only for rich media backgrounds.                                                         |
| [Version 27](https://macrumors.com/2026/06/10/how-liquid-glass-is-changing-in-ios-27)                  | Stronger diffusion for readability, a darker edge, and a system slider from clear to fully tinted.                                           |
| [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)                   | Dark colors are not inversions. Raised surfaces are lighter than the base. Contrast at least 4.5:1, ideally 7:1 for custom colors.           |
| Appearance setting                                                                                     | Apple advises against one inside an app, because people already chose in the system.                                                         |
| [Color](https://developer.apple.com/design/human-interface-guidelines/color)                           | One color, one meaning. Never color alone. Provide variants for increased contrast.                                                          |
| [Typography on macOS](https://developer.apple.com/design/human-interface-guidelines/typography)        | Body 13 pt, minimum 10 pt, large title 26 pt. No light weights. Dynamic Type does not exist on macOS.                                        |
| [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)                       | One or two prominent buttons per view, always a pressed state, a verb as the label.                                                          |
| [Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls) | For closely related choices. Equal widths; text or icons, not both.                                                                          |
| [Motion](https://developer.apple.com/design/human-interface-guidelines/motion)                         | Brief and precise. Avoid added motion on frequent interactions, and never make people wait for it.                                           |

## 2. What Google's current design offers

Material 3 Expressive arrived with Android 16.

| Topic                                                                                                               | What Google says or ships                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Themes](https://developer.android.com/design/ui/mobile/guides/styles/themes)                                       | Light, dark, and schemes generated from the wallpaper (dynamic color). Follow the system, and offering in-app controls is "a good idea".                        |
| [Color roles](https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md) | Depth comes from tonal surfaces (five container levels) more than from shadows.                                                                                 |
| [Shape](https://github.com/material-components/material-components-android/blob/master/docs/theming/Shape.md)       | A scale from 0 to 48 dp plus full. Expressive components change shape with their state.                                                                         |
| [Motion](https://github.com/material-components/material-components-android/blob/master/docs/theming/Motion.md)     | Springs. _Spatial_ springs may overshoot; _effects_ springs for color and opacity must not. Small components use the fast spring (damping 0.9, stiffness 1400). |
| [Type](https://developer.android.com/develop/ui/compose/designsystems/material3)                                    | 15 roles; an app should use only those it needs.                                                                                                                |
| Components                                                                                                          | Split buttons, button groups, floating toolbars, wavy progress.                                                                                                 |
| [Android 17](https://9to5google.com/2026/01/25/android-17-blur/)                                                    | More blur in the system interface. It is not part of Material for apps.                                                                                         |

## 3. How the two differ

|                     | Apple                                    | Google                                     |
| ------------------- | ---------------------------------------- | ------------------------------------------ |
| Hierarchy           | Layers: controls float, content is quiet | Containers: tone, size and shape           |
| Depth               | Translucency and light                   | Opaque tonal steps                         |
| Color               | Neutral, one accent                      | A whole scheme from one seed color         |
| Emphasis            | Restraint                                | Expression: larger, bolder, changing shape |
| In-app theme choice | Discouraged                              | Encouraged                                 |

**Do not combine:**

- Glass with tonal containers: two competing explanations of depth.
- Touch ripples with macOS hover and pressed states. This is a pointer-first desktop app.
- Dynamic color with status colors. If the wallpaper can turn the interface red, red no longer means "recording".
- Bouncy springs on something used many times a day.

## 4. What good products do

Studied from their App Store screenshots and published design notes.

| Product                                                                                | Lesson used here                                                                                                                                   |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Voice Memos                                                                            | Red means live and appears nowhere else. The control stays at the bottom center.                                                                   |
| Things 3                                                                               | The content is the page. Generous margins, almost no boxes.                                                                                        |
| [Linear](https://linear.app/now/behind-the-latest-design-refresh)                      | "Structure should be felt not seen": fewer, softer dividers. Supporting elements are dimmer than the content. A gray that is too warm looks muddy. |
| [Raycast](https://www.raycast.com/blog/a-fresh-look-and-feel)                          | Shortcuts are shown next to actions, so people learn them. One icon set with one stroke rule.                                                      |
| [Wispr Flow](https://wisprflow.ai/post/designing-a-natural-and-useful-voice-interface) | While dictating in another app, the interface should be tiny and then get out of the way.                                                          |
| Superwhisper                                                                           | Waveform, one stop button, one quiet cancel. Nothing else is needed.                                                                               |
| Arc, Notion                                                                            | Settings rows with a clear title and one control.                                                                                                  |

What they share: one obvious action, few type sizes, a consistent left edge, and restraint with color.

## 5. What was wrong with the previous interface

- The user's words, the actual result, sat in a small box below a large button.
- The accent color was decoration. Orange, green and cream did not form a system.
- The waveform, time and buttons moved around between states.
- Native `select` boxes sat unstyled in the footer.
- Setup, error and recording each had their own layout.

## 6. Direction: the voice line

A single line crosses the window. **Above it are your words; below it are the controls.** The line is the divider, the waveform, the progress bar and the confirmation:

| State      | Line                                    | Above                           | Below (left, center, right) |
| ---------- | --------------------------------------- | ------------------------------- | --------------------------- |
| Setup      | fills with the download                 | what the app does               | – , Download, –             |
| Ready      | flat                                    | how to start, with the shortcut | microphone, Start, –        |
| Listening  | live waveform, growing from the center  | words as they are recognized    | time, Stop, Discard         |
| Finalizing | a glow travels along it                 | words                           | – , busy, –                 |
| Copied     | turns green from the center, then rests | final text, "Copied"            | microphone, Start, Copy     |
| Problem    | flat                                    | what happened and what to do    | actions                     |

**Why:** it shows "voice becomes text" without explanation, it gives the app one recognizable feature that does work, and it replaces four separate elements. The button keeps 16 points of distance to the tallest wave, and it never moves, so starting and stopping needs no aiming.

**Color carries information only.** The interface is monochrome. Red means the microphone is live, green means copied, amber means attention. Each also has a symbol and words.

## 7. Native features and recreated patterns

|                 | Native, used                                                            | Recreated in CSS                                            | Not used, and why                                                      |
| --------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| Appearance      | `nativeTheme.themeSource`: menus, title bar and pages follow the choice | `color-scheme` with `light-dark()`                          |                                                                        |
| Window          | Inset title bar with the system's window buttons                        |                                                             |                                                                        |
| Liquid Glass    | `NSGlassEffectView` behind the floating indicator, macOS 26 and later   | An opaque capsule on older systems                          | Not inside the window: Apple reserves it for what floats above content |
| Window material | Vibrancy on macOS, Mica on Windows 11                                   |                                                             | Not behind the settings: the text below would shine through            |
| Accent color    | macOS accent for focus rings, switches and selected text                | A blue fallback in browsers, which do not reveal the accent | Not for the main button: it must not compete with red and green        |
| Dynamic color   |                                                                         |                                                             | Android only, and it conflicts with status colors                      |
| SF Symbols      |                                                                         | Own icon set                                                | The license does not cover web pages                                   |
| Springs         |                                                                         | `linear()` curves computed from Material's spring values    |                                                                        |

**Glass.** Electron has no API for Liquid Glass, so `apps/desktop/native/glass.m` places Apple's own view behind the capsule of the indicator. The page adds a veil of 80%, which keeps the text at least at 7:1 and the symbols at 3:1 even for dark glass over white and light glass over black. The window uses the standard material that Apple recommends for app backgrounds, and the one that [Microsoft recommends](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/materials) for long-lived windows. Both become opaque when the user reduces transparency. Controls are capsules, and the tools in the title bar share one, as in macOS 26.

Mica needs version 22H2 of Windows 11. On older versions and on Linux the window is opaque. It has not been seen on a real Windows computer yet.

## 8. Design system

Tokens live in `apps/client/src/tokens.css`. Components use tokens only.

**Color.** Every role is defined once with a light and a dark value, chosen separately. A unit test checks the contrast of each text and symbol pair in both themes.

| Role       | Light     | Dark      | Use                                                                             |
| ---------- | --------- | --------- | ------------------------------------------------------------------------------- |
| `canvas`   | `#fbfbfc` | `#161719` | Window. Not pure black: text would glow and raised surfaces would have no base. |
| `raised`   | `#ffffff` | `#222427` | Setting groups, menus. In the dark theme higher means lighter.                  |
| `sunken`   | `#eeeff2` | `#0f1011` | Tracks of switches and segments                                                 |
| `ink`      | `#17181b` | `#f2f3f5` | Text, main button                                                               |
| `ink-soft` | `#5a5d65` | `#a5a8b0` | Supporting text                                                                 |
| `live`     | `#d6271c` | `#ff5a4f` | Microphone is on. Nothing else.                                                 |
| `done`     | `#13743f` | `#52cf8d` | Copied                                                                          |
| `warn`     | `#8a5200` | `#f2b544` | Needs attention                                                                 |

**Type.** The system font: it is what macOS users read all day, and it has optical sizes built in. Seven sizes: 11, 12, 13 (body), 15, 22 (words), 28 (headline), 44 (the name on the start screen). Words shrink to 17 when the text gets long. Digits in the timer have equal widths.

**Space.** 4, 8, 12, 16, 24, 32, 48. All content shares one left margin.

**Corners.** 6 for keys, 12 for groups, 22 for sheets, full for buttons. Nested corners are concentric.

**Depth.** Two levels: the canvas, and sheets above it. Only things that really float (settings, the indicator) have a shadow. Transcripts have no box.

**Icons.** One set, 24-unit grid, 1.75 stroke, round ends, drawn at 16 or 28 pixels. An icon without a label always has an accessible name and a tooltip.

**States.** Hover: a slightly stronger fill. Pressed: scale to 96%. Focus: a two-pixel ring in the accent color with a gap. Disabled: 40% opacity.

**Motion.** Material's fast spring for shape and position (about 180 ms), a plain fade for color (150 ms). The main button changes from a circle to a rounded square while recording: shape says "stop" as well as color. Nothing delays the workflow. With reduced motion, only fades remain and the waveform shows the level without traveling.

**Accessibility.** Reduced motion, increased contrast and forced colors are supported. States are announced through a live region. Everything works with the keyboard.

## 9. Appearance setting

System, Light and Dark. **Dark is the default**, a decision of the product owner: it is the look the app is known by. This departs from Apple's advice to follow the system, so _System_ stays one click away. Offering the choice at all follows Google's advice. The setting is saved only once the user changes it. The segmented control shows three equal text options.

On the desktop the main process stores the choice and applies it before the window opens, so there is no flash. In browsers a small script does the same before the first paint.

## 10. The shortcut

The default on macOS is **⌥ D**, "D" for dictate: two keys, one hand.

**A conflict cannot be overridden or fully detected.** Tested on macOS 26.5 with two programs registering the same shortcut:

| First program | Second program | Second registration                 |
| ------------- | -------------- | ----------------------------------- |
| normal        | normal         | accepted; macOS reports no conflict |
| normal        | exclusive      | accepted                            |
| exclusive     | normal         | accepted                            |
| exclusive     | exclusive      | refused                             |

Chromium, and so Electron, registers normally. macOS even accepts ⌘ Space, which belongs to Spotlight. [Windows](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey) refuses a shortcut that is already registered. On [Linux with Wayland](https://www.electronjs.org/docs/latest/api/global-shortcut) the desktop asks the user.

**What the app does instead:**

- macOS can list its own shortcuts, without a permission. The app reads that list and refuses those.
- There is no such list for other apps. The app knows a few popular defaults and warns about them.
- It suggests short alternatives with no known conflict.

**Which keys.** One or more modifiers and one key, as many as people like: ⌥ D, ⌥ ↩ or ⌃ ⌥ ⇧ K. Two ordinary keys together cannot be registered on any system. A key on its own is refused, and so is Shift with a key, because nobody could type it any more; function keys may stand alone. Windows [keeps its own key and F12](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-registerhotkey), so those are refused there. While someone chooses, the field shows the keys being held and says what is missing. The default stays at two keys on the Mac.

**Stopping with another key.** By default one shortcut starts and stops: one thing to remember. Some people want a second key that only stops, because a toggle does the opposite of what they meant when they forget whether it is listening. [Users of Superwhisper ask for it too](https://superwhisper.userjot.com/board/p/separate-shortcut-to-stop-finish-a-recording-distinct-from). So there is an optional stop shortcut in Settings:

- It never starts a recording. The first shortcut still stops as well, so nobody gets stuck if the second one fails.
- The app registers it only while listening. Other apps keep the key the rest of the time. On Linux it stays registered, because on Wayland [every registration binds all shortcuts again](https://www.electronjs.org/docs/latest/api/global-shortcut), which can open a question from the desktop.
- Holding a key to talk is not offered: Electron reports only that a shortcut was pressed, not that it was released.

**Why not something else:**

| Candidate                    | Problem                                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| ⌘ ⇧ Space (previous default) | [1Password](https://support.1password.com/quick-access/) uses it; VS Code shows parameter hints with it                    |
| ⌥ Space                      | [ChatGPT](https://help.openai.com/en/articles/9295241-how-to-launch-the-chat-bar), Raycast, Alfred and Superwhisper use it |
| ⌃ Space, ⌘ Space             | macOS uses them for input sources and Spotlight                                                                            |
| Fn, or a double-tapped ⌥     | macOS requires a permission that lets an app observe all typing. That does not suit an app that promises privacy.          |
| F5 and similar               | Need Fn on Mac laptops, and are media keys without it                                                                      |

The cost of ⌥ D: it can no longer type "∂", and terminals that treat ⌥ as Meta lose "delete word forward". Other apps are not affected as far as the defaults of macOS and VS Code show. Windows and Linux keep Ctrl+Shift+Space, because Alt with a letter opens menus there; 1Password uses that one too, which Windows reports as a conflict.

## 11. Screen by screen

- **Start:** the five bars of the app icon, the name and the tagline, from the first moment the window opens. The mark is monochrome here: red stays reserved for a live microphone. Settings end with the same name and tagline.
- **No tagline in the title bar.** Apple advises against [titling windows with the app's name](https://developer.apple.com/design/human-interface-guidelines/toolbars) and against [repeating branding](https://developer.apple.com/design/human-interface-guidelines/branding) where people work. The start screen is the one place for it.
- **Window:** inset title bar, app name in the center (left out while the start screen shows it), settings icon on the right. The badge "On-device" became a sentence in the ready state, where it answers a question people have at that moment.
- **Sleep:** while it is listening, the app keeps the screen on, because someone who talks does not touch the keyboard. Otherwise the computer sleeps as usual. Closing the lid or locking the screen ends the recording and keeps the words, so that the microphone never stays on unattended. Linux does not report locking.
- **Closing a sheet:** a round ×, Esc, or a click beside the sheet. There is no "Done": settings apply at once, as [Microsoft recommends](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings), and [Apple warns](https://developer.apple.com/design/human-interface-guidelines/sheets) that a Done button on its own suggests something has to be completed first.
- **Guide:** three steps, the keys, and what is special about this system. It shows the shortcuts as they are set. [Apple advises](https://developer.apple.com/design/human-interface-guidelines/onboarding) to keep it short, to let people try things, and not to show it again: it opens once, makes room as soon as someone starts to dictate, and stays available from the **?** button, ⌘ /, the Help menu and the menu bar. The start screen itself already says which keys to press.
- **Changing shortcuts in the guide:** Speak and Stop each have a Change button next to their keys, like a row in System Settings, instead of one button at the end that led to another screen. Paste has none, because that key belongs to the system. "Same as start" appears while changing a separate stop shortcut.
- **How it works:** the second page of the guide, also linked from every place that promises privacy. A frame stands for the computer, and the way from voice to text stays inside it; the internet is outside, with a dashed border. [Apple asks](https://developer.apple.com/design/human-interface-guidelines/privacy) to be transparent about how data is used. We found no established pattern for such a drawing, so this one is our own. The page names a check anyone can do (turn the internet off), and also what is not private: language downloads and the system clipboard. It never says "completely safe", which nobody can promise.
- **No processor or memory figures.** They do not help anyone dictate, and [every extra piece of information competes with the relevant ones](https://www.nngroup.com/articles/ten-usability-heuristics/). Activity Monitor and Task Manager show them to those who want to know.
- **Language:** above the microphone choice, because people who speak several change it. Languages are turned on in Settings, where a note explains what Auto-detect can and cannot do. A detected language is named next to the status; a chosen one is not, because the user knows it.
- **Transcript:** no box, large text. Unconfirmed words are softer, not italic, so letters do not jump when they are confirmed.
- **Settings:** grouped rows: Appearance, Dictation, Languages, Clipboard (macOS), Downloads, Privacy.
- **Copied text (macOS):** a sheet like Settings, opened with the clipboard icon or ⌘ Y. The line under the title says that the five most recent are kept. Each row shows two lines of text, when it was copied and a copy icon, because a click copies it. The number keys work too, but are explained in the guide: numbers in the list looked like a ranking. Green marks the entry that is on the clipboard, the same meaning as everywhere else. The first entry has the focus, not the Clear button. The menu bar offers the same list. See [CLIPBOARD_HISTORY.md](CLIPBOARD_HISTORY.md).
- **Floating indicator:** five bars that follow the voice, then a check mark. It follows the theme and leaves after 1.6 seconds.
- **App icon:** the same five bars in the new colors.

## 12. The website

The page should be recognizable without its logo, and be understood in five seconds: speaking instead of typing.

- **Intonation.** One typeface, Archivo, does everything. Words are narrow, and the one that would be stressed when spoken is wide: "Just **Don't** Type." Each heading has one loud word, always at the end of its line, so that nothing moves when it gets louder. The same rule marks the chosen app and the visitor's own system.
- **Four grounds, all from the app.** Red while it listens, green when the text is copied, dark and light for everything quiet. No other colors, gradients or decoration. Text is always dark on red and green (at least 5.8:1).
- **The voice runs into the app.** The bars in the hero are the measured loudness of the sentence in the recording. They meet the app at the height of its own line, disappear under it, and come out as text.
- **Only real pictures of the app.** The recording shows the real interface with the real speech engine, in real time: one sentence in each language, with two seconds to read it. Only sentences that the app gets right are shown; the FAQ names the error rates. The speakers are computer voices, and the page says so. Drawings of other apps are labeled as drawings.
- **No text twice.** The recording, the race and every app have a text of their own. The ones in the apps are unedited results of the app.
- **The real app, live.** Under "Now you." the browser version runs in a frame. It loads when it comes near the screen, and downloads the speech model only when the visitor asks for it.
- **A demonstration instead of a claim.** Visitors type the sentence against the time it took to say it. The result is honest when they are faster. Nothing they type is stored or sent.
- **Motion has a reason.** The recording repeats, can be paused, and rests while it is out of sight. Headings get loud once. With reduced motion, everything shows its final state.

Rejected: cards in three columns, gradients, glass, floating shapes, scroll effects that take over the page, and logos of other companies.
