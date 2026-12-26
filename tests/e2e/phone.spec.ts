import { expect, test } from '@playwright/test';

for (const lang of ['en', 'si', 'ta'])
  test(`nothing is cut off on a phone, ${lang}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }]);
    for (const path of ['/', '/plan?start=new', '/plan?start=sample', '/how', '/login', '/report']) {
      await page.goto(path);
      await page.waitForTimeout(900);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(1);
    }
  });

test('the thumb pad walks through the front door', async ({ page }) => {
  await page.goto('/plan?start=sample');
  await page.getByRole('button', { name: 'Walk inside' }).click({ timeout: 20_000 });
  const pad = (await page.getByRole('application', { name: 'Walk' }).boundingBox())!;
  await page.mouse.move(pad.x + pad.width / 2, pad.y + pad.height / 2);
  await page.mouse.down();
  await page.mouse.move(pad.x + pad.width / 2, pad.y + 4);
  await expect(page.getByText('You are in: Living room')).toBeVisible({ timeout: 20_000 });
  await page.mouse.up();
});
