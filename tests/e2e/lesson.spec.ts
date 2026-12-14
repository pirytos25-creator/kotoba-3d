import type { Page } from '@playwright/test';
import { advance, clickThing, expect, openWorld, say, stateOf, test } from './kit.ts';

const lesson = (page: Page) => page.getByRole('region', { name: 'Lekcja' });

/** Jedno zadanie na wskazane słowo, tak jak po kliknięciu „ćwicz” na karcie słowa. */
async function practice(page: Page, romaji: string, mechanic: string) {
  await page.waitForFunction(() => window.__kotoba!.learning.getState().ready);
  await page.evaluate(
    ([word, kind]) => {
      const { app, learning } = window.__kotoba!;
      const sense = app.getState().lexicon!.lookup(word!)[0]!;
      learning.getState().practice(sense.id, kind as never);
    },
    [romaji, mechanic],
  );
  // Kadr przesuwa się, żeby zrobić miejsce na tekst lekcji; klikać można dopiero, gdy stanie.
  await page.waitForTimeout(1100);
}

const memoryOf = (page: Page, romaji: string) =>
  page.evaluate((word) => {
    const { app, learning } = window.__kotoba!;
    const sense = app.getState().lexicon!.lookup(word)[0]!;
    const record = learning.getState().memory[sense.canonicalId];
    return record
      ? {
          contacts: record.contacts,
          answers: record.history.map((h) => h.correct),
          hasCard: record.card !== null,
          confusions: Object.keys(record.confusions),
        }
      : null;
  }, romaji);

test('lekcja: nowe słowo, pytanie, odpowiedź i ślad w pamięci', async ({ page }) => {
  await openWorld(page);
  await page.getByRole('button', { name: 'Lekcja' }).click();
  await lesson(page).getByRole('button', { name: '3', exact: true }).click();
  await lesson(page).getByRole('button', { name: 'Zacznij' }).click();
  await expect(lesson(page)).toContainText('Nowe słowo');
  const word = await page.evaluate(() => {
    const { app, learning } = window.__kotoba!;
    return app.getState().lexicon!.get(learning.getState().step!.sense)!.base;
  });
  await lesson(page).getByRole('button', { name: 'Dalej' }).click();

  // Pytanie o znaczenie: dobra odpowiedź jest jedną z opcji, a świat w tym czasie nie pokazuje nazw.
  await expect(page.getByRole('button', { name: 'Nazwy' })).toBeDisabled();
  const right = await page.evaluate(() => {
    const exercise = window.__kotoba!.learning.getState().exercise!;
    if (exercise.kind !== 'choice') throw new Error(`nieoczekiwane zadanie: ${exercise.mechanic}`);
    return exercise.options.find((o) => exercise.correct.includes(o.id))!.label;
  });
  await lesson(page).getByRole('button', { name: right, exact: true }).click();
  await expect(lesson(page)).toContainText('Dobrze.');
  expect(await memoryOf(page, word)).toMatchObject({ answers: [true], hasCard: true });
  await expect(page.getByRole('button', { name: 'Nazwy' })).toBeEnabled();
});

test('zadanie w świecie: polecenie po japońsku wykonuje się ręką, a karta rzeczy nie zdradza słów', async ({
  page,
}) => {
  await openWorld(page);
  await practice(page, 'akeru', 'action-execution');
  await expect(lesson(page)).toContainText('Wykonaj to polecenie w świecie.');
  const target = await page.evaluate(() => {
    const exercise = window.__kotoba!.learning.getState().exercise!;
    if (exercise.kind !== 'world' || exercise.goal.type !== 'action') throw new Error('zły cel');
    return exercise.goal.objects[0]!;
  });
  await page.evaluate((id) => window.__kotoba!.app.getState().lookAt({ kind: 'entity', id }), target);
  await page.waitForTimeout(900);
  await clickThing(page, target);
  const card = page.getByRole('group', { name: 'Wskazana rzecz' });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText('akeru');
  await card.getByRole('button', { name: 'otworzyć' }).click();
  await advance(page, 12);
  await expect(lesson(page)).toContainText('Dobrze.');
  expect((await stateOf(page, target))?.open).toBe(true);
  expect(await memoryOf(page, 'akeru')).toMatchObject({ answers: [true] });
});

test('błędne wskazanie nazywa pomyłkę i zapisuje ją jako mylenie dwóch słów', async ({ page }) => {
  await openWorld(page);
  await practice(page, 'mado', 'object-identification');
  await expect(lesson(page)).toContainText('Wskaż tę rzecz w świecie.');
  await clickThing(page, 'fridge');
  await expect(lesson(page)).toContainText('reizouko');
  const memory = await memoryOf(page, 'mado');
  expect(memory?.answers).toEqual([false]);
  expect(memory?.confusions).toHaveLength(1);
});

test('odpowiedzią może być zdanie: błąd językowy to błędna odpowiedź, a świat zostaje bez zmian', async ({ page }) => {
  await openWorld(page);
  await practice(page, 'akeru', 'sentence-execution');
  await expect(lesson(page)).toContainText('Napisz po japońsku prośbę');
  // Przykład w polu („np. mado wo akete kudasai”) bywa szukaną odpowiedzią, więc w pytaniu go nie ma.
  await expect(page.locator('#forge-input')).toHaveAttribute('placeholder', 'Twoje zdanie');
  await say(page, 'mado akeru wo zzz');
  await expect(lesson(page)).toContainText('Jeszcze nie');
  expect(await memoryOf(page, 'akeru')).toMatchObject({ answers: [false] });
});

test('zapis: po odświeżeniu wracają świat, pamięć i ustawienia, a świat i naukę zeruje się osobno', async ({
  page,
}) => {
  await openWorld(page);
  await say(page, 'terebi wo tsukete kudasai');
  await advance(page, 8);
  expect((await stateOf(page, 'tv'))?.on).toBe(true);
  await practice(page, 'mado', 'object-identification');
  await clickThing(page, 'fridge');
  await expect(lesson(page)).toContainText('reizouko');
  await lesson(page).getByRole('button', { name: 'Dalej' }).click();
  await lesson(page).getByRole('button', { name: 'Wróć do świata' }).click();
  await page.getByRole('button', { name: 'Mniej ruchu' }).click();
  await page.evaluate(() => window.__kotoba!.learning.getState().save());

  await openWorld(page);
  await page.waitForFunction(() => window.__kotoba!.learning.getState().ready);
  expect((await stateOf(page, 'tv'))?.on).toBe(true);
  expect(await memoryOf(page, 'mado')).toMatchObject({ answers: [false] });
  await expect(page.getByRole('button', { name: 'Mniej ruchu' })).toHaveAttribute('aria-pressed', 'true');

  // Obserwatorium liczy tylko to, co się wydarzyło, i ma archiwum.
  await page.getByRole('button', { name: 'Obserwatorium' }).click();
  const observatory = page.getByRole('dialog', { name: 'Obserwatorium pamięci' });
  // Własne zdanie to cztery próby (terebi, wo, tsukeru, kudasai), błędne wskazanie okna to piąta.
  await expect(observatory).toContainText('Zapisane próby (zadania i własne zdania): 5.');
  await expect(observatory).toContainText('mado (okno) ↔ reizouko (lodówka) 1×');
  await observatory.getByRole('button', { name: 'Ustaw świat od nowa' }).click();
  await observatory.getByRole('button', { name: 'Tak, zrób to' }).click();
  expect((await stateOf(page, 'tv'))?.on).toBe(false);
  expect(await memoryOf(page, 'mado')).toMatchObject({ answers: [false] });

  const exported = await page.evaluate(() => window.__kotoba!.learning.getState().exportText());
  await observatory.getByRole('button', { name: 'Wyczyść pamięć słów' }).click();
  await observatory.getByRole('button', { name: 'Tak, zrób to' }).click();
  expect(await memoryOf(page, 'mado')).toBeNull();
  await expect(observatory).toContainText('Tu jeszcze nic nie ma');
  const notes = await page.evaluate((text) => window.__kotoba!.learning.getState().importText(text), exported);
  expect(notes).toEqual([]);
  expect(await memoryOf(page, 'mado')).toMatchObject({ answers: [false] });
});

test('izolacja: lekcja przy wyłączonym Tomie II nie pokazuje ani jednego hasła Tomu II', async ({ page }) => {
  await openWorld(page);
  await page.waitForFunction(() => window.__kotoba!.learning.getState().ready);
  const seen = await page.evaluate(() => {
    const { learning } = window.__kotoba!;
    const state = () => learning.getState();
    state().configure({ minutes: 15, level: 'recall' });
    state().open();
    state().start();
    const ids: string[] = [];
    let texts = '';
    for (let guard = 0; guard < 200 && state().stage !== 'summary' && state().stage !== 'closed'; guard++) {
      const now = state();
      if (now.stage === 'intro') now.ask();
      else if (now.stage === 'answered') now.next();
      else if (now.exercise) {
        const exercise = now.exercise;
        ids.push(...exercise.targets);
        if (exercise.kind === 'choice') ids.push(...exercise.options.flatMap((o) => o.sense ?? []));
        texts += ` ${exercise.prompt.text ?? ''} ${exercise.hints.join(' ')}`;
        now.skip();
      }
    }
    return { ids, steps: ids.length, texts };
  });
  expect(seen.steps).toBeGreaterThan(10);
  expect(seen.ids.filter((id) => !id.startsWith('t1-'))).toEqual([]);
});

test('pytanie nie ma podpowiedzi w ostatnim zdaniu, a kana nie jest błędną odpowiedzią', async ({ page }) => {
  await openWorld(page);
  await say(page, 'Mado wo akete kudasai.');
  await advance(page, 10);
  await practice(page, 'mado', 'open-recall');
  await expect(page.locator('.forge .line')).toHaveText('');
  const before = await memoryOf(page, 'mado');
  const field = lesson(page).getByRole('textbox');
  await field.fill('まど');
  await field.press('Enter');
  await expect(lesson(page)).toContainText('Ta próba się nie liczy');
  expect(await memoryOf(page, 'mado')).toEqual(before);
  await field.fill('mado');
  await field.press('Enter');
  await expect(lesson(page)).toContainText('Dobrze.');
});

test('o uszkodzonym zapisie gracz dowiaduje się od razu, a oryginał zostaje', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('kotoba.save.damaged')) localStorage.setItem('kotoba.save', '{zepsute');
  });
  await openWorld(page);
  await expect(page.locator('.forge .line')).toContainText('Zapisu nie dało się odczytać');
  expect(await page.evaluate(() => localStorage.getItem('kotoba.save.damaged'))).toBe('{zepsute');
});

test('gdy przeglądarka nie pozwala zapisać gry, gracz się o tym dowiaduje', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('brak miejsca', 'QuotaExceededError');
    };
  });
  await openWorld(page);
  await say(page, 'Terebi wo tsukete kudasai.');
  await advance(page, 10);
  await expect(page.locator('.forge .line')).toContainText('Nie udało się zapisać gry', { timeout: 8000 });
  await page.getByRole('button', { name: 'Obserwatorium' }).click();
  const archive = page.getByRole('region', { name: 'Archiwum' });
  await expect(archive).toContainText('Nie udało się zapisać gry');
  await expect(archive).not.toContainText('Gra zapisuje się sama');
});
