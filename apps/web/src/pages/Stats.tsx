import { levelProgress, MEAL_ORDER, XP } from '@terpseat/shared';
import { SignInCard } from '../components/SignInCard';
import { useStats } from '../lib/data';
import { cap } from '../lib/format';
import { navigate } from '../lib/router';
import { StatsSkeleton } from '../components/Skeleton';

export function Stats({ userId }: { userId?: string }) {
  const stats = useStats(userId);

  if (!userId) {
    return (
      <div className="pt-8">
        <h1 className="mb-4 text-[34px] font-bold tracking-tight">Stats</h1>
        <SignInCard title="Track your dining" body="Check in at the halls to level up and see what you eat most." />
      </div>
    );
  }
  if (stats.isLoading) return <StatsSkeleton />;
  if (stats.error || !stats.data) {
    return <p className="pt-8 text-terp">Couldn't load stats: {(stats.error as Error | null)?.message}</p>;
  }

  const s = stats.data;
  const lvl = levelProgress(s.xp);
  const meals = Object.entries(s.by_meal).sort(([a], [b]) => MEAL_ORDER.indexOf(a) - MEAL_ORDER.indexOf(b));
  const mealMax = Math.max(1, ...meals.map(([, n]) => n));

  return (
    <div className="space-y-5 pt-2">
      <h1 className="text-[34px] font-bold tracking-tight">Stats</h1>

      <section className="rounded-2xl bg-gradient-to-br from-terp to-terp-dark p-5 shadow-lg shadow-terp/20">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-white/80">{lvl.title}</p>
            <p className="text-4xl font-bold">Level {lvl.level}</p>
          </div>
          <p className="text-sm text-white/80">{s.xp} XP</p>
        </div>
        <div
          className="mt-4 h-2.5 overflow-hidden rounded-full bg-black/25"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={lvl.span}
          aria-valuenow={lvl.into}
          aria-label="Progress to next level"
        >
          <div className="h-full rounded-full bg-gold" style={{ width: `${(lvl.into / lvl.span) * 100}%` }} />
        </div>
        <p className="mt-2 text-xs text-white/80">{lvl.toNext} XP to level {lvl.level + 1}</p>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Tile value={s.visits} label="Dining hall visits" />
        <Tile value={s.dishes_eaten} label="Dishes eaten" />
        <Tile value={s.days} label="Days at the halls" />
        <Tile value={s.likes} label="Favorites" />
      </div>

      <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
        <h2 className="mb-3 font-semibold">What you eat most</h2>
        {s.top_dishes.length === 0 ? (
          <Empty />
        ) : (
          <ol className="space-y-2">
            {s.top_dishes.map((d, i) => (
              <li key={d.name} className="flex items-center gap-3">
                <span className={`w-5 text-sm font-bold ${i === 0 ? 'text-gold' : 'text-mute'}`}>{i + 1}</span>
                <span className="flex-1 truncate">{d.name}</span>
                <span className="text-sm text-mute">
                  {d.times}×
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
        <h2 className="mb-3 font-semibold">Favorite hall</h2>
        {s.by_hall.length === 0 ? (
          <Empty />
        ) : (
          <ul className="space-y-1">
            {s.by_hall.map((h, i) => (
              <li key={h.hall} className="flex justify-between text-sm">
                <span className={i === 0 ? 'font-semibold' : 'text-mute'}>{h.hall}</span>
                <span className="text-mute">
                  {h.visits} visit{h.visits === 1 ? '' : 's'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {meals.length > 0 && (
        <section className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
          <h2 className="mb-3 font-semibold">By meal</h2>
          <ul className="space-y-2">
            {meals.map(([meal, n]) => (
              <li key={meal} className="flex items-center gap-3 text-sm">
                <span className="w-20 text-mute">{cap(meal)}</span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-terp" style={{ width: `${(n / mealMax) * 100}%` }} />
                </span>
                <span className="w-6 text-right">{n}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="pb-4 text-center text-xs text-mute">
        Earn XP: {XP.checkIn} per check-in, +{XP.perDish} per dish you log (up to {XP.maxDishes}), +{XP.swipe} per swipe.
      </p>
    </div>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-4">
      <p className="text-3xl font-bold">{value}</p>
      <p className="text-xs text-mute">{label}</p>
    </div>
  );
}

function Empty() {
  return (
    <p className="text-sm text-mute">
      Nothing yet. Tap <b className="text-white">🍽️ I ate here</b> on a hall in{' '}
      <button onClick={() => navigate('/')} className="text-terp underline">
        Today
      </button>{' '}
      to start tracking.
    </p>
  );
}
