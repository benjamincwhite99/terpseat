import { useMemo, useState } from 'react';
import {
  useCurateList,
  useRenameDish,
  useReportedChat,
  useResolveReport,
  useReviewQueue,
  useSetCategory,
  useSetFeatured,
  useSetFoodDish,
  type CurateItem,
} from '../lib/data';
import { Photos } from './AdminPhotos';
import { CATEGORY_LABEL } from '../lib/format';

const CHOICES = ['entree', 'side', 'dessert', 'drink', 'plain_side', 'topping'] as const;
type Tab = 'curate' | 'photos' | 'new' | 'reports';

const TAB_LABEL: Record<Tab, string> = { curate: 'Curate', photos: 'Photos', new: 'New foods', reports: 'Reports' };

export function Admin({ isAdmin }: { isAdmin: boolean }) {
  const [tab, setTab] = useState<Tab>('curate');
  if (!isAdmin) return <p className="pt-8 text-mute">Admins only.</p>;

  return (
    <div className="pt-2">
      <h1 className="mb-3 text-[34px] font-bold tracking-tight">Admin</h1>
      <div className="mb-4 flex gap-2 rounded-xl bg-card p-1">
        {(['curate', 'photos', 'new', 'reports'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-2 text-sm font-medium ${t === tab ? 'bg-terp text-white' : 'text-mute'}`}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>
      {tab === 'curate' ? <Curate /> : tab === 'photos' ? <Photos /> : tab === 'new' ? <NewFoods /> : <Reports />}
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
  const [grouping, setGrouping] = useState<string | null>(null);

  const items = list.data ?? [];
  const featuredCount = items.filter((i) => i.featured).length;
  const dishes = useMemo(() => {
    const m = new Map<string, { id: string; name: string; members: number }>();
    for (const i of items) {
      if (!i.dish_id) continue;
      const d = m.get(i.dish_id) ?? { id: i.dish_id, name: i.dish_name ?? i.name, members: 0 };
      d.members++;
      m.set(i.dish_id, d);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [items]);
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter(
      (i) =>
        cats.includes(i.category) &&
        (show === 'all' || (show === 'featured') === i.featured) &&
        (!needle || i.name.toLowerCase().includes(needle) || !!i.dish_name?.toLowerCase().includes(needle)),
    );
  }, [items, q, show, cats]);

  const toggle = (i: CurateItem) => setFeatured.mutate({ foodIds: [i.food_id], featured: !i.featured });

  return (
    <div>
      <div className="mb-3 rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm">
        <p>
          <b className="text-gold">
            ★ {featuredCount} menu items in {dishes.length} dishes.
          </b>{' '}
          Students swipe on dishes; each dish groups similar menu items (tap the gold dish label to regroup or rename).
          Unstarred items only appear under "Full menu".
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
        className="mb-2 w-full rounded-xl bg-card ring-1 ring-white/[0.06] px-4 py-3 text-sm outline-none focus:border-terp"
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

      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
        {filtered.slice(0, limit).map((i) => (
          <li key={i.food_id}>
            <div className="flex items-center gap-3 px-4 py-3">
              <button
                aria-label={i.featured ? 'Unstar' : 'Star'}
                onClick={() => toggle(i)}
                className={`text-2xl ${i.featured ? 'text-gold' : 'text-line'} active:scale-90`}
              >
                ★
              </button>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${i.featured ? 'font-semibold' : ''}`}>{i.name}</span>
                <span className="block text-xs text-mute">
                  {CATEGORY_LABEL[i.category]} · {i.days_served ? `${i.days_served} days` : `last ${i.last_seen ?? '—'}`}
                  {i.likes > 0 && ` · ${i.likes} ♥`}
                </span>
                {i.dish_id && (
                  <button
                    onClick={() => setGrouping(grouping === i.food_id ? null : i.food_id)}
                    className="mt-1 rounded-full bg-gold/15 px-2 py-0.5 text-xs text-gold"
                  >
                    🍽 {i.dish_name} ▾
                  </button>
                )}
              </span>
            </div>
            {grouping === i.food_id && i.dish_id && (
              <GroupEditor item={i} dishes={dishes} onDone={() => setGrouping(null)} />
            )}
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
        <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-6 text-center">
          <p className="text-4xl">✅</p>
          <p className="mt-2 font-semibold">Queue is empty</p>
        </div>
      )}
      <ul className="space-y-3">
        {queue.data?.map((f) => {
          const isStarred = starred.has(f.food_id);
          return (
            <li key={f.food_id} className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-4">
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

/** Move a menu item to another dish, start a new dish, or rename its dish. */
function GroupEditor({
  item,
  dishes,
  onDone,
}: {
  item: CurateItem;
  dishes: { id: string; name: string; members: number }[];
  onDone: () => void;
}) {
  const setDish = useSetFoodDish();
  const rename = useRenameDish();
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [renameTo, setRenameTo] = useState(item.dish_name ?? '');
  const matches = dishes.filter((d) => d.id !== item.dish_id && d.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12);

  return (
    <div className="space-y-3 border-t border-line bg-ink/60 px-4 py-3 text-sm">
      <div>
        <p className="mb-1 text-xs text-mute">Rename “{item.dish_name}” (affects every item in it)</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (renameTo.trim() && renameTo !== item.dish_name) rename.mutate({ dishId: item.dish_id!, name: renameTo }, { onSuccess: onDone });
          }}
        >
          <input value={renameTo} onChange={(e) => setRenameTo(e.target.value)} className="min-w-0 flex-1 rounded-lg bg-card ring-1 ring-white/[0.06] px-3 py-2 outline-none focus:border-terp" />
          <button className="rounded-lg border border-line px-3">Rename</button>
        </form>
      </div>

      <div>
        <p className="mb-1 text-xs text-mute">Move “{item.name}” into another dish</p>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search dishes…"
          className="mb-2 w-full rounded-lg bg-card ring-1 ring-white/[0.06] px-3 py-2 outline-none focus:border-terp"
        />
        <div className="flex flex-wrap gap-2">
          {matches.map((d) => (
            <button
              key={d.id}
              onClick={() => setDish.mutate({ foodId: item.food_id, dishId: d.id }, { onSuccess: onDone })}
              className="rounded-full border border-line px-3 py-1 hover:border-gold"
            >
              {d.name} <span className="text-mute">({d.members})</span>
            </button>
          ))}
        </div>
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) setDish.mutate({ foodId: item.food_id, newName }, { onSuccess: onDone });
        }}
      >
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="…or start a new dish named"
          className="min-w-0 flex-1 rounded-lg bg-card ring-1 ring-white/[0.06] px-3 py-2 outline-none focus:border-terp"
        />
        <button className="rounded-lg bg-terp px-3 text-white">Move</button>
      </form>
      {(setDish.error || rename.error) && <p className="text-terp">{((setDish.error ?? rename.error) as Error).message}</p>}
    </div>
  );
}

// ── Reports: reported chat posts ─────────────────────────────────────────────

function Reports() {
  const reported = useReportedChat(true);
  const resolve = useResolveReport();

  return (
    <div>
      <p className="mb-3 text-sm text-mute">
        Chat posts people reported. Three reports hide a post automatically. The App Store expects reports to be handled
        within a day.
      </p>
      {reported.isLoading && <p className="text-mute">Loading…</p>}
      {reported.error && <p className="text-terp">{(reported.error as Error).message}</p>}
      {resolve.error && <p className="mb-2 text-terp">{(resolve.error as Error).message}</p>}
      {reported.data?.length === 0 && (
        <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-6 text-center">
          <p className="text-4xl">✅</p>
          <p className="mt-2 font-semibold">No reports</p>
        </div>
      )}
      <ul className="space-y-3">
        {reported.data?.map((r) => (
          <li key={r.id} className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-4">
            <p className="mb-1 text-xs text-mute">
              {r.reports} report{r.reports > 1 ? 's' : ''} · {r.hidden ? 'hidden for everyone' : 'still visible'} ·
              posted {new Date(r.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
            </p>
            <p className="whitespace-pre-wrap break-words">{r.body}</p>
            <div className="mt-3 flex gap-2 text-sm">
              <button
                onClick={() => resolve.mutate({ id: r.id, action: 'remove' })}
                disabled={resolve.isPending}
                className="flex-1 rounded-lg bg-terp py-2 font-semibold text-white disabled:opacity-50"
              >
                Remove
              </button>
              <button
                onClick={() => resolve.mutate({ id: r.id, action: 'ban' })}
                disabled={resolve.isPending}
                className="flex-1 rounded-lg border border-terp py-2 text-terp disabled:opacity-50"
              >
                Remove + ban
              </button>
              <button
                onClick={() => resolve.mutate({ id: r.id, action: 'keep' })}
                disabled={resolve.isPending}
                className="flex-1 rounded-lg border border-line py-2 text-mute disabled:opacity-50"
              >
                Keep
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
