import { changeLetter, type ChangePart, type Lang } from './letters';
import { namesNobody } from './shared-admins';
import type { Datasets } from './types';

export interface AskedChange extends ChangePart { id: number; /** Accounts that the log names. */ byIds: string[] }
export interface ChangePerson { id: string; name: string; /** null for guests, whose sign-in name is not an address. */ email: string | null; /** The account is turned off, so a mail will not be read. */ off: boolean; /** Several people may use the account, so the message may not reach the right one. */ shared: boolean; changes: number[]; message: string }
export interface ChangeQuestions { people: ChangePerson[]; /** Changes where the log names no person that Lantern can find. */ nobody: number }

/** One message to each person who made changes that nobody has answered for. null when accounts could not be read. */
export function changeQuestions(changes: AskedChange[], d: Datasets, lang: Lang = 'en'): ChangeQuestions | null {
  if (!d.users?.data) return null;
  const users = new Map(d.users.data.map((u) => [u.id, u])), by = new Map<string, AskedChange[]>(); let nobody = 0;
  for (const c of changes) { const known = [...new Set(c.byIds)].filter((id) => users.has(id)); if (!known.length) nobody++; for (const id of known) by.set(id, [...(by.get(id) ?? []), c]); }
  const people = [...by].map(([id, list]): ChangePerson => {
    const u = users.get(id)!, email = u.userType === 'Guest' ? null : u.userPrincipalName;
    return { id, name: u.displayName, email, off: !u.accountEnabled, shared: u.kind === 'shared' || (!u.kind && namesNobody(u, d.organisation?.data ?? null)), changes: list.map((c) => c.id), message: changeLetter(lang, { name: u.displayName, email }, list) };
  });
  return { nobody, people: people.sort((a, b) => b.changes.length - a.changes.length || a.name.localeCompare(b.name)) };
}
