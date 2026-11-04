import { describe, expect, it } from 'vitest';
import { levelForXp, levelProgress, levelTitle, xpForLevel } from '../src/levels';

describe('levels', () => {
  it('starts each level at 25·n·(n−1) XP', () => {
    expect([1, 2, 3, 4, 5].map(xpForLevel)).toEqual([0, 50, 150, 300, 500]);
  });

  it('maps XP to levels at the exact boundaries', () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(49)).toBe(1);
    expect(levelForXp(50)).toBe(2);
    expect(levelForXp(149)).toBe(2);
    expect(levelForXp(150)).toBe(3);
    expect(levelForXp(-5)).toBe(1);
    for (let n = 1; n < 40; n++) {
      expect(levelForXp(xpForLevel(n))).toBe(n);
      expect(levelForXp(xpForLevel(n + 1) - 1)).toBe(n);
    }
  });

  it('reports progress toward the next level', () => {
    expect(levelProgress(70)).toEqual({ level: 2, title: 'Regular', xp: 70, into: 20, span: 100, toNext: 80 });
  });

  it('caps titles at the last one', () => {
    expect(levelTitle(1)).toBe('Fresh Terp');
    expect(levelTitle(99)).toBe('Diner Legend');
  });
});
