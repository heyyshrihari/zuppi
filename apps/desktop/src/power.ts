interface Blocker {
  start(type: 'prevent-display-sleep'): number;
  stop(id: number): unknown;
}
interface Monitor {
  on(event: 'suspend' | 'lock-screen', listener: () => void): unknown;
}

/**
 * Someone who dictates does not touch the keyboard, which looks like absence to the system. So the computer stays awake
 * while the app is listening, and only then. If the user puts it to sleep or locks it, the recording ends: the words
 * are kept, and no microphone stays on without anyone there.
 */
export class RecordingPower {
  #blocker: number | null = null;

  constructor(
    private readonly blocker: Blocker,
    monitor: Monitor,
    stopRecording: () => void,
  ) {
    const leave = () => {
      if (this.#blocker !== null) stopRecording();
    };
    monitor.on('suspend', leave);
    monitor.on('lock-screen', leave);
  }

  setRecording(recording: boolean): void {
    if (recording && this.#blocker === null) {
      this.#blocker = this.blocker.start('prevent-display-sleep');
    } else if (!recording && this.#blocker !== null) {
      this.blocker.stop(this.#blocker);
      this.#blocker = null;
    }
  }
}
