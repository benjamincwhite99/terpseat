/**
 * Tiny pub/sub so mutations that can earn XP (swipes, check-ins) can tell the
 * XP toast to re-check, without data.ts depending on UI code. Same as the web app.
 */
const listeners = new Set<() => void>();

export function xpMayHaveChanged() {
  for (const l of listeners) l();
}

export function onXpMayHaveChanged(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
