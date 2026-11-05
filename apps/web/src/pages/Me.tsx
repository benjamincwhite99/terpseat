import { useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { SignInCard } from '../components/SignInCard';
import { SearchSheet } from '../components/SearchSheet';
import { Disclosure, Group, IconTile, Row, Switch, SwitchRow } from '../components/ui';
import {
  deleteMyAccount,
  useFavorites,
  useFoodFavorite,
  useHalls,
  useUnblockAll,
  useUnswipe,
  useUpdateProfile,
  type Profile,
} from '../lib/data';
import { ALLERGENS, allergenLabel, DIETS } from '../lib/format';
import { signOut } from '../lib/session';
import { navigate } from '../lib/router';
import { disablePush, enablePush, pushSupport, usePushSubscribed } from '../lib/push';

export function Me({ session, profile }: { session: Session | null; profile?: Profile }) {
  if (!session) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-[34px] font-bold tracking-tight">Settings</h1>
        <SignInCard title="Sign in" body="Save your favorites and dietary preferences across devices." />
      </div>
    );
  }
  if (!profile) return null;
  return <Profile session={session} profile={profile} />;
}

/** "Vegan, Halal-friendly" / "None"; long lists collapse to "Dairy +3". */
function summarize(labels: string[], none: string) {
  if (labels.length === 0) return none;
  if (labels.length <= 2) return labels.join(', ');
  return `${labels[0]} +${labels.length - 1}`;
}

function Profile({ session, profile }: { session: Session; profile: Profile }) {
  const userId = session.user.id;
  const update = useUpdateProfile(userId);
  const halls = useHalls().data ?? [];

  const toggle = (field: 'diet_prefs' | 'hidden_allergens' | 'hidden_halls', value: string, on: boolean) => {
    const cur = profile[field];
    update.mutate({ [field]: on ? [...new Set([...cur, value])] : cur.filter((v) => v !== value) });
  };

  const name = profile.display_name || session.user.email || '';
  const shownHalls = halls.filter((h) => !profile.hidden_halls.includes(h.id));

  return (
    <div className="space-y-7 pb-4 pt-2">
      <h1 className="text-[34px] font-bold tracking-tight">Settings</h1>

      <div className="flex items-center gap-4 rounded-2xl bg-card p-4 ring-1 ring-white/[0.06]">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-terp to-terp-dark text-xl font-bold text-white">
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[17px] font-semibold">{profile.display_name || 'Terp'}</p>
          <p className="truncate text-sm text-mute">{session.user.email}</p>
        </div>
      </div>

      <Group title="Food" footer="Allergy filters use UMD's labels. Always double-check at the station.">
        <Disclosure
          icon={
            <IconTile color="bg-green-600">
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
            </IconTile>
          }
          label="Diet"
          summary={summarize(DIETS.filter((d) => profile.diet_prefs.includes(d.id)).map((d) => d.label), 'Everything')}
        >
          {DIETS.map((d) => (
            <SwitchRow
              key={d.id}
              label={d.label}
              on={profile.diet_prefs.includes(d.id)}
              onChange={(on) => toggle('diet_prefs', d.id, on)}
            />
          ))}
        </Disclosure>
        <Disclosure
          icon={
            <IconTile color="bg-orange-500">
              <path d="M12 9v4M12 17h.01" />
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            </IconTile>
          }
          label="Allergies"
          summary={summarize(
            ALLERGENS.filter((a) => profile.hidden_allergens.includes(a)).map(allergenLabel),
            'None',
          )}
        >
          <p className="py-2 pl-[60px] pr-4 text-xs text-mute">Hide dishes that contain:</p>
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
          icon={
            <IconTile color="bg-blue-600">
              <path d="M3 21h18M5 21V10l7-5 7 5v11" />
              <path d="M9 21v-6h6v6" />
            </IconTile>
          }
          label="Dining halls"
          summary={halls.length === 0 ? '' : shownHalls.length === halls.length ? 'All' : summarize(shownHalls.map((h) => h.short_name), 'None')}
        >
          <p className="py-2 pl-[60px] pr-4 text-xs text-mute">Turn off halls you never go to.</p>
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

      <DigestSettings userId={userId} profile={profile} />

      <Favorites userId={userId} />

      <AccountSection />

      <footer className="flex justify-center gap-5 text-xs text-mute">
        <button onClick={() => navigate('/privacy')}>Privacy</button>
        <button onClick={() => navigate('/terms')}>Terms</button>
        <button onClick={() => navigate('/credits')}>Photo credits</button>
        <a href="mailto:benjamincwhite99@gmail.com">Contact</a>
      </footer>
    </div>
  );
}

function Favorites({ userId }: { userId: string }) {
  const faves = useFavorites(userId);
  const unswipe = useUnswipe(userId);
  const unfavorite = useFoodFavorite(userId);
  const [searching, setSearching] = useState(false);
  const list = faves.data ?? [];

  const remove = (key: string) =>
    key.startsWith('food:') ? unfavorite.mutate({ foodId: key.slice(5), on: false }) : unswipe.mutate(key);

  return (
    <Group title="Favorites">
      <Disclosure
        icon={
          <IconTile color="bg-terp">
            <path d="M12 21s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 11c0 5.65-7 10-7 10z" />
          </IconTile>
        }
        label="Your favorites"
        summary={faves.data ? list.length : ''}
      >
        {list.length === 0 && <p className="py-3 pl-[60px] pr-4 text-sm text-mute">Nothing yet. Go swipe!</p>}
        <ul>
          {list.map((f) => (
            <li key={f.key} className="flex min-h-[44px] items-center gap-3 py-1.5 pl-[60px] pr-4">
              <span className="min-w-0 flex-1 truncate text-[15px]">{f.name}</span>
              <button onClick={() => remove(f.key)} className="rounded-full px-2 py-1 text-xs font-medium text-mute active:text-terp">
                Remove
              </button>
            </li>
          ))}
        </ul>
      </Disclosure>
      <button onClick={() => setSearching(true)} className="w-full text-left active:bg-white/[0.04]">
        <Row
          icon={
            <IconTile color="bg-zinc-600">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </IconTile>
          }
          label={<span className="text-terp">Add from the full menu</span>}
        />
      </button>
      {searching && <SearchSheet userId={userId} onClose={() => setSearching(false)} />}
    </Group>
  );
}

/** Unblock chat authors, sign out, and delete the account (App Store guideline 5.1.1(v)). */
function AccountSection() {
  const unblock = useUnblockAll();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string>();

  const remove = async () => {
    setDeleting(true);
    setError(undefined);
    try {
      await deleteMyAccount();
      await signOut();
      navigate('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setDeleting(false);
    }
  };

  return (
    <Group title="Account">
      <Row
        label="Blocked in the chat"
        detail={unblock.isSuccess ? `Unblocked ${unblock.data} ${unblock.data === 1 ? 'person' : 'people'}.` : undefined}
        right={
          <button
            onClick={() => unblock.mutate()}
            disabled={unblock.isPending}
            className="rounded-full bg-white/[0.08] px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          >
            Unblock all
          </button>
        }
      />
      <button onClick={() => signOut()} className="block w-full px-4 py-3.5 text-left text-[15px] active:bg-white/[0.04]">
        Sign out
      </button>
      {!confirming ? (
        <button onClick={() => setConfirming(true)} className="block w-full px-4 py-3.5 text-left text-[15px] text-terp active:bg-white/[0.04]">
          Delete account
        </button>
      ) : (
        <div className="bg-terp/5 p-4 text-sm">
          <p className="font-semibold">Delete your account?</p>
          <p className="mt-1 text-mute">
            This permanently erases your favorites, check-ins, ratings, stats and chat posts. It can't be undone.
          </p>
          {error && <p className="mt-2 text-terp">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button
              onClick={remove}
              disabled={deleting}
              className="flex-1 rounded-xl bg-terp py-2.5 font-semibold text-white disabled:opacity-50"
            >
              {deleting ? 'Deleting…' : 'Delete forever'}
            </button>
            <button
              onClick={() => setConfirming(false)}
              disabled={deleting}
              className="rounded-xl bg-white/[0.08] px-4 py-2.5"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Group>
  );
}

const DIGEST_HOURS = [7, 8, 9, 10, 11];

function DigestSettings({ userId, profile }: { userId: string; profile: Profile }) {
  const update = useUpdateProfile(userId);
  const support = pushSupport();
  const [subscribed, setSubscribed] = usePushSubscribed();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const on = profile.notify_enabled && subscribed === true;

  const toggle = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (on) {
        await disablePush();
        setSubscribed(false);
        await update.mutateAsync({ notify_enabled: false });
      } else {
        await enablePush();
        setSubscribed(true);
        await update.mutateAsync({ notify_enabled: true });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const note =
    support === 'needs-install' ? (
      <>
        On iPhone, tap <b className="text-white">Share → Add to Home Screen</b>, then open TerpsEat from your home screen
        to turn this on.
      </>
    ) : support === 'denied' ? (
      'Notifications are blocked for this site. Allow them in your browser settings.'
    ) : support === 'unsupported' ? (
      'This browser doesn’t support notifications.'
    ) : (
      'One notification on days your favorites are served: the best pick for each meal.'
    );

  return (
    <div id="notifications">
      <Group title="Notifications" footer={error ? <span className="text-terp">{error}</span> : note}>
        <Row
          icon={
            <IconTile color="bg-amber-500">
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </IconTile>
          }
          label="Morning heads-up"
          right={
            support === 'ready' &&
            subscribed !== undefined && <Switch on={on} onChange={toggle} disabled={busy} label="Morning heads-up" />
          }
        />
        {on && (
          <Row
            label="Send at"
            right={
              <div className="flex rounded-lg bg-white/[0.06] p-0.5">
                {DIGEST_HOURS.map((h) => (
                  <button
                    key={h}
                    onClick={() => update.mutate({ notify_hour: h })}
                    className={`rounded-md px-2 py-1 text-[13px] transition-colors ${
                      profile.notify_hour === h ? 'bg-white/[0.16] font-semibold text-white shadow' : 'text-mute'
                    }`}
                  >
                    {h}am
                  </button>
                ))}
              </div>
            }
          />
        )}
      </Group>
    </div>
  );
}
