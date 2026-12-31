import type { LeaverStep } from './access-person';
import { checklistText } from './account-plan';
import { GLOBAL_ADMIN, isInactive, n, SYNC_ROLE } from './controls/helpers';
import { canStop } from './emergency-access';
import { type Lang, mfaMail } from './letters';
import { policyAsks, policyOnly, unlimited } from './policy-review';
import { GUID, turnOnScript } from './scripts';
import { phishProof } from './sign-in-methods';
import { policyReach } from './sign-in-protection';
import type { CaPolicy, DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };

export type TurnOnLevel = 'Stopped' | 'Has to act' | 'Not known' | 'Can pass' | 'Nothing new';
/** From worst to best. Of several demands the worst counts, and of alternatives the best. */
const LEVELS: TurnOnLevel[] = ['Stopped', 'Has to act', 'Not known', 'Can pass', 'Nothing new'];
export type TurnOnVerdict = 'Could lock you out' | 'Check people first' | 'Read the log first' | 'Looks ready' | 'Not known';
type Fix = 'system' | 'shared' | 'register' | 'allowed' | 'passkey' | 'guest-device' | 'blocked' | null;
interface Outcome { level: TurnOnLevel; why: string; fix: Fix }
export interface TurnOnRow { id: string; start: string; name: string; email: string; guest: boolean; admin: boolean; /** Nobody has used the account for a long time. */ quiet: boolean; level: TurnOnLevel; why: string; fix: Fix }
export interface TurnOn {
  id: string; name: string; state: 'Off' | 'Report-only'; verdict: TurnOnVerdict; summary: string;
  /** Under which conditions it applies, after "only". Empty means always. */ only: string;
  rows: TurnOnRow[]; count: Record<TurnOnLevel, number>; /** People it does not reach because of an exception. */ out: string[];
  steps: LeaverStep[]; text: string; /** To the people who have to register MFA first. */ message: string | null;
  /** Finds sign-ins that the policy would have stopped. */ query: string | null; script: string | null; /** Why there is no script. */ blocked: string | null; gaps: string[];
}

const pick = (xs: Outcome[], best: boolean) => xs.reduce((a, b) => ((LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level)) * (best ? 1 : -1) > 0 ? b : a));
const solid = (q: CaPolicy, control: string) => {
  const all = [...q.grantControls, ...(q.authenticationStrength ? ['strength'] : [])], has = control === 'mfa' ? all.some((g) => g === 'mfa' || g === 'strength') : all.includes(control);
  return has && (q.grantOperator === 'AND' || all.length === 1 || (control === 'mfa' && all.every((g) => g === 'mfa' || g === 'strength')));
};

/** What happens to everyone when a policy that is off, or only reports, is turned on. null when it is on, not there, or users could not be read. */
export function turnOn(d: Datasets, id: string, now: Date, inactiveDays: number, lang: Lang = 'en'): TurnOn | null {
  const all = read(d, 'caPolicies'), p = all?.find((x) => x.id === id), users = read(d, 'users'); if (!all || !users || !p || p.state === 'enabled') return null;
  const { applies, held } = policyReach(d), report = read(d, 'mfaRegistration'), mfa = new Map((report ?? []).map((m) => [m.id, m])), gaps: string[] = [];
  const live = all.filter((q) => q.state === 'enabled' && unlimited(q)), blocks = p.grantControls.includes('block'), only = policyOnly(p) || (p.narrowed && !p.limits ? 'under conditions that were not read' : '');
  const controls = [...p.grantControls.filter((g) => !(g === 'mfa' && p.authenticationStrength)), ...(p.authenticationStrength ? ['strength'] : [])];

  const passes = (u: DirectoryUser, c: string): Outcome => {
    const row = (level: TurnOnLevel, why: string, fix: Fix = null): Outcome => ({ level, why, fix }), m = mfa.get(u.id), guest = u.userType === 'Guest';
    if (live.some((q) => solid(q, c) && (c !== 'strength' || q.authenticationStrength === p.authenticationStrength) && applies(q, u).on)) return row('Nothing new', 'Another policy already does the same for this account');
    if (c === 'block') return only ? row('Not known', 'Blocked, but only under some conditions. The sign-in log shows if that happens') : row('Stopped', 'The policy blocks the account', 'blocked');
    if (c === 'mfa' || c === 'strength') {
      if (held.get(u.id)?.has(SYNC_ROLE)) return row('Stopped', 'Syncs your local Active Directory and cannot do MFA', 'system');
      if (u.kind === 'service') return row('Stopped', 'Used by a system, which cannot answer an MFA question', 'system');
      const proof = c === 'strength' && /phishing/i.test(p.authenticationStrength!), plain = c === 'mfa' || /^multi-?factor/i.test(p.authenticationStrength!);
      if (guest) return plain ? row('Can pass', 'A guest does MFA at home if you trust that, or registers it here') : row('Not known', 'It depends on what the guest uses at home, and if you trust it');
      if (!m) return row('Not known', 'Not in the MFA report from Microsoft');
      if (proof && !phishProof(m)) return row('Stopped', 'No phishing-resistant method was found, such as a passkey', 'passkey');
      if (!m.isMfaRegistered) return row('Has to act', 'Has not registered MFA, and is asked to do it at the next sign-in', 'register');
      if (!m.isMfaCapable) return row('Stopped', 'What the person has registered is turned off in your settings', 'allowed');
      if (u.kind === 'shared') return row('Has to act', 'Shared by several people, and only the one with the phone can answer', 'shared');
      return plain || proof ? row('Can pass', 'Has a method that works') : row('Not known', 'Lantern cannot tell if the methods on the account are of the right kind');
    }
    if (c === 'compliantDevice' || c === 'domainJoinedDevice') return guest ? row('Stopped', 'A guest normally has no device that your organisation manages', 'guest-device') : row('Not known', 'Lantern does not read devices. The sign-in log shows who has one');
    if (c === 'termsOfUse') return row('Can pass', 'Has to accept the terms once');
    return row('Not known', 'Lantern cannot tell if this account can do what the policy asks for');
  };
  const judge = (u: DirectoryUser): Outcome => {
    if (blocks) return passes(u, 'block'); if (!controls.length) return { level: 'Can pass', why: p.session?.length ? 'Can sign in, but the session is limited' : 'The policy asks for nothing', fix: null };
    return pick(controls.map((c) => passes(u, c)), p.grantOperator === 'OR');
  };

  const people = users.filter((u) => u.accountEnabled && u.externalUserState !== 'PendingAcceptance'), out: string[] = [], rows: TurnOnRow[] = [], free = new Set<string>();
  for (const u of people) {
    const a = applies(p, u); if (a.on === false) { free.add(u.id); if (a.out) out.push(u.displayName); continue; }
    const guest = u.userType === 'Guest', o: Outcome = a.on === null ? { level: 'Not known', why: 'It could not be read whether the policy covers this account', fix: null } : judge(u);
    rows.push({ id: u.id, start: `${guest ? 'guest' : 'user'}:${u.id}`, name: u.displayName, email: u.userPrincipalName, guest, admin: held.has(u.id), quiet: u.kind !== 'emergency' && isInactive(u, now, inactiveDays), ...o });
  }
  rows.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || Number(a.quiet) - Number(b.quiet) || Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name));
  const count = Object.fromEntries(LEVELS.map((l) => [l, rows.filter((r) => r.level === l).length])) as Record<TurnOnLevel, number>, used = rows.filter((r) => !r.quiet), some = (l: TurnOnLevel) => used.filter((r) => r.level === l).length;

  // The question that matters most: is there an administrator who gets in whatever happens?
  const doors = canStop({ ...p, state: 'enabled' }), level = new Map(rows.map((r) => [r.id, r.level])), chiefs = people.filter((u) => u.userType !== 'Guest' && held.get(u.id)?.has(GLOBAL_ADMIN));
  const sure = chiefs.filter((u) => free.has(u.id) || !['Stopped', 'Not known'].includes(level.get(u.id)!)), rolesKnown = d.roleAssignments.status === 'ok', complete = d.users.status === 'ok';
  const locked = doors && chiefs.length > 0 && !sure.length, spare = chiefs.filter((u) => free.has(u.id)), dark = doors && !chiefs.length;
  if (!complete) gaps.push('Not all details about users could be read, so people can be missing here.');
  if (!rolesKnown) gaps.push('Not all admin roles could be read, so the policy can reach more administrators than this shows.');
  if (!report && controls.some((c) => c === 'mfa' || c === 'strength')) gaps.push('The MFA report could not be read, so it is not known who can do MFA.');
  if (dark) gaps.push('No Global Administrator was found, so it is not known if someone gets in to repair a mistake.');
  if (p.includeRoles.length) gaps.push('People who can activate a role, but do not have it now, are not counted.');
  if (p.limits === undefined && p.narrowed) gaps.push('This assessment is too old to show all the conditions of the policy. Run a new one.');

  const verdict: TurnOnVerdict = locked ? 'Could lock you out' : some('Stopped') + some('Has to act') ? 'Check people first' : dark || !rolesKnown || !complete || !rows.length ? 'Not known' : some('Not known') ? 'Read the log first' : 'Looks ready';
  const summary = locked ? 'No Global Administrator is sure to get in after this. Leave out an emergency account before you turn it on.'
    : !rows.length ? 'The policy reaches nobody that Lantern can see. Check the groups and roles in it.'
    : verdict === 'Check people first' ? `${[some('Stopped') ? `${n(some('Stopped'), 'account')} would be stopped` : '', some('Has to act') ? `${n(some('Has to act'), 'account')} would have to do something first` : ''].filter(Boolean).join(', and ')}.`
    : verdict === 'Read the log first' ? `For ${n(some('Not known'), 'account')} only the sign-in log can tell what happens.`
    : verdict === 'Looks ready' ? 'Lantern found no account in use that would be stopped. The sign-in log can still show programs that Lantern does not see.' : 'Too much is missing to say what happens.';

  const steps: LeaverStep[] = [], step = (title: string, why: string, items: LeaverStep['items'] = [], urgent = false) => steps.push({ title, why, items, urgent });
  const who = (fix: Fix) => used.filter((r) => r.fix === fix).map((r) => ({ name: r.name, start: r.start })), group = (fix: Fix, title: string, why: string) => { const x = who(fix); if (x.length) step(title, why, x); };
  const strayed = rows.filter((r) => users.find((u) => u.id === r.id)?.kind === 'emergency').map((r) => ({ name: r.name, start: r.start }));
  if (doors && (!spare.length || strayed.length)) step('Leave out an emergency account', `${strayed.length ? 'The policy would cover an account that is meant to get you back in.' : 'No Global Administrator is an exception, so a mistake in the policy can stop them all.'} Microsoft recommends two accounts that no policy can stop.`, strayed, true);
  if (read(d, 'securityDefaults')?.isEnabled) step('Plan the change from security defaults', 'They are on, and a Conditional Access policy cannot be turned on until they are off. Turn them off only when your policies cover the same, at the same moment.', [], true);
  group('blocked', 'Check that these accounts are meant to be blocked', 'They cannot sign in to the apps in the policy at all.');
  group('system', 'Leave out accounts that a system uses', 'A system cannot answer an MFA question, so what it does stops. Move it to an app registration or a managed identity later.');
  group('register', 'Ask people to register MFA first', 'They are asked at the next sign-in anyway. Until then, whoever has the password can be the first to register.');
  group('allowed', 'Ask people to change method', 'What they have registered is turned off in your settings.');
  group('passkey', 'Give people a passkey first', 'The policy only accepts methods that cannot be tricked out of someone. A text message or a code does not work.');
  group('shared', 'Decide about shared accounts', 'Give each person an account of their own, or a security key to share in a safe place.');
  group('guest-device', 'Decide about guests', 'Leave them out, and give them a policy that asks for MFA instead. You can also trust devices from their organisation.');
  if (p.state === 'disabled') step('Let it only report first', 'Then the sign-in log shows what it would have done, and nobody is stopped.');
  step('Read the sign-in log for a week', 'Open the sign-in logs in the Entra admin center, choose a sign-in and look under Report-only. Failure means that it would have been stopped.');
  step('Tell people, then turn it on', 'Do it in the morning on an ordinary working day. Keep one administrator signed in, and try from another browser before you close it.');

  const asks = who('register').length ? mfaMail(lang, 'register', used.filter((r) => r.fix === 'register').map((r) => r.email)) : null, state = p.state === 'disabled' ? 'Off' : 'Report-only';
  const blocked = locked ? 'There is no script while the policy could lock every administrator out. Leave out an emergency account and run a new assessment.' : !GUID.test(p.id) ? 'The ID of the policy could not be read.' : !policyAsks(p) && !blocks && !p.session?.length ? 'The policy asks for nothing, so there is no reason to turn it on.' : null;
  const query = GUID.test(p.id) ? `// Sign-ins that the policy would have stopped, or asked for more, the last 7 days.\n// It has to be in report-only mode. Needs sign-in logs in a Log Analytics workspace.\nunion isfuzzy=true\n    (SigninLogs | project TimeGenerated, UserPrincipalName, AppDisplayName, ClientAppUsed, IPAddress, Policies = ConditionalAccessPolicies),\n    (AADNonInteractiveUserSignInLogs | project TimeGenerated, UserPrincipalName, AppDisplayName, ClientAppUsed, IPAddress, Policies = todynamic(ConditionalAccessPolicies))\n| where TimeGenerated > ago(7d)\n| mv-expand Policy = Policies\n| where tostring(Policy.id) == "${p.id}"\n| extend Result = tostring(Policy.result)\n| where Result in ("reportOnlyFailure", "reportOnlyInterrupted")\n| summarize SignIns = count(), Addresses = dcount(IPAddress), Last = max(TimeGenerated) by UserPrincipalName, AppDisplayName, ClientAppUsed, Result\n| order by Result asc, SignIns desc\n` : null;
  return { id: p.id, name: p.displayName, state, verdict, summary, only, rows, count, out: out.sort((a, b) => a.localeCompare(b)), steps, text: checklistText(`Before you turn on: ${p.displayName}`, steps, gaps, now), message: asks, query, script: blocked ? null : turnOnScript({ id: p.id, from: p.state, doors }), blocked, gaps };
}

/** Every policy that is off or only reports. The ones that are closest to ready come first. */
export function policiesToTurnOn(d: Datasets, now: Date, inactiveDays: number, lang: Lang = 'en'): TurnOn[] {
  const order: TurnOnVerdict[] = ['Looks ready', 'Read the log first', 'Check people first', 'Could lock you out', 'Not known'];
  return (read(d, 'caPolicies') ?? []).flatMap((p) => turnOn(d, p.id, now, inactiveDays, lang) ?? []).sort((a, b) => order.indexOf(a.verdict) - order.indexOf(b.verdict) || a.name.localeCompare(b.name));
}
