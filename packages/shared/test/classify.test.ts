import { describe, expect, it } from 'vitest';
import { isMainDish } from '../src/classify';
import { foodKey, displayName } from '../src/normalize';
import { addDays, dateRange, localDate, localHour } from '../src/dates';

describe('isMainDish', () => {
  it.each([
    ['Sweet &amp; Sour Orange Chicken', 'Purple Zone'],
    ['Asian Chicken Mongolian Grill', 'Mongolian Grill Made to Ord'],
    ['Pan Crust Pepperoni Pizza', 'Pizza'],
    ['French Toast', 'Terp Comfort Sides'],
    ['The Royale Burger with Cheese', "Joe's Grill"],
    ['Chocolate Chip Cookie', 'Treats'],
    ['Bacon', 'Smash Burger'],
    ['Mozzarella Sticks', 'Grill Works Sides'],
    ['Rotisserie Style Brazilian Chicken', 'Terp Comfort'],
    ['American Grilled Cheese Sandwich', 'Breakfast'],
  ])('keeps %s (%s)', (name, station) => {
    expect(isMainDish(name, station)).toBe(true);
  });

  it.each([
    ['Butter', 'Terp Comfort Sides'],
    ['Pancake Syrup', 'Purple Zone'],
    ['Chopped Green Onions', 'Salad Bar'],
    ['Cantaloupe', 'Salad Bar'],
    ['Chipotle Mayonnaise', 'Deli'],
    ['Ham Sliced', 'Deli'],
    ['Broccoli', 'Woks'],
    ['General Tso\'s Sauce', 'Mongolian Grill Made to Ord'],
    ['Potato Hamburger Roll', 'Smash Burger'],
    ['Banana', 'Treats'],
    ['Hard Boiled Egg (Breakfast)', 'Terp Comfort Sides'],
  ])('drops %s (%s)', (name, station) => {
    expect(isMainDish(name, station)).toBe(false);
  });
});

describe('normalize', () => {
  it('merges annotated variants of the same dish', () => {
    expect(foodKey('French Fries (Purple)')).toBe(foodKey('French Fries'));
    expect(foodKey('Mac &amp; Cheese')).toBe(foodKey('Mac and Cheese'));
    expect(foodKey('Chicken w/ Rice')).toBe('chicken with rice');
    expect(displayName('Hard Boiled Egg (Breakfast)')).toBe('Hard Boiled Egg');
  });
});

describe('dates', () => {
  it('computes Eastern date and hour across DST', () => {
    // 2026-07-01 09:00 UTC = 05:00 EDT; 2026-12-01 09:00 UTC = 04:00 EST
    expect(localHour(new Date('2026-07-01T09:00:00Z'), 'America/New_York')).toBe(5);
    expect(localHour(new Date('2026-12-01T09:00:00Z'), 'America/New_York')).toBe(4);
    expect(localDate(new Date('2026-11-05T03:30:00Z'), 'America/New_York')).toBe('2026-11-04');
  });
  it('steps days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dateRange('2026-11-01', '2026-11-03')).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
  });
});
