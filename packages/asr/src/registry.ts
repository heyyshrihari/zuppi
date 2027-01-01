/** Everything the app may download, pinned to one reviewed commit of the official model repository. */
export const MODEL_REVISION = '0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239';
const BASE_URL = `https://huggingface.co/TelegramMessenger/TinyASR/resolve/${MODEL_REVISION}/models/`;

export interface ModelFile {
  readonly url: string;
  /** Size and SHA-256 of the gzipped file, from the repository's LFS metadata and confirmed by download. */
  readonly bytes: number;
  readonly sha256: string;
}

export interface ModelPack {
  readonly languages: readonly string[];
  readonly file: ModelFile;
}

export const VAD_FILE: ModelFile = {
  url: `${BASE_URL}silero_vad.onnx.gz`,
  bytes: 1_936_861,
  sha256: '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
};

/** Tells which language is spoken. Needed only to choose between several. */
export const DETECTOR_FILE: ModelFile = {
  url: `${BASE_URL}tinylid.bin.gz`,
  bytes: 3_877_996,
  sha256: '40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876',
};

export const MODEL_PACKS = {
  'en-es-it-pt': {
    languages: ['en', 'es', 'it', 'pt'],
    file: {
      url: `${BASE_URL}en-es-it-pt.tzf.gz`,
      bytes: 32_201_841,
      sha256: '7f2dcfcf16abd076769291aff538afa48ae08697c1ec69b90c7b9896f28b2e20',
    },
  },
  'hi-mr-ur': {
    languages: ['hi', 'mr', 'ur'],
    file: {
      url: `${BASE_URL}hi-mr-ur.tzf.gz`,
      bytes: 31_845_582,
      sha256: 'e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed',
    },
  },
  'ta-te-kn-ml': {
    languages: ['ta', 'te', 'kn', 'ml'],
    file: {
      url: `${BASE_URL}ta-te-kn-ml.tzf.gz`,
      bytes: 38_749_394,
      sha256: '650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853',
    },
  },
} as const satisfies Record<string, ModelPack>;

export type PackId = keyof typeof MODEL_PACKS;

/** The languages offered in the app: those whose transcription was tested here. The packs contain a few more. */
export const LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', pack: 'en-es-it-pt' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', pack: 'hi-mr-ur' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', pack: 'ta-te-kn-ml' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', pack: 'en-es-it-pt' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', pack: 'en-es-it-pt' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', pack: 'en-es-it-pt' },
] as const satisfies readonly { code: string; name: string; nativeName: string; pack: PackId }[];

export type LanguageCode = (typeof LANGUAGES)[number]['code'];
export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export const isLanguage = (value: unknown): value is LanguageCode => LANGUAGES.some(({ code }) => code === value);

export const languageOf = (code: LanguageCode) => LANGUAGES.find((language) => language.code === code)!;

/** The packs that recognize these languages. */
export const packsFor = (codes: readonly LanguageCode[]): PackId[] => [
  ...new Set(codes.map((code) => languageOf(code).pack)),
];

/** Every file needed to recognize these languages, and to tell them apart if there are several. */
export const filesFor = (codes: readonly LanguageCode[]): ModelFile[] => [
  VAD_FILE,
  ...packsFor(codes).map((id) => MODEL_PACKS[id].file),
  ...(codes.length > 1 ? [DETECTOR_FILE] : []),
];

const fileName = (file: ModelFile): string => file.url.slice(BASE_URL.length);

/** The files that the desktop app brings along, so that the default language works at once and offline. */
export const BUNDLED_FILES: readonly ModelFile[] = filesFor([DEFAULT_LANGUAGE]);

/** Where the desktop app serves a file it brought along; null for other files, and in browsers. */
export const bundledUrl = (file: ModelFile): string | null =>
  globalThis.location?.protocol === 'app:' && BUNDLED_FILES.includes(file) ? `/models/${fileName(file)}` : null;

/** What has to be downloaded for these languages. */
export const downloadSize = (codes: readonly LanguageCode[]): number =>
  filesFor(codes).reduce((sum, file) => sum + (bundledUrl(file) ? 0 : file.bytes), 0);
