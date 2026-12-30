import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { APP_REACH, appReview, collectLive, type Datasets, GraphClient, SCOPE_REACH } from '../src/index';
import { HIGH_RISK_APP_PERMISSIONS, HIGH_RISK_SCOPES } from '../src/controls/helpers';

const now = new Date('2026-12-30T09:00:00Z'), DAYS = 90, OLD = '2026-01-01T00:00:00Z', NEW = '2026-12-28T00:00:00Z';
const guid = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
const sp = (i: number, x: object = {}) => ({ id: guid(i), appId: `app${i}`, displayName: `A${i}`, publisher: 'X', verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions: ['Mail.Read'], tenantWideScopes: [], ...x });
const reg = (i: number, x: object = {}) => ({ id: `reg${i}`, appId: `app${i}`, displayName: `A${i}`, createdDateTime: '2020-01-01T00:00:00Z', ownerCount: 1, credentials: [{ keyId: 'k', type: 'secret', startDateTime: null, endDateTime: '2027-06-01T00:00:00Z' }], ...x });
const seen = (i: number, asApp: string | null, forUser: string | null = null) => ({ appId: `app${i}`, asApp, forUser, last: [asApp, forUser].filter(Boolean).sort().at(-1) ?? null });
function make(sps: object[], regs: object[] = [], signIns: object[] = [], roles: object[] = []): Datasets {
  const d = structuredClone(generateDatasets(PROFILES[0]!, now)), set = (k: 'servicePrincipals' | 'applications' | 'appSignIns' | 'roleAssignments', data: object[]) => { d[k] = { ...d[k], status: 'ok', data } as never; };
  set('servicePrincipals', sps); set('applications', regs); set('appSignIns', signIns); set('roleAssignments', roles); return d;
}
const ask = (d: Datasets) => appReview(d, now, DAYS)!, verdicts = (d: Datasets) => ask(d).rows.map((r) => [r.name, r.verdict]);

describe('app review', () => {
  it('has plain words for every high-impact permission', () => {
    expect([...HIGH_RISK_APP_PERMISSIONS].filter((p) => !APP_REACH[p])).toEqual([]); expect([...HIGH_RISK_SCOPES].filter((p) => !SCOPE_REACH[p])).toEqual([]);
  });
  it('lists broad apps only, the safest to remove first', () => {
    const d = make([sp(1), sp(2), sp(3), sp(4, { accountEnabled: false }), sp(5, { applicationPermissions: ['User.Read.All'] }), sp(6, { microsoftFirstParty: true })], [reg(1), reg(2), reg(3, { credentials: [{ keyId: 'k', type: 'secret', startDateTime: null, endDateTime: OLD }] }), reg(4)], [seen(1, NEW), seen(2, OLD)]);
    expect(verdicts(d)).toEqual([['A3', 'Looks unused'], ['A2', 'Looks unused'], ['A4', 'Turned off'], ['A1', 'In use']]); expect(ask(d).total).toBe(5);
    expect(ask(d).rows[0]).toMatchObject({ credential: 'Expired', reach: ['Read all mail'], last: null });
  });
  it('sees when only one kind of permission is used', () => {
    const d = make([sp(1, { tenantWideScopes: ['Files.Read.All'] }), sp(2, { tenantWideScopes: ['Files.Read.All'] })], [reg(1), reg(2)], [seen(1, null, NEW), seen(2, NEW, NEW)]);
    expect(verdicts(d)).toEqual([['A1', 'Partly used'], ['A2', 'In use']]); expect(ask(d).rows[0]!.next).toContain('needed Mail.Read.'); expect(ask(d).rows[0]!.next).not.toContain('Files');
  });
  it('counts a privileged role as broad, also without permissions', () => {
    const d = make([sp(1, { applicationPermissions: [] })], [reg(1)], [seen(1, NEW)], [{ id: 'r', principalId: guid(1), principalName: 'A1', principalType: 'servicePrincipal', roleId: '62e90394-69f5-4237-9190-012177145e10', roleName: 'Global Administrator', scope: '/' }]);
    expect(ask(d).rows[0]!.reach).toEqual(['Admin role: Global Administrator']);
  });
  it('keeps new apps, apps without an owner and apps of unknown age out of the script', () => {
    const d = make([sp(1), sp(2), sp(3), sp(4), sp(5, { id: "x'; Remove-Item" })], [reg(1), reg(2, { createdDateTime: '2026-12-01T00:00:00Z' }), reg(3, { ownerCount: 0 }), reg(5)]);
    expect(new Map(ask(d).rows.map((r) => [r.name, r.verdict])).get('A2')).toBe('Not known'); expect(ask(d).rows.find((r) => r.name === 'A4')!.next).toContain('it can be new');
    const { script } = ask(d).start!; expect(script).toContain(guid(1)); for (const i of [2, 3, 4]) expect(script).not.toContain(guid(i)); expect(script).not.toContain('Remove-Item'); expect(script).toContain('SupportsShouldProcess');
  });
  it('does not turn off the app that the script itself signs in with', () => {
    const d = make([sp(1, { appId: '14d82eec-204b-4c2f-b7e8-296a70dab67e' })], [], [{ ...seen(1, null, OLD), appId: '14d82eec-204b-4c2f-b7e8-296a70dab67e' }]);
    expect(ask(d).rows[0]).toMatchObject({ verdict: 'Looks unused', next: expect.stringContaining('PowerShell scripts') }); expect(ask(d).start).toBeNull();
  });
  it('never calls an app unused when the sign-ins are missing', () => {
    const d = make([sp(1), sp(2)], [reg(1), reg(2)], [seen(2, OLD)]);
    d.appSignIns = { ...d.appSignIns, status: 'partial' }; expect(verdicts(d)).toEqual([['A2', 'Looks unused'], ['A1', 'Not known']]);
    for (const status of ['forbidden', 'error', 'not_collected', 'unlicensed'] as const) { d.appSignIns = { ...d.appSignIns, status, data: null }; expect(verdicts(d).map((v) => v[1])).toEqual(['Not known', 'Not known']); expect(ask(d).start).toBeNull(); }
    delete (d as Partial<Datasets>).appSignIns; expect(verdicts(d).map((v) => v[1])).toEqual(['Not known', 'Not known']);
    d.servicePrincipals = { ...d.servicePrincipals, status: 'error', data: null }; expect(appReview(d, now, DAYS)).toBeNull();
  });
  it('reads the beta report, and keeps use as a resource apart', async () => {
    const urls: string[] = [], at = (lastSignInDateTime: string) => ({ lastSignInDateTime });
    const f = async (u: unknown) => { urls.push(String(u)); return new Response(JSON.stringify({ value: String(u).includes('servicePrincipalSignInActivities') ? [{ appId: 'a', lastSignInActivity: at(OLD), delegatedClientSignInActivity: at(OLD), applicationAuthenticationClientSignInActivity: null, delegatedResourceSignInActivity: at(NEW) }] : [] })); };
    const d = await collectLive(new GraphClient({ getToken: async () => 't', fetch: f as unknown as typeof fetch, sleep: async () => {} }), ['core']);
    expect(d.appSignIns).toMatchObject({ status: 'ok', data: [{ appId: 'a', last: NEW, asApp: null, forUser: OLD }] }); expect(urls).toContain('https://graph.microsoft.com/beta/reports/servicePrincipalSignInActivities');
  });
  it('has something of each kind in the demo', () => {
    const all = new Set(PROFILES.flatMap((p) => ask(generateDatasets(p, now)).rows.map((r) => r.verdict))); for (const v of ['Looks unused', 'Partly used', 'In use'] as const) expect([...all]).toContain(v);
  });
});
