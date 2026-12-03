export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type Interval80 = [number, number];

export type SubScoreKey = 'factual' | 'prediction' | 'promise' | 'guidance';

export interface SubScoreDetail {
  score: number;
  confidence?: ConfidenceLevel;
  n_resolved?: number;
  interval_80?: Interval80 | null;
}

export type SubScoreValue = number | SubScoreDetail;

export type SubScores = Partial<Record<SubScoreKey, SubScoreValue>>;

export type ClaimOutcome = 'true' | 'mostly_true' | 'mixed' | 'mostly_false' | 'false';

export interface Claim {
  id: string;
  type: 'prediction' | 'promise' | 'factual' | string;
  outcome: ClaimOutcome | string;
  proposition?: string;
  quote: string;
  said_on: string;
  source_title: string;
  source_url: string;
  judges_disagree: boolean;
}

export interface Subject {
  slug: string;
  name: string;
  role: string;
  x_handle: string | null;
  linkedin_slug?: string | null;
  bluesky_handle?: string | null;
  score: number;
  confidence?: ConfidenceLevel;
  interval_80?: Interval80 | null;
  n_resolved: number;
  sub_scores: SubScores;
  claims?: Claim[];
}

export interface ExtensionSettings {
  enabledX: boolean;
  enabledLinkedIn: boolean;
  enabledBluesky: boolean;
}

export type Platform = 'x' | 'linkedin' | 'bluesky';
