import { CONTROL_BY_ID } from './controls';
import { GLOBAL_ADMIN, isInactive } from './controls/helpers';
import { emergencyAccess } from './emergency-access';
import type { Lang } from './letters';
import { mailReview } from './mail-domains';
import type { Block } from './reports';
import { MAILBOX, roleReview } from './role-review';
import { signInMethods } from './sign-in-methods';
import { policyReach, signInProtection } from './sign-in-protection';
import type { ControlResult, DatasetKey, DatasetMap, Datasets } from './types';

export type AnswerState = 'Yes' | 'Partly' | 'No' | 'Not known' | 'You answer';
export const ANSWER_WORD: Record<Lang, Record<AnswerState, string>> = { en: { Yes: 'Yes', Partly: 'Partly', No: 'No', 'Not known': 'Not known', 'You answer': 'You answer' }, sv: { Yes: 'Ja', Partly: 'Delvis', No: 'Nej', 'Not known': 'Vet inte', 'You answer': 'Svara själv' } };
export interface SecurityAnswer { key: string; question: string; state: AnswerState; /** To paste in a form. For a question that Lantern cannot answer, where to look. */ text: string; /** Where the evidence is, below the tenant. */ path: string | null; /** Controls that stand in the way of a yes. */ open: string[] }
export interface SecurityQuestions { answers: SecurityAnswer[]; count: Record<AnswerState, number>; /** Everything as plain text. */ text: string }

type Said = [AnswerState, en: string, sv: string];
const UNKNOWN: Said = ['Not known', 'This could not be read in full in the latest assessment, so it has to be checked by hand.', 'Det här gick inte att läsa helt i den senaste kontrollen, så det måste kontrolleras för hand.'];
/** Asked in most forms, but nothing in Microsoft 365 that Lantern reads can answer them. */
const BY_HAND: [key: string, en: string, sv: string, whereEn: string, whereSv: string][] = [
  ['backup', 'Do you have backups that an attacker cannot change, and have you tested restoring them?', 'Har ni säkerhetskopior som en angripare inte kan ändra, och har ni testat att återställa dem?', 'Ask whoever runs the backup, also for mail, OneDrive and SharePoint. Write down the date of the latest restore test.', 'Fråga den som sköter säkerhetskopieringen, även för mejl, OneDrive och SharePoint. Skriv ner datum för det senaste återställningstestet.'],
  ['endpoint', 'Do all computers and servers have protection that finds and stops attacks (EDR)?', 'Har alla datorer och servrar ett skydd som upptäcker och stoppar attacker (EDR)?', 'Look in the console for your endpoint protection, and compare the number of devices with your inventory.', 'Titta i konsolen för ert klientskydd och jämför antalet enheter med er inventarielista.'],
  ['patch', 'How soon are serious security updates installed?', 'Hur snabbt installeras allvarliga säkerhetsuppdateringar?', 'Look in Intune or the tool that installs updates. Give the time in days, and say if servers and network devices are included.', 'Titta i Intune eller det verktyg som installerar uppdateringar. Ange tiden i dagar, och om servrar och nätverksutrustning ingår.'],
  ['encryption', 'Are laptops and phones encrypted?', 'Är bärbara datorer och telefoner krypterade?', 'Look at the compliance policies in Intune, or ask whoever sets up the computers.', 'Titta på efterlevnadsprinciperna i Intune, eller fråga den som installerar datorerna.'],
  ['remote', 'Is MFA required for VPN and remote desktop?', 'Krävs MFA för VPN och fjärrskrivbord?', 'MFA in Microsoft 365 only covers this if the VPN signs in with Microsoft Entra ID. Check the settings of the VPN.', 'MFA i Microsoft 365 täcker bara detta om VPN-tjänsten loggar in med Microsoft Entra ID. Kontrollera inställningarna i VPN-tjänsten.'],
  ['watch', 'Does someone watch for security alerts, also at night and on weekends?', 'Bevakar någon säkerhetslarm, även på nätter och helger?', 'Say who does it and during which hours. A service that only sends mail to someone during office hours is not a yes.', 'Skriv vem som gör det och vilka tider. En tjänst som bara mejlar någon på kontorstid är inte ett ja.'],
  ['plan', 'Do you have a written plan for a security incident, and have you practised it?', 'Har ni en skriftlig plan för säkerhetsincidenter, och har ni övat på den?', 'Say when it was last changed and practised. Lantern has checklists for a stolen account and a leaked secret, which can be a part of it.', 'Skriv när den senast ändrades och övades. Lantern har checklistor för ett kapat konto och en läckt hemlighet, som kan vara en del av den.'],
  ['training', 'Do all employees get training about phishing and passwords?', 'Får alla anställda utbildning om nätfiske och lösenord?', 'Say how often, and how many took part last time.', 'Skriv hur ofta, och hur många som deltog senast.'],
  ['leavers', 'Are accounts closed the same day someone leaves?', 'Stängs konton samma dag som någon slutar?', 'This is about your routine. Ask HR for the latest three people who left, and compare with the date their accounts were turned off.', 'Det här handlar om er rutin. Fråga HR om de tre senaste som slutat och jämför med datumet då kontona stängdes av.'],
];

/** The questions that insurance companies and customers often ask, with an honest answer from the evidence. Yes needs complete data and nothing left to do. */
export function securityQuestions(d: Datasets, results: ControlResult[], now: Date, inactiveDays: number, lang: Lang = 'en'): SecurityQuestions {
  const read = <K extends DatasetKey>(k: K) => { const x = d[k] as Datasets[K] | undefined; return x && ['ok', 'partial'].includes(x.status) ? (x.data as DatasetMap[K] | null) : null; }, whole = (...ks: DatasetKey[]) => ks.every((k) => d[k]?.status === 'ok');
  const by = new Map(results.map((r) => [r.controlId, r])), answers: SecurityAnswer[] = [], sv = lang === 'sv';
  const ask = (key: string, en: string, se: string, [state, a, b]: Said, path: string | null, controls: string[] = []) => answers.push({ key, question: sv ? se : en, state, text: sv ? b : a, path, open: state === 'Yes' ? [] : controls.filter((c) => ['FAIL', 'WARNING'].includes(by.get(c)?.status ?? '')) });
  /** An answer straight from one control. A result that says less than yes or no gives not known. */
  const from = (id: string, yes: [string, string], no: [string, string], partly = no): Said => { const s = by.get(id)?.status; return s === 'PASS' ? ['Yes', ...yes] : s === 'FAIL' ? ['No', ...no] : s === 'WARNING' ? ['Partly', ...partly] : UNKNOWN; };
  const share = (good: number, all: number): AnswerState => (good === all ? 'Yes' : good ? 'Partly' : 'No');

  const reach = signInProtection(d), kinds = new Map((read('users') ?? []).map((u) => [u.id, u.kind])), rolesOk = whole('roleAssignments');
  const mfa = (admins: boolean): Said => {
    if (!reach) return UNKNOWN; const all = reach.rows.filter((r) => !admins || r.roles.length), spare = all.filter((r) => kinds.get(r.id) === 'emergency' && r.protection !== 'Protected').length, rows = all.filter((r) => kinds.get(r.id) !== 'emergency'), ok = rows.filter((r) => r.protection === 'Protected'), dark = rows.filter((r) => r.protection === 'Not known').length, late = ok.filter((r) => r.mfa === false).length;
    if (!rows.length || (dark === rows.length)) return UNKNOWN; const safe = whole('users') && (rolesOk || !admins), state: AnswerState = ok.length + dark === rows.length && (dark || !safe) ? 'Not known' : share(ok.length, rows.length);
    const what = admins ? ['accounts with an admin role', 'konton med en administratörsroll'] : ['accounts that can sign in, guests included', 'konton som kan logga in, gäster inräknade'];
    return [state, `The sign-in rules ask for more than a password, normally MFA, for ${ok.length} of ${rows.length} ${what[0]}.${dark ? ` For ${dark} it could not be read.` : ''}${!safe ? ' Not all accounts or roles could be read.' : ''}${late ? ` ${late} of the covered accounts ${late === 1 ? 'has' : 'have'} not registered MFA yet.` : ''}${spare ? ` Left out on purpose: ${spare} emergency ${spare === 1 ? 'account' : 'accounts'}.` : ''}`,
      `Inloggningsreglerna kräver mer än lösenord, normalt MFA, för ${ok.length} av ${rows.length} ${what[1]}.${dark ? ` För ${dark} gick det inte att läsa.` : ''}${!safe ? ' Alla konton eller roller gick inte att läsa.' : ''}${late ? ` ${late} av de konton som omfattas har inte registrerat MFA än.` : ''}${spare ? ` Undantagna med avsikt: ${spare} ${spare === 1 ? 'nödkonto' : 'nödkonton'}.` : ''}`];
  };
  ask('mfa', 'Is MFA required for everyone who signs in to mail and other cloud services?', 'Krävs MFA för alla som loggar in till mejl och andra molntjänster?', mfa(false), '/identity?view=protection', ['CA-001', 'CA-006', 'ID-001']);
  ask('mfa-admins', 'Is MFA required for all administrators?', 'Krävs MFA för alla administratörer?', mfa(true), '/identity?view=protection', ['CA-003', 'PA-002']);

  const old = (): Said => {
    if (!whole('users', 'caPolicies', 'securityDefaults')) return UNKNOWN; if (read('securityDefaults')!.isEnabled) return ['Yes', 'Security defaults block old methods for everyone.', 'Säkerhetsstandarder (security defaults) blockerar gamla metoder för alla.'];
    const { applies } = policyReach(d), stops = read('caPolicies')!.filter((p) => p.state === 'enabled' && p.grantControls.includes('block') && p.includeApps.includes('All') && !p.excludeApps.length && !p.narrowed && !p.limits?.length && !p.signInRiskLevels.length && !p.userRiskLevels.length && !p.transferMethods.length && (p.clientAppTypes.includes('all') || (p.clientAppTypes.includes('exchangeActiveSync') && p.clientAppTypes.includes('other'))));
    const all = read('users')!.filter((u) => u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && u.kind !== 'emergency'), hit = all.map((u) => stops.map((p) => applies(p, u).on)), ok = hit.filter((h) => h.includes(true)).length, dark = hit.filter((h) => !h.includes(true) && h.includes(null)).length; if (!all.length || (dark && ok + dark === all.length)) return UNKNOWN;
    return [share(ok, all.length), stops.length ? `A sign-in rule blocks old methods for ${ok} of ${all.length} accounts that can sign in.` : 'No rule was found that blocks old methods.', stops.length ? `En inloggningsregel blockerar gamla metoder för ${ok} av ${all.length} konton som kan logga in.` : 'Det finns ingen regel som blockerar gamla metoder.'];
  };
  const methods = signInMethods(d, now, inactiveDays), proof = methods?.admins;
  ask('phishing', 'Do administrators use a sign-in method that cannot be phished, such as a passkey or a security key?', 'Använder administratörer en inloggningsmetod som inte går att fiska, till exempel passkey eller säkerhetsnyckel?', !proof?.all || !whole('users', 'mfaRegistration', 'roleAssignments') ? UNKNOWN
    : [share(proof.proof, proof.all), `${proof.proof} of ${proof.all} administrators have registered such a method. This says what they have, not that a rule demands it.`, `${proof.proof} av ${proof.all} administratörer har registrerat en sådan metod. Det visar vad de har, inte att en regel kräver det.`], '/identity?view=methods', ['PA-003']);
  ask('legacy', 'Are old sign-in methods that cannot do MFA blocked?', 'Är gamla inloggningsmetoder som inte klarar MFA blockerade?', old(), '/identity?view=access', ['CA-002']);

  const boxes = new Set((read('skus') ?? []).filter((s) => s.servicePlans.some((p) => MAILBOX.test(p))).map((s) => s.skuId)), roles = roleReview(d, now, inactiveDays), users = read('users') ?? [], chiefs = new Set((read('roleAssignments') ?? []).filter((r) => r.roleId === GLOBAL_ADMIN && r.scope === '/').map((r) => r.principalId)), active = users.filter((u) => u.accountEnabled && chiefs.has(u.id)).length;
  ask('least', 'Is the number of people with the highest access limited?', 'Är antalet personer med högsta behörighet begränsat?', !roles || !rolesOk || !whole('users') ? UNKNOWN : from('PA-001', [`${active} active accounts have the role Global Administrator.`, `Ja. ${active} aktiva konton har rollen Global Administrator.`], [`${active} active accounts have the role Global Administrator. Microsoft recommends fewer than five, and at least two.`, `${active} aktiva konton har rollen Global Administrator. Microsoft rekommenderar färre än fem, och minst två.`]), '/identity?view=privileged', ['PA-001']);
  const people = roles?.rows.filter((r) => !['Remove now', 'Emergency'].includes(r.advice)) ?? [], mixed = roles && whole('users', 'roleAssignments', 'skus') && people.length ? people.filter((r) => { const u = users.find((x) => x.id === r.id)!; return u.userType === 'Member' && u.assignedSkuIds.some((s) => boxes.has(s)); }).length : null;
  ask('separate', 'Do administrators have a separate account for admin work?', 'Har administratörer ett separat konto för administration?', mixed === null ? UNKNOWN : [share(people.length - mixed, people.length), mixed ? `${mixed} of ${people.length} accounts with an admin role also have a mailbox licence, so they are probably used for daily work too.` : `None of the ${people.length} accounts with an admin role has a mailbox licence.`, mixed ? `${mixed} av ${people.length} konton med en administratörsroll har också en licens med brevlåda, så de används troligen även i det dagliga arbetet.` : `Inget av de ${people.length} kontona med en administratörsroll har en licens med brevlåda.`], '/identity?view=privileged');
  const spare = emergencyAccess(d, now);
  ask('emergency', 'Do you have emergency accounts in case everyone else is locked out?', 'Har ni nödkonton om alla andra blir utelåsta?', !spare || !whole('users', 'roleAssignments', 'caPolicies') ? UNKNOWN : [spare.ready >= 2 ? 'Yes' : spare.ready ? 'Partly' : 'No', `${spare.ready} ${spare.ready === 1 ? 'account is' : 'accounts are'} prepared for this. Microsoft recommends two.`, `${spare.ready} ${spare.ready === 1 ? 'konto är förberett' : 'konton är förberedda'} för detta. Microsoft rekommenderar två.`], '/identity?view=privileged');

  // The control also accepts that people approve harmless apps, but that is not a yes to this question.
  const consent = (): Said => {
    if (!whole('authorizationPolicy')) return UNKNOWN; const own = read('authorizationPolicy')!.permissionGrantPolicies.filter((p) => p.startsWith('ManagePermissionGrantsForSelf.'));
    return !own.length ? ['Yes', 'People cannot approve apps on their own.', 'Användare kan inte godkänna appar själva.'] : own.some((p) => p.endsWith('microsoft-user-default-legacy')) ? ['No', 'People can approve apps on their own.', 'Användare kan godkänna appar själva.'] : ['Partly', 'People can approve some apps on their own, within limits.', 'Användare kan godkänna vissa appar själva, inom vissa gränser.'];
  };
  const quiet = (type: 'Member' | 'Guest'): Said => { const on = users.filter((u) => u.userType === type && u.accountEnabled && u.externalUserState !== 'PendingAcceptance' && u.kind !== 'emergency'), seen = on.every((u) => u.lastSignIn !== undefined), idle = on.filter((u) => isInactive(u, now, inactiveDays)).length; if (!whole('users') || !seen) return UNKNOWN;
    return [!idle ? 'Yes' : idle * 2 < on.length ? 'Partly' : 'No', `${idle} of ${on.length} active ${type === 'Guest' ? 'guest accounts have' : 'accounts for our own people and systems have'} not signed in for ${inactiveDays} days.`, `${idle} av ${on.length} aktiva ${type === 'Guest' ? 'gästkonton' : 'konton för egna personer och system'} har inte loggat in på ${inactiveDays} dagar.`]; };
  ask('unused', 'Are accounts that nobody uses turned off?', 'Stängs konton som ingen använder av?', quiet('Member'), '/identity?view=inactive', ['ID-002']);
  ask('outsiders', 'Is access for suppliers and other outsiders removed when it is not used?', 'Tas åtkomst för leverantörer och andra utomstående bort när den inte används?', quiet('Guest'), '/graph?view=outside', ['ID-003', 'ID-008']);
  ask('sharing', 'Do people outside have to sign in to open files that you share?', 'Måste utomstående logga in för att öppna filer som ni delar?', from('SP-001', ['Links that work for anyone are turned off in SharePoint and OneDrive.', 'Länkar som fungerar för vem som helst är avstängda i SharePoint och OneDrive.'], ['Links that work for anyone, without signing in, are allowed in SharePoint and OneDrive.', 'Länkar som fungerar för vem som helst, utan inloggning, är tillåtna i SharePoint och OneDrive.']), '/sharepoint', ['SP-001', 'SP-009']);
  ask('consent', 'Does an administrator have to approve new apps that want to read company data?', 'Måste en administratör godkänna nya appar som vill läsa företagets data?', consent(), '/findings/APP-001', ['APP-001']);

  const mail = whole('mailDomains') ? mailReview(d) : null, stops = mail?.rows.filter((r) => r.dmarc === 'Stops fakes' && ['OK', 'Not needed'].includes(r.spf) && r.dkim !== 'Missing').length ?? 0;
  ask('mail', 'Do you use SPF, DKIM and DMARC to stop fake mail in your name?', 'Använder ni SPF, DKIM och DMARC för att stoppa falska mejl i ert namn?', !mail?.rows.length ? UNKNOWN : [share(stops, mail.rows.length), `All three are in place, and stop fakes, for ${stops} of ${mail.rows.length} domains.`, `Alla tre är på plats, och stoppar förfalskningar, för ${stops} av ${mail.rows.length} domäner.`], '/email', ['EM-001', 'EM-002', 'EM-003']);
  for (const [key, en, se, a, b] of BY_HAND) ask(key, en, se, ['You answer', a, b], null);

  const count = Object.fromEntries((Object.keys(ANSWER_WORD.en) as AnswerState[]).map((s) => [s, answers.filter((x) => x.state === s).length])) as Record<AnswerState, number>, day = now.toISOString().slice(0, 10);
  return { answers, count, text: [sv ? `Svar på säkerhetsfrågor. Underlag från ${day}.` : `Answers to security questions. Evidence from ${day}.`, '', ...answers.flatMap((x, i) => [`${i + 1}. ${x.question}`, `   ${ANSWER_WORD[lang][x.state]}. ${x.text}`, ''])].join('\n') };
}

/** The same answers as a document. */
export function questionBlocks(q: SecurityQuestions, lang: Lang): { summary: string[]; blocks: Block[] } {
  const sv = lang === 'sv', mine = q.answers.filter((a) => a.state !== 'You answer'), yours = q.answers.filter((a) => a.state === 'You answer');
  return {
    summary: [`${mine.length} questions are answered from the evidence: ${q.count.Yes} yes, ${q.count.Partly} partly, ${q.count.No} no${q.count['Not known'] ? `, and ${q.count['Not known']} that could not be read` : ''}. ${yours.length} you have to answer yourself.`, 'Check every answer before you sign a form. An insurance company can refuse to pay if an answer was wrong.'],
    blocks: [{ type: 'heading', text: 'Answered from the evidence' }, { type: 'table', columns: sv ? ['Fråga', 'Svar', 'Underlag'] : ['Question', 'Answer', 'Evidence'], rows: mine.map((a) => [a.question, ANSWER_WORD[lang][a.state], a.text]) },
      { type: 'heading', text: 'You answer these' }, { type: 'text', text: 'Lantern does not read anything that can answer them.' }, { type: 'table', columns: sv ? ['Fråga', 'Var svaret finns'] : ['Question', 'Where to look'], rows: yours.map((a) => [a.question, a.text]) },
      ...(mine.some((a) => a.open.length) ? [{ type: 'heading' as const, text: 'What to do to answer yes' }, { type: 'table' as const, columns: ['Control', 'Action', 'Effort'], rows: [...new Set(mine.flatMap((a) => a.open))].map((id) => { const c = CONTROL_BY_ID.get(id)!; return [id, c.remediation.summary, c.remediation.effort]; }) }] : [])],
  };
}
