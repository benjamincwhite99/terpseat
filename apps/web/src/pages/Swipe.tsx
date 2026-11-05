import { useEffect, useMemo, useState } from 'react';
import { dishesToday, mealsLabel, orderDeck } from '@terpseat/shared';
import { SignInCard } from '../components/SignInCard';
import { SwipeDeck } from '../components/SwipeDeck';
import { SearchSheet } from '../components/SearchSheet';
import {
  todayISO,
  useMenu,
  useSwipe,
  useSwipeDeck,
  useSwipes,
  useUnswipe,
  useUpdateProfile,
  type DeckFood,
  type Profile,
} from '../lib/data';
import { SwipeSkeleton } from '../components/Skeleton';

export function Swipe({ userId, profile }: { userId?: string; profile?: Profile }) {
  if (!userId) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-[34px] font-bold tracking-tight">Swipe your favorites</h1>
        <SignInCard
          title="Sign in to start swiping"
          body="We save your likes so we can tell you every morning which hall has your favorites."
        />
      </div>
    );
  }
  if (!profile) return null;
  return <SignedInSwipe userId={userId} profile={profile} />;
}

interface Undo {
  dishId: string;
  /** The swipe before this one (undefined = it hadn't been rated). */
  prev: boolean | undefined;
  liked: boolean;
}

function SignedInSwipe({ userId, profile }: { userId: string; profile: Profile }) {
  const swipes = useSwipes(userId).data;
  const deck = useSwipeDeck(userId);
  const swipe = useSwipe(userId);
  const unswipe = useUnswipe(userId);
  const updateProfile = useUpdateProfile(userId);
  const menu = useMenu(todayISO());
  const [searching, setSearching] = useState(false);

  // Where each dish is served today, skipping halls the user hid.
  const today = useMemo(() => {
    const rows = (menu.data ?? []).filter((r) => !profile.hidden_halls.includes(r.hall_id));
    const filters = { dietPrefs: profile.diet_prefs, hiddenAllergens: profile.hidden_allergens };
    return new Map(
      dishesToday(rows, filters).map((d) => [
        d.dishId,
        {
          likes: d.likes,
          where: [...new Set(d.where.map((w) => `${w.hall} ${mealsLabel(w.meals).toLowerCase()}`))].join(', '),
        },
      ]),
    );
  }, [menu.data, profile.diet_prefs, profile.hidden_allergens, profile.hidden_halls]);

  const byId = useMemo(() => new Map((deck.data ?? []).map((d) => [d.dish_id, d])), [deck.data]);

  // The deck is a loop: a swiped card goes to the back. Built once per visit, so
  // cards don't jump around mid-swipe as the swipes map updates.
  const [queue, setQueue] = useState<string[]>();
  const [round, setRound] = useState(0);
  const [history, setHistory] = useState<Undo[]>([]);
  const [enterFrom, setEnterFrom] = useState<-1 | 1>();
  const ready = deck.isSuccess && !!swipes && !menu.isLoading;
  useEffect(() => {
    if (!ready || queue) return;
    const items = deck.data.map((d) => ({ dishId: d.dish_id, daysServed: d.days_served ?? 0, swipedAt: d.swiped_at }));
    setQueue(orderDeck(items, swipes, new Map([...today].map(([id, t]) => [id, t.likes]))));
  }, [ready]);
  // Diet or allergy changes reload the deck with different dishes.
  useEffect(() => {
    if (queue && deck.data) setQueue(queue.filter((id) => byId.has(id)));
  }, [byId]);

  const unrated = (deck.data ?? []).filter((d) => !swipes?.has(d.dish_id)).length;
  const total = deck.data?.length ?? 0;
  const onboarding = !profile.onboarded_at;

  // Ten ratings (or all of them) marks the user onboarded.
  useEffect(() => {
    if (onboarding && ready && total > 0 && (unrated === 0 || total - unrated >= 10) && !updateProfile.isPending) {
      updateProfile.mutate({ onboarded_at: new Date().toISOString() });
    }
  }, [onboarding, ready, total, unrated]);

  const cards: DeckFood[] = (queue ?? []).slice(0, 2).flatMap((id) => {
    const d = byId.get(id);
    if (!d) return [];
    return [{ ...d, where: today.get(id)?.where, previous: swipes?.get(id) }];
  });

  const onSwipe = (card: DeckFood, liked: boolean) => {
    const prev = swipes?.get(card.dish_id);
    if (prev !== liked) swipe.mutate({ dishId: card.dish_id, liked });
    setHistory((h) => [...h.slice(-29), { dishId: card.dish_id, prev, liked }]);
    setQueue((q) => (q ? [...q.filter((id) => id !== card.dish_id), card.dish_id] : q));
    setEnterFrom(undefined);
    setRound((r) => r + 1);
  };

  const onUndo = () => {
    const last = history.at(-1);
    if (!last) return;
    if (last.prev === undefined) unswipe.mutate(last.dishId);
    else if (last.prev !== last.liked) swipe.mutate({ dishId: last.dishId, liked: last.prev });
    setHistory((h) => h.slice(0, -1));
    setQueue((q) => (q ? [last.dishId, ...q.filter((id) => id !== last.dishId)] : q));
    setEnterFrom(last.liked ? 1 : -1);
    setRound((r) => r + 1);
  };

  const subtitle =
    unrated > 0
      ? `${unrated} ${unrated === 1 ? 'dish' : 'dishes'} left to rate`
      : 'All rated. Keep swiping to change your mind.';

  return (
    <div className="pt-2">
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[34px] font-bold tracking-tight">{onboarding ? "What's good?" : 'Swipe'}</h1>
          <p className="mt-0.5 text-sm text-mute">{ready ? subtitle : ' '}</p>
        </div>
        <button
          onClick={() => setSearching(true)}
          aria-label="Search the full menu"
          className="mt-1.5 flex h-10 items-center gap-1.5 rounded-full bg-card px-3.5 text-sm font-medium ring-1 ring-white/[0.08] active:scale-95"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          Search
        </button>
      </header>
      {ready && total > 0 && (
        <div className="-mt-2 mb-5 h-1 overflow-hidden rounded-full bg-card">
          <div
            className="h-full rounded-full bg-gradient-to-r from-terp to-gold transition-all duration-300"
            style={{ width: `${((total - unrated) / total) * 100}%` }}
          />
        </div>
      )}

      {!ready || !queue ? (
        <SwipeSkeleton />
      ) : cards.length > 0 ? (
        <>
          <SwipeDeck
            cards={cards}
            round={round}
            enterFrom={enterFrom}
            onSwipe={onSwipe}
            onUndo={history.length > 0 ? onUndo : undefined}
          />
          <div className="h-24" />
        </>
      ) : (
        <div className="rounded-2xl bg-card p-6 text-center ring-1 ring-white/[0.06]">
          <p className="text-lg font-semibold">No dishes match your filters</p>
          <p className="mt-1 text-sm text-mute">Loosen your diet or allergy settings to see more.</p>
        </div>
      )}

      {searching && <SearchSheet userId={userId} onClose={() => setSearching(false)} />}
    </div>
  );
}
