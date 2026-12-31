import { strToU8, zipSync } from 'fflate';
import { type Lang, REVIEW_SHEET, reviewLetter, reviewSubject, reviewWord } from './letters';
import { daysSince, isInactive } from './controls/helpers';
import { removalScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, M365Group } from './types';
import { readSheet, type SheetColumn, writeSheet } from './xlsx';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const id = (u: DirectoryUser) => `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`;
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const some = (names: string[]) => `${names.slice(0, 5).join(', ')}${names.length > 5 ? ' and more' : ''}`;

export interface ReviewPerson { id: string; start: string | null; name: string; email: string; type: 'Person' | 'Guest' | 'Unknown'; access: 'Owner' | 'Member'; member: boolean; check: string[]; /** Compared with the last answer. */ since?: string }
export interface ReviewSpace { id: string; name: string; type: 'Team' | 'Group'; public: boolean; people: ReviewPerson[]; toCheck: number }
export interface OwnerReview { owner: { id: string; name: string; email: string }; spaces: ReviewSpace[]; gaps: string[] }
export interface ReviewOwner { id: string; name: string; email: string; guest: boolean; spaces: number; people: number; toCheck: number }
export interface ReviewOverview { owners: ReviewOwner[]; unowned: { id: string; name: string; people: number }[]; gaps: string[] }

/** Why a membership deserves a question. Only recorded facts, and no reason is never a sign that the access is needed. */
function reasons(u: DirectoryUser, now: Date, inactiveDays: number): string[] {
  const out: string[] = [];
  if (!u.accountEnabled) out.push('Account turned off');
  if (u.userType === 'Guest') out.push(u.externalUserState === 'PendingAcceptance' ? 'Guest who never accepted the invitation' : 'Guest from outside');
  if (u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && isInactive(u, now, inactiveDays)) { const n = daysSince(u.lastSignIn, now); out.push(n === null ? 'No recorded sign-in' : `Not signed in for ${n} days`); }
  return out;
}

function reviewer(d: Datasets, now: Date, inactiveDays: number) {
  const users = new Map((read(d, 'users') ?? []).map((u) => [u.id, u])), checks = new Map<string, string[]>();
  const check = (u: DirectoryUser) => { let x = checks.get(u.id); if (!x) checks.set(u.id, (x = reasons(u, now, inactiveDays))); return x; };
  /** Everyone else with access. The owner does not review their own membership. */
  const people = (g: M365Group, owner: string): ReviewPerson[] => {
    const owners = new Set(g.ownerIds ?? []), members = new Set(g.memberIds ?? []);
    return [...new Set([...owners, ...members])].filter((x) => x !== owner).map((x): ReviewPerson => {
      const u = users.get(x), access = owners.has(x) ? 'Owner' as const : 'Member' as const, member = members.has(x);
      return u ? { id: x, start: id(u), name: u.displayName, email: u.userPrincipalName, type: u.userType === 'Guest' ? 'Guest' : 'Person', access, member, check: check(u) } : { id: x, start: null, name: 'Account not in the user list', email: x, type: 'Unknown', access, member, check: ['Lantern could not read this account'] };
    }).sort((a, b) => b.check.length - a.check.length || byName(a, b));
  };
  return { users, people };
}
/** Sign-in activity can be missing for the whole tenant. Then nobody is shown as inactive, and that has to be said. */
const activityGap = (d: Datasets) => { const u = read(d, 'users') ?? []; return u.length && u.every((x) => x.lastSignIn === undefined) ? ['Sign-in activity could not be read, so people who no longer sign in are not marked.'] : []; };

/** Who can be asked to review what, and the teams where there is nobody to ask. null when users or groups could not be read. */
export function reviewOverview(d: Datasets, now: Date, inactiveDays: number): ReviewOverview | null {
  const groups = read(d, 'groups'); if (!groups || !read(d, 'users')) return null;
  const { users, people } = reviewer(d, now, inactiveDays), owners = new Map<string, ReviewOwner & { who: Set<string> }>(), unowned: ReviewOverview['unowned'] = [], unread: string[] = [], unknown: string[] = [];
  for (const g of groups) {
    if (!g.ownerIds || !g.memberIds) unread.push(g.displayName);
    if (!g.ownerIds) continue;
    const active = g.ownerIds.flatMap((x) => { const u = users.get(x); return u?.accountEnabled ? [u] : []; });
    if (!active.length) { if (g.ownerIds.every((x) => users.has(x))) unowned.push({ id: `group:${g.id}`, name: g.displayName, people: g.memberCount }); else unknown.push(g.displayName); }
    for (const u of active) {
      const o = owners.get(u.id) ?? { id: id(u), name: u.displayName, email: u.userPrincipalName, guest: u.userType === 'Guest', spaces: 0, people: 0, toCheck: 0, who: new Set<string>() };
      o.spaces++; for (const p of people(g, u.id)) { o.who.add(p.id); if (p.check.length) o.toCheck++; } owners.set(u.id, o);
    }
  }
  const gaps = activityGap(d);
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (unread.length) gaps.push(`The members or owners of these could not be read: ${some(unread)}.`);
  if (unknown.length) gaps.push(`The owners of these are not in the user list: ${some(unknown)}.`);
  return { owners: [...owners.values()].map(({ who, ...o }) => ({ ...o, people: who.size })).sort((a, b) => b.toCheck - a.toCheck || b.spaces - a.spaces || byName(a, b)), unowned: unowned.sort((a, b) => b.people - a.people || byName(a, b)), gaps };
}

/** The lists of several owners. Reads users and groups once, however many owners are asked for. */
export function ownerReviews(d: Datasets, now: Date, inactiveDays: number): (owner: string) => OwnerReview | null {
  const { users, people } = reviewer(d, now, inactiveDays), owned = new Map<string, M365Group[]>(), general = activityGap(d);
  for (const g of read(d, 'groups') ?? []) for (const x of new Set(g.ownerIds)) { const l = owned.get(x); if (l) l.push(g); else owned.set(x, [g]); }
  return (owner) => {
    const raw = owner.slice(owner.indexOf(':') + 1), u = users.get(raw), mine = owned.get(raw);
    if (!mine || !u?.accountEnabled || id(u) !== owner) return null;
    const unread = mine.filter((g) => !g.memberIds).map((g) => g.displayName), gaps = [...general];
    if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
    if (unread.length) gaps.push(`Only the owners are listed for these, since the members could not be read: ${some(unread)}.`);
    return { owner: { id: owner, name: u.displayName, email: u.userPrincipalName }, gaps, spaces: mine.map((g): ReviewSpace => { const p = people(g, raw); return { id: `group:${g.id}`, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', public: g.visibility === 'Public', people: p, toCheck: p.filter((x) => x.check.length).length }; }).sort((a, b) => b.toCheck - a.toCheck || byName(a, b)) };
  };
}
/** The list one owner has to answer. null when the person does not own anything, or cannot sign in. */
export const ownerReview = (d: Datasets, owner: string, now: Date, inactiveDays: number): OwnerReview | null => ownerReviews(d, now, inactiveDays)(owner);

const columns = (t: (typeof REVIEW_SHEET)[Lang]): SheetColumn[] => [{ title: t.space, width: 30 }, { title: t.name, width: 28 }, { title: t.account, width: 38 }, { title: t.type, width: 10 }, { title: t.access, width: 10 }, { title: t.check, width: 40 }, { title: t.keep, width: 20, choices: [t.yes, t.no], error: t.error, input: true }, { title: t.comment, width: 40, input: true }, { title: t.reference, width: 12, hidden: true }];
const reference = (s: ReviewSpace, p: ReviewPerson) => `${s.id.slice(6)}/${p.id}`;
/** One row per person and team, with cells for the answer. The hidden reference is how an answer finds its way back. */
export function reviewToXlsx(r: OwnerReview, lang: Lang = 'en'): Uint8Array {
  const t = REVIEW_SHEET[lang], w = (x: string) => reviewWord(lang, x);
  return writeSheet(t.title, columns(t), r.spaces.flatMap((s) => s.people.map((p) => [s.name, p.type === 'Unknown' ? t.unknown : p.name, p.email, w(p.type), w(p.access), [...(p.since ? [p.since] : []), ...p.check].map(w).join('. '), '', '', reference(s, p)])));
}

export interface AnswerRow { key: string; space: string; person: string; email: string; comment: string }
export interface ReviewAnswers { remove: AnswerRow[]; keep: number; unclear: (AnswerRow & { said: string })[]; unanswered: number; unknown: number; script: string | null }
const YES = ['yes', 'y', 'ja', 'j', 'true', 'keep'], NO = ['no', 'n', 'nej', 'nein', 'false', 'remove'];
/**
 * Reads an answered list. Only a clear no becomes a removal. An empty or unclear answer never does,
 * and neither does a row that is not in the current review, whatever the file says.
 */
export function readAnswers(r: OwnerReview, file: Uint8Array): ReviewAnswers | null {
  // The list is read in the language it was made in, whatever the tenant uses now.
  let t: (typeof REVIEW_SHEET)[Lang] = REVIEW_SHEET.en, rows: ReturnType<typeof readSheet> = null;
  for (const x of Object.values(REVIEW_SHEET)) { rows = readSheet(file, [x.keep, x.reference]); if (rows) { t = x; break; } }
  if (!rows) return null;
  const current = new Map(r.spaces.flatMap((s) => s.people.map((p) => [reference(s, p), { s, p }] as const))), said = new Map<string, { answers: Set<string>; comment: string }>(); let unknown = 0;
  for (const x of rows) {
    const k = x[t.reference]!; if (!current.has(k)) { if (k || x[t.keep]) unknown++; continue; }
    const e = said.get(k) ?? { answers: new Set<string>(), comment: '' }; const a = x[t.keep]; if (a) e.answers.add(a); e.comment ||= x[t.comment] ?? ''; said.set(k, e);
  }
  const out: ReviewAnswers = { remove: [], keep: 0, unclear: [], unanswered: 0, unknown, script: null }, gone: Parameters<typeof removalScript>[0] = [];
  for (const [key, { s, p }] of current) {
    const e = said.get(key), answers = [...(e?.answers ?? [])], is = (l: string[]) => answers.every((a) => l.includes(a.toLowerCase().replace(/[.!]$/, ''))), row = { key, space: s.name, person: p.name, email: p.email, comment: e?.comment ?? '' };
    if (!answers.length) out.unanswered++;
    else if (is(YES)) out.keep++;
    else if (is(NO)) { out.remove.push(row); gone.push({ group: s.id.slice(6), user: p.id, owner: p.access === 'Owner', member: p.member }); }
    else out.unclear.push({ ...row, said: answers.join(' and ') });
  }
  if (gone.length) out.script = removalScript(gone);
  return out;
}

/** A short text the administrator can send together with the list. */
export const reviewMessage = (r: OwnerReview, date: Date | string, lang: Lang = 'en') => reviewLetter(lang, r.owner.name, r.spaces.map((s) => s.name), date, r.spaces.some((s) => s.people.some((p) => p.since)));

/** How many lists fit in one file. */
export const MAX_LISTS = 200;
/** The owners who can be asked together. A guest who owns a team is left to a person to decide about, since the list has names and addresses in it. */
export const ownersToAsk = (o: ReviewOverview, asked: ReadonlySet<string>) => o.owners.filter((x) => !x.guest && x.people > 0 && !asked.has(x.id));
/** One zip file with a list and a message for each owner. */
export function reviewBundle(reviews: OwnerReview[], date: Date | string, lang: Lang = 'en'): Uint8Array {
  const files: Record<string, Uint8Array> = {}, used = new Set<string>();
  for (const r of reviews) {
    const base = r.owner.name.normalize().replace(/[\\/:*?"<>|\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').slice(0, 80).replace(/^[ .]+|[ .]+$/g, '') || 'owner'; let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    used.add(name.toLowerCase()); files[`${name}.xlsx`] = reviewToXlsx(r, lang);
    // Windows line breaks, so that Notepad and Outlook show the text as it was written.
    files[`${name}.txt`] = strToU8(`To: ${r.owner.email}\nSubject: ${reviewSubject(lang)}\n\n${reviewMessage(r, date, lang)}`.replace(/\n/g, '\r\n'));
  }
  return zipSync(files, { level: 0 });
}
