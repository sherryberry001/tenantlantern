import { buttonClass } from '@guardian/ui';
import Link from 'next/link';
import { Shot, Title, Wrap } from '@/components/parts';
import { demoHref } from '@/lib/site';

export const metadata = { title: 'Product' };
const STEPS = [
  ['Read', 'Guardian reads settings, accounts, roles, apps, groups and reports through Microsoft Graph. All permissions are read-only, and you choose how much it may see.', 'dashboard', 'The dashboard with score, trend and what to fix first.'],
  ['Connect', 'It links the objects to each other and looks for weaknesses that meet. Each link points to the record it came from.', 'chain', 'One combined risk with its objects, evidence and the fixes that break it.'],
  ['Fix', 'Every finding has the evidence, the steps and what users will notice. Assign it, get it approved, and do the change yourself.', 'finding', 'A finding with evidence and remediation.'],
  ['Verify', 'The next assessment decides whether it worked. Compare before and after, and share a report that says what was checked and what was not.', 'tenants', 'Three tenants compared on score, readiness and coverage.'],
] as const;
export default function Product() {
  return <><Title lead="Guardian is a web application for people who run or review Microsoft 365. You host it yourself, for one tenant or many.">From settings to a decision</Title><Wrap className="space-y-20 pb-24">{STEPS.map(([t, d, n, alt], i) => <section key={t} className="grid items-start gap-6 lg:grid-cols-[1fr_2fr] lg:gap-12"><div className="lg:sticky lg:top-24"><p className="font-mono text-sm text-ink-3">{i + 1}</p><h2 className="mt-1 text-2xl font-semibold">{t}</h2><p className="mt-3 text-ink-2">{d}</p></div><Shot name={n} alt={alt} /></section>)}
    <section className="grid gap-8 border-t pt-12 sm:grid-cols-2"><div><h2 className="text-xl font-semibold">A good fit</h2><ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-2"><li>You plan to give more people Copilot</li><li>You have to explain risk to someone outside IT</li><li>You look after several tenants</li></ul></div><div><h2 className="text-xl font-semibold">Look elsewhere</h2><ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-2"><li>You need monitoring in real time. Use Microsoft Defender or Sentinel</li><li>You want hundreds of checks in a pipeline. Try Maester or ScubaGear</li><li>You want changes made for you. Guardian only reads</li></ul></div></section>
    <Link href={demoHref} className={buttonClass('primary', 'h-11 px-5 text-base')}>Try the demo</Link></Wrap></>;
}
