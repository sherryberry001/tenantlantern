import { otherAccounts } from './same-person';
import { accessOf, type AccessRow } from './access';
import { skuName } from './controls/operations';
import type { DatasetKey, DatasetMap, Datasets } from './types';

const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10';
const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
const isPerson = (id: string) => /^(user|guest):/.test(id);

export interface LeaverStep { title: string; why: string; items: { name: string; start: string | null; detail?: string }[]; urgent: boolean }
export interface LeaverPlan { steps: LeaverStep[]; gaps: string[] }

/** What has to be handed over or removed when a person leaves. Lantern lists it and changes nothing. */
export function leaverPlan(d: Datasets, id: string): LeaverPlan | null {
  const view = isPerson(id) ? accessOf(d, id) : null; if (!view) return null;
  const raw = id.slice(id.indexOf(':') + 1), users = read(d, 'users') ?? [], u = users.find((x) => x.id === raw)!, on = new Set(users.filter((x) => x.accountEnabled).map((x) => x.id));
  const steps: LeaverStep[] = [], step = (title: string, why: string, items: LeaverStep['items'] = [], urgent = false) => steps.push({ title, why, items, urgent });
  const owned = (read(d, 'groups') ?? []).filter((g) => g.ownerIds?.includes(raw)), others = (g: (typeof owned)[number]) => g.ownerIds!.filter((x) => x !== raw && on.has(x)).length;
  const alone = owned.filter((g) => !others(g)), nearly = owned.filter((g) => others(g) === 1), item = (g: (typeof owned)[number]) => ({ name: g.displayName, start: `group:${g.id}`, detail: `${g.memberCount} ${g.memberCount === 1 ? 'member' : 'members'}` });
  const roles = view.rows.filter((r) => r.type === 'Role'), admins = new Set((read(d, 'roleAssignments') ?? []).filter((r) => r.roleId === GLOBAL_ADMIN && r.scope === '/' && r.principalType === 'user' && r.principalId !== raw && on.has(r.principalId)).map((r) => r.principalId));

  if (roles.some((r) => r.start === `role:${GLOBAL_ADMIN}` && r.access === 'Whole tenant') && !admins.size) step('Give someone else Global Administrator first', 'No other active user has the role in this assessment. Without one you can lose control of the tenant.', [], true);
  if (alone.length) step('Choose a new owner', 'Nobody else who can sign in owns these.', alone.map(item), true);
  if (u.accountEnabled) step(u.onPremisesSyncEnabled ? 'Turn off the account in your local Active Directory' : 'Turn off the account and end its sessions', u.onPremisesSyncEnabled ? 'The account is synced, so a change made only in the cloud can be overwritten. End its sessions in Entra ID as well.' : 'Existing sessions can stay open for a while after the account is turned off.', [], true);
  if (roles.length) step('Remove roles', 'A role stays on the account until someone removes it.', roles.map((r) => ({ name: r.name, start: r.start, detail: r.how })), true);
  const also = otherAccounts(d, raw);
  if (also.length) step('Close their other accounts too', 'These have the same name or address, and still work. Check that it is the same person.', also.map((a) => ({ name: a.email, start: a.start })), true);
  const named = (read(d, 'caPolicies') ?? []).filter((p) => p.includeUsers.includes(raw) || p.excludeUsers.includes(raw));
  if (named.length) step('Clean up Conditional Access', 'These policies name the account.', named.map((p) => ({ name: p.displayName, start: null, detail: p.excludeUsers.includes(raw) ? 'Excluded from the policy' : 'Included in the policy' })));
  if (nearly.length) step('Consider a second owner', 'Only one owner who can sign in remains after this person.', nearly.map(item));
  const skus = read(d, 'skus'), licences = u.assignedSkuIds.map((s) => skus?.find((x) => x.skuId === s)?.skuPartNumber);
  if (licences.length) step('Free the licences', 'Save the mailbox and OneDrive before you remove them.', licences.map((p) => ({ name: p ? skuName(p) : 'Unknown licence', start: null })));
  const kept = new Set(alone.map((g) => `group:${g.id}`)), member = view.rows.filter((r) => r.access === 'Member' || (r.access === 'Owner' && !kept.has(r.start ?? '')));
  if (member.length) step('Remove from teams and groups', 'Not needed if you delete the account.', member.map((r) => ({ name: r.name, start: r.start, detail: r.access === 'Owner' ? 'Owner' : undefined })));
  const gaps = [...view.gaps]; if (!read(d, 'caPolicies')) gaps.push('Conditional Access policies could not be read.'); if (!skus) gaps.push('Licence names could not be read.');
  return { steps, gaps };
}

export interface ComparedRow { id: string; start: string | null; name: string; type: string; a: string; b: string; difference: 'Only first' | 'Only second' | 'Different level' | 'Same' }
/** Two people side by side. Ownership and membership of the same team count as different levels. */
export function comparePeople(d: Datasets, a: string, b: string): { rows: ComparedRow[]; gaps: string[] } | null {
  const x = isPerson(a) ? accessOf(d, a) : null, y = isPerson(b) ? accessOf(d, b) : null; if (!x || !y || a === b) return null;
  const index = (rows: AccessRow[]) => { const m = new Map<string, { row: AccessRow; access: Set<string> }>(); for (const r of rows) { const k = r.start ?? r.name, e = m.get(k); if (e) e.access.add(r.access); else m.set(k, { row: r, access: new Set([r.access]) }); } return m; };
  const l = index(x.rows), r = index(y.rows), text = (e?: { access: Set<string> }) => (e ? [...e.access].sort().join(', ') : 'None found');
  const order = ['Only first', 'Only second', 'Different level', 'Same'];
  const rows = [...new Set([...l.keys(), ...r.keys()])].map((k): ComparedRow => { const p = l.get(k), q = r.get(k), row = (p ?? q)!.row, s = text(p), t = text(q); return { id: k, start: row.start, name: row.name, type: row.type, a: s, b: t, difference: !q ? 'Only first' : !p ? 'Only second' : s === t ? 'Same' : 'Different level' }; });
  return { rows: rows.sort((m, n) => order.indexOf(m.difference) - order.indexOf(n.difference) || m.name.localeCompare(n.name)), gaps: [...new Set([...x.gaps, ...y.gaps])] };
}
