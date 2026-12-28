import { cn } from '@guardian/ui';
import Image from 'next/image';
import type { ReactNode } from 'react';
import { read, render } from '@/lib/docs';

export function Shot({ name, alt, priority, className }: { name: string; alt: string; priority?: boolean; className?: string }) {
  return <div className={cn('overflow-hidden rounded-xl border bg-surface shadow-pop', className)}>{(['dark', 'light'] as const).map((t) => <Image key={t} src={`/screens/${name}-${t}.webp`} alt={alt} width={2040} height={1275} priority={priority} className={`on-${t} h-auto w-full`} />)}</div>;
}
export const Wrap = ({ children, className }: { children: ReactNode; className?: string }) => <div className={cn('mx-auto w-full max-w-6xl px-5', className)}>{children}</div>;
export function Title({ children, lead }: { children: ReactNode; lead: ReactNode }) { return <Wrap className="pt-14 pb-10 sm:pt-20"><h1 className="max-w-3xl text-4xl leading-[1.1] font-semibold sm:text-5xl">{children}</h1><p className="mt-5 max-w-2xl text-lg text-ink-2">{lead}</p></Wrap>; }
/** A page that shows one of the documents in the repository. */
export async function Markdown({ text }: { text: string }) { return <div className="prose" dangerouslySetInnerHTML={{ __html: await render(text) }} />; }
export async function FilePage({ file }: { file: string }) { return <Wrap className="py-14 sm:py-20"><Markdown text={read(file)} /></Wrap>; }
