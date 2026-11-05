import { useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { SignInCard } from '../components/SignInCard';
import { deleteMyAccount, useLikedDishes, useUnblockAll, useUnswipe, useUpdateProfile, type Profile } from '../lib/data';
import { ALLERGENS, allergenLabel, DIETS } from '../lib/format';
import { signOut } from '../lib/session';
import { navigate } from '../lib/router';
import { disablePush, enablePush, pushSupport, usePushSubscribed } from '../lib/push';

export function Me({ session, profile }: { session: Session | null; profile?: Profile }) {
  if (!session) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-3xl font-bold">Settings</h1>
        <SignInCard title="Sign in" body="Save your favorites and dietary preferences across devices." />
      </div>
    );
  }
  if (!profile) return null;
  return <Profile session={session} profile={profile} />;
}

function Profile({ session, profile }: { session: Session; profile: Profile }) {
  const userId = session.user.id;
  const update = useUpdateProfile(userId);
  const liked = useLikedDishes(userId);
  const unswipe = useUnswipe(userId);

  const toggle = (field: 'diet_prefs' | 'hidden_allergens', value: string) => {
    const cur = profile[field];
    update.mutate({ [field]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] });
  };

  return (
    <div className="space-y-6 pt-2">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Settings</h1>
          <p className="text-sm text-mute">
            {profile.display_name ? `${profile.display_name} · ` : ''}
            {session.user.email}
          </p>
        </div>
        <button onClick={() => signOut()} className="rounded-lg border border-line px-3 py-1.5 text-sm text-mute">
          Sign out
        </button>
      </header>

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-semibold">I eat</h2>
        <p className="mb-3 text-xs text-mute">Only show dishes tagged with all of these.</p>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <Chip key={d.id} on={profile.diet_prefs.includes(d.id)} onClick={() => toggle('diet_prefs', d.id)}>
              {d.label}
            </Chip>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="font-semibold">Hide dishes containing</h2>
        <p className="mb-3 text-xs text-mute">Based on UMD's labels. Always double-check at the station.</p>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => (
            <Chip key={a} on={profile.hidden_allergens.includes(a)} onClick={() => toggle('hidden_allergens', a)}>
              {allergenLabel(a)}
            </Chip>
          ))}
        </div>
      </section>

      <DigestSettings userId={userId} profile={profile} />

      <section className="rounded-2xl border border-line bg-card p-5">
        <h2 className="mb-3 font-semibold">Your favorites {liked.data && <span className="text-mute">({liked.data.length})</span>}</h2>
        {liked.data?.length === 0 && <p className="text-sm text-mute">Nothing yet — go swipe!</p>}
        <ul className="divide-y divide-line">
          {liked.data?.map((l) => (
            <li key={l.dish_id} className="flex items-center justify-between py-2">
              <span className="text-sm">{l.dishes.name}</span>
              <button
                onClick={() => unswipe.mutate(l.dish_id, { onSuccess: () => liked.refetch() })}
                className="text-xs text-mute hover:text-terp"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <AccountSection />

      <footer className="flex justify-center gap-4 pb-4 text-xs text-mute">
        <button onClick={() => navigate('/privacy')}>Privacy</button>
        <button onClick={() => navigate('/terms')}>Terms</button>
        <button onClick={() => navigate('/credits')}>Photo credits</button>
        <a href="mailto:benjamincwhite99@gmail.com">Contact</a>
      </footer>
    </div>
  );
}

/** Unblock chat authors, and delete the account (App Store guideline 5.1.1(v)). */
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
    <section className="rounded-2xl border border-line bg-card p-4">
      <h2 className="mb-3 font-semibold">Account</h2>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-mute">
          {unblock.isSuccess
            ? `Unblocked ${unblock.data} ${unblock.data === 1 ? 'person' : 'people'}.`
            : 'People you blocked in the chat'}
        </span>
        <button
          onClick={() => unblock.mutate()}
          disabled={unblock.isPending}
          className="shrink-0 rounded-lg border border-line px-3 py-1.5 text-mute disabled:opacity-50"
        >
          Unblock all
        </button>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        {!confirming ? (
          <button onClick={() => setConfirming(true)} className="text-sm font-medium text-terp">
            Delete account
          </button>
        ) : (
          <div className="rounded-xl border border-terp/40 bg-terp/5 p-3 text-sm">
            <p className="font-semibold">Delete your account?</p>
            <p className="mt-1 text-mute">
              This permanently erases your favorites, check-ins, ratings, stats and chat posts. It can't be undone.
            </p>
            {error && <p className="mt-2 text-terp">{error}</p>}
            <div className="mt-3 flex gap-2">
              <button
                onClick={remove}
                disabled={deleting}
                className="flex-1 rounded-lg bg-terp py-2 font-semibold text-white disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Delete forever'}
              </button>
              <button
                onClick={() => setConfirming(false)}
                disabled={deleting}
                className="rounded-lg border border-line px-4 py-2 text-mute"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-terp bg-terp/15 text-white' : 'border-line text-mute'}`}
    >
      {children}
    </button>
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

  return (
    <section id="notifications" className="rounded-2xl border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Morning heads-up</h2>
          <p className="text-xs text-mute">One notification on days your favorites are served.</p>
        </div>
        {support === 'ready' && subscribed !== undefined && (
          <button
            onClick={toggle}
            disabled={busy}
            role="switch"
            aria-checked={on}
            aria-label="Morning heads-up"
            className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${on ? 'bg-terp' : 'bg-line'}`}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${on ? 'left-6' : 'left-1'}`} />
          </button>
        )}
      </div>

      {support === 'needs-install' && (
        <p className="mt-3 text-sm text-mute">
          On iPhone, tap <b className="text-white">Share → Add to Home Screen</b>, then open TerpsEat from your home
          screen to turn this on.
        </p>
      )}
      {support === 'denied' && (
        <p className="mt-3 text-sm text-mute">Notifications are blocked for this site. Allow them in your browser settings.</p>
      )}
      {support === 'unsupported' && (
        <p className="mt-3 text-sm text-mute">This browser doesn’t support notifications.</p>
      )}
      {error && <p className="mt-3 text-sm text-terp">{error}</p>}

      {on && (
        <div className="mt-4 flex flex-wrap gap-2">
          {DIGEST_HOURS.map((h) => (
            <Chip key={h} on={profile.notify_hour === h} onClick={() => update.mutate({ notify_hour: h })}>
              {h}am
            </Chip>
          ))}
        </div>
      )}
    </section>
  );
}
