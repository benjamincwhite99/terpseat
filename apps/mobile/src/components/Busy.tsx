import { StyleSheet, Text, View } from 'react-native';
import type { HallBusy } from '../lib/data';

const GREEN = '#34C759';
const AMBER = '#FFB020';
const RED = '#FF453A';

/** Live level wins; without one, color by the typical %. */
function tone(b: HallBusy): string {
  const level = b.live?.level ?? (b.pct === null ? 1 : b.pct < 40 ? 1 : b.pct < 70 ? 2 : 3);
  return level === 1 ? GREEN : level === 2 ? AMBER : RED;
}

/** Nothing worth showing: no live reading and the hall is usually empty (closed) now. */
const hidden = (b?: HallBusy): b is undefined => !b || (!b.live && !b.pct);

/** "~44%" pill for a hall header. */
export function BusyPill({ busy }: { busy?: HallBusy }) {
  if (hidden(busy)) return null;
  const color = tone(busy);
  return (
    <View
      style={[styles.pill, { borderColor: color }]}
      accessibilityLabel={`${busy.live?.label ?? 'Usually'} ${busy.pct !== null ? `${busy.pct}% full` : ''}`}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.pillText, { color }]}>{busy.pct !== null ? `~${busy.pct}%` : busy.live?.label}</Text>
    </View>
  );
}

/** One line under a hall: the live level from UMD, then the typical % for this time. */
export function BusyLine({ busy, light }: { busy?: HallBusy; light?: boolean }) {
  if (hidden(busy)) return null;
  const parts = [
    busy.live ? `${busy.live.label} right now` : null,
    busy.pct !== null ? `usually ~${busy.pct}% full at this time` : null,
  ].filter(Boolean);
  const text = parts.join(' · ');
  return (
    <View style={styles.line}>
      <View style={[styles.dot, { backgroundColor: light ? '#fff' : tone(busy) }]} />
      <Text style={[styles.lineText, light && { color: 'rgba(255,255,255,0.9)' }]} numberOfLines={2}>
        {text.charAt(0).toUpperCase() + text.slice(1)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillText: { fontSize: 12, fontWeight: '700' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 },
  lineText: { flex: 1, color: '#9A9AA3', fontSize: 13 },
});
