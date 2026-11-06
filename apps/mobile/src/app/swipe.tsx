import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';
import { dishesToday, mealsLabel, orderDeck } from '@terpseat/shared';
import { SearchSheet } from '../components/SearchSheet';
import { SignInCard } from '../components/SignInCard';
import { SwipeDeck } from '../components/SwipeDeck';
import { SwipeSkeleton } from '../components/Skeleton';
import {
  todayISO,
  useMenu,
  useProfile,
  useSwipe,
  useSwipeDeck,
  useSwipes,
  useUnswipe,
  useUpdateProfile,
  type DeckFood,
  type Profile,
} from '../lib/data';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';

// Native tabs only inset a ScrollView for the tab bar, so this non-scrolling screen
// uses react-native-screens' SafeAreaView, which includes the tab bar on iOS.
const EDGES = { top: true, bottom: true } as const;

export default function SwipeScreen() {
  const { session, loading } = useSession();
  const userId = session?.user.id;
  const profile = useProfile(userId).data;

  if (!loading && !userId) {
    return (
      <SafeAreaView edges={EDGES} style={styles.screen}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16 }}>
          <Text style={styles.h1}>Swipe your favorites</Text>
          <SignInCard
            title="Sign in to start swiping"
            body="We save your likes so we can tell you every morning which hall has your favorites."
          />
        </ScrollView>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView edges={EDGES} style={styles.screen}>
      {userId && profile ? (
        <SignedInSwipe userId={userId} profile={profile} />
      ) : (
        <View style={styles.body}>
          <Text style={styles.h1}>Swipe</Text>
          <Text style={styles.subtitle}> </Text>
          <SwipeSkeleton />
        </View>
      )}
    </SafeAreaView>
  );
}

interface Undo {
  dishId: string;
  /** The swipe before this one (undefined = it hadn't been rated). */
  prev: boolean | undefined;
  liked: boolean;
}

/** Same flow as the web app's Swipe page: a looping deck with undo. */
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
  const error = deck.error ?? menu.error;

  return (
    <View style={styles.body}>
      <View style={styles.header}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.h1}>{onboarding ? "What's good?" : 'Swipe'}</Text>
          <Text style={styles.subtitle}>{ready ? subtitle : ' '}</Text>
        </View>
        <Pressable
          onPress={() => setSearching(true)}
          accessibilityLabel="Search the full menu"
          style={({ pressed }) => [styles.search, pressed && { transform: [{ scale: 0.95 }] }]}
        >
          <Text style={styles.searchText}>⌕  Search</Text>
        </Pressable>
      </View>
      <SearchSheet userId={userId} visible={searching} onClose={() => setSearching(false)} />
      <View style={styles.progressTrack}>
        {ready && total > 0 && (
          <View style={[styles.progressFill, { width: `${((total - unrated) / total) * 100}%` }]} />
        )}
      </View>

      {error ? (
        <Text style={styles.error}>Couldn't load dishes: {(error as Error).message}</Text>
      ) : !ready || !queue ? (
        <SwipeSkeleton />
      ) : cards.length > 0 ? (
        <SwipeDeck
          cards={cards}
          round={round}
          enterFrom={enterFrom}
          onSwipe={onSwipe}
          onUndo={history.length > 0 ? onUndo : undefined}
        />
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No dishes match your filters</Text>
          <Text style={styles.emptyBody}>Loosen your diet or allergy settings to see more.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ink },
  body: { flex: 1, paddingHorizontal: 16, paddingBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  search: {
    marginTop: 14,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    backgroundColor: colors.card,
    borderColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    justifyContent: 'center',
  },
  searchText: { color: colors.text, fontSize: 14, fontWeight: '500' },
  h1: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5, marginTop: 8 },
  subtitle: { color: colors.mute, fontSize: 14, marginTop: 2 },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.card, overflow: 'hidden', marginTop: 12, marginBottom: 16 },
  progressFill: { height: '100%', borderRadius: 2, backgroundColor: colors.terp },
  error: { color: colors.terp, marginTop: 12 },
  empty: { backgroundColor: colors.card, borderRadius: 16, padding: 24, alignItems: 'center' },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '600' },
  emptyBody: { color: colors.mute, fontSize: 14, marginTop: 4, textAlign: 'center' },
});
