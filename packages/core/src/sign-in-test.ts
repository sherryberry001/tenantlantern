import { policyAsks, policyOnly } from './policy-review';
import { policyReach, strong } from './sign-in-protection';
import type { CaPolicy, DatasetKey, DatasetMap, Datasets } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
const PORTALS = 'MicrosoftAdminPortals', PHISH_PROOF = /fido2|passkey|windowsHello|x509/i;
interface Way { title: string; /** null is any app without a policy of its own. */ app: string | null; client: string; flow?: string }
const WAYS: Way[] = [
  { title: 'In a browser, to most apps', app: null, client: 'browser' }, { title: 'Outlook, Teams and other Office apps', app: 'Office365', client: 'mobileAppsAndDesktopClients' },
  { title: 'The admin portals', app: PORTALS, client: 'browser' }, { title: 'An old mail program', app: 'Office365', client: 'other' }, { title: 'With a code typed on another device', app: null, client: 'mobileAppsAndDesktopClients', flow: 'deviceCodeFlow' },
];

/** Why MFA does not help much against device codes. */
const TRICK = '. A person can still be tricked into doing this for someone else, so block it if you do not use it';

export type SignInResult = 'Blocked' | 'Asks for more' | 'Password is enough' | 'Not known';
export interface SignInWay { title: string; result: SignInResult; detail: string; /** The policies behind it. */ by: string[] }
export type PolicyFit = 'Applies' | 'Applies sometimes' | 'Exception' | 'Only reports' | 'Not known' | 'Not for this account';
export interface PolicyMatch { id: string; name: string; fit: PolicyFit; why: string }
export interface SignInTest { ways: SignInWay[]; policies: PolicyMatch[]; /** What can stop the person, or let someone else in. */ watch: string[]; /** Why the account cannot sign in at all. */ closed: string | null; guest: boolean; gaps: string[] }

const word = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0] ?? '');
/** Conditions that Lantern cannot know at sign-in, such as the place or the risk. */
const depends = (p: CaPolicy) => p.signInRiskLevels.length > 0 || p.userRiskLevels.length > 0 || !!p.limits?.length || (!p.limits && p.narrowed && !p.excludeApps.length);
const meets = (p: CaPolicy, w: Way) => (p.includeApps.includes('All') || (w.app !== null && p.includeApps.includes(w.app))) && !(w.app !== null && p.excludeApps.includes(w.app)) &&
  (!p.clientAppTypes.length || p.clientAppTypes.includes('all') || p.clientAppTypes.includes(w.client)) && (!p.transferMethods.length || (!!w.flow && p.transferMethods.includes(w.flow)));

/** All demands together. One that another policy already covers is left out. */
function demands(ps: CaPolicy[]): string {
  const parts = ps.filter((p) => p.grantControls.length || p.authenticationStrength).map((p) => ({ p, either: p.grantOperator === 'OR' && p.grantControls.length + (p.authenticationStrength && !p.grantControls.includes('mfa') ? 1 : 0) > 1 }));
  const kind = parts.some((x) => !x.either && x.p.authenticationStrength), fixed = new Set(parts.filter((x) => !x.either).flatMap((x) => [...x.p.grantControls, ...(x.p.authenticationStrength ? ['mfa'] : [])]));
  return list([...new Set(parts.filter((x) => (x.either ? !x.p.grantControls.some((g) => fixed.has(g)) : !(kind && !x.p.authenticationStrength && x.p.grantControls.length === 1 && x.p.grantControls[0] === 'mfa'))).map((x) => policyAsks(x.p)!))]);
}

/** What the collected policies do when this person signs in, in the most common ways. null when the account or the policies are not known. */
export function signInTest(d: Datasets, id: string): SignInTest | null {
  const u = read(d, 'users')?.find((x) => x.id === id), all = read(d, 'caPolicies'), defaults = read(d, 'securityDefaults'); if (!u || (!all && !defaults?.isEnabled)) return null;
  const m = read(d, 'mfaRegistration')?.find((x) => x.id === id), gaps: string[] = [], watch: string[] = [], guest = u.userType === 'Guest';
  const closed = !u.accountEnabled ? 'The account is turned off, so nobody can sign in with it. This is what would happen if it was turned on.' : u.externalUserState === 'PendingAcceptance' ? 'The guest has not accepted the invitation yet. This is what happens after that.' : null;
  if (defaults?.isEnabled) {
    const by = ['Security defaults'], when: SignInWay = { title: '', result: 'Asks for more', detail: 'MFA, when Microsoft finds it needed. Administrators are always asked', by };
    if (m && !m.isMfaRegistered) watch.push('Has not registered MFA. Whoever has the password can be the first to do it');
    return { ways: WAYS.map((w) => (w.client === 'other' ? { ...when, title: w.title, result: 'Blocked', detail: 'Security defaults stop programs that cannot do MFA' } : { ...when, title: w.title, detail: `${when.detail}${w.flow ? TRICK : ''}` })), policies: [], watch, closed, guest, gaps };
  }
  const { applies } = policyReach(d), live = all!.filter((p) => p.state === 'enabled').map((p) => ({ p, ...applies(p, u) }));
  const ways = WAYS.map((w): SignInWay => {
    const hit = live.filter((x) => x.on !== false && !depends(x.p) && meets(x.p, w)), on = hit.filter((x) => x.on).map((x) => x.p), dark = hit.filter((x) => x.on === null).map((x) => x.p), names = (ps: CaPolicy[]) => ps.map((p) => p.displayName);
    const block = on.filter((p) => p.grantControls.includes('block')); if (block.length) return { title: w.title, result: 'Blocked', detail: 'Nobody gets in this way with the account', by: names(block) };
    const hard = on.filter(strong), asks = demands(on), more = dark.length ? `. It could not be read whether ${list(names(dark).map((x) => `"${x}"`))} applies too` : '';
    if (hard.length && w.client === 'other') return { title: w.title, result: 'Blocked', detail: `It cannot do what the policies ask for: ${asks}`, by: names(hard) };
    if (hard.length) return { title: w.title, result: 'Asks for more', detail: `${asks.charAt(0).toUpperCase()}${asks.slice(1)}${w.flow ? TRICK : ''}${more}`, by: names(on.filter((p) => policyAsks(p))) };
    if (w.app === PORTALS) return { title: w.title, result: 'Asks for more', detail: 'MFA. Microsoft asks for it here, also without a policy of yours', by: [] };
    if (dark.length) return { title: w.title, result: 'Not known', detail: `It could not be read whether ${list(names(dark).map((x) => `"${x}"`))} applies`, by: names(dark) };
    return { title: w.title, result: 'Password is enough', detail: asks ? `After ${asks}` : w.client === 'other' ? 'No policy stops it. Exchange Online itself refuses most old programs' : 'No policy that is on always asks for more', by: names(on.filter((p) => policyAsks(p))) };
  });
  const policies = all!.filter((p) => p.state !== 'disabled').map((p): PolicyMatch => {
    const a = applies(p, u), asks = p.grantControls.includes('block') ? 'Blocks sign-in' : policyAsks(p) ? `Asks for ${policyAsks(p)}` : p.session?.length ? `Session: ${list(p.session)}` : 'Asks for nothing';
    const apps = p.includeApps.includes('All') ? (p.excludeApps.length ? ['not in every app'] : []) : ['only in some apps'], only = policyOnly(p), limits = [...apps, ...(only ? [`only ${only}`] : [])];
    const row = (fit: PolicyFit, why: string): PolicyMatch => ({ id: p.id, name: p.displayName, fit, why });
    if (a.out) return row('Exception', `Left out ${a.out}. The policy ${word(asks)}${p.state === 'enabled' ? '' : ', but only reports'}`);
    if (a.on === false) return row('Not for this account', 'It is meant for other people');
    if (a.on === null) return row('Not known', 'The groups or roles in it could not be read');
    const text = limits.length ? `${asks}, ${limits.join(', ')}` : asks;
    return p.state !== 'enabled' ? row('Only reports', `${text}. Nothing is enforced`) : row(limits.length ? 'Applies sometimes' : 'Applies', text);
  });
  const order: PolicyFit[] = ['Exception', 'Applies', 'Applies sometimes', 'Not known', 'Only reports', 'Not for this account']; policies.sort((a, b) => order.indexOf(a.fit) - order.indexOf(b.fit) || a.name.localeCompare(b.name));

  const mine = live.filter((x) => x.on && !depends(x.p)).map((x) => x.p), wantsMfa = mine.some((p) => p.grantControls.includes('mfa') || p.authenticationStrength);
  if (wantsMfa && m && !m.isMfaRegistered) watch.push('Has not registered MFA. Whoever has the password can be the first to do it');
  else if (m && mine.some((p) => p.authenticationStrength && /phishing/i.test(p.authenticationStrength)) && !m.methods.some((x) => PHISH_PROOF.test(x))) watch.push('A policy asks for a phishing-resistant method, and Lantern found none on the account. The person can be locked out');
  if (wantsMfa && !m) gaps.push('It is not known whether the person has registered MFA.');
  if (d.roleAssignments.status !== 'ok') gaps.push('Not all admin roles could be read, so a policy for a role can be missing.');
  if (!all) gaps.push('Policies could not be read.');
  return { ways, policies, watch, closed, guest, gaps };
}
