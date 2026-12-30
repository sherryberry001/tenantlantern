import { type AssessmentSettings, COPILOT_STATES, copilotPeople, type Datasets, pilotGroup } from '@lantern/core';
import { buttonClass, Empty, Notice, Panel, Stat, StatRow } from '@lantern/ui';
import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import { DataTable } from './data-table';

const SIZES = [10, 25, 50], MAX_ROWS = 5000, TONES = Object.fromEntries(Object.values(COPILOT_STATES).map((s) => [s.label, s.tone]));
export function CopilotPeopleView({ datasets, base, now, settings, size }: { datasets: Datasets; base: string; now: Date; settings: AssessmentSettings; size?: string }) {
  const c = copilotPeople(datasets, now, settings); if (!c) return <Empty icon={Sparkles} title="Accounts could not be read">Lantern needs them to say who is ready.</Empty>;
  const pick = SIZES.find((s) => String(s) === size) ?? 10, pilot = pilotGroup(datasets, c, pick), ready = c.people.filter((p) => p.state === 'ready' && !p.hasCopilot).length, has = c.people.filter((p) => p.hasCopilot), problem = has.filter((p) => p.state !== 'ready').length;
  const access = (id: string) => `${base}/graph?${new URLSearchParams({ view: 'access', from: id })}`;
  return <div className="space-y-4">
    {c.gaps.length > 0 && <Notice tone="medium" title="This list is not complete">{c.gaps.map((g) => <span key={g} className="block">{g}</span>)}</Notice>}
    <StatRow>
      <Stat label="Ready without Copilot" value={ready} note={`Of ${c.people.length.toLocaleString('en-US')} people with a licence`} />
      <Stat label="Have Copilot today" value={has.length} note={problem ? `${problem} ${problem === 1 ? 'needs' : 'need'} something first` : 'Nothing found that is in the way'} />
      <Stat label="Copilot licences free" value={c.free ?? 'None'} note={c.free === null ? 'No Copilot licences were found' : 'Bought but not assigned'} />
      <Stat Link={Link} href={`${base}/what-if?change=private-groups`} label="Open to everyone" value={c.publicSpaces ?? 'n/a'} note="Public teams and groups that every Copilot user reaches" />
    </StatRow>
    <Panel title="Suggested pilot group" note="People who are ready, chosen so that as many teams as possible are represented. Team owners come first when it is equal, since they can clean up what Copilot finds." action={<nav aria-label="Size of the pilot" className="no-print flex gap-1">{SIZES.map((s) => <Link key={s} href={`${base}/copilot?view=people&size=${s}`} aria-current={s === pick ? 'true' : undefined} className={buttonClass(s === pick ? 'secondary' : 'ghost')}>{s}</Link>)}</nav>}>
      {pilot.people.length ? <><p className="mb-3 text-sm text-ink-2">{pilot.people.length} {pilot.people.length === 1 ? 'person' : 'people'} from {pilot.covered} of {pilot.spaces} teams and groups.{pilot.people.length < pick && ' Nobody else is ready yet.'}</p><ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 xl:grid-cols-3">{pilot.people.map((p) => <li key={p.id} className="min-w-0 break-inside-avoid"><Link href={access(p.id)} className="font-medium hover:underline">{p.name}</Link><span className="block truncate text-xs text-ink-3">{p.teams} {p.teams === 1 ? 'team' : 'teams'}{p.owns > 0 && `, owns ${p.owns}`}</span></li>)}</ul></> : <p className="text-sm text-ink-2">Nobody without Copilot is ready in the data that could be read. Start with the list below.</p>}
    </Panel>
    <DataTable name="copilot-people" columns={[{ key: 'name', label: 'Person' }, { key: 'state', label: 'Status', kind: 'pill', filter: true, tones: TONES }, { key: 'first', label: 'Do this first', wide: true }, { key: 'has', label: 'Copilot', filter: true }, { key: 'teams', label: 'Teams', kind: 'number', hideOnMobile: true }]}
      rows={c.people.slice(0, MAX_ROWS).map((p) => ({ id: p.id, href: access(p.id), sub: p.email, cells: { name: p.name, state: COPILOT_STATES[p.state].label, first: p.first.join('. '), has: p.hasCopilot ? 'Yes' : 'No', teams: p.teams } }))} />
    <Notice>Ready means that Lantern found nothing in the way, not that the person needs Copilot. Lantern does not check if a plan qualifies for the Copilot licence, and does not see what each person works with.{c.skipped > 0 && ` ${c.skipped} ${c.skipped === 1 ? 'account' : 'accounts'} without a paid licence ${c.skipped === 1 ? 'is' : 'are'} left out. Those are often shared mailboxes and admin accounts.`}{c.marked > 0 && ` ${c.marked} ${c.marked === 1 ? 'account' : 'accounts'} marked as something else than a person ${c.marked === 1 ? 'is' : 'are'} left out too.`}</Notice>
  </div>;
}
