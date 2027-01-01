import { APP_NAME, type IndicatorState } from '@voice/core';
import { formatElapsed } from './messages';
import './tokens.css';
import './indicator.css';

declare global {
  interface Window {
    readonly indicator?: {
      onState(listener: (state: IndicatorState) => void): void;
      setSize(width: number, height: number): Promise<boolean>;
      onLevel(listener: (level: number) => void): void;
    };
  }
}

const LABELS: Record<IndicatorState, string> = {
  idle: '',
  recording: 'Listening',
  processing: 'Finalizing…',
  copied: 'Copied',
  'no-speech': 'No speech heard',
  attention: `Open ${APP_NAME}`,
};
/** How strongly each of the five bars follows the voice. The outline is the app's icon. */
const BAR_WEIGHTS = [0.45, 0.8, 1, 0.8, 0.45];

const root = document.getElementById('indicator')!;
const label = document.getElementById('label')!;
const elapsed = document.getElementById('elapsed')!;
const bars = [...document.querySelectorAll<HTMLElement>('#bars i')];
let timer: ReturnType<typeof setInterval> | undefined;

function showLevel(level: number): void {
  bars.forEach((bar, index) => {
    bar.style.scale = `1 ${Math.max(0.2, Math.min(1, level ** 0.6 * 1.3 * BAR_WEIGHTS[index]!))}`;
  });
}

// Liquid Glass is drawn by the system behind the page; without it the capsule is opaque.
new ResizeObserver(() => {
  void window.indicator?.setSize(root.offsetWidth, root.offsetHeight).then((glass) => {
    root.dataset.glass = String(glass);
  });
}).observe(root);

window.indicator?.onLevel(showLevel);
window.indicator?.onState((state) => {
  if (root.dataset.state === state) return;
  clearInterval(timer);
  root.dataset.state = state;
  // Keep the last text while the window fades out.
  if (state !== 'idle') label.textContent = LABELS[state];
  elapsed.textContent = '';
  showLevel(0);
  if (state !== 'recording') return;
  const since = Date.now();
  const update = () => (elapsed.textContent = formatElapsed(Date.now() - since));
  update();
  timer = setInterval(update, 250);
});
