import type { SwipeMap } from './rank';

export interface DeckItem {
  dishId: string;
  /** Days served in the last 60 days. */
  daysServed: number;
  /** When the user last swiped it (null = never). */
  swipedAt: string | null;
}

/**
 * Order of the never-ending swipe deck, as dish ids:
 *   1. dishes on today's menu the user hasn't rated (most-liked first),
 *   2. other unrated dishes, most-served first,
 *   3. dishes already rated, the oldest swipe first, so the user can change their mind.
 * The Swipe screen moves each card to the back once it's swiped, so the deck loops.
 */
export function orderDeck(items: readonly DeckItem[], swipes: SwipeMap, todayLikes: ReadonlyMap<string, number>): string[] {
  const rank = (i: DeckItem) => (swipes.has(i.dishId) ? 2 : todayLikes.has(i.dishId) ? 0 : 1);
  return [...items]
    .sort((a, b) => {
      const r = rank(a) - rank(b);
      if (r) return r;
      if (rank(a) === 0) return todayLikes.get(b.dishId)! - todayLikes.get(a.dishId)!;
      if (rank(a) === 2) return (a.swipedAt ?? '').localeCompare(b.swipedAt ?? '');
      return b.daysServed - a.daysServed;
    })
    .map((i) => i.dishId);
}
