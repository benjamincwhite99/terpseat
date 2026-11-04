import { useReviewQueue, useSetCategory } from '../lib/data';
import { CATEGORY_LABEL } from '../lib/format';

const CHOICES = ['entree', 'side', 'dessert', 'drink', 'plain_side', 'topping'] as const;

export function Admin({ isAdmin }: { isAdmin: boolean }) {
  const queue = useReviewQueue(isAdmin);
  const setCategory = useSetCategory();

  if (!isAdmin) return <p className="pt-8 text-mute">Admins only.</p>;

  return (
    <div className="pt-2">
      <header className="mb-4">
        <h1 className="text-3xl font-bold">Review queue</h1>
        <p className="mt-1 text-sm text-mute">
          New foods the scraper hasn't seen before. The highlighted button is the rules' guess — tap the right category.
        </p>
      </header>
      {queue.isLoading && <p className="text-mute">Loading…</p>}
      {queue.error && <p className="text-terp">{(queue.error as Error).message}</p>}
      {queue.data?.length === 0 && (
        <div className="rounded-2xl border border-line bg-card p-6 text-center">
          <p className="text-4xl">✅</p>
          <p className="mt-2 font-semibold">Queue is empty</p>
        </div>
      )}
      <ul className="space-y-3">
        {queue.data?.map((f) => (
          <li key={f.food_id} className="rounded-2xl border border-line bg-card p-4">
            <p className="font-medium">{f.name}</p>
            <p className="mt-0.5 text-xs text-mute">
              {f.stations.join(', ')} · served {f.times_served}× · first seen {f.first_seen}
            </p>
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
        ))}
      </ul>
    </div>
  );
}
