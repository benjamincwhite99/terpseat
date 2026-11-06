/**
 * Cuisine groups for the Swipe tab's "Browse by cuisine" list. A dish can sit
 * in several groups (Orange Chicken is both Chicken and Chinese & Asian).
 * Keyword rules on the dish name, so new dishes land somewhere without admin work.
 */

export interface Cuisine {
  id: string;
  label: string;
  emoji: string;
}

interface Rule extends Cuisine {
  match?: RegExp;
  categories?: string[];
}

const RULES: Rule[] = [
  { id: 'chicken', label: 'Chicken', emoji: '🍗', match: /chicken|moo goo gai pan|wings?\b|tenders?\b/ },
  {
    id: 'asian',
    label: 'Chinese & Asian',
    emoji: '🥡',
    match:
      /orange chicken|kung pao|szechuan|moo goo|fried rice|lo mein|sweet & sour|five spice|teriyaki|mongolian|tempura|japchae|pad thai|korean|bulgogi|bolgogi|ginger|sesame|general tso|dumpling|bang bang|sriracha|ramen|udon|stir fry|bao\b|sushi|pho\b|banh mi/,
  },
  {
    id: 'pasta',
    label: 'Pasta',
    emoji: '🍝',
    match: /pasta|mac & cheese|mac and cheese|macaroni|tortell|alfredo|spaghetti|ravioli|penne|lasagn|ziti|rigatoni|gnocchi|cavatappi/,
  },
  { id: 'pizza', label: 'Pizza', emoji: '🍕', match: /pizza|calzone|stromboli/ },
  {
    id: 'indian',
    label: 'Indian',
    emoji: '🍛',
    match: /butter chicken|naan|kheer|tikka|masala|curry|bombay|biryani|\bdal\b|samosa|paneer|tandoori|chana|aloo|korma|vindaloo/,
  },
  {
    id: 'mexican',
    label: 'Mexican',
    emoji: '🌮',
    match: /taco|quesadilla|enchilada|fajita|burrito|al pastor|mexican|nacho|tortilla|carnitas|tamale|elote|churro/,
  },
  {
    id: 'sandwiches',
    label: 'Burgers & Sandwiches',
    emoji: '🍔',
    match: /burger|sandwich|cheesesteak|philly|\bwraps?\b|\bmelt\b|grilled cheese|sloppy joe|hot dog|\bsubs?\b|panini|slider|hoagie|\bblt\b/,
  },
  {
    id: 'comfort',
    label: 'BBQ & Comfort',
    emoji: '🍖',
    match: /bbq|barbecue|pulled pork|brisket|fried chicken|hot honey|rotisserie|cutlet|cornbread|meatloaf|pot roast|ribs?\b|smoke|mac & cheese|mashed/,
  },
  {
    id: 'caribbean',
    label: 'Caribbean & Latin',
    emoji: '🌴',
    match: /jerk|plantain|yucca|jamaican|empanada|cuban|arroz|mofongo|pernil|patties/,
  },
  {
    id: 'seafood',
    label: 'Seafood',
    emoji: '🦐',
    match: /shrimp|salmon|crab|clam|fish|tuna|\bcod\b|tilapia|lobster|scallop|calamari/,
  },
  {
    id: 'breakfast',
    label: 'Breakfast',
    emoji: '🥞',
    match: /pancake|french toast|waffle|breakfast|hash ?brown|omelet|bagel|\beggs?\b|biscuit|bacon|sausage|grits|oatmeal/,
  },
  { id: 'soup', label: 'Soups & Salads', emoji: '🥗', match: /soup|chowder|salad|\bchili\b|bisque|gumbo|stew/ },
  {
    id: 'veggie',
    label: 'Veggie',
    emoji: '🥦',
    match: /tofu|veggie|vegetable|black bean|eggplant|falafel|chickpea|lentil|brussels|portobello/,
  },
  { id: 'sides', label: 'Sides', emoji: '🍟', categories: ['side', 'plain_side'] },
  { id: 'desserts', label: 'Desserts', emoji: '🍰', categories: ['dessert'] },
];

const OTHER: Cuisine = { id: 'other', label: 'More', emoji: '🍽️' };

/** Every cuisine group, in the order the Swipe tab lists them. */
export const CUISINES: readonly Cuisine[] = [...RULES.map(({ id, label, emoji }) => ({ id, label, emoji })), OTHER];

/** Cuisine ids for one dish (at least one; "other" when nothing matches). */
export function cuisinesOf(name: string, category: string): string[] {
  const n = name.toLowerCase();
  const ids = RULES.filter((r) => r.match?.test(n) || r.categories?.includes(category)).map((r) => r.id);
  return ids.length > 0 ? ids : [OTHER.id];
}

/** Group dishes by cuisine, in `CUISINES` order, skipping empty groups. */
export function groupByCuisine<T extends { name: string; category: string }>(
  dishes: readonly T[],
): { cuisine: Cuisine; dishes: T[] }[] {
  const by = new Map<string, T[]>();
  for (const d of dishes) {
    for (const id of cuisinesOf(d.name, d.category)) by.set(id, [...(by.get(id) ?? []), d]);
  }
  return CUISINES.filter((c) => by.has(c.id)).map((c) => ({
    cuisine: c,
    dishes: by.get(c.id)!.sort((a, b) => a.name.localeCompare(b.name)),
  }));
}
