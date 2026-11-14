import { useRef, type ReactNode } from 'react';
import { Animated, Dimensions, PanResponder, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors } from '../lib/theme';

/** How far right the row must be dragged before letting go removes it. */
const THRESHOLD = 96;

/**
 * A menu row the user can drag right to un-favorite. A red "Remove" strip shows behind it;
 * past the threshold it buzzes once, and letting go slides the row out and calls `onRemove`.
 * VoiceOver users get the same thing as a "Remove from favorites" action.
 * With `enabled` false it's just the row.
 */
export function SwipeToRemove({
  enabled,
  onRemove,
  children,
}: {
  enabled: boolean;
  onRemove: () => void;
  children: ReactNode;
}) {
  const x = useRef(new Animated.Value(0)).current;
  const armed = useRef(false);
  const onRemoveRef = useRef(onRemove);
  onRemoveRef.current = onRemove;

  const pan = useRef(
    PanResponder.create({
      // Only claim clearly horizontal, rightward drags so vertical scrolling still works.
      onMoveShouldSetPanResponder: (_, g) => g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const dx = Math.max(0, g.dx);
        x.setValue(dx);
        const past = dx > THRESHOLD;
        if (past !== armed.current) {
          armed.current = past;
          if (past) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        }
      },
      onPanResponderRelease: (_, g) => {
        const remove = g.dx > THRESHOLD || (g.dx > THRESHOLD / 2 && g.vx > 0.8);
        armed.current = false;
        if (!remove) {
          Animated.spring(x, {
            toValue: 0,
            stiffness: 400,
            damping: 30,
            mass: 1,
            useNativeDriver: true,
          }).start();
          return;
        }
        Animated.timing(x, {
          toValue: Dimensions.get('window').width,
          duration: 180,
          useNativeDriver: true,
        }).start(() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onRemoveRef.current();
          // The row stays mounted (now without its ♥), so bring it back into place.
          x.setValue(0);
        });
      },
      onPanResponderTerminate: () => {
        armed.current = false;
        Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  if (!enabled) return <>{children}</>;

  const labelOpacity = x.interpolate({
    inputRange: [0, THRESHOLD * 0.6, THRESHOLD],
    outputRange: [0, 0.6, 1],
  });
  return (
    <View
      accessibilityActions={[{ name: 'remove', label: 'Remove from favorites' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'remove' && onRemove()}
    >
      <Animated.View style={[StyleSheet.absoluteFill, styles.behind, { opacity: labelOpacity }]}>
        <Text style={styles.label}>♡ Remove</Text>
      </Animated.View>
      <Animated.View {...pan.panHandlers} style={{ backgroundColor: colors.card, transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  behind: {
    backgroundColor: colors.terp,
    justifyContent: 'center',
    paddingLeft: 16,
  },
  label: { color: colors.white, fontSize: 15, fontWeight: '700' },
});
