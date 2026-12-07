#!/usr/bin/env node
// Render the Hambaft vector mark into the platform raster sizes from the same
// 64x64 geometry used by apps/website/public/hambaft-mark.svg.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const colors = {
  background: [33, 25, 53],
  white: [255, 255, 255],
  tint: [208, 196, 255],
};

function inRoundRect(x, y) {
  const left = 2, top = 2, right = 62, bottom = 62, radius = 14;
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = x < left + radius ? left + radius : x > right - radius ? right - radius : x;
  const cy = y < top + radius ? top + radius : y > bottom - radius ? bottom - radius : y;
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

function inRect(x, y, x1, y1, x2, y2) {
  return x >= x1 && x < x2 && y >= y1 && y < y2;
}

function colorAt(x, y, monochrome) {
  const leftStem = inRect(x, y, 17, 18, 25, 46);
  const rightStem = inRect(x, y, 39, 18, 47, 46);
  const crossbar = inRect(x, y, 25, 29, 39, 35);
  if (leftStem || rightStem || crossbar) return monochrome ? colors.white : crossbar ? colors.tint : colors.white;
  return !monochrome && inRoundRect(x, y) ? colors.background : null;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(name, data) {
  const type = Buffer.from(name);
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length, 0);
  type.copy(result, 4);
  data.copy(result, 8);
  result.writeUInt32BE(crc32(Buffer.concat([type, data])), 8 + data.length);
  return result;
}

function renderPng(size, { monochrome = false } = {}) {
  const samples = size >= 256 ? 2 : 4;
  const rows = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 4);
    rows[row] = 0;
    for (let x = 0; x < size; x++) {
      let red = 0, green = 0, blue = 0, alpha = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const pointX = 64 * (x + (sx + 0.5) / samples) / size;
          const pointY = 64 * (y + (sy + 0.5) / samples) / size;
          const color = colorAt(pointX, pointY, monochrome);
          if (!color) continue;
          red += color[0]; green += color[1]; blue += color[2]; alpha++;
        }
      }
      const offset = row + 1 + x * 4;
      const count = samples * samples;
      if (alpha) {
        rows[offset] = Math.round(red / alpha);
        rows[offset + 1] = Math.round(green / alpha);
        rows[offset + 2] = Math.round(blue / alpha);
        rows[offset + 3] = Math.round((255 * alpha) / count);
      }
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function writePng(file, size, options) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, renderPng(size, options));
}

function makeIco(file, sizes) {
  const frames = sizes.map((size) => renderPng(size));
  const headerSize = 6 + frames.length * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = headerSize;
  frames.forEach((frame, index) => {
    const entry = 6 + index * 16;
    const size = sizes[index];
    header[entry] = size === 256 ? 0 : size;
    header[entry + 1] = size === 256 ? 0 : size;
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(frame.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += frame.length;
  });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([header, ...frames]));
}

function updateAssetSet(directory) {
  const contentsPath = path.join(directory, 'Contents.json');
  const contents = JSON.parse(fs.readFileSync(contentsPath, 'utf8'));
  const sizes = new Map();
  for (const image of contents.images ?? []) {
    if (!image.filename || !image.size) continue;
    const logicalSize = Number.parseFloat(image.size.split('x')[0]);
    const scale = Number.parseFloat((image.scale ?? '1x').replace('x', ''));
    sizes.set(image.filename, Math.max(1, Math.round(logicalSize * scale)));
  }
  for (const [filename, size] of sizes) writePng(path.join(directory, filename), size);
}

for (const platform of ['ios', 'macos']) {
  updateAssetSet(path.join(root, platform, 'Runner/Assets.xcassets/AppIcon.appiconset'));
}

const android = path.join(root, 'android/app/src/main/res');
for (const [folder, size] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) {
  const directory = path.join(android, `mipmap-${folder}`);
  for (const name of ['ic_launcher.png', 'ic_launcher_round.png']) writePng(path.join(directory, name), size);
  writePng(path.join(directory, 'ic_launcher_foreground.png'), size, { monochrome: true });
  writePng(path.join(directory, 'ic_launcher_monochrome.png'), size, { monochrome: true });
}

for (const [name, size, monochrome] of [
  ['Icon-192.png', 192, false], ['Icon-512.png', 512, false],
  ['Icon-maskable-192.png', 192, false], ['Icon-maskable-512.png', 512, false],
]) writePng(path.join(root, 'web/icons', name), size, { monochrome });
writePng(path.join(root, 'web/favicon.png'), 32);
writePng(path.join(root, 'linux/packaging/assets/logo.png'), 256);
makeIco(path.join(root, 'windows/runner/resources/app_icon.ico'), [16, 32, 48, 256]);

console.log('Generated Hambaft iOS, macOS, Android, web, Linux and Windows icons.');
