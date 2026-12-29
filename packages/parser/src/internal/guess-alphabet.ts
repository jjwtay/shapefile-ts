import { type Decoder, decoderOf } from "./decoder.js";

interface Alphabet {
  readonly encoding: string;
  /** A word of nothing else. */
  readonly word: RegExp;
  /** The ten letters that are most frequent. */
  readonly common: string;
  /** Whether it is only here so that its text is not taken for another one. */
  readonly isOnlyKnown?: true;
}

const CYRILLIC = { word: /^\p{Script=Cyrillic}+$/u, common: "оаеинтсрвл" };
const ALPHABETS: readonly Alphabet[] = [
  { encoding: "windows-1251", ...CYRILLIC },
  { encoding: "ibm866", ...CYRILLIC },
  { encoding: "koi8-r", ...CYRILLIC },
  { encoding: "windows-1253", word: /^\p{Script=Greek}+$/u, common: "αοιετσνηυρ" },
  {
    encoding: "windows-1255",
    word: /^\p{Script=Hebrew}+$/u,
    common: "יוהלארתבמש",
    isOnlyKnown: true,
  },
];

/** What is between words in every language, so it tells nothing. */
const NEUTRAL = /[\u00a0«»„“”‘’–—…№§°]/gu;
const WORDS = /\p{L}+/gu;
/** More different texts than this do not make it clearer. */
const MOST_TEXTS = 1000;
/** Memos can be long. */
const MOST_BYTES = 1000;

/** How much of the text has to be words of the alphabet. */
const LEAST_WORDS = 0.9;
/** How many of the letters have to be common ones, and how many more than in another encoding. */
const LEAST_COMMON = 0.5;
const LEAST_LEAD = 0.08;

/** Whether only the first letter is a capital, or all or none are. */
function hasSensibleCapitals(word: string): boolean {
  const rest = word.slice(1);
  return word === word.toUpperCase() || rest === rest.toLowerCase();
}

const countOf = (text: string): number => text.replace(/[\0-\x7f]/g, "").length;

/** How many of the letters are common, from 0 to 1. It is 0 when this is not the alphabet. */
function fitOf(
  texts: readonly Uint8Array[],
  { word: isWord, common }: Alphabet,
  { decode }: Decoder,
): number {
  /** Characters that are not ASCII. */
  let [all, inWords, commonOnes] = [0, 0, 0];
  const long = new Set<string>();
  for (const bytes of texts) {
    const text = decode(bytes, 0, bytes.length).replace(NEUTRAL, " ");
    all += countOf(text);
    for (const word of text.match(WORDS) ?? []) {
      if (isWord.test(word) && hasSensibleCapitals(word)) {
        inWords += word.length;
        const lower = word.toLowerCase();
        commonOnes += Array.from(lower).filter((letter) => common.includes(letter)).length;
        if (word.length >= 3) {
          long.add(lower);
        }
      }
    }
  }
  return long.size >= 2 && inWords >= all * LEAST_WORDS ? commonOnes / inWords : 0;
}

/** The different texts that are not ASCII, as far as they are needed. */
function differentTexts(texts: Iterable<Uint8Array>): readonly Uint8Array[] {
  const found = new Map<string, Uint8Array>();
  for (const text of texts) {
    if (text.some((byte) => byte >= 0x80)) {
      const start = text.subarray(0, MOST_BYTES);
      found.set(start.join(), start);
      if (found.size === MOST_TEXTS) {
        break;
      }
    }
  }
  return [...found.values()];
}

/**
 * The encoding of text that is clearly Cyrillic or Greek, or nothing.
 *
 * Their words have no ASCII letters, and those of Latin have a few others between them.
 * Encodings of Latin are not told apart: `São` in one is `Săo` in another.
 */
export function guessAlphabet(texts: Iterable<Uint8Array>): string | undefined {
  const different = differentTexts(texts);
  const fits = ALPHABETS.flatMap((alphabet) => {
    const decoder = decoderOf(alphabet.encoding);
    return decoder === undefined ? [] : [{ alphabet, fit: fitOf(different, alphabet, decoder) }];
  }).toSorted((a, b) => b.fit - a.fit);
  const [best, second] = fits;
  if (
    best === undefined ||
    best.alphabet.isOnlyKnown ||
    best.fit < LEAST_COMMON ||
    best.fit - (second?.fit ?? 0) < LEAST_LEAD
  ) {
    return undefined;
  }
  return best.alphabet.encoding;
}
