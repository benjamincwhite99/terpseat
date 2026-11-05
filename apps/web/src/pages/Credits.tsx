import { creditLine } from '@terpseat/shared';
import { photoSrc } from '../lib/photos';
import { usePhotoCredits } from '../lib/data';
import { ListSkeleton } from '../components/Skeleton';

/** Attribution for every dish photo (required by CC BY / BY-SA). */
export function Credits() {
  const credits = usePhotoCredits();
  return (
    <article className="space-y-4 pt-2 text-sm text-zinc-300">
      <header>
        <h1 className="text-[34px] font-bold tracking-tight text-white">Photo credits</h1>
        <p className="mt-1 text-mute">
          Dish photos are representative stock images, not photos of UMD's food. Thanks to these photographers for sharing
          their work under free licenses.
        </p>
      </header>
      {credits.isLoading && <ListSkeleton rows={8} />}
      <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
        {(credits.data ?? []).map((c) => (
          <li key={c.imageUrl} className="flex items-center gap-3 px-3 py-2">
            <img
              src={photoSrc(c.imageUrl, 120)}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-10 w-10 shrink-0 rounded-lg bg-white/5 object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-white">{c.dish}</p>
              <p className="text-xs text-mute">
                {c.credit?.landing_url ? (
                  <a className="underline" href={c.credit.landing_url} target="_blank" rel="noreferrer">
                    {c.credit.title || 'Photo'}
                  </a>
                ) : (
                  c.credit?.title
                )}
                {c.credit && ' · '}
                {c.credit?.license_url ? (
                  <a className="underline" href={c.credit.license_url} target="_blank" rel="noreferrer">
                    {creditLine(c.credit)}
                  </a>
                ) : (
                  creditLine(c.credit)
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}
