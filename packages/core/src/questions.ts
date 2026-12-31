import { type Lang, letterBody, type MfaKey, mfaMail, mfaText, type QuestionKey, questionsLetter, roleText } from './letters';
import { openSpaces } from './open-spaces';
import { outsideCompanies } from './outside';
import { ownership } from './ownership';
import { roleReview } from './role-review';
import { secrets } from './secrets';
import { type MethodAsk, signInMethods } from './sign-in-methods';
import { type AssessmentSettings, DEFAULT_SETTINGS, type Datasets } from './types';
import { unusedTeams } from './unused-teams';

export interface Question { key: QuestionKey; /** For the list. */ title: string; /** Where it comes from, below the tenant. */ path: string }
export interface PersonQuestions { id: string; name: string; email: string; questions: Question[]; /** Each thing asked about, as key:id. */ items: string[]; message: string }
export interface GroupQuestion { key: MethodAsk['key']; title: string; people: number; message: string }
export interface Questions { people: PersonQuestions[]; /** The same message to many, only with people who get no message of their own. */ groups: GroupQuestion[]; /** All messages of their own in one text. */ all: string; /** How many messages it would have been, one for each question. */ instead: number }

const TITLE: Record<MfaKey, string> = { register: 'Register MFA', allowed: 'Change MFA method', admins: 'Add a passkey', phone: 'Move from text messages' };

/** Everything Lantern would ask, put together so that each person gets one message. What could not be read gives no question. */
export function questionsByPerson(d: Datasets, now: Date, inactiveDays: number, lang: Lang = 'en', /** When people who have not answered were asked. They get a reminder instead. */ late: Record<string, string> = {}, limits: Partial<Pick<AssessmentSettings, 'inactiveSiteDays' | 'credentialWarningDays'>> = {}): Questions {
  const settings = { ...DEFAULT_SETTINGS, ...limits, inactiveUserDays: inactiveDays };
  const users = new Map((d.users.data ?? []).map((u) => [u.id, u])), parts = new Map<string, (Question & { body: string; ids: string[] })[]>(), methods = signInMethods(d, now, inactiveDays, lang);
  const add = (id: string, key: QuestionKey, title: string, path: string, text: string, ids: string[]) => { if (users.has(id)) parts.set(id, [...(parts.get(id) ?? []), { key, title, path, body: text, ids }]); };
  for (const r of roleReview(d, now, inactiveDays)?.rows ?? []) if (r.advice === 'Smaller role') add(r.id, 'role', 'Smaller admin role', '/identity?view=privileged', roleText(lang, r.roles.filter((x) => x !== 'Global Administrator')), ['']);
  for (const a of secrets(d, now, settings, lang)?.asks ?? []) add(a.id, 'secrets', `Secrets that run out: ${a.apps.length}`, '/identity?view=credentials', letterBody(a.message), a.ids);
  for (const a of openSpaces(d, now, inactiveDays, lang)?.asks ?? []) add(a.id, 'open', `Open to everyone: ${a.spaces.length}`, '/sharepoint?view=open', letterBody(a.message), a.ids);
  for (const a of unusedTeams(d, now, settings, lang)?.asks ?? []) add(a.id, 'tidy', `Nobody uses: ${a.teams.length}`, '/sharepoint?view=unused', letterBody(a.message), a.ids);
  for (const a of outsideCompanies(d, now, inactiveDays, lang)?.asks ?? []) add(a.id, 'outside', `Outside companies: ${a.companies.length}`, '/graph?view=outside', letterBody(a.message), a.companies);
  for (const a of ownership(d, now, inactiveDays, lang)?.alone ?? []) add(a.id, 'owners', `Only owner: ${a.spaces.length}`, '/graph?view=owners', letterBody(a.message), a.ids);
  // Someone who gets a message anyway gets the question about MFA in it, and first. The others get the same text as everybody else.
  const own = new Set(parts.keys()), email = new Map((methods?.rows ?? []).map((r) => [r.id, r.email])), groups: GroupQuestion[] = []; let instead = [...parts.values()].reduce((t, p) => t + p.length, 0);
  for (const a of methods?.asks ?? []) {
    const rest = a.people.filter((p) => !own.has(p.id));
    for (const p of a.people) if (own.has(p.id)) { instead++; parts.set(p.id, [{ key: a.key, title: TITLE[a.key], path: '/identity?view=methods', body: mfaText(lang, a.key), ids: [''] }, ...parts.get(p.id)!]); }
    if (rest.length) groups.push({ key: a.key, title: a.title, people: rest.length, message: mfaMail(lang, a.key, rest.map((p) => email.get(p.id)!)) });
  }
  const people = [...parts].map(([id, ps]): PersonQuestions => {
    const u = users.get(id)!;
    return { id, name: u.displayName, email: u.userPrincipalName, questions: ps.map(({ key, title, path }) => ({ key, title, path })), items: ps.flatMap((p) => p.ids.map((i) => `${p.key}:${i}`)), message: questionsLetter(lang, { name: u.displayName, email: u.userPrincipalName }, ps, late[id]) };
  }).sort((a, b) => b.questions.length - a.questions.length || a.name.localeCompare(b.name));
  return { people, groups, instead, all: people.map((p) => p.message).join(`\n${'='.repeat(60)}\n\n`) };
}
