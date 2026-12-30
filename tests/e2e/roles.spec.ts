import { expect, test } from '@playwright/test';
import { become, BRIGHTWATER, KESTREL, open } from './helpers';

test('a viewer reads but cannot change, and cannot reach a tenant without access', async ({ page }) => {
  await become(page, 'Ravi Castellan');
  await open(page, '/tenants'); await expect(page.getByRole('main').getByRole('link', { name: 'Brightwater Clinics' }).first()).toBeVisible(); await expect(page.getByRole('heading', { name: 'Start here' })).toBeVisible(); await expect(page.getByRole('main').getByText('Kestrel Engineering')).toHaveCount(0);
  await open(page, BRIGHTWATER); await expect(page.getByRole('button', { name: 'Run assessment' })).toBeDisabled();
  await open(page, `${BRIGHTWATER}/findings/ID-001`); await expect(page.getByRole('button', { name: /Start work|Save plan|Add|Simulate/ })).toHaveCount(0);
  await open(page, `${BRIGHTWATER}/what-if?view=plan`); await expect(page.getByRole('button', { name: 'Work out' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Save tasks' })).toHaveCount(0);
  await open(page, `${BRIGHTWATER}/audit`); await expect(page.getByText('The audit log needs the analyst role.')).toBeVisible();
  for (const p of ['', '/findings', '/graph', '/settings', '/reports/executive']) { await open(page, KESTREL + p); await expect(page.getByText('Kestrel Engineering')).toHaveCount(0); await expect(page.getByRole('heading', { name: 'Page not found' })).toBeAttached(); }
  for (const p of ['/reports/executive.json', '/search?q=an', '/jobs/00000000-0000-4000-8000-000000000000']) expect((await page.request.get(`/api${KESTREL}${p}`)).status(), p).toBe(404);
});
test('my tasks shows each person their own, and only in tenants they can open', async ({ page }) => {
  const section = (name: RegExp) => page.locator('section').filter({ has: page.getByRole('heading', { name }) });
  await become(page, 'Jonah Adeyemi'); await page.getByRole('link', { name: 'My tasks' }).click(); await expect(section(/^Waiting for your approval/).getByText('Brightwater Clinics')).toBeVisible();
  await expect(page.getByRole('main').getByText('Awaiting approval', { exact: true }).first()).toHaveClass(/medium/);
  await become(page, 'Tess Lindgren'); await open(page, '/tasks'); await expect(section(/^Waiting for someone else/).getByText('Brightwater Clinics')).toBeVisible(); await expect(page.getByRole('heading', { name: /^Waiting for your approval/ })).toHaveCount(0);
  await become(page, 'Ravi Castellan'); await open(page, '/tasks'); await expect(page.getByText('Nothing waits for you')).toBeVisible(); await expect(page.getByRole('main').getByText('Kestrel Engineering')).toHaveCount(0);
});
test('requests from another site are refused', async ({ request }) => {
  expect((await request.post(`/api${BRIGHTWATER}/assistant`, { headers: { origin: 'https://evil.example' }, data: { question: 'What first?' } })).status()).toBe(403);
  expect((await request.post('/api/auth/signout', { headers: { origin: 'https://evil.example' } })).status()).toBe(403);
});
test('responses carry the security headers', async ({ request }) => {
  const h = (await request.get(BRIGHTWATER)).headers();
  expect(h['content-security-policy']).toMatch(/script-src [^;]*'nonce-/); expect(h['content-security-policy']).toContain("frame-ancestors 'none'"); expect(h['x-content-type-options']).toBe('nosniff'); expect(h['x-powered-by']).toBeUndefined();
});
test('bad addresses give a page, not an error', async ({ page, request }) => {
  for (const p of [`${BRIGHTWATER}/findings/XX-1`, `${BRIGHTWATER}/reports/nope`, '/controls/XX-1']) { await open(page, p); await expect(page.getByRole('heading', { name: 'Page not found' }), p).toBeAttached(); }
  for (const p of ['/t/abc', "/t/' or 1=1", `/api${BRIGHTWATER}/reports/executive.exe`, `/api${BRIGHTWATER}/reports/../../x.pdf`]) expect((await request.get(p)).status(), p).toBe(404);
});
