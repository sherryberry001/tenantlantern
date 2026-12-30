import { ACCOUNT_KINDS } from './account-kinds';
import { type Change, compareResults } from './compare';
import { coversAllUsers, daysSince, GLOBAL_ADMIN, isBaseline, isInactive, isPrivileged, n, requiresMfa, SYNC_ROLE } from './controls/helpers';
import { runAssessment } from './engine';
import { buildRiskGraph } from './risk-graph';
import { policyMembers } from './sign-in-protection';
import { score } from './scoring';
import type { AssessmentSettings, CaPolicy, ControlResult, DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const PHONE = new Set(['mobilePhone', 'alternateMobilePhone', 'officePhone', 'sms', 'voice']);
export const WHAT_IFS = {
  'mfa-everyone': { title: 'Require MFA for everyone', controlId: 'CA-001' },
  'mfa-admins': { title: 'Require MFA for administrators', controlId: 'CA-003' },
  'clean-exceptions': { title: 'Remove exceptions from MFA policies', controlId: 'CA-006' },
  'unused-accounts': { title: 'Turn off accounts nobody uses', controlId: 'ID-002' },
  'old-guests': { title: 'Remove guests who do not sign in', controlId: 'ID-003' },
  'private-groups': { title: 'Make public groups private', controlId: 'SP-007' },
} as const;
export type WhatIfId = keyof typeof WHAT_IFS;
/** The order to do them in. Accounts that go away do not have to register for MFA, so cleaning up comes first. */
export const WHAT_IF_ORDER: readonly WhatIfId[] = ['old-guests', 'unused-accounts', 'private-groups', 'clean-exceptions', 'mfa-admins', 'mfa-everyone'];
export const whatIfFor = (controlId: string) => (Object.keys(WHAT_IFS) as WhatIfId[]).find((k) => WHAT_IFS[k].controlId === controlId);

export type WhatIfTone = 'critical' | 'medium' | 'muted';
export interface WhatIfRow { id: string; start: string | null; name: string; email: string; effect: string; tone: WhatIfTone; detail: string }
export interface WhatIf {
  id: WhatIfId; title: string; controlId: string;
  /** Why there is nothing to work out: already done, or the data is missing. */
  nothing: string | null;
  /** What the check still says afterwards, when the change alone is not enough. */ left: string | null;
  summary: string; rows: WhatIfRow[]; /** What to do before the change. */ first: string[]; /** What Lantern cannot see. */ blind: string[];
  score: { before: number | null; after: number | null }; risks: { before: number; after: number }; changes: Change[];
}

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const ref = (u: DirectoryUser) => `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`;
const some = (xs: string[]) => `${xs.slice(0, 3).join(', ')}${xs.length > 3 ? ` and ${xs.length - 3} more` : ''}`;
const put = <K extends DatasetKey>(d: Datasets, k: K, data: DatasetMap[K]): Datasets => ({ ...d, [k]: { ...d[k], data } });
const policy = (displayName: string, x: Partial<CaPolicy>): CaPolicy => ({ id: 'what-if', displayName, state: 'enabled', includeUsers: [], excludeUsers: [], includeGroups: [], excludeGroups: [], includeRoles: [], includeApps: ['All'], excludeApps: [], clientAppTypes: ['all'], signInRiskLevels: [], userRiskLevels: [], transferMethods: [], grantControls: ['mfa'], grantOperator: 'OR', authenticationStrength: null, narrowed: false, ...x });

interface Plan { next: Datasets; rows: WhatIfRow[]; summary: string; first: string[]; blind: string[] }

/**
 * Works out a change before anyone makes it. The change is made in a copy of the collected data, and every
 * check runs again on the copy, so the new score is calculated and not estimated. Nothing is sent anywhere.
 */
export function whatIf(d: Datasets, id: WhatIfId, now: Date, settings: AssessmentSettings): WhatIf {
  const { title, controlId } = WHAT_IFS[id], before = runAssessment(d, now, settings), mine = before.find((r) => r.controlId === controlId)!;
  const base = { id, title, controlId, rows: [], first: [], blind: [], changes: [], left: null, summary: '', score: { before: score(before).value, after: score(before).value } }, risks = buildRiskGraph(d, now, settings).chains.length;
  const none = (nothing: string): WhatIf => ({ ...base, nothing, risks: { before: risks, after: risks } });
  if (mine.status === 'UNKNOWN' || mine.status === 'ERROR') return none(`This cannot be worked out. ${mine.summary}`);
  if (mine.status === 'PASS' || mine.status === 'NOT_APPLICABLE') return none(`There is nothing to change here. ${mine.summary}`);
  const p = PLANS[id](d, now, settings); if (typeof p === 'string') return none(p);
  const after: ControlResult[] = runAssessment(p.next, now, settings), order: WhatIfTone[] = ['critical', 'medium', 'muted'];
  const then = after.find((r) => r.controlId === controlId)!;
  return { ...base, nothing: null, left: then.status === 'PASS' || then.status === 'NOT_APPLICABLE' ? null : then.summary, summary: p.summary, first: p.first, blind: p.blind, rows: p.rows.sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone) || a.effect.localeCompare(b.effect) || a.name.localeCompare(b.name)), score: { before: base.score.before, after: score(after).value }, risks: { before: risks, after: buildRiskGraph(p.next, now, settings).chains.length }, changes: compareResults(before, after) };
}

export interface WhatIfWorth { /** Points and combined risks for each change on its own. Missing when there is nothing to work out. */ each: Partial<Record<WhatIfId, { points: number; risks: number }>>; together: { score: WhatIf['score']; risks: WhatIf['risks']; changes: number } }
/** What every change is worth, alone and all of them in order. Two changes can close the same risk, so the total is not the sum. */
export function whatIfWorth(d: Datasets, now: Date, settings: AssessmentSettings): WhatIfWorth {
  const state = (x: Datasets) => { const r = runAssessment(x, now, settings); return { score: score(r).value, risks: buildRiskGraph(x, now, settings).chains.length, open: new Set(r.filter((y) => y.status === 'FAIL' || y.status === 'WARNING').map((y) => y.controlId)) }; };
  const start = state(d), each: WhatIfWorth['each'] = {}; let all = d, last = start, changes = 0;
  for (const id of WHAT_IF_ORDER) {
    const { controlId } = WHAT_IFS[id]; if (!start.open.has(controlId)) continue;
    const alone = PLANS[id](d, now, settings); if (typeof alone === 'string') continue;
    const s = state(alone.next); each[id] = { points: (s.score ?? 0) - (start.score ?? 0), risks: start.risks - s.risks };
    // An earlier change can have settled this one already.
    const next = last.open.has(controlId) ? PLANS[id](all, now, settings) : null; if (next && typeof next !== 'string') { all = next.next; last = state(all); } changes++;
  }
  return { each, together: { score: { before: start.score, after: last.score }, risks: { before: start.risks, after: last.risks }, changes } };
}

export interface PlanStep { id: WhatIfId; title: string; controlId: string; /** Why this step does nothing: already in place, settled by a step before, or missing data. */ skipped: string | null; summary: string; first: string[]; left: string | null; score: WhatIf['score']; risks: WhatIf['risks'] }
export interface PlanRow { id: string; start: string | null; name: string; email: string; tone: WhatIfTone; /** What happens, the most serious first. */ effects: { step: number; title: string; effect: string; tone: WhatIfTone; detail: string }[] }
export interface WhatIfPlan { steps: PlanStep[]; rows: PlanRow[]; blind: string[]; score: WhatIf['score']; risks: WhatIf['risks']; changes: Change[] }
/** Several changes, one after the other. Every step starts from the copy that the step before left, so nobody is counted in a step that no longer concerns them. */
export function whatIfPlan(d: Datasets, ids: readonly WhatIfId[], now: Date, settings: AssessmentSettings): WhatIfPlan {
  const state = (x: Datasets) => { const results = runAssessment(x, now, settings); return { results, score: score(results).value, risks: buildRiskGraph(x, now, settings).chains.length }; }, tones: WhatIfTone[] = ['critical', 'medium', 'muted'];
  const start = state(d), steps: PlanStep[] = [], rows = new Map<string, PlanRow>(), blind = new Set<string>(); let cur = d, last = start;
  for (const id of WHAT_IF_ORDER.filter((x) => ids.includes(x))) {
    const { title, controlId } = WHAT_IFS[id], find = (s: typeof start) => s.results.find((r) => r.controlId === controlId)!, mine = find(last), fine = (s: string) => s === 'PASS' || s === 'NOT_APPLICABLE';
    const skip = (skipped: string) => steps.push({ id, title, controlId, skipped, summary: '', first: [], left: null, score: { before: last.score, after: last.score }, risks: { before: last.risks, after: last.risks } });
    if (fine(mine.status)) { skip(fine(find(start).status) ? `There is nothing to change here. ${mine.summary}` : 'A step before this one settles it.'); continue; }
    if (mine.status === 'UNKNOWN' || mine.status === 'ERROR') { skip(`This cannot be worked out. ${mine.summary}`); continue; }
    const p = PLANS[id](cur, now, settings); if (typeof p === 'string') { skip(p); continue; }
    const was = last; cur = p.next; last = state(cur); const then = find(last), step = steps.push({ id, title, controlId, skipped: null, summary: p.summary, first: p.first, left: fine(then.status) ? null : then.summary, score: { before: was.score, after: last.score }, risks: { before: was.risks, after: last.risks } });
    for (const b of p.blind) blind.add(b);
    for (const r of p.rows) { const row = rows.get(r.start ?? r.id) ?? { id: r.id, start: r.start, name: r.name, email: r.email, tone: r.tone, effects: [] }; row.effects.push({ step, title, effect: r.effect, tone: r.tone, detail: r.detail }); rows.set(r.start ?? r.id, row); }
  }
  const by = (a: { tone: WhatIfTone }, b: { tone: WhatIfTone }) => tones.indexOf(a.tone) - tones.indexOf(b.tone);
  for (const r of rows.values()) { r.effects.sort((a, b) => by(a, b) || a.step - b.step); r.tone = r.effects[0]!.tone; }
  return { steps, rows: [...rows.values()].sort((a, b) => by(a, b) || a.effects[0]!.step - b.effects[0]!.step || a.name.localeCompare(b.name)), blind: [...blind], score: { before: start.score, after: last.score }, risks: { before: start.risks, after: last.risks }, changes: compareResults(start.results, last.results) };
}
const MOST = 20;
/** The plan as text for a ticket or a change request. */
export function planText(p: WhatIfPlan, tenant: string, assessed: Date): string {
  const at = (x: number | null) => x ?? 'not known', serious = p.rows.filter((r) => r.tone === 'critical'), lines = [`Change plan, ${tenant}`, `Worked out by Lantern from the assessment on ${assessed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}. Nothing has been changed.`, '', `Security score: ${at(p.score.before)} to ${at(p.score.after)}. Combined risks: ${p.risks.before} to ${p.risks.after}.`, ''];
  p.steps.forEach((s, i) => lines.push(`${i + 1}. ${s.title}`, ...(s.skipped ? [`   Skip. ${s.skipped}`] : [`   ${s.summary}`, `   Score ${at(s.score.before)} to ${at(s.score.after)}.`, ...s.first.map((f) => `   [ ] ${f}`), ...(s.left ? [`   Still open after this: ${s.left}`] : [])]), ''));
  if (serious.length) lines.push('Decide about these first:', ...serious.slice(0, MOST).map((r) => `- ${r.name} (${r.email}): ${r.effects.filter((e) => e.tone === 'critical').map((e) => `step ${e.step}, ${e.effect.replace(/\?$/, '')}. ${e.detail}`).join('. ')}`), ...(serious.length > MOST ? [`- And ${serious.length - MOST} more, see the list in Lantern`] : []), '');
  if (p.blind.length) lines.push('What Lantern cannot see:', ...p.blind.map((b) => `- ${b}`), '');
  return lines.join('\n');
}

const NO_LOG = 'Lantern does not read the sign-in log. Old mail programs, scanners and scripts that sign in with a password can stop. Run the policy in report-only mode for a week and read the log.';
/** What an MFA requirement means for each person, and which accounts to keep out of it. */
function mfaEffects(d: Datasets, people: DirectoryUser[], now: Date, days: number) {
  const registered = new Map((read(d, 'mfaRegistration') ?? []).map((m) => [m.id, m])), roles = read(d, 'roleAssignments') ?? [], holds = (u: DirectoryUser, role: string) => roles.some((r) => r.principalId === u.id && r.roleId === role), keep: string[] = []; let marked = 0;
  const rows = people.map((u): WhatIfRow => {
    const m = registered.get(u.id), quiet = isInactive(u, now, days), last = daysSince(u.lastSignIn, now), row = (effect: string, tone: WhatIfTone, detail: string): WhatIfRow => ({ id: u.id, start: ref(u), name: u.displayName, email: u.userPrincipalName, effect, tone, detail });
    if (holds(u, SYNC_ROLE)) { keep.push(u.id); return row('Must be excluded', 'critical', 'Syncs your local Active Directory. With MFA, the sync stops'); }
    if (u.kind === 'emergency') { keep.push(u.id); marked++; return row('Left out', 'muted', 'Marked as an emergency account, so it stays an exception. Give it a passkey'); }
    if (u.kind === 'service') return row('Check first', 'critical', 'Used by a system, which cannot answer an MFA question. Move it to an app registration or a managed identity first');
    if (!u.kind && holds(u, GLOBAL_ADMIN) && quiet && u.userType !== 'Guest') { keep.push(u.id); return row('Emergency account?', 'critical', 'A Global Administrator that nobody uses. If it is your emergency account, exclude it. If not, remove the role'); }
    if (!m) return row('Not known', 'medium', 'Not in the MFA report from Microsoft');
    if (!m.isMfaRegistered && u.kind === 'shared') return row('Check first', 'medium', 'Shared by several people, and has no MFA method. Give everyone an account of their own first');
    if (!m.isMfaRegistered) return quiet ? row('Check first', 'medium', last === null ? 'No recorded sign-in. It can be a shared mailbox or used by a system' : `Not signed in for ${n(last, 'day')}, and no MFA method`)
      : row('Has to register', 'medium', u.userType === 'Guest' ? 'Registers with you, unless you trust MFA from the home organisation' : 'Has no MFA method, and cannot continue until one is added');
    return row('Keeps working', 'muted', m.methods.length && m.methods.every((x) => PHONE.has(x)) ? 'Uses a phone number for MFA' : 'Is registered for MFA');
  });
  const count = (e: string) => rows.filter((r) => r.effect === e).length, must = count('Has to register'), ok = count('Keeps working'), check = rows.length - must - ok - marked;
  return { rows, keep, marked, must, summary: `${n(rows.length, 'account is', 'accounts are')} affected. Keep working: ${ok}. Have to register: ${must}. Need a check first: ${check}.${marked ? ` Left out: ${marked}.` : ''}`, blind: [NO_LOG, ...(read(d, 'mfaRegistration') ? [] : ['MFA registration could not be read, so nobody can be sorted.']), ...(read(d, 'roleAssignments') ? [] : ['Roles could not be read, so sync and emergency accounts are not pointed out.'])] };
}
const caFirst = (d: Datasets, { keep, marked, must }: { keep: string[]; marked: number; must: number }) => {
  const undecided = keep.length - marked;
  const skus = read(d, 'skus'), p1 = skus?.some((s) => s.enabled > 0 && s.servicePlans.some((x) => x.startsWith('AAD_PREMIUM')));
  return [...(skus && !p1 ? ['Conditional Access needs Entra ID P1. Lantern found no such licence.'] : []), ...(undecided ? [`Decide about the ${n(undecided, 'account')} that ${undecided === 1 ? 'is' : 'are'} red below.`] : []), ...(marked ? [`Exclude the ${n(marked, 'emergency account')} from the policy.`] : undecided ? [] : ['Choose at least one emergency account, and exclude it.']), ...(must ? [`Ask the ${must} without a method to register before the policy is turned on.`] : []), 'Create the policy in report-only mode, and read the sign-in log for a week.'];
};
const members = (d: Datasets, groupIds: string[]) => { const all = policyMembers(d); return { ids: groupIds.flatMap((g) => all.get(g) ?? []), unread: groupIds.filter((g) => !all.has(g)).length }; };
/** People an enforced policy already asks for MFA. When an excluded group is not known, nobody counts as covered by that policy. */
function covered(d: Datasets): Set<string> {
  const users = read(d, 'users') ?? [], roles = read(d, 'roleAssignments') ?? [], out = new Set<string>();
  for (const p of (read(d, 'caPolicies') ?? []).filter((x) => x.state === 'enabled' && isBaseline(x) && requiresMfa(x) && !x.excludeApps.length)) {
    const inside = members(d, p.includeGroups), outside = members(d, p.excludeGroups); if (outside.unread) continue;
    const off = new Set([...p.excludeUsers, ...outside.ids]), on = new Set([...p.includeUsers, ...inside.ids, ...roles.filter((r) => p.includeRoles.includes(r.roleId)).map((r) => r.principalId)]);
    for (const u of users) if ((coversAllUsers(p) || on.has(u.id)) && !off.has(u.id)) out.add(u.id);
  }
  return out;
}
const withPolicy = (d: Datasets, p: CaPolicy) => put(d, 'caPolicies', [...read(d, 'caPolicies')!, p]);
const need = (d: Datasets, ...keys: DatasetKey[]) => (keys.every((k) => read(d, k)) ? null : 'This cannot be worked out, because users or groups could not be read.');

const PLANS: Record<WhatIfId, (d: Datasets, now: Date, s: AssessmentSettings) => Plan | string> = {
  'mfa-everyone': (d, now, s) => {
    const miss = need(d, 'users'); if (miss) return miss;
    const done = covered(d), e = mfaEffects(d, read(d, 'users')!.filter((u) => u.accountEnabled && !done.has(u.id)), now, s.inactiveUserDays);
    return { ...e, next: withPolicy(d, policy('Require MFA for everyone', { includeUsers: ['All'], excludeUsers: e.keep })), first: caFirst(d, e) };
  },
  'mfa-admins': (d, now, s) => {
    const roles = read(d, 'roleAssignments'), users = read(d, 'users'); if (!roles || !users) return 'This cannot be worked out, because users or roles could not be read.';
    if (read(d, 'securityDefaults')?.isEnabled) return 'Security defaults are on, and they already ask administrators for MFA. To use a policy of your own you first turn them off, so plan a policy for everyone at the same time.';
    const held = roles.filter((r) => isPrivileged(r.roleId)), admins = new Set(held.map((r) => r.principalId)), done = covered(d), e = mfaEffects(d, users.filter((u) => u.accountEnabled && admins.has(u.id) && !done.has(u.id)), now, s.inactiveUserDays);
    return { ...e, next: withPolicy(d, policy('Require MFA for administrators', { includeRoles: [...new Set([GLOBAL_ADMIN, ...held.map((r) => r.roleId)])], excludeUsers: e.keep })), first: caFirst(d, e) };
  },
  'clean-exceptions': (d, now, s) => {
    const users = read(d, 'users'); if (!users) return 'This cannot be worked out, because users could not be read.';
    const hit = read(d, 'caPolicies')!.filter((p) => p.state === 'enabled' && coversAllUsers(p) && requiresMfa(p) && (p.excludeUsers.length || p.excludeGroups.length)); if (!hit.length) return 'The exceptions are in policies that do something else than ask for MFA. Go through those by hand.';
    const groups = members(d, [...new Set(hit.flatMap((p) => p.excludeGroups))]), out = new Set([...hit.flatMap((p) => p.excludeUsers), ...groups.ids]), e = mfaEffects(d, users.filter((u) => u.accountEnabled && out.has(u.id)), now, s.inactiveUserDays), ids = new Set(hit.map((p) => p.id));
    return { ...e, next: put(d, 'caPolicies', read(d, 'caPolicies')!.map((p) => (ids.has(p.id) ? { ...p, excludeUsers: p.excludeUsers.filter((x) => e.keep.includes(x)), excludeGroups: [] } : p))), first: [`Ask why each account is an exception in ${some(hit.map((p) => `"${p.displayName}"`))}.`, ...caFirst(d, e).slice(0, -1), 'Remove a few exceptions at a time.'], blind: [...(groups.unread ? [`The members of ${n(groups.unread, 'excluded group')} are not known, so people are missing from this list.`] : []), ...e.blind] };
  },
  'unused-accounts': (d, now, s) => {
    const all = read(d, 'users')!, groups = read(d, 'groups') ?? [], roles = read(d, 'roleAssignments') ?? [], active = new Set(all.filter((u) => u.accountEnabled && !isInactive(u, now, s.inactiveUserDays)).map((u) => u.id)), off = new Set<string>(); let free = 0;
    const rows = all.filter((u) => u.accountEnabled && u.userType !== 'Guest' && isInactive(u, now, s.inactiveUserDays)).map((u): WhatIfRow => {
      const row = (effect: string, tone: WhatIfTone, detail: string) => ({ id: u.id, start: ref(u), name: u.displayName, email: u.userPrincipalName, effect, tone, detail }), alone = groups.filter((g) => g.ownerIds?.includes(u.id) && !g.ownerIds.some((o) => o !== u.id && active.has(o))).map((g) => g.displayName), last = daysSince(u.lastSignIn, now), since = last === null ? 'No recorded sign-in' : `Not signed in for ${n(last, 'day')}`;
      if (u.kind === 'emergency') return row('Left on', 'muted', `${since}. Marked as an emergency account`);
      if (u.kind && roles.some((r) => r.principalId === u.id && r.roleId === GLOBAL_ADMIN)) return row('Admin role first', 'critical', `${since}. A Global Administrator that is ${ACCOUNT_KINDS[u.kind].is}, so it is left on here. Remove the role first`);
      if (roles.some((r) => r.principalId === u.id && r.roleId === GLOBAL_ADMIN)) return row('Emergency account?', 'critical', `${since}. A Global Administrator, so it is left on here. If it is not your emergency account, remove the role`);
      if (roles.some((r) => r.principalId === u.id && r.roleId === SYNC_ROLE)) return row('Runs the sync', 'critical', `${since}. Syncs your local Active Directory, so it is left on here`);
      off.add(u.id); free += u.assignedSkuIds.length;
      if (alone.length) return row('Team loses its owner', 'critical', `Nobody else who signs in owns ${some(alone)}`);
      if (u.kind === 'service' || u.kind === 'shared') return row('Check first', 'medium', `${since}. It is ${ACCOUNT_KINDS[u.kind].is}`);
      return last === null ? row('Check first', 'medium', 'No recorded sign-in. It can be a shared mailbox or used by a system') : row('Loses access', 'muted', since);
    });
    let next = put(d, 'users', all.map((u) => (off.has(u.id) ? { ...u, accountEnabled: false } : u))); const mfa = read(d, 'mfaRegistration'); if (mfa) next = put(next, 'mfaRegistration', mfa.filter((m) => !off.has(m.id)));
    return { next, rows, summary: `${n(off.size, 'account')} would be turned off. ${free ? `They hold ${n(free, 'licence')} that you can look at afterwards.` : 'They hold no licences.'}`, first: ['Ask the manager of each person. Someone can be on leave.', ...(rows.some((r) => r.effect === 'Team loses its owner') ? ['Choose a new owner for the teams below.'] : []), 'Turn off the account and wait a month before you delete it. Turning it on again is easy.'], blind: ['An account can be used by a system without a sign-in that Microsoft records here.', ...(read(d, 'groups') ? [] : ['Teams could not be read, so teams that lose their owner are not pointed out.']), ...(read(d, 'roleAssignments') ? [] : ['Roles could not be read, so emergency accounts are not pointed out.'])] };
  },
  'old-guests': (d, now, s) => {
    const all = read(d, 'users')!, groups = read(d, 'groups'), roles = read(d, 'roleAssignments'), gone = new Set(all.filter((u) => u.userType === 'Guest' && isInactive(u, now, s.inactiveUserDays)).map((u) => u.id));
    const rows = all.filter((u) => gone.has(u.id)).map((u): WhatIfRow => {
      const teams = (groups ?? []).filter((g) => g.guestIds.includes(u.id) || g.memberIds?.includes(u.id) || g.ownerIds?.includes(u.id)), held = (roles ?? []).filter((r) => r.principalId === u.id).map((r) => r.roleName), last = daysSince(u.lastSignIn, now), since = u.externalUserState === 'PendingAcceptance' ? 'Never accepted the invitation' : last === null ? 'No recorded sign-in' : `Not signed in for ${n(last, 'day')}`;
      const own = teams.filter((g) => g.ownerIds?.includes(u.id) && !g.ownerIds.some((o) => !gone.has(o))).map((g) => g.displayName), row = (effect: string, tone: WhatIfTone, detail: string) => ({ id: u.id, start: ref(u), name: u.displayName, email: u.userPrincipalName, effect, tone, detail });
      if (own.length) return row('Team loses its owner', 'critical', `Nobody else owns ${some(own)}`); if (held.length) return row('Loses admin role', 'medium', `${some(held)}. ${since}`);
      return row('Loses access', 'muted', `${since}. ${teams.length ? `In ${some(teams.map((g) => g.displayName))}` : 'In no team'}`);
    });
    const keep = (x?: string[]) => x?.filter((i) => !gone.has(i)); let next = put(d, 'users', all.filter((u) => !gone.has(u.id)));
    if (groups) next = put(next, 'groups', groups.map((g) => { const m = keep(g.memberIds), o = keep(g.ownerIds), guests = keep(g.guestIds)!; return { ...g, guestIds: guests, memberIds: m, ownerIds: o, memberCount: m ? m.length : g.memberCount - (g.guestIds.length - guests.length), ownerCount: o ? o.length : g.ownerCount }; }));
    if (roles) next = put(next, 'roleAssignments', roles.filter((r) => !gone.has(r.principalId))); const mfa = read(d, 'mfaRegistration'); if (mfa) next = put(next, 'mfaRegistration', mfa.filter((m) => !gone.has(m.id)));
    return { next, rows, summary: `${n(rows.length, 'guest')} would be removed.`, first: ['Ask the owner of each team. The project can still need the guest now and then.', 'Block the sign-in first, and delete the guest a month later.'], blind: ['Files shared directly with a guest are not listed. The guest loses those too.', ...(groups ? [] : ['Teams could not be read, so it is not known where the guests are.'])] };
  },
  'private-groups': (d) => {
    const groups = read(d, 'groups')!, staff = read(d, 'users')?.filter((u) => u.accountEnabled && u.userType !== 'Guest'), open = groups.filter((g) => g.visibility === 'Public');
    const rows = open.map((g): WhatIfRow => { const inside = new Set([...(g.memberIds ?? []), ...(g.ownerIds ?? [])]), out = staff && g.memberIds ? staff.filter((u) => !inside.has(u.id)).length : null, row = (effect: string, tone: WhatIfTone, detail: string) => ({ id: g.id, start: `group:${g.id}`, name: g.displayName, email: n(g.memberCount, 'member'), effect, tone, detail });
      if (!g.ownerCount) return row('Nobody can let people in', 'critical', 'It has no owner, so requests to join are not answered. Choose an owner first'); if (out === null) return row('Closes for others', 'medium', 'How many people that is could not be worked out');
      return out ? row('Closes for others', 'medium', `${n(out, 'person', 'people')} outside the group can open it today, but not after this`) : row('No difference', 'muted', 'Everyone is already a member'); });
    return { next: put(d, 'groups', groups.map((g) => (g.visibility === 'Public' ? { ...g, visibility: 'Private' as const } : g))), rows, summary: `${n(open.length, 'group')} would close for people who are not members.`, first: ['Ask each owner if the group is meant for everyone. News and intranet pages often are.', 'Add the people who use it as members before you close it.'], blind: ['Lantern cannot see who opens a public group without being a member.'] };
  },
};
