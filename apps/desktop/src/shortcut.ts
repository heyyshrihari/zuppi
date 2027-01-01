import {
  SUGGESTED_SHORTCUTS,
  type ShortcutChange,
  type ShortcutProblem,
  type ShortcutStatus,
  popularUsers,
  sameShortcut,
} from '@voice/core';
import type { SettingsFile } from './settings';

interface ShortcutRegistry {
  register(accelerator: string, callback: () => void): boolean;
  unregister(accelerator: string): void;
}

export type ShortcutRole = 'start' | 'stop';

/**
 * Owns the global shortcuts. The first one starts and stops. A second one, which only stops, is optional; it is taken
 * from other apps only while there is something to stop.
 */
export class ShortcutManager {
  #start: string;
  #stop: string | null;
  #startActive = false;
  #stopActive = false;
  /** Another program held the stop shortcut when it was last tried. */
  #stopTaken = false;
  #suspended = false;
  #recording = false;

  constructor(
    private readonly registry: ShortcutRegistry,
    private readonly settings: Pick<SettingsFile, 'read' | 'update'>,
    /** Registration succeeds even for shortcuts that macOS handles itself, so they are checked separately. */
    private readonly isSystemShortcut: (accelerator: string) => Promise<boolean>,
    private readonly onPress: (role: ShortcutRole) => void,
    /** On Wayland every registration can make the desktop ask the user, which must not happen while dictating. */
    private readonly alwaysHoldStop = process.platform === 'linux',
  ) {
    const { shortcut, stopShortcut } = settings.read();
    this.#start = shortcut;
    this.#stop = stopShortcut !== null && sameShortcut(stopShortcut, shortcut, process.platform) ? null : stopShortcut;
  }

  async status(): Promise<ShortcutStatus> {
    const problemOf = async (accelerator: string, taken: boolean): Promise<ShortcutProblem | null> =>
      (await this.isSystemShortcut(accelerator)) ? 'system' : taken ? 'taken' : null;
    const [start, stop] = [this.#start, this.#stop];
    return {
      accelerator: start,
      problem: await problemOf(start, !this.#startActive && !this.#suspended),
      stop: stop === null ? null : { accelerator: stop, problem: await problemOf(stop, this.#stopTaken) },
    };
  }

  enable(): boolean {
    if (!this.#startActive) this.#startActive = this.#register('start', this.#start);
    this.#tryStop();
    return this.#startActive;
  }

  setRecording(recording: boolean): void {
    this.#recording = recording;
    this.#updateStop();
  }

  /** Switches to a new shortcut. If it cannot be used, the previous one stays in use. */
  async change(accelerator: string): Promise<ShortcutChange> {
    const system = await this.isSystemShortcut(accelerator);
    this.#suspended = false;
    let refused: ShortcutProblem | null = system ? 'system' : null;
    if (!system) {
      const [previous, previousStop] = [this.#start, this.#stop];
      this.#release();
      this.#start = accelerator;
      // One key cannot be both, so the new one starts and stops.
      if (previousStop !== null && sameShortcut(previousStop, accelerator, process.platform)) this.#stop = null;
      if (this.enable()) {
        this.settings.update({
          shortcut: accelerator,
          ...(this.#stop === previousStop ? {} : { stopShortcut: null }),
        });
      } else {
        this.#start = previous;
        this.#stop = previousStop;
        refused = 'taken';
      }
    }
    this.enable();
    return { ...(await this.status()), refused };
  }

  /** Sets a shortcut that only stops. Without one, or with the same one, the first shortcut does both. */
  async changeStop(accelerator: string | null): Promise<ShortcutChange> {
    const next = accelerator !== null && sameShortcut(accelerator, this.#start, process.platform) ? null : accelerator;
    const system = next !== null && (await this.isSystemShortcut(next));
    this.#suspended = false;
    let refused: ShortcutProblem | null = system ? 'system' : null;
    if (!system) {
      const previous = this.#stop;
      this.#releaseStop();
      this.#stop = next;
      this.#tryStop();
      if (this.#stopTaken) {
        this.#stop = previous;
        refused = 'taken';
      } else {
        this.settings.update({ stopShortcut: next });
      }
    }
    this.enable();
    return { ...(await this.status()), refused };
  }

  /** Up to three short alternatives to the current shortcuts. */
  async suggest(): Promise<readonly string[]> {
    if (process.platform !== 'darwin') return [];
    const candidates = SUGGESTED_SHORTCUTS.filter(
      (accelerator) =>
        accelerator !== this.#start &&
        accelerator !== this.#stop &&
        popularUsers(accelerator, process.platform).length === 0,
    );
    const used = await Promise.all(candidates.map((accelerator) => this.isSystemShortcut(accelerator)));
    return candidates.filter((_, index) => !used[index]).slice(0, 3);
  }

  /** Lets the shortcuts' keys through to the window while the user is choosing a new one. */
  suspend(suspended: boolean): void {
    if (suspended === this.#suspended) return;
    this.#suspended = suspended;
    if (suspended) this.#release();
    else this.enable();
  }

  /** Finds out now whether the stop shortcut is free, rather than in the middle of a recording. */
  #tryStop(): void {
    this.#stopTaken = false;
    if (this.#stop === null) return;
    if (!this.#stopActive) this.#stopActive = this.#register('stop', this.#stop);
    this.#stopTaken = !this.#stopActive;
    this.#updateStop();
  }

  #updateStop(): void {
    const wanted = this.#stop !== null && !this.#suspended && (this.#recording || this.alwaysHoldStop);
    if (!wanted) this.#releaseStop();
    else if (!this.#stopActive) {
      this.#stopActive = this.#register('stop', this.#stop!);
      this.#stopTaken = !this.#stopActive;
    }
  }

  #releaseStop(): void {
    if (this.#stopActive) this.registry.unregister(this.#stop!);
    this.#stopActive = false;
  }

  #release(): void {
    this.#releaseStop();
    if (this.#startActive) this.registry.unregister(this.#start);
    this.#startActive = false;
  }

  #register(role: ShortcutRole, accelerator: string): boolean {
    try {
      return this.registry.register(accelerator, () => this.onPress(role));
    } catch {
      return false;
    }
  }
}
