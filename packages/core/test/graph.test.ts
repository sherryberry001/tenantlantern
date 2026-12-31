import { describe, expect, it, vi } from 'vitest';
import { collectLive, GraphClient, GraphError, parseCsv, runAssessment } from '../src/index';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers });
const setup = (handler: (url: string, init: RequestInit) => Response | Promise<Response>) => {
  const calls: { url: string; init: RequestInit }[] = [], sleeps: number[] = [];
  const f = vi.fn(async (u: unknown, init: RequestInit = {}) => { calls.push({ url: String(u), init }); return handler(String(u), init); });
  return { calls, sleeps, client: new GraphClient({ getToken: async () => 'secret-token', fetch: f as unknown as typeof fetch, sleep: async (ms) => { sleeps.push(ms); } }) };
};

describe('GraphClient', () => {
  it('follows paging', async () => {
    const t = setup((u) => json(u.includes('page=2') ? { value: [3] } : { value: [1, 2], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/users?page=2' }));
    expect(await t.client.list('/users')).toEqual({ items: [1, 2, 3], complete: true });
  });
  it('reports when a limit cut the list', async () => {
    const t = setup(() => json({ value: [1, 2], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/users?page=2' }));
    expect((await t.client.list('/users', { max: 2 })).complete).toBe(false);
  });
  it('waits for Retry-After when throttled', async () => {
    let n = 0; const t = setup(() => (n++ < 2 ? json({}, 429, { 'retry-after': '7' }) : json({ ok: true })));
    await t.client.get('/x'); expect(t.sleeps).toEqual([7000, 7000]);
  });
  it('gives up after the last retry', async () => {
    const t = setup(() => json({ error: { code: 'TooManyRequests', message: 'slow down' } }, 429));
    await expect(t.client.get('/x')).rejects.toMatchObject({ status: 429 }); expect(t.calls).toHaveLength(5);
  });
  it('does not retry a refusal', async () => {
    const t = setup(() => json({ error: { code: 'Authorization_RequestDenied', message: 'no' } }, 403));
    await expect(t.client.get('/x')).rejects.toBeInstanceOf(GraphError); expect(t.calls).toHaveLength(1);
  });
  it('turns a timeout into an error', async () => {
    const t = setup(() => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); });
    await expect(t.client.get('/x')).rejects.toMatchObject({ code: 'NetworkError', message: 'The request timed out.' });
  });
  it('never sends the token to another host', async () => {
    const t = setup(() => json({ value: [], '@odata.nextLink': 'https://evil.example/steal' }));
    await expect(t.client.list('/users')).rejects.toMatchObject({ code: 'UntrustedHost' }); expect(t.calls).toHaveLength(1);
  });
  it('downloads reports without the token', async () => {
    const t = setup((u) => (u.includes('graph.microsoft.com') ? new Response(null, { status: 302, headers: { location: 'https://reports.example/file' } }) : new Response('a,b\n1,2')));
    expect(await t.client.report('/r')).toContain('1,2');
    expect(JSON.stringify(t.calls[1]!.init)).not.toContain('secret-token');
  });
  it('only ever sends GET', async () => {
    const t = setup(() => json({ value: [] })); await collectLive(t.client, ['core', 'risk', 'content']);
    expect(t.calls.every((c) => c.init.method === 'GET')).toBe(true);
  });
});

describe('collectLive', () => {
  it('separates missing permission, missing licence, failure and switched off', async () => {
    const t = setup((u) => {
      if (u.includes('/conditionalAccess/')) return json({ error: { code: 'AccessDenied', message: 'x' } }, 403);
      if (u.includes('userRegistrationDetails')) return json({ error: { code: 'Authentication_RequestFromNonPremiumTenantOrB2CTenant', message: 'x' } }, 403);
      if (u.includes('/subscribedSkus')) return json({ error: { code: 'BadRequest', message: 'x' } }, 400);
      return json({ value: [] });
    });
    const d = await collectLive(t.client, ['core']);
    expect([d.caPolicies.status, d.mfaRegistration.status, d.skus.status, d.riskyUsers.status, d.siteSharing.status]).toEqual(['forbidden', 'unlicensed', 'error', 'not_collected', 'not_collected']);
    const s = new Map(runAssessment(d, new Date()).map((r) => [r.controlId, r.status]));
    expect([s.get('CA-002'), s.get('ID-005'), s.get('LI-001'), s.get('ID-004')]).toEqual(['UNKNOWN', 'NOT_APPLICABLE', 'ERROR', 'UNKNOWN']);
  });
  it('a tenant that refuses everything passes nothing', async () => {
    const t = setup(() => json({ error: { code: 'Denied', message: 'x' } }, 403));
    expect(runAssessment(await collectLive(t.client, ['core', 'risk', 'content']), new Date()).filter((r) => r.status === 'PASS')).toHaveLength(0);
  });
  it('falls back without sign-in activity and says so', async () => {
    const t = setup((u) => (!u.includes('/users?') ? json({ value: [] }) : u.includes('signInActivity') ? json({ error: { code: 'Authentication_RequestFromNonPremiumTenantOrB2CTenant', message: 'x' } }, 403) : json({ value: [{ id: '1', displayName: 'A', userPrincipalName: 'a@b.example', userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z' }] })));
    const d = await collectLive(t.client, ['core']);
    expect(d.users.status).toBe('partial'); expect(d.users.data![0]!.lastSignIn).toBeUndefined();
  });
  it('expands roles given through a group', async () => {
    const t = setup((u) => {
      if (u.includes('/roleAssignments')) return json({ value: [{ id: 'a1', principalId: 'g1', roleDefinitionId: 'r1', principal: { '@odata.type': '#microsoft.graph.group', displayName: 'Admins' } }] });
      if (u.includes('transitiveMembers')) return json({ value: [{ id: 'u1', displayName: 'Ann' }] });
      return json({ value: [] });
    });
    expect((await collectLive(t.client, ['core'])).roleAssignments.data!.map((r) => r.principalType)).toEqual(['group', 'user']);
  });
  it('reads who can change the groups that a policy uses', async () => {
    const read = async (owners: Response, more = {}) => { const t = setup((u) => (u.includes('/conditionalAccess/') ? json({ value: [{ id: '1', displayName: 'x', state: 'enabled', conditions: { users: { includeUsers: ['All'], excludeGroups: ['g1'] } } }] }) : u.includes('/groups/g1/owners') ? owners.clone() : u.includes('/groups/g1/transitiveMembers') ? json({ value: [{ id: 'u1' }] }) : u.includes('/groups/g1?') ? json({ id: 'g1', displayName: 'Out', groupTypes: ['Unified'], visibility: 'Public', isAssignableToRole: null, onPremisesSyncEnabled: null, ...more }) : json({ value: [] }))); return (await collectLive(t.client, ['core'])).policyGroups; };
    expect(await read(json({ value: [{ id: 'u2' }] }))).toMatchObject({ status: 'ok', data: [{ id: 'g1', memberIds: ['u1'], kind: 'm365', visibility: 'Public', ownerIds: ['u2'], dynamic: false, synced: false, locked: false }] });
    const dark = await read(json({ error: { code: 'Denied', message: 'x' } }, 403), { groupTypes: ['DynamicMembership'] }); expect(dark.data![0]).toMatchObject({ kind: 'security', dynamic: true, memberIds: ['u1'] }); expect(dark.data![0]!.ownerIds).toBeUndefined();
  });
  it('marks device filters and exclusions as narrowed', async () => {
    const t = setup((u) => (u.includes('/conditionalAccess/') ? json({ value: [{ id: '1', displayName: 'x', state: 'enabled', conditions: { users: { includeUsers: ['All'] }, applications: { includeApplications: ['All'] }, clientAppTypes: ['all'], devices: { deviceFilter: { mode: 'exclude' } } }, grantControls: { operator: 'OR', builtInControls: ['mfa'] } }] }) : json({ value: [] })));
    expect((await collectLive(t.client, ['core'])).caPolicies.data![0]!.narrowed).toBe(true);
  });
  it('reads session limits and the last change of a policy', async () => {
    const policy = (x: object) => ({ id: '1', displayName: 'x', state: 'enabled', createdDateTime: '2026-01-01T00:00:00Z', conditions: {}, grantControls: null, ...x });
    const t = setup((u) => (u.includes('/conditionalAccess/') ? json({ value: [policy({ sessionControls: { signInFrequency: { isEnabled: true, type: 'hours', value: 4, frequencyInterval: 'timeBased' }, persistentBrowser: { isEnabled: true, mode: 'never' }, cloudAppSecurity: { isEnabled: false } }, modifiedDateTime: '2026-05-01T00:00:00Z' }), policy({ sessionControls: { signInFrequency: { isEnabled: true, type: null, value: null, frequencyInterval: 'everyTime' } } }), policy({ sessionControls: null })] }) : json({ value: [] })));
    expect((await collectLive(t.client, ['core'])).caPolicies.data!.map((p) => [p.session, p.changed])).toEqual([[['sign in again every 4 hours', 'the browser forgets the sign-in when it closes'], '2026-05-01T00:00:00Z'], [['sign in again every time'], '2026-01-01T00:00:00Z'], [[], '2026-01-01T00:00:00Z']]);
  });
});
it('parses quoted CSV', () => expect(parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n')).toEqual([{ a: 'x, "y"', b: '2' }]));

describe('activity in teams and groups', () => {
  const G = 'Report Refresh Date,Group Display Name,Is Deleted,Last Activity Date,SharePoint Total File Count,SharePoint Site Storage Used (Byte),Group Id\nx,Secret name,False,2026-01-02,5,100,g1\nx,B,False,,0,0,g2\nx,C,True,2026-01-02,5,100,g3', T = 'Team Name,Team Id,Last Activity Date\nA,g1,\nZ,g9,2026-02-02';
  const read = async (teams: Response) => { const t = setup((u) => (u.includes('getOffice365GroupsActivityDetail') ? new Response(G) : u.includes('getTeamsTeamActivityDetail') ? teams.clone() : json({ error: { code: 'x', message: 'x' } }, 403))); return (await collectLive(t.client, ['core'])).groupActivity; };
  it('joins the two reports, and keeps no names', async () => { const x = await read(new Response(T)); expect(x).toMatchObject({ status: 'ok' }); expect(x.data).toEqual([{ id: 'g1', group: '2026-01-02', team: null, files: 5, storageBytes: 100 }, { id: 'g2', group: null, files: 0, storageBytes: 0 }]); });
  it('says so when the chat could not be read', async () => { const x = await read(json({ error: { code: 'x', message: 'x' } }, 400)); expect(x.status).toBe('partial'); expect(x.data!.every((a) => a.team === undefined)).toBe(true); });
});
describe('site usage report', () => {
  const read = async (owner: string, url = '') => {
    const csv = `Site Id,Site URL,Owner Display Name,Is Deleted,Last Activity Date,File Count,Storage Used (Byte),Root Web Template\n1a2b3c4d-0000,${url},${owner},False,2026-12-01,5,10,Group`;
    const t = setup((u) => (u.includes('getSharePointSiteUsageDetail') ? new Response(csv) : json({ error: { code: 'x', message: 'x' } }, 403)));
    return (await collectLive(t.client, ['core'])).siteUsage!;
  };
  it('is complete when only the address is missing', async () => { expect(await read('Test Owner')).toMatchObject({ status: 'ok', data: [{ name: 'Site 1a2b3c4d, owner Test Owner', owner: 'Test Owner' }] }); });
  it('uses the address as the name', async () => { expect(await read('Test Owner', 'https://x.example/sites/Project')).toMatchObject({ status: 'ok', data: [{ name: 'Project' }] }); });
  it.each(['0123456789ABCDEF0123456789ABCDEF', ''])('is partial when names are hidden: "%s"', async (o) => { expect(await read(o)).toMatchObject({ status: 'partial' }); });
});
