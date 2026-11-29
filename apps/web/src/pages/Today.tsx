import { useEffect, useMemo, useState } from 'react';
import {
  currentMeals,
  dedupeByDish,
  groupKey,
  dishesToday,
  isShown,
  passesFilters,
  rankRows,
  recommendHalls,
  sortMeals,
  tierOf,
  titleOf,
  type DishToday,
  type Filters,
  type MenuRow,
  type SwipeMap,
} from '@terpseat/shared';
import { DishImage } from '../components/DishImage';
import {
  todayISO,
  useCheckIn,
  useCheckIns,
  useDishRatings,
  useRateDish,
  useCurated,
  useMenu,
  useSwipes,
  useUndoCheckIn,
  type CheckIn,
  type Profile,
} from '../lib/data';
import { prettyDate } from '../lib/format';
import { TodaySkeleton } from '../components/Skeleton';
import { haptic } from '../lib/haptics';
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

  const hiddenHalls = profile?.hidden_halls ?? [];
  const rows = useMemo(
    () => (menu.data ?? []).filter((r) => !hiddenHalls.includes(r.hall_id)),
    [menu.data, hiddenHalls.join()],
  );
  const dishes = useMemo(() => dishesToday(rows, filters), [rows, filters]);
  const unrated = dishes.filter((d) => !swipes.has(d.dishId)).length;

  // Each hall's own current meal (weekends: brunch at some halls, breakfast/lunch at North).
  const now = useNow();
  const hallMeal = useMemo(() => currentMeals(rows, now), [rows, now]);
  const slotMeals = useMemo(() => sortMeals(hallMeal.values()), [hallMeal]);
  const meal = slotMeals.length ? slotMeals.join(' & ') : undefined;
  const mealRows = useMemo(() => rows.filter((r) => hallMeal.get(r.hall_id) === r.meal), [rows, hallMeal]);
  const halls = useMemo(
    () => recommendHalls(mealRows.filter((r) => isShown(r, curated, swipes)), swipes, filters),
    [mealRows, swipes, curated, filters],
  );
  const likedCount = [...swipes.values()].filter(Boolean).length;
  const hallOrder = [...new Set([...halls.map((h) => h.hallId), ...mealRows.map((r) => r.hall_id)])];
  const checkIns = useCheckIns(userId, date).data ?? [];
  const checkIn = checkIns.find((c) => slotMeals.includes(c.meal));
  // Best hall starts open; the rest are collapsed. Resets when the meal changes.
  const [openHalls, setOpenHalls] = useState<{ meal?: string; ids: Set<string> }>({ ids: new Set() });
  const open = openHalls.meal === meal ? openHalls.ids : new Set(hallOrder.slice(0, 1));
  const toggleHall = (id: string) => {
    const ids = new Set(open);
    if (ids.has(id)) ids.delete(id);
    else ids.add(id);
    setOpenHalls({ meal, ids });
  };

  return (
    <div>
      <header className="mb-4">
        <p className="text-sm text-mute">{prettyDate(date)}</p>
        <h1 className="text-[34px] font-bold tracking-tight">
          MD<span className="text-terp">Chews</span>
        </h1>
      </header>

      {menu.isLoading && <TodaySkeleton />}
      {menu.error && <p className="text-terp">Couldn't load menus: {(menu.error as Error).message}</p>}
      {menu.data && menu.data.length === 0 && (
        <p className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5 text-mute">No menus posted for today yet.</p>
      )}

      {meal && <Hero signedIn={signedIn} likedCount={likedCount} meal={meal} best={halls[0]} />}

      <Trending dishes={dishes} />

      {meal &&
        hallOrder.map((hallId) => {
          const hallRows = mealRows.filter((r) => r.hall_id === hallId);
          return (
            <HallSection
              key={hallId}
              hallId={hallId}
              name={hallRows[0]?.hall ?? ''}
              rows={hallRows}
              swipes={swipes}
              filters={filters}
              curated={curated}
              meal={hallMeal.get(hallId)!}
              open={open.has(hallId)}
              onToggle={() => toggleHall(hallId)}
              userId={userId}
              date={date}
              checkIn={checkIn}
            />
          );
        })}

      {signedIn && unrated > 0 && (
        <button
          onClick={() => navigate('/swipe')}
          className="mb-4 mt-2 flex w-full items-center justify-between rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-left"
        >
          <span>
            <span className="block text-sm font-semibold text-gold">
              {unrated} dish{unrated > 1 ? 'es' : ''} today you haven't rated
            </span>
          </span>
          <span className="text-gold">→</span>
        </button>
      )}

      {signedIn && likedCount > 0 && <DigestNudge />}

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
      <h2 className="mb-2 text-xl font-semibold">🔥 Students are loving</h2>
      <div className="grid grid-cols-3 gap-2">
        {top.map((d, i) => (
          <div key={d.dishId} className="relative overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06] p-3">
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
  hallId,
  name,
  rows,
  swipes,
  filters,
  curated,
  meal,
  open,
  onToggle,
  userId,
  date,
  checkIn,
}: {
  hallId: string;
  name: string;
  rows: MenuRow[];
  swipes: SwipeMap;
  filters: Filters;
  curated: boolean;
  meal: string;
  open: boolean;
  onToggle: () => void;
  userId?: string;
  date: string;
  /** The user's check-in for this meal today, at any hall. */
  checkIn?: CheckIn;
}) {
  const [showFull, setShowFull] = useState(false);
  const eligible = rows.filter((r) => passesFilters(r, filters));
  const highlighted = rankRows(
    dedupeByDish(eligible.filter((r) => isShown(r, curated, swipes) && tierOf(r, swipes) !== 'disliked')),
    swipes,
  );
  // The section lists your liked dishes served here this meal; everything else is under "Full menu".
  const liked = highlighted.filter((r) => tierOf(r, swipes) === 'liked');
  const likedDishes = new Set(liked.map(groupKey));
  const rest = [
    ...new Set(eligible.filter((r) => !likedDishes.has(groupKey(r))).map((r) => (r.dish_id ? titleOf(r) : r.name))),
  ];
  const faves = liked.length;
  const ateHere = checkIn?.hall_id === hallId;
  const ratings = useDishRatings(date).data;

  return (
    <section className="mb-3 overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 px-4 py-3 text-left">
        <svg
          viewBox="0 0 24 24"
          className={`h-4 w-4 shrink-0 text-mute transition-transform ${open ? 'rotate-90' : ''}`}
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M9 6l6 6-6 6" />
        </svg>
        <span className="flex-1 truncate text-lg font-semibold">{name}</span>
        {ateHere && <span className="shrink-0 text-xs font-medium text-gold">✓ Ate here</span>}
        <span className={`shrink-0 text-xs ${faves > 0 ? 'text-white' : 'text-mute'}`}>
          {faves > 0 ? `${faves} fave${faves > 1 ? 's' : ''}` : 'no faves'}
        </span>
      </button>

      {open && (
        <div className="border-t border-line px-4 pb-4 pt-1">
          {liked.length > 0 ? (
            <ul className="divide-y divide-line">
              {liked.map((r) => {
                const title = titleOf(r);
                const versions = [
                  ...new Set(eligible.filter((e) => e.dish_id && e.dish_id === r.dish_id).map((e) => e.name)),
                ];
                return (
                  <li key={r.dish_id ?? r.food_id} className="flex items-center gap-3 py-3">
                    <DishImage
                      name={title}
                      category={r.category}
                      imageUrl={r.image_url}
                      width={200}
                      className="h-11 w-11 shrink-0 rounded-xl bg-white/5"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{title}</p>
                      <p className="truncate text-xs text-mute">
                        {versions.filter((v) => v !== title).join(' · ') || r.station}
                      </p>
                    </div>
                    <CrowdRating rating={ratings?.get(`${hallId}|${meal}|${r.dish_id}`)} />
                    {r.likes > 0 && <span className="shrink-0 text-xs text-mute">♥ {r.likes}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-3 text-sm text-mute">
              {userId ? (
                `None of your faves here for ${meal}.`
              ) : (
                <>
                  <button onClick={() => navigate('/swipe')} className="text-terp underline">
                    Swipe dishes
                  </button>{' '}
                  to see your faves here.
                </>
              )}
            </p>
          )}

          {rest.length > 0 && (
            <button onClick={() => setShowFull((s) => !s)} className="mt-2 text-sm text-mute underline-offset-2 hover:underline">
              {showFull ? 'Hide full menu' : `Full menu · ${rest.length} ${liked.length > 0 ? 'more' : 'items'}`}
            </button>
          )}
          {showFull && <p className="mt-2 text-sm leading-relaxed text-mute">{rest.join(' · ')}</p>}

          {userId && (
            <CheckInPanel
              userId={userId}
              hallId={hallId}
              hall={name}
              meal={meal}
              date={date}
              dishes={highlighted.filter((r) => r.dish_id)}
              checkIn={checkIn}
            />
          )}
        </div>
      )}
    </section>
  );
}

/** Today's thumbs from everyone who ate this dish here for this meal. */
function CrowdRating({ rating }: { rating?: { ups: number; downs: number } }) {
  if (!rating || rating.ups + rating.downs === 0) return null;
  return (
    <span className="shrink-0 text-xs text-mute" title="Ratings from people who ate here today">
      {[rating.ups > 0 && `👍 ${rating.ups}`, rating.downs > 0 && `👎 ${rating.downs}`].filter(Boolean).join(' ')}
    </span>
  );
}

/** "I ate here": one check-in per meal, with the featured dishes the user had. Feeds Stats and XP. */
function CheckInPanel({
  userId,
  hallId,
  hall,
  meal,
  date,
  dishes,
  checkIn,
}: {
  userId: string;
  hallId: string;
  hall: string;
  meal: string;
  date: string;
  dishes: MenuRow[];
  checkIn?: CheckIn;
}) {
  const save = useCheckIn(userId);
  const undo = useUndoCheckIn(userId);
  const rate = useRateDish(userId, date);
  const ateHere = checkIn?.hall_id === hallId;
  const [editing, setEditing] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const start = () => {
    setPicked(new Set(ateHere ? checkIn.dish_ids : []));
    setEditing(true);
  };
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const submit = () => {
    haptic('success');
    save.mutate({ hallId, meal, dishIds: [...picked] }, { onSuccess: () => setEditing(false) });
  };

  if (!editing) {
    return ateHere ? (
      <div className="mt-4 rounded-xl bg-gold/10 px-3 py-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="flex-1 text-gold">
            ✓ You ate here for {meal}
            {checkIn.dish_ids.length > 0 && ` · ${checkIn.dish_ids.length} dish${checkIn.dish_ids.length > 1 ? 'es' : ''}`}
          </span>
          <button onClick={start} className="text-mute underline-offset-2 hover:underline">
            Edit
          </button>
          <button
            onClick={() => undo.mutate({ date, meal })}
            disabled={undo.isPending}
            className="text-mute underline-offset-2 hover:underline"
          >
            Undo
          </button>
        </div>
        {checkIn.dish_ids.length > 0 && (
          <ul className="mt-2 space-y-1 border-t border-gold/20 pt-2">
            {dishes
              .filter((r) => checkIn.dish_ids.includes(r.dish_id!))
              .map((r) => {
                const mine = checkIn.dish_ratings?.find((x) => x.dish_id === r.dish_id)?.liked;
                const tap = (liked: boolean) =>
                  rate.mutate({ meal, dishId: r.dish_id!, liked: mine === liked ? null : liked });
                return (
                  <li key={r.dish_id} className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate">How was the {titleOf(r)}?</span>
                    {([true, false] as const).map((liked) => (
                      <button
                        key={String(liked)}
                        onClick={() => tap(liked)}
                        aria-label={liked ? 'Good' : 'Not good'}
                        aria-pressed={mine === liked}
                        className={`rounded-full border px-2.5 py-0.5 ${
                          mine === liked ? 'border-gold bg-gold/20' : 'border-line opacity-60'
                        }`}
                      >
                        {liked ? '👍' : '👎'}
                      </button>
                    ))}
                  </li>
                );
              })}
          </ul>
        )}
        {rate.error && <p className="mt-1 text-terp">{(rate.error as Error).message}</p>}
      </div>
    ) : (
      <button
        onClick={start}
        className="mt-4 w-full rounded-xl border border-line py-2 text-sm font-medium text-white hover:border-terp"
      >
        🍽️ I ate here{checkIn ? ' instead' : ''}
      </button>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-line p-3">
      <p className="text-sm font-semibold">
        What did you have at {hall}? <span className="font-normal text-mute">(optional)</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {dishes.map((r) => (
          <button
            key={r.dish_id}
            onClick={() => toggle(r.dish_id!)}
            className={`rounded-full border px-3 py-1 text-sm ${
              picked.has(r.dish_id!) ? 'border-terp bg-terp/15 text-white' : 'border-line text-mute'
            }`}
          >
            {titleOf(r)}
          </button>
        ))}
      </div>
      {save.error && <p className="mt-2 text-sm text-terp">{(save.error as Error).message}</p>}
      <div className="mt-3 flex gap-2">
        <button
          onClick={submit}
          disabled={save.isPending}
          className="flex-1 rounded-lg bg-terp py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {save.isPending ? 'Saving…' : 'Check in'}
        </button>
        <button onClick={() => setEditing(false)} className="rounded-lg border border-line px-4 py-2 text-sm text-mute">
          Cancel
        </button>
      </div>
    </div>
  );
}

const NUDGE_KEY = 'terpseat-digest-nudge-dismissed';

/** One-time card pointing to the morning heads-up setting in Settings. */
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
    <div className="mb-6 flex items-center gap-3 rounded-2xl bg-card ring-1 ring-white/[0.06] px-4 py-3">
      <span className="text-2xl" aria-hidden>
        🔔
      </span>
      <button onClick={() => navigate('/me')} className="flex-1 text-left">
        <span className="block text-sm font-semibold">Get a heads-up when your favorites are served</span>
      </button>
      <button onClick={dismiss} aria-label="Dismiss" className="px-1 text-mute">
        ✕
      </button>
    </div>
  );
}
