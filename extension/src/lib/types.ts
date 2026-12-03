export type SubScoreKey = 'factual' | 'prediction' | 'promise' | 'guidance';

export type SubScores = Partial<Record<SubScoreKey, number>>;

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
  linkedin_slug: string | null;
  score: number;
  n_resolved: number;
  sub_scores: SubScores;
  claims?: Claim[];
}

export interface ExtensionSettings {
  enabledX: boolean;
  enabledLinkedIn: boolean;
}

export type Platform = 'x' | 'linkedin';
