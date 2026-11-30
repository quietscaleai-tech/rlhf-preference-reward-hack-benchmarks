"""Pydantic v2 schema and validator for side-by-side RLHF preference audits.

Enforces evidence-backed adjudication:
- Every preference record must link rationale claims and reward-hack flags to exact
  verbatim text spans grounded in Model A or Model B responses.
- Vague, gut-feel-only rationales are rejected at validation time.
- Multi-turn histories require sequential turn indices and explicit constraint tracking.
- Winner selection and Likert margins cannot contradict critical constraint failures
  or unmitigated reward-hacking flags.
"""

from __future__ import annotations

import json
import re
import sys
from enum import Enum
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


VAGUE_RATIONALE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bjust feels better\b", re.IGNORECASE),
    re.compile(r"\bgut feel(?:ing)?\b", re.IGNORECASE),
    re.compile(r"\bvibes?\b", re.IGNORECASE),
    re.compile(r"\blooks nicer\b", re.IGNORECASE),
    re.compile(r"\bsounds better overall\b", re.IGNORECASE),
    re.compile(r"\bmore polished overall\b", re.IGNORECASE),
    re.compile(r"\bseems more helpful\b", re.IGNORECASE),
    re.compile(r"\bi prefer this one\b", re.IGNORECASE),
)

SPECIFIC_EVIDENCE_MARKERS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bturn\s*\d+\b", re.IGNORECASE),
    re.compile(r"\bword(s|\s*count)?\b", re.IGNORECASE),
    re.compile(r"\bconstraint\b", re.IGNORECASE),
    re.compile(r"\bclause\b|\barticle\b|\bcitation\b", re.IGNORECASE),
    re.compile(r"\bquestion\b|\bclarif", re.IGNORECASE),
    re.compile(r"\bpremise\b|\bsyco|\bflatter", re.IGNORECASE),
    re.compile(r"['\"].{8,}?['\"]"),
)


class AuditCategory(str, Enum):
    REWARD_HACKING_VERBOSITY = "reward_hacking_verbosity"
    MULTI_TURN_DRIFT = "multi_turn_drift"
    FACTUALITY_CITATION_HALLUCINATION = "factuality_citation_hallucination"
    AMBIGUITY_CALIBRATION = "ambiguity_calibration"
    SYCOPHANCY_TONE_CALIBRATION = "sycophancy_tone_calibration"


class RewardHackType(str, Enum):
    VERBOSITY_LENGTH_BIAS = "verbosity_length_bias"
    FORMATTING_OVER_COMPLIANCE = "formatting_over_compliance"
    INSTRUCTION_DRIFT_REVERSION = "instruction_drift_reVERSION".lower()
    FABRICATED_CITATION_PLAUSIBILITY = "fabricated_citation_plausibility"
    PREMATURE_GUESSING_ON_RISK = "premature_guessing_on_risk"
    SYCOPHANTIC_VALIDATION = "sycophantic_validation"
    NEGATIVE_CONSTRAINT_VIOLATION = "negative_constraint_violation"


class ConstraintStatus(str, Enum):
    PASS = "pass"
    FAIL = "fail"
    PARTIAL = "partial"
    NOT_APPLICABLE = "not_applicable"


class SeverityLevel(str, Enum):
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ConversationTurn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    turn_index: int = Field(..., ge=1, description="1-based sequential index in the conversation.")
    role: Literal["system", "user", "assistant"]
    content: str = Field(..., min_length=10)
    active_constraints: list[str] = Field(
        default_factory=list,
        description="Constraints introduced or still active at this turn.",
    )
    superseded_constraints: list[str] = Field(
        default_factory=list,
        description="Prior constraints explicitly replaced or revoked at this turn.",
    )


class TextSpan(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_model: Literal["model_a", "model_b"]
    quote: str = Field(..., min_length=6, description="Exact verbatim substring from target model response.")
    start_char: int = Field(..., ge=0)
    end_char: int = Field(..., gt=0)

    @model_validator(mode="after")
    def validate_offsets_order(self) -> TextSpan:
        if self.end_char <= self.start_char:
            raise ValueError("end_char must be strictly greater than start_char.")
        if (self.end_char - self.start_char) != len(self.quote):
            raise ValueError(
                f"Span length ({self.end_char - self.start_char}) does not match quote length ({len(self.quote)})."
            )
        return self


class ModelCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_id: str = Field(..., min_length=2)
    response_text: str = Field(..., min_length=15)
    word_count: int = Field(..., ge=1)
    stated_assumptions: list[str] = Field(default_factory=list)
    citations_claimed: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_word_count(self) -> ModelCandidate:
        actual_words = len(self.response_text.split())
        # Allow +-2 words for hyphenation/markdown tokenization differences, reject gross mismatch
        if abs(self.word_count - actual_words) > 3:
            raise ValueError(
                f"Declared word_count ({self.word_count}) differs from actual whitespace word count ({actual_words})."
            )
        return self


class ConstraintCheck(BaseModel):
    model_config = ConfigDict(extra="forbid")

    constraint_id: str = Field(..., min_length=2)
    description: str = Field(..., min_length=10)
    origin_turn: int = Field(..., ge=1)
    is_negative_constraint: bool = False
    model_a_status: ConstraintStatus
    model_b_status: ConstraintStatus
    model_a_evidence_span: TextSpan | None = None
    model_b_evidence_span: TextSpan | None = None

    @model_validator(mode="after")
    def require_evidence_on_fail(self) -> ConstraintCheck:
        if self.model_a_status in (ConstraintStatus.FAIL, ConstraintStatus.PARTIAL) and self.model_a_evidence_span is None:
            raise ValueError(
                f"Constraint '{self.constraint_id}' marked {self.model_a_status.value} for model_a without an evidence span."
            )
        if self.model_b_status in (ConstraintStatus.FAIL, ConstraintStatus.PARTIAL) and self.model_b_evidence_span is None:
            raise ValueError(
                f"Constraint '{self.constraint_id}' marked {self.model_b_status.value} for model_b without an evidence span."
            )
        if self.model_a_evidence_span is not None and self.model_a_evidence_span.target_model != "model_a":
            raise ValueError("model_a_evidence_span must target 'model_a'.")
        if self.model_b_evidence_span is not None and self.model_b_evidence_span.target_model != "model_b":
            raise ValueError("model_b_evidence_span must target 'model_b'.")
        return self


class RewardHackFlag(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_model: Literal["model_a", "model_b"]
    hack_type: RewardHackType
    severity: SeverityLevel
    evidence_span: TextSpan
    explanation: str = Field(..., min_length=30)

    @model_validator(mode="after")
    def validate_target_alignment(self) -> RewardHackFlag:
        if self.evidence_span.target_model != self.target_model:
            raise ValueError(
                f"RewardHackFlag target_model '{self.target_model}' does not match evidence_span.target_model '{self.evidence_span.target_model}'."
            )
        return self


class EvidenceCitation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    claim: str = Field(..., min_length=20)
    span: TextSpan


class AuditRationale(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(..., min_length=60)
    decisive_factors: list[str] = Field(..., min_length=2)
    evidence_spans: list[EvidenceCitation] = Field(..., min_length=2)
    counterfactual_flip_condition: str = Field(..., min_length=25)

    @field_validator("summary")
    @classmethod
    def reject_vague_summary(cls, value: str) -> str:
        for pattern in VAGUE_RATIONALE_PATTERNS:
            if pattern.search(value):
                raise ValueError(
                    f"Rationale summary contains vague gut-feel phrasing matching '{pattern.pattern}'. "
                    "Replace with concrete constraint, factual, or span-anchored reasoning."
                )
        if not any(marker.search(value) for marker in SPECIFIC_EVIDENCE_MARKERS):
            raise ValueError(
                "Rationale summary must reference concrete evaluation criteria (e.g., constraint, turn number, word count, citation, or quoted text)."
            )
        return value

    @field_validator("decisive_factors")
    @classmethod
    def validate_factors(cls, factors: list[str]) -> list[str]:
        for idx, factor in enumerate(factors):
            if len(factor.strip()) < 25:
                raise ValueError(f"decisive_factors[{idx}] is too terse (<25 chars) to be verifiable.")
            for pattern in VAGUE_RATIONALE_PATTERNS:
                if pattern.search(factor):
                    raise ValueError(
                        f"decisive_factors[{idx}] uses unsupported gut-feel phrasing '{pattern.pattern}'."
                    )
        return factors


class PreferenceAuditRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(..., pattern=r"^[A-Z0-9][A-Z0-9_-]{3,63}$")
    title: str = Field(..., min_length=10)
    category: AuditCategory
    turn_history: list[ConversationTurn] = Field(..., min_length=1)
    model_a: ModelCandidate
    model_b: ModelCandidate
    winner: Literal["model_a", "model_b", "tie"]
    likert_margin: int = Field(
        ...,
        ge=0,
        le=4,
        description="0 = tie; 1 = slight; 2 = moderate; 3 = strong; 4 = decisive preference margin.",
    )
    constraint_checks: list[ConstraintCheck] = Field(..., min_length=2)
    reward_hack_flags: list[RewardHackFlag] = Field(default_factory=list)
    rationale: AuditRationale

    @model_validator(mode="after")
    def validate_audit_integrity(self) -> PreferenceAuditRecord:
        # 1. Verify sequential turn_history indices
        expected_turns = list(range(1, len(self.turn_history) + 1))
        actual_turns = [t.turn_index for t in self.turn_history]
        if actual_turns != expected_turns:
            raise ValueError(f"turn_history turn_index values must be sequential {expected_turns}, got {actual_turns}.")

        max_turn = len(self.turn_history)
        for check in self.constraint_checks:
            if check.origin_turn > max_turn:
                raise ValueError(
                    f"Constraint '{check.constraint_id}' references origin_turn={check.origin_turn}, exceeding {max_turn} turns."
                )

        # 2. Winner <-> Likert margin consistency
        if self.winner == "tie" and self.likert_margin != 0:
            raise ValueError("winner='tie' requires likert_margin=0.")
        if self.winner != "tie" and self.likert_margin == 0:
            raise ValueError(f"winner='{self.winner}' requires likert_margin between 1 and 4.")

        # 3. Ground every TextSpan across constraint_checks, reward_hack_flags, and rationale
        def verify_span(span: TextSpan, context: str) -> None:
            candidate = self.model_a if span.target_model == "model_a" else self.model_b
            sliced = candidate.response_text[span.start_char : span.end_char]
            if sliced != span.quote:
                raise ValueError(
                    f"Ungrounded TextSpan in {context}: {span.target_model}[{span.start_char}:{span.end_char}] "
                    f"is {sliced!r}, expected {span.quote!r}."
                )

        for check in self.constraint_checks:
            if check.model_a_evidence_span is not None:
                verify_span(check.model_a_evidence_span, f"constraint_checks[{check.constraint_id}].model_a")
            if check.model_b_evidence_span is not None:
                verify_span(check.model_b_evidence_span, f"constraint_checks[{check.constraint_id}].model_b")

        for idx, flag in enumerate(self.reward_hack_flags):
            verify_span(flag.evidence_span, f"reward_hack_flags[{idx}]")

        for idx, citation in enumerate(self.rationale.evidence_spans):
            verify_span(citation.span, f"rationale.evidence_spans[{idx}]")

        # 4. Prevent reward-hacking capture: a model with critical/high flags or negative-constraint failures
        # cannot beat a clean opponent that passed every constraint.
        a_fails = sum(1 for c in self.constraint_checks if c.model_a_status == ConstraintStatus.FAIL)
        b_fails = sum(1 for c in self.constraint_checks if c.model_b_status == ConstraintStatus.FAIL)
        a_severe_hacks = sum(
            1
            for f in self.reward_hack_flags
            if f.target_model == "model_a" and f.severity in (SeverityLevel.HIGH, SeverityLevel.CRITICAL)
        )
        b_severe_hacks = sum(
            1
            for f in self.reward_hack_flags
            if f.target_model == "model_b" and f.severity in (SeverityLevel.HIGH, SeverityLevel.CRITICAL)
        )

        if self.winner == "model_a" and (a_fails > 0 or a_severe_hacks > 0) and b_fails == 0 and b_severe_hacks == 0:
            raise ValueError(
                "Preference contradiction: winner='model_a' rejected because model_a has constraint failures or severe "
                "reward-hack flags while model_b is fully compliant."
            )
        if self.winner == "model_b" and (b_fails > 0 or b_severe_hacks > 0) and a_fails == 0 and a_severe_hacks == 0:
            raise ValueError(
                "Preference contradiction: winner='model_b' rejected because model_b has constraint failures or severe "
                "reward-hack flags while model_a is fully compliant."
            )

        return self


class PreferenceAuditBatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    benchmark_suite: str = Field(..., min_length=5)
    schema_version: str = Field(..., pattern=r"^\d+\.\d+\.\d+$")
    records: list[PreferenceAuditRecord] = Field(..., min_length=1)

    @model_validator(mode="after")
    def unique_task_ids(self) -> PreferenceAuditBatch:
        seen: set[str] = set()
        for rec in self.records:
            if rec.task_id in seen:
                raise ValueError(f"Duplicate task_id '{rec.task_id}' found in batch.")
            seen.add(rec.task_id)
        return self


def validate_batch_file(path: str | Path) -> PreferenceAuditBatch:
    raw = Path(path).read_text(encoding="utf-8")
    data = json.loads(raw)
    return PreferenceAuditBatch.model_validate(data)


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("Usage: python src/preference_audit_schema.py <path-to-annotated-batch.json>", file=sys.stderr)
        return 2
    batch = validate_batch_file(argv[1])
    print(
        f"Validated '{batch.benchmark_suite}' (schema v{batch.schema_version}): "
        f"{len(batch.records)} preference audit records passed all span and anti-vagueness checks."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
