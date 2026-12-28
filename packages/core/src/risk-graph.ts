import { CONTROL_BY_ID } from './controls';
import { DAY, daysUntil, HIGH_RISK_APP_PERMISSIONS, isInactive, isPrivileged } from './controls/helpers';
import type { AssessmentSettings, DatasetKey, DatasetMap, Datasets, Evidence, Severity } from './types';
import { DEFAULT_SETTINGS } from './types';

export type NodeType = 'user' | 'guest' | 'role' | 'app' | 'permission' | 'group' | 'site' | 'audience';
export interface GraphNode { id: string; type: NodeType; label: string; detail?: string; flags: string[] }
export interface GraphEdge {
  id: string; from: string; to: string; label: string;
  /** Where the relationship was observed. Every edge has one. */
  source: { dataset: DatasetKey; record: string };
}
export interface PriorityFactor { label: string; points: number; reason: string }
export interface RiskChain {
  id: string;
  rule: string;
  title: string;
  why: string;
  nodeIds: string[];
  edgeIds: string[];
  evidence: Evidence[];
  controlIds: string[];
  /** Fixing any one of these removes the combination. */
  breakWith: { controlId: string; action: string }[];
  affectsCopilot: boolean;
  complete: boolean;
  priority: { total: number; factors: PriorityFactor[] };
}
export interface RiskGraph { nodes: GraphNode[]; edges: GraphEdge[]; chains: RiskChain[]; missing: DatasetKey[] }

const BASE: Record<Severity, number> = { critical: 40, high: 30, medium: 20, low: 10 };
const RANK: Severity[] = ['critical', 'high', 'medium', 'low'];

function priority(controlIds: string[], o: { external?: string; control?: string; complete: boolean }) {
  const top = RANK.find((s) => controlIds.some((id) => CONTROL_BY_ID.get(id)?.severity === s)) ?? 'low';
  const factors: PriorityFactor[] = [{ label: 'Severity', points: BASE[top], reason: `The most severe related control is ${top}.` }];
  const extra = Math.min(20, (controlIds.length - 1) * 10);
  if (extra > 0) factors.push({ label: 'Combination', points: extra, reason: `${controlIds.length} weaknesses meet in one place.` });
  if (o.external) factors.push({ label: 'External reach', points: 20, reason: o.external });
  if (o.control) factors.push({ label: 'Privilege', points: 20, reason: o.control });
  if (!o.complete) factors.push({ label: 'Incomplete evidence', points: -10, reason: 'At least one source dataset was only partly collected.' });
  return { total: Math.max(0, Math.min(100, factors.reduce((t, f) => t + f.points, 0))), factors };
}

/**
 * Builds the relationship graph and finds combinations of weaknesses.
 * Only collected records create nodes and edges. If a dataset is missing, the relationships that
 * depend on it are absent and the dataset is listed in `missing`. Nothing is inferred.
 */
/** Joins phrases as a sentence would: a, b and c. */
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);

export function buildRiskGraph(datasets: Datasets, now: Date, settings: AssessmentSettings = DEFAULT_SETTINGS): RiskGraph {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const chains: RiskChain[] = [];
  const missing: DatasetKey[] = [];
  const used = new Set<DatasetKey>(['users', 'mfaRegistration', 'roleAssignments', 'applications', 'servicePrincipals', 'riskyUsers', 'groups', 'siteSharing', 'skus']);

  const read = <K extends DatasetKey>(k: K): DatasetMap[K] | null => {
    const d = datasets[k];
    return (d.status === 'ok' || d.status === 'partial') ? (d.data as DatasetMap[K] | null) : null;
  };
  for (const k of used) if (read(k) === null) missing.push(k);
  const whole = (...keys: DatasetKey[]) => keys.every((k) => datasets[k].status === 'ok');

  const node = (type: NodeType, id: string, label: string, detail?: string, flag?: string) => {
    const key = `${type}:${id}`;
    const cur = nodes.get(key) ?? { id: key, type, label, detail, flags: [] };
    if (flag && !cur.flags.includes(flag)) cur.flags.push(flag);
    nodes.set(key, cur);
    return key;
  };
  const edge = (from: string, to: string, label: string, dataset: DatasetKey, record: string) => {
    const id = `${from}>${to}`;
    if (!edges.has(id)) edges.set(id, { id, from, to, label, source: { dataset, record } });
    return id;
  };

  const users = read('users') ?? [];
  const byId = new Map(users.map((u) => [u.id, u]));
  const mfa = new Map((read('mfaRegistration') ?? []).map((m) => [m.id, m]));
  const risky = new Map((read('riskyUsers') ?? []).filter((r) => ['atRisk', 'confirmedCompromised'].includes(r.riskState) && ['medium', 'high'].includes(r.riskLevel)).map((r) => [r.id, r]));
  const copilotSku = (read('skus') ?? []).find((s) => /copilot/i.test(s.skuPartNumber) && s.enabled > 0);

  /* Privileged identities */
  const held = new Map<string, { roles: string[]; edges: string[]; nodes: string[] }>();
  for (const r of read('roleAssignments') ?? []) {
    if (!isPrivileged(r.roleId) || r.principalType === 'group') continue;
    const u = byId.get(r.principalId);
    if (r.principalType === 'user' && !u) continue;
    const who = r.principalType === 'servicePrincipal'
      ? node('app', r.principalId, r.principalName)
      : node(u!.userType === 'Guest' ? 'guest' : 'user', u!.id, u!.displayName, u!.userPrincipalName);
    const role = node('role', r.roleId, r.roleName);
    const e = edge(who, role, 'holds role', 'roleAssignments', r.id);
    const h = held.get(r.principalId) ?? { roles: [], edges: [], nodes: [who] };
    h.roles.push(r.roleName); h.edges.push(e); h.nodes.push(role);
    held.set(r.principalId, h);
  }
  for (const [id, h] of held) {
    const u = byId.get(id);
    if (!u || !u.accountEnabled) continue;
    const found: { id: string; text: string; ev: Evidence; action: string }[] = [];
    if (mfa.get(id)?.isMfaRegistered === false) found.push({ id: 'PA-002', text: 'has no MFA method', ev: { dataset: 'mfaRegistration', label: 'MFA registered', value: false }, action: 'Register a phishing-resistant method for this administrator.' });
    if (isInactive(u, now, settings.inactiveUserDays)) found.push({ id: 'PA-007', text: 'has not signed in recently', ev: { dataset: 'users', label: 'Last sign-in', value: u.lastSignIn?.slice(0, 10) ?? 'Never' }, action: 'Remove the role from this dormant account.' });
    if (risky.has(id)) found.push({ id: 'ID-004', text: 'is flagged as risky', ev: { dataset: 'riskyUsers', label: 'Risk level', value: risky.get(id)!.riskLevel }, action: 'Investigate and remediate the user risk.' });
    if (u.userType === 'Guest') found.push({ id: 'PA-006', text: 'belongs to another organisation', ev: { dataset: 'users', label: 'User type', value: 'Guest' }, action: 'Remove the role from the guest.' });
    if (u.onPremisesSyncEnabled) found.push({ id: 'PA-004', text: 'is synchronised from on-premises', ev: { dataset: 'users', label: 'Synchronised', value: true }, action: 'Move the role to a cloud-only account.' });
    if (found.length < 2) continue;
    const complete = whole('users', 'roleAssignments', 'mfaRegistration');
    const ids = found.map((f) => f.id);
    nodes.get(h.nodes[0]!)!.flags.push(...ids);
    chains.push({
      id: `admin:${id}`, rule: 'exposed-administrator', title: `${u.displayName} is an exposed administrator`,
      why: `This account holds ${list(h.roles)}. It ${list(found.map((f) => f.text))}. Each weakness makes the others worse, because whoever takes over the account gets the role.`,
      nodeIds: h.nodes, edgeIds: h.edges, controlIds: ids, evidence: [{ dataset: 'roleAssignments', label: 'Roles', value: h.roles.join(', ') }, ...found.map((f) => f.ev)],
      breakWith: found.map((f) => ({ controlId: f.id, action: f.action })), affectsCopilot: false, complete,
      priority: priority(ids, { complete, control: 'The account can change tenant-wide settings.', external: u.userType === 'Guest' ? 'The account is managed by another organisation.' : undefined }),
    });
  }

  /* Applications */
  const regs = new Map((read('applications') ?? []).map((a) => [a.appId, a]));
  for (const s of read('servicePrincipals') ?? []) {
    if (s.microsoftFirstParty || !s.accountEnabled) continue;
    const perms = s.applicationPermissions.filter((p) => HIGH_RISK_APP_PERMISSIONS.has(p));
    if (!perms.length) continue;
    const app = node('app', s.id, s.displayName, s.publisher ?? undefined, 'APP-004');
    const es = perms.map((p) => edge(app, node('permission', p, p), 'granted', 'servicePrincipals', s.id));
    const reg = regs.get(s.appId);
    const found: { id: string; text: string; ev: Evidence; action: string }[] = [];
    if (reg && reg.ownerCount === 0) found.push({ id: 'APP-006', text: 'nobody owns it', ev: { dataset: 'applications', label: 'Owners', value: 0 }, action: 'Assign an owner who can review the permissions.' });
    const long = reg?.credentials.find((c) => c.type === 'secret' && c.startDateTime && daysUntil(c.endDateTime, now) > 0 && (Date.parse(c.endDateTime) - Date.parse(c.startDateTime)) / DAY > 366);
    if (long) found.push({ id: 'APP-005', text: 'its secret is valid for more than a year', ev: { dataset: 'applications', label: 'Secret expires', value: long.endDateTime.slice(0, 10) }, action: 'Replace the secret with a certificate or managed identity.' });
    if (!found.length) continue;
    found.forEach((f) => nodes.get(app)!.flags.push(f.id));
    const complete = whole('applications', 'servicePrincipals');
    const ids = ['APP-004', ...found.map((f) => f.id)];
    const content = perms.some((p) => /^(Mail|Files|Sites)/.test(p));
    chains.push({
      id: `app:${s.id}`, rule: 'weakly-governed-application', title: `${s.displayName} has broad access and weak governance`,
      why: `The application has ${list(perms)}. Also, ${list(found.map((f) => f.text))}. A leaked credential would give tenant-wide access, and it could go unnoticed.`,
      nodeIds: [app, ...perms.map((p) => `permission:${p}`)], edgeIds: es, controlIds: ids,
      evidence: [{ dataset: 'servicePrincipals', label: 'High-impact permissions', value: perms.join(', ') }, ...found.map((f) => f.ev)],
      breakWith: [{ controlId: 'APP-004', action: 'Reduce the permissions to what the application needs.' }, ...found.map((f) => ({ controlId: f.id, action: f.action }))],
      affectsCopilot: false, complete,
      priority: priority(ids, { complete, control: content ? 'The application can read content across the tenant.' : 'The application can change the directory.' }),
    });
  }

  /* Collaboration spaces */
  const sharing = new Map((read('siteSharing') ?? []).filter((s) => s.groupId).map((s) => [s.groupId!, s]));
  for (const g of read('groups') ?? []) {
    const s = sharing.get(g.id);
    const open = g.visibility === 'Public';
    if (!g.guestIds.length && !open && !(s && (s.anonymousItems || s.organisationItems))) continue;
    const grp = node('group', g.id, g.displayName, `${g.visibility}, ${g.memberCount} members`);
    const ns = [grp]; const es: string[] = [];
    for (const gid of g.guestIds) {
      const u = byId.get(gid);
      if (!u) continue;
      const gn = node('guest', gid, u.displayName, u.userPrincipalName);
      ns.push(gn); es.push(edge(gn, grp, 'member of', 'groups', g.id));
    }
    if (open) { const a = node('audience', 'organisation', 'Everyone in the organisation'); ns.push(a); es.push(edge(a, grp, 'can open', 'groups', g.id)); }
    if (s && (s.anonymousItems || s.organisationItems)) {
      const sn = node('site', s.siteId, s.siteName, s.siteUrl);
      ns.push(sn); es.push(edge(grp, sn, 'owns site', 'siteSharing', s.siteId));
      if (s.anonymousItems) { const a = node('audience', 'anyone', 'Anyone with the link', undefined, 'SP-009'); ns.push(a); es.push(edge(a, sn, `${s.anonymousItems} items`, 'siteSharing', s.siteId)); }
      if (s.organisationItems) { const a = node('audience', 'organisation', 'Everyone in the organisation', undefined, 'SP-010'); ns.push(a); es.push(edge(a, sn, `${s.organisationItems} items`, 'siteSharing', s.siteId)); }
    }
    const found: { id: string; text: string; ev: Evidence; action: string }[] = [];
    if (open) found.push({ id: 'SP-007', text: 'everyone in the organisation can open it', ev: { dataset: 'groups', label: 'Visibility', value: 'Public' }, action: 'Make the group private.' });
    if (s?.anonymousItems) found.push({ id: 'SP-009', text: `${s.anonymousItems} items can be opened by anyone with a link`, ev: { dataset: 'siteSharing', label: 'Items with anyone links', value: s.anonymousItems }, action: 'Remove the anyone links.' });
    if (s?.organisationItems) found.push({ id: 'SP-010', text: `${s.organisationItems} items are shared with the whole organisation`, ev: { dataset: 'siteSharing', label: 'Items with organisation links', value: s.organisationItems }, action: 'Replace organisation-wide links with specific people.' });
    if (g.guestIds.length && !g.sensitivityLabel) found.push({ id: 'DG-002', text: `it has ${g.guestIds.length} guests and no sensitivity label`, ev: { dataset: 'groups', label: 'Guests', value: g.guestIds.length }, action: 'Label the group and review its guests.' });
    if (g.ownerCount === 0) found.push({ id: 'SP-008', text: 'nobody owns it', ev: { dataset: 'groups', label: 'Owners', value: 0 }, action: 'Assign two owners.' });
    if (found.length < 2) continue;
    nodes.get(grp)!.flags.push(...found.map((f) => f.id));
    const complete = whole('groups') && (!s || whole('siteSharing'));
    const ids = found.map((f) => f.id);
    const internal = open || !!s?.organisationItems;
    chains.push({
      id: `space:${g.id}`, rule: 'overshared-workspace', title: `${g.displayName} is shared more widely than intended`,
      why: `In this workspace ${list(found.map((f) => f.text))}.${copilotSku && internal ? ' Copilot can use the same content in answers to anyone who has access.' : ''}`,
      nodeIds: [...new Set(ns)], edgeIds: es, controlIds: ids, evidence: found.map((f) => f.ev), breakWith: found.map((f) => ({ controlId: f.id, action: f.action })),
      affectsCopilot: internal, complete,
      priority: priority(ids, { complete, external: g.guestIds.length || s?.anonymousItems ? 'People outside the organisation can reach the content.' : undefined }),
    });
  }

  /* Risky users with Copilot */
  if (copilotSku) {
    for (const r of risky.values()) {
      const u = byId.get(r.id);
      if (!u?.accountEnabled || held.has(r.id) || !u.assignedSkuIds.includes(copilotSku.skuId)) continue;
      const un = node('user', u.id, u.displayName, u.userPrincipalName, 'ID-004');
      const weak = mfa.get(u.id)?.isMfaRegistered === false;
      const complete = whole('users', 'riskyUsers', 'skus');
      const ids = weak ? ['ID-004', 'ID-001'] : ['ID-004'];
      chains.push({
        id: `copilot:${u.id}`, rule: 'risky-copilot-user', title: `${u.displayName} is at risk and has Copilot`,
        why: `Entra ID Protection rates this user at ${r.riskLevel} risk${weak ? ', the user has no MFA method' : ''}, and the account has a Copilot licence. An intruder could search everything the user can reach by asking questions.`,
        nodeIds: [un], edgeIds: [], controlIds: ids,
        evidence: [{ dataset: 'riskyUsers', label: 'Risk level', value: r.riskLevel }, { dataset: 'users', label: 'Copilot licence', value: true }],
        breakWith: [{ controlId: 'ID-004', action: 'Investigate and remediate the user risk.' }], affectsCopilot: true, complete,
        priority: priority(ids, { complete }),
      });
    }
  }

  for (const nd of nodes.values()) nd.flags = [...new Set(nd.flags)];
  chains.sort((a, b) => b.priority.total - a.priority.total || a.title.localeCompare(b.title));
  return { nodes: [...nodes.values()], edges: [...edges.values()], chains, missing };
}

/** Which single control would break the most risk combinations. */
export function fixLeverage(chains: RiskChain[]) {
  const map = new Map<string, RiskChain[]>();
  for (const c of chains) for (const b of c.breakWith) map.set(b.controlId, [...(map.get(b.controlId) ?? []), c]);
  return [...map].map(([controlId, hit]) => ({ controlId, chains: hit.length, points: hit.reduce((t, c) => t + c.priority.total, 0) }))
    .sort((a, b) => b.points - a.points || a.controlId.localeCompare(b.controlId));
}
