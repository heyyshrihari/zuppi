import { join } from 'node:path';
import {
  APP_NAME,
  HISTORY_SIZE,
  type HistoryEntry,
  type HistorySnapshot,
  type IndicatorState,
  NO_HISTORY,
} from '@voice/core';
import { Menu, type MenuItemConstructorOptions, Tray, nativeImage } from 'electron';

export interface TrayActions {
  readonly show: () => void;
  readonly showGuide: () => void;
  readonly toggle: () => void;
  readonly cancel: () => void;
  readonly quit: () => void;
  readonly copy: (historyId: number) => void;
  readonly clearHistory: () => void;
}

const LABEL_LENGTH = 48;

/** One line for a menu. */
export function menuLabel({ preview }: Pick<HistoryEntry, 'preview'>): string {
  const characters = [...preview.replace(/\s+/g, ' ')];
  return characters.length > LABEL_LENGTH
    ? `${characters.slice(0, LABEL_LENGTH).join('').trimEnd()}…`
    : characters.join('');
}

export class AppTray {
  readonly #tray: Tray;
  #state: IndicatorState = 'idle';
  #history: HistorySnapshot = NO_HISTORY;

  constructor(private readonly actions: TrayActions) {
    // macOS colors the icon to match the menu bar. Elsewhere the bar can be light or dark, so the icon has colors.
    const isMac = process.platform === 'darwin';
    const icon = nativeImage.createFromPath(join(__dirname, 'icons', isMac ? 'trayTemplate.png' : 'tray.png'));
    icon.setTemplateImage(isMac);
    this.#tray = new Tray(icon);
    this.#tray.setToolTip(APP_NAME);
    // Windows users click the icon itself and expect the window.
    if (!isMac) this.#tray.on('click', actions.show);
    this.#rebuild();
  }

  update(state: IndicatorState): void {
    this.#state = state;
    this.#rebuild();
  }

  setHistory(history: HistorySnapshot): void {
    this.#history = history;
    this.#rebuild();
  }

  #historyItems(): MenuItemConstructorOptions[] {
    const { entries, currentId, status } = this.#history;
    if (status !== 'on') return [];
    if (entries.length === 0) return [{ label: 'No Copied Text Yet', enabled: false }, { type: 'separator' }];
    return [
      { label: `Last ${HISTORY_SIZE} Copied Texts`, enabled: false },
      ...entries.map((entry): MenuItemConstructorOptions => ({
        label: menuLabel(entry),
        // A check mark shows what is on the clipboard now.
        type: 'checkbox',
        checked: entry.id === currentId,
        click: () => {
          this.actions.copy(entry.id);
          // A click toggles the check mark, also on the entry that stays the current one.
          this.#rebuild();
        },
      })),
      { label: 'Clear Copied Text', click: this.actions.clearHistory },
      { type: 'separator' },
    ];
  }

  #rebuild(): void {
    const recording = this.#state === 'recording';
    this.#tray.setContextMenu(
      Menu.buildFromTemplate([
        {
          label: recording ? 'Stop and Copy' : 'Start Dictation',
          enabled: this.#state !== 'processing',
          click: this.actions.toggle,
        },
        { label: 'Discard Recording', visible: recording, click: this.actions.cancel },
        { type: 'separator' },
        ...this.#historyItems(),
        { label: `Show ${APP_NAME}`, click: this.actions.show },
        { label: 'Guide and Shortcuts', click: this.actions.showGuide },
        { type: 'separator' },
        { label: `Quit ${APP_NAME}`, click: this.actions.quit },
      ]),
    );
  }
}
