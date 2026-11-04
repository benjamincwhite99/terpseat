/** Meal periods as they appear on menu tabs, lower-cased. Weekends use brunch + dinner. */
export type Meal = 'breakfast' | 'brunch' | 'lunch' | 'dinner' | (string & {});

/** One menu line as scraped from a source page. */
export interface ScrapedItem {
  meal: Meal;
  station: string;
  name: string;
  /** Source recipe id (UMD: the part of RecNumAndPort before '*'). */
  recNum: string | null;
  allergens: string[];
  dietTags: string[];
}

export interface HallSource {
  /** Id the source site uses for this hall (UMD: locationNum). */
  sourceId: string;
  name: string;
  shortName: string;
}

/** One adapter per school, so adding a second campus means writing one of these. */
export interface MenuSourceAdapter {
  schoolSlug: string;
  timezone: string;
  halls: HallSource[];
  /** `date` is an ISO calendar date (YYYY-MM-DD) in the school's timezone. */
  buildUrl(hallSourceId: string, date: string): string;
  parse(html: string): ScrapedItem[];
}

/** Row shape sent to the `ingest_menu` Postgres RPC. */
export interface IngestItem {
  key: string;
  name: string;
  rec_num: string | null;
  meal: string;
  station: string;
  category: import('./classify').FoodCategory;
  allergens: string[];
  diet_tags: string[];
}
