import { clsx, type ClassValue } from 'clsx';
import { AlertOctagon, AlertTriangle, ArrowDown, CheckCircle2, CircleDashed, CircleHelp, CircleSlash, Info, OctagonX, XCircle } from 'lucide-react';
import type { ButtonHTMLAttributes, ComponentType, HTMLAttributes, ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

/** Three linked findings inside a shield outline: the graph is the product. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={cn('size-7', className)} aria-hidden="true">
      <path d="M11.5 7.5a4.5 4.5 0 0 1 9 0" stroke="var(--accent-fill)" strokeWidth="2" /><rect x="9" y="6.75" width="14" height="3" rx="1.5" fill="var(--accent-fill)" /><rect x="6.5" y="10.75" width="19" height="15" rx="4.5" fill="var(--accent-fill)" /><rect x="10" y="26.75" width="12" height="3" rx="1.5" fill="var(--accent-fill)" />
      <path d="m12 15 8.5 1.25-5 5.25Z" stroke="#fff" strokeOpacity=".6" strokeWidth="1.4" strokeLinejoin="round" /><circle cx="12" cy="15" r="2" fill="#fff" /><circle cx="20.5" cy="16.25" r="2" fill="#fff" /><circle cx="15.5" cy="21.5" r="2" fill="#fff" />
    </svg>
  );
}

const BUTTON = {
  primary: 'bg-accent-fill text-white hover:brightness-110',
  secondary: 'border bg-surface text-ink hover:bg-hover',
  ghost: 'text-ink-2 hover:bg-hover hover:text-ink',
  danger: 'border border-critical/40 bg-surface text-critical hover:bg-critical-soft',
};
export const buttonClass = (variant: keyof typeof BUTTON = 'secondary', className?: string) =>
  cn('inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-[background,filter,color] duration-150 disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0', BUTTON[variant], className);
export function Button({ variant, className, type = 'button', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON }) {
  return <button type={type} className={buttonClass(variant, className)} {...p} />;
}
export const fieldClass = 'h-8 w-full rounded-md border bg-surface px-2.5 text-sm text-ink placeholder:text-ink-3 focus-visible:outline-offset-0 disabled:opacity-60';

type Icon = ComponentType<{ className?: string }>;
export type Tone = 'good' | 'critical' | 'high' | 'medium' | 'low' | 'muted' | 'accent';
const TONE: Record<Tone, string> = { good: 'bg-good-soft text-good', critical: 'bg-critical-soft text-critical', high: 'bg-high-soft text-high', medium: 'bg-medium-soft text-medium', low: 'bg-low-soft text-low', muted: 'bg-muted-soft text-ink-2', accent: 'bg-accent-soft text-accent' };
export function Pill({ tone = 'muted', icon: I, children, className }: { tone?: Tone; icon?: Icon; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex h-5.5 items-center gap-1 rounded px-1.5 text-xs font-medium whitespace-nowrap', TONE[tone], className)}>{I && <I className="size-3.5 shrink-0" />}{children}</span>;
}
const STATUS: Record<string, { label: string; tone: Tone; icon: Icon }> = {
  PASS: { label: 'Pass', tone: 'good', icon: CheckCircle2 }, FAIL: { label: 'Fail', tone: 'critical', icon: XCircle }, WARNING: { label: 'Warning', tone: 'medium', icon: AlertTriangle },
  UNKNOWN: { label: 'Unknown', tone: 'muted', icon: CircleHelp }, ERROR: { label: 'Error', tone: 'high', icon: OctagonX }, NOT_APPLICABLE: { label: 'Not applicable', tone: 'muted', icon: CircleSlash },
};
export const statusLabel = (s: string) => STATUS[s]?.label ?? s;
export function StatusPill({ status }: { status: string }) { const s = STATUS[status] ?? { label: status, tone: 'muted' as const, icon: CircleDashed }; return <Pill tone={s.tone} icon={s.icon}>{s.label}</Pill>; }
const SEVERITY: Record<string, { tone: string; icon: Icon }> = { critical: { tone: 'text-critical', icon: AlertOctagon }, high: { tone: 'text-high', icon: AlertTriangle }, medium: { tone: 'text-medium', icon: Info }, low: { tone: 'text-low', icon: ArrowDown } };
export function Severity({ level, className }: { level: string; className?: string }) {
  const s = SEVERITY[level] ?? SEVERITY.low!; const I = s.icon;
  return <span className={cn('inline-flex items-center gap-1.5 text-sm whitespace-nowrap capitalize', className)}><I className={cn('size-4 shrink-0', s.tone)} />{level}</span>;
}
export function Panel({ title, note, action, children, className, bodyClass, ...p }: Omit<HTMLAttributes<HTMLElement>, 'title'> & { title?: ReactNode; note?: ReactNode; action?: ReactNode; bodyClass?: string }) {
  return (
    <section className={cn('min-w-0 rounded-lg border bg-surface', className)} {...p}>
      {title && <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-2"><div className="min-w-0"><h2 className="text-sm font-semibold">{title}</h2>{note && <p className="text-xs text-ink-3">{note}</p>}</div>{action}</header>}
      <div className={cn('p-4', bodyClass)}>{children}</div>
    </section>
  );
}
export function PageHeader({ title, lead, children }: { title: ReactNode; lead?: ReactNode; children?: ReactNode }) {
  return <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3"><div className="max-w-2xl min-w-0"><h1 className="text-xl font-semibold">{title}</h1>{lead && <p className="mt-1 text-ink-2">{lead}</p>}</div>{children && <div className="flex flex-wrap items-center gap-2">{children}</div>}</div>;
}
export function Empty({ icon: I = CircleDashed, title, children, action }: { icon?: Icon; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="flex flex-col items-center px-6 py-12 text-center"><I className="mb-3 size-6 text-ink-3" /><p className="font-medium">{title}</p>{children && <div className="mt-1 max-w-md text-sm text-ink-2">{children}</div>}{action && <div className="mt-4">{action}</div>}</div>;
}
export function Notice({ tone = 'low', title, children }: { tone?: Tone; title?: string; children?: ReactNode }) {
  const I = tone === 'critical' || tone === 'high' || tone === 'medium' ? AlertTriangle : Info;
  return <div role="note" className={cn('flex gap-2.5 rounded-md px-3 py-2.5 text-sm', TONE[tone])}><I className="mt-0.5 size-4 shrink-0" /><div className="min-w-0 text-ink">{title && <p className="font-medium">{title}</p>}{children && <div className="text-ink-2">{children}</div>}</div></div>;
}
export function Meter({ value, label, className }: { value: number | null; label: string; className?: string }) {
  return <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? 0} aria-valuetext={value === null ? 'Not assessed' : `${value} of 100`} className={cn('h-2 overflow-hidden rounded-full bg-accent-soft', className)}>{value !== null && <div className="h-full rounded-full bg-chart-1" style={{ width: `${value}%` }} />}</div>;
}
export function Stat({ label, value, note, href, Link }: { label: string; value: ReactNode; note?: ReactNode; href?: string; Link?: ComponentType<{ href: string; className?: string; children: ReactNode }> }) {
  const body = <><p className="text-sm text-ink-2">{label}</p><p className="mt-0.5 text-2xl font-semibold tracking-tight">{value}</p>{note && <p className="mt-0.5 text-xs text-ink-3">{note}</p>}</>;
  return href && Link ? <Link href={href} className="block min-w-0 bg-surface p-4 transition-colors hover:bg-hover">{body}</Link> : <div className="min-w-0 bg-surface p-4">{body}</div>;
}
/** A row of figures sharing one frame, instead of a wall of separate cards. */
export function StatRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('grid gap-px overflow-hidden rounded-lg border bg-line [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]', className)}>{children}</div>;
}
export const Mono = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cn('font-mono text-xs [overflow-wrap:anywhere] text-ink-2', className)}>{children}</span>;
export const Skeleton = ({ className }: { className?: string }) => <div className={cn('animate-pulse rounded-md bg-muted-soft', className)} />;
