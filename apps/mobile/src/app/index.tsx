import { useMemo, useState } from 'react';
import { LayoutAnimation, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {
  dedupeByDish,
  defaultMeal,
  dishesToday,
  groupKey,
  isShown,
  passesFilters,
  prettyDate,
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
import { TodaySkeleton } from '../components/Skeleton';
import { todayISO, useCurated, useDishRatings, useMenu, useProfile, useSwipes, type DishRating } from '../lib/data';
import { useSession } from '../lib/session';
import { colors, radius } from '../lib/theme';

// Signed out: no swipes, no filters, every hall.
const NO_SWIPES: SwipeMap = new Map();
const NO_STRINGS: string[] = [];

export default function TodayScreen() {
  const date = todayISO();
  const menu = useMenu(date);
  const curated = useCurated().data ?? false;
  const ratings = useDishRatings(date);
  const userId = useSession().session?.user.id;
  const profile = useProfile(userId).data;
  const swipesQuery = useSwipes(userId);
  const swipes = (userId && swipesQuery.data) || NO_SWIPES;
  const dietPrefs = (userId && profile?.diet_prefs) || NO_STRINGS;
  const hiddenAllergens = (userId && profile?.hidden_allergens) || NO_STRINGS;
  const filters: Filters = useMemo(() => ({ dietPrefs, hiddenAllergens }), [dietPrefs, hiddenAllergens]);
  const hiddenHalls = (userId && profile?.hidden_halls) || NO_STRINGS;
  const [refreshing, setRefreshing] = useState(false);

  const allRows = menu.data ?? [];
  const rows = useMemo(() => allRows.filter((r) => !hiddenHalls.includes(r.hall_id)), [allRows, hiddenHalls]);
  const meals = useMemo(() => sortMeals(rows.map((r) => r.meal)), [rows]);
  const meal = defaultMeal(meals);
  const mealRows = useMemo(() => rows.filter((r) => r.meal === meal), [rows, meal]);
  const dishes = useMemo(() => dishesToday(rows, filters), [rows, filters]);
  const halls = useMemo(
    () => recommendHalls(mealRows.filter((r) => isShown(r, curated, swipes)), swipes, filters),
    [mealRows, curated, swipes, filters],
  );
  const hallOrder = [...new Set([...halls.map((h) => h.hallId), ...mealRows.map((r) => r.hall_id)])];
  const [openHalls, setOpenHalls] = useState<Set<string>>();
  const open = openHalls ?? new Set(hallOrder.slice(0, 1));

  const toggle = (id: string) => {
    Haptics.selectionAsync();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpenHalls(next);
  };

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([menu.refetch(), ratings.refetch(), userId ? swipesQuery.refetch() : null]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.mute} />}
      >
        <Text style={styles.date}>{prettyDate(date)}</Text>
        <Text style={styles.title}>
          Terps<Text style={{ color: colors.terp }}>Eat</Text>
        </Text>

        {menu.isLoading && <TodaySkeleton />}
        {menu.error && <Text style={styles.error}>Couldn't load menus: {(menu.error as Error).message}</Text>}
        {menu.data && rows.length === 0 && (
          <View style={[styles.card, { padding: 20 }]}>
            <Text style={styles.mute}>No menus posted for today yet.</Text>
          </View>
        )}

        {meal && (
          <>
            <Hero meal={meal} rows={mealRows} best={halls[0]?.hallId} favorites={userId ? halls[0]?.favorites : undefined} />
            <Trending dishes={dishes} />
            {hallOrder.map((hallId) => {
              const hallRows = mealRows.filter((r) => r.hall_id === hallId);
              return (
                <HallSection
                  key={hallId}
                  hallId={hallId}
                  name={hallRows[0]?.hall ?? ''}
                  rows={hallRows}
                  curated={curated}
                  swipes={swipes}
                  filters={filters}
                  meal={meal}
                  open={open.has(hallId)}
                  onToggle={() => toggle(hallId)}
                  ratings={ratings.data}
                />
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Best hall for this meal and its top dishes: your favorites when signed in, else campus popularity. */
function Hero({ meal, rows, best, favorites }: { meal: string; rows: MenuRow[]; best?: string; favorites?: string[] }) {
  const top = favorites?.length
    ? favorites.slice(0, 3)
    : dedupeByDish(rows.filter((r) => r.hall_id === best && r.featured))
        .sort((a, b) => b.likes - a.likes)
        .slice(0, 3)
        .map(titleOf);
  const hall = rows.find((r) => r.hall_id === best)?.hall;
  return (
    <LinearGradient
      colors={[colors.terp, colors.terpDark]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.hero]}
    >
      <Text style={styles.heroKicker}>Best for {meal}</Text>
      <Text style={styles.heroHall}>{hall ?? 'Nothing posted yet'}</Text>
      {top.length > 0 && <Text style={styles.heroDishes}>{favorites?.length ? '♥ ' : ''}
          {top.join('  ·  ')}
          {favorites && favorites.length > 3 ? `  +${favorites.length - 3} more` : ''}</Text>}
    </LinearGradient>
  );
}

/** Top 3 most-liked dishes on today's menu, campus-wide. */
function Trending({ dishes }: { dishes: DishToday[] }) {
  const top = dishes
    .filter((d) => d.likes > 0)
    .sort((a, b) => b.likes - a.likes)
    .slice(0, 3);
  if (top.length === 0) return null;
  return (
    <View style={{ marginBottom: 24 }}>
      <Text style={styles.h2}>🔥 Terps are loving</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {top.map((d, i) => (
          <View key={d.dishId} style={[styles.card, { flex: 1, overflow: 'hidden' }]}>
            <DishImage name={d.name} category={d.category} imageUrl={d.imageUrl} style={{ height: 80 }} emojiSize={34} />
            <Text style={styles.rank}>#{i + 1}</Text>
            <View style={{ padding: 10 }}>
              <Text numberOfLines={2} style={styles.tileName}>
                {d.name}
              </Text>
              <Text style={{ color: colors.terp, fontSize: 12, marginTop: 4 }}>♥ {d.likes}</Text>
              <Text numberOfLines={2} style={{ color: colors.mute, fontSize: 11, marginTop: 2 }}>
                {[...new Set(d.where.map((w) => w.hall))].join(', ')}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

function HallSection({
  hallId,
  name,
  rows,
  curated,
  swipes,
  filters,
  meal,
  open,
  onToggle,
  ratings,
}: {
  hallId: string;
  name: string;
  rows: MenuRow[];
  curated: boolean;
  swipes: SwipeMap;
  filters: Filters;
  meal: string;
  open: boolean;
  onToggle: () => void;
  ratings?: Map<string, DishRating>;
}) {
  const [showFull, setShowFull] = useState(false);
  const featured = rankRows(
    dedupeByDish(
      rows.filter((r) => passesFilters(r, filters) && isShown(r, curated, swipes) && tierOf(r, swipes) !== 'disliked'),
    ),
    swipes,
  );
  const featuredKeys = new Set(featured.map(groupKey));
  const rest = [...new Set(rows.filter((r) => !featuredKeys.has(groupKey(r))).map(titleOf))];

  return (
    <View style={[styles.card, { marginBottom: 12, overflow: 'hidden' }]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.hallHeader, pressed && { opacity: 0.7 }]}
      >
        <Text style={[styles.chevron, open && { transform: [{ rotate: '90deg' }] }]}>›</Text>
        <Text numberOfLines={1} style={styles.hallName}>
          {name}
        </Text>
        <Text style={styles.small}>
          {featured.length} pick{featured.length === 1 ? '' : 's'}
        </Text>
      </Pressable>

      {open && (
        <View style={styles.hallBody}>
          {featured.map((r) => {
            const rating = ratings?.get(`${hallId}|${meal}|${r.dish_id}`);
            return (
              <View key={groupKey(r)} style={styles.dishRow}>
                <DishImage
                  name={titleOf(r)}
                  category={r.category}
                  imageUrl={r.image_url}
                  style={{ width: 44, height: 44, borderRadius: radius.md }}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={styles.dishName}>
                    {tierOf(r, swipes) === 'liked' && <Text style={{ color: colors.terp }}>♥ </Text>}
                    {titleOf(r)}
                  </Text>
                  <Text numberOfLines={1} style={styles.small}>
                    {r.station}
                  </Text>
                </View>
                {rating && rating.ups + rating.downs > 0 && (
                  <Text style={styles.small}>
                    {[rating.ups > 0 && `👍 ${rating.ups}`, rating.downs > 0 && `👎 ${rating.downs}`]
                      .filter(Boolean)
                      .join(' ')}
                  </Text>
                )}
                {r.likes > 0 && <Text style={styles.small}>♥ {r.likes}</Text>}
              </View>
            );
          })}
          {rest.length > 0 && (
            <Pressable
              onPress={() => {
                LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                setShowFull((s) => !s);
              }}
              hitSlop={8}
            >
              <Text style={[styles.small, { marginTop: 10, fontSize: 14 }]}>
                {showFull ? 'Hide full menu' : `Full menu · ${rest.length} more`}
              </Text>
            </Pressable>
          )}
          {showFull && <Text style={[styles.mute, { marginTop: 8, lineHeight: 21 }]}>{rest.join(' · ')}</Text>}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ink },
  date: { color: colors.mute, fontSize: 14 },
  title: { color: colors.text, fontSize: 32, fontWeight: '800', letterSpacing: -0.5, marginBottom: 16 },
  error: { color: colors.terp, marginBottom: 12 },
  mute: { color: colors.mute, fontSize: 15 },
  small: { color: colors.mute, fontSize: 12 },
  h2: { color: colors.text, fontSize: 20, fontWeight: '600', marginBottom: 10 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
  hero: { borderRadius: radius.lg, padding: 20, marginBottom: 24 },
  heroKicker: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
  heroHall: { color: colors.white, fontSize: 26, fontWeight: '700', marginTop: 4 },
  heroDishes: { color: 'rgba(255,255,255,0.9)', fontSize: 14, marginTop: 8 },
  rank: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  tileName: { color: colors.text, fontSize: 14, fontWeight: '600', lineHeight: 17 },
  hallHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  chevron: { color: colors.mute, fontSize: 22, width: 12, fontWeight: '600' },
  hallName: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '600' },
  hallBody: {
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  dishRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  dishName: { color: colors.text, fontSize: 16, fontWeight: '600' },
});
