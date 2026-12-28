import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Markdown } from '@/components/parts';
import { doc, slugs } from '@/lib/docs';
import { SITE } from '@/lib/site';

type P = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => slugs.map((slug) => ({ slug }));
export async function generateMetadata({ params }: P): Promise<Metadata> { return { title: doc((await params).slug)?.title }; }
export default async function DocPage({ params }: P) {
  const d = doc((await params).slug);
  if (!d) notFound();
  const i = slugs.indexOf(d.slug), near = [slugs[i - 1], slugs[i + 1]].map((s) => (s ? doc(s) : null));
  return (
    <div className="grid min-w-0 grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_12rem]">
      <article className="min-w-0"><Markdown text={d.md} />
        <nav aria-label="Next and previous" className="mt-14 flex max-w-[46rem] justify-between gap-4 border-t pt-5 text-sm">{near.map((n, k) => (n ? <Link key={n.slug} href={`/docs/${n.slug}`} className={k ? 'ml-auto text-right hover:underline' : 'hover:underline'}><span className="block text-ink-3">{k ? 'Next' : 'Previous'}</span><span className="font-medium">{n.title}</span></Link> : null))}</nav>
        {SITE.repository && <p className="mt-6 text-sm"><a href={`${SITE.repository}/blob/main/${d.file}`} className="text-ink-2 hover:underline">Edit this page on GitHub</a></p>}</article>
      {d.sections.length > 2 && <nav aria-label="On this page" className="sticky top-24 hidden self-start xl:block"><p className="mb-2 text-sm font-semibold">On this page</p><ul className="space-y-1.5 text-sm">{d.sections.map((s) => <li key={s.id}><a href={`#${s.id}`} className="text-ink-2 hover:text-ink">{s.title}</a></li>)}</ul></nav>}
    </div>
  );
}
