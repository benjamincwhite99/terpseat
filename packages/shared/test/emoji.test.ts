import { describe, expect, it } from 'vitest';
import { dishEmoji } from '../src/emoji';

describe('dishEmoji', () => {
  it.each([
    ['Buffalo Chicken Pizza', '🍕'],
    ['The Royale Burger with Cheese', '🍔'],
    ['Al Pastor Pork Street Taco', '🌮'],
    ['Cheese Quesadilla', '🌯'],
    ['Sweet & Sour Orange Chicken', '🍗'],
    ['Grandma\'s Baked Macaroni and Cheese', '🧀'],
    ['Pancakes Chocolate Chips', '🥞'],
    ['Seasoned Crinkle Cut Fries', '🍟'],
    ['Shrimp pad Thai Noodlr', '🍜'],
    ['Cajun Shrimp and Pasta', '🍝'],
    ['New England Clam Chowder', '🍲'],
    ['Butter Chicken', '🍗'],
    ['Teriyaki Salmon', '🐟'],
    ['Bacon', '🥓'],
    ['Cheese Bacon Breakfast Bagel Sandwich', '🥪'],
    ['Rice Kheer', '🍮'],
    ['Chicken Teryaki Fried Rice', '🍚'],
    ['Breaded Eggplant Parmesan Casserole', '🍆'],
    ['Garlic Ancho Chili Grilled Chicken', '🍗'],
    ['Beef Chili with Beans', '🍲'],
    ['House Smoked Brisket Grilled Cheese', '🥪'],
    ['SAUSAGE, EGG AND CHEESE BISCUIT', '🥪'],
    ['Egg Cheese Breakfast Croissant', '🥪'],
    ['Sweet Chili Tempura Butternut Squash', '🎃'],
    ['Scrambled Eggs', '🍳'],
  ])('%s → %s', (name, emoji) => expect(dishEmoji(name)).toBe(emoji));

  it('falls back by category', () => {
    expect(dishEmoji('Mystery Special', 'dessert')).toBe('🍨');
    expect(dishEmoji('Mystery Special')).toBe('🍽️');
  });
});
