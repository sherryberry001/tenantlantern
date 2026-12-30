import { type Task, TASK_GROUPS, type TaskGroup, whenDue } from '@lantern/core';
import { cn, Empty, PageHeader, Panel, Pill, Severity } from '@lantern/ui';
import { ListTodo } from 'lucide-react';
import Link from 'next/link';
import { PrintButton } from '@/components/print-button';
import type { WorkStatus } from '@/db/schema';
import { myTasks } from '@/server/fleet';
import { WORK_LABEL, WORK_TONE } from '@/server/roles';
import { requireViewer } from '@/server/session';

const TITLES: Record<TaskGroup, [string, string]> = {
  approve: ['Waiting for your approval', 'Someone cannot go on before you answer.'], late: ['Late', 'Do it, or choose a new date.'], week: ['Next 7 days', ''], later: ['Later', ''], undated: ['No date', 'Choose a date, so that it does not get forgotten.'],
  waiting: ['Waiting for someone else', 'You asked for approval, or another person has to approve it.'], nobody: ['Nobody has these', 'They have a date, but no owner.'],
};
export const metadata = { title: 'My tasks' };
export default async function Tasks() {
  const v = await requireViewer(), tasks = await myTasks(v, new Date()), several = v.tenants.length > 1, own = tasks.filter((t) => !['nobody', 'waiting'].includes(t.group)).length;
  const row = (t: Task) => <li key={`${t.tenantId}${t.controlId}`} className="grid break-inside-avoid gap-x-6 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto]">
    <div className="min-w-0"><Link href={`/t/${t.tenantId}/findings/${t.controlId}`} className="font-medium hover:underline">{t.title}</Link><p className="text-sm text-ink-2">{t.now}</p>{several && <p className="text-sm text-ink-3">{t.tenant}</p>}</div>
    <div className="flex flex-wrap items-center gap-2 text-sm sm:justify-end"><Severity level={t.severity} />{t.status !== 'open' && <Pill tone={WORK_TONE[t.status as WorkStatus]}>{WORK_LABEL[t.status as WorkStatus]}</Pill>}{t.days !== null && <span className={cn('whitespace-nowrap tabular-nums', t.days < 0 ? 'font-medium text-critical' : 'text-ink-2')}>{t.days < 0 ? `${whenDue(t.days).replace(' ago', ' late')}` : whenDue(t.days)}</span>}</div></li>;
  return (
    <>
      <PageHeader title="My tasks" lead={own ? `${own} ${own === 1 ? 'task' : 'tasks'} for you${several ? ` in the ${v.tenants.length} tenants you have access to` : ''}.` : 'What you own, and what waits for you.'}>{tasks.length > 0 && <PrintButton />}</PageHeader>
      <div className="space-y-4">
        {!own && <Panel><Empty icon={ListTodo} title="Nothing waits for you">A finding becomes your task when someone makes you its owner. Do that on the finding, or for several at once in What if.</Empty></Panel>}
        {TASK_GROUPS.map((g) => { const list = tasks.filter((t) => t.group === g); return list.length > 0 && <Panel key={g} title={`${TITLES[g][0]} (${list.length})`} note={TITLES[g][1] || undefined} bodyClass="p-0"><ul className="divide-y">{list.map(row)}</ul></Panel>; })}
      </div>
    </>
  );
}
