// Renders the app icon SVG to the PNG sizes the PWA manifest and iOS need.
//   npm run icons -w @terpseat/web
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';

const out = new URL('../public/icons/', import.meta.url);

// Fork + plate mark on Maryland red. Pure shapes (no fonts) so it renders identically everywhere.
const mark = (pad) => `
  <g transform="translate(${pad} ${pad}) scale(${(512 - pad * 2) / 512})">
    <circle cx="256" cy="268" r="150" fill="none" stroke="#FFD200" stroke-width="28"/>
    <circle cx="256" cy="268" r="96" fill="#FFD200" opacity="0.18"/>
    <g fill="#ffffff">
      <rect x="236" y="120" width="40" height="290" rx="20"/>
      <rect x="196" y="110" width="20" height="110" rx="10"/>
      <rect x="296" y="110" width="20" height="110" rx="10"/>
      <rect x="196" y="200" width="120" height="40" rx="20"/>
    </g>
  </g>`;

const svg = (rounded, pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" ${rounded ? 'rx="112"' : ''} fill="#E21833"/>${mark(pad)}
</svg>`;

writeFileSync(new URL('favicon.svg', out), svg(true, 24));
const render = (s, size, name) => sharp(Buffer.from(s)).resize(size, size).png().toFile(new URL(name, out).pathname);

await Promise.all([
  render(svg(false, 24), 192, 'icon-192.png'),
  render(svg(false, 24), 512, 'icon-512.png'),
  render(svg(false, 96), 512, 'icon-512-maskable.png'), // safe zone for Android masks
  render(svg(false, 24), 180, 'apple-touch-icon.png'),
]);
console.log('icons written');
