import { isFreeSku, licensedButUnused, overlappingLicences, skuName } from './controls/operations';
import type { DirectoryUser, Sku } from './types';

/** Monthly price per licence, keyed by skuPartNumber. Always entered by the user, never assumed. */
export type PriceList = Record<string, number>;
export interface LicenceRow { skuId: string; part: string; name: string; enabled: number; consumed: number; unassigned: number; unused: number; overlapping: number; price: number | null; monthlySaving: number | null }
export interface LicenceAnalysis { rows: LicenceRow[]; monthly: number; annual: number; reclaimable: number; unpriced: string[] }

/**
 * Estimated saving = (unassigned + held by unused accounts + redundant) * price.
 * A licence that is both unused and redundant counts once.
 */
export function analyseLicences(users: DirectoryUser[], skus: Sku[], prices: PriceList, now: Date, inactiveDays: number): LicenceAnalysis {
  const idle = new Set(licensedButUnused(users, now, inactiveDays).map((u) => u.id));
  const overlaps = overlappingLicences(users, skus);
  const rows = skus.filter((s) => !isFreeSku(s) && s.enabled > 0).map((s): LicenceRow => {
    const unassigned = Math.max(0, s.enabled - s.consumed);
    const unused = users.filter((u) => idle.has(u.id) && u.assignedSkuIds.includes(s.skuId)).length;
    const overlapping = new Set(overlaps.filter((o) => o.redundant === s.skuPartNumber && !idle.has(o.user.id)).map((o) => o.user.id)).size;
    const price = prices[s.skuPartNumber] ?? null;
    return { skuId: s.skuId, part: s.skuPartNumber, name: skuName(s.skuPartNumber), enabled: s.enabled, consumed: s.consumed, unassigned, unused, overlapping, price, monthlySaving: price === null ? null : (unassigned + unused + overlapping) * price };
  });
  const monthly = rows.reduce((t, r) => t + (r.monthlySaving ?? 0), 0);
  return { rows, monthly, annual: monthly * 12, reclaimable: rows.reduce((t, r) => t + r.unassigned + r.unused + r.overlapping, 0), unpriced: rows.filter((r) => r.price === null).map((r) => r.name) };
}
