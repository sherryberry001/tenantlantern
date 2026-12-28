'use client';
import { useSyncExternalStore } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface TrendPoint { date: string; security: number | null; copilot: number | null; coverage: number }
const SERIES = [{ key: 'security', label: 'Security', color: 'var(--chart-1)' }, { key: 'copilot', label: 'Copilot readiness', color: 'var(--chart-2)' }] as const;
const day = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const none = () => () => {};

export function Trend({ points }: { points: TrendPoint[] }) {
  const ready = useSyncExternalStore(none, () => true, () => false);
  const last = points.at(-1);
  return (
    <figure>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">{SERIES.map((s) => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3.5 rounded" style={{ background: s.color }} />{s.label}{last && <strong className="font-semibold text-ink">{last[s.key] ?? 'n/a'}</strong>}</span>)}</div>
      <div className="h-52" aria-hidden="true">{ready && <ResponsiveContainer width="100%" height="100%"><LineChart accessibilityLayer={false} data={points} margin={{ top: 8, right: 10, bottom: 0, left: -18 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" /><XAxis dataKey="date" tickFormatter={day} tick={{ fill: 'var(--ink-3)', fontSize: 12 }} axisLine={{ stroke: 'var(--line-strong)' }} tickLine={false} minTickGap={24} /><YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: 'var(--ink-3)', fontSize: 12 }} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ stroke: 'var(--line-strong)' }} content={({ active, payload, label }) => active && payload?.length ? <div className="rounded-md border bg-raised px-3 py-2 text-xs shadow-pop"><p className="mb-1 text-ink-3">{day(String(label))}</p>{SERIES.map((s) => <p key={s.key} className="flex items-center gap-2"><span className="h-0.5 w-3" style={{ background: s.color }} /><strong>{(payload[0]!.payload as TrendPoint)[s.key] ?? 'n/a'}</strong><span className="text-ink-2">{s.label}</span></p>)}<p className="mt-1 text-ink-3">Coverage {(payload[0]!.payload as TrendPoint).coverage}%</p></div> : null} />
        {SERIES.map((s) => <Line key={s.key} type="linear" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={{ r: 3, fill: s.color, stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />)}
      </LineChart></ResponsiveContainer>}</div>
      <div className="sr-only"><table><caption>Scores over time</caption><thead><tr><th>Date</th><th>Security</th><th>Copilot readiness</th></tr></thead><tbody>{points.map((p) => <tr key={p.date}><td>{day(p.date)}</td><td>{p.security ?? 'n/a'}</td><td>{p.copilot ?? 'n/a'}</td></tr>)}</tbody></table></div>
    </figure>
  );
}
