import { describe, expect, it } from 'vitest';
import { categorize, type FoodCategory } from '../src/classify';
import { foodKey, displayName } from '../src/normalize';
import { addDays, dateRange, localDate, localHour } from '../src/dates';

// Real (name, station) pairs from nutrition.umd.edu.
const cases: [string, string, FoodCategory][] = [
  ['Sweet &amp; Sour Orange Chicken', 'Purple Zone', 'entree'],
  ['Asian Chicken Mongolian Grill', 'Mongolian Grill Made to Ord', 'entree'],
  ['Pan Crust Pepperoni Pizza', 'Pizza', 'entree'],
  ['The Royale Burger with Cheese', "Joe's Grill", 'entree'],
  ['Rotisserie Style Brazilian Chicken', 'Terp Comfort', 'entree'],
  ['American Grilled Cheese Sandwich', 'Breakfast', 'entree'],
  ['Bacon', 'Smash Burger', 'entree'],
  ['Shrimp Fried Rice', 'Woks', 'entree'],
  ['Five Cheese Macaroni Bake', 'Terp Comfort Sides', 'side'],
  ['Cornbread', 'Terp Comfort Sides', 'side'],
  ['Fresh Steamed Broccoli', 'Good Food GF Sides', 'plain_side'],
  ['Garlic Roasted Green Beans', 'Chef\'s Table Sides', 'plain_side'],
  ['Chocolate Chip Cookie', 'Treats', 'dessert'],
  ['Vanilla Soft Serve Ice Cream', 'Treats', 'dessert'],
  ['Warm Apple Cobbler', 'Treats', 'dessert'],
  ['Yogurt Mango Pineapple Smoothie', 'Treats', 'drink'],
  ['Butter', 'Terp Comfort Sides', 'topping'],
  ['Pancake Syrup', 'Purple Zone', 'topping'],
  ['Chopped Green Onions', 'Salad Bar', 'topping'],
  ['Cantaloupe', 'Salad Bar', 'topping'],
  ['Chipotle Mayonnaise', 'Deli', 'topping'],
  ['Ham Sliced', 'Deli', 'topping'],
  ['Broccoli', 'Woks', 'topping'],
  ["General Tso's Sauce", 'Mongolian Grill Made to Ord', 'topping'],
  ['Potato Hamburger Roll', 'Smash Burger', 'topping'],
  ['Banana', 'Treats', 'topping'],
  ['Bacon Bits', 'Purple Zone', 'topping'],
  ['Oreo Pieces', 'Treats', 'topping'],
  ['M&M Pieces', 'Treats', 'topping'],
  ['Chocolate Chips', 'Treats', 'topping'],
  ['Spring Mix', 'Harvest Greens', 'topping'],
  // Regressions found reviewing 68 days of real data:
  ['Cooked Lo Mein', 'Woks', 'topping'],
  ['Taco Shell', 'Salad Bar', 'topping'],
  ['Beef Bolognese Sauce', 'Al Forno Pastas', 'topping'],
  ['Korean Fried Chicken Sandwich Fresh Pickle Gochujang Mayo', "Joe's Grill", 'entree'],
  ['Fried Ravioli Jalapeno Cheese Sauce', 'Chef\'s Table', 'entree'],
  ['Grilled Chicken Penne Pasta White Cheddar Sauce', 'Pasta', 'entree'],
];

describe('categorize', () => {
  it.each(cases)('%s (%s) → %s', (name, station, expected) => {
    expect(categorize(name, station)).toBe(expected);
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
