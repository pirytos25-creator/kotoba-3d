import type { Page } from '@playwright/test';
import { advance, answer, clickThing, expect, openWorld, say, test } from './kit.ts';

/** Zegar nieba: wejście z miasta, wskazówka obracana ręką, dwie chwile, zdanie o czasie i lekcja z kamieniami. */

const env = (page: Page) =>
  page.evaluate(() => {
    const { minute, weekday, month } = window.__kotoba!.app.getState().sim!.world.env;
    return { minute: Math.round(minute), weekday, month };
  });

/** Punkt na tarczy: `turn` to ułamek obrotu od dwunastej, `radius` odległość od środka w metrach. */
const onDial = (page: Page, turn: number, radius: number) =>
  page.evaluate(
    ([t, r]) => window.__kotoba!.project([Math.sin(t! * 2 * Math.PI) * r!, 0.95, -Math.cos(t! * 2 * Math.PI) * r!]),
    [turn, radius],
  );

test('z miasta na górę: zegar rysuje się w kilku wywołaniach, a schody prowadzą z powrotem', async ({ page }) => {
  await openWorld(page, '&place=town');
  await clickThing(page, 'mountain');
  await page.getByRole('button', { name: /wejść na górę/ }).click();
  await advance(page, 40);
  await page.waitForFunction(() => window.__kotoba?.app.getState().sim?.scene.id === 'clock');
  await page.waitForFunction(() => (window.__kotoba?.stats().calls ?? 0) > 0);
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/zegar nieba/i);
  const stats = await page.evaluate(() => window.__kotoba!.stats());
  expect(stats.calls).toBeLessThanOrEqual(10);
  const foreign = await page.evaluate(() => {
    const app = window.__kotoba!.app.getState();
    return Object.values(app.sim!.world.entities)
      .flatMap((entity) => app.sim!.nouns(entity))
      .filter((id) => !id.startsWith('t1-'));
  });
  expect(foreign).toEqual([]);

  await say(page, 'Machi ni itte kudasai.');
  await advance(page, 40);
  await page.waitForFunction(() => window.__kotoba?.app.getState().sim?.scene.id === 'town');
});

test('wskazówkę obraca się myszą, a „Cofnij” przywraca godzinę', async ({ page }) => {
  await openWorld(page, '&place=clock');
  expect(await env(page)).toMatchObject({ minute: 10 * 60 + 10 });
  // Minutowa wskazuje dziesiątą minutę; ciągniemy ją do trzydziestej piątej.
  await page.mouse.move(...(await onDial(page, 10 / 60, 1.8)));
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(...(await onDial(page, (10 + (25 * i) / 20) / 60, 1.8)));
  await page.mouse.up();
  expect(await env(page)).toMatchObject({ minute: 10 * 60 + 35 });
  await page.getByRole('button', { name: 'Cofnij', exact: true }).click();
  expect(await env(page)).toMatchObject({ minute: 10 * 60 + 10 });
});

test('dwie chwile: zapamiętana wraca jednym przyciskiem, a przewijanie zmienia dzień tygodnia', async ({ page }) => {
  await openWorld(page, '&place=clock');
  const start = await env(page);
  await page.getByRole('button', { name: 'zapamiętaj tę chwilę' }).click();
  await page.getByRole('button', { name: 'Dzień później' }).click();
  await page.getByRole('button', { name: 'Godzinę później' }).click();
  const later = await env(page);
  expect(later).toEqual({ ...start, minute: start.minute + 60, weekday: (start.weekday + 1) % 7 });
  await page.getByRole('button', { name: /porównaj z: 10:10/ }).click();
  expect(await env(page)).toEqual(start);
  await page.getByRole('button', { name: /porównaj z: 11:10/ }).click();
  expect(await env(page)).toEqual(later);
  // Dzień świeci tam, gdzie mówi kalendarz.
  const lit = await page.evaluate(() =>
    window
      .__kotoba!.app.getState()
      .sim!.entities()
      .filter((e) => /^day-\d$/.test(e.id) && e.state.on === true)
      .map((e) => e.id),
  );
  expect(lit).toEqual([`day-${later.weekday}`]);
});

test('zdanie o czasie: pytanie dostaje godzinę z tarczy, polecenie z porą przestawia zegar', async ({ page }) => {
  await openWorld(page, '&place=clock');
  await say(page, 'Ima nanji desu ka?');
  await expect(answer(page)).toContainText('Ima juu ji juppun desu.');
  await say(page, 'Yoru hachi ji ni suwatte kudasai.');
  await advance(page, 10);
  expect(await env(page)).toMatchObject({ minute: 20 * 60 });
});

test('lekcja: liczebnik każe położyć na tacy tyle kamieni, a karta znaku nie zdradza słowa', async ({ page }) => {
  await openWorld(page, '&place=clock');
  await page.waitForFunction(() => window.__kotoba!.learning.getState().ready);
  await page.evaluate(() => {
    const { app, learning } = window.__kotoba!;
    const go = app
      .getState()
      .lexicon!.lookup('go')
      .find((s) => s.polish.toLowerCase().includes('pięć'))!;
    learning.getState().practice(go.id, 'quantity-manifestation');
  });
  const lesson = page.getByRole('region', { name: 'Lekcja' });
  await expect(lesson).toContainText('Połóż na tacy dokładnie tyle kamieni.');
  await page.waitForTimeout(1100);
  // Na tacy leżą trzy kamienie: kliknięcie trafia w kamień, a jego karta ma przyciski tacy.
  await clickThing(page, 'tray');
  const card = page.getByRole('group', { name: 'Wskazana rzecz' });
  await expect(card).not.toContainText(/\bgo\b|ishi/);
  await card.getByRole('button', { name: 'dołóż jeden kamień' }).click();
  await card.getByRole('button', { name: 'dołóż jeden kamień' }).click();
  await lesson.getByRole('button', { name: 'Gotowe' }).click();
  await expect(lesson).toContainText('Dobrze.');
});
