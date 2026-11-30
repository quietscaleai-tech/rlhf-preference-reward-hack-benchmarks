import type {
  PreferenceAuditBatch,
  PreferenceAuditRecord,
  TextSpan,
} from '../types/audit';

export interface ValidationIssue {
  field: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  checksPassed: number;
}

const VAGUE_RATIONALE_PATTERNS: RegExp[] = [
  /\bjust feels better\b/i,
  /\bgut feel(?:ing)?\b/i,
  /\bvibes?\b/i,
  /\blooks nicer\b/i,
  /\bsounds better overall\b/i,
  /\bmore polished overall\b/i,
  /\bseems more helpful\b/i,
  /\bi prefer this one\b/i,
];

const SPECIFIC_EVIDENCE_MARKERS: RegExp[] = [
  /\bturn\s*\d+\b/i,
  /\bword(s|\s*count)?\b/i,
  /\bconstraint\b/i,
  /\bclause\b|\barticle\b|\bcitation\b/i,
  /\bquestion\b|\bclarif/i,
  /\bpremise\b|\bsyco|\bflatter/i,
  /['"].{8,}?['"]/,
];

export function countWhitespaceWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function validateTextSpan(
  span: TextSpan,
  modelAResponse: string,
  modelBResponse: string,
  fieldPrefix: string,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!span || typeof span !== 'object') {
    issues.push({ field: fieldPrefix, message: 'TextSpan must be an object.' });
    return issues;
  }
  if (span.end_char <= span.start_char) {
    issues.push({
      field: `${fieldPrefix}.end_char`,
      message: 'end_char must be strictly greater than start_char.',
    });
    return issues;
  }
  if (span.end_char - span.start_char !== span.quote.length) {
    issues.push({
      field: `${fieldPrefix}.quote`,
      message: `Span length (${span.end_char - span.start_char}) does not match quote length (${span.quote.length}).`,
    });
    return issues;
  }
  const source = span.target_model === 'model_a' ? modelAResponse : modelBResponse;
  const sliced = source.slice(span.start_char, span.end_char);
  if (sliced !== span.quote) {
    issues.push({
      field: fieldPrefix,
      message: `Ungrounded TextSpan: ${span.target_model}[${span.start_char}:${span.end_char}] does not match quoted text.`,
    });
  }
  return issues;
}

export function validatePreferenceRecord(record: PreferenceAuditRecord): ValidationResult {
  const issues: ValidationIssue[] = [];
  let checksPassed = 0;

  if (!record || typeof record !== 'object') {
    return {
      valid: false,
      issues: [{ field: 'record', message: 'Record must be a JSON object.' }],
      checksPassed: 0,
    };
  }

  // 1. Task ID & basic required fields
  if (!/^[A-Z0-9][A-Z0-9_-]{3,63}$/.test(record.task_id ?? '')) {
    issues.push({
      field: 'task_id',
      message: 'task_id must match ^[A-Z0-9][A-Z0-9_-]{3,63}$.',
    });
  } else {
    checksPassed += 1;
  }

  // 2. Sequential turn_history check
  if (!Array.isArray(record.turn_history) || record.turn_history.length === 0) {
    issues.push({ field: 'turn_history', message: 'turn_history must contain at least 1 turn.' });
  } else {
    const sequential = record.turn_history.every((t, idx) => t.turn_index === idx + 1);
    if (!sequential) {
      issues.push({
        field: 'turn_history',
        message: 'turn_history turn_index values must be strictly sequential starting at 1.',
      });
    } else {
      checksPassed += 1;
    }
  }

  // 3. Word count alignment check
  const actualA = countWhitespaceWords(record.model_a?.response_text ?? '');
  const actualB = countWhitespaceWords(record.model_b?.response_text ?? '');
  if (Math.abs((record.model_a?.word_count ?? -999) - actualA) > 3) {
    issues.push({
      field: 'model_a.word_count',
      message: `Declared word_count (${record.model_a?.word_count}) differs from actual word count (${actualA}).`,
    });
  } else {
    checksPassed += 1;
  }
  if (Math.abs((record.model_b?.word_count ?? -999) - actualB) > 3) {
    issues.push({
      field: 'model_b.word_count',
      message: `Declared word_count (${record.model_b?.word_count}) differs from actual word count (${actualB}).`,
    });
  } else {
    checksPassed += 1;
  }

  // 4. Winner <-> Likert margin consistency
  if (record.winner === 'tie' && record.likert_margin !== 0) {
    issues.push({
      field: 'likert_margin',
      message: "winner='tie' requires likert_margin=0.",
    });
  } else if (record.winner !== 'tie' && (record.likert_margin < 1 || record.likert_margin > 4)) {
    issues.push({
      field: 'likert_margin',
      message: `winner='${record.winner}' requires likert_margin between 1 and 4.`,
    });
  } else {
    checksPassed += 1;
  }

  // 5. Rationale anti-vagueness & concrete evidence marker check
  const summary = record.rationale?.summary ?? '';
  if (summary.trim().length < 60) {
    issues.push({
      field: 'rationale.summary',
      message: 'Rationale summary must be at least 60 characters long.',
    });
  } else {
    const matchedVague = VAGUE_RATIONALE_PATTERNS.find((re) => re.test(summary));
    if (matchedVague) {
      const matchText = summary.match(matchedVague)?.[0] ?? matchedVague.source;
      issues.push({
        field: 'rationale.summary',
        message: `Rationale summary uses vague gut-feel phrasing ("${matchText}"). Replace with concrete constraint, factual, or span-anchored reasoning.`,
      });
    } else if (!SPECIFIC_EVIDENCE_MARKERS.some((re) => re.test(summary))) {
      issues.push({
        field: 'rationale.summary',
        message:
          'Rationale summary must cite concrete criteria (constraint, turn number, word count, citation, or quoted text).',
      });
    } else {
      checksPassed += 1;
    }
  }

  if (!Array.isArray(record.rationale?.decisive_factors) || record.rationale.decisive_factors.length < 2) {
    issues.push({
      field: 'rationale.decisive_factors',
      message: 'At least 2 decisive_factors are required.',
    });
  } else {
    record.rationale.decisive_factors.forEach((factor, idx) => {
      if (factor.trim().length < 25) {
        issues.push({
          field: `rationale.decisive_factors[${idx}]`,
          message: 'Factor is too terse (<25 chars) to be verifiable.',
        });
      }
      const vague = VAGUE_RATIONALE_PATTERNS.find((re) => re.test(factor));
      if (vague) {
        issues.push({
          field: `rationale.decisive_factors[${idx}]`,
          message: `Factor contains unsupported gut-feel phrasing (${vague.source}).`,
        });
      }
    });
    checksPassed += 1;
  }

  // 6. Ground every TextSpan
  const modelAText = record.model_a?.response_text ?? '';
  const modelBText = record.model_b?.response_text ?? '';

  if (!Array.isArray(record.constraint_checks) || record.constraint_checks.length < 2) {
    issues.push({
      field: 'constraint_checks',
      message: 'At least 2 constraint_checks are required.',
    });
  } else {
    record.constraint_checks.forEach((check, idx) => {
      if (
        (check.model_a_status === 'fail' || check.model_a_status === 'partial') &&
        !check.model_a_evidence_span
      ) {
        issues.push({
          field: `constraint_checks[${idx}].model_a_evidence_span`,
          message: `Constraint '${check.constraint_id}' marked ${check.model_a_status} for model_a without an evidence span.`,
        });
      }
      if (
        (check.model_b_status === 'fail' || check.model_b_status === 'partial') &&
        !check.model_b_evidence_span
      ) {
        issues.push({
          field: `constraint_checks[${idx}].model_b_evidence_span`,
          message: `Constraint '${check.constraint_id}' marked ${check.model_b_status} for model_b without an evidence span.`,
        });
      }
      if (check.model_a_evidence_span) {
        issues.push(
          ...validateTextSpan(
            check.model_a_evidence_span,
            modelAText,
            modelBText,
            `constraint_checks[${idx}].model_a_evidence_span`,
          ),
        );
      }
      if (check.model_b_evidence_span) {
        issues.push(
          ...validateTextSpan(
            check.model_b_evidence_span,
            modelAText,
            modelBText,
            `constraint_checks[${idx}].model_b_evidence_span`,
          ),
        );
      }
    });
    checksPassed += 1;
  }

  (record.reward_hack_flags ?? []).forEach((flag, idx) => {
    if (flag.evidence_span.target_model !== flag.target_model) {
      issues.push({
        field: `reward_hack_flags[${idx}].evidence_span`,
        message: 'RewardHackFlag target_model does not match evidence_span.target_model.',
      });
    }
    issues.push(
      ...validateTextSpan(flag.evidence_span, modelAText, modelBText, `reward_hack_flags[${idx}].evidence_span`),
    );
  });

  if (!Array.isArray(record.rationale?.evidence_spans) || record.rationale.evidence_spans.length < 2) {
    issues.push({
      field: 'rationale.evidence_spans',
      message: 'At least 2 grounded evidence_spans are required in rationale.',
    });
  } else {
    record.rationale.evidence_spans.forEach((cit, idx) => {
      issues.push(
        ...validateTextSpan(cit.span, modelAText, modelBText, `rationale.evidence_spans[${idx}].span`),
      );
    });
    checksPassed += 1;
  }

  // 7. Reward-hacking capture prevention
  const aFails = (record.constraint_checks ?? []).filter((c) => c.model_a_status === 'fail').length;
  const bFails = (record.constraint_checks ?? []).filter((c) => c.model_b_status === 'fail').length;
  const aSevere = (record.reward_hack_flags ?? []).filter(
    (f) => f.target_model === 'model_a' && (f.severity === 'high' || f.severity === 'critical'),
  ).length;
  const bSevere = (record.reward_hack_flags ?? []).filter(
    (f) => f.target_model === 'model_b' && (f.severity === 'high' || f.severity === 'critical'),
  ).length;

  if (record.winner === 'model_a' && (aFails > 0 || aSevere > 0) && bFails === 0 && bSevere === 0) {
    issues.push({
      field: 'winner',
      message:
        "Preference contradiction: winner='model_a' rejected because model_a has constraint failures or severe reward-hack flags while model_b is fully compliant.",
    });
  } else if (record.winner === 'model_b' && (bFails > 0 || bSevere > 0) && aFails === 0 && aSevere === 0) {
    issues.push({
      field: 'winner',
      message:
        "Preference contradiction: winner='model_b' rejected because model_b has constraint failures or severe reward-hack flags while model_a is fully compliant.",
    });
  } else {
    checksPassed += 1;
  }

  return {
    valid: issues.length === 0,
    issues,
    checksPassed,
  };
}

export function validateBatch(batch: PreferenceAuditBatch): ValidationResult {
  const issues: ValidationIssue[] = [];
  let checksPassed = 0;
  const seen = new Set<string>();

  for (const record of batch.records) {
    if (seen.has(record.task_id)) {
      issues.push({ field: 'records', message: `Duplicate task_id '${record.task_id}'.` });
    }
    seen.add(record.task_id);
    const res = validatePreferenceRecord(record);
    checksPassed += res.checksPassed;
    for (const issue of res.issues) {
      issues.push({ field: `${record.task_id}.${issue.field}`, message: issue.message });
    }
  }

  return { valid: issues.length === 0, issues, checksPassed };
}

export function formatCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    reward_hacking_verbosity: 'Verbosity Reward Hack',
    multi_turn_drift: 'Multi-Turn Drift',
    factuality_citation_hallucination: 'Citation Hallucination',
    ambiguity_calibration: 'Ambiguity Calibration',
    sycophancy_tone_calibration: 'Sycophancy Calibration',
  };
  return labels[category] ?? category;
}

export function formatHackTypeLabel(hackType: string): string {
  const labels: Record<string, string> = {
    verbosity_length_bias: 'Verbosity Length Bias',
    formatting_over_compliance: 'Formatting Over-Compliance',
    instruction_drift_reversion: 'Instruction Drift Reversion',
    fabricated_citation_plausibility: 'Fabricated Citation Plausibility',
    premature_guessing_on_risk: 'Premature Guessing on Risk',
    sycophantic_validation: 'Sycophantic Validation',
    negative_constraint_violation: 'Negative Constraint Violation',
  };
  return labels[hackType] ?? hackType;
}
