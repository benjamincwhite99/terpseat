import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, ThemeProvider } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { StatusBar } from 'expo-status-bar';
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
      </ThemeProvider>
    </QueryClientProvider>
  );
}
