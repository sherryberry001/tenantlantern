'use client';
import { Button, buttonClass, cn, Empty, fieldClass, Mono, Pill, Severity, StatusPill, type Tone } from '@guardian/ui';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Download, Search } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';

export interface Column { key: string; label: string; kind?: 'text' | 'mono' | 'status' | 'severity' | 'number' | 'date' | 'pill' | 'tags'; filter?: boolean; tones?: Record<string, Tone>; hideOnMobile?: boolean; wide?: boolean }
export type Cell = string | number | null | string[];
export interface Row { id: string; href?: string; cells: Record<string, Cell>; sub?: string }
const RANK: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3, FAIL: 0, WARNING: 1, ERROR: 2, UNKNOWN: 3, PASS: 4, NOT_APPLICABLE: 5 };
const LABEL: Record<string, string> = { FAIL: 'Fail', WARNING: 'Warning', ERROR: 'Error', UNKNOWN: 'Unknown', PASS: 'Pass', NOT_APPLICABLE: 'Not applicable' };
const str = (v: Cell | undefined) => (v === null || v === undefined ? '' : Array.isArray(v) ? v.join(', ') : String(v));
const csvCell = (v: Cell | undefined) => { let s = str(v); if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
const PAGE = 25;

export function DataTable({ columns, rows, name, initialQuery = '', initialFilters = {}, sort: initialSort, empty = 'Nothing matches these filters.' }: { columns: Column[]; rows: Row[]; name: string; initialQuery?: string; initialFilters?: Record<string, string>; sort?: { key: string; desc?: boolean }; empty?: string }) {
  const [q, setQ] = useState(initialQuery), [filters, setFilters] = useState(initialFilters), [sort, setSort] = useState(initialSort), [page, setPage] = useState(0);
  const options = useMemo(() => Object.fromEntries(columns.filter((c) => c.filter).map((c) => [c.key, [...new Set(rows.flatMap((r) => { const v = r.cells[c.key]; return Array.isArray(v) ? v : [str(v)]; }))].filter(Boolean).sort((a, b) => (RANK[a] ?? 9) - (RANK[b] ?? 9) || a.localeCompare(b))])), [columns, rows]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = rows.filter((r) => Object.entries(filters).every(([k, v]) => !v || (Array.isArray(r.cells[k]) ? (r.cells[k] as string[]).includes(v) : str(r.cells[k]) === v)) && (!needle || `${Object.values(r.cells).map(str).join(' ')} ${r.sub ?? ''}`.toLowerCase().includes(needle)));
    if (!sort) return out;
    const val = (r: Row) => r.cells[sort.key];
    return [...out].sort((a, b) => { const x = val(a), y = val(b); const n = typeof x === 'number' && typeof y === 'number' ? x - y : str(x) in RANK && str(y) in RANK ? RANK[str(x)]! - RANK[str(y)]! : str(x).localeCompare(str(y)); return sort.desc ? -n : n; });
  }, [rows, q, filters, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1), view = shown.slice(at * PAGE, (at + 1) * PAGE);
  const save = () => {
    const blob = new Blob(['\uFEFF' + [columns.map((c) => csvCell(c.label)), ...shown.map((r) => columns.map((c) => csvCell(r.cells[c.key])))].map((l) => l.join(',')).join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const cell = (c: Column, v: Cell | undefined) => {
    if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return <span className="text-ink-3">None</span>;
    if (c.kind === 'status') return <StatusPill status={str(v)} />;
    if (c.kind === 'severity') return <Severity level={str(v)} />;
    if (c.kind === 'mono') return <Mono className="whitespace-nowrap">{str(v)}</Mono>;
    if (c.kind === 'pill') return <Pill tone={c.tones?.[str(v)] ?? 'muted'} className="first-letter:uppercase">{str(v)}</Pill>;
    if (c.kind === 'tags') return <span className="flex flex-wrap gap-1">{(v as string[]).slice(0, 4).map((x) => <Pill key={x} tone={c.tones?.[x] ?? 'muted'}>{x}</Pill>)}{(v as string[]).length > 4 && <span className="text-xs text-ink-3">+{(v as string[]).length - 4}</span>}</span>;
    if (c.kind === 'number') return (v as number).toLocaleString('en-US');
    return str(v);
  };
  return (
    <div className="min-w-0 rounded-lg border bg-surface">
      <div className="no-print flex flex-wrap items-center gap-2 border-b p-2.5">
        <label className="relative min-w-44 flex-1 sm:max-w-72"><span className="sr-only">Search this table</span><Search className="absolute top-2 left-2.5 size-4 text-ink-3" /><input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Search" className={cn(fieldClass, 'pl-8')} /></label>
        {columns.filter((c) => c.filter).map((c) => <select key={c.key} aria-label={`Filter by ${c.label.toLowerCase()}`} value={filters[c.key] ?? ''} onChange={(e) => { setFilters((f) => ({ ...f, [c.key]: e.target.value })); setPage(0); }} className={cn(fieldClass, 'w-auto max-w-44', filters[c.key] && 'border-accent')}><option value="">{c.label}: all</option>{options[c.key]!.map((o) => <option key={o} value={o}>{LABEL[o] ?? o}</option>)}</select>)}
        {(q || Object.values(filters).some(Boolean)) && <Button variant="ghost" onClick={() => { setQ(''); setFilters({}); setPage(0); }}>Clear</Button>}
        <span className="ml-auto text-xs text-ink-3" aria-live="polite">{shown.length === rows.length ? rows.length.toLocaleString('en-US') : `${shown.length} of ${rows.length}`}</span>
        <Button variant="ghost" onClick={save} disabled={!shown.length}><Download />CSV</Button>
      </div>
      {view.length ? <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`${name} table`}><table className="w-full text-left text-sm">
        <thead><tr className="border-b">{columns.map((c) => <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined} className={cn('px-3 py-1 font-medium whitespace-nowrap text-ink-2 first:pl-4', c.kind === 'number' && 'text-right', c.hideOnMobile && 'hidden md:table-cell')}><button type="button" onClick={() => setSort((s) => (s?.key === c.key ? { key: c.key, desc: !s.desc } : { key: c.key }))} className="inline-flex h-7 items-center gap-1 rounded hover:text-ink">{c.label}{sort?.key === c.key ? (sort.desc ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />) : <ChevronsUpDown className="size-3 opacity-40" />}</button></th>)}</tr></thead>
        <tbody>{view.map((r) => <tr key={r.id} className="border-b last:border-0 hover:bg-hover">{columns.map((c, i) => <td key={c.key} className={cn('px-3 py-2 align-top first:pl-4', c.kind === 'number' && 'text-right tabular-nums', c.kind === 'date' && 'whitespace-nowrap tabular-nums', c.wide && 'min-w-64', c.hideOnMobile && 'hidden md:table-cell')}>{i === 0 && r.href ? <Link href={r.href} className="font-medium underline-offset-2 hover:underline">{cell(c, r.cells[c.key])}</Link> : i === 0 ? <span className="font-medium">{cell(c, r.cells[c.key])}</span> : cell(c, r.cells[c.key])}{i === 0 && r.sub && <span className="block max-w-72 truncate lg:max-w-md text-xs text-ink-3">{r.sub}</span>}</td>)}</tr>)}</tbody>
      </table></div> : <Empty icon={Search} title={rows.length ? empty : 'Nothing here'} />}
      {pages > 1 && <div className="no-print flex items-center justify-end gap-2 border-t p-2 text-sm text-ink-2"><span>Page {at + 1} of {pages}</span><button type="button" aria-label="Previous page" disabled={!at} onClick={() => setPage(at - 1)} className={buttonClass('secondary', 'px-2')}><ChevronLeft /></button><button type="button" aria-label="Next page" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} className={buttonClass('secondary', 'px-2')}><ChevronRight /></button></div>}
    </div>
  );
}
