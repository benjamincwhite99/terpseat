import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { SignInCancelled, signInWithApple, signInWithGoogle } from '../lib/session';
import { colors, radius } from '../lib/theme';

const BUTTON_HEIGHT = 50;

export function SignInCard({ title, body }: { title: string; body: string }) {
  const [busy, setBusy] = useState<'apple' | 'google' | null>(null);
  const [error, setError] = useState<string>();

  const run = (which: 'apple' | 'google', fn: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(which);
    setError(undefined);
    try {
      await fn();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      if (!(e instanceof SignInCancelled)) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>

      {Platform.OS === 'ios' && (
        <View style={styles.buttonGap} pointerEvents={busy ? 'none' : 'auto'}>
          {busy === 'apple' ? (
            <View style={[styles.google, { justifyContent: 'center' }]}>
              <ActivityIndicator color="#000" />
            </View>
          ) : (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={radius.md}
              style={{ height: BUTTON_HEIGHT, width: '100%' }}
              onPress={run('apple', signInWithApple)}
            />
          )}
        </View>
      )}

      <Pressable
        onPress={run('google', signInWithGoogle)}
        disabled={busy !== null}
        style={({ pressed }) => [styles.google, styles.buttonGap, pressed && { opacity: 0.85 }]}
      >
        {busy === 'google' ? (
          <ActivityIndicator color="#000" />
        ) : (
          <>
            <Image source={require('../../assets/google-g.svg')} style={{ width: 18, height: 18 }} />
            <Text style={styles.googleText}>Continue with Google</Text>
          </>
        )}
      </Pressable>

      {error && <Text style={styles.error}>{error}</Text>}

      <Text style={styles.legal}>
        By continuing you agree to the{' '}
        <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/terms')}>
          Terms
        </Text>{' '}
        and{' '}
        <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/privacy')}>
          Privacy Policy
        </Text>
        .
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: 20 },
  title: { color: colors.text, fontSize: 18, fontWeight: '600' },
  body: { color: colors.mute, fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 6 },
  buttonGap: { marginTop: 10 },
  google: {
    height: BUTTON_HEIGHT,
    borderRadius: radius.md,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  googleText: { color: '#000', fontSize: 17, fontWeight: '600' },
  error: { color: colors.terp, fontSize: 13, marginTop: 10 },
  legal: { color: colors.mute, fontSize: 12, textAlign: 'center', marginTop: 14 },
  link: { textDecorationLine: 'underline' },
});
