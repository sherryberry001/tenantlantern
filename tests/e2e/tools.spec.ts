import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { readSheet, writeSheet } from '../../packages/core/src/xlsx';
import { become, ALDER, BRIGHTWATER, KESTREL, open, toast } from './helpers';

test('tables filter, sort, page and export', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/identity`);
  const rows = page.locator('tbody tr'); await expect(rows).toHaveCount(25);
  const first = await rows.first().textContent(); await page.getByRole('button', { name: 'Next page' }).click(); await expect(rows.first()).not.toHaveText(first!);
  await page.getByRole('button', { name: 'Name' }).click(); const names = await rows.locator('td:first-child > span:first-child').allTextContents(); expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  await page.getByLabel('Filter by state').selectOption('Inactive'); const n = await rows.count(); expect(n).toBeGreaterThan(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]); const csv = readFileSync(await file.path(), 'utf8').trim().split('\r\n'); expect(csv[0]).toContain('"Name"'); expect(csv.length - 1).toBeGreaterThanOrEqual(n);
  await page.getByRole('searchbox').fill('zzzz'); await expect(page.getByText('Nothing matches these filters.')).toBeVisible(); await page.getByRole('button', { name: 'Clear' }).click(); await expect(rows).toHaveCount(25);
});
test('the command palette finds pages, controls and people, and switches tenant', async ({ page }) => {
  await open(page, BRIGHTWATER); await page.keyboard.press('ControlOrMeta+k'); const input = page.getByPlaceholder(/Search pages/);
  await input.fill('legacy authentication'); await page.getByRole('option', { name: /CA-002/ }).click(); await expect(page).toHaveURL(/findings\/CA-002/);
  await page.keyboard.press('ControlOrMeta+k'); await input.fill('brightwater.example'); await expect(page.getByRole('group', { name: 'In this tenant' }).getByRole('option').first()).toBeVisible();
  await input.fill('tenant alder'); await page.getByRole('option', { name: 'Alder & Finch Logistics' }).click(); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alder & Finch Logistics');
  await page.getByRole('button', { name: /^Switch tenant/ }).click(); await page.getByRole('menuitem', { name: /Brightwater/ }).click(); await expect(page.getByRole('heading', { level: 1 })).toHaveText('Brightwater Clinics');
});
test('the graph filters, searches and explains', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/graph`); const nodes = page.getByTestId('risk-map').locator('.react-flow__node'); const all = await nodes.count(); expect(all).toBeGreaterThan(10);
  await page.getByRole('button', { name: 'User', exact: true }).click(); await expect.poll(() => nodes.count()).toBeLessThan(all); await page.getByRole('button', { name: 'User', exact: true }).click(); await expect(nodes).toHaveCount(all);
  await page.locator('section').filter({ hasText: 'Combined risks' }).getByRole('button').nth(1).click(); await expect(page.getByRole('heading', { name: 'Break the chain' })).toBeVisible(); expect(await nodes.count()).toBeLessThan(all);
  await nodes.first().click(); await expect(page.getByText(/^Source: /).first()).toBeVisible();
  const zoom = () => page.locator('.react-flow__viewport').getAttribute('style'); const before = await zoom(); await page.getByRole('button', { name: 'Zoom Out' }).click(); await expect.poll(zoom).not.toBe(before);
});
test('the access view answers for a person, a team and back', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/graph`); await page.getByRole('link', { name: 'Access', exact: true }).click(); await expect(page.getByRole('heading', { name: 'People in the most teams' })).toBeVisible();
  const person = page.locator('section').filter({ hasText: 'People in the most teams' }).getByRole('link').first(), name = (await person.locator('span').first().textContent())!; await person.click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible(); await expect(page.getByTestId('access-map').locator('.react-flow__node').first()).toBeVisible();
  await page.getByLabel('Filter by access').selectOption('Member'); const team = page.locator('tbody tr').first().getByRole('link'), teamName = (await team.textContent())!; await team.click();
  await expect(page.getByRole('heading', { level: 2, name: teamName })).toBeVisible(); await page.getByRole('searchbox', { name: 'Search this table' }).fill(name); await expect(page.locator('tbody tr').first()).toContainText('Member');
  await page.getByRole('searchbox', { name: 'Search teams and groups' }).fill('zzzz'); await page.getByRole('button', { name: 'Find' }).click(); await expect(page.getByText('Nothing matches.', { exact: true })).toBeVisible(); await expect(page.getByRole('heading', { level: 2, name: teamName })).toBeVisible();
  await open(page, `${BRIGHTWATER}/graph?view=access&from=user:nobody`); await expect(page.getByText('That object is not in the latest assessment.')).toBeVisible();
});
test('changes, leaving and comparing people', async ({ page }) => {
  await open(page, `${KESTREL}/graph?view=changes`); await page.getByLabel('Filter by change').selectOption('Role given'); const who = page.locator('tbody tr').first().getByRole('link'), name = (await who.textContent())!; await who.click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible(); await page.getByRole('link', { name: 'If they leave' }).click(); await expect(page.getByRole('heading', { name: 'Remove roles' })).toBeVisible();
  await page.getByRole('link', { name: 'Compare', exact: true }).click(); await expect(page.getByText('Choose a second person in the list.')).toBeVisible();
  const other = page.locator('section').filter({ hasText: 'Compare with' }).locator('ul a').first(), label = (await other.locator('span').first().textContent())!; await other.click();
  await expect(page.getByText(`compared with ${label}`)).toBeVisible(); await page.getByRole('link', { name: 'Swap' }).click(); await expect(page.getByRole('heading', { level: 2, name: label })).toBeVisible();
});
test('an account to protect first shows what a takeover reaches', async ({ page }) => {
  await open(page, `${KESTREL}/graph?view=access`); const first = page.locator('section').filter({ hasText: 'Accounts to protect first' }).getByRole('link').first(); await first.click();
  await expect(page.getByRole('heading', { name: 'What it reaches' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'End its sessions' })).toBeVisible(); await expect(page.getByText('Lantern found no known weakness')).toHaveCount(0);
  await page.getByRole('link', { name: 'Changes view' }).click(); await expect(page.getByText(/^Between .*changes?/)).toBeVisible();
});
test('all owners can be asked at once, and only those who have not been asked', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/graph?view=reviews`); const box = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Ask everyone at once' }) }), link = box.getByRole('link', { name: /^Download \d+ lists$/ }), n = Number((await link.textContent())!.match(/\d+/)![0]);
  const [file] = await Promise.all([page.waitForEvent('download'), link.click()]); expect(file.suggestedFilename()).toMatch(/^access-reviews-.*\.zip$/); expect(readFileSync(await file.path()).subarray(0, 2).toString()).toBe('PK');
  await become(page, 'Ravi Castellan'); await open(page, `${BRIGHTWATER}/graph?view=reviews`); await expect(link).toBeVisible(); await expect(page.getByRole('button', { name: /^Mark all/ })).toHaveCount(0); await become(page, 'Mira Sandoval');
  await open(page, `${BRIGHTWATER}/graph?view=reviews`); await box.getByRole('button', { name: `Mark all ${n} as sent` }).click(); await toast(page, 'Marked as sent.'); await expect(box).toHaveCount(0); expect((await page.request.get(`/api${BRIGHTWATER}/access-review?owner=all`)).status()).toBe(404);
});
test('an access review gives each owner a list to answer', async ({ page }) => {
  await open(page, `${KESTREL}/graph?view=reviews`); const row = page.locator('tbody tr').first(), name = (await row.getByRole('link').textContent())!; await row.getByRole('link').click();
  await expect(page.getByRole('heading', { name: `Access review for ${name}` })).toBeVisible(); await expect(page.getByRole('columnheader', { name: 'Keep', exact: true })).toHaveCount(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download Excel list' }).click()]), rows = readSheet(readFileSync(await file.path()), ['Reference'])!, people = await page.locator('tbody tr').count();
  expect(file.suggestedFilename()).toMatch(/^access-review-.*\.xlsx$/); expect(rows.length).toBe(people);
  const send = (answers: string[]) => page.getByLabel('Choose the answered list').setInputFiles({ name: 'answers.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(writeSheet('x', ['Reference', 'Keep (yes or no)', 'Comment'].map((title) => ({ title, width: 9 })), answers.map((a, i) => [rows[i]!.Reference!, a, 'Changed job']))) });
  await send(['no', 'yes', 'perhaps']); await expect(page.getByText(`1 to remove, 1 to keep, 1 unclear, ${people - 3} without an answer.`)).toBeVisible(); await expect(page.getByText('Changed job').first()).toBeVisible();
  const [script] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ hasText: 'Script to review' }).last().getByRole('button', { name: 'Download' }).click()]); expect(readFileSync(await script.path(), 'utf8')).toContain(rows[0]!.Reference!.split('/')[1]);
  await page.getByRole('button', { name: 'Mark as sent' }).click(); await toast(page, 'Marked as sent.'); await expect(page.getByText('Waiting for the owner to answer.')).toBeVisible();
  await send(['no', 'yes', 'perhaps']); await page.getByRole('button', { name: 'Save the answers' }).click(); await toast(page, 'Answers saved.'); await expect(page.getByText('The owner said no to 1 membership.')).toBeVisible();
  await open(page, `${KESTREL}/graph?view=reviews`); await expect(page.locator('tbody tr').filter({ hasText: name })).toContainText('To remove'); await page.getByLabel('Filter by status').selectOption('Late'); await expect(page.locator('tbody tr')).toHaveCount(1); await page.locator('tbody tr').getByRole('link').click(); await expect(page.getByRole('heading', { name: 'Reminder to the owner' })).toBeVisible();
  await open(page, `${KESTREL}/graph?view=reviews`); await page.locator('tbody tr').filter({ hasText: 'Access still there' }).getByRole('link').click(); await expect(page.getByText('0 of 2 removals confirmed')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Script to review' })).toBeVisible();
  await open(page, `${KESTREL}/graph?view=reviews`); await page.locator('tbody tr').filter({ hasText: name }).getByRole('link').click(); await page.getByRole('button', { name: 'Clear status' }).click(); await toast(page, 'Status cleared.');
  await page.getByLabel('Choose the answered list').setInputFiles({ name: 'photo.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('nothing') }); await expect(page.getByText('This is not an answered Lantern list.')).toBeVisible();
  await page.emulateMedia({ media: 'print' }); await expect(page.getByRole('columnheader', { name: 'Keep', exact: true }).first()).toBeVisible(); await expect(page.getByText('Message to the owner')).toBeHidden(); await page.emulateMedia({ media: 'screen' });
  await page.getByLabel('Messages in').selectOption('Svenska'); await toast(page, 'Saved.'); await expect(page.getByText('Välj ja under "Behåll"')).toBeVisible();
  const [swedish] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download Excel list' }).click()]); expect(readSheet(readFileSync(await swedish.path()), ['Behåll (ja eller nej)', 'Referens'])).toHaveLength(people);
  await page.getByLabel('Messages in').selectOption('English'); await toast(page, 'Saved.'); await expect(page.getByText('choose yes under "Keep"')).toBeVisible();
  await open(page, `${KESTREL}/graph?view=reviews&from=user:nobody`); await expect(page.getByText('That person owns nothing in the latest assessment')).toBeVisible();
  expect((await page.request.get(`/api${KESTREL}/access-review?owner=user:nobody`)).status()).toBe(404);
  await open(page, `${KESTREL}/audit`); await expect(page.locator('tbody').getByText('review.exported').first()).toBeVisible();
});
test('teams that nobody uses have a message and an archive script', async ({ page }) => {
  await open(page, `${KESTREL}/sharepoint?view=unused`); await expect(page.getByText(/^Nothing has happened in \d+ of \d+ teams and groups/)).toBeVisible(); const row = page.locator('tbody tr').filter({ hasText: 'Archive' }).first(); await expect(row).toContainText(/Last used \d+ months ago/); await expect(row.getByText(/^\d{4}-\d\d-\d\d$/)).toBeVisible();
  const box = (title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title }) }), save = async (title: string) => { const [f] = await Promise.all([page.waitForEvent('download'), box(title).getByRole('button', { name: 'Download' }).first().click()]); return readFileSync(await f.path(), 'utf8'); };
  expect(await save('Who to ask')).toContain('nobody seems to use any more'); expect(await save('Archive them')).toContain('Invoke-MgArchiveTeam');
  await open(page, `${KESTREL}/ask`); await expect(page.getByText(/Nobody uses: \d+/).first()).toBeVisible();
});
test('a leaked app secret has a plan, a script and a query', async ({ page }) => {
  await open(page, `${ALDER}/graph?view=access`); const first = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Apps to protect first' }) }).getByRole('link').first(), name = (await first.locator('.font-medium').first().textContent())!; await first.click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible(); await expect(page.getByText('No password and no MFA is asked for.')).toBeVisible(); await expect(page.locator('ol > li').first()).toContainText('Turn off sign-in for the app');
  const save = async (title: string) => { const [f] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).getByRole('button', { name: 'Download' }).click()]); return readFileSync(await f.path(), 'utf8'); };
  expect(await save('Checklist')).toContain(`If a secret leaks: ${name}`); expect(await save('Script to review')).toContain('[switch] $RemoveSecrets'); expect(await save('Which secret was used, and from where')).toContain('AADServicePrincipalSignInLogs');
  await page.getByRole('navigation', { name: 'Questions about this application' }).getByRole('link', { name: 'Access' }).click(); await expect(page.getByText('What this application reaches')).toBeVisible();
});
test('licences can be reused before more are bought', async ({ page }) => {
  await open(page, `${KESTREL}/licences`); const box = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Before you buy more' }) });
  await box.getByLabel('How many').fill('500'); await box.getByLabel('Product').selectOption({ label: 'Microsoft 365 E3' }); await box.getByRole('button', { name: 'Check' }).click();
  await expect(box.getByRole('status')).toContainText(/Buy \d+, not 500\./); await expect(box.getByLabel('How many')).toHaveValue('500'); await expect(box.getByLabel('Product').locator('option:checked')).toHaveText('Microsoft 365 E3');
  await page.getByLabel('Filter by advice').selectOption('Save first'); await expect(page.locator('tbody tr').filter({ hasText: 'Save the mailbox' }).first()).toBeVisible();
  const [f] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ has: page.getByRole('heading', { name: 'Take them back' }) }).getByRole('button', { name: 'Download' }).click()]); expect(readFileSync(await f.path(), 'utf8')).toContain('Set-MgUserLicense');
  await open(page, `${KESTREL}/licences?need=abc&product=x`); await expect(page.getByText('Write a whole number from 1')).toBeVisible();
});
test('secrets that run out have advice, a message and a script', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=credentials`); const rows = page.locator('tbody tr'), box = (title: string) => page.locator('section').filter({ has: page.getByRole('heading', { name: title }) }); await expect(rows.first()).toContainText('nothing replaces it'); await expect(page.getByRole('link', { name: /^Secrets/ })).toBeInViewport({ ratio: 0.95 }); await expect(rows.first()).toContainText('Renew');
  const save = async (title: string) => { const [f] = await Promise.all([page.waitForEvent('download'), box(title).getByRole('button', { name: 'Download' }).first().click()]); return readFileSync(await f.path(), 'utf8'); };
  expect(await save('Who to ask')).toContain('Never send a secret by mail or chat.'); expect(await save('Remove what has run out')).toContain('Remove-MgApplicationPassword');
  await page.getByLabel('Filter by advice').selectOption('Switch over'); await expect(rows).toHaveCount(1); await expect(rows).toContainText('HR Data Bridge');
  await open(page, `${ALDER}/ask`); await expect(page.getByText(/Secrets that run out: \d+/).first()).toBeVisible();
});
test('a new colleague gets what the job needs, and not the roles', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/identity?view=privileged`); await page.locator('tbody tr').filter({ hasText: 'Global Administrator' }).first().getByRole('link').click(); await page.getByRole('link', { name: 'New colleague' }).click();
  await expect(page.getByText(/teams? (or|and) groups? to add, \d+ to ask about and \d+ not to copy\./)).toBeVisible(); const no = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Do not copy' }) }); await expect(no).toContainText('Global Administrator');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ has: page.getByRole('heading', { name: 'Script to review' }) }).getByRole('button', { name: 'Download' }).click()]), code = readFileSync(await file.path(), 'utf8'); expect(file.suggestedFilename()).toBe('add-new-colleague.ps1'); expect(code).toContain('[string]$NewUser'); expect(code).not.toContain('62e90394');
  await open(page, `${ALDER}/graph?view=access&show=new&from=user:47370409-6574-4260-a589-906550eef7fa`); await page.locator('section').filter({ has: page.getByRole('heading', { name: 'Messages to the owners' }) }).locator('summary').first().click(); await expect(page.getByText('[Name] is starting here').first()).toBeVisible();
  await open(page, `${KESTREL}/identity?view=guests`); await page.locator('tbody tr').first().getByRole('link').click(); await expect(page.getByRole('link', { name: 'If they leave' })).toBeVisible(); await expect(page.getByRole('link', { name: 'New colleague' })).toHaveCount(0);
});
test('someone who left one account open is found, with what to remove', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=several`); const first = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Look at these first' }) });
  await expect(first).toContainText('The ordinary account is turned off.'); await first.getByRole('link', { name: 'What to remove' }).click(); await expect(page.getByText('What to hand over and remove')).toBeVisible();
  await open(page, `${KESTREL}/identity?view=several`); await page.getByLabel('Filter by advice').selectOption('Two ways in'); await page.locator('tbody tr').first().getByRole('link').click(); await page.getByRole('link', { name: 'If they leave' }).click();
  await expect(page.getByRole('heading', { name: 'Close their other accounts too' })).toBeVisible();
});
test('a finished review comes back, and keeps the earlier answers', async ({ page }) => {
  const list = () => open(page, `${ALDER}/graph?view=reviews`), due = page.locator('tbody tr').filter({ hasText: 'Due again' }), panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Earlier rounds' }) });
  await list(); const name = (await due.getByRole('link').textContent())!; await due.getByRole('link').click();
  await expect(page.getByText('The last answer is more than 6 months old.')).toBeVisible(); await expect(page.getByText('Not on the last list', { exact: true })).toHaveCount(1); await expect(page.getByText('It also shows who was not on the last list')).toBeVisible(); await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Start a new round' }).click(); await page.getByRole('button', { name: 'Mark as sent' }).click(); await toast(page, 'Marked as sent.'); await expect(panel.locator('tbody tr')).toHaveCount(1); await expect(panel).toContainText('Nothing to remove'); await expect(page.getByText('Not on the last list', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Clear status' }).click(); await toast(page, 'Status cleared.'); await expect(page.getByText('The last answer is more than 6 months old.')).toBeVisible(); await expect(panel).toHaveCount(0);
  await list(); await page.getByLabel('Ask again').selectOption('Never'); await toast(page, 'Saved.'); await expect(due).toHaveCount(0); await expect(page.locator('tbody tr').filter({ hasText: name })).toContainText('Done');
  await page.getByLabel('Ask again').selectOption('Every 6 months'); await toast(page, 'Saved.'); await expect(due).toHaveCount(1);
  await open(page, `${ALDER}/coming-up`); await expect(page.getByRole('link', { name: `Ask ${name} again` })).toBeVisible();
});
test('a plan can be printed, copied to a ticket and downloaded as a script', async ({ page }) => {
  await open(page, `${KESTREL}/graph?view=access`); const person = page.locator('section').filter({ hasText: 'People in the most teams' }).getByRole('link').first(), name = (await person.locator('span').first().textContent())!; await person.click(); await page.getByRole('link', { name: 'If they leave' }).click();
  const save = async (title: string) => { const [f] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).getByRole('button', { name: 'Download' }).click()]); return { name: f.suggestedFilename(), text: readFileSync(await f.path(), 'utf8') }; };
  const list = await save('Checklist'); expect(list.name).toBe('checklist-leaver.txt'); expect(list.text).toContain(name); expect(list.text).toContain('[ ] 1.');
  const script = await save('Script to review'); expect(script.text).toContain('Revoke-MgUserSignInSession'); expect(script.text).not.toContain(name);
  await page.emulateMedia({ media: 'print' }); await expect(page.getByText('Done by:')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Script to review' })).toBeHidden(); await expect(page.getByRole('searchbox')).toHaveCount(0); await page.emulateMedia({ media: 'screen' });
  await page.getByRole('link', { name: 'If taken over' }).click(); await expect(page.getByText('Lists its sign-in methods')).toBeVisible();
});
test('what if shows who a change affects before anyone makes it', async ({ page }) => {
  await open(page, `${KESTREL}/findings/CA-001`); await page.getByRole('link', { name: 'Who is affected' }).click(); await expect(page.getByRole('heading', { level: 2, name: 'Require MFA for everyone' })).toBeVisible();
  await expect(page.getByText(/\d+ better/)).toBeVisible(); await page.getByLabel('Filter by what happens').selectOption('Has to register'); expect(await page.locator('tbody tr').count()).toBeGreaterThan(0);
  await expect(page.locator('section').filter({ has: page.getByRole('heading', { name: 'Checks that would change' }) }).getByRole('link', { name: 'MFA is required for all users' })).toBeVisible();
  await expect(page.getByText(/All \d together: score/)).toBeVisible(); await open(page, `${BRIGHTWATER}/what-if?change=mfa-everyone`); await expect(page.getByText('There is nothing to change here.')).toBeVisible();
});
test('several changes together give a plan to choose from and save', async ({ page }) => {
  await open(page, `${KESTREL}/what-if`); await page.getByRole('link', { name: 'See the plan' }).click(); const steps = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Steps' }) }).locator('ol > li'); await expect(steps.first()).toBeVisible(); const all = await steps.count(); expect(all).toBeGreaterThan(2);
  await page.getByLabel('Make public groups private').uncheck(); await page.getByRole('button', { name: 'Work out' }).click(); await expect(page).toHaveURL(/chosen=1/); await expect(steps).toHaveCount(all - 1);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8'); expect(text).toContain('Change plan, Kestrel Engineering'); expect(text).not.toContain('Make public groups private');
  const tasks = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Make it happen' }) }); await tasks.getByRole('button', { name: 'Save tasks' }).click(); await toast(page, 'Nothing to save. Choose an owner or a date first.');
  await tasks.getByLabel('Same owner for all').selectOption({ label: 'Tess Lindgren' }); await tasks.getByLabel('Due date of step 1').fill('2020-01-01'); await tasks.getByRole('button', { name: 'Save tasks' }).click(); await toast(page, 'Step 1 has a date that has passed.');
  await tasks.getByLabel('Due date of step 1').fill('2031-03-01'); await tasks.getByRole('button', { name: 'Save tasks' }).click(); await toast(page, 'Tasks saved.'); await page.reload(); await expect(tasks.getByLabel('Due date of step 1')).toHaveValue('2031-03-01');
  await tasks.locator('li').first().getByRole('link').click(); await expect(page.getByText(/^Assigned to Tess Lindgren, due 2031-03-01\. Step 1 in a change plan\.$/)).toHaveCount(1);
  await open(page, `${KESTREL}/remediation`); await page.getByLabel('Filter by owner').selectOption('Tess Lindgren'); await expect(page.locator('tbody tr')).toHaveCount(all); // the steps, and one task the demo starts with
  await open(page, `${KESTREL}/what-if?view=plan&chosen=1`); await expect(page.getByText('Choose at least one change.')).toBeVisible();
});
test('the briefing says what changed and what to do next, and can be sent', async ({ page }) => {
  await open(page, KESTREL); await page.getByRole('link', { name: 'Briefing', exact: true }).first().click(); await expect(page.getByRole('heading', { name: 'Do this next' })).toBeVisible();
  const steps = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Do this next' }) }).locator('ol > li'); await expect(steps).toHaveCount(3); const first = (await steps.first().getByRole('link').textContent())!;
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8'); expect(text).toContain(`1. ${first}`); expect(text).toContain((await page.getByRole('heading', { level: 2 }).first().textContent())!);
  await page.getByRole('link', { name: 'Quarter' }).click(); await expect(page).toHaveURL(/days=90/); await expect(page.getByRole('link', { name: 'Quarter' })).toHaveAttribute('aria-current', 'true');
  await page.getByRole('link', { name: 'Who is affected' }).click(); await expect(page).toHaveURL(/what-if\?change=/);
});
test('app review shows what is used and gives a script that only turns off', async ({ page }) => {
  await open(page, `${ALDER}/findings/APP-004`); await page.getByRole('link', { name: 'Which are used' }).click(); await expect(page).toHaveURL(/view=app-review/);
  await expect(page.getByRole('columnheader', { name: 'What to do' })).toBeVisible(); await expect(page.locator('tbody tr').first()).toContainText('Looks unused');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ hasText: 'Where to start' }).getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('turn-off-unused-apps.ps1');
  const code = readFileSync(await file.path(), 'utf8'); expect(code).toContain('-AccountEnabled:$false'); expect(code).not.toContain('Remove-Mg');
  await page.locator('tbody tr').first().getByRole('link').first().click(); await expect(page).toHaveURL(/view=access&from=app/);
});
test('not protected names the exception and leads to what if', async ({ page }) => {
  await open(page, `${ALDER}/findings/CA-006`); await page.getByRole('link', { name: 'Who is not protected' }).click(); await expect(page).toHaveURL(/view=protection/);
  await expect(page.locator('section').filter({ hasText: 'Where the holes are' })).toContainText('through the group MFA exceptions'); await expect(page.locator('tbody tr').first()).toContainText(/Not protected|Partly/);
  await page.getByRole('link', { name: 'What if the exceptions go' }).click(); await expect(page).toHaveURL(/change=clean-exceptions/); await expect(page.getByText(/accounts are affected/)).toBeVisible();
});
test('emergency accounts say what is missing and give a query for alerts', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=privileged`); const box = page.locator('section').filter({ hasText: 'If everyone else is locked out' }); await expect(box).toContainText(/ready/i);
  const [file] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('emergency-accounts.kql'); expect(readFileSync(await file.path(), 'utf8')).toMatch(/SigninLogs\n\| where UserId in \("[0-9a-f-]{36}"/);
});
test('email domains say what fake mail can do and which records to publish', async ({ page }) => {
  await open(page, `${KESTREL}/findings/EM-003`); await page.getByRole('link', { name: 'What to publish' }).click(); await expect(page).toHaveURL(/\/email$/);
  await expect(page.locator('tbody tr').first()).toContainText('kestreleng-group.example'); const box = page.locator('section').filter({ hasText: 'What to publish' });
  const [file] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('dns-records.txt'); const text = readFileSync(await file.path(), 'utf8'); expect(text).toContain('v=DMARC1; p=reject'); expect(text).toContain('p=quarantine'); expect(text).toContain('v=spf1 include:spf.protection.outlook.com include:_spf.newsletter.example -all');
  await open(page, `${BRIGHTWATER}/email`); await expect(page.getByText('Fake mail is stopped for every domain.')).toBeVisible();
});
test('owners finds teams without an active owner and suggests someone', async ({ page }) => {
  await open(page, `${KESTREL}/findings/SP-008`); await page.getByRole('link', { name: 'Who could own them' }).click(); await expect(page).toHaveURL(/view=owners/);
  await expect(page.locator('tbody tr').first()).toContainText('Nobody');
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ hasText: 'Add the suggested owners' }).getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('add-owners.ps1'); expect(readFileSync(await file.path(), 'utf8')).toContain('New-MgGroupOwnerByRef');
});
test('unused access shows what to settle first and gives a script to review', async ({ page }) => {
  await open(page, `${KESTREL}/graph?view=unused`); await expect(page.getByRole('columnheader', { name: 'Settle first' })).toBeVisible(); expect(await page.locator('tbody tr').count()).toBeGreaterThan(0);
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('section').filter({ hasText: 'Where to start' }).getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('remove-unused-access.ps1'); expect(readFileSync(await file.path(), 'utf8')).toContain('SupportsShouldProcess');
  const link = page.locator('tbody tr').first().getByRole('link'), name = (await link.textContent())!; await link.click(); await expect(page).toHaveURL(/view=access/); await expect(page.getByRole('heading', { name }).first()).toBeVisible();
});
test('the licence calculator updates and saves prices', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/licences`); const price = page.getByLabel(/^Price for/).first(), row = page.locator('tbody tr').first();
  await price.fill('100'); const cells = (await row.getByRole('cell').allTextContents()).map(Number); await expect(row.getByRole('cell').last()).toHaveText(`$${((cells[3]! + cells[4]! + cells[5]!) * 100).toLocaleString('en-US')}`);
  await page.getByRole('button', { name: 'Save prices' }).click(); await toast(page, 'Prices saved.'); await page.reload(); await expect(price).toHaveValue('100');
  await price.fill('-5'); await page.getByRole('button', { name: 'Save prices' }).click(); await toast(page, 'A price cannot be negative.');
});
test('scripts can be copied and downloaded', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']); await open(page, `${BRIGHTWATER}/scripts?control=CA-002`); await page.getByRole('button', { name: 'Copy' }).click(); await toast(page, 'Copied.');
  const text = await page.evaluate(() => navigator.clipboard.readText()); expect(text).toContain('SupportsShouldProcess');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toMatch(/^CA-002.*\.ps1$/); expect(readFileSync(await file.path(), 'utf8')).toBe(text);
});
test('the assistant answers with working citations and can be turned off', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/assistant`); await page.getByRole('button', { name: 'What should I fix first?' }).click(); await expect(page.getByText('Local rules', { exact: true })).toBeVisible();
  const cite = page.getByRole('main').getByRole('link', { name: /^[A-Z]{2,3}-\d{3}$/ }).first(), id = await cite.textContent(); await cite.click(); await expect(page).toHaveURL(new RegExp(`findings/${id}$`));
  await open(page, '/settings'); await page.getByLabel(/^Lantern AI/).uncheck(); await page.getByRole('button', { name: 'Save workspace' }).click(); await toast(page, 'Saved.'); await open(page, `${BRIGHTWATER}/assistant`); await expect(page.getByText('Lantern AI is off')).toBeVisible();
  await open(page, '/settings'); await page.getByLabel(/^Lantern AI/).check(); await page.getByRole('button', { name: 'Save workspace' }).click(); await toast(page, 'Saved.');
});
test('schedule, limits and access are saved and checked', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/automation`); await page.getByLabel('How often').selectOption('monthly'); await page.getByRole('button', { name: 'Save schedule' }).click(); await toast(page, 'Saved.'); await page.reload(); await expect(page.getByLabel('How often')).toHaveValue('monthly');
  await open(page, `${BRIGHTWATER}/settings`); const limit = page.getByLabel(/Most Global Administrators/); await limit.fill('1'); await page.getByRole('button', { name: 'Save limits' }).click(); await toast(page, /must be at least 2/);
  await limit.fill('6'); await page.getByRole('button', { name: 'Save limits' }).click(); await toast(page, 'Saved.'); await page.reload(); await expect(limit).toHaveValue('6'); await expect(page.getByLabel(/^Mira Sandoval/)).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Delete assessments' })).toBeDisabled();
});
test('theme, sidebar and mobile menu work', async ({ page }) => {
  await open(page, BRIGHTWATER); const html = page.locator('html'); await page.getByRole('button', { name: 'Use light theme' }).click(); await expect(html).toHaveAttribute('data-theme', 'light'); await page.reload(); await expect(html).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click(); await page.reload(); await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 }); await page.getByRole('button', { name: 'Open menu' }).click(); await page.getByRole('dialog', { name: 'Menu' }).getByRole('link', { name: 'Reports' }).click(); await expect(page).toHaveURL(/\/reports$/); await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0);
});
test('all tenants shows where to start and what they share', async ({ page }) => {
  await open(page, '/tenants'); const start = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Start here' }) }); await expect(start.locator('ol > li').first()).toBeVisible();
  const shared = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Same problem in several tenants' }) }); await expect(shared.getByText(/Open in \d of \d where it could be checked/).first()).toBeVisible();
  await shared.locator('ul > li').first().getByRole('link', { name: 'Kestrel Engineering' }).click(); await expect(page).toHaveURL(/\/findings\//); await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
test('one briefing covers all tenants and can be saved', async ({ page }) => {
  await open(page, '/tenants'); await page.getByRole('link', { name: 'Briefing for all', exact: true }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Briefing for all tenants' })).toBeVisible(); await expect(page.getByRole('main').getByRole('heading', { level: 3 })).toHaveCount(3);
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8'); for (const name of ['Alder', 'Brightwater', 'Kestrel']) expect(text).toContain(name);
  await page.getByRole('link', { name: /^All \d+ shared problems$/ }).click(); await expect(page).toHaveURL(/#shared$/); await page.getByText(/^Show \d+ more$/).click(); await expect(page.locator('#shared details li').first()).toBeVisible(); await page.goBack();
  await page.getByRole('link', { name: 'Quarter' }).click(); await expect(page).toHaveURL(/days=90/); await page.getByRole('main').getByRole('link', { name: 'Kestrel Engineering' }).first().click(); await expect(page).toHaveURL(/\/briefing\?days=90/);
});
test('the monthly report opens as a page and as a PDF', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/reports`); await page.getByRole('listitem').filter({ hasText: 'Monthly report for management' }).getByRole('link', { name: 'View' }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Monthly report for management' })).toBeVisible();
  for (const name of ['Most important now', 'Who does what', 'Risks you have accepted']) await expect(page.getByRole('heading', { name })).toBeVisible();
  const pdf = await page.request.get(`/api${BRIGHTWATER}/reports/monthly.pdf`); expect(pdf.headers()['content-disposition']).toContain('monthly'); expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
});
test('the tenant handbook describes the tenant, and every report comes as Word', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/reports`); await page.getByRole('listitem').filter({ hasText: 'Tenant handbook' }).getByRole('link', { name: 'View' }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Tenant handbook' })).toBeVisible();
  for (const name of ['Administrators', 'Sign-in rules', 'Teams and groups', 'To fill in by hand']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download Word' }).click()]); expect(file.suggestedFilename()).toMatch(/handbook-.*\.docx$/); expect(readFileSync(await file.path()).subarray(0, 2).toString()).toBe('PK');
  for (const x of ['handbook.pdf', 'executive.docx']) expect((await page.request.get(`/api${BRIGHTWATER}/reports/${x}`)).status(), x).toBe(200);
});
test('coming up lists what runs out and saves a calendar file', async ({ page }) => {
  await open(page, BRIGHTWATER); await page.getByRole('link', { name: 'Coming up', exact: true }).first().click(); await expect(page.getByRole('heading', { level: 1, name: 'Coming up' })).toBeVisible(); await expect(page.getByText('Secret', { exact: true }).first()).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Calendar file' }).click()]), text = readFileSync(await file.path(), 'utf8'); expect(file.suggestedFilename()).toBe('coming-up.ics'); expect(text).toMatch(/^BEGIN:VCALENDAR\r\n/); expect(text).toContain('BEGIN:VEVENT');
  await page.getByRole('link', { name: 'Year' }).click(); await expect(page).toHaveURL(/days=365/); await expect(page.getByRole('heading', { name: 'Later' })).toBeVisible();
});
test('copilot readiness goes person by person and suggests a pilot', async ({ page }) => {
  await open(page, `${ALDER}/copilot`); await page.getByRole('link', { name: 'People', exact: true }).click(); const pilot = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Suggested pilot group' }) }); await expect(pilot.locator('ul > li')).toHaveCount(10);
  await pilot.getByRole('link', { name: '25', exact: true }).click(); await expect(page).toHaveURL(/size=25/); await expect(pilot.locator('ul > li')).toHaveCount(25);
  await page.getByLabel('Filter by status').selectOption('Fix first'); await expect(page.locator('tbody tr').first()).toContainText('Fix first');
});
test('an account can be marked, the advice follows, and a viewer cannot change it', async ({ page }) => {
  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'If everyone else is locked out' }) }), pick = page.getByLabel('This account is');
  await open(page, `${ALDER}/identity?view=privileged`); await expect(panel).toContainText('Lantern guesses here'); const link = panel.locator('ul > li').first().getByRole('link').first(), name = (await link.textContent())!; await link.click();
  await pick.selectOption('Emergency account'); await toast(page, 'Saved.'); await expect(page.getByText(/planned as an exception from MFA policies/)).toBeVisible(); const url = page.url();
  await open(page, `${ALDER}/identity?view=privileged`); await expect(panel.locator('ul').first().getByRole('link')).toHaveText([name]); await expect(panel).toContainText('Marked as an emergency account');
  await open(page, `${ALDER}/identity`); await page.getByLabel('Filter by used as').selectOption('Emergency account'); await expect(page.locator('tbody tr')).toHaveCount(1); await expect(page.locator('tbody tr')).toContainText(name);
  await become(page, 'Ravi Castellan'); await open(page, url); await expect(page.getByText('Marked as: Emergency account')).toBeVisible(); await expect(pick).toHaveCount(0);
  await become(page, 'Mira Sandoval'); await open(page, `${ALDER}/audit`); await expect(page.getByText(`${name}: Emergency account`).first()).toBeVisible();
  await open(page, url); await pick.selectOption('A person'); await toast(page, 'Saved.'); await page.reload(); await expect(pick).toHaveValue('');
});
test('changes tells about a new sender and opens the email domains', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/graph?view=changes`); await page.getByLabel('Filter by change').selectOption('Policy settings changed'); await expect(page.locator('tbody tr')).toHaveCount(1); await expect(page.locator('tbody tr')).toContainText('Was: Asks for a compliant device. Now: Asks for a compliant device or a device joined to your domain.'); await expect(page.getByRole('columnheader', { name: 'Changed by' })).toBeVisible(); await expect(page.locator('tbody tr')).not.toContainText('Not in the log');
  await page.getByLabel('Filter by change').selectOption('New sender allowed'); const row = page.locator('tbody tr'); await expect(row).toHaveCount(1); await expect(row).toContainText('include:_spf.newsletter.example');
  await row.getByRole('link').click(); await expect(page.getByRole('heading', { level: 1, name: 'Email domains' })).toBeVisible();
});
test('conditional access is explained in words and can be saved', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=access`); await expect(page.locator('tbody tr').filter({ hasText: 'Require MFA for all users' })).toContainText(/Asks for MFA for everyone, except .*, in every app\./);
  await expect(page.locator('section').filter({ has: page.getByRole('heading', { name: 'Policies to look at' }) }).locator('ul > li').first()).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8'); expect(file.suggestedFilename()).toBe('conditional-access.txt'); expect(text).toContain('Block legacy authentication'); expect(text).toContain('Left out: ');
});
test('not protected leads to what happens when the person signs in', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=protection`); await page.getByLabel('Search').last().fill('Samir Haddad'); await page.getByRole('link', { name: 'Samir Haddad' }).click();
  await expect(page.getByRole('link', { name: 'Signing in' })).toHaveAttribute('aria-current', 'true'); await expect(page.getByRole('listitem').filter({ hasText: 'In a browser, to most apps' })).toContainText('Password is enough');
  await expect(page.locator('tbody tr').first()).toContainText('Left out through the group MFA exceptions');
});
test('mfa methods gives a message for each group', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=methods`); await expect(page.getByText(/If you turn off text messages and calls today, \d+ people have no other way/)).toBeVisible();
  const ask = page.getByRole('listitem').filter({ hasText: 'Register MFA:' }), [file] = await Promise.all([page.waitForEvent('download'), ask.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8'); expect(file.suggestedFilename()).toBe('mfa-register.txt'); expect(text).toMatch(/^Bcc: .+@alderfinch\.example/); expect(text).toContain('mysecurityinfo');
  await page.getByLabel('Filter by level').selectOption('Phone only'); await expect(page.locator('tbody tr').first()).toContainText('Phone number'); await page.locator('tbody tr').first().getByRole('link').click(); await expect(page.getByRole('heading', { name: 'With the right password' })).toBeVisible();
});

test('the overview lists jobs that are ready, and each opens the right page', async ({ page }) => {
  await open(page, ALDER);
  const list = page.getByRole('region', { name: 'Ready to do' }).or(page.locator('section', { has: page.getByRole('heading', { name: 'Ready to do' }) })).first();
  await expect(list).toBeVisible();
  await list.getByText(/^Show \d+ more$/).click();
  await list.getByRole('link', { name: /one more owner/ }).click();
  await expect(page).toHaveURL(/graph\?view=owners/);
});
test('outside companies shows where guests come from, who to ask, and opens the guests', async ({ page }) => {
  await open(page, `${ALDER}/findings/SP-003`); await page.getByRole('link', { name: 'Which companies' }).click(); await expect(page).toHaveURL(/view=outside/);
  const ask = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Who to ask' }) }).locator('ul > li').first(), [file] = await Promise.all([page.waitForEvent('download'), ask.getByRole('button', { name: 'Download' }).click()]); expect(readFileSync(await file.path(), 'utf8')).toContain('Please answer for each one: keep, remove');
  await page.getByRole('link', { name: 'oakenlaw.example' }).click(); await expect(page).toHaveURL(/company=oakenlaw/); await expect(page.locator('tbody tr')).toHaveCount(5); await expect(page.locator('tbody tr').first()).toContainText('oakenlaw.example');
});
test('admin roles come with advice, and a script for roles nobody can use', async ({ page }) => {
  await open(page, `${ALDER}/identity?view=privileged`); const box = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Who should keep the role' }) }); await expect(box).toContainText('cannot use the role');
  const [file] = await Promise.all([page.waitForEvent('download'), box.getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('remove-dead-roles.ps1'); expect(readFileSync(await file.path(), 'utf8')).toContain('SupportsShouldProcess');
  await page.getByLabel('Filter by advice').selectOption('Remove now'); await expect(page.locator('tbody tr')).toHaveCount(1); await expect(page.locator('tbody tr')).toContainText('The account is turned off');
});
test('open to everyone shows what to close first and who to ask', async ({ page }) => {
  await open(page, `${ALDER}/findings/SP-007`); await page.getByRole('link', { name: 'Which to close first' }).click(); await expect(page).toHaveURL(/sharepoint\?view=open/);
  await page.getByLabel('Filter by advice').selectOption('Close first'); await expect(page.locator('tbody tr').filter({ hasText: 'Board Papers' })).toContainText('The name points to the board and management');
  const ask = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Who to ask' }) }).locator('ul > li').first(), [file] = await Promise.all([page.waitForEvent('download'), ask.getByRole('button', { name: 'Download' }).click()]); expect(readFileSync(await file.path(), 'utf8')).toContain('keep it public, make it private');
  await expect(page.getByRole('link', { name: 'Find an owner' })).toBeVisible();
});
test('who to ask puts all questions to one person in one message', async ({ page }) => {
  await open(page, ALDER); await page.getByRole('link', { name: 'One message per person' }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Who to ask' })).toBeVisible();
  const first = page.locator('section').filter({ has: page.getByRole('heading', { name: 'One message each' }) }).getByRole('listitem').filter({ hasText: 'Amara Reyes' }).first(), [file] = await Promise.all([page.waitForEvent('download'), first.getByRole('button', { name: 'Download' }).click()]), text = readFileSync(await file.path(), 'utf8');
  expect(text).toContain('Subject: 3 questions about Microsoft 365'); expect(text).toContain('Driver Handbook'); await first.getByText('Read the message').click(); await expect(first.getByRole('region')).toContainText('Hi Amara Reyes');
  await expect(page.getByText(/One message each instead of \d+ in total/)).toBeVisible();
});
test('messages can be in Swedish, and only for that tenant', async ({ page }) => {
  await open(page, `${KESTREL}/ask`); const pick = page.getByLabel('Messages in'), first = page.locator('section').filter({ has: page.getByRole('heading', { name: 'One message each' }) }).locator('pre').first(); await expect(first).toContainText('Hi ');
  await pick.selectOption('Svenska'); await toast(page, 'Saved.'); await expect(first).toContainText('Jag går igenom vårt Microsoft 365'); await page.reload(); await expect(pick).toHaveValue('sv');
  await open(page, `${ALDER}/ask`); await expect(pick).toHaveValue('en'); await open(page, `${KESTREL}/ask`); await pick.selectOption('English'); await toast(page, 'Saved.'); await expect(first).toContainText('Hi ');
});
test('a question is followed from sent to answered, and a viewer cannot change it', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/ask`); const rows = page.locator('section').filter({ has: page.getByRole('heading', { name: 'One message each' }) }).locator('ul.divide-y > li'), before = await rows.count(), sent = rows.first().getByRole('button', { name: /^Mark as sent/ }), who = (await sent.getAttribute('aria-label'))!.replace('Mark as sent, ', '');
  await sent.click(); await toast(page, 'Saved.'); const row = rows.filter({ has: page.getByRole('link', { name: who, exact: true }) }); await expect(row).toContainText('Asked today'); await expect(page.getByText(/1 with no answer yet/)).toBeVisible();
  await row.getByRole('button', { name: `Got an answer, ${who}` }).click(); await expect(page.getByText('1 person answered')).toBeVisible(); await expect(rows).toHaveCount(before - 1);
  await page.getByText('1 person answered').click(); await page.getByRole('button', { name: `Clear, ${who}` }).click(); await expect(rows).toHaveCount(before);
  await become(page, 'Ravi Castellan'); await open(page, `${BRIGHTWATER}/ask`); await expect(rows.first()).toBeVisible(); await expect(page.getByRole('button', { name: /^Mark as sent/ })).toHaveCount(0); await become(page, 'Mira Sandoval');
});

test('someone says whether a change was meant, and the briefing stops asking', async ({ page }) => {
  const url = `${KESTREL}/graph?view=changes`; await open(page, url); const mine = page.getByRole('listitem', { name: 'Application got more access: Site Provisioning' });
  await expect(page.getByText('Being looked into', { exact: true })).toBeVisible(); await mine.getByRole('textbox').fill('CASE-7'); await mine.getByRole('button', { name: 'Expected' }).click(); await toast(page, 'Saved as: expected.');
  await open(page, `${KESTREL}/briefing`); await expect(page.getByText('Application got more access: Site Provisioning')).toHaveCount(0);
  await open(page, url); await page.getByRole('link', { name: 'All saved changes' }).click(); await expect(page.getByLabel('Filter by answer')).toBeVisible(); await page.getByLabel('Search this table').fill('CASE-7'); await expect(page.locator('tbody tr')).toHaveCount(1); await expect(page.locator('tbody tr')).toContainText('Mira Sandoval: CASE-7');
  await open(page, `${KESTREL}/audit`); await expect(page.getByText('Application got more access: Site Provisioning. Expected. CASE-7').first()).toBeVisible();
  await open(page, url); await page.getByText('Latest answers').click(); await mine.getByRole('button', { name: /Undo/ }).click(); await toast(page, 'The answer is removed.'); await expect(mine.getByRole('button', { name: 'Expected' })).toBeVisible();
  await become(page, 'Ravi Castellan'); await open(page, `${ALDER}/graph?view=changes`); await expect(page.getByRole('heading', { name: /Did someone mean/ })).toBeVisible(); await expect(page.getByRole('button', { name: /^Expected/ })).toHaveCount(0);
});

test('an admin account without a person behind it is pointed out', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/identity?view=privileged`); const box = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Who is behind the account?' }) }), row = box.getByRole('listitem', { name: 'IT Admin' });
  await expect(row).toContainText('Guessed from the name'); await expect(row).toContainText('App permissions, 1 entry'); await expect(page.locator('tbody tr').filter({ hasText: 'IT Admin' })).toContainText('Ask first');
  await open(page, `${BRIGHTWATER}/graph?view=changes`); await expect(page.getByRole('listitem', { name: 'IT Admin' })).toContainText('May be shared');
  await open(page, `${ALDER}/identity?view=privileged`); await expect(page.getByRole('heading', { name: 'Who should keep the role' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Who is behind the account?' })).toHaveCount(0);
});

test('the change report covers the period that was asked for, and shows the answers', async ({ page }) => {
  await open(page, `${KESTREL}/graph?view=changes`); await page.getByRole('link', { name: 'Change report' }).click(); await expect(page.getByRole('heading', { level: 1, name: 'Change report' })).toBeVisible(); await expect(page.getByText(/^Between .* Lantern made \d+ comparisons and found \d+ changes\.$/)).toBeVisible(); await expect(page.getByRole('link', { name: 'Last 90 days' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('cell', { name: /^Being looked into\. Tess Lindgren, .*Asked the service desk$/ })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Who made the changes' })).toBeVisible();
  await page.getByRole('link', { name: 'Last year' }).click(); await expect(page).toHaveURL(/days=365/); await expect(page.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', /changes\.pdf\?days=365$/);
  const pdf = await page.request.get(`/api${KESTREL}/reports/changes.pdf?days=365`); expect(pdf.headers()['content-disposition']).toContain('changes-365-days'); expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  const count = async (days: string) => Number((await (await page.request.get(`/api${KESTREL}/reports/changes.json?days=${days}`)).json()).blocks[0].items[0][1]); expect(await count('30')).toBeLessThan(await count('365')); expect(await count('nonsense')).toBe(await count('90'));
});

test('a change comes with a way back, and says when it is put right but still there', async ({ page }) => {
  const url = `${ALDER}/graph?view=changes`; await open(page, url); const app = page.getByRole('listitem', { name: 'Application got more access: Site Provisioning' });
  await app.getByText('How to put it back').click(); await expect(app.getByText('Remove: Sites.FullControl.All.')).toBeVisible(); await expect(app.getByRole('region', { name: /^Script for/ })).toContainText("'Sites.FullControl.All'"); await expect(app.getByRole('region', { name: /^Script for/ })).not.toContainText('Site Provisioning'); await expect(app.getByText('The latest assessment still has this change.')).toBeVisible();
  const look = app.getByRole('button', { name: /^Look into it/ }); if (await look.count()) { await look.click(); await toast(page, 'Saved as: being looked into.'); }
  await app.getByRole('button', { name: /^Put right/ }).click(); await toast(page, 'Saved as: put right.'); await page.getByText('Latest answers').click(); await expect(app.getByText('Still in place')).toBeVisible();
  await app.getByRole('button', { name: /^Undo/ }).click(); await toast(page, 'The answer is removed.');
});

test('a message asks the person who made the change', async ({ page }) => {
  const url = `${BRIGHTWATER}/graph?view=changes`; await open(page, url); await expect(page.getByRole('heading', { name: 'Ask the person who did it' })).toBeVisible();
  await page.getByText('Read the message').click(); await expect(page.getByRole('region', { name: /^Message to/ })).toContainText('The app Site Provisioning got these permissions, without anyone signed in: Sites.FullControl.All'); await expect(page.getByRole('region', { name: /^Message to/ })).toContainText('call me right away');
  await page.getByRole('button', { name: /^Mark as sent/ }).click(); await toast(page, 'Marked as sent.'); await expect(page.getByRole('heading', { name: 'Ask the person who did it' })).toHaveCount(0); await expect(page.getByRole('textbox', { name: /^Note for Application got more access/ })).toHaveValue(/^Asked /);
});

test('a policy that is off shows who it would stop before anyone turns it on', async ({ page }) => {
  await open(page, `${KESTREL}/identity?view=access`); const box = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Before you turn it on' }) }), row = box.getByRole('listitem', { name: 'Require MFA for all users' });
  await expect(row).toContainText('Check people first'); await row.getByRole('link').click(); await expect(page.getByRole('heading', { name: 'Before you turn on: Require MFA for all users' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ask people to register MFA first' })).toBeVisible(); await expect(page.getByRole('heading', { name: 'Let it only report first' })).toBeVisible(); await expect(page.locator('tbody tr').first()).toContainText('Has to act');
  await page.getByText('Show the script').click(); await expect(page.getByRole('region', { name: 'Script' })).toContainText("'enabledForReportingButNotEnforced'"); await expect(page.getByRole('region', { name: 'Script' })).not.toContainText('Require MFA');
  await page.getByRole('link', { name: 'All policies' }).click(); await expect(page.getByRole('heading', { name: 'Policies to look at' })).toBeVisible();
});

test('two teams for the same thing are shown side by side', async ({ page }) => {
  await open(page, `${KESTREL}/sharepoint`); await page.getByRole('link', { name: /^Look alike/ }).click(); await expect(page).toHaveURL(/view=alike/);
  const set = page.getByRole('listitem', { name: 'Quality' }); await expect(set).toContainText('Easy to mix up'); await expect(set).toContainText('open to everyone here'); await expect(set.getByRole('link', { name: 'Quality Team' })).toHaveAttribute('href', /from=group/);
  await expect(page.getByRole('heading', { name: 'Who to ask' })).toBeVisible(); await open(page, `${BRIGHTWATER}/sharepoint?view=alike`); await expect(page.getByText('Lantern found no teams or groups that look alike.')).toBeVisible();
});

test('what depends on one person is listed with a handover note', async ({ page }) => {
  await open(page, `${BRIGHTWATER}/graph`); await page.getByRole('link', { name: 'Key people' }).click(); await expect(page).toHaveURL(/view=key/);
  const first = page.getByRole('main').getByRole('listitem', { name: 'Elena Dahl' }); await expect(first).toContainText('High'); await expect(first).toContainText(/Site Provisioning stops on \d{4}-\d\d-\d\d if nobody renews it/);
  const [file] = await Promise.all([page.waitForEvent('download'), first.getByRole('button', { name: /Download/ }).click()]); expect(file.suggestedFilename()).toMatch(/^handover-/);
});

test('security questions are answered from the evidence, also as Word', async ({ page }) => {
  await open(page, `${KESTREL}/compliance`); await page.getByRole('link', { name: /^Security questions/ }).click(); await expect(page).toHaveURL(/view=questions/);
  const mfa = page.getByRole('listitem', { name: /^Is MFA required for everyone/ }); await expect(mfa).toContainText('No'); await expect(mfa).toContainText(/for 0 of \d+ accounts/); await expect(mfa.getByRole('link', { name: 'See the evidence' })).toHaveAttribute('href', /view=protection/);
  await expect(page.getByRole('listitem', { name: /^Do you have backups/ })).toContainText('restore test'); const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Word document' }).click()]); expect(file.suggestedFilename()).toMatch(/questions.*\.docx$/);
  await open(page, `${KESTREL}/reports/questions`); await expect(page.getByRole('heading', { name: 'You answer these' })).toBeVisible(); expect((await page.request.get(`/api${KESTREL}/reports/questions.pdf`)).status()).toBe(200);
});

test('a public team that lets people out of a policy is found', async ({ page }) => {
  await open(page, `${ALDER}/identity`); await page.getByRole('link', { name: /^Ways around/ }).click(); await expect(page).toHaveURL(/view=around/);
  const first = page.getByRole('main').getByRole('listitem').filter({ hasText: 'anyone here can join it' }); await expect(first).toContainText('Block legacy authentication'); await expect(first).toContainText('Make the group private');
  await expect(page.getByRole('listitem', { name: 'MFA exceptions' })).toContainText('Security group'); await expect(page.getByRole('heading', { name: 'Who can change the rules' })).toBeVisible();
  await page.locator('tbody tr').first().getByRole('link').first().click(); await expect(page).toHaveURL(/view=access/);
});

test('ending the work with a company gives steps, a script and a message', async ({ page }) => {
  await open(page, `${ALDER}/graph?view=outside`); await page.getByRole('link', { name: 'tidalfreight.example' }).click(); await expect(page.getByRole('heading', { name: 'When you stop working with tidalfreight.example' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Turn off \d+ accounts?$/ })).toBeVisible(); await expect(page.getByRole('link', { name: 'Tidal Freight Planner' })).toBeVisible();
  const script = page.locator('section').filter({ has: page.getByRole('heading', { name: /^Script to turn off/ }) }), [file] = await Promise.all([page.waitForEvent('download'), script.getByRole('button', { name: 'Download' }).click()]); expect(file.suggestedFilename()).toBe('close-tidalfreight.example.ps1'); expect(readFileSync(await file.path(), 'utf8')).toContain('SupportsShouldProcess');
  const letter = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Message to the company' }) }); await letter.locator('summary').click(); await expect(letter).toContainText('On [date] we close your access');
  await open(page, `${ALDER}/graph?view=outside&company=nobody.example`); await expect(page.getByText('Nobody from that company was found')).toBeVisible();
});

test('guests and apps that are not what they seem come with what to do', async ({ page }) => {
  await open(page, `${ALDER}/threats`); await page.getByRole('link', { name: /^Not what it seems/ }).click(); await expect(page).toHaveURL(/view=pretend/);
  await expect(page.locator('tbody tr').filter({ hasText: 'rclone' })).toContainText('can copy all files'); await expect(page.locator('tbody tr').filter({ hasText: 'a1derfinch.example' }).first()).toContainText('easy to take for alderfinch.example'); await expect(page.getByText('Never ask through the account itself').or(page.getByText('Call the person who invited them')).first()).toBeVisible();
  await page.getByLabel('Filter by priority').selectOption('High'); await expect(page.locator('tbody tr')).toHaveCount(2); await page.getByRole('link', { name: 'rclone' }).click(); await expect(page).toHaveURL(/from=app/);
});

test('a team says what stops if you delete it', async ({ page }) => {
  await open(page, `${KESTREL}/sharepoint?view=unused`); await page.locator('tbody tr').filter({ hasText: 'Archive' }).first().getByRole('link').first().click(); await expect(page).toHaveURL(/show=delete/); await expect(page.getByRole('heading', { name: 'What to do, in this order' })).toBeVisible();
  const box = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Message to the members' }) }); await box.locator('summary').click(); await expect(box).toContainText('closes on [date]'); await expect(page.getByRole('heading', { name: 'Archive it first' })).toBeVisible();
  await open(page, `${ALDER}/identity?view=around`); await page.getByRole('main').getByRole('listitem').filter({ hasText: 'anyone here can join it' }).getByRole('link').first().click(); await page.getByRole('link', { name: 'If you delete it' }).click();
  await expect(page.getByText('Stop first')).toBeVisible(); await expect(page.getByText('Everyone in it is let through today, and is blocked afterwards')).toBeVisible(); await expect(page.getByRole('heading', { name: 'Script to archive the team' })).toHaveCount(0);
});
