import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { dishEmoji } from '@terpseat/shared';
import { useFoodFavorite, useSearchFoods, useSwipe, useSwipes, useUnswipe, type SearchResult } from '../lib/data';
import { haptic } from '../lib/haptics';

/**
 * Full-screen search over everything UMD has served lately. Hearting a curated
 * dish swipes it right; hearting anything else saves it as a favorite, so it
 * counts on Today and in the morning heads-up all the same.
 */
export function SearchSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const results = useSearchFoods(query);
  const swipes = useSwipes(userId).data;
  const swipe = useSwipe(userId);
  const unswipe = useUnswipe(userId);
  const favorite = useFoodFavorite(userId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const keyOf = (r: SearchResult) => r.dish_id ?? `food:${r.food_id}`;
  const isLiked = (r: SearchResult) => (swipes ? swipes.get(keyOf(r)) === true : r.liked);
  const toggle = (r: SearchResult) => {
    const on = !isLiked(r);
    haptic(on ? 'success' : 'tick');
    if (r.dish_id) {
      if (on) swipe.mutate({ dishId: r.dish_id, liked: true });
      else unswipe.mutate(r.dish_id);
    } else {
      favorite.mutate({ foodId: r.food_id!, on });
    }
  };

  const q = query.trim();
  const list = q.length >= 2 ? (results.data ?? []) : [];

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-ink" role="dialog" aria-modal aria-label="Search the menu">
      <div className="pt-safe mx-auto w-full max-w-lg px-4">
        <div className="flex items-center gap-3 py-2">
          <div className="flex flex-1 items-center gap-2 rounded-xl bg-card px-3 ring-1 ring-white/[0.06] focus-within:ring-terp/60">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-mute" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search every dish UMD serves"
              enterKeyHint="search"
              className="h-11 w-full bg-transparent text-[16px] outline-none placeholder:text-mute"
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear" className="text-mute">
                ✕
              </button>
            )}
          </div>
          <button onClick={onClose} className="text-[15px] font-semibold text-terp">
            Done
          </button>
        </div>
      </div>

      <div className="mx-auto w-full max-w-lg flex-1 overflow-y-auto px-4 pb-10">
        {q.length < 2 ? (
          <p className="px-2 pt-10 text-center text-sm text-mute">
            Love something that isn’t in the swipe deck? Find it here and tap the heart. You’ll see it on Today and in your
            morning heads-up whenever it’s served.
          </p>
        ) : results.isLoading ? (
          <div className="mt-3 space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-14 rounded-xl" />
            ))}
          </div>
        ) : list.length === 0 ? (
          <p className="pt-10 text-center text-sm text-mute">Nothing served lately matches “{q}”.</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
            {list.map((r) => {
              const liked = isLiked(r);
              return (
                <li key={keyOf(r)}>
                  <button onClick={() => toggle(r)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-white/[0.04]">
                    <span className="text-2xl" aria-hidden>
                      {dishEmoji(r.name, r.category)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{r.name}</span>
                      <span className="block text-xs text-mute">
                        Served {r.days_served} {r.days_served === 1 ? 'day' : 'days'} lately
                      </span>
                    </span>
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-lg transition-colors ${
                        liked ? 'bg-terp text-white' : 'bg-white/[0.06] text-mute'
                      }`}
                      aria-label={liked ? `Remove ${r.name} from favorites` : `Add ${r.name} to favorites`}
                    >
                      {liked ? '♥' : '♡'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>,
    document.body,
  );
}
