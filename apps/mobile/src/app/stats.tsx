import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { levelProgress, MEAL_ORDER, XP } from '@terpseat/shared';
import { Bone, Shimmer } from '../components/Skeleton';
import { useStats } from '../lib/data';
import { useSession } from '../lib/session';
import { colors, radius } from '../lib/theme';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function StatsScreen() {
  const userId = useSession().session?.user.id;
  const stats = useStats(userId);
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await stats.refetch();
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 16 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.mute} />}
      >
        <Text style={styles.h1}>Stats</Text>
        {stats.error ? (
          <Text style={{ color: colors.terp }}>Couldn't load stats: {(stats.error as Error).message}</Text>
        ) : !stats.data ? (
          <StatsSkeleton />
        ) : (
          <Body s={stats.data} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Body({ s }: { s: NonNullable<ReturnType<typeof useStats>['data']> }) {
  const lvl = levelProgress(s.xp);
  const meals = Object.entries(s.by_meal).sort(([a], [b]) => MEAL_ORDER.indexOf(a) - MEAL_ORDER.indexOf(b));
  const mealMax = Math.max(1, ...meals.map(([, n]) => n));

  return (
    <>
      <LinearGradient colors={[colors.terp, colors.terpDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <View>
            <Text style={styles.heroKicker}>{lvl.title}</Text>
            <Text style={styles.heroLevel}>Level {lvl.level}</Text>
          </View>
          <Text style={styles.heroKicker}>{s.xp} XP</Text>
        </View>
        <View
          style={styles.barTrack}
          accessibilityRole="progressbar"
          accessibilityLabel="Progress to next level"
          accessibilityValue={{ min: 0, max: lvl.span, now: lvl.into }}
        >
          <View style={[styles.barFill, { width: `${(lvl.into / lvl.span) * 100}%` }]} />
        </View>
        <Text style={styles.heroSmall}>
          {lvl.toNext} XP to level {lvl.level + 1}
        </Text>
      </LinearGradient>

      <View style={styles.grid}>
        <Tile value={s.visits} label="Dining hall visits" />
        <Tile value={s.dishes_eaten} label="Dishes eaten" />
        <Tile value={s.days} label="Days at the halls" />
        <Tile value={s.likes} label="Favorites" />
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>What you eat most</Text>
        {s.top_dishes.length === 0 ? (
          <Empty />
        ) : (
          s.top_dishes.map((d, i) => (
            <View key={d.name} style={styles.row}>
              <Text style={[styles.rank, i === 0 && { color: colors.gold }]}>{i + 1}</Text>
              <Text numberOfLines={1} style={styles.rowText}>
                {d.name}
              </Text>
              <Text style={styles.mute}>{d.times}×</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.h2}>Favorite hall</Text>
        {s.by_hall.length === 0 ? (
          <Empty />
        ) : (
          s.by_hall.map((h, i) => (
            <View key={h.hall} style={styles.row}>
              <Text style={[styles.rowText, i === 0 ? { fontWeight: '600' } : { color: colors.mute }]}>{h.hall}</Text>
              <Text style={styles.mute}>
                {h.visits} visit{h.visits === 1 ? '' : 's'}
              </Text>
            </View>
          ))
        )}
      </View>

      {meals.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.h2}>By meal</Text>
          {meals.map(([meal, n]) => (
            <View key={meal} style={styles.row}>
              <Text style={[styles.mute, { width: 76 }]}>{cap(meal)}</Text>
              <View style={styles.mealTrack}>
                <View style={[styles.mealFill, { width: `${(n / mealMax) * 100}%` }]} />
              </View>
              <Text style={[styles.rowText, { flex: 0, width: 28, textAlign: 'right' }]}>{n}</Text>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.footer}>
        Earn XP: {XP.checkIn} per check-in, +{XP.perDish} per dish you log (up to {XP.maxDishes}), +{XP.swipe} per swipe.
      </Text>
    </>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <View style={[styles.card, styles.tile]}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.small}>{label}</Text>
    </View>
  );
}

function Empty() {
  return (
    <Text style={[styles.mute, { lineHeight: 20 }]}>
      Nothing yet. Open a hall on Today and tap <Text style={{ color: colors.text, fontWeight: '600' }}>🍽️ I ate here</Text> to
      start tracking.
    </Text>
  );
}

function StatsSkeleton() {
  return (
    <Shimmer label="Loading stats">
      <View style={{ gap: 16 }}>
        <Bone height={140} r={radius.lg} />
        <View style={styles.grid}>
          {[0, 1, 2, 3].map((i) => (
            <Bone key={i} height={84} r={radius.lg} width="48%" />
          ))}
        </View>
        <Bone height={160} r={radius.lg} />
      </View>
    </Shimmer>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ink },
  h1: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5, marginTop: 8 },
  h2: { color: colors.text, fontSize: 17, fontWeight: '600', marginBottom: 10 },
  hero: { borderRadius: radius.lg, padding: 20 },
  heroKicker: { color: 'rgba(255,255,255,0.8)', fontSize: 14 },
  heroLevel: { color: colors.white, fontSize: 36, fontWeight: '700' },
  heroSmall: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 8 },
  barTrack: { height: 10, borderRadius: 5, backgroundColor: 'rgba(0,0,0,0.25)', overflow: 'hidden', marginTop: 16 },
  barFill: { height: '100%', borderRadius: 5, backgroundColor: colors.gold },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 18,
  },
  tile: { width: '48%', padding: 16 },
  tileValue: { color: colors.text, fontSize: 30, fontWeight: '700' },
  small: { color: colors.mute, fontSize: 12 },
  mute: { color: colors.mute, fontSize: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 5 },
  rank: { width: 18, color: colors.mute, fontSize: 14, fontWeight: '700' },
  rowText: { flex: 1, color: colors.text, fontSize: 15 },
  mealTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: 'hidden' },
  mealFill: { height: '100%', borderRadius: 4, backgroundColor: colors.terp },
  footer: { color: colors.mute, fontSize: 12, textAlign: 'center', marginTop: 4 },
});
