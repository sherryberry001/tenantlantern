import './globals.css';
import { PRODUCT } from '@guardian/core/product';
import { Logo } from '@guardian/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Header } from '@/components/chrome';
import { demoHref, FOOTER, NAV, SITE } from '@/lib/site';

const description = 'Open Microsoft 365 assessment that links identity, sharing and app risks, shows the evidence, and tells you what to fix first.';
export const metadata: Metadata = { metadataBase: new URL(SITE.url), title: { default: `${PRODUCT.name}: see how Microsoft 365 risks connect`, template: `%s | ${PRODUCT.name}` }, description, openGraph: { title: PRODUCT.name, description, type: 'website', images: ['/og.png'] }, twitter: { card: 'summary_large_image' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: "try{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}" }} /></head>
      <body className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only z-50 rounded bg-raised px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
        <Header name={PRODUCT.name} nav={NAV} demo={demoHref} repository={SITE.repository} />
        <main id="main" className="flex-1">{children}</main>
        <footer className="border-t bg-sunken"><div className="mx-auto grid max-w-6xl gap-10 px-5 py-12 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div><p className="flex items-center gap-2.5 font-semibold"><Logo />{PRODUCT.name}</p><p className="mt-3 max-w-xs text-sm text-ink-2">{PRODUCT.disclaimer} Microsoft 365, Entra, SharePoint and Copilot are trademarks of Microsoft.</p><p className="mt-3 text-sm text-ink-3">Version {PRODUCT.version}, preview</p></div>
          {FOOTER.map(([title, links]) => <nav key={title} aria-label={title}><p className="mb-2 text-sm font-semibold">{title}</p><ul className="space-y-1.5 text-sm">{links.map(([href, label]) => <li key={href}><Link href={href} className="text-ink-2 hover:text-ink hover:underline">{label}</Link></li>)}</ul></nav>)}
        </div></footer>
      </body>
    </html>
  );
}
