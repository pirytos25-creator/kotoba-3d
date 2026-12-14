import type { ExtraNames } from '../kit.ts';
import { w } from '../ref.ts';

/**
 * Nazwy z Tomu II dla rzeczy i miejsc, które w świecie podstawowym są tłem bez słowa.
 * Plik wczytuje się dopiero po włączeniu rozszerzenia; bez niego kanapa zostaje bezimienna.
 */
export const DLC_NAMES: Readonly<Record<string, ExtraNames>> = {
  home: {
    kinds: {
      bin: [w('t2-w0423', 'gomibako')],
      sofa: [w('t2-w0402', 'sofa')],
      'cushion-indigo': [w('t2-w0433', 'zabuton')],
      'cushion-madder': [w('t2-w0433', 'zabuton')],
      desk: [w('t2-w0396', 'tsukue')],
      notebook: [w('t2-w0233', 'nooto')],
      bookcase: [w('t2-w0397', 'hondana')],
      basin: [w('t2-w0493', 'senmendai')],
      planter: [w('t2-w0450', 'uekibachi')],
    },
    rooms: {
      hall: [w('t2-w0398', 'genkan')],
      balcony: [w('t2-w0408', 'beranda')],
    },
  },
  town: {
    kinds: {
      platform: [w('t2-w0125', 'hoomu')],
      crossing: [w('t2-w0169', 'oudan hodou')],
      bridge: [w('t2-w0140', 'hashi')],
    },
  },
};
