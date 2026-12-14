import { advance, clickThing, expect, openWorld, say, stateOf, test } from './kit.ts';

test('miasto: druga diorama rysuje się w kilku wywołaniach i pokazuje słowa Tomu I', async ({ page }) => {
  await openWorld(page, '&place=town');
  const stats = await page.evaluate(() => window.__kotoba!.stats());
  expect(stats.calls).toBeLessThanOrEqual(8);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('machi');
  await page.evaluate(() => window.__kotoba!.app.getState().select('dog'));
  await expect(page.getByRole('group', { name: /inu/ })).toContainText('Pies');
  const foreign = await page.evaluate(() => {
    const app = window.__kotoba!.app.getState();
    return Object.values(app.sim!.world.entities)
      .flatMap((entity) => app.sim!.nouns(entity))
      .filter((id) => !id.startsWith('t1-'));
  });
  expect(foreign).toEqual([]);
});

test('przejście z mieszkania do miasta zabiera ze sobą niebo, a latarnie zapalają się po zmroku', async ({ page }) => {
  await openWorld(page);
  await page.getByRole('button', { name: /asa/ }).click();
  await page.getByRole('button', { name: /tsuki/ }).click();
  await page.getByRole('button', { name: 'Miasto' }).click();
  await page.waitForFunction(() => window.__kotoba?.app.getState().sim?.scene.id === 'town');
  await advance(page, 1);
  const env = await page.evaluate(() => window.__kotoba!.app.getState().sim!.world.env);
  expect(env.minute).toBe(23 * 60 + 30);
  expect((await stateOf(page, 'streetlight-1'))?.on).toBe(true);
  // Mieszkanie pamięta swój stan: po powrocie nic się nie zeruje.
  await page.getByRole('button', { name: 'Mieszkanie' }).click();
  await page.waitForFunction(() => window.__kotoba?.app.getState().sim?.scene.id === 'home');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('mieszkanie');
});

test('próg domu: wejście z ogrodu kliknięciem, wyjście i powrót zdaniem', async ({ page }) => {
  await openWorld(page, '&place=town');
  const place = () => page.evaluate(() => window.__kotoba?.app.getState().place);
  // Dom leży pod nagłówkiem: kliknięcie w jego dach musi trafić w dom, a nie w tekst.
  await clickThing(page, 'house');
  await page.getByRole('button', { name: /wejść do środka/ }).click();
  await advance(page, 30);
  await page.waitForFunction(() => window.__kotoba?.app.getState().sim?.scene.id === 'home');
  expect((await stateOf(page, 'resident'))?.room).toBe('hall');

  await page.waitForFunction(() => (window.__kotoba?.stats().calls ?? 0) > 0);
  await say(page, 'Ie wo dete kudasai.');
  await advance(page, 30);
  await page.waitForFunction(() => window.__kotoba?.app.getState().sim?.scene.id === 'town');
  expect((await stateOf(page, 'resident'))?.room).toBe('garden');

  await page.waitForFunction(() => (window.__kotoba?.stats().calls ?? 0) > 0);
  await say(page, 'Ie ni haitte kudasai.');
  await advance(page, 30);
  await expect.poll(place).toBe('home');
});
