import { expect, type Page, test } from '@playwright/test';

/** Any script error or blocked resource fails the test. */
test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Hydration|Minified React/.test(m.text())) throw new Error(m.text()); });
});
const sample = async (page: Page) => {
  await page.goto('/plan?start=sample');
  await expect(page.getByText('Rs. 84.9 lakhs').first()).toBeVisible({ timeout: 20_000 });
};

test('a story becomes a house with a plan', async ({ page }) => {
  await page.goto('/plan?start=new');
  await page.getByLabel('Your story').fill('We are a family of 5 with 12 perches. We have Rs. 45 lakhs and can save Rs. 120,000 a month. Rent is Rs. 25,000. We want to move in within 2 years. Another bedroom in 5 years, and a bedroom upstairs in 10 years.');
  await page.getByRole('button', { name: 'Read our story' }).click();
  await expect(page.getByRole('heading', { name: 'Niwahana understood' })).toBeVisible();
  await expect(page.getByLabel('People in the family')).toHaveValue('5');
  await expect(page.getByLabel('Savings now')).toHaveValue('45');
  await expect(page.getByLabel('Saved each month')).toHaveValue('1.2');
  await page.getByRole('button', { name: 'Yes, design our house' }).click();
  await page.getByRole('button', { name: 'Use this layout' }).first().click({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Best plan Niwahana found' })).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/plan$/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Best plan Niwahana found' })).toBeVisible({ timeout: 20_000 });
});

test('a Sinhala story is read correctly', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'lang', value: 'si', url: baseURL! }]);
  await page.goto('/plan?start=new');
  await expect(page.locator('html')).toHaveAttribute('lang', 'si');
  await page.locator('#story').fill('අපි හතර දෙනෙක්. පර්චස් 10ක ඉඩමක් තියෙනවා. ලක්ෂ 20ක් තියෙනවා, මසකට රුපියල් 90,000ක් ඉතිරි කරන්න පුළුවන්. අවුරුදු දෙකකින් පදිංචි වෙන්න ඕන.');
  await page.getByRole('button', { name: 'අපේ කතාව කියවන්න' }).click();
  await expect(page.getByLabel('පවුලේ සාමාජිකයන්')).toHaveValue('4');
  await expect(page.getByLabel('දැනට ඉතිරි මුදල')).toHaveValue('20');
});

test('the What if moment from page 8 of the proposal', async ({ page }) => {
  await sample(page);
  await page.getByLabel('What changed?').fill('අපේ ඉතිරි මුදල රුපියල් ලක්ෂ 10කින් අඩුයි');
  await page.getByRole('button', { name: 'Read the change' }).click();
  await expect(page.getByText('Rs. 10 lakhs', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Yes, replan' }).click();
  await expect(page.getByText('No plan meets your dates')).toBeVisible();
  await expect(page.getByText('Add Rs. 7.2 lakhs')).toBeVisible();
  await expect(page.getByText('Wait 12 more months')).toBeVisible();
  await page.getByRole('button', { name: 'Use this' }).nth(1).click();
  await expect(page.getByText('Rs. 92.2 lakhs').first()).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Rs. 84.9 lakhs').first()).toBeVisible();
});

test('rooms can be moved, resized, priced and removed', async ({ page }) => {
  await sample(page);
  await page.getByRole('button', { name: '2D plan' }).click();
  const bed = page.getByRole('button', { name: /^Bedroom 2, 3\.4/ });
  await bed.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByLabel('Width', { exact: true })).toHaveValue('3.4');
  await page.getByLabel('Width', { exact: true }).fill('4');
  await expect(page.getByRole('button', { name: /^Bedroom 2, 4 x/ })).toBeVisible();
  await page.getByLabel('Real quote').fill('20');
  await expect(page.getByRole('button', { name: /Bedroom 2.*Rs\. 20 lakhs/ })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Bedroom 2' }).click();
  await expect(page.getByRole('button', { name: /^Bedroom 2/ })).toHaveCount(0);
});

test('people can walk inside and take the tour', async ({ page }) => {
  await sample(page);
  await page.getByRole('slider', { name: 'Stage of the house' }).fill('2');
  await page.getByRole('button', { name: 'Walk inside' }).click();
  await expect(page.getByText('You are in: Outside')).toBeVisible();
  // Walk forward through the front door with the keyboard.
  await page.keyboard.down('w');
  await expect(page.getByText('You are in: Living room')).toBeVisible({ timeout: 20_000 });
  await page.keyboard.up('w');
  await page.getByLabel('Go to a room').selectOption('upbed');
  await expect(page.getByText('You are in: Upstairs bedroom')).toBeVisible();
  await page.getByRole('button', { name: 'Guided tour' }).click();
  await expect(page.getByText('You are in: Living room')).toBeVisible({ timeout: 30_000 });
});

for (const [width, height] of [[1190, 640], [1440, 900], [1920, 1080]])
  for (const lang of ['en', 'si', 'ta'])
    test(`the workspace fits the window without empty space below, ${width} x ${height}, ${lang}`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height });
      await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }]);
      await page.goto('/plan?start=sample');
      await expect(page.getByText('84.9').first()).toBeVisible({ timeout: 20_000 });
      for (const tab of await page.getByRole('tab').all()) {
        const [box, bar] = [await tab.boundingBox(), await tab.locator('xpath=../..').boundingBox()];
        expect(box!.x + box!.width).toBeLessThanOrEqual(bar!.x + bar!.width + 1);
      }
      for (let i = 0; i < 3; i++) {
        await page.getByRole('tab').nth(4 + i).click();
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(height + 1);
      }
    });

test('the map, room names, evening light and picture quality work', async ({ page }) => {
  await sample(page);
  const house = page.getByRole('region', { name: 'House' });
  await house.getByRole('button', { name: 'Room names' }).click();
  await expect(house.getByText('Living room 22.5 m²')).toBeVisible();
  await house.getByRole('button', { name: 'Sunlight' }).click();
  await house.getByRole('button', { name: 'Evening' }).click();
  await expect(house.getByRole('slider', { name: 'Time of day' })).toHaveValue('18.5');
  await house.getByRole('button', { name: 'Picture quality' }).click();
  await house.getByRole('button', { name: 'Low' }).click();
  await expect(house.getByRole('button', { name: 'Low' })).toHaveAttribute('aria-pressed', 'true');
  await house.getByRole('button', { name: 'Picture quality' }).click();
  await house.getByRole('button', { name: 'Walk inside' }).click();
  const map = page.getByRole('navigation', { name: 'Map of the house' });
  await map.getByRole('button', { name: 'Kitchen' }).click({ timeout: 20_000 });
  await expect(page.getByText('You are in: Kitchen')).toBeVisible({ timeout: 20_000 });
  await map.getByRole('button', { name: 'Living room' }).click();
  await expect(page.getByText('You are in: Living room')).toBeVisible({ timeout: 20_000 });
});

test('the plan still opens when the browser blocks storage and background workers', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } });
    window.Worker = class { constructor() { throw new Error('blocked'); } } as never;
  });
  await sample(page);
  await page.getByRole('button', { name: '2D plan' }).click();
  await expect(page.getByRole('button', { name: /^Bedroom 2, 3\.4/ })).toBeVisible();
});

test('full screen keeps every control, and the neighbourhood can be switched off', async ({ page }) => {
  await sample(page);
  const house = page.getByRole('region', { name: 'House' });
  await house.getByRole('button', { name: 'Full screen' }).click();
  await expect(house.getByRole('button', { name: 'Leave full screen' })).toBeVisible();
  const size = page.viewportSize()!;
  await expect.poll(async () => (await house.boundingBox())!.width).toBeGreaterThan(size.width - 2);
  await expect(house.getByRole('button', { name: 'Neighbourhood' })).toHaveAttribute('aria-pressed', 'false');
  await house.getByRole('button', { name: 'Walk inside' }).click();
  await expect(house.getByRole('button', { name: 'Neighbourhood' })).toHaveAttribute('aria-pressed', 'true');
  await house.getByRole('button', { name: 'Neighbourhood' }).click();
  await expect(house.getByRole('button', { name: 'Neighbourhood' })).toHaveAttribute('aria-pressed', 'false');
  await house.getByRole('slider', { name: 'Stage of the house' }).fill('2');
  await house.getByRole('button', { name: '2D plan' }).click();
  await expect(house.getByRole('button', { name: 'Ground floor' })).toBeVisible();
  await house.getByRole('button', { name: 'Leave full screen' }).click();
  await expect(page.getByRole('tab', { name: 'Costs' })).toBeVisible();
  await expect.poll(async () => (await house.boundingBox())!.width).toBeLessThan(size.width * 0.7);
});

test('costs, checks and the printed plan show real content', async ({ page }) => {
  await sample(page);
  await page.getByRole('tab', { name: 'Checks' }).click();
  await expect(page.getByText('Stage 1 passes every check')).toBeVisible();
  await page.getByRole('tab', { name: 'Costs' }).click();
  await page.getByRole('button', { name: /Living room/ }).last().click();
  await expect(page.getByText('G-004')).toBeVisible();
  const file = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download as a spreadsheet' }).click();
  expect((await file).suggestedFilename()).toBe('niwahana-costs.csv');
  await page.goto('/report');
  await expect(page.getByRole('heading', { name: 'Stage 3' })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('article img')).toHaveCount(3, { timeout: 60_000 });
});

test('a floor plan picture becomes a house', async ({ page }) => {
  await page.goto('/plan?start=photo');
  await page.getByRole('button', { name: 'Use a sample plan' }).click();
  await expect(page.getByRole('heading', { name: 'Rooms we found' })).toBeVisible({ timeout: 40_000 });
  expect(await page.getByLabel(/^Rooms \d/).count()).toBeGreaterThanOrEqual(4);
  await page.getByRole('button', { name: 'Build this house' }).click();
  await expect(page.getByRole('button', { name: 'Walk inside' })).toBeVisible();
  await expect(page.getByRole('img', { name: /House, Stage 1/ })).toBeVisible();
});

/** Mean brightness, 0 to 255, of a part of the picture. The picture is read back in the page itself. */
async function brightness(page: Page, x0: number, y0: number, x1: number, y1: number): Promise<number> {
  const shot = (await page.getByRole('img', { name: /House, Stage/ }).screenshot()).toString('base64');
  return page.evaluate(async ([data, a, b, c, d]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const k = document.createElement('canvas');
    [k.width, k.height] = [img.width, img.height];
    const g = k.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const p = g.getImageData(img.width * +a, img.height * +b, img.width * (+c - +a), img.height * (+d - +b)).data;
    let sum = 0;
    for (let i = 0; i < p.length; i += 4) sum += p[i] * 0.3 + p[i + 1] * 0.6 + p[i + 2] * 0.1;
    return sum / (p.length / 4);
  }, [shot, x0, y0, x1, y1]);
}

test('the light of the house follows the time of day', async ({ page }) => {
  test.setTimeout(240_000);
  await sample(page);
  const house = page.getByRole('region', { name: 'House' });
  await house.getByRole('button', { name: 'Sunlight' }).click();
  const time = house.getByRole('slider', { name: 'Time of day' });
  const light = async (hour: string) => {
    await time.fill(hour);
    await expect(house.getByText('Working out the daylight')).toHaveCount(0, { timeout: 60_000 });
    // The eye needs a moment to get used to the new light.
    await page.waitForTimeout(2500);
    return brightness(page, 0.4, 0.45, 0.6, 0.65);
  };
  // Back and forth between day and night. The house once stayed black in the morning and white in the evening.
  const seen: Record<string, number> = {};
  for (const h of ['10', '18.5', '11', '20', '10']) {
    const v = await light(h);
    expect(v, `at ${h}`).toBeGreaterThan(25);
    expect(v, `at ${h}`).toBeLessThan(225);
    if (seen[h]) expect(Math.abs(v - seen[h])).toBeLessThan(6);
    seen[h] = v;
  }
  expect(seen['10']).toBeGreaterThan(seen['20']);
});

test('the assistant changes the house, answers questions and can be undone', async ({ page }) => {
  await sample(page);
  const say = async (words: string) => {
    await page.getByLabel('Assistant').fill(words);
    await page.getByRole('button', { name: 'Do it' }).click();
  };
  await say('make the kitchen bigger');
  await expect(page.getByText(/^Kitchen is now/)).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).last().click();
  await expect(page.getByText('Rs. 84.9 lakhs').first()).toBeVisible();
  await say('is it safe?');
  await expect(page.getByText('Niwahana never says a design is safe', { exact: false })).toBeVisible();
  await say('when can we move in?');
  await expect(page.getByText('You can move in at month 24.')).toBeVisible();
  await say('make it look modern');
  await page.getByRole('tab', { name: 'Design' }).click();
  await expect(page.getByRole('button', { name: 'Modern' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Rs. 84.9 lakhs').first()).toBeVisible();
  await say('take me to the upstairs bedroom');
  await expect(page.getByText('You are in: Upstairs bedroom')).toBeVisible({ timeout: 30_000 });
  await say('hello there');
  await expect(page.getByText('I did not understand that')).toBeVisible();
  await page.getByRole('button', { name: 'Show it in the evening' }).click();
  await expect(page.getByRole('region', { name: 'House' }).getByText('18:30', { exact: true })).toBeVisible();
});

test('the assistant understands Sinhala and Tamil', async ({ page, context, baseURL }) => {
  for (const [lang, words, answer] of [['si', 'කුස්සිය ලොකු කරන්න', /^කුස්සිය දැන් මීටර්/], ['ta', 'சமையலறையை பெரிதாக்கு', /^சமையலறை இப்போது/]] as const) {
    await context.addCookies([{ name: 'lang', value: lang, url: baseURL! }]);
    await page.goto('/plan?start=sample');
    await expect(page.getByText('84.9').first()).toBeVisible({ timeout: 20_000 });
    await page.locator('#assistant').fill(words);
    await page.locator('#assistant').press('Enter');
    await expect(page.getByText(answer)).toBeVisible();
  }
});

test('better versions of the design can be found and used', async ({ page }) => {
  await sample(page);
  await page.getByRole('tab', { name: 'Design' }).click();
  await page.getByRole('button', { name: 'More breeze' }).click();
  await expect(page.getByRole('heading', { name: 'Version 1' })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Use this design' }).first().click();
  await expect(page.getByRole('heading', { name: 'Version 1' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('Rs. 84.9 lakhs').first()).toBeVisible();
});

test('the guided tour tells about each room, and the day can be played', async ({ page }) => {
  await sample(page);
  const house = page.getByRole('region', { name: 'House' });
  await house.getByRole('button', { name: 'Guided tour' }).click();
  await expect(house.getByText(/^Built in stage 1\./)).toBeVisible({ timeout: 40_000 });
  await house.getByRole('button', { name: 'Stop tour' }).click();
  await house.getByRole('button', { name: 'Sunlight' }).click();
  await house.getByRole('button', { name: 'Play the whole day' }).click();
  await expect.poll(async () => +(await house.getByRole('slider', { name: 'Time of day' }).inputValue()), { timeout: 60_000 }).toBeGreaterThan(11);
  await house.getByRole('button', { name: 'Stop', exact: true }).click();
});
