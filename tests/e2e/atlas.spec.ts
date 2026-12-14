import { advance, expect, openWorld, test } from './kit.ts';

test('karta rzeczy pokazuje jej cechy przymiotnikami Tomu I', async ({ page }) => {
  await openWorld(page);
  await page.evaluate(() => window.__kotoba!.app.getState().select('tea'));
  const card = page.getByRole('group', { name: /ocha/ });
  await expect(card.getByRole('button', { name: 'Posłuchaj słowa atsui' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Posłuchaj słowa ippai' })).toBeVisible();
});

test('atlas słów: wyszukanie po polsku i przejście do rzeczy w świecie', async ({ page }) => {
  await openWorld(page);
  await page.getByRole('button', { name: 'Atlas słów' }).click();
  const atlas = page.getByRole('dialog', { name: 'Atlas słów' });
  await expect(atlas).toContainText('Tom I: 596 haseł');
  // Wyszukiwarka nie wymaga polskich znaków.
  await atlas.getByRole('textbox', { name: /Szukaj słowa/ }).fill('lodowka');
  await atlas.getByRole('button', { name: /reizouko/ }).click();
  await expect(atlas.getByRole('complementary')).toContainText('Lodówka');
  await atlas.getByRole('button', { name: /pokaż w świecie/ }).click();
  await expect(atlas).toBeHidden();
  await advance(page, 1);
  expect(await page.evaluate(() => window.__kotoba!.app.getState().selected)).toBe('fridge');
  await expect(page.getByRole('group', { name: /reizouko/ })).toBeVisible();
});

test('atlas nie pokazuje haseł Tomu II, dopóki rozszerzenie jest wyłączone', async ({ page }) => {
  await openWorld(page);
  await page.getByRole('button', { name: 'Atlas słów' }).click();
  const atlas = page.getByRole('dialog', { name: 'Atlas słów' });
  const foreign = await page.evaluate(() => {
    const app = window.__kotoba!.app.getState();
    return app.lexicon!.senses.filter((sense) => sense.volume !== 1).length;
  });
  expect(foreign).toBe(0);
  await expect(atlas).not.toContainText('Tom II');
  await page.keyboard.press('Escape');
  await expect(atlas).toBeHidden();
});
