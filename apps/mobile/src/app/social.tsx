import { useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { Bone, Shimmer } from '../components/Skeleton';
import {
  useAcceptChatTerms,
  useChatAction,
  useChatFeed,
  useFlagChat,
  useLikeChat,
  usePostChat,
  useProfile,
  type ChatMessage,
} from '../lib/data';
import { useSession } from '../lib/session';
import { colors, radius } from '../lib/theme';

const MAX = 280;

/** One anonymous campus feed. Posts show only the author's level. Same RPCs and rules as the web app. */
export default function SocialScreen() {
  const userId = useSession().session?.user.id;
  const profile = useProfile(userId).data;

  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      {!userId || !profile ? (
        <View style={{ padding: 16 }}>
          <Text style={styles.h1}>Social</Text>
          <FeedSkeleton />
        </View>
      ) : !profile.chat_terms_at ? (
        <ChatRules userId={userId} />
      ) : (
        <Feed isAdmin={profile.is_admin} />
      )}
    </SafeAreaView>
  );
}

function Feed({ isAdmin }: { isAdmin: boolean }) {
  const feed = useChatFeed(true);
  const post = usePostChat();
  const [draft, setDraft] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const messages = feed.data?.pages.flat() ?? [];
  const text = draft.trim();

  const send = () => {
    if (!text || post.isPending) return;
    post.mutate(text, {
      onSuccess: () => {
        setDraft('');
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      },
    });
  };
  const refresh = async () => {
    setRefreshing(true);
    await feed.refetch();
    setRefreshing(false);
  };

  return (
    <FlatList
      data={messages}
      keyExtractor={(m) => String(m.id)}
      contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 8 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.mute} />}
      onEndReached={() => feed.hasNextPage && !feed.isFetchingNextPage && feed.fetchNextPage()}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <View style={{ marginBottom: 8 }}>
          <Text style={styles.h1}>Social</Text>
          <Text style={styles.subtitle}>Anonymous. Only your level is shown.</Text>
          <View style={styles.composer}>
            <TextInput
              value={draft}
              onChangeText={(t) => setDraft(t.slice(0, MAX))}
              placeholder="What's going on at the dining halls?"
              placeholderTextColor={colors.mute}
              multiline
              maxLength={MAX}
              style={styles.input}
              accessibilityLabel="Message"
            />
            <View style={styles.composerBar}>
              <Text style={[styles.small, draft.length > MAX - 20 && { color: colors.gold }]}>
                {draft.length}/{MAX}
              </Text>
              {post.error && (
                <Text numberOfLines={1} style={[styles.small, { flex: 1, color: colors.terp }]}>
                  {(post.error as Error).message}
                </Text>
              )}
              <Pressable
                onPress={send}
                disabled={!text || post.isPending}
                style={({ pressed }) => [styles.postButton, (!text || post.isPending) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}
              >
                {post.isPending ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.postText}>Post</Text>}
              </Pressable>
            </View>
          </View>
          {feed.isLoading && <FeedSkeleton />}
          {feed.error && <Text style={{ color: colors.terp }}>Couldn't load the chat: {(feed.error as Error).message}</Text>}
          {feed.data && messages.length === 0 && <Text style={styles.empty}>No posts yet. Say what's good today!</Text>}
        </View>
      }
      renderItem={({ item }) => <Message m={item} isAdmin={isAdmin} />}
      ListFooterComponent={feed.isFetchingNextPage ? <ActivityIndicator color={colors.mute} style={{ marginTop: 12 }} /> : undefined}
    />
  );
}

function Message({ m, isAdmin }: { m: ChatMessage; isAdmin: boolean }) {
  const action = useChatAction();
  const flag = useFlagChat();
  const like = useLikeChat();

  const flagIt = (a: 'report' | 'block') =>
    flag.mutate(
      { id: m.id, action: a },
      {
        onSuccess: () =>
          Alert.alert(
            a === 'report' ? 'Post reported' : 'Author blocked',
            a === 'report'
              ? "It's hidden for you, and we'll review it within 24 hours."
              : "You won't see posts from this person anymore. You can undo this in Settings.",
          ),
        onError: (e) => Alert.alert(`Couldn't ${a} that post`, (e as Error).message),
      },
    );

  // Everyone can report or block others' posts; authors delete their own; admins moderate.
  const openMenu = () => {
    const options: { label: string; destructive?: boolean; run: () => void }[] = m.mine
      ? [{ label: 'Delete post', destructive: true, run: () => action.mutate({ id: m.id, action: 'remove' }) }]
      : [
          { label: 'Report post', destructive: true, run: () => flagIt('report') },
          { label: 'Block author', run: () => flagIt('block') },
          ...(isAdmin
            ? [
                { label: 'Admin: remove', destructive: true, run: () => action.mutate({ id: m.id, action: 'remove' as const }) },
                { label: 'Admin: remove + ban', destructive: true, run: () => action.mutate({ id: m.id, action: 'ban' as const }) },
              ]
            : []),
        ];
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [...options.map((o) => o.label), 'Cancel'],
          cancelButtonIndex: options.length,
          destructiveButtonIndex: options.flatMap((o, i) => (o.destructive ? [i] : [])),
        },
        (i) => options[i]?.run(),
      );
    } else {
      Alert.alert('Post options', undefined, [
        ...options.map((o) => ({ text: o.label, onPress: o.run, style: o.destructive ? ('destructive' as const) : undefined })),
        { text: 'Cancel', style: 'cancel' as const },
      ]);
    }
  };

  return (
    <View style={[styles.message, m.mine && styles.mine]}>
      <View style={styles.messageHead}>
        <Text style={styles.level}>Lv {m.level}</Text>
        {m.mine && <Text style={styles.small}>You</Text>}
        <Text style={styles.small}>{ago(m.created_at)}</Text>
        <Pressable onPress={openMenu} hitSlop={12} accessibilityLabel="Post options" style={{ marginLeft: 'auto' }}>
          <Text style={[styles.mute, { fontSize: 18, lineHeight: 18 }]}>⋯</Text>
        </Pressable>
      </View>
      <Text style={styles.body} selectable>
        {m.body}
      </Text>
      <Pressable
        onPress={() => {
          Haptics.selectionAsync();
          like.mutate({ id: m.id, liked: !m.liked });
        }}
        hitSlop={10}
        accessibilityLabel={m.liked ? 'Unlike' : 'Like'}
        accessibilityState={{ selected: m.liked }}
        style={styles.like}
      >
        <Text style={{ color: m.liked ? colors.terp : colors.mute, fontSize: 16 }}>{m.liked ? '♥' : '♡'}</Text>
        {m.likes > 0 && <Text style={[styles.small, m.liked && { color: colors.terp }]}>{m.likes}</Text>}
      </Pressable>
    </View>
  );
}

const RULES = [
  { icon: '🍽️', text: 'Keep it about food and campus life.' },
  { icon: '🙈', text: 'No names, photos or personal info about anyone.' },
  { icon: '🚫', text: 'No harassment, hate, threats, sexual content or spam.' },
  { icon: '🛡️', text: 'Rule-breaking posts are removed, and repeat offenders lose posting.' },
  { icon: '🚩', text: 'Report any post or block its author from its ⋯ menu.' },
];

/** The whole Social tab until the user agrees to the rules (App Store guideline 1.2). */
function ChatRules({ userId }: { userId: string }) {
  const accept = useAcceptChatTerms(userId);
  const [checked, setChecked] = useState(false);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Text style={[styles.h1, { marginBottom: 16 }]}>Social</Text>
      <View style={styles.rulesCard}>
        <LinearGradient colors={[colors.terp, colors.terpDark]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 20 }}>
          <Text style={{ fontSize: 30 }}>💬</Text>
          <Text style={styles.rulesTitle}>Join the campus chat</Text>
          <Text style={styles.rulesLead}>
            One anonymous feed for what's good at the dining halls. Other students only see your level, never your name.
          </Text>
        </LinearGradient>
        <View style={{ padding: 20 }}>
          <Text style={styles.rulesHeading}>HOUSE RULES</Text>
          {RULES.map((r) => (
            <View key={r.text} style={styles.rule}>
              <Text style={{ width: 22, textAlign: 'center' }}>{r.icon}</Text>
              <Text style={styles.ruleText}>{r.text}</Text>
            </View>
          ))}
          <Pressable
            onPress={() => {
              Haptics.selectionAsync();
              setChecked((c) => !c);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            style={styles.agree}
          >
            <View style={[styles.box, checked && styles.boxOn]}>{checked && <Text style={styles.check}>✓</Text>}</View>
            <Text style={[styles.mute, { flex: 1, lineHeight: 20 }]}>
              I agree to the chat rules and the{' '}
              <Text style={styles.link} onPress={() => WebBrowser.openBrowserAsync('https://www.mdchews.com/terms')}>
                Terms of Service
              </Text>
              .
            </Text>
          </Pressable>
          {accept.error && <Text style={{ color: colors.terp, marginTop: 10 }}>{(accept.error as Error).message}</Text>}
          <Pressable
            onPress={() => accept.mutate()}
            disabled={!checked || accept.isPending}
            style={({ pressed }) => [styles.join, (!checked || accept.isPending) && { opacity: 0.4 }, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.postText}>{accept.isPending ? 'Joining…' : 'Join the chat'}</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function FeedSkeleton() {
  return (
    <Shimmer label="Loading the chat">
      <View style={{ gap: 8, marginTop: 8 }}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.message, { gap: 10 }]}>
            <Bone onCard width={90} height={14} />
            <Bone onCard width={i % 2 ? '60%' : '85%'} height={16} />
          </View>
        ))}
      </View>
    </Shimmer>
  );
}

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ink },
  h1: { color: colors.text, fontSize: 34, fontWeight: '700', letterSpacing: -0.5, marginTop: 8 },
  subtitle: { color: colors.mute, fontSize: 14, marginTop: 2, marginBottom: 16 },
  small: { color: colors.mute, fontSize: 12 },
  mute: { color: colors.mute, fontSize: 14 },
  composer: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 12,
    marginBottom: 8,
  },
  input: { color: colors.text, fontSize: 16, minHeight: 48, maxHeight: 140, textAlignVertical: 'top', padding: 0 },
  composerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 6 },
  postButton: { backgroundColor: colors.terp, borderRadius: radius.sm, paddingHorizontal: 16, height: 32, justifyContent: 'center' },
  postText: { color: colors.white, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  empty: {
    color: colors.mute,
    fontSize: 14,
    textAlign: 'center',
    borderColor: colors.line,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.lg,
    padding: 20,
    marginTop: 8,
  },
  message: {
    backgroundColor: colors.card,
    borderColor: colors.line,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 12,
  },
  mine: { borderColor: 'rgba(226,24,51,0.3)', backgroundColor: 'rgba(226,24,51,0.06)' },
  messageHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  level: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: 'rgba(255,210,0,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  body: { color: colors.text, fontSize: 16, lineHeight: 22 },
  like: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, alignSelf: 'flex-start' },
  rulesCard: { backgroundColor: colors.card, borderRadius: radius.lg, overflow: 'hidden' },
  rulesTitle: { color: colors.white, fontSize: 20, fontWeight: '700', marginTop: 8 },
  rulesLead: { color: 'rgba(255,255,255,0.85)', fontSize: 14, lineHeight: 20, marginTop: 4 },
  rulesHeading: { color: colors.mute, fontSize: 13, fontWeight: '600', letterSpacing: 0.6, marginBottom: 6 },
  rule: { flexDirection: 'row', gap: 12, paddingVertical: 6 },
  ruleText: { color: colors.text, fontSize: 14, flex: 1, lineHeight: 20 },
  agree: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    marginTop: 16,
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.mute,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.terp, borderColor: colors.terp },
  check: { color: colors.white, fontSize: 14, fontWeight: '800' },
  link: { color: colors.text, textDecorationLine: 'underline' },
  join: { backgroundColor: colors.terp, borderRadius: radius.md, paddingVertical: 14, marginTop: 16 },
});
