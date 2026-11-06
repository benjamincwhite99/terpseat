import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { SignInCard } from '../components/SignInCard';
import { useUnblockAll } from '../lib/data';
import { deleteMyAccount, SignInCancelled, signOut, useSession } from '../lib/session';
import { colors, radius } from '../lib/theme';

export default function SettingsScreen() {
  const { session, loading } = useSession();

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.ink }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
        <Text style={styles.h1}>Settings</Text>
        {loading ? (
          <ActivityIndicator color={colors.mute} style={{ marginTop: 40 }} />
        ) : session ? (
          <Account email={session.user.email} provider={session.user.app_metadata.provider} />
        ) : (
          <SignInCard title="Sign in to TerpsEat" body="Save the dishes you love and see where they're served today." />
        )}

        <Text style={styles.groupTitle}>About</Text>
        <View style={styles.group}>
          <Row label="Privacy Policy" onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/privacy')} />
          <Divider />
          <Row label="Terms of Use" onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/terms')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Account({ email, provider }: { email?: string; provider?: string }) {
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const unblock = useUnblockAll();
  const unblockAll = () =>
    unblock.mutate(undefined, {
      onSuccess: (n) => Alert.alert('Unblocked', `Unblocked ${n} ${n === 1 ? 'person' : 'people'} in the chat.`),
      onError: (e) => Alert.alert("Couldn't unblock", (e as Error).message),
    });

  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      "This permanently erases your favorites, check-ins, ratings, stats and chat posts. It can't be undone.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete forever',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteMyAccount();
              queryClient.clear();
            } catch (e) {
              if (e instanceof SignInCancelled) return;
              Alert.alert('Could not delete your account', e instanceof Error ? e.message : String(e));
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );

  const via = provider === 'apple' ? 'Apple' : provider === 'google' ? 'Google' : undefined;

  return (
    <>
      <Text style={styles.groupTitle}>Account</Text>
      <View style={styles.group}>
        <View style={styles.row}>
          <Text style={styles.rowLabel} numberOfLines={1}>
            {email ?? 'Signed in'}
          </Text>
          {via && <Text style={styles.rowDetail}>{via}</Text>}
        </View>
        <Divider />
        <Row label={unblock.isPending ? 'Unblocking…' : 'Unblock chat authors'} disabled={unblock.isPending} onPress={unblockAll} />
        <Divider />
        <Row
          label="Sign out"
          onPress={async () => {
            await signOut();
            queryClient.clear();
          }}
        />
        <Divider />
        <Row label={deleting ? 'Deleting…' : 'Delete account'} destructive disabled={deleting} onPress={confirmDelete} />
      </View>
    </>
  );
}

function Row({
  label,
  onPress,
  destructive,
  disabled,
}: {
  label: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: 'rgba(255,255,255,0.04)' }]}
    >
      <Text style={[styles.rowLabel, destructive && { color: colors.terp }, disabled && { opacity: 0.5 }]}>{label}</Text>
    </Pressable>
  );
}

const Divider = () => <View style={styles.divider} />;

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5, marginTop: 8, marginBottom: 16 },
  groupTitle: {
    color: colors.mute,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginTop: 24,
    marginBottom: 6,
    marginLeft: 16,
  },
  group: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 },
  rowLabel: { color: colors.text, fontSize: 16, flexShrink: 1 },
  rowDetail: { color: colors.mute, fontSize: 15, marginLeft: 12 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginLeft: 16 },
});
