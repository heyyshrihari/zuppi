import type { ClipboardWriter } from './ports';

export type CopyResult = 'copied' | 'empty' | 'failed';

/** Copies final text. Blank text never replaces what the user has on the clipboard. */
export async function copyText(clipboard: ClipboardWriter, text: string): Promise<CopyResult> {
  if (text.trim() === '') return 'empty';
  try {
    await clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
