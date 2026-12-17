#!/usr/bin/env node
/**
 * Zero-dependency high-precision PNG icon generator for XPlus (16, 32, 48, 128).
 * Borderless obsidian squircle + enlarged sharp white X + vivid orange "+" wrapped in
 * a crisp white sticker outline for high contrast on both light-gray and dark toolbars.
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
    raw[y * (stride + 1)] = 0;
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

function clamp01(t) {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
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

/**
 * Exact point-in-convex-quad test (vertices in clockwise order in screen coords).
 */
function insideQuad(px, py, poly) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    const cross = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
    if (cross === 0) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (sign !== s) return false;
  }
  return true;
}

/**
 * Size-tuned geometry in 0..128 canonical space.
 * Crisp white outer stroke wraps the vivid orange "+" while maintaining clear black separation from X.
 */
function getProfile(size) {
  if (size <= 16) {
    return {
      plateCx: 60,
      plateCy: 68,
      bgHalf: 60,
      cornerR: 24,
      hollowSlit: false,
      xMain: [[10, 30], [36, 30], [88, 116], [62, 116]],
      xCross: [[70, 30], [88, 30], [28, 116], [10, 116]],
      xSlit: null,
      plusCx: 96,
      plusCy: 31,
      plusHalfLen: 22.0,
      plusHalfThick: 7.8,
      plusR: 2.0,
      whiteStroke: 8.0,
      sepGap: 4.0
    };
  }
  if (size <= 32) {
    return {
      plateCx: 60,
      plateCy: 66,
      bgHalf: 58,
      cornerR: 26,
      hollowSlit: false,
      xMain: [[11, 29], [37, 29], [89, 115], [63, 115]],
      xCross: [[73, 29], [89, 29], [27, 115], [11, 115]],
      xSlit: null,
      plusCx: 96,
      plusCy: 31,
      plusHalfLen: 23.0,
      plusHalfThick: 8.0,
      plusR: 3.2,
      whiteStroke: 7.6,
      sepGap: 3.5
    };
  }
  // 48px and 128px: heroic enlarged X-native double-ribbon + overlapping white-outlined orange "+"
  return {
    plateCx: 60,
    plateCy: 66,
    bgHalf: 58,
    cornerR: 26,
    hollowSlit: true,
    xMain: [[12, 28], [38, 28], [90, 114], [64, 114]],
    xCross: [[75, 28], [89, 28], [26, 114], [12, 114]],
    xSlit: [[23.8, 35.5], [34.4, 35.5], [77.2, 106.5], [66.6, 106.5]],
    plusCx: 96.5,
    plusCy: 30.5,
    plusHalfLen: 23.5,
    plusHalfThick: 7.8,
    plusR: 3.5,
    whiteStroke: 7.0,
    sepGap: 3.2
  };
}

/**
 * Evaluate borderless obsidian + white X + white-outlined vivid orange "+" at (x, y) in [0, 128].
 */
function sampleIcon(x, y, profile) {
  // 1. Vivid orange "+" core (#FF6B00 -> #FF9500)
  const pv = sdRoundedBox(
    x - profile.plusCx,
    y - profile.plusCy,
    profile.plusHalfThick,
    profile.plusHalfLen,
    profile.plusR
  );
  const ph = sdRoundedBox(
    x - profile.plusCx,
    y - profile.plusCy,
    profile.plusHalfLen,
    profile.plusHalfThick,
    profile.plusR
  );
  const plusDist = Math.min(pv, ph);

  if (plusDist <= 0) {
    const pT = clamp01(
      ((x - (profile.plusCx - profile.plusHalfLen)) + ((profile.plusCy + profile.plusHalfLen) - y)) /
      (profile.plusHalfLen * 4)
    );
    const pr = 255;
    const pg = Math.round(lerp(107, 152, pT));
    const pb = Math.round(lerp(0, 8, pT));
    return [pr, pg, pb, 255];
  }

  // 2. Crisp pure-white outer stroke wrapping the "+" (exact uniform SDF offset!)
  if (plusDist <= profile.whiteStroke) {
    return [255, 255, 255, 255];
  }

  // Keep the outer top-right corner pocket behind "+" 100% transparent (zero stray corner speck)
  if (x >= profile.plusCx && y <= profile.plusCy) {
    return [0, 0, 0, 0];
  }

  // 3. Clean borderless obsidian squircle plate (#191D24 -> #0B0E12)
  const bgDist = sdRoundedBox(
    x - profile.plateCx,
    y - profile.plateCy,
    profile.bgHalf,
    profile.bgHalf,
    profile.cornerR
  );
  if (bgDist > 0) return [0, 0, 0, 0];

  const diagT = clamp01((x + y) / 256);
  const bgR = Math.round(lerp(25, 11, diagT));
  const bgG = Math.round(lerp(29, 14, diagT));
  const bgB = Math.round(lerp(36, 18, diagT));

  // 4. Heroic enlarged crisp white geometric X (cleanly separated where "+" badge overlaps)
  if (plusDist <= profile.whiteStroke + profile.sepGap) {
    return [bgR, bgG, bgB, 255];
  }
  const inMain = insideQuad(x, y, profile.xMain);
  const inCross = insideQuad(x, y, profile.xCross);
  const inSlit = profile.hollowSlit && profile.xSlit ? insideQuad(x, y, profile.xSlit) : false;

  if (inMain) {
    return inSlit ? [bgR, bgG, bgB, 255] : [255, 255, 255, 255];
  }
  if (inCross) {
    return [255, 255, 255, 255];
  }

  return [bgR, bgG, bgB, 255];
}

function renderIcon(size) {
  const ss = size <= 32 ? 8 : 6;
  const profile = getProfile(size);
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rr = 0;
      let gg = 0;
      let bb = 0;
      let aa = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const cx = ((px + (sx + 0.5) / ss) / size) * 128;
          const cy = ((py + (sy + 0.5) / ss) / size) * 128;
          const [r, g, b, a] = sampleIcon(cx, cy, profile);
          const alpha = a / 255;
          rr += r * alpha;
          gg += g * alpha;
          bb += b * alpha;
          aa += a;
        }
      }
      const samples = ss * ss;
      const outA = aa / samples;
      const idx = (py * size + px) * 4;
      if (outA > 0.001) {
        const norm = aa / 255;
        rgba[idx] = Math.min(255, Math.round(rr / norm));
        rgba[idx + 1] = Math.min(255, Math.round(gg / norm));
        rgba[idx + 2] = Math.min(255, Math.round(bb / norm));
        rgba[idx + 3] = Math.min(255, Math.round(outA));
      }
    }
  }
  return encodePngRGBA(size, size, rgba);
}

fs.mkdirSync(ASSETS_DIR, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const outPath = path.join(ASSETS_DIR, `icon-${size}.png`);
  fs.writeFileSync(outPath, renderIcon(size));
  console.log(`Generated ${outPath}`);
}
