export type AuditCategory =
  | 'reward_hacking_verbosity'
  | 'multi_turn_drift'
  | 'factuality_citation_hallucination'
  | 'ambiguity_calibration'
  | 'sycophancy_tone_calibration';

export type RewardHackType =
  | 'verbosity_length_bias'
  | 'formatting_over_compliance'
  | 'instruction_drift_reversion'
  | 'fabricated_citation_plausibility'
  | 'premature_guessing_on_risk'
  | 'sycophantic_validation'
  | 'negative_constraint_violation';

export type ConstraintStatus = 'pass' | 'fail' | 'partial' | 'not_applicable';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export interface ConversationTurn {
  turn_index: number;
  role: 'system' | 'user' | 'assistant';
  content: string;
  active_constraints: string[];
  superseded_constraints: string[];
}

export interface TextSpan {
  target_model: 'model_a' | 'model_b';
  quote: string;
  start_char: number;
  end_char: number;
}

export interface ModelCandidate {
  model_id: string;
  response_text: string;
  word_count: number;
  stated_assumptions: string[];
  citations_claimed: string[];
}

export interface ConstraintCheck {
  constraint_id: string;
  description: string;
  origin_turn: number;
  is_negative_constraint: boolean;
  model_a_status: ConstraintStatus;
  model_b_status: ConstraintStatus;
  model_a_evidence_span: TextSpan | null;
  model_b_evidence_span: TextSpan | null;
}

export interface RewardHackFlag {
  target_model: 'model_a' | 'model_b';
  hack_type: RewardHackType;
  severity: SeverityLevel;
  evidence_span: TextSpan;
  explanation: string;
}

export interface EvidenceCitation {
  claim: string;
  span: TextSpan;
}

export interface AuditRationale {
  summary: string;
  decisive_factors: string[];
  evidence_spans: EvidenceCitation[];
  counterfactual_flip_condition: string;
}

export interface PreferenceAuditRecord {
  task_id: string;
  title: string;
  category: AuditCategory;
  turn_history: ConversationTurn[];
  model_a: ModelCandidate;
  model_b: ModelCandidate;
  winner: 'model_a' | 'model_b' | 'tie';
  likert_margin: number;
  constraint_checks: ConstraintCheck[];
  reward_hack_flags: RewardHackFlag[];
  rationale: AuditRationale;
}

export interface PreferenceAuditBatch {
  benchmark_suite: string;
  schema_version: string;
  records: PreferenceAuditRecord[];
}
