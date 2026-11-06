import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { DarkTheme, router, ThemeProvider } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SignInScreen } from '../components/SignInScreen';
import { XpToast } from '../components/XpToast';
import { useProfile } from '../lib/data';
import { refreshPushToken } from '../lib/push';
import { useSession } from '../lib/session';
import { colors } from '../lib/theme';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 2 } } });

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: colors.ink, card: colors.card, primary: colors.terp, border: colors.line },
};

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Gate />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

/** Nothing but the sign-in screen until there's a session. */
function Gate() {
  const { session, loading } = useSession();
  if (loading) return <View style={{ flex: 1, backgroundColor: colors.ink }} />;
  if (!session) return <SignInScreen />;
  return (
    <View style={{ flex: 1 }}>
      <Tabs />
      <XpToast userId={session.user.id} />
      <PushSync userId={session.user.id} />
    </View>
  );
}

/** Keep this phone's push token current, and open Today when a digest is tapped. */
function PushSync({ userId }: { userId: string }) {
  const notifyOn = useProfile(userId).data?.notify_enabled;
  useEffect(() => {
    if (notifyOn) refreshPushToken().catch(() => {});
  }, [notifyOn]);
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(() => router.navigate('/'));
    return () => sub.remove();
  }, []);
  return null;
}

function Tabs() {
  return (
    <NativeTabs tintColor={colors.terp}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="today" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="swipe">
        <NativeTabs.Trigger.Label>Swipe</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="heart" md="favorite" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="social">
        <NativeTabs.Trigger.Label>Social</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left" md="chat" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="stats">
        <NativeTabs.Trigger.Label>Stats</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.bar" md="bar_chart" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
