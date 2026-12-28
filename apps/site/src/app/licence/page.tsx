import { Markdown, Wrap } from '@/components/parts';
import { read } from '@/lib/docs';

export const metadata = { title: 'Licence' };
export default function Page() {
  const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { license?: string; dev?: boolean; link?: boolean; version?: string }> }, by = new Map<string, string[]>();
  for (const [k, p] of Object.entries(lock.packages)) { if (!k.includes('node_modules/') || p.dev || p.link) continue; const l = p.license ?? 'Not stated'; by.set(l, [...(by.get(l) ?? []), k.split('node_modules/').pop()!]); }
  const rows = [...by].map(([l, n]) => [l, [...new Set(n)].sort()] as const).sort((a, b) => b[1].length - a[1].length);
  return <Wrap className="py-14 sm:py-20"><Markdown text={`# Licence\n\nM365 Guardian is licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).\n\nYou may use, change and share it, also commercially. Keep the licence and the notices, and say what you changed. There is no warranty. The licence does not give you the right to use the project's name or logo as your own.\n\nThis is a summary. The licence text is what counts.\n\n## Software we build on\n\nThe list comes from the lock file. It covers everything needed to build and run the platform and this website, also packages for other operating systems.\n\n| Licence | Packages |\n|---|---|\n${rows.map(([l, n]) => `| ${l} | ${n.length}: ${n.slice(0, 12).join(', ')}${n.length > 12 ? ` and ${n.length - 12} more` : ''} |`).join('\n')}\n\nThe typefaces are Hanken Grotesk and JetBrains Mono, both under the SIL Open Font License.\n`} /></Wrap>;
}
