import { sizedPhotoUrl } from '@terpseat/shared';
// Written by `npm run photos`; the web app serves these files from terpseat.com/photos.
import manifest from '../../../web/src/photo-manifest.json';

const local = manifest as Record<string, string>;

/** Our self-hosted copy when we have one (Wikimedia rate-limits hotlinks), else the original. */
export function photoSrc(url: string, width = 640): string {
  const file = local[url];
  return file ? `https://www.terpseat.com/photos/${file}` : sizedPhotoUrl(url, width);
}
