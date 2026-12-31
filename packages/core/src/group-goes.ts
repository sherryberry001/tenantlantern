import type { LeaverStep } from './access-person';
import { coversAllUsers, daysSince, isInactive, n } from './controls/helpers';
import { closingLetter, type Lang } from './letters';
import { archiveScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets } from './types';
import { madeByMicrosoft } from './unused-teams';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
export type GoesVerdict = 'Stop first' | 'Still in use' | 'Not known' | 'Ask first' | 'Looks safe';
export interface GroupGoes {
  id: string; name: string; type: 'team' | 'group'; verdict: GoesVerdict; summary: string; steps: LeaverStep[];
  /** What goes away with it. null when it could not be read. */ facts: { label: string; value: string | null }[];
  /** To everyone in it. */ message: string; /** Makes a team read-only, for teams that nothing depends on. */ script: string | null; gaps: string[];
}

/** What stops when a team or group is deleted, and the order to do it in. null when it is not in the assessment. */
export function groupGoes(d: Datasets, start: string, now: Date, settings: { inactiveSiteDays: number; inactiveUserDays: number }, lang: Lang = 'en'): GroupGoes | null {
  const id = start.replace(/^group:/, ''), groups = read(d, 'groups'), g = groups?.find((x) => x.id === id); if (!groups || !g) return null;
  const users = read(d, 'users'), byId = new Map((users ?? []).map((u) => [u.id, u])), policies = read(d, 'caPolicies'), roles = read(d, 'roleAssignments'), activity = read(d, 'groupActivity')?.find((a) => a.id === id), shares = read(d, 'siteSharing')?.filter((s) => s.groupId === id), type = g.isTeam ? 'team' as const : 'group' as const, gaps: string[] = [];
  const uses = (policies ?? []).filter((p) => p.state !== 'disabled').flatMap((p) => (p.excludeGroups.includes(id) ? [{ p, out: true }] : p.includeGroups.includes(id) && !coversAllUsers(p) ? [{ p, out: false }] : [])), held = (roles ?? []).filter((r) => r.principalId === id);
  const here = (x: string) => { const u = byId.get(x); return !!u && !u.kind && u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && !isInactive(u, now, settings.inactiveUserDays); };
  const everyone = g.memberIds ? [...new Set([...g.memberIds, ...(g.ownerIds ?? []), ...g.guestIds])] : null, active = everyone && users ? everyone.filter(here).length : null, owners = (g.ownerIds ?? []).filter(here).map((o) => byId.get(o)!);
  // A guest without another team or a role has no reason left to have an account.
  const whole = d.groups.status === 'ok' && groups.every((x) => x.memberIds) && d.roleAssignments.status === 'ok', others = new Set(groups.filter((x) => x.id !== id).flatMap((x) => [...x.guestIds, ...(x.memberIds ?? []), ...(x.ownerIds ?? [])])), withRole = new Set((roles ?? []).map((r) => r.principalId));
  const lonely = whole ? g.guestIds.filter((x) => !others.has(x) && !withRole.has(x) && byId.get(x)?.accountEnabled).map((x) => byId.get(x)!) : [];

  const chat = !g.isTeam || activity?.team !== undefined, last = activity ? [activity.group, activity.team].filter((x): x is string => !!x).sort().at(-1) ?? null : undefined, since = last ? daysSince(last, now) : null, age = daysSince(g.created, now), young = age !== null && age < settings.inactiveSiteDays, busy = since !== null && since < settings.inactiveSiteDays;
  const files = activity?.files ?? null, links = shares?.length ? shares.reduce((t, s) => t + s.anonymousItems + s.organisationItems, 0) : null, made = madeByMicrosoft(g.displayName), dark = !policies || !roles || d.caPolicies.status !== 'ok' || d.roleAssignments.status !== 'ok';
  const needs = [uses.length && n(uses.length, 'sign-in policy', 'sign-in policies'), held.length && n(held.length, 'admin role')].filter(Boolean).join(' and ');
  const [verdict, summary]: [GoesVerdict, string] = made ? ['Stop first', 'Microsoft makes this one for Viva Engage. Leave it alone.']
    : needs ? ['Stop first', `${needs} ${uses.length + held.length === 1 ? 'depends' : 'depend'} on it. Change that before you delete anything.`]
    : busy ? ['Still in use', `Last used ${n(since!, 'day')} ago. Agree with the people in it first.`]
    : dark ? ['Not known', 'Sign-in policies or admin roles could not be read, so something can depend on it.']
    : last === undefined || !chat || (last === null && age === null) ? ['Not known', 'Lantern could not see when it was last used.']
    : young && last === null ? ['Ask first', `Made ${n(age!, 'day')} ago and not used yet.`]
    : files || links ? ['Ask first', `Nothing that Lantern reads depends on it, but ${files ? `${files.toLocaleString('en-US')} ${files === 1 ? 'file goes' : 'files go'} with it` : 'shared links stop working'}.`]
    : files === null ? ['Not known', 'Lantern could not see if there are files.']
    : ['Looks safe', 'Nothing that Lantern reads depends on it, nobody has used it for a long time, and there are no files.'];

  const steps: LeaverStep[] = [], step = (title: string, why: string, items: LeaverStep['items'] = [], urgent = false) => steps.push({ title, why, items, urgent });
  if (uses.length) step('Change the sign-in policies that use it', 'Without the group, the policy no longer means the same.', uses.map(({ p, out }) => ({ name: p.displayName, start: null, detail: out ? (p.grantControls.includes('block') ? 'Everyone in it is let through today, and is blocked afterwards' : 'Everyone in it is an exception today, and has to follow the policy afterwards') : 'It covers people because they are in the group, and stops covering them' })), true);
  if (held.length) step('Give the admin roles another way', 'Everyone in it loses the role at once.', held.map((r) => ({ name: r.roleName, start: `role:${r.roleId}` })), true);
  const someone = (everyone ?? []).filter(here).slice(0, 5).map((x) => byId.get(x)!);
  if (!made) {
    step(owners.length ? 'Ask the owners' : 'Find someone to ask', owners.length ? 'They know what is in it, and if someone outside Microsoft 365 depends on it.' : someone.length ? 'It has no active owner. Ask someone who is in it.' : everyone && users ? 'Nobody in it is active any more. Ask the part of the business that it belonged to.' : 'The people in it could not be read.', (owners.length ? owners : someone).map((u) => ({ name: u.displayName, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}` })));
    if (files !== 0 || links) step('Save what is needed', `${files ? `There ${files === 1 ? 'is 1 file' : `are ${files.toLocaleString('en-US')} files`}. ` : ''}${links ? `At least ${n(links, 'shared link')} to them ${links === 1 ? 'stops' : 'stop'} working. ` : ''}Move contracts and other things you have to keep.`);
    step('Check what Lantern cannot see', 'Planner, forms, Power Automate flows, web pages and news, calendars, apps in channels, the mail address of the group, folders that are shared one by one, and rules about how long you must keep things.');
    if (g.isTeam && !needs) step('Archive it first', 'Everything can still be read, but not changed. If nobody asks for a month, delete it.');
    step('Delete it', 'You can bring it back for 30 days, with its files, chat and members. After that it is gone.');
    if (lonely.length) step(`Look at ${n(lonely.length, 'guest')} with nothing left`, 'This is the only place they have here, so the account may have no use afterwards. They can still have single files shared with them.', lonely.map((u) => ({ name: u.displayName, start: `guest:${u.id}` })));
  }
  if (dark) gaps.push('Not all sign-in policies or admin roles could be read.'); if (d.groups.status !== 'ok' || !g.memberIds || !g.ownerIds) gaps.push('Not all members or owners could be read.'); if (!activity) gaps.push('It is not in the report about activity.'); else if (!chat) gaps.push('Chat in the channels could not be read, so it can be used more than it seems.'); if (!users) gaps.push('Users could not be read.');
  return {
    id, name: g.displayName, type, verdict, summary, steps, gaps, message: closingLetter(lang, g.displayName, type), script: g.isTeam && !needs && !made && !dark && !busy ? archiveScript([id]) : null,
    facts: [{ label: 'Members', value: g.memberCount.toLocaleString('en-US') }, { label: 'Active', value: active === null ? null : active.toLocaleString('en-US') }, { label: 'Guests', value: g.guestIds.length.toLocaleString('en-US') }, { label: 'Files', value: files === null ? null : files.toLocaleString('en-US') }, { label: 'Last used', value: last === undefined || !chat ? null : last?.slice(0, 10) ?? 'Never recorded' }],
  };
}
