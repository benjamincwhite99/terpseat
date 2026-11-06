import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase';

/** Show the digest as a banner even when the app is open. */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const projectId: string | undefined =
  Constants.easConfig?.projectId ?? (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId;

async function expoToken(): Promise<string> {
  return (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
}

export type PushPermission = 'granted' | 'denied' | 'undetermined';

/** iOS permission state (undefined while checking). */
export function usePushPermission(): [PushPermission | undefined, (p: PushPermission) => void] {
  const [state, setState] = useState<PushPermission>();
  useEffect(() => {
    let live = true;
    Notifications.getPermissionsAsync().then((p) => live && setState(p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied'));
    return () => {
      live = false;
    };
  }, []);
  return [state, setState];
}

/** Ask permission, then save this phone's Expo push token for the signed-in user (turns notify_enabled on). */
export async function enablePush(): Promise<void> {
  const { granted } = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: false, allowSound: true },
  });
  if (!granted) throw new Error('Notifications are off for TerpsEat. Turn them on in the Settings app.');
  const token = await expoToken();
  const { error } = await supabase.rpc('save_expo_push_token', { p_token: token });
  if (error) throw new Error(error.message);
}

/** Forget this phone server-side and turn the digest off. */
export async function disablePush(userId: string): Promise<void> {
  try {
    const token = await expoToken();
    await supabase.from('push_subscriptions').delete().eq('endpoint', token);
  } catch {
    // No token (offline, or never registered): turning notify_enabled off below is enough.
  }
  const { error } = await supabase.from('profiles').update({ notify_enabled: false }).eq('user_id', userId);
  if (error) throw new Error(error.message);
}

/** On launch, re-save the token if the user has the digest on (tokens can change after a reinstall). */
export async function refreshPushToken(): Promise<void> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  const p = await Notifications.getPermissionsAsync();
  if (!p.granted) return;
  const token = await expoToken();
  await supabase.rpc('save_expo_push_token', { p_token: token });
}
