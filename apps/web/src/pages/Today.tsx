import { useMemo, useState } from 'react';
import {
  dishEmoji,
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
import { DishImage } from '../components/DishImage';

const EMPTY: SwipeMap = new Map();
const PREVIEW_N = 6;

export function Today({ userId, profile }: { userId?: string; profile?: Profile }) {
  const date = todayISO();
  const menu = useMenu(date);
  const swipes = useSwipes(userId).data ?? EMPTY;
  const curated = useCurated().data ?? false;
  const filters: Filters = {
    dietPrefs: profile?.diet_prefs ?? [],
    hiddenAllergens: profile?.hidden_allergens ?? [],
  };
  const signedIn = !!userId;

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

  // Dishes on today's front page the user hasn't rated yet (any meal).
  const unrated = useMemo(() => {
    const ids = new Set<string>();
    for (const r of rows) {
      if (isHighlighted(r, EMPTY, curated) && r.is_swipeable && !swipes.has(r.food_id) && passesFilters(r, filters)) ids.add(r.food_id);
    }
    return ids.size;
  }, [rows, swipes, curated, filters.dietPrefs, filters.hiddenAllergens]);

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

      {meal && <Hero signedIn={signedIn} likedCount={likedCount} meal={meal} best={best} />}

      {signedIn && unrated > 0 && (
        <button
          onClick={() => navigate('/swipe')}
          className="mb-6 flex w-full items-center justify-between rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-left"
        >
          <span>
            <span className="block text-sm font-semibold text-gold">
              {unrated} dish{unrated > 1 ? 'es' : ''} today you haven't rated
            </span>
            <span className="block text-xs text-mute">Swipe them so tomorrow's picks are better</span>
          </span>
          <span className="text-gold">→</span>
        </button>
      )}

      <Trending rows={rows} curated={curated} />

      {meal &&
        hallOrder.map((hallId) => {
          const hallRows = mealRows.filter((r) => r.hall_id === hallId);
          return (
            <HallSection
              key={hallId}
              name={hallRows[0]?.hall ?? ''}
              rows={hallRows}
              swipes={swipes}
              filters={filters}
              curated={curated}
              signedIn={signedIn}
            />
          );
        })}
    </div>
  );
}

function Hero({
  signedIn,
  likedCount,
  meal,
  best,
}: {
  signedIn: boolean;
  likedCount: number;
  meal: string;
  best?: { hall: string; favorites: string[] };
}) {
  return (
    <section className="mb-4 rounded-2xl bg-gradient-to-br from-terp to-terp-dark p-5 shadow-lg shadow-terp/20">
      {!signedIn ? (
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
          <p className="mt-1 text-sm text-white/80">Swipe a few dishes and this card will pick your hall.</p>
          <button onClick={() => navigate('/swipe')} className="mt-3 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-terp">
            Swipe favorites
          </button>
        </>
      ) : best && best.favorites.length > 0 ? (
        <>
          <p className="text-sm text-white/80">Best for {meal}</p>
          <p className="mt-1 text-2xl font-bold">{best.hall}</p>
          <p className="mt-2 text-sm text-white/90">
            {best.favorites.slice(0, 3).map((f) => `${dishEmoji(f)} ${f}`).join('  ·  ')}
            {best.favorites.length > 3 && `  +${best.favorites.length - 3} more`}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-white/80">Best for {meal}</p>
          <p className="mt-1 text-lg font-semibold">None of your favorites this {meal} 😢</p>
          <p className="mt-1 text-sm text-white/80">Check what other Terps are loving below.</p>
        </>
      )}
    </section>
  );
}

/** Top 3 most-liked dishes on today's menu, campus-wide. */
function Trending({ rows, curated }: { rows: MenuRow[]; curated: boolean }) {
  const top = useMemo(() => {
    const byFood = new Map<string, { row: MenuRow; where: Set<string> }>();
    for (const r of rows) {
      if (!r.is_swipeable || r.likes === 0 || !isHighlighted(r, EMPTY, curated)) continue;
      const e = byFood.get(r.food_id) ?? { row: r, where: new Set<string>() };
      e.where.add(`${r.hall} ${r.meal}`);
      byFood.set(r.food_id, e);
    }
    return [...byFood.values()].sort((a, b) => b.row.likes - a.row.likes).slice(0, 3);
  }, [rows, curated]);

  if (top.length === 0) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xl font-semibold">🔥 Terps are loving</h2>
      <div className="grid grid-cols-3 gap-2">
        {top.map(({ row, where }, i) => (
          <div key={row.food_id} className="relative overflow-hidden rounded-2xl border border-line bg-card p-3">
            <span className="absolute right-2 top-2 z-10 rounded-full bg-black/60 px-1.5 text-xs font-bold text-white">#{i + 1}</span>
            <DishImage
              name={row.name}
              category={row.category}
              imageUrl={row.image_url}
              width={320}
              className="-mx-3 -mt-3 mb-1 h-20 w-[calc(100%+1.5rem)] max-w-none"
              emojiClass="text-4xl"
            />
            <p className="mt-2 line-clamp-2 break-words text-sm font-semibold leading-tight [hyphens:auto]" lang="en">{row.name}</p>
            <p className="mt-1 text-xs text-terp">♥ {row.likes}</p>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-mute">{[...where].join(', ')}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function HallSection({
  name,
  rows,
  swipes,
  filters,
  curated,
  signedIn,
}: {
  name: string;
  rows: MenuRow[];
  swipes: SwipeMap;
  filters: Filters;
  curated: boolean;
  signedIn: boolean;
}) {
  const [showFull, setShowFull] = useState(false);
  const unique = dedupe(rows.filter((r) => passesFilters(r, filters)));

  // Signed in: only the dishes you've liked. Signed out: a preview of highlights.
  const shown = signedIn
    ? rankRows(unique.filter((r) => tierOf(r.food_id, swipes) === 'liked'), swipes)
    : rankRows(unique.filter((r) => isHighlighted(r, EMPTY, curated)), swipes).slice(0, PREVIEW_N);
  const shownIds = new Set(shown.map((r) => r.food_id));
  const rest = rankRows(unique.filter((r) => !shownIds.has(r.food_id)), swipes);

  return (
    <section className="mb-5">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-xl font-semibold">{name}</h2>
        {signedIn && shown.length > 0 && (
          <span className="rounded-full bg-gold/15 px-2 py-0.5 text-xs font-medium text-gold">
            {shown.length} favorite{shown.length > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {shown.length > 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {shown.map((r) => (
            <FoodRow key={r.food_id} row={r} />
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-mute">
          {signedIn ? 'None of your favorites here this meal.' : 'Nothing featured here this meal.'}
        </p>
      )}

      {rest.length > 0 && (
        <button onClick={() => setShowFull((s) => !s)} className="mt-2 text-sm text-mute underline-offset-2 hover:underline">
          {showFull ? 'Hide full menu' : `Full menu · ${rest.length} more`}
        </button>
      )}
      {showFull && (
        <ul className="mt-2 space-y-1 text-sm text-mute">
          {rest.map((r) => (
            <li key={r.food_id} className="flex gap-2">
              <span className="w-5 text-center">{tierOf(r.food_id, swipes) === 'disliked' ? '✕' : dishEmoji(r.name, r.category)}</span>
              <span className={tierOf(r.food_id, swipes) === 'disliked' ? 'line-through opacity-60' : ''}>{r.name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FoodRow({ row }: { row: MenuRow }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <DishImage
        name={row.name}
        category={row.category}
        imageUrl={row.image_url}
        width={200}
        className="h-11 w-11 shrink-0 rounded-xl bg-white/5"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{row.name}</p>
        <p className="truncate text-xs text-mute">
          {row.station}
          {row.diet_tags.length > 0 && ` · ${row.diet_tags.join(', ')}`}
        </p>
      </div>
      {row.likes > 0 && <span className="shrink-0 text-xs text-mute">♥ {row.likes}</span>}
    </li>
  );
}

function dedupe(rows: MenuRow[]): MenuRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => (seen.has(r.food_id) ? false : (seen.add(r.food_id), true)));
}
