import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import esbuild from 'esbuild';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Generates a crisp rounded-square brand icon PNG (blue badge with white "C"). */
function createBrandIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.22;
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const outerR = size * 0.31;
  const innerR = size * 0.17;

  for (let y = 0; y < size; y += 1) {
    const rowOffset = y * (size * 4 + 1);
    raw[rowOffset] = 0; // filter type 0

    for (let x = 0; x < size; x += 1) {
      const px = rowOffset + 1 + x * 4;
      const dxCorner = Math.max(0, Math.abs(x - cx) - (size / 2 - radius));
      const dyCorner = Math.max(0, Math.abs(y - cy) - (size / 2 - radius));
      const insideRoundedRect = dxCorner * dxCorner + dyCorner * dyCorner <= radius * radius;

      if (!insideRoundedRect) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      const isC = dist <= outerR && dist >= innerR && !(dx > 0 && Math.abs(dy) < outerR * 0.42);

      if (isC) {
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else {
        raw[px] = 29;
        raw[px + 1] = 78;
        raw[px + 2] = 216;
        raw[px + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(path.join(distDir, 'icons'), { recursive: true });
cpSync(publicDir, distDir, { recursive: true });

for (const size of [16, 48, 128]) {
  writeFileSync(path.join(distDir, 'icons', `icon-${size}.png`), createBrandIconPng(size));
}

await Promise.all([
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/background.ts')],
    outfile: path.join(distDir, 'background.js'),
    bundle: true,
    format: 'esm',
    target: 'chrome120',
    platform: 'browser'
  }),
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/popup/popup.ts')],
    outfile: path.join(distDir, 'popup.js'),
    bundle: true,
    format: 'esm',
    target: 'chrome120',
    platform: 'browser'
  }),
  esbuild.build({
    entryPoints: [path.join(rootDir, 'src/extract-page.ts')],
    outfile: path.join(distDir, 'extract-page.js'),
    bundle: true,
    format: 'iife',
    globalName: '__contrateMeExtract',
    footer: { js: '__contrateMeExtract.extractedJob;' },
    target: 'chrome120',
    platform: 'browser'
  })
]);
