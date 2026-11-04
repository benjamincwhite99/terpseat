/**
 * Mirror every dish photo into the web app's static assets.
 *
 *   npm run photos        # then build + deploy the web app
 *
 * Wikimedia rate-limits thumbnail hotlinking per IP (a phone loading Today got
 * HTTP 429 for most photos, and campus Wi-Fi shares one IP). Static assets on
 * Cloudflare are free and unlimited, so we download each photo once, slowly,
 * shrink it to a 480px WebP, and serve it ourselves.
 *
 * Writes apps/web/public/photos/<hash>.webp and apps/web/src/photo-manifest.json
 * (original URL → file). Existing files are skipped; files for photos no longer
 * used are deleted. Photos the admin adds later are hotlinked until the next run.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { sizedPhotoUrl } from '@terpseat/shared';

if (existsSync('.env')) process.loadEnvFile('.env');
const url = process.env.SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');

const DIR = 'apps/web/public/photos';
const MANIFEST = 'apps/web/src/photo-manifest.json';
// Wikimedia's User-Agent policy asks bots to identify themselves with a contact URL.
const UA = 'TerpsEat/1.0 (https://www.terpseat.com; photo cache)';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function photoUrls(): Promise<string[]> {
  const urls = new Set<string>();
  // PostgREST caps responses at 1,000 rows.
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${url}/rest/v1/foods?image_url=not.is.null&select=image_url&order=id`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` },
    });
    if (!res.ok) throw new Error(`foods query failed (${res.status}): ${await res.text()}`);
    const rows = (await res.json()) as { image_url: string }[];
    for (const r of rows) urls.add(r.image_url);
    if (rows.length < 1000) break;
  }
  return [...urls].sort();
}

async function download(src: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(src, { headers: { 'User-Agent': UA } });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if ((res.status === 429 || res.status >= 500) && attempt < 6) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 15_000 * attempt;
      console.log(`  ${res.status}, waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    throw new Error(`${res.status} for ${src}`);
  }
}

const fileFor = (src: string) => `${createHash('sha1').update(src).digest('hex').slice(0, 16)}.webp`;

mkdirSync(DIR, { recursive: true });
const urls = await photoUrls();
const manifest: Record<string, string> = {};
let fetched = 0;
const failed: string[] = [];

for (const [i, src] of urls.entries()) {
  const file = fileFor(src);
  if (!existsSync(`${DIR}/${file}`)) {
    try {
      const original = await download(sizedPhotoUrl(src, 480));
      const webp = await sharp(original).rotate().resize({ width: 480, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
      writeFileSync(`${DIR}/${file}`, webp);
      fetched++;
      console.log(`[${i + 1}/${urls.length}] ${file} ${Math.round(webp.length / 1024)}KB`);
      await sleep(1500); // be polite: one request at a time, well under any burst limit
    } catch (e) {
      failed.push(`${src}: ${e instanceof Error ? e.message : e}`);
      continue;
    }
  }
  manifest[src] = file;
}

const keep = new Set(Object.values(manifest));
let removed = 0;
for (const f of readdirSync(DIR)) {
  if (f.endsWith('.webp') && !keep.has(f)) {
    unlinkSync(`${DIR}/${f}`);
    removed++;
  }
}
writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 1)}\n`);

console.log(`${urls.length} photos: ${fetched} downloaded, ${urls.length - fetched - failed.length} already cached, ${removed} removed`);
if (failed.length) {
  console.log(`${failed.length} failed (will hotlink until the next run):\n  ${failed.join('\n  ')}`);
  process.exitCode = 1;
}
