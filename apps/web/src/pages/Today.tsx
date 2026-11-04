import { useEffect, useMemo, useState } from 'react';
import {
  dedupeByDish,
  groupKey,
  dishesToday,
  isHighlighted,
  passesFilters,
  rankRows,
  recommendHalls,
  repeatsMeal,
  servedKey,
  sortMeals,
  tierOf,
  titleOf,
  type DishToday,
  type Filters,
  type MenuRow,
  type SwipeMap,
} from '@terpseat/shared';
import { DishImage } from '../components/DishImage';
import { todayISO, useCurated, useMenu, useSwipes, type Profile } from '../lib/data';
import { cap, defaultMeal, prettyDate } from '../lib/format';
import { navigate } from '../lib/router';
import { pushSupport, usePushSubscribed } from '../lib/push';

const EMPTY: SwipeMap = new Map();

export function Today({ userId, profile }: { userId?: string; profile?: Profile }) {
  const date = todayISO();
  const menu = useMenu(date);
  const swipes = useSwipes(userId).data ?? EMPTY;
  const curated = useCurated().data ?? false;
  const signedIn = !!userId;
  const dietPrefs = profile?.diet_prefs ?? [];
  const hiddenAllergens = profile?.hidden_allergens ?? [];
  const filters: Filters = useMemo(() => ({ dietPrefs, hiddenAllergens }), [dietPrefs.join(), hiddenAllergens.join()]);

  const rows = menu.data ?? [];
  const dishes = useMemo(() => dishesToday(rows, filters), [rows, filters]);
  const unrated = dishes.filter((d) => !swipes.has(d.dishId)).length;

  const meals = useMemo(() => sortMeals(rows.map((r) => r.meal)), [rows]);
  const [picked, setPicked] = useState<string>();
  const now = useNow();
  const meal = picked && meals.includes(picked) ? picked : defaultMeal(meals, now);
  // Favorites only show what's being served right now, by the Eastern-time clock.
  const currentMeal = defaultMeal(meals, now);
  const favorites = dishes
    .filter((d) => swipes.get(d.dishId) === true)
    .map((d) => ({ ...d, where: d.where.filter((w) => currentMeal && w.meals.includes(currentMeal)) }))
    .filter((d) => d.where.length > 0);
  const mealRows = useMemo(() => rows.filter((r) => r.meal === meal), [rows, meal]);
  // Dinner mostly repeats lunch (or brunch), so hall lists only show what's new.
  const earlierMeal = meal ? repeatsMeal(meal, meals) : undefined;
  const earlier = useMemo(
    () => new Set(rows.filter((r) => r.meal === earlierMeal).map(servedKey)),
    [rows, earlierMeal],
  );
  const halls = useMemo(
    () => recommendHalls(mealRows.filter((r) => isHighlighted(r, curated)), swipes, filters),
    [mealRows, swipes, curated, filters],
  );
  const likedCount = [...swipes.values()].filter(Boolean).length;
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

      {rows.length > 0 && signedIn && likedCount > 0 && <FavoritesToday favorites={favorites} meal={currentMeal} />}

      {signedIn && likedCount > 0 && <DigestNudge />}

      {signedIn && unrated > 0 && (
        <button
          onClick={() => navigate('/swipe')}
          className="mb-6 flex w-full items-center justify-between rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-left"
        >
          <span>
            <span className="block text-sm font-semibold text-gold">
              {unrated} dish{unrated > 1 ? 'es' : ''} today you haven't rated
            </span>
            <span className="block text-xs text-mute">Swipe them so we can find more favorites</span>
          </span>
          <span className="text-gold">→</span>
        </button>
      )}

      <Trending dishes={dishes} />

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

      {meal && <Hero signedIn={signedIn} likedCount={likedCount} meal={meal} best={halls[0]} />}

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
              meal={meal}
              earlierMeal={earlierMeal}
              earlier={earlier}
            />
          );
        })}

      <p className="pb-2 pt-4 text-center text-xs text-mute">
        Photos are representative, not UMD's actual food ·{' '}
        <button className="underline" onClick={() => navigate('/credits')}>
          Photo credits
        </button>
      </p>
    </div>
  );
}

/** Re-render every minute so time-based views roll over (lunch → dinner) on an open page. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Each liked dish being served right now, with every hall/version. */
function FavoritesToday({ favorites, meal }: { favorites: DishToday[]; meal?: string }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xl font-semibold">
        ❤️ Your favorites now{meal && <span className="ml-2 text-sm font-normal text-mute">{cap(meal)}</span>}
      </h2>
      {favorites.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line p-4 text-sm text-mute">
          None of your favorites are being served {meal ? `for ${meal}` : 'right now'}.{' '}
          <button onClick={() => navigate('/swipe')} className="text-terp underline">
            Swipe more dishes
          </button>
        </div>
      ) : (
        <ul className="space-y-2">
          {favorites.map((d) => (
            <li key={d.dishId} className="flex gap-3 rounded-2xl border border-line bg-card p-3">
              <DishImage
                name={d.name}
                category={d.category}
                imageUrl={d.imageUrl}
                width={200}
                className="h-14 w-14 shrink-0 rounded-xl bg-white/5"
                emojiClass="text-3xl"
              />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{d.name}</p>
                <ul className="mt-1 space-y-0.5">
                  {d.where.map((w) => (
                    <li key={`${w.hallId}-${w.version}`} className="text-xs text-white">
                      <span className="font-medium">{w.hall}</span>
                      {w.version !== d.name && <span className="text-mute"> — {w.version}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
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
    <section className="mb-5 rounded-2xl bg-gradient-to-br from-terp to-terp-dark p-5 shadow-lg shadow-terp/20">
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
            {best.favorites.slice(0, 3).join('  ·  ')}
            {best.favorites.length > 3 && `  +${best.favorites.length - 3} more`}
          </p>
        </>
      ) : (
        <>
          <p className="text-sm text-white/80">Best for {meal}</p>
          <p className="mt-1 text-lg font-semibold">None of your favorites this {meal} 😢</p>
        </>
      )}
    </section>
  );
}

/** Top 3 most-liked dishes on today's menu, campus-wide. */
function Trending({ dishes }: { dishes: DishToday[] }) {
  const top = dishes.filter((d) => d.likes > 0).sort((a, b) => b.likes - a.likes).slice(0, 3);
  if (top.length === 0) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-xl font-semibold">🔥 Terps are loving</h2>
      <div className="grid grid-cols-3 gap-2">
        {top.map((d, i) => (
          <div key={d.dishId} className="relative overflow-hidden rounded-2xl border border-line bg-card p-3">
            <span className="absolute right-2 top-2 z-10 rounded-full bg-black/60 px-1.5 text-xs font-bold text-white">#{i + 1}</span>
            <DishImage
              name={d.name}
              category={d.category}
              imageUrl={d.imageUrl}
              width={320}
              className="-mx-3 -mt-3 mb-1 h-20 w-[calc(100%+1.5rem)] max-w-none"
              emojiClass="text-4xl"
            />
            <p className="mt-2 line-clamp-2 break-words text-sm font-semibold leading-tight [hyphens:auto]" lang="en">
              {d.name}
            </p>
            <p className="mt-1 text-xs text-terp">♥ {d.likes}</p>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-mute">
              {[...new Set(d.where.map((w) => w.hall))].join(', ')}
            </p>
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
  meal,
  earlierMeal,
  earlier,
}: {
  name: string;
  rows: MenuRow[];
  swipes: SwipeMap;
  filters: Filters;
  curated: boolean;
  meal: string;
  /** The meal this one mostly repeats (dinner → lunch); only new items get listed. */
  earlierMeal?: string;
  /** servedKey()s of everything served at the earlier meal. */
  earlier: ReadonlySet<string>;
}) {
  const [showFull, setShowFull] = useState(false);
  const eligible = rows.filter((r) => passesFilters(r, filters));
  const isNew = (r: MenuRow) => !earlierMeal || !earlier.has(servedKey(r));
  // A dish is new if any of its versions here wasn't served at the earlier meal.
  const newDishes = new Set(eligible.filter(isNew).map(groupKey));
  const highlighted = rankRows(
    dedupeByDish(eligible.filter((r) => isHighlighted(r, curated) && tierOf(r, swipes) !== 'disliked')),
    swipes,
  );
  const shown = highlighted.filter((r) => newDishes.has(groupKey(r)));
  const carried = highlighted.filter((r) => !newDishes.has(groupKey(r)));
  const highlightedDishes = new Set(highlighted.map(groupKey));
  const rest = [
    ...new Map(
      eligible
        .filter((r) => isNew(r) && !highlightedDishes.has(groupKey(r)))
        .map((r) => [r.food_id, r]),
    ).values(),
  ];

  return (
    <section className="mb-5">
      <h2 className="mb-2 text-xl font-semibold">{name}</h2>
      {shown.length > 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {shown.map((r) => {
            const title = titleOf(r);
            const versions = [
              ...new Set(eligible.filter((e) => e.dish_id && e.dish_id === r.dish_id && isNew(e)).map((e) => e.name)),
            ];
            const liked = tierOf(r, swipes) === 'liked';
            return (
              <li key={r.dish_id ?? r.food_id} className="flex items-center gap-3 px-4 py-3">
                <DishImage
                  name={title}
                  category={r.category}
                  imageUrl={r.image_url}
                  width={200}
                  className="h-11 w-11 shrink-0 rounded-xl bg-white/5"
                />
                <div className="min-w-0 flex-1">
                  <p className={`truncate ${liked ? 'font-semibold' : ''}`}>
                    {liked && '❤️ '}
                    {title}
                  </p>
                  <p className="truncate text-xs text-mute">{versions.filter((v) => v !== title).join(' · ') || r.station}</p>
                </div>
                {r.likes > 0 && <span className="shrink-0 text-xs text-mute">♥ {r.likes}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-mute">
          {carried.length > 0 ? `Nothing new for ${meal}.` : 'Nothing featured here this meal.'}
        </p>
      )}
      {carried.length > 0 && earlierMeal && (
        <p className="mt-2 px-1 text-sm leading-relaxed text-mute">
          <span className="font-medium">Also from {earlierMeal}:</span>{' '}
          {carried.map((r, i) => (
            <span key={groupKey(r)}>
              {i > 0 && ' · '}
              <span className={tierOf(r, swipes) === 'liked' ? 'text-white' : ''}>
                {tierOf(r, swipes) === 'liked' && '❤️ '}
                {titleOf(r)}
              </span>
            </span>
          ))}
        </p>
      )}

      {rest.length > 0 && (
        <button onClick={() => setShowFull((s) => !s)} className="mt-2 text-sm text-mute underline-offset-2 hover:underline">
          {showFull ? 'Hide full menu' : earlierMeal ? `Full menu · ${rest.length} more new` : `Full menu · ${rest.length} more`}
        </button>
      )}
      {showFull && <p className="mt-2 text-sm leading-relaxed text-mute">{rest.map((r) => r.name).join(' · ')}</p>}
    </section>
  );
}

const NUDGE_KEY = 'terpseat-digest-nudge-dismissed';

/** One-time card pointing to the morning heads-up setting in Me. */
function DigestNudge() {
  const [subscribed] = usePushSubscribed();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(NUDGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const support = pushSupport();
  // Only once we know this browser isn't subscribed yet.
  if (dismissed || subscribed !== false || support === 'unsupported' || support === 'denied') return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(NUDGE_KEY, '1');
    } catch {
      /* private mode: the card just comes back next visit */
    }
  };

  return (
    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-line bg-card px-4 py-3">
      <span className="text-2xl" aria-hidden>
        🔔
      </span>
      <button onClick={() => navigate('/me')} className="flex-1 text-left">
        <span className="block text-sm font-semibold">Get a heads-up when your favorites are served</span>
        <span className="block text-xs text-mute">One morning notification, only on days that matter</span>
      </button>
      <button onClick={dismiss} aria-label="Dismiss" className="px-1 text-mute">
        ✕
      </button>
    </div>
  );
}
