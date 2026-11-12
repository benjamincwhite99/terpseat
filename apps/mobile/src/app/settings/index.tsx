import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { SearchSheet } from '../../components/SearchSheet';
import { Disclosure, Group, IconTile, Note, Row, SwitchRow } from '../../components/ui';
import {
  useFavorites,
  useFoodFavorite,
  useHalls,
  useProfile,
  useReportedChat,
  useSetSignature,
  useUnblockAll,
  useUnswipe,
  useUpdateProfile,
  type Profile,
} from '../../lib/data';
import { ALLERGENS, allergenLabel, DIETS } from '../../lib/format';
import { disablePush, enablePush, usePushPermission } from '../../lib/push';
import { deleteMyAccount, SignInCancelled, signOut, useSession } from '../../lib/session';
import { colors, radius } from '../../lib/theme';

/** "Vegan, Halal-friendly" / "None"; long lists collapse to "Dairy +3". */
function summarize(labels: string[], none: string) {
  if (labels.length === 0) return none;
  if (labels.length <= 2) return labels.join(', ');
  return `${labels[0]} +${labels.length - 1}`;
}

export default function SettingsScreen() {
  const { session } = useSession();
  const userId = session?.user.id;
  const profile = useProfile(userId).data;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.ink }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}>
        <Text style={styles.h1}>Settings</Text>
        {!session || !userId || !profile ? (
          <ActivityIndicator color={colors.mute} style={{ marginTop: 40 }} />
        ) : (
          <>
            <ProfileCard profile={profile} email={session.user.email} />
            <Food userId={userId} profile={profile} />
            <Notifications userId={userId} profile={profile} />
            <Favorites userId={userId} />
            {profile.is_admin && <AdminLink />}
            <Account email={session.user.email} provider={session.user.app_metadata.provider} />
          </>
        )}

        <Group title="About">
          <Row label="Privacy Policy" chevron onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/privacy')} />
          <Row label="Terms of Use" chevron onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/terms')} />
          <Row label="Help & support" chevron onPress={() => WebBrowser.openBrowserAsync('https://www.terpseat.com/support')} />
          <Row label="Photo credits" chevron onPress={() => router.push('/settings/credits')} />
          <Row label="Contact us" chevron onPress={() => Linking.openURL('mailto:benjamincwhite99@gmail.com?subject=TerpsEat')} />
        </Group>
      </ScrollView>
    </SafeAreaView>
  );
}

function ProfileCard({ profile, email }: { profile: Profile; email?: string }) {
  const name = profile.display_name || email || 'Terp';
  return (
    <View style={styles.profile}>
      <LinearGradient colors={[colors.terp, colors.terpDark]} style={styles.avatar}>
        <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
      </LinearGradient>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={styles.profileName}>
          {profile.display_name || 'Terp'}
        </Text>
        {email && (
          <Text numberOfLines={1} style={styles.profileEmail}>
            {email}
          </Text>
        )}
      </View>
    </View>
  );
}

function Food({ userId, profile }: { userId: string; profile: Profile }) {
  const update = useUpdateProfile(userId);
  const halls = useHalls().data ?? [];
  const toggle = (field: 'diet_prefs' | 'hidden_allergens' | 'hidden_halls', value: string, on: boolean) => {
    const cur = profile[field];
    update.mutate({ [field]: on ? [...new Set([...cur, value])] : cur.filter((v) => v !== value) });
  };
  const shownHalls = halls.filter((h) => !profile.hidden_halls.includes(h.id));

  return (
    <Group title="Food" footer="Allergy filters use UMD's labels. Always double-check at the station.">
      <Disclosure
        icon={<IconTile color="#16A34A" glyph="🌱" />}
        label="Diet"
        summary={summarize(DIETS.filter((d) => profile.diet_prefs.includes(d.id)).map((d) => d.label), 'Everything')}
      >
        {DIETS.map((d) => (
          <SwitchRow key={d.id} label={d.label} on={profile.diet_prefs.includes(d.id)} onChange={(on) => toggle('diet_prefs', d.id, on)} />
        ))}
      </Disclosure>
      <Disclosure
        icon={<IconTile color="#F97316" glyph="⚠️" />}
        label="Allergies"
        summary={summarize(ALLERGENS.filter((a) => profile.hidden_allergens.includes(a)).map(allergenLabel), 'None')}
      >
        <Note>Hide dishes that contain:</Note>
        {ALLERGENS.map((a) => (
          <SwitchRow
            key={a}
            label={allergenLabel(a)}
            on={profile.hidden_allergens.includes(a)}
            onChange={(on) => toggle('hidden_allergens', a, on)}
          />
        ))}
      </Disclosure>
      <Disclosure
        icon={<IconTile color="#2563EB" glyph="🏛️" />}
        label="Dining halls"
        summary={
          halls.length === 0 ? '' : shownHalls.length === halls.length ? 'All' : summarize(shownHalls.map((h) => h.short_name), 'None')
        }
      >
        <Note>Turn off halls you never go to.</Note>
        {halls.map((h) => {
          const on = !profile.hidden_halls.includes(h.id);
          return (
            <SwitchRow
              key={h.id}
              label={h.name}
              on={on}
              // Keep at least one hall.
              disabled={on && shownHalls.length === 1}
              onChange={(show) => toggle('hidden_halls', h.id, !show)}
            />
          );
        })}
      </Disclosure>
    </Group>
  );
}

const DIGEST_HOURS = [7, 8, 9, 10, 11];

function Notifications({ userId, profile }: { userId: string; profile: Profile }) {
  const qc = useQueryClient();
  const update = useUpdateProfile(userId);
  const [permission, setPermission] = usePushPermission();
  const [busy, setBusy] = useState(false);
  const on = profile.notify_enabled && permission === 'granted';

  const toggle = async (want: boolean) => {
    setBusy(true);
    try {
      if (want) {
        await enablePush();
        setPermission('granted');
      } else {
        await disablePush(userId);
      }
      await qc.invalidateQueries({ queryKey: ['profile', userId] });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (want && permission === 'denied') {
        Alert.alert('Notifications are off', message, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]);
      } else {
        Alert.alert("Couldn't change notifications", message);
      }
      if (want) setPermission('denied');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Group
      title="Notifications"
      footer={
        permission === 'denied'
          ? 'Notifications are turned off for TerpsEat in the iPhone Settings app.'
          : 'One notification on days your ★ signature dishes are served: the best pick for each meal.'
      }
    >
      <Row
        icon={<IconTile color="#F59E0B" glyph="🔔" />}
        label="Morning heads-up"
        right={
          busy || permission === undefined ? (
            <ActivityIndicator color={colors.mute} />
          ) : (
            <Switch value={on} onValueChange={toggle} trackColor={{ true: colors.terp }} accessibilityLabel="Morning heads-up" />
          )
        }
      />
      {on && (
        <Row
          label="Send at"
          right={
            <View style={styles.segment}>
              {DIGEST_HOURS.map((h) => (
                <Pressable
                  key={h}
                  onPress={() => update.mutate({ notify_hour: h })}
                  style={[styles.segmentItem, profile.notify_hour === h && styles.segmentOn]}
                >
                  <Text style={[styles.segmentText, profile.notify_hour === h && { color: colors.white, fontWeight: '600' }]}>
                    {h}am
                  </Text>
                </Pressable>
              ))}
            </View>
          }
        />
      )}
    </Group>
  );
}

function Favorites({ userId }: { userId: string }) {
  const faves = useFavorites(userId);
  const unswipe = useUnswipe(userId);
  const unfavorite = useFoodFavorite(userId);
  const setSignature = useSetSignature(userId);
  const [searching, setSearching] = useState(false);
  const list = faves.data ?? [];

  const remove = (key: string) =>
    key.startsWith('food:') ? unfavorite.mutate({ foodId: key.slice(5), on: false }) : unswipe.mutate(key);

  return (
    <Group title="Favorites" footer="★ Signature dishes are the ones your morning heads-up is about.">
      <Disclosure icon={<IconTile color={colors.terp} glyph="♥" />} label="Your favorites" summary={faves.data ? list.length : ''}>
        {list.length === 0 && <Note>Nothing yet. Go swipe!</Note>}
        {list.map((f) => (
          <View key={f.key} style={styles.fave}>
            <Pressable
              onPress={() => {
                Haptics.selectionAsync();
                setSignature.mutate({ key: f.key, on: !f.signature });
              }}
              hitSlop={8}
              accessibilityLabel={f.signature ? `Remove ${f.name} from signature dishes` : `Make ${f.name} a signature dish`}
              accessibilityState={{ selected: f.signature }}
            >
              <Text style={{ color: f.signature ? colors.gold : colors.mute, fontSize: 18 }}>{f.signature ? '★' : '☆'}</Text>
            </Pressable>
            <Text numberOfLines={1} style={styles.faveName}>
              {f.name}
            </Text>
            <Pressable onPress={() => remove(f.key)} hitSlop={8}>
              <Text style={styles.remove}>Remove</Text>
            </Pressable>
          </View>
        ))}
      </Disclosure>
      <Row icon={<IconTile color="#52525B" glyph="⌕" />} label="Add from the full menu" tint={colors.terp} onPress={() => setSearching(true)} />
      <SearchSheet userId={userId} visible={searching} onClose={() => setSearching(false)} />
    </Group>
  );
}

function AdminLink() {
  const reports = useReportedChat(true).data?.length ?? 0;
  return (
    <Group title="Admin" footer={reports > 0 ? 'The Terms promise reports are reviewed within 24 hours.' : undefined}>
      <Row
        icon={<IconTile color="#7C3AED" glyph="★" />}
        label="Admin"
        detail={reports > 0 ? `${reports} report${reports === 1 ? '' : 's'}` : undefined}
        chevron
        onPress={() => router.push('/settings/admin')}
      />
    </Group>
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
    <Group title="Account">
      <Row label={email ?? 'Signed in'} detail={via} />
      <Row label={unblock.isPending ? 'Unblocking…' : 'Unblock chat authors'} disabled={unblock.isPending} onPress={unblockAll} />
      <Row
        label="Sign out"
        onPress={async () => {
          await signOut();
          queryClient.clear();
        }}
      />
      <Row label={deleting ? 'Deleting…' : 'Delete account'} destructive disabled={deleting} onPress={confirmDelete} />
    </Group>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5, marginTop: 8, marginBottom: 8 },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: 14,
    marginTop: 8,
  },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.white, fontSize: 22, fontWeight: '700' },
  profileName: { color: colors.text, fontSize: 17, fontWeight: '600' },
  profileEmail: { color: colors.mute, fontSize: 14, marginTop: 2 },
  segment: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 8, padding: 2 },
  segmentItem: { paddingHorizontal: 7, paddingVertical: 5, borderRadius: 6 },
  segmentOn: { backgroundColor: 'rgba(255,255,255,0.16)' },
  segmentText: { color: colors.mute, fontSize: 13 },
  fave: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingLeft: 58, paddingRight: 16 },
  faveName: { flex: 1, color: colors.text, fontSize: 15 },
  remove: { color: colors.mute, fontSize: 13, fontWeight: '500' },
});
