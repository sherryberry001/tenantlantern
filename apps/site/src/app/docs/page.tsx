import Link from 'next/link';
import { tree } from '@/lib/docs';

export const metadata = { title: 'Documentation' };
const ABOUT: Record<string, string> = { Start: 'Run the demo, or set up a server.', Guides: 'Ideas you can use in your own tenant, with or without Lantern.', 'Live mode': 'Connect real tenants, with only the permissions you choose.', Use: 'What results mean, and how the numbers are made.', Develop: 'How it is built, and how to add to it.' };
export default function Docs() {
  return <div><h1 className="text-4xl font-semibold">Documentation</h1><p className="mt-3 mb-10 text-lg text-ink-2">New here? Start with <Link href="/docs/getting-started" className="text-accent underline decoration-line-strong underline-offset-3 hover:decoration-current">Getting started</Link>.</p><div className="grid gap-10 sm:grid-cols-2">{tree().map((g) => <section key={g.group}><h2 className="text-lg font-semibold">{g.group}</h2><p className="mb-2 text-ink-2">{ABOUT[g.group]}</p><ul className="divide-y border-y">{g.items.map((i) => <li key={i.slug}><Link href={`/docs/${i.slug}`} className="block py-2 font-medium hover:text-accent">{i.title}</Link></li>)}</ul></section>)}</div></div>;
}
