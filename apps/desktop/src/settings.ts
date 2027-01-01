import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_THEME, type Theme, defaultShortcut, isTheme, isValidAccelerator } from '@voice/core';

export interface DesktopSettings {
  readonly shortcut: string;
  /** Only stops. Null while the first shortcut does both. */
  readonly stopShortcut: string | null;
  readonly theme: Theme;
  readonly clipboardHistory: boolean;
}

const DEFAULTS: DesktopSettings = {
  shortcut: defaultShortcut(process.platform),
  stopShortcut: null,
  theme: DEFAULT_THEME,
  clipboardHistory: true,
};

export class SettingsFile {
  constructor(private readonly path: string) {}

  /** Missing, damaged or manually edited values fall back to the defaults. */
  read(): DesktopSettings {
    return { ...DEFAULTS, ...this.#stored() };
  }

  /** Only what was chosen, so that everyone else gets a better default from a later version. */
  #stored(): Partial<DesktopSettings> {
    try {
      const stored = JSON.parse(readFileSync(this.path, 'utf8')) as Partial<DesktopSettings> | null;
      return {
        ...(isValidAccelerator(stored?.shortcut) ? { shortcut: stored.shortcut } : {}),
        ...(isValidAccelerator(stored?.stopShortcut) ? { stopShortcut: stored.stopShortcut } : {}),
        ...(typeof stored?.clipboardHistory === 'boolean' ? { clipboardHistory: stored.clipboardHistory } : {}),
        ...(isTheme(stored?.theme) ? { theme: stored.theme } : {}),
      };
    } catch {
      return {};
    }
  }

  /** Writes through a temporary file, so a crash cannot leave half a file behind. */
  update(change: Partial<DesktopSettings>): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.tmp`;
    writeFileSync(temporary, JSON.stringify({ ...this.#stored(), ...change }, null, 2));
    renameSync(temporary, this.path);
  }
}
