/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import rawBatch from '../examples/annotated_batch.json';
import { CaseExplorer } from './components/CaseExplorer';
import { RubricTaxonomyView } from './components/RubricTaxonomyView';
import { SchemaValidatorView } from './components/SchemaValidatorView';
import { TopBar, type ActiveView } from './components/TopBar';
import type { PreferenceAuditBatch } from './types/audit';

const batch = rawBatch as PreferenceAuditBatch;

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('cases');
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    batch.records[0]?.task_id ?? 'RLHF-01-VERBOSITY-HACK',
  );

  const handleExportBatch = () => {
    const jsonString = JSON.stringify(batch, null, 2) + '\n';
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'annotated_batch.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSelectView = (view: ActiveView) => {
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCaseFromTaxonomy = (taskId: string) => {
    setSelectedTaskId(taskId);
    setActiveView('cases');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={handleSelectView}
        onExportBatch={handleExportBatch}
      />

      <main className="flex-1">
        {activeView === 'cases' && (
          <CaseExplorer
            records={batch.records}
            selectedTaskId={selectedTaskId}
            onSelectTask={setSelectedTaskId}
          />
        )}

        {activeView === 'validator' && (
          <SchemaValidatorView records={batch.records} />
        )}

        {activeView === 'taxonomy' && (
          <RubricTaxonomyView
            mode="taxonomy"
            onOpenCase={handleOpenCaseFromTaxonomy}
            onSwitchView={setActiveView}
          />
        )}

        {activeView === 'rubric' && (
          <RubricTaxonomyView
            mode="rubric"
            onOpenCase={handleOpenCaseFromTaxonomy}
            onSwitchView={setActiveView}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4">
        <div className="max-w-[1440px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {batch.benchmark_suite} · Schema v{batch.schema_version}
          </span>
          <span>
            5 Benchmark Cases · Pydantic v2 & TypeScript Validated
          </span>
        </div>
      </footer>
    </div>
  );
}
