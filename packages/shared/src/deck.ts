import type { SwipeMap } from './rank';

export interface DeckItem {
  dishId: string;
  /** Days served in the last 60 days. */
  daysServed: number;
  /** When the user last swiped it (null = never). */
  swipedAt: string | null;
}

export interface DeckOptions {
  /**
   * Past the first-run swipes: the whole deck is shuffled together, rated and
   * unrated alike, so every visit feels different.
   */
  onboarded?: boolean;
  /** Injected for tests; defaults to Math.random. */
  random?: () => number;
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Order of the never-ending swipe deck, as dish ids. Random on every visit.
 *   First run (not onboarded): dishes on today's menu the user hasn't rated,
 *   then other unrated dishes, then already-rated ones, each group shuffled.
 *   After that: everything shuffled together.
 * The Swipe screen moves each card to the back once it's swiped, so the deck loops.
 */
export function orderDeck(
  items: readonly DeckItem[],
  swipes: SwipeMap,
  todayLikes: ReadonlyMap<string, number>,
  { onboarded = false, random = Math.random }: DeckOptions = {},
): string[] {
  const ids = items.map((i) => i.dishId);
  if (onboarded) return shuffle(ids, random);
  const rated = ids.filter((id) => swipes.has(id));
  const today = ids.filter((id) => !swipes.has(id) && todayLikes.has(id));
  const rest = ids.filter((id) => !swipes.has(id) && !todayLikes.has(id));
  return [...shuffle(today, random), ...shuffle(rest, random), ...shuffle(rated, random)];
}
