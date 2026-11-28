// Generates scripts/app-icon.png (1024x1024) without external dependencies.
// Then: `npx tauri icon scripts/app-icon.png -o src-tauri/icons`
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const S = 1024;
const px = new Uint8ClampedArray(S * S * 4);

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;

function roundedRectSDF(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - hw + r;
  const qy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
function segSDF(x, y, ax, ay, bx, by) {
  const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay;
  const h = clamp((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// Heartbeat "pulse" polyline + prompt chevron.
const pulse = [[170, 560], [380, 560], [440, 420], [520, 720], [600, 330], [660, 560], [854, 560]];
const chevron = [[250, 300], [340, 360], [250, 420]];

function blend(i, r, g, b, a) {
  const o = 1 - a;
  px[i] = px[i] * o + r * a;
  px[i + 1] = px[i + 1] * o + g * a;
  px[i + 2] = px[i + 2] * o + b * a;
  px[i + 3] = Math.max(px[i + 3], a * 255);
}

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4;
    const d = roundedRectSDF(x, y, 512, 512, 460, 460, 200);
    const a = clamp(0.5 - d);
    if (a <= 0) continue;
    const t = y / S;
    blend(i, mix(18, 8, t), mix(32, 18, t), mix(58, 34, t), a); // navy gradient
    // border glow
    const edge = clamp(1 - Math.abs(d + 8) / 6) * 0.6;
    if (edge > 0) blend(i, 34, 211, 238, edge * a);

    let dl = Infinity;
    for (let k = 0; k < pulse.length - 1; k++) dl = Math.min(dl, segSDF(x, y, ...pulse[k], ...pulse[k + 1]));
    const glow = clamp(1 - dl / 70) ** 2 * 0.35;
    if (glow > 0) blend(i, 34, 211, 238, glow * a);
    const line = clamp(0.5 - (dl - 26));
    if (line > 0) blend(i, 103, 232, 249, line * a);

    let dc = Infinity;
    for (let k = 0; k < chevron.length - 1; k++) dc = Math.min(dc, segSDF(x, y, ...chevron[k], ...chevron[k + 1]));
    const ch = clamp(0.5 - (dc - 18));
    if (ch > 0) blend(i, 148, 163, 184, ch * a);
    const cursor = roundedRectSDF(x, y, 420, 410, 50, 12, 6);
    const cu = clamp(0.5 - cursor);
    if (cu > 0) blend(i, 148, 163, 184, cu * a);
  }
}

// --- minimal PNG encoder ---
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const raw = Buffer.alloc((S * 4 + 1) * S);
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  Buffer.from(px.buffer, y * S * 4, S * 4).copy(raw, y * (S * 4 + 1) + 1);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0);
ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const out = fileURLToPath(new URL("./app-icon.png", import.meta.url));
writeFileSync(out, png);
console.log("wrote", out);
