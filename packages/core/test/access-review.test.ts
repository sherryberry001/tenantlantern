import { generateDatasets, PROFILES } from '@lantern/demo';
import { describe, expect, it } from 'vitest';
import { type Datasets, ownerReview, reviewMessage, reviewOverview, reviewToCsv } from '../src/index';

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
  it('writes a safe sheet with room for the answer', () => {
    const d = demo(), o = reviewOverview(d, now, DAYS)!.owners[0]!, first = ownerReview(d, o.id, now, DAYS)!.spaces.find((s) => s.people.length)!; user(d, first.people[0]!.id).displayName = '=HYPERLINK("x")';
    const r = ownerReview(d, o.id, now, DAYS)!, lines = reviewToCsv(r).trim().split('\r\n'); expect(lines[0]).toContain('"Keep (yes or no)","Comment"'); expect(lines.length - 1).toBe(r.spaces.reduce((n, s) => n + s.people.length, 0));
    expect(lines.join()).toContain(`"'=HYPERLINK(""x"")"`); expect(lines[1]!.endsWith('"",""')).toBe(true); expect(reviewMessage(r, '29 December 2026')).toContain(o.name);
  });
});
