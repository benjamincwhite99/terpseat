/**
 * Pick an emoji for a dish from its name. Order matters: the first rule whose
 * pattern matches wins, so specific dishes come before generic ingredients
 * ("Buffalo Chicken Pizza" is 🍕, not 🍗).
 */
const RULES: [RegExp, string][] = [
  [/\bpizza\b|flatbread/i, '🍕'],
  [/burger|slider/i, '🍔'],
  [/hot dog|wiener|coney|bratwurst/i, '🌭'],
  [/\btacos?\b|al pastor/i, '🌮'],
  [/burrito|enchilada|quesadilla|chimichanga|fajita|crunch wrap/i, '🌯'],
  [/falafel|gyro|shawarma|souvlaki|kebab|pita/i, '🥙'],
  [/sandwich|panini|\bsub\b|\bmelt\b|\bwrap\b|cheesesteak|cheese steak|philly|sloppy joe|banh mi|reuben|rueben|grilled cheese|bagel|\begg (and |& )?cheese\b/i, '🥪'],
  [/mac(aroni)? (and|&) cheese|\bmac\b/i, '🧀'],
  [/pancake|french toast|waffle/i, '🥞'],
  [/fries|potato chip|kettle chip|onion rings/i, '🍟'],
  [/cookie/i, '🍪'],
  [/brownie|cake|cheesecake|cupcake/i, '🍰'],
  [/ice cream|soft serve|sorbet|gelato|sundae/i, '🍦'],
  [/pudding|kheer|halwa|flan/i, '🍮'],
  [/\bpie\b|cobbler|crisp\b/i, '🥧'],
  [/donut|doughnut/i, '🍩'],
  [/smoothie|lassi|shake|lemonade/i, '🥤'],
  [/dumpling|pot ?sticker|samosa|egg roll|spring roll|pakora/i, '🥟'],
  [/noodle|lo mein|pad thai|ramen|pho\b|japchae|chow fun|udon|soba|drunken/i, '🍜'],
  [/spaghetti|penne|pasta|alfredo|tortel+ini|ravioli|gnocchi|\bshells\b|bolognese|carbonara|lasagna|rigatoni|ziti|linguin|fettuc|cavatappi|orzo|manicotti/i, '🍝'],
  [/sushi|poke/i, '🍣'],
  [/soup|chowder|bisque|stew|\bchili( con| with beans|$)|gumbo|congee|tagine/i, '🍲'],
  [/curry|masala|korma|tikka|vindaloo|makhani|dal\b|chana/i, '🍛'],
  [/fried rice|jollof|biryani|paella|\brice\b|risotto/i, '🍚'],
  [/salad|caesar/i, '🥗'],
  [/shrimp|prawn|crab|clam|lobster|scallop/i, '🍤'],
  [/salmon|fish|cod\b|tilapia|catfish|swai|sole\b|pollock|pollack|mahi|barramundi|tuna|perch/i, '🐟'],
  [/wings?\b|drumstick|chicken legs?|fried chicken/i, '🍗'],
  [/bacon/i, '🥓'],
  [/steak|beef|brisket|barbacoa|pot roast|meatloaf/i, '🥩'],
  [/chicken|turkey|tenders|nugget/i, '🍗'],
  [/pork|ribs|ham\b|sausage|chorizo|carnitas/i, '🍖'],
  [/\beggs?\b|omelet|frittata|fritatta|quiche|scramble/i, '🍳'],
  [/muffin|croissant|scone|biscuit|danish|cinnamon bun/i, '🥐'],
  [/cornbread|naan|\bbread\b|toast|roll\b/i, '🍞'],
  [/sweet potato|yam|plantain|yucca/i, '🍠'],
  [/potato|hash ?brown|tots|mashed/i, '🥔'],
  [/corn\b|elote|esquites/i, '🌽'],
  [/tofu/i, '🥢'],
  [/squash|pumpkin/i, '🎃'],
  [/eggplant/i, '🍆'],
  [/broccoli|brussel|green bean|kale|spinach|cabbage|veg/i, '🥦'],
  [/mushroom/i, '🍄'],
  [/cheese/i, '🧀'],
];

const BY_CATEGORY: Record<string, string> = {
  entree: '🍽️',
  side: '🥔',
  plain_side: '🥦',
  dessert: '🍨',
  drink: '🥤',
  topping: '🧂',
};

export function dishEmoji(name: string, category?: string): string {
  for (const [re, emoji] of RULES) if (re.test(name)) return emoji;
  return BY_CATEGORY[category ?? ''] ?? '🍽️';
}
