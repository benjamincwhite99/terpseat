import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { levelForXp, levelProgress } from '@terpseat/shared';
import { statsQuery } from '../lib/data';
import { onXpMayHaveChanged } from '../lib/xp-events';
import { colors, radius } from '../lib/theme';

/** Wait for a burst of swipes to finish so they add up to one popup. */
const SETTLE_MS = 900;
const SHOW_MS = 3200;

interface Gain {
  from: number;
  to: number;
  id: number;
}

/**
 * "+12 XP" popup that slides down from the top with the level bar filling up.
 * Amounts come from my_stats, so it always agrees with Stats, and re-rating a
 * dish doesn't fake a gain. Same logic as the web app's XpToast.
 */
export function XpToast({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const base = useRef<number | undefined>(undefined);
  const [gain, setGain] = useState<Gain>();
  const slide = useRef(new Animated.Value(0)).current;

  // Baseline XP, so the first gain has a "before".
  useEffect(() => {
    base.current = undefined;
    qc.fetchQuery({ ...statsQuery(userId), staleTime: 60_000 })
      .then((s) => (base.current ??= s.xp))
      .catch(() => {});
  }, [userId, qc]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const { xp } = await qc.fetchQuery({ ...statsQuery(userId), staleTime: 0 });
        const before = base.current;
        base.current = xp;
        if (before === undefined || xp <= before) return; // undo / no change: stay quiet
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setGain((g) => ({ from: before, to: xp, id: (g?.id ?? 0) + 1 }));
      } catch {
        /* offline: skip the popup */
      }
    };
    const off = onXpMayHaveChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(check, SETTLE_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [userId, qc]);

  // Slide in on each gain; auto-hide, restarting the clock on a new gain.
  useEffect(() => {
    if (!gain) return;
    Animated.spring(slide, { toValue: 1, useNativeDriver: true, stiffness: 260, damping: 24, mass: 1 }).start();
    const t = setTimeout(hide, SHOW_MS);
    return () => clearTimeout(t);
  }, [gain?.id]);

  const hide = () => Animated.timing(slide, { toValue: 0, duration: 220, useNativeDriver: true }).start();

  if (!gain) return null;
  const translateY = slide.interpolate({ inputRange: [0, 1], outputRange: [-140, 0] });
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.wrap, { top: insets.top + 6, opacity: slide, transform: [{ translateY }] }]}
      accessibilityLiveRegion="polite"
    >
      <Pressable
        onPress={() => {
          hide();
          router.navigate('/stats');
        }}
        style={styles.toast}
      >
        <GainBody key={gain.id} gain={gain} />
      </Pressable>
    </Animated.View>
  );
}

/** Bar grows from the old XP to the new; on a level-up it fills, then starts the new level. */
function GainBody({ gain }: { gain: Gain }) {
  const before = levelProgress(gain.from);
  const after = levelProgress(gain.to);
  const leveledUp = levelForXp(gain.to) > levelForXp(gain.from);
  const frac = (p: { into: number; span: number }) => Math.min(1, p.into / p.span);
  const width = useRef(new Animated.Value(frac(before))).current;
  const [phase, setPhase] = useState<'grow' | 'new'>('grow');

  useEffect(() => {
    const grow = Animated.timing(width, {
      toValue: leveledUp ? 1 : frac(after),
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    grow.start(({ finished }) => {
      if (!finished || !leveledUp) return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPhase('new');
      width.setValue(0);
      Animated.timing(width, { toValue: frac(after), duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    });
    return () => grow.stop();
  }, []);

  const shown = phase === 'new' ? after : before;
  return (
    <>
      <View style={styles.head}>
        <Text style={styles.amount}>+{gain.to - gain.from} XP</Text>
        <Text numberOfLines={1} style={[styles.level, phase === 'new' && { color: colors.text, fontWeight: '600' }]}>
          {phase === 'new' ? `🎉 Level up! Level ${after.level} · ${after.title}` : `Level ${shown.level} · ${shown.title}`}
        </Text>
      </View>
      <View style={styles.track}>
        <Animated.View
          style={[styles.fill, { width: width.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
        />
      </View>
      <Text style={styles.next}>
        {leveledUp && phase === 'grow' ? 'Leveling up…' : `${after.toNext} XP to level ${after.level + 1}`}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, zIndex: 100 },
  toast: {
    backgroundColor: 'rgba(26,26,29,0.97)',
    borderColor: 'rgba(255,210,0,0.3)',
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  amount: { color: colors.gold, fontSize: 18, fontWeight: '700' },
  level: { flexShrink: 1, color: colors.mute, fontSize: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.4)', overflow: 'hidden', marginTop: 8 },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.gold },
  next: { color: colors.mute, fontSize: 11, marginTop: 6 },
});
