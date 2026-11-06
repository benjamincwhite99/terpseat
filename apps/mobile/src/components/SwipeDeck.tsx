import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { creditLine } from '@terpseat/shared';
import type { DeckFood } from '../lib/data';
import { DishImage } from './DishImage';
import { colors, radius } from '../lib/theme';

const THRESHOLD = 110;
/** Fling speed (px/ms) that counts as a swipe even short of the threshold. */
const VELOCITY = 0.6;
const OFFSCREEN = 600;
const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;

const CATEGORY_LABEL: Record<string, string> = {
  entree: 'Entrée',
  side: 'Side',
  plain_side: 'Plain side',
  dessert: 'Dessert',
  drink: 'Drink',
  topping: 'Topping',
};

/**
 * Two stacked cards: drag the top one (or tap the buttons) to like or pass.
 * Same behavior as the web app's SwipeDeck.
 */
export function SwipeDeck({
  cards,
  round,
  enterFrom,
  onSwipe,
  onUndo,
}: {
  cards: DeckFood[];
  /** Bumped on every swipe and undo, so a card that loops back remounts fresh. */
  round: number;
  /** After an undo, the card flies back in from the side it left. */
  enterFrom?: -1 | 1;
  onSwipe: (card: DeckFood, liked: boolean) => void;
  onUndo?: () => void;
}) {
  const top = cards[0];
  const next = cards[1];
  // The top card registers its fling here so the buttons below can trigger it.
  const fling = useRef<(liked: boolean) => void>(undefined);
  const leaving = useRef(false);
  if (!top) return null;

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        {next && next.dish_id !== top.dish_id && <Card key={`${next.dish_id}:${round}:behind`} card={next} behind />}
        <TopCard
          key={`${top.dish_id}:${round}`}
          card={top}
          enterFrom={enterFrom}
          flingRef={fling}
          leavingRef={leaving}
          onSwipe={(liked) => onSwipe(top, liked)}
        />
      </View>
      <View style={styles.buttons}>
        <Pressable
          accessibilityLabel="Dislike"
          onPress={() => fling.current?.(false)}
          style={({ pressed }) => [styles.bigButton, styles.nopeButton, pressed && styles.pressed]}
        >
          <Text style={[styles.buttonIcon, { color: colors.terp }]}>✕</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Undo last swipe"
          disabled={!onUndo}
          onPress={() => {
            if (leaving.current) return;
            Haptics.selectionAsync();
            onUndo?.();
          }}
          style={({ pressed }) => [styles.undoButton, pressed && styles.pressed]}
        >
          <Text style={[styles.undoIcon, { color: onUndo ? colors.gold : 'rgba(255,255,255,0.2)' }]}>↺</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Like"
          onPress={() => fling.current?.(true)}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <LinearGradient colors={[colors.terp, colors.terpDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.bigButton}>
            <Text style={[styles.buttonIcon, { color: colors.white }]}>♥</Text>
          </LinearGradient>
        </Pressable>
      </View>
    </View>
  );
}

function TopCard({
  card,
  enterFrom,
  flingRef,
  leavingRef,
  onSwipe,
}: {
  card: DeckFood;
  enterFrom?: -1 | 1;
  flingRef: { current: ((liked: boolean) => void) | undefined };
  leavingRef: { current: boolean };
  onSwipe: (liked: boolean) => void;
}) {
  const x = useRef(new Animated.Value(enterFrom ? enterFrom * OFFSCREEN : 0)).current;
  // The pan handlers are created once, so they read the latest callback through a ref.
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;
  // Which side of the threshold the drag is on, so crossing it ticks once.
  const zone = useRef<-1 | 0 | 1>(0);

  const springBack = () => Animated.spring(x, { toValue: 0, stiffness: 400, damping: 30, mass: 1, useNativeDriver: true }).start();

  const fling = (liked: boolean) => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.timing(x, { toValue: liked ? OFFSCREEN : -OFFSCREEN, duration: 250, useNativeDriver: true }).start(() =>
      onSwipeRef.current(liked),
    );
  };
  flingRef.current = fling;

  useEffect(() => {
    leavingRef.current = false;
    if (enterFrom) Animated.spring(x, { toValue: 0, stiffness: 300, damping: 28, mass: 1, useNativeDriver: true }).start();
  }, []);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_, g) => {
        if (leavingRef.current) return;
        x.setValue(g.dx);
        const z = g.dx > THRESHOLD ? 1 : g.dx < -THRESHOLD ? -1 : 0;
        if (z !== zone.current && z !== 0) Haptics.selectionAsync();
        zone.current = z;
      },
      onPanResponderRelease: (_, g) => {
        zone.current = 0;
        if (leavingRef.current) return;
        if (g.dx > THRESHOLD || g.vx > VELOCITY) flingRef.current?.(true);
        else if (g.dx < -THRESHOLD || g.vx < -VELOCITY) flingRef.current?.(false);
        else springBack();
      },
      onPanResponderTerminate: () => {
        zone.current = 0;
        if (!leavingRef.current) springBack();
      },
    }),
  ).current;

  const rotate = x.interpolate({ inputRange: [-200, 200], outputRange: ['-14deg', '14deg'] });
  const yum = x.interpolate({ inputRange: [20, THRESHOLD], outputRange: [0, 1], extrapolate: 'clamp' });
  const nope = x.interpolate({ inputRange: [-THRESHOLD, -20], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <Animated.View
      {...pan.panHandlers}
      style={[StyleSheet.absoluteFill, { transform: [{ translateX: x }, { rotate }] }]}
      accessibilityActions={[
        { name: 'like', label: 'Like' },
        { name: 'dislike', label: 'Dislike' },
      ]}
      onAccessibilityAction={(e) => fling(e.nativeEvent.actionName === 'like')}
    >
      <Card card={card}>
        <Animated.Text style={[styles.stamp, styles.yum, { opacity: yum }]}>YUM</Animated.Text>
        <Animated.Text style={[styles.stamp, styles.nope, { opacity: nope }]}>NOPE</Animated.Text>
      </Card>
    </Animated.View>
  );
}

function Card({ card, behind, children }: { card: DeckFood; behind?: boolean; children?: ReactNode }) {
  return (
    <View style={[styles.card, behind && styles.behind]} pointerEvents={behind ? 'none' : 'auto'}>
      <DishImage
        name={card.name}
        category={card.category}
        imageUrl={card.image_url}
        style={FILL}
        emojiSize={120}
      />
      {/* Darken the bottom so text stays readable over any photo. */}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.6)', '#000']}
        locations={[0.3, 0.65, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {children}
      {card.previous !== undefined && (
        <View style={styles.previousWrap} pointerEvents="none">
          <Text style={styles.previous}>{card.previous ? '♥ You liked this' : '✕ You passed on this'}</Text>
        </View>
      )}
      <View style={styles.info} pointerEvents="none">
        <Text style={styles.category}>{(CATEGORY_LABEL[card.category] ?? card.category).toUpperCase()}</Text>
        <Text style={styles.name} numberOfLines={3}>
          {card.name}
        </Text>
        {card.where && (
          <Text style={styles.where} numberOfLines={2}>
            Today · {card.where}
          </Text>
        )}
        <Text style={styles.meta}>
          {[
            card.days_served != null && `Served ${card.days_served} days in the last 2 months`,
            card.likes > 0 && `${card.likes} Terps love it`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {card.diet_tags.length > 0 && (
          <View style={styles.tags}>
            {card.diet_tags.map((d) => (
              <Text key={d} style={styles.tag}>
                {d}
              </Text>
            ))}
          </View>
        )}
        {card.image_url && card.image_credit && (
          <Text style={styles.credit} numberOfLines={1}>
            {creditLine(card.image_credit)} · stock photo
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...FILL,
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'flex-end',
  },
  behind: { transform: [{ scale: 0.95 }], opacity: 0.6 },
  stamp: {
    position: 'absolute',
    top: 24,
    zIndex: 10,
    fontSize: 26,
    fontWeight: '900',
    borderWidth: 4,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  yum: { left: 20, color: '#4ADE80', borderColor: '#4ADE80', transform: [{ rotate: '-12deg' }] },
  nope: { right: 20, color: colors.terp, borderColor: colors.terp, transform: [{ rotate: '12deg' }] },
  previousWrap: { position: 'absolute', top: 20, left: 0, right: 0, alignItems: 'center' },
  previous: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    fontWeight: '500',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  info: { padding: 22 },
  category: {
    alignSelf: 'flex-start',
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.8,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: 'hidden',
    marginBottom: 10,
  },
  name: { color: colors.white, fontSize: 30, fontWeight: '700', lineHeight: 34 },
  where: {
    alignSelf: 'flex-start',
    color: colors.gold,
    fontSize: 12,
    backgroundColor: 'rgba(255,210,0,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
    marginTop: 10,
  },
  meta: { color: 'rgba(255,255,255,0.7)', fontSize: 12, marginTop: 8 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  tag: {
    color: '#4ADE80',
    fontSize: 12,
    borderColor: 'rgba(34,197,94,0.4)',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  credit: { color: 'rgba(255,255,255,0.5)', fontSize: 10, marginTop: 8 },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, paddingTop: 18, paddingBottom: 8 },
  bigButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nopeButton: { backgroundColor: colors.card, borderColor: 'rgba(255,255,255,0.08)', borderWidth: 1 },
  undoButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.card,
    borderColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
  },
  buttonIcon: { fontSize: 28, fontWeight: '700' },
  undoIcon: { fontSize: 22, fontWeight: '700' },
  pressed: { transform: [{ scale: 0.9 }] },
});
