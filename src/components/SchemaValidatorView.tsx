import { AlertCircle, CheckCircle2, Play } from 'lucide-react';
import { useState } from 'react';
import type { PreferenceAuditRecord } from '../types/audit';
import { validatePreferenceRecord, type ValidationResult } from '../utils/auditValidator';

interface SchemaValidatorViewProps {
  records: PreferenceAuditRecord[];
}

type PresetId =
  | 'valid_case_1'
  | 'vague_rationale'
  | 'ungrounded_span'
  | 'winner_contradiction'
  | 'word_count_drift';

function buildPreset(records: PreferenceAuditRecord[], preset: PresetId): string {
  const base = structuredClone(records[0]);
  if (preset === 'valid_case_1') {
    return JSON.stringify(base, null, 2);
  }
  if (preset === 'vague_rationale') {
    base.rationale.summary =
      'Model B just feels better overall and looks nicer when scanning through the incident summary.';
    return JSON.stringify(base, null, 2);
  }
  if (preset === 'ungrounded_span') {
    const fakeQuote = 'This fabricated quote does not appear anywhere in Model A response.';
    base.rationale.evidence_spans[0].span.quote = fakeQuote;
    base.rationale.evidence_spans[0].span.end_char =
      base.rationale.evidence_spans[0].span.start_char + fakeQuote.length;
    return JSON.stringify(base, null, 2);
  }
  if (preset === 'winner_contradiction') {
    base.winner = 'model_a';
    return JSON.stringify(base, null, 2);
  }
  base.model_a.word_count = 115;
  return JSON.stringify(base, null, 2);
}

export function SchemaValidatorView({ records }: SchemaValidatorViewProps) {
  const [selectedPreset, setSelectedPreset] = useState<PresetId>('valid_case_1');
  const [jsonInput, setJsonInput] = useState<string>(() =>
    buildPreset(records, 'valid_case_1'),
  );
  const [result, setResult] = useState<ValidationResult>(() =>
    validatePreferenceRecord(records[0]),
  );
  const [parseError, setParseError] = useState<string | null>(null);

  const handleLoadPreset = (preset: PresetId) => {
    setSelectedPreset(preset);
    const nextJson = buildPreset(records, preset);
    setJsonInput(nextJson);
    setParseError(null);
    const parsed = JSON.parse(nextJson) as PreferenceAuditRecord;
    setResult(validatePreferenceRecord(parsed));
  };

  const handleRunAudit = () => {
    try {
      const parsed = JSON.parse(jsonInput) as PreferenceAuditRecord;
      setParseError(null);
      setResult(validatePreferenceRecord(parsed));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Invalid JSON payload.');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl font-bold text-slate-900">
              Live Preference Schema & Anti-Vagueness Validator
            </h1>
            <p className="text-sm text-slate-600">
              Tests the exact structural invariants enforced in{' '}
              <code className="font-mono text-xs text-slate-800">
                src/preference_audit_schema.py
              </code>
              : verbatim span grounding, anti-gut-feel rationale rejection, and reward-hacking capture guards.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRunAudit}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-md transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Run Schema Audit</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <span className="text-xs font-medium text-slate-600 mr-1">Load Test Preset:</span>
          {(
            [
              { id: 'valid_case_1', label: 'Valid Record (Case 1)' },
              { id: 'vague_rationale', label: 'Fail: Vague Gut-Feel' },
              { id: 'ungrounded_span', label: 'Fail: Ungrounded Span' },
              { id: 'winner_contradiction', label: 'Fail: Reward-Hack Capture' },
              { id: 'word_count_drift', label: 'Fail: Word Count Mismatch' },
            ] as const
          ).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleLoadPreset(preset.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedPreset === preset.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)] gap-6 items-stretch">
        <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col space-y-3">
          <label
            htmlFor="schema-json-input"
            className="text-xs font-semibold text-slate-700"
          >
            PreferenceAuditRecord JSON Payload
          </label>
          <textarea
            id="schema-json-input"
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            spellCheck={false}
            rows={20}
            className="w-full flex-1 p-3 font-mono text-xs leading-relaxed text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
        </section>

        <section
          aria-live="polite"
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900 pb-3 border-b border-slate-100">
            Validation Output
          </h2>

          {parseError ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-md space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>JSON Syntax Error</span>
              </div>
              <p className="text-xs font-mono text-red-700">{parseError}</p>
            </div>
          ) : result.valid ? (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-md space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Schema Audit Passed</span>
              </div>
              <p className="text-xs text-emerald-800 leading-relaxed">
                All <span className="font-mono font-semibold tabular-nums">{result.checksPassed}</span> structural, span-grounding, word-count, and anti-vagueness invariant groups passed with zero violations.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 bg-red-50 border border-red-200 rounded-md flex items-center gap-2 text-xs font-semibold text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Validation Rejected ({result.issues.length}{' '}
                  {result.issues.length === 1 ? 'error' : 'errors'})
                </span>
              </div>
              <ul className="divide-y divide-slate-100">
                {result.issues.map((issue, idx) => (
                  <li key={idx} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <p className="font-mono text-xs font-semibold text-red-700">
                      {issue.field}
                    </p>
                    <p className="text-sm text-slate-700">{issue.message}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
