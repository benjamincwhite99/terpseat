import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseUmdMenu, umdAdapter } from '../src/sources/umd';
import { toIngestItems } from '../src/ingest';
import { isSwipeable } from '../src/classify';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('parseUmdMenu', () => {
  const weekday = parseUmdMenu(fixture('yahentamitsi-weekday.html'));
  const weekend = parseUmdMenu(fixture('yahentamitsi-weekend.html'));

  it('finds every item on the page', () => {
    const html = fixture('yahentamitsi-weekday.html');
    const linkCount = (html.match(/RecNumAndPort=/g) ?? []).length;
    expect(weekday.length).toBe(linkCount);
    expect(weekday.length).toBeGreaterThan(300);
  });

  it('reads meal tabs, including weekend brunch', () => {
    expect(new Set(weekday.map((i) => i.meal))).toEqual(new Set(['breakfast', 'lunch', 'dinner']));
    expect(new Set(weekend.map((i) => i.meal))).toEqual(new Set(['brunch', 'dinner']));
  });

  it('attaches station, recipe id, allergens and diet tags', () => {
    const item = weekday.find((i) => i.station && i.recNum && i.allergens.length > 0);
    expect(item).toBeDefined();
    expect(item!.recNum).toMatch(/^\d+$/);
    expect(weekday.some((i) => i.dietTags.includes('vegan'))).toBe(true);
    expect(weekday.every((i) => i.station.length > 0)).toBe(true);
  });

  it('parses all three halls', () => {
    for (const f of ['251north-weekday.html', 'south-weekday.html']) {
      expect(parseUmdMenu(fixture(f)).length).toBeGreaterThan(200);
    }
  });

  it('cuts the noise down to a swipeable set of mains', () => {
    const mains = toIngestItems(weekday).filter((i) => isSwipeable(i.category));
    const uniqueMains = new Set(mains.map((i) => i.key));
    const uniqueAll = new Set(toIngestItems(weekday).map((i) => i.key));
    expect(uniqueMains.size).toBeLessThan(uniqueAll.size * 0.6);
    expect(uniqueMains.size).toBeGreaterThan(20);
  });

  it('parses a 1 MB page quickly', () => {
    const html = fixture('south-weekday.html');
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) parseUmdMenu(html);
    const perPage = (performance.now() - t0) / 10;
    expect(perPage).toBeLessThan(50);
  });
});

describe('umdAdapter.buildUrl', () => {
  it('formats the date as MM/DD/YYYY', () => {
    expect(umdAdapter.buildUrl('19', '2026-11-20')).toBe('https://nutrition.umd.edu/?locationNum=19&dtdate=11/20/2026');
  });
});
