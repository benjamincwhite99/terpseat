import { describe, expect, it } from 'vitest';
import { CUISINES, cuisinesOf, groupByCuisine } from '../src/cuisine';

describe('cuisinesOf', () => {
  it('puts a dish in every group it belongs to', () => {
    expect(cuisinesOf('Orange Chicken', 'entree')).toEqual(['chicken', 'asian']);
    expect(cuisinesOf('Butter Chicken', 'entree')).toEqual(['chicken', 'indian']);
    expect(cuisinesOf('Alfredo Pasta', 'entree')).toEqual(['pasta']);
    expect(cuisinesOf('Al Pastor Tacos', 'entree')).toEqual(['mexican']);
    expect(cuisinesOf('Fries', 'side')).toEqual(['sides']);
    expect(cuisinesOf('Rice Kheer', 'dessert')).toEqual(['indian', 'desserts']);
  });

  it('does not read eggplant as breakfast', () => {
    expect(cuisinesOf('Eggplant Parmesan', 'entree')).toEqual(['veggie']);
  });

  it('falls back to "other"', () => {
    expect(cuisinesOf('Mystery Loaf', 'entree')).toEqual(['other']);
  });
});

describe('groupByCuisine', () => {
  it('keeps CUISINES order, skips empty groups and sorts dishes by name', () => {
    const groups = groupByCuisine([
      { name: 'Teriyaki Chicken', category: 'entree' },
      { name: 'Fried Chicken', category: 'entree' },
      { name: 'Fries', category: 'side' },
    ]);
    expect(groups.map((g) => g.cuisine.id)).toEqual(['chicken', 'asian', 'comfort', 'sides']);
    expect(groups[0]!.dishes.map((d) => d.name)).toEqual(['Fried Chicken', 'Teriyaki Chicken']);
    expect(CUISINES.at(-1)!.id).toBe('other');
  });
});
