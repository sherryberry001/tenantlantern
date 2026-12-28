import { expect, test } from '@playwright/test';
import { ALDER, become, open, toast } from './helpers';

test('a finding goes from open to verified, with approval, evidence and a report', async ({ page }) => {
  await become(page, 'Tess Lindgren');
  await open(page, `${ALDER}/findings`);
  await page.getByRole('searchbox').fill('PA-002');
  await page.getByRole('link', { name: 'All administrators are registered for MFA' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('All administrators are registered for MFA');
  await expect(page.getByRole('cell', { name: 'Dmitri Keller' })).toBeVisible();

  const panel = page.getByRole('complementary', { name: 'Remediation' });
  await expect(panel.getByRole('button', { name: 'Accept risk' })).toHaveCount(0); // needs admin
  await panel.getByLabel('Owner').selectOption({ label: 'Tess Lindgren' }); await panel.getByLabel('Due date').fill('2030-01-31');
  await panel.getByRole('button', { name: 'Save plan' }).click(); await toast(page, 'Plan saved.');
  await panel.getByRole('button', { name: 'Start work' }).click(); await toast(page, 'Status is now in progress.');
  await panel.getByLabel('Note', { exact: true }).fill('Called both administrators.'); await panel.getByRole('button', { name: 'Add' }).click();
  await expect(panel.getByText('Called both administrators.')).toBeVisible();
  await panel.getByRole('button', { name: 'Request approval' }).click();
  await panel.getByLabel(/^Reason/).fill('Both have a security key now.'); await panel.locator('form').getByRole('button', { name: 'Request approval' }).click();
  await expect(panel.getByText('Awaiting approval', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Approve change' })).toHaveCount(0);

  const url = page.url();
  await become(page, 'Jonah Adeyemi'); await open(page, url);
  await panel.getByRole('button', { name: 'Approve change' }).click(); await expect(panel.getByText('Approved', { exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Simulate the fix' }).click(); await toast(page, /Fix applied/);
  await expect(page.locator('main').getByText('Fail', { exact: true }).first()).toBeVisible(); // nothing passes before a new assessment
  await panel.getByRole('button', { name: 'Reassess' }).click();
  await expect(panel.getByText('Resolved', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText('The control passes in the latest assessment.')).toBeVisible();

  await open(page, `${ALDER}/history`);
  await expect(page.getByRole('listitem').filter({ hasText: 'PA-002' })).toContainText('Resolved');
  await page.getByRole('button', { name: /^Notifications/ }).click(); await expect(page.getByText(/resolved$/).first()).toBeVisible(); await page.keyboard.press('Escape');
  await open(page, `${ALDER}/reports/remediation`); await expect(page.getByRole('row').filter({ hasText: 'PA-002' })).toContainText('resolved');
  const pdf = await page.request.get(`/api${ALDER}/reports/remediation.pdf`); expect(pdf.headers()['content-type']).toContain('application/pdf'); expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  await open(page, `${ALDER}/audit`); await page.getByRole('searchbox').fill('remediation.approved'); await expect(page.getByRole('row').filter({ hasText: 'Jonah Adeyemi' }).first()).toBeVisible();
});
