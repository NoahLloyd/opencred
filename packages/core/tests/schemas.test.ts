import { describe, expect, it } from "bun:test";
import {
  assertValidRecord,
  CLAIM_TYPES,
  CONTRIBUTION_KINDS,
  countWords,
  EVIDENCE_BASES,
  GRADED_VERDICTS,
  isGradedVerdict,
  isScoredClaimType,
  MAX_EVIDENCE_QUOTE_WORDS,
  SchemaValidationError,
  SCORED_CLAIM_TYPES,
  STATED_PROBABILITY_KINDS,
  validateClaim,
  validateContribution,
  validateCriteria,
  validateDocument,
  validateEvidenceItem,
  validatePerson,
  validateRecord,
  validateVerdict,
  validateVerdictChange,
  VERDICT_CHANGE_REASONS,
  VERDICT_GRADES,
  type Claim,
  type Contribution,
  type Criteria,
  type Document,
  type EvidenceItem,
  type Person,
  type Verdict,
  type VerdictChange,
} from "../src/index.js";

const SAMPLE_SHA256 = "a".repeat(64);
const SAMPLE_TS = "2026-12-03T02:22:14Z";
const SAMPLE_METHOD_VERSION = "mv_0123456789abcdef";

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `word${i + 1}`).join(" ");
}

function makePerson(overrides: Record<string, unknown> = {}): Person {
  return {
    id: "s_929d91d332a2",
    slug: "jeff-bezos",
    name: "Jeff Bezos",
    kind: "person",
    public_links: {
      x_handle: "JeffBezos",
      linkedin_slug: null,
      website: "https://www.blueorigin.com",
      wikipedia_url: "https://en.wikipedia.org/wiki/Jeff_Bezos",
      urls: ["https://www.aboutamazon.com"],
    },
    role: "Executive Chair, Amazon",
    group: "tech",
    description: "Founder and executive chair of Amazon; founder of Blue Origin.",
    avatar: "/avatars/jeff-bezos.jpg",
    origin: {
      source: "etak",
      source_id: "rep_20261104T230120Z_jeff-bezos",
      source_url: "https://etaklabs.com/v1/reports/rep_20261104T230120Z_jeff-bezos/html",
      imported_at: SAMPLE_TS,
    },
    ...overrides,
  } as Person;
}

function makeDocument(overrides: Record<string, unknown> = {}): Document {
  return {
    id: "d_0192837465ab",
    url: "https://singjupost.com/transcript-italian-tech-week-2025/",
    title: "Transcript: Jeff Bezos at Italian Tech Week 2025",
    published_at: { date: "2025-10-06", precision: "day" },
    text_sha256: SAMPLE_SHA256,
    archive_url: "https://web.archive.org/web/20251007000000/https://singjupost.com/transcript-italian-tech-week-2025/",
    added_by: "contributor-1",
    person_ids: ["s_929d91d332a2"],
    publisher: "Singju Post",
    source_kind: "interview",
    forward_looking: true,
    archived_at: SAMPLE_TS,
    extraction_complete: true,
    ...overrides,
  } as Document;
}

function makeClaim(overrides: Record<string, unknown> = {}): Claim {
  return {
    id: "c_6e47cbb12f22",
    person_id: "s_929d91d332a2",
    document_id: "d_0192837465ab",
    quote: "At the end of this month, or maybe the first week in November, we are going to launch our New Glenn vehicle.",
    context: "...speaking about space launch timelines. At the end of this month, or maybe the first week in November, we are going to launch our New Glenn vehicle. It will carry NASA's Escapade...",
    quote_check: {
      verified: true,
      checker_version: "qc-1.0.0",
      fuzzy_similarity: 1,
      match_start: 42,
      match_end: 150,
      checked_at: SAMPLE_TS,
    },
    said_on: { date: "2025-10-06", precision: "day" },
    claim_type: "promise",
    proposition: "Blue Origin will launch New Glenn at the end of October or in the first week of November 2025.",
    due_date: { date: "2025-11-07", precision: "day" },
    stated_probability: null,
    hedging: "maybe",
    topic: "spaceflight",
    intake_kind: "document_extraction",
    ...overrides,
  } as Claim;
}

function makeCriteria(overrides: Record<string, unknown> = {}): Criteria {
  return {
    id: "cr_001",
    claim_id: "c_6e47cbb12f22",
    grade_standards: {
      true: "New Glenn launches on or before 2025-11-07 carrying ESCAPADE.",
      mostly_true: "Launches within the window with a minor recoverable deviation.",
      mixed: "Partial launch milestone achieved in window without full mission start.",
      mostly_false: "Launches after 2025-11-07, however soon after.",
      false: "No launch by deadline and dated reports show cancellation or extended delay.",
      unresolvable: "No independent or official launch record exists.",
      not_yet_due: "Evaluated before 2025-11-07 with no cancellation reported.",
    },
    judge_at: "2025-11-08",
    evidence_needed: [
      "Official NASA mission launch confirmation or press release",
      "Independent aerospace reporting with launch date",
    ],
    submitted_at: "2025-10-10T12:00:00Z",
    reviews: [
      {
        id: "rev_001",
        reviewer: "reviewer-2",
        decision: "accept",
        notes: "Deadline and late-delivery rule match the claim qualifiers.",
        submitted_at: "2025-10-11T09:30:00Z",
        contribution_id: "ct_review_001",
      },
    ],
    supersedes_criteria_id: null,
    method_version: SAMPLE_METHOD_VERSION,
    ...overrides,
  } as Criteria;
}

function makeEvidenceItem(overrides: Record<string, unknown> = {}): EvidenceItem {
  return {
    id: "e_001",
    claim_id: "c_6e47cbb12f22",
    url: "https://science.nasa.gov/blogs/escapade/2025/11/13/liftoff/",
    title: "Liftoff! NASA's ESCAPADE Begins Journey to Mars",
    publisher: "NASA",
    published_at: { date: "2025-11-13", precision: "day" },
    quote: "Blue Origin's New Glenn rocket lifted off carrying NASA's twin ESCAPADE spacecraft on November 13, 2025.",
    note: "Confirms the launch occurred on November 13, 2025, after the November 7 deadline.",
    independence: "independent",
    quote_check: {
      verified: true,
      checker_version: "qc-1.0.0",
      fuzzy_similarity: 1,
      checked_at: SAMPLE_TS,
    },
    figure_check: {
      passed: true,
      checker_version: "fc-1.0.0",
      unquoted_figures: [],
      note_hidden: false,
      checked_at: SAMPLE_TS,
    },
    archive_url: "https://web.archive.org/web/20251114/https://science.nasa.gov/blogs/escapade/2025/11/13/liftoff/",
    text_sha256: SAMPLE_SHA256,
    submitted_at: "2025-11-15T10:00:00Z",
    ...overrides,
  } as EvidenceItem;
}

function makeVerdict(overrides: Record<string, unknown> = {}): Verdict {
  return {
    id: "v_001",
    claim_id: "c_6e47cbb12f22",
    criteria_id: "cr_001",
    grade: "mostly_false",
    on_time: false,
    rationale: "NASA reported the New Glenn ESCAPADE launch occurred on 2025-11-13 (e_001), six days after the 2025-11-07 deadline.",
    evidence_used: ["e_001"],
    evidence_basis: "independent",
    method_version: SAMPLE_METHOD_VERSION,
    judged_at: SAMPLE_TS,
    ...overrides,
  } as Verdict;
}

function makeVerdictChange(overrides: Record<string, unknown> = {}): VerdictChange {
  return {
    id: "vc_001",
    claim_id: "c_6e47cbb12f22",
    old_verdict: "not_yet_due",
    new_verdict: "mostly_false",
    reason: "new_evidence",
    evidence_added: ["e_001"],
    changed_at: SAMPLE_TS,
    old_verdict_id: "v_000",
    new_verdict_id: "v_001",
    note: "Launch took place after the stated window.",
    method_version: SAMPLE_METHOD_VERSION,
    ...overrides,
  } as VerdictChange;
}

const CONTRIBUTION_BASE = {
  id: "ct_001",
  contributor: "octocat",
  model: "claude-opus-4-6",
  harness: { name: "claude-code", version: "2.1.0" },
  method_version: SAMPLE_METHOD_VERSION,
  submitted_at: SAMPLE_TS,
  check_results: {
    status: "passed" as const,
    checked_at: SAMPLE_TS,
    schema_valid: true,
  },
};

describe("domain enum boundaries and helpers", () => {
  it("excludes not_checkable from scored claim types", () => {
    expect(SCORED_CLAIM_TYPES).toEqual(["factual", "promise", "prediction", "guidance"]);
    expect(CLAIM_TYPES).toEqual(["factual", "promise", "prediction", "guidance", "not_checkable"]);
    for (const t of SCORED_CLAIM_TYPES) {
      expect(isScoredClaimType(t)).toBe(true);
    }
    expect(isScoredClaimType("not_checkable")).toBe(false);
    expect(isScoredClaimType("opinion")).toBe(false);
  });

  it("separates unresolvable and not_yet_due from the five graded verdicts", () => {
    expect(GRADED_VERDICTS).toEqual(["true", "mostly_true", "mixed", "mostly_false", "false"]);
    expect(VERDICT_GRADES).toEqual([
      "true",
      "mostly_true",
      "mixed",
      "mostly_false",
      "false",
      "unresolvable",
      "not_yet_due",
    ]);
    for (const g of GRADED_VERDICTS) {
      expect(isGradedVerdict(g)).toBe(true);
    }
    expect(isGradedVerdict("unresolvable")).toBe(false);
    expect(isGradedVerdict("not_yet_due")).toBe(false);
    expect(isGradedVerdict("unsettled")).toBe(false);
  });

  it("exports canonical enum arrays and accurate word counting", () => {
    expect(STATED_PROBABILITY_KINDS).toEqual(["exact", "at_least", "at_most"]);
    expect(EVIDENCE_BASES).toEqual(["independent", "official_record", "self_statement", "none"]);
    expect(CONTRIBUTION_KINDS).toEqual([
      "source",
      "extraction",
      "criteria",
      "criteria_review",
      "research",
      "verdict",
    ]);
    expect(VERDICT_CHANGE_REASONS).toEqual(["new_evidence", "method_change", "record_fix"]);
    expect(MAX_EVIDENCE_QUOTE_WORDS).toBe(60);
    expect(countWords("")).toBe(0);
    expect(countWords("   \n\t  ")).toBe(0);
    expect(countWords("hello")).toBe(1);
    expect(countWords(words(60))).toBe(60);
    expect(countWords(words(61))).toBe(61);
  });
});

describe("Person schema", () => {
  it("accepts valid person and organisation records aligned with Noah's Subject fields", () => {
    expect(validatePerson(makePerson()).valid).toBe(true);
    expect(
      validatePerson(
        makePerson({
          id: "s_4a5a40990932",
          slug: "givewell",
          name: "GiveWell",
          kind: "organisation",
          group: "orgs",
          public_links: {
            x_handle: "GiveWell",
            linkedin_slug: "company/givewell",
            bluesky_handle: "givewell.org",
          },
        })
      ).valid
    ).toBe(true);
    expect(
      validatePerson(
        makePerson({
          public_links: { x_handle: "GaryMarcus", linkedin_slug: null, bluesky_handle: null },
        })
      ).valid
    ).toBe(true);
  });

  it("rejects invalid kind, bad slug, non-http URL, empty bluesky_handle, and extra properties", () => {
    expect(validatePerson(makePerson({ kind: "organization" })).valid).toBe(false);
    expect(validatePerson(makePerson({ slug: "Jeff_Bezos" })).valid).toBe(false);
    expect(
      validatePerson(makePerson({ public_links: { website: "javascript:alert(1)" } })).valid
    ).toBe(false);
    expect(
      validatePerson(makePerson({ public_links: { bluesky_handle: "" } })).valid
    ).toBe(false);
    expect(validatePerson(makePerson({ extra_field: true })).valid).toBe(false);
  });
});

describe("Document schema", () => {
  it("accepts all four date precision formats and nullable published_at / archive_url", () => {
    const validDates = [
      { date: "2025", precision: "year" },
      { date: "2025-10", precision: "month" },
      { date: "2025-10-06", precision: "day" },
      { date: "2025-10-06T14:30:00Z", precision: "exact" },
      null,
    ];
    for (const published_at of validDates) {
      expect(validateDocument(makeDocument({ published_at, archive_url: null })).valid).toBe(true);
    }
  });

  it("rejects mismatched date precision, invalid calendar dates, bad sha256, and non-http URLs", () => {
    const badDates = [
      { date: "2025-10-06", precision: "year" },
      { date: "2025-13", precision: "month" },
      { date: "2025-02-30", precision: "day" },
      { date: "2025-10-06", precision: "exact" },
      { date: "2025", precision: "decade" },
    ];
    for (const published_at of badDates) {
      expect(validateDocument(makeDocument({ published_at })).valid).toBe(false);
    }
    expect(validateDocument(makeDocument({ text_sha256: "ABC".repeat(21) + "A" })).valid).toBe(false);
    expect(validateDocument(makeDocument({ text_sha256: "deadbeef" })).valid).toBe(false);
    expect(validateDocument(makeDocument({ url: "file:///etc/passwd" })).valid).toBe(false);
    expect(validateDocument(makeDocument({ unknown_prop: 1 })).valid).toBe(false);
  });

  it("allows a null text hash and archive url only on a document explicitly pending archiving", () => {
    const pending = { archive_status: "pending", text_sha256: null, archive_url: null, archived_at: null };
    expect(validateDocument(makeDocument(pending)).valid).toBe(true);
    expect(validateDocument(makeDocument({ ...pending, archived_at: undefined })).valid).toBe(true);
    expect(validateDocument(makeDocument({ archive_status: "archived" })).valid).toBe(true);

    expect(validateDocument(makeDocument({ text_sha256: null })).valid).toBe(false);
    expect(validateDocument(makeDocument({ archive_status: "archived", text_sha256: null })).valid).toBe(false);
    expect(validateDocument(makeDocument({ ...pending, text_sha256: SAMPLE_SHA256 })).valid).toBe(false);
    expect(validateDocument(makeDocument({ ...pending, archive_url: "https://web.archive.org/web/2025/https://example.com/" })).valid).toBe(false);
    expect(validateDocument(makeDocument({ ...pending, archived_at: SAMPLE_TS })).valid).toBe(false);
    expect(validateDocument(makeDocument({ archive_status: "unknown" })).valid).toBe(false);
    const { text_sha256: _omitted, ...withoutHash } = makeDocument(pending);
    expect(validateDocument(withoutHash).valid).toBe(false);
  });

  it("records an optional snapshot outcome on archived documents only", () => {
    for (const snapshot_status of ["saved", "skipped", "failed"]) {
      expect(validateDocument(makeDocument({ snapshot_status })).valid).toBe(true);
    }
    expect(validateDocument(makeDocument({ snapshot_status: "skipped", archive_url: null })).valid).toBe(true);
    expect(validateDocument(makeDocument({ snapshot_status: "pending" })).valid).toBe(false);
    expect(validateDocument(makeDocument({ snapshot_status: null })).valid).toBe(false);
    const pending = { archive_status: "pending", text_sha256: null, archive_url: null, archived_at: null };
    expect(validateDocument(makeDocument({ ...pending, snapshot_status: "skipped" })).valid).toBe(false);
  });
});

describe("Claim schema", () => {
  it("accepts all claim types, probability kinds, intake kinds, and Etak origin markers", () => {
    for (const claim_type of CLAIM_TYPES) {
      expect(validateClaim(makeClaim({ claim_type })).valid).toBe(true);
    }
    for (const kind of STATED_PROBABILITY_KINDS) {
      expect(
        validateClaim(
          makeClaim({
            claim_type: "prediction",
            stated_probability: { value: 0.8, kind, raw_text: "80%" },
            due_date: { date: "2027", precision: "year" },
          })
        ).valid
      ).toBe(true);
    }
    expect(
      validateClaim(
        makeClaim({
          intake_kind: "single_submission",
          claim_type: "not_checkable",
          not_checkable_reason: "Value judgment with no observable resolution event.",
          origin: { source: "etak", source_id: "c_6e47cbb12f22" },
        })
      ).valid
    ).toBe(true);
  });

  it("rejects out-of-range probabilities, invalid probability kinds, invalid intake_kind, and missing context", () => {
    expect(
      validateClaim(makeClaim({ stated_probability: { value: 1.05, kind: "exact" } })).valid
    ).toBe(false);
    expect(
      validateClaim(makeClaim({ stated_probability: { value: -0.1, kind: "at_least" } })).valid
    ).toBe(false);
    expect(
      validateClaim(makeClaim({ stated_probability: { value: 0.5, kind: "approx" } })).valid
    ).toBe(false);
    expect(validateClaim(makeClaim({ intake_kind: "manual" })).valid).toBe(false);
    const withoutContext = { ...makeClaim() } as Record<string, unknown>;
    delete withoutContext.context;
    expect(validateClaim(withoutContext).valid).toBe(false);
    expect(
      validateClaim(
        makeClaim({
          quote_check: { verified: false, checker_version: "qc-1", fuzzy_similarity: 1.2 },
        })
      ).valid
    ).toBe(false);
  });
});

describe("Criteria schema", () => {
  it("accepts valid immutable criteria with grade standards, judge_at date, and peer reviews", () => {
    expect(validateCriteria(makeCriteria()).valid).toBe(true);
    expect(
      validateCriteria(
        makeCriteria({
          reviews: [],
          grade_standards: {
            true: "Met in full.",
            mostly_true: "Met with minor caveat.",
            mixed: "Half met.",
            mostly_false: "Missed deadline or major part.",
            false: "Contradicted by record.",
          },
        })
      ).valid
    ).toBe(true);
  });

  it("rejects missing grade standards, empty evidence_needed, non-ISO judge_at, and bad review decisions", () => {
    const missingFalse = makeCriteria();
    const partialStandards = { ...missingFalse.grade_standards } as Record<string, unknown>;
    delete partialStandards.false;
    expect(validateCriteria({ ...missingFalse, grade_standards: partialStandards }).valid).toBe(false);
    expect(validateCriteria(makeCriteria({ evidence_needed: [] })).valid).toBe(false);
    expect(validateCriteria(makeCriteria({ judge_at: "2025-11" })).valid).toBe(false);
    expect(validateCriteria(makeCriteria({ judge_at: "2025-02-30" })).valid).toBe(false);
    expect(
      validateCriteria(
        makeCriteria({
          reviews: [
            {
              id: "rev_1",
              reviewer: "r1",
              decision: "maybe",
              notes: "unclear",
              submitted_at: SAMPLE_TS,
            },
          ],
        })
      ).valid
    ).toBe(false);
  });
});

describe("EvidenceItem schema", () => {
  it("accepts valid evidence quotes up to exactly 60 words and optional figure_check", () => {
    expect(validateEvidenceItem(makeEvidenceItem()).valid).toBe(true);
    expect(validateEvidenceItem(makeEvidenceItem({ quote: words(1) })).valid).toBe(true);
    expect(validateEvidenceItem(makeEvidenceItem({ quote: words(60) })).valid).toBe(true);
    expect(
      validateEvidenceItem(
        makeEvidenceItem({
          independence: "official_record",
          figure_check: {
            passed: false,
            checker_version: "fc-1.0.0",
            unquoted_figures: ["42%"],
            note_hidden: true,
            checked_at: SAMPLE_TS,
          },
        })
      ).valid
    ).toBe(true);
  });

  it("handles multiline and Unicode quotes at the 60-word boundary", () => {
    const unicodeSixty = `“Revenue” rose 12.5%—across regions—in Q4:\n${words(55)}`;
    expect(countWords(unicodeSixty)).toBe(60);
    expect(validateEvidenceItem(makeEvidenceItem({ quote: unicodeSixty })).valid).toBe(true);
    const unicodeSixtyOne = `${unicodeSixty}\nextra`;
    expect(countWords(unicodeSixtyOne)).toBe(61);
    expect(validateEvidenceItem(makeEvidenceItem({ quote: unicodeSixtyOne })).valid).toBe(false);
  });

  it("rejects evidence quotes exceeding 60 words, blank quotes, and invalid independence values", () => {
    expect(validateEvidenceItem(makeEvidenceItem({ quote: words(61) })).valid).toBe(false);
    expect(validateEvidenceItem(makeEvidenceItem({ quote: "   \t\n  " })).valid).toBe(false);
    expect(validateEvidenceItem(makeEvidenceItem({ independence: "rumor" })).valid).toBe(false);
    expect(validateEvidenceItem(makeEvidenceItem({ extra: "nope" })).valid).toBe(false);
  });
});

describe("Verdict schema", () => {
  it("accepts all seven verdict grades and all four evidence bases", () => {
    for (const grade of VERDICT_GRADES) {
      expect(validateVerdict(makeVerdict({ grade })).valid).toBe(true);
    }
    for (const evidence_basis of EVIDENCE_BASES) {
      expect(
        validateVerdict(
          makeVerdict({
            evidence_basis,
            evidence_used: evidence_basis === "none" ? [] : ["e_001"],
            grade: evidence_basis === "none" ? "unresolvable" : "true",
            on_time: null,
          })
        ).valid
      ).toBe(true);
    }
  });

  it("rejects legacy 'unsettled' grade, invalid evidence_basis, and unknown properties", () => {
    expect(validateVerdict(makeVerdict({ grade: "unsettled" })).valid).toBe(false);
    expect(validateVerdict(makeVerdict({ evidence_basis: "blog" })).valid).toBe(false);
    expect(validateVerdict(makeVerdict({ rationale: "" })).valid).toBe(false);
    expect(validateVerdict(makeVerdict({ confidence: "high" })).valid).toBe(false);
  });
});

describe("Contribution schema", () => {
  it("accepts all six contribution kinds with their typed payloads", () => {
    const contributions: Contribution[] = [
      {
        ...CONTRIBUTION_BASE,
        kind: "source",
        payload: {
          person_id: "s_929d91d332a2",
          person: makePerson(),
          sources: [
            {
              url: "https://example.com/interview",
              title: "Interview 2025",
              published_at: { date: "2025-10-06", precision: "day" },
              source_kind: "interview",
              forward_looking: true,
              sample_quote: "We are going to launch New Glenn this autumn.",
            },
          ],
        },
      },
      {
        ...CONTRIBUTION_BASE,
        kind: "extraction",
        payload: {
          person_id: "s_929d91d332a2",
          document_id: "d_0192837465ab",
          intake_kind: "document_extraction",
          claims: [
            {
              quote: "We are going to launch New Glenn this autumn.",
              said_on: { date: "2025-10-06", precision: "day" },
              claim_type: "promise",
              proposition: "Blue Origin will launch New Glenn in autumn 2025.",
              due_date: { date: "2025-11", precision: "month" },
              stated_probability: null,
              hedging: null,
              topic: "spaceflight",
            },
          ],
        },
      },
      {
        ...CONTRIBUTION_BASE,
        kind: "criteria",
        payload: {
          claim_id: "c_6e47cbb12f22",
          grade_standards: makeCriteria().grade_standards,
          judge_at: "2025-11-08",
          evidence_needed: ["Official launch record"],
        },
      },
      {
        ...CONTRIBUTION_BASE,
        kind: "criteria_review",
        payload: {
          claim_id: "c_6e47cbb12f22",
          criteria_id: "cr_001",
          decision: "accept",
          notes: "Clear and testable.",
        },
      },
      {
        ...CONTRIBUTION_BASE,
        kind: "research",
        payload: {
          claim_id: "c_6e47cbb12f22",
          criteria_id: "cr_001",
          evidence: [
            {
              url: "https://science.nasa.gov/blogs/escapade/2025/11/13/liftoff/",
              publisher: "NASA",
              published_at: { date: "2025-11-13", precision: "day" },
              quote: words(15),
              note: "Launch confirmed on November 13, 2025.",
              independence: "independent",
            },
          ],
        },
      },
      {
        ...CONTRIBUTION_BASE,
        kind: "verdict",
        payload: {
          claim_id: "c_6e47cbb12f22",
          criteria_id: "cr_001",
          grade: "mostly_false",
          on_time: false,
          rationale: "Launched after deadline (e_001).",
          evidence_used: ["e_001"],
          evidence_basis: "independent",
        },
      },
    ];

    for (const c of contributions) {
      const res = validateContribution(c);
      expect(res.valid).toBe(true);
    }
  });

  it("rejects mismatched kind/payload pairs, over-length research quotes, model-supplied extraction context, and unknown top-level fields", () => {
    expect(
      validateContribution({
        ...CONTRIBUTION_BASE,
        kind: "verdict",
        payload: {
          claim_id: "c_6e47cbb12f22",
          criteria_id: "cr_001",
          evidence: [],
        },
      }).valid
    ).toBe(false);

    expect(
      validateContribution({
        ...CONTRIBUTION_BASE,
        kind: "research",
        payload: {
          claim_id: "c_6e47cbb12f22",
          criteria_id: "cr_001",
          evidence: [
            {
              url: "https://example.com/e",
              publisher: "Example",
              published_at: null,
              quote: words(61),
              note: "Too long.",
              independence: "independent",
            },
          ],
        },
      }).valid
    ).toBe(false);

    expect(
      validateContribution({
        ...CONTRIBUTION_BASE,
        kind: "extraction",
        payload: {
          person_id: "s_929d91d332a2",
          document_id: "d_0192837465ab",
          intake_kind: "single_submission",
          claims: [
            {
              quote: "Some quote",
              context: "Model must not supply context",
              said_on: null,
              claim_type: "factual",
              proposition: "Some proposition",
              due_date: null,
              stated_probability: null,
              hedging: null,
              topic: "tech",
            },
          ],
        },
      }).valid
    ).toBe(false);

    expect(
      validateContribution({
        ...CONTRIBUTION_BASE,
        kind: "criteria_review",
        payload: {
          claim_id: "c_6e47cbb12f22",
          criteria_id: "cr_001",
          decision: "accept",
          notes: "ok",
        },
        unexpected_top_level: true,
      }).valid
    ).toBe(false);
  });

  it("reports an invalid contribution's errors for its own kind only", () => {
    const summary = (value: unknown) => {
      const result = validateContribution(value);
      return result.valid ? "valid" : result.errors.map((e) => `${e.path} ${e.keyword} ${JSON.stringify(e.params)}`);
    };
    const review = { claim_id: "c_6e47cbb12f22", criteria_id: "cr_001", decision: "accept", notes: "ok" };

    // A payload missing fields: the missing fields of that kind, and nothing about the five other kinds.
    expect(summary({ ...CONTRIBUTION_BASE, kind: "extraction", payload: { person_id: "s_929d91d332a2" } })).toEqual([
      '/payload required {"missingProperty":"document_id"}',
      '/payload required {"missingProperty":"intake_kind"}',
      '/payload required {"missingProperty":"claims"}',
    ]);
    // A field every kind shares, and an unknown top-level field, are each reported once.
    expect(summary({ ...CONTRIBUTION_BASE, model: undefined, kind: "criteria_review", payload: review })).toEqual(['/ required {"missingProperty":"model"}']);
    expect(summary({ ...CONTRIBUTION_BASE, kind: "criteria_review", payload: review, unexpected_top_level: true })).toEqual([
      '/ unevaluatedProperties {"unevaluatedProperty":"unexpected_top_level"}',
    ]);
    // One kind's payload under another kind's name is described in terms of the kind named.
    const mismatched = validateContribution({ ...CONTRIBUTION_BASE, kind: "verdict", payload: { claim_id: "c_6e47cbb12f22", criteria_id: "cr_001", evidence: [] } });
    expect(mismatched.valid).toBe(false);
    expect(mismatched.errors.every((e) => e.path.startsWith("/payload"))).toBe(true);
    expect(mismatched.errors.some((e) => e.keyword === "const")).toBe(false);

    // No kind, or a kind that does not exist, is said once, with what is wrong in the shared fields.
    expect(summary({ ...CONTRIBUTION_BASE, payload: {} })).toEqual(['/ required {"missingProperty":"kind"}']);
    const unknownKind = validateContribution({ ...CONTRIBUTION_BASE, model: undefined, kind: "opinion", payload: {} });
    expect(unknownKind.valid).toBe(false);
    expect(unknownKind.errors.map((e) => e.path + " " + e.keyword)).toEqual(["/kind enum", "/ required"]);
    expect(unknownKind.errors[0]!.message).toBe("must be equal to one of the allowed values: " + CONTRIBUTION_KINDS.join(", "));
    expect(summary("not an object")).toEqual(['/ type {"type":"object"}']);
    expect(summary(null)).toEqual(['/ type {"type":"object"}']);

    // Whether a contribution is valid is still what the whole schema says, and stored-record validation reports as before.
    const invalid = { ...CONTRIBUTION_BASE, kind: "extraction", payload: { person_id: "s_929d91d332a2" } };
    const whole = validateRecord("contribution", invalid);
    expect(whole.valid).toBe(false);
    expect(whole.errors.length).toBeGreaterThan(20);
    expect(() => assertValidRecord("contribution", invalid)).toThrow(SchemaValidationError);
  });
});

describe("Contribution schema: size limits on what agents send", () => {
  const SOURCE = {
    url: "https://example.com/interview",
    title: "Interview 2025",
    published_at: null,
    source_kind: "interview",
    forward_looking: true,
    sample_quote: "We are going to launch New Glenn this autumn.",
  };
  const CLAIM_INPUT = {
    quote: "We are going to launch New Glenn this autumn.",
    said_on: null,
    claim_type: "promise",
    proposition: "Blue Origin will launch New Glenn in autumn 2025.",
    due_date: null,
    stated_probability: null,
    hedging: null,
    topic: "spaceflight",
  };
  const EVIDENCE = {
    url: "https://science.nasa.gov/blogs/escapade/2025/11/13/liftoff/",
    publisher: "NASA",
    published_at: null,
    quote: words(15),
    note: "Launch confirmed.",
    independence: "independent",
  };
  const source = (sources: unknown[], base: Record<string, unknown> = {}) =>
    validateContribution({ ...CONTRIBUTION_BASE, ...base, kind: "source", payload: { person_id: "s_929d91d332a2", person: makePerson(), sources } }).valid;
  const extraction = (claims: unknown[], payload: Record<string, unknown> = {}) =>
    validateContribution({
      ...CONTRIBUTION_BASE,
      kind: "extraction",
      payload: { person_id: "s_929d91d332a2", document_id: "d_0192837465ab", intake_kind: "document_extraction", claims, ...payload },
    }).valid;
  const criteria = (payload: Record<string, unknown>) =>
    validateContribution({
      ...CONTRIBUTION_BASE,
      kind: "criteria",
      payload: { claim_id: "c_6e47cbb12f22", grade_standards: makeCriteria().grade_standards, judge_at: "2025-11-08", evidence_needed: ["Official launch record"], ...payload },
    }).valid;
  const review = (notes: string) =>
    validateContribution({ ...CONTRIBUTION_BASE, kind: "criteria_review", payload: { claim_id: "c_6e47cbb12f22", criteria_id: "cr_001", decision: "accept", notes } }).valid;
  const research = (evidence: unknown[]) =>
    validateContribution({ ...CONTRIBUTION_BASE, kind: "research", payload: { claim_id: "c_6e47cbb12f22", criteria_id: "cr_001", evidence } }).valid;
  const verdict = (payload: Record<string, unknown>) =>
    validateContribution({
      ...CONTRIBUTION_BASE,
      kind: "verdict",
      payload: { claim_id: "c_6e47cbb12f22", criteria_id: "cr_001", grade: "true", on_time: null, rationale: "Launched (e_001).", evidence_used: ["e_001"], evidence_basis: "independent", ...payload },
    }).valid;
  const many = <T,>(n: number, item: T): T[] => Array.from({ length: n }, () => item);
  const text = (n: number) => "one two three " + "x".repeat(n - 14);

  it("caps the number of sources, claims, evidence items and cited evidence ids", () => {
    expect(source(many(20, SOURCE))).toBe(true);
    expect(source(many(21, SOURCE))).toBe(false);
    expect(extraction(many(400, CLAIM_INPUT))).toBe(true);
    expect(extraction(many(401, CLAIM_INPUT))).toBe(false);
    expect(research(many(20, EVIDENCE))).toBe(true);
    expect(research(many(21, EVIDENCE))).toBe(false);
    expect(verdict({ evidence_used: many(100, "e_001") })).toBe(true);
    expect(verdict({ evidence_used: many(101, "e_001") })).toBe(false);
    expect(criteria({ evidence_needed: many(20, "A record") })).toBe(true);
    expect(criteria({ evidence_needed: many(21, "A record") })).toBe(false);
  });

  it("caps the length of quotes, propositions, notes, rationales and other free text", () => {
    expect(source([{ ...SOURCE, sample_quote: text(1000) }])).toBe(true);
    expect(source([{ ...SOURCE, sample_quote: text(1001) }])).toBe(false);
    expect(source([{ ...SOURCE, title: "t".repeat(500) }])).toBe(true);
    expect(source([{ ...SOURCE, title: "t".repeat(501) }])).toBe(false);
    expect(source([{ ...SOURCE, url: "https://example.com/" + "a".repeat(1980) }])).toBe(true);
    expect(source([{ ...SOURCE, url: "https://example.com/" + "a".repeat(1981) }])).toBe(false);

    expect(extraction([{ ...CLAIM_INPUT, quote: text(1000) }])).toBe(true);
    expect(extraction([{ ...CLAIM_INPUT, quote: text(1001) }])).toBe(false);
    expect(extraction([{ ...CLAIM_INPUT, proposition: "p".repeat(1000) }])).toBe(true);
    expect(extraction([{ ...CLAIM_INPUT, proposition: "p".repeat(1001) }])).toBe(false);
    expect(extraction([{ ...CLAIM_INPUT, hedging: "h".repeat(300) }])).toBe(true);
    expect(extraction([{ ...CLAIM_INPUT, hedging: "h".repeat(301) }])).toBe(false);
    expect(extraction([{ ...CLAIM_INPUT, topic: "t".repeat(100) }])).toBe(true);
    expect(extraction([{ ...CLAIM_INPUT, topic: "t".repeat(101) }])).toBe(false);
    expect(extraction([{ ...CLAIM_INPUT, claim_type: "not_checkable", not_checkable_reason: "r".repeat(500) }])).toBe(true);
    expect(extraction([{ ...CLAIM_INPUT, claim_type: "not_checkable", not_checkable_reason: "r".repeat(501) }])).toBe(false);
    expect(extraction([CLAIM_INPUT], { document_url: "https://example.com/" + "a".repeat(1980) })).toBe(true);
    expect(extraction([CLAIM_INPUT], { document_url: "https://example.com/" + "a".repeat(1981) })).toBe(false);

    expect(criteria({ evidence_needed: ["e".repeat(500)] })).toBe(true);
    expect(criteria({ evidence_needed: ["e".repeat(501)] })).toBe(false);
    expect(criteria({ grade_standards: { ...makeCriteria().grade_standards, true: "s".repeat(2000) } })).toBe(true);
    expect(criteria({ grade_standards: { ...makeCriteria().grade_standards, true: "s".repeat(2001) } })).toBe(false);
    expect(review("n".repeat(4000))).toBe(true);
    expect(review("n".repeat(4001))).toBe(false);

    expect(research([{ ...EVIDENCE, quote: text(1000) }])).toBe(true);
    expect(research([{ ...EVIDENCE, quote: text(1001) }])).toBe(false);
    expect(research([{ ...EVIDENCE, note: "n".repeat(1000) }])).toBe(true);
    expect(research([{ ...EVIDENCE, note: "n".repeat(1001) }])).toBe(false);
    expect(research([{ ...EVIDENCE, publisher: "p".repeat(200) }])).toBe(true);
    expect(research([{ ...EVIDENCE, publisher: "p".repeat(201) }])).toBe(false);
    expect(research([{ ...EVIDENCE, title: "t".repeat(501) }])).toBe(false);
    expect(research([{ ...EVIDENCE, url: "https://example.com/" + "a".repeat(1981) }])).toBe(false);

    expect(verdict({ rationale: "r".repeat(4000) })).toBe(true);
    expect(verdict({ rationale: "r".repeat(4001) })).toBe(false);

    expect(source([SOURCE], { contributor: "c".repeat(200), model: "m".repeat(200) })).toBe(true);
    expect(source([SOURCE], { contributor: "c".repeat(201) })).toBe(false);
    expect(source([SOURCE], { model: "m".repeat(201) })).toBe(false);
  });

  it("requires at least three words in every quote an agent sends", () => {
    for (const quote of ["Yes.", "We will", "  two   words  "]) {
      expect(source([{ ...SOURCE, sample_quote: quote }])).toBe(false);
      expect(extraction([{ ...CLAIM_INPUT, quote }])).toBe(false);
      expect(research([{ ...EVIDENCE, quote }])).toBe(false);
    }
    for (const quote of ["We will see", " We will\nsee. ", "我们将", "碳"]) {
      expect(source([{ ...SOURCE, sample_quote: quote }])).toBe(true);
      expect(extraction([{ ...CLAIM_INPUT, quote }])).toBe(true);
      expect(research([{ ...EVIDENCE, quote }])).toBe(true);
    }
  });

  it("leaves stored records without these limits, so imported records stay valid", () => {
    expect(validateClaim(makeClaim({ quote: "Yes.", proposition: "p".repeat(5000) })).valid).toBe(true);
    expect(validateEvidenceItem(makeEvidenceItem({ quote: "Launch confirmed" })).valid).toBe(true);
    expect(validateVerdict(makeVerdict({ rationale: "r".repeat(20000) })).valid).toBe(true);
  });
});

describe("VerdictChange schema", () => {
  it("accepts new_evidence with evidence_added and method_change / record_fix without new evidence", () => {
    expect(validateVerdictChange(makeVerdictChange()).valid).toBe(true);
    expect(
      validateVerdictChange(
        makeVerdictChange({ reason: "method_change", evidence_added: [] })
      ).valid
    ).toBe(true);
    expect(
      validateVerdictChange(
        makeVerdictChange({ reason: "record_fix", evidence_added: [] })
      ).valid
    ).toBe(true);
  });

  it("requires at least one evidence_added id when reason is new_evidence", () => {
    expect(
      validateVerdictChange(
        makeVerdictChange({ reason: "new_evidence", evidence_added: [] })
      ).valid
    ).toBe(false);
    expect(
      validateVerdictChange(makeVerdictChange({ reason: "rejudge" })).valid
    ).toBe(false);
  });
});

describe("MethodVersion", () => {
  it("accepts only mv_ plus 16 lowercase hex characters on every method_version field", () => {
    const bad = ["mv_2026_12_03_a1b2c3", "mv_0123456789ABCDEF", "mv_0123456789abcde", "mv_0123456789abcdef0", "0123456789abcdef", ""];
    expect(validateCriteria(makeCriteria()).valid).toBe(true);
    expect(validateVerdict(makeVerdict()).valid).toBe(true);
    expect(validateVerdictChange(makeVerdictChange()).valid).toBe(true);
    for (const method_version of bad) {
      expect(validateCriteria(makeCriteria({ method_version })).valid).toBe(false);
      expect(validateVerdict(makeVerdict({ method_version })).valid).toBe(false);
      expect(validateVerdictChange(makeVerdictChange({ method_version })).valid).toBe(false);
    }
  });
});

describe("assertValidRecord", () => {
  it("returns typed data on valid input and throws SchemaValidationError on invalid input", () => {
    const person = assertValidRecord("person", makePerson());
    expect(person.slug).toBe("jeff-bezos");

    expect(() => assertValidRecord("person", { id: "s_1" })).toThrow(SchemaValidationError);
    try {
      assertValidRecord("verdict", makeVerdict({ grade: "unsettled" }));
    } catch (err) {
      expect(err).toBeInstanceOf(SchemaValidationError);
      const valErr = err as SchemaValidationError;
      expect(valErr.schemaName).toBe("verdict");
      expect(valErr.errors.length).toBeGreaterThan(0);
    }
  });
});
