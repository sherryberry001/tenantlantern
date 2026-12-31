import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, domainLike, lookOf, oneApart, PRETEND_NEXT, pretenders } from '../src/index';

const now = new Date('2026-12-31T09:00:00Z'), base = generateDatasets(PROFILES[1]!, now), ok = (data: unknown) => ({ status: 'ok', data }), no = { status: 'forbidden', data: null }, GA = '62e90394-69f5-4237-9190-012177145e10', RCLONE = 'b15665d9-eda6-4092-8539-0eec376afd59';
const user = (id: string, displayName: string, x = {}) => ({ id, displayName, userPrincipalName: `${id}@northfield.example`, userType: 'Member', accountEnabled: true, createdDateTime: '2020-01-01T00:00:00Z', onPremisesSyncEnabled: false, externalUserState: null, assignedSkuIds: [], lastSignIn: '2026-12-30T00:00:00Z', ...x });
const guest = (id: string, displayName: string, domain: string, x = {}) => user(id, displayName, { userPrincipalName: `${id}_${domain}#EXT#@northfield.example`, userType: 'Guest', externalUserState: 'Accepted', ...x });
const app = (displayName: string, x = {}) => ({ id: `s-${displayName}`, appId: `a-${displayName}`, displayName, publisher: null, verifiedPublisher: false, microsoftFirstParty: false, accountEnabled: true, applicationPermissions: [], tenantWideScopes: ['Mail.Read'], ...x });
const STAFF = [user('ann', 'Ann Berg'), user('bo', 'Bo Holm')];
const data = (x: Record<string, unknown> = {}) => ({ ...base, organisation: ok({ id: 'o', displayName: 'Northfield', domains: ['northfield.example', 'northfield.onmicrosoft.com'] }), users: ok(STAFF), groups: ok([]), roleAssignments: ok([{ id: 'r', principalId: 'ann', principalName: '', principalType: 'user', roleId: GA, roleName: 'Global Administrator', scope: '/' }]), applications: ok([]), servicePrincipals: ok([]), appSignIns: ok([]), ...x }) as unknown as Datasets;
const of = (x: Record<string, unknown> = {}) => pretenders(data(x), now, 90)!, one = (g: object, x = {}) => { const r = of({ users: ok([...STAFF, g]), ...x }).rows; return r[0] ? [r[0].kind, r[0].level] : null; }, sp = (a: object, x = {}) => { const r = of({ servicePrincipals: ok([a]), ...x }).rows; return r[0] ? [r[0].kind, r[0].level] : null; };

describe('not what it seems', () => {
  it('knows domains that look alike, without calling every short name alike', () => {
    expect(lookOf('Micr0soft')).toBe(lookOf('microsoft')); expect(lookOf('соntоsо')).toBe('contoso'); expect([['abc', 'abd'], ['abc', 'ab'], ['abc', 'acb'], ['abc', 'abc'], ['abc', 'xyz'], ['abc', 'abcde']].map(([a, b]) => oneApart(a!, b!))).toEqual([true, true, true, false, false, false]);
    const like = (a: string) => domainLike(a, 'northfield.example'); expect(['n0rthfield.example', 'northfie1d.com', 'northfeild.example', 'northfields.example'].map(like)).toEqual([true, true, true, true]);
    // The same name under another ending is often your own, and a subdomain always is.
    expect(['northfield.example', 'northfield.com', 'mail.northfield.example', 'southfield.example'].map(like)).toEqual([false, false, false, false]); expect(domainLike('abd.example', 'abc.example')).toBe(false);
  });
  it('puts guests from a false looking domain first', () => {
    expect(one(guest('x', 'Cia Dahl', 'n0rthfield.example'))).toEqual(['Domain like yours', 'High']); expect(one(guest('x', 'Cia Dahl', 'n0rthfield.example', { accountEnabled: false }))).toBeNull(); expect(one(guest('x', 'Cia Dahl', 'fabline.example'))).toBeNull();
    const r = of({ users: ok([guest('a', 'A Aa', 'fabline.example'), guest('b', 'B Bb', 'fabline.example'), guest('c', 'C Cc', 'fab1ine.example')]) }); expect(r.rows.map((x) => [x.id, x.kind])).toEqual([['c', 'Domain like a partner']]); expect(of({ users: ok([guest('a', 'A Aa', 'gmail.com'), guest('b', 'B Bb', 'gmail.com'), guest('c', 'C Cc', 'ymail.com')]) }).rows).toEqual([]);
  });
  it('asks about names that belong to someone here', () => {
    expect(one(guest('x', 'Berg, Ann', 'gmail.com'))).toEqual(['Same name as an administrator', 'High']); expect(one(guest('x', 'Bo Holm (Fabline)', 'fabline.example'))).toEqual(['Same name as a colleague', 'Low']); expect(one(guest('x', 'Bo Holm', 'gmail.com', { createdDateTime: '2026-12-01T00:00:00Z' }))).toEqual(['Same name as a colleague', 'Medium']);
    expect(one(guest('x', 'Ann', 'gmail.com'))).toBeNull(); expect(one(guest('x', 'IT Support', 'fabline.example'))).toEqual(['Name of a function', 'Medium']); expect(one(guest('x', 'Ekonomi', 'fabline.example', { lastSignIn: '2020-01-01T00:00:00Z' }))).toEqual(['Name of a function', 'Low']); expect(one(guest('x', 'Support Lindqvist', 'fabline.example'))).toBeNull();
  });
  it('finds programs that attackers have used, by ID and not by name', () => {
    expect(sp(app('anything', { appId: RCLONE.toUpperCase() }))).toEqual(['App used by attackers', 'Medium']); expect(sp(app('rclone', { appId: RCLONE }), { appSignIns: ok([{ appId: RCLONE, asApp: null, forUser: null, last: '2026-12-30T00:00:00Z' }]) })).toEqual(['App used by attackers', 'High']);
    // Not knowing when it was used is never good news.
    expect(sp(app('rclone', { appId: RCLONE }), { appSignIns: no })).toEqual(['App used by attackers', 'High']); expect(sp(app('rclone'))).toBeNull(); expect(sp(app('rclone', { appId: RCLONE, accountEnabled: false }))).toBeNull();
  });
  it('finds apps named like Microsoft, but not your own or verified ones', () => {
    const used = { appSignIns: ok([{ appId: 'a-Office 365 Backup', asApp: null, forUser: null, last: '2026-12-30T00:00:00Z' }]) }; expect(sp(app('Office 365 Backup'), used)).toEqual(['Looks like Microsoft', 'Medium']); expect(sp(app('Office 365 Backup'))).toEqual(['Looks like Microsoft', 'Low']); expect(sp(app('Micros0ft Login'))).toEqual(['Looks like Microsoft', 'High']); expect(sp(app('0utlook Sync'))).toEqual(['Looks like Microsoft', 'High']);
    for (const x of [{ verifiedPublisher: true }, { microsoftFirstParty: true }]) expect(sp(app('Outlook Sync', x))).toBeNull(); expect(sp(app('Outlook Sync'), { applications: ok([{ appId: 'a-Outlook Sync' }]) })).toBeNull(); expect(sp(app('Teamsters Portal'))).toBeNull(); expect(sp(app('Officevibe'))).toBeNull();
  });
  it('says what it could not check', () => {
    expect(pretenders(data({ users: no, servicePrincipals: no }), now, 90)).toBeNull(); expect(of({ users: no }).gaps).toHaveLength(1); expect(of({ organisation: no, roleAssignments: no, applications: no }).gaps).toHaveLength(3); expect(sp(app('Outlook Sync'), { applications: no })).toBeNull();
  });
  it('has examples in the demo, in plain words', () => { const r = pretenders(generateDatasets(PROFILES[0]!, now), now, 90)!; expect(r.count.High).toBe(2); expect(JSON.stringify([r, PRETEND_NEXT])).not.toMatch(/[—!]/); });
});
