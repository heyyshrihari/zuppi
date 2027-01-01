import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { BrowserWindow } from 'electron';

interface Size {
  readonly width: number;
  readonly height: number;
}

interface NativeModule {
  setGlass(handle: Buffer, x: number, y: number, width: number, height: number): boolean;
}

let native: NativeModule | null = null;

/** Puts a capsule of Liquid Glass in the middle of a window. Returns false where the system has none. */
export function placeGlass(window: BrowserWindow, area: Size, capsule: Size): boolean {
  if (process.platform !== 'darwin' || window.isDestroyed()) return false;
  const path = join(__dirname, 'native/glass.node');
  native ??= createRequire(path)(path) as NativeModule;
  const width = Math.min(capsule.width, area.width);
  const height = Math.min(capsule.height, area.height);
  return native.setGlass(
    window.getNativeWindowHandle(),
    (area.width - width) / 2,
    (area.height - height) / 2,
    width,
    height,
  );
}
