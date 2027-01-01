/** How long the computer voice takes for the sentence, at 150 words a minute. Measured; change it with the sentence. */
export const VOICE_SECONDS = 5.7;

/** The words alone: nobody loses time over a comma or a capital letter. */
export const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

const seconds = (value: number) => `${value.toFixed(1)} s`;

/** What to say about the time it took to type. */
export function verdictFor(typed: number): string {
  if (typed < VOICE_SECONDS) return `${seconds(typed)}. Faster than the voice. We are impressed.`;
  const times = typed / VOICE_SECONDS;
  return times < 1.5
    ? `${seconds(typed)}. Close. Now imagine a whole email.`
    : `${seconds(typed)}. The voice was done ${seconds(typed - VOICE_SECONDS)} ago.`;
}

/** The visitor types the sentence, against the time it took to say it. */
export function startRace(root: HTMLElement): void {
  const field = root.querySelector('textarea')!;
  const sentence = root.querySelector<HTMLElement>('.sentence')!;
  const verdict = root.querySelector<HTMLElement>('.verdict')!;
  const [voice, hand] = ['.by-voice', '.by-hand'].map((name) => {
    const row = root.querySelector(name)!;
    return { bar: row.querySelector('i')!, time: row.querySelector('output')! };
  }) as [{ bar: HTMLElement; time: HTMLOutputElement }, { bar: HTMLElement; time: HTMLOutputElement }];
  const target = wordsOf(sentence.textContent);
  const marks = sentence.textContent
    .trim()
    .split(' ')
    .map((word) => {
      const mark = document.createElement('span');
      mark.textContent = word;
      return mark;
    });
  sentence.replaceChildren(...marks.flatMap((mark) => [mark, ' ']));
  let startedAt = 0;
  let frame = 0;

  /** Both bars share one scale, which grows when typing takes longer. */
  const show = (elapsed: number) => {
    const scale = Math.max(20, elapsed);
    const spoken = Math.min(elapsed, VOICE_SECONDS);
    voice.bar.style.scale = `${spoken / scale} 1`;
    hand.bar.style.scale = `${elapsed / scale} 1`;
    voice.time.textContent = seconds(spoken);
    hand.time.textContent = seconds(elapsed);
  };
  const tick = () => {
    show((performance.now() - startedAt) / 1000);
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
  };
  const reset = () => {
    stop();
    startedAt = 0;
    show(0);
    voice.time.textContent = seconds(VOICE_SECONDS);
    verdict.textContent = '';
  };

  field.addEventListener('input', (event) => {
    const typed = wordsOf(field.value);
    const last = typed.length - 1;
    marks.forEach((mark, index) => {
      const word = typed[index];
      const expected = target[index]!;
      const wrong = word !== undefined && word !== expected && !(index === last && expected.startsWith(word));
      mark.className = word === expected ? 'right' : wrong ? 'wrong' : '';
    });
    if (!field.value) return reset();
    if (root.dataset.over !== undefined) return;
    if (event.inputType === 'insertFromPaste') {
      reset();
      verdict.textContent = 'You pasted it. Now you get the idea.';
      return;
    }
    if (!startedAt) {
      verdict.textContent = '';
      startedAt = performance.now();
      tick();
    }
    if (typed.join(' ') === target.join(' ')) {
      const elapsed = (performance.now() - startedAt) / 1000;
      stop();
      show(Math.max(elapsed, 0));
      voice.time.textContent = seconds(VOICE_SECONDS);
      verdict.textContent = verdictFor(elapsed);
      root.dataset.over = '';
    } else if (typed.length >= target.length && typed.at(-1)!.length >= target.at(-1)!.length) {
      verdict.textContent = 'Almost. One of the words is different.';
    } else {
      verdict.textContent = '';
    }
  });
  // A new try starts with an empty field.
  field.addEventListener('focus', () => {
    if (root.dataset.over === undefined) return;
    delete root.dataset.over;
    field.value = '';
    field.dispatchEvent(new InputEvent('input'));
  });
  // Nobody is typing any more.
  field.addEventListener('blur', () => {
    if (!frame) return;
    field.value = '';
    field.dispatchEvent(new InputEvent('input'));
  });
}
