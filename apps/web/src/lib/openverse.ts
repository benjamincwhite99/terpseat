import type { PhotoCredit } from '@terpseat/shared';

/**
 * Openverse (openverse.org) — openly licensed images, no API key.
 * Anonymous limits: 20 requests/min, 200/day, so results are cached per session
 * and searches only run when the admin opens a dish.
 */
export interface StockPhoto {
  id: string;
  url: string;
  thumbnail: string;
  credit: PhotoCredit;
}

interface OpenverseResult {
  id: string;
  url: string;
  thumbnail: string;
  title: string | null;
  creator: string | null;
  license: string;
  license_version: string | null;
  license_url: string | null;
  foreign_landing_url: string | null;
  source: string | null;
}

// Licenses that allow use in an app with attribution. Excludes NC (non-commercial)
// and ND (no derivatives — cropping into a card could count as modifying).
const LICENSES = 'by,by-sa,cc0,pdm';

export async function searchStockPhotos(query: string): Promise<StockPhoto[]> {
  const key = `openverse:${query.toLowerCase().trim()}`;
  try {
    const hit = sessionStorage.getItem(key);
    if (hit) return JSON.parse(hit) as StockPhoto[];
  } catch {
    /* storage unavailable — just search */
  }

  const params = new URLSearchParams({
    q: query,
    license: LICENSES,
    category: 'photograph',
    mature: 'false',
    page_size: '9',
  });
  const res = await fetch(`https://api.openverse.org/v1/images/?${params}`);
  if (res.status === 429) throw new Error('Openverse rate limit hit — wait a minute and try again.');
  if (!res.ok) throw new Error(`Photo search failed (${res.status})`);
  const json = (await res.json()) as { results: OpenverseResult[] };

  const photos: StockPhoto[] = json.results
    .filter((r) => r.url.startsWith('https://'))
    .map((r) => ({
      id: r.id,
      url: r.url,
      thumbnail: r.thumbnail,
      credit: {
        title: r.title ?? undefined,
        creator: r.creator ?? undefined,
        license: r.license,
        license_version: r.license_version ?? undefined,
        license_url: r.license_url ?? undefined,
        landing_url: r.foreign_landing_url ?? undefined,
        source: r.source ?? undefined,
      },
    }));
  try {
    sessionStorage.setItem(key, JSON.stringify(photos));
  } catch {
    /* ignore */
  }
  return photos;
}
