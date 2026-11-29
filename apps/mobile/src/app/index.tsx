import { useMemo, useState } from 'react';
import { LayoutAnimation, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import {
  addDays,
  dedupeByDish,
  currentMeals,
  dishesToday,
  groupKey,
  isShown,
  isSignature,
  localHour,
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
  type SignatureSet,
  type SwipeMap,
} from '@terpseat/shared';
import { BusyLine, BusyPill } from '../components/Busy';
import { DayAhead } from '../components/DayAhead';
import { DishImage } from '../components/DishImage';
import { SwipeToRemove } from '../components/SwipeToRemove';
import { TodaySkeleton } from '../components/Skeleton';
import {
  todayISO,
  useCheckIn,
  useBusyness,
  useCheckIns,
  useCurated,
  useDishRatings,
  useMenu,
  useProfile,
  useRateDish,
  useRemoveFavorite,
  useSignatures,
  useSwipes,
  useUndoCheckIn,
  type CheckIn,
  type HallBusy,
  type DishRating,
} from '../lib/data';
import { useSession } from '../lib/session';
import { router } from 'expo-router';
import { colors, radius } from '../lib/theme';

// Signed out: no swipes, no filters, every hall.
const NO_SWIPES: SwipeMap = new Map();
const NO_SIGNATURES: SignatureSet = new Set();
const NO_STRINGS: string[] = [];

/** Today plus this many upcoming days in the day picker (the scraper keeps about a week ahead). */
const DAYS_AHEAD = 3;

/** "Sat 15" for an ISO date. */
const shortDay = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

export default function TodayScreen() {
  const date = todayISO();
  const menu = useMenu(date);
  // 0 = today; 1–3 = an upcoming day, shown with DayAhead instead of the live view.
  const [offset, setOffset] = useState(0);
  const viewDate = addDays(date, offset);
  const aheadMenu = useMenu(viewDate);
  const curated = useCurated().data ?? false;
  const ratings = useDishRatings(date);
  const userId = useSession().session?.user.id;
  const profile = useProfile(userId).data;
  const swipesQuery = useSwipes(userId);
  const swipes = (userId && swipesQuery.data) || NO_SWIPES;
  const signaturesQuery = useSignatures(userId);
  const signatures = (userId && signaturesQuery.data) || NO_SIGNATURES;
  const dietPrefs = (userId && profile?.diet_prefs) || NO_STRINGS;
  const hiddenAllergens = (userId && profile?.hidden_allergens) || NO_STRINGS;
  const filters: Filters = useMemo(() => ({ dietPrefs, hiddenAllergens }), [dietPrefs, hiddenAllergens]);
  const hiddenHalls = (userId && profile?.hidden_halls) || NO_STRINGS;
  const [refreshing, setRefreshing] = useState(false);
  const checkIns = useCheckIns(userId, date);
  const removeFavorite = useRemoveFavorite(userId);
  const busyness = useBusyness();
  const onRemove = userId ? removeFavorite : undefined;

  const allRows = menu.data ?? [];
  const rows = useMemo(() => allRows.filter((r) => !hiddenHalls.includes(r.hall_id)), [allRows, hiddenHalls]);
  const aheadRows = useMemo(
    () => (aheadMenu.data ?? []).filter((r) => !hiddenHalls.includes(r.hall_id)),
    [aheadMenu.data, hiddenHalls],
  );
  // Each hall's own current meal (weekends: brunch at some halls, breakfast/lunch at North).
  const hour = localHour(new Date(), 'America/New_York');
  const hallMeal = useMemo(() => currentMeals(rows), [rows, hour]);
  const slotMeals = useMemo(() => sortMeals(hallMeal.values()), [hallMeal]);
  const meal = slotMeals.length ? slotMeals.join(' & ') : undefined;
  const mealRows = useMemo(() => rows.filter((r) => hallMeal.get(r.hall_id) === r.meal), [rows, hallMeal]);
  const checkIn = checkIns.data?.find((c) => slotMeals.includes(c.meal));
  const dishes = useMemo(() => dishesToday(rows, filters), [rows, filters]);
  const halls = useMemo(
    () => recommendHalls(mealRows.filter((r) => isShown(r, curated, swipes)), swipes, filters, signatures),
    [mealRows, curated, swipes, filters, signatures],
  );
  const best = halls[0]?.hallId;
  // Everything the user favorited at the best hall this meal, for the hero's drop-down.
  const bestFaves = useMemo(
    () =>
      bySignature(
        rankRows(
          dedupeByDish(
            mealRows.filter((r) => r.hall_id === best && passesFilters(r, filters) && tierOf(r, swipes) === 'liked'),
          ),
          swipes,
        ),
        signatures,
      ),
    [mealRows, best, filters, swipes, signatures],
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
    await Promise.all([
      menu.refetch(),
      busyness.refetch(),
      offset > 0 ? aheadMenu.refetch() : null,
      ratings.refetch(),
      userId ? swipesQuery.refetch() : null,
      userId ? signaturesQuery.refetch() : null,
      userId ? checkIns.refetch() : null,
    ]);
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.mute} />}
      >
        <Text style={styles.date}>{prettyDate(viewDate)}</Text>
        <Text style={styles.title}>
          MD<Text style={{ color: colors.terp }}>Chews</Text>
        </Text>

        <View style={styles.days} accessibilityRole="tablist">
          {Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => {
            const on = i === offset;
            return (
              <Pressable
                key={i}
                onPress={() => {
                  if (on) return;
                  Haptics.selectionAsync();
                  setOffset(i);
                }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.day, on && styles.dayOn]}
              >
                <Text style={[styles.dayText, on && { color: colors.white }]}>
                  {i === 0 ? 'Today' : shortDay(addDays(date, i))}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {offset > 0 && (
          <>
            {aheadMenu.isLoading && <TodaySkeleton />}
            {aheadMenu.error && <Text style={styles.error}>Couldn't load menus: {(aheadMenu.error as Error).message}</Text>}
            {aheadMenu.data && aheadRows.length === 0 && (
              <View style={[styles.card, { padding: 20 }]}>
                <Text style={styles.mute}>No menus posted for {weekday(viewDate)} yet.</Text>
              </View>
            )}
            {aheadRows.length > 0 && (
              <DayAhead
                rows={aheadRows}
                curated={curated}
                swipes={swipes}
                signatures={signatures}
                filters={filters}
                dayName={`on ${weekday(viewDate)}`}
                onRemove={onRemove}
              />
            )}
          </>
        )}

        {offset === 0 && menu.isLoading && <TodaySkeleton />}
        {offset === 0 && menu.error && (
          <Text style={styles.error}>Couldn't load menus: {(menu.error as Error).message}</Text>
        )}
        {offset === 0 && menu.data && rows.length === 0 && (
          <View style={[styles.card, { padding: 20 }]}>
            <Text style={styles.mute}>No menus posted for today yet.</Text>
          </View>
        )}

        {offset === 0 && meal && (
          <>
            {userId && profile && !profile.notify_enabled && <DigestNudge />}
            <Hero
              meal={meal}
              rows={mealRows}
              best={best}
              faves={bestFaves}
              signatures={signatures}
              busy={best ? busyness.data?.get(best) : undefined}
            />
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
                  signatures={signatures}
                  filters={filters}
                  meal={hallMeal.get(hallId)!}
                  open={open.has(hallId)}
                  onToggle={() => toggle(hallId)}
                  ratings={ratings.data}
                  userId={userId}
                  date={date}
                  checkIn={checkIn}
                  onRemove={onRemove}
                  busy={busyness.data?.get(hallId)}
                />
              );
            })}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const NUDGE_KEY = 'terpseat-digest-nudge-dismissed';

/** One-time card pointing to the morning heads-up switch in Settings. */
function DigestNudge() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(NUDGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(NUDGE_KEY, '1');
    } catch {
      /* the card just comes back next launch */
    }
  };
  return (
    <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, marginBottom: 20 }]}>
      <Text style={{ fontSize: 22 }}>🔔</Text>
      <Pressable onPress={() => router.navigate('/settings')} style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
          Get a heads-up when your <Text style={{ color: colors.gold }}>★ signature dishes</Text> are served
        </Text>
      </Pressable>
      <Pressable onPress={dismiss} hitSlop={10} accessibilityLabel="Dismiss">
        <Text style={styles.mute}>✕</Text>
      </Pressable>
    </View>
  );
}

/** Signature dishes first, otherwise keeping the given order. */
function bySignature<T extends MenuRow>(rows: T[], signatures: SignatureSet): T[] {
  return [...rows].sort((a, b) => Number(isSignature(b, signatures)) - Number(isSignature(a, signatures)));
}

/**
 * Best hall for this meal. Collapsed, it names your signature dishes (or favorites) there,
 * or campus favorites when you have none; tap it to drop down every favorite of yours it's serving.
 */
function Hero({
  meal,
  rows,
  best,
  faves,
  signatures,
  busy,
}: {
  meal: string;
  rows: MenuRow[];
  best?: string;
  faves: MenuRow[];
  signatures: SignatureSet;
  busy?: HallBusy;
}) {
  const [open, setOpen] = useState(false);
  const sigs = faves.filter((r) => isSignature(r, signatures));
  const named = (sigs.length ? sigs : faves).map(titleOf);
  const top = named.length
    ? named.slice(0, 3)
    : dedupeByDish(rows.filter((r) => r.hall_id === best && r.featured))
        .sort((a, b) => b.likes - a.likes)
        .slice(0, 3)
        .map(titleOf);
  const more = faves.length - Math.min(named.length, 3);
  const hall = rows.find((r) => r.hall_id === best)?.hall;
  const canOpen = faves.length > 0;
  const toggle = () => {
    Haptics.selectionAsync();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => !o);
  };
  return (
    <Pressable
      onPress={canOpen ? toggle : undefined}
      disabled={!canOpen}
      accessibilityRole={canOpen ? 'button' : undefined}
      accessibilityState={canOpen ? { expanded: open } : undefined}
      accessibilityHint={canOpen ? 'Shows your favorites served here' : undefined}
      style={({ pressed }) => [{ marginBottom: 24 }, pressed && { transform: [{ scale: 0.98 }] }]}
    >
      <LinearGradient colors={[colors.terp, colors.terpDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[styles.heroKicker, { flex: 1 }]}>Best for {meal}</Text>
          {canOpen && <Text style={[styles.heroChevron, open && { transform: [{ rotate: '90deg' }] }]}>›</Text>}
        </View>
        <Text style={styles.heroHall}>{hall ?? 'Nothing posted yet'}</Text>
        <BusyLine busy={busy} light />
        {!open && top.length > 0 && (
          <Text style={styles.heroDishes}>
            {sigs.length ? '★ ' : named.length ? '♥ ' : ''}
            {top.join('  ·  ')}
            {named.length && more > 0 ? `  +${more} more` : ''}
          </Text>
        )}
        {open && (
          <View style={styles.heroList}>
            {faves.map((r) => {
              const sig = isSignature(r, signatures);
              return (
                <View key={groupKey(r)} style={styles.heroRow}>
                  <Text style={[styles.heroMark, sig && { color: colors.gold }]}>{sig ? '★' : '♥'}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.heroRowName}>
                      {titleOf(r)}
                    </Text>
                    <Text numberOfLines={1} style={styles.heroRowStation}>
                      {r.station}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </LinearGradient>
    </Pressable>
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
      <Text style={styles.h2}>🔥 Students are loving</Text>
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
  signatures,
  filters,
  meal,
  open,
  onToggle,
  ratings,
  userId,
  date,
  checkIn,
  onRemove,
  busy,
}: {
  hallId: string;
  name: string;
  rows: MenuRow[];
  curated: boolean;
  swipes: SwipeMap;
  signatures: SignatureSet;
  filters: Filters;
  meal: string;
  open: boolean;
  onToggle: () => void;
  ratings?: Map<string, DishRating>;
  userId?: string;
  date: string;
  /** The user's check-in for this meal today, at any hall. */
  checkIn?: CheckIn;
  /** Un-favorite by groupKey (signed in only); liked rows can then be swiped right. */
  onRemove?: (key: string) => void;
  busy?: HallBusy;
}) {
  const ateHere = checkIn?.hall_id === hallId;
  const [showFull, setShowFull] = useState(false);
  const featured = bySignature(
    rankRows(
      dedupeByDish(
        rows.filter((r) => passesFilters(r, filters) && isShown(r, curated, swipes) && tierOf(r, swipes) !== 'disliked'),
      ),
      swipes,
    ),
    signatures,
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
        {ateHere && <Text style={[styles.small, { color: colors.gold, fontWeight: '600' }]}>✓ Ate here</Text>}
        <BusyPill busy={busy} />
        <Text style={styles.small}>
          {featured.length} pick{featured.length === 1 ? '' : 's'}
        </Text>
      </Pressable>

      {open && (
        <View style={styles.hallBody}>
          <BusyLine busy={busy} />
          {featured.map((r) => {
            const rating = ratings?.get(`${hallId}|${meal}|${r.dish_id}`);
            return (
              <SwipeToRemove
                key={groupKey(r)}
                enabled={!!onRemove && tierOf(r, swipes) === 'liked'}
                onRemove={() => onRemove?.(groupKey(r))}
              >
                <View style={styles.dishRow}>
                  <DishImage
                    name={titleOf(r)}
                    category={r.category}
                    imageUrl={r.image_url}
                    style={{ width: 44, height: 44, borderRadius: radius.md }}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.dishName}>
                      {isSignature(r, signatures) ? (
                        <Text style={{ color: colors.gold }}>★ </Text>
                      ) : (
                        tierOf(r, swipes) === 'liked' && <Text style={{ color: colors.terp }}>♥ </Text>
                      )}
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
              </SwipeToRemove>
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
          {userId && (
            <CheckInPanel
              userId={userId}
              hallId={hallId}
              hall={name}
              meal={meal}
              date={date}
              dishes={featured.filter((r) => r.dish_id)}
              checkIn={checkIn}
            />
          )}
        </View>
      )}
    </View>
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
    Haptics.selectionAsync();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setPicked(new Set(ateHere ? checkIn.dish_ids : []));
    setEditing(true);
  };
  const toggle = (id: string) => {
    Haptics.selectionAsync();
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const submit = () =>
    save.mutate(
      { hallId, meal, dishIds: [...picked] },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setEditing(false);
        },
      },
    );

  if (!editing) {
    if (!ateHere) {
      return (
        <Pressable onPress={start} style={({ pressed }) => [styles.checkInButton, pressed && { opacity: 0.7 }]}>
          <Text style={styles.checkInText}>🍽️ I ate here{checkIn ? ' instead' : ''}</Text>
        </Pressable>
      );
    }
    return (
      <View style={styles.ateBox}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Text style={{ flex: 1, color: colors.gold, fontSize: 14 }}>
            ✓ You ate here for {meal}
            {checkIn.dish_ids.length > 0 && ` · ${checkIn.dish_ids.length} dish${checkIn.dish_ids.length > 1 ? 'es' : ''}`}
          </Text>
          <Pressable onPress={start} hitSlop={8}>
            <Text style={styles.mute}>Edit</Text>
          </Pressable>
          <Pressable onPress={() => undo.mutate({ date, meal })} disabled={undo.isPending} hitSlop={8}>
            <Text style={styles.mute}>Undo</Text>
          </Pressable>
        </View>
        {dishes
          .filter((r) => checkIn.dish_ids.includes(r.dish_id!))
          .map((r) => {
            const mine = checkIn.dish_ratings?.find((x) => x.dish_id === r.dish_id)?.liked;
            const tap = (liked: boolean) => {
              Haptics.selectionAsync();
              rate.mutate({ meal, dishId: r.dish_id!, liked: mine === liked ? null : liked });
            };
            return (
              <View key={r.dish_id} style={styles.rateRow}>
                <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 14 }}>
                  How was the {titleOf(r)}?
                </Text>
                {([true, false] as const).map((liked) => (
                  <Pressable
                    key={String(liked)}
                    onPress={() => tap(liked)}
                    accessibilityLabel={liked ? 'Good' : 'Not good'}
                    accessibilityState={{ selected: mine === liked }}
                    style={[styles.thumb, mine === liked && styles.thumbOn]}
                  >
                    <Text>{liked ? '👍' : '👎'}</Text>
                  </Pressable>
                ))}
              </View>
            );
          })}
        {rate.error && <Text style={styles.error}>{(rate.error as Error).message}</Text>}
      </View>
    );
  }

  return (
    <View style={styles.pickBox}>
      <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
        What did you have at {hall}? <Text style={{ color: colors.mute, fontWeight: '400' }}>(optional)</Text>
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
        {dishes.map((r) => {
          const on = picked.has(r.dish_id!);
          return (
            <Pressable key={r.dish_id} onPress={() => toggle(r.dish_id!)} style={[styles.chip, on && styles.chipOn]}>
              <Text style={{ color: on ? colors.white : colors.mute, fontSize: 14 }}>{titleOf(r)}</Text>
            </Pressable>
          );
        })}
      </View>
      {save.error && <Text style={styles.error}>{(save.error as Error).message}</Text>}
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
        <Pressable
          onPress={submit}
          disabled={save.isPending}
          style={({ pressed }) => [styles.primary, { flex: 1 }, (pressed || save.isPending) && { opacity: 0.6 }]}
        >
          <Text style={styles.primaryText}>{save.isPending ? 'Saving…' : 'Check in'}</Text>
        </Pressable>
        <Pressable onPress={() => setEditing(false)} style={styles.secondary}>
          <Text style={styles.mute}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  checkInButton: {
    marginTop: 14,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 11,
    alignItems: 'center',
  },
  checkInText: { color: colors.text, fontSize: 15, fontWeight: '500' },
  ateBox: { marginTop: 14, backgroundColor: 'rgba(255,210,0,0.1)', borderRadius: radius.md, padding: 12 },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingTop: 8,
    borderTopColor: 'rgba(255,210,0,0.2)',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  thumb: { borderColor: colors.line, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, opacity: 0.6 },
  thumbOn: { borderColor: colors.gold, backgroundColor: 'rgba(255,210,0,0.2)', opacity: 1 },
  pickBox: { marginTop: 14, borderColor: colors.line, borderWidth: 1, borderRadius: radius.md, padding: 12 },
  chip: { borderColor: colors.line, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { borderColor: colors.terp, backgroundColor: 'rgba(226,24,51,0.15)' },
  primary: { backgroundColor: colors.terp, borderRadius: radius.sm, paddingVertical: 10, alignItems: 'center' },
  primaryText: { color: colors.white, fontSize: 15, fontWeight: '600' },
  secondary: { borderColor: colors.line, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 16, justifyContent: 'center' },
  screen: { flex: 1, backgroundColor: colors.ink },
  days: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999, borderColor: colors.line, borderWidth: 1 },
  dayOn: { backgroundColor: colors.terp, borderColor: colors.terp },
  dayText: { color: colors.mute, fontSize: 14, fontWeight: '600' },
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
  hero: { borderRadius: radius.lg, padding: 20 },
  heroChevron: { color: 'rgba(255,255,255,0.8)', fontSize: 22, fontWeight: '600' },
  heroList: { marginTop: 12, borderTopColor: 'rgba(255,255,255,0.25)', borderTopWidth: StyleSheet.hairlineWidth },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomColor: 'rgba(255,255,255,0.15)',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heroMark: { color: colors.white, fontSize: 16, width: 18, textAlign: 'center' },
  heroRowName: { color: colors.white, fontSize: 16, fontWeight: '600' },
  heroRowStation: { color: 'rgba(255,255,255,0.75)', fontSize: 12 },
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
