# Release checklist

## License

- [ ] The vendored TinyASR source still says Apache-2.0. See "License" in `TINYASR_INTEGRATION.md`.
- [ ] Review `THIRD_PARTY_NOTICES.md` against the dependencies being shipped.

## Pinning

- [ ] `pnpm vendor:check` passes.
- [ ] `pnpm build:wasm` was run if anything in `rust/` changed, and the new files in `packages/asr/wasm` are committed.
- [ ] Revision, sizes and checksums in `packages/asr/src/registry.ts` match the reviewed model files.

## Checks

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:e2e`
- [ ] By hand on a clean Mac: install, allow the microphone, dictate with a real voice while using another app, paste.
- [ ] By hand: deny the microphone, then allow it. Unplug a USB microphone while recording.
- [ ] By hand: turn on Open at login, log out and in: the app is in the menu bar, without a window, and the shortcut works.
- [ ] By hand: set a stop shortcut, press it while another app is in front: the recording stops. Afterwards the key works in the other app again.
- [ ] By hand: put the computer to sleep during a recording and wake it: the words are copied, and the shortcut and the microphone work again.
- [ ] By hand: each language with a real speaker, chosen and with Auto-detect.
- [ ] By hand: copy a password from a password manager; it must not appear in the copied text list. Lock the Mac, unlock it, copy something; it must appear.
- [ ] By hand, on the newest macOS: check whether macOS asks for clipboard access, and that the app explains it.

## macOS

- [ ] Set `CSC_LINK` and `CSC_KEY_PASSWORD` (or `CSC_NAME`) for a Developer ID certificate, and `APPLE_API_KEY`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER` for notarization. The build then enables the hardened runtime and notarizes.
- [ ] `pnpm build:desktop`, then `spctl --assess --type execute` on the app. The build needs Apple's Command Line Tools for the native clipboard module, which has to be signed with the same certificate.
- Without a certificate the app is signed ad hoc. That works on the machine that built it; other Macs will refuse it. macOS may ask for microphone access again after each such build.

## Web

- [ ] Serve `apps/client/dist` over HTTPS, at the root of a domain.
- [ ] Confirm the headers in `dist/_headers` are sent. Netlify and Cloudflare Pages read the file; configure other hosts by hand.
- [ ] `.wasm` files are served as `application/wasm`.

## Windows and Linux

- [ ] The desktop checks pass on GitHub's Windows and Linux machines.
- [ ] By hand on Windows 11 and 10: install, dictate while another app is in front, paste. The window uses Mica on Windows 11 and is opaque on Windows 10. The icon next to the clock opens the window.
- [ ] By hand on Linux, with X11 and with Wayland: the shortcut works. On Wayland, the desktop may ask for permission first.
