import { useEffect, useMemo, useState } from 'react';
import { creditLine, photoQuery, sizedPhotoUrl } from '@terpseat/shared';
import { DishImage } from '../components/DishImage';
import { useCurateList, useSetPhoto, type CurateItem } from '../lib/data';
import { searchStockPhotos, type StockPhoto } from '../lib/openverse';

/** Pick a stock photo for each featured dish. */
export function Photos() {
  const list = useCurateList(true);
  const [missingOnly, setMissingOnly] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const featured = useMemo(() => (list.data ?? []).filter((i) => i.featured), [list.data]);
  const withPhoto = featured.filter((i) => i.image_url).length;
  const shown = missingOnly ? featured.filter((i) => !i.image_url || i.food_id === open) : featured;

  // After picking a photo, jump to the next dish that still needs one.
  const advance = (fromId: string) => {
    const idx = featured.findIndex((i) => i.food_id === fromId);
    const next = [...featured.slice(idx + 1), ...featured.slice(0, idx)].find((i) => !i.image_url && i.food_id !== fromId);
    setOpen(next?.food_id ?? null);
  };

  return (
    <div>
      <div className="mb-3 rounded-2xl bg-card ring-1 ring-white/[0.06] p-4 text-sm">
        <p>
          <b>
            {withPhoto} / {featured.length}
          </b>{' '}
          featured dishes have a photo. Tap a dish, then tap the best match. Photos are openly licensed (Openverse) and
          credited in the app. Dishes without a photo show their emoji.
        </p>
        <label className="mt-2 flex items-center gap-2 text-mute">
          <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} />
          Only show dishes missing a photo
        </label>
      </div>

      {list.isLoading && <p className="text-mute">Loading…</p>}
      {featured.length === 0 && list.data && <p className="text-mute">Star some dishes in Curate first.</p>}

      <ul className="space-y-2">
        {shown.map((item) => (
          <li key={item.food_id} className="overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
            <button
              onClick={() => setOpen(open === item.food_id ? null : item.food_id)}
              className="flex w-full items-center gap-3 p-3 text-left"
            >
              <DishImage
                name={item.name}
                category={item.category}
                imageUrl={item.image_url}
                width={200}
                className="h-12 w-12 shrink-0 rounded-xl bg-white/5"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block text-xs text-mute">{item.image_url ? 'Has photo · tap to change' : 'No photo yet'}</span>
              </span>
              <span className="text-mute">{open === item.food_id ? '▴' : '▾'}</span>
            </button>
            {open === item.food_id && <Picker item={item} onPicked={() => advance(item.food_id)} />}
          </li>
        ))}
      </ul>
      {missingOnly && shown.length === 0 && featured.length > 0 && (
        <div className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-6 text-center">
          <p className="text-4xl">📸</p>
          <p className="mt-2 font-semibold">Every featured dish has a photo</p>
        </div>
      )}
    </div>
  );
}

function Picker({ item, onPicked }: { item: CurateItem; onPicked: () => void }) {
  const setPhoto = useSetPhoto();
  const [query, setQuery] = useState(() => photoQuery(item.name));
  const [results, setResults] = useState<StockPhoto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      setResults(await searchStockPhotos(q));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    run(query);
    // Search once when the picker opens; later searches are explicit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = (p: StockPhoto) =>
    setPhoto.mutate({ foodId: item.food_id, url: p.url, credit: p.credit }, { onSuccess: onPicked });

  return (
    <div className="border-t border-line p-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(query);
        }}
        className="mb-3 flex gap-2"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-line bg-ink px-3 py-2 text-sm outline-none focus:border-terp"
        />
        <button className="rounded-lg bg-terp px-3 py-2 text-sm font-medium text-white">Search</button>
      </form>

      {loading && <p className="text-sm text-mute">Searching…</p>}
      {error && <p className="text-sm text-terp">{error}</p>}
      {results?.length === 0 && <p className="text-sm text-mute">No openly licensed photos — try simpler words.</p>}

      {results && results.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {results.map((p) => (
            <button
              key={p.id}
              onClick={() => pick(p)}
              disabled={setPhoto.isPending}
              className={`group relative aspect-square overflow-hidden rounded-xl bg-white/5 ${
                item.image_url === p.url ? 'ring-2 ring-gold' : ''
              }`}
              title={creditLine(p.credit)}
            >
              <img src={sizedPhotoUrl(p.url, 320)} referrerPolicy="no-referrer" alt={p.credit.title ?? ''} loading="lazy" className="h-full w-full object-cover group-active:scale-95" />
            </button>
          ))}
        </div>
      )}

      {item.image_url && (
        <button
          onClick={() => setPhoto.mutate({ foodId: item.food_id, url: null, credit: null })}
          className="mt-3 text-xs text-mute underline"
        >
          Remove photo (use emoji)
        </button>
      )}
    </div>
  );
}
