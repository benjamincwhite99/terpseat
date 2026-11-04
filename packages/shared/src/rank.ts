/**
 * Pure ranking logic shared by the web app (and later the Expo app).
 * Inputs are rows from the `menu_for_day` RPC plus the user's swipes.
 */

export interface MenuRow {
  food_id: string;
  name: string;
  category: string;
  is_swipeable: boolean;
  /** On the admin-curated allow-list. */
  featured: boolean;
  image_url?: string | null;
  image_credit?: import('./photos').PhotoCredit | null;
  allergens: string[];
  diet_tags: string[];
  hall_id: string;
  hall: string;
  meal: string;
  station: string;
  likes: number;
  dislikes: number;
}

/** food_id → liked? (missing = not swiped) */
export type SwipeMap = ReadonlyMap<string, boolean>;

export interface Filters {
  dietPrefs: readonly string[];
  hiddenAllergens: readonly string[];
}

export const MEAL_ORDER = ['breakfast', 'brunch', 'lunch', 'dinner'];

export function sortMeals(meals: Iterable<string>): string[] {
  return [...new Set(meals)].sort((a, b) => {
    const ia = MEAL_ORDER.indexOf(a);
    const ib = MEAL_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
}

export function passesFilters(row: Pick<MenuRow, 'allergens' | 'diet_tags'>, f: Filters): boolean {
  if (f.dietPrefs.some((d) => !row.diet_tags.includes(d))) return false;
  if (f.hiddenAllergens.some((a) => row.allergens.includes(a))) return false;
  return true;
}

/** Bayesian-smoothed like ratio, so 1/1 doesn't beat 90/100. */
export function popularity(likes: number, dislikes: number): number {
  return (likes + 1) / (likes + dislikes + 2);
}

export type Tier = 'liked' | 'new' | 'disliked';

export function tierOf(foodId: string, swipes: SwipeMap): Tier {
  const s = swipes.get(foodId);
  return s === true ? 'liked' : s === false ? 'disliked' : 'new';
}

const TIER_RANK: Record<Tier, number> = { liked: 0, new: 1, disliked: 2 };
const CATEGORY_RANK: Record<string, number> = { entree: 0, side: 1, dessert: 2, drink: 3, plain_side: 4 };

/** Liked first, then not-yet-swiped, then disliked; within a tier, entrees before sides, then most popular. */
export function rankRows<T extends MenuRow>(rows: readonly T[], swipes: SwipeMap): T[] {
  return [...rows].sort((a, b) => {
    const t = TIER_RANK[tierOf(a.food_id, swipes)] - TIER_RANK[tierOf(b.food_id, swipes)];
    if (t) return t;
    const c = (CATEGORY_RANK[a.category] ?? 9) - (CATEGORY_RANK[b.category] ?? 9);
    if (c) return c;
    const p = popularity(b.likes, b.dislikes) - popularity(a.likes, a.dislikes);
    if (p) return p;
    return b.likes - a.likes || a.name.localeCompare(b.name);
  });
}

export interface HallPick {
  hallId: string;
  hall: string;
  score: number;
  /** The user's liked dishes at this hall for this meal, best first. */
  favorites: string[];
}

/**
 * Score each hall for one meal: liked swipeable dishes dominate, disliked ones
 * subtract, and community popularity of not-yet-swiped dishes breaks ties.
 * Returns halls best-first. Rows should already be filtered to one meal.
 */
export function recommendHalls(rows: readonly MenuRow[], swipes: SwipeMap, filters: Filters): HallPick[] {
  const byHall = new Map<string, HallPick>();
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.is_swipeable || !passesFilters(r, filters)) continue;
    const dedupe = `${r.hall_id}:${r.food_id}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);

    const pick = byHall.get(r.hall_id) ?? { hallId: r.hall_id, hall: r.hall, score: 0, favorites: [] };
    const tier = tierOf(r.food_id, swipes);
    if (tier === 'liked') {
      pick.score += 3;
      pick.favorites.push(r.name);
    } else if (tier === 'disliked') {
      pick.score -= 0.5;
    } else {
      pick.score += 0.2 * popularity(r.likes, r.dislikes);
    }
    byHall.set(r.hall_id, pick);
  }
  return [...byHall.values()].sort((a, b) => b.score - a.score || a.hall.localeCompare(b.hall));
}

/**
 * Does this dish belong on the front of the app (main Today list, swipe decks)?
 * Once a school is curated, only admin-featured dishes do — plus anything the
 * user already liked. Before curation, every swipeable dish does.
 */
export function isHighlighted(row: Pick<MenuRow, 'food_id' | 'is_swipeable' | 'featured'>, swipes: SwipeMap, curated: boolean): boolean {
  if (swipes.get(row.food_id) === true) return true;
  return curated ? row.featured : row.is_swipeable;
}
