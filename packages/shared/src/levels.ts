/**
 * XP and levels. The same formula lives in SQL (`level_for_xp` in the
 * social_stats migration) so the chat can show levels without exposing stats;
 * keep the two in sync.
 *
 *   check-in  = 10 XP, plus 2 per dish logged (up to 5 dishes)
 *   swipe     =  1 XP
 *
 * Level n starts at 25·n·(n−1) XP: 0, 50, 150, 300, 500, 750, …
 */
export const XP = { checkIn: 10, perDish: 2, maxDishes: 5, swipe: 1 } as const;

export const xpForLevel = (level: number) => 25 * level * (level - 1);

export function levelForXp(xp: number): number {
  return Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * Math.max(0, xp)) / 25)) / 2));
}

const TITLES = ['Fresh Terp', 'Regular', 'Tray Carrier', 'Line Veteran', 'Dining Hall Pro', 'Seconds Specialist', 'Diner Legend'];

export const levelTitle = (level: number) => TITLES[Math.min(level, TITLES.length) - 1]!;

/** Where the user is within their current level, for a progress bar. */
export function levelProgress(xp: number) {
  const level = levelForXp(xp);
  const floor = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, title: levelTitle(level), xp, into: xp - floor, span: next - floor, toNext: next - xp };
}
