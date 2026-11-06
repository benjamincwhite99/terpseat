import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { dishEmoji } from '@terpseat/shared';
import { Bone, Shimmer } from './Skeleton';
import {
  useFoodFavorite,
  useSearchFoods,
  useSetSignature,
  useSignatures,
  useSwipe,
  useSwipes,
  useUnswipe,
  type SearchResult,
} from '../lib/data';
import { colors, radius } from '../lib/theme';

/**
 * Search everything UMD has served lately. Hearting a curated dish swipes it
 * right; hearting anything else saves it as a favorite, so it counts on Today
 * all the same. ★ makes it a signature dish (the morning heads-up names those).
 */
export function SearchSheet({ userId, visible, onClose }: { userId: string; visible: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const results = useSearchFoods(query);
  const swipes = useSwipes(userId).data;
  const swipe = useSwipe(userId);
  const unswipe = useUnswipe(userId);
  const favorite = useFoodFavorite(userId);
  const signatures = useSignatures(userId).data;
  const setSignature = useSetSignature(userId);

  const keyOf = (r: SearchResult) => r.dish_id ?? `food:${r.food_id}`;
  const isLiked = (r: SearchResult) => (swipes ? swipes.get(keyOf(r)) === true : r.liked);
  const toggle = (r: SearchResult) => {
    const on = !isLiked(r);
    if (on) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.selectionAsync();
    if (r.dish_id) {
      if (on) swipe.mutate({ dishId: r.dish_id, liked: true });
      else unswipe.mutate(r.dish_id);
    } else {
      favorite.mutate({ foodId: r.food_id!, on });
    }
  };

  const toggleStar = (r: SearchResult) => {
    const on = !signatures?.has(keyOf(r));
    if (on) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else Haptics.selectionAsync();
    setSignature.mutate({ key: keyOf(r), on });
  };

  const q = query.trim();
  const list = q.length >= 2 ? (results.data ?? []) : [];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.bar}>
          <View style={styles.field}>
            <Text style={styles.icon}>⌕</Text>
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="Search every dish UMD serves"
              placeholderTextColor={colors.mute}
              returnKeyType="search"
              autoCorrect={false}
              clearButtonMode="while-editing"
              style={styles.input}
            />
          </View>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.done}>Done</Text>
          </Pressable>
        </View>

        {q.length < 2 ? (
          <Text style={styles.hint}>
            Love something that isn't in the swipe deck? Find it here and tap ♡ to see it on Today. Tap ☆ to make it a signature
            dish and get a morning heads-up whenever it's served.
          </Text>
        ) : results.isLoading ? (
          <Shimmer label="Searching">
            <View style={{ padding: 16, gap: 8 }}>
              {[0, 1, 2, 3].map((i) => (
                <Bone key={i} height={56} r={radius.md} />
              ))}
            </View>
          </Shimmer>
        ) : list.length === 0 ? (
          <Text style={styles.hint}>Nothing served lately matches "{q}".</Text>
        ) : (
          <FlatList
            data={list}
            keyExtractor={keyOf}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
            renderItem={({ item: r, index }) => {
              const liked = isLiked(r);
              const sig = !!signatures?.has(keyOf(r));
              return (
                <Pressable
                  onPress={() => toggle(r)}
                  accessibilityLabel={liked ? `Remove ${r.name} from favorites` : `Add ${r.name} to favorites`}
                  style={({ pressed }) => [
                    styles.row,
                    index === 0 && styles.first,
                    index === list.length - 1 && styles.last,
                    pressed && { backgroundColor: 'rgba(255,255,255,0.04)' },
                  ]}
                >
                  <Text style={{ fontSize: 24 }}>{dishEmoji(r.name, r.category)}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={styles.name}>
                      {r.name}
                    </Text>
                    <Text style={styles.small}>
                      Served {r.days_served} {r.days_served === 1 ? 'day' : 'days'} lately
                    </Text>
                  </View>
                  <View style={[styles.heart, liked && styles.heartOn]}>
                    <Text style={{ color: liked ? colors.white : colors.mute, fontSize: 18 }}>{liked ? '♥' : '♡'}</Text>
                  </View>
                  <Pressable
                    onPress={() => toggleStar(r)}
                    hitSlop={6}
                    accessibilityLabel={sig ? `Remove ${r.name} from signature dishes` : `Make ${r.name} a signature dish`}
                    accessibilityState={{ selected: sig }}
                    style={[styles.heart, sig && { backgroundColor: colors.gold }]}
                  >
                    <Text style={{ color: sig ? colors.ink : colors.mute, fontSize: 18 }}>{sig ? '★' : '☆'}</Text>
                  </Pressable>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.ink },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: 12,
  },
  icon: { color: colors.mute, fontSize: 18 },
  input: { flex: 1, height: 44, color: colors.text, fontSize: 16 },
  done: { color: colors.terp, fontSize: 16, fontWeight: '600' },
  hint: { color: colors.mute, fontSize: 14, lineHeight: 20, textAlign: 'center', paddingHorizontal: 28, paddingTop: 40 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomColor: 'rgba(255,255,255,0.06)',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  name: { color: colors.text, fontSize: 15 },
  small: { color: colors.mute, fontSize: 12, marginTop: 2 },
  heart: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  heartOn: { backgroundColor: colors.terp },
});
