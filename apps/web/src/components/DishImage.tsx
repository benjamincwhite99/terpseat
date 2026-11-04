import { useState } from 'react';
import { dishEmoji } from '@terpseat/shared';
import { photoSrc } from '../lib/photos';

/** Stock photo when we have one, emoji otherwise (or if the photo fails to load). */
export function DishImage({
  name,
  category,
  imageUrl,
  className = '',
  emojiClass = 'text-2xl',
  width = 640,
}: {
  name: string;
  category?: string;
  imageUrl?: string | null;
  className?: string;
  emojiClass?: string;
  width?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (imageUrl && !failed) {
    return (
      <img
        src={photoSrc(imageUrl, width)}
        alt={name}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`object-cover ${className}`}
      />
    );
  }
  return (
    <span className={`flex items-center justify-center ${className} ${emojiClass}`} aria-hidden>
      {dishEmoji(name, category)}
    </span>
  );
}
