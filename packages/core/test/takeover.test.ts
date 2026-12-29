import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessObjects, type Datasets, protectFirst, takeover } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z'), demo = () => structuredClone(generateDatasets(PROFILES[0]!, now));
const GA = '62e90394-69f5-4237-9190-012177145e10', APP = '9b895d92-2cd3-44c7-9d02-a6ac2d5ea5c3', HELP = '729827e3-9c14-49f7-bb1b-9608f156bbb8';
/** A tenant where one ordinary, well protected member is the only one with a role. */
function one(roleId?: string, scope = '/') {
  const d = demo(), u = d.users.data!.find((x, i) => i > 20 && x.userType === 'Member' && x.accountEnabled)!, m = d.mfaRegistration.data!.find((x) => x.id === u.id)!;
  d.riskyUsers.data = []; d.roleAssignments.data = roleId ? [{ id: 'r', principalId: u.id, principalName: u.displayName, principalType: 'user', roleId, roleName: 'Role', scope }] : [];
  for (const s of d.servicePrincipals.data!) s.applicationPermissions = ['User.Read.All'];
  Object.assign(m, { isMfaRegistered: true, isMfaCapable: true, isPasswordlessCapable: true, methods: ['fido2SecurityKey'] }); u.lastSignIn = now.toISOString(); u.onPremisesSyncEnabled = false;
  return { d, u, m, ask: (x: Datasets = d) => takeover(x, `user:${u.id}`, now, 90)!, first: () => protectFirst(d, now, 90) };
}

describe('if an account is taken over', () => {
  it('separates full control, far reach and own access', () => {
    expect(one().ask().reach).toBe('own'); expect(one(HELP).ask().reach).toBe('wide'); expect(one(GA).ask().reach).toBe('tenant');
    expect(one(GA, '/administrativeUnits/1').ask().reach).toBe('own'); expect(one('custom-role').ask().can[0]!.detail).toContain('Microsoft role reference');
  });
  it('follows an application administrator through an application that can take over the tenant', () => {
    const x = one(APP); expect(x.ask().reach).toBe('wide'); expect(x.ask().can.some((c) => c.title.startsWith('Act as '))).toBe(true);
    const s = x.d.servicePrincipals.data![0]!; s.applicationPermissions.push('RoleManagement.ReadWrite.Directory'); expect(x.ask().reach).toBe('tenant'); expect(x.ask().can.find((c) => c.title === `Act as ${s.displayName}`)?.strong).toBe(true);
    s.accountEnabled = false; expect(x.ask().reach).toBe('wide');
    s.accountEnabled = true; s.applicationPermissions = []; x.d.roleAssignments.data!.push({ id: 's', principalId: s.id, principalName: s.displayName, principalType: 'servicePrincipal', roleId: GA, roleName: 'Global Administrator', scope: '/' }); expect(x.ask().reach).toBe('tenant');
  });
  it('names each weakness, and none for a well protected account', () => {
    const says = (edit: (x: ReturnType<typeof one>) => void) => { const x = one(GA); edit(x); return x.ask().weak.map((w) => w.text).join('|'); };
    for (const p of one(GA).d.caPolicies.data!) expect(p.excludeUsers).not.toContain(one(GA).u.id);
    expect(says(() => {})).toBe(''); expect(says((x) => { x.m.isMfaRegistered = false; })).toContain('not registered MFA');
    expect(says((x) => { x.m.methods = ['mobilePhone']; })).toContain('Has only a phone number'); expect(says((x) => { x.m.isPasswordlessCapable = false; })).toContain('no passwordless');
    expect(says((x) => { x.u.lastSignIn = '2026-01-01T00:00:00Z'; })).toContain('Not used for'); expect(says((x) => { x.u.lastSignIn = undefined; })).toBe('');
    expect(says((x) => { x.d.riskyUsers.data = [{ id: x.u.id, userPrincipalName: '', riskLevel: 'high', riskState: 'atRisk', riskLastUpdated: '' }]; })).toContain('level high');
    expect(says((x) => { x.d.riskyUsers.data = [{ id: x.u.id, userPrincipalName: '', riskLevel: 'high', riskState: 'remediated', riskLastUpdated: '' }]; })).toBe('');
    expect(says((x) => { const p = x.d.caPolicies.data!.find((q) => q.state === 'enabled')!; p.excludeUsers = [x.u.id]; })).toMatch(/exception in 1 sign-in policy: /);
  });
  it('says what is unknown instead of calling it safe', () => {
    for (const k of ['mfaRegistration', 'riskyUsers', 'caPolicies', 'roleAssignments', 'groups'] as const) { const x = one(GA), before = x.ask().gaps.length; Object.assign(x.d[k], { status: 'forbidden', data: null }); expect(x.ask().gaps.length, k).toBeGreaterThan(before); }
    const x = one(GA); Object.assign(x.d.roleAssignments, { status: 'error', data: null }); expect(x.ask().summary).toContain('could not be read'); expect(x.first()).toBeNull();
    const y = one(GA); Object.assign(y.d.mfaRegistration, { status: 'unlicensed', data: null }); expect(y.first()).toBeNull();
  });
  it('gives the right first step, and looks for ways back in after full control', () => {
    const x = one(GA); expect(x.ask().steps[0]!.title).toBe('Turn off the account'); expect(x.ask().steps.map((s) => s.title)).toContain('Look for ways back in'); expect(one(HELP).ask().steps.map((s) => s.title)).not.toContain('Look for ways back in');
    x.u.onPremisesSyncEnabled = true; expect(x.ask().steps[0]!.title).toContain('local Active Directory'); x.u.accountEnabled = false; expect(x.ask().summary).toContain('turned off');
  });
  it('lists accounts to protect first, the widest reach on top', () => {
    const x = one(GA); expect(x.first()).toEqual([]); x.m.isPasswordlessCapable = false; expect(x.first()).toEqual([]); x.m.isMfaRegistered = false; expect(x.first()).toHaveLength(1); x.u.accountEnabled = false; expect(x.first()).toEqual([]);
    const rank = { tenant: 0, wide: 1, own: 2 }, all = protectFirst(demo(), now, 90)!; expect(all.length).toBeGreaterThan(1); expect(all.map((p) => rank[p.reach])).toEqual(all.map((p) => rank[p.reach]).sort());
  });
  it('answers for every person in every demo tenant, and for nothing else', () => {
    for (const p of PROFILES) { const d = generateDatasets(p, now); for (const o of accessObjects(d)) { const t = takeover(d, o.id, now, 90); if (o.type === 'user' || o.type === 'guest') { expect(t!.steps.length).toBeGreaterThan(3); expect(new Set(t!.can.map((c) => c.title)).size).toBe(t!.can.length); } else expect(t).toBeNull(); } }
  }, 30_000);
});
