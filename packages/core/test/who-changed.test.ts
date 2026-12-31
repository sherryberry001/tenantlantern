import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { accessChanges, type CaPolicy, collectLive, type Datasets, type DirectoryChange, GraphClient, policyDiff, usedActivities } from '../src/index';

const now = new Date('2026-12-28T09:00:00Z'), then = new Date('2026-12-20T09:00:00Z'), at = '2026-12-24T09:00:00Z';
const demo = (when = now) => { const d = structuredClone(generateDatasets(PROFILES[0]!, now)); for (const x of Object.values(d)) x.collectedAt = when.toISOString(); d.directoryChanges.data = []; return d; };
const run = (edit: (a: Datasets, b: Datasets) => void) => { const b = demo(then), a = demo(); edit(a, b); return accessChanges(b, a); };
const user = demo().users.data![0]!, other = demo().users.data![1]!;
const ev = (activity: string, targets: string[], x: Partial<DirectoryChange> = {}): DirectoryChange => ({ at, activity, by: user.userPrincipalName, byId: user.id, app: false, targets, ...x });
const policy = (d: Datasets) => d.caPolicies.data!.find((p) => p.state === 'enabled')!;

describe('who made the change', () => {
  const pid = policy(demo()).id, off = (events: DirectoryChange[], more?: (a: Datasets) => void) => run((a) => { policy(a).state = 'disabled'; a.directoryChanges.data = events; more?.(a); }).changes[0]!;
  it('names the person the way the user list does', () => { expect(off([ev('Update conditional access policy', [pid])]).by).toEqual({ who: user.displayName, at, ids: [user.id], several: false }); });
  it('says nothing when the event is about something else, is another kind or is too old', () => {
    for (const e of [ev('Update conditional access policy', ['x']), ev('Delete conditional access policy', [pid]), ev('Update conditional access policy', [pid], { at: '2026-12-19T09:00:00Z' })]) expect(off([e]).by).toBeNull();
  });
  it('names everyone who can have done it, latest first, and tells apps apart', () => {
    const by = off([ev('Update conditional access policy', [pid]), ev('Update conditional access policy', [pid], { byId: other.id, at: '2026-12-25T09:00:00Z' }), ev('Update conditional access policy', [pid], { app: true, by: 'Sync', byId: null })]).by!;
    expect(by.who).toBe(`${other.displayName}, ${user.displayName}, Sync (app)`); expect(by.at).toBe('2026-12-25T09:00:00Z'); expect(by.ids).toEqual([other.id, user.id]); expect(by.several).toBe(true);
  });
  it('leaves the answer out when the log was not read, also in old assessments', () => {
    for (const status of ['forbidden', 'error', 'unlicensed', 'not_collected'] as const) { const r = run((a) => { policy(a).state = 'disabled'; Object.assign(a.directoryChanges, { status, data: null }); }); expect(r.changes[0]).not.toHaveProperty('by'); expect(r.log.read).toBe(false); expect(r.gaps).toEqual([]); }
    const r = run((a) => { policy(a).state = 'disabled'; delete (a as Partial<Datasets>).directoryChanges; }); expect(r.log).toEqual({ read: false, note: null });
  });
  it('says when the log does not cover the whole time', () => {
    expect(run((a) => { a.directoryChanges.status = 'partial'; }).log.note).toContain('the oldest are missing');
    expect(run((_, b) => { b.organisation.collectedAt = '2026-11-20T09:00:00Z'; }).log.note).toContain('29 days');
    expect(run(() => {}).log).toEqual({ read: true, note: null });
  });
  it('needs both the person and the role or team to match', () => {
    const u = demo().users.data![30]!, role = 'fe930be7-5e62-47db-91af-98c3a49a38b1', give = (targets: string[], activity = 'Add member to role') => run((a) => { a.roleAssignments.data!.push({ id: 'n', principalId: u.id, principalName: u.displayName, principalType: 'user', roleId: role, roleName: 'User Administrator', scope: '/' }); a.directoryChanges.data = [ev(activity, targets)]; }).changes[0]!.by;
    expect(give([u.id, role])?.who).toBe(user.displayName); expect(give([u.id, 'another-role'])).toBeNull(); expect(give([role])).toBeNull();
  });
  it('prefers the person over the PIM service', () => {
    const u = demo().users.data![30]!, by = run((a) => { a.roleAssignments.data!.push({ id: 'n', principalId: u.id, principalName: u.displayName, principalType: 'user', roleId: 'r', roleName: 'X', scope: '/' }); a.directoryChanges.data = [ev('Add member to role', [u.id, 'r'], { app: true, by: 'MS-PIM' }), ev('Add member to role in PIM completed (permanent)', [u.id, 'r'])]; }).changes[0]!.by;
    expect(by?.who).toBe(user.displayName);
  });
  it('keeps only events that can explain a change', () => {
    expect(usedActivities('Update user', ['ExtensionAttribute15'])).toEqual([]); expect(usedActivities('Update user', ['AccountEnabled'])).toEqual(['Update user: AccountEnabled']);
    expect(usedActivities('Update group', ['IsPublic', 'Mail'])).toEqual(['Update group: IsPublic']); expect(usedActivities('Update application – Certificates and secrets management ', ['KeyDescription'])).toHaveLength(1); expect(usedActivities('User reviewed security info', [])).toEqual([]);
  });
  it('gives names in the demo', () => { const r = accessChanges(generateDatasets(PROFILES[0]!, new Date(now.getTime() - 30 * 86_400_000), 5), generateDatasets(PROFILES[0]!, now)); for (const w of ['Role given', 'Policy settings changed', 'Tenant setting changed', 'Member joined']) expect(r.changes.find((c) => c.what === w)?.by, w).toBeTruthy(); });
});

describe('tenant settings', () => {
  const change = (edit: (a: Datasets) => void) => run(edit).changes.map((c) => [c.priority, c.who, c.detail]);
  it('says what a setting was and what it is, and looks first at what opened up', () => {
    const set = (v: string, w: string) => run((a, b) => { b.authorizationPolicy.data!.allowInvitesFrom = v; a.authorizationPolicy.data!.allowInvitesFrom = w; }).changes.map((c) => [c.priority, c.detail]);
    expect(set('none', 'everyone')).toEqual([['high', 'Was: Nobody. Now: Everyone, also guests.']]); expect(set('everyone', 'none')[0]![0]).toBe('low');
    expect(run((a, b) => { b.authorizationPolicy.data!.permissionGrantPolicies = []; a.authorizationPolicy.data!.permissionGrantPolicies = ['ManagePermissionGrantsForSelf.own-policy']; }).changes[0]!.priority).toBe('medium');
  });
  it('covers security defaults and SharePoint, whose changes are not in the log', () => {
    expect(run((a, b) => { b.securityDefaults.data!.isEnabled = true; a.securityDefaults.data!.isEnabled = false; }).changes.map((c) => [c.priority, c.who])).toEqual([['high', 'Security defaults']]);
    const r = run((a, b) => { b.sharepointSettings.data!.sharingCapability = 'disabled'; a.sharepointSettings.data!.sharingCapability = 'externalUserAndGuestSharing'; }); expect(r.changes).toMatchObject([{ priority: 'high', who: 'Sharing outside the organisation', by: null }]);
  });
  it('ignores the order and case of values, and data that was not read', () => {
    expect(change((a) => { a.authorizationPolicy.data!.guestUserRoleId = a.authorizationPolicy.data!.guestUserRoleId.toUpperCase(); })).toEqual([]);
    for (const k of ['authorizationPolicy', 'securityDefaults', 'sharepointSettings'] as const) { const r = run((a) => { Object.assign(a[k], { status: 'forbidden', data: null }); }); expect(r.changes, k).toEqual([]); expect(r.gaps, k).toHaveLength(1); }
  });
});

describe('what is different in a policy', () => {
  const d = demo(), p = policy(d), diff = (x: Partial<CaPolicy>, y: Partial<CaPolicy> = {}) => policyDiff(d, { ...p, ...y }, d, { ...p, ...x });
  it('is nothing for the same policy, another order or fields one side lacks', () => {
    expect(diff({})).toBeNull(); expect(diff({ includeApps: ['a', 'b'] }, { includeApps: ['b', 'a'] })).toBeNull();
    expect(diff({}, { limits: undefined, session: undefined, guests: undefined, excludeRoles: undefined })).toBeNull(); expect(diff({ limits: ['some places'], session: ['x'] }, { limits: undefined, session: undefined })).toBeNull();
    expect(diff({ grantControls: [], session: ['x'] }, { grantControls: [], session: undefined })).toBeNull();
  });
  it('says what it asks for, whom and where', () => {
    expect(diff({ grantControls: ['mfa', 'compliantDevice'], grantOperator: 'OR' })).toEqual({ text: 'Was: Asks for MFA. Now: Asks for MFA or a compliant device.', weaker: true });
    expect(diff({ excludeApps: ['Office365'] })).toEqual({ text: 'New exception for Office 365.', weaker: true }); expect(diff({}, { excludeApps: ['Office365'] })).toEqual({ text: 'No exception any more for Office 365.', weaker: false });
    expect(diff({ includeUsers: [user.id] })).toEqual({ text: `Now also for ${user.displayName}. No longer for everyone.`, weaker: true }); expect(diff({}, { includeUsers: [user.id] })?.weaker).toBe(false);
    expect(diff({ includeApps: ['Office365'] })?.weaker).toBe(true); expect(diff({ signInRiskLevels: ['high'] })).toEqual({ text: 'Was used always. Now only when the sign-in risk is high.', weaker: true });
    expect(diff({ includeGroups: ['gone'] })?.text).toContain('1 group without a known name');
  });
  it('puts a weaker policy first only when it is on', () => {
    const of = (state: CaPolicy['state']) => run((a, b) => { for (const x of [a, b]) x.caPolicies.data!.find((q) => q.id === p.id)!.state = state; a.caPolicies.data!.find((q) => q.id === p.id)!.excludeApps = ['Office365']; }).changes[0]!;
    expect(of('enabled')).toMatchObject({ priority: 'high', what: 'Policy settings changed' }); expect(of('disabled').priority).toBe('medium');
  });
  it('tells when someone saved a policy and Lantern sees no difference', () => {
    const r = (edit: (a: CaPolicy) => void) => run((a, b) => { policy(b).changed = '2026-01-01T00:00:00Z'; const q = policy(a); q.changed = at; edit(q); }).changes;
    expect(r(() => {}).map((c) => c.detail).join()).toContain('Someone saved it'); expect(r((q) => { q.displayName = 'New name'; })).toEqual([]); expect(r((q) => { q.state = 'disabled'; })).toHaveLength(1);
  });
});

describe('reading the audit log', () => {
  const read = async (items: object[], next = false) => { const urls: string[] = []; const g = new GraphClient({ getToken: async () => 't', sleep: async () => {}, fetch: (async (u: unknown) => { urls.push(String(u)); return new Response(JSON.stringify(String(u).includes('directoryAudits') ? { value: items, ...(next ? { '@odata.nextLink': 'https://graph.microsoft.com/v1.0/auditLogs/directoryAudits?p=2' } : {}) } : { value: [] })); }) as unknown as typeof fetch }); return { d: (await collectLive(g, ['core'])).directoryChanges, urls }; };
  const raw = { activityDateTime: at, activityDisplayName: 'Add member to group', result: 'success', initiatedBy: { user: { id: 'u1', displayName: null, userPrincipalName: 'ann@a.example' }, app: null }, targetResources: [{ id: 'u2', type: 'User', modifiedProperties: [{ displayName: 'Group.ObjectID', oldValue: null, newValue: '"c0ffee00-0000-4000-a000-000000000001"' }, { displayName: 'Group.DisplayName', newValue: '"Secret project"' }] }] };
  it('keeps who, when and which objects, and never the values', async () => {
    const { d } = await read([raw]); expect(d.data).toEqual([{ at, activity: 'Add member to group', by: 'ann@a.example', byId: 'u1', app: false, targets: ['u2', 'c0ffee00-0000-4000-a000-000000000001'] }]); expect(JSON.stringify(d)).not.toContain('Secret');
  });
  it('leaves out what failed, and prefers the person when an app is named too', async () => {
    const { d } = await read([{ ...raw, result: 'failure' }, { ...raw, initiatedBy: { user: null, app: { displayName: 'Sync', servicePrincipalId: 's1' } } }, { ...raw, initiatedBy: { user: raw.initiatedBy.user, app: { displayName: null } } }]);
    expect(d.data!.map((e) => [e.by, e.app])).toEqual([['Sync', true], ['ann@a.example', false]]);
  });
  it('says when it stopped at the limit', async () => { const { d } = await read(Array.from({ length: 999 }, () => raw), true); expect(d.status).toBe('partial'); expect(d.detail).toContain('10 000'); });
});
