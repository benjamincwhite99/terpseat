import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type DimensionValue, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius } from '../lib/theme';

/**
 * Loading placeholders shaped like the real content. Every bone inside one
 * <Shimmer> shares a single animation, so the highlight sweeps across the
 * whole screen in sync instead of each shape pulsing on its own.
 */
const Sweep = createContext<Animated.Value | null>(null);

export function Shimmer({ children, label = 'Loading', style }: { children: ReactNode; label?: string; style?: ViewStyle }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce) return;
      loop = Animated.loop(
        Animated.timing(t, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      );
      loop.start();
    });
    return () => loop?.stop();
  }, [t]);
  return (
    <Sweep.Provider value={t}>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={style}>
        {children}
      </View>
    </Sweep.Provider>
  );
}

/** One placeholder shape. `onCard` uses a lighter base for shapes inside a card. */
export function Bone({
  width = '100%',
  height,
  r = radius.sm,
  onCard = false,
  style,
}: {
  width?: DimensionValue;
  height: number;
  r?: number;
  onCard?: boolean;
  style?: ViewStyle;
}) {
  const t = useContext(Sweep);
  const translateX = t?.interpolate({ inputRange: [0, 1], outputRange: [-300, 300] }) ?? 0;
  return (
    <View
      style={[
        { width, height, borderRadius: r, overflow: 'hidden', backgroundColor: onCard ? colors.line : colors.card },
        style,
      ]}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { width: 300, transform: [{ translateX }] }]}>
        <LinearGradient
          colors={['transparent', 'rgba(255,255,255,0.07)', 'transparent']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

const card: ViewStyle = {
  backgroundColor: colors.card,
  borderColor: colors.line,
  borderWidth: StyleSheet.hairlineWidth,
  borderRadius: radius.lg,
};

/** Hero card, three trending tiles and a few halls (the first one open). */
export function TodaySkeleton() {
  return (
    <Shimmer label="Loading today's menus">
      <View style={[card, { padding: 20, gap: 12, marginBottom: 24 }]}>
        <Bone onCard width={110} height={14} />
        <Bone onCard width={190} height={26} />
        <Bone onCard width="80%" height={14} />
      </View>
      <Bone width={170} height={22} style={{ marginBottom: 10 }} />
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 24 }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[card, { flex: 1, overflow: 'hidden' }]}>
            <Bone onCard height={80} r={0} />
            <View style={{ padding: 12, gap: 8 }}>
              <Bone onCard height={14} />
              <Bone onCard width={40} height={12} />
            </View>
          </View>
        ))}
      </View>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[card, { marginBottom: 12 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
            <Bone onCard width={16} height={16} r={8} />
            <Bone onCard height={18} style={{ flex: 1 }} width="auto" />
            <Bone onCard width={56} height={14} />
          </View>
          {i === 0 && (
            <View style={{ borderTopColor: colors.line, borderTopWidth: StyleSheet.hairlineWidth, padding: 16, gap: 14 }}>
              {[0, 1].map((j) => (
                <View key={j} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Bone onCard width={44} height={44} r={radius.md} />
                  <View style={{ flex: 1, gap: 8 }}>
                    <Bone onCard width="65%" height={15} />
                    <Bone onCard width="35%" height={12} />
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      ))}
    </Shimmer>
  );
}

/** One big card and the three round buttons under it. */
export function SwipeSkeleton() {
  return (
    <Shimmer label="Loading dishes" style={{ flex: 1 }}>
      <View style={[card, { flex: 1, borderRadius: radius.xl, justifyContent: 'flex-end', padding: 22, gap: 10 }]}>
        <Bone onCard width={70} height={20} r={999} />
        <Bone onCard width="75%" height={30} />
        <Bone onCard width="55%" height={14} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 24, paddingTop: 18, paddingBottom: 8 }}>
        <Bone width={64} height={64} r={32} />
        <Bone width={44} height={44} r={22} />
        <Bone width={64} height={64} r={32} />
      </View>
    </Shimmer>
  );
}
