import { ACCOUNT_KINDS, appReview, emergencyAccess, signInProtection, HIGH_RISK_APP_PERMISSIONS, isInactive, isPrivileged, policiesToTurnOn, policyReview, policyText, roleReview, samePeople, secrets, sharedAdmins, signInMethods, waysAround } from '@lantern/core';
import { PageHeader } from '@lantern/ui';
import { type Column, DataTable, type Row } from '@/components/data-table';
import { EmergencyView } from '@/components/emergency-view';
import { MethodsView } from '@/components/methods-view';
import { PolicyIssues } from '@/components/policy-issues';
import { RoleAdvicePanel } from '@/components/role-advice';
import { SamePeopleView } from '@/components/same-people';
import { SecretsView } from '@/components/secrets-view';
import { SharedAdminsPanel } from '@/components/shared-admins';
import { ProtectionView } from '@/components/protection-view';
import { AppReviewView } from '@/components/app-review-view';
import { AroundView } from '@/components/around-view';
import { DataGaps, day, Tabs } from '@/components/shared';
import { TurnOnList, TurnOnView } from '@/components/turn-on-view';
import { loadTenant, NoAssessment } from '@/server/view';
import type { DatasetKey } from '@lantern/core';

const MAX = 5000;
const yes = (b: boolean) => (b ? 'Yes' : 'No');
const YN = { Yes: 'good', No: 'high' } as const;
export const metadata = { title: 'Identity' };
export default async function Identity({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string; q?: string; policy?: string }> }) {
  const v = await loadTenant(params), sp = await searchParams, d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const users = d.users.data ?? [], mfa = new Map((d.mfaRegistration.data ?? []).map((m) => [m.id, m])), roles = d.roleAssignments.data ?? [], sps = (d.servicePrincipals.data ?? []).filter((s) => !s.microsoftFirstParty);
  const held = new Map<string, string[]>(); for (const r of roles) held.set(r.principalId, [...(held.get(r.principalId) ?? []), r.roleName]);
  const idle = (u: (typeof users)[number]) => isInactive(u, v.now, v.settings.inactiveUserDays);
  const state = (u: (typeof users)[number]) => (!u.accountEnabled ? 'Disabled' : u.externalUserState === 'PendingAcceptance' ? 'Invited' : idle(u) ? 'Inactive' : 'Active');
  const reg = (id: string) => (mfa.has(id) ? yes(mfa.get(id)!.isMfaRegistered) : null);
  const person: Column[] = [{ key: 'name', label: 'Name' }, { key: 'state', label: 'State', kind: 'pill', filter: true, tones: { Active: 'good', Inactive: 'medium', Invited: 'low' } }, { key: 'mfa', label: 'MFA registered', kind: 'pill', filter: true, tones: YN }, { key: 'last', label: 'Last sign-in', kind: 'date' }, { key: 'roles', label: 'Roles', kind: 'tags', hideOnMobile: true }];
  if (users.some((u) => u.kind)) person.splice(1, 0, { key: 'kind', label: 'Used as', filter: true });
  const people = (list: typeof users): Row[] => list.map((u) => ({ id: u.id, href: reach(u), sub: u.userPrincipalName, cells: { name: u.displayName, kind: u.kind ? ACCOUNT_KINDS[u.kind].label : 'Person', state: state(u), mfa: reg(u.id), last: u.lastSignIn === undefined ? 'Not readable' : day(u.lastSignIn), roles: held.get(u.id) ?? [] } }));
  const reach = (u: (typeof users)[number]) => `${v.base}/graph?view=access&from=${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}`;
  const policies = policyReview(d, v.now);
  const admins = roleReview(d, v.now, v.settings.inactiveUserDays);
  const shared = sharedAdmins(d, v.now);
  const views: Record<string, { label: string; keys: DatasetKey[]; columns: Column[]; rows: Row[] }> = {
    users: { label: 'Users', keys: ['users', 'mfaRegistration'], columns: person, rows: people(users.filter((u) => u.userType === 'Member')) },
    guests: { label: 'Guests', keys: ['users'], columns: person.filter((c) => c.key !== 'mfa'), rows: people(users.filter((u) => u.userType === 'Guest')) },
    inactive: { label: 'Inactive', keys: ['users'], columns: [...person.slice(0, 1), { key: 'type', label: 'Type', filter: true }, { key: 'last', label: 'Last sign-in', kind: 'date' }, { key: 'licences', label: 'Licences', kind: 'number' }], rows: users.filter((u) => u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && idle(u)).map((u) => ({ id: u.id, sub: u.userPrincipalName, cells: { name: u.displayName, type: u.userType, last: day(u.lastSignIn), licences: u.assignedSkuIds.length } })) },
    privileged: { label: 'Privileged', keys: ['roleAssignments', 'users', 'mfaRegistration'], columns: [{ key: 'name', label: 'Name' }, { key: 'advice', label: 'Advice', kind: 'pill', filter: true, tones: { 'Remove now': 'critical', 'Ask first': 'high', 'Smaller role': 'medium', 'Own admin account': 'low' } }, { key: 'why', label: 'Why', wide: true }, { key: 'roles', label: 'Roles', kind: 'tags', filter: true }, { key: 'mfa', label: 'MFA registered', kind: 'pill', filter: true, tones: YN }, { key: 'strong', label: 'Passwordless', kind: 'pill', filter: true, tones: YN }, { key: 'source', label: 'Source', filter: true }, { key: 'last', label: 'Last sign-in', kind: 'date' }], rows: (admins?.rows ?? []).map((r) => ({ id: r.id, href: `${v.base}/graph?view=access&from=${r.start}`, sub: r.email, cells: { name: r.name, advice: r.advice, why: r.why, roles: r.roles, mfa: reg(r.id), strong: mfa.has(r.id) ? yes(mfa.get(r.id)!.isPasswordlessCapable) : null, source: r.synced ? 'On-premises' : 'Cloud', last: r.last === undefined ? 'Not readable' : day(r.last) } })) },
    roles: { label: 'Roles', keys: ['roleAssignments'], columns: [{ key: 'role', label: 'Role' }, { key: 'level', label: 'Level', kind: 'pill', filter: true, tones: { Privileged: 'high' } }, { key: 'count', label: 'Assignments', kind: 'number' }, { key: 'who', label: 'Held by', kind: 'tags' }], rows: [...new Set(roles.map((r) => r.roleId))].map((id) => { const x = roles.filter((r) => r.roleId === id); return { id, cells: { role: x[0]!.roleName, level: isPrivileged(id) ? 'Privileged' : 'Standard', count: x.length, who: x.map((r) => r.principalName) } }; }) },
    access: { label: 'Policies', keys: ['caPolicies', 'policyGroups', 'users', 'roleAssignments'], columns: [{ key: 'name', label: 'Policy' }, { key: 'does', label: 'What it does', wide: true }, { key: 'state', label: 'State', kind: 'pill', filter: true, tones: { On: 'good', 'Report-only': 'medium' } }, { key: 'reaches', label: 'Accounts', kind: 'number' }, { key: 'out', label: 'Exceptions', kind: 'number' }], rows: (policies?.rows ?? []).map((p) => ({ id: p.id, cells: { name: p.name, does: p.does, state: p.state, reaches: p.reaches, out: p.reaches === null ? null : p.out.length } })) },
    apps: { label: 'Apps', keys: ['servicePrincipals'], columns: [{ key: 'name', label: 'Application' }, { key: 'publisher', label: 'Publisher', hideOnMobile: true }, { key: 'impact', label: 'Impact', kind: 'pill', filter: true, tones: { High: 'high' } }, { key: 'app', label: 'Application permissions', kind: 'tags' }, { key: 'scopes', label: 'Tenant-wide scopes', kind: 'tags', hideOnMobile: true }], rows: sps.map((s) => ({ id: s.id, cells: { name: s.displayName, publisher: s.publisher, impact: s.applicationPermissions.some((p) => HIGH_RISK_APP_PERMISSIONS.has(p)) ? 'High' : 'Normal', app: s.applicationPermissions, scopes: s.tenantWideScopes } })) },
    risky: { label: 'Risky', keys: ['riskyUsers'], columns: [{ key: 'name', label: 'Account' }, { key: 'level', label: 'Risk', kind: 'pill', filter: true, tones: { high: 'critical', medium: 'medium' } }, { key: 'state', label: 'State', filter: true }, { key: 'at', label: 'Updated', kind: 'date' }], rows: (d.riskyUsers.data ?? []).map((r) => ({ id: r.id, cells: { name: r.userPrincipalName, level: r.riskLevel, state: r.riskState, at: day(r.riskLastUpdated) } })) },
  };
  const review = appReview(d, v.now, v.settings.inactiveUserDays), reviewing = sp.view === 'app-review';
  const items = Object.entries(views).map(([k, x]) => ({ key: k, label: x.label, count: x.rows.length }));
  items.splice(items.findIndex((i) => i.key === 'apps') + 1, 0, { key: 'app-review', label: 'App review', count: review?.rows.length ?? 0 });
  const protection = signInProtection(d), protecting = sp.view === 'protection';
  items.splice(items.findIndex((i) => i.key === 'access') + 1, 0, { key: 'protection', label: 'Not protected', count: protection ? protection.rows.length - protection.count.Protected : 0 });
  const around = waysAround(d, v.now, v.settings.inactiveUserDays), circling = sp.view === 'around';
  items.splice(items.findIndex((i) => i.key === 'protection') + 1, 0, { key: 'around', label: 'Ways around', count: around?.groups.filter((g) => g.level !== 'Low').length ?? 0 });
  const methods = signInMethods(d, v.now, v.settings.inactiveUserDays, v.lang), asking = sp.view === 'methods';
  items.splice(items.findIndex((i) => i.key === 'access'), 0, { key: 'methods', label: 'MFA methods', count: methods?.asks.reduce((t, a) => t + a.people.length, 0) ?? 0 });
  const keys = secrets(d, v.now, v.settings, v.lang), renewing = sp.view === 'credentials';
  items.splice(items.findIndex((i) => i.key === 'app-review') + 1, 0, { key: 'credentials', label: 'Secrets', count: keys?.rows.length ?? 0 });
  const several = samePeople(d, v.now, v.settings.inactiveUserDays), pairing = sp.view === 'several';
  items.splice(items.findIndex((i) => i.key === 'inactive') + 1, 0, { key: 'several', label: 'Several accounts', count: several?.rows.length ?? 0 });
  const key = sp.view && Object.hasOwn(views, sp.view) ? sp.view : 'users', view = views[key]!;
  const waiting = key === 'access' ? policiesToTurnOn(d, v.now, v.settings.inactiveUserDays, v.lang) : [], chosen = waiting.find((t) => t.id === sp.policy);
  return (
    <>
      <PageHeader title="Identity" lead="Accounts, roles, sign-in protection and applications, as collected in the latest assessment." />
      <Tabs base={`${v.base}/identity`} current={circling ? 'around' : renewing ? 'credentials' : pairing ? 'several' : asking ? 'methods' : protecting ? 'protection' : reviewing ? 'app-review' : key} items={items} />
      {circling ? <><DataGaps a={v.latest.assessment} keys={['caPolicies', 'policyGroups', 'groups', 'users', 'roleAssignments', 'servicePrincipals']} /><AroundView around={around} base={v.base} /></> : renewing ? <><DataGaps a={v.latest.assessment} keys={['applications', 'appSignIns', 'users']} /><SecretsView secrets={keys} base={v.base} warn={v.settings.credentialWarningDays} /></> : pairing ? <><DataGaps a={v.latest.assessment} keys={['users', 'roleAssignments', 'groups']} /><SamePeopleView people={several} base={v.base} /></> : asking ? <><DataGaps a={v.latest.assessment} keys={['users', 'mfaRegistration', 'roleAssignments']} /><MethodsView methods={methods} base={v.base} /></> : protecting ? <><DataGaps a={v.latest.assessment} keys={['users', 'caPolicies', 'policyGroups', 'securityDefaults', 'roleAssignments', 'mfaRegistration']} /><ProtectionView protection={protection} base={v.base} /></> : reviewing ? <><DataGaps a={v.latest.assessment} keys={['servicePrincipals', 'appSignIns', 'applications', 'roleAssignments']} /><AppReviewView review={review} base={v.base} inactiveDays={v.settings.inactiveUserDays} /></> : <>
      <DataGaps a={v.latest.assessment} keys={view.keys} />
      {chosen ? <TurnOnView policy={chosen} does={policies?.rows.find((p) => p.id === chosen.id)?.does ?? null} base={v.base} /> : <>
      {view.rows.length > MAX && <p className="mb-2 text-sm text-ink-2">Showing the first {MAX.toLocaleString('en-US')} of {view.rows.length.toLocaleString('en-US')}.</p>}
      {key === 'privileged' && <EmergencyView access={emergencyAccess(d, v.now)} base={v.base} />}
      {key === 'privileged' && shared && <SharedAdminsPanel shared={shared} base={v.base} />}
      {key === 'privileged' && admins && <RoleAdvicePanel review={admins} />}
      {key === 'access' && policies && policies.rows.length > 0 && <PolicyIssues review={policies} text={policyText(v.c.tenant.name, day(v.now)!, policies)} />}
      {waiting.length > 0 && <TurnOnList policies={waiting} base={v.base} />}
      <DataTable key={key + (sp.q ?? '')} name={`identity-${key}`} columns={view.columns} rows={view.rows.slice(0, MAX)} initialQuery={sp.q ?? ''} />
      </>}
      </>}
    </>
  );
}
