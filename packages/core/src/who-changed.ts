import type { Datasets, DirectoryChange } from './types';

/** How many days of the audit log are asked for. Microsoft keeps 30 with Entra ID P1, and 7 without. */
export const LOG_DAYS = 29;
/** For these the log also has to say that the right property changed, since they cover much else. */
const ONLY_WITH: Record<string, string[]> = { 'Update user': ['AccountEnabled', 'UserType'], 'Update group': ['IsPublic'], 'Update service principal': ['AccountEnabled'] };
/** Each step is tried in order. The first one holds the best answer to who did it. */
export const ACTS = {
  accountNew: [['Invite external user'], ['Add user']], accountGone: [['Delete user'], ['Hard Delete user']],
  accountState: [['Enable account', 'Disable account'], ['Update user: AccountEnabled']], accountKind: [['Update user: UserType']],
  // With Privileged Identity Management, the plain event names the service and not the person.
  roleNew: [['Add member to role in PIM completed (permanent)', 'Add member to role in PIM completed (timebound)', 'Add member to role completed (PIM activation)'], ['Add member to role']],
  roleGone: [['Remove member from role in PIM completed (permanent)', 'Remove member from role in PIM completed (timebound)', 'Remove member from role completed (PIM deactivate)'], ['Remove member from role']],
  groupNew: [['Add group']], groupGone: [['Delete group'], ['Hard Delete group']], groupOpen: [['Update group: IsPublic']],
  memberNew: [['Add member to group']], memberGone: [['Remove member from group']], ownerNew: [['Add owner to group']], ownerGone: [['Remove owner from group'], ['Remove member from group']], ownerOnlyGone: [['Remove owner from group']],
  appAccess: [['Add app role assignment to service principal'], ['Consent to application']], appScope: [['Add delegated permission grant'], ['Consent to application']],
  appLess: [['Remove app role assignment from service principal', 'Remove delegated permission grant']], appOn: [['Update service principal: AccountEnabled']], appGone: [['Remove service principal'], ['Hard delete service principal']],
  credential: [['Update application – Certificates and secrets management']],
  policyNew: [['Add conditional access policy']], policyEdit: [['Update conditional access policy']], policyGone: [['Delete conditional access policy']],
  mfaGone: [['User deleted security info', 'Admin deleted security info']],
  securityDefaults: [['Update security defaults']], userSettings: [['Update authorization policy']],
} satisfies Record<string, string[][]>;
const KNOWN = new Set<string>(Object.values(ACTS).flat(2));

/** The names an event is stored under. Empty when no change in Lantern can be explained by it. */
export function usedActivities(activity: string, properties: string[]): string[] {
  const name = activity.trim(), only = ONLY_WITH[name];
  return (only ? only.filter((p) => properties.includes(p)).map((p) => `${name}: ${p}`) : [name]).filter((a) => KNOWN.has(a));
}

export interface ChangedBy { who: string; at: string; /** The accounts of the people named. Apps are left out. */ ids: string[]; /** More than one person or app is named. */ several: boolean }
type Who = (acts: string[][], since: string | undefined, ...ids: string[]) => DirectoryChange[];
/** Finds events by what was done, on which objects, after a point in time. */
export function auditLookup(log: DirectoryChange[]): Who {
  const byTarget = new Map<string, DirectoryChange[]>();
  for (const e of log) for (const t of new Set(e.targets)) { const x = byTarget.get(t); if (x) x.push(e); else byTarget.set(t, [e]); }
  return (acts, since, ...ids) => {
    const from = Date.parse(since ?? ''), pool = (ids.length ? byTarget.get(ids[0]!) ?? [] : log).filter((e) => !(Date.parse(e.at) < from) && ids.every((i) => e.targets.includes(i)));
    for (const step of acts) { const hit = pool.filter((e) => step.includes(e.activity)); if (hit.length) return hit; }
    return [];
  };
}
/** Everyone who did it, latest first, and when it was last done. Lantern cannot tell which of several events made the difference. */
export function changedBy(events: DirectoryChange[], d: Datasets): ChangedBy | null {
  if (!events.length) return null;
  const sorted = [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const name = (e: DirectoryChange) => (e.app ? `${e.by ?? d.servicePrincipals?.data?.find((s) => s.id === e.byId)?.displayName ?? 'Unknown'} (app)` : d.users?.data?.find((u) => u.id === e.byId)?.displayName ?? e.by ?? 'An account without a known name');
  const names = [...new Set(sorted.map(name))];
  return { who: names.slice(0, 3).join(', ') + (names.length > 3 ? ` and ${names.length - 3} more` : ''), at: sorted[0]!.at, ids: [...new Set(sorted.flatMap((e) => (!e.app && e.byId ? [e.byId] : [])))], several: names.length > 1 };
}
