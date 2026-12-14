import { advance, clickThing, drag, expect, openWorld, screenOf, stateOf, test, topOf } from './kit.ts';

test('mieszkanie wczytuje się jako jedna scena w kilku wywołaniach rysowania', async ({ page }) => {
  await openWorld(page);
  const stats = await page.evaluate(() => window.__kotoba!.stats());
  expect(stats.instances).toBeGreaterThan(150);
  expect(stats.calls).toBeLessThanOrEqual(12);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('mieszkanie');
});

test('świat → język: wskazane okno pokazuje słowo, a czasownik z listy naprawdę je otwiera', async ({ page }) => {
  await openWorld(page);
  await clickThing(page, 'window-kitchen');
  const card = page.getByRole('group', { name: /^mado/ });
  await expect(card).toContainText('Okno');
  expect((await stateOf(page, 'window-kitchen'))?.open).toBe(false);
  await card.getByRole('button', { name: /akeru/ }).click();
  await advance(page, 8);
  expect((await stateOf(page, 'window-kitchen'))?.open).toBe(true);
  // Cofnięcie przywraca stan sprzed czynności.
  await page.getByRole('button', { name: 'Cofnij' }).click();
  expect((await stateOf(page, 'window-kitchen'))?.open).toBe(false);
});

test('czynność, której nie da się wykonać, mówi dlaczego i niczego nie zmienia', async ({ page }) => {
  await openWorld(page);
  await clickThing(page, 'window-kitchen');
  await page
    .getByRole('group', { name: /^mado/ })
    .getByRole('button', { name: /shimeru/ })
    .click();
  await expect(page.getByRole('status')).toContainText('Tak już jest');
  expect((await stateOf(page, 'window-kitchen'))?.open).toBe(false);
});

test('rzecz da się przenieść ręką: jabłko z talerza na blat kuchenny', async ({ page }) => {
  await openWorld(page);
  await page.getByRole('button', { name: 'daidokoro' }).click();
  await page.waitForTimeout(1500);
  expect((await stateOf(page, 'apple'))?.anchor).toBe('plate');
  await drag(page, await screenOf(page, 'apple'), await topOf(page, 'counter', 0.35, 0.12));
  expect((await stateOf(page, 'apple'))?.anchor).toBe('counter');
  await expect(page.getByRole('status')).toContainText('ringo');
});

test('warstwa nazw podpisuje rzeczy słowami z Tomu I', async ({ page }) => {
  await openWorld(page);
  await page.getByRole('button', { name: 'Nazwy' }).click();
  await expect(page.getByRole('button', { name: 'reizouko' })).toBeVisible();
  const foreign = await page.evaluate(() => {
    const app = window.__kotoba!.app.getState();
    return [...document.querySelectorAll('.name')]
      .map((n) => n.textContent ?? '')
      .filter((text) => !app.lexicon!.senses.some((sense) => sense.base === text && sense.volume === 1));
  });
  expect(foreign).toEqual([]);
});
