import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../lib/theme';

/** Placeholder for tabs not ported from the web app yet. */
export function ComingSoon({ title, body }: { title: string; body: string }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.ink, paddingHorizontal: 16 }}>
      <Text style={{ color: colors.text, fontSize: 32, fontWeight: '700', marginTop: 8 }}>{title}</Text>
      <View style={{ marginTop: 16, backgroundColor: colors.card, borderRadius: 16, padding: 20 }}>
        <Text style={{ color: colors.mute, fontSize: 15, lineHeight: 21 }}>{body}</Text>
      </View>
    </SafeAreaView>
  );
}
