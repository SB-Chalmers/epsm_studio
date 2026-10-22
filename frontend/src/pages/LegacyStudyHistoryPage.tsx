// SPDX-License-Identifier: MIT
import { Link, useSearchParams } from 'react-router-dom';
import type { ProjectPageProps } from '../domain/types';
import { downloadResults } from '../domain/exports';
import { useEffect, useState } from 'react';
import { studioClient } from '../data/client';
import type { Weather } from '../domain/types';
import { EmptyState, Notice, PageHeading } from '../components/UI';

/** Preserve prototype evidence without offering another simulated scientific route. */
export function LegacyStudyHistoryPage({ project }: ProjectPageProps) {
  const [params] = useSearchParams();
  const [weather, setWeather] = useState<Weather[]>([]);
  useEffect(() => { void studioClient.getWeather().then(setWeather); }, []);
  const records = [...project.baselines, ...project.studies];
  const requested = params.get('study') ?? params.get('run');
  const selected = requested ? records.find(record => record.id === requested) : records[0];
  return <>
    <PageHeading eyebrow="PRESERVED PROTOTYPE WORK" title="Illustrative history" description="Earlier browser examples and unfinished drafts remain available in their original format." actions={<Link className="pc-button" to={`/projects/${project.id}/studies`}>Back to studies</Link>}/>
    <Notice>These are illustrative prototype records, with sampled hourly data. They are separate from verified worked examples. No scientific engine was executed for these records. Statuses describe the original saved record; no jobs are running.</Notice>
    <div className="pc-table-wrap"><table className="pc-table"><caption>Preserved baselines and studies</caption><thead><tr><th>Name</th><th>Recorded status</th><th>Recorded cases</th><th>Revision</th></tr></thead><tbody>{records.map(record => <tr key={record.id}><th scope="row"><Link to={`?study=${encodeURIComponent(record.id)}`}>{record.name}</Link></th><td>{record.status}</td><td>{record.results.length}</td><td>{record.revision}</td></tr>)}</tbody></table></div>
    {requested && !selected && <EmptyState title="Historical record unavailable" action={<Link to={`/projects/${project.id}/legacy-studies`}>Show preserved records</Link>}>This saved link does not identify a record in this project. Select a preserved record from the table.</EmptyState>}
    {!records.length && <EmptyState title="No earlier prototype records">Your current studies are available from the Studies tab.</EmptyState>}
    {selected && <section className="content-section"><h2>{selected.name}</h2><p>Original record · {selected.status} · revision {selected.revision}. Missing values remain unknown.</p><div className="page-actions">{(['json', 'csv', 'hourly'] as const).map(format => <button className="pc-button" key={format} onClick={() => downloadResults({ project, run: selected, results: selected.results, weather }, format)}>Download illustrative {format === 'hourly' ? 'hourly samples CSV' : format.toUpperCase()}</button>)}</div><div className="pc-table-wrap"><table className="pc-table"><caption>Original illustrative values</caption><thead><tr><th>Building</th><th>Scenario</th><th>Engine</th><th>Status</th><th>Energy (kWh/year)</th><th>Material impacts (kg CO₂e)</th></tr></thead><tbody>{selected.results.map(row => <tr key={row.id}><td>{row.buildingName}</td><td>{row.scenarioName}</td><td>{row.engine}</td><td>{row.status}</td><td>{row.annualEnergy ?? 'Unknown'}</td><td>{row.embodiedCarbon ?? 'Unknown'}</td></tr>)}</tbody></table></div><details><summary>Original saved record and frozen inputs</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify({...selected, results:undefined},null,2)}</pre></details></section>}
  </>;
}
