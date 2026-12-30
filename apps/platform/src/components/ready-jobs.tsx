import type { ReadyJob } from '@lantern/core';
import { Panel, Pill } from '@lantern/ui';
import Link from 'next/link';

const SHOWN = 6, GRID = 'grid gap-x-8 md:grid-cols-2';
export function ReadyJobs({ jobs, base }: { jobs: ReadyJob[]; base: string }) {
  if (!jobs.length) return null;
  const line = (j: ReadyJob) => <li key={j.key} className="border-t"><Link href={`${base}${j.path}`} className="group flex h-full items-start justify-between gap-4 py-2.5"><span className="min-w-0"><span className="block font-medium group-hover:underline">{j.title}</span><span className="block text-sm text-ink-2">{j.why}</span></span><Pill className="shrink-0">{j.have}</Pill></Link></li>;
  return <Panel className="mb-4" title="Ready to do" note="Lantern has found who and what, and prepared the rest. You decide, and nothing is sent or changed by itself." action={jobs.some((j) => j.have === 'Message') ? <Link href={`${base}/ask`} className="text-sm text-accent hover:underline">One message per person</Link> : undefined}>
    <ul className={`-mt-[17px] ${GRID}`}>{jobs.slice(0, SHOWN).map(line)}</ul>
    {jobs.length > SHOWN && <details className="border-t pt-2"><summary className="cursor-pointer py-1 text-sm font-medium">Show {jobs.length - SHOWN} more</summary><ul className={GRID}>{jobs.slice(SHOWN).map(line)}</ul></details>}
  </Panel>;
}
