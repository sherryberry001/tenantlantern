import { ACCOUNT_KINDS } from './account-kinds';
import { daysSince, isInactive, n } from './controls/helpers';
import { isFreeSku, overlappingLicences, skuName } from './controls/operations';
import type { PriceList } from './licensing';
import { freeLicencesScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, Sku } from './types';

/** What an account can lose when the licence goes. Everything else, such as Power BI or Visio, holds nothing in the account itself. */
type Holds = 'mail' | 'files' | 'phone';
const HOLDS: [Holds, RegExp][] = [['mail', /^EXCHANGE_(?!S_FOUNDATION)/i], ['files', /^(SHAREPOINT(?!WAC)|ONEDRIVE)/i], ['phone', /^MCO(EV|PSTN)/i]];
const WORDS: Record<Holds, string> = { mail: 'the mailbox', files: 'the files in OneDrive', phone: 'the phone number' };
const holds = (s: Sku) => HOLDS.filter(([, re]) => s.servicePlans.some((p) => re.test(p))).map(([k]) => k);

export type LicenceAdvice = 'Free now' | 'Paid twice' | 'Save first' | 'Ask first' | 'Leave alone';
export const LICENCE_ADVICE: LicenceAdvice[] = ['Free now', 'Paid twice', 'Save first', 'Ask first', 'Leave alone'];
export interface LicenceSpot { user: string; name: string; email: string; sku: string; product: string; advice: LicenceAdvice; why: string; last: string | null | undefined; price: number | null }
/** Where licences of one product can come from, the easiest first. */
export interface LicenceStock { sku: string; product: string; bought: number; unassigned: number; /** Assigned but not bought. */ short: number; now: number; later: number; ask: number; price: number | null }
export interface LicencePlan { rows: LicenceSpot[]; stock: LicenceStock[]; script: string | null; scripted: number; gaps: string[] }

/** Every paid licence that is not needed where it is, with what to do first. null when users or licences could not be read. */
export function licencePlan(d: Datasets, now: Date, inactiveDays: number, prices: PriceList = {}): LicencePlan | null {
  const read = <K extends DatasetKey>(k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
  const users = read('users'), all = read('skus'); if (!users || !all) return null;
  const paid = new Map(all.filter((s) => !isFreeSku(s) && s.enabled > 0).map((s) => [s.skuId, s])), twice = new Map<string, { reason: string; keep: string }>(), gaps: string[] = [];
  const byPart = new Map(all.map((s) => [s.skuPartNumber, s.skuId])); for (const o of overlappingLicences(users, all)) twice.set(`${o.user.id}:${byPart.get(o.redundant)}`, { reason: o.reason, keep: byPart.get(o.includes)! });
  const rows: LicenceSpot[] = [], script: { user: string; sku: string; keep: string | null }[] = [];
  for (const u of users) {
    // The product with the most in it first. What it holds is safe as long as it stays, so the smaller ones can go before it.
    const mine = u.assignedSkuIds.map((id) => paid.get(id)).filter((s): s is Sku => !!s).sort((a, b) => b.servicePlans.length - a.servicePlans.length || a.skuPartNumber.localeCompare(b.skuPartNumber)); if (!mine.length) continue;
    const idle = isInactive(u, now, inactiveDays), since = daysSince(u.lastSignIn, now), kept = new Set<Holds>();
    for (const s of mine) {
      const add = (advice: LicenceAdvice, why: string) => rows.push({ user: u.id, name: u.displayName, email: u.userPrincipalName, sku: s.skuId, product: skuName(s.skuPartNumber), advice, why, last: u.lastSignIn, price: prices[s.skuPartNumber] ?? null });
      const two = twice.get(`${u.id}:${s.skuId}`), own = holds(s), alone = own.filter((h) => !kept.has(h)); for (const h of own) kept.add(h);
      if (!two && u.kind && u.kind !== 'test') { if (idle || !u.accountEnabled) add('Leave alone', `Marked as: ${ACCOUNT_KINDS[u.kind].label.toLowerCase()}. It can be needed without anyone signing in.`); }
      else if (!u.accountEnabled) {
        if (!s.servicePlans.length) add('Save first', 'The account is turned off. It is not known what the licence holds, so look before you remove it.');
        else if (alone.length) add('Save first', `The account is turned off. Save ${alone.map((h) => WORDS[h]).join(' and ').replace(/ and (?=.* and )/, ', ')} first. It can also be a shared mailbox.`);
        else { add('Free now', own.length ? 'The account is turned off, and a larger licence still holds what is in it.' : 'The account is turned off, and the licence holds no mail or files.'); script.push({ user: u.id, sku: s.skuId, keep: null }); }
      } else if (two) { add('Paid twice', `${two.reason}.`); script.push({ user: u.id, sku: s.skuId, keep: two.keep }); }
      else if (idle) add('Ask first', `${since === null ? 'No sign-in is recorded.' : `Last signed in ${n(since, 'day')} ago.`} ${own.includes('mail') ? 'It can be a long leave. If several people only read the mailbox, make it a shared one, which needs no licence up to 50 GB.' : 'It can be a long leave, or an account that a system uses.'}`);
    }
  }
  rows.sort((a, b) => LICENCE_ADVICE.indexOf(a.advice) - LICENCE_ADVICE.indexOf(b.advice) || (b.price ?? 0) - (a.price ?? 0) || a.product.localeCompare(b.product) || a.name.localeCompare(b.name) || a.user.localeCompare(b.user));
  const of = (sku: string, ...xs: LicenceAdvice[]) => rows.filter((r) => r.sku === sku && xs.includes(r.advice)).length;
  const stock = [...paid.values()].map((s): LicenceStock => ({ sku: s.skuId, product: skuName(s.skuPartNumber), bought: s.enabled, unassigned: Math.max(0, s.enabled - s.consumed), short: Math.max(0, s.consumed - s.enabled), now: of(s.skuId, 'Free now', 'Paid twice'), later: of(s.skuId, 'Save first'), ask: of(s.skuId, 'Ask first'), price: prices[s.skuPartNumber] ?? null })).sort((a, b) => a.product.localeCompare(b.product));
  if (d.users.status === 'partial') gaps.push(d.users.detail?.includes('Sign-in activity') ? 'Sign-in dates could not be read, so accounts that nobody uses are only listed when they are turned off.' : 'Not all accounts could be read, so some can be missing here.');
  if (d.skus.status === 'partial') gaps.push('Not all licences could be read, so some can be missing here.');
  const over = all.filter((s) => !isFreeSku(s) && s.consumed > s.enabled); if (over.length) gaps.push(`More are assigned than bought: ${over.map((s) => skuName(s.skuPartNumber)).join(', ')}. A subscription may have ended.`);
  return { rows, stock, ...freeLicencesScript(script), gaps };
}

export interface LicenceNeed { product: string; need: number; /** Already assigned but not bought, so they are needed as well. */ short: number; /** From each place, the easiest first. */ steps: { from: 'unassigned' | 'now' | 'later'; count: number }[]; /** What is still missing after that. */ buy: number; /** Accounts to ask about before buying. */ ask: number; /** Per month, for those that need not be bought. null without a price. */ saved: number | null }
/** Somebody needs more licences. Where can they come from before any are bought? */
export function licenceNeed(plan: LicencePlan, sku: string, need: number): LicenceNeed | null {
  const s = plan.stock.find((x) => x.sku === sku); if (!s || !Number.isInteger(need) || need < 1) return null;
  // More can be assigned than bought, when a subscription has ended. What is freed goes to those first.
  let left = need + s.short; const steps: LicenceNeed['steps'] = [];
  for (const from of ['unassigned', 'now', 'later'] as const) { const count = Math.min(left, s[from]); if (count) { steps.push({ from, count }); left -= count; } }
  return { product: s.product, need, short: s.short, steps, buy: left, ask: left ? Math.min(left, s.ask) : 0, saved: s.price === null ? null : (need + s.short - left) * s.price };
}
