import { DAY } from './controls/helpers';
import type { PersonQuestions, Questions } from './questions';

/** What someone in Lantern has said about a message. Lantern itself sends nothing. */
export interface Asked { name: string; at: string; answeredAt?: string; /** What the message was about, so that something new can be told from something old. */ items: string[] }
export type AskState = 'Not asked' | 'Something new' | 'No answer yet' | 'Waiting' | 'Answered';
/** After this many days it is time for a reminder. */
export const REMIND_AFTER = 14;
export const MAX_ASKED = 1000;
export interface AskStatus { state: AskState; days: number; /** Questions that were not in the message. */ fresh: number }

const since = (iso: string, now: Date) => Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY));
export function askStatus(items: string[], a: Asked | undefined, now: Date): AskStatus {
  if (!a) return { state: 'Not asked', days: 0, fresh: 0 };
  const old = new Set(a.items), fresh = items.filter((i) => !old.has(i)).length, days = since(a.answeredAt ?? a.at, now);
  // While someone waits for an answer, a new question can wait too. After the answer it is a reason to write again.
  return { state: a.answeredAt ? (fresh ? 'Something new' : 'Answered') : days >= REMIND_AFTER ? 'No answer yet' : 'Waiting', days, fresh };
}
export interface AskGroups { open: (PersonQuestions & { status: AskStatus })[]; answered: (PersonQuestions & { status: AskStatus })[]; /** Asked before, and with no question left in the latest assessment. */ gone: { id: string; name: string; answered: boolean }[] }
const ORDER: AskState[] = ['No answer yet', 'Something new', 'Not asked', 'Waiting', 'Answered'];
/** The people to ask, those who need something from you first. */
export function sortAsked(q: Questions, asked: Record<string, Asked>, now: Date): AskGroups {
  const all = q.people.map((p) => ({ ...p, status: askStatus(p.items, asked[p.id], now) })), here = new Set(all.map((p) => p.id));
  return {
    open: all.filter((p) => p.status.state !== 'Answered').sort((a, b) => ORDER.indexOf(a.status.state) - ORDER.indexOf(b.status.state)), answered: all.filter((p) => p.status.state === 'Answered'),
    gone: Object.entries(asked).filter(([id]) => !id.startsWith('group:') && !here.has(id)).map(([id, a]) => ({ id, name: a.name, answered: !!a.answeredAt })).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
