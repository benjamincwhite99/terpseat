import { useState, type ReactNode } from 'react';
import { haptic } from '../lib/haptics';

/** iOS-style on/off switch. */
export function Switch({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        haptic('tick');
        onChange(!on);
      }}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-200 disabled:opacity-40 ${
        on ? 'bg-terp' : 'bg-white/15'
      }`}
    >
      <span
        className={`absolute left-0 top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow-md transition-transform duration-200 ${
          on ? 'translate-x-[22px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}

/** A titled group of rows, like an iOS Settings section. */
export function Group({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-2 px-4 text-[13px] font-medium uppercase tracking-wide text-mute">{title}</h2>}
      <div className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl bg-card ring-1 ring-white/[0.06]">
        {children}
      </div>
      {footer && <p className="mt-2 px-4 text-xs leading-relaxed text-mute">{footer}</p>}
    </section>
  );
}

/** Small rounded icon tile at the start of a row. */
export function IconTile({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-white ${color}`} aria-hidden>
      <svg
        viewBox="0 0 24 24"
        className="h-[18px] w-[18px]"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </span>
  );
}

/** A plain row: icon, label, and whatever goes on the right. */
export function Row({ icon, label, detail, right }: { icon?: ReactNode; label: ReactNode; detail?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">
      {icon}
      <div className="min-w-0 flex-1">
        <div className="text-[15px]">{label}</div>
        {detail && <div className="text-xs text-mute">{detail}</div>}
      </div>
      {right}
    </div>
  );
}

/** A row that expands in place to show its settings. */
export function Disclosure({
  icon,
  label,
  summary,
  children,
  defaultOpen = false,
}: {
  icon?: ReactNode;
  label: string;
  summary?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-white/[0.04]"
      >
        {icon}
        <span className="flex-1 text-[15px]">{label}</span>
        {summary != null && <span className="max-w-[45%] truncate text-sm text-mute">{summary}</span>}
        <Chevron open={open} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <div className="border-t border-white/[0.06] bg-black/20">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function Chevron({ open }: { open?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`h-4 w-4 shrink-0 text-mute transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/** A labelled switch row inside a Disclosure. */
export function SwitchRow({ label, on, onChange, disabled }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex min-h-[48px] items-center gap-3 py-2 pl-[60px] pr-4">
      <span className="flex-1 text-[15px]">{label}</span>
      <Switch on={on} onChange={onChange} label={label} disabled={disabled} />
    </label>
  );
}
