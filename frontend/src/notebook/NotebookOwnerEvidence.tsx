// SPDX-License-Identifier: MIT
import { useEffect, useId, useRef, useState } from 'react';
import type { JsonRecord } from '../domain/studyJourney';
import { canonicalJson } from '../domain/studyJourney';
import { exportedWorkflowSource, isOwnerReportCurrent, type NotebookStudy } from './model';
import './notebook-evidence.css';

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const errorText = (error: unknown) => error instanceof Error ? error.message : 'The selected evidence could not be imported.';

/** Transport shape only; physical meaning and exact source matching belong to the adapter/owners. */
export function parseNotebookOwnerReport(source: string): JsonRecord {
  const parsed: unknown = JSON.parse(source);
  canonicalJson(parsed);
  const report = record(parsed);
  if (report.format !== 'epsm-design-preview/1') throw new Error('Import an epsm-design-preview/1 owner report. Simulation results belong in Results.');
  if (typeof report.source_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(report.source_sha256)) throw new Error('The owner report needs the SHA-256 of its exact source workflow file.');
  if (typeof report.workflow_id !== 'string' || !report.workflow_id || typeof report.ready !== 'boolean' || typeof report.readiness_checked !== 'boolean'
      || !count(report.case_count) || !count(report.design_count)) throw new Error('The owner report needs explicit counts, a workflow identity and boolean readiness fields.');
  return parsed as JsonRecord;
}

function parseWorkflow(source: string): JsonRecord {
  const parsed: unknown = JSON.parse(source);
  canonicalJson(parsed);
  if (record(parsed).format !== 'epsm-workflow/1') throw new Error('Choose the Workflow document, not the outer Study specification or a result archive.');
  return parsed as JsonRecord;
}

async function fileText(file: File): Promise<string> {
  if (file.size > 16 * 1024 * 1024) throw new Error('Choose a compact preview or workflow JSON file below 16 MB.');
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The selected file could not be read.')); reader.readAsText(file);
  });
}

export interface NotebookOwnerEvidenceProps {
  study: NotebookStudy;
  /** Source is the original workflow text, preserving its bytes, not a digest. */
  onImportReport: (report: JsonRecord, source?: string) => Promise<void>;
  onImportWorkflow?: (workflow: JsonRecord, source: string) => Promise<void>;
  hideCounts?: boolean;
}

export function NotebookOwnerEvidence({ study, onImportReport, onImportWorkflow, hideCounts = false }: NotebookOwnerEvidenceProps) {
  const prefix = useId();
  const operation = useRef(0);
  const [source, setSource] = useState<string | undefined>();
  const [sourceName, setSourceName] = useState('');
  const [pasted, setPasted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const currentWorkflow = exportedWorkflowSource(study);
  useEffect(() => { operation.current += 1; setSource(undefined); setSourceName(''); setPasted(''); setError(''); setMessage(''); setBusy(false); }, [study.id, study.accountId]);
  useEffect(() => () => { operation.current += 1; }, []);
  const retained = study.ownerReport;
  const current = !!retained && isOwnerReportCurrent(study);
  const report = current ? retained.report : null;
  const hasCounts = !!report && count(report.design_count) && count(report.case_count);
  const diagnostics = report && Array.isArray(report.diagnostics) ? report.diagnostics : null;
  let sourceMatches = true;
  if (source !== undefined) {
    try { sourceMatches = canonicalJson(JSON.parse(source)) === canonicalJson(study.spec.workflow); } catch { sourceMatches = false; }
  }

  async function importText(text: string, kind: 'report' | 'source' | 'workflow', name = '') {
    const token = ++operation.current;
    setBusy(true); setError(''); setMessage('');
    try {
      if (new TextEncoder().encode(text).length > 16 * 1024 * 1024) throw new Error('Choose a compact preview or workflow JSON file below 16 MB.');
      if (kind === 'report') {
        const imported = parseNotebookOwnerReport(text);
        await onImportReport(imported, source);
        if (token === operation.current) setMessage('Owner report imported for its matching workflow. It is separate from preparation and execution.');
      } else {
        const imported = parseWorkflow(text);
        if (kind === 'workflow') {
          if (!onImportWorkflow) throw new Error('Workflow replacement is unavailable here.');
          await onImportWorkflow(imported, text);
        } else if (canonicalJson(imported) !== canonicalJson(study.spec.workflow)) throw new Error('These source bytes describe a different workflow. Import that workflow separately or choose the source for the current setup.');
        if (token === operation.current) {
          setSource(text); setSourceName(name || 'Pasted workflow');
          setMessage(kind === 'workflow' ? 'Workflow imported. Its exact source bytes are retained for the next owner report import. A new authoring review is required.' : 'Matching workflow source selected. Import the report produced from these exact bytes.');
        }
      }
    } catch (cause) { if (token === operation.current) setError(errorText(cause)); }
    finally { if (token === operation.current) setBusy(false); }
  }

  async function read(file: File | undefined, kind: 'report' | 'source' | 'workflow') {
    if (!file) return;
    const token = ++operation.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const text = await fileText(file);
      if (token === operation.current) await importText(text, kind, file.name);
    } catch (cause) {
      if (token === operation.current) { setError(errorText(cause)); setBusy(false); }
    }
  }

  return <section className="notebook-evidence" aria-label="Owner evidence and imports"><details className="nb-details">
    <summary>Owner evidence & imports</summary>
    <p className="pc-help">Import a report created by the compatible platform. File identity is checked by the adapter; this browser does not sample designs, check physics or run engines.</p>
    {!retained && <p>No owner report has been imported for this setup. Authoring review does not establish physical readiness.</p>}
    {retained && !current && <p className="notebook-source-warning" role="status">This owner report belongs to an earlier workflow. Its counts and readiness claims are hidden. Import a fresh report for the current setup.</p>}
    {current && report && <div className="pc-panel">
      <h3>Imported owner evidence</h3>
      <dl className="notebook-evidence-definitions">
        <div><dt>Workflow source</dt><dd>Matched to this exact imported source by the adapter.</dd></div>
        <div><dt>Owner diagnostics</dt><dd>{diagnostics === null ? 'Not recorded in the report.' : diagnostics.length ? `${diagnostics.length} diagnostic item${diagnostics.length === 1 ? '' : 's'} reported.` : 'No diagnostics reported.'}</dd></div>
        <div><dt>Physical preflight</dt><dd>{report.readiness_checked === true ? report.ready === true ? 'Owner reports its readiness checks passed.' : report.ready === false ? 'Owner reports requirements to resolve.' : 'Readiness outcome is not recorded.' : report.readiness_checked === false ? 'Not checked — membership preview only.' : 'Not recorded in the report.'}</dd></div>
        <div><dt>Preparation / execution</dt><dd>No prepared plan or numerical result is established by a preview.</dd></div>
      </dl>
      {!hideCounts && (hasCounts ? <div className="notebook-result-counts" aria-label="Owner-reported design counts"><span><strong>{Number(report.design_count).toLocaleString('en-GB')}</strong> physical designs</span><span><strong>{Number(report.case_count).toLocaleString('en-GB')}</strong> evaluations</span></div> : <p>Complete owner counts are not recorded; no verified count is shown.</p>)}
      {report.readiness_checked === false && <p className="pc-help">These are membership counts. They do not establish runnable physical cases.</p>}
      {diagnostics && diagnostics.length > 0 && <div><h4>Owner diagnostic details</h4><ul>{diagnostics.map((raw, position) => { const issue = record(raw); return <li key={position}>{typeof issue.message === 'string' ? issue.message : JSON.stringify(raw)}{typeof issue.field === 'string' && <small> · {issue.field}</small>}</li>; })}</ul></div>}
      <details><summary>Complete imported report</summary><pre>{JSON.stringify(report, null, 2)}</pre></details>
    </div>}
    {retained && <details><summary>Retained report identity</summary><dl className="notebook-evidence-definitions"><div><dt>Source SHA-256</dt><dd><code>{retained.sourceSha256}</code></dd></div><div><dt>Imported</dt><dd>{retained.importedAt}</dd></div>{typeof retained.report.workflow_id === 'string' && <div><dt>Owner workflow identity</dt><dd><code>{retained.report.workflow_id}</code></dd></div>}</dl></details>}
    <div className="nb-fields">
      <label className="nb-field" htmlFor={`${prefix}-report`}>Import owner preview JSON<input id={`${prefix}-report`} type="file" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void read(file, 'report'); }} /></label>
      <label className="nb-field" htmlFor={`${prefix}-source`}>Matching workflow source file <span>Optional · preserves original byte formatting</span><input id={`${prefix}-source`} type="file" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void read(file, 'source'); }} /></label>
    </div>
    {source !== undefined && <p className={sourceMatches ? 'pc-help' : 'notebook-source-warning'}>{sourceMatches ? `Report source: ${sourceName}.` : 'The selected source file no longer matches this workflow.'} <button className="notebook-case-link" disabled={busy} onClick={() => { setSource(undefined); setSourceName(''); }}>Use current exported bytes instead</button></p>}
    <details><summary>Paste an owner preview report</summary><label className="nb-field" htmlFor={`${prefix}-paste`}>Owner preview JSON<textarea id={`${prefix}-paste`} rows={6} value={pasted} disabled={busy} onChange={event => setPasted(event.target.value)} spellCheck={false} /></label><button className="pc-button" disabled={busy || !pasted.trim()} onClick={() => void importText(pasted, 'report')}>Import pasted owner report</button></details>
    {onImportWorkflow && <details><summary>Replace the workflow from a platform export</summary><p className="pc-help">This explicitly replaces the embedded workflow while keeping the study question and protocol. Review the result again. It does not resolve requests or execute a model.</p><label className="nb-field" htmlFor={`${prefix}-workflow`}>Import complete workflow JSON<input id={`${prefix}-workflow`} type="file" accept=".json,application/json" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void read(file, 'workflow'); }} /></label></details>}
    <details><summary>How to obtain a matching owner report</summary><p>Export the current workflow, resolve its source and weather requests through the owner platform, and produce a compact design preview using the installed compatible tools. Import the resolved workflow and the report that identifies those exact file bytes.</p><p className="pc-help">The current compact preview may materialize expanded cases internally. Generate an explicitly bounded pilot first; a pilot report does not qualify the complete design. No preview runs automatically here.</p><details><summary>Current workflow bytes</summary><pre>{currentWorkflow}</pre></details></details>
    {busy && <p role="status">Importing selected owner evidence…</p>}
    {error && <p className="pc-notice pc-status--danger" role="alert">{error}</p>}
    {message && <p className="pc-help" role="status">{message}</p>}
  </details></section>;
}
