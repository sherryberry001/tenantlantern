import { CONTROL_BY_ID, DATASETS, fixLeverage } from '@lantern/core';
import { Empty, Notice, PageHeader } from '@lantern/ui';
import { Waypoints } from 'lucide-react';
import { AccessView } from '@/components/access-view';
import { ChangesView } from '@/components/changes-view';
import { ExitView } from '@/components/exit-view';
import { KeyPeopleView } from '@/components/key-people-view';
import { OutsideView } from '@/components/outside-view';
import { OwnersView } from '@/components/owners-view';
import { ReviewView } from '@/components/review-view';
import { UnusedView } from '@/components/unused-view';
import { RiskMap } from '@/components/risk-map';
import { DataGaps, Tabs } from '@/components/shared';
import { datasetsOf, history, lastAnswers, openChanges, reviewRounds, reviews as reviewRecords, savedChanges, unanswered } from '@/server/repo';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'Intelligence graph' };
export default async function Graph({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ risk?: string; view?: string; type?: string; q?: string; from?: string; show?: string; with?: string; all?: string; company?: string }> }) {
  const v = await loadTenant(params), sp = await searchParams, { risk } = sp, g = v.graph, access = sp.view === 'access', changed = sp.view === 'changes', reviews = sp.view === 'reviews', unused = sp.view === 'unused', owners = sp.view === 'owners', outside = sp.view === 'outside', key = sp.view === 'key';
  if (!v.latest || !g || !v.datasets) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const earlier = changed ? await v.c.run(async (tx) => { const [, p] = await history(tx, 2); return { before: p ? { at: p.assessedAt, datasets: sp.all ? null : await datasetsOf(tx, p.id) } : null, open: await openChanges(tx), unanswered: await unanswered(tx), log: sp.all ? await savedChanges(tx) : null }; }) : null;
  const review = reviews ? await v.c.run(async (tx) => ({ records: await reviewRecords(tx), rounds: sp.from ? await reviewRounds(tx, sp.from) : [], last: sp.from ? (await lastAnswers(tx, [sp.from])).get(sp.from) : undefined })) : null;
  const titles = Object.fromEntries([...CONTROL_BY_ID].map(([id, c]) => [id, c.title])), sources = Object.fromEntries(Object.entries(DATASETS).map(([k, d]) => [k, d.label]));
  return (
    <>
      <PageHeader title="Intelligence graph" lead={key ? 'Teams, apps and admin roles that only one person can look after, and who could step in.' : outside ? 'Which companies the people from outside come from, what they open, and who to ask about them.' : owners ? 'Teams that depend on one person, or on nobody, and who could become an owner.' : unused ? 'Accounts that keep access nobody uses, and what to settle before it goes.' : reviews ? 'Who should ask whom about access, with a ready list for every owner.' : changed ? 'What changed in access, settings and email domains, and whether someone meant to do it.' : access ? 'Who reaches what through teams, groups and roles, and why.' : 'Where separate weaknesses meet, why the combination matters, and which single fix breaks it.'} />
      <Tabs base={`${v.base}/graph`} current={key ? 'key' : outside ? 'outside' : owners ? 'owners' : unused ? 'unused' : reviews ? 'reviews' : changed ? 'changes' : access ? 'access' : 'risks'} items={[{ key: 'risks', label: 'Risks' }, { key: 'access', label: 'Access' }, { key: 'changes', label: 'Changes' }, { key: 'unused', label: 'Unused' }, { key: 'owners', label: 'Owners' }, { key: 'key', label: 'Key people' }, { key: 'outside', label: 'Outside' }, { key: 'reviews', label: 'Reviews' }]} />
      {key ? <>
        <DataGaps a={v.latest.assessment} keys={['users', 'groups', 'applications', 'appSignIns', 'roleAssignments']} />
        <KeyPeopleView lang={v.lang} datasets={v.datasets} base={v.base} now={v.now} inactiveDays={v.settings.inactiveUserDays} />
      </> : outside ? <>
        <DataGaps a={v.latest.assessment} keys={sp.company ? ['users', 'groups', 'roleAssignments', 'servicePrincipals', 'applications', 'mailDomains'] : ['users', 'groups', 'roleAssignments']} />
        {sp.company ? <ExitView company={sp.company} lang={v.lang} datasets={v.datasets} base={v.base} now={v.now} inactiveDays={v.settings.inactiveUserDays} /> : <OutsideView lang={v.lang} datasets={v.datasets} base={v.base} now={v.now} inactiveDays={v.settings.inactiveUserDays} />}
      </> : owners ? <>
        <DataGaps a={v.latest.assessment} keys={['users', 'groups']} />
        <OwnersView lang={v.lang} datasets={v.datasets} base={v.base} now={v.now} inactiveDays={v.settings.inactiveUserDays} />
      </> : unused ? <>
        <DataGaps a={v.latest.assessment} keys={['users', 'groups', 'roleAssignments']} />
        <UnusedView datasets={v.datasets} base={v.base} now={v.now} inactiveDays={v.settings.inactiveUserDays} />
      </> : review ? <>
        <DataGaps a={v.latest.assessment} keys={['users', 'groups']} />
        <ReviewView lang={v.lang} records={review.records} rounds={review.rounds} last={review.last} months={v.c.tenant.settings.reviewMonths ?? 0} canEdit={v.canEdit} datasets={v.datasets} base={v.base} tenantId={v.c.tenant.id} owner={sp.from} now={v.now} inactiveDays={v.settings.inactiveUserDays} />
      </> : earlier ? <ChangesView before={earlier.before} open={earlier.open} unanswered={earlier.unanswered} lang={v.lang} log={earlier.log} tenantId={v.c.tenant.id} canEdit={v.canEdit} after={{ at: v.now, datasets: v.datasets }} base={v.base} /> : access ? <>
        <DataGaps a={v.latest.assessment} keys={['users', 'roleAssignments', 'servicePrincipals', 'groups', 'siteSharing']} />
        <AccessView lang={v.lang} tenantId={v.c.tenant.id} canEdit={v.canEdit} datasets={v.datasets} base={v.base} type={sp.type} q={sp.q} from={sp.from} show={sp.show} other={sp.with} now={v.now} inactiveDays={v.settings.inactiveUserDays} inactiveSiteDays={v.settings.inactiveSiteDays} />
        <div className="mt-4"><Notice>This is access through teams, Microsoft 365 groups and roles. Folders, files and SharePoint groups can have their own permissions, and Lantern does not read those. A team or group normally has a SharePoint site that its owners and members can open.</Notice></div>
      </> : <>
      <DataGaps a={v.latest.assessment} keys={['users', 'mfaRegistration', 'roleAssignments', 'applications', 'servicePrincipals', 'riskyUsers', 'groups', 'siteSharing', 'skus']} />
      {g.nodes.length ? <RiskMap key={risk} graph={g} titles={titles} sources={sources} base={v.base} initial={risk ?? null} leverage={fixLeverage(g.chains).slice(0, 5)} /> : <Empty icon={Waypoints} title="No relationships to show">The latest assessment did not collect any related objects.</Empty>}
      <div className="mt-4"><Notice>Every line comes from a collected record. Lantern does not guess about access it has not seen, so nested sharing, item permissions and eligible roles may be missing. The map shows relationships, not proven attacks.</Notice></div>
      </>}
    </>
  );
}
