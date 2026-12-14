import { romajiToKana } from '../language/romaji.ts';

export type SpeechStatus = 'ready' | 'no-japanese-voice' | 'unsupported';

export const pickJapaneseVoice = <V extends { lang: string; localService: boolean }>(
  voices: readonly V[],
): V | null => {
  const japanese = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ja'));
  return japanese.find((v) => v.localService) ?? japanese[0] ?? null;
};

/** Lista głosów w Chrome pojawia się z opóźnieniem. */
async function voices(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
  const now = synth.getVoices();
  if (now.length) return now;
  return new Promise((resolve) => {
    const done = () => resolve(synth.getVoices());
    synth.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1500);
  });
}

/** Czy to urządzenie ma japoński głos. Bez niego gra nie układa zadań słuchowych. */
export async function hasJapaneseVoice(): Promise<boolean> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  return pickJapaneseVoice(await voices(speechSynthesis)) !== null;
}

/** Nigdy nie czyta japońskiego cudzym głosem: bez głosu ja-JP zwraca status zamiast dźwięku. */
export const speakRomaji = (romaji: string): Promise<SpeechStatus> => speakJapanese(romajiToKana(romaji));

/** Czyta tekst zapisany kaną. */
export async function speakJapanese(kana: string): Promise<SpeechStatus> {
  if (!('speechSynthesis' in window)) return 'unsupported';
  const voice = pickJapaneseVoice(await voices(speechSynthesis));
  if (!voice) return 'no-japanese-voice';
  const utterance = new SpeechSynthesisUtterance(kana);
  utterance.voice = voice;
  utterance.lang = 'ja-JP';
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
  return 'ready';
}
