import { Stack } from 'expo-router';
import { colors } from '../../lib/theme';

/** Settings pushes Admin and Photo credits like iOS Settings does. */
export default function SettingsLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.ink },
        headerTintColor: colors.terp,
        headerTitleStyle: { color: colors.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.ink },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="admin" options={{ title: 'Admin', headerBackTitle: 'Settings' }} />
      <Stack.Screen name="credits" options={{ title: 'Photo credits', headerBackTitle: 'Settings' }} />
    </Stack>
  );
}
