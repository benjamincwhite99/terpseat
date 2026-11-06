import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { SignInCard } from './SignInCard';
import { colors, radius } from '../lib/theme';

/** The first thing a signed-out user sees: the app stays locked until they sign in. */
export function SignInScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.ink }}>
      <LinearGradient
        colors={['rgba(226,24,51,0.35)', 'transparent']}
        style={StyleSheet.absoluteFill}
        end={{ x: 0.5, y: 0.6 }}
        pointerEvents="none"
      />
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} bounces={false}>
          <View style={styles.top}>
            <Image source={require('../../assets/icon.png')} style={styles.icon} />
            <Text style={styles.title}>
              Terps<Text style={{ color: colors.terp }}>Eat</Text>
            </Text>
            <Text style={styles.tagline}>Know which dining hall has your favorites, every day.</Text>
            <View style={styles.points}>
              {[
                ['♥', 'Swipe on dishes you love'],
                ['🍽️', 'See the best hall for every meal'],
                ['🔔', 'Get a heads-up when your faves are served'],
              ].map(([icon, text]) => (
                <View key={text} style={styles.point}>
                  <Text style={styles.pointIcon}>{icon}</Text>
                  <Text style={styles.pointText}>{text}</Text>
                </View>
              ))}
            </View>
          </View>
          <SignInCard title="Get started" body="Sign in to save your favorites. It takes one tap." />
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'space-between', padding: 20, gap: 32 },
  top: { alignItems: 'center', paddingTop: 48 },
  icon: { width: 88, height: 88, borderRadius: 20 },
  title: { color: colors.text, fontSize: 40, fontWeight: '800', letterSpacing: -1, marginTop: 18 },
  tagline: { color: colors.mute, fontSize: 17, textAlign: 'center', marginTop: 8, lineHeight: 23, maxWidth: 300 },
  points: { alignSelf: 'stretch', gap: 14, marginTop: 36, paddingHorizontal: 12 },
  point: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pointIcon: { width: 28, textAlign: 'center', fontSize: 20, color: colors.terp },
  pointText: { color: colors.text, fontSize: 16, flex: 1 },
});
