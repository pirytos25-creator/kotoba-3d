import { advance, answer, expect, openWorld, say, stateOf, test } from './kit.ts';

const menu = (page: import('@playwright/test').Page) => page.locator('#picture-menu');

test('jakość obrazu: poziomy naprawdę zmieniają koszt sceny, a świat i stan zostają', async ({ page }) => {
  // Bez wymuszonej ostrości w adresie: tu sprawdzamy właśnie to, co ustawia gracz.
  await page.goto('/?debug');
  await page.waitForFunction(() => window.__kotoba !== undefined && window.__kotoba.stats().calls > 0);
  await page.waitForTimeout(700);
  await say(page, 'terebi wo tsukete kudasai');
  await advance(page, 8);
  await page.getByRole('button', { name: 'Obraz i dźwięk' }).click();

  const canvasWidth = () => page.evaluate(() => document.querySelector<HTMLCanvasElement>('.stage canvas')!.width);
  const viewport = page.viewportSize()!.width;

  await menu(page).getByRole('button', { name: 'niska' }).click();
  await page.waitForFunction(() => window.__kotoba !== undefined && window.__kotoba.stats().calls > 0);
  await expect.poll(canvasWidth).toBe(Math.round(viewport * 0.75));
  const low = await page.evaluate(() => window.__kotoba!.app.getState().render);
  expect(low).toMatchObject({ shadows: false, weather: false, msaa: false, adaptive: false });

  await menu(page).getByRole('button', { name: 'średnia' }).click();
  await expect.poll(canvasWidth).toBe(viewport);

  // Własny przełącznik zmienia poziom na „własna” i zaczyna od tego, co było na ekranie.
  await menu(page).getByRole('button', { name: 'cienie' }).click();
  const custom = await page.evaluate(() => {
    const { quality, render } = window.__kotoba!.app.getState();
    return { quality, render };
  });
  expect(custom).toMatchObject({ quality: 'custom', render: { shadows: false, weather: true, dpr: 1 } });
  await expect(menu(page)).toContainText('Jakość obrazu: własna');

  // Scena postawiona od nowa pokazuje ten sam świat: telewizor dalej gra.
  await menu(page).getByRole('button', { name: 'najwyższa' }).click();
  await page.waitForFunction(() => window.__kotoba !== undefined && window.__kotoba.stats().calls > 0);
  expect((await stateOf(page, 'tv'))?.on).toBe(true);
  expect(await page.evaluate(() => window.__kotoba!.stats().triangles)).toBeGreaterThan(10_000);
});

test('tryb bez obrazu 3D: lista rzeczy, czynność z karty, zdanie i zadanie lekcji działają bez sceny', async ({
  page,
}) => {
  await openWorld(page);
  await page.getByRole('button', { name: 'Obraz i dźwięk' }).click();
  await menu(page).getByRole('button', { name: 'bez obrazu 3D' }).click();
  const list = page.getByRole('region', { name: 'Mieszkanie: lista rzeczy' });
  await expect(list).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.waitForFunction(() => window.__kotoba?.stats().renderer === 'tekst');

  await list.getByRole('button', { name: /^terebi/ }).click();
  const card = page.getByRole('group', { name: /^terebi/ });
  await card.getByRole('button', { name: /tsukeru/ }).click();
  // Czas płynie bez obrazu: czynność kończy się sama.
  await expect.poll(async () => (await stateOf(page, 'tv'))?.on, { timeout: 15_000 }).toBe(true);

  await say(page, 'mado wo akete kudasai');
  await expect(answer(page)).toContainText('Proszę otworzyć okno');
  // Okien jest kilka; postać otwiera to, które ma najbliżej.
  const anyWindowOpen = () =>
    page.evaluate(() => {
      const { sim, lexicon } = window.__kotoba!.app.getState();
      return sim!.named(lexicon!.lookup('mado')[0]!.id).some((entity) => entity.state.open === true);
    });
  await expect.poll(anyWindowOpen, { timeout: 20_000 }).toBe(true);

  // Zadanie „wskaż rzecz”: lista nie zdradza japońskich nazw, a odpowiedź liczy się tak samo.
  await page.evaluate(() => {
    const { app, learning } = window.__kotoba!;
    learning.getState().practice(app.getState().lexicon!.lookup('reizouko')[0]!.id, 'object-identification');
  });
  await expect(list).not.toContainText('reizouko');
  await list.getByRole('button', { name: /^Lodówka/ }).click();
  await expect(page.getByRole('region', { name: 'Lekcja' })).toContainText('Dobrze.');
});

test('dźwięk: nic nie gra, dopóki gracz go nie włączy', async ({ page }) => {
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    (window as unknown as { audioContexts: number }).audioContexts = 0;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        (window as unknown as { audioContexts: number }).audioContexts++;
      }
    };
  });
  await openWorld(page);
  const contexts = () => page.evaluate(() => (window as unknown as { audioContexts: number }).audioContexts);
  await say(page, 'terebi wo tsukete kudasai');
  await advance(page, 8);
  expect(await contexts()).toBe(0);

  await page.getByRole('button', { name: 'Obraz i dźwięk' }).click();
  await menu(page).getByRole('button', { name: 'wyłączony' }).click();
  await expect(menu(page).getByRole('button', { name: 'włączony' })).toHaveAttribute('aria-pressed', 'true');
  expect(await contexts()).toBe(1);
  await menu(page).getByRole('button', { name: 'włączony' }).click();
  await expect(menu(page).getByRole('button', { name: 'wyłączony' })).toHaveAttribute('aria-pressed', 'false');
});
