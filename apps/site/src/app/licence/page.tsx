import { Markdown, Wrap } from '@/components/parts';
import { read } from '@/lib/docs';

export const metadata = { title: 'Licence' };
export default function Page() {
  const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, { license?: string; dev?: boolean; link?: boolean; version?: string }> }, by = new Map<string, string[]>();
  for (const [k, p] of Object.entries(lock.packages)) { if (!k.includes('node_modules/') || p.dev || p.link) continue; const l = p.license ?? 'Not stated'; by.set(l, [...(by.get(l) ?? []), k.split('node_modules/').pop()!]); }
  const rows = [...by].map(([l, n]) => [l, [...new Set(n)].sort()] as const).sort((a, b) => b[1].length - a[1].length);
  return <Wrap className="py-14 sm:py-20"><Markdown text={`# Licence\n\n> The licence of the project is not decided yet. Until it is, no permission to use, copy or change the code is given.\n\nThe aim is a recognised open-source licence. It will be chosen before the code is published.\n\n## Software we build on\n\nThe list comes from the lock file. It covers everything needed to build and run the platform and this website, also packages for other operating systems.\n\n| Licence | Packages |\n|---|---|\n${rows.map(([l, n]) => `| ${l} | ${n.length}: ${n.slice(0, 12).join(', ')}${n.length > 12 ? ` and ${n.length - 12} more` : ''} |`).join('\n')}\n\nThe typefaces are Hanken Grotesk and JetBrains Mono, both under the SIL Open Font License.\n`} /></Wrap>;
}
