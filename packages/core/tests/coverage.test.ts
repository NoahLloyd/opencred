import { describe, expect, it } from "bun:test";
import {
  coverageReport,
  FORWARD_LOOKING_TARGET,
  spreadOrderGaps,
  suggestSources,
  validateClaim,
  validateDocument,
  type Claim,
  type ClaimType,
  type DateWithPrecision,
  type Document,
  type IntakeKind,
} from "../src/index.js";

let nextId = 0;

function year(y: number): DateWithPrecision {
  return { date: String(y), precision: "year" };
}

function makeDocument(published_at: DateWithPrecision | null, forward_looking?: boolean): Document {
  nextId += 1;
  const document: Document = {
    id: `d_${nextId}`,
    url: `https://example.com/doc/${nextId}`,
    title: `Document ${nextId}`,
    published_at,
    text_sha256: "a".repeat(64),
    archive_url: null,
    added_by: "contributor_1",
  };
  if (forward_looking !== undefined) document.forward_looking = forward_looking;
  return document;
}

function docsInYears(years: number[], forward_looking = false): Document[] {
  return years.map((y) => makeDocument(year(y), forward_looking));
}

function makeClaim(claim_type: ClaimType, intake_kind: IntakeKind): Claim {
  nextId += 1;
  return {
    id: `c_${nextId}`,
    person_id: "s_person",
    document_id: "d_1",
    quote: "We will ship it next year.",
    context: "We will ship it next year.",
    quote_check: { verified: true, checker_version: "qc-1", fuzzy_similarity: 1 },
    said_on: year(2024),
    claim_type,
    proposition: "The company will ship the product in 2025.",
    due_date: null,
    stated_probability: null,
    hedging: null,
    topic: "products",
    intake_kind,
  };
}

describe("fixtures", () => {
  it("are valid records", () => {
    expect(validateDocument(makeDocument(year(2024), true)).valid).toBe(true);
    expect(validateDocument(makeDocument(null)).valid).toBe(true);
    expect(validateClaim(makeClaim("promise", "single_submission")).valid).toBe(true);
  });
});

describe("coverageReport", () => {
  it("reports empty input", () => {
    expect(coverageReport([], [])).toEqual({
      years: {
        years: [],
        first_year: null,
        last_year: null,
        missing_years: [],
        documents_per_year: [],
        undated_documents: 0,
      },
      forward_looking: {
        documents: 0,
        forward_looking: 0,
        share: null,
        target_share: 1 / 3,
        meets_target: true,
        forward_looking_needed: 0,
      },
      claims: {
        by_type: { factual: 0, promise: 0, prediction: 0, guidance: 0, not_checkable: 0 },
        scored: 0,
        not_checkable: 0,
        total: 0,
      },
      intake: { single_submission: 0, document_extraction: 0 },
    });
  });

  it("reports a single document", () => {
    const report = coverageReport([makeDocument({ date: "2023-05-17", precision: "day" })], []);
    expect(report.years).toEqual({
      years: [2023],
      first_year: 2023,
      last_year: 2023,
      missing_years: [],
      documents_per_year: [{ year: 2023, documents: 1 }],
      undated_documents: 0,
    });
    expect(report.forward_looking).toMatchObject({
      documents: 1,
      forward_looking: 0,
      share: 0,
      meets_target: false,
      forward_looking_needed: 1,
    });
  });

  it("reports contiguous years with counts per year", () => {
    const report = coverageReport(docsInYears([2022, 2020, 2021, 2022, 2020, 2022]), []);
    expect(report.years.years).toEqual([2020, 2021, 2022]);
    expect(report.years.missing_years).toEqual([]);
    expect(report.years.documents_per_year).toEqual([
      { year: 2020, documents: 2 },
      { year: 2021, documents: 1 },
      { year: 2022, documents: 3 },
    ]);
  });

  it("reports sparse years, missing years inside the span, and undated documents", () => {
    const documents = [...docsInYears([2010, 2013, 2014, 2020]), makeDocument(null)];
    const report = coverageReport(documents, []);
    expect(report.years.years).toEqual([2010, 2013, 2014, 2020]);
    expect(report.years.first_year).toBe(2010);
    expect(report.years.last_year).toBe(2020);
    expect(report.years.missing_years).toEqual([2011, 2012, 2015, 2016, 2017, 2018, 2019]);
    expect(report.years.undated_documents).toBe(1);
    expect(report.forward_looking.documents).toBe(5);
  });

  it("takes the year from every date precision as written", () => {
    const report = coverageReport(
      [
        makeDocument({ date: "2019", precision: "year" }),
        makeDocument({ date: "2020-02", precision: "month" }),
        makeDocument({ date: "2021-12-31", precision: "day" }),
        makeDocument({ date: "2022-12-31T23:30:00-08:00", precision: "exact" }),
      ],
      [],
    );
    expect(report.years.years).toEqual([2019, 2020, 2021, 2022]);
  });

  it("flags a forward-looking share below one third and counts documents to close it", () => {
    const below = coverageReport([...docsInYears([2020, 2021, 2022]), ...docsInYears([2023], true)], []);
    expect(below.forward_looking).toMatchObject({
      documents: 4,
      forward_looking: 1,
      share: 0.25,
      meets_target: false,
      forward_looking_needed: 1,
    });

    const none = coverageReport(docsInYears([2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024]), []);
    expect(none.forward_looking.forward_looking_needed).toBe(5);
  });

  it("accepts a forward-looking share at exactly one third", () => {
    const at = coverageReport([...docsInYears([2020, 2021]), ...docsInYears([2022], true)], []);
    expect(at.forward_looking).toMatchObject({
      share: 1 / 3,
      meets_target: true,
      forward_looking_needed: 0,
    });
  });

  it("accepts a forward-looking share above one third", () => {
    const above = coverageReport([...docsInYears([2020]), ...docsInYears([2021, 2022], true)], []);
    expect(above.forward_looking).toMatchObject({
      share: 2 / 3,
      meets_target: true,
      forward_looking_needed: 0,
    });
  });

  it("treats documents without forward_looking as not forward-looking", () => {
    const report = coverageReport([makeDocument(year(2020)), makeDocument(year(2021), true)], []);
    expect(report.forward_looking.forward_looking).toBe(1);
    expect(report.forward_looking.share).toBe(0.5);
  });

  it("counts claims per type and intake kind", () => {
    const claims = [
      makeClaim("factual", "document_extraction"),
      makeClaim("factual", "document_extraction"),
      makeClaim("promise", "single_submission"),
      makeClaim("prediction", "document_extraction"),
      makeClaim("prediction", "single_submission"),
      makeClaim("prediction", "document_extraction"),
      makeClaim("guidance", "document_extraction"),
      makeClaim("not_checkable", "document_extraction"),
      makeClaim("not_checkable", "single_submission"),
    ];
    const report = coverageReport([], claims);
    expect(report.claims).toEqual({
      by_type: { factual: 2, promise: 1, prediction: 3, guidance: 1, not_checkable: 2 },
      scored: 7,
      not_checkable: 2,
      total: 9,
    });
    expect(report.intake).toEqual({ single_submission: 3, document_extraction: 6 });
  });

  it("uses the target constant", () => {
    expect(FORWARD_LOOKING_TARGET).toEqual({ numerator: 1, denominator: 3 });
  });
});

describe("spreadOrderGaps", () => {
  it("orders an uncovered range newest, oldest, then midpoints of the largest gap, newer on ties", () => {
    expect(spreadOrderGaps([], 2015, 2026)).toEqual([
      2026, 2015, 2021, 2018, 2024, 2023, 2020, 2017, 2025, 2022, 2019, 2016,
    ]);
  });

  it("skips covered years and uses them as anchors", () => {
    expect(spreadOrderGaps([2010, 2013, 2014, 2020], 2010, 2024)).toEqual([
      2024, 2017, 2022, 2019, 2016, 2012, 2023, 2021, 2018, 2015, 2011,
    ]);
  });

  it("picks the oldest year second when it is missing", () => {
    expect(spreadOrderGaps([2020], 2016, 2022).slice(0, 3)).toEqual([2022, 2016, 2018]);
  });

  it("breaks an even midpoint toward the newer year", () => {
    expect(spreadOrderGaps([], 2020, 2023)).toEqual([2023, 2020, 2022, 2021]);
  });

  it("returns nothing for a fully covered range and ignores years outside it", () => {
    expect(spreadOrderGaps([2018, 2019, 2020, 2030], 2018, 2020)).toEqual([]);
    expect(spreadOrderGaps([2001], 2020, 2020)).toEqual([2020]);
  });

  it("rejects an inverted or non-integer range", () => {
    expect(() => spreadOrderGaps([], 2025, 2020)).toThrow(RangeError);
    expect(() => spreadOrderGaps([], 2020.5, 2022)).toThrow(RangeError);
  });
});

describe("suggestSources", () => {
  it("suggests the reference year, then a forward-looking source, for empty input", () => {
    expect(suggestSources([], { reference_year: 2026 })).toEqual([
      { rank: 1, year: 2026, forward_looking: false },
      { rank: 2, year: null, forward_looking: true },
    ]);
  });

  it("spreads over an explicit range and mixes in forward-looking sources", () => {
    expect(suggestSources([], { reference_year: 2026, start_year: 2024 })).toEqual([
      { rank: 1, year: 2026, forward_looking: false },
      { rank: 2, year: 2024, forward_looking: true },
      { rank: 3, year: 2025, forward_looking: false },
    ]);
  });

  it("starts the range at the earliest dated document when no start year is given", () => {
    const suggestions = suggestSources([makeDocument(null), ...docsInYears([2010, 2013, 2014, 2020])], {
      reference_year: 2024,
    });
    expect(suggestions.map((suggestion) => suggestion.year)).toEqual([
      2024, 2017, 2022, 2019, 2016, 2012, 2023, 2021, 2018, 2015, 2011, null,
    ]);
    expect(suggestions.map((suggestion) => suggestion.forward_looking)).toEqual([
      true, true, true, false, false, true, false, false, true, false, false, true,
    ]);
  });

  it("adds forward-looking sources without a year when every year is covered but the share is short", () => {
    expect(suggestSources(docsInYears([2020, 2021, 2022]), { reference_year: 2022 })).toEqual([
      { rank: 1, year: null, forward_looking: true },
      { rank: 2, year: null, forward_looking: true },
    ]);
  });

  it("suggests nothing when every year is covered and the share meets the target", () => {
    const documents = [...docsInYears([2020, 2021]), ...docsInYears([2022], true)];
    expect(suggestSources(documents, { reference_year: 2022 })).toEqual([]);
  });

  it("leaves the forward-looking share at or above the target after the suggestions", () => {
    const documents = docsInYears([2005, 2012, 2018]);
    const suggestions = suggestSources(documents, { reference_year: 2026 });
    const forward = suggestions.filter((suggestion) => suggestion.forward_looking).length;
    expect(forward * 3).toBeGreaterThanOrEqual(documents.length + suggestions.length);
  });

  it("is deterministic and independent of document order", () => {
    const documents = [...docsInYears([2011, 2016, 2019]), ...docsInYears([2023], true), makeDocument(null)];
    const claims = [makeClaim("promise", "single_submission"), makeClaim("factual", "document_extraction")];
    const range = { reference_year: 2026, start_year: 2008 };
    const first = { report: coverageReport(documents, claims), suggestions: suggestSources(documents, range) };
    const reversed = {
      report: coverageReport([...documents].reverse(), [...claims].reverse()),
      suggestions: suggestSources([...documents].reverse(), range),
    };
    expect(reversed).toEqual(first);
    expect({ report: coverageReport(documents, claims), suggestions: suggestSources(documents, range) }).toEqual(first);
  });

  it("rejects a start year after the reference year", () => {
    expect(() => suggestSources([], { reference_year: 2020, start_year: 2021 })).toThrow(RangeError);
  });
});
