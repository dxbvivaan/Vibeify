import fs from 'node:fs';
import zlib from 'node:zlib';

const outPath = process.argv[2];
if (!outPath) {
  console.error('Usage: node scripts/make-icon.mjs <output.png>');
  process.exit(1);
}

const SIZE = 1024;
const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function distToArc(px, py, cx, cy, r, a0, a1) {
  const dx = px - cx;
  const dy = py - cy;
  const angle = Math.atan2(dy, dx);
  if (angle < a0 || angle > a1) {
    const d0 = Math.hypot(px - (cx + r * Math.cos(a0)), py - (cy + r * Math.sin(a0)));
    const d1 = Math.hypot(px - (cx + r * Math.cos(a1)), py - (cy + r * Math.sin(a1)));
    return Math.min(d0, d1);
  }
  return Math.abs(Math.hypot(dx, dy) - r);
}

const cx = SIZE / 2;
const cy = SIZE / 2;
const cornerR = 190;
const boxHalf = 450;

for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (1 + SIZE * 4);
  raw[rowStart] = 0; // filter type 0
  for (let x = 0; x < SIZE; x++) {
    const off = rowStart + 1 + x * 4;

    // Rounded square mask
    const qx = Math.abs(x - cx) - (boxHalf - cornerR);
    const qy = Math.abs(y - cy) - (boxHalf - cornerR);
    const boxDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - cornerR;
    if (boxDist > 1.5) {
      raw[off] = 0;
      raw[off + 1] = 0;
      raw[off + 2] = 0;
      raw[off + 3] = 0;
      continue;
    }

    const boxAlpha = Math.max(0, Math.min(1, 0.5 - boxDist));
    // Dark background gradient (#191414 -> #0c0c0c)
    const grad = y / SIZE;
    let r = Math.round(28 - grad * 14);
    let g = Math.round(28 - grad * 14);
    let b = Math.round(28 - grad * 14);

    // Spotify green circle
    const cDist = Math.hypot(x - cx, y - cy) - 310;
    if (cDist < 1.5) {
      const ca = Math.max(0, Math.min(1, 0.5 - cDist));
      r = Math.round(r * (1 - ca) + 29 * ca);
      g = Math.round(g * (1 - ca) + 185 * ca);
      b = Math.round(b * (1 - ca) + 84 * ca);
    }

    // 3 classic curved wave arcs (slightly tilted)
    const arcs = [
      { ax: cx - 18, ay: cy + 315, rad: 430, a0: -1.96, a1: -1.10, halfW: 24 },
      { ax: cx - 18, ay: cy + 335, rad: 350, a0: -1.94, a1: -1.12, halfW: 20 },
      { ax: cx - 18, ay: cy + 355, rad: 270, a0: -1.92, a1: -1.14, halfW: 17 },
    ];
    for (const arc of arcs) {
      const d = distToArc(x, y, arc.ax, arc.ay, arc.rad, arc.a0, arc.a1) - arc.halfW;
      if (d < 1.5) {
        const aa = Math.max(0, Math.min(1, 0.5 - d));
        r = Math.round(r * (1 - aa) + 18 * aa);
        g = Math.round(g * (1 - aa) + 18 * aa);
        b = Math.round(b * (1 - aa) + 18 * aa);
      }
    }

    raw[off] = r;
    raw[off + 1] = g;
    raw[off + 2] = b;
    raw[off + 3] = Math.round(boxAlpha * 255);
  }
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = zlib.deflateSync(raw, { level: 6 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', idat),
  pngChunk('IEND', Buffer.alloc(0)),
]);

fs.writeFileSync(outPath, png);
console.log('Generated 1024x1024 PNG icon:', outPath);
