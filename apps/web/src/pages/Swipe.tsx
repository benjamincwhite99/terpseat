import { useEffect, useMemo, useState } from 'react';
import { dishesToday, mealsLabel } from '@terpseat/shared';
import { SignInCard } from '../components/SignInCard';
import { SwipeDeck } from '../components/SwipeDeck';
import {
  todayISO,
  useMenu,
  useOnboardingDeck,
  useSwipe,
  useSwipes,
  useUpdateProfile,
  type DeckFood,
  type Profile,
} from '../lib/data';
import { navigate } from '../lib/router';
import { SwipeSkeleton } from '../components/Skeleton';

export function Swipe({ userId, profile }: { userId?: string; profile?: Profile }) {
  if (!userId) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-3xl font-bold">Swipe your favorites</h1>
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

function SignedInSwipe({ userId, profile }: { userId: string; profile: Profile }) {
  const swipes = useSwipes(userId);
  const swipe = useSwipe(userId);
  const updateProfile = useUpdateProfile(userId);
  const menu = useMenu(todayISO());
  const onboarding = !profile.onboarded_at;
  const [wantMore, setWantMore] = useState(false);
  const deckQuery = useOnboardingDeck(onboarding || wantMore);
  const filters = { dietPrefs: profile.diet_prefs, hiddenAllergens: profile.hidden_allergens };

  // Today's dishes (one card per dish, covering every version) the user hasn't rated.
  const daily: DeckFood[] = useMemo(() => {
    const rows = menu.data ?? [];
    return dishesToday(rows, filters)
      .map((d) => {
        const sample = rows.find((r) => r.dish_id === d.dishId)!;
        return {
          dish_id: d.dishId,
          name: d.name,
          category: d.category,
          allergens: sample.allergens,
          diet_tags: sample.diet_tags,
          likes: d.likes,
          image_url: sample.image_url,
          image_credit: sample.image_credit,
          where: [...new Set(d.where.map((w) => `${w.hall} ${mealsLabel(w.meals).toLowerCase()}`))].join(', '),
        };
      })
      .sort((a, b) => b.likes - a.likes);
  }, [menu.data, profile.diet_prefs, profile.hidden_allergens]);

  const swiped = swipes.data;
  const source = onboarding || wantMore ? deckQuery.data ?? [] : daily;
  const cards = swiped ? source.filter((c) => !swiped.has(c.dish_id)) : [];
  const total = source.length;
  const done = total - cards.length;

  // Finishing the onboarding deck marks the user onboarded.
  useEffect(() => {
    if (onboarding && deckQuery.isSuccess && swiped && cards.length === 0 && !updateProfile.isPending) {
      updateProfile.mutate({ onboarded_at: new Date().toISOString() });
    }
  }, [onboarding, deckQuery.isSuccess, swiped, cards.length]);

  const loading = !swiped || (onboarding || wantMore ? deckQuery.isLoading : menu.isLoading);

  return (
    <div className="pt-2">
      <header className="mb-6">
        <h1 className="text-3xl font-bold">{onboarding ? "What's good?" : wantMore ? 'More favorites' : "Today's dishes"}</h1>
        <p className="mt-1 text-sm text-mute">
          {onboarding
            ? 'Swipe right on dishes you love. These are the ones UMD serves most.'
            : wantMore
              ? 'Popular dishes you haven’t rated yet.'
              : 'New on the menu today. Rate them so tomorrow’s picks are better.'}
        </p>
        {total > 0 && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-card">
            <div className="h-full rounded-full bg-terp transition-all" style={{ width: `${(done / total) * 100}%` }} />
          </div>
        )}
      </header>

      {loading ? (
        <SwipeSkeleton />
      ) : cards.length > 0 ? (
        <>
          <SwipeDeck cards={cards} onSwipe={(c, liked) => swipe.mutate({ dishId: c.dish_id, liked })} />
          <div className="h-24" />
          {onboarding && done >= 10 && (
            <button
              onClick={() => updateProfile.mutate({ onboarded_at: new Date().toISOString() })}
              className="mx-auto mt-4 block text-sm text-mute underline"
            >
              That's enough for now
            </button>
          )}
        </>
      ) : (
        <div className="rounded-2xl border border-line bg-card p-6 text-center">
          <p className="text-4xl">🎉</p>
          <p className="mt-2 text-lg font-semibold">All caught up!</p>
          <p className="mt-1 text-sm text-mute">
            {onboarding || wantMore ? 'Nice — your taste profile is set.' : 'You’ve rated everything on today’s menu.'}
          </p>
          <div className="mt-4 flex justify-center gap-3">
            <button onClick={() => navigate('/')} className="rounded-lg bg-terp px-4 py-2 text-sm font-semibold text-white">
              See today's picks
            </button>
            {!wantMore && (
              <button onClick={() => setWantMore(true)} className="rounded-lg border border-line px-4 py-2 text-sm">
                Swipe more
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
