import { dishEmoji } from './emoji';
import { sortMeals } from './rank';

/** One signature dish on today's menu, as returned by the `digest_jobs` RPC. */
export interface DigestDish {
  name: string;
  /** Campus-wide likes; the most-liked favorite is the one a meal's line names. */
  likes?: number;
  where: { hall: string; meals: string[] }[];
}

export interface DigestMessage {
  title: string;
  body: string;
  url: string;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * One short line per meal, so the whole notification fits on a lock screen:
 *
 *   🥞 Breakfast: Pancakes at the Y
 *   🍊 Lunch: Orange Chicken at the Y
 *   🍝 Dinner: Pasta Bar at South Campus
 *
 * For each meal, the hall with the most of the user's favorites wins, and the
 * line names its most-liked favorite not already named for an earlier meal.
 */
export function formatDigest(dishes: readonly DigestDish[]): DigestMessage {
  const meals = sortMeals(dishes.flatMap((d) => d.where.flatMap((w) => w.meals)));
  const named = new Set<DigestDish>();
  const lines = meals.map((meal) => {
    const byHall = new Map<string, DigestDish[]>();
    for (const d of dishes) {
      for (const w of d.where) {
        if (!w.meals.includes(meal)) continue;
        const list = byHall.get(w.hall) ?? [];
        if (!list.includes(d)) list.push(d);
        byHall.set(w.hall, list);
      }
    }
    const likes = (list: DigestDish[]) => list.reduce((n, d) => n + (d.likes ?? 0), 0);
    const [hall, list] = [...byHall].sort(
      ([ha, a], [hb, b]) => b.length - a.length || likes(b) - likes(a) || ha.localeCompare(hb),
    )[0]!;
    const ranked = [...list].sort((a, b) => (b.likes ?? 0) - (a.likes ?? 0) || a.name.localeCompare(b.name));
    // Dinner mostly repeats lunch, so prefer a favorite an earlier line didn't already name.
    const top = ranked.find((d) => !named.has(d)) ?? ranked[0]!;
    named.add(top);
    return `${dishEmoji(top.name)} ${cap(meal)}: ${top.name} at ${hall}`;
  });
  const n = dishes.length;
  return {
    title: n === 1 ? 'A signature dish is on today’s menu' : `${n} signature dishes on today’s menu`,
    body: lines.join('\n'),
    url: '/',
  };
}
