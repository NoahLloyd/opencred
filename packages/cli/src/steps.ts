/** The six steps a contributor can do, named after the contribution kind each one submits. */
export type StepKind = "source" | "extraction" | "criteria" | "criteria_review" | "research" | "verdict";

export const STEP_KINDS: readonly StepKind[] = ["source", "extraction", "criteria", "criteria_review", "research", "verdict"];

export function isStepKind(value: string): value is StepKind {
  return (STEP_KINDS as readonly string[]).includes(value);
}

export interface StepInfo {
  kind: StepKind;
  /** What the step does, in the words the work menu uses. */
  title: string;
  /** The noun a single task of this step is about ("person", "document", "claim"). */
  subject: string;
  /** True for the one step contributors may not choose: judges are assigned at random. */
  assigned: boolean;
}

export const STEPS: Record<StepKind, StepInfo> = {
  source: { kind: "source", title: "Add sources for a person with coverage gaps", subject: "person", assigned: false },
  extraction: { kind: "extraction", title: "Extract claims from a document", subject: "document", assigned: false },
  criteria: { kind: "criteria", title: "Write resolution criteria for a claim", subject: "claim", assigned: false },
  criteria_review: { kind: "criteria_review", title: "Review proposed resolution criteria", subject: "claim", assigned: false },
  research: { kind: "research", title: "Research a claim", subject: "claim", assigned: false },
  verdict: { kind: "verdict", title: "Judge a claim", subject: "claim", assigned: true },
};
