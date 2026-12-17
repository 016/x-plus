#!/usr/bin/env node
/**
 * Zero-dependency PNG icon generator for XPlus (16, 48, 128).
 * Uses 4x supersampling + pure Node zlib PNG encoding for crisp edges.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '..', 'assets');

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRGBA(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    r
  );
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

/**
 * Evaluate normalized icon color at (u, v) in [0, 1] x [0, 1].
 * Returns [r, g, b, a] in 0..255.
 */
function sampleIcon(u, v) {
  const cx = u - 0.5;
  const cy = v - 0.5;

  // Outer squircle background
  const bgDist = sdRoundedBox(cx, cy, 0.468, 0.468, 0.215);
  if (bgDist > 0) return [0, 0, 0, 0];

  // Subtle dark border (#2F3336) around dark background (#0B0E11)
  let r = 11;
  let g = 14;
  let b = 17;
  if (bgDist > -0.032) {
    r = 47;
    g = 51;
    b = 54;
  }

  // Crisp white geometric "X" shifted slightly left-bottom to leave breathing room for "+"
  const strokeMain = 0.062;
  const strokeThin = 0.052;
  const d1 = sdSegment(u, v, 0.24, 0.30, 0.56, 0.74) - strokeMain;
  const d2 = sdSegment(u, v, 0.55, 0.30, 0.23, 0.74) - strokeThin;
  if (d1 <= 0 || d2 <= 0) {
    return [255, 255, 255, 255];
  }

  // Vibrant X-Blue "+" in top-right quadrant (#1D9BF0) with clean separation
  const plusCx = 0.765;
  const plusCy = 0.285;
  const pv = sdRoundedBox(u - plusCx, v - plusCy, 0.034, 0.105, 0.022);
  const ph = sdRoundedBox(u - plusCx, v - plusCy, 0.105, 0.034, 0.022);
  if (pv <= 0 || ph <= 0) {
    return [29, 155, 240, 255];
  }

  return [r, g, b, 255];
}

function renderIcon(size) {
  const ss = 4; // 4x4 supersampling
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let aa = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const [r, g, b, a] = sampleIcon(u, v);
          const alpha = a / 255;
          rr += r * alpha;
          gg += g * alpha;
          bb += b * alpha;
          aa += a;
        }
      }
      const samples = ss * ss;
      const outA = aa / samples;
      const idx = (y * size + x) * 4;
      if (outA > 0.001) {
        const norm = aa / 255;
        rgba[idx] = Math.round(rr / norm);
        rgba[idx + 1] = Math.round(gg / norm);
        rgba[idx + 2] = Math.round(bb / norm);
        rgba[idx + 3] = Math.round(outA);
      }
    }
  }
  return encodePngRGBA(size, size, rgba);
}

fs.mkdirSync(ASSETS_DIR, { recursive: true });
for (const size of [16, 48, 128]) {
  const outPath = path.join(ASSETS_DIR, `icon-${size}.png`);
  fs.writeFileSync(outPath, renderIcon(size));
  console.log(`Generated ${outPath}`);
}
