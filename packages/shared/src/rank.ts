/**
 * Pure ranking logic shared by the web app (and later the Expo app).
 * Inputs are rows from the `menu_for_day` RPC plus the user's dish swipes.
 *
 * A "dish" (e.g. "Mac & Cheese") groups several menu items ("Buffalo Mac &
 * Cheese", "Grandma's Baked Macaroni and Cheese"). Students swipe on dishes;
 * menu rows carry the dish they belong to (or null if not featured).
 */

import { defaultMeal } from './dates';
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

/**
 * dish_id → liked? (missing = not swiped). Favorites picked by search for items
 * outside the curated dishes are keyed `food:<food_id>` (see `groupKey`).
 */
export type SwipeMap = ReadonlyMap<string, boolean>;

/**
 * Signature dishes (★): the liked dishes a student would walk to a hall for.
 * Same keys as SwipeMap (`groupKey`). They drive the "Best for" pick and the
 * morning digest; plain likes only break ties.
 */
export type SignatureSet = ReadonlySet<string>;

const NO_SIGNATURES: SignatureSet = new Set();

export const isSignature = (row: Pick<MenuRow, 'dish_id' | 'food_id'>, signatures: SignatureSet) =>
  signatures.has(groupKey(row));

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

/**
 * The meal each hall is serving right now. Halls don't share one schedule: on weekends
 * South Campus and the Y serve brunch while 251 North serves breakfast and lunch, so
 * picking a single campus-wide meal hides every hall that isn't serving it.
 */
export function currentMeals(rows: Iterable<Pick<MenuRow, 'hall_id' | 'meal'>>, now = new Date()): Map<string, string> {
  const byHall = new Map<string, string[]>();
  for (const r of rows) byHall.set(r.hall_id, [...(byHall.get(r.hall_id) ?? []), r.meal]);
  const out = new Map<string, string>();
  for (const [hall, meals] of byHall) {
    const meal = defaultMeal(sortMeals(meals), now);
    if (meal) out.set(hall, meal);
  }
  return out;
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

export function tierOf(row: Pick<MenuRow, 'dish_id' | 'food_id'>, swipes: SwipeMap): Tier {
  const s = swipes.get(groupKey(row));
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

/** Shown in main lists: highlighted items, plus anything the user favorited by search. */
export function isShown(row: Pick<MenuRow, 'is_swipeable' | 'featured' | 'dish_id' | 'food_id'>, curated: boolean, swipes: SwipeMap): boolean {
  return isHighlighted(row, curated) || tierOf(row, swipes) === 'liked';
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
  /** The user's liked dishes at this hall for this meal, signature dishes first. */
  favorites: string[];
  /** The signature dishes among them. */
  signatures: string[];
}

/**
 * Score each hall for one meal: signature dishes decide it outright (one beats
 * any number of plain likes), then liked dishes, minus disliked ones, with
 * community popularity of not-yet-swiped dishes breaking ties.
 * Rows should already be filtered to one meal and to highlighted items.
 */
export function recommendHalls(
  rows: readonly MenuRow[],
  swipes: SwipeMap,
  filters: Filters,
  signatures: SignatureSet = NO_SIGNATURES,
): HallPick[] {
  const byHall = new Map<string, HallPick>();
  const seen = new Set<string>();
  for (const r of rows) {
    if (!passesFilters(r, filters)) continue;
    if (!r.is_swipeable && tierOf(r, swipes) !== 'liked') continue;
    const dedupe = `${r.hall_id}:${groupKey(r)}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);

    const pick = byHall.get(r.hall_id) ?? { hallId: r.hall_id, hall: r.hall, score: 0, favorites: [], signatures: [] };
    const tier = tierOf(r, swipes);
    if (tier === 'liked' && isSignature(r, signatures)) {
      pick.score += 100;
      pick.signatures.push(titleOf(r));
    } else if (tier === 'liked') {
      pick.score += 3;
      pick.favorites.push(titleOf(r));
    } else if (tier === 'disliked') {
      pick.score -= 0.5;
    } else {
      pick.score += 0.2 * popularity(r.likes, r.dislikes);
    }
    byHall.set(r.hall_id, pick);
  }
  for (const p of byHall.values()) p.favorites = [...p.signatures, ...p.favorites];
  return [...byHall.values()].sort((a, b) => b.score - a.score || a.hall.localeCompare(b.hall));
}

export interface DishToday {
  dishId: string;
  name: string;
  category: string;
  imageUrl?: string | null;
  likes: number;
  /**
   * Every hall/version it's served at today. Lunch and dinner mostly repeat,
   * so one entry covers every meal that hall serves that version
   * ("the Y · Lunch & Dinner").
   */
  where: { hall: string; hallId: string; meals: string[]; version: string }[];
}

/** "Lunch & Dinner", "Breakfast, Lunch & Dinner". */
export function mealsLabel(meals: readonly string[]): string {
  const names = sortMeals(meals).map((m) => m.charAt(0).toUpperCase() + m.slice(1));
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
}

/**
 * Collapse today's menu into dishes with every hall/version they appear at —
 * "Mac & Cheese: the Y lunch & dinner (Buffalo Mac & Cheese), 251 North dinner".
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
    const w = d.where.find((w) => w.hallId === r.hall_id && w.version === r.name);
    if (!w) d.where.push({ hall: r.hall, hallId: r.hall_id, meals: [r.meal], version: r.name });
    else if (!w.meals.includes(r.meal)) w.meals = sortMeals([...w.meals, r.meal]);
    map.set(r.dish_id, d);
  }
  const first = (meals: string[]) => MEAL_ORDER.indexOf(meals[0]!);
  for (const d of map.values()) {
    d.where.sort((a, b) => first(a.meals) - first(b.meals) || a.hall.localeCompare(b.hall));
  }
  return [...map.values()];
}

/**
 * The earlier meal a meal mostly repeats: dinner repeats lunch on weekdays and
 * brunch on weekends (~70–90% of items carry over at UMD). Undefined if none.
 */
export function repeatsMeal(meal: string, mealsToday: readonly string[]): string | undefined {
  if (meal !== 'dinner') return undefined;
  return ['lunch', 'brunch'].find((m) => mealsToday.includes(m));
}

/** Identity of "this exact item at this hall", to ask whether it was served at an earlier meal. */
export const servedKey = (r: Pick<MenuRow, 'hall_id' | 'food_id'>) => `${r.hall_id}:${r.food_id}`;
