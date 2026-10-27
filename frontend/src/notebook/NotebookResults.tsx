// SPDX-License-Identifier: MIT
import { useEffect, useId, useState } from 'react';
import type { DownloadDescriptor, EvaluationSummary, JsonRecord, ResultIndex } from '../domain/studyJourney';
import { csvCell } from '../domain/exports';
import { downloadStudySelection } from '../domain/studyResultExports';
import { ResponsiveInspector } from '../components/UI';
import studiesIcon from '../../../design/pocket-cad/icons/svg/epsm_studies.svg';
import type { NotebookStudy } from './model';
import './notebook-evidence.css';

const verifiedUrl = '/study-platform/examples/renovation-paired/index.json';
export const demonstrationSourceId = 'notebook-demonstration-2026-10-22';
type Source = 'authored' | 'demonstration' | 'verified';
type Filter = 'building' | 'engine' | 'weather' | 'executionStatus';
const filterNames: Record<Filter, string> = { building: 'Building', engine: 'Engine', weather: 'Weather', executionStatus: 'Execution' };
const allFilterNames: Record<Filter, string> = { building: 'All buildings', engine: 'All engines', weather: 'All weather', executionStatus: 'All execution statuses' };
const emptyFilters: Record<Filter, string> = { building: '', engine: '', weather: '', executionStatus: '' };
const show = (value: unknown) => value == null ? 'Unknown' : typeof value === 'number' ? value.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : String(value);
const engine = (value: string) => value === 'epsm_rc' ? 'RC' : value === 'energyplus' ? 'EnergyPlus' : value;
const outputLabel = (value: string) => ({ delivered_energy: 'Delivered heating and fan energy', space_heating_demand_kwh: 'Space heating demand', lca: 'Declared impacts' }[value] ?? value.replace(/_/g, ' '));
const fileSize = (bytes: number) => bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(0.1, bytes / 1_000).toFixed(1)} kB`;
const object = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const errorText = (error: unknown) => error instanceof Error ? error.message : 'This evidence could not be opened.';
/** Restrict source metadata and native downloads to the existing bundled roots. */
function studyAssetUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return undefined;
  const roots = ['/study-platform/', '/study-authoring/'];
  try {
    const parsed = new URL(value, 'https://epsm-studio.invalid');
    return parsed.origin === 'https://epsm-studio.invalid' && roots.some(root => value.startsWith(root) && parsed.pathname.startsWith(root)) ? value : undefined;
  } catch { return undefined; }
}

/** Authored display examples: these values have never been calculated by an engine. */
export function demonstrationIndex(): ResultIndex {
  const values: (number | null)[] = [12800, 17400, null, 21300, 15900, 11700, null, 18600, 14200, 22400, 16800, null];
  const statuses = ['succeeded', 'succeeded', 'failed', 'succeeded', 'succeeded', 'succeeded', 'not_run', 'succeeded', 'succeeded', 'succeeded', 'succeeded', 'not_run'];
  return {
    format: 'epsm-studio-demonstration-results/1', exampleId: demonstrationSourceId,
    archiveId: 'demonstration-no-scientific-archive', studyId: 'demonstration-own-study', planId: 'demonstration-own-plan',
    title: 'A small example dataset',
    provenance: { dataStatus: 'demonstration', sourceId: demonstrationSourceId, engineExecuted: false,
      inputs: { building: 'Illustrative teaching block', footprint_area_m2: 320, storeys: 3, weather: 'Example climate', calendar: 'Illustrative values; no annual series' } },
    assumptions: ['Demonstration data — not calculated from this setup.', 'Fixed display values illustrate unknown, failed and unrun cases.', 'These example inputs and identifiers are independent of your study. No draft fingerprint or result association is stored.'],
    coverage: { planned: 12, completed: 9, failed: 1, notRun: 2, outputs: [{ name: 'space_heating_demand_kwh', available: 9, required: 12 }] },
    columns: [{ id: 'space_heating_demand_kwh', label: 'Heating demand', unit: 'kWh', boundary: 'Illustrative display value; not a calculated annual total' }],
    evaluations: values.map((value, position) => ({
      caseId: `demonstration-case-${position + 1}`, evaluationId: null, attemptId: null,
      building: 'Teaching block', scenario: position < 6 ? 'Example A' : 'Example B', sample: `demo-${position + 1}`,
      weather: 'Example climate', engine: position % 2 ? 'energyplus' : 'epsm_rc', executionStatus: statuses[position],
      engineAcceptance: 'Not calculated', lcaStatus: 'Not requested',
      outputCoverage: { space_heating_demand_kwh: { required: true, available: value !== null } },
      metrics: { space_heating_demand_kwh: value }, parameters: { fabric: position < 6 ? 'Illustrative package A' : 'Illustrative package B' }, detailUrl: '',
    })), downloads: [],
  };
}

async function readAsset<T>(url: string): Promise<T> {
  const safe = studyAssetUrl(url);
  if (!safe) throw new Error('Evidence must come from the bundled study assets.');
  const response = await fetch(safe);
  if (!response.ok) throw new Error('The retained example is unavailable. Try again.');
  return response.json() as Promise<T>;
}

/** Extra owner exports can only extend the immutable archive they explicitly name. */
export function joinNotebookDatasetDownloads(index: ResultIndex, capabilities: JsonRecord): ResultIndex {
  const provenance = object(capabilities.provenance), dataset = object(provenance.datasetSource);
  if (dataset.archiveId !== index.archiveId || dataset.studyId !== index.studyId) return index;
  const raw = object(capabilities.resultDownloads)[index.archiveId];
  if (!Array.isArray(raw)) return index;
  const downloads: DownloadDescriptor[] = [];
  for (const value of raw) {
    const item = object(value), url = studyAssetUrl(item.url);
    if (typeof item.id !== 'string' || typeof item.label !== 'string' || typeof item.filename !== 'string' || !url
      || !url.startsWith(`/study-authoring/results/${index.archiveId}/`) || index.downloads.some(original => original.id === item.id)) continue;
    downloads.push({ id: item.id, label: item.label, filename: item.filename, url,
      ...(typeof item.bytes === 'number' && item.bytes >= 0 ? { bytes: item.bytes } : {}),
      ...(typeof item.sha256 === 'string' ? { sha256: item.sha256 } : {}) });
  }
  return downloads.length ? { ...index, downloads: [...index.downloads, ...downloads], provenance: { ...index.provenance, datasetExport: capabilities.provenance } } : index;
}

/** Presentation export only. It retains the selected source's own identities. */
export function demonstrationCsv(index: ResultIndex, rows: EvaluationSummary[]): string {
  if (index.exampleId !== demonstrationSourceId || rows.some(row => !index.evaluations.some(original => original.caseId === row.caseId))) throw new Error('Choose cases from the demonstration source.');
  return [
    ['data_status', 'source_id', 'source_study_id', 'case_id', 'sample', 'engine', 'status', 'heating_kwh', 'coverage_json', 'inputs_json'],
    ...rows.map(row => ['demonstration_not_calculated', index.exampleId, index.studyId, row.caseId, row.sample, row.engine, row.executionStatus,
      row.metrics.space_heating_demand_kwh, JSON.stringify(row.outputCoverage), JSON.stringify(row.parameters)]),
  ].map(row => row.map(csvCell).join(',')).join('\r\n');
}

function downloadDemonstration(index: ResultIndex, rows: EvaluationSummary[]) {
  const url = URL.createObjectURL(new Blob([demonstrationCsv(index, rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = 'epsm-demonstration-not-calculated.csv'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface NotebookResultsProps { projectId: string; study: NotebookStudy; }

export function NotebookResults({ projectId, study }: NotebookResultsProps) {
  const prefix = useId();
  const [source, setSource] = useState<Source>('authored');
  const [index, setIndex] = useState<ResultIndex | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datasetWarning, setDatasetWarning] = useState('');
  const [retry, setRetry] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<JsonRecord | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);

  useEffect(() => { setSource('authored'); setIndex(null); setSelected(null); }, [projectId, study.id, study.accountId]);
  useEffect(() => {
    let current = true;
    setIndex(null); setError(null); setDatasetWarning(''); setSelected(null); setDetail(null); setFilters({ ...emptyFilters }); setPage(0);
    if (source === 'authored') { setBusy(false); return; }
    if (source === 'demonstration') { setIndex(demonstrationIndex()); setBusy(false); return; }
    setBusy(true);
    void Promise.allSettled([readAsset<ResultIndex>(verifiedUrl), readAsset<JsonRecord>('/study-authoring/capabilities.json')]).then(([retained, extra]) => {
      if (retained.status === 'rejected') throw retained.reason;
      const value = retained.value;
      if (value.format !== 'epsm-studio-retained-results/1' || value.exampleId !== 'renovation-paired' || !value.archiveId || !value.studyId || !value.planId || !Array.isArray(value.evaluations) || !Array.isArray(value.columns)) throw new Error('The retained source identity is incomplete.');
      if (current) {
        setIndex(extra.status === 'fulfilled' ? joinNotebookDatasetDownloads(value, extra.value) : value);
        if (extra.status === 'rejected') setDatasetWarning('Joined dataset export metadata could not be loaded. The original verified files remain available.');
      }
    }).catch(reason => { if (current) setError(errorText(reason)); }).finally(() => { if (current) setBusy(false); });
    return () => { current = false; };
  }, [source, retry, projectId, study.id, study.accountId]);

  const active = index?.evaluations.find(row => row.caseId === selected);
  useEffect(() => {
    let current = true;
    setDetail(null); setDetailError(null);
    if (!active || source !== 'verified') return;
    void readAsset<JsonRecord>(active.detailUrl).then(value => {
      if (value.caseId !== active.caseId || (value.evaluationId !== undefined && value.evaluationId !== active.evaluationId)) throw new Error('The case evidence identity differs from the selected row.');
      if (current) setDetail(value);
    }).catch(reason => { if (current) setDetailError(errorText(reason)); });
    return () => { current = false; };
  }, [active?.caseId, source, detailRetry]);

  const rows = index?.evaluations.filter(row => (Object.keys(emptyFilters) as Filter[]).every(key => !filters[key] || row[key] === filters[key])) ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / 10));
  const visibleRows = rows.slice(page * 10, page * 10 + 10);
  const signals = Array.isArray(detail?.signals) ? detail.signals : [];
  function choose(next: Source) { setSource(next); setSelected(null); }
  return <div className="notebook-evidence">
    <div className="notebook-evidence-heading"><img src={studiesIcon} alt="" /><div><p className="eyebrow">RESULTS & DATA</p><h2>Keep the evidence with its inputs.</h2><p>Your setup, demonstration data and verified example are separate sources.</p></div></div>
    <div className="notebook-source-tabs" role="group" aria-label="Result source">
      <button className="pc-button" aria-pressed={source === 'authored'} onClick={() => choose('authored')}>This study</button>
      <button className="pc-button" aria-pressed={source === 'demonstration'} onClick={() => choose('demonstration')}>Demonstration data</button>
      <button className="pc-button" aria-pressed={source === 'verified'} onClick={() => choose('verified')}>Verified example · 6 evaluations</button>
    </div>
    {source === 'authored' && <section className="notebook-evidence-empty pc-panel"><span className="notebook-empty-mark" aria-hidden="true">···</span><h3>No executed results for this study yet.</h3><p>The current setup is saved as a draft. A prototype submission receipt does not produce scientific results.</p><p className="pc-help">Open a separate source above to explore the common results table. Your inputs stay unchanged.</p></section>}
    {busy && <p role="status">Opening retained result index…</p>}
    {error && <div className="pc-notice pc-status--danger" role="alert"><p>{error}</p><button className="pc-button" onClick={() => setRetry(value => value + 1)}>Retry example</button></div>}
    {datasetWarning && <p className="pc-notice pc-status--warning">{datasetWarning}</p>}
    {index && <>
      <section className="pc-panel notebook-source-summary">
        <div className="notebook-evidence-title"><div><p className="eyebrow">{source === 'demonstration' ? 'ILLUSTRATIVE DISPLAY SOURCE' : 'RETAINED OWNER EVIDENCE'}</p><h3>{index.title}</h3></div><span className="pc-badge">{source === 'demonstration' ? 'Demonstration' : 'Verified example'}</span></div>
        <p className={source === 'demonstration' ? 'notebook-source-warning' : 'pc-help'}>{source === 'demonstration' ? 'Demonstration data — not calculated from this setup.' : 'Recorded RC and EnergyPlus outputs from a different, frozen study. These are not results of your current setup.'}</p>
        <div className="notebook-result-counts" aria-label="Execution coverage"><span><strong>{index.coverage.planned}</strong> planned</span><span><strong>{index.coverage.completed}</strong> succeeded</span><span><strong>{index.coverage.failed}</strong> failed</span><span><strong>{index.coverage.notRun}</strong> not run</span></div>
        <p className="pc-help">Execution success and output availability are separate. Missing values remain unknown.</p>
        <ul className="notebook-coverage-list" aria-label="Requested output coverage">{index.coverage.outputs.map(output => <li key={output.name}><span>{outputLabel(output.name)}</span><strong>{output.available}/{output.required} available</strong></li>)}</ul>
        <details><summary>Source inputs, assumptions and identity</summary><ul>{index.assumptions.map(item => <li key={item}>{item}</li>)}</ul><dl className="notebook-evidence-definitions"><div><dt>Source</dt><dd>{index.exampleId}</dd></div><div><dt>Original study</dt><dd><code>{index.studyId}</code></dd></div><div><dt>Archive</dt><dd><code>{index.archiveId}</code></dd></div><div><dt>Plan</dt><dd><code>{index.planId}</code></dd></div></dl><pre>{JSON.stringify(index.provenance, null, 2)}</pre></details>
      </section>
      <section className="pc-panel notebook-results-section" aria-labelledby={`${prefix}-table`}>
        <div className="notebook-evidence-title"><div><h3 id={`${prefix}-table`}>Evaluation table</h3><p className="pc-help" role="status">{rows.length} of {index.evaluations.length} evaluations · page {page + 1} of {pageCount}</p></div><button className="pc-button" disabled={!rows.length} onClick={() => source === 'demonstration' ? downloadDemonstration(index, rows) : downloadStudySelection(index, rows, { projectId: 'bundled-verified-examples', studioStudyId: index.studyId, runId: index.planId })}>Export selected table CSV</button></div>
        <div className="notebook-result-filters">{(Object.keys(emptyFilters) as Filter[]).map(key => <label key={key} htmlFor={`${prefix}-${key}`}>{filterNames[key]}<select className="pc-input" id={`${prefix}-${key}`} value={filters[key]} onChange={event => { setFilters(current => ({ ...current, [key]: event.target.value })); setPage(0); setSelected(null); }}><option value="">{allFilterNames[key]}</option>{[...new Set(index.evaluations.map(row => row[key]))].map(value => <option key={value} value={value}>{key === 'engine' ? engine(value) : value}</option>)}</select></label>)}</div>
        <p className="pc-help notebook-scroll-hint">Scroll the table horizontally to inspect every output column.</p>
        <div className="pc-table-wrap notebook-result-table" role="region" aria-label="Evaluation table" tabIndex={0}><table className="pc-table"><caption>One row per case; fixed source identities remain attached.</caption><thead><tr><th>Case</th><th>Scenario / sample</th><th>Weather</th><th>Engine</th><th>Execution</th><th>Acceptance</th>{index.columns.map(column => <th key={column.id} title={column.boundary}>{column.label}<small>{column.unit}</small></th>)}</tr></thead><tbody>{visibleRows.map(row => <tr key={row.caseId}><td><button className="notebook-case-link" onClick={() => setSelected(row.caseId)} aria-label={`Inspect ${row.sample}, ${engine(row.engine)}`}>{row.building}</button></td><td>{row.scenario}<small>{row.sample !== row.scenario ? row.sample : ''}</small></td><td>{row.weather}</td><td>{engine(row.engine)}</td><td>{row.executionStatus}</td><td>{row.engineAcceptance || 'Unknown'}</td>{index.columns.map(column => <td key={column.id}>{show(row.metrics[column.id])}</td>)}</tr>)}</tbody></table></div>
        {!rows.length && <p className="pc-notice">No cases match these filters. <button className="notebook-case-link" onClick={() => { setFilters({ ...emptyFilters }); setPage(0); }}>Clear filters</button></p>}
        <div className="notebook-pagination"><button className="pc-button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page + 1} of {pageCount}</span><button className="pc-button" disabled={page + 1 >= pageCount} onClick={() => setPage(value => value + 1)}>Next</button></div>
        <details><summary>Output meanings and units</summary><dl className="notebook-evidence-definitions">{index.columns.map(column => <div key={column.id}><dt>{column.label} · {column.unit}</dt><dd>{column.boundary}</dd></div>)}</dl></details>
      </section>
      <section className="pc-panel notebook-results-section"><h3>Download this source</h3>{source === 'verified' ? <><p className="pc-help">Original owner-produced files. Downloads begin only when selected. Keep the portable archive for complete frozen models, weather, attempts and artifacts.</p><div className="notebook-download-grid">{index.downloads.filter(item => studyAssetUrl(item.url)).map(item => <a className="pc-button" href={item.url} download={item.filename} key={item.id}>{item.label}{item.bytes != null && <small>{fileSize(item.bytes)}</small>}</a>)}</div></> : <><p className="pc-help">CSV contains only these fixed demonstration values and this source’s independent inputs. No hourly series or scientific archive exists.</p><button className="pc-button" onClick={() => downloadDemonstration(index, index.evaluations)}>Download demonstration CSV</button></>}</section>
    </>}
    {active && index && <ResponsiveInspector key={`${source}-${active.caseId}`} className="pc-panel notebook-case-inspector" label={`Case evidence: ${active.sample}`} onClose={() => setSelected(null)}>
      <div className="notebook-evidence-title"><div><p className="eyebrow">CASE EVIDENCE</p><h3>{active.building} · {active.sample}</h3></div><button className="pc-button" onClick={() => setSelected(null)}>Close case</button></div>
      <p className="pc-help">{source === 'demonstration' ? 'Demonstration data — not calculated from this setup.' : 'Retained owner evidence from the verified example.'}</p>
      <dl className="notebook-evidence-definitions"><div><dt>Case identity</dt><dd><code>{active.caseId}</code></dd></div><div><dt>Evaluation</dt><dd>{active.evaluationId ?? 'No scientific evaluation'}</dd></div><div><dt>Attempt</dt><dd>{active.attemptId ?? 'No scientific attempt'}</dd></div><div><dt>Execution / acceptance</dt><dd>{active.executionStatus} / {active.engineAcceptance || 'Unknown'}</dd></div></dl>
      <h4>Requested output coverage</h4><ul className="notebook-coverage-list">{Object.entries(active.outputCoverage).map(([name, raw]) => { const value = object(raw); return <li key={name}><span>{outputLabel(name)}</span><strong>{typeof value.available === 'boolean' ? value.available ? 'Available' : 'Missing' : 'Unknown'}</strong></li>; })}</ul>
      <details><summary>Recorded parameter values</summary><pre>{JSON.stringify(active.parameters, null, 2)}</pre></details>
      {source === 'verified' && (detailError ? <div role="alert"><p>{detailError}</p><button className="pc-button" onClick={() => setDetailRetry(value => value + 1)}>Retry case evidence</button></div> : !detail ? <p role="status">Loading selected case evidence…</p> : <>
        {signals.length > 0 && <details><summary>Signals and native downloads</summary><ul className="notebook-signal-list">{signals.map((raw, position) => { const signal = object(raw); const url = studyAssetUrl(signal.downloadUrl); return <li key={position}><span>{String(signal.name ?? 'Signal')} · {String(signal.unit ?? 'unit unknown')} · {String(signal.points ?? 'unknown')} points</span>{url && <a className="pc-button" href={url} download>{signal.transport === 'csv' || url.endsWith('.csv') ? 'Download signal CSV' : 'Download native archive'}</a>}</li>; })}</ul></details>}
        <details><summary>Retained inputs, calendar, attempts and provenance</summary><pre>{JSON.stringify(detail, null, 2)}</pre></details>
      </>)}
    </ResponsiveInspector>}
  </div>;
}
