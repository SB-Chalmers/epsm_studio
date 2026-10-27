// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import { asList, asRecord, type NotebookLibrary, type NotebookStudy } from './model';
import { WEATHER_BUFFER, climateScenarioLabel, loadWeatherCatalogue, locationKey, readWeatherSelection, type WeatherCatalogue, type WeatherLocationChoice } from './weatherDiscovery';

export interface WeatherSelectionSummaryProps { study: NotebookStudy; library: NotebookLibrary; compact?: boolean; catalogue?: WeatherCatalogue | null; }
/** One source-independent summary. Pending catalogue choices stay visibly
 * separate from the weather requests actually applied to the owner document. */
export function WeatherSelectionSummary({ study, library, compact = false, catalogue: suppliedCatalogue }: WeatherSelectionSummaryProps) {
  const text = study.editor.buffers[WEATHER_BUFFER]?.text;
  const draft = useMemo(() => readWeatherSelection(text), [text]);
  const [loaded, setLoaded] = useState<WeatherCatalogue | null>(null), [limit, setLimit] = useState(compact ? 5 : 8);
  const catalogue = suppliedCatalogue ?? loaded;
  useEffect(() => {
    if (suppliedCatalogue !== undefined || !draft.locations.length) return;
    let live = true; void loadWeatherCatalogue().then(value => { if (live) setLoaded(value); }).catch(() => { /* Persisted labels still explain unresolved choices. */ });
    return () => { live = false; };
  }, [suppliedCatalogue, draft.locations.length]);
  const stations = useMemo(() => new Map<string, WeatherLocationChoice>(catalogue?.providers.flatMap(source => source.stations.map(station => { const value = { ...station, provider: source.id }; return [locationKey(value), value] as const; })) ?? []), [catalogue]);
  const applied = asList(study.spec.workflow.weather).map(asRecord);
  const files = draft.locations.reduce((count, key) => count + (draft.files[key]?.length ?? 0), 0), years = draft.locations.reduce((count, key) => count + (draft.years[key]?.length ?? 0), 0);
  const future = draft.future;
  const assignedNames = applied.map(entry => library.weather.find(weather => weather.id === entry.id)?.label ?? String(entry.id));
  return <section className={`nb-weather-summary${compact ? ' nb-weather-summary--compact' : ''}`} aria-label="Your weather selection"><div className="nb-weather-summary-heading"><MapPin size={16} aria-hidden="true"/><div><h3>Your weather selection</h3><p>{applied.length} assigned weather request{applied.length === 1 ? '' : 's'}{draft.locations.length ? ` · ${draft.locations.length.toLocaleString('en-GB')} pending locations · ${files.toLocaleString('en-GB')} TMY datasets · ${years.toLocaleString('en-GB')} candidate AMY years` : ''}</p></div></div>
    <div className="nb-weather-summary-section"><h4>Assigned to the study</h4><ul>{applied.map(entry => { const weather = library.weather.find(item => item.id === entry.id); return <li key={String(entry.id)}><strong>{weather?.label ?? String(entry.id)}</strong><span>{weather ? `Supplied TMYx · simulation calendar ${weather.simulationCalendar} · source period not declared` : 'Existing owner weather definition retained'}</span></li>; })}</ul></div>
    {draft.supplied !== undefined && <div className="nb-weather-summary-section nb-weather-summary-pending"><h4>Pending supplied-file selection</h4><p>{draft.supplied.length ? draft.supplied.map(id => library.weather.find(weather => weather.id === id)?.label ?? id).join(' · ') : 'No supplied locations selected. At least one weather input must remain before applying.'}</p><p>Apply this selection in Conditions to update the assigned owner requests.</p></div>}
    {draft.locations.length > 0 && <div className="nb-weather-summary-section nb-weather-summary-pending"><h4>Pending catalogue selections · unapplied</h4><ul>{draft.locations.slice(0, limit).map(key => {
      const station = stations.get(key), snapshot = draft.locationSnapshots?.[key];
      const provider = station?.provider ?? snapshot?.provider ?? (key.startsWith('smhi:') ? 'smhi' : 'onebuilding');
      const selectedFiles = draft.files[key] ?? [], selectedYears = draft.years[key] ?? [];
      return <li key={key}><strong><span>{station?.label ?? snapshot?.label ?? key}</span><small>{provider === 'smhi' ? 'SMHI' : 'OneBuilding'}{station?.country || snapshot?.country ? ` · ${station?.country || snapshot?.country}` : ''}</small></strong>
        {provider === 'smhi' ? <span>{selectedYears.length ? `AMY candidate years: ${selectedYears.join(', ')}` : 'Choose candidate AMY years.'} <em>Complete weather coverage is unchecked.</em></span> : <span>{selectedFiles.length ? selectedFiles.map(url => { const file = station?.files?.find(item => item.url === url) ?? draft.fileSnapshots?.[url]; return file ? `${file.label}${file.sourcePeriod && !file.label.includes(file.sourcePeriod) ? ` (${file.sourcePeriod})` : ''}` : url.split('/').at(-1); }).join(' · ') : 'Choose TMY datasets.'}</span>}
      </li>;
    })}</ul>{draft.locations.length > limit && <button className="pc-button" onClick={() => setLimit(limit + 50)}>Show {Math.min(50, draft.locations.length - limit)} more selected locations</button>}</div>}
    {future.enabled && <div className="nb-weather-summary-section nb-weather-summary-pending"><h4>Future climate · pending</h4><p><strong>{future.family === 'ssp' ? 'SSP · global' : 'RCP · Europe'}</strong> · {future.scenarios.length ? future.scenarios.map(climateScenarioLabel).join(', ') : 'Choose scenarios'} · {future.periods.length ? future.periods.join(', ') : 'Choose future periods'}</p><p>{future.retainBaseline ? 'Retain baseline weather.' : 'Future scenarios only requested.'} Applies to selected source weather and the assigned baselines ({assignedNames.join(', ')}). Source calendars remain unchanged.</p><p>Model ensemble, FWG runtime and resolved weather artifacts remain outstanding.</p></div>}
    {!draft.locations.length && !future.enabled && draft.supplied === undefined && <p className="nb-caption">No pending weather selections. Assigned requests still require owner resolution and validation before execution.</p>}
    {(draft.locations.length > 0 || future.enabled) && <p className="nb-caption">Pending selections are recoverable editor state. They have not added weather cases or results to this study.</p>}
  </section>;
}
