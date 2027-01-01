import { useEffect, useRef } from 'react';
import { controller } from './dictation';

/** What the line shows: nothing, a download, the live voice, work in progress, or success. */
export type LineMode = 'rest' | 'progress' | 'live' | 'busy' | 'done';

const BAR = 3;
const PITCH = 6;
const SWEEP_MS = 1400;
const DONE = { grow: 320, hold: 700, fade: 400 };
const DONE_MS = DONE.grow + DONE.hold + DONE.fade;
/** A little longer than the change of colors in `theme.ts`. */
const THEME_FADE_MS = 300;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const easeOut = (x: number) => 1 - (1 - Math.min(1, x)) ** 3;

/**
 * The line between the words and the controls. Drawn on a canvas, outside React's render cycle, and only while
 * something moves.
 */
export function VoiceLine({ mode, progress = 0 }: { readonly mode: LineMode; readonly progress?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** Shown bar heights from the center outwards; kept across modes so that the voice settles instead of vanishing. */
  const barsRef = useRef<number[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const bars = barsRef.current;
    const levels: number[] = [];
    const startedAt = performance.now();
    let frame = 0;

    const draw = (now: number) => {
      frame = 0;
      const { clientWidth: width, clientHeight: height } = canvas;
      const ratio = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
      if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      // Read every time, because the theme can change at any moment.
      const { color, borderTopColor } = getComputedStyle(canvas);
      const center = width / 2;
      const middle = height / 2;
      const age = now - startedAt;
      const segment = (from: number, to: number, thickness: number, fill: string, alpha = 1) => {
        context.globalAlpha = alpha;
        context.fillStyle = fill;
        context.beginPath();
        context.roundRect(from, middle - thickness / 2, Math.max(0, to - from), thickness, thickness / 2);
        context.fill();
        context.globalAlpha = 1;
      };

      segment(0, width, 1, borderTopColor);
      if (mode === 'progress') segment(0, width * progress, 3, color);
      if (mode === 'busy' && !reducedMotion.matches) {
        const size = width * 0.28;
        const at = ((age % SWEEP_MS) / SWEEP_MS) * (width + size) - size;
        const glow = context.createLinearGradient(at, 0, at + size, 0);
        glow.addColorStop(0, 'transparent');
        glow.addColorStop(0.5, color);
        glow.addColorStop(1, 'transparent');
        context.fillStyle = glow;
        context.fillRect(at, middle - 1, size, 2);
      }
      if (mode === 'done' && age < DONE_MS) {
        const half = center * (reducedMotion.matches ? 1 : easeOut(age / DONE.grow));
        const alpha = 1 - Math.max(0, age - DONE.grow - DONE.hold) / DONE.fade;
        segment(center - half, center + half, 2, color, alpha);
      }

      const count = Math.floor(center / PITCH);
      let moving = false;
      context.fillStyle = color;
      for (let index = 0; index <= count; index++) {
        // Without motion the bars show the current level in place of its history.
        const level = mode === 'live' ? (levels[reducedMotion.matches ? 0 : index] ?? 0) : 0;
        const taper = Math.cos((index / count) * (Math.PI / 2)) ** 0.6;
        const target = level * taper * (height - 4);
        const shown = (bars[index] ?? 0) + (target - (bars[index] ?? 0)) * 0.35;
        bars[index] = shown;
        if (shown < 1) continue;
        moving = true;
        for (const x of index === 0 ? [center] : [center - index * PITCH, center + index * PITCH]) {
          context.beginPath();
          context.roundRect(x - BAR / 2, middle - shown / 2, BAR, shown, BAR / 2);
          context.fill();
        }
      }
      if (moving || mode === 'live' || mode === 'busy' || (mode === 'done' && age < DONE_MS)) schedule();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    schedule();
    const unsubscribe =
      mode === 'live' &&
      controller.subscribeLevel((level) => {
        // Lifts quiet speech without pinning normal speech to the top.
        levels.unshift(level ** 0.75);
        levels.length = Math.min(levels.length, 400);
      });
    const resize = new ResizeObserver(schedule);
    resize.observe(canvas);
    // A canvas does not take over new colors by itself. Draw while they fade, and once more afterwards.
    const observer = new MutationObserver(() => {
      const until = performance.now() + THEME_FADE_MS;
      const redraw = () => {
        schedule();
        if (performance.now() < until) setTimeout(redraw, 30);
      };
      redraw();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => {
      cancelAnimationFrame(frame);
      if (unsubscribe) unsubscribe();
      resize.disconnect();
      observer.disconnect();
    };
  }, [mode, progress]);

  return <canvas ref={canvasRef} className="voice-line" data-mode={mode} aria-hidden="true" />;
}
