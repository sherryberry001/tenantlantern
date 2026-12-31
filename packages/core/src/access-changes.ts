import { mailChanges } from './mail-changes';
import { policyDiff } from './policy-review';
import { settingChanges, sharingSettings, userSettings } from './tenant-settings';
import { ACTS, auditLookup, changedBy, type ChangedBy, LOG_DAYS } from './who-changed';
import { settingUndo, type Undo } from './undo';
import type { AppCredential, CaPolicy, DatasetKey, DatasetMap, Datasets, DirectoryChange, DirectoryUser, M365Group, RoleAssignment, ServicePrincipal, Severity } from './types';

export interface AccessChange {
  id: string;
  /** How soon someone should look at it. A change is not a problem by itself. */
  priority: Severity;
  what: string; who: string; detail: string;
  /** Set when the object can be opened in the access view. */
  start: string | null;
  /** Set when another page shows the object. */
  page?: 'email';
  /** Who did it, from the audit log. null when the log does not say. Missing when the log was not read. */
  by?: ChangedBy | null;
  /** What is needed to put it back. Only for high priority. */
  undo?: Undo;
}
export interface AccessChanges { changes: AccessChange[]; gaps: string[]; /** Whether the audit log was read, and what limits it. */ log: { read: boolean; note: string | null } }

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const some = (xs: string[]) => xs.slice(0, 4).join(', ') + (xs.length > 4 ? ` and ${xs.length - 4} more` : '');
const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3 };
const LABEL: Partial<Record<DatasetKey, string>> = { users: 'Accounts', roleAssignments: 'Roles', groups: 'Teams and groups', servicePrincipals: 'Application permissions', applications: 'Application credentials', caPolicies: 'Conditional Access policies', mfaRegistration: 'MFA registration', mailDomains: 'Email domains', authorizationPolicy: 'Settings for users and guests', securityDefaults: 'Security defaults', sharepointSettings: 'SharePoint settings' };
/** Limits of the collector. A partial list shorter than this lacks details, not objects. */
const FULL_BELOW: Partial<Record<DatasetKey, number>> = { users: 50_000, groups: 1_000 };

/**
 * Compares the evidence of two assessments. An object that is missing from an incomplete list is never
 * called removed, and one that is missing from an incomplete earlier list is never called new.
 */
export function accessChanges(before: Datasets, after: Datasets): AccessChanges {
  const out: AccessChange[] = [], gaps: string[] = [];
  const add = (priority: Severity, what: string, who: string, detail: string, start: string | null = null, by: DirectoryChange[] = [], undo?: Undo) => out.push({ id: String(out.length), priority, what, who, detail, start, ...(log ? { by: changedBy(by, after) } : {}), ...(undo && priority === 'high' ? { undo } : {}) });
  const list = <K extends DatasetKey>(d: Datasets, k: K): { data: DatasetMap[K]; full: boolean } | null => {
    const x = d[k], data = x?.data as DatasetMap[K] | null | undefined;
    if (!data || !['ok', 'partial'].includes(x.status)) return null;
    return { data, full: x.status === 'ok' || (Array.isArray(data) && data.length < (FULL_BELOW[k] ?? 0)) };
  };
  const log = list(after, 'directoryChanges'), find = auditLookup(log?.data ?? []);
  /** Events since the earlier assessment read this kind of data. */
  const did = (k: DatasetKey, acts: string[][], ...ids: string[]) => find(acts, before[k]?.collectedAt, ...ids);
  const pair = <K extends DatasetKey>(k: K) => {
    const b = list(before, k), a = list(after, k);
    if (!b || !a) { gaps.push(`${LABEL[k]} could not be compared, because they were not read in both assessments.`); return null; }
    if (!b.full || !a.full) gaps.push(`${LABEL[k]} were only partly read, so some changes can be missing.`);
    return { b: b.data, a: a.data, canAdd: b.full, canRemove: a.full };
  };
  const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));

  const users = pair('users'), was = byId(users?.b ?? []), is = byId(users?.a ?? []);
  const person = (id: string) => is.get(id) ?? was.get(id), name = (id: string) => person(id)?.displayName ?? 'Account not in the user list';
  const ref = (id: string) => { const u = is.get(id); return u ? `${u.userType === 'Guest' ? 'guest' : 'user'}:${id}` : null; }, guest = (id: string) => person(id)?.userType === 'Guest';
  const fresh = new Set<string>(), gone = new Set<string>();
  if (users) { if (users.canAdd) for (const id of is.keys()) if (!was.has(id)) fresh.add(id); if (users.canRemove) for (const id of was.keys()) if (!is.has(id)) gone.add(id); }

  const groups = pair('groups'), gb = byId(groups?.b ?? []), ga = byId(groups?.a ?? []), inTeams = (gs: Iterable<M365Group>, id: string) => [...gs].filter((g) => g.memberIds?.includes(id) || g.ownerIds?.includes(id)).map((g) => g.displayName);
  const placed = (gs: Iterable<M365Group>, id: string, verb: string) => { const t = groups ? inTeams(gs, id) : []; return t.length ? `${verb} ${some(t)}` : ''; };

  const describe = (u: DirectoryUser, more: string) => [u.userPrincipalName, more].filter(Boolean).join('. ');
  for (const id of fresh) { const u = is.get(id)!, g = u.userType === 'Guest'; add(g ? 'medium' : 'low', g ? 'New guest' : 'New account', u.displayName, describe(u, placed(ga.values(), id, 'Is in')), ref(id), did('users', ACTS.accountNew, id)); }
  for (const id of gone) { const u = was.get(id)!; add('low', u.userType === 'Guest' ? 'Guest removed' : 'Account removed', u.displayName, describe(u, placed(gb.values(), id, 'Was in')), null, did('users', ACTS.accountGone, id)); }
  for (const [id, u] of is) {
    const o = was.get(id); if (!o) continue;
    const state = () => did('users', ACTS.accountState, id);
    if (!o.accountEnabled && u.accountEnabled) add('medium', 'Account turned on', u.displayName, describe(u, placed(ga.values(), id, 'Is in')), ref(id), state());
    if (o.accountEnabled && !u.accountEnabled) add('low', 'Account turned off', u.displayName, describe(u, ''), ref(id), state());
    if (o.userType !== u.userType) add('medium', u.userType === 'Guest' ? 'Member became guest' : 'Guest became member', u.displayName, describe(u, ''), ref(id), did('users', ACTS.accountKind, id));
  }

  const roles = pair('roleAssignments');
  if (roles) {
    const key = (r: RoleAssignment) => `${r.principalId}|${r.roleId}|${r.scope}`, b = new Map(roles.b.map((r) => [key(r), r])), a = new Map(roles.a.map((r) => [key(r), r]));
    const text = (r: RoleAssignment) => `${r.roleName}${r.scope === '/' ? '' : ', for a part of the tenant'}`, start = (r: RoleAssignment) => (r.principalType === 'user' ? ref(r.principalId) : null) ?? `role:${r.roleId}`;
    if (roles.canAdd) for (const [k, r] of a) if (!b.has(k)) add(/reader/i.test(r.roleName) ? 'medium' : 'high', 'Role given', r.principalName, text(r), start(r), did('roleAssignments', ACTS.roleNew, r.principalId, r.roleId), { kind: 'role', principal: r.principalId, type: r.principalType, role: r.roleId, scope: r.scope, viaGroup: r.id.includes(':') });
    if (roles.canRemove) for (const [k, r] of b) if (!a.has(k)) add('low', 'Role removed', r.principalName, text(r), r.principalType === 'user' ? ref(r.principalId) : null, did('roleAssignments', ACTS.roleGone, r.principalId, r.roleId));
  }

  if (groups) {
    let hidden = 0;
    if (groups.canAdd) for (const [id, g] of ga) if (!gb.has(id)) add(g.visibility === 'Public' ? 'medium' : 'low', g.isTeam ? 'New team' : 'New group', g.displayName, `${g.visibility === 'Public' ? 'Open to everyone in the organisation. ' : ''}${plural(g.memberCount, 'member')}, ${plural(g.guestIds.length, 'guest')}`, `group:${id}`, did('groups', ACTS.groupNew, id));
    if (groups.canRemove) for (const [id, g] of gb) if (!ga.has(id)) add('low', g.isTeam ? 'Team removed' : 'Group removed', g.displayName, `Had ${plural(g.memberCount, 'member')}`, null, did('groups', ACTS.groupGone, id));
    for (const [id, g] of ga) {
      const o = gb.get(id), start = `group:${id}`; if (!o) continue;
      if (o.visibility !== 'Public' && g.visibility === 'Public') add('high', 'Opened to everyone', g.displayName, `Was private. ${plural(g.memberCount, 'member')}`, start, did('groups', ACTS.groupOpen, id), { kind: 'groupOpen', group: id });
      if (o.visibility === 'Public' && g.visibility !== 'Public') add('low', 'Made private', g.displayName, 'Was open to everyone in the organisation', start, did('groups', ACTS.groupOpen, id));
      if (!o.memberIds || !o.ownerIds || !g.memberIds || !g.ownerIds) { hidden++; continue; }
      const place = (x: M365Group, u: string) => (x.ownerIds!.includes(u) ? 'owner' : x.memberIds!.includes(u) ? 'member' : null);
      for (const u of new Set([...o.memberIds, ...o.ownerIds, ...g.memberIds, ...g.ownerIds])) {
        const x = place(o, u), y = place(g, u);
        // New and removed accounts have one row of their own, which names their teams.
        if (x === y || fresh.has(u) || gone.has(u)) continue;
        if (!x) add(guest(u) ? 'medium' : y === 'owner' ? 'medium' : 'low', guest(u) ? 'Guest joined' : y === 'owner' ? 'Owner added' : 'Member joined', name(u), g.displayName, ref(u) ?? start, did('groups', y === 'owner' ? ACTS.ownerNew : ACTS.memberNew, u, id));
        else if (!y) add('low', guest(u) ? 'Guest left' : x === 'owner' ? 'Owner left' : 'Member left', name(u), g.displayName, ref(u) ?? start, did('groups', x === 'owner' ? ACTS.ownerGone : ACTS.memberGone, u, id));
        else add(y === 'owner' ? 'medium' : 'low', y === 'owner' ? 'Member became owner' : 'Owner became member', name(u), g.displayName, ref(u) ?? start, did('groups', y === 'owner' ? ACTS.ownerNew : ACTS.ownerOnlyGone, u, id));
      }
      if (o.ownerIds.length && !g.ownerIds.length) add('medium', 'Lost its last owner', g.displayName, 'Nobody can review who has access', start, did('groups', ACTS.ownerOnlyGone, id));
    }
    if (hidden) gaps.push(`${plural(hidden, 'group')} had no member list in one of the assessments, so changes in who belongs to ${hidden === 1 ? 'it' : 'them'} are not shown.`);
  }

  const sps = pair('servicePrincipals'), spNow = byId(sps?.a ?? []), reach = (s: ServicePrincipal) => s.applicationPermissions.length + s.tenantWideScopes.length;
  if (sps) {
    const b = byId(sps.b), diff = (x: string[], y: string[]) => y.filter((p) => !x.includes(p));
    for (const s of sps.a) {
      const o = b.get(s.id); if (s.microsoftFirstParty || (!o && !sps.canAdd)) continue;
      const start = reach(s) ? `app:${s.id}` : null, own = diff(o?.applicationPermissions ?? [], s.applicationPermissions), user = diff(o?.tenantWideScopes ?? [], s.tenantWideScopes);
      if (own.length) add('high', o ? 'Application got more access' : 'New application with access', s.displayName, `Without a signed-in user: ${some(own)}`, start, did('servicePrincipals', ACTS.appAccess, s.id), { kind: 'app', app: s.id, permissions: own });
      if (user.length) add('medium', o ? 'Application got more access' : 'New application with access', s.displayName, `For all users: ${some(user)}`, start, did('servicePrincipals', ACTS.appScope, s.id));
      if (!o) continue;
      const less = [...diff(s.applicationPermissions, o.applicationPermissions), ...diff(s.tenantWideScopes, o.tenantWideScopes)];
      if (less.length) add('low', 'Application lost access', s.displayName, some(less), start, did('servicePrincipals', ACTS.appLess, s.id));
      if (!o.accountEnabled && s.accountEnabled) add('medium', 'Application turned on', s.displayName, reach(s) ? some([...s.applicationPermissions, ...s.tenantWideScopes]) : 'No permissions for the whole tenant', start, did('servicePrincipals', ACTS.appOn, s.id));
    }
    if (sps.canRemove) for (const o of sps.b) if (!o.microsoftFirstParty && reach(o) && !spNow.has(o.id)) add('low', 'Application removed', o.displayName, some([...o.applicationPermissions, ...o.tenantWideScopes]), null, did('servicePrincipals', ACTS.appGone, o.id));
  }
  const apps = pair('applications');
  if (apps) {
    const b = byId(apps.b), sp = new Map((sps?.a ?? []).map((s) => [s.appId, s])), say = (c: AppCredential[]) => c.map((k) => `${k.type}, valid to ${k.endDateTime.slice(0, 10)}`);
    for (const x of apps.a) { const o = b.get(x.id), s = sp.get(x.appId); if (!o) continue; const c = x.credentials.filter((k) => !o.credentials.some((y) => y.keyId === k.keyId)); if (c.length) add(s?.applicationPermissions.length ? 'high' : 'medium', 'New application credential', x.displayName, some(say(c)), s && reach(s) ? `app:${s.id}` : null, did('applications', ACTS.credential, x.id), { kind: 'credential', app: x.id, keys: c.map((k) => ({ id: k.keyId, type: k.type })) }); }
  }

  const ca = pair('caPolicies');
  if (ca) {
    const b = byId(ca.b), a = byId(ca.a), on = (p: CaPolicy) => p.state === 'enabled';
    const inGroups = { b: byId(list(before, 'policyGroups')?.data ?? []), a: byId(list(after, 'policyGroups')?.data ?? []) };
    const except = (u: string[], g: string[]) => [u.length ? some(u.map((x) => (person(x) ? name(x) : 'an account without a known name'))) : '', g.length ? some(g.map((x) => inGroups.a.get(x)?.displayName ?? inGroups.b.get(x)?.displayName ?? 'a group without a known name')) : ''].filter(Boolean).join(', ');
    const STATE: Record<CaPolicy['state'], string> = { enabled: 'on', disabled: 'off', enabledForReportingButNotEnforced: 'report-only' };
    if (ca.canAdd) for (const p of ca.a) if (!b.has(p.id)) add('low', 'New policy', p.displayName, `Is ${STATE[p.state]}`, null, did('caPolicies', ACTS.policyNew, p.id));
    if (ca.canRemove) for (const p of ca.b) if (!a.has(p.id)) add(on(p) ? 'high' : 'low', 'Policy removed', p.displayName, `Was ${STATE[p.state]}`, null, did('caPolicies', ACTS.policyGone, p.id), { kind: 'policyGone', policy: p.id });
    for (const p of ca.a) {
      const o = b.get(p.id); if (!o) continue;
      const rows = out.length, edit = () => did('caPolicies', ACTS.policyEdit, p.id), label = (x: string) => (person(x) ? name(x) : 'an account without a known name');
      if (o.state !== p.state) add(on(o) ? 'high' : 'low', on(p) ? 'Policy turned on' : on(o) ? 'Policy no longer enforced' : 'Policy changed state', p.displayName, `From ${STATE[o.state]} to ${STATE[p.state]}`, null, edit(), { kind: 'policyOff', policy: p.id });
      const u = p.excludeUsers.filter((x) => !o.excludeUsers.includes(x)), g = p.excludeGroups.filter((x) => !o.excludeGroups.includes(x));
      if (on(p)) for (const id of p.excludeGroups) {
        const x = inGroups.b.get(id), y = inGroups.a.get(id), more = x?.memberIds && y?.memberIds?.filter((m) => !x.memberIds!.includes(m));
        if (more && more.length && !g.includes(id)) add('high', 'New exception in a policy', p.displayName, `${some(more.map(label))}, through ${y!.displayName}`, null, more.flatMap((m) => did('policyGroups', ACTS.memberNew, m, id)), { kind: 'exceptionGroup', group: id, users: more });
      }
      if (u.length || g.length) add(on(p) ? 'high' : 'medium', 'New exception in a policy', p.displayName, except(u, g), null, edit(), { kind: 'exception', policy: p.id, users: u, groups: g });
      const back = [o.excludeUsers.filter((x) => !p.excludeUsers.includes(x)), o.excludeGroups.filter((x) => !p.excludeGroups.includes(x))] as const;
      if (back[0].length || back[1].length) add('low', 'Exception removed from a policy', p.displayName, except(...back), null, edit());
      const d = policyDiff(before, o, after, p);
      if (d) add(d.weaker && on(p) ? 'high' : 'medium', 'Policy settings changed', p.displayName, d.text, null, edit(), { kind: 'policyEdit', policy: p.id });
      // The date moved, but everything Lantern reads is the same.
      else if (out.length === rows && o.displayName === p.displayName && o.changed && p.changed && o.changed !== p.changed) add('medium', 'Policy settings changed', p.displayName, 'Someone saved it. What Lantern reads is the same, so look at places, devices and filters.', null, edit());
    }
  }

  const mfa = pair('mfaRegistration');
  if (mfa) { const b = byId(mfa.b); for (const m of mfa.a) if (b.get(m.id)?.isMfaRegistered && !m.isMfaRegistered) add(m.isAdmin ? 'high' : 'medium', 'No longer has MFA', person(m.id)?.displayName ?? m.userPrincipalName, m.isAdmin ? 'Has an administrator role' : m.userPrincipalName, ref(m.id), did('mfaRegistration', ACTS.mfaGone, m.id), { kind: 'mfa', user: m.id }); }

  const setting = (rows: ReturnType<typeof settingChanges>, acts: string[][] | null) => { for (const s of rows) add(s.priority, 'Tenant setting changed', s.name, s.detail, null, acts ? did(s.dataset, acts) : [], settingUndo(s.name, before)); };
  const rules = pair('authorizationPolicy'), standard = pair('securityDefaults'), sharing = pair('sharepointSettings');
  if (rules) setting(settingChanges('authorizationPolicy', userSettings(rules.b), userSettings(rules.a)), ACTS.userSettings);
  if (standard && standard.b.isEnabled !== standard.a.isEnabled) add(standard.a.isEnabled ? 'low' : 'high', 'Tenant setting changed', 'Security defaults', standard.a.isEnabled ? 'Was: Off. Now: On.' : 'Was: On. Now: Off. Conditional Access has to ask for MFA instead.', null, did('securityDefaults', ACTS.securityDefaults), settingUndo('Security defaults', before));
  // The audit log in Entra ID does not have SharePoint settings.
  if (sharing) setting(settingChanges('sharepointSettings', sharingSettings(sharing.b), sharingSettings(sharing.a)), null);

  const mail = pair('mailDomains');
  if (mail) for (const m of mailChanges(mail.b, after, mail.canAdd, mail.canRemove)) out.push({ id: String(out.length), ...m, start: null, page: 'email', ...(log ? { by: null } : {}) });

  out.sort((x, y) => RANK[x.priority] - RANK[y.priority] || x.what.localeCompare(y.what) || x.who.localeCompare(y.who) || x.detail.localeCompare(y.detail));
  const from = Date.parse(before.organisation?.collectedAt ?? ''), to = Date.parse(after.organisation?.collectedAt ?? ''), short = to - from > LOG_DAYS * 86_400_000;
  return { changes: out, gaps, log: { read: !!log, note: !log ? null : !log.full ? 'There were more events than Lantern reads, so the oldest are missing.' : short ? `Lantern reads the last ${LOG_DAYS} days of the log, and these assessments are further apart.` : null } };
}
