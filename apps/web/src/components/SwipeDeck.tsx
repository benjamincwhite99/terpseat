import { useState } from 'react';
import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { dishEmoji } from '@terpseat/shared';
import type { DeckFood } from '../lib/data';
import { CATEGORY_LABEL } from '../lib/format';

const THRESHOLD = 110;

export function SwipeDeck({ cards, onSwipe }: { cards: DeckFood[]; onSwipe: (card: DeckFood, liked: boolean) => void }) {
  const top = cards[0];
  const next = cards[1];
  if (!top) return null;

  return (
    <div className="relative mx-auto h-[26rem] w-full max-w-sm select-none">
      {next && <Card key={next.food_id} card={next} behind />}
      <TopCard key={top.food_id} card={top} onSwipe={(liked) => onSwipe(top, liked)} />
    </div>
  );
}

function TopCard({ card, onSwipe }: { card: DeckFood; onSwipe: (liked: boolean) => void }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-14, 14]);
  const likeOpacity = useTransform(x, [20, THRESHOLD], [0, 1]);
  const nopeOpacity = useTransform(x, [-THRESHOLD, -20], [1, 0]);
  const [leaving, setLeaving] = useState(false);

  const fling = (liked: boolean) => {
    if (leaving) return;
    setLeaving(true);
    animate(x, liked ? 520 : -520, { duration: 0.25 }).then(() => onSwipe(liked));
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > THRESHOLD || info.velocity.x > 600) fling(true);
    else if (info.offset.x < -THRESHOLD || info.velocity.x < -600) fling(false);
    else animate(x, 0, { type: 'spring', stiffness: 400, damping: 30 });
  };

  return (
    <>
      <motion.div
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        style={{ x, rotate }}
        drag="x"
        dragMomentum={false}
        onDragEnd={onDragEnd}
      >
        <Card card={card}>
          <motion.span style={{ opacity: likeOpacity }} className="absolute left-5 top-5 rotate-[-12deg] rounded-lg border-4 border-green-400 px-3 py-1 text-2xl font-black text-green-400">
            YUM
          </motion.span>
          <motion.span style={{ opacity: nopeOpacity }} className="absolute right-5 top-5 rotate-[12deg] rounded-lg border-4 border-terp px-3 py-1 text-2xl font-black text-terp">
            NOPE
          </motion.span>
        </Card>
      </motion.div>
      <div className="absolute -bottom-20 left-0 right-0 flex justify-center gap-8">
        <button
          aria-label="Dislike"
          onClick={() => fling(false)}
          className="flex h-16 w-16 items-center justify-center rounded-full border border-line bg-card text-2xl text-terp shadow-lg active:scale-95"
        >
          ✕
        </button>
        <button
          aria-label="Like"
          onClick={() => fling(true)}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-terp text-2xl text-white shadow-lg shadow-terp/30 active:scale-95"
        >
          ♥
        </button>
      </div>
    </>
  );
}

function Card({ card, behind, children }: { card: DeckFood; behind?: boolean; children?: React.ReactNode }) {
  return (
    <div
      className={`absolute inset-0 flex flex-col justify-end overflow-hidden rounded-3xl border border-line bg-gradient-to-b from-card to-[#121214] p-6 shadow-2xl ${
        behind ? 'scale-95 opacity-60' : ''
      }`}
    >
      <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-terp/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-16 -left-10 h-48 w-48 rounded-full bg-gold/10 blur-3xl" />
      {children}
      <div className="flex flex-1 items-center justify-center">
        <div className="relative">
          <div className="absolute inset-0 scale-150 rounded-full bg-white/5 blur-2xl" />
          <span className="relative block text-[7.5rem] leading-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.5)]" aria-hidden>
            {dishEmoji(card.name, card.category)}
          </span>
        </div>
      </div>
      <span className="mb-3 w-fit rounded-full bg-white/10 px-3 py-1 text-xs font-medium uppercase tracking-wide text-mute">
        {CATEGORY_LABEL[card.category] ?? card.category}
      </span>
      <h2 className="text-3xl font-bold leading-tight">{card.name}</h2>
      <div className="mt-3 flex flex-wrap gap-2 text-xs text-mute">
        {card.where && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-gold">Today · {card.where}</span>}
        {card.days_served != null && <span>Served {card.days_served} days in the last 2 months</span>}
        {card.likes > 0 && <span>· {card.likes} Terps love it</span>}
      </div>
      {card.diet_tags.length > 0 && (
        <div className="mt-3 flex gap-2">
          {card.diet_tags.map((d) => (
            <span key={d} className="rounded-full border border-green-500/40 px-2 py-0.5 text-xs text-green-400">
              {d}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
