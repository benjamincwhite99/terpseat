import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Bone, Shimmer } from '../../components/Skeleton';
import {
  useCurateList,
  useProfile,
  useRenameDish,
  useReportedChat,
  useResolveReport,
  useReviewQueue,
  useSetCategory,
  useSetFeatured,
  useSetFoodDish,
  type CurateItem,
} from '../../lib/data';
import { CATEGORY_LABEL } from '../../lib/format';
import { useSession } from '../../lib/session';
import { colors, radius } from '../../lib/theme';

const CHOICES = ['entree', 'side', 'dessert', 'drink', 'plain_side', 'topping'] as const;
type Tab = 'curate' | 'new' | 'reports';
const TAB_LABEL: Record<Tab, string> = { curate: 'Curate', new: 'New foods', reports: 'Reports' };

/** The web Admin page minus Photos (that one needs `npm run photos` + a redeploy anyway). */
export default function AdminScreen() {
  const userId = useSession().session?.user.id;
  const isAdmin = !!useProfile(userId).data?.is_admin;
  const [tab, setTab] = useState<Tab>('reports');
  const reports = useReportedChat(isAdmin).data?.length ?? 0;

  if (!isAdmin) return <Text style={[styles.mute, { padding: 16 }]}>Admins only.</Text>;

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.tabs}>
        {(['reports', 'curate', 'new'] as const).map((t) => (
          <Pressable
            key={t}
            onPress={() => {
              Haptics.selectionAsync();
              setTab(t);
            }}
            style={[styles.tab, t === tab && styles.tabOn]}
          >
            <Text style={[styles.tabText, t === tab && { color: colors.white }]}>
              {TAB_LABEL[t]}
              {t === 'reports' && reports > 0 ? ` (${reports})` : ''}
            </Text>
          </Pressable>
        ))}
      </View>
      {tab === 'curate' ? <Curate /> : tab === 'new' ? <NewFoods /> : <Reports />}
    </View>
  );
}

function Loading() {
  return (
    <Shimmer>
      <View style={{ gap: 8 }}>
        {[0, 1, 2, 3, 4].map((i) => (
          <Bone key={i} height={64} r={radius.md} />
        ))}
      </View>
    </Shimmer>
  );
}

// ── Curate: star the dishes that matter ─────────────────────────────────────

type Show = 'all' | 'featured' | 'not';

function Curate() {
  const list = useCurateList(true);
  const setFeatured = useSetFeatured();
  const [q, setQ] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [cats, setCats] = useState<string[]>(['entree', 'side', 'dessert', 'drink']);
  const [grouping, setGrouping] = useState<string | null>(null);

  const items = list.data ?? [];
  const featuredCount = items.filter((i) => i.featured).length;
  const dishes = useMemo(() => {
    const m = new Map<string, { id: string; name: string; members: number }>();
    for (const i of items) {
      if (!i.dish_id) continue;
      const d = m.get(i.dish_id) ?? { id: i.dish_id, name: i.dish_name ?? i.name, members: 0 };
      d.members++;
      m.set(i.dish_id, d);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        cats.includes(i.category) &&
        (show === 'all' || (show === 'featured') === i.featured) &&
        (!needle || i.name.toLowerCase().includes(needle) || !!i.dish_name?.toLowerCase().includes(needle)),
    );
  }, [items, q, show, cats]);

  return (
    <FlatList
      data={filtered}
      keyExtractor={(i) => i.food_id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      initialNumToRender={20}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      ListHeaderComponent={
        <View style={{ marginBottom: 8 }}>
          <View style={styles.banner}>
            <Text style={{ color: colors.text, fontSize: 13, lineHeight: 18 }}>
              <Text style={{ color: colors.gold, fontWeight: '700' }}>
                ★ {featuredCount} menu items in {dishes.length} dishes.
              </Text>{' '}
              Students swipe on dishes; each dish groups similar menu items (tap the gold dish label to regroup or rename).
            </Text>
          </View>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search dishes… (wings, orange chicken)"
            placeholderTextColor={colors.mute}
            autoCorrect={false}
            clearButtonMode="while-editing"
            style={styles.input}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 8 }}>
            {(['all', 'featured', 'not'] as const).map((s) => (
              <Chip key={s} on={show === s} onPress={() => setShow(s)} label={s === 'all' ? 'All' : s === 'featured' ? '★ Featured' : 'Not featured'} />
            ))}
            <View style={{ width: 1, backgroundColor: colors.line, marginHorizontal: 4 }} />
            {['entree', 'side', 'dessert', 'drink', 'plain_side'].map((c) => (
              <Chip
                key={c}
                on={cats.includes(c)}
                onPress={() => setCats((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))}
                label={CATEGORY_LABEL[c]!}
              />
            ))}
          </ScrollView>
          <Text style={styles.small}>{filtered.length} dishes · most served first · tap ★ to feature</Text>
          {list.isLoading && <Loading />}
          {list.error && <Text style={styles.error}>{(list.error as Error).message}</Text>}
        </View>
      }
      renderItem={({ item: i }) => (
        <View style={styles.item}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                setFeatured.mutate({ foodIds: [i.food_id], featured: !i.featured });
              }}
              hitSlop={8}
              accessibilityLabel={i.featured ? 'Unstar' : 'Star'}
            >
              <Text style={{ fontSize: 26, color: i.featured ? colors.gold : colors.line }}>★</Text>
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[styles.name, i.featured && { fontWeight: '600' }]}>
                {i.name}
              </Text>
              <Text style={styles.small}>
                {CATEGORY_LABEL[i.category]} · {i.days_served ? `${i.days_served} days` : `last ${i.last_seen ?? '—'}`}
                {i.likes > 0 && ` · ${i.likes} ♥`}
              </Text>
              {i.dish_id && (
                <Pressable onPress={() => setGrouping(grouping === i.food_id ? null : i.food_id)} style={styles.dishTag}>
                  <Text style={{ color: colors.gold, fontSize: 12 }}>🍽 {i.dish_name} ▾</Text>
                </Pressable>
              )}
            </View>
          </View>
          {grouping === i.food_id && i.dish_id && <GroupEditor item={i} dishes={dishes} onDone={() => setGrouping(null)} />}
        </View>
      )}
    />
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, on && styles.chipOn]}>
      <Text style={{ color: on ? colors.white : colors.mute, fontSize: 12 }}>{label}</Text>
    </Pressable>
  );
}

/** Move a menu item to another dish, start a new dish, or rename its dish. */
function GroupEditor({
  item,
  dishes,
  onDone,
}: {
  item: CurateItem;
  dishes: { id: string; name: string; members: number }[];
  onDone: () => void;
}) {
  const setDish = useSetFoodDish();
  const rename = useRenameDish();
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [renameTo, setRenameTo] = useState(item.dish_name ?? '');
  const matches = dishes.filter((d) => d.id !== item.dish_id && d.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12);
  const error = setDish.error ?? rename.error;

  return (
    <View style={styles.editor}>
      <Text style={styles.small}>Rename "{item.dish_name}" (affects every item in it)</Text>
      <View style={styles.formRow}>
        <TextInput value={renameTo} onChangeText={setRenameTo} style={[styles.input, { flex: 1, marginBottom: 0 }]} />
        <Pressable
          onPress={() => renameTo.trim() && renameTo !== item.dish_name && rename.mutate({ dishId: item.dish_id!, name: renameTo }, { onSuccess: onDone })}
          style={styles.secondary}
        >
          <Text style={styles.name}>Rename</Text>
        </Pressable>
      </View>

      <Text style={[styles.small, { marginTop: 12 }]}>Move "{item.name}" into another dish</Text>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Search dishes…"
        placeholderTextColor={colors.mute}
        autoCorrect={false}
        style={[styles.input, { marginTop: 6 }]}
      />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {matches.map((d) => (
          <Pressable key={d.id} onPress={() => setDish.mutate({ foodId: item.food_id, dishId: d.id }, { onSuccess: onDone })} style={styles.chip}>
            <Text style={{ color: colors.text, fontSize: 13 }}>
              {d.name} <Text style={{ color: colors.mute }}>({d.members})</Text>
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={[styles.formRow, { marginTop: 12 }]}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="…or start a new dish named"
          placeholderTextColor={colors.mute}
          style={[styles.input, { flex: 1, marginBottom: 0 }]}
        />
        <Pressable
          onPress={() => newName.trim() && setDish.mutate({ foodId: item.food_id, newName }, { onSuccess: onDone })}
          style={[styles.secondary, { backgroundColor: colors.terp, borderColor: colors.terp }]}
        >
          <Text style={[styles.name, { color: colors.white }]}>Move</Text>
        </Pressable>
      </View>
      {error && <Text style={styles.error}>{(error as Error).message}</Text>}
    </View>
  );
}

// ── New foods: categorize (and optionally star) what the scraper just found ──

function NewFoods() {
  const queue = useReviewQueue(true);
  const setCategory = useSetCategory();
  const setFeatured = useSetFeatured();
  const [starred, setStarred] = useState<Set<string>>(new Set());

  return (
    <FlatList
      data={queue.data ?? []}
      keyExtractor={(f) => f.food_id}
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
      ListHeaderComponent={
        <View>
          <Text style={[styles.mute, { marginBottom: 8 }]}>
            Dishes the scraper hasn't seen before. The highlighted button is the rules' guess; tap the right category. Tap ★
            first if it deserves a spot on the front page.
          </Text>
          {queue.isLoading && <Loading />}
          {queue.error && <Text style={styles.error}>{(queue.error as Error).message}</Text>}
          {queue.data?.length === 0 && <Done label="Queue is empty" />}
        </View>
      }
      renderItem={({ item: f }) => {
        const isStarred = starred.has(f.food_id);
        return (
          <View style={styles.item}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
              <Pressable
                hitSlop={8}
                accessibilityLabel="Feature"
                onPress={() => {
                  Haptics.selectionAsync();
                  setFeatured.mutate({ foodIds: [f.food_id], featured: !isStarred });
                  setStarred((s) => {
                    const n = new Set(s);
                    if (isStarred) n.delete(f.food_id);
                    else n.add(f.food_id);
                    return n;
                  });
                }}
              >
                <Text style={{ fontSize: 26, color: isStarred ? colors.gold : colors.line }}>★</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { fontWeight: '500' }]}>{f.name}</Text>
                <Text style={styles.small}>
                  {f.stations.join(', ')} · served {f.times_served}× · first seen {f.first_seen}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {CHOICES.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setCategory.mutate({ foodId: f.food_id, category: c });
                  }}
                  style={[styles.choice, f.category_auto === c && styles.choiceGuess]}
                >
                  <Text style={{ color: f.category_auto === c ? colors.white : colors.mute, fontSize: 14 }}>{CATEGORY_LABEL[c]}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        );
      }}
    />
  );
}

// ── Reports: reported chat posts ─────────────────────────────────────────────

function Reports() {
  const reported = useReportedChat(true);
  const resolve = useResolveReport();

  return (
    <FlatList
      data={reported.data ?? []}
      keyExtractor={(r) => String(r.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 10 }}
      onRefresh={() => reported.refetch()}
      refreshing={reported.isRefetching}
      ListHeaderComponent={
        <View>
          <Text style={[styles.mute, { marginBottom: 8 }]}>
            Chat posts people reported. Three reports hide a post automatically. Reports should be handled within a day.
          </Text>
          {reported.isLoading && <Loading />}
          {reported.error && <Text style={styles.error}>{(reported.error as Error).message}</Text>}
          {resolve.error && <Text style={styles.error}>{(resolve.error as Error).message}</Text>}
          {reported.data?.length === 0 && <Done label="No reports" />}
        </View>
      }
      renderItem={({ item: r }) => (
        <View style={styles.item}>
          <Text style={styles.small}>
            {r.reports} report{r.reports > 1 ? 's' : ''} · {r.hidden ? 'hidden for everyone' : 'still visible'} · posted{' '}
            {new Date(r.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </Text>
          <Text style={[styles.name, { marginTop: 6, lineHeight: 21 }]}>{r.body}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            {(
              [
                ['remove', 'Remove'],
                ['ban', 'Remove + ban'],
                ['keep', 'Keep'],
              ] as const
            ).map(([action, label]) => (
              <Pressable
                key={action}
                disabled={resolve.isPending}
                onPress={() => {
                  Haptics.selectionAsync();
                  resolve.mutate({ id: r.id, action });
                }}
                style={({ pressed }) => [
                  styles.resolve,
                  action === 'remove' && { backgroundColor: colors.terp, borderColor: colors.terp },
                  action === 'ban' && { borderColor: colors.terp },
                  (pressed || resolve.isPending) && { opacity: 0.6 },
                ]}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: action === 'remove' ? '600' : '400',
                    color: action === 'remove' ? colors.white : action === 'ban' ? colors.terp : colors.mute,
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    />
  );
}

function Done({ label }: { label: string }) {
  return (
    <View style={[styles.item, { alignItems: 'center', paddingVertical: 24 }]}>
      <Text style={{ fontSize: 36 }}>✅</Text>
      <Text style={[styles.name, { fontWeight: '600', marginTop: 8 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: colors.card, borderRadius: radius.md, padding: 4, marginHorizontal: 16, marginTop: 8 },
  tab: { flex: 1, borderRadius: radius.sm, paddingVertical: 8, alignItems: 'center' },
  tabOn: { backgroundColor: colors.terp },
  tabText: { color: colors.mute, fontSize: 14, fontWeight: '500' },
  mute: { color: colors.mute, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mute, fontSize: 12, marginTop: 2 },
  error: { color: colors.terp, marginTop: 8 },
  name: { color: colors.text, fontSize: 15 },
  banner: {
    backgroundColor: 'rgba(255,210,0,0.1)',
    borderColor: 'rgba(255,210,0,0.3)',
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 12,
    marginBottom: 10,
  },
  input: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 15,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 8,
  },
  chip: { borderColor: colors.line, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  chipOn: { borderColor: colors.terp, backgroundColor: 'rgba(226,24,51,0.15)' },
  item: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, marginBottom: 8 },
  dishTag: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,210,0,0.15)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 6,
  },
  editor: { borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 12, paddingTop: 12 },
  formRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  secondary: { borderColor: colors.line, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 14, justifyContent: 'center' },
  choice: { borderColor: colors.line, borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 7 },
  choiceGuess: { backgroundColor: colors.terp, borderColor: colors.terp },
  resolve: { flex: 1, borderColor: colors.line, borderWidth: 1, borderRadius: radius.sm, paddingVertical: 9, alignItems: 'center' },
});
