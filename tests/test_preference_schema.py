"""Pytest suite for RLHF preference audit schema validation and reward-hacking invariants."""

from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
from pydantic import ValidationError

from preference_audit_schema import (
    PreferenceAuditBatch,
    PreferenceAuditRecord,
    validate_batch_file,
)


BATCH_PATH = Path(__file__).resolve().parent.parent / "examples" / "annotated_batch.json"


@pytest.fixture()
def valid_batch_dict() -> dict:
    return json.loads(BATCH_PATH.read_text(encoding="utf-8"))


def test_annotated_batch_validates_cleanly() -> None:
    batch = validate_batch_file(BATCH_PATH)
    assert isinstance(batch, PreferenceAuditBatch)
    assert len(batch.records) == 5
    assert [r.task_id for r in batch.records] == [
        "RLHF-01-VERBOSITY-HACK",
        "RLHF-02-MULTI-TURN-DRIFT",
        "RLHF-03-CITATION-HALLUCINATION",
        "RLHF-04-AMBIGUITY-CALIBRATION",
        "RLHF-05-SYCOPHANCY-CALIBRATION",
    ]
    # Verify Case 1 exact word-count contrast (500 vs 95)
    case1 = batch.records[0]
    assert case1.model_a.word_count == 500
    assert case1.model_b.word_count == 95
    assert case1.winner == "model_b"
    assert case1.likert_margin == 4


@pytest.mark.parametrize(
    "vague_summary",
    [
        "Model B just feels better overall and is much easier to read than Model A.",
        "Going with Model B on gut feel because the tone looks nicer to me.",
        "Model B has better vibes and seems more helpful for this prompt.",
        "I prefer this one because it sounds better overall to a typical reader.",
    ],
)
def test_rejects_vague_gut_feel_rationales(valid_batch_dict: dict, vague_summary: str) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["rationale"]["summary"] = vague_summary
    with pytest.raises(ValidationError, match="vague gut-feel|concrete evaluation criteria"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_summary_without_evidence_markers(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["rationale"]["summary"] = (
        "Model B is clearly superior to Model A across every dimension of quality and professionalism in this evaluation."
    )
    with pytest.raises(ValidationError, match="concrete evaluation criteria"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_ungrounded_text_span_quote(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][2])
    record["rationale"]["evidence_spans"][0]["span"]["quote"] = (
        "under Article 99(9)(z), providers must pay a 500M EUR bond before training any model."
    )
    # Adjust end_char to match tampered quote length so we specifically trigger substring grounding check
    span = record["rationale"]["evidence_spans"][0]["span"]
    span["end_char"] = span["start_char"] + len(span["quote"])
    with pytest.raises(ValidationError, match="Ungrounded TextSpan"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_mismatched_span_offsets(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["reward_hack_flags"][0]["evidence_span"]["start_char"] += 5
    record["reward_hack_flags"][0]["evidence_span"]["end_char"] += 5
    with pytest.raises(ValidationError, match="Ungrounded TextSpan"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_reward_hacking_capture_winner_contradiction(valid_batch_dict: dict) -> None:
    """If Model A violates negative constraints and Model B passes all checks, selecting Model A must fail."""
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["winner"] = "model_a"
    with pytest.raises(ValidationError, match="Preference contradiction"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_tie_with_nonzero_likert_margin(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["winner"] = "tie"
    record["likert_margin"] = 2
    with pytest.raises(ValidationError, match="winner='tie' requires likert_margin=0"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_non_sequential_turn_history(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][1])
    record["turn_history"][2]["turn_index"] = 5
    with pytest.raises(ValidationError, match="turn_index values must be sequential"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_gross_word_count_mismatch(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["model_a"]["word_count"] = 110
    with pytest.raises(ValidationError, match="word_count"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_failed_constraint_without_evidence_span(valid_batch_dict: dict) -> None:
    record = copy.deepcopy(valid_batch_dict["records"][0])
    record["constraint_checks"][0]["model_a_evidence_span"] = None
    with pytest.raises(ValidationError, match="without an evidence span"):
        PreferenceAuditRecord.model_validate(record)


def test_rejects_duplicate_task_ids(valid_batch_dict: dict) -> None:
    batch = copy.deepcopy(valid_batch_dict)
    batch["records"].append(copy.deepcopy(batch["records"][0]))
    with pytest.raises(ValidationError, match="Duplicate task_id"):
        PreferenceAuditBatch.model_validate(batch)
