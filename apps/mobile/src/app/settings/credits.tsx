import { FlatList, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { creditLine } from '@terpseat/shared';
import { DishImage } from '../../components/DishImage';
import { Bone, Shimmer } from '../../components/Skeleton';
import { usePhotoCredits } from '../../lib/data';
import { colors, radius } from '../../lib/theme';

/** Attribution for every dish photo (required by CC BY / BY-SA). */
export default function CreditsScreen() {
  const credits = usePhotoCredits();
  const list = credits.data ?? [];
  return (
    <FlatList
      data={list}
      keyExtractor={(c) => c.imageUrl}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      ListHeaderComponent={
        <Text style={styles.lead}>
          Dish photos are representative stock images, not photos of UMD's food. Thanks to these photographers for sharing
          their work under free licenses.
        </Text>
      }
      ListEmptyComponent={
        credits.isLoading ? (
          <Shimmer label="Loading credits">
            <View style={{ gap: 8 }}>
              {Array.from({ length: 8 }, (_, i) => (
                <Bone key={i} height={56} r={radius.md} />
              ))}
            </View>
          </Shimmer>
        ) : credits.error ? (
          <Text style={{ color: colors.terp }}>{(credits.error as Error).message}</Text>
        ) : undefined
      }
      renderItem={({ item: c, index }) => (
        <View style={[styles.row, index === 0 && styles.first, index === list.length - 1 && styles.last]}>
          <DishImage name={c.dish} imageUrl={c.imageUrl} style={{ width: 40, height: 40, borderRadius: 8 }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.dish}>{c.dish}</Text>
            <Text style={styles.small}>
              {c.credit?.landing_url ? (
                <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(c.credit!.landing_url!)}>
                  {c.credit.title || 'Photo'}
                </Text>
              ) : (
                c.credit?.title
              )}
              {c.credit && ' · '}
              {c.credit?.license_url ? (
                <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync(c.credit!.license_url!)}>
                  {creditLine(c.credit)}
                </Text>
              ) : (
                creditLine(c.credit)
              )}
            </Text>
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  lead: { color: colors.mute, fontSize: 14, lineHeight: 20, marginBottom: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.card,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomColor: colors.line,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  first: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg, borderBottomWidth: 0 },
  dish: { color: colors.text, fontSize: 15, fontWeight: '500' },
  small: { color: colors.mute, fontSize: 12, marginTop: 2 },
  link: { textDecorationLine: 'underline' },
});
