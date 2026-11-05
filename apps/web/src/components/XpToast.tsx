import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { levelForXp, levelProgress } from '@terpseat/shared';
import { statsQuery } from '../lib/data';
import { haptic } from '../lib/haptics';
import { navigate } from '../lib/router';
import { onXpMayHaveChanged } from '../lib/xp-events';

/** Wait for a burst of swipes to finish so they add up to one popup. */
const SETTLE_MS = 900;
const SHOW_MS = 3200;

interface Gain {
  from: number;
  to: number;
  /** Bumps on every new gain so the bar re-animates. */
  id: number;
}

/**
 * "+12 XP" popup with the level bar filling up, shown after anything that
 * earned XP. Amounts come from the server (my_stats), so the popup always
 * agrees with the Stats page, and re-swiping a dish you already rated doesn't
 * fake a gain.
 */
export function XpToast({ userId }: { userId?: string }) {
  const qc = useQueryClient();
  const base = useRef<number | undefined>(undefined);
  const [gain, setGain] = useState<Gain>();
  const [visible, setVisible] = useState(false);

  // Baseline XP when the user signs in, so the first gain has a "before".
  useEffect(() => {
    base.current = undefined;
    if (!userId) return;
    qc.fetchQuery({ ...statsQuery(userId), staleTime: 60_000 })
      .then((s) => (base.current ??= s.xp))
      .catch(() => {});
  }, [userId, qc]);

  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      try {
        const { xp } = await qc.fetchQuery({ ...statsQuery(userId), staleTime: 0 });
        const before = base.current;
        base.current = xp;
        if (before === undefined || xp <= before) return; // undo / no change: stay quiet
        // A level-up always buzzes; a plain gain doesn't if the action that earned it just did (check-in tap).
        if (levelForXp(xp) > levelForXp(before)) haptic('levelUp');
        else haptic('success', { skipIfWithinMs: 3000 });
        setGain((g) => ({ from: before, to: xp, id: (g?.id ?? 0) + 1 }));
        setVisible(true);
      } catch {
        /* offline: skip the popup */
      }
    };
    const off = onXpMayHaveChanged(() => {
      clearTimeout(timer);
      timer = setTimeout(check, SETTLE_MS);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [userId, qc]);

  // Auto-hide; a new gain restarts the clock.
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => setVisible(false), SHOW_MS);
    return () => clearTimeout(t);
  }, [visible, gain?.id]);

  if (!gain) return null;
  return (
    <div
      className={`pointer-events-none pt-safe fixed inset-x-0 top-0 z-30 mx-auto max-w-lg px-4 transition-all duration-300 ease-out motion-reduce:transition-none ${
        visible ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0'
      }`}
      role="status"
      aria-live="polite"
    >
      <button
        onClick={() => {
          setVisible(false);
          navigate('/stats');
        }}
        tabIndex={visible ? 0 : -1}
        className={`w-full rounded-2xl border border-gold/30 bg-card/95 p-3 text-left shadow-xl shadow-black/40 backdrop-blur ${
          visible ? 'pointer-events-auto' : ''
        }`}
      >
        <GainBody key={gain.id} gain={gain} />
      </button>
    </div>
  );
}

/** Animates the bar from the old XP to the new; on a level-up it fills, then starts the new level. */
function GainBody({ gain }: { gain: Gain }) {
  const before = levelProgress(gain.from);
  const after = levelProgress(gain.to);
  const leveledUp = after.level > before.level;
  const pct = (p: { into: number; span: number }) => `${Math.min(100, (p.into / p.span) * 100)}%`;

  // Phase 0: old width. Phase 1: grow (to full on a level-up). Phase 2: new level's bar.
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const t1 = setTimeout(() => setPhase(1), 60);
    const t2 = leveledUp ? setTimeout(() => setPhase(2), 800) : undefined;
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [leveledUp]);

  const width = phase === 0 ? pct(before) : !leveledUp ? pct(after) : phase === 1 ? '100%' : pct(after);
  const shown = leveledUp && phase === 2 ? after : before;
  // Snap back to 0 at the level change, then animate.
  const animate = !(leveledUp && phase === 2);

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-lg font-bold text-gold">+{gain.to - gain.from} XP</span>
        <span className="truncate text-xs text-mute">
          {leveledUp && phase === 2 ? (
            <span className="font-semibold text-white">🎉 Level up! Level {after.level} · {after.title}</span>
          ) : (
            `Level ${shown.level} · ${shown.title}`
          )}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/40">
        <LevelBar width={width} animate={animate} />
      </div>
      <p className="mt-1.5 text-[11px] text-mute">
        {leveledUp && phase < 2 ? 'Leveling up…' : `${after.toNext} XP to level ${after.level + 1}`}
      </p>
    </>
  );
}

function LevelBar({ width, animate }: { width: string; animate: boolean }) {
  // On a level-up the bar snaps to empty with no transition, then grows into the new level.
  const [bar, setBar] = useState({ w: animate ? width : '0%', smooth: animate });
  useEffect(() => {
    if (animate) return setBar({ w: width, smooth: true });
    setBar({ w: '0%', smooth: false });
    let r2 = 0;
    const r1 = requestAnimationFrame(() => (r2 = requestAnimationFrame(() => setBar({ w: width, smooth: true }))));
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [width, animate]);
  return (
    <div
      className={`h-full rounded-full bg-gold ${bar.smooth ? 'transition-[width] duration-700 ease-out motion-reduce:transition-none' : ''}`}
      style={{ width: bar.w }}
    />
  );
}
