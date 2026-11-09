import { describe, expect, it } from 'vitest';
import {
  currentMeals,
  dedupeByDish,
  dishesToday,
  isHighlighted,
  isShown,
  mealsLabel,
  passesFilters,
  popularity,
  rankRows,
  recommendHalls,
  repeatsMeal,
  sortMeals,
  tierOf,
  type MenuRow,
} from '../src/rank';

let n = 0;
const row = (o: Partial<MenuRow> & Pick<MenuRow, 'name' | 'hall_id'>): MenuRow => ({
  food_id: `f${n++}`,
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
  dish_id: o.dish_id === undefined ? `d-${o.name}` : o.dish_id,
  dish_name: o.dish_name === undefined ? o.name : o.dish_name,
});
const none = { dietPrefs: [], hiddenAllergens: [] };

describe('rankRows', () => {
  it('puts liked first, disliked last, popular before unpopular', () => {
    const rows = [
      row({ name: 'Meh', hall_id: 'y', likes: 1, dislikes: 9 }),
      row({ name: 'Wings', hall_id: 'y' }),
      row({ name: 'Popular', hall_id: 'y', likes: 50, dislikes: 2 }),
      row({ name: 'Gross', hall_id: 'y', likes: 99 }),
    ];
    const swipes = new Map([['d-Wings', true], ['d-Gross', false]]);
    expect(rankRows(rows, swipes).map((r) => r.name)).toEqual(['Wings', 'Popular', 'Meh', 'Gross']);
  });
});

describe('recommendHalls', () => {
  it('picks the hall with the most liked dishes and names them by dish', () => {
    const rows = [
      row({ name: 'Wings', hall_id: '251', hall: '251 North' }),
      row({ name: 'Buffalo Mac & Cheese', dish_id: 'mac', dish_name: 'Mac & Cheese', hall_id: '251', hall: '251 North' }),
      row({ name: 'Orange Chicken', hall_id: 'y', hall: 'the Y', likes: 500 }),
    ];
    const swipes = new Map([['d-Wings', true], ['mac', true], ['d-Orange Chicken', true]]);
    const [best] = recommendHalls(rows, swipes, none);
    expect(best!.hall).toBe('251 North');
    expect(best!.favorites).toEqual(['Wings', 'Mac & Cheese']);
  });

  it('counts two versions of one dish at a hall once', () => {
    const rows = [
      row({ name: 'Buffalo Mac', dish_id: 'mac', dish_name: 'Mac & Cheese', hall_id: 'y' }),
      row({ name: 'Grandma Mac', dish_id: 'mac', dish_name: 'Mac & Cheese', hall_id: 'y' }),
    ];
    const [y] = recommendHalls(rows, new Map([['mac', true]]), none);
    expect(y!.favorites).toEqual(['Mac & Cheese']);
    expect(y!.score).toBe(3);
  });

  it('ignores dishes the user cannot eat', () => {
    const rows = [
      row({ name: 'PB Cookie', hall_id: 'y', allergens: ['nuts'] }),
      row({ name: 'Falafel', hall_id: 's', diet_tags: ['vegan'] }),
    ];
    const swipes = new Map([['d-PB Cookie', true], ['d-Falafel', true]]);
    const picks = recommendHalls(rows, swipes, { dietPrefs: [], hiddenAllergens: ['nuts'] });
    expect(picks.map((p) => p.hallId)).toEqual(['s']);
  });
});

describe('dishesToday', () => {
  it('collapses versions and lists every hall/meal it is at', () => {
    const rows = [
      row({ name: 'Buffalo Mac & Cheese', dish_id: 'mac', dish_name: 'Mac & Cheese', hall_id: 'y', hall: 'the Y', meal: 'lunch' }),
      row({ name: "Grandma's Mac", dish_id: 'mac', dish_name: 'Mac & Cheese', hall_id: '251', hall: '251 North', meal: 'dinner' }),
      row({ name: 'Plain Rice', dish_id: null, dish_name: null, featured: false, hall_id: 'y' }),
    ];
    const [mac, ...rest] = dishesToday(rows, none);
    expect(rest).toEqual([]);
    expect(mac!.name).toBe('Mac & Cheese');
    expect(mac!.where.map((w) => `${w.hall} ${w.meals.join('+')} ${w.version}`)).toEqual([
      'the Y lunch Buffalo Mac & Cheese',
      "251 North dinner Grandma's Mac",
    ]);
  });

  it('merges lunch and dinner of the same version at the same hall', () => {
    const lunch = row({ name: 'Orange Chicken', hall_id: 'y', hall: 'the Y', meal: 'lunch' });
    const rows = [
      { ...lunch, meal: 'dinner' },
      lunch,
      row({ name: 'Orange Chicken', hall_id: '251', hall: '251 North', meal: 'dinner' }),
    ];
    const [d] = dishesToday(rows, none);
    expect(d!.where.map((w) => `${w.hall} ${mealsLabel(w.meals)}`)).toEqual(['the Y Lunch & Dinner', '251 North Dinner']);
  });
});

describe('repeats', () => {
  it('dinner repeats lunch, or brunch on weekends', () => {
    expect(repeatsMeal('dinner', ['breakfast', 'lunch', 'dinner'])).toBe('lunch');
    expect(repeatsMeal('dinner', ['brunch', 'dinner'])).toBe('brunch');
    expect(repeatsMeal('dinner', ['dinner'])).toBeUndefined();
    expect(repeatsMeal('lunch', ['breakfast', 'lunch', 'dinner'])).toBeUndefined();
  });
  it('labels meal lists', () => {
    expect(mealsLabel(['dinner', 'lunch'])).toBe('Lunch & Dinner');
    expect(mealsLabel(['dinner', 'breakfast', 'lunch'])).toBe('Breakfast, Lunch & Dinner');
    expect(mealsLabel(['dinner'])).toBe('Dinner');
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
  it('dedupes by dish', () => {
    const rows = [row({ name: 'a', dish_id: 'x', hall_id: 'y' }), row({ name: 'b', dish_id: 'x', hall_id: 'y' })];
    expect(dedupeByDish(rows)).toHaveLength(1);
  });
  it('highlights only featured once curated', () => {
    expect(isHighlighted({ is_swipeable: true, featured: false }, false)).toBe(true);
    expect(isHighlighted({ is_swipeable: true, featured: false }, true)).toBe(false);
    expect(isHighlighted({ is_swipeable: true, featured: true }, true)).toBe(true);
  });
});

describe('search favorites', () => {
  const odd = row({ name: 'Kimchi Fried Rice', hall_id: 'y', dish_id: null, featured: false, food_id: 'kimchi' });
  const faves = new Map([['food:kimchi', true]]);
  it('counts an ungrouped item favorited by search as liked', () => {
    expect(tierOf(odd, faves)).toBe('liked');
    expect(tierOf(odd, new Map())).toBe('new');
  });
  it('shows it in main lists even when the school is curated', () => {
    expect(isShown(odd, true, faves)).toBe(true);
    expect(isShown(odd, true, new Map())).toBe(false);
  });
  it('scores it in the hall pick', () => {
    const picks = recommendHalls([odd, row({ name: 'Wings', hall_id: 's' })], faves, none);
    expect(picks[0]).toMatchObject({ hallId: 'y', favorites: ['Kimchi Fried Rice'] });
  });
});

describe('recommendHalls with signature dishes', () => {
  it('one signature dish beats a pile of plain likes', () => {
    const rows = [
      row({ name: 'Caesar Salad', hall_id: '251' }),
      row({ name: 'Fries', hall_id: '251' }),
      row({ name: 'Hash Browns', hall_id: '251' }),
      row({ name: 'Orange Chicken', hall_id: 'y' }),
      row({ name: 'Rice', hall_id: 'y' }),
    ];
    const swipes = new Map(['Caesar Salad', 'Fries', 'Hash Browns', 'Orange Chicken', 'Rice'].map((n) => [`d-${n}`, true]));
    const [best] = recommendHalls(rows, swipes, none, new Set(['d-Orange Chicken']));
    expect(best).toMatchObject({ hallId: 'y', signatures: ['Orange Chicken'], favorites: ['Orange Chicken', 'Rice'] });
  });

  it('ignores a signature on a disliked dish', () => {
    const rows = [row({ name: 'Orange Chicken', hall_id: 'y' }), row({ name: 'Fries', hall_id: 's' })];
    const swipes = new Map([
      ['d-Orange Chicken', false],
      ['d-Fries', true],
    ]);
    const [best] = recommendHalls(rows, swipes, none, new Set(['d-Orange Chicken']));
    expect(best).toMatchObject({ hallId: 's', signatures: [] });
  });
});

describe('currentMeals', () => {
  // Saturday Nov 7, 2026 in Eastern time.
  const weekend = [
    { hall_id: 'north', meal: 'breakfast' },
    { hall_id: 'north', meal: 'lunch' },
    { hall_id: 'north', meal: 'dinner' },
    { hall_id: 'y', meal: 'brunch' },
    { hall_id: 'y', meal: 'dinner' },
  ];
  const at = (h: number) => new Date(`2026-11-07T${String(h + 5).padStart(2, '0')}:00:00Z`);

  it('keeps brunch halls alongside breakfast and lunch halls', () => {
    expect(Object.fromEntries(currentMeals(weekend, at(8)))).toEqual({ north: 'breakfast', y: 'brunch' });
    expect(Object.fromEntries(currentMeals(weekend, at(12)))).toEqual({ north: 'lunch', y: 'brunch' });
  });

  it('moves every hall to dinner in the evening', () => {
    expect(Object.fromEntries(currentMeals(weekend, at(17)))).toEqual({ north: 'dinner', y: 'dinner' });
  });
});
