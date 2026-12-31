import { coversAllUsers, daysSince, n, PRIVILEGED_ROLES, SYNC_ROLE } from './controls/helpers';
import { canStop } from './emergency-access';
import { policyReach } from './sign-in-protection';
import type { CaPolicy, DatasetKey, DatasetMap, Datasets, DirectoryUser, Severity } from './types';

// Assessments from before 0.24 have no policyGroups at all.
const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
/** A policy that still only reports after this many days is probably forgotten. */
const TRIAL = 30, NAMES = 3;
const KINDS = new Set(['All', 'None', 'GuestsOrExternalUsers']);
export const POLICY_STATE: Record<CaPolicy['state'], 'On' | 'Off' | 'Report-only'> = { enabled: 'On', disabled: 'Off', enabledForReportingButNotEnforced: 'Report-only' };
const GRANT: Record<string, string> = { mfa: 'MFA', compliantDevice: 'a compliant device', domainJoinedDevice: 'a device joined to your domain', approvedApplication: 'an approved app', compliantApplication: 'an app with a protection policy', passwordChange: 'a new password', termsOfUse: 'accepted terms of use', custom: 'a custom control' };
const APP: Record<string, string> = { Office365: 'Office 365', MicrosoftAdminPortals: 'the admin portals', '797f4846-ba00-4fd7-ba43-dac1f8f63013': 'Azure management' };
const CLIENT: Record<string, string> = { browser: 'browsers', mobileAppsAndDesktopClients: 'apps on phones and computers', exchangeActiveSync: 'Exchange ActiveSync', other: 'old programs that cannot do MFA' };
/** Built-in roles that policies often name. The collected assignments only name roles that someone has. */
const OTHER_ROLES: Record<string, string> = {
  '729827e3-9c14-49f7-bb1b-9608f156bbb8': 'Helpdesk Administrator', 'b0f54661-2d74-4c50-afa3-1ec803f12efe': 'Billing Administrator', '966707d0-3269-4727-9be2-8c3a10f19b9d': 'Password Administrator', 'f2ef992c-3afb-46b9-b7cf-a126ee74c451': 'Global Reader',
  '0526716b-113d-4c15-b2c8-68e3c22b9f80': 'Authentication Policy Administrator', '45d8d3c5-c802-45c6-b32a-1d70b5e1e86e': 'Identity Governance Administrator', [SYNC_ROLE]: 'Directory Synchronization Accounts',
};
const FLOW: Record<string, string> = { deviceCodeFlow: 'device codes', authenticationTransfer: 'sign-ins moved between devices' };

const join = (xs: string[], word = 'and') => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${word} ${xs.at(-1)}` : xs[0] ?? '');
const few = (xs: string[], one: string, many = `${one}s`) => (xs.length > NAMES ? [...xs.slice(0, NAMES), n(xs.length - NAMES, `more ${one}`, `more ${many}`)] : xs);

export interface PolicyIssue { level: Severity; text: string }
export interface PolicyRow {
  id: string; name: string; state: 'On' | 'Off' | 'Report-only'; /** What the policy does, as sentences. */ does: string;
  /** Accounts that can sign in and that it applies to. null when that cannot be known. */ reaches: number | null; /** Accounts it might apply to. */ unsure: number;
  /** People who would be covered without an exception. */ out: string[]; issues: PolicyIssue[];
}
export interface PolicyReview { rows: PolicyRow[]; gaps: string[] }

/** What the policy asks for, such as "MFA or a compliant device". null when it asks for nothing or blocks. */
export function policyAsks(p: CaPolicy): string | null {
  if (p.grantControls.includes('block')) return null;
  const grants = [...(p.authenticationStrength ? [p.authenticationStrength === 'custom' ? 'MFA of a kind you have chosen' : `MFA of the kind "${p.authenticationStrength}"`] : []), ...p.grantControls.filter((g) => !(g === 'mfa' && p.authenticationStrength)).map((g) => GRANT[g] ?? g)];
  return grants.length ? join(grants, p.grantOperator === 'OR' ? 'or' : 'and') : null;
}
/** When the policy applies, to follow after "only". Empty means always. */
export function policyOnly(p: CaPolicy): string {
  return join([
    ...(p.clientAppTypes.length && !p.clientAppTypes.includes('all') && p.clientAppTypes.length < 4 ? [`from ${join(p.clientAppTypes.map((c) => CLIENT[c] ?? c))}`] : []), ...(p.transferMethods.length ? [`with ${join(p.transferMethods.map((t) => FLOW[t] ?? t))}`] : []),
    ...(p.signInRiskLevels.length ? [`when the sign-in risk is ${join(p.signInRiskLevels, 'or')}`] : []), ...(p.userRiskLevels.length ? [`when the user risk is ${join(p.userRiskLevels, 'or')}`] : []), ...(p.limits?.map((l) => `for ${l}`) ?? []),
  ]);
}
/** Turns IDs into names. When several have a name for the same ID, the last one wins. */
function namer(...ds: Datasets[]) {
  const all = <K extends 'users' | 'groups' | 'policyGroups' | 'roleAssignments' | 'servicePrincipals'>(k: K) => ds.flatMap((d) => (read(d, k) ?? []) as DatasetMap[K][number][]);
  const users = new Map(all('users').map((u) => [u.id, u.displayName])), groups = new Map([...all('groups'), ...all('policyGroups')].map((g) => [g.id, g.displayName]));
  const roles = new Map([...Object.entries(PRIVILEGED_ROLES), ...Object.entries(OTHER_ROLES), ...all('roleAssignments').map((r) => [r.roleId, r.roleName] as const)]), apps = new Map(all('servicePrincipals').map((s) => [s.appId, s.displayName]));
  // Names that are not known are counted, never shown as an ID.
  const named = (ids: string[], names: Map<string, string>, one: string, many?: string) => { const known = ids.filter((i) => names.has(i)).map((i) => names.get(i)!), dark = ids.length - known.length; return [...few(known, one, many), ...(dark ? [`${n(dark, one, many)} without a known name`] : [])]; };
  const who = (u: string[], g: string[], r: string[], guests: 'all' | 'some' | null | undefined) => [
    ...(u.includes('GuestsOrExternalUsers') || guests === 'all' ? ['all guests'] : guests === 'some' ? ['some kinds of guests'] : []), ...named(u.filter((x) => !KINDS.has(x)), users, 'account'),
    ...(g.length ? [`the ${g.length === 1 ? 'group' : 'groups'} ${join(named(g, groups, 'group'))}`] : []), ...(r.length ? [`people with the ${r.length === 1 ? 'role' : 'roles'} ${join(named(r, roles, 'role'))}`] : []),
  ];
  const where = (xs: string[]) => join([...xs.filter((x) => APP[x]).map((x) => APP[x]!), ...named(xs.filter((x) => !APP[x]), apps, 'app')]);
  return { who, where };
}
const sessionText = (p: CaPolicy) => (p.session?.length ? join(p.session) : '');
function policyAction(p: CaPolicy): string {
  const asks = policyAsks(p);
  return p.grantControls.includes('block') ? 'Blocks sign-in' : asks ? `Asks for ${asks}` : sessionText(p) ? 'Limits the session' : 'Asks for nothing';
}
function describe(d: Datasets, p: CaPolicy): string {
  const { who, where } = namer(d), session = sessionText(p), action = policyAction(p);
  const inside = coversAllUsers(p) ? 'everyone' : join(who(p.includeUsers, p.includeGroups, p.includeRoles, p.guests?.include)) || (p.guests === undefined && p.narrowed ? 'guests or others that were not read' : 'nobody'), outside = join(who(p.excludeUsers, p.excludeGroups, p.excludeRoles ?? [], p.guests?.exclude));
  const place = p.includeApps.includes('All') ? 'in every app' : p.includeApps.includes('None') ? 'in no app' : p.includeApps.length ? `in ${where(p.includeApps)}` : 'for an action or a context that Lantern does not read';
  const only = policyOnly(p);
  return [`${action} for ${inside}${outside ? `, except ${outside}` : ''}, ${place}${p.excludeApps.length ? `, but not in ${where(p.excludeApps)}` : ''}`, only ? `Only ${only}` : '', session ? `Session: ${session}` : ''].filter(Boolean).join('. ') + '.';
}

/**
 * What is different between two versions of a policy, in words. Exceptions for accounts and groups are left out,
 * since they are told apart from the rest. Fields that one version lacks are not a change.
 */
export function policyDiff(before: Datasets, o: CaPolicy, after: Datasets, p: CaPolicy): { text: string; weaker: boolean } | null {
  const { who, where } = namer(before, after), out: string[] = []; let weaker = false;
  const less = (a: string[], b: string[]) => a.filter((x) => !b.includes(x)), both = <T,>(a: T | undefined, b: T | undefined) => a !== undefined && b !== undefined;
  const say = (text: string, bad = false) => { out.push(text); weaker ||= bad; };
  const timed = both(o.session, p.session), action = (q: CaPolicy) => policyAction(timed ? q : { ...q, session: [] }), all = coversAllUsers(p), [x, y] = [action(o), action(p)];
  if (x !== y) say(`Was: ${x}. Now: ${y}`, true);
  const people = (a: CaPolicy, b: CaPolicy) => { const u = less(a.includeUsers, b.includeUsers), t = [...(u.includes('All') ? ['everyone'] : []), ...who(u, less(a.includeGroups, b.includeGroups), less(a.includeRoles, b.includeRoles), both(a.guests, b.guests) && a.guests!.include !== b.guests!.include ? a.guests!.include : null)]; return join(t); };
  const gone = people(o, p), more = people(p, o);
  if (more) say(`Now also for ${more}`); if (gone) say(`No longer for ${gone}`, !all);
  const apps = (xs: string[]) => join([...(xs.includes('All') ? ['every app'] : []), ...(xs.some((a) => a !== 'All' && a !== 'None') ? [where(xs.filter((a) => a !== 'All' && a !== 'None'))] : [])]);
  const inMore = apps(less(p.includeApps, o.includeApps)), inLess = apps(less(o.includeApps, p.includeApps)), outMore = apps(less(p.excludeApps, o.excludeApps)), outLess = apps(less(o.excludeApps, p.excludeApps));
  if (inMore) say(`Now also in ${inMore}`); if (inLess) say(`No longer in ${inLess}`, !p.includeApps.includes('All'));
  if (outMore) say(`New exception for ${outMore}`, true); if (outLess) say(`No exception any more for ${outLess}`);
  if (both(o.excludeRoles, p.excludeRoles)) { const a = join(who([], [], less(p.excludeRoles!, o.excludeRoles!), null)), b = join(who([], [], less(o.excludeRoles!, p.excludeRoles!), null)); if (a) say(`New exception for ${a}`, true); if (b) say(`No exception any more for ${b}`); }
  if (both(o.guests, p.guests) && o.guests!.exclude !== p.guests!.exclude) { const a = join(who([], [], [], p.guests!.exclude)), b = join(who([], [], [], o.guests!.exclude)); say(a ? `New exception for ${a}` : `No exception any more for ${b}`, !!a); }
  // Without the limits of both versions, only what both have is compared.
  const known = both(o.limits, p.limits), only = (q: CaPolicy) => policyOnly(known ? q : { ...q, limits: [] }), f = only(o), t = only(p);
  if (f !== t) say(`Was used ${f ? `only ${f}` : 'always'}. Now ${t ? `only ${t}` : 'always'}`, !!t);
  if (timed && sessionText(o) !== sessionText(p)) say(`Session was: ${sessionText(o) || 'no limits'}. Now: ${sessionText(p) || 'no limits'}`);
  return out.length ? { text: `${out.join('. ')}.`, weaker } : null;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
/** Two policies with the same demand, so whoever passes one passes the other. */
const alike = (a: CaPolicy, b: CaPolicy) => same(a.grantControls, b.grantControls) && (a.grantControls.length < 2 || a.grantOperator === b.grantOperator) && a.authenticationStrength === b.authenticationStrength && same(a.session ?? [], b.session ?? []);
/** Applies to every sign-in, whatever the app, the program or the place. */
export const unlimited = (p: CaPolicy) => p.includeApps.includes('All') && !p.excludeApps.length && p.clientAppTypes.includes('all') && !p.signInRiskLevels.length && !p.userRiskLevels.length && !p.transferMethods.length && !!p.limits && !p.limits.length;

/** Every Conditional Access policy in words, who it reaches and what looks wrong. null when policies could not be read. */
export function policyReview(d: Datasets, now: Date): PolicyReview | null {
  const policies = read(d, 'caPolicies'); if (!policies) return null;
  const users = read(d, 'users'), people = users?.filter((u) => u.accountEnabled && u.externalUserState !== 'PendingAcceptance') ?? null, ids = new Set(users?.map((u) => u.id)), complete = d.users.status === 'ok', { applies } = policyReach(d), gaps: string[] = [];
  const deleted = new Set((read(d, 'policyGroups') ?? []).filter((g) => g.displayName === 'Deleted group' && g.memberIds?.length === 0).map((g) => g.id));
  const reach = new Map(policies.map((p) => { const on = new Set<string>(), out: DirectoryUser[] = []; let unsure = 0; for (const u of people ?? []) { const a = applies(p, u); if (a.on) on.add(u.id); else if (a.on === null) unsure++; else if (a.out) out.push(u); } return [p.id, { on, out, unsure }] as const; }));
  const rows = policies.map((p): PolicyRow => {
    const r = reach.get(p.id)!, live = p.state === 'enabled', issues: PolicyIssue[] = [], add = (level: Severity, text: string) => issues.push({ level, text }), age = daysSince(p.changed, now), still = age === null ? '' : `, and has not changed for ${n(age, 'day')}`;
    const nothing = !p.grantControls.length && !p.authenticationStrength && p.session?.length === 0;
    if (live && people && !r.on.size && !r.unsure) add('high', 'It is on, but reaches nobody. Check the groups and roles in it. People who can activate a role are not counted here');
    if (nothing) add('medium', 'It asks for nothing, so it does not protect');
    if (p.state === 'enabledForReportingButNotEnforced') { if (age === null || age >= TRIAL) add('medium', `It only reports${still}. Turn it on when the sign-in log looks right, or delete it`); else add('low', `It only reports, and was changed ${age ? `${n(age, 'day')} ago` : 'today'}. Read the sign-in log before you turn it on`); }
    if (p.state === 'disabled') add('low', `It is off${still}, so it protects nobody. Try it in report-only mode, or delete it if it is not needed`);
    if (live && people && canStop(p) && coversAllUsers(p) && !r.out.length && !r.unsure) add('medium', 'Nobody is an exception. A mistake in it can lock everyone out, so leave out an emergency account');
    const gone = complete ? [...p.includeUsers, ...p.excludeUsers].filter((u) => !KINDS.has(u) && !ids.has(u)).length : 0, dead = [...p.includeGroups, ...p.excludeGroups].filter((g) => deleted.has(g)).length;
    if (gone + dead) add('low', `It still names ${join([...(gone ? [n(gone, 'account')] : []), ...(dead ? [n(dead, 'group')] : [])])} that no longer ${gone + dead === 1 ? 'exists' : 'exist'}`);
    // A second layer for administrators, or one that reacts to risk, is there for a reason.
    const layer = p.includeRoles.length > 0 || p.signInRiskLevels.length > 0 || p.userRiskLevels.length > 0;
    // One of two twins is enough to mention, so the later one points at the first.
    const cover = live && !layer && !nothing && r.on.size && !r.unsure ? policies.find((q, i) => { const t = reach.get(q.id)!; if (q.id === p.id || q.state !== 'enabled' || !unlimited(q) || !alike(p, q) || ![...r.on].every((u) => t.on.has(u))) return false; return !(unlimited(p) && t.on.size === r.on.size) || i < policies.indexOf(p); }) : undefined;
    if (cover) add('low', `Everyone it reaches already gets the same from "${cover.displayName}". Keep it only if you want a second layer`);
    return { id: p.id, name: p.displayName, state: POLICY_STATE[p.state], does: describe(d, p), reaches: people ? r.on.size : null, unsure: r.unsure, out: r.out.map((u) => u.displayName).sort((a, b) => a.localeCompare(b)), issues };
  });
  if (!people) gaps.push('Users could not be read, so it is not known who the policies reach.'); else if (!complete) gaps.push('Not all details about users could be read, so the numbers can be too low.');
  if (d.roleAssignments.status !== 'ok') gaps.push('Not all admin roles could be read, so policies for roles can reach more people than shown.');
  if (policies.some((p) => p.session === undefined)) gaps.push('This assessment is from before Lantern read session limits. Run a new one to see them.');
  return { rows, gaps };
}

/** The policies as a document, for an audit or a handover. */
export function policyText(tenant: string, at: string, r: PolicyReview): string {
  const count = (s: PolicyRow['state']) => r.rows.filter((x) => x.state === s).length;
  return [`Conditional Access in ${tenant}`, `Read ${at}. On: ${count('On')}. Report-only: ${count('Report-only')}. Off: ${count('Off')}.`, '', ...r.rows.flatMap((x, i) => [
    `${i + 1}. ${x.name}`, `   State: ${x.state}`, `   ${x.does}`, ...(x.reaches === null ? [] : [`   ${x.state === 'On' ? 'Reaches' : 'Would reach'} ${n(x.reaches, 'account')}${x.unsure ? `, and perhaps ${x.unsure} more` : ''}.`]),
    ...(x.out.length ? [`   ${x.state === 'On' ? 'Left out' : 'Would leave out'}: ${x.out.join(', ')}.`] : []), ...x.issues.map((y) => `   To check: ${y.text}.`), '',
  ]), ...(r.gaps.length ? ['Good to know:', ...r.gaps.map((g) => `- ${g}`), ''] : [])].join('\n');
}
