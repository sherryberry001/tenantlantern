import { n } from './controls/helpers';
import { removalScript } from './scripts';
import type { Datasets } from './types';

/** What is remembered about one owner's review: when, how many, and who the owner said no to. Never the file or the comments. */
export interface ReviewRecord {
  owner: string; ownerName: string; sentAt: string | null; dueDate: string | null; answeredAt: string | null;
  /** Group and account ids, as in the list. */ remove: string[]; keep: number; unclear: number; unanswered: number;
}
export const REVIEW_STATES = {
  not_sent: { label: 'Not sent', tone: 'muted' }, waiting: { label: 'Waiting', tone: 'low' }, late: { label: 'Late', tone: 'critical' },
  to_remove: { label: 'To remove', tone: 'medium' }, still_there: { label: 'Access still there', tone: 'critical' }, unchecked: { label: 'Could not be checked', tone: 'muted' },
  incomplete: { label: 'Not complete', tone: 'medium' }, done: { label: 'Done', tone: 'good' },
} as const;
export type ReviewState = keyof typeof REVIEW_STATES;
export interface ReviewStatus { state: ReviewState; text: string; /** The owner said no, and the access is in the latest assessment. */ left: { key: string; person: string; space: string }[]; gone: number; unknown: number }

/**
 * Where a review stands. An answer is not the end of it: "Done" needs a later assessment where the access is gone.
 * Data that could not be read never counts as gone.
 */
export function reviewStatus(d: Datasets, assessedAt: Date, r: ReviewRecord | null | undefined, today: string): ReviewStatus {
  const s = (state: ReviewState, text: string, x: Partial<ReviewStatus> = {}): ReviewStatus => ({ state, text, left: [], gone: 0, unknown: 0, ...x });
  if (!r || (!r.sentAt && !r.answeredAt)) return s('not_sent', 'The list has not been sent.');
  if (!r.answeredAt) return r.dueDate && r.dueDate < today ? s('late', 'The answer is late.') : s('waiting', 'Waiting for the owner to answer.');
  const open = r.unanswered + r.unclear, missing = open ? ` ${n(open, 'person has', 'people have')} no clear answer.` : '';
  if (r.remove.length && assessedAt.getTime() <= new Date(r.answeredAt).getTime()) return s('to_remove', `The owner said no to ${n(r.remove.length, 'membership')}. Remove the access, then run an assessment to check that it is gone.${missing}`);
  const ok = d.groups.status === 'ok', groups = ok || d.groups.status === 'partial' ? new Map((d.groups.data ?? []).map((g) => [g.id, g])) : null, users = new Map((d.users.data ?? []).map((u) => [u.id, u.displayName])), left: ReviewStatus['left'] = []; let gone = 0, unknown = 0;
  for (const key of r.remove) {
    const [group = '', user = ''] = key.split('/'), g = groups?.get(group);
    if (g?.memberIds?.includes(user) || g?.ownerIds?.includes(user)) left.push({ key, person: users.get(user) ?? user, space: g.displayName });
    else if (g ? g.memberIds && g.ownerIds : groups && ok) gone++; else unknown++;
  }
  const x = { left, gone, unknown }, removed = r.remove.length ? `${gone} of ${n(r.remove.length, 'removal')} confirmed in the latest assessment.` : 'The owner wants to keep everyone who has a clear answer.';
  if (left.length) return s('still_there', `${removed} ${n(left.length, 'membership is', 'memberships are')} still there.${unknown ? ` ${unknown} could not be checked.` : ''}${missing}`, x);
  if (unknown) return s('unchecked', `${removed} ${unknown} could not be checked, because the team or its members could not be read.${missing}`, x);
  return open ? s('incomplete', `${removed}${missing}`, x) : s('done', removed, x);
}

/** The script for every no that is still in the data, so it can be made again without the file. */
export function reviewScript(d: Datasets, r: ReviewRecord): string | null {
  const groups = new Map((d.groups.data ?? []).map((g) => [g.id, g])), rows = r.remove.flatMap((key) => { const [group = '', user = ''] = key.split('/'), g = groups.get(group), owner = !!g?.ownerIds?.includes(user), member = !!g?.memberIds?.includes(user); return owner || member ? [{ group, user, owner, member }] : []; });
  return rows.length ? removalScript(rows) : null;
}

/** For an owner who has not answered in time. */
export const reviewReminder = (r: { ownerName: string; dueDate: string | null; sentAt: string | null }) => {
  const date = (x: string) => new Date(x).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return [`Hi ${r.ownerName},`, '', `${r.sentAt ? `On ${date(r.sentAt)} I sent you a list` : 'I sent you a list'} of the people who have access to your teams and groups in Microsoft 365.${r.dueDate ? ` The answer was due on ${date(r.dueDate)}.` : ''}`, '', 'Please choose yes or no for each person and send the list back. If you no longer own these teams, tell me who does.', ''].join('\n');
};
