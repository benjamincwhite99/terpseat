// Renders the app icon SVG to the PNG sizes the PWA manifest and iOS need.
//   npm run icons -w @terpseat/web
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const out = new URL('../public/icons/', import.meta.url);

const RED = '#E21833';
const W = '#ffffff';

// Logo: a steaming bowl whose body is a terrapin shell (hex plates), red and white only.
// Pure shapes (no fonts) so it renders identically everywhere.
const CX = 256, TOP = 268, RX = 176, RY = 150; // bowl body = lower half-ellipse
const HEX_R = 56, GAP = 13, SQUASH = 0.82, ROW0 = 62;
const f = (n) => n.toFixed(1);

function shellPlates() {
  const w = Math.sqrt(3) * HEX_R, h = 1.5 * HEX_R;
  const paths = [];
  for (let row = -3; row <= 3; row++) {
    for (let col = -4; col <= 4; col++) {
      const x = CX + col * w + (row & 1 ? w / 2 : 0);
      const y = TOP + ROW0 + row * h * SQUASH;
      const pts = [];
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        pts.push(`${f(x + HEX_R * Math.cos(a))} ${f(y + HEX_R * Math.sin(a) * SQUASH)}`);
      }
      paths.push(`<path d="M${pts.join(' L')} Z"/>`);
    }
  }
  return paths.join('');
}

const body = `M${CX - RX} ${TOP} A${RX} ${RY} 0 0 0 ${CX + RX} ${TOP} Z`;

const mark = (pad) => `
  <g transform="translate(${pad} ${pad}) scale(${(512 - pad * 2) / 512})">
    <g fill="none" stroke="${W}" stroke-width="20" stroke-linecap="round">
      <path d="M196 196 c-22 -26 22 -44 0 -72"/><path d="M256 186 c-22 -26 22 -44 0 -72"/><path d="M316 196 c-22 -26 22 -44 0 -72"/>
    </g>
    <rect x="${CX - RX - 14}" y="${TOP - 34}" width="${(RX + 14) * 2}" height="24" rx="12" fill="${W}"/>
    <path d="${body}" fill="${W}"/>
    <g clip-path="url(#shell)" fill="none" stroke="${RED}" stroke-width="${GAP}" stroke-linejoin="round">${shellPlates()}</g>
    <rect x="196" y="${TOP + RY + 8}" width="120" height="22" rx="11" fill="${W}"/>
  </g>`;

const svg = (rounded, pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><clipPath id="shell"><path d="${body}"/></clipPath></defs>
  <rect width="512" height="512" ${rounded ? 'rx="112"' : ''} fill="${RED}"/>${mark(pad)}
</svg>
`;

writeFileSync(new URL('favicon.svg', out), svg(true, 0));
const render = (s, size, name) => sharp(Buffer.from(s)).resize(size, size).png().toFile(new URL(name, out).pathname);

await Promise.all([
  render(svg(false, 0), 192, 'icon-192.png'),
  render(svg(false, 0), 512, 'icon-512.png'),
  render(svg(false, 72), 512, 'icon-512-maskable.png'), // safe zone for Android masks
  render(svg(false, 16), 180, 'apple-touch-icon.png'),
]);

// iOS app (apps/mobile): App Store icons must be square and opaque; iOS rounds the corners.
const mobile = new URL('../../mobile/assets/', import.meta.url);
const splashSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs><clipPath id="shell"><path d="${body}"/></clipPath></defs>${mark(96)}
</svg>`;
await Promise.all([
  sharp(Buffer.from(svg(false, 40))).resize(1024, 1024).flatten({ background: RED }).png()
    .toFile(new URL('icon.png', mobile).pathname),
  // White mark on transparent; app.json sets the red splash background.
  sharp(Buffer.from(splashSvg)).resize(1024, 1024).png().toFile(new URL('splash-icon.png', mobile).pathname),
]);
console.log('icons written');
