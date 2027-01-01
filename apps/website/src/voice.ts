/** One sentence in the recording of the app. All times are seconds from its beginning. */
export interface Clip {
  readonly language: string;
  readonly start: number;
  /** When the speaker begins. */
  readonly voice: number;
  /** When the app shows the copied text. */
  readonly copied: number;
  readonly end: number;
  readonly levels: readonly number[];
}

const STEP = 0.04;

/** How loud the sentence is, every 40 ms, from 0 to z (base 36). Measured from its sound file. */
const levels = (digits: string) => Array.from(digits, (digit) => (Number.parseInt(digit, 36) / 35) ** 1.8);

/** The same order as the languages below the recording. */
export const CLIPS: readonly Clip[] = [
  {
    language: 'en',
    start: 0,
    voice: 1.2,
    copied: 7.64,
    end: 9.633,
    levels: levels(
      'puvyzwvvwywywddpwvyzzxwzwtd58etutsqng4310000047vxzzkac5buvusdbsvm7pvvuseezyutsomc400000qvxpuuuttpfgqxwvwyxvpc99xyyxzwvlatuutj59dwusrqooka',
    ),
  },
  {
    language: 'hi',
    start: 9.633,
    voice: 10.83,
    copied: 15.62,
    end: 17.633,
    levels: levels('5asxvomvklvmnzzwk85qwphszvjhun5kumbbpwqj9owukphinj9ekic400000004ixyj3guttj6lvk3autqvvmcimh6'),
  },
  {
    language: 'te',
    start: 17.633,
    voice: 18.83,
    copied: 24.21,
    end: 26.2,
    levels: levels('strwxvttp600000rzzyxwyyvuuyu9sr89vtnwvm414cuuttwyxpokuzyvkryvwvwvb6httuuxtvthmovvtmrxwxqtttpe'),
  },
  {
    language: 'es',
    start: 26.2,
    voice: 27.4,
    copied: 32.12,
    end: 34.133,
    levels: levels('vypptp96vuma4mrh8nwrqkuwumpnj952000rxyq9nuxyzzdvtg7fsuxwwp8ltxlqvxkop9nvwtuxzwvqtqsujcktuvtspj6'),
  },
  {
    language: 'it',
    start: 34.133,
    voice: 35.33,
    copied: 40.9,
    end: 42.9,
    levels: levels(
      'wyk45qvywxyxvjwxsqxxvyywrk6000hl81000007gttnznoyyywywlvxnwxwuh6szvwqa34rr64bcrutuuvsh200002uzwe47xzxzzwm49tq43jrh',
    ),
  },
  {
    language: 'pt',
    start: 42.9,
    voice: 44.1,
    copied: 49.94,
    end: 51.933,
    levels: levels(
      'lok4585oqqo74rqgbgrpikwtppqjgtvui7bvc07popopussvvyzzwfdqppe3445300000gintre44nuq32orqoelvzzyxyqfstpom71lusgmqqketsttpigpqk6',
    ),
  },
];

export const spokenSeconds = (clip: Clip): number => clip.levels.length * STEP;

/** The loudness at a moment of the sentence, 0 to 1; silence before and after it. */
export function loudness(clip: Clip, seconds: number): number {
  const at = seconds / STEP;
  const before = Math.floor(at);
  const from = clip.levels[before] ?? 0;
  return from + ((clip.levels[before + 1] ?? 0) - from) * (at - before);
}

/** The clip that is shown at a moment of the recording. */
export const clipAt = (seconds: number): Clip => CLIPS.findLast(({ start }) => seconds >= start) ?? CLIPS[0]!;
