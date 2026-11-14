import { useMemo, useState } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  dedupeByDish,
  groupKey,
  isShown,
  isSignature,
  passesFilters,
  rankRows,
  sortMeals,
  tierOf,
  titleOf,
  type Filters,
  type MenuRow,
  type SignatureSet,
  type SwipeMap,
} from '@terpseat/shared';
import { colors, radius } from '../lib/theme';
import { SwipeToRemove } from './SwipeToRemove';

/**
 * An upcoming day's menus: first which of your favorites are on, meal by meal and where,
 * then every hall's menu by meal (picks first, the rest behind "Full menu").
 */
export function DayAhead({
  rows,
  curated,
  swipes,
  signatures,
  filters,
  dayName,
  onRemove,
}: {
  rows: MenuRow[];
  curated: boolean;
  swipes: SwipeMap;
  signatures: SignatureSet;
  filters: Filters;
  /** "Saturday", for empty states. */
  dayName: string;
  onRemove?: (key: string) => void;
}) {
  const meals = useMemo(() => sortMeals(rows.map((r) => r.meal)), [rows]);
  const halls = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of rows) byId.set(r.hall_id, r.hall);
    return [...byId].map(([id, name]) => ({ id, name }));
  }, [rows]);
  const [open, setOpen] = useState<Set<string>>(new Set());

  // Your favorites per meal, each with the halls serving it.
  const faves = useMemo(
    () =>
      meals
        .map((meal) => {
          const byKey = new Map<string, { row: MenuRow; halls: string[] }>();
          for (const r of rows) {
            if (r.meal !== meal || !passesFilters(r, filters) || tierOf(r, swipes) !== 'liked') continue;
            const k = groupKey(r);
            const e = byKey.get(k) ?? { row: r, halls: [] };
            if (!e.halls.includes(r.hall)) e.halls.push(r.hall);
            byKey.set(k, e);
          }
          const list = [...byKey.values()].sort(
            (a, b) =>
              Number(isSignature(b.row, signatures)) - Number(isSignature(a.row, signatures)) ||
              titleOf(a.row).localeCompare(titleOf(b.row)),
          );
          return { meal, list };
        })
        .filter((m) => m.list.length > 0),
    [rows, meals, filters, swipes, signatures],
  );

  const toggle = (id: string) => {
    Haptics.selectionAsync();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  return (
    <>
      <Text style={styles.h2}>Your favorites</Text>
      <View style={[styles.card, { marginBottom: 24, overflow: 'hidden' }]}>
        {faves.length === 0 ? (
          <Text style={[styles.mute, { padding: 16 }]}>None of your favorites are on the menu {dayName}.</Text>
        ) : (
          faves.map(({ meal, list }, i) => (
            <View key={meal} style={i > 0 && styles.divider}>
              <Text style={styles.mealLabel}>{meal}</Text>
              {list.map(({ row, halls: where }) => {
                const sig = isSignature(row, signatures);
                return (
                  <SwipeToRemove key={groupKey(row)} enabled={!!onRemove} onRemove={() => onRemove?.(groupKey(row))}>
                    <View style={styles.faveRow}>
                      <Text style={[styles.mark, { color: sig ? colors.gold : colors.terp }]}>{sig ? '★' : '♥'}</Text>
                      <Text numberOfLines={1} style={styles.faveName}>
                        {titleOf(row)}
                      </Text>
                      <Text numberOfLines={1} style={styles.where}>
                        {where.join(', ')}
                      </Text>
                    </View>
                  </SwipeToRemove>
                );
              })}
            </View>
          ))
        )}
      </View>

      {halls.map(({ id, name }) => {
        const hallRows = rows.filter((r) => r.hall_id === id);
        const isOpen = open.has(id);
        return (
          <View key={id} style={[styles.card, { marginBottom: 12, overflow: 'hidden' }]}>
            <Pressable
              onPress={() => toggle(id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              style={({ pressed }) => [styles.hallHeader, pressed && { opacity: 0.7 }]}
            >
              <Text style={[styles.chevron, isOpen && { transform: [{ rotate: '90deg' }] }]}>›</Text>
              <Text numberOfLines={1} style={styles.hallName}>
                {name}
              </Text>
              <Text style={styles.small}>{sortMeals(hallRows.map((r) => r.meal)).join(' · ')}</Text>
            </Pressable>
            {isOpen && (
              <View style={styles.hallBody}>
                {sortMeals(hallRows.map((r) => r.meal)).map((meal) => (
                  <HallMeal
                    key={meal}
                    meal={meal}
                    rows={hallRows.filter((r) => r.meal === meal)}
                    curated={curated}
                    swipes={swipes}
                    signatures={signatures}
                    filters={filters}
                    onRemove={onRemove}
                  />
                ))}
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}

function HallMeal({
  meal,
  rows,
  curated,
  swipes,
  signatures,
  filters,
  onRemove,
}: {
  meal: string;
  rows: MenuRow[];
  curated: boolean;
  swipes: SwipeMap;
  signatures: SignatureSet;
  filters: Filters;
  onRemove?: (key: string) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const picks = rankRows(
    dedupeByDish(
      rows.filter((r) => passesFilters(r, filters) && isShown(r, curated, swipes) && tierOf(r, swipes) !== 'disliked'),
    ),
    swipes,
  ).sort((a, b) => Number(isSignature(b, signatures)) - Number(isSignature(a, signatures)));
  const pickKeys = new Set(picks.map(groupKey));
  const rest = [...new Set(rows.filter((r) => !pickKeys.has(groupKey(r))).map(titleOf))];

  return (
    <View style={{ marginTop: 12 }}>
      <Text style={styles.mealLabelInHall}>{meal}</Text>
      {picks.map((r) => {
        const liked = tierOf(r, swipes) === 'liked';
        const sig = isSignature(r, signatures);
        return (
          <SwipeToRemove key={groupKey(r)} enabled={liked && !!onRemove} onRemove={() => onRemove?.(groupKey(r))}>
            <View style={styles.pickRow}>
              <Text numberOfLines={1} style={styles.pickName}>
                {sig ? (
                  <Text style={{ color: colors.gold }}>★ </Text>
                ) : (
                  liked && <Text style={{ color: colors.terp }}>♥ </Text>
                )}
                {titleOf(r)}
              </Text>
              <Text numberOfLines={1} style={styles.small}>
                {r.station}
              </Text>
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
          <Text style={[styles.small, { marginTop: 8, fontSize: 14 }]}>
            {showFull ? 'Hide full menu' : `Full menu · ${rest.length} more`}
          </Text>
        </Pressable>
      )}
      {showFull && <Text style={[styles.mute, { marginTop: 6, lineHeight: 21 }]}>{rest.join(' · ')}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  h2: { color: colors.text, fontSize: 20, fontWeight: '600', marginBottom: 10 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
  mute: { color: colors.mute, fontSize: 15 },
  small: { color: colors.mute, fontSize: 12 },
  divider: {
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  mealLabel: {
    color: colors.mute,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  faveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  mark: { fontSize: 15, width: 16, textAlign: 'center' },
  faveName: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '600' },
  where: { color: colors.mute, fontSize: 13, maxWidth: '45%' },
  hallHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  chevron: { color: colors.mute, fontSize: 22, width: 12, fontWeight: '600' },
  hallName: { flex: 1, color: colors.text, fontSize: 18, fontWeight: '600' },
  hallBody: {
    borderTopColor: colors.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  mealLabelInHall: {
    color: colors.gold,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  pickRow: {
    paddingVertical: 9,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pickName: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
