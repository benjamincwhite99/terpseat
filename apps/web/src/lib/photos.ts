import { sizedPhotoUrl } from '@terpseat/shared';
import manifest from '../photo-manifest.json';

const local = manifest as Record<string, string>;

/**
 * Our own copy (public/photos, written by `npm run photos`) when we have one.
 * Wikimedia rate-limits hotlinked thumbnails, so a hotlink is only the fallback
 * for photos added since the last sync.
 */
export function photoSrc(url: string, width: number): string {
  const file = local[url];
  return file ? `/photos/${file}` : sizedPhotoUrl(url, width);
}
