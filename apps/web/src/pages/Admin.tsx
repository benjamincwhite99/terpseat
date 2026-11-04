import { useMemo, useState } from 'react';
import { useCurateList, useReviewQueue, useSetCategory, useSetFeatured, type CurateItem } from '../lib/data';
import { Photos } from './AdminPhotos';
import { CATEGORY_LABEL } from '../lib/format';

const CHOICES = ['entree', 'side', 'dessert', 'drink', 'plain_side', 'topping'] as const;
type Tab = 'curate' | 'photos' | 'new';

export function Admin({ isAdmin }: { isAdmin: boolean }) {
  const [tab, setTab] = useState<Tab>('curate');
  if (!isAdmin) return <p className="pt-8 text-mute">Admins only.</p>;

  return (
    <div className="pt-2">
      <h1 className="mb-3 text-3xl font-bold">Admin</h1>
      <div className="mb-4 flex gap-2 rounded-xl bg-card p-1">
        {(['curate', 'photos', 'new'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-2 text-sm font-medium ${t === tab ? 'bg-terp text-white' : 'text-mute'}`}
          >
            {t === 'curate' ? 'Curate' : t === 'photos' ? 'Photos' : 'New foods'}
          </button>
        ))}
      </div>
      {tab === 'curate' ? <Curate /> : tab === 'photos' ? <Photos /> : <NewFoods />}
    </div>
  );
}

// ── Curate: star the dishes that matter ─────────────────────────────────────

const PAGE = 80;
type Show = 'all' | 'featured' | 'not';

function Curate() {
  const list = useCurateList(true);
  const setFeatured = useSetFeatured();
  const [q, setQ] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [cats, setCats] = useState<string[]>(['entree', 'side', 'dessert', 'drink']);
  const [limit, setLimit] = useState(PAGE);

  const items = list.data ?? [];
  const featuredCount = items.filter((i) => i.featured).length;
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        cats.includes(i.category) &&
        (show === 'all' || (show === 'featured') === i.featured) &&
        (!needle || i.name.toLowerCase().includes(needle)),
    );
  }, [items, q, show, cats]);

  const toggle = (i: CurateItem) => setFeatured.mutate({ foodIds: [i.food_id], featured: !i.featured });

  return (
    <div>
      <div className="mb-3 rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm">
        <p>
          <b className="text-gold">★ {featuredCount} featured.</b> Only starred dishes appear in swipe decks and on the
          Today screen (plus anything a user already liked). Everything else stays under "Full menu".
        </p>
        {featuredCount === 0 && (
          <p className="mt-1 text-mute">Until you star at least one, the app shows every dish.</p>
        )}
      </div>

      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setLimit(PAGE);
        }}
        placeholder="Search dishes… (wings, orange chicken)"
        className="mb-2 w-full rounded-xl border border-line bg-card px-4 py-3 text-sm outline-none focus:border-terp"
      />

      <div className="mb-2 flex gap-2 overflow-x-auto pb-1 text-xs">
        {(['all', 'featured', 'not'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setShow(s)}
            className={`shrink-0 rounded-full border px-3 py-1 ${show === s ? 'border-terp bg-terp/15' : 'border-line text-mute'}`}
          >
            {s === 'all' ? 'All' : s === 'featured' ? '★ Featured' : 'Not featured'}
          </button>
        ))}
        <span className="mx-1 w-px shrink-0 bg-line" />
        {['entree', 'side', 'dessert', 'drink', 'plain_side'].map((c) => (
          <button
            key={c}
            onClick={() => setCats((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))}
            className={`shrink-0 rounded-full border px-3 py-1 ${cats.includes(c) ? 'border-white/40 text-white' : 'border-line text-mute line-through'}`}
          >
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>

      <p className="mb-2 text-xs text-mute">
        {filtered.length} dishes · sorted by how often UMD served them in the last 60 days · tap to star
      </p>

      {list.isLoading && <p className="text-mute">Loading…</p>}
      {list.error && <p className="text-terp">{(list.error as Error).message}</p>}

      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
        {filtered.slice(0, limit).map((i) => (
          <li key={i.food_id}>
            <button onClick={() => toggle(i)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-white/5">
              <span className={`text-xl ${i.featured ? 'text-gold' : 'text-line'}`}>★</span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${i.featured ? 'font-semibold' : ''}`}>{i.name}</span>
                <span className="block text-xs text-mute">
                  {CATEGORY_LABEL[i.category]} · {i.days_served ? `${i.days_served} days` : `last ${i.last_seen ?? '—'}`}
                  {i.likes > 0 && ` · ${i.likes} ♥`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {filtered.length > limit && (
        <button onClick={() => setLimit((l) => l + PAGE)} className="mt-3 w-full rounded-xl border border-line py-3 text-sm text-mute">
          Show {Math.min(PAGE, filtered.length - limit)} more
        </button>
      )}
    </div>
  );
}

// ── New foods: categorize (and optionally star) what the scraper just found ──

function NewFoods() {
  const queue = useReviewQueue(true);
  const setCategory = useSetCategory();
  const setFeatured = useSetFeatured();
  const [starred, setStarred] = useState<Set<string>>(new Set());

  return (
    <div>
      <p className="mb-3 text-sm text-mute">
        Dishes the scraper hasn't seen before. The highlighted button is the rules' guess — tap the right category. Tap ★
        first if it deserves a spot on the front page.
      </p>
      {queue.isLoading && <p className="text-mute">Loading…</p>}
      {queue.error && <p className="text-terp">{(queue.error as Error).message}</p>}
      {queue.data?.length === 0 && (
        <div className="rounded-2xl border border-line bg-card p-6 text-center">
          <p className="text-4xl">✅</p>
          <p className="mt-2 font-semibold">Queue is empty</p>
        </div>
      )}
      <ul className="space-y-3">
        {queue.data?.map((f) => {
          const isStarred = starred.has(f.food_id);
          return (
            <li key={f.food_id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex items-start gap-3">
                <button
                  aria-label="Feature"
                  onClick={() => {
                    setFeatured.mutate({ foodIds: [f.food_id], featured: !isStarred });
                    setStarred((s) => {
                      const n = new Set(s);
                      if (isStarred) n.delete(f.food_id);
                      else n.add(f.food_id);
                      return n;
                    });
                  }}
                  className={`text-2xl ${isStarred ? 'text-gold' : 'text-line'}`}
                >
                  ★
                </button>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{f.name}</p>
                  <p className="mt-0.5 text-xs text-mute">
                    {f.stations.join(', ')} · served {f.times_served}× · first seen {f.first_seen}
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {CHOICES.map((c) => (
                  <button
                    key={c}
                    onClick={() => setCategory.mutate({ foodId: f.food_id, category: c })}
                    className={`rounded-lg px-3 py-1.5 text-sm ${
                      f.category_auto === c ? 'bg-terp text-white' : 'border border-line text-mute'
                    }`}
                  >
                    {CATEGORY_LABEL[c]}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
