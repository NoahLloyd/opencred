import type { FigureCheckResult, QuoteCheckResult } from "./generated/types.js";

/**
 * Version of the quote and figure checker. Stored on every QuoteCheckResult and FigureCheckResult.
 * Bump it on any change that could flip a stored result: normalisation, quote stripping, matching,
 * figure extraction or figure equivalence.
 */
export const QUOTE_CHECKER_VERSION = "qc-2.0.0";

/** Default number of whole words cut on each side of a claim quote by extractClaimContext. */
export const CLAIM_CONTEXT_WORDS = 100;

/** A quote with fewer words than this never verifies: one or two words say too little to be someone's statement. */
export const MIN_QUOTE_WORDS = 3;

/** Above this many quote-by-page comparisons the diagnostic fuzzy similarity is not computed (null). */
export const MAX_FUZZY_CELLS = 400_000_000;

/**
 * Character comparisons the search across line-break hyphens may make for one quote before it gives
 * up (the quote is then unverified). Ordinary pages need about one for each place in the page where
 * the quote's first character stands; only a page built to make every start a long partial match
 * reaches the cap. Several quotes can share a smaller allowance through QuoteCheckBudget.
 */
export const MAX_HYPHEN_SEARCH_STEPS = 50_000_000;

/**
 * Occurrences of a quote that start or end inside a word which the search looks at before it gives
 * up (the quote is then unverified). Real text does not repeat a three-word quote inside longer
 * words thousands of times; only a page built for it reaches the cap.
 */
export const MAX_MID_WORD_OCCURRENCES = 10_000;

/** Placeholder for a hyphen at a line break while whitespace is collapsed; stripped from input first. */
const BREAK_SENTINEL = "\uFDD0";

const SINGLE_QUOTES = /[\u0060\u00B4\u02BC\u2018\u2019\u201A\u201B\u2032\u2035\u2039\u203A\uFF07]/gu;
const DOUBLE_QUOTES = /[\u00AB\u00BB\u201C\u201D\u201E\u201F\u2033\u2036\u301D\u301E\u301F\uFF02]/gu;
const DASHES = /[\p{Pd}\u2212]/gu;
const SPACE_SEPARATORS = /\p{Zs}/gu;
const SOFT_HYPHEN_AT_BREAK = /\u00AD[\s\u0085]+/gu;
const FORMAT_CHARACTERS = /\p{Cf}/gu;
const LINE_BREAK_HYPHEN =
  /(\p{L})-[^\S\n\v\f\r\u2028\u2029]*[\n\v\f\r\u0085\u2028\u2029][\s\u0085]*(?=\p{L})/gu;
const WHITESPACE_RUN = /[\s\u0085]+/gu;
const WRAPPING_START = /^(?:["'\s]|\.{3}|\[\.{3}\])+/u;
const WRAPPING_END = /(?:["'\s]|\.{3}|\[\.{3}\])+$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
/** Letters, digits and combining marks: the characters a word is made of. */
const WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;
/** Scripts written without spaces between words; each of their characters counts as a word of its own. */
const UNSPACED_SCRIPT_CHARACTER =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const UNSPACED_SCRIPT_CHARACTERS = new RegExp(UNSPACED_SCRIPT_CHARACTER.source, "gu");
const DIGIT = /\p{Nd}/u;
const LETTER = /\p{L}/u;

function mapCharacters(text: string): string {
  return text
    .replace(SINGLE_QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(DASHES, "-")
    .replace(SPACE_SEPARATORS, " ");
}

/** Page text normalised for quote checking, with the offsets of hyphens that stood at a line break. */
export interface QuoteCheckPage {
  /** Normalised text; match offsets and claim context refer to this string. */
  text: string;
  /** Sorted offsets in text of hyphens found at a line break between two letters (PDF hyphenation). */
  lineBreakHyphens: number[];
}

/**
 * Normalises page text for quote checking.
 *
 * Steps, in order: map curly quotes, primes, backticks and guillemets to straight quotes, all dashes
 * (Unicode Pd and the minus sign) to "-", and Unicode space separators to " "; apply Unicode NFKC and
 * map again (NFKC can produce new dashes and primes); join words split by a soft hyphen followed by
 * whitespace; drop every format character (zero-width characters, soft hyphens, BOM, bidi marks);
 * collapse whitespace to single spaces and trim.
 *
 * Line-break hyphenation: a hyphen between two letters followed by a line break ("inter-\nnational",
 * "well-\nknown") is kept as "-" with the break removed, and its offset is recorded. Plain text cannot
 * tell a hyphenated word from a real compound broken at the line end, so the quote match treats such
 * a hyphen as optional: "international", "inter-national" and "inter- national" all match. Hyphens
 * that do not sit at a line break are never optional, so "state-of-the-art" never matches
 * "stateoftheart". A hyphen at a line break after a space ("growth -\nfast") is a dash, not hyphenation.
 */
export function prepareQuoteCheckPage(pageText: string): QuoteCheckPage {
  const marked = mapCharacters(mapCharacters(pageText).normalize("NFKC"))
    .replaceAll(BREAK_SENTINEL, "")
    .replace(SOFT_HYPHEN_AT_BREAK, "")
    .replace(FORMAT_CHARACTERS, "")
    .replace(LINE_BREAK_HYPHEN, "$1" + BREAK_SENTINEL)
    .replace(WHITESPACE_RUN, " ")
    .trim();
  const lineBreakHyphens: number[] = [];
  let index = marked.indexOf(BREAK_SENTINEL);
  while (index !== -1) {
    lineBreakHyphens.push(index);
    index = marked.indexOf(BREAK_SENTINEL, index + 1);
  }
  return { text: marked.replaceAll(BREAK_SENTINEL, "-"), lineBreakHyphens };
}

/** Normalises any text (quote, note or page) the same way prepareQuoteCheckPage does. */
export function normalizeQuoteCheckText(text: string): string {
  return prepareQuoteCheckPage(text).text;
}

/**
 * Normalises a candidate quote and strips what wraps it: quote marks, whitespace and truncation
 * ellipses ("...", "[...]") at either end, balanced or not. Stripping only ever removes characters at
 * the ends, so it can never make a quote match text it would not match as a substring anyway. An
 * ellipsis inside the quote is kept and must appear in the page.
 */
export function normalizeCandidateQuote(quote: string): string {
  return normalizeQuoteCheckText(quote).replace(WRAPPING_START, "").replace(WRAPPING_END, "");
}

/**
 * Words in a normalised quote: whitespace-separated runs that contain a letter or digit. In scripts
 * written without spaces (Chinese, Japanese, Thai, Lao, Khmer, Burmese) every character counts as a word.
 */
export function countQuoteWords(normalizedQuote: string): number {
  let words = 0;
  for (const token of normalizedQuote.split(" ")) {
    if (!HAS_LETTER_OR_DIGIT.test(token)) continue;
    words += Math.max(1, token.match(UNSPACED_SCRIPT_CHARACTERS)?.length ?? 0);
  }
  return words;
}

/** The character (code point) that ends just before index, or "" at the start of the text. */
function characterBefore(text: string, index: number): string {
  if (index <= 0) return "";
  const last = text.charCodeAt(index - 1);
  const isLowSurrogate = last >= 0xdc00 && last <= 0xdfff && index >= 2;
  return isLowSurrogate ? text.slice(index - 2, index) : text[index - 1]!;
}

/** The character (code point) that starts at index, or "" at the end of the text. */
function characterAt(text: string, index: number): string {
  const codePoint = text.codePointAt(index);
  return codePoint === undefined ? "" : String.fromCodePoint(codePoint);
}

/** True for a character that makes a word run on: a letter, digit or combining mark of a script written with spaces. */
function continuesWord(character: string): boolean {
  return character !== "" && WORD_CHARACTER.test(character) && !UNSPACED_SCRIPT_CHARACTER.test(character);
}

/** The offsets in a page's text that hold a line-break hyphen. */
interface OptionalHyphens {
  has(index: number): boolean;
}

const NO_OPTIONAL_HYPHENS: OptionalHyphens = { has: () => false };
const optionalHyphenFlags = new WeakMap<QuoteCheckPage, OptionalHyphens>();

/** A flag per character of the page text, built once per page: the search asks at every step. */
function optionalHyphens(page: QuoteCheckPage): OptionalHyphens {
  if (page.lineBreakHyphens.length === 0) return NO_OPTIONAL_HYPHENS;
  let optional = optionalHyphenFlags.get(page);
  if (!optional) {
    const flags = new Uint8Array(page.text.length);
    for (const offset of page.lineBreakHyphens) if (offset >= 0 && offset < flags.length) flags[offset] = 1;
    optional = { has: (index) => flags[index] === 1 };
    optionalHyphenFlags.set(page, optional);
  }
  return optional;
}

/**
 * True when text[start, end) starts and ends on word boundaries, so a match never begins or stops
 * inside a word or a number:
 *
 * - a match that starts with a word character is not preceded by one, and a match that ends with a
 *   word character is not followed by one ("possible by 2030" is not found inside "impossible by
 *   2030", nor "revenue of $5" inside "revenue of $50 billion" or "$5bn");
 * - a digit at either end is not joined to more digits by a decimal point or thousands comma ("$5"
 *   is not found inside "$5.2 billion", nor "000 jobs" inside "10,000 jobs");
 * - a letter at either end is not joined to more letters by an apostrophe ("we can" is not found
 *   inside "we can't");
 * - a word character at either end does not touch a line-break hyphen, where the word may run on
 *   ("the inter" is not found inside "the inter-\nnational").
 *
 * Characters of scripts written without spaces never count as running a word on. A hyphen that is
 * not at a line break counts as a boundary, since a dash between words normalises to the same character.
 */
function onWordBoundaries(text: string, start: number, end: number, optional: OptionalHyphens): boolean {
  const first = characterAt(text, start);
  if (continuesWord(first)) {
    const before = characterBefore(text, start);
    if (continuesWord(before) || optional.has(start - 1)) return false;
    const joiner = text[start - 1];
    const beyond = characterBefore(text, start - 1);
    if ((joiner === "." || joiner === ",") && DIGIT.test(first) && DIGIT.test(beyond)) return false;
    if (joiner === "'" && LETTER.test(first) && LETTER.test(beyond)) return false;
  }
  const last = characterBefore(text, end);
  if (continuesWord(last)) {
    const after = characterAt(text, end);
    if (continuesWord(after) || optional.has(end)) return false;
    const joiner = text[end];
    const beyond = characterAt(text, end + 1);
    if ((joiner === "." || joiner === ",") && DIGIT.test(last) && DIGIT.test(beyond)) return false;
    if (joiner === "'" && LETTER.test(last) && LETTER.test(beyond)) return false;
  }
  return true;
}

interface QuoteSearch {
  match: { start: number; end: number } | null;
  /** Character comparisons the search across line-break hyphens made. */
  hyphenSteps: number;
}

function findQuote(page: QuoteCheckPage, quote: string, maxHyphenSteps: number): QuoteSearch {
  const { text, lineBreakHyphens } = page;
  const optional = optionalHyphens(page);
  let occurrences = 0;
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) {
    if (onWordBoundaries(text, at, at + quote.length, optional)) return { match: { start: at, end: at + quote.length }, hyphenSteps: 0 };
    if (++occurrences >= MAX_MID_WORD_OCCURRENCES) return { match: null, hyphenSteps: 0 };
  }
  if (lineBreakHyphens.length === 0) return { match: null, hyphenSteps: 0 };

  // A match that crosses a line-break hyphen starts at most the quote's length before it, with the
  // quote's first character: it may not begin by skipping a line-break hyphen, which would be a
  // match starting inside a word. So only those places are tried, each once, in page order.
  const first = quote[0]!;
  let candidate = text.indexOf(first);
  let steps = 0;
  let nextStart = 0;
  for (const hyphen of lineBreakHyphens) {
    if (candidate === -1) break;
    const from = Math.max(nextStart, hyphen - quote.length);
    if (candidate < from) candidate = text.indexOf(first, from);
    for (; candidate !== -1 && candidate <= hyphen; candidate = text.indexOf(first, candidate + 1)) {
      const start = candidate;
      let i = start;
      let j = 0;
      while (j < quote.length && i < text.length) {
        if (++steps > maxHyphenSteps) return { match: null, hyphenSteps: maxHyphenSteps };
        if (text[i] === quote[j]) {
          i++;
          j++;
          if (optional.has(i - 1) && quote[j] === " ") j++;
        } else if (optional.has(i)) {
          i++;
        } else {
          break;
        }
      }
      if (j === quote.length && onWordBoundaries(text, start, i, optional)) return { match: { start, end: i }, hyphenSteps: steps };
    }
    nextStart = hyphen + 1;
  }
  return { match: null, hyphenSteps: steps };
}

/**
 * Smallest character edit distance between the quote and any substring of the text (Sellers'
 * algorithm), as 1 - distance / quote length, over Unicode code points.
 */
function fuzzySimilarity(quote: string, text: string): number | null {
  const q = Array.from(quote, (c) => c.codePointAt(0) ?? 0);
  const m = q.length;
  if (m === 0) return null;
  let prev = new Uint32Array(m + 1);
  let cur = new Uint32Array(m + 1);
  for (let i = 0; i <= m; i++) prev[i] = i;
  let best = m;
  for (const character of text) {
    const c = character.codePointAt(0) ?? 0;
    cur[0] = 0;
    for (let i = 1; i <= m; i++) {
      const substitution = prev[i - 1]! + (q[i - 1] === c ? 0 : 1);
      const deletion = prev[i]! + 1;
      const insertion = cur[i - 1]! + 1;
      cur[i] = Math.min(substitution, deletion, insertion);
    }
    if (cur[m]! < best) best = cur[m]!;
    [prev, cur] = [cur, prev];
  }
  return Math.round((1 - best / m) * 10_000) / 10_000;
}

/**
 * A work allowance shared by several checkQuote calls, for example every quote of one contribution.
 * checkQuote reduces it as it works, so pass the same object to each call.
 */
export interface QuoteCheckBudget {
  /**
   * Quote-by-page comparisons the diagnostic fuzzy similarity may still use. A quote whose
   * comparison needs more than is left gets a null similarity; verification is never affected.
   */
  fuzzy_cells: number;
  /**
   * Character comparisons the search across line-break hyphens may still make (see
   * MAX_HYPHEN_SEARCH_STEPS, which still limits each quote). Only pages with line-break hyphens use
   * it, and ordinary ones use little: about one comparison per place in the page where the quote's
   * first character stands. A quote whose search runs out of it is unverified. Leave it out for no
   * shared limit.
   */
  hyphen_steps?: number;
}

export interface QuoteCheckOptions {
  /** RFC 3339 timestamp stored as checked_at; omitted when not given so results stay deterministic. */
  checkedAt?: string;
  /**
   * Allowance shared with other calls. Without it each quote may use up to MAX_FUZZY_CELLS for the
   * diagnostic similarity and MAX_HYPHEN_SEARCH_STEPS for the search across line-break hyphens.
   */
  budget?: QuoteCheckBudget;
}

/**
 * Checks a quote word for word against archived page text.
 *
 * Verified only when the normalised, unwrapped quote has at least MIN_QUOTE_WORDS words and is an
 * exact, case-sensitive substring of the normalised page text (with line-break hyphens optional, see
 * prepareQuoteCheckPage) that starts and ends on word boundaries (see onWordBoundaries), so it never
 * begins or stops inside a word or a number. A quote with no letter or digit left after stripping
 * never verifies. fuzzy_similarity is 1 for a verified quote, otherwise the best partial match score
 * for diagnosis; it never verifies a quote. It is null for a quote that is empty or too short, when
 * the page is too large to score, or when the shared budget is used up.
 */
export function checkQuote(
  quote: string,
  page: string | QuoteCheckPage,
  options: QuoteCheckOptions = {},
): QuoteCheckResult {
  const prepared = typeof page === "string" ? prepareQuoteCheckPage(page) : page;
  const candidate = normalizeCandidateQuote(quote);
  const stamp = options.checkedAt === undefined ? {} : { checked_at: options.checkedAt };
  if (!HAS_LETTER_OR_DIGIT.test(candidate) || countQuoteWords(candidate) < MIN_QUOTE_WORDS) {
    return { verified: false, checker_version: QUOTE_CHECKER_VERSION, fuzzy_similarity: null, match_start: null, match_end: null, ...stamp };
  }
  const budget = options.budget;
  const { match, hyphenSteps } = findQuote(prepared, candidate, Math.max(0, Math.min(MAX_HYPHEN_SEARCH_STEPS, budget?.hyphen_steps ?? MAX_HYPHEN_SEARCH_STEPS)));
  if (budget?.hyphen_steps !== undefined) budget.hyphen_steps -= hyphenSteps;
  if (match) {
    return { verified: true, checker_version: QUOTE_CHECKER_VERSION, fuzzy_similarity: 1, match_start: match.start, match_end: match.end, ...stamp };
  }
  // The cost is counted in UTF-16 units, an upper bound on the code points compared.
  const cells = candidate.length * prepared.text.length;
  const allowed = Math.min(MAX_FUZZY_CELLS, budget?.fuzzy_cells ?? MAX_FUZZY_CELLS);
  let similarity: number | null = null;
  if (cells <= allowed) {
    similarity = fuzzySimilarity(candidate, prepared.text);
    if (budget) budget.fuzzy_cells -= cells;
  }
  return {
    verified: false,
    checker_version: QUOTE_CHECKER_VERSION,
    fuzzy_similarity: similarity,
    match_start: null,
    match_end: null,
    ...stamp,
  };
}

export interface ClaimContextOptions {
  /** Whole words to keep before the quote. Defaults to CLAIM_CONTEXT_WORDS. */
  wordsBefore?: number;
  /** Whole words to keep after the quote. Defaults to CLAIM_CONTEXT_WORDS. */
  wordsAfter?: number;
}

/**
 * Cuts a claim's context from the archived page text by code: the matched quote widened to whole
 * words plus up to wordsBefore and wordsAfter words on each side, taken verbatim from the normalised
 * page text. Returns null when the quote does not verify, so no context exists for an unverified claim.
 */
export function extractClaimContext(
  page: string | QuoteCheckPage,
  quote: string,
  options: ClaimContextOptions = {},
): string | null {
  const prepared = typeof page === "string" ? prepareQuoteCheckPage(page) : page;
  const result = checkQuote(quote, prepared);
  if (!result.verified || result.match_start == null || result.match_end == null) return null;
  const { text } = prepared;
  const wordsBefore = options.wordsBefore ?? CLAIM_CONTEXT_WORDS;
  const wordsAfter = options.wordsAfter ?? CLAIM_CONTEXT_WORDS;

  let start = text.lastIndexOf(" ", result.match_start - 1) + 1;
  for (let n = 0; n < wordsBefore && start > 0; n++) {
    start = text.lastIndexOf(" ", start - 2) + 1;
  }
  const firstSpace = text.indexOf(" ", result.match_end);
  let end = firstSpace === -1 ? text.length : firstSpace;
  for (let n = 0; n < wordsAfter && end < text.length; n++) {
    const next = text.indexOf(" ", end + 1);
    end = next === -1 ? text.length : next;
  }
  return text.slice(start, end);
}

/** One reading of a figure: its value and the size of its last displayed digit. */
export interface FigureReading {
  value: number;
  /** Precision of the figure as written, e.g. 0.1 for "4.6" and 100000 for "4.6 million". */
  unit: number;
}

/** A number stated in a text, with the readings it can stand for. */
export interface FigureMention {
  /** The figure as written, e.g. "$5.2bn", "48%", "2021". */
  text: string;
  /** What the figure states. More than one reading when the figure is ambiguous. */
  readings: FigureReading[];
  /** The bare number without any scale, e.g. 5.2 for "$5.2bn". */
  raw: FigureReading;
}

const WORD_SCALES: Record<string, number> = {
  hundred: 1e2,
  thousand: 1e3,
  million: 1e6,
  mn: 1e6,
  mln: 1e6,
  billion: 1e9,
  bn: 1e9,
  trillion: 1e12,
  tn: 1e12,
  trn: 1e12,
};
const LETTER_SCALES: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

const FIGURE_PATTERN =
  /(?<currency>\p{Sc}\s?)?(?<![\p{L}\d]|[\p{L}\d][.,])(?<number>\d[\d,.]*\d|\d)(?:[\s-]?(?<word>hundred|thousand|million|billion|trillion|bn|mn|mln|tn|trn)(?!\p{L})|(?<letter>[kKmMbB])(?![\p{L}\d]))?(?<percent>\s?(?:%|per ?cent(?!\p{L})|percent(?!\p{L})|pct(?!\p{L})))?/giu;
const RANGE_GAP = /^\s*(?:-|to|and|or)\s*(?:[A-Z]{0,3}\p{Sc})?\s*$/u;
const YEAR_GAP = /^[-/]$/u;

function parseNumberToken(token: string): FigureReading[] {
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^\d+(?:\.\d+)?$/u.test(token)) {
    const decimals = token.split(".")[1]?.length ?? 0;
    return [{ value: Number(token.replaceAll(",", "")), unit: 10 ** -decimals }];
  }
  return token
    .split(/[.,]/u)
    .filter((part) => part.length > 0)
    .map((part) => ({ value: Number(part), unit: 1 }));
}

function scaled(reading: FigureReading, scale: number): FigureReading {
  return { value: reading.value * scale, unit: reading.unit * scale };
}

/**
 * Finds the figures stated in digits in a text (normalised first).
 *
 * - Thousands commas ("1,234,567") and decimals ("4.6") are parsed; other runs of digits, commas and
 *   points ("1,5", "3.5.1", "2023,2024") are split into separate whole numbers.
 * - Scales: thousand, million, billion, trillion, hundred, bn, mn, mln, tn, trn (with or without a
 *   space or hyphen), and k, m, b attached to the number. A single-letter scale without a currency
 *   symbol before the number is ambiguous ("5m" may be metres), so it reads as both 5 and 5,000,000.
 * - Currency symbols, "%", "per cent", "percent", "pct", signs and units do not change the number:
 *   the check compares numbers, not what they count.
 * - Ranges: in "10-20 million", "$5-6bn" or "10 to 20 million" the first number also reads with the
 *   second's scale.
 * - Years: in "2020-21" or "2019/20" the two-digit part also reads as the full year (2021, 2020).
 * - Digits attached to a preceding letter are identifiers, not figures ("Q3", "G7", "FY25", "A320",
 *   "v1.2"); digits after a hyphen still count ("mid-2024", "COVID-19").
 */
export function extractFigureMentions(text: string): FigureMention[] {
  const normalized = normalizeQuoteCheckText(text);
  const mentions: FigureMention[] = [];
  let previous: { mention: FigureMention; end: number; scaled: boolean; year: number | null } | null = null;

  for (const match of normalized.matchAll(FIGURE_PATTERN)) {
    const groups = match.groups ?? {};
    const number = groups.number ?? "";
    const parts = parseNumberToken(number);
    const raw = parts[0];
    if (parts.length !== 1 || raw === undefined) {
      for (const part of parts) mentions.push({ text: String(part.value), readings: [part], raw: part });
      previous = null;
      continue;
    }

    const word = groups.word?.toLowerCase();
    const letter = groups.letter?.toLowerCase();
    const scale = word !== undefined ? WORD_SCALES[word] : letter !== undefined ? LETTER_SCALES[letter] : undefined;
    const readings =
      scale === undefined
        ? [raw]
        : letter !== undefined && groups.currency === undefined
          ? [scaled(raw, scale), raw]
          : [scaled(raw, scale)];
    const mention: FigureMention = { text: match[0].trim(), readings, raw };

    if (previous) {
      const gap = normalized.slice(previous.end, match.index + (groups.currency?.length ?? 0));
      if (scale !== undefined && !previous.scaled && RANGE_GAP.test(gap)) {
        previous.mention.readings.push(scaled(previous.mention.raw, scale));
      }
      if (previous.year !== null && scale === undefined && /^\d{2}$/u.test(number) && YEAR_GAP.test(gap)) {
        const century = Math.floor(previous.year / 100) * 100;
        const year = century + raw.value <= previous.year ? century + 100 + raw.value : century + raw.value;
        readings.push({ value: year, unit: 1 });
      }
    }

    mentions.push(mention);
    const isYear = scale === undefined && /^[12]\d{3}$/u.test(number);
    previous = { mention, end: match.index + match[0].length, scaled: scale !== undefined, year: isYear ? raw.value : null };
  }
  return mentions;
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
  eighty: 80, ninety: 90,
};
const NUMBER_WORD_PATTERN =
  /(?<!\p{L})(?<tens>twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](?<ones>one|two|three|four|five|six|seven|eight|nine)(?!\p{L}))?|(?<!\p{L})(?<small>zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)(?!\p{L})/giu;
const NUMBER_WORD_SCALE = /^[\s-](hundred|thousand|million|billion|trillion)(?!\p{L})/iu;

function numberWordReadings(text: string): FigureReading[] {
  const readings: FigureReading[] = [];
  for (const match of text.matchAll(NUMBER_WORD_PATTERN)) {
    const groups = match.groups ?? {};
    const value =
      groups.small !== undefined
        ? NUMBER_WORDS[groups.small.toLowerCase()]!
        : NUMBER_WORDS[groups.tens!.toLowerCase()]! + (groups.ones ? NUMBER_WORDS[groups.ones.toLowerCase()]! : 0);
    const raw = { value, unit: 1 };
    readings.push(raw);
    const scaleWord = NUMBER_WORD_SCALE.exec(text.slice(match.index + match[0].length))?.[1];
    if (scaleWord !== undefined) readings.push(scaled(raw, WORD_SCALES[scaleWord.toLowerCase()]!));
  }
  return readings;
}

function readingMatches(note: FigureReading, quote: FigureReading): boolean {
  const scale = Math.max(1, Math.abs(note.value), Math.abs(quote.value));
  const difference = Math.abs(note.value - quote.value);
  if (difference <= 1e-9 * scale) return true;
  const significant = Math.abs(note.value) / note.unit >= 10 - 1e-9;
  return significant && quote.unit < note.unit * (1 - 1e-9) && difference <= note.unit / 2 + 1e-9 * scale;
}

/**
 * Checks that every figure an evidence note states in digits appears in its verbatim quote; if not,
 * the note is hidden from judges.
 *
 * A note figure is present when one of its readings equals one of the quote's figure readings, where
 * the quote's figures also count by their bare number ("$5bn" in a quote covers "5" in a note) and
 * cardinal number words count too ("three million" covers "3 million"; "half" and "two hundred and
 * fifty" do not). A note figure written with at least two significant digits may round a more
 * precise quote figure to its own last digit: "48.7%" covers "49%", "$5.23bn" covers "$5.2bn",
 * "1,808,581" covers "1.81 million". One-digit figures must match exactly, so "1,808,581" does not
 * cover "2 million" and "4.6 million" does not cover "5 million"; a less precise quote figure never
 * covers a more precise note figure. See extractFigureMentions for parsing rules.
 */
export function checkFigures(note: string, quote: string, options: QuoteCheckOptions = {}): FigureCheckResult {
  const normalizedQuote = normalizeQuoteCheckText(quote);
  const quoteReadings = [
    ...extractFigureMentions(normalizedQuote).flatMap((mention) => [...mention.readings, mention.raw]),
    ...numberWordReadings(normalizedQuote),
  ];
  const unquoted: string[] = [];
  for (const mention of extractFigureMentions(note)) {
    const present = mention.readings.some((reading) => quoteReadings.some((q) => readingMatches(reading, q)));
    if (!present && !unquoted.includes(mention.text)) unquoted.push(mention.text);
  }
  return {
    passed: unquoted.length === 0,
    checker_version: QUOTE_CHECKER_VERSION,
    unquoted_figures: unquoted,
    note_hidden: unquoted.length > 0,
    ...(options.checkedAt === undefined ? {} : { checked_at: options.checkedAt }),
  };
}
