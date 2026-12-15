/**
 * Płynność w prawdziwym Chrome z oknem (bez okna wynik jest fałszywy). Uruchom: npm run perf
 * Wymaga zbudowanej aplikacji. Zamknij inne karty z tą sceną, bo dzielą kartę graficzną.
 */
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

const PLACES: Record<string, string> = {
  mieszkanie: '&place=home',
  miasto: '&place=town',
  'zegar nieba': '&place=clock',
};
// Poziomy jakości to te same, które gracz wybiera w menu „Obraz i dźwięk”.
const SETTINGS: Record<string, string> = {
  'jakość: sama dobiera (domyślna)': '',
  'jakość: niska': '&quality=low',
  'jakość: średnia': '&quality=medium',
  'jakość: wysoka': '&quality=high',
  'jakość: najwyższa': '&quality=ultra',
  'domyślna bez cieni': '&off=shadows',
  'domyślna bez pogody i pary': '&off=weather',
};
const VARIANTS: Record<string, string> = Object.fromEntries(
  Object.entries(PLACES).flatMap(([place, where]) =>
    Object.entries(SETTINGS).map(([name, query]) => [`${place}: ${name}`, where + query]),
  ),
);
const server = await preview({ preview: { port: 4198 } });
const browser = await chromium.launch({ channel: 'chrome', headless: false });
const context = await browser.newContext({ viewport: { width: 1452, height: 732 }, deviceScaleFactor: 1.25 });
const rows = [];
let renderer = '';
try {
  for (const [name, query] of Object.entries(VARIANTS)) {
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:4198/?debug${query}`);
    await page.waitForFunction(() => window.__kotoba !== undefined);
    await page.waitForTimeout(2500);
    const result = await page.evaluate(async () => {
      const times: number[] = [];
      await new Promise<void>((done) => {
        let last = performance.now();
        const start = last;
        const tick = () => {
          const now = performance.now();
          times.push(now - last);
          last = now;
          if (now - start < 5000) requestAnimationFrame(tick);
          else done();
        };
        requestAnimationFrame(tick);
      });
      times.sort((a, b) => a - b);
      return {
        fps: Math.round(1000 / (times.reduce((a, b) => a + b) / times.length)),
        p95ms: Math.round(times[Math.floor(times.length * 0.95)] ?? 0),
        stats: window.__kotoba?.stats(),
      };
    });
    renderer = result.stats?.renderer ?? '';
    rows.push({
      name,
      fps: result.fps,
      p95ms: result.p95ms,
      calls: result.stats?.calls,
      triangles: result.stats?.triangles,
    });
    console.log(name, rows.at(-1));
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
writeFileSync(
  'reports/PERFORMANCE.md',
  [
    '# Płynność świata',
    '',
    `Karta: ${renderer}. Okno 1452 × 732 px, skala 125%. Wynik zależy od obciążenia komputera w chwili pomiaru.`,
    'Pomiar trwa 5 sekund na wariant, w prawdziwym Chrome z oknem, przy pogodzie i porze dnia ze startu gry.',
    '',
    '| Wariant | Klatki/s | 95% klatek szybszych niż | Wywołania rysowania | Trójkąty na klatkę |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.name} | ${r.fps} | ${r.p95ms} ms | ${r.calls} | ${r.triangles} |`),
    '',
  ].join('\n'),
);
