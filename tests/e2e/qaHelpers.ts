import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { Page } from '@playwright/test';

export const QA_ARTIFACTS_DIR = path.resolve(process.cwd(), 'qa-artifacts');

export interface QaLogCollector {
  consoleErrors: string[];
  pageErrors: string[];
  crashes: string[];
  dispose: () => void;
}

export interface PngAnalysis {
  width: number;
  height: number;
  sampledPixels: number;
  uniqueColors: number;
  minLuminance: number;
  maxLuminance: number;
  luminanceRange: number;
}

export function ensureQaArtifactsDir(): string {
  fs.mkdirSync(QA_ARTIFACTS_DIR, { recursive: true });
  return QA_ARTIFACTS_DIR;
}

export function attachQaLoggers(page: Page): QaLogCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const crashes: string[] = [];

  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  };

  const onPageError = (error: Error) => {
    pageErrors.push(error.stack || error.message);
  };

  const onCrash = () => {
    crashes.push(`Page crashed at ${new Date().toISOString()}`);
  };

  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  page.on('crash', onCrash);

  return {
    consoleErrors,
    pageErrors,
    crashes,
    dispose: () => {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('crash', onCrash);
    },
  };
}

export function writeQaArtifactJson(filename: string, data: unknown): string {
  ensureQaArtifactsDir();
  const filePath = path.join(QA_ARTIFACTS_DIR, filename);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return filePath;
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Decodes an 8-bit RGB or RGBA PNG buffer and samples pixel variance
 * to detect blank or single-color rendering failures.
 */
export function analyzePngBuffer(buffer: Buffer): PngAnalysis {
  const pngSignature = '89504e470d0a1a0a';
  if (buffer.subarray(0, 8).toString('hex') !== pngSignature) {
    throw new Error('Invalid PNG buffer signature');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buffer.subarray(offset + 8, offset + 8 + length);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data.readUInt8(8);
      colorType = data.readUInt8(9);
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }

    offset += 12 + length;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType})`,
    );
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const pixels = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const outRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const rawByte = raw[rowStart + 1 + x];
      const left = x >= bpp ? pixels[outRow + x - bpp] : 0;
      const up = y > 0 ? pixels[prevRow + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[prevRow + x - bpp] : 0;

      let recon = rawByte;
      if (filter === 1) recon = (rawByte + left) & 0xff;
      else if (filter === 2) recon = (rawByte + up) & 0xff;
      else if (filter === 3) recon = (rawByte + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (rawByte + paethPredictor(left, up, upLeft)) & 0xff;

      pixels[outRow + x] = recon;
    }
  }

  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));
  const colors = new Set<number>();
  let minLum = 255;
  let maxLum = 0;
  let sampledPixels = 0;

  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const idx = y * stride + x * bpp;
      const r = pixels[idx];
      const g = pixels[idx + 1];
      const b = pixels[idx + 2];
      // Bucket to 5 bits per channel to avoid anti-aliasing noise inflation
      const bucket = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      colors.add(bucket);

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
      sampledPixels++;
    }
  }

  return {
    width,
    height,
    sampledPixels,
    uniqueColors: colors.size,
    minLuminance: minLum,
    maxLuminance: maxLum,
    luminanceRange: maxLum - minLum,
  };
}
