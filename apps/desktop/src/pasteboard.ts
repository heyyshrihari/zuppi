import { createRequire } from 'node:module';

/** The system clipboard, as far as the history needs it. */
export interface Pasteboard {
  /** Changes whenever an app takes over the clipboard. Reading it reveals nothing and never alerts the user. */
  changeCount(): number;
  /** Whether macOS lets the app read the contents without asking the user. */
  canReadSilently(): boolean;
  types(): readonly string[];
  readText(): string | null;
}

type NativeModule = { readonly [Key in keyof Pasteboard]: (name: string | null) => ReturnType<Pasteboard[Key]> };

/** Loads `native/pasteboard.m`. `name` selects a private pasteboard, which the tests use. */
export function openPasteboard(modulePath: string, name: string | null = null): Pasteboard {
  const native = createRequire(modulePath)(modulePath) as NativeModule;
  return {
    changeCount: () => native.changeCount(name),
    canReadSilently: () => native.canReadSilently(name),
    types: () => native.types(name),
    readText: () => native.readText(name),
  };
}
