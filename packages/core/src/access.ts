import type { GraphEdge, GraphNode, NodeType } from './risk-graph';
import type { DatasetKey, DatasetMap, Datasets, DirectoryUser, M365Group, RoleAssignment } from './types';

/** What an access question can start from. */
export type AccessStart = 'user' | 'guest' | 'group' | 'role' | 'app';
export interface AccessObject { id: string; type: AccessStart; label: string; detail: string }
export interface AccessRow {
  id: string;
  /** Set when the object can be the start of a new question. */
  start: string | null;
  name: string; detail?: string; type: string; access: string; how: string;
}
export interface AccessView { start: AccessObject; nodes: GraphNode[]; edges: GraphEdge[]; rows: AccessRow[]; notes: string[]; gaps: string[] }

const GLOBAL_ADMIN = '62e90394-69f5-4237-9190-012177145e10', SHAREPOINT_ADMIN = 'f28a1f50-f6e7-4571-818b-6a12f2af6b6c';

const TYPE: Record<NodeType, string> = { user: 'User', guest: 'Guest', role: 'Role', app: 'Application', permission: 'Permission', group: 'Group', site: 'Site', audience: 'Audience' };
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Only what a dataset really returned. A failed one gives null, never an empty list. */
function reader(datasets: Datasets) {
  return <K extends DatasetKey>(k: K): DatasetMap[K] | null => (['ok', 'partial'].includes(datasets[k].status) ? (datasets[k].data as DatasetMap[K] | null) : null);
}
const kind = (u: DirectoryUser): 'user' | 'guest' => (u.userType === 'Guest' ? 'guest' : 'user');
const groupKind = (g: M365Group) => (g.isTeam ? 'Team' : 'Group');
/** Members of a role-assignable group are stored as `assignment:user`, next to the row for the group. */
export const viaGroup = (r: RoleAssignment, all: RoleAssignment[]) => (r.principalType === 'user' ? all.find((g) => g.principalType === 'group' && r.id.startsWith(`${g.id}:`)) : undefined);
const scoped = (r: RoleAssignment) => (r.scope === '/' ? 'Whole tenant' : 'Limited to a part of the tenant');

/** Everything that can be asked about, for the search list. */
export function accessObjects(datasets: Datasets): AccessObject[] {
  const read = reader(datasets), roles = new Map<string, { name: string; who: Set<string> }>();
  for (const r of read('roleAssignments') ?? []) { const x = roles.get(r.roleId) ?? { name: r.roleName, who: new Set() }; x.who.add(r.principalId); roles.set(r.roleId, x); }
  return [
    ...(read('users') ?? []).map((u): AccessObject => ({ id: `${kind(u)}:${u.id}`, type: kind(u), label: u.displayName, detail: u.userPrincipalName })),
    ...(read('groups') ?? []).map((g): AccessObject => ({ id: `group:${g.id}`, type: 'group', label: g.displayName, detail: `${groupKind(g)}, ${g.visibility === 'Public' ? 'public' : 'private'}` })),
    ...[...roles].map(([id, r]): AccessObject => ({ id: `role:${id}`, type: 'role', label: r.name, detail: `Held by ${r.who.size}` })),
    ...(read('servicePrincipals') ?? []).filter((s) => !s.microsoftFirstParty && (s.applicationPermissions.length || s.tenantWideScopes.length)).map((s): AccessObject => ({ id: `app:${s.id}`, type: 'app', label: s.displayName, detail: s.publisher ?? 'Unknown publisher' })),
  ].sort((a, b) => a.label.localeCompare(b.label));
}

/** Groups whose members are not stored, because the read failed, the group is too large or the assessment is older than this feature. */
const unread = (groups: M365Group[]) => groups.filter((g) => !g.memberIds || !g.ownerIds);

/** The people who own or belong to the most teams and groups. Being able to open a public one does not count. */
export function widestAccess(datasets: Datasets, limit = 8) {
  const read = reader(datasets), users = new Map((read('users') ?? []).map((u) => [u.id, u])), spaces = new Map<string, number>();
  for (const g of read('groups') ?? []) for (const id of new Set([...(g.memberIds ?? []), ...(g.ownerIds ?? [])])) spaces.set(id, (spaces.get(id) ?? 0) + 1);
  const roles = new Map<string, Set<string>>();
  for (const r of read('roleAssignments') ?? []) if (users.has(r.principalId)) roles.set(r.principalId, (roles.get(r.principalId) ?? new Set()).add(r.roleId));
  return [...new Set([...spaces.keys(), ...roles.keys()])].flatMap((id) => { const u = users.get(id); return u ? [{ id: `${kind(u)}:${id}`, label: u.displayName, guest: u.userType === 'Guest', spaces: spaces.get(id) ?? 0, roles: roles.get(id)?.size ?? 0 }] : []; })
    .sort((a, b) => b.spaces - a.spaces || b.roles - a.roles || a.label.localeCompare(b.label)).slice(0, limit);
}

/** What an application permission reaches, in words. Unknown ones are shown by name only. */
export function appReach(p: string): string {
  if (p === 'Sites.Selected') return 'Only the sites someone has chosen for it';
  if (/^Sites\..+\.All$/.test(p)) return 'Every SharePoint site';
  if (/^Files\..+\.All$/.test(p)) return 'Every file in SharePoint and OneDrive';
  if (/^Mail\./.test(p)) return 'Every mailbox, unless Exchange limits the application';
  if (/^(User|Directory|Group|GroupMember|RoleManagement|Application)\./.test(p)) return 'The directory';
  return 'See the Microsoft permission reference';
}

/**
 * Answers "what can this reach, and why" or "who can reach this, and why" from collected records only.
 * Every relationship carries its source. What could not be read is listed in `gaps`.
 */
export function accessOf(datasets: Datasets, id: string): AccessView | null {
  const read = reader(datasets), start = accessObjects(datasets).find((o) => o.id === id);
  if (!start) return null;
  const raw = id.slice(id.indexOf(':') + 1);
  const nodes = new Map<string, GraphNode>(), edges = new Map<string, GraphEdge>(), rows: AccessRow[] = [], notes: string[] = [], gaps: string[] = [];
  const node = (type: NodeType, key: string, label: string, detail?: string) => { const k = `${type}:${key}`; if (!nodes.has(k)) nodes.set(k, { id: k, type, label, detail, flags: [] }); return k; };
  const edge = (from: string, to: string, label: string, dataset: DatasetKey, record: string) => { const k = `${from}>${to}`; if (!edges.has(k)) edges.set(k, { id: k, from, to, label, source: { dataset, record } }); };
  const row = (r: Omit<AccessRow, 'id'>) => rows.push({ id: String(rows.length), ...r });

  const users = new Map((read('users') ?? []).map((u) => [u.id, u])), groups = read('groups') ?? [], roles = read('roleAssignments') ?? [];
  const sharing = new Map((read('siteSharing') ?? []).filter((s) => s.groupId).map((s) => [s.groupId!, s]));
  node(start.type, raw, start.label, start.detail);
  const space = (g: M365Group) => {
    const n = node('group', g.id, g.displayName, `${groupKind(g)}, ${g.visibility}`), s = sharing.get(g.id);
    if (s) edge(n, node('site', s.siteId, s.siteName, s.siteUrl), 'has site', 'siteSharing', s.siteId);
    return n;
  };
  const everyone = () => node('audience', 'organisation', 'Everyone in the organisation');
  const who = (r: RoleAssignment) => {
    if (r.principalType === 'servicePrincipal') return node('app', r.principalId, r.principalName);
    if (r.principalType === 'group') return node('group', r.principalId, r.principalName, 'Security group');
    const u = users.get(r.principalId); return node(u ? kind(u) : 'user', r.principalId, r.principalName, u?.userPrincipalName);
  };
  const holds = (r: RoleAssignment) => {
    const role = node('role', r.roleId, r.roleName), g = viaGroup(r, roles), p = who(r);
    if (g) { const gn = who(g); edge(p, gn, 'member of', 'roleAssignments', r.id); edge(gn, role, 'holds role', 'roleAssignments', g.id); }
    else edge(p, role, 'holds role', 'roleAssignments', r.id);
    return g ? `Through the group ${g.principalName}` : 'Given directly';
  };
  const spacesGap = () => {
    if (read('groups') === null) { gaps.push('Groups and teams could not be read.'); return; }
    const miss = unread(groups);
    if (miss.length) gaps.push(miss.length === groups.length ? 'This assessment has no list of members. Run a new assessment to see access through teams and groups.' : `The members of ${plural(miss.length, 'group')} could not be stored, so access through ${miss.length === 1 ? 'it' : 'them'} is missing: ${miss.slice(0, 5).map((g) => g.displayName).join(', ')}${miss.length > 5 ? ' and more' : ''}.`);
  };
  const rolesGap = () => { if (read('roleAssignments') === null) gaps.push('Role assignments could not be read.'); };

  if (start.type === 'user' || start.type === 'guest') {
    const u = users.get(raw)!, mine = roles.filter((r) => r.principalId === raw);
    rolesGap(); spacesGap();
    for (const r of mine) { const how = holds(r); row({ start: `role:${r.roleId}`, name: r.roleName, type: 'Role', access: scoped(r), how }); }
    const open: M365Group[] = [];
    for (const g of groups) {
      const owner = g.ownerIds?.includes(raw), member = g.memberIds?.includes(raw);
      if (owner || member) {
        edge(id, space(g), owner ? 'owns' : 'member of', 'groups', g.id);
        row({ start: `group:${g.id}`, name: g.displayName, type: groupKind(g), access: owner ? 'Owner' : 'Member', how: 'Given directly' });
      } else if (g.visibility === 'Public' && start.type === 'user') open.push(g);
    }
    for (const g of open) { const a = everyone(); edge(id, a, 'part of', 'users', raw); edge(a, space(g), 'can open', 'groups', g.id); row({ start: `group:${g.id}`, name: g.displayName, type: groupKind(g), access: 'Can open', how: 'Open to everyone in the organisation' }); }
    if (!u.accountEnabled) notes.push('This account is turned off, so nobody can sign in with it. The access below comes back if it is turned on.');
    const strong = mine.filter((r) => [GLOBAL_ADMIN, SHAREPOINT_ADMIN].includes(r.roleId) && r.scope === '/').map((r) => r.roleName);
    if (strong.length) notes.push(`${[...new Set(strong)].join(' and ')} can give itself access to any SharePoint site, also those not listed here.`);
    const copilot = (read('skus') ?? []).find((s) => /copilot/i.test(s.skuPartNumber) && u.assignedSkuIds.includes(s.skuId));
    if (copilot) notes.push('This person has Copilot, which can use everything the person can open.');
  }

  if (start.type === 'group') {
    const g = groups.find((x) => x.id === raw)!, n = space(g), s = sharing.get(g.id);
    if (unread([g]).length) gaps.push('The members of this group are not in the assessment. Run a new one, or check that members can be read.');
    if (g.visibility === 'Public') { edge(everyone(), n, 'can open', 'groups', g.id); row({ start: null, name: 'Everyone in the organisation', type: 'Audience', access: 'Can open', how: `The ${groupKind(g).toLowerCase()} is public` }); }
    if (s) {
      const site = `site:${s.siteId}`;
      if (s.anonymousItems) { edge(node('audience', 'anyone', 'Anyone with the link'), site, plural(s.anonymousItems, 'item'), 'siteSharing', s.siteId); row({ start: null, name: 'Anyone with the link', type: 'Audience', access: plural(s.anonymousItems, 'item'), how: 'Sharing links on the site' }); }
      if (s.organisationItems) { edge(everyone(), site, plural(s.organisationItems, 'item'), 'siteSharing', s.siteId); row({ start: null, name: 'Everyone in the organisation, with the link', type: 'Audience', access: plural(s.organisationItems, 'item'), how: 'Sharing links on the site' }); }
    } else gaps.push('Sharing links on the site were not read. They need an optional permission.');
    const owners = new Set(g.ownerIds ?? []), ids = [...owners, ...(g.memberIds ?? []).filter((x) => !owners.has(x))];
    const people = ids.map((x) => ({ x, u: users.get(x), owner: owners.has(x) })).sort((a, b) => Number(b.owner) - Number(a.owner) || Number(b.u?.userType === 'Guest') - Number(a.u?.userType === 'Guest') || (a.u?.displayName ?? a.x).localeCompare(b.u?.displayName ?? b.x));
    for (const { x, u, owner } of people) {
      const type = u ? kind(u) : 'user', name = u?.displayName ?? 'Account not in the user list';
      edge(node(type, x, name, u?.userPrincipalName), n, owner ? 'owns' : 'member of', 'groups', g.id);
      row({ start: u ? `${type}:${x}` : null, name, detail: u?.userPrincipalName, type: TYPE[type], access: owner ? 'Owner' : 'Member', how: u && !u.accountEnabled ? 'Given directly, account turned off' : 'Given directly' });
    }
    if (g.ownerIds && !g.ownerIds.length) notes.push('Nobody owns this. Assign two owners who can review the access.');
  }

  if (start.type === 'role') {
    for (const r of roles.filter((x) => x.roleId === raw)) {
      const how = holds(r), k = who(r), n = nodes.get(k)!;
      row({ start: r.principalType === 'group' ? null : (r.principalType === 'user' ? users.has(r.principalId) : true) ? k : null, name: r.principalName, detail: n.detail, type: r.principalType === 'group' ? 'Security group' : TYPE[n.type], access: scoped(r), how });
    }
    if (raw === GLOBAL_ADMIN || raw === SHAREPOINT_ADMIN) notes.push('Everyone with this role can give themselves access to any SharePoint site.');
    notes.push('Roles that people can activate when needed are not included.');
  }

  if (start.type === 'app') {
    const s = (read('servicePrincipals') ?? []).find((x) => x.id === raw)!;
    for (const p of s.applicationPermissions) { edge(id, node('permission', p, p), 'granted', 'servicePrincipals', s.id); row({ start: null, name: p, type: 'Application permission', access: appReach(p), how: 'Works without a signed-in user' }); }
    for (const p of s.tenantWideScopes) { edge(id, node('permission', `${p}:delegated`, `${p} (as the user)`), 'granted', 'servicePrincipals', s.id); row({ start: null, name: p, type: 'Delegated permission', access: 'What the signed-in user can reach', how: 'Approved for all users' }); }
    for (const r of roles.filter((x) => x.principalId === raw)) row({ start: `role:${r.roleId}`, name: r.roleName, type: 'Role', access: scoped(r), how: holds(r) });
    rolesGap();
    if (!s.accountEnabled) notes.push('This application is turned off, so it cannot sign in.');
  }
  return { start, nodes: [...nodes.values()], edges: [...edges.values()], rows, notes, gaps };
}

/** The part of a large answer that can be drawn and read: at most `max` objects of each kind, nearest first. The rows always hold everything. */
export function mapPart(v: Pick<AccessView, 'start' | 'nodes' | 'edges'>, max = 12) {
  const near = new Map<string, string[]>(), link = (a: string, b: string) => { const l = near.get(a); if (l) l.push(b); else near.set(a, [b]); };
  for (const e of v.edges) { link(e.from, e.to); link(e.to, e.from); }
  const kind = new Map(v.nodes.map((n) => [n.id, n.type === 'guest' ? 'user' : n.type])), count = new Map<string, number>();
  const keep = new Set([v.start.id]), queue = [v.start.id];
  // Walking outwards from the start keeps every object connected to it through something that is also drawn.
  for (let i = 0; i < queue.length; i++) for (const n of near.get(queue[i]!) ?? []) {
    const k = kind.get(n)!, c = count.get(k) ?? 0;
    if (!keep.has(n) && c < max) { keep.add(n); queue.push(n); count.set(k, c + 1); }
  }
  return { nodes: v.nodes.filter((n) => keep.has(n.id)), edges: v.edges.filter((e) => keep.has(e.from) && keep.has(e.to)), hidden: v.nodes.length - keep.size };
}
