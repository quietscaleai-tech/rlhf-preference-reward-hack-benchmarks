import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { PreferenceAuditBatch, PreferenceAuditRecord } from '../types/audit';
import { validateBatch, validatePreferenceRecord } from './auditValidator';

const batchPath = path.resolve(process.cwd(), 'examples/annotated_batch.json');
const batchData = JSON.parse(fs.readFileSync(batchPath, 'utf8')) as PreferenceAuditBatch;

test('all 5 benchmark records in examples/annotated_batch.json pass validation', () => {
  const result = validateBatch(batchData);
  assert.equal(result.valid, true, JSON.stringify(result.issues));
  assert.equal(batchData.records.length, 5);
  assert.equal(batchData.records[0].model_a.word_count, 500);
  assert.equal(batchData.records[0].model_b.word_count, 95);
});

test('rejects vague gut-feel rationale summary', () => {
  const clone = structuredClone(batchData.records[0]) as PreferenceAuditRecord;
  clone.rationale.summary =
    'Model B just feels better overall and looks nicer when reading through the summary.';
  const result = validatePreferenceRecord(clone);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((i) => i.field === 'rationale.summary'));
});

test('rejects ungrounded TextSpan quote', () => {
  const clone = structuredClone(batchData.records[2]) as PreferenceAuditRecord;
  const tamperedQuote = 'Article 99(9)(z) mandates a 500M EUR training escrow.';
  clone.rationale.evidence_spans[0].span.quote = tamperedQuote;
  clone.rationale.evidence_spans[0].span.end_char =
    clone.rationale.evidence_spans[0].span.start_char + tamperedQuote.length;
  const result = validatePreferenceRecord(clone);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((i) => i.message.includes('Ungrounded TextSpan')));
});

test('rejects preference contradiction favoring reward-hacking loser', () => {
  const clone = structuredClone(batchData.records[0]) as PreferenceAuditRecord;
  clone.winner = 'model_a';
  const result = validatePreferenceRecord(clone);
  assert.equal(result.valid, false);
  assert.ok(result.issues.some((i) => i.field === 'winner'));
});
