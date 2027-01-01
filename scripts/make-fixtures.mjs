// Generates synthetic speech for the tests with the macOS `say` command. The files stay out of version control.
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

if (process.platform !== 'darwin') {
  console.error('Speech fixtures need macOS (`say`).');
  process.exit(1);
}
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
  // For the browser's fake microphone, which plays the file in a loop: speech, then a long silence.
  {
    name: 'microphone',
    rate: 48000,
    text: '[[slnc 700]] Please send the updated project report to the marketing team before Friday. [[slnc 30000]]',
  },
];

await mkdir(out, { recursive: true });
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
