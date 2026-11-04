import type { Session } from '@supabase/supabase-js';
import { SignInCard } from '../components/SignInCard';
import { useLikedDishes, useUnswipe, useUpdateProfile, type Profile } from '../lib/data';
import { ALLERGENS, allergenLabel, DIETS } from '../lib/format';
import { signOut } from '../lib/session';
import { navigate } from '../lib/router';

export function Me({ session, profile }: { session: Session | null; profile?: Profile }) {
  if (!session) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-3xl font-bold">Your TerpsEat</h1>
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
          <h1 className="text-3xl font-bold">{profile.display_name?.split(' ')[0] ?? 'You'}</h1>
          <p className="text-sm text-mute">{session.user.email}</p>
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

      <footer className="flex justify-center gap-4 pb-4 text-xs text-mute">
        <button onClick={() => navigate('/privacy')}>Privacy</button>
        <button onClick={() => navigate('/terms')}>Terms</button>
        <button onClick={() => navigate('/credits')}>Photo credits</button>
        <a href="mailto:benjamincwhite99@gmail.com">Contact</a>
      </footer>
    </div>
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
