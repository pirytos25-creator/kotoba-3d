import type { Simulation } from './simulation.ts';
import type { Failure } from './types.ts';

/**
 * Polskie wyjaśnienia, dlaczego czynność się nie zaczęła. Świat nie mówi „błąd”:
 * mówi, co stoi na przeszkodzie i co można z tym zrobić.
 */
export type Namer = (entityId: string) => string;

export function failureText(failure: Failure, sim: Simulation, name: Namer): string {
  const label = (action: string) => sim.spec(action)?.label ?? action;
  switch (failure.code) {
    case 'unknown-action':
      return 'Tej czynności świat jeszcze nie zna.';
    case 'no-actor':
      return 'Nie ma tu nikogo, kto mógłby to zrobić.';
    case 'needs-object':
      return `Żeby ${label(failure.action)}, trzeba wskazać rzecz.`;
    case 'needs-target':
      return `Żeby ${label(failure.action)}, trzeba wskazać, do kogo albo dokąd.`;
    case 'wrong-object':
      return `${cap(name(failure.object))}: tego nie da się ${label(failure.action)}.`;
    case 'wrong-target':
      return `${cap(name(failure.target))} nie nadaje się na cel tej czynności.`;
    case 'missing':
      return 'Tej rzeczy nie ma w scenie.';
    case 'closed-inside':
      return `${cap(name(failure.object))} jest w środku: ${name(failure.container)} trzeba najpierw otworzyć.`;
    case 'blocked':
      return failure.reason;
  }
}

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
