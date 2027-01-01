import { type Clip, CLIPS, clipAt, loudness, spokenSeconds } from './voice';

/** How long the sound needs to cross the width of the picture, in seconds. */
const TRAVEL = 2.4;
/** How long the bars take to show the whole sentence, and to lie down before the next one. */
const SETTLE = 0.7;
const LIE_DOWN = 0.5;

/**
 * The recording of the app, one language after the other, and the voice that runs into it: bars as loud as the sentence
 * at that moment. Once the text is copied, they show the whole sentence. Everything follows the time of the recording.
 */
export function startDemo(root: HTMLElement): void {
  const video = root.querySelector('video')!;
  const canvas = root.querySelector('canvas')!;
  const button = root.querySelector<HTMLButtonElement>('#play')!;
  const languages = [...root.querySelectorAll<HTMLButtonElement>('.tongues button')];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Until it plays, the picture shows the end of the first sentence. */
  let started = false;
  let wanted = !reducedMotion;
  let visible = false;
  let frame = 0;

  const draw = (clip: Clip, time: number) => {
    const { clientWidth: width, clientHeight: height } = canvas;
    const ratio = devicePixelRatio;
    if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
    if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.fillStyle = getComputedStyle(canvas).color;
    const settled = Math.min(1, Math.max(0, (time - clip.copied) / SETTLE));
    /** 1 while the voice travels, and 0 for the whole sentence at rest. */
    const flow = (1 - settled) ** 3;
    const rest = (1 - flow) * Math.min(1, Math.max(0, (clip.end - time) / LIE_DOWN));
    const pitch = width > 900 ? 18 : 10;
    const bar = pitch * 0.5;
    // Reaches under the window, where it disappears.
    const end = canvas.getBoundingClientRect().left + width;
    const ear = video.getBoundingClientRect().left - end + width + pitch * 2;
    const count = Math.ceil(ear / pitch);
    context.beginPath();
    for (let index = 0; index < count; index++) {
      const x = ear - index * pitch;
      const travelling = loudness(clip, time - clip.voice - ((index * pitch) / width) * TRAVEL);
      const resting = loudness(clip, (1 - index / count) * spokenSeconds(clip));
      const tall = Math.max(bar, height * (travelling * flow + resting * rest));
      context.roundRect(x - bar, (height - tall) / 2, bar, tall, bar / 2);
    }
    context.fill();
  };

  const show = () => {
    const time = started ? video.currentTime : CLIPS[0]!.copied + SETTLE;
    const clip = clipAt(time);
    draw(clip, time);
    root.dataset.state = time < clip.copied ? 'listening' : 'copied';
    for (const [index, language] of languages.entries()) {
      const current = CLIPS[index] === clip;
      language.setAttribute('aria-pressed', String(current));
      const done = started ? (time - clip.start) / (clip.end - clip.start) : 1;
      language.style.setProperty('--done', String(current ? done : 0));
    }
  };

  const step = () => {
    show();
    frame = requestAnimationFrame(step);
  };

  const update = () => {
    const playing = wanted && visible;
    root.dataset.playing = String(wanted);
    button.setAttribute('aria-label', wanted ? 'Pause' : 'Play');
    cancelAnimationFrame(frame);
    frame = 0;
    if (!playing) {
      video.pause();
      show();
      return;
    }
    started = true;
    frame = requestAnimationFrame(step);
    // A browser may refuse, for example to save power. Visitors can still start it themselves.
    video.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        wanted = false;
        started = video.currentTime > 0;
        update();
      }
    });
  };

  button.addEventListener('click', () => {
    wanted = !wanted;
    update();
  });
  for (const [index, language] of languages.entries()) {
    language.addEventListener('click', () => {
      video.currentTime = CLIPS[index]!.start;
      wanted = true;
      update();
    });
  }
  new ResizeObserver(() => {
    if (!frame) show();
  }).observe(canvas);
  // Rests while nobody can see it.
  new IntersectionObserver(
    (entries) => {
      visible = entries.at(-1)!.isIntersecting;
      update();
    },
    { threshold: 0.25 },
  ).observe(video);
}
