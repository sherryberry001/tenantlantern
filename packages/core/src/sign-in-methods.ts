import { ACCOUNT_KINDS } from './account-kinds';
import { isInactive, isPrivileged, PHONE } from './controls/helpers';
import { type Lang, mfaMail, type MfaKey } from './letters';
import type { DatasetKey, DatasetMap, Datasets, MfaRegistration } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; };
const PROOF = /fido2|passkey|windowsHello|x509|secureEnclave/i;
/** In the report, but only for resetting a password or for a short while. They do not count as MFA. */
const NOT_MFA = new Set(['email', 'securityQuestion', 'temporaryAccessPass']);
const LABEL: Record<string, string> = {
  mobilePhone: 'Phone number', alternateMobilePhone: 'Second phone number', officePhone: 'Office phone', microsoftAuthenticatorPush: 'Authenticator app', microsoftAuthenticatorPasswordless: 'Authenticator without password', softwareOneTimePasscode: 'Code from an app', hardwareOneTimePasscode: 'Code from a token',
  fido2SecurityKey: 'Security key', windowsHelloForBusiness: 'Windows Hello', passKeyDeviceBound: 'Passkey', passKeySynced: 'Synced passkey', passKeyDeviceBoundAuthenticator: 'Passkey in Authenticator', passKeyDeviceBoundWindowsHello: 'Passkey in Windows Hello', macOsSecureEnclaveKey: 'Mac key', email: 'Email, for password reset', securityQuestion: 'Security questions', temporaryAccessPass: 'Temporary pass',
};
export const mfaMethods = (m: MfaRegistration) => m.methods.filter((x) => !NOT_MFA.has(x));
/** Only text messages or calls. An email address for password reset does not change that. */
export const phoneOnly = (m: MfaRegistration) => { const x = mfaMethods(m); return x.length > 0 && x.every((k) => PHONE.has(k)); };
export const phishProof = (m: MfaRegistration) => m.methods.some((x) => PROOF.test(x));

export type MethodLevel = 'No MFA' | 'Not allowed' | 'Phone only' | 'App or code' | 'Phishing-resistant' | 'Not known';
export interface MethodRow { id: string; name: string; email: string; level: MethodLevel; methods: string[]; next: string; roles: string[]; last: string | null | undefined }
export interface MethodAsk { key: MfaKey; title: string; why: string; people: { id: string; name: string }[]; message: string }
export interface SignInMethods {
  rows: MethodRow[]; count: Record<MethodLevel, number>; asks: MethodAsk[]; /** Administrators in total, and those with a phishing-resistant method. */ admins: { all: number; proof: number };
  /** Without MFA and without a recent sign-in, so they are not in the messages. */ idle: number; /** Marked as something else than a person. */ marked: number; gaps: string[];
}
const ORDER: MethodLevel[] = ['No MFA', 'Not allowed', 'Phone only', 'Not known', 'App or code', 'Phishing-resistant'];

/** How people prove who they are, and what to ask of whom. null when users or the MFA report could not be read. */
export function signInMethods(d: Datasets, now: Date, inactiveDays: number, lang: Lang = 'en'): SignInMethods | null {
  const users = read(d, 'users'), report = read(d, 'mfaRegistration'); if (!users || !report) return null;
  const known = new Map(report.map((m) => [m.id, m])), held = new Map<string, Set<string>>(), gaps: string[] = [];
  for (const r of read(d, 'roleAssignments') ?? []) if (isPrivileged(r.roleId)) held.set(r.principalId, (held.get(r.principalId) ?? new Set()).add(r.roleName));
  // Guests normally do MFA at home, so what they have registered here says little.
  const people = users.filter((u) => u.accountEnabled && u.userType === 'Member'), quiet = new Set(people.filter((u) => isInactive(u, now, inactiveDays)).map((u) => u.id)), kind = new Map(people.map((u) => [u.id, u.kind]));
  const rows = people.map((u): MethodRow => {
    const m = known.get(u.id), roles = [...(held.get(u.id) ?? [])].sort(), level: MethodLevel = !m ? 'Not known' : !m.isMfaRegistered ? 'No MFA' : !m.isMfaCapable ? 'Not allowed' : phishProof(m) ? 'Phishing-resistant' : phoneOnly(m) ? 'Phone only' : 'App or code';
    const next = u.kind === 'emergency' ? (level === 'Phishing-resistant' ? 'Nothing. Try it every 90 days' : 'Add a passkey, such as a security key in a safe') : u.kind ? `It is ${ACCOUNT_KINDS[u.kind].is}. Decide how it should sign in`
      : level === 'Not known' ? 'Not in the report from Microsoft. New accounts can take a day' : level === 'No MFA' ? (quiet.has(u.id) ? 'Ask if the account is needed. Nobody uses it' : 'Register MFA') : level === 'Not allowed' ? 'Add a method that your settings allow'
      : level === 'Phishing-resistant' ? 'Nothing' : roles.length ? 'Add a passkey. The account has an admin role' : level === 'Phone only' ? 'Add Microsoft Authenticator' : 'Nothing now. A passkey is safer';
    return { id: u.id, name: u.displayName, email: u.userPrincipalName, level, methods: (m?.methods ?? []).map((x) => LABEL[x] ?? x), next, roles, last: u.lastSignIn };
  }).sort((a, b) => ORDER.indexOf(a.level) - ORDER.indexOf(b.level) || Number(!!b.roles.length) - Number(!!a.roles.length) || Number(quiet.has(a.id)) - Number(quiet.has(b.id)) || a.name.localeCompare(b.name));

  const person = rows.filter((r) => !kind.get(r.id)), active = person.filter((r) => !quiet.has(r.id)), ask = (key: MethodAsk['key'], title: string, why: string, who: MethodRow[]): MethodAsk[] => (who.length ? [{ key, title, why, people: who.map((r) => ({ id: r.id, name: r.name })), message: mfaMail(lang, key, who.map((r) => r.email)) }] : []);
  const asks = [
    ...ask('register', 'Register MFA', 'Until they do, whoever has the password can be the first to register.', active.filter((r) => r.level === 'No MFA')),
    ...ask('allowed', 'Add a method that is allowed', 'What they have registered is turned off in your settings, so MFA can stop them.', active.filter((r) => r.level === 'Not allowed')),
    ...ask('admins', 'Give administrators a passkey', 'A passkey cannot be tricked out of someone on a fake sign-in page.', active.filter((r) => r.roles.length && ['Phone only', 'App or code'].includes(r.level))),
    ...ask('phone', 'Move from text messages to the app', 'Text messages and calls are easier to trick or take over.', active.filter((r) => !r.roles.length && r.level === 'Phone only')),
  ];
  if (d.users.status === 'partial') gaps.push('Not all details about users could be read, so people who no longer sign in can be in the messages.');
  if (d.mfaRegistration.status === 'partial') gaps.push('The report about MFA was only partly read.');
  if (d.roleAssignments.status !== 'ok') gaps.push('Not all admin roles could be read, so administrators can be missing.');
  const admins = person.filter((r) => r.roles.length), count = Object.fromEntries(ORDER.map((l) => [l, person.filter((r) => r.level === l).length])) as Record<MethodLevel, number>;
  return { rows, count, asks, admins: { all: admins.length, proof: admins.filter((r) => r.level === 'Phishing-resistant').length }, idle: person.filter((r) => r.level === 'No MFA' && quiet.has(r.id)).length, marked: rows.length - person.length, gaps };
}
