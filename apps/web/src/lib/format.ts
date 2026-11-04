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

/** Which meal to show by default, from the Eastern-time clock. */
export function defaultMeal(meals: string[], now = new Date()): string | undefined {
  const hour = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(now),
  );
  const prefer = hour < 10 ? ['breakfast', 'brunch'] : hour < 15 ? ['lunch', 'brunch'] : ['dinner'];
  return prefer.find((m) => meals.includes(m)) ?? meals.at(-1);
}

export function prettyDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}
