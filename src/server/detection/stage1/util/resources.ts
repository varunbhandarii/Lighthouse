import top5kEnglish from './top-5k-english.json';

type FrozenList<T> = ReadonlyArray<T> & { readonly size: number };

// Source: first20hours/google-10000-english, derived from Google's Trillion Word Corpus.
export const TOP_5K_ENGLISH = frozenList(top5kEnglish.slice(0, 5000));

export const BANAL_PHRASES_VERSION = 'banal-phrases-v1';

export const BANAL_PHRASES = frozenList([
  'it is important to note',
  'it is worth noting',
  "in today's world",
  'in the digital age',
  'delve into',
  'a testament to',
  'plays a crucial role',
  'plays a vital role',
  'a wide range of',
  'a variety of',
  'when it comes to',
  'at the end of the day',
  'needless to say',
  'it goes without saying',
  'in many ways',
  'from a broader perspective',
  'this highlights the importance',
  'this underscores the need',
  'it is essential to understand',
  'there are several factors',
  'the key takeaway',
  'in order to',
  'as a result',
  'on the other hand',
  'not only but also',
  'a nuanced understanding',
  'multifaceted issue',
  'complex and multifaceted',
  'foster a sense of',
  'navigate the complexities',
]);

export const HEDGING_ADVERBS = frozenList([
  'arguably',
  'basically',
  'commonly',
  'effectively',
  'essentially',
  'frequently',
  'fundamentally',
  'generally',
  'largely',
  'likely',
  'mostly',
  'normally',
  'often',
  'potentially',
  'primarily',
  'typically',
  'usually',
]);

export const CONCLUSION_MARKERS = frozenList([
  'all in all',
  'in conclusion',
  'in short',
  'in summary',
  'on balance',
  'overall',
  'to conclude',
  'to summarize',
  'ultimately',
]);

export const CONTRACTION_PATTERNS = frozenList([
  "aren't",
  "can't",
  "couldn't",
  "didn't",
  "doesn't",
  "don't",
  "hadn't",
  "hasn't",
  "haven't",
  "he'd",
  "he'll",
  "he's",
  "i'd",
  "i'll",
  "i'm",
  "i've",
  "isn't",
  "it's",
  "let's",
  "shouldn't",
  "that's",
  "there's",
  "they're",
  "wasn't",
  "we're",
  "weren't",
  "what's",
  "won't",
  "wouldn't",
  "you're",
]);

export const CONTRACTIONS =
  /\b(?:aren't|can't|couldn't|didn't|doesn't|don't|hadn't|hasn't|haven't|he'd|he'll|he's|i'd|i'll|i'm|i've|isn't|it's|let's|shouldn't|that's|there's|they're|wasn't|we're|weren't|what's|won't|wouldn't|you're)\b/gi;

function frozenList<T>(items: T[]): FrozenList<T> {
  Object.defineProperty(items, 'size', {
    enumerable: false,
    value: items.length,
    writable: false,
  });

  return Object.freeze(items) as FrozenList<T>;
}
