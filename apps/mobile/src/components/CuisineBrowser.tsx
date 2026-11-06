import { useMemo, useState } from 'react';
import { LayoutAnimation, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { groupByCuisine, type SignatureSet, type SwipeMap } from '@terpseat/shared';
import { DishImage } from './DishImage';
import { useSetSignature, useSwipe, useUnswipe, type DeckDish } from '../lib/data';
import { colors, radius } from '../lib/theme';

/**
 * "Browse by cuisine", below the swipe deck: drop-downs (Chicken, Pasta,
 * Chinese & Asian, Indian…) listing every dish, so students can pick what they
 * like without swiping. ♥ likes a dish; ★ makes it a signature dish, which is
 * what the morning heads-up is about.
 */
export function CuisineBrowser({
  userId,
  dishes,
  swipes,
  signatures,
}: {
  userId: string;
  dishes: DeckDish[];
  swipes: SwipeMap;
  signatures: SignatureSet;
}) {
  const groups = useMemo(() => groupByCuisine(dishes), [dishes]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const swipe = useSwipe(userId);
  const unswipe = useUnswipe(userId);
  const setSignature = useSetSignature(userId);

  const toggleGroup = (id: string) => {
    Haptics.selectionAsync();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const toggleLike = (id: string) => {
    if (swipes.get(id) === true) {
      Haptics.selectionAsync();
      unswipe.mutate(id);
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      swipe.mutate({ dishId: id, liked: true });
    }
  };

  const toggleStar = (id: string) => {
    const on = !signatures.has(id);
    if (on) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.selectionAsync();
    setSignature.mutate({ key: id, on });
  };

  return (
    <View style={styles.wrap}>
      <Text style={styles.h2}>Browse by cuisine</Text>
      <Text style={styles.note}>
        <Text style={{ color: colors.terp }}>♥</Text> what you like. <Text style={{ color: colors.gold }}>★</Text> the dishes
        worth the walk: you'll get a morning heads-up when they're served.
      </Text>
      <View style={styles.group}>
        {groups.map(({ cuisine, dishes: list }, gi) => {
          const isOpen = open.has(cuisine.id);
          const liked = list.filter((d) => swipes.get(d.dish_id) === true).length;
          const starred = list.filter((d) => signatures.has(d.dish_id)).length;
          return (
            <View key={cuisine.id} style={gi > 0 && styles.divider}>
              <Pressable
                onPress={() => toggleGroup(cuisine.id)}
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                style={({ pressed }) => [styles.header, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}
              >
                <Text style={styles.emoji}>{cuisine.emoji}</Text>
                <Text style={styles.label}>{cuisine.label}</Text>
                <Text style={styles.count}>
                  {starred > 0 && <Text style={{ color: colors.gold }}>★ {starred}  </Text>}
                  {liked > 0 ? <Text style={{ color: colors.terp }}>♥ {liked}</Text> : list.length}
                </Text>
                <Text style={[styles.chevron, isOpen && { transform: [{ rotate: '90deg' }] }]}>›</Text>
              </Pressable>
              {isOpen &&
                list.map((d) => {
                  const like = swipes.get(d.dish_id);
                  const sig = signatures.has(d.dish_id);
                  return (
                    <View key={d.dish_id} style={styles.row}>
                      <DishImage
                        name={d.name}
                        category={d.category}
                        imageUrl={d.image_url}
                        style={{ width: 40, height: 40, borderRadius: radius.sm }}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={styles.name}>
                          {d.name}
                        </Text>
                        {like === false && <Text style={styles.small}>You passed on this</Text>}
                      </View>
                      <Pressable
                        onPress={() => toggleLike(d.dish_id)}
                        hitSlop={6}
                        accessibilityLabel={like === true ? `Unlike ${d.name}` : `Like ${d.name}`}
                        accessibilityState={{ selected: like === true }}
                        style={[styles.toggle, like === true && styles.heartOn]}
                      >
                        <Text style={{ color: like === true ? colors.white : colors.mute, fontSize: 17 }}>
                          {like === true ? '♥' : '♡'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => toggleStar(d.dish_id)}
                        hitSlop={6}
                        accessibilityLabel={sig ? `Remove ${d.name} from signature dishes` : `Make ${d.name} a signature dish`}
                        accessibilityState={{ selected: sig }}
                        style={[styles.toggle, sig && styles.starOn]}
                      >
                        <Text style={{ color: sig ? colors.ink : colors.mute, fontSize: 17 }}>{sig ? '★' : '☆'}</Text>
                      </Pressable>
                    </View>
                  );
                })}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  h2: { color: colors.text, fontSize: 22, fontWeight: '700' },
  note: { color: colors.mute, fontSize: 13, lineHeight: 18, marginTop: 4, marginBottom: 12 },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  divider: { borderTopColor: 'rgba(255,255,255,0.06)', borderTopWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  emoji: { fontSize: 22, width: 28, textAlign: 'center' },
  label: { flex: 1, color: colors.text, fontSize: 16, fontWeight: '500' },
  count: { color: colors.mute, fontSize: 14 },
  chevron: { color: colors.mute, fontSize: 20, fontWeight: '600', width: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 56,
    paddingRight: 14,
    paddingVertical: 8,
    borderTopColor: 'rgba(255,255,255,0.04)',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  name: { color: colors.text, fontSize: 15 },
  small: { color: colors.mute, fontSize: 12, marginTop: 1 },
  toggle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  heartOn: { backgroundColor: colors.terp },
  starOn: { backgroundColor: colors.gold },
});
