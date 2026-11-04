import type { MenuSourceAdapter, ScrapedItem } from '../types';
import { decodeEntities } from '../normalize';

/**
 * Adapter for nutrition.umd.edu.
 *
 * Page shape (verified Nov 2026):
 *   tabs:   <a ... aria-controls="pane-1" ...>Breakfast</a>   (weekends: Brunch, Dinner)
 *   panes:  <div class="tab-pane ..." id="pane-1" ...>
 *   station <h3 class="card-title"> Broiler Works</h3>
 *   item    <a class='menu-item-name' href='label.aspx?RecNumAndPort=119370*1'>French Toast</a>
 *   icons   <img class='nutri-icon' ... alt="Contains dairy">  (follow their item)
 *
 * Pages are ~0.7-1.1 MB, so this is a single-pass regex scan rather than a DOM
 * parse, to stay cheap on CPU-limited runtimes.
 */

const TAB_RE = /aria-controls="(pane-\d+)"[^>]*>\s*([^<]+?)\s*<\/a>/g;
const PANE_RE = /<div class="tab-pane[^"]*"\s+id="(pane-\d+)"/g;
const TOKEN_RE =
  /<h3 class="card-title">\s*([^<]*?)\s*<\/h3>|<a class=['"]menu-item-name['"] href=['"]label\.aspx\?RecNumAndPort=([^'"]*)['"][^>]*>([^<]*)<\/a>|<img class=['"]nutri-icon['"][^>]*?alt="([^"]*)"/g;

const DIET_ALTS: Record<string, string> = {
  vegetarian: 'vegetarian',
  vegan: 'vegan',
  halalfriendly: 'halal',
};

function applyIcon(item: ScrapedItem, alt: string): void {
  const contains = /^contains\s+(.+)$/i.exec(alt.trim());
  if (contains?.[1]) {
    const allergen = contains[1].trim().toLowerCase().replace(/\s+/g, '_');
    if (!item.allergens.includes(allergen)) item.allergens.push(allergen);
    return;
  }
  const diet = DIET_ALTS[alt.trim().toLowerCase().replace(/\s+/g, '')];
  if (diet && !item.dietTags.includes(diet)) item.dietTags.push(diet);
}

export function parseUmdMenu(html: string): ScrapedItem[] {
  const tabLabels = new Map<string, string>();
  for (const m of html.matchAll(TAB_RE)) {
    tabLabels.set(m[1]!, decodeEntities(m[2]!).trim().toLowerCase());
  }

  const panes = [...html.matchAll(PANE_RE)].map((m) => ({ id: m[1]!, start: m.index! }));
  const items: ScrapedItem[] = [];

  panes.forEach((pane, i) => {
    const meal = tabLabels.get(pane.id);
    if (!meal) return;
    const end = panes[i + 1]?.start ?? html.length;
    const segment = html.slice(pane.start, end);

    let station = '';
    let current: ScrapedItem | null = null;
    for (const t of segment.matchAll(TOKEN_RE)) {
      if (t[1] !== undefined) {
        station = decodeEntities(t[1]).trim();
        current = null;
      } else if (t[2] !== undefined) {
        const name = decodeEntities(t[3] ?? '').trim();
        if (!name) {
          current = null;
          continue;
        }
        current = {
          meal,
          station,
          name,
          recNum: t[2].split('*')[0] || null,
          allergens: [],
          dietTags: [],
        };
        items.push(current);
      } else if (t[4] !== undefined && current) {
        applyIcon(current, t[4]);
      }
    }
  });

  return items;
}

export const umdAdapter: MenuSourceAdapter = {
  schoolSlug: 'umd',
  timezone: 'America/New_York',
  halls: [
    { sourceId: '19', name: 'Yahentamitsi Dining Hall', shortName: 'the Y' },
    { sourceId: '51', name: '251 North', shortName: '251 North' },
    { sourceId: '16', name: 'South Campus Dining Hall', shortName: 'South Campus' },
  ],
  buildUrl(hallSourceId, date) {
    const [y, m, d] = date.split('-');
    return `https://nutrition.umd.edu/?locationNum=${encodeURIComponent(hallSourceId)}&dtdate=${m}/${d}/${y}`;
  },
  parse: parseUmdMenu,
};
