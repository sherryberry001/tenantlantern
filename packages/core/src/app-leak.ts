import { type LeaverStep } from './access-person';
import { appReach } from './access';
import { checklistText } from './account-plan';
import { APP_REACH, SCOPE_REACH, SCRIPT_TOOL } from './app-review';
import { DAY, daysSince, HIGH_RISK_APP_PERMISSIONS, n } from './controls/helpers';
import { appLeakScript, GUID } from './scripts';
import { APP_ADMINS, ESCALATES, type Reach, ROLE_CAN, type TakeoverLine } from './takeover';
import type { DatasetKey, DatasetMap, Datasets, ServicePrincipal } from './types';

const RANK: Record<Reach, number> = { tenant: 0, wide: 1, own: 2 };
const reader = (d: Datasets) => <K extends DatasetKey>(k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
const EVENT: Record<string, string> = { 'Update application – Certificates and secrets management': 'Secret or certificate changed', 'Add app role assignment to service principal': 'Permission given', 'Consent to application': 'Consent given', 'Add delegated permission grant': 'Permission for users given', 'Update service principal: AccountEnabled': 'Turned on or off' };

export interface AppLeak {
  name: string; reach: Reach; summary: string; can: TakeoverLine[];
  /** Known weaknesses only. */ weak: { text: string; weight: number }[];
  /** What stops when the app is turned off. */ stops: string;
  steps: LeaverStep[]; /** What the audit log says was done to the app, and by it. The latest first. */ log: { at: string; what: string; by: string }[];
  text: string; script: string | null; blocked: string | null; does: string[]; byHand: string[];
  /** For Azure Monitor: which secret was used, from where. */ query: string | null; gaps: string[];
}

/** An app that can change apps can add a secret to a stronger one, so it reaches what that one reaches. */
function reachOf(d: Datasets, s: ServicePrincipal): Reach {
  const read = reader(d), roles = read('roleAssignments') ?? [], strongRole = (x: ServicePrincipal) => roles.some((r) => r.principalId === x.id && r.scope === '/' && ROLE_CAN[r.roleId]?.[0] === 'tenant');
  const full = (x: ServicePrincipal) => x.applicationPermissions.some((p) => ESCALATES.includes(p)) || strongRole(x); if (full(s)) return 'tenant';
  const manages = s.applicationPermissions.includes('Application.ReadWrite.All') || roles.some((r) => r.principalId === s.id && r.scope === '/' && APP_ADMINS.includes(r.roleId));
  if (manages && (read('servicePrincipals') ?? []).some((x) => x.id !== s.id && x.accountEnabled && !x.microsoftFirstParty && full(x))) return 'tenant';
  return s.applicationPermissions.some((p) => HIGH_RISK_APP_PERMISSIONS.has(p)) || roles.some((r) => r.principalId === s.id && r.scope === '/' && ROLE_CAN[r.roleId]) ? 'wide' : 'own';
}
function weaknesses(d: Datasets, s: ServicePrincipal, now: Date, inactiveDays: number) {
  const read = reader(d), weak: AppLeak['weak'] = [], gaps: string[] = [], add = (weight: number, text: string) => weak.push({ weight, text }), regs = read('applications'), reg = regs?.find((a) => a.appId === s.appId);
  if (!regs) gaps.push('App registrations could not be read, so secrets and owners are not known.');
  const live = reg?.credentials.filter((c) => new Date(c.endDateTime) > now) ?? [], secrets = live.filter((c) => c.type === 'secret');
  if (secrets.length > 1) add(3, `Has ${secrets.length} secrets that work. Each one is a way in`); else if (secrets.length) add(1, 'Uses a secret, which is easier to copy than a certificate');
  const long = secrets.some((c) => c.startDateTime && Date.parse(c.endDateTime) - Date.parse(c.startDateTime) > 366 * DAY); if (long) add(2, 'Has a secret that works for more than a year, so a leak stays useful for long');
  if (reg && !reg.ownerCount) add(2, 'Has no owner, so nobody may notice');
  const signIns = read('appSignIns'), use = signIns?.find((x) => x.appId === s.appId), last = [use?.asApp, use?.forUser].filter((x): x is string => !!x).sort().at(-1) ?? null, since = daysSince(last, now), complete = d.appSignIns?.status === 'ok', age = reg ? daysSince(reg.createdDateTime, now) : null;
  const unused = complete && (since === null || since >= inactiveDays) && !(age !== null && age < inactiveDays); if (!complete && !use) gaps.push('Sign-ins for apps could not be read in full, so it is not known if this app is used.');
  // With nothing left that works, a leaked secret is worth nothing until somebody adds a new one.
  const dead = !!reg && !live.length;
  if (unused && s.accountEnabled && !dead) add(3, since === null ? 'No sign-in is recorded, so nobody may notice if someone uses it' : `Not used for ${n(since, 'day')}, but it still works`);
  return { weak: weak.sort((a, b) => b.weight - a.weight), gaps, reg, live, secrets, last, since, unused, dead };
}

/** What someone could do with a leaked secret of this app, what stops when it is turned off, and what to do in which order. */
export function appLeak(d: Datasets, id: string, now: Date, inactiveDays: number): AppLeak | null {
  if (!id.startsWith('app:')) return null; const read = reader(d), s = read('servicePrincipals')?.find((x) => x.id === id.slice(4)); if (!s || s.microsoftFirstParty) return null;
  const all = read('roleAssignments'), roles = (all ?? []).filter((r) => r.principalId === s.id), reach = reachOf(d, s), w = weaknesses(d, s, now, inactiveDays), users = new Map((read('users') ?? []).map((u) => [u.id, u]));
  const can: TakeoverLine[] = [...new Map(roles.map((r) => [r.roleId + r.scope, r])).values()].map((r) => ({ title: r.roleName, detail: `${ROLE_CAN[r.roleId]?.[1] ?? 'See the Microsoft role reference for what this role can do'}${r.scope === '/' ? '' : ', but only in a part of the tenant'}`, start: `role:${r.roleId}`, strong: r.scope === '/' && ROLE_CAN[r.roleId]?.[0] === 'tenant' }));
  can.push(...s.applicationPermissions.map((p) => ({ title: p, detail: APP_REACH[p] ?? appReach(p), start: null, strong: ESCALATES.includes(p) })).sort((a, b) => Number(b.strong) - Number(a.strong) || Number(HIGH_RISK_APP_PERMISSIONS.has(b.title)) - Number(HIGH_RISK_APP_PERMISSIONS.has(a.title)) || a.title.localeCompare(b.title)));
  can.push(...s.tenantWideScopes.map((p) => ({ title: `${p}, as a user`, detail: `${SCOPE_REACH[p] ?? 'What the signed-in user can do'}. Only after somebody signs in to it`, start: null, strong: false })));
  const alone = s.applicationPermissions.length > 0 || roles.length > 0, gaps = [...w.gaps, ...(all ? [] : ['Role assignments could not be read, so the app can reach more than this shows.'])];
  const owners = (w.reg?.ownerIds ?? []).flatMap((o) => { const u = users.get(o); return u?.accountEnabled ? [{ name: u.displayName, start: `${u.userType === 'Guest' ? 'guest' : 'user'}:${u.id}` }] : []; });
  const events = read('directoryChanges'), ours = new Set([s.id, w.reg?.id].filter(Boolean)); if (!events) gaps.push('The audit log could not be read, so recent changes to the app are missing.');
  const seen = (events ?? []).filter((e) => (e.app && e.byId === s.id) || e.targets.some((t) => ours.has(t))).map((e) => ({ at: e.at, what: e.app && e.byId === s.id ? `Done by this app: ${e.activity}` : EVENT[e.activity] ?? e.activity, by: e.app ? `${e.by ?? 'Unknown'} (app)` : users.get(e.byId ?? '')?.displayName ?? e.by ?? 'Unknown' })).sort((a, b) => b.at.localeCompare(a.at));
  // One consent gives many events. The same thing by the same person on one day is one line.
  const days = new Map<string, { at: string; what: string; by: string; count: number }>(); for (const e of seen) { const k = `${e.at.slice(0, 10)}|${e.what}|${e.by}`, x = days.get(k); if (x) x.count++; else days.set(k, { ...e, count: 1 }); }
  const log = [...days.values()].map(({ count, ...e }) => ({ ...e, what: count > 1 ? `${e.what}, ${count} times` : e.what }));

  const steps: LeaverStep[] = [], step = (title: string, why: string, items: LeaverStep['items'] = [], urgent = false) => steps.push({ title, why, items, urgent });
  const known = s.appId === SCRIPT_TOOL, outside = !w.reg;
  if (s.accountEnabled) step('Turn off sign-in for the app', 'Then no secret and no certificate works, also those you do not know about. Access that is already given can work for about an hour more, sometimes longer.', [], true);
  if (outside) step('Call the supplier', 'The app is not registered here, so the secret is with whoever made it, and only they can change it. Ask what happened and when.', [], true);
  else step('Remove every secret and certificate', 'Remove them all, not only the one that leaked. Someone who got in can have added one more.', w.live.map((c) => ({ name: `${c.type === 'secret' ? 'Secret' : 'Certificate'} until ${c.endDateTime.slice(0, 10)}`, start: null, detail: `ID ${c.keyId}` })), true);
  step('See where it signed in from', 'Look in the sign-in log under Service principal sign-ins. An address you do not know tells you when it started.', [], true);
  if (reach === 'tenant') step('Look for ways back in', 'An app with this reach can leave other doors open. Check for new administrators, new accounts, new secrets on other apps and new permissions.', [], true);
  else if (reach === 'wide') step('Work out what was read or changed', 'Go through what the app reaches, and search the audit log in Purview for the days it was open.', can.filter((c) => c.start || HIGH_RISK_APP_PERMISSIONS.has(c.title)).map((c) => ({ name: c.title, start: c.start })));
  if (!outside) step('Find where the secret was kept', 'In code, a script, a ticket, a chat or a mail. It has to go from there too, and from the history.');
  step(outside ? 'Turn it on again when the supplier has a new secret' : 'Give it a new certificate and turn it on again', `${outside ? 'Ask for that in writing.' : 'Use a managed identity if it runs in Azure, or a certificate.'} Take away permissions it does not need before you turn it on.`, owners);
  const stops = !s.accountEnabled ? 'The app is already turned off, so nothing stops.' : w.unused ? 'Probably nothing. No recent sign-in is recorded, but some apps only run once a year.' : w.since !== null ? `Whatever uses the app. It last signed in ${w.since < 1 ? 'today' : `${n(w.since, 'day')} ago`}.${owners.length ? ` Tell ${owners.map((o) => o.name).slice(0, 3).join(', ')} first if you can, but do not wait.` : ' Nobody is known to own it, so expect questions.'}` : 'It is not known if the app is used.';
  const summary = !s.accountEnabled ? 'The app is turned off, so a leaked secret does not work now. This is what it would reach if it was turned on.' : w.dead ? 'No secret or certificate on the app registration works now. This is what a new one would open.' : reach === 'tenant' ? 'Whoever has the secret can take control of the whole tenant. No password and no MFA is asked for.' : !all ? 'Role assignments could not be read, so the app can reach more than this shows.' : reach === 'wide' ? 'Whoever has the secret reaches data for the whole organisation. No password and no MFA is asked for.' : alone ? 'Whoever has the secret gets the access below, and none of it is among the most powerful. No password and no MFA is asked for.' : 'A secret alone opens nothing here. Somebody also has to sign in to the app.';
  const blocked = known ? 'PowerShell scripts for Microsoft Graph sign in with this app, so a script that turns it off would stop itself. Turn it off by hand in the Entra admin center.' : null;
  const does = [...(s.accountEnabled ? ['Turns off sign-in for the app'] : []), ...(outside ? [] : ['Removes its secrets, if you start it with -RemoveSecrets']), 'Lists the secrets and certificates that are left, also on the enterprise application', 'Lists what the app itself has changed in the directory the last 7 days'];
  const byHand = [...(outside ? ['Ask the supplier for a new secret'] : ['Remove certificates and federated credentials']), 'Look in the sign-in log', 'Everything else in the list'];
  const query = GUID.test(s.id) ? `// Which secret or certificate was used, from where, and what for.\n// Needs service principal sign-in logs in a Log Analytics workspace.\nAADServicePrincipalSignInLogs\n| where TimeGenerated > ago(30d)\n| where ServicePrincipalId == "${s.id}"\n| summarize SignIns = count(), First = min(TimeGenerated), Last = max(TimeGenerated) by IPAddress, Location, ServicePrincipalCredentialKeyId, ResourceDisplayName, ResultType\n| order by First desc` : null;
  return { name: s.displayName, reach, summary, can, weak: w.weak, stops, steps, log, text: checklistText(`If a secret leaks: ${s.displayName}`, steps, gaps, now), script: blocked ? null : appLeakScript({ sp: s.id, app: w.reg?.id ?? null, turnOff: s.accountEnabled }), blocked, does, byHand, query, gaps };
}

export interface AppFirst { id: string; label: string; reach: Reach; weak: string[]; weight: number }
/** Apps that reach far without a user and have a known weakness, worst first. null when apps or roles could not be read. */
export function appsToProtect(d: Datasets, now: Date, inactiveDays: number): AppFirst[] | null {
  const read = reader(d), sps = read('servicePrincipals'); if (!sps || !read('roleAssignments')) return null;
  return sps.filter((s) => !s.microsoftFirstParty && s.accountEnabled && (s.applicationPermissions.length || s.tenantWideScopes.length)).flatMap((s): AppFirst[] => {
    const reach = reachOf(d, s); if (reach === 'own') return []; const { weak, dead } = weaknesses(d, s, now, inactiveDays), weight = weak.reduce((t, x) => t + x.weight, 0);
    return !dead && weak.some((x) => x.weight >= 2) ? [{ id: `app:${s.id}`, label: s.displayName, reach, weak: weak.map((x) => x.text), weight }] : [];
  }).sort((a, b) => RANK[a.reach] - RANK[b.reach] || b.weight - a.weight || a.label.localeCompare(b.label));
}
