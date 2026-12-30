import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, type Lang, MAX_LISTS, ownerReview, ownerReviews, ownersToAsk, readAnswers, REVIEW_SHEET, reviewBundle, reviewWord, removalScript, reviewMessage, reviewOverview, reviewToXlsx, readSheet, writeSheet } from '../src/index';

const now = new Date('2026-12-29T09:00:00Z'), demo = () => structuredClone(generateDatasets(PROFILES[0]!, now)), DAYS = 90;
const user = (d: Datasets, id: string) => d.users.data!.find((u) => u.id === id)!;

describe('access review', () => {
  it('counts every owner who can sign in, against the raw records', () => {
    const d = demo(), o = reviewOverview(d, now, DAYS)!; expect(o.owners.length).toBeGreaterThan(3); expect(o.gaps).toEqual([]);
    const active = new Set(d.groups.data!.flatMap((g) => g.ownerIds!).filter((x) => user(d, x).accountEnabled)); expect(new Set(o.owners.map((x) => x.id.split(':')[1]))).toEqual(active);
    for (const x of o.owners) {
      const raw = x.id.split(':')[1]!, mine = d.groups.data!.filter((g) => g.ownerIds!.includes(raw)), r = ownerReview(d, x.id, now, DAYS)!;
      expect(x.spaces).toBe(mine.length); expect(r.spaces.length).toBe(mine.length); expect(x.toCheck).toBe(r.spaces.reduce((n, s) => n + s.toCheck, 0));
      for (const g of mine) { const s = r.spaces.find((y) => y.id === `group:${g.id}`)!; expect(new Set(s.people.map((p) => p.id))).toEqual(new Set([...g.memberIds!, ...g.ownerIds!].filter((y) => y !== raw))); }
    }
    expect(o.unowned.map((x) => x.name).sort()).toEqual(d.groups.data!.filter((g) => !g.ownerIds!.some((x) => user(d, x).accountEnabled)).map((g) => g.displayName).sort());
  });
  it('gives the reason for each question, and none for an active colleague', () => {
    const d = demo(), g = d.groups.data!.find((x) => x.ownerIds!.length && x.memberIds!.length > 5 && user(d, x.ownerIds![0]!).accountEnabled)!, o = `user:${g.ownerIds![0]}`;
    const [a, b, c, e, f] = g.memberIds!.filter((x) => !g.ownerIds!.includes(x)).map((x) => user(d, x)) as [never, never, never, never, never] as ReturnType<typeof user>[];
    const set = (u: ReturnType<typeof user> | undefined, x: object) => u && Object.assign(u, { userType: 'Member', accountEnabled: true, externalUserState: null, lastSignIn: now.toISOString(), createdDateTime: '2020-01-01T00:00:00Z' }, x);
    set(a, { accountEnabled: false }); set(b, { userType: 'Guest', externalUserState: 'PendingAcceptance', lastSignIn: null }); set(c, { lastSignIn: '2026-01-01T00:00:00Z' }); set(e, { lastSignIn: null }); set(f, {});
    const p = ownerReview(d, o, now, DAYS)!.spaces.find((s) => s.id === `group:${g.id}`)!.people, why = (u: { id: string } | undefined) => p.find((x) => x.id === u!.id)!.check;
    expect(why(a)).toEqual(['Account turned off']); expect(why(b)).toEqual(['Guest who never accepted the invitation']); expect(why(c)).toEqual(['Not signed in for 362 days']); expect(why(e)).toEqual(['No recorded sign-in']); if (f) expect(why(f)).toEqual([]);
  });
  it('says when nobody can be asked, and only when that is known', () => {
    const d = demo(), g = d.groups.data!.find((x) => x.ownerIds!.length === 2)!, listed = () => reviewOverview(d, now, DAYS)!.unowned.some((x) => x.id === `group:${g.id}`);
    for (const x of g.ownerIds!) user(d, x).accountEnabled = false; expect(listed()).toBe(true); expect(ownerReview(d, `user:${g.ownerIds![0]}`, now, DAYS)).toBeNull();
    g.ownerIds = ['gone']; expect(listed()).toBe(false); expect(reviewOverview(d, now, DAYS)!.gaps.join()).toContain(g.displayName);
  });
  it('never presents missing data as a finished list', () => {
    for (const k of ['users', 'groups'] as const) { const d = demo(); d[k] = { ...d[k], status: 'forbidden', data: null } as never; expect(reviewOverview(d, now, DAYS)).toBeNull(); expect(ownerReview(d, 'user:x', now, DAYS)).toBeNull(); }
    const d = demo(), g = d.groups.data!.find((x) => user(d, x.ownerIds![0] ?? '')?.accountEnabled)!; delete g.memberIds;
    expect(reviewOverview(d, now, DAYS)!.gaps.join()).toContain(g.displayName); expect(ownerReview(d, `user:${g.ownerIds![0]}`, now, DAYS)!.gaps.join()).toContain('Only the owners are listed');
    for (const u of d.users.data!) u.lastSignIn = undefined; expect(reviewOverview(d, now, DAYS)!.gaps[0]).toContain('Sign-in activity could not be read');
    d.groups.status = 'partial'; expect(reviewOverview(d, now, DAYS)!.gaps.join()).toContain('Not all teams');
  });
});

const KEEP = 'Keep (yes or no)', COLS = ['Reference', KEEP, 'Comment'].map((title) => ({ title, width: 10 }));
describe('the list that travels to the owner and back', () => {
  const d = demo(), o = reviewOverview(d, now, DAYS)!.owners.find((x) => x.spaces > 1)!, r = ownerReview(d, o.id, now, DAYS)!, s = r.spaces[0]!, ref = (i: number) => `${s.id.slice(6)}/${s.people[i]!.id}`, total = r.spaces.reduce((n, x) => n + x.people.length, 0);
  const answer = (rows: string[][]) => readAnswers(r, writeSheet('x', COLS, rows))!;
  it('holds every person once, as text, with empty answers', () => {
    const e = structuredClone(r); e.spaces[0]!.people[0]!.name = '=1+1 <b>&"\u0001Åsa\uD800'; const rows = readSheet(reviewToXlsx(e), [KEEP, 'Reference'])!;
    expect(rows.length).toBe(total); expect(rows[0]!.Name).toBe('=1+1 <b>&"Åsa\uFFFD'); expect(rows.every((x) => x[KEEP] === '' && x.Reference)).toBe(true); expect(new Set(rows.map((x) => x.Reference)).size).toBe(total);
    expect(readAnswers(r, reviewToXlsx(r))).toMatchObject({ remove: [], keep: 0, unanswered: total, unknown: 0, script: null }); expect(reviewMessage(r, '29 December 2026')).toContain(o.name);
  });
  it('only takes a clear no as a removal', () => {
    const a = answer([[ref(0), 'No', 'Left in May'], [ref(1), ' YES '], [ref(2), 'maybe'], [ref(3), 'nej'], [ref(4), ''], [ref(5), 'yes'], [ref(5), 'no']]);
    expect(a.remove.map((x) => [x.key, x.comment])).toEqual([[ref(0), 'Left in May'], [ref(3), '']]); expect(a.keep).toBe(1); expect(a.unclear.map((x) => x.said)).toEqual(['maybe', 'yes and no']); expect(a.unanswered).toBe(total - 5); expect(a.script).toContain(s.people[0]!.id); expect(a.script).not.toContain(s.people[2]!.id);
  });
  it('speaks Swedish to the owner, and reads the answer whatever language it was sent in', () => {
    const t = REVIEW_SHEET.sv, rows = readSheet(reviewToXlsx(r, 'sv'), [t.keep, t.reference])!; expect(rows).toHaveLength(total); expect(new Set(rows.map((x) => x[t.type]))).not.toContain('Guest'); expect(['Ägare', 'Medlem']).toContain(rows[0]![t.access]);
    const back = (lang: Lang, yes: string, no: string, form: 'NFC' | 'NFD' = 'NFC') => { const w = REVIEW_SHEET[lang]; return readAnswers(r, writeSheet('x', [w.reference, w.keep, w.comment].map((title) => ({ title: title.normalize(form), width: 9 })), [[ref(0), no, 'Slutat'], [ref(1), yes], [ref(2), 'kanske']]))!; };
    for (const a of [back('sv', 'ja', 'Nej'), back('sv', 'ja', 'nej', 'NFD'), back('en', 'yes', 'no')]) { expect(a.remove.map((x) => [x.key, x.comment])).toEqual([[ref(0), 'Slutat']]); expect(a).toMatchObject({ keep: 1, unanswered: total - 3 }); expect(a.unclear.map((x) => x.said)).toEqual(['kanske']); }
    expect(readAnswers(r, reviewToXlsx(r, 'sv'))).toMatchObject({ remove: [], keep: 0, unanswered: total, unknown: 0 });
  });
  it('has a Swedish word for everything the list can say', () => {
    const said = new Set(PROFILES.flatMap((p) => { const x = generateDatasets(p, now), one = ownerReviews(x, now, DAYS); return reviewOverview(x, now, DAYS)!.owners.flatMap((y) => one(y.id)!.spaces.flatMap((z) => z.people.flatMap((q) => [q.type, q.access, ...q.check]))); }));
    for (const w of [...said, 'Unknown', 'Account turned off', 'Guest who never accepted the invitation', 'No recorded sign-in', 'Lantern could not read this account']) if (w !== 'Person') { expect(reviewWord('sv', w)).not.toBe(w); expect(reviewWord('en', w)).toBe(w); }
    const m = reviewMessage(r, now, 'sv'); expect(m).toContain('Välj ja under "Behåll"'); expect(m).toContain(`"${REVIEW_SHEET.sv.check}"`);
  });
  it('puts a list and a message for each owner in one file, with safe names', async () => {
    const { strFromU8, unzipSync } = await import('fflate'), over = reviewOverview(d, now, DAYS)!, ask = ownersToAsk(over, new Set([o.id])), one = ownerReviews(d, now, DAYS); expect(ask.some((x) => x.id === o.id || x.guest || !x.people)).toBe(false); expect(MAX_LISTS).toBeGreaterThan(1);
    const files = unzipSync(reviewBundle(ask.map((x) => one(x.id)!), now)); expect(Object.keys(files)).toHaveLength(ask.length * 2);
    for (const x of ask) { expect(one(x.id)).toEqual(ownerReview(d, x.id, now, DAYS)); expect(strFromU8(files[`${x.name}.txt`]!)).toContain(`To: ${x.email}\r\n`); expect(readAnswers(one(x.id)!, files[`${x.name}.xlsx`]!)).toMatchObject({ unknown: 0, keep: 0 }); }
    const named = (name: string) => ({ ...r, owner: { ...r.owner, name } }); expect(Object.keys(unzipSync(reviewBundle(['../../etc: x', 'Åsa', 'åsa', '...', ''].map(named), now, 'sv'))).filter((x) => x.endsWith('.txt'))).toEqual(['etc x.txt', 'Åsa.txt', 'åsa 2.txt', 'owner.txt', 'owner 2.txt']);
  });
  it('ignores rows that are not in this review', () => {
    const other = reviewOverview(d, now, DAYS)!.owners.find((x) => x.id !== o.id && !r.spaces.some((y) => ownerReview(d, x.id, now, DAYS)!.spaces.some((z) => z.id === y.id)))!, x = ownerReview(d, other.id, now, DAYS)!.spaces.find((y) => y.people.length)!;
    const a = answer([[`${x.id.slice(6)}/${x.people[0]!.id}`, 'no'], ["x'; Remove-Item /", 'no'], [`${s.id.slice(6)}/${o.id.slice(5)}`, 'no']]); expect(a).toMatchObject({ remove: [], unknown: 3, script: null });
  });
  it('reads what Excel writes, and refuses other files', async () => {
    const { strToU8, zipSync } = await import('fflate'), sheet = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>3</v></c></row><row r="2"><c r="A2" s="1" t="s"><v>0</v></c><c r="B2" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="2"/></row><row r="4"><c r="A4" t="str"><f>1</f><v>k&amp;&#229;</v></c><c r="B4" t="s"><v>4</v></c></row></sheetData></worksheet>`;
    const f = zipSync({ 'xl/sharedStrings.xml': strToU8('<sst><si><t>Reference</t></si><si><r><t>Keep </t></r><r><t xml:space="preserve">(yes or no)</t></r></si><si><t>a</t></si><si><t>My note</t></si><si><t>no</t></si></sst>'), 'xl/worksheets/sheet1.xml': strToU8(sheet) });
    expect(readSheet(f, [KEEP, 'Reference'])).toEqual([{ Reference: 'a', [KEEP]: '' }, { Reference: 'k&å', [KEEP]: 'no' }]);
    for (const bad of [new Uint8Array(), strToU8('Reference,Keep'), zipSync({ 'a.txt': strToU8('x') }), writeSheet('x', [{ title: 'Other', width: 9 }], [['no']])]) expect(readAnswers(r, bad)).toBeNull();
  });
  it('removes an owner from both lists, and asks for no more than it needs', () => {
    const g = '11111111-1111-4111-a111-111111111111', u = '22222222-2222-4222-a222-222222222222', member = removalScript([{ group: g, user: u, owner: false, member: true }, { group: "x'; evil", user: u, owner: true, member: true }]), owner = removalScript([{ group: g, user: u, owner: true, member: true }]);
    expect(member).not.toContain('evil'); expect(member).toContain("'GroupMember.ReadWrite.All'"); expect(member).not.toContain("'Group.ReadWrite.All'"); expect(owner).toContain("'Group.ReadWrite.All'"); expect(member).toContain('SupportsShouldProcess');
  });
  it.skipIf(spawnSync('pwsh', ['-v']).status !== 0)('the script does what the answers say, and nothing with -WhatIf', { timeout: 60_000 }, () => {
    const dir = mkdtempSync(join(tmpdir(), 'lantern-review-')), g = '11111111-1111-4111-a111-111111111111', u = (n: number) => `22222222-2222-4222-a222-22222222222${n}`;
    // The Graph cmdlets are replaced, so this never leaves the computer.
    writeFileSync(join(dir, 's.ps1'), removalScript([{ group: g, user: u(1), owner: true, member: true }, { group: g, user: u(2), owner: false, member: true }, { group: g, user: u(3), owner: false, member: true }]).replace(/^#Requires.*$/gm, ''));
    writeFileSync(join(dir, 'run.ps1'), `function Connect-MgGraph {}; function Get-MgContext { @{ TenantId = 't' } }; function Get-MgGroup { @{ DisplayName = 'G' } }; function Get-MgUser { param($UserId) @{ DisplayName = 'U'; UserPrincipalName = $UserId } }
function Remove-MgGroupOwnerByRef { [CmdletBinding(SupportsShouldProcess)] param($GroupId, $DirectoryObjectId) "OWNER $DirectoryObjectId" }
function Remove-MgGroupMemberByRef { [CmdletBinding(SupportsShouldProcess)] param($GroupId, $DirectoryObjectId) if ($DirectoryObjectId -like '*2') { throw 'rule' }; "MEMBER $DirectoryObjectId" }
'DRY'; & '${dir}/s.ps1' -WhatIf; 'REAL'; & '${dir}/s.ps1' -Confirm:$false 3>&1`);
    const [dry, real] = execFileSync('pwsh', ['-NoProfile', '-File', join(dir, 'run.ps1')]).toString().split('REAL'); expect(dry).not.toMatch(/OWNER|MEMBER|Removed/); expect(dry).toContain('What if');
    expect(real).toContain(`OWNER ${u(1)}`); expect(real).toContain(`MEMBER ${u(1)}`); expect(real).toContain(`MEMBER ${u(3)}`); expect(real).toContain('was not fully removed: rule'); expect(real).toContain('1 failed');
  });
});
