// Generates the menu bar / tray icons (a minimal sun glyph, no image deps).
//
// - tray-template.png: black glyph on transparency. Used on macOS with
//   `icon_as_template`, so the system renders it white on dark menu bars and
//   black on light ones — the platform-standard behaviour.
// - tray.png: white glyph for Windows, where tray icons are usually white.
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SIZE = 32; // 16 pt @2x, the usual macOS menu bar icon size.
const SS = 4; // supersampling factor

const out = dirname(fileURLToPath(import.meta.url));

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
function segmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const t = clamp01((apx * abx + apy * aby) / (abx * abx + aby * aby));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

const cx = SIZE / 2;
const cy = SIZE / 2;
const discRadius = 5.9;
const rayStart = 8.0;
const rayEnd = 11.2;
const rayHalfWidth = 0.85;

const rays = [];
for (let i = 0; i < 8; i++) {
  const angle = (Math.PI * 2 * i) / 8;
  rays.push({
    ax: cx + Math.cos(angle) * rayStart,
    ay: cy + Math.sin(angle) * rayStart,
    bx: cx + Math.cos(angle) * rayEnd,
    by: cy + Math.sin(angle) * rayEnd,
  });
}

// Coverage (0..1) of the sun glyph at a point, in output-pixel coordinates.
function coverage(px, py) {
  const dist = Math.hypot(px - cx, py - cy);
  let alpha = smoothstep(discRadius + 0.5, discRadius - 0.5, dist);
  for (const ray of rays) {
    const rd = segmentDistance(px, py, ray.ax, ray.ay, ray.bx, ray.by);
    alpha = Math.max(
      alpha,
      smoothstep(rayHalfWidth + 0.4, rayHalfWidth - 0.4, rd),
    );
  }
  return clamp01(alpha);
}

function render(red, green, blue) {
  const png = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      let sum = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          sum += coverage(
            x + (sx + 0.5) / SS,
            y + (sy + 0.5) / SS,
          );
        }
      }
      const alpha = sum / (SS * SS);
      const o = (y * SIZE + x) * 4;
      png[o] = red;
      png[o + 1] = green;
      png[o + 2] = blue;
      png[o + 3] = Math.round(alpha * 255);
    }
  }
  return png;
}

// PNG encoding (RGBA, 8-bit).
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function encode(png) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // colour type: RGBA
  const stride = SIZE * 4 + 1;
  const raw = Buffer.alloc(SIZE * stride);
  for (let y = 0; y < SIZE; y++) {
    raw[y * stride] = 0; // no filter
    png.copy(raw, y * stride + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const iconsDir = join(out, "..", "src-tauri", "icons");
const targets = [
  // Template image: pure black + alpha; macOS recolours it automatically.
  ["tray-template.png", encode(render(0, 0, 0))],
  // Windows / fallback: white glyph.
  ["tray.png", encode(render(255, 255, 255))],
];

for (const [name, data] of targets) {
  const target = join(iconsDir, name);
  writeFileSync(target, data);
  console.log(`Wrote ${target} (${data.length} bytes)`);
}
