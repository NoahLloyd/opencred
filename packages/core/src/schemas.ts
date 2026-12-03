import commonSchema from "../schemas/common.schema.json" with { type: "json" };
import personSchema from "../schemas/person.schema.json" with { type: "json" };
import documentSchema from "../schemas/document.schema.json" with { type: "json" };
import claimSchema from "../schemas/claim.schema.json" with { type: "json" };
import criteriaSchema from "../schemas/criteria.schema.json" with { type: "json" };
import evidenceItemSchema from "../schemas/evidence-item.schema.json" with { type: "json" };
import verdictSchema from "../schemas/verdict.schema.json" with { type: "json" };
import contributionSchema from "../schemas/contribution.schema.json" with { type: "json" };
import verdictChangeSchema from "../schemas/verdict-change.schema.json" with { type: "json" };

export {
  commonSchema,
  personSchema,
  documentSchema,
  claimSchema,
  criteriaSchema,
  evidenceItemSchema,
  verdictSchema,
  contributionSchema,
  verdictChangeSchema,
};

export const RECORD_SCHEMAS = {
  person: personSchema,
  document: documentSchema,
  claim: claimSchema,
  criteria: criteriaSchema,
  evidence_item: evidenceItemSchema,
  verdict: verdictSchema,
  contribution: contributionSchema,
  verdict_change: verdictChangeSchema,
} as const;

export const ALL_SCHEMAS = {
  common: commonSchema,
  ...RECORD_SCHEMAS,
} as const;

export type RecordSchemaName = keyof typeof RECORD_SCHEMAS;
