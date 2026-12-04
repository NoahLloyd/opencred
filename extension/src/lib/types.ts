export type ConfidenceLevel = 'high' | 'medium' | 'low';

/** A confidence level as the record states it, or 'unstated' when the record does not state one. */
export type ConfidenceState = ConfidenceLevel | 'unstated';

export type Interval80 = [number, number];

export type SubScoreKey = 'factual' | 'prediction' | 'promise' | 'guidance';

export interface SubScoreDetail {
  score: number;
  confidence?: string | null;
  n_resolved?: number;
  interval_80?: Interval80 | null;
}

export type SubScoreValue = number | SubScoreDetail;

export type SubScores = Partial<Record<SubScoreKey, SubScoreValue>>;

export type ClaimOutcome =
  | 'true'
  | 'mostly_true'
  | 'mixed'
  | 'mostly_false'
  | 'false'
  | 'unresolvable';

export interface ClaimEvidence {
  title: string;
  url: string;
  published?: string | null;
}

export interface ClaimCheckedInfo {
  verdicts: number;
  model_families?: string[];
  one_contributor_did_every_step?: boolean;
  source?: string;
  text: string;
}

export interface Claim {
  id: string;
  /** Absent on records that do not state a type; never assume one. */
  type?: 'prediction' | 'promise' | 'factual' | 'guidance' | string | null;
  outcome: ClaimOutcome | string;
  proposition?: string;
  quote: string;
  said_on: string | null;
  source_title: string;
  source_url: string;
  source_archive_url?: string | null;
  judges_disagree: boolean | null;
  disagreement_note?: string | null;
  quote_verified?: boolean;
  rationale?: string | null;
  resolution_criteria?: string | null;
  evidence?: ClaimEvidence[];
  checked?: ClaimCheckedInfo | null;
  published_at?: string | null;
}

export interface Subject {
  slug: string;
  name: string;
  role: string;
  description?: string;
  avatar?: string | null;
  x_handle: string | null;
  linkedin_slug?: string | null;
  bluesky_handle?: string | null;
  score: number;
  /** 'high', 'medium' or 'low' as the API states it. Anything else is treated as not stated. */
  confidence?: string | null;
  interval_80?: Interval80 | null;
  /** True when the person has fewer than five resolved claims, so no score is shown. */
  insufficient_record?: boolean;
  n_resolved: number;
  n_total_claims?: number;
  etak_url?: string | null;
  sub_scores: SubScores;
  claims?: Claim[];
}

export interface ExtensionSettings {
  enabledX: boolean;
  enabledLinkedIn: boolean;
  enabledBluesky: boolean;
}

export type Platform = 'x' | 'linkedin' | 'bluesky';
