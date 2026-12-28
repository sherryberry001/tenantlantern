import './globals.css';
import { PRODUCT } from '@guardian/core/product';
import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: { default: PRODUCT.name, template: `%s | ${PRODUCT.name}` }, description: PRODUCT.tagline, robots: { index: false } };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const theme = (await cookies()).get('theme')?.value;
  return <html lang="en" data-theme={theme === 'light' || theme === 'dark' ? theme : 'dark'}><body>{children}</body></html>;
}
