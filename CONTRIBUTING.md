# Contributing

Thank you for helping. Please be kind and patient with each other.

For larger changes, please open an issue first, so that we can agree on the direction. Send changes as a pull request from your fork. The maintainer reviews every pull request, and nothing reaches `main` without that approval.

By contributing, you agree that your work is under the project's [Apache License 2.0](LICENSE), as its section 5 describes.

## Set up

The requirements are in the [README](README.md#install).

```sh
pnpm install
pnpm dev:web         # http://localhost:5173
pnpm dev:desktop     # Electron, with live reload of the interface
```

[ARCHITECTURE.md](docs/ARCHITECTURE.md) explains where things are. Colors, spacing and motion come from the tokens described in [DESIGN.md](docs/DESIGN.md).

## Before you open a pull request

```sh
pnpm typecheck
pnpm lint            # `pnpm format` fixes the formatting
pnpm test
```

`pnpm test` runs the real speech engine. It downloads the models (about 110 MB) the first time. `pnpm fixtures` prepares the speech: the fake microphone for the browser and desktop tests works on every system, the other sentences need the voices of macOS; without them they are skipped.

### End-to-end tests

They test the real browsers and the real Electron app. Once:

```sh
pnpm exec playwright install chromium firefox webkit
pnpm fixtures
pnpm test
```

Then, after every change:

```sh
pnpm build:web
pnpm --filter @voice/desktop build
pnpm test:e2e
```

The desktop tests open windows and use the system clipboard, which they restore afterwards. Do not copy anything while they run.

## Other commands

| Command              | Purpose                                                       |
| -------------------- | ------------------------------------------------------------- |
| `pnpm build:web`     | Static site in `apps/client/dist`                             |
| `pnpm build:desktop` | The app for the system you are on, in `apps/desktop/release`  |
| `pnpm build:wasm`    | Rebuilds the speech engine, after changes in `rust/`          |
| `pnpm vendor:check`  | Verifies the vendored engine source against the pinned commit |

`pnpm build:wasm` needs [rustup](https://rustup.rs) and `cargo install wasm-bindgen-cli --version 0.2.132 --locked`. Its results are checked in, so nothing else needs Rust.

## Please keep

- **Privacy:** no audio, transcript or clipboard text in logs, files or network requests. New network destinations need a discussion first.
- **The name in one place:** `packages/core/branding.json`.
- **Honest documents:** update them with the code, and say what has not been tested.

Before publishing a build, follow the [release checklist](docs/RELEASE_CHECKLIST.md).
