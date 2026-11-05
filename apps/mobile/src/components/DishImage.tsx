import { useState } from 'react';
import { Text, View, type ImageStyle } from 'react-native';
import { Image } from 'expo-image';
import { dishEmoji } from '@terpseat/shared';
import { photoSrc } from '../lib/photos';
import { colors } from '../lib/theme';

/** Dish photo when we have one, emoji otherwise (or if the photo fails). Fades in over a card-colored base. */
export function DishImage({
  name,
  category,
  imageUrl,
  style,
  emojiSize = 22,
}: {
  name: string;
  category?: string;
  imageUrl?: string | null;
  style: ImageStyle;
  emojiSize?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (imageUrl && !failed) {
    return (
      <Image
        source={photoSrc(imageUrl, 480)}
        accessibilityLabel={name}
        contentFit="cover"
        transition={250}
        cachePolicy="memory-disk"
        onError={() => setFailed(true)}
        style={[{ backgroundColor: colors.line }, style]}
      />
    );
  }
  return (
    <View style={[{ alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.05)' }, style as object]}>
      <Text style={{ fontSize: emojiSize }} accessibilityElementsHidden>
        {dishEmoji(name, category)}
      </Text>
    </View>
  );
}
