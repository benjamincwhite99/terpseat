import { describe, expect, it } from 'vitest';
import { orderDeck, shuffle, type DeckItem } from '../src/deck';

const item = (dishId: string, daysServed: number, swipedAt: string | null = null): DeckItem => ({ dishId, daysServed, swipedAt });

/** Deterministic PRNG (mulberry32) so shuffles are reproducible. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const items = [
  item('rated-new', 50, '2026-11-04T10:00:00Z'),
  item('popular', 40),
  item('today-a', 5),
  item('rated-old', 60, '2026-11-01T10:00:00Z'),
  item('today-b', 1),
  item('rare', 2),
];
const swipes = new Map([
  ['rated-new', true],
  ['rated-old', false],
]);
const today = new Map([
  ['today-a', 3],
  ['today-b', 9],
  ['rated-new', 100],
]);

describe('shuffle', () => {
  it('keeps every item', () => {
    const out = shuffle([1, 2, 3, 4, 5], seeded(1));
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('orderDeck', () => {
  it("first run: today's unrated, then other unrated, then rated, each group in random order", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const out = orderDeck(items, swipes, today, { random: seeded(seed) });
      expect(new Set(out.slice(0, 2))).toEqual(new Set(['today-a', 'today-b']));
      expect(new Set(out.slice(2, 4))).toEqual(new Set(['popular', 'rare']));
      expect(new Set(out.slice(4))).toEqual(new Set(['rated-new', 'rated-old']));
    }
  });

  it('differs between visits', () => {
    const orders = new Set(Array.from({ length: 20 }, (_, s) => orderDeck(items, swipes, today, { random: seeded(s) }).join()));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('after onboarding: rated and unrated mixed together', () => {
    const outs = Array.from({ length: 30 }, (_, s) => orderDeck(items, swipes, today, { onboarded: true, random: seeded(s) }));
    for (const o of outs) expect([...o].sort()).toEqual(items.map((i) => i.dishId).sort());
    // Some visit starts with a dish the user already rated.
    expect(outs.some((o) => swipes.has(o[0]!))).toBe(true);
  });
});
