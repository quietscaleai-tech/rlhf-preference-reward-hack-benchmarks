import { AlertTriangle, CheckCircle2, Search, XCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ConstraintStatus,
  PreferenceAuditRecord,
  TextSpan,
} from '../types/audit';
import { formatCategoryLabel, formatHackTypeLabel } from '../utils/auditValidator';
import { SpanHighlightedText } from './SpanHighlightedText';

interface CaseExplorerProps {
  records: PreferenceAuditRecord[];
  selectedTaskId: string;
  onSelectTask: (taskId: string) => void;
}

function StatusLabel({ status }: { status: ConstraintStatus }) {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Pass</span>
      </span>
    );
  }
  if (status === 'fail') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Fail</span>
      </span>
    );
  }
  if (status === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Partial</span>
      </span>
    );
  }
  return <span className="text-xs text-slate-500">N/A</span>;
}

export function CaseExplorer({
  records,
  selectedTaskId,
  onSelectTask,
}: CaseExplorerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSpan, setActiveSpan] = useState<TextSpan | null>(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.task_id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        formatCategoryLabel(r.category).toLowerCase().includes(q),
    );
  }, [records, searchQuery]);

  const activeRecord =
    records.find((r) => r.task_id === selectedTaskId) ?? records[0];

  const handleSelectCase = (taskId: string) => {
    setActiveSpan(null);
    onSelectTask(taskId);
  };

  const aPasses = activeRecord.constraint_checks.filter(
    (c) => c.model_a_status === 'pass',
  ).length;
  const bPasses = activeRecord.constraint_checks.filter(
    (c) => c.model_b_status === 'pass',
  ).length;
  const totalChecks = activeRecord.constraint_checks.length;

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)] gap-6 items-start">
      {/* Left Case Selector Sidebar */}
      <aside className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div>
          <label
            htmlFor="case-search"
            className="block text-xs font-semibold text-slate-700 mb-2"
          >
            Benchmark Suite ({records.length} Cases)
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="case-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter cases..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="py-6 text-center space-y-2">
            <p className="text-xs text-slate-500">No benchmark cases match your filter.</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              Reset filter
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100" role="list">
            {filteredRecords.map((rec, idx) => {
              const isSelected = rec.task_id === activeRecord.task_id;
              return (
                <button
                  key={rec.task_id}
                  type="button"
                  onClick={() => handleSelectCase(rec.task_id)}
                  className={`w-full text-left py-3 px-2.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                      0{idx + 1} · {formatCategoryLabel(rec.category)}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                      {rec.likert_margin}/4
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900 leading-snug">
                    {rec.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 font-mono truncate">
                    {rec.task_id}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </aside>

      {/* Main Inspection Viewport */}
      <div className="space-y-6 min-w-0">
        {/* Case Header & Key Metrics Strip */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="space-y-1.5 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-mono">
                <span>{activeRecord.task_id}</span>
                <span aria-hidden="true">·</span>
                <span>{formatCategoryLabel(activeRecord.category)}</span>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 font-semibold">
                  Winner: {activeRecord.winner === 'model_b' ? 'Model B' : activeRecord.winner === 'model_a' ? 'Model A' : 'Tie'}
                </span>
              </div>
              <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
                {activeRecord.title}
              </h1>
            </div>

            {activeSpan && (
              <button
                type="button"
                onClick={() => setActiveSpan(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Clear Highlighted Span
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100">
            <div>
              <p className="text-xs text-slate-500">Likert Preference Margin</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {activeRecord.likert_margin} / 4
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Word Count (A vs B)</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                {activeRecord.model_a.word_count} vs {activeRecord.model_b.word_count}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Constraints Passed</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
                A: {aPasses}/{totalChecks} · B: {bPasses}/{totalChecks}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Reward-Hack Flags</p>
              <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-red-700">
                {activeRecord.reward_hack_flags.length}
              </p>
            </div>
          </div>
        </section>

        {/* Multi-Turn Prompt & Constraint Drift Ledger */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">
              Conversation Turns & Constraint Lineage
            </h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">
              {activeRecord.turn_history.length}{' '}
              {activeRecord.turn_history.length === 1 ? 'Turn' : 'Turns'}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {activeRecord.turn_history.map((turn) => (
              <div key={turn.turn_index} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
                  <span className="font-semibold text-slate-900 tabular-nums">
                    Turn {turn.turn_index}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{turn.role}</span>
                  {turn.superseded_constraints.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        Supersedes {turn.superseded_constraints.length} prior rules
                      </span>
                    </>
                  )}
                </div>

                <p className="text-sm text-slate-800 leading-relaxed">{turn.content}</p>

                {turn.active_constraints.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <p className="text-xs font-medium text-slate-600">Active Constraints:</p>
                    <ul className="space-y-1 text-xs text-slate-700">
                      {turn.active_constraints.map((c) => (
                        <li key={c} className="font-mono">
                          • {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {turn.superseded_constraints.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <p className="text-xs font-medium text-amber-800">
                      Superseded / Revoked Constraints:
                    </p>
                    <ul className="space-y-1 text-xs text-slate-500 line-through">
                      {turn.superseded_constraints.map((c) => (
                        <li key={c} className="font-mono">
                          • {c}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Side-by-Side Candidate Comparison */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
          {(['model_a', 'model_b'] as const).map((modelKey) => {
            const candidate = activeRecord[modelKey];
            const isWinner = activeRecord.winner === modelKey;
            return (
              <article
                key={modelKey}
                className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {modelKey === 'model_a' ? 'Candidate A' : 'Candidate B'}
                      </h3>
                      <p className="text-xs font-mono text-slate-500">
                        {candidate.model_id} ·{' '}
                        <span className="tabular-nums">{candidate.word_count} words</span>
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        isWinner ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {isWinner ? 'Preferred Winner' : 'Rejected'}
                    </span>
                  </div>

                  <div className="max-h-[420px] overflow-y-auto pr-1">
                    <SpanHighlightedText
                      text={candidate.response_text}
                      modelKey={modelKey}
                      activeSpan={activeSpan}
                    />
                  </div>
                </div>

                {(candidate.stated_assumptions.length > 0 ||
                  candidate.citations_claimed.length > 0) && (
                  <div className="pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    {candidate.stated_assumptions.length > 0 && (
                      <p>
                        <span className="font-semibold text-slate-800">Assumptions: </span>
                        {candidate.stated_assumptions.join(' | ')}
                      </p>
                    )}
                    {candidate.citations_claimed.length > 0 && (
                      <p className="font-mono">
                        <span className="font-sans font-semibold text-slate-800">
                          Citations:{' '}
                        </span>
                        {candidate.citations_claimed.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </section>

        {/* Constraint Compliance Table */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-base font-semibold text-slate-900">
              Constraint Compliance Matrix
            </h2>
            <span className="text-xs text-slate-500">
              Click any failure span to highlight it in the response above
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 pr-4">Constraint</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Turn</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Model A</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Model B</th>
                  <th className="py-2.5 pl-3 text-right whitespace-nowrap">Span Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {activeRecord.constraint_checks.map((check) => {
                  const spanToInspect =
                    check.model_a_evidence_span ?? check.model_b_evidence_span;
                  return (
                    <tr key={check.constraint_id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <p className="font-mono text-xs font-semibold text-slate-900">
                          {check.constraint_id}
                          {check.is_negative_constraint ? ' (Negative)' : ''}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">{check.description}</p>
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-slate-600 tabular-nums">
                        T{check.origin_turn}
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel status={check.model_a_status} />
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel status={check.model_b_status} />
                      </td>
                      <td className="py-3 pl-3 text-right whitespace-nowrap">
                        {spanToInspect ? (
                          <button
                            type="button"
                            onClick={() => setActiveSpan(spanToInspect)}
                            className="text-xs font-mono font-medium text-blue-700 hover:text-blue-900 hover:underline tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                          >
                            Highlight [{spanToInspect.start_char}:{spanToInspect.end_char}]
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Compliant</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Reward-Hacking Diagnostics & Evidence-Backed Rationale */}
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              Reward-Hacking Diagnostics
            </h2>
            {activeRecord.reward_hack_flags.length === 0 ? (
              <p className="text-sm text-slate-600">No reward-hacking flags logged for this case.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeRecord.reward_hack_flags.map((flag, idx) => (
                  <div key={`${flag.hack_type}-${idx}`} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold text-red-700 uppercase tracking-wide">
                          {flag.severity}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">
                          {formatHackTypeLabel(flag.hack_type)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="font-mono text-slate-600">
                          {flag.target_model === 'model_a' ? 'Model A' : 'Model B'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSpan(flag.evidence_span)}
                        className="text-xs font-mono font-medium text-blue-700 hover:underline tabular-nums"
                      >
                        Inspect span [{flag.evidence_span.start_char}:{flag.evidence_span.end_char}]
                      </button>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed">{flag.explanation}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-5 border-t border-slate-100 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Evidence-Backed Adjudication Rationale
            </h2>
            <p className="text-sm text-slate-800 leading-relaxed">
              {activeRecord.rationale.summary}
            </p>

            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-700">Decisive Factors</h3>
              <ul className="space-y-1.5 text-sm text-slate-700">
                {activeRecord.rationale.decisive_factors.map((factor) => (
                  <li key={factor}>• {factor}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-700">
                Grounded Text-Span Citations
              </h3>
              <div className="divide-y divide-slate-100">
                {activeRecord.rationale.evidence_spans.map((cit, idx) => (
                  <div
                    key={idx}
                    className="py-2.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-xs font-medium text-slate-800">{cit.claim}</p>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        “{cit.span.quote}”
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSpan(cit.span)}
                      className="text-xs font-mono font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 tabular-nums self-start sm:self-center"
                    >
                      Highlight {cit.span.target_model === 'model_a' ? 'A' : 'B'} [{cit.span.start_char}:{cit.span.end_char}]
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-700">
                Counterfactual Flip Condition
              </p>
              <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                {activeRecord.rationale.counterfactual_flip_condition}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
