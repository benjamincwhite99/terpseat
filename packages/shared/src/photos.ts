import { displayName } from './normalize';

/** Attribution stored with each photo (CC licenses require it). */
export interface PhotoCredit {
  title?: string;
  creator?: string;
  license?: string;
  license_version?: string;
  license_url?: string;
  landing_url?: string;
  source?: string;
}

/** Words that describe UMD's menu, not what the dish looks like. */
const NOISE = [
  'vegan', 'vgn', 'gf', 'gluten free', 'halal', 'fresh', 'homemade', 'house', 'classic', 'the royale', 'royale',
  "grandma's", 'grandmas', 'pan crust', 'plain', 'all american', 'with american cheese', 'w/', 'with', 'style',
  'smoke house', 'brick oven', 'breakfast', 'sweet &', 'sweet and', 'sour', 'rounds', 'sticks', 'mongolian grill',
  'asian', 'georgia gold', 'tequila lime', 'chipotle', 'southwestern', 'southwest', 'adobo', 'garlic ancho chili',
];

/**
 * Turn a UMD dish name into a stock-photo search ("Sweet & Sour Orange Chicken"
 * → "orange chicken"). Keeps at most the last 3 meaningful words, since the
 * head noun usually comes last in English dish names.
 */
export function photoQuery(name: string): string {
  let s = displayName(name).toLowerCase().replace(/&/g, ' & ').replace(/\s+/g, ' ');
  for (const n of NOISE) s = s.replace(new RegExp(`(^|\\s)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'g'), ' ');
  const words = s.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  // Known dish phrases win outright.
  const joined = words.join(' ');
  const phrase = /(mac(aroni)? and cheese|french toast|fried rice|pad thai|street taco|grilled cheese|hot dog|clam chowder|crab soup|mashed potatoes|street corn|french fries|potato salad|caesar salad)/.exec(
    joined.replace(/&/g, 'and'),
  );
  if (phrase) return phrase[1]!.replace('macaroni', 'mac');
  return words.slice(-3).join(' ') || displayName(name);
}

/** Thumbnail widths Wikimedia Commons will render (others return HTTP 400). */
const WIKI_WIDTHS = [120, 250, 330, 500, 960, 1280];

/** Ask the image host for a phone-sized copy instead of the full original. */
export function sizedPhotoUrl(url: string, width = 640): string {
  // Flickr: size suffix before .jpg (_n = 320px, _z = 640px, _c = 800px). https://www.flickr.com/services/api/misc.urls.html
  const flickr = /^(https:\/\/live\.staticflickr\.com\/\d+\/\d+_[0-9a-f]+)(_[a-z])?\.jpg$/i.exec(url);
  if (flickr) return `${flickr[1]}_${width <= 320 ? 'n' : width <= 640 ? 'z' : 'c'}.jpg`;
  // Wikimedia Commons: /commons/a/ab/File.jpg → /commons/thumb/a/ab/File.jpg/640px-File.jpg
  const wiki = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/i.exec(url);
  if (wiki) {
    // Commons only renders standard thumbnail widths; anything else is a 400.
    const w = WIKI_WIDTHS.find((s) => s >= width) ?? WIKI_WIDTHS.at(-1)!;
    return `${wiki[1]}/thumb/${wiki[2]}/${wiki[3]}/${wiki[4]}/${w}px-${wiki[4]}`;
  }
  // Unsplash (imgix) and Pexels resize via query params.
  const u = /^https:\/\/images\.(unsplash|pexels)\.com\//.exec(url);
  if (u) {
    const out = new URL(url);
    out.searchParams.set('w', String(width));
    if (u[1] === 'unsplash') {
      out.searchParams.set('auto', 'format');
      out.searchParams.set('fit', 'crop');
      out.searchParams.set('q', '75');
    } else {
      out.searchParams.set('auto', 'compress');
      out.searchParams.set('cs', 'tinysrgb');
    }
    return out.toString();
  }
  return url;
}

export function creditLine(c: PhotoCredit | null | undefined): string {
  if (!c) return '';
  const lic = c.license ? `CC ${c.license.toUpperCase()}${c.license_version ? ` ${c.license_version}` : ''}` : '';
  const named: Record<string, string> = { cc0: 'CC0', pdm: 'Public domain', unsplash: 'Unsplash', pexels: 'Pexels' };
  const lic2 = (c.license && named[c.license]) ?? lic;
  return [c.creator && `Photo: ${c.creator}`, lic2].filter(Boolean).join(' · ');
}
