import { expect, type Page } from '@playwright/test';

export const ALDER = '/t/7a1d0c52-3f64-4b0e-9a11-0d5e6c2b8f01', BRIGHTWATER = '/t/c3b8e9a4-52d7-4f1c-8e06-9b7f1d4a2c02', KESTREL = '/t/e5f2a7b6-18c9-4d3a-b2f4-6c8d0e1f3a03';
export async function become(page: Page, name: 'Mira Sandoval' | 'Jonah Adeyemi' | 'Tess Lindgren' | 'Ravi Castellan') {
  if (page.url() === 'about:blank') await open(page, '/');
  await page.getByRole('button', { name: /^Account:/ }).click();
  await page.getByRole('menuitem', { name }).click();
  await expect(page.getByRole('button', { name: `Account: ${name}` })).toBeAttached();
}
/** Waits until the page is interactive. The server sends readable HTML before the scripts are ready. */
export const open = (page: Page, url: string) => page.goto(url, { waitUntil: 'networkidle' });
export const toast = (page: Page, text: string | RegExp) => expect(page.getByRole('status').getByText(text).first()).toBeVisible();
