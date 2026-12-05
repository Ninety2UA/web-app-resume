// Makes the two icon files Google Search and older browsers ask for, from files already in the repo. Run it by hand
// after the logo changes (node scripts/icons.mjs); the build does not run it, and the outputs are committed.
//   public/favicon-192.png: src/assets/icons/touch-192.svg, the apple-touch tile's drawing on a 192 px grid (Google
//     Search recommends larger than 48 px, in a listed format such as PNG), opaque white like the apple-touch icon
//     so it reads on light and dark.
//   public/favicon.ico: the approved 16 and 32 px PNGs, unchanged, packed into one ICO for /favicon.ico requests.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const file = (path) => new URL(path, root);

const png = await sharp(readFileSync(file('src/assets/icons/touch-192.svg')), { density: 72 })
  .resize(192, 192)
  .flatten({ background: '#FFFFFF' })
  .png({ compressionLevel: 9 })
  .toBuffer();
writeFileSync(file('public/favicon-192.png'), png);

// ICO: a 6-byte header, a 16-byte entry per image, then the PNG bytes (PNG-in-ICO, read by every current browser).
const images = [16, 32].map((size) => ({ size, data: readFileSync(file(`public/favicon-${size}.png`)) }));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = 6 + 16 * images.length;
const entries = images.map(({ size, data }) => {
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size, 0);
  entry.writeUInt8(size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(data.length, 8);
  entry.writeUInt32LE(offset, 12);
  offset += data.length;
  return entry;
});
writeFileSync(file('public/favicon.ico'), Buffer.concat([header, ...entries, ...images.map((i) => i.data)]));
console.log('wrote public/favicon-192.png and public/favicon.ico');
