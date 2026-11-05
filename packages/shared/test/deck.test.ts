import { describe, expect, it } from 'vitest';
import { orderDeck, type DeckItem } from '../src/deck';

const item = (dishId: string, daysServed: number, swipedAt: string | null = null): DeckItem => ({ dishId, daysServed, swipedAt });

describe('orderDeck', () => {
  it("puts today's unrated dishes first, then other unrated, then re-rates oldest first", () => {
    const items = [
      item('rated-new', 50, '2026-11-04T10:00:00Z'),
      item('popular', 40),
      item('today-a', 5),
      item('rated-old', 60, '2026-11-01T10:00:00Z'),
      item('today-b', 1),
      item('rare', 2),
    ];
    const swipes = new Map([
      ['rated-new', true],
      ['rated-old', false],
    ]);
    const today = new Map([
      ['today-a', 3],
      ['today-b', 9],
      ['rated-new', 100],
    ]);
    expect(orderDeck(items, swipes, today)).toEqual(['today-b', 'today-a', 'popular', 'rare', 'rated-old', 'rated-new']);
  });
});
