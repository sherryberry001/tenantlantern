import Link from 'next/link';
import { Title, Wrap } from '@/components/parts';

export const metadata = { title: 'Architecture' };
const Box = ({ t, d }: { t: string; d: string }) => <div className="rounded-lg border bg-surface p-4"><p className="font-semibold">{t}</p><p className="mt-1 text-sm text-ink-2">{d}</p></div>;
const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <li className="grid gap-3 border-l-2 border-line-strong py-1 pl-5 lg:grid-cols-[9rem_1fr] lg:items-center"><p className="text-sm font-medium text-ink-3">{label}</p><div className="grid gap-3 sm:grid-cols-2">{children}</div></li>;
export default function Architecture() {
  return <><Title lead="One application, one database and a core library that knows nothing about either.">Architecture</Title><Wrap className="pb-24"><h2 className="mb-5 text-2xl font-semibold">What happens in an assessment</h2><ol className="space-y-6">
    <Row label="1. Start"><Box t="Person or schedule" d="Adds a job. One active job per tenant." /><Box t="Worker" d="Claims the job. Failed jobs are retried." /></Row>
    <Row label="2. Collect"><Box t="Live: Microsoft Graph" d="GET requests with paging, throttling and timeouts." /><Box t="Demo: fictional tenants" d="The same format, made from a fixed seed." /></Row>
    <Row label="3. Evaluate"><Box t="Engine" d="Looks at the status of the data before any control runs." /><Box t="Controls" d="Pure functions that return a result with evidence." /></Row>
    <Row label="4. Store"><Box t="Results" d="Scores, work items and notifications in one transaction." /><Box t="Raw evidence" d="Kept for the two latest assessments." /></Row>
    <Row label="5. Show"><Box t="Application" d="Pages, graph, reports and scripts from the same results." /><Box t="Guardian AI" d="Optional. Gets control IDs and counts, no names." /></Row></ol>
    <h2 className="mt-16 mb-5 text-2xl font-semibold">Built with</h2><p className="max-w-2xl text-ink-2">TypeScript, Next.js, React, Tailwind CSS, Drizzle and PostgreSQL. The demo uses PGlite, which is PostgreSQL inside Node.js, so the database rules are the same.</p><p className="mt-6"><Link href="/docs/architecture" className="font-medium text-accent hover:underline">Details and decisions</Link></p></Wrap></>;
}
