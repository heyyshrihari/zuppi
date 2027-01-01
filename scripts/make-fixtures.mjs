// Prepares the speech for the tests. The files stay out of version control.
// The fake microphone needs no more than Node, so that the desktop tests run on every system. The other sentences come
// from the macOS `say` command; tests that need them are skipped elsewhere.
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const out = join(dirname(fileURLToPath(import.meta.url)), '../.fixtures');
const FIXTURES = [
  { name: 'short', rate: 48000, text: 'Please send the updated project report to the marketing team before Friday.' },
  {
    name: 'pauses',
    rate: 44100,
    text: 'I will review the design today. [[slnc 1800]] Then we can discuss the budget tomorrow morning.',
  },
  {
    name: 'fast',
    rate: 48000,
    args: ['-r', '240'],
    text: 'The quick brown fox jumps over the lazy dog, and then it runs back across the field to find its friends.',
  },
  {
    name: 'slow',
    rate: 48000,
    args: ['-r', '110'],
    text: 'The meeting starts at noon in the main conference room.',
  },
  {
    name: 'paragraph',
    rate: 48000,
    text: 'Good morning everyone. Today I want to talk about our plans for the next quarter. First, we need to improve the speed of the application, because customers have complained about slow loading times. Second, we should write better documentation, so that new developers can start quickly.',
  },
  { name: 'hindi', rate: 48000, voice: 'Lekha', text: 'आज मौसम बहुत अच्छा है, चलो बाहर घूमने चलते हैं।' },
  { name: 'telugu', rate: 44100, voice: 'Geeta', text: 'దయచేసి శుక్రవారం లోపు కొత్త నివేదికను పంపండి.' },
  {
    name: 'spanish',
    rate: 48000,
    voice: 'Mónica',
    text: 'Por favor, envía el informe actualizado al equipo antes del viernes.',
  },
  {
    name: 'microphone-hindi',
    rate: 48000,
    voice: 'Lekha',
    text: '[[slnc 700]] आज मौसम बहुत अच्छा है, चलो बाहर घूमने चलते हैं। [[slnc 30000]]',
  },
];

await mkdir(out, { recursive: true });

/** The browser plays the file in a loop: a short silence, the sentence, then a long silence. */
async function makeMicrophone() {
  const HEADER = 44;
  // 16-bit mono. Made with the voice "ljspeech" of Piper, which was trained on recordings in the public domain.
  const wav = await readFile(join(out, '../e2e/speech/report.wav'));
  const rate = wav.readUInt32LE(24);
  const silence = (seconds) => Buffer.alloc(2 * Math.round(rate * seconds));
  const sound = Buffer.concat([silence(0.7), wav.subarray(HEADER), silence(30)]);
  const header = Buffer.from(wav.subarray(0, HEADER));
  header.writeUInt32LE(HEADER - 8 + sound.length, 4);
  header.writeUInt32LE(sound.length, 40);
  await writeFile(join(out, 'microphone.wav'), Buffer.concat([header, sound]));
}
await makeMicrophone();

if (process.platform !== 'darwin') {
  console.log('Wrote the fake microphone. The other sentences need macOS.');
  process.exit();
}
const run = promisify(execFile);
await Promise.all(
  FIXTURES.map(({ name, rate, args = [], voice = 'Samantha', text }) =>
    run('say', [
      '-v',
      voice,
      ...args,
      '--file-format=WAVE',
      `--data-format=LEI16@${rate}`,
      '-o',
      join(out, `${name}.wav`),
      text,
    ]),
  ),
);
console.log(`Wrote ${FIXTURES.length} fixtures to ${out}`);
