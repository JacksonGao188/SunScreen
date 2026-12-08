// Generates the SunScreen app icon as a PNG (no native image deps required).
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SIZE = 1024;
const SS = 3; // supersampling factor
const W = SIZE * SS;

const out = dirname(fileURLToPath(import.meta.url));

function mix(a, b, t) {
  return a.map((v, i) => v + (b[i] - v) * t);
}
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}
function roundedRectDistance(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r);
  const qy = Math.abs(py - cy) - (h / 2 - r);
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}
function segmentDistance(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const t = clamp01((apx * abx + apy * aby) / (abx * abx + aby * aby));
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t));
}

const bgOuter = [0x24, 0x1b, 0x16];
const bgInner = [0x17, 0x1b, 0x25];
const sunLight = [0xf7, 0xd8, 0xb5];
const sunDeep = [0xf4, 0xa6, 0x5d];
const sunEdge = [0xe8, 0x8a, 0x3c];

const cx = W / 2;
const cy = W / 2;
// Keep the squircle at ~80% of the canvas and the sun glyph at ~60% of the
// tile so the icon matches the optical size of standard macOS app icons.
const radius = W * 0.155;
const rayStart = W * 0.195;
const rayEnd = W * 0.255;
const rayWidth = W * 0.0165;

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

// Render at high resolution.
const hi = Buffer.alloc(W * W * 4);
for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const idx = (y * W + x) * 4;
    // Background: rounded square with a subtle diagonal gradient.
    const d = roundedRectDistance(
      x + 0.5,
      y + 0.5,
      W * 0.098,
      W * 0.098,
      W * 0.804,
      W * 0.804,
      W * 0.178,
    );
    const bgAlpha = smoothstep(2.0, -2.0, d);
    const gradT = clamp01((x + y) / (2 * W));
    let color = mix(bgInner, bgOuter, gradT * 0.9);
    // Warm light wash in the upper left.
    const wash = Math.max(0, 1 - Math.hypot(x - W * 0.3, y - W * 0.26) / (W * 0.5));
    color = mix(color, [0x3a, 0x2a, 0x1e], wash * 0.55);

    let r = color[0], g = color[1], b = color[2], a = bgAlpha * 255;

    // Sun disc with radial gradient.
    const dist = Math.hypot(x - cx, y - cy);
    const discEdge = radius + 3;
    const discAlpha = smoothstep(discEdge, discEdge - 3, dist);
    if (discAlpha > 0) {
      const t = clamp01(dist / radius);
      let sun = mix(sunLight, sunDeep, Math.pow(t, 0.85));
      if (dist > radius - 4) sun = mix(sun, sunEdge, 0.5);
      r = r + (sun[0] - r) * discAlpha;
      g = g + (sun[1] - g) * discAlpha;
      b = b + (sun[2] - b) * discAlpha;
    }

    // Rays.
    let rayAlpha = 0;
    for (const ray of rays) {
      const rd = segmentDistance(x + 0.5, y + 0.5, ray.ax, ray.ay, ray.bx, ray.by);
      rayAlpha = Math.max(rayAlpha, smoothstep(rayWidth, rayWidth - 2.2, rd));
    }
    if (rayAlpha > 0) {
      const sun = mix(sunDeep, sunEdge, 0.25);
      r = r + (sun[0] - r) * rayAlpha;
      g = g + (sun[1] - g) * rayAlpha;
      b = b + (sun[2] - b) * rayAlpha;
    }

    hi[idx] = Math.round(clamp01(r / 255) * 255);
    hi[idx + 1] = Math.round(clamp01(g / 255) * 255);
    hi[idx + 2] = Math.round(clamp01(b / 255) * 255);
    hi[idx + 3] = Math.round(clamp01(a / 255) * 255);
  }
}

// Downsample with a box filter.
const png = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
        r += hi[i];
        g += hi[i + 1];
        b += hi[i + 2];
        a += hi[i + 3];
      }
    }
    const n = SS * SS;
    const o = (y * SIZE + x) * 4;
    png[o] = Math.round(r / n);
    png[o + 1] = Math.round(g / n);
    png[o + 2] = Math.round(b / n);
    png[o + 3] = Math.round(a / n);
  }
}

// PNG encoding.
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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
const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8;
header[9] = 6;
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  png.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}
const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const file = Buffer.concat([
  signature,
  chunk("IHDR", header),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const target = join(out, "..", "src-tauri", "icon-source.png");
writeFileSync(target, file);
console.log(`Wrote ${target} (${file.length} bytes)`);
