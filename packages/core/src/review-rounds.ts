import type { OwnerReview } from './access-review';
import { reviewStatus, type ReviewRecord } from './review-status';
import type { Datasets } from './types';

/** How often reviews can be repeated, in months. */
export const REPEATS = [3, 6, 12] as const;
/** What is remembered from the last answer. No list means that it was saved before Lantern kept one, or that it was too long. */
export interface LastAnswer { remove: string[]; listed: string[] | null }
/** Longer lists are not kept. Then nobody is marked as new, and the view says so. */
export const MAX_LISTED = 10_000;
export const SAID_NO = 'The answer was no last time', NOT_LISTED = 'Not on the last list';

/** People the owner has not answered for before, and people who should be gone. Only a marker: it never counts as a finding. */
export function sinceLast(r: OwnerReview, last: LastAnswer | null | undefined): OwnerReview {
  if (!last) return r;
  const no = new Set(last.remove), listed = last.listed && new Set(last.listed);
  return { ...r, spaces: r.spaces.map((s) => ({ ...s, people: s.people.map((p) => { const key = `${s.id.slice(6)}/${p.id}`, since = no.has(key) ? SAID_NO : listed && !listed.has(key) ? NOT_LISTED : null; return since ? { ...p, since } : p; }).sort((a, b) => Number(!!b.since) - Number(!!a.since)) })) };
}

/** Owners who should not get a new list now: a review is going on, or the last answer is recent enough. */
export function askedAlready(d: Datasets, assessedAt: Date, records: ReviewRecord[], today: string, months = 0): Set<string> {
  return new Set(records.filter((r) => !['not_sent', 'again'].includes(reviewStatus(d, assessedAt, r, today, months).state)).map((r) => r.owner));
}

/** What a new round takes with it: every no that a later assessment has not confirmed as gone. */
export function carryOver(d: Datasets, assessedAt: Date, r: ReviewRecord): string[] {
  if (!r.answeredAt || assessedAt.getTime() <= new Date(r.answeredAt).getTime()) return r.remove;
  return r.remove.filter((key) => { const s = reviewStatus(d, assessedAt, { ...r, remove: [key] }, ''); return s.left.length + s.unknown > 0; });
}
