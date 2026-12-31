import { CONTROL_BY_ID, lookAlikes, openSpaces, prioritise, score, SHARING_LABEL, unusedTeams } from '@lantern/core';
import { Notice, PageHeader, Panel, Stat, StatRow } from '@lantern/ui';
import { type Column, DataTable, type Row } from '@/components/data-table';
import { AlikeView } from '@/components/alike-view';
import { OpenView } from '@/components/open-view';
import { TidyView } from '@/components/tidy-view';
import { DataGaps, day, FindingList, ScoreDetails, Tabs } from '@/components/shared';
import { loadTenant, NoAssessment } from '@/server/view';

export const metadata = { title: 'SharePoint governance' };
export default async function SharePoint({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string; q?: string }> }) {
  const v = await loadTenant(params), sp = await searchParams, d = v.datasets;
  if (!v.latest || !d) return <NoAssessment c={v.c} jobId={v.jobId} />;
  const rs = v.latest.results.filter((r) => ['sharepoint', 'data-governance'].includes(CONTROL_BY_ID.get(r.controlId)!.category)), s = score(rs), t = d.sharepointSettings.data, sites = d.siteUsage.data ?? [], groups = d.groups.data ?? [], links = new Map((d.siteSharing.data ?? []).map((x) => [x.siteId, x]));
  const siteCols: Column[] = [{ key: 'name', label: 'Site' }, { key: 'owner', label: 'Owner' }, { key: 'state', label: 'State', kind: 'pill', filter: true, tones: { Inactive: 'medium', Active: 'good' } }, { key: 'last', label: 'Last activity', kind: 'date' }, { key: 'files', label: 'Files', kind: 'number', hideOnMobile: true }, { key: 'anon', label: 'Anyone links', kind: 'number' }, { key: 'org', label: 'Organisation links', kind: 'number', hideOnMobile: true }];
  const siteRows: Row[] = sites.map((x) => { const l = links.get(x.id), days = x.lastActivity ? (v.now.getTime() - Date.parse(x.lastActivity)) / 864e5 : Infinity; return { id: x.id, sub: x.url, cells: { name: x.name, owner: x.owner, state: days >= v.settings.inactiveSiteDays ? 'Inactive' : 'Active', last: day(x.lastActivity), files: x.fileCount, anon: l ? l.anonymousItems : 'Not scanned', org: l ? l.organisationItems : 'Not scanned' } }; });
  if (!links.size) for (const c of siteCols) if (c.key === 'anon' || c.key === 'org') c.kind = 'text';
  const key = ['sites', 'groups', 'open', 'unused', 'alike'].includes(sp.view ?? '') ? sp.view! : 'overview';
  const open = openSpaces(d, v.now, v.settings.inactiveUserDays, v.lang), tidy = unusedTeams(d, v.now, v.settings, v.lang), alike = lookAlikes(d, v.now, v.settings, v.lang);
  return (
    <>
      <PageHeader title="SharePoint governance" lead="Sharing, ownership and lifecycle for sites and Microsoft 365 groups." />
      <Tabs base={`${v.base}/sharepoint`} current={key} items={[{ key: 'overview', label: 'Overview' }, { key: 'sites', label: 'Sites', count: sites.length }, { key: 'groups', label: 'Groups and teams', count: groups.length }, { key: 'open', label: 'Open to everyone', count: open?.rows.length ?? 0 }, { key: 'unused', label: 'Not used', count: tidy?.rows.filter((r) => r.advice !== 'Leave alone').length ?? 0 }, { key: 'alike', label: 'Look alike', count: alike?.sets.length ?? 0 }]} />
      <DataGaps a={v.latest.assessment} keys={key === 'open' ? ['groups', 'users'] : key === 'unused' || key === 'alike' ? ['groups', 'groupActivity', 'users'] : ['sharepointSettings', 'siteUsage', 'groups', 'siteSharing']} />
      {key === 'overview' && <>
        <StatRow className="mb-4"><Stat label="Governance score" value={s.value ?? 'n/a'} note={`Coverage ${s.coverage}%`} /><Stat label="Public groups" value={groups.filter((g) => g.visibility === 'Public').length} note={`of ${groups.length}`} /><Stat label="Groups with guests" value={groups.filter((g) => g.guestIds.length).length} /><Stat label="Sites without owner" value={sites.filter((x) => !x.owner).length} note={`of ${sites.length}`} /></StatRow>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]"><Panel title="Findings"><FindingList results={prioritise(rs)} base={v.base} /></Panel><div className="space-y-4">
          <Panel title="Tenant sharing settings">{t ? <dl className="space-y-2 text-sm">{[['External sharing', SHARING_LABEL[t.sharingCapability]], ['Guests can reshare', t.isResharingByExternalUsersEnabled ? 'Yes' : 'No'], ['Domain restriction', { none: 'None', allowList: 'Allow list', blockList: 'Block list' }[t.sharingDomainRestrictionMode]], ['Legacy authentication', t.isLegacyAuthProtocolsEnabled ? 'Allowed' : 'Blocked'], ['Idle session sign-out', t.idleSignOutEnabled ? 'On' : 'Off']].map(([k, x]) => <div key={k} className="flex justify-between gap-3"><dt className="text-ink-2">{k}</dt><dd className="text-right font-medium">{x}</dd></div>)}</dl> : <p className="text-sm text-ink-2">These settings could not be read.</p>}</Panel>
          <Panel title="Score"><ScoreDetails s={s} /></Panel>
          <Notice title="Three levels of assessment">Sharing settings apply to the whole tenant. Ownership, activity and visibility are checked per site or group. Links are checked per item, but only at the top level of each group site&apos;s default library.</Notice>
        </div></div></>}
      {key === 'sites' && <DataTable key={sp.q} name="sites" initialQuery={sp.q ?? ''} columns={siteCols} rows={siteRows.slice(0, 5000)} />}
      {key === 'open' && <OpenView open={open} base={v.base} />}
      {key === 'unused' && <TidyView tidy={tidy} base={v.base} />}
      {key === 'alike' && <AlikeView alike={alike} base={v.base} />}
      {key === 'groups' && <DataTable key={sp.q} name="groups" initialQuery={sp.q ?? ''} columns={[{ key: 'name', label: 'Group' }, { key: 'visibility', label: 'Visibility', kind: 'pill', filter: true, tones: { Public: 'high' } }, { key: 'label', label: 'Sensitivity label', filter: true }, { key: 'owners', label: 'Owners', kind: 'number' }, { key: 'members', label: 'Members', kind: 'number', hideOnMobile: true }, { key: 'guests', label: 'Guests', kind: 'number' }]} rows={groups.map((g) => ({ id: g.id, href: `${v.base}/graph?view=access&from=group:${g.id}`, sub: g.isTeam ? 'Team' : 'Group', cells: { name: g.displayName, visibility: g.visibility, label: g.sensitivityLabel, owners: g.ownerCount, members: g.memberCount, guests: g.guestIds.length } }))} />}
    </>
  );
}
