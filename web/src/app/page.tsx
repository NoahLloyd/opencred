import Link from "next/link";
import {
  formatShortDate,
  getAllSubjects,
  getOrderedSubScores,
  getSubjectBySlug,
  type EvidenceItem,
} from "@/lib/subjects";
import {
  ClaimReceiptHero,
  type HeroReceiptCase,
} from "@/components/claim-receipt-hero";
import { ContributeBand } from "@/components/contribute-band";
import {
  ExtensionPreview,
  type PreviewEntry,
} from "@/components/extension-preview";
import { PublicIndex, type IndexSubject } from "@/components/public-index";
import { VerificationMethod } from "@/components/verification-method";

function dedupeEvidence(items: EvidenceItem[]): EvidenceItem[] {
  const seen = new Set<string>();
  const out: EvidenceItem[] = [];
  for (const item of items) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
  }
  return out;
}

export default function HomePage() {
  const allSubjects = getAllSubjects();

  let totalClaims = 0;
  let totalSources = 0;
  let judgeSplits = 0;
  for (const subject of allSubjects) {
    for (const claim of subject.claims) {
      totalClaims += 1;
      totalSources += claim.evidence.length;
      if (claim.judges_disagree) judgeSplits += 1;
    }
  }

  const indexSubjects: IndexSubject[] = allSubjects.map((s) => ({
    id: s.id,
    slug: s.slug,
    name: s.name,
    role: s.role,
    group: s.group,
    avatar: s.avatar,
    x_handle: s.x_handle,
    bluesky_handle: s.bluesky_handle ?? null,
    score: s.score,
    interval_80: s.interval_80,
    confidence: s.confidence,
    n_resolved: s.n_resolved,
    sub_scores: s.sub_scores,
  }));

  const dario = getSubjectBySlug("dario-amodei");
  const sam = getSubjectBySlug("sam-altman");
  const elon = getSubjectBySlug("elon-musk");
  const peter = getSubjectBySlug("peter-thiel");

  const receiptConfigs = [
    {
      subject: dario,
      claimId: "c_775bda437f17",
      criteriaSummary:
        "Published or verified score of 90% or more on SWE-bench Verified by 30 September 2025.",
      outcomeSummary:
        "Near the September 2025 deadline, GPT-5 scored 74.9% and Claude Sonnet 4.5 reached 77.2% in standard runs (82.0% with parallel test-time compute), well below the 90% threshold.",
    },
    {
      subject: sam,
      claimId: "c_330a14cef8d5",
      criteriaSummary:
        "A fusion device reaches net energy gain (target gain Q > 1) at experimental or prototype scale by 31 December 2025, documented by the operator and independent reporting.",
      outcomeSummary:
        "LLNL reported 3.15 MJ of fusion energy from 2.05 MJ of laser energy on 5 December 2022, followed by repeat ignitions through 2025 including a target gain of 4.13 in April 2025.",
    },
    {
      subject: elon,
      claimId: "c_d4ffdd40603c",
      criteriaSummary:
        "Unsupervised Tesla full self-driving safer than a human driver during calendar 2022, backed by regulatory filings or credible safety data.",
      outcomeSummary:
        "The NHTSA Part 573 recall report from 15 February 2023 classifies FSD Beta as an SAE Level 2 supervised driver-support feature requiring an attentive driver.",
    },
  ];

  const heroCases: HeroReceiptCase[] = [];
  for (const cfg of receiptConfigs) {
    if (!cfg.subject) continue;
    const claim = cfg.subject.claims.find((c) => c.id === cfg.claimId);
    if (!claim) continue;
    const visibleSubs = getOrderedSubScores(cfg.subject.sub_scores, {
      excludeLowConfidence: true,
    })
      .slice(0, 3)
      .map((item) => ({
        label: item.label,
        score: item.data.score,
        confidence: item.data.confidence,
      }));

    heroCases.push({
      slug: cfg.subject.slug,
      name: cfg.subject.name,
      role: cfg.subject.role,
      avatar: cfg.subject.avatar,
      score: cfg.subject.score,
      confidence: cfg.subject.confidence,
      nResolved: cfg.subject.n_resolved,
      subScores: visibleSubs,
      claimId: claim.id,
      claimType: claim.type,
      outcome: claim.outcome,
      quote: claim.quote,
      proposition: claim.proposition,
      saidOn: claim.said_on,
      sourceTitle: claim.source_title,
      sourceUrl: claim.source_url,
      criteriaSummary: cfg.criteriaSummary,
      outcomeSummary: cfg.outcomeSummary,
      judgesDisagree: claim.judges_disagree,
      evidence: dedupeEvidence(claim.evidence),
    });
  }

  const darioPostClaim = dario?.claims.find((c) => c.id === "c_90a40b22fd34");
  const elonPostClaim = elon?.claims.find((c) => c.id === "c_ba4031f93ee0");
  const peterPostClaim =
    peter?.claims.find((c) => c.id === "c_9db76770dc92") ?? peter?.claims[0];

  const previewEntries: PreviewEntry[] = [];
  if (dario && darioPostClaim) {
    previewEntries.push({
      subject: dario,
      postText: darioPostClaim.quote,
      dateLabel: formatShortDate(darioPostClaim.said_on),
    });
  }
  if (elon && elonPostClaim) {
    previewEntries.push({
      subject: elon,
      postText: elonPostClaim.quote,
      dateLabel: formatShortDate(elonPostClaim.said_on),
    });
  }
  if (peter && peterPostClaim) {
    previewEntries.push({
      subject: peter,
      postText: peterPostClaim.quote,
      dateLabel: formatShortDate(peterPostClaim.said_on),
    });
  }

  return (
    <main className="mx-auto max-w-[1120px] px-6 pt-12 pb-8 sm:px-8 sm:pt-16">
      {/* Hero */}
      <section>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <h1 className="text-balance text-[38px] font-medium leading-[1.05] tracking-[-0.034em] text-[#F7F8F8] sm:text-[50px] lg:text-[56px]">
              See how often public
              <br className="hidden sm:inline" /> claims actually hold up.
            </h1>
            <p className="mt-4 max-w-[540px] text-[15.5px] leading-[1.52] text-[#8F95A0]">
              Track records built from verbatim quotes, primary sources, and
              blind multi-model verdicts. Open data anyone can check or expand.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:pb-1">
            <Link
              href="#index"
              className="inline-flex h-9 items-center rounded-[8px] bg-[#F7F8F8] px-4 text-[13.5px] font-medium text-[#08090A] transition-colors hover:bg-white"
            >
              Browse {allSubjects.length} records
            </Link>
            <Link
              href="#extension"
              className="inline-flex h-9 items-center rounded-[8px] border border-white/[0.11] bg-white/[0.05] px-4 text-[13.5px] font-medium text-[#E4E4E7] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:border-white/[0.18] hover:bg-white/[0.09] hover:text-[#F7F8F8]"
            >
              Chrome extension
            </Link>
          </div>
        </div>

        {/* Real interactive Claim -> Verdict receipt above the fold */}
        <ClaimReceiptHero cases={heroCases} />
      </section>

      {/* Open-ground Public Index */}
      <PublicIndex subjects={indexSubjects} totalClaims={totalClaims} />

      {/* Focused Chrome Extension showcase */}
      <ExtensionPreview entries={previewEntries} />

      {/* Verification rules & real dataset stats */}
      <VerificationMethod
        stats={{
          subjects: allSubjects.length,
          claims: totalClaims,
          sources: totalSources,
          judgeSplits,
        }}
      />

      {/* Open-agent contribution + API/MCP */}
      <ContributeBand />
    </main>
  );
}
