/**
 * Jakość obrazu. Każdy poziom to zwykły zestaw przełączników, więc „własne” ustawienie nie jest
 * osobnym trybem, tylko tymi samymi przełącznikami w rękach gracza. „Tekst” wyłącza scenę 3D
 * całkowicie: świat, zdania i lekcje działają dalej, bo nie zależą od obrazu.
 */
export const QUALITIES = ['auto', 'low', 'medium', 'high', 'ultra', 'custom', 'text'] as const;
export type Quality = (typeof QUALITIES)[number];

export interface Render {
  /** Ile pikseli obrazu przypada na piksel ekranu. */
  dpr: number;
  /** Gra sama zmniejsza ostrość, gdy obraz zaczyna klatkować. */
  adaptive: boolean;
  shadows: boolean;
  /** Mapa cienia: mała, dobrana do wielkości miejsca albo duża. */
  shadowMap: 'small' | 'fit' | 'large';
  /** Deszcz, śnieg, płatki, para. */
  weather: boolean;
  /** Wygładzanie krawędzi. Zmiana wymaga postawienia sceny od nowa. */
  msaa: boolean;
}

/** To, co gracz ustawia sam w trybie własnym. */
export type CustomRender = Pick<Render, 'dpr' | 'shadows' | 'weather' | 'msaa'>;

export const QUALITY_LABEL: Record<Quality, string> = {
  auto: 'sama dobiera',
  low: 'niska',
  medium: 'średnia',
  high: 'wysoka',
  ultra: 'najwyższa',
  custom: 'własna',
  text: 'bez obrazu 3D',
};

export const SHARPNESS = [0.75, 1, 1.5, 2] as const;

export function renderOf(quality: Quality, screenDpr: number, custom: CustomRender): Render {
  switch (quality) {
    case 'low':
      return { dpr: 0.75, adaptive: false, shadows: false, shadowMap: 'small', weather: false, msaa: false };
    case 'medium':
      return { dpr: 1, adaptive: false, shadows: true, shadowMap: 'small', weather: true, msaa: false };
    case 'high':
      return {
        dpr: Math.min(screenDpr, 1.5),
        adaptive: false,
        shadows: true,
        shadowMap: 'fit',
        weather: true,
        msaa: true,
      };
    case 'ultra':
      return {
        dpr: Math.min(Math.max(screenDpr, 1), 2),
        adaptive: false,
        shadows: true,
        shadowMap: 'large',
        weather: true,
        msaa: true,
      };
    case 'custom':
      return { ...custom, adaptive: false, shadowMap: 'fit' };
    case 'auto':
    case 'text':
      return {
        dpr: Math.min(screenDpr, 1.5),
        adaptive: true,
        shadows: true,
        shadowMap: 'fit',
        weather: true,
        msaa: true,
      };
  }
}

/** Czy ta przeglądarka w ogóle narysuje scenę 3D. Bez WebGL 2 gra przechodzi w tryb tekstowy. */
export function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}
