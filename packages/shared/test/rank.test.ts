import { describe, expect, it } from 'vitest';
import { passesFilters, popularity, rankRows, recommendHalls, sortMeals, type MenuRow } from '../src/rank';

const row = (o: Partial<MenuRow> & Pick<MenuRow, 'food_id' | 'name' | 'hall_id'>): MenuRow => ({
  category: 'entree',
  is_swipeable: true,
  featured: true,
  allergens: [],
  diet_tags: [],
  hall: o.hall_id,
  meal: 'dinner',
  station: 'Grill',
  likes: 0,
  dislikes: 0,
  ...o,
});

describe('rankRows', () => {
  it('puts liked first, disliked last, popular before unpopular', () => {
    const rows = [
      row({ food_id: 'a', name: 'Meh', hall_id: 'y', likes: 1, dislikes: 9 }),
      row({ food_id: 'b', name: 'Wings', hall_id: 'y' }),
      row({ food_id: 'c', name: 'Popular', hall_id: 'y', likes: 50, dislikes: 2 }),
      row({ food_id: 'd', name: 'Gross', hall_id: 'y', likes: 99 }),
    ];
    const swipes = new Map([['b', true], ['d', false]]);
    expect(rankRows(rows, swipes).map((r) => r.name)).toEqual(['Wings', 'Popular', 'Meh', 'Gross']);
  });
});

describe('recommendHalls', () => {
  it('picks the hall with the most liked dishes and lists them', () => {
    const rows = [
      row({ food_id: 'wings', name: 'Wings', hall_id: '251', hall: '251 North' }),
      row({ food_id: 'mac', name: 'Mac & Cheese', hall_id: '251', hall: '251 North' }),
      row({ food_id: 'oc', name: 'Orange Chicken', hall_id: 'y', hall: 'the Y', likes: 500 }),
    ];
    const swipes = new Map([['wings', true], ['mac', true], ['oc', true]]);
    const [best] = recommendHalls(rows, swipes, { dietPrefs: [], hiddenAllergens: [] });
    expect(best!.hall).toBe('251 North');
    expect(best!.favorites).toEqual(['Wings', 'Mac & Cheese']);
  });

  it('ignores dishes the user cannot eat', () => {
    const rows = [
      row({ food_id: 'pb', name: 'PB Cookie', hall_id: 'y', allergens: ['nuts'] }),
      row({ food_id: 'f', name: 'Falafel', hall_id: 's', diet_tags: ['vegan'] }),
    ];
    const swipes = new Map([['pb', true], ['f', true]]);
    const picks = recommendHalls(rows, swipes, { dietPrefs: [], hiddenAllergens: ['nuts'] });
    expect(picks.map((p) => p.hallId)).toEqual(['s']);
  });
});

describe('helpers', () => {
  it('orders meals naturally', () => {
    expect(sortMeals(['dinner', 'brunch', 'dinner'])).toEqual(['brunch', 'dinner']);
  });
  it('smooths popularity', () => {
    expect(popularity(1, 0)).toBeLessThan(popularity(90, 10));
  });
  it('requires every diet pref', () => {
    expect(passesFilters({ allergens: [], diet_tags: ['vegetarian'] }, { dietPrefs: ['vegan'], hiddenAllergens: [] })).toBe(false);
  });
});

import { isHighlighted } from '../src/rank';
describe('isHighlighted', () => {
  const base = { food_id: 'x', is_swipeable: true, featured: false };
  it('shows every swipeable dish before curation', () => {
    expect(isHighlighted(base, new Map(), false)).toBe(true);
  });
  it('shows only featured dishes once curated', () => {
    expect(isHighlighted(base, new Map(), true)).toBe(false);
    expect(isHighlighted({ ...base, featured: true }, new Map(), true)).toBe(true);
  });
  it('always shows dishes the user liked', () => {
    expect(isHighlighted(base, new Map([['x', true]]), true)).toBe(true);
  });
});
