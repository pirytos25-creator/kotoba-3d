import type { VerbGroup } from '../language/conjugation.ts';
import type { Role } from './contract.ts';

/**
 * Rama czasownika: jakie partykuły przyjmuje i co one przy nim znaczą. Klucz to forma słownikowa.
 * Tabela obejmuje czasowniki Tomu I; czasownik spoza niej nie dostaje zarzutu złej partykuły.
 *
 * wo:  'object'   – czynność na rzeczy (mado wo akeru)
 *      'path'     – ruch przez miejsce (michi wo aruku)
 *      false      – „wo” nie pasuje (iku, aru, wakaru)
 * ni:  rola rzeczownika z „ni”; false – „ni” nie pasuje poza określeniem czasu (akeru, taberu)
 * ga:  'object'   – rzecz stoi z „ga” (wakaru, dekiru)
 */
export interface Valency {
  wo: 'object' | 'path' | false;
  ni: Role | 'object' | false;
  ga?: 'object';
  /** Czasownik ruchu: cel oznacza „ni” albo „e”. */
  motion?: true;
  /** Partykuła, z którą rzecz-dopełnienie brzmi naturalnie, gdy nie jest to „wo” (asobu: to/de). */
  with?: { animate: 'to' | 'ni' | 'wo'; thing: 'de' | 'ni' | 'wo' };
  /** Partykuła celu-rzeczy: isu ni suwaru, beddo de neru. */
  target?: 'ni' | 'de' | 'to' | 'kara';
  /** Osoba przy tym czasowniku nie stoi z „wo”: tomodachi to hanasu, ani ni kiku. */
  person?: 'to' | 'ni';
  /** Rzecz z „ni” jest tym, na czym się pracuje: nooto ni kaku. */
  medium?: true;
  /** Czynność ma miejsce, nie cel: „ni” przy miejscu jest błędem także obok dopełnienia (toshokan de hon wo yomu). */
  onSpot?: true;
  /** Miejsce oznacza „ni”, a nie „de”: nihon ni sumu. */
  stays?: true;
  /** Dzieje się samo; rzecz stoi z „ga”, a „wo” ma czasownik z pary. */
  pair?: string;
}

const transitive: Valency = { wo: 'object', ni: false, onSpot: true };
const placing: Valency = { wo: 'object', ni: false };
const lenient: Valency = { wo: 'object', ni: 'destination' };
const give: Valency = { wo: 'object', ni: 'recipient', target: 'ni' };
const take: Valency = { wo: 'object', ni: 'origin', target: 'kara' };
const motion: Valency = { wo: false, ni: 'destination', motion: true };
const path: Valency = { wo: 'path', ni: 'destination', motion: true };
const intransitive: Valency = { wo: false, ni: 'destination' };
const study: Valency = { wo: 'object', ni: false, onSpot: true, with: { animate: 'to', thing: 'de' } };
const alone = (pair?: string): Valency => ({ wo: false, ni: 'location', ...(pair && { pair }) });

const table: Array<[string, Valency]> = [
  ['aru iru', { wo: false, ni: 'location' }],
  ['iku kuru kaeru hairu', motion],
  ['deru aruku hashiru tobu noboru', path],
  ['suwaru', { wo: false, ni: 'destination', target: 'ni' }],
  ['tatsu okiru', { wo: false, ni: 'location' }],
  ['neru', { wo: false, ni: 'location', target: 'de' }],
  ['taberu nomu yomu akeru shimeru kesu kowasu naosu', transitive],
  ['tsukeru motsu tsukamu nageru', placing],
  ['arau', { ...transitive, target: 'de' }],
  ['ryouri suru', { wo: 'object', ni: false, target: 'de' }],
  ['suru', lenient],
  ['miru kau wasureru oboeru erabu mitsukeru sagasu matsu hajimeru tasukeru tsukuru mamoru korosu sukuu ou', lenient],
  ['junbi suru kakunin suru hakken suru keikaku suru kimeru shinjiru souji suru tsukau taosu utau yasumu', lenient],
  ['ageru kasu miseru oshieru okuru tsutaeru tazuneru kotaeru', give],
  ['morau kariru ukeru', take],
  ['kaku', { wo: 'object', ni: 'destination', medium: true, with: { animate: 'ni', thing: 'ni' } }],
  ['kiku', { wo: 'object', ni: 'recipient', target: 'ni', person: 'ni' }],
  ['hanasu', { wo: 'object', ni: 'recipient', target: 'ni', person: 'to', with: { animate: 'to', thing: 'de' } }],
  ['iu', { wo: 'object', ni: 'recipient', target: 'ni', person: 'ni', with: { animate: 'ni', thing: 'de' } }],
  ['asobu hataraku', { wo: false, ni: false, with: { animate: 'to', thing: 'de' } }],
  ['benkyou suru renshuu suru', study],
  ['narau', { ...study, ni: 'recipient' }],
  ['sawaru', { wo: 'object', ni: 'object', with: { animate: 'ni', thing: 'ni' } }],
  ['au', { wo: false, ni: 'object' }],
  ['wakaru dekiru', { wo: false, ni: 'recipient', ga: 'object' }],
  ['oyogu', { wo: 'path', ni: false }],
  ['naku nigeru tomaru ugoku shinu ikiru saku', intransitive],
  // czasowniki, które wprowadza dopiero Tom II
  ['noru', motion],
  ['sumu', { wo: false, ni: 'location', stays: true }],
  ['tsutomeru', { wo: false, ni: 'location', stays: true }],
  ['aku', alone('akeru')],
  ['shimaru', alone('shimeru')],
  ['kieru', alone('kesu')],
  ['hajimaru', alone('hajimeru')],
  ['kowareru', alone('kowasu')],
  ['naoru', alone('naosu')],
  ['mitsukaru', alone('mitsukeru')],
];

const VALENCY = new Map<string, Valency>(
  table.flatMap(([verbs, valency]) => verbs.split(/ (?!suru)/).map((verb) => [verb, valency] as const)),
);

/** Rama dotyczy jednego z homonimów: „kaeru” wrócić (G1), a nie zmienić (G2); „iru” być (G2), a nie potrzebować (G1). */
const ONLY_GROUP: Readonly<Record<string, VerbGroup>> = {
  kaeru: 'G1',
  iru: 'G2',
  kiru: 'G1',
  tsutomeru: 'G2',
  aku: 'G1',
};

export function valencyOf(dictionary: string, group: VerbGroup | null = null): Valency | null {
  const only = ONLY_GROUP[dictionary];
  if (only && group && group !== only) return null;
  return VALENCY.get(dictionary) ?? null;
}
