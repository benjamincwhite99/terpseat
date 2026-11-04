import { useEffect, useState } from 'react';
import { supabase } from './supabase';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

/**
 * - unsupported: this browser can't do web push (or the app isn't configured)
 * - needs-install: iOS/iPadOS Safari, where push only works from the home-screen app
 * - denied: the user blocked notifications in browser/OS settings
 * - ready: we can ask for permission / subscribe
 */
export type PushSupport = 'unsupported' | 'needs-install' | 'denied' | 'ready';

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export function pushSupport(): PushSupport {
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!VAPID_PUBLIC_KEY || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'denied') return 'denied';
  return 'ready';
}

async function registration(): Promise<ServiceWorkerRegistration> {
  // In dev there's no service worker; fail fast instead of waiting forever.
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Service worker not available')), 5000)),
  ]);
  return reg;
}

/** This browser's current push subscription, if any. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() === 'unsupported' || pushSupport() === 'needs-install') return null;
  try {
    return await (await registration()).pushManager.getSubscription();
  } catch {
    return null;
  }
}

const b64urlToBytes = (s: string) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Ask permission, subscribe this browser, and save it for the signed-in user. */
export async function enablePush(): Promise<void> {
  if (pushSupport() !== 'ready') throw new Error('Notifications aren’t available here');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were not allowed');
  const reg = await registration();
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(VAPID_PUBLIC_KEY!) }));
  const json = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh,
    p_auth: json.keys?.auth,
    p_user_agent: navigator.userAgent,
  });
  if (error) throw new Error(error.message);
}

/** Unsubscribe this browser and forget it server-side. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

/** Whether this browser has a push subscription (undefined while checking). */
export function usePushSubscribed(): [boolean | undefined, (v: boolean) => void] {
  const [subscribed, setSubscribed] = useState<boolean>();
  useEffect(() => {
    let live = true;
    void currentSubscription().then((s) => live && setSubscribed(!!s));
    return () => {
      live = false;
    };
  }, []);
  return [subscribed, setSubscribed];
}
