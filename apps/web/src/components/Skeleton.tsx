/**
 * Loading placeholders shaped like the real content, so pages don't jump when
 * data arrives. Screen readers get one "Loading" status per skeleton.
 */

/** One placeholder shape. `onCard` uses a lighter base for shapes inside a card. */
export function Bone({ className = '', onCard = false }: { className?: string; onCard?: boolean }) {
  return <div className={`skeleton rounded-lg ${onCard ? 'skeleton-on-card' : ''} ${className}`} />;
}

function Loading({ label, children, className = '' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-label={label} aria-busy className={className}>
      {children}
    </div>
  );
}

/** Hero card, three trending tiles and a few collapsed halls. */
export function TodaySkeleton() {
  return (
    <Loading label="Loading today's menus">
      <div className="mb-6 rounded-2xl bg-card p-5">
        <Bone onCard className="h-4 w-28" />
        <Bone onCard className="mt-3 h-7 w-48" />
        <Bone onCard className="mt-3 h-4 w-64 max-w-full" />
      </div>
      <Bone className="mb-2 h-6 w-44" />
      <div className="mb-6 grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
            <Bone onCard className="h-20 rounded-none" />
            <div className="p-3">
              <Bone onCard className="h-4 w-full" />
              <Bone onCard className="mt-2 h-3 w-10" />
            </div>
          </div>
        ))}
      </div>
      {[0, 1, 2].map((i) => (
        <HallRowSkeleton key={i} open={i === 0} />
      ))}
    </Loading>
  );
}

function HallRowSkeleton({ open }: { open: boolean }) {
  return (
    <div className="mb-3 rounded-2xl bg-card ring-1 ring-white/[0.06]">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <Bone onCard className="h-4 w-4" />
        <Bone onCard className="h-5 flex-1" />
        <Bone onCard className="h-4 w-14" />
      </div>
      {open && (
        <div className="space-y-3 border-t border-line px-4 py-3">
          {[0, 1].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Bone onCard className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="flex-1">
                <Bone onCard className="h-4 w-2/3" />
                <Bone onCard className="mt-2 h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Chat posts with varying line lengths. */
export function FeedSkeleton({ count = 4 }: { count?: number }) {
  const widths = ['w-11/12', 'w-2/3', 'w-4/5', 'w-1/2'];
  return (
    <Loading label="Loading posts" className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-3">
          <div className="flex items-center gap-2">
            <Bone onCard className="h-5 w-12 rounded-full" />
            <Bone onCard className="h-3 w-8" />
          </div>
          <Bone onCard className={`mt-3 h-4 ${widths[i % widths.length]}`} />
          {i % 2 === 0 && <Bone onCard className="mt-2 h-4 w-2/5" />}
          <Bone onCard className="mt-3 h-4 w-6" />
        </div>
      ))}
    </Loading>
  );
}

/** Level card, four tiles and a chart card. */
export function StatsSkeleton() {
  return (
    <Loading label="Loading stats" className="space-y-5 pt-2">
      <Bone className="h-9 w-24" />
      <div className="rounded-2xl bg-card p-5">
        <div className="flex items-end justify-between">
          <div>
            <Bone onCard className="h-4 w-20" />
            <Bone onCard className="mt-2 h-9 w-32" />
          </div>
          <Bone onCard className="h-4 w-14" />
        </div>
        <Bone onCard className="mt-4 h-2.5 rounded-full" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl bg-card ring-1 ring-white/[0.06] p-4">
            <Bone onCard className="h-7 w-12" />
            <Bone onCard className="mt-2 h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="space-y-3 rounded-2xl bg-card ring-1 ring-white/[0.06] p-5">
        <Bone onCard className="h-5 w-28" />
        {[0, 1, 2].map((i) => (
          <Bone key={i} onCard className="h-3 rounded-full" />
        ))}
      </div>
    </Loading>
  );
}

/** A stacked swipe card. */
export function SwipeSkeleton() {
  return (
    <Loading label="Loading dishes" className="relative mx-auto h-[26rem] w-full max-w-sm">
      <div className="absolute inset-x-4 top-3 h-full rounded-3xl bg-card ring-1 ring-white/[0.06] opacity-50" />
      <div className="absolute inset-0 overflow-hidden rounded-3xl bg-card ring-1 ring-white/[0.06]">
        <Bone onCard className="h-3/4 rounded-none" />
        <div className="p-5">
          <Bone onCard className="h-6 w-3/5" />
          <Bone onCard className="mt-3 h-4 w-2/5" />
        </div>
      </div>
    </Loading>
  );
}

/** Generic list rows (thumbnail + two lines). */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Loading label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          <Bone className="h-11 w-11 shrink-0 rounded-xl" />
          <div className="flex-1">
            <Bone className="h-4 w-1/2" />
            <Bone className="mt-2 h-3 w-1/4" />
          </div>
        </div>
      ))}
    </Loading>
  );
}
