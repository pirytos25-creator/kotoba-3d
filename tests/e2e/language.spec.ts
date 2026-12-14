import { advance, answer, expect, openWorld, say, stateOf, test } from './kit.ts';

test('język → świat: zdanie po japońsku otwiera okno', async ({ page }) => {
  await openWorld(page);
  expect((await stateOf(page, 'window-kitchen'))?.open).toBe(false);
  await say(page, 'mado wo akete kudasai');
  await advance(page, 8);
  expect((await stateOf(page, 'window-kitchen'))?.open).toBe(true);
  await expect(answer(page)).toContainText('mado wo akete kudasai');
});

test('zdanie o cesze jest sprawdzane ze światem: prawda i fałsz to nie błąd językowy', async ({ page }) => {
  await openWorld(page);
  await say(page, 'ocha wa atsui desu');
  await expect(answer(page)).toContainText('Zgadza się');
  await say(page, 'ocha wa tsumetai desu');
  await expect(answer(page)).toContainText('świat wygląda inaczej');
});

test('poprawne zdanie, którego nie da się wykonać, nie jest błędem językowym', async ({ page }) => {
  await openWorld(page);
  await say(page, 'mado wo tabemasu');
  await expect(answer(page)).toContainText('nie da się go wykonać');
  await say(page, 'mado wo akeru zzz');
  await expect(answer(page)).toContainText('Nie znam słowa');
});

test('pytanie „gdzie” dostaje odpowiedź po japońsku z położeniem rzeczy', async ({ page }) => {
  await openWorld(page);
  await say(page, 'ringo wa doko desu ka');
  await expect(answer(page)).toContainText(/ringo wa .* arimasu/i);
});

test('Tom II: bez rozszerzenia świat go nie zna i nie pobiera, po włączeniu kanapa ma słowo', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => /tom-2|dlc/.test(request.url()) && fetched.push(request.url()));
  await openWorld(page);
  await say(page, 'sofa ni suwaru');
  await expect(answer(page)).toContainText('Nie znam słowa');
  expect(fetched).toEqual([]);

  await page.getByRole('button', { name: 'Tom II' }).click();
  await expect(answer(page)).toContainText('Tom II jest włączony');
  expect(fetched.length).toBeGreaterThan(0);
  const count = await page.evaluate(() => window.__kotoba!.app.getState().lexicon!.senses.length);
  expect(count).toBe(2112);
  await say(page, 'sofa ni suwaru');
  await advance(page, 10);
  expect((await stateOf(page, 'resident'))?.posture).toBe('sit');

  // Wyłączenie cofa wszystko, co zależało od Tomu II; stan świata zostaje.
  await page.getByRole('button', { name: 'Tom II' }).click();
  await expect(answer(page)).toContainText('Tom II jest wyłączony');
  const after = await page.evaluate(() => {
    const app = window.__kotoba!.app.getState();
    return {
      senses: app.lexicon!.senses.filter((sense) => sense.volume === 2).length,
      named: Object.values(app.sim!.world.entities)
        .flatMap((e) => app.sim!.nouns(e))
        .filter((id) => id.startsWith('t2-')),
    };
  });
  expect(after).toEqual({ senses: 0, named: [] });
  expect((await stateOf(page, 'resident'))?.posture).toBe('sit');
});
