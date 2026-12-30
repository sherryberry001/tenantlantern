import { isInactive, n } from './controls/helpers';
import { generateScript } from './scripts';
import type { DatasetKey, DatasetMap, Datasets, M365Group } from './types';

const read = <K extends DatasetKey>(d: Datasets, k: K) => (['ok', 'partial'].includes(d[k].status) ? (d[k].data as DatasetMap[K] | null) : null);
/** Whole words. A star at the end also matches longer words, which Swedish and German build a lot of. */
const words = (list: string) => new RegExp(`(?<!\\p{L})(?:${list.split(' ').map((w) => w.replace(/_/g, ' ').replace(/\*$/, '\\p{L}*')).join('|')})(?!\\p{L})`, 'iu');
/** What the name says about the content. English, Swedish, Norwegian, Danish and German. */
const TOPICS: [string, RegExp][] = [
  ['pay and staff', words('hr payroll salary salaries personnel human_resources people_team people_ops recruit* hiring lön löner löne* lønn* løn* gehalt* rekryter* personalärend* personalavdel* personalfrågor personalchef* personalabteilung sjukskriv* rehab* onboarding offboarding')],
  ['money', words('finance finances financial accounting invoice* budget* treasury ekonomi* økonomi* bokför* faktur* kvitto* buchhalt* finanz* rechnung* redovisning* bokslut*')],
  ['the board and management', words('board board_of_directors executive* leadership management_team management_group m&a merger* acquisition* styrelse* ledningsgrupp* styre* bestyrelse* vorstand* geschäftsführ* geschäftsleitung')],
  ['legal matters', words('legal contracts contract juridik* avtal* tvist* gdpr litigation compliance kontrakt* recht vertrag*')],
  ['security', words('security password* lösenord* säkerhet* incident* pentest* sicherheit* sikkerhet* sikkerhed*')],
  ['health', words('patient* medical journaler health hälsa* hälso* sjukvård* clinical')],
  ['deals', words('bid bids bid_team tender* offert* anbud* tilbud* angebot* upphandling*')],
];
const EVERYONE = words('all all_company everyone company-wide companywide news nyheter nyhed* nyheter* intranet* intranät* internt interninfo info information announcement* helpdesk service_desk support social alla alle alla_anställda all_staff welcome välkommen* training utbildning* lunch* fika');
const TEST = words('test* temp tmp demo sandbox labb lab prova'), ENGAGE = /^Group for Answers in Viva Engage/i;

export type OpenAdvice = 'Close first' | 'Ask the owner' | 'Probably for everyone' | 'Leave alone';
export const OPEN_ADVICE: OpenAdvice[] = ['Close first', 'Ask the owner', 'Probably for everyone', 'Leave alone'];
export interface OpenSpace { id: string; name: string; type: 'Team' | 'Group'; advice: OpenAdvice; why: string; members: number; guests: number; label: string | null; files: number | null; /** The active owners. */ owners: string[] }
export interface OpenAsk { id: string; name: string; spaces: string[]; message: string }
export interface OpenSpaces { rows: OpenSpace[]; total: number; staff: number | null; count: Record<OpenAdvice, number>; asks: OpenAsk[]; script: string | null; scripted: number; gaps: string[] }

/** What the name of a team says it is about, or null. */
export const topicOf = (name: string): string | null => TOPICS.find(([, r]) => r.test(name))?.[0] ?? null;

/** Teams and groups that everyone in the organisation can open, and so can Copilot for them. null when groups could not be read. */
export function openSpaces(d: Datasets, now: Date, inactiveDays: number): OpenSpaces | null {
  const groups = read(d, 'groups'); if (!groups) return null;
  const users = read(d, 'users'), byId = new Map((users ?? []).map((u) => [u.id, u])), staff = d.users.status === 'ok' && users ? users.filter((u) => u.accountEnabled && u.userType === 'Member' && !u.kind).length : null, gaps: string[] = [];
  const site = new Map((read(d, 'siteSharing') ?? []).flatMap((s) => (s.groupId ? [[s.groupId, s.siteId] as const] : []))), files = new Map((read(d, 'siteUsage') ?? []).map((s) => [s.id, s.fileCount]));
  const here = (id: string) => { const u = byId.get(id); return !!u && !u.kind && u.accountEnabled && u.userType === 'Member' && !isInactive(u, now, inactiveDays); };
  const judge = (g: M365Group): [OpenAdvice, string] => {
    const topic = topicOf(g.displayName), broad = EVERYONE.test(g.displayName), most = staff !== null && staff >= 5 && g.memberCount >= staff / 2;
    if (ENGAGE.test(g.displayName)) return ['Leave alone', 'Made for Viva Engage. The name says that it must not be deleted'];
    if (g.sensitivityLabel && /confidential|secret|restricted|konfidenti|hemlig|vertraulich|fortrolig/i.test(g.sensitivityLabel)) return ['Close first', `Labelled ${g.sensitivityLabel}, but everyone can open it`];
    if (topic && broad) return ['Ask the owner', `The name points to ${topic}, but it can also be meant for everyone`];
    if (topic) return ['Close first', `The name points to ${topic}`];
    if (most) return ['Probably for everyone', 'At least half of the organisation is in it'];
    if (broad) return ['Probably for everyone', 'The name sounds like it is for everyone. Check that nothing else is stored there'];
    if (TEST.test(g.displayName)) return ['Ask the owner', 'Looks like a test. Perhaps it can go'];
    return ['Ask the owner', g.memberCount ? `${n(g.memberCount, 'member')}, but everyone can open it` : 'No members, but everyone can open it'];
  };
  const mine = new Map<string, OpenSpace[]>(), open = groups.filter((g) => g.visibility === 'Public'), rows = open.map((g): OpenSpace => {
    const [advice, why] = judge(g), s = site.get(g.id), owners = [...new Set(g.ownerIds ?? [])].filter(here);
    const row: OpenSpace = { id: g.id, name: g.displayName, type: g.isTeam ? 'Team' : 'Group', advice, why, members: g.memberCount, guests: g.guestIds.length, label: g.sensitivityLabel, files: s ? files.get(s) ?? null : null, owners: owners.map((o) => byId.get(o)!.displayName).sort((a, b) => a.localeCompare(b)) };
    // One owner is enough to ask, always the same one, so that nobody gets two messages about a team.
    const first = owners.sort((a, b) => byId.get(a)!.displayName.localeCompare(byId.get(b)!.displayName) || a.localeCompare(b))[0];
    if (first && (advice === 'Close first' || advice === 'Ask the owner')) mine.set(first, [...(mine.get(first) ?? []), row]);
    return row;
  });
  const order = (a: OpenSpace, b: OpenSpace) => OPEN_ADVICE.indexOf(a.advice) - OPEN_ADVICE.indexOf(b.advice) || (b.files ?? -1) - (a.files ?? -1) || b.members - a.members || a.name.localeCompare(b.name);
  rows.sort(order);
  if (d.groups.status === 'partial') gaps.push('Not all teams and groups could be read, so some can be missing here.');
  if (!users) gaps.push('Users could not be read, so it is not known who to ask.');
  else if (open.some((g) => !g.ownerIds)) gaps.push('The owners of some groups could not be read, so nobody to ask is shown for them.');
  const first = rows.filter((r) => r.advice === 'Close first'), script = first.length ? generateScript('SP-007', first.map((r) => ({ type: 'group' as const, id: r.id, name: r.name })))?.code ?? null : null;
  return {
    rows, total: groups.length, staff, count: Object.fromEntries(OPEN_ADVICE.map((a) => [a, rows.filter((r) => r.advice === a).length])) as Record<OpenAdvice, number>, script, scripted: script ? first.length : 0, gaps,
    asks: [...mine].map(([id, own]) => { const name = byId.get(id)!.displayName, xs = [...own].sort(order); return { id, name, spaces: xs.map((x) => x.name), message: letter(name, xs) }; }).sort((a, b) => b.spaces.length - a.spaces.length || a.name.localeCompare(b.name)),
  };
}
const letter = (name: string, rows: OpenSpace[]) => [`Hi ${name},`, '', `You own ${rows.length === 1 ? 'a team or group that is' : 'teams or groups that are'} public in Microsoft 365. That means everyone in the organisation can open the files there, and Copilot can use them in answers to anyone here.`, '',
  ...rows.map((r) => `- ${r.name}`), '', `Is that how it should be? Please answer for each one: keep it public, make it private, or delete it because nobody needs it.`, '', 'If it becomes private, only the members can open it. Others can ask to join. You can change it yourself in Teams, under Edit team.', ''].join('\n');
