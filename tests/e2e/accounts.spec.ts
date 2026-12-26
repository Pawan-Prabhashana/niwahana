import { expect, test } from '@playwright/test';

test('accounts, saving, private links and comments', async ({ page, browser, request, baseURL }) => {
  const health = (await (await request.get('/api/health')).json()) as { database: string };
  test.skip(health.database !== 'ok', 'Needs a database');
  const email = `test-${Date.now()}@example.com`;
  await page.goto('/login');
  await page.getByRole('button', { name: 'I need an account' }).click();
  await page.getByLabel('Your name').fill('Test Family');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a-long-test-password');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'My plans' })).toBeVisible();

  await page.goto('/plan?start=sample');
  await expect(page.getByText('Rs. 84.9 lakhs').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Create a private link' }).click();
  const link = await page.getByRole('textbox', { name: 'Share' }).inputValue();
  expect(link).toMatch(/\/s\/[\w-]{22}$/);

  // A visitor with no account can look and comment, but never sees the savings.
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  const answer = await visitor.goto(link);
  expect(answer!.headers()['referrer-policy']).toContain('no-referrer');
  const html = await answer!.text();
  expect(html).not.toContain('\\"savings\\":20');
  expect(html).toContain('\\"savings\\":0');
  await expect(visitor.getByRole('heading', { name: 'Best plan Niwahana found' })).toBeVisible();
  await visitor.getByLabel('Your name').fill('Uncle <b>Nimal</b>');
  await visitor.getByLabel('Your comment').fill('Ask about the beam <script>alert(1)</script>');
  await visitor.getByRole('button', { name: 'Send comment' }).click();
  await expect(visitor.getByText('Ask about the beam <script>alert(1)</script>')).toBeVisible();

  // Another person cannot open, change or delete the plan, even with its id.
  const plans = (await (await page.request.get('/api/plans')).json()) as { plans: { id: string }[] };
  const id = plans.plans[0].id;
  expect((await visitor.request.get(`/api/plans/${id}`)).status()).toBe(401);
  const other = await browser.newContext({ baseURL });
  await other.request.post('/api/auth/sign-up/email', { headers: { origin: baseURL! }, data: { name: 'Other', email: `other-${Date.now()}@example.com`, password: 'another-long-password' } });
  expect((await other.request.get('/api/plans')).status()).toBe(200);
  expect((await other.request.get(`/api/plans/${id}`)).status()).toBe(404);
  expect((await other.request.delete(`/api/plans/${id}`, { headers: { origin: baseURL! } })).status()).toBe(404);
  // A request from another website is refused, even with the right cookies.
  expect((await page.request.delete(`/api/plans/${id}`, { headers: { origin: 'https://evil.example' } })).status()).toBe(403);
  // Damaged data is refused.
  expect((await page.request.post('/api/plans', { headers: { origin: baseURL! }, data: { project: { version: 1, rooms: [] } } })).status()).toBe(400);

  await page.getByRole('button', { name: 'Switch off this link' }).click();
  await expect(page.getByText('The link is off')).toBeVisible();
  await visitor.goto(link);
  await expect(visitor.getByRole('heading', { name: 'This link does not work' })).toBeVisible();

  await page.goto('/plans');
  page.on('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await page.waitForURL('**/');
  expect((await page.request.get('/api/plans')).status()).toBe(401);
});

test('sign in never sends people to another website', async ({ page }) => {
  for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    expect(await page.content()).not.toContain('evil.example"');
  }
});

test('a failed Google sign-in is explained', async ({ page }) => {
  await page.goto('/login?error=account_not_linked');
  await expect(page.locator('form [role=alert]')).toContainText('Google sign-in did not finish');
});
