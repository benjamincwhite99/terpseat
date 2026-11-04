import { dishEmoji } from './emoji';
import { MEAL_ORDER, sortMeals } from './rank';

/** One liked dish on today's menu, as returned by the `digest_jobs` RPC. */
export interface DigestDish {
  name: string;
  where: { hall: string; meals: string[] }[];
}

export interface DigestMessage {
  title: string;
  body: string;
  url: string;
}

/** Most notifications show about four lines before truncating. */
export const DIGEST_MAX_LINES = 4;

const firstMeal = (d: DigestDish) =>
  Math.min(...d.where.flatMap((w) => w.meals.map((m) => MEAL_ORDER.indexOf(m))).filter((i) => i >= 0), 99);

/**
 * "🍊 Orange Chicken · Y lunch & dinner, 251 North dinner".
 * Dishes are ordered by the earliest meal they're served at, then by name.
 */
export function formatDigest(dishes: readonly DigestDish[]): DigestMessage {
  const sorted = [...dishes].sort((a, b) => firstMeal(a) - firstMeal(b) || a.name.localeCompare(b.name));
  const n = sorted.length;
  const shown = n > DIGEST_MAX_LINES ? DIGEST_MAX_LINES - 1 : n;
  const lines = sorted.slice(0, shown).map((d) => {
    const places = d.where.map((w) => `${w.hall} ${sortMeals(w.meals).join(' & ')}`).join(', ');
    return `${dishEmoji(d.name)} ${d.name} · ${places}`;
  });
  if (n > shown) lines.push(`+${n - shown} more`);
  return {
    title: n === 1 ? 'A favorite is on today’s menu' : `${n} favorites on today’s menu`,
    body: lines.join('\n'),
    url: '/',
  };
}
