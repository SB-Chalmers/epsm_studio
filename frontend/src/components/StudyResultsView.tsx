// SPDX-License-Identifier: MIT
import { useEffect, useId, useState } from 'react';
import { studioClient } from '../data/client';
import type { Json, JsonRecord, JourneyStudy, ResultIndex } from '../domain/studyJourney';
import { downloadStudySelection } from '../domain/studyResultExports';
import { ResponsiveInspector } from './UI';
import './study-results.css';

type FilterKey = 'building' | 'scenario' | 'sample' | 'weather' | 'engine' | 'executionStatus';
const emptyFilters: Record<FilterKey, string> = { building: '', scenario: '', sample: '', weather: '', engine: '', executionStatus: '' };
const filterLabels: Record<FilterKey, string> = { building: 'Building', scenario: 'Scenario', sample: 'Sample', weather: 'Weather', engine: 'Engine', executionStatus: 'Execution status' };
const allFilterLabels: Record<FilterKey, string> = { building: 'All buildings', scenario: 'All scenarios', sample: 'All samples', weather: 'All weather', engine: 'All engines', executionStatus: 'All execution statuses' };
const filterKeys = Object.keys(emptyFilters) as FilterKey[];
const display = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value)
  ? value.toLocaleString('en-GB', { maximumFractionDigits: 2 }) : 'Not available';
const record = (value: Json | undefined): JsonRecord | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
const outputLabel = (name: string) => ({ delivered_energy: 'Delivered energy', lca: 'Declared impacts', space_heating_demand_kwh: 'Hourly space heating demand' }[name] ?? name.replace(/_/g, ' '));
const engineLabel = (value: string) => value === 'epsm_rc' ? 'RC' : value === 'energyplus' ? 'EnergyPlus' : value;
const message = (error: unknown) => error instanceof Error ? error.message : 'The retained result could not be loaded.';

function coverageLabel(value: Json | undefined): string {
  const state = record(value);
  if (!state || typeof state.available !== 'boolean') return 'Unknown';
  return `${state.available ? 'Available' : 'Missing'}${state.required === true ? ' · required' : ''}`;
}

/** These are bundled, same-origin fixtures. Navigating the view never reads their files. */
function assetUrl(value: Json | undefined): string | undefined {
  return typeof value === 'string' && value.startsWith('/study-platform/') && !value.startsWith('//') ? value : undefined;
}

function defaultOutputs(index: ResultIndex): string[] {
  const preferred = ['space_heating_demand_kwh', 'total_gwp_kgco2e'];
  return [...new Set([...preferred.filter(id => index.columns.some(column => column.id === id)), ...index.columns.map(column => column.id)])].slice(0, 2);
}

export interface StudyResultsViewProps { projectId: string; study: JourneyStudy; runId: string; }

export function StudyResultsView({ projectId, study, runId }: StudyResultsViewProps) {
  const key = `${projectId}/${study.id}/${runId}`;
  const prefix = useId();
  const [loaded, setLoaded] = useState<{ key: string; index: ResultIndex } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [filters, setFilters] = useState(emptyFilters);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ key: string; caseId: string; value: JsonRecord } | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [indexRetry, setIndexRetry] = useState(0);
  const [detailRetry, setDetailRetry] = useState(0);
  const [outputColumns, setOutputColumns] = useState<string[]>([]);
  const index = loaded?.key === key ? loaded.index : null;
  const active = index?.evaluations.find(row => row.caseId === selected);

  useEffect(() => {
    let current = true;
    setLoaded(null); setError(null); setSelected(null); setDetail(null); setDetailError(null);
    void studioClient.journey.results(projectId, study.id, runId).then(value => {
      if (!current) return;
      setLoaded({ key, index: value });
      setOutputColumns(defaultOutputs(value));
      setFilters({ ...emptyFilters, scenario: study.recipeId === 'performance' && value.evaluations.some(row => row.scenario === 'baseline') ? 'baseline' : '' });
    }).catch(reason => { if (current) setError({ key, message: message(reason) }); });
    return () => { current = false; };
  }, [key, projectId, runId, study.id, study.recipeId, indexRetry]);

  useEffect(() => {
    if (!active) return;
    let current = true;
    setDetail(null); setDetailError(null);
    void studioClient.journey.caseDetails(projectId, study.id, runId, active.caseId).then(value => {
      if (current) setDetail({ key, caseId: active.caseId, value });
    }).catch(reason => { if (current) setDetailError(message(reason)); });
    return () => { current = false; };
  }, [key, projectId, runId, study.id, active?.caseId, detailRetry]);

  if (error?.key === key) return <div className="pc-notice pc-status--danger journey-results-error" role="alert"><p>{error.message}</p><button className="pc-button" onClick={() => setIndexRetry(previous => previous + 1)}>Retry loading results</button></div>;
  if (!index) return <p className="pc-help" role="status">Loading retained results…</p>;
  const rows = index.evaluations.filter(row => filterKeys.every(field => !filters[field] || row[field] === filters[field]));
  const inputNames = [...new Set(index.evaluations.flatMap(row => Object.keys(row.parameters)))];
  const showSample = !index.evaluations.every(row => row.sample === row.scenario);
  const varyingFilters = filterKeys.filter(field => (field !== 'sample' || showSample) && new Set(index.evaluations.map(row => row[field])).size > 1);
  const hasFilters = filterKeys.some(field => !!filters[field]);
  const visibleColumns = index.columns.filter(column => outputColumns.includes(column.id));
  const detailValue = detail?.key === key && detail.caseId === active?.caseId ? detail.value : null;
  const updateFilter = (field: FilterKey, value: string) => { setFilters(previous => ({ ...previous, [field]: value })); setSelected(null); };
  const resetFilters = () => { setFilters({ ...emptyFilters }); setSelected(null); };
  const downloads = index.downloads.filter(download => assetUrl(download.url));
  const archiveDownload = downloads.find(download => download.id === 'archive');
  const otherDownloads = downloads.filter(download => download !== archiveDownload);
  const signals = Array.isArray(detailValue?.signals) ? detailValue.signals : [];
  return <div className="journey-results pc-stack">
    <section className="pc-panel pc-stack" aria-labelledby={`${prefix}-title`}>
      <div className="journey-results-heading"><div><p className="eyebrow">Retained evidence</p><h2 id={`${prefix}-title`}>{index.title}</h2><p className="pc-help">Verified worked example · assumed building inputs · RC and EnergyPlus results retained from the recorded execution.</p></div><span className="pc-badge">Verified example</span></div>
      {study.matchedRunId !== runId && <p className="pc-notice pc-status--warning">This retained run belongs to an earlier configuration. The current draft has not been executed.</p>}
      <div className="journey-results-coverage" aria-label="Execution coverage">
        <span><strong>{index.coverage.completed}</strong> completed</span><span><strong>{index.coverage.planned}</strong> planned</span><span><strong>{index.coverage.failed}</strong> failed</span><span><strong>{index.coverage.notRun}</strong> not run</span>
      </div>
      <ul className="journey-results-output-list" aria-label="Requested output coverage">{index.coverage.outputs.map(output => <li key={output.name}><span>{outputLabel(output.name)}</span><strong>{output.available}/{output.required} available</strong></li>)}</ul>
      {archiveDownload && <div className="journey-results-downloads"><a className="pc-button pc-button--primary" href={archiveDownload.url} download={archiveDownload.filename}>Download study data · ZIP{archiveDownload.bytes != null && <span className="journey-results-download-size"> · {(archiveDownload.bytes / 1_000_000).toFixed(1)} MB</span>}</a></div>}
      {otherDownloads.length > 0 && <details><summary>Other export formats</summary><div className="journey-results-downloads" aria-label="Retained data downloads">{otherDownloads.map(download => <a className="pc-button" key={download.id} href={download.url} download={download.filename}>{download.label}{download.bytes != null && <span className="journey-results-download-size"> · {download.bytes >= 1_000_000 ? `${(download.bytes / 1_000_000).toFixed(1)} MB` : `${(download.bytes / 1_000).toFixed(1)} kB`}</span>}</a>)}</div></details>}
      <p className="pc-help">These files contain the complete worked example. Table filters only affect the selected-table CSV below. No new simulation runs when you open or download results.</p>
      <details><summary>Assumptions and provenance</summary><p className="pc-help">Original study <code>{index.studyId}</code> · archive <code>{index.archiveId}</code> · plan <code>{index.planId}</code></p><ul>{index.assumptions.map((assumption, position) => <li key={position}>{assumption}</li>)}</ul><pre className="journey-results-json">{JSON.stringify(index.provenance, null, 2)}</pre></details>
    </section>

    <section className="pc-panel pc-stack" aria-labelledby={`${prefix}-table-title`}>
      <div className="journey-results-heading"><div><h3 id={`${prefix}-table-title`}>Evaluation table</h3><p className="pc-help" role="status">Viewing {rows.length} of {index.coverage.planned} planned evaluations. Values are retained outputs; unavailable values stay unknown.</p></div><button className="pc-button" disabled={!rows.length} onClick={() => downloadStudySelection(index, rows, { projectId, studioStudyId: study.id, runId })}>Export selected table CSV</button></div>
      {varyingFilters.length > 0 && <div className="journey-results-filter-bar"><div className="journey-results-filters">{varyingFilters.map(field => <div className="pc-field" key={field}><label htmlFor={`${prefix}-${field}`}>{filterLabels[field]}</label><select className="pc-input" id={`${prefix}-${field}`} value={filters[field]} onChange={event => updateFilter(field, event.target.value)}><option value="">{allFilterLabels[field]}</option>{[...new Set(index.evaluations.map(row => row[field]))].sort().map(value => <option value={value} key={value}>{field === 'engine' ? engineLabel(value) : value}</option>)}</select></div>)}</div>{hasFilters && <button className="pc-button" onClick={resetFilters}>Reset filters</button>}</div>}
      {index.columns.length > 0 && <details className="journey-results-column-picker"><summary>Choose table outputs · {visibleColumns.length} of {index.columns.length}</summary><fieldset><legend>Table output columns</legend><div className="journey-results-output-options">{index.columns.map(column => <label key={column.id}><input type="checkbox" checked={outputColumns.includes(column.id)} disabled={outputColumns.length === 1 && outputColumns.includes(column.id)} onChange={event => setOutputColumns(previous => event.target.checked ? [...previous, column.id] : previous.filter(id => id !== column.id))} /><span>{column.label}<small>{column.unit}</small></span></label>)}</div></fieldset><div className="journey-results-column-actions"><button className="pc-button" onClick={() => setOutputColumns(index.columns.map(column => column.id))}>Show all outputs</button><button className="pc-button" onClick={() => setOutputColumns(defaultOutputs(index))}>Default outputs</button></div><p className="pc-help">The selected-table CSV includes all recorded output columns, including those hidden here.</p></details>}
      <p id={`${prefix}-table-scroll`} className="pc-help journey-results-scroll-hint">Scroll horizontally to see all columns. Focus the table to use the arrow keys.</p>
      <div className="pc-table-wrap journey-results-scroll-region" role="region" aria-label="Scrollable evaluation table" aria-describedby={`${prefix}-table-scroll`} tabIndex={0}><table className="pc-table journey-results-table"><caption>One row per building, scenario or sample, weather and engine</caption><thead><tr><th>Building / case</th><th>Scenario</th>{showSample && <th>Sample</th>}<th>Weather</th><th>Engine</th><th>Execution</th><th>Energy acceptance</th><th>Impacts</th>{inputNames.map(name => <th key={name}>Input: {name.replace(/_/g, ' ')}</th>)}{visibleColumns.map(column => <th key={column.id} className="pc-number" title={column.boundary}>{column.label}<span className="journey-results-unit">{column.unit}</span></th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.caseId} data-selected={selected === row.caseId}><td><button className="journey-results-case-button" onClick={() => setSelected(row.caseId)} aria-label={`Inspect ${row.building}, ${row.scenario}, ${engineLabel(row.engine)}`}>{row.building}</button></td><td>{row.scenario}</td>{showSample && <td>{row.sample}</td>}<td>{row.weather}</td><td>{engineLabel(row.engine)}</td><td>{row.executionStatus}</td><td>{row.engineAcceptance}</td><td>{row.lcaStatus}</td>{inputNames.map(name => <td key={name}>{row.parameters[name] == null ? 'Not available' : typeof row.parameters[name] === 'object' ? 'Inspect case' : String(row.parameters[name])}</td>)}{visibleColumns.map(column => <td className="pc-number" key={column.id} title={row.metrics[column.id] == null ? undefined : String(row.metrics[column.id])}>{display(row.metrics[column.id])}</td>)}</tr>)}</tbody></table></div>
      {!rows.length && <div className="pc-notice pc-status--info journey-results-empty"><p>No evaluations match these filters. Select another value to inspect retained cases.</p><button className="pc-button" onClick={resetFilters}>Clear filters</button></div>}
      <details><summary>Metric units and boundaries</summary><dl className="journey-results-definitions">{index.columns.map(column => <div key={column.id}><dt>{column.label} · {column.unit}</dt><dd>{column.boundary}</dd></div>)}</dl></details>
    </section>

    {active && <ResponsiveInspector key={`${key}/${active.caseId}`} className="pc-panel pc-stack journey-results-inspector" label={`Evaluation: ${active.building}, ${active.scenario}, ${engineLabel(active.engine)}`} onClose={() => setSelected(null)}>
      <div className="journey-results-heading"><div><p className="eyebrow">Evaluation evidence</p><h3>{active.building} · {active.scenario}</h3><p className="pc-help">{engineLabel(active.engine)} · {active.weather} · sample {active.sample}</p></div><button className="pc-button" onClick={() => setSelected(null)}>Close evidence</button></div>
      {index.columns.length > 0 && <section aria-labelledby={`${prefix}-scalars`}><h4 id={`${prefix}-scalars`}>Recorded scalar outputs</h4><dl className="journey-results-definitions">{index.columns.map(column => <div key={column.id}><dt>{column.label}</dt><dd>{display(active.metrics[column.id])} · {column.unit?.trim() || 'Unit not recorded'}</dd></div>)}</dl></section>}
      <dl className="journey-results-definitions"><div><dt>Case</dt><dd><code>{active.caseId}</code></dd></div><div><dt>Evaluation</dt><dd><code>{active.evaluationId ?? 'Not available'}</code></dd></div><div><dt>Attempt</dt><dd><code>{active.attemptId ?? 'Not available'}</code></dd></div></dl>
      <div className="pc-table-wrap"><table className="pc-table"><caption>Coverage for this evaluation</caption><thead><tr><th>Requested output</th><th>Availability</th></tr></thead><tbody>{Object.entries(active.outputCoverage).map(([name, value]) => <tr key={name}><td>{outputLabel(name)}</td><td>{coverageLabel(value)}</td></tr>)}</tbody></table></div>
      {Object.keys(active.parameters).length > 0 && <details><summary>Recorded parameter values</summary><pre className="journey-results-json">{JSON.stringify(active.parameters, null, 2)}</pre></details>}
      {detailError ? <div className="pc-notice pc-status--danger journey-results-error" role="alert"><p>{detailError}</p><button className="pc-button" onClick={() => setDetailRetry(previous => previous + 1)}>Retry loading evidence</button></div> : !detailValue ? <p className="pc-help" role="status">Loading evaluation evidence…</p> : <>
        {signals.length > 0 && <details><summary>Recorded signals and downloads</summary><ul className="journey-results-signals">{signals.map((signal, position) => { const entry = record(signal); if (!entry) return null; const url = assetUrl(entry.downloadUrl); const csv = entry.transport === 'csv' || url?.endsWith('.csv'); return <li key={position}><span>{String(entry.name ?? 'Signal')} · {String(entry.unit ?? 'unit unrecorded')} · {String(entry.points ?? 'unknown')} points</span>{url && <a className="pc-button" href={url} download>{csv ? 'Download signal CSV' : 'Download archive · native array'}</a>}</li>; })}</ul></details>}
        <details><summary>Model, weather and assessment evidence</summary><pre className="journey-results-json">{JSON.stringify(detailValue.metadata ?? detailValue, null, 2)}</pre></details>
        {detailValue.attempts && <details><summary>Retained attempts</summary><pre className="journey-results-json">{JSON.stringify(detailValue.attempts, null, 2)}</pre></details>}
      </>}
    </ResponsiveInspector>}
  </div>;
}
