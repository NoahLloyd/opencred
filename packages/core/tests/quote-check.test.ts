import { describe, expect, it } from "bun:test";
import {
  checkFigures,
  checkQuote,
  CLAIM_CONTEXT_WORDS,
  countQuoteWords,
  extractClaimContext,
  extractFigureMentions,
  MAX_FUZZY_CELLS,
  MAX_HYPHEN_SEARCH_STEPS,
  MAX_MID_WORD_OCCURRENCES,
  MIN_QUOTE_WORDS,
  normalizeCandidateQuote,
  normalizeQuoteCheckText,
  prepareQuoteCheckPage,
  QUOTE_CHECKER_VERSION,
  validateClaim,
  validateEvidenceItem,
  type Claim,
  type EvidenceItem,
} from "../src/index.js";

const CHECKED_AT = "2026-12-03T03:00:00Z";

const NEWS_PAGE = [
  "Chancellor rules out tax rises",
  "",
  "“We’re not going to raise taxes on working people,” the Chancellor told the BBC on Sunday. ",
  "She added that the government\u2019s plan would see borrowing fall to 3.1% of GDP by 2027\u201328 \u2014 ",
  "a target the OBR described as \u2018achievable but tight\u2019.",
  "Asked about the deficit, she said: \u201CWell\u2026 we will see what the numbers say in the spring.\u201D",
].join("\n");

const PDF_PAGE = [
  "Monetary Policy Report \u2014 November 2025",
  "The Committee judges that infla-",
  "tion will return sustainably to the 2% target in the medium term, sup-",
  "ported by a well-",
  "functioning labour market and a long-",
  "term decline in energy prices. The pro\u00ADgramme of asset sales will con\u00AD",
  "tinue at a pace of \u00A3100\u00A0billion over the next twelve months. Its ﬁnancial",
  "eﬀects are expected to be small \u2014",
  "growth is projected at 1.5%.",
].join("\n");

function quoteResult(quote: string, page: string) {
  return checkQuote(quote, page);
}

describe("QUOTE_CHECKER_VERSION", () => {
  it("is stored on every quote and figure result", () => {
    expect(QUOTE_CHECKER_VERSION).toBe("qc-2.0.0");
    expect(quoteResult("We're not going", NEWS_PAGE).checker_version).toBe(QUOTE_CHECKER_VERSION);
    expect(quoteResult("We are not going", NEWS_PAGE).checker_version).toBe(QUOTE_CHECKER_VERSION);
    expect(quoteResult("", NEWS_PAGE).checker_version).toBe(QUOTE_CHECKER_VERSION);
    expect(checkFigures("No figures here.", "None here either.").checker_version).toBe(QUOTE_CHECKER_VERSION);
    expect(checkFigures("It was 5.", "It was 4.").checker_version).toBe(QUOTE_CHECKER_VERSION);
  });
});

describe("normalizeQuoteCheckText", () => {
  it("maps curly quotes, primes, backticks and guillemets to straight quotes", () => {
    expect(normalizeQuoteCheckText("\u201Chi\u201D \u2018it\u2019s\u2019 \u201Elow\u201C 5\u2032 10\u2033 \u0060tick\u00B4 \u00ABnon\u00BB")).toBe(
      "\"hi\" 'it's' \"low\" 5' 10\" 'tick' \"non\"",
    );
  });

  it("maps every dash and the minus sign to a hyphen-minus", () => {
    expect(normalizeQuoteCheckText("a\u2010b\u2011c\u2012d\u2013e\u2014f\u2015g\u2212h\uFE58i\uFF0Dj")).toBe("a-b-c-d-e-f-g-h-i-j");
  });

  it("maps Unicode spaces to spaces, drops zero-width characters and soft hyphens, and collapses whitespace", () => {
    expect(normalizeQuoteCheckText("  50\u00A0per\u202Fcent\u2009of \u3000Open\u200BAI\u2060\uFEFF co\u00ADoperate \t\n\r\n end  ")).toBe(
      "50 per cent of OpenAI cooperate end",
    );
  });

  it("applies NFKC: ligatures, full-width forms and the ellipsis character", () => {
    expect(normalizeQuoteCheckText("ﬁnancial eﬀects \uFF12\uFF10\uFF12\uFF15 wait\u2026")).toBe("financial effects 2025 wait...");
  });

  it("is idempotent", () => {
    const once = normalizeQuoteCheckText(PDF_PAGE);
    expect(normalizeQuoteCheckText(once)).toBe(once);
  });
});

describe("prepareQuoteCheckPage: PDF line-break hyphenation", () => {
  it("keeps hyphens at line breaks, removes the break and records their offsets", () => {
    const page = prepareQuoteCheckPage("infla-\ntion and well-\r\n  known");
    expect(page.text).toBe("infla-tion and well-known");
    expect(page.lineBreakHyphens).toEqual([5, 19]);
  });

  it("joins words split by a soft hyphen at a line break", () => {
    expect(prepareQuoteCheckPage("pro\u00AD\ngramme").text).toBe("programme");
  });

  it("does not treat a dash after a space, or a hyphen without a line break, as hyphenation", () => {
    const page = prepareQuoteCheckPage("small -\ngrowth and state-of-the-art");
    expect(page.text).toBe("small - growth and state-of-the-art");
    expect(page.lineBreakHyphens).toEqual([]);
  });
});

describe("normalizeCandidateQuote", () => {
  it("strips wrapping quote marks, whitespace and truncation ellipses at either end", () => {
    expect(normalizeCandidateQuote("  \u201CWe\u2019re not going\u201D ")).toBe("We're not going");
    expect(normalizeCandidateQuote("\"'nested'\"")).toBe("nested");
    expect(normalizeCandidateQuote("\u2026we will see\u2026")).toBe("we will see");
    expect(normalizeCandidateQuote("[...] we will see [...]")).toBe("we will see");
    expect(normalizeCandidateQuote("\"unbalanced")).toBe("unbalanced");
  });

  it("keeps an ellipsis in the middle", () => {
    expect(normalizeCandidateQuote("\"we will ... say\"")).toBe("we will ... say");
  });
});

describe("checkQuote: curly quotes and apostrophes", () => {
  it("matches a straight-quoted quote against a page with curly quotes", () => {
    const result = quoteResult("We're not going to raise taxes on working people,\" the Chancellor told the BBC", NEWS_PAGE);
    expect(result.verified).toBe(true);
    expect(result.fuzzy_similarity).toBe(1);
  });

  it("matches a curly-quoted quote against a page with straight quotes", () => {
    const page = "The OBR said it was 'achievable but tight' and that the government's plan was credible.";
    expect(quoteResult("\u2018achievable but tight\u2019 and that the government\u2019s plan", page).verified).toBe(true);
  });

  it("matches across an em dash written as a hyphen", () => {
    expect(quoteResult("by 2027-28 - a target the OBR described as 'achievable but tight'", NEWS_PAGE).verified).toBe(true);
  });
});

describe("checkQuote: quotes wrapped in quote marks", () => {
  it("strips straight, curly, single and nested wrapping quotes", () => {
    for (const quote of [
      "\"We're not going to raise taxes on working people\"",
      "\u201CWe\u2019re not going to raise taxes on working people\u201D",
      "'We're not going to raise taxes on working people'",
      "\"\u2018We're not going to raise taxes on working people\u2019\"",
      "\u00ABWe're not going to raise taxes on working people\u00BB",
    ]) {
      expect(quoteResult(quote, NEWS_PAGE).verified).toBe(true);
    }
  });
});

describe("checkQuote: PDF text with hyphenation, ligatures and soft hyphens", () => {
  it("matches a hyphenated word written without its hyphen", () => {
    expect(quoteResult("The Committee judges that inflation will return sustainably to the 2% target", PDF_PAGE).verified).toBe(true);
    expect(quoteResult("in the medium term, supported by a well-functioning labour market", PDF_PAGE).verified).toBe(true);
  });

  it("keeps real hyphenated compounds broken at a line end", () => {
    expect(quoteResult("a well-functioning labour market and a long-term decline in energy prices", PDF_PAGE).verified).toBe(true);
  });

  it("matches a hyphenated word copied with the hyphen, or with the hyphen and a space", () => {
    expect(quoteResult("judges that infla-tion will return", PDF_PAGE).verified).toBe(true);
    expect(quoteResult("judges that infla- tion will return", PDF_PAGE).verified).toBe(true);
  });

  it("matches a quote copied from the PDF with its line breaks", () => {
    expect(quoteResult("judges that infla-\ntion will return", PDF_PAGE).verified).toBe(true);
  });

  it("matches words split by soft hyphens, ligatures and non-breaking spaces", () => {
    expect(
      quoteResult("The programme of asset sales will continue at a pace of \u00A3100 billion over the next twelve months.", PDF_PAGE).verified,
    ).toBe(true);
    expect(quoteResult("Its financial effects are expected to be small - growth is projected at 1.5%.", PDF_PAGE).verified).toBe(true);
  });

  it("never makes a hyphen optional away from a line break", () => {
    const page = "We use state-of-the-art methods.";
    expect(quoteResult("We use state-of-the-art methods", page).verified).toBe(true);
    expect(quoteResult("We use stateoftheart methods", page).verified).toBe(false);
  });

  it("reports offsets into the normalised page text", () => {
    const page = prepareQuoteCheckPage(PDF_PAGE);
    const quote = "inflation will return sustainably";
    const result = checkQuote(quote, page);
    expect(result.verified).toBe(true);
    expect(page.text.slice(result.match_start!, result.match_end!)).toBe("infla-tion will return sustainably");
  });
});

describe("checkQuote: ellipses", () => {
  const page = "I think we will have full self-driving this year, and the robotaxi fleet will follow next year.";

  it("rejects a quote with an elided middle when the page has no ellipsis", () => {
    for (const quote of [
      "I think we will have full self-driving ... the robotaxi fleet will follow next year",
      "I think we will have full self-driving\u2026 the robotaxi fleet will follow next year",
      "I think we will have full self-driving [...] the robotaxi fleet will follow next year",
    ]) {
      const result = quoteResult(quote, page);
      expect(result.verified).toBe(false);
      expect(result.fuzzy_similarity).toBeGreaterThan(0.5);
      expect(result.fuzzy_similarity).toBeLessThan(1);
    }
  });

  it("accepts an ellipsis in the middle when the page has it, as three dots or one character", () => {
    expect(quoteResult("Well... we will see what the numbers say", NEWS_PAGE).verified).toBe(true);
    expect(quoteResult("Well\u2026 we will see what the numbers say", NEWS_PAGE).verified).toBe(true);
  });

  it("ignores truncation ellipses at the start and end of a quote", () => {
    expect(quoteResult("...we will have full self-driving this year...", page).verified).toBe(true);
    expect(quoteResult("\u201C\u2026the robotaxi fleet will follow\u2026\u201D", page).verified).toBe(true);
  });
});

describe("checkQuote: near misses fail with a diagnostic similarity", () => {
  const page =
    "At the end of this month, or maybe the first week in November, we are going to launch our New Glenn vehicle. It will carry NASA's ESCAPADE mission to Mars.";

  it("fails a quote with a wrong number", () => {
    const result = quoteResult("we are going to launch our New Glenn vehicle in the first week in December", page);
    expect(result.verified).toBe(false);
    const altered = quoteResult("or maybe the second week in November, we are going to launch our New Glenn vehicle", page);
    expect(altered.verified).toBe(false);
    expect(altered.fuzzy_similarity).toBeGreaterThanOrEqual(0.9);
    expect(altered.fuzzy_similarity).toBeLessThan(1);
  });

  it("fails a quote with a swapped word, even at very high similarity", () => {
    const result = quoteResult("At the end of this month, or maybe the first week in November, we are hoping to launch our New Glenn vehicle.", page);
    expect(result.verified).toBe(false);
    expect(result.fuzzy_similarity).toBeGreaterThan(0.9);
    expect(result.fuzzy_similarity).toBeLessThan(1);
    expect(result.match_start).toBeNull();
    expect(result.match_end).toBeNull();
  });

  it("fails a quote with a changed digit in a year", () => {
    const result = quoteResult("borrowing fall to 3.1% of GDP by 2028-29", NEWS_PAGE);
    expect(result.verified).toBe(false);
    expect(result.fuzzy_similarity).toBeGreaterThan(0.9);
  });

  it("is case-sensitive", () => {
    expect(quoteResult("at the end of this month", page).verified).toBe(false);
  });

  it("gives an unrelated quote a low similarity", () => {
    const result = quoteResult("The central bank cut interest rates by half a percentage point on Thursday.", page);
    expect(result.verified).toBe(false);
    expect(result.fuzzy_similarity).toBeLessThan(0.6);
  });
});

describe("checkQuote: empty quotes", () => {
  it("never verifies an empty quote or one with no letters or digits", () => {
    for (const quote of ["", "   ", "\"\"", "\u201C\u201D", "...", "\u2026", "\u200B", " - "]) {
      const result = quoteResult(quote, NEWS_PAGE);
      expect(result.verified).toBe(false);
      expect(result.fuzzy_similarity).toBeNull();
    }
  });

  it("never verifies against an empty page", () => {
    const result = quoteResult("We will see", "");
    expect(result.verified).toBe(false);
    expect(result.fuzzy_similarity).toBe(0);
  });
});

describe("checkQuote: a quote needs at least three words", () => {
  const page = "The minister said: we will not raise taxes. Asked again, she said no.";

  it("never verifies a quote of one or two words, even when the page has it", () => {
    expect(MIN_QUOTE_WORDS).toBe(3);
    for (const quote of ["we", "will not", "\"raise taxes.\"", "no", "taxes", "... said no ...", "we - will"]) {
      const result = quoteResult(quote, page);
      expect([quote, result.verified]).toEqual([quote, false]);
      expect(result.fuzzy_similarity).toBeNull();
      expect(result.match_start).toBeNull();
    }
  });

  it("verifies a quote of three words", () => {
    expect(quoteResult("will not raise", page).verified).toBe(true);
    expect(quoteResult("she said no", page).verified).toBe(true);
  });

  it("counts words as whitespace-separated runs with a letter or digit", () => {
    expect(countQuoteWords("we will not")).toBe(3);
    expect(countQuoteWords("we - will")).toBe(2);
    expect(countQuoteWords("state-of-the-art")).toBe(1);
    expect(countQuoteWords("5 % growth")).toBe(2);
    expect(countQuoteWords("")).toBe(0);
  });

  it("counts every character of a script written without spaces as a word", () => {
    expect(countQuoteWords("我们将")).toBe(3);
    expect(countQuoteWords("我们")).toBe(2);
    expect(countQuoteWords("東京 2030")).toBe(3);
    const chinese = "他表示，我们将在2030年前实现碳达峰。";
    expect(quoteResult("我们将在2030年前实现碳达峰", chinese).verified).toBe(true);
    expect(quoteResult("碳达峰", chinese).verified).toBe(true);
    expect(quoteResult("我们", chinese).verified).toBe(false);
  });
});

describe("checkQuote: a match starts and ends on word boundaries", () => {
  it("does not find a quote that starts inside a word", () => {
    const page = "It is impossible by 2030 to reach the target, the minister said.";
    expect(quoteResult("possible by 2030 to reach the target", page).verified).toBe(false);
    expect(quoteResult("impossible by 2030 to reach the target", page).verified).toBe(true);
    const denial = "The company said the product was unsafe for children under five.";
    expect(quoteResult("safe for children", denial).verified).toBe(false);
    expect(quoteResult("unsafe for children", denial).verified).toBe(true);
  });

  it("does not find a quote that ends inside a word or a number", () => {
    const page = "We expect revenue of $50 billion and we cannot accept the offer.";
    expect(quoteResult("We expect revenue of $5", page).verified).toBe(false);
    expect(quoteResult("We expect revenue of $50", page).verified).toBe(true);
    expect(quoteResult("and we can", page).verified).toBe(false);
    expect(quoteResult("and we cannot", page).verified).toBe(true);
    expect(quoteResult("revenue of $5bn", "We expect revenue of $5bn.").verified).toBe(true);
    expect(quoteResult("revenue of $5", "We expect revenue of $5bn.").verified).toBe(false);
  });

  it("does not cut a number at its decimal point or thousands comma", () => {
    const page = "Revenue rose to $5.2 billion and the plan creates 10,000 jobs by 2030.";
    expect(quoteResult("Revenue rose to $5", page).verified).toBe(false);
    expect(quoteResult("Revenue rose to $5.2", page).verified).toBe(true);
    expect(quoteResult("2 billion and the plan", page).verified).toBe(false);
    expect(quoteResult("000 jobs by 2030", page).verified).toBe(false);
    expect(quoteResult("the plan creates 10", page).verified).toBe(false);
    expect(quoteResult("the plan creates 10,000 jobs", page).verified).toBe(true);
  });

  it("still ends a quote at a full stop or comma that is not inside a number", () => {
    const page = "Growth was 3 per cent in 2025. In 2026, we expect more.";
    expect(quoteResult("3 per cent in 2025", page).verified).toBe(true);
    expect(quoteResult("In 2026, we expect more", page).verified).toBe(true);
    expect(quoteResult("per cent in 2025. In 2026", page).verified).toBe(true);
  });

  it("does not cut a word at its apostrophe", () => {
    const page = "We can't promise that, but we won't rule it out. The plan's cost is unknown.";
    expect(quoteResult("We can", page).verified).toBe(false);
    expect(quoteResult("We can promise that", page).verified).toBe(false);
    expect(quoteResult("but we won", page).verified).toBe(false);
    expect(quoteResult("t rule it out", page).verified).toBe(false);
    expect(quoteResult("We can't promise that", page).verified).toBe(true);
    expect(quoteResult("but we won't rule it out", page).verified).toBe(true);
  });

  it("still strips quote marks that wrap a quote next to words", () => {
    const page = "He said 'we will deliver' and left.";
    expect(quoteResult("'we will deliver'", page).verified).toBe(true);
    expect(quoteResult("He said 'we will deliver", page).verified).toBe(true);
  });

  it("does not stop or start at a line-break hyphen, where the word runs on", () => {
    const page = "Revenue rose as the inter-\nnational expansion continued across 14 markets.";
    expect(quoteResult("rose as the inter", page).verified).toBe(false);
    expect(quoteResult("national expansion continued across", page).verified).toBe(false);
    expect(quoteResult("rose as the international expansion", page).verified).toBe(true);
    expect(quoteResult("rose as the inter-national expansion", page).verified).toBe(true);
  });

  it("finds a later occurrence on word boundaries after one inside a word", () => {
    const page = "It was impossible by 2030 then. Now it is possible by 2030 again.";
    const result = quoteResult("possible by 2030", page);
    expect(result.verified).toBe(true);
    expect(prepareQuoteCheckPage(page).text.slice(result.match_start!, result.match_end!)).toBe("possible by 2030");
    expect(result.match_start).toBe(page.indexOf("possible by 2030 again"));
  });

  it("treats the start and end of the page, punctuation and symbols as boundaries", () => {
    expect(quoteResult("we will see", "we will see").verified).toBe(true);
    expect(quoteResult("we will see", "(we will see)").verified).toBe(true);
    expect(quoteResult("growth of 5%", "We saw growth of 5%, as planned.").verified).toBe(true);
    expect(quoteResult("$5 billion in sales", "It made $5 billion in sales.").verified).toBe(true);
  });

  it("never treats characters of a script written without spaces as running a word on", () => {
    const page = "他表示，我们将在2030年前实现碳达峰。";
    expect(quoteResult("实现碳达峰", page).verified).toBe(true);
    expect(quoteResult("我们将在", page).verified).toBe(true);
  });

  it("gives up on a page built to repeat the quote inside longer words", () => {
    const page = Array.from({ length: MAX_MID_WORD_OCCURRENCES + 5 }, () => "xa b cx").join(" ") + " a b c";
    expect(quoteResult("a b c", page).verified).toBe(false);
    const fewer = Array.from({ length: 50 }, () => "xa b cx").join(" ") + " a b c";
    expect(quoteResult("a b c", fewer).verified).toBe(true);
  });
});

describe("checkQuote: bounded cost", () => {
  it("skips the diagnostic similarity when the page is too large, without changing verification", () => {
    const quote = "this sentence is not on the page at all";
    const filler = "lorem ipsum dolor sit amet ".repeat(Math.ceil(MAX_FUZZY_CELLS / quote.length / 27) + 1);
    const result = quoteResult(quote, filler);
    expect(result.verified).toBe(false);
    expect(result.fuzzy_similarity).toBeNull();
    expect(quoteResult("lorem ipsum dolor sit amet", filler).verified).toBe(true);
  });

  it("shares a budget across calls and stops scoring once it is used up", () => {
    const page = "The quick brown fox jumps over the lazy dog near the river bank.";
    const quote = "The quick brown cat jumps";
    const cells = quote.length * page.length;
    const budget = { fuzzy_cells: cells + 10 };
    const first = checkQuote(quote, page, { budget });
    expect(first.verified).toBe(false);
    expect(first.fuzzy_similarity).toBeGreaterThan(0.8);
    expect(budget.fuzzy_cells).toBe(10);
    const second = checkQuote(quote, page, { budget });
    expect(second.verified).toBe(false);
    expect(second.fuzzy_similarity).toBeNull();
    expect(budget.fuzzy_cells).toBe(10);
    // A verified quote needs no similarity search and spends nothing.
    const third = checkQuote("The quick brown fox", page, { budget });
    expect(third.verified).toBe(true);
    expect(third.fuzzy_similarity).toBe(1);
    expect(budget.fuzzy_cells).toBe(10);
  });
});

describe("checkQuote: bounded search across line-break hyphens", () => {
  const page = prepareQuoteCheckPage("We said the inter-\nnational expansion continued across 14 markets.");
  const quote = "the international expansion continued";

  it("spends a shared step budget only on the search across line-break hyphens", () => {
    const budget = { fuzzy_cells: 0, hyphen_steps: 1_000 };
    expect(checkQuote(quote, page, { budget }).verified).toBe(true);
    expect(budget.hyphen_steps).toBeLessThan(1_000);
    expect(budget.hyphen_steps).toBeGreaterThan(900);
    const before = budget.hyphen_steps;
    expect(checkQuote("expansion continued across 14 markets", page, { budget }).verified).toBe(true);
    expect(budget.hyphen_steps).toBe(before);
  });

  it("leaves a quote unverified when the budget runs out, and still finds quotes written exactly as on the page", () => {
    const budget = { fuzzy_cells: 0, hyphen_steps: 3 };
    expect(checkQuote(quote, page, { budget }).verified).toBe(false);
    expect(budget.hyphen_steps).toBe(0);
    expect(checkQuote(quote, page, { budget }).verified).toBe(false);
    expect(checkQuote("expansion continued across 14 markets", page, { budget }).verified).toBe(true);
    expect(checkQuote(quote, page).verified).toBe(true);
  });

  it("gives up on a page built to make every start a long partial match", () => {
    const hostile = prepareQuoteCheckPage("a-\n".repeat(20_000));
    const long = "aaaaaaaaaa ".repeat(90) + "b c d";
    const budget = { fuzzy_cells: 0, hyphen_steps: 100_000 };
    expect(checkQuote(long, hostile, { budget }).verified).toBe(false);
    expect(budget.hyphen_steps).toBe(0);
    expect(MAX_HYPHEN_SEARCH_STEPS).toBe(50_000_000);
  });
});

describe("checkQuote: result shape", () => {
  it("adds checked_at only when given", () => {
    expect(quoteResult("We will see", "We will see").checked_at).toBeUndefined();
    expect(checkQuote("We will see", "We will see", { checkedAt: CHECKED_AT }).checked_at).toBe(CHECKED_AT);
  });

  it("accepts a prepared page and gives the same result", () => {
    const quote = "a well-functioning labour market";
    expect(checkQuote(quote, prepareQuoteCheckPage(PDF_PAGE))).toEqual(checkQuote(quote, PDF_PAGE));
  });
});

describe("extractClaimContext", () => {
  const page = Array.from({ length: 300 }, (_, i) => "w" + i).join(" ");

  it("cuts whole words on each side of the matched quote from the page text", () => {
    expect(extractClaimContext(page, "w150 w151 w152", { wordsBefore: 2, wordsAfter: 3 })).toBe("w148 w149 w150 w151 w152 w153 w154 w155");
  });

  it("widens a quote that starts or ends next to punctuation to whole space-separated words", () => {
    expect(extractClaimContext("one two (three four five), six seven", "three four five", { wordsBefore: 1, wordsAfter: 1 })).toBe("two (three four five), six");
  });

  it("never gives context for a quote that starts or ends inside a word", () => {
    expect(extractClaimContext(page, "150 w151 w15")).toBeNull();
  });

  it("stops at the start and end of the page", () => {
    expect(extractClaimContext(page, "w1 w2 w3", { wordsBefore: 5, wordsAfter: 0 })).toBe("w0 w1 w2 w3");
    expect(extractClaimContext(page, "w297 w298 w299", { wordsBefore: 0, wordsAfter: 5 })).toBe("w297 w298 w299");
  });

  it("defaults to CLAIM_CONTEXT_WORDS on each side", () => {
    const context = extractClaimContext(page, "w150 w151 w152")!;
    expect(context.split(" ")).toHaveLength(2 * CLAIM_CONTEXT_WORDS + 3);
    expect(context.startsWith("w" + (150 - CLAIM_CONTEXT_WORDS) + " ")).toBe(true);
  });

  it("cuts from normalised PDF text and contains the claim", () => {
    const context = extractClaimContext(PDF_PAGE, "\u201Cinflation will return sustainably to the 2% target\u201D", { wordsBefore: 3, wordsAfter: 3 });
    expect(context).toBe("Committee judges that infla-tion will return sustainably to the 2% target in the medium");
  });

  it("returns null when the quote does not verify", () => {
    expect(extractClaimContext(page, "w150 w152 w153")).toBeNull();
    expect(extractClaimContext(page, "")).toBeNull();
  });
});

describe("extractFigureMentions", () => {
  const values = (text: string) => extractFigureMentions(text).map((m) => [m.text, m.readings.map((r) => r.value)]);

  it("parses thousands commas, decimals, percentages and currency", () => {
    expect(values("1,234,567 people, 3.1% and \u00A3100 and 0.5")).toEqual([
      ["1,234,567", [1234567]],
      ["3.1%", [3.1]],
      ["\u00A3100", [100]],
      ["0.5", [0.5]],
    ]);
  });

  it("applies thousand, million, billion and trillion scales", () => {
    expect(values("US$5.2bn, 4.6 million, 3 thousand, 2 trillion, \u20AC7m, 10-million")).toEqual([
      ["$5.2bn", [5.2e9]],
      ["4.6 million", [4.6e6]],
      ["3 thousand", [3000]],
      ["2 trillion", [2e12]],
      ["\u20AC7m", [7e6]],
      ["10-million", [1e7]],
    ]);
  });

  it("reads a single-letter scale without a currency symbol both ways", () => {
    expect(values("a 5m run")).toEqual([["5m", [5e6, 5]]]);
    expect(values("5mm and 5min")).toEqual([
      ["5", [5]],
      ["5", [5]],
    ]);
  });

  it("carries a range's scale back to its first number", () => {
    expect(values("10-20 million")).toEqual([
      ["10", [10, 1e7]],
      ["20 million", [2e7]],
    ]);
    expect(values("$5-6bn")).toEqual([
      ["$5", [5, 5e9]],
      ["6bn", [6e9]],
    ]);
    expect(values("between 10 and 20 billion")[0]).toEqual(["10", [10, 1e10]]);
  });

  it("completes two-digit years in year ranges and fiscal years", () => {
    expect(values("2027-28 and 2019/20 and 1999-00")).toEqual([
      ["2027", [2027]],
      ["28", [28, 2028]],
      ["2019", [2019]],
      ["20", [20, 2020]],
      ["1999", [1999]],
      ["00", [0, 2000]],
    ]);
  });

  it("skips identifiers with letters before the digits, but keeps hyphenated years", () => {
    expect(values("Q3 FY25 G7 A320 v1.2.3 mid-2024")).toEqual([["2024", [2024]]]);
  });

  it("splits runs that are not a single number", () => {
    expect(values("version 3.5.1")).toEqual([
      ["3", [3]],
      ["5", [5]],
      ["1", [1]],
    ]);
  });
});

describe("checkFigures: passes", () => {
  it("passes a note with no figures", () => {
    const result = checkFigures("Confirms the launch happened after the deadline.", "New Glenn lifted off on November 13, 2025.");
    expect(result).toEqual({ passed: true, checker_version: QUOTE_CHECKER_VERSION, unquoted_figures: [], note_hidden: false });
  });

  it("passes figures restated with different separators, scales, currency and percent wording", () => {
    const quote = "Revenue rose 12 per cent to $5,200,000,000 in fiscal 2024, with 48.7 percent from services.";
    expect(checkFigures("Revenue grew 12% to $5.2 billion in 2024; services were 48.7%.", quote).passed).toBe(true);
    expect(checkFigures("Revenue reached $5.2bn.", quote).passed).toBe(true);
    expect(checkFigures("Revenue reached 5,200 million dollars.", quote).passed).toBe(true);
  });

  it("passes a note that rounds a more precise quote figure to two or more significant digits", () => {
    const quote = "Tesla delivered 1,808,581 vehicles in 2023, and 48.7% of buyers chose the Model Y.";
    expect(checkFigures("Tesla delivered about 1.81 million vehicles in 2023.", quote).passed).toBe(true);
    expect(checkFigures("About 49% chose the Model Y.", quote).passed).toBe(true);
    expect(checkFigures("Revenue was $5.2bn.", "Revenue was $5.23 billion.").passed).toBe(true);
  });

  it("passes figures in quote ranges, year ranges and dates", () => {
    expect(checkFigures("The forecast is 10 million to 20 million users.", "We expect 10-20 million users").passed).toBe(true);
    expect(checkFigures("Borrowing falls to 3.1% by 2028.", "borrowing fall to 3.1% of GDP by 2027\u201328").passed).toBe(true);
    expect(checkFigures("Launched on 13 November 2025.", "lifted off on November 13, 2025").passed).toBe(true);
    expect(checkFigures("Delivery is due by mid-2026.", "deliveries begin in mid-2026").passed).toBe(true);
  });

  it("passes figures the quote writes in words", () => {
    expect(checkFigures("The plant will employ 3 million people over 25 years.", "employ three million people over twenty-five years").passed).toBe(
      true,
    );
  });

  it("passes a note that uses the bare number of a scaled quote figure", () => {
    expect(checkFigures("The fund holds 5 of the assets.", "The fund holds $5bn of assets.").passed).toBe(true);
  });

  it("ignores identifiers such as quarters, fiscal-year codes and model names", () => {
    expect(checkFigures("Q3 results for the A320 were in line with FY25 guidance.", "Results were in line with guidance.").passed).toBe(true);
  });
});

describe("checkFigures: failures hide the note", () => {
  it("fails a note stating a figure from outside the quote (Etak's most common case)", () => {
    const result = checkFigures(
      "Confirms the launch occurred on November 13, 2025, after the November 7 deadline.",
      "Blue Origin's New Glenn rocket lifted off carrying NASA's twin ESCAPADE spacecraft on November 13, 2025.",
    );
    expect(result).toEqual({ passed: false, checker_version: QUOTE_CHECKER_VERSION, unquoted_figures: ["7"], note_hidden: true });
  });

  it("lists every unquoted figure once, as written in the note", () => {
    const result = checkFigures("Revenue rose 12% to $3.4bn in 2024, up from $3.4bn.", "Revenue rose 12 percent.");
    expect(result.passed).toBe(false);
    expect(result.note_hidden).toBe(true);
    expect(result.unquoted_figures).toEqual(["$3.4bn", "2024"]);
  });

  it("fails a changed figure", () => {
    expect(checkFigures("Revenue was $6bn.", "Revenue was $5bn.").unquoted_figures).toEqual(["$6bn"]);
    expect(checkFigures("Inflation was 3.2%.", "Inflation was 3.1%.").unquoted_figures).toEqual(["3.2%"]);
  });

  it("fails an invented scale", () => {
    expect(checkFigures("The company opened 5 million stores.", "The company opened 5 stores.").unquoted_figures).toEqual(["5 million"]);
    expect(checkFigures("Costs were $5bn.", "Costs were $5 million.").unquoted_figures).toEqual(["$5bn"]);
  });

  it("fails an invented year", () => {
    expect(checkFigures("The plant opened in 2024, on schedule.", "The plant opened on schedule.").unquoted_figures).toEqual(["2024"]);
    expect(checkFigures("Due by mid-2025.", "deliveries begin in mid-2026").unquoted_figures).toEqual(["2025"]);
  });

  it("fails a percentage stated for a fraction in words", () => {
    expect(checkFigures("About 50% of staff left.", "About half of staff left.").unquoted_figures).toEqual(["50%"]);
  });

  it("does not let one-digit figures pass by rounding", () => {
    const quote = "Tesla delivered 1,808,581 vehicles in 2023.";
    expect(checkFigures("Short of the 2 million target.", quote).unquoted_figures).toEqual(["2 million"]);
    expect(checkFigures("About 5 million were sold.", "About 4.6 million were sold.").unquoted_figures).toEqual(["5 million"]);
  });

  it("does not let a less precise quote figure cover a more precise note figure", () => {
    expect(checkFigures("Revenue was $5.23bn.", "Revenue was $5.2bn.").unquoted_figures).toEqual(["$5.23bn"]);
    expect(checkFigures("Inflation was 50%.", "Inflation was 48.7%.").unquoted_figures).toEqual(["50%"]);
  });

  it("does not treat a range end as covering a different number", () => {
    expect(checkFigures("The forecast is 15 million users.", "We expect 10-20 million users").unquoted_figures).toEqual(["15 million"]);
  });
});

describe("results validate against the canonical schemas", () => {
  it("fits an EvidenceItem with quote_check and figure_check", () => {
    const page =
      "Blue Origin\u2019s New Glenn rocket lifted off carrying NASA\u2019s twin ESCAPADE spacecraft on November 13, 2025, from Cape Canaveral.";
    const quote = "\u201CBlue Origin's New Glenn rocket lifted off carrying NASA's twin ESCAPADE spacecraft on November 13, 2025\u201D";
    const note = "Confirms the launch occurred on November 13, 2025, after the November 7 deadline.";
    const quoteCheck = checkQuote(quote, page, { checkedAt: CHECKED_AT });
    const figureCheck = checkFigures(note, quote, { checkedAt: CHECKED_AT });
    expect(quoteCheck.verified).toBe(true);
    expect(figureCheck.note_hidden).toBe(true);
    const item: EvidenceItem = {
      id: "e_001",
      url: "https://science.nasa.gov/blogs/escapade/2025/11/13/liftoff/",
      publisher: "NASA",
      published_at: { date: "2025-11-13", precision: "day" },
      quote,
      note,
      independence: "independent",
      quote_check: quoteCheck,
      figure_check: figureCheck,
    };
    expect(validateEvidenceItem(item).valid).toBe(true);
    expect(validateEvidenceItem({ ...item, quote_check: checkQuote("launched in December", page) }).valid).toBe(true);
    expect(validateEvidenceItem({ ...item, quote_check: checkQuote("", page) }).valid).toBe(true);
  });

  it("fits a Claim with code-cut context and quote_check", () => {
    const quote = "we are going to launch our New Glenn vehicle";
    const page =
      "Speaking about launch timelines, he said: \u201CAt the end of this month, or maybe the first week in November, we are going to launch our New Glenn vehicle.\u201D It will carry NASA\u2019s ESCAPADE.";
    const claim: Claim = {
      id: "c_6e47cbb12f22",
      person_id: "s_929d91d332a2",
      document_id: "d_0192837465ab",
      quote,
      context: extractClaimContext(page, quote)!,
      quote_check: checkQuote(quote, page, { checkedAt: CHECKED_AT }),
      said_on: { date: "2025-10-06", precision: "day" },
      claim_type: "promise",
      proposition: "Blue Origin will launch New Glenn by the first week of November 2025.",
      due_date: { date: "2025-11-07", precision: "day" },
      stated_probability: null,
      hedging: "maybe",
      topic: "spaceflight",
      intake_kind: "document_extraction",
    };
    expect(claim.context).toBe(prepareQuoteCheckPage(page).text);
    expect(validateClaim(claim).valid).toBe(true);
  });
});
