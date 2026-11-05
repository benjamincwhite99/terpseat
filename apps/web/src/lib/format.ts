export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const DIETS = [
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'halal', label: 'Halal-friendly' },
] as const;

export const ALLERGENS = [
  'dairy', 'egg', 'gluten', 'soy', 'nuts', 'sesame', 'fish', 'shellfish', 'pork', 'coconut', 'alcohol', 'pea_protein',
] as const;

export const allergenLabel = (a: string) => cap(a.replace(/_/g, ' '));

export const CATEGORY_LABEL: Record<string, string> = {
  entree: 'Entrée',
  side: 'Side',
  plain_side: 'Plain side',
  dessert: 'Dessert',
  drink: 'Drink',
  topping: 'Topping',
};

// Shared with the iOS app.
export { defaultMeal, prettyDate } from '@terpseat/shared';
