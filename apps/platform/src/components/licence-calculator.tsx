'use client';
import type { LicenceRow } from '@guardian/core/licensing';
import { Button, cn, fieldClass, Panel, Stat, StatRow } from '@guardian/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { savePrices } from '@/server/actions';
import { toast } from './toast';

export function LicenceCalculator({ tenantId, rows, currency, canEdit }: { tenantId: string; rows: LicenceRow[]; currency: string; canEdit: boolean }) {
  const router = useRouter(), [pending, start] = useTransition();
  const [cur, setCur] = useState(currency), [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.part, r.price === null ? '' : String(r.price)]))), [share, setShare] = useState(100);
  const calc = rows.map((r) => { const p = Number(prices[r.part]), n = r.unassigned + r.unused + r.overlapping; return { ...r, n, save: prices[r.part]?.trim() && Number.isFinite(p) ? n * p : null, cost: Number.isFinite(p) ? p * r.enabled : 0 }; });
  const month = (calc.reduce((t, r) => t + (r.save ?? 0), 0) * share) / 100, total = calc.reduce((t, r) => t + r.cost, 0), bought = rows.reduce((t, r) => t + r.enabled, 0), used = rows.reduce((t, r) => t + r.consumed, 0);
  const money = (x: number) => { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(x); } catch { return `${Math.round(x).toLocaleString('en-US')} ${cur}`; } };
  const blank = rows.filter((r) => !prices[r.part]?.trim()).length;
  return (
    <>
      <StatRow className="mb-4"><Stat label="Estimated annual saving" value={money(month * 12)} note={`If you reclaim ${share}%`} /><Stat label="Estimated monthly saving" value={money(month)} note={`of ${money(total)} in total`} /><Stat label="Licences to review" value={rows.reduce((t, r) => t + r.unassigned + r.unused + r.overlapping, 0)} note={`of ${bought}`} /><Stat label="Assigned" value={bought ? `${Math.round((used / bought) * 100)}%` : 'n/a'} note={`${used} of ${bought}`} /></StatRow>
      <Panel title="Inventory and calculator" note="Enter your own prices per licence and month. The result is an estimate, not a confirmed saving." bodyClass="p-0" action={canEdit && <Button disabled={pending} onClick={() => start(async () => { const r = await savePrices(tenantId, cur, prices); toast(r.error ?? 'Prices saved.', r.error ? 'error' : 'info'); router.refresh(); })}>Save prices</Button>}>
        <div className="flex flex-wrap items-end gap-4 border-b p-4"><label className="block text-xs text-ink-2">Currency<input value={cur} maxLength={3} onChange={(e) => setCur(e.target.value.toUpperCase())} className={cn(fieldClass, 'mt-1 block w-20')} /></label><label className="min-w-52 flex-1 text-xs text-ink-2 sm:max-w-80">Share you expect to reclaim: {share}%<input type="range" min={0} max={100} step={5} value={share} onChange={(e) => setShare(Number(e.target.value))} className="mt-2 block w-full accent-accent-fill" /></label>{blank > 0 && <p className="text-sm text-ink-2">{blank} {blank === 1 ? 'product has' : 'products have'} no price and {blank === 1 ? 'is' : 'are'} not counted.</p>}</div>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Licence inventory"><table className="w-full text-sm"><thead><tr className="border-b text-ink-2">{['Product', 'Purchased', 'Assigned', 'Unassigned', 'Unused accounts', 'Overlapping', 'Price', 'Monthly estimate'].map((h, i) => <th key={h} scope="col" className={cn('px-3 py-2 font-medium whitespace-nowrap first:pl-4 last:pr-4', i ? 'text-right' : 'text-left')}>{h}</th>)}</tr></thead>
          <tbody>{calc.map((r) => <tr key={r.skuId} className="border-b last:border-0"><td className="px-3 py-2 min-w-44 pl-4 font-medium">{r.name}</td>{[r.enabled, r.consumed, r.unassigned, r.unused, r.overlapping].map((x, i) => <td key={i} className={cn('px-3 text-right tabular-nums', i > 1 && !x && 'text-ink-3')}>{x}</td>)}<td className="px-3 py-1.5 text-right"><input aria-label={`Price for ${r.name}`} inputMode="decimal" value={prices[r.part]} onChange={(e) => setPrices((p) => ({ ...p, [r.part]: e.target.value.replace(',', '.') }))} className={cn(fieldClass, 'ml-auto w-20 text-right tabular-nums')} /></td><td className="px-3 pr-4 text-right font-medium tabular-nums">{r.save === null ? <span className="font-normal text-ink-3">No price</span> : money(r.save)}</td></tr>)}</tbody></table></div>
      </Panel>
    </>
  );
}
