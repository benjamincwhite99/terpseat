import { useMemo, useState } from 'react';
import {
  isHighlighted,
  passesFilters,
  rankRows,
  recommendHalls,
  sortMeals,
  tierOf,
  type Filters,
  type MenuRow,
  type SwipeMap,
} from '@terpseat/shared';
import { todayISO, useCurated, useMenu, useSwipes, type Profile } from '../lib/data';
import { cap, defaultMeal, prettyDate } from '../lib/format';
import { navigate } from '../lib/router';

const EMPTY: SwipeMap = new Map();
const TOP_N = 8;

export function Today({ userId, profile }: { userId?: string; profile?: Profile }) {
  const date = todayISO();
  const menu = useMenu(date);
  const swipes = useSwipes(userId).data ?? EMPTY;
  const curated = useCurated().data ?? false;
  const filters: Filters = {
    dietPrefs: profile?.diet_prefs ?? [],
    hiddenAllergens: profile?.hidden_allergens ?? [],
  };

  const rows = menu.data ?? [];
  const meals = useMemo(() => sortMeals(rows.map((r) => r.meal)), [rows]);
  const [picked, setPicked] = useState<string>();
  const meal = picked && meals.includes(picked) ? picked : defaultMeal(meals);

  const mealRows = useMemo(() => rows.filter((r) => r.meal === meal), [rows, meal]);
  const halls = useMemo(
    () => recommendHalls(mealRows.filter((r) => isHighlighted(r, swipes, curated)), swipes, filters),
    [mealRows, swipes, curated, filters.dietPrefs, filters.hiddenAllergens],
  );
  const likedCount = [...swipes.values()].filter(Boolean).length;
  const best = halls[0];

  // Halls in recommended order, then any hall the recommender skipped (e.g. all filtered).
  const hallOrder = [...new Set([...halls.map((h) => h.hallId), ...mealRows.map((r) => r.hall_id)])];

  return (
    <div>
      <header className="mb-4">
        <p className="text-sm text-mute">{prettyDate(date)}</p>
        <h1 className="text-3xl font-bold tracking-tight">
          Terps<span className="text-terp">Eat</span>
        </h1>
      </header>

      {menu.isLoading && <p className="text-mute">Loading today's menus…</p>}
      {menu.error && <p className="text-terp">Couldn't load menus: {(menu.error as Error).message}</p>}
      {menu.data && rows.length === 0 && (
        <p className="rounded-2xl border border-line bg-card p-5 text-mute">No menus posted for today yet.</p>
      )}

      {meals.length > 0 && (
        <div className="sticky top-0 z-10 -mx-4 mb-4 bg-ink/95 px-4 py-2 backdrop-blur">
          <div className="flex gap-2 rounded-xl bg-card p-1">
            {meals.map((m) => (
              <button
                key={m}
                onClick={() => setPicked(m)}
                className={`flex-1 rounded-lg py-2 text-sm font-medium ${m === meal ? 'bg-terp text-white' : 'text-mute'}`}
              >
                {cap(m)}
              </button>
            ))}
          </div>
        </div>
      )}

      {meal && (
        <section className="mb-6 rounded-2xl bg-gradient-to-br from-terp to-terp-dark p-5 shadow-lg shadow-terp/20">
          {!userId ? (
            <>
              <p className="text-sm text-white/80">Find your favorites</p>
              <p className="mt-1 text-lg font-semibold">Swipe on dishes and we'll tell you which hall to hit.</p>
              <button onClick={() => navigate('/swipe')} className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-terp">
                Start swiping
              </button>
            </>
          ) : likedCount === 0 ? (
            <>
              <p className="text-lg font-semibold">Tell us what you love</p>
              <button onClick={() => navigate('/swipe')} className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-terp">
                Swipe favorites
              </button>
            </>
          ) : best && best.favorites.length > 0 ? (
            <>
              <p className="text-sm text-white/80">Best for {meal}</p>
              <p className="mt-1 text-2xl font-bold">{best.hall}</p>
              <p className="mt-2 text-sm text-white/90">
                {best.favorites.slice(0, 3).join(' · ')}
                {best.favorites.length > 3 && ` +${best.favorites.length - 3} more`}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-white/80">Best for {meal}</p>
              <p className="mt-1 text-lg font-semibold">None of your favorites today 😢</p>
              <p className="mt-1 text-sm text-white/80">Ranked below by what other Terps like.</p>
            </>
          )}
        </section>
      )}

      {hallOrder.map((hallId) => {
        const hallRows = mealRows.filter((r) => r.hall_id === hallId);
        const name = hallRows[0]?.hall ?? '';
        const pick = halls.find((h) => h.hallId === hallId);
        return (
          <HallSection
            key={hallId}
            name={name}
            rows={hallRows}
            swipes={swipes}
            filters={filters}
            curated={curated}
            favorites={pick?.favorites.length ?? 0}
          />
        );
      })}
    </div>
  );
}

function HallSection({
  name,
  rows,
  swipes,
  filters,
  curated,
  favorites,
}: {
  name: string;
  rows: MenuRow[];
  swipes: SwipeMap;
  filters: Filters;
  curated: boolean;
  favorites: number;
}) {
  const [showMore, setShowMore] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const unique = dedupe(rows.filter((r) => passesFilters(r, filters)));
  const front = (r: MenuRow) => isHighlighted(r, swipes, curated) && tierOf(r.food_id, swipes) !== 'disliked';
  const ranked = rankRows(unique.filter(front), swipes);
  // Always show every favorite; otherwise cap the list so three halls fit on a phone.
  const likedN = ranked.filter((r) => tierOf(r.food_id, swipes) === 'liked').length;
  const limit = Math.max(TOP_N, likedN);
  const main = showAll ? ranked : ranked.slice(0, limit);
  const extra = unique.filter((r) => !front(r));
  const hiddenByFilters = dedupe(rows).length - unique.length;

  return (
    <section className="mb-6">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-xl font-semibold">{name}</h2>
        {favorites > 0 && (
          <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold">
            {favorites} favorite{favorites > 1 ? 's' : ''}
          </span>
        )}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
        {main.map((r) => (
          <FoodRow key={r.food_id} row={r} tier={tierOf(r.food_id, swipes)} />
        ))}
        {main.length === 0 && (
          <li className="p-4 text-sm text-mute">
            {curated ? 'No highlights here this meal.' : 'Nothing matching your filters.'}
          </li>
        )}
        {ranked.length > limit && (
          <li>
            <button onClick={() => setShowAll((s) => !s)} className="w-full px-4 py-3 text-left text-sm font-medium text-terp">
              {showAll ? 'Show less' : `Show all ${ranked.length} dishes`}
            </button>
          </li>
        )}
      </ul>
      {(extra.length > 0 || hiddenByFilters > 0) && (
        <button onClick={() => setShowMore((s) => !s)} className="mt-2 text-sm text-mute underline-offset-2 hover:underline">
          {showMore ? 'Hide full menu' : `Full menu · ${extra.length} more`}
          {hiddenByFilters > 0 && ` · ${hiddenByFilters} hidden by your filters`}
        </button>
      )}
      {showMore && (
        <p className="mt-2 text-sm leading-relaxed text-mute">{extra.map((r) => r.name).join(' · ')}</p>
      )}
    </section>
  );
}

function FoodRow({ row, tier }: { row: MenuRow; tier: 'liked' | 'new' | 'disliked' }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="w-5 text-center">{tier === 'liked' ? '❤️' : ''}</span>
      <div className="min-w-0 flex-1">
        <p className={`truncate ${tier === 'liked' ? 'font-semibold' : ''}`}>{row.name}</p>
        <p className="truncate text-xs text-mute">
          {row.station}
          {row.diet_tags.length > 0 && ` · ${row.diet_tags.join(', ')}`}
        </p>
      </div>
      {row.likes > 0 && (
        <span className="shrink-0 text-xs text-mute" title="Terps who like this">
          {row.likes} ♥
        </span>
      )}
    </li>
  );
}

function dedupe(rows: MenuRow[]): MenuRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.food_id) ? false : (seen.add(r.food_id), true)));
}
