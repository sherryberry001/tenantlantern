import { buttonClass } from '@guardian/ui';
import Link from 'next/link';
import { Title, Wrap } from '@/components/parts';
import { SITE } from '@/lib/site';

export const metadata = { title: 'Community' };
const WAYS = [['Report a wrong result', 'You know your tenant. If a control is wrong, tell us which one and why.', '/docs/contributing', 'How to report'], ['Propose a control', 'Something an administrator can act on, decided from read-only data.', '/docs/control-schema', 'What a control looks like'], ['Test it', 'Run the demo and say what was hard to understand.', '/docs/getting-started', 'Run the demo'], ['Find a weakness', 'Report it in private, and get credit if you want.', '/docs/security-policy', 'Security policy']] as const;
export default function Community() {
  return <><Title lead="Guardian is meant to be read, questioned and improved. You do not have to write code to help.">Community</Title><Wrap className="pb-24">
    {SITE.repository ? <a href={SITE.repository} className={buttonClass('primary', 'mb-10 h-11 px-5 text-base')}>Open on GitHub</a> : <p className="mb-10 max-w-2xl rounded-lg bg-medium-soft p-4">The repository is not public yet, because the licence is still being decided. The ways to take part below open when it is.</p>}
    <ul className="grid gap-px overflow-hidden rounded-xl border bg-line sm:grid-cols-2">{WAYS.map(([t, d, h, l]) => <li key={t} className="bg-surface p-6"><h2 className="text-lg font-semibold">{t}</h2><p className="mt-1.5 text-ink-2">{d}</p><Link href={h} className="mt-3 inline-block font-medium text-accent hover:underline">{l}</Link></li>)}</ul><p className="mt-8 text-ink-2">Everyone follows the <Link href="/docs/code-of-conduct" className="text-accent underline decoration-line-strong underline-offset-3 hover:decoration-current">Code of Conduct</Link>.</p></Wrap></>;
}
