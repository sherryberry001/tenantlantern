import { CATEGORY_LABELS, CONTROLS, REPORT_KINDS, SCRIPT_TEMPLATES } from '@guardian/core';
import Link from 'next/link';
import { Title, Wrap } from '@/components/parts';

export const metadata = { title: 'Features' };
const LIST: [string, [string, string][]][] = [
  ['Assess', [['Security scanner', `${CONTROLS.length} controls with evidence and affected objects.`], ['Identity', 'Users, guests, roles, MFA, Conditional Access, apps and credentials in tables you can filter and export.'], ['SharePoint governance', 'Sharing, ownership, labels and activity for sites and groups.'], ['Copilot readiness', 'Six weighted areas and an ordered plan.'], ['Threat signals', 'Alerts and risky users from Microsoft, kept apart from risky settings.'], ['Compliance evidence', 'Results by reference in NIST CSF 2.0, ISO 27001:2022 and GDPR. Evidence, not certification.']]],
  ['Understand', [['Intelligence graph', 'How objects connect, where weaknesses meet and which fix breaks the chain.'], ['Transparent scores', 'Open any score to see the calculation and the coverage.'], ['History', 'Compare any two assessments.'], ['Guardian AI', 'Questions about the assessment, answered with references. Works without a language model.']]],
  ['Act', [['Remediation', 'Owner, due date, notes, approval, risk acceptance and false positives.'], ['PowerShell studio', `${SCRIPT_TEMPLATES.length} scripts with impact, permissions and rollback.`], ['Licences', 'Unused and overlapping licences with your own prices.'], ['Reports', `${Object.keys(REPORT_KINDS).length} reports as PDF, CSV, JSON or print, and a comparison of tenants.`]]],
  ['Run', [['Several tenants', 'Access is given per person and tenant.'], ['Automation', 'Daily, weekly or monthly assessments with retries and notifications in the app.'], ['Audit log', 'Who did what. Nobody can edit it in Guardian.'], ['Retention', 'Decide how long results are kept, and delete them when you want.']]],
];
export default function Features() {
  const cats = Object.entries(CATEGORY_LABELS).map(([k, l]) => [l, CONTROLS.filter((c) => c.category === k).length] as const);
  return <><Title lead="Everything here works in the demo. Live mode uses the same engine, but has not been verified against a real tenant yet.">What is in the box</Title><Wrap className="pb-24">{LIST.map(([t, items]) => <section key={t} className="grid gap-6 border-t py-10 lg:grid-cols-[1fr_3fr]"><h2 className="text-2xl font-semibold">{t}</h2><dl className="grid gap-x-10 gap-y-6 sm:grid-cols-2">{items.map(([a, b]) => <div key={a}><dt className="font-semibold">{a}</dt><dd className="mt-1 text-ink-2">{b}</dd></div>)}</dl></section>)}
    <section className="grid gap-6 border-t py-10 lg:grid-cols-[1fr_3fr]"><h2 className="text-2xl font-semibold">Controls by area</h2><div><ul className="grid gap-x-10 sm:grid-cols-2">{cats.map(([l, n]) => <li key={l} className="flex justify-between border-b py-2"><span>{l}</span><span className="font-medium tabular-nums">{n}</span></li>)}</ul><Link href="/docs/controls" className="mt-5 inline-block font-medium text-accent hover:underline">See every control</Link></div></section></Wrap></>;
}
