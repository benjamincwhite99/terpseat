import { displayName } from './normalize';

/**
 * What kind of thing a menu line is.
 *   entree     – a dish people have favorites of (Orange Chicken, Cheese Pizza, Beef Burger)
 *   side       – a craveable side (Mac & Cheese, French Fries, Cornbread)
 *   plain_side – basic veg/starch (Fresh Steamed Broccoli, Brown Rice); listed, never swiped
 *   dessert    – cookies, soft serve, cake, cobbler
 *   drink      – smoothies and similar
 *   topping    – ingredients, condiments, bar toppings (Bacon Bits, Ranch Dressing); hidden
 *
 * These rules only make a first guess. foods.category_override (admin queue,
 * plus data/umd-category-overrides.json) always wins.
 */
export type FoodCategory = 'entree' | 'side' | 'plain_side' | 'dessert' | 'drink' | 'topping';

export const SWIPEABLE_CATEGORIES: readonly FoodCategory[] = ['entree', 'side', 'dessert', 'drink'];

/** Stations that are build-your-own ingredient bars. */
const INGREDIENT_STATIONS = [
  /^salad bar/i,
  /^deli\b/i,
  /^smash deli/i,
  /chilled salads/i,
  /^harvest greens/i,
  /made to ord/i,
  /^woks$/i,
  /^waffle, doughnut, bagel bar/i,
];

/** Composed dishes worth keeping even when they come from an ingredient bar. */
const DISH_FROM_INGREDIENT_STATION = [
  /mongolian grill$/i, /\bsandwich\b/i, /\bsub\b/i, /\bwrap\b/i, /\bpanini\b/i,
  /fried rice/i, /lo mein/i, /pad thai/i, /\bcurry\b/i, /stir fry/i, /\btso'?s\b/i, /kung pao/i,
  /orange chicken/i, /sweet (and|&) sour (chicken|pork|shrimp)/i, /teriyaki (chicken|beef|pork|tofu|salmon)/i,
  /\btacos\b/i, /\bsoup\b/i,
];
/** Bar components that would otherwise sneak through the list above ("Cooked Lo Mein", "Taco Shell"). */
const BAR_COMPONENT_RE = /\b(cooked|shells?|crispy|salad|chopped|diced|sliced|raw|plain)\b/i;

const words = (list: string[]) => new RegExp(`\\b(?:${list.join('|')})\\b`, 'i');

/** A name that ENDS in one of these is a condiment ("Pancake Syrup", "Pizza Sauce"), dish words or not. */
const CONDIMENT_TAIL_RE =
  /\b(sauce|syrup|gravy|dressing|vinaigrette|glaze|spread|aioli|mayo|mayonnaise|chutney|paste|crumbles|topping|filling|broth|seasoning|spice|dip|jus)$/i;

const TOPPING_RE = words([
  'sauce', 'dressing', 'syrup', 'butter', 'margarine', 'spread', 'mayonnaise', 'mayo', 'aioli',
  'mustard', 'ketchup', 'relish', 'vinaigrette', 'gravy', 'toppings?', 'compote', 'glaze', 'filling',
  'chopped', 'diced', 'sliced', 'shredded', 'cubed', 'minced', 'crumbled', 'grated', 'julienne',
  'rolls?', 'buns?', 'tortillas?', 'croutons', 'sprinkles', 'cooked', 'pieces', 'bits', 'chips',
  'milk', 'cream cheese', 'sour cream', 'hummus', 'salsa', 'pico', 'guacamole', 'oil',
  'lettuce', 'onions', 'tomatoes', 'jalapenos', 'pickles?', 'olives', 'cherries', 'raisins?',
  'condiment', 'seasoning', 'base', 'broth', 'cereal', 'granola', 'juice', 'puffs', 'marinara',
  'wedges', 'whipped', 'liquid', 'cotija', 'queso blanco', 'garnish', 'pesto', 'slice',
  'spring mix', 'greens', 'sprouts', 'scallions', 'shallots?', 'wonton strips', 'cottage cheese',
  'yogurt', 'kimchi', 'tofu', 'beans', 'chickpeas', 'garbanzo', 'edamame', 'peppers',
]);

/** Names that contain a topping word but are real dishes. Checked before TOPPING_RE. */
const DISH_DESPITE_TOPPING_WORD = words([
  'pizza', 'burger', 'sandwich', 'wrap', 'panini', 'sub', 'tacos?', 'burrito', 'quesadilla',
  'pasta', 'penne', 'rotini', 'spaghetti', 'lasagna', 'mac', 'macaroni', 'curry', 'chili', 'stew',
  'soup', 'bowl', 'stir fry', 'fried rice', 'lo mein', 'noodles?', 'casserole', 'enchiladas?',
  'fajitas?', 'chicken', 'beef', 'pork', 'turkey', 'shrimp', 'salmon', 'fish', 'steak', 'meatballs?',
  'sausage', 'ham', 'pancakes?', 'waffles?', 'french toast', 'omelet', 'frittata', 'fritatta',
  'risotto', 'gnocchi', 'ravioli', 'dumplings?', 'pot ?stickers', 'samosas?', 'empanadas?',
  'nachos', 'loaded', 'kung pao', 'general tso', 'mongolian', 'teriyaki', 'jerk', 'tikka', 'masala',
  'red beans and rice', 'rice and beans', 'black bean burger', 'mashed', 'hash',
]);

const DESSERT_RE = words([
  'cookies?', 'brownies?', 'cake', 'cheesecake', 'cupcakes?', 'pie', 'cobbler', 'crisp', 'crumble',
  'pudding', 'soft serve', 'ice cream', 'sorbet', 'gelato', 'sundae', 'muffins?', 'croissants?',
  'scones?', 'doughnuts?', 'donuts?', 'danish', 'churros?', 'blondies?', 'bars?', 'tart', 'mousse',
  'parfait', 'cinnamon rolls?', 'sweet loren', 'cannoli', 'eclairs?', 'bread pudding', 'macarons?',
]);

const DRINK_RE = words(['smoothie', 'shake', 'lemonade', 'iced tea', 'hot chocolate', 'agua fresca', 'latte']);

/** Every word in a plain side comes from these sets ("Garlic Roasted Green Beans"). */
const PLAIN_SIDE_WORDS = new Set(
  (
    'fresh steamed roasted grilled sauteed sautéed seasoned buttered herb herbed garlic lemon balsamic ' +
    'italian cajun old bay honey maple glazed spiced and with w of baby mixed medley ' +
    'broccoli cauliflower carrots carrot green beans peas snap corn zucchini squash yellow butternut ' +
    'spinach kale collard collards cabbage brussel brussels sprouts asparagus mushrooms mushroom crimini ' +
    'peppers pepper red onions onion tomato tomatoes eggplant beets parsnips rutabaga turnips okra ' +
    'potatoes potato sweet yams rice brown white jasmine basmati sticky steamed pilaf quinoa couscous ' +
    'black pinto lentils lentil chickpeas plantains vegetables vegetable veggies blend'
  ).split(/\s+/),
);

const SINGLE_WORD_ENTREE = new Set([
  'bacon', 'pancakes', 'waffles', 'wings', 'nachos', 'tacos', 'burritos', 'quesadilla', 'quesadillas',
  'lasagna', 'falafel', 'shawarma', 'gyro', 'gyros', 'cheesesteak', 'empanadas', 'dumplings',
  'potstickers', 'tenders', 'calzone', 'stromboli', 'chili', 'jambalaya', 'gumbo', 'paella', 'ramen',
  'pho', 'biryani', 'risotto',
]);
const SINGLE_WORD_SIDE = new Set(['cornbread', 'fries', 'hushpuppies', 'tots', 'coleslaw', 'stuffing']);
const SINGLE_WORD_DESSERT = new Set(['brownie', 'brownies', 'churros', 'cookies', 'cobbler', 'baklava', 'tiramisu']);

export function categorize(rawName: string, station: string): FoodCategory {
  const name = displayName(rawName);
  const lower = name.toLowerCase();
  if (!lower) return 'topping';

  const isDish = DISH_DESPITE_TOPPING_WORD.test(lower);
  const fromIngredientBar = INGREDIENT_STATIONS.some((re) => re.test(station.trim()));
  if (fromIngredientBar) {
    const handheld = /\b(sandwich|sub|wrap|panini)\b/i.test(name);
    const composed = DISH_FROM_INGREDIENT_STATION.some((re) => re.test(name));
    const keep = handheld || (composed && !CONDIMENT_TAIL_RE.test(lower) && !BAR_COMPONENT_RE.test(name));
    if (!keep) return 'topping';
  }

  const tokens = lower.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
  if (tokens.length === 1) {
    const w = tokens[0]!;
    if (SINGLE_WORD_ENTREE.has(w)) return 'entree';
    if (SINGLE_WORD_SIDE.has(w)) return 'side';
    if (SINGLE_WORD_DESSERT.has(w)) return 'dessert';
    return PLAIN_SIDE_WORDS.has(w) ? 'plain_side' : 'topping';
  }

  // "Pancake Syrup" / "Beef Bolognese Sauce" are condiments; "Korean Fried Chicken
  // Sandwich … Gochujang Mayo" and "Chicken with Garlic Sauce" are dishes.
  if (
    CONDIMENT_TAIL_RE.test(lower) &&
    !/\b(with|in|w)\b/.test(lower) &&
    !/\b(sandwich|panini|wrap|sub|burger|ravioli|pasta|penne|chicken|shrimp|catfish|salmon|steak|french dip)\b/.test(lower) &&
    (!isDish || tokens.length <= 3)
  ) {
    return 'topping';
  }
  if (DRINK_RE.test(lower)) return 'drink';
  if (DESSERT_RE.test(lower) && !/\b(chicken|beef|pork|pot pie|shepherd)/i.test(lower)) return 'dessert';
  if (tokens.every((t) => PLAIN_SIDE_WORDS.has(t))) return 'plain_side';
  if (!isDish && TOPPING_RE.test(lower)) return 'topping';

  return /sides?$/i.test(station.trim()) ? 'side' : 'entree';
}

export const isSwipeable = (c: FoodCategory) => SWIPEABLE_CATEGORIES.includes(c);

/** @deprecated kept for callers written against the yes/no classifier. */
export const isMainDish = (rawName: string, station: string) => isSwipeable(categorize(rawName, station));
