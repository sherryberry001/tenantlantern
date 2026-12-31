import { appReview } from './app-review';
import { n } from './controls/helpers';
import { emergencyAccess } from './emergency-access';
import { licencePlan } from './licence-plan';
import { mailReview } from './mail-domains';
import { keyPeople } from './key-people';
import { lookAlikes } from './look-alikes';
import { openSpaces } from './open-spaces';
import { ownership } from './ownership';
import { pretenders } from './pretenders';
import { policyReview } from './policy-review';
import { roleReview } from './role-review';
import { type MethodAsk, signInMethods } from './sign-in-methods';
import { secrets } from './secrets';
import { samePeople } from './same-person';
import { signInProtection } from './sign-in-protection';
import type { AssessmentSettings, Datasets } from './types';
import { unusedTeams } from './unused-teams';
import { unusedAccess } from './unused-access';
import { waysAround } from './ways-around';

export interface ReadyJob { key: string; title: string; why: string; /** What is prepared. */ have: 'Message' | 'Script' | 'DNS text' | 'Checklist' | 'List'; /** Where it is, below the tenant. */ path: string }

/** The most common reason, and whether there are more. */
function common(xs: string[]): string {
  const count = new Map<string, number>(); for (const x of xs) count.set(x, (count.get(x) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]![0] + (count.size > 1 ? ', and other reasons' : '');
}

/** Jobs where the hard part is done: the people are found, and a message, a script or a list is ready. The most urgent first. Data that is missing gives no job, which is not the same as nothing to do. */
export function readyJobs(d: Datasets, now: Date, settings: AssessmentSettings): ReadyJob[] {
  const days = settings.inactiveUserDays, out: ReadyJob[] = [], add = (key: string, title: string, why: string, have: ReadyJob['have'], path: string) => out.push({ key, title, why, have, path });
  const e = emergencyAccess(d, now), methods = signInMethods(d, now, days), ask = (key: MethodAsk['key'], title: (people: string) => string) => { const a = methods?.asks.find((x) => x.key === key); if (a) add(key, title(n(a.people.length, 'person', 'people')), a.why, 'Message', '/identity?view=methods'); };
  if (e && e.ready < 2) add('emergency', e.ready ? 'Prepare a second emergency account' : 'Prepare an emergency account', e.ready ? 'One can get you back in if everyone else is locked out. Microsoft recommends two.' : 'No account is ready to get you back in if a policy locks everyone out.', 'Checklist', '/identity?view=privileged');
  const dead = roleReview(d, now, days); if (dead?.script) add('roles', `Remove admin roles from ${n(dead.scripted, 'account')} that cannot use them`, 'Turned off, or invited and never accepted. The role waits for whoever gets in.', 'Script', '/identity?view=privileged');
  const keys = secrets(d, now, settings), soon = keys ? keys.count.Renew + keys.count['Check now'] : 0; if (keys && soon) add('secrets', `Renew or check ${n(soon, 'app secret')}`, `${keys.rows[0]!.appName}: ${keys.rows[0]!.why}`, keys.asks.length ? 'Message' : 'List', '/identity?view=credentials');
  const behind = samePeople(d, now, days)?.rows.filter((r) => r.advice === 'Still open') ?? []; if (behind.length) add('same', `Check ${n(behind.length, 'person', 'people')} with an account left open`, 'Their ordinary account is turned off, but another one still works.', 'List', '/identity?view=several');
  ask('register', (p) => `Ask ${p} to register MFA`);
  // An account that should be an exception, or looks like an emergency account, is not a job here.
  const leave = new Set(e?.accounts.map((a) => a.id)), holes = signInProtection(d)?.rows.filter((r) => ['Not protected', 'Partly'].includes(r.protection) && !r.hole.includes('Leave it as an exception') && !leave.has(r.id)) ?? [], admins = holes.filter((r) => r.roles.length).length;
  if (holes.length) add('protection', `Close the sign-in gaps for ${n(holes.length, 'account')}`, `${common(holes.map((r) => r.hole))}.${admins ? ` With an admin role: ${admins}.` : ''}`, 'List', '/identity?view=protection');
  const doors = waysAround(d, now, days)?.groups.filter((g) => g.level === 'High') ?? []; if (doors.length) add('around', `Close ${n(doors.length, 'way', 'ways')} around the sign-in policies`, `${doors[0]!.name}: ${doors[0]!.why.charAt(0).toLowerCase()}${doors[0]!.why.slice(1)}.`, 'List', '/identity?view=around');
  const odd = pretenders(d, now, days)?.rows.filter((r) => r.level === 'High') ?? []; if (odd.length) add('pretend', `Ask about ${n(odd.length, 'account or app', 'accounts and apps')} that may not be what ${odd.length === 1 ? 'it seems' : 'they seem'}`, `${odd[0]!.name}: ${odd[0]!.kind.charAt(0).toLowerCase()}${odd[0]!.kind.slice(1)}.`, 'List', '/threats?view=pretend');
  ask('allowed', (p) => `Ask ${p} to change MFA method`); ask('admins', (p) => `Ask ${p} with an admin role to add a passkey`);
  const mail = mailReview(d); if (mail?.steps.length) add('mail', `Publish ${n(mail.steps.length, 'DNS record')}`, `Fake mail in your name is not fully stopped for ${n(mail.open, 'domain')}.`, 'DNS text', '/email');
  const open = openSpaces(d, now, days), asked = open?.asks.reduce((t, a) => t + a.spaces.length, 0) ?? 0; if (open?.asks.length) add('open', `Ask ${n(open.asks.length, 'owner')} about teams that everyone can open`, `${n(asked, 'team or group is', 'teams and groups are')} public, so Copilot can use the files for anyone here.`, 'Message', '/sharepoint?view=open');
  const apps = appReview(d, now, days)?.start; if (apps) add('apps', `Turn off ${n(apps.apps, 'app')} that nobody seems to use`, 'Unused apps can still reach a lot of data. Turning one on again is easy.', 'Script', '/identity?view=app-review');
  const wrong = policyReview(d, now)?.rows.filter((p) => p.issues.some((i) => i.level !== 'low')) ?? []; if (wrong.length) add('policies', `Look at ${n(wrong.length, 'policy', 'policies')}`, `${wrong[0]!.name}: ${wrong[0]!.issues.find((i) => i.level !== 'low')!.text}.`, 'List', '/identity?view=access');
  const unused = unusedAccess(d, now, days)?.start; if (unused) add('unused', `Remove ${n(unused.accounts, 'account')} from teams`, 'Accounts that are turned off, and guests who do not sign in, still have their place.', 'Script', '/graph?view=unused');
  const tidy = unusedTeams(d, now, settings); if (tidy?.asks.length) add('tidy', `Ask ${n(tidy.asks.length, 'owner')} about teams that nobody uses`, `${n(tidy.rows.filter((r) => r.advice !== 'Leave alone').length, 'team or group has', 'teams and groups have')} been quiet for ${settings.inactiveSiteDays} days. The access is still there.`, 'Message', '/sharepoint?view=unused');
  const twins = lookAlikes(d, now, settings); if (twins?.asks.length) add('alike', `Ask ${n(twins.asks.length, 'owner')} about teams that look alike`, `${n(twins.sets.length, 'set', 'sets')} with nearly the same name or the same people. Files end up in the wrong one.`, 'Message', '/sharepoint?view=alike');
  const spare = licencePlan(d, now, days); if (spare?.script) add('licences', `Take back ${n(spare.scripted, 'licence')}`, 'On accounts that are turned off, or paid for twice. No mail or files are lost.', 'Script', '/licences');
  if (keys?.script) add('expired', `Remove ${n(keys.scripted, 'secret')} that ${keys.scripted === 1 ? 'has' : 'have'} run out`, 'They do not work any more, and hide the ones that matter.', 'Script', '/identity?view=credentials');
  const alone = keyPeople(d, now, days)?.rows.filter((r) => r.level === 'High') ?? []; if (alone.length) add('key', `Plan a stand-in for ${n(alone.length, 'person', 'people')}`, `${alone[0]!.name}: ${alone[0]!.worst}.`, 'Message', '/graph?view=key');
  const own = ownership(d, now, days); if (own?.script) add('owners', `Give ${n(own.scripted, 'team or group', 'teams and groups')} one more owner`, 'Nobody, or only one person, can let people in or remove them.', 'Script', '/graph?view=owners');
  ask('phone', (p) => `Ask ${p} to move from text messages to the app`);
  return out;
}
