import { expect, test as base, type Page } from '@playwright/test';

/** Każdy test kończy się sprawdzeniem, że w konsoli nie było błędów i nic nie wyszło poza ten komputer. */
export const test = base.extend<{ clean: void }>({
  clean: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('request', (r) => {
        const url = new URL(r.url());
        if (url.protocol.startsWith('http') && url.hostname !== '127.0.0.1') problems.push(`obcy serwer: ${url.host}`);
      });
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Świat gotowy: modele wczytane, pierwsza klatka narysowana, kamera stoi. */
export async function openWorld(page: Page, query = '') {
  await page.goto(`/?debug&dpr=1${query}`);
  await page.waitForFunction(() => window.__kotoba !== undefined && window.__kotoba.stats().calls > 0);
  await page.waitForTimeout(700);
}

/** Miejsce rzeczy na ekranie. Test klika w nie prawdziwą myszą, tak jak gracz. */
export async function screenOf(page: Page, id: string): Promise<[number, number]> {
  const at = await page.evaluate((entity) => window.__kotoba!.screen(entity), id);
  if (!at) throw new Error(`Rzeczy ${id} nie widać na ekranie`);
  return at;
}

export async function clickThing(page: Page, id: string) {
  const [x, y] = await screenOf(page, id);
  await page.mouse.click(x, y);
}

/** Przesuwa czas świata; postacie kończą to, co zaczęły. */
export const advance = (page: Page, seconds: number) => page.evaluate((s) => window.__kotoba!.advance(s), seconds);

export const stateOf = (page: Page, id: string): Promise<Record<string, unknown> | null> =>
  page.evaluate((entity) => {
    const found = window.__kotoba!.app.getState().sim!.entity(entity);
    return found ? { ...found.state, anchor: found.anchor?.host ?? null, gone: found.gone, room: found.room } : null;
  }, id);

export async function say(page: Page, sentence: string) {
  const input = page.getByRole('textbox', { name: /Powiedz to po japońsku/ });
  await input.fill(sentence);
  await input.press('Enter');
}

/** Odpowiedź świata na zdanie albo czynność: wiersz nad polem zdania. */
export const answer = (page: Page) => page.locator('.forge .line');

/** Punkt na wierzchu rzeczy (blat stołu, półka), przesunięty w jej układzie o podane metry. */
export async function topOf(page: Page, id: string, dx = 0, dz = 0): Promise<[number, number]> {
  return page.evaluate(
    ([entity, x, z]) => {
      const kotoba = window.__kotoba!;
      const sim = kotoba.app.getState().sim!;
      const host = sim.entity(entity)!;
      return kotoba.project([host.pos[0] + x, sim.topOf(host), host.pos[2] + z]);
    },
    [id, dx, dz] as const,
  );
}

export async function drag(page: Page, from: [number, number], to: [number, number]) {
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down();
  await page.mouse.move(to[0], to[1], { steps: 12 });
  await page.waitForTimeout(250);
  await page.mouse.up();
}
