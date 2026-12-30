import { expect, test } from '@playwright/test';
import { ALDER, open, toast } from './helpers';

test('the demo can be deleted per tenant and put back', async ({ page }) => {
  await open(page, `${ALDER}/settings`); await page.getByLabel(/^Type Alder/).fill('Alder & Finch Logistics'); await page.getByRole('button', { name: 'Delete assessments' }).click(); await toast(page, 'Assessments deleted.');
  await open(page, ALDER); await expect(page.getByText('No assessment yet')).toBeVisible();
  for (const p of ['findings', 'identity', 'sharepoint', 'email', 'copilot', 'licences', 'threats', 'compliance', 'remediation', 'graph', 'assistant', 'scripts', 'reports', 'history']) { await open(page, `${ALDER}/${p}`); await expect(page.getByText('No assessment yet'), p).toBeVisible(); }
  await open(page, '/tenants'); await expect(page.getByText('Not assessed').first()).toBeVisible();
  await open(page, '/settings'); await page.getByRole('button', { name: 'Reset demo' }).click(); await toast(page, 'The demo has been reset.'); await open(page, ALDER); await expect(page.getByText('Security posture')).toBeVisible();
});
