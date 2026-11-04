import { displayName } from './normalize';

/**
 * Heuristic: is this menu line a "dish" a student would have a favorite of
 * (Orange Chicken, Wings, Mac & Cheese, Chocolate Chip Cookie) rather than an
 * ingredient/condiment (Butter, Diced Ham, Ranch Dressing)?
 *
 * Errs on the side of excluding; admins can force either way with
 * foods.main_override, which always wins over this.
 */

/** Stations that are build-your-own ingredient bars. */
const BLOCKED_STATIONS = [
  /^salad bar/i,
  /^deli\b/i,
  /^smash deli/i,
  /chilled salads/i,
  /^harvest greens/i,
  /made to ord/i,
  /^woks$/i,
  /^waffle, doughnut, bagel bar/i,
];

/** Composed dishes that are worth keeping even when they come from a blocked station. */
const DISH_FROM_BLOCKED_STATION = [/mongolian grill$/i, /\bsandwich\b/i, /\bsub\b/i, /\bwrap\b/i, /\bpanini\b/i];

/** Words that mark an ingredient, condiment or prep component. Matched on whole words. */
const BLOCKED_WORDS = [
  'sauce', 'dressing', 'syrup', 'butter', 'margarine', 'spread', 'mayonnaise', 'mayo', 'aioli',
  'mustard', 'ketchup', 'relish', 'vinaigrette', 'gravy', 'topping', 'toppings', 'compote', 'glaze',
  'chopped', 'diced', 'sliced', 'shredded', 'cubed', 'minced', 'crumbled', 'grated', 'julienne',
  'roll', 'rolls', 'bun', 'buns', 'tortilla', 'tortillas', 'croutons', 'sprinkles', 'cooked',
  'milk', 'cream cheese', 'sour cream', 'hummus', 'salsa', 'pico', 'guacamole',
  'lettuce', 'onions', 'tomatoes', 'jalapenos', 'pickles', 'olives',
  'condiment', 'seasoning', 'base', 'broth', 'cereal', 'granola', 'juice',
  'wedges', 'whipped', 'liquid', 'cotija', 'garnish',
];
const BLOCKED_WORDS_RE = new RegExp(`\\b(?:${BLOCKED_WORDS.join('|')})\\b`, 'i');

/** Whole-name matches that are plain produce, staples or drinks. */
const BLOCKED_EXACT = new Set(
  [
    'apple', 'banana', 'orange', 'pear', 'grapes', 'pineapple', 'cantaloupe', 'honeydew', 'watermelon',
    'strawberries', 'blueberries', 'blackberries', 'raspberries', 'mixed fruit', 'fruit cup',
    'white rice', 'brown rice', 'steamed rice', 'jasmine rice', 'corn', 'peas', 'carrots', 'broccoli',
    'green beans', 'spinach', 'kale', 'hard boiled egg', 'scrambled eggs', 'egg whites', 'tofu',
    'baked potato', 'tater tots', 'hash browns rounds', 'bagel', 'english muffin', 'toast',
  ].map((s) => s.toLowerCase()),
);

/** Single-word names are usually ingredients ("Bacon" is the exception people love). */
const SINGLE_WORD_ALLOW = new Set([
  'bacon', 'pancakes', 'waffles', 'wings', 'nachos', 'tacos', 'burritos', 'quesadilla', 'quesadillas',
  'lasagna', 'cornbread', 'falafel', 'shawarma', 'gyro', 'gyros', 'cheesesteak', 'empanadas',
  'dumplings', 'potstickers', 'brownies', 'brownie', 'churros', 'tenders', 'calzone', 'stromboli',
  'chili', 'jambalaya', 'gumbo', 'paella', 'ramen', 'pho', 'biryani', 'risotto',
]);

export function isMainDish(rawName: string, station: string): boolean {
  const name = displayName(rawName);
  const lower = name.toLowerCase();
  if (!lower) return false;

  if (BLOCKED_STATIONS.some((re) => re.test(station.trim())) && !DISH_FROM_BLOCKED_STATION.some((re) => re.test(name))) {
    return false;
  }
  if (BLOCKED_EXACT.has(lower)) return false;
  if (BLOCKED_WORDS_RE.test(lower)) return false;

  const words = lower.split(/\s+/);
  if (words.length === 1 && !SINGLE_WORD_ALLOW.has(lower)) return false;

  return true;
}
