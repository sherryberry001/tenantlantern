import { daysSince, isInactive, isPrivileged, n } from './controls/helpers';
import { isFreeSku } from './controls/operations';
import type { AssessmentSettings, DatasetKey, DatasetMap, Datasets, Sku } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
export const COPILOT_STATES = { fix: { label: 'Fix first', tone: 'critical' }, tidy: { label: 'Look at access first', tone: 'medium' }, unknown: { label: 'Not known', tone: 'muted' }, ready: { label: 'Ready', tone: 'good' } } as const;
export type CopilotState = keyof typeof COPILOT_STATES;
export interface CopilotPerson { id: string; name: string; email: string; state: CopilotState; hasCopilot: boolean; /** What to do first. Empty means that nothing was found, not that all is well. */ first: string[]; teams: number | null; owns: number; seen: number | null }
export interface CopilotPeople {
  people: CopilotPerson[]; /** Accounts without a paid licence, which are often shared mailboxes and admin accounts. */ skipped: number; /** Marked as something else than a person. */ marked: number;
  /** Copilot licences nobody has. null when the tenant has none, or they could not be read. */ free: number | null;
  /** Teams and groups that everyone in the organisation can open, and Copilot with them. */ publicSpaces: number | null; median: number; gaps: string[];
}
export const isCopilotSku = (s: Sku) => !isFreeSku(s) && /copilot/i.test(s.skuPartNumber) && !/studio/i.test(s.skuPartNumber);

/** Who could get Copilot now, and what is in the way for the rest. null when users could not be read. Missing data gives "not known", never "ready". */
export function copilotPeople(d: Datasets, now: Date, settings: AssessmentSettings): CopilotPeople | null {
  const users = read(d, 'users'); if (!users) return null;
  const mfaList = read(d, 'mfaRegistration'), groups = read(d, 'groups'), roles = read(d, 'roleAssignments'), risky = read(d, 'riskyUsers'), skus = read(d, 'skus'), gaps: string[] = [];
  const mfa = new Map((mfaList ?? []).map((m) => [m.id, m.isMfaRegistered])), copilot = new Set((skus ?? []).filter(isCopilotSku).map((s) => s.skuId)), freeSkus = new Set((skus ?? []).filter(isFreeSku).map((s) => s.skuId));
  const risk = new Map((risky ?? []).filter((r) => ['medium', 'high'].includes(r.riskLevel) && ['atRisk', 'confirmedCompromised'].includes(r.riskState)).map((r) => [r.id, r.riskLevel])), role = new Map<string, string>();
  for (const r of roles ?? []) if (isPrivileged(r.roleId) && !role.has(r.principalId)) role.set(r.principalId, r.roleName);
  const inTeams = new Map<string, number>(), owns = new Map<string, number>(), unread = (groups ?? []).filter((g) => !g.memberIds).length;
  for (const g of groups ?? []) { for (const id of new Set([...(g.memberIds ?? []), ...(g.ownerIds ?? [])])) inTeams.set(id, (inTeams.get(id) ?? 0) + 1); for (const id of g.ownerIds ?? []) owns.set(id, (owns.get(id) ?? 0) + 1); }
  const everyone = users.filter((u) => u.userType === 'Member' && u.accountEnabled), members = everyone.filter((u) => !u.kind), mine = members.filter((u) => u.assignedSkuIds.some((s) => !freeSkus.has(s)));
  const counts = mine.map((u) => inTeams.get(u.id) ?? 0).sort((a, b) => a - b), median = counts[Math.floor(counts.length / 2)] ?? 0, wide = Math.max(10, median * 3);
  const people = mine.map((u): CopilotPerson => {
    const fix: string[] = [], tidy: string[] = [], open: string[] = [], registered = mfa.get(u.id), teams = groups ? inTeams.get(u.id) ?? 0 : null, seen = daysSince(u.lastSignIn, now);
    if (risk.has(u.id)) fix.push(`Entra says the account is at ${risk.get(u.id)} risk. Investigate it first`);
    if (registered === false) fix.push('Register MFA'); else if (registered === undefined) open.push('MFA could not be checked');
    if (role.has(u.id)) fix.push(`Has the role ${role.get(u.id)}. Use Copilot in an account without admin roles`);
    if (u.lastSignIn === undefined) open.push('Sign-in activity could not be read'); else if (isInactive(u, now, settings.inactiveUserDays)) fix.push(seen === null ? 'No recorded sign-in. Ask if the account is used' : `Not signed in for ${n(seen, 'day')}. Ask if the account is used`);
    if (teams === null) open.push('Teams could not be read'); else if (teams >= wide) tidy.push(`In ${teams} teams and groups. Half of the people are in ${median} or fewer`);
    return { id: `user:${u.id}`, name: u.displayName, email: u.userPrincipalName, state: fix.length ? 'fix' : open.length ? 'unknown' : tidy.length ? 'tidy' : 'ready', hasCopilot: u.assignedSkuIds.some((s) => copilot.has(s)), first: [...fix, ...tidy, ...open], teams, owns: owns.get(u.id) ?? 0, seen };
  });
  if (!roles) gaps.push('Admin roles could not be read, so people who have one are not marked.');
  if (!risky) gaps.push('Risky users could not be read, so accounts at risk are not marked.');
  if (!skus) gaps.push('Licences could not be read, so Lantern cannot see who has Copilot.');
  if (unread) gaps.push(`The members of ${n(unread, 'team or group', 'teams and groups')} could not be read, so some people can reach more than shown.`);
  for (const [k, what] of [['users', 'accounts'], ['groups', 'teams and groups']] as const) if (d[k].status === 'partial') gaps.push(`Not all ${what} could be read.`);
  const order: CopilotState[] = ['fix', 'tidy', 'unknown', 'ready'], cop = (skus ?? []).filter(isCopilotSku);
  // People who already have Copilot and need something come first: that is a problem today.
  people.sort((a, b) => Number(b.hasCopilot && b.state !== 'ready') - Number(a.hasCopilot && a.state !== 'ready') || order.indexOf(a.state) - order.indexOf(b.state) || a.name.localeCompare(b.name));
  return { people, skipped: members.length - mine.length, marked: everyone.length - members.length, free: cop.length ? cop.reduce((t, s) => t + Math.max(0, s.enabled - s.consumed), 0) : null, publicSpaces: groups ? groups.filter((g) => g.visibility === 'Public').length : null, median, gaps };
}

export interface PilotGroup { people: CopilotPerson[]; covered: number; spaces: number }
/** Ready people without Copilot, chosen one at a time so that each adds as many new teams as possible. Team owners win a tie, since they can clean up what Copilot finds. */
export function pilotGroup(d: Datasets, c: CopilotPeople, size: number): PilotGroup {
  const left = new Map(c.people.filter((p) => p.state === 'ready' && !p.hasCopilot).map((p) => [p.id.slice(5), p])), spaces = new Map<string, string[]>(), all = read(d, 'groups') ?? [], covered = new Set<string>(), out: CopilotPerson[] = [];
  for (const g of all) for (const id of new Set([...(g.memberIds ?? []), ...(g.ownerIds ?? [])])) if (left.has(id)) spaces.set(id, [...(spaces.get(id) ?? []), g.id]);
  const recent = (p: CopilotPerson) => p.seen ?? 9999;
  while (out.length < size && left.size) {
    let best = '', gain = -1;
    for (const [id, p] of left) { const x = (spaces.get(id) ?? []).filter((g) => !covered.has(g)).length, b = left.get(best); if (x > gain || (x === gain && b && (p.owns - b.owns || recent(b) - recent(p) || b.name.localeCompare(p.name)) > 0)) { best = id; gain = x; } }
    out.push(left.get(best)!); left.delete(best); for (const g of spaces.get(best) ?? []) covered.add(g);
  }
  return { people: out, covered: covered.size, spaces: all.length };
}
