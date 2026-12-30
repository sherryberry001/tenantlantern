import { daysSince, GLOBAL_ADMIN, n } from './controls/helpers';
import { policyReach } from './sign-in-protection';
import type { CaPolicy, DatasetKey, DatasetMap, Datasets, DirectoryUser } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
/** How often Microsoft says that an emergency account should be tried. */
export const TEST_EVERY = 90;
const RECENT = 14, GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAMED = /break.?glass|emergency|backup.?admin|n(ö|o)d(konto|admin)|notfall/i;
const PASSKEY = /fido2|passkey|x509/i;
/** Where an administrator has to get in to repair a tenant. The last one is Azure management. */
const DOORS = ['All', 'MicrosoftAdminPortals', '797f4846-ba00-4fd7-ba43-dac1f8f63013'];
const some = (xs: string[]) => { const q = xs.slice(0, 2).map((x) => `"${x}"`); return xs.length > 2 ? `${q.join(', ')} and ${xs.length - 2} more` : q.join(' and '); };

export type EmergencyState = 'Ready' | 'Nearly ready' | 'Not ready';
export interface EmergencyAccount { id: string; name: string; email: string; state: EmergencyState; /** Why it is listed. */ why: string; /** What can lock this account out too. */ must: string[]; should: string[]; last: string | null | undefined }
export interface EmergencyAccess {
  accounts: EmergencyAccount[]; ready: number; /** Global Administrators that are not listed. */ others: number;
  /** Someone has said which accounts these are, so nothing is guessed. */ marked: boolean;
  /** Finds sign-ins with the accounts, for an alert in Azure Monitor. */ query: string | null; gaps: string[];
}

/** True when the policy can stop an administrator in a browser. Policies for old programs or device codes cannot. */
export const canStop = (p: CaPolicy) => p.state === 'enabled' && (p.grantControls.length > 0 || !!p.authenticationStrength) && !p.transferMethods.length &&
  (!p.clientAppTypes.length || p.clientAppTypes.includes('all') || p.clientAppTypes.includes('browser')) && p.includeApps.some((a) => DOORS.includes(a));

/** Which accounts get you back in when everyone else is locked out. null when it cannot be worked out. */
export function emergencyAccess(d: Datasets, now: Date): EmergencyAccess | null {
  const users = read(d, 'users'), roles = read(d, 'roleAssignments'), policies = read(d, 'caPolicies'); if (!users || !roles || !policies) return null;
  const held = new Set(roles.filter((r) => r.roleId === GLOBAL_ADMIN && r.scope === '/').map((r) => r.principalId)), { applies } = policyReach(d), stops = policies.filter(canStop), mfa = read(d, 'mfaRegistration'), gaps: string[] = [];
  const admins = users.filter((u) => u.accountEnabled && u.userType !== 'Guest' && held.has(u.id));
  const told = users.filter((u) => u.kind === 'emergency'), marked = told.length > 0;
  const accounts = (marked ? told : admins.filter((u) => !u.kind)).flatMap((u: DirectoryUser): EmergencyAccount[] => {
    const hits = stops.map((p) => ({ p, ...applies(p, u) })), on = hits.filter((h) => h.on), dark = hits.filter((h) => h.on === null), idle = daysSince(u.lastSignIn, now), quiet = u.lastSignIn !== undefined && (idle === null || idle >= TEST_EVERY);
    const free = hits.find((h) => h.out), why = marked ? 'Marked as an emergency account' : NAMED.test(`${u.displayName} ${u.userPrincipalName}`) ? 'Listed because of its name' : free ? `Listed as an exception from "${free.p.displayName}"` : quiet ? 'Listed because nobody uses it' : null;
    if (!why) return [];
    const must: string[] = [], should: string[] = [], m = mfa?.find((x) => x.id === u.id), domain = u.userPrincipalName.split('@').at(-1) ?? '';
    if (!u.accountEnabled) must.push('Turn the account on. Nobody can sign in with it now');
    if (u.userType === 'Guest') must.push('Use an account of your own. This one is a guest, and stops working with the other organisation');
    if (!held.has(u.id)) must.push(d.roleAssignments.status === 'ok' ? 'Give it the role Global Administrator for good. Lantern found no such active role, so it cannot repair everything' : 'Check that it has the role Global Administrator. Not all roles could be read');
    if (on.length) must.push(`Make it an exception from ${some(on.map((h) => h.p.displayName))}. A mistake there locks this account out too`);
    if (dark.length) must.push(`Check whether ${some(dark.map((h) => h.p.displayName))} ${dark.length === 1 ? 'covers' : 'cover'} it. That could not be read`);
    if (u.onPremisesSyncEnabled) must.push('Use an account that only exists in the cloud. This one comes from your local Active Directory, and stops working with it');
    if (!m) should.push('Check that it has a passkey. Its sign-in methods could not be read');
    else if (!m.isMfaRegistered) must.push('Register a passkey. Microsoft asks for MFA in the admin portals, also for this account');
    else if (!m.methods.some((x) => PASSKEY.test(x))) should.push('Register a passkey, such as a security key in a safe. Lantern found none. If it uses a certificate, that is fine too');
    if (!/\.onmicrosoft\.(com|us)$|\.partner\.onmschina\.cn$/i.test(domain)) should.push(`Use an address at onmicrosoft.com. This one needs ${domain} to work`);
    if (u.lastSignIn === undefined) should.push(`Check that it was tested in the last ${TEST_EVERY} days. Sign-ins could not be read`);
    else if (quiet) should.push(idle === null ? 'Try it. No sign-in is recorded' : `Try it. The last sign-in was ${n(idle, 'day')} ago, and Microsoft says at least every ${TEST_EVERY}`);
    else if (idle !== null && idle < RECENT) should.push(`Check that the sign-in ${idle < 1 ? 'today' : `${n(idle, 'day')} ago`} was a test. An emergency account is not for daily work`);
    return [{ id: u.id, name: u.displayName, email: u.userPrincipalName, state: must.length ? 'Not ready' : should.length ? 'Nearly ready' : 'Ready', why, must, should, last: u.lastSignIn }];
  });
  if (d.roleAssignments.status === 'partial') gaps.push('Not all admin roles could be read, so an account can be missing here.');
  const order: EmergencyState[] = ['Ready', 'Nearly ready', 'Not ready'], ids = accounts.map((a) => a.id).filter((id) => GUID.test(id));
  accounts.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.must.length + a.should.length - b.must.length - b.should.length || a.name.localeCompare(b.name));
  return {
    accounts, ready: accounts.filter((a) => a.state !== 'Not ready').length, others: admins.filter((u) => !accounts.some((a) => a.id === u.id)).length, marked, gaps,
    query: ids.length ? `// Every sign-in with an emergency account, also the ones that fail.\n// Use it in an Azure Monitor alert rule that fires when there is more than 0 results.\n// Remove the accounts that are not for emergencies.\nSigninLogs\n| where UserId in (${ids.map((id) => `"${id}"`).join(', ')})\n| project TimeGenerated, UserPrincipalName, IPAddress, Location, AppDisplayName, ResultType, ResultDescription\n` : null,
  };
}
