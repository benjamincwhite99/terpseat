/**
 * Pure ranking logic shared by the web app (and later the Expo app).
 * Inputs are rows from the `menu_for_day` RPC plus the user's dish swipes.
 *
 * A "dish" (e.g. "Mac & Cheese") groups several menu items ("Buffalo Mac &
 * Cheese", "Grandma's Baked Macaroni and Cheese"). Students swipe on dishes;
 * menu rows carry the dish they belong to (or null if not featured).
 */

import type { PhotoCredit } from './photos';

export interface MenuRow {
  food_id: string;
  name: string;
  category: string;
  is_swipeable: boolean;
  /** Belongs to an admin-curated dish. */
  featured: boolean;
  dish_id: string | null;
  dish_name: string | null;
  image_url?: string | null;
  image_credit?: PhotoCredit | null;
  allergens: string[];
  diet_tags: string[];
  hall_id: string;
  hall: string;
  meal: string;
  station: string;
  /** Likes/dislikes of the dish (0 for ungrouped items). */
  likes: number;
  dislikes: number;
}

/** dish_id → liked? (missing = not swiped) */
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

export function tierOf(row: Pick<MenuRow, 'dish_id'>, swipes: SwipeMap): Tier {
  if (!row.dish_id) return 'new';
  const s = swipes.get(row.dish_id);
  return s === true ? 'liked' : s === false ? 'disliked' : 'new';
}

/** Display name: the dish when grouped, else the menu item. */
export const titleOf = (row: Pick<MenuRow, 'dish_name' | 'name'>) => row.dish_name ?? row.name;

/** Grouping key: one entry per dish, or per menu item when ungrouped. */
export const groupKey = (row: Pick<MenuRow, 'dish_id' | 'food_id'>) => row.dish_id ?? `food:${row.food_id}`;

/**
 * Front-of-app rule: once a school is curated, only dishes (featured items)
 * appear in decks and main lists. Before curation, every swipeable item does.
 */
export function isHighlighted(row: Pick<MenuRow, 'is_swipeable' | 'featured'>, curated: boolean): boolean {
  return curated ? row.featured : row.is_swipeable;
}

const TIER_RANK: Record<Tier, number> = { liked: 0, new: 1, disliked: 2 };
const CATEGORY_RANK: Record<string, number> = { entree: 0, side: 1, dessert: 2, drink: 3, plain_side: 4 };

/** Liked first, then not-yet-swiped, then disliked; within a tier, entrees before sides, then most popular. */
export function rankRows<T extends MenuRow>(rows: readonly T[], swipes: SwipeMap): T[] {
  return [...rows].sort((a, b) => {
    const t = TIER_RANK[tierOf(a, swipes)] - TIER_RANK[tierOf(b, swipes)];
    if (t) return t;
    const c = (CATEGORY_RANK[a.category] ?? 9) - (CATEGORY_RANK[b.category] ?? 9);
    if (c) return c;
    const p = popularity(b.likes, b.dislikes) - popularity(a.likes, a.dislikes);
    if (p) return p;
    return b.likes - a.likes || titleOf(a).localeCompare(titleOf(b));
  });
}

/** One row per dish (first occurrence wins). */
export function dedupeByDish<T extends MenuRow>(rows: readonly T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = groupKey(r);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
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
 * Score each hall for one meal: liked dishes dominate, disliked ones subtract,
 * and community popularity of not-yet-swiped dishes breaks ties.
 * Rows should already be filtered to one meal and to highlighted items.
 */
export function recommendHalls(rows: readonly MenuRow[], swipes: SwipeMap, filters: Filters): HallPick[] {
  const byHall = new Map<string, HallPick>();
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.is_swipeable || !passesFilters(r, filters)) continue;
    const dedupe = `${r.hall_id}:${groupKey(r)}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);

    const pick = byHall.get(r.hall_id) ?? { hallId: r.hall_id, hall: r.hall, score: 0, favorites: [] };
    const tier = tierOf(r, swipes);
    if (tier === 'liked') {
      pick.score += 3;
      pick.favorites.push(titleOf(r));
    } else if (tier === 'disliked') {
      pick.score -= 0.5;
    } else {
      pick.score += 0.2 * popularity(r.likes, r.dislikes);
    }
    byHall.set(r.hall_id, pick);
  }
  return [...byHall.values()].sort((a, b) => b.score - a.score || a.hall.localeCompare(b.hall));
}

export interface DishToday {
  dishId: string;
  name: string;
  category: string;
  imageUrl?: string | null;
  likes: number;
  /** Every place it's served today, in meal order. */
  where: { hall: string; hallId: string; meal: string; version: string }[];
}

/**
 * Collapse today's menu into dishes with every hall/meal/version they appear
 * at — "Mac & Cheese: the Y lunch (Buffalo Mac & Cheese), 251 North dinner".
 * Only grouped (featured) items that pass the user's filters are included.
 */
export function dishesToday(rows: readonly MenuRow[], filters: Filters): DishToday[] {
  const map = new Map<string, DishToday>();
  for (const r of rows) {
    if (!r.dish_id || !passesFilters(r, filters)) continue;
    const d = map.get(r.dish_id) ?? {
      dishId: r.dish_id,
      name: r.dish_name ?? r.name,
      category: r.category,
      imageUrl: r.image_url,
      likes: r.likes,
      where: [],
    };
    if (!d.where.some((w) => w.hallId === r.hall_id && w.meal === r.meal && w.version === r.name)) {
      d.where.push({ hall: r.hall, hallId: r.hall_id, meal: r.meal, version: r.name });
    }
    map.set(r.dish_id, d);
  }
  for (const d of map.values()) {
    d.where.sort(
      (a, b) => MEAL_ORDER.indexOf(a.meal) - MEAL_ORDER.indexOf(b.meal) || a.hall.localeCompare(b.hall),
    );
  }
  return [...map.values()];
}
