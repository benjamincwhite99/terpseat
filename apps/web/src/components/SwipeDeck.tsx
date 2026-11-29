import { useEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useTransform, type PanInfo } from 'motion/react';
import { creditLine, dishEmoji } from '@terpseat/shared';
import type { DeckFood } from '../lib/data';
import { DishImage } from './DishImage';
import { haptic } from '../lib/haptics';
import { CATEGORY_LABEL } from '../lib/format';

const THRESHOLD = 110;

export function SwipeDeck({
  cards,
  round,
  enterFrom,
  onSwipe,
  onUndo,
}: {
  cards: DeckFood[];
  /** Bumped on every swipe and undo, so a card that loops back remounts fresh. */
  round: number;
  /** After an undo, the card flies back in from the side it left. */
  enterFrom?: -1 | 1;
  onSwipe: (card: DeckFood, liked: boolean) => void;
  onUndo?: () => void;
}) {
  const top = cards[0];
  const next = cards[1];
  if (!top) return null;

  return (
    <div className="relative mx-auto h-[27rem] w-full max-w-sm select-none">
      {next && next.dish_id !== top.dish_id && <Card key={`${next.dish_id}:${round}:behind`} card={next} behind />}
      <TopCard key={`${top.dish_id}:${round}`} card={top} enterFrom={enterFrom} onSwipe={(liked) => onSwipe(top, liked)} onUndo={onUndo} />
    </div>
  );
}

function TopCard({
  card,
  enterFrom,
  onSwipe,
  onUndo,
}: {
  card: DeckFood;
  enterFrom?: -1 | 1;
  onSwipe: (liked: boolean) => void;
  onUndo?: () => void;
}) {
  const x = useMotionValue(enterFrom ? enterFrom * 520 : 0);
  const rotate = useTransform(x, [-200, 200], [-14, 14]);
  const likeOpacity = useTransform(x, [20, THRESHOLD], [0, 1]);
  const nopeOpacity = useTransform(x, [-THRESHOLD, -20], [1, 0]);
  const [leaving, setLeaving] = useState(false);
  // Which side of the threshold the drag is on, so crossing it ticks once.
  const zone = useRef<-1 | 0 | 1>(0);

  useEffect(() => {
    if (enterFrom) animate(x, 0, { type: 'spring', stiffness: 300, damping: 28 });
  }, []);

  const fling = (liked: boolean) => {
    if (leaving) return;
    setLeaving(true);
    haptic('swipe');
    animate(x, liked ? 520 : -520, { duration: 0.25 }).then(() => onSwipe(liked));
  };

  const onDrag = (_: unknown, info: PanInfo) => {
    const z = info.offset.x > THRESHOLD ? 1 : info.offset.x < -THRESHOLD ? -1 : 0;
    if (z !== zone.current && z !== 0) haptic('tick');
    zone.current = z;
  };

  const onDragEnd = (_: unknown, info: PanInfo) => {
    zone.current = 0;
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
        onDrag={onDrag}
        onDragEnd={onDragEnd}
      >
        <Card card={card}>
          <motion.span style={{ opacity: likeOpacity }} className="absolute left-5 top-5 z-10 rotate-[-12deg] rounded-lg border-4 border-green-400 px-3 py-1 text-2xl font-black text-green-400">
            YUM
          </motion.span>
          <motion.span style={{ opacity: nopeOpacity }} className="absolute right-5 top-5 z-10 rotate-[12deg] rounded-lg border-4 border-terp px-3 py-1 text-2xl font-black text-terp">
            NOPE
          </motion.span>
        </Card>
      </motion.div>
      <div className="absolute -bottom-[5.5rem] left-0 right-0 flex items-center justify-center gap-6">
        <button
          aria-label="Dislike"
          onClick={() => fling(false)}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-card text-terp shadow-lg ring-1 ring-white/[0.08] transition-transform active:scale-90"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        <button
          aria-label="Undo last swipe"
          onClick={() => {
            haptic('tick');
            onUndo?.();
          }}
          disabled={!onUndo || leaving}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-card text-gold shadow-lg ring-1 ring-white/[0.08] transition-transform active:scale-90 disabled:text-white/20"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </button>
        <button
          aria-label="Like"
          onClick={() => fling(true)}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-terp to-terp-dark text-white shadow-lg shadow-terp/30 transition-transform active:scale-90"
        >
          <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden>
            <path d="M12 21s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 11c0 5.65-7 10-7 10z" />
          </svg>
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
      {card.image_url ? (
        <>
          <DishImage
            name={card.name}
            category={card.category}
            imageUrl={card.image_url}
            width={500}
            className="pointer-events-none absolute inset-0 h-full w-full"
            emojiClass="text-[7.5rem]"
          />
          {/* Darken the bottom so text stays readable over any photo. */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black via-black/60 to-transparent" />
        </>
      ) : (
        <>
          <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-terp/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-10 h-48 w-48 rounded-full bg-gold/10 blur-3xl" />
        </>
      )}
      {children}
      {card.previous !== undefined && (
        <span className="absolute left-1/2 top-5 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/50 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur">
          {card.previous ? '♥ You liked this' : '✕ You passed on this'}
        </span>
      )}
      <div className="relative flex flex-1 items-center justify-center">
        {!card.image_url && (
          <div className="relative">
            <div className="absolute inset-0 scale-150 rounded-full bg-white/5 blur-2xl" />
            <span className="relative block text-[7.5rem] leading-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.5)]" aria-hidden>
              {dishEmoji(card.name, card.category)}
            </span>
          </div>
        )}
      </div>
      <span className="relative mb-3 w-fit rounded-full bg-white/15 px-3 py-1 text-xs font-medium uppercase tracking-wide text-white/80 backdrop-blur">
        {CATEGORY_LABEL[card.category] ?? card.category}
      </span>
      <h2 className="relative text-3xl font-bold leading-tight drop-shadow">{card.name}</h2>
      <div className="relative mt-3 flex flex-wrap gap-2 text-xs text-white/70">
        {card.where && <span className="rounded-full bg-gold/15 px-2 py-0.5 text-gold">Today · {card.where}</span>}
        {card.days_served != null && <span>Served {card.days_served} days in the last 2 months</span>}
        {card.likes > 0 && <span>· {card.likes} students love it</span>}
      </div>
      {card.image_url && card.image_credit && (
        <p className="relative mt-2 truncate text-[10px] text-white/50">{creditLine(card.image_credit)} · stock photo</p>
      )}
      {card.diet_tags.length > 0 && (
        <div className="relative mt-3 flex gap-2">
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
