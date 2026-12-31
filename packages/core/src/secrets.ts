import { DAY, daysSince, daysUntil, isInactive, n } from './controls/helpers';
import { type Lang, type SecretLine, secretsLetter } from './letters';
import { expiredSecretsScript } from './scripts';
import type { AppCredential, Application, DatasetKey, DatasetMap, Datasets } from './types';

export type SecretAdvice = 'Renew' | 'Check now' | 'Switch over' | 'Ask which is used' | 'Looks unused' | 'Let it run out' | 'Remove' | 'Shorter next time' | 'Leave alone' | 'Fine';
export const SECRET_ADVICE: SecretAdvice[] = ['Renew', 'Check now', 'Switch over', 'Ask which is used', 'Looks unused', 'Let it run out', 'Remove', 'Shorter next time', 'Leave alone', 'Fine'];
const URGENT: SecretAdvice[] = ['Renew', 'Check now', 'Switch over'];
/** Entra ID makes this app by itself, for remote desktop between joined computers, and renews its certificates. */
const BY_MICROSOFT = /^P2P Server$/i;
/** A last sign-in this close before the end date looks like something that stopped, not like something nobody used. */
const NEAR = 14;

export interface SecretRow { id: string; app: string; appName: string; type: 'Secret' | 'Certificate'; advice: SecretAdvice; why: string; ends: string; /** Negative when it has run out. */ days: number; /** The latest recorded sign-in of the app. */ last: string | null; owners: string[]; ownerCount: number }
export interface SecretAsk { id: string; name: string; apps: string[]; /** App registration IDs. */ ids: string[]; message: string }
export interface Secrets { rows: SecretRow[]; apps: number; count: Record<SecretAdvice, number>; asks: SecretAsk[]; /** Apps that need someone soon and have no active owner. */ alone: string[]; script: string | null; scripted: number; /** Certificates that have run out. The script leaves them. */ certificates: number; gaps: string[] }

/** One piece of advice for every secret and certificate. null when the applications could not be read. */
export function secrets(d: Datasets, now: Date, settings: { credentialWarningDays: number; inactiveUserDays: number }, lang: Lang = 'en'): Secrets | null {
  const read = <K extends DatasetKey>(k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
  const all = read('applications'); if (!all) return null;
  const quietDays = settings.inactiveUserDays, warn = settings.credentialWarningDays, signIns = read('appSignIns'), complete = d.appSignIns?.status === 'ok', seen = new Map((signIns ?? []).map((s) => [s.appId, s])), sps = new Map((read('servicePrincipals') ?? []).map((s) => [s.appId, s])), users = read('users'), byId = new Map((users ?? []).map((u) => [u.id, u])), gaps: string[] = [];
  const here = (id: string) => { const u = byId.get(id); return !!u && !u.kind && u.accountEnabled && u.userType === 'Member' && !isInactive(u, now, quietDays); };
  const rows: SecretRow[] = [], mine = new Map<string, { app: Application; row: SecretRow }[]>(), alone = new Set<string>();
  for (const a of all) {
    if (!a.credentials.length) continue;
    const s = seen.get(a.appId), last = [s?.asApp, s?.forUser].filter((x): x is string => !!x).sort().at(-1) ?? null, since = daysSince(last, now), age = daysSince(a.createdDateTime, now), off = sps.get(a.appId)?.accountEnabled === false;
    const use = off ? 'off' : since !== null && since < quietDays ? 'used' : !complete || (age !== null && age < quietDays) ? 'unknown' : 'unused';
    const idle = off ? 'The app is turned off.' : `No sign-in by the app is recorded for ${quietDays} days.`, about = use === 'used' ? ` The app last signed in ${ago(since!)}.` : ' It is not known if the app is used.';
    const newest = a.credentials.reduce((m, c) => (c.endDateTime > m.endDateTime ? c : m)), final = newest.endDateTime.slice(0, 10), live = a.credentials.filter((c) => new Date(c.endDateTime) > now);
    const owners = [...new Set(a.ownerIds ?? [])].filter(here).sort((x, y) => byId.get(x)!.displayName.localeCompare(byId.get(y)!.displayName) || x.localeCompare(y));
    const judge = (c: AppCredential): [SecretAdvice, string] => {
      const left = daysUntil(c.endDateTime, now), valid = new Date(c.endDateTime) > now, what = c.type, lastOne = c.endDateTime.slice(0, 10) === final;
      if (BY_MICROSOFT.test(a.displayName)) return ['Leave alone', 'Entra ID made this app for remote desktop, and renews it by itself.'];
      if (!valid) {
        const gone = daysSince(c.endDateTime, now) ?? 0;
        if (live.length) return ['Remove', `Ran out ${ago(gone)}, and the app has another one that works.`];
        if (lastOne && !off && last && use === 'used' && Date.parse(last) > Date.parse(c.endDateTime)) return ['Check now', `Ran out ${ago(gone)}, and nothing replaced it. Sign-ins are still recorded, the last one ${ago(since!)}. The app gets in some other way, or it fails each time.`];
        if (lastOne && !off && last && gone < quietDays && Date.parse(c.endDateTime) - Date.parse(last) <= NEAR * DAY) return ['Check now', `Ran out ${ago(gone)}, and nothing replaced it. The app signed in until then and not after, so something may have stopped.`];
        return ['Remove', `Ran out ${ago(gone)}. Nothing can sign in with it.`];
      }
      const idleApp = use === 'unused' || use === 'off';
      if (left <= warn) {
        if (idleApp) return ['Let it run out', `Runs out ${ahead(left)}. ${idle} Ask before you renew it.`];
        return lastOne ? ['Renew', `Runs out ${ahead(left)}, and nothing replaces it.${about}`] : ['Switch over', `Runs out ${ahead(left)}. There is a newer one until ${final}. Check that the app uses it.`];
      }
      if (idleApp) return ['Looks unused', `${idle} The ${what} still works for whoever has it.`];
      // The latest one is what the app should use. Older ones that still work are often left from a renewal.
      if (live.length > 1 && c.keyId !== newest.keyId) return ['Ask which is used', `The app has ${live.length} that work. Each one is a way in, so remove those that are not used.`];
      if (what === 'secret' && c.startDateTime && Date.parse(c.endDateTime) - Date.parse(c.startDateTime) > 366 * DAY) return ['Shorter next time', 'Works for more than a year. Use a certificate or a managed identity, or a shorter time, when you renew it.'];
      return ['Fine', `Works until ${c.endDateTime.slice(0, 10)}.`];
    };
    for (const c of a.credentials) {
      const [advice, why] = judge(c), row: SecretRow = { id: c.keyId, app: a.id, appName: a.displayName, type: c.type === 'secret' ? 'Secret' : 'Certificate', advice, why, ends: c.endDateTime, days: daysUntil(c.endDateTime, now), last, owners: owners.map((o) => byId.get(o)!.displayName), ownerCount: a.ownerCount };
      rows.push(row); if (!URGENT.includes(advice)) continue;
      if (owners[0]) mine.set(owners[0], [...(mine.get(owners[0]) ?? []), { app: a, row }]); else alone.add(a.displayName);
    }
  }
  rows.sort((a, b) => SECRET_ADVICE.indexOf(a.advice) - SECRET_ADVICE.indexOf(b.advice) || a.ends.localeCompare(b.ends) || a.appName.localeCompare(b.appName) || a.id.localeCompare(b.id));
  if (d.applications.status === 'partial') gaps.push('Not all applications could be read, so some can be missing here.');
  if (!signIns) gaps.push('Sign-ins for apps could not be read, so it is not known which apps are used.');
  else if (!complete) gaps.push('Not all sign-ins for apps could be read, so some apps are not judged as unused.');
  if (!users || all.some((a) => a.ownerCount && !a.ownerIds)) gaps.push('It is not known who owns the apps. If the latest assessment is from before version 0.52, run a new one.');
  const asks = [...mine].map(([id, l]): SecretAsk => {
    const name = byId.get(id)!.displayName, sorted = [...l].sort((x, y) => x.row.ends.localeCompare(y.row.ends) || x.row.appName.localeCompare(y.row.appName));
    const lines = sorted.map(({ row: r }): SecretLine => ({ app: r.appName, type: r.type, ends: r.ends, state: r.advice === 'Renew' ? 'renew' : r.advice === 'Switch over' ? 'switch' : 'check' }));
    return { id, name, apps: [...new Set(sorted.map((x) => x.row.appName))], ids: [...new Set(sorted.map((x) => x.app.id))], message: secretsLetter(lang, name, lines) };
  }).sort((a, b) => b.apps.length - a.apps.length || a.name.localeCompare(b.name));
  const gone = rows.filter((r) => r.advice === 'Remove'), dead = gone.filter((r) => r.type === 'Secret');
  const count = Object.fromEntries(SECRET_ADVICE.map((k) => [k, rows.filter((r) => r.advice === k).length])) as Secrets['count'];
  return { rows, apps: new Set(rows.map((r) => r.app)).size, count, asks, alone: [...alone].sort((a, b) => a.localeCompare(b)), ...expiredSecretsScript(dead.map((r) => ({ app: r.app, key: r.id }))), certificates: gone.length - dead.length, gaps };
}
const ago = (d: number) => (d < 1 ? 'today' : d < 60 ? `${n(d, 'day')} ago` : d < 730 ? `${n(Math.floor(d / 30.44), 'month')} ago` : `${n(Math.floor(d / 365.25), 'year')} ago`);
const ahead = (d: number) => (d < 1 ? 'today' : d === 1 ? 'tomorrow' : `in ${n(d, 'day')}`);
