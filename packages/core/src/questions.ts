import { n } from './controls/helpers';
import { openSpaces } from './open-spaces';
import { outsideCompanies } from './outside';
import { ownership } from './ownership';
import { roleReview } from './role-review';
import { type MethodAsk, signInMethods } from './sign-in-methods';
import type { Datasets } from './types';

export interface Question { key: string; /** For the list. */ title: string; /** Where it comes from, below the tenant. */ path: string }
export interface PersonQuestions { id: string; name: string; email: string; questions: Question[]; message: string }
export interface GroupQuestion { key: MethodAsk['key']; title: string; people: number; message: string }
export interface Questions { people: PersonQuestions[]; /** The same message to many, only with people who get no message of their own. */ groups: GroupQuestion[]; /** All messages of their own in one text. */ all: string; /** How many messages it would have been, one for each question. */ instead: number }

/** The text after the greeting. */
const body = (message: string) => message.slice(message.indexOf(',\n\n') + 3).trim();
const HEAD: Record<string, string> = {
  register: 'Add a second step to your account', allowed: 'Change your second step', admins: 'Add a passkey', phone: 'Move from text messages to an app',
  role: 'Your admin role', open: 'Teams that everyone can open', outside: 'People from outside', owners: 'Share the ownership',
};

/** Everything Lantern would ask, put together so that each person gets one message. What could not be read gives no question. */
export function questionsByPerson(d: Datasets, now: Date, inactiveDays: number): Questions {
  const users = new Map((d.users.data ?? []).map((u) => [u.id, u])), parts = new Map<string, (Question & { body: string })[]>(), methods = signInMethods(d, now, inactiveDays);
  const add = (id: string, key: string, title: string, path: string, text: string) => { if (users.has(id)) parts.set(id, [...(parts.get(id) ?? []), { key, title, path, body: text }]); };
  for (const r of roleReview(d, now, inactiveDays)?.rows ?? []) if (r.advice === 'Smaller role') add(r.id, 'role', 'Smaller admin role', '/identity?view=privileged', `You are Global Administrator, and you also have ${n(r.roles.length - 1, 'smaller role')}: ${r.roles.filter((x) => x !== 'Global Administrator').join(', ')}. Do you still need to be Global Administrator, or ${r.roles.length === 2 ? 'is the smaller one' : 'are the smaller ones'} enough? If you need it, tell me what for.`);
  for (const a of openSpaces(d, now, inactiveDays)?.asks ?? []) add(a.id, 'open', `Open to everyone: ${a.spaces.length}`, '/sharepoint?view=open', body(a.message));
  for (const a of outsideCompanies(d, now, inactiveDays)?.asks ?? []) add(a.id, 'outside', `Outside companies: ${a.companies.length}`, '/graph?view=outside', body(a.message));
  for (const a of ownership(d, now, inactiveDays)?.alone ?? []) add(a.id, 'owners', `Only owner: ${a.spaces.length}`, '/graph?view=owners', body(a.message));
  // Someone who gets a message anyway gets the question about MFA in it, and first. The others get the same text as everybody else.
  const own = new Set(parts.keys()), email = new Map((methods?.rows ?? []).map((r) => [r.id, r.email])), groups: GroupQuestion[] = []; let instead = [...parts.values()].reduce((t, p) => t + p.length, 0);
  for (const a of methods?.asks ?? []) {
    const rest = a.people.filter((p) => !own.has(p.id)), text = body(a.message);
    for (const p of a.people) if (own.has(p.id)) { instead++; parts.set(p.id, [{ key: a.key, title: HEAD[a.key]!, path: '/identity?view=methods', body: text }, ...parts.get(p.id)!]); }
    if (rest.length) groups.push({ key: a.key, title: a.title, people: rest.length, message: a.message.replace(/^Bcc: .*/, () => `Bcc: ${rest.map((p) => email.get(p.id)).join('; ')}`) });
  }
  const people = [...parts].map(([id, ps]): PersonQuestions => {
    const u = users.get(id)!, many = ps.length > 1;
    return { id, name: u.displayName, email: u.userPrincipalName, questions: ps.map(({ key, title, path }) => ({ key, title, path })), message: [`To: ${u.userPrincipalName}`, `Subject: ${many ? `${ps.length} questions` : 'A question'} about Microsoft 365`, '', `Hi ${u.displayName},`, '', `I am going through our Microsoft 365, and I need your help with ${many ? `${ps.length} things` : 'one thing'}.`, '',
      ...ps.flatMap((p, i) => [many ? `${i + 1}. ${HEAD[p.key]!.toUpperCase()}` : HEAD[p.key]!.toUpperCase(), '', p.body, '']), 'Thank you', ''].join('\n') };
  }).sort((a, b) => b.questions.length - a.questions.length || a.name.localeCompare(b.name));
  return { people, groups, instead, all: people.map((p) => p.message).join(`\n${'='.repeat(60)}\n\n`) };
}
