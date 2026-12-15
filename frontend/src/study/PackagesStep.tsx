// SPDX-License-Identifier: MIT
/** The Renovation packages step of a package study, and its results table. */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, X } from 'lucide-react';
import { NumberField } from '../components/UI';
import { loadDataCatalogue, MEASURE_TYPES, type DataCatalogueExport } from '../data/epsmData';
import type { PackageRow, RunCase } from '../data/runs';
import type { StudyDocument } from './document';
import { addOwnPackage, MAX_PACKAGES, packageName, removePackage, renovationProblems, setDiscountRate, setPeriod, setStandardPackage, studyRenovation, type SinglePackage, type StudyPackage } from './renovation';

type DocumentChange = (change: (document: StudyDocument) => StudyDocument) => Promise<void>;

/** EPSM Data's renovation packages and measures, as the picker needs them. */
export interface RenovationOptions {
  packages: { id: string; name: string; description: string; steps: string[] }[];
  measures: { id: string; name: string; group: string }[];
  /** Package names by ID, for naming chosen standard packages. */
  names: Record<string, string>;
}

export function renovationOptions(data: DataCatalogueExport): RenovationOptions {
  const candidates = data.renovation.candidates;
  const packages = Object.values(data.renovation.packages ?? {}).map(item => ({
    id: item.package_id, name: item.name, description: item.description ?? '',
    steps: item.steps.map(step => MEASURE_TYPES[step.measure_type] ?? step.measure_type),
  }));
  const measures = Object.values(candidates).map(item => ({ id: item.candidate_id, name: item.name, group: MEASURE_TYPES[item.measure_type] ?? item.measure_type }));
  return { packages, measures, names: Object.fromEntries(packages.map(item => [item.id, item.name])) };
}

function useRenovationOptions(): RenovationOptions | null {
  const [options, setOptions] = useState<RenovationOptions | null>(null);
  useEffect(() => {
    let live = true;
    void loadDataCatalogue().then(({ data }) => { if (live) setOptions(renovationOptions(data)); });
    return () => { live = false; };
  }, []);
  return options;
}

/** Words for one package as the study holds it. */
export function describePackage(item: StudyPackage, options: RenovationOptions): string {
  const measureName = (id: string) => options.measures.find(measure => measure.id === id)?.name ?? id;
  const single = (value: SinglePackage) => value.kind === 'standard' ? packageName(value, options.names) : `${value.name} (${value.measures.map(measureName).join(', ')})`;
  if (item.kind === 'standard') return options.packages.find(found => found.id === item.package_id)?.steps.join(', ') ?? '';
  if (item.kind === 'measures') return item.measures.map(measureName).join(', ');
  return item.stages.map(stage => `${stage.year}: ${single(stage.package)}`).join(' · ');
}

export function PackagesStep({ document, onChange }: { document: StudyDocument; onChange: DocumentChange }) {
  const options = useRenovationOptions();
  const settings = studyRenovation(document);
  if (!options) return <p role="status">Loading EPSM Data's renovation packages…</p>;
  const chosen = new Set(settings.packages.flatMap(item => item.kind === 'standard' ? [item.package_id] : []));
  const problems = renovationProblems(document, options.names);
  const full = settings.packages.length >= MAX_PACKAGES;
  return <div className="study-fields">
    <fieldset className="study-options">
      <legend className="study-legend">EPSM Data's packages</legend>
      {options.packages.map(item => <label key={item.id} className="study-option">
        <input type="checkbox" checked={chosen.has(item.id)} disabled={full && !chosen.has(item.id)} onChange={event => void onChange(current => setStandardPackage(current, item.id, event.target.checked))}/>
        <span><strong>{item.name}</strong><small>{item.description} <Link to={`/materials?tab=package&selected=${encodeURIComponent(item.id)}`} aria-label={`${item.name}: its measures`}>Its measures</Link></small></span>
      </label>)}
    </fieldset>
    <OwnPackages document={document} options={options} onChange={onChange} disabled={full}/>
    <fieldset className="study-options">
      <legend className="study-legend">Period and discount rate</legend>
      <div className="study-input-values">
        <div className="pc-field">
          <label htmlFor="study-period">Period, years</label>
          <NumberField id="study-period" value={settings.period_years} min={10} max={100} step={1} onCommit={value => void onChange(current => setPeriod(current, value))}/>
        </div>
        <div className="pc-field">
          <label htmlFor="study-discount">Discount rate, % a year</label>
          <NumberField id="study-discount" value={Number((settings.discount_rate * 100).toFixed(2))} min={0} max={10} step={0.5} onCommit={value => void onChange(current => setDiscountRate(current, value / 100))}/>
        </div>
      </div>
      <p className="pc-help">Climate impact and costs are counted over the period. Future costs are discounted at a real rate; EPSM's default is 3 % a year.</p>
    </fieldset>
    {problems.map(problem => <p key={problem} className="pc-help" role="alert">{problem}</p>)}
    <p className="pc-help" role="status">Each building is studied as it is and with {settings.packages.length === 1 ? 'one package' : `${settings.packages.length} packages`}.</p>
  </div>;
}

/** The student's own packages: a set of measures, or packages done in stages. */
function OwnPackages({ document, options, onChange, disabled }: { document: StudyDocument; options: RenovationOptions; onChange: DocumentChange; disabled: boolean }) {
  const settings = studyRenovation(document);
  const [adding, setAdding] = useState<'measures' | 'staged' | null>(null);
  const own = settings.packages.map((item, index) => ({ item, index })).filter(({ item }) => item.kind !== 'standard');
  return <fieldset className="study-options">
    <legend className="study-legend">Your own packages</legend>
    {own.map(({ item, index }) => <div key={index} className="study-input-value study-own-package">
      <span><strong>{packageName(item)}</strong><small>{describePackage(item, options)}</small></span>
      <button type="button" className="pc-button" onClick={() => void onChange(current => removePackage(current, index))}><X size={14}/>Remove<span className="visually-hidden"> {packageName(item)}</span></button>
    </div>)}
    {adding === 'measures' && <MeasuresForm options={options} onCancel={() => setAdding(null)} onAdd={item => { setAdding(null); void onChange(current => addOwnPackage(current, item)); }}/>}
    {adding === 'staged' && <StagedForm options={options} own={settings.packages.flatMap(item => item.kind === 'measures' ? [item] : [])} onCancel={() => setAdding(null)} onAdd={item => { setAdding(null); void onChange(current => addOwnPackage(current, item)); }}/>}
    {!adding && <div className="study-run-actions">
      <button type="button" className="pc-button" disabled={disabled} onClick={() => setAdding('measures')}><Plus size={14}/>Pick your own measures</button>
      <button type="button" className="pc-button" disabled={disabled} onClick={() => setAdding('staged')}><Plus size={14}/>Renovate in stages</button>
    </div>}
  </fieldset>;
}

function MeasuresForm({ options, onAdd, onCancel }: { options: RenovationOptions; onAdd: (item: Extract<StudyPackage, { kind: 'measures' }>) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const groups = useMemo(() => [...new Set(options.measures.map(measure => measure.group))], [options]);
  const ready = name.trim() && picked.length;
  return <div className="study-option study-input">
    <div className="pc-field"><label htmlFor="own-package-name">Package name</label><input id="own-package-name" className="pc-input" value={name} onChange={event => setName(event.target.value)} placeholder="For example: Walls and windows"/></div>
    {groups.map(group => <fieldset key={group} className="study-measure-group"><legend>{group}</legend>
      {options.measures.filter(measure => measure.group === group).map(measure => <label key={measure.id}>
        <input type="checkbox" checked={picked.includes(measure.id)} onChange={event => setPicked(current => event.target.checked ? [...current, measure.id] : current.filter(id => id !== measure.id))}/>
        <span>{measure.name}</span>
      </label>)}
    </fieldset>)}
    <div className="study-run-actions">
      <button type="button" className="pc-button pc-button--primary" disabled={!ready} onClick={() => onAdd({ kind: 'measures', name: name.trim(), measures: picked })}>Add package</button>
      <button type="button" className="pc-button" onClick={onCancel}>Cancel</button>
    </div>
  </div>;
}

function StagedForm({ options, own, onAdd, onCancel }: { options: RenovationOptions; own: Extract<StudyPackage, { kind: 'measures' }>[]; onAdd: (item: Extract<StudyPackage, { kind: 'staged' }>) => void; onCancel: () => void }) {
  const year = new Date().getFullYear() + 1;
  const choices: { key: string; label: string; value: SinglePackage }[] = [
    ...options.packages.map(item => ({ key: `standard:${item.id}`, label: item.name, value: { kind: 'standard' as const, package_id: item.id } })),
    ...own.map(item => ({ key: `own:${item.name}`, label: `${item.name} (yours)`, value: item })),
  ];
  const [name, setName] = useState('');
  const [stages, setStages] = useState([{ year, key: choices[0]?.key ?? '' }, { year: year + 10, key: choices[1]?.key ?? choices[0]?.key ?? '' }]);
  const ordered = stages.every((stage, i) => i === 0 || stage.year > stages[i - 1].year);
  const ready = name.trim() && stages.length >= 2 && ordered && stages.every(stage => choices.some(choice => choice.key === stage.key));
  const change = (index: number, patch: Partial<{ year: number; key: string }>) => setStages(current => current.map((stage, i) => i === index ? { ...stage, ...patch } : stage));
  return <div className="study-option study-input">
    <div className="pc-field"><label htmlFor="staged-package-name">Package name</label><input id="staged-package-name" className="pc-input" value={name} onChange={event => setName(event.target.value)} placeholder="For example: Envelope now, heat pump later"/></div>
    {stages.map((stage, index) => <div key={index} className="study-input-values">
      <div className="pc-field"><label htmlFor={`stage-${index}-package`}>Stage {index + 1}</label>
        <select id={`stage-${index}-package`} className="pc-input" value={stage.key} onChange={event => change(index, { key: event.target.value })}>{choices.map(choice => <option key={choice.key} value={choice.key}>{choice.label}</option>)}</select>
      </div>
      <div className="pc-field"><label htmlFor={`stage-${index}-year`}>Year</label>
        <NumberField id={`stage-${index}-year`} value={stage.year} min={year - 1} max={year + 60} step={1} onCommit={value => change(index, { year: Math.round(value) })}/>
      </div>
      {stages.length > 2 && <button type="button" className="pc-button" onClick={() => setStages(current => current.filter((_, i) => i !== index))}><X size={14}/>Remove stage {index + 1}</button>}
    </div>)}
    {!ordered && <p className="pc-help" role="alert">Each stage must come in a later year than the one before.</p>}
    <div className="study-run-actions">
      <button type="button" className="pc-button" onClick={() => setStages(current => [...current, { year: (current.at(-1)?.year ?? year) + 10, key: choices[0]?.key ?? '' }])}><Plus size={14}/>Add a stage</button>
      <button type="button" className="pc-button pc-button--primary" disabled={!ready} onClick={() => onAdd({ kind: 'staged', name: name.trim(), stages: stages.map(stage => ({ year: stage.year, package: choices.find(choice => choice.key === stage.key)!.value })) })}>Add package</button>
      <button type="button" className="pc-button" onClick={onCancel}>Cancel</button>
    </div>
  </div>;
}

const whole = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const tenths = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });

/** A number from the results, or "Not known" when EPSM could not count it. */
export function rowValue(value: number | null | undefined, unit = ''): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Not known';
  return `${(Math.abs(value) >= 100 ? whole : tenths).format(value)}${unit ? ` ${unit}` : ''}`;
}

/**
 * A payback in years. EPSM leaves it empty both when it can't be counted and
 * when the savings never repay the outlay; with the outlay and savings known,
 * an empty payback means the second.
 */
export function paybackValue(years: number | null, outlay: number | null, saving: number | null): string {
  if (typeof years === 'number') return rowValue(years);
  return typeof outlay === 'number' && typeof saving === 'number' ? 'Never pays back' : 'Not known';
}

const COVERAGE: Record<string, string> = {
  energy: 'energy', carbon_a1_a5: 'climate impact of materials (A1–A5)', carbon_b4: 'climate impact of replacements (B4)',
  carbon_b6: 'climate impact of energy use (B6)', carbon_c: 'climate impact at end of life (C)', investment: 'investment',
  energy_cost: 'energy cost', replacement_cost: 'replacement cost',
};

/** What a row leaves out or only partly counts, in words. */
export function rowNotes(row: PackageRow): string[] {
  const coverage = Object.entries(row.coverage ?? {});
  const notes = [
    ...['incomplete', 'excluded'].flatMap(state => {
      const parts = coverage.filter(([, value]) => value === state).map(([key]) => COVERAGE[key] ?? key);
      return parts.length ? [`${state === 'incomplete' ? 'Partly counted' : 'Not counted'}: ${parts.join(', ')}.`] : [];
    }),
    ...(row.missing ?? []), ...(row.not_applicable ?? []), ...(row.limits ?? []),
  ];
  return notes;
}

/** A row's package, with its stage when the package is done in stages. */
function stageLabel(row: PackageRow, rows: PackageRow[]): string {
  const staged = rows.filter(other => other.package === row.package).length > 1;
  if (!staged || !row.stage) return row.package;
  return `${row.package}, stage ${row.stage}${row.year ? ` (${row.year})` : ''}`;
}

type ResultGroup = 'energy' | 'climate' | 'cost';
const GROUPS: { id: ResultGroup; title: string }[] = [{ id: 'energy', title: 'Energy' }, { id: 'climate', title: 'Climate impact' }, { id: 'cost', title: 'Cost' }];

interface ResultColumn { group: ResultGroup; title: (currency: string) => string; value: (row: PackageRow) => string }
const baseline = (row: PackageRow) => row.package === 'Baseline';
const RESULT_COLUMNS: ResultColumn[] = [
  { group: 'energy', title: () => 'Delivered energy, kWh/m² a year', value: row => rowValue(row.delivered_kwh_m2) },
  { group: 'energy', title: () => 'Energy saving, kWh a year', value: row => baseline(row) ? '–' : rowValue(row.energy_saving_kwh) },
  { group: 'climate', title: () => 'Climate impact, kg CO₂e', value: row => rowValue(row.carbon_total_kgco2e) },
  { group: 'climate', title: () => 'Climate saving, kg CO₂e', value: row => baseline(row) ? '–' : rowValue(row.carbon_saving_kgco2e) },
  { group: 'climate', title: () => 'Climate payback, years', value: row => baseline(row) ? '–' : paybackValue(row.carbon_payback_years, row.carbon_a1_a5_kgco2e, row.carbon_saving_kgco2e) },
  { group: 'cost', title: currency => `Investment, ${currency}`, value: row => rowValue(row.investment) },
  { group: 'cost', title: currency => `Global cost, ${currency}`, value: row => rowValue(row.global_cost) },
  { group: 'cost', title: () => 'Payback, years', value: row => baseline(row) ? '–' : paybackValue(row.cost_payback_years, row.investment, row.energy_cost_per_year) },
];

/** The results of a package run: one row per building, engine, package and stage, by topic. */
export function PackageResults({ cases, buildingName, engineTitle }: { cases: RunCase[]; buildingName: (id: string) => string; engineTitle: (id: string) => string }) {
  const [shown, setShown] = useState<ResultGroup[]>(['energy', 'climate', 'cost']);
  const rows = cases.flatMap(item => item.status === 'succeeded' ? (item.rows ?? []).map((row, position) => ({ item, row, position })) : []);
  const failed = cases.filter(item => item.status !== 'succeeded');
  const currency = rows.find(({ row }) => row.currency)?.row.currency ?? 'SEK';
  const columns = RESULT_COLUMNS.filter(column => shown.includes(column.group));
  const toggle = (group: ResultGroup, on: boolean) => setShown(current => on ? GROUPS.map(item => item.id).filter(id => id === group || current.includes(id)) : current.filter(id => id !== group));
  return <>
    <p className="pc-help">Results of the latest run. Savings are against the building as it is. Climate impact and costs are totals over the study's period; a number EPSM could not count says "Not known".</p>
    <fieldset className="result-groups"><legend>Show</legend>{GROUPS.map(group => <label key={group.id}><input type="checkbox" checked={shown.includes(group.id)} disabled={shown.length === 1 && shown.includes(group.id)} onChange={event => toggle(group.id, event.target.checked)}/>{group.title}</label>)}</fieldset>
    <div className="pc-table-wrap"><table className="pc-table study-results">
      <thead><tr>
        <th scope="col">Building</th><th scope="col">Engine</th><th scope="col">Package</th>
        {columns.map(column => <th key={column.title('')} scope="col">{column.title(currency)}</th>)}
        <th scope="col">Notes</th>
      </tr></thead>
      <tbody>
        {rows.map(({ item, row, position }) => {
          const notes = rowNotes(row);
          return <tr key={`${item.index}-${position}`}>
            <td data-label="Building">{buildingName(item.buildingId)}</td>
            <td data-label="Engine">{engineTitle(item.engine)}</td>
            <td data-label="Package">{stageLabel(row, item.rows ?? [])}{row.package_id && <> · <Link to={`/materials?tab=package&selected=${encodeURIComponent(row.package_id)}`}>measures</Link></>}{row.status !== 'complete' && <small className="cell-detail">{row.status}</small>}</td>
            {columns.map(column => <td key={column.title('')} data-label={column.title(currency)}>{column.value(row)}</td>)}
            <td data-label="Notes">{notes.length ? <details><summary>{notes.length === 1 ? '1 note' : `${notes.length} notes`}</summary><ul>{notes.map(note => <li key={note}>{note}</li>)}</ul></details> : '–'}</td>
          </tr>;
        })}
        {failed.map(item => <tr key={`failed-${item.index}`}>
          <td data-label="Building">{buildingName(item.buildingId)}</td>
          <td data-label="Engine">{engineTitle(item.engine)}</td>
          <td data-label="Result" colSpan={columns.length + 2}>{item.status === 'failed' ? `Failed: ${item.error || 'no reason given'}` : 'Not run yet'}</td>
        </tr>)}
      </tbody>
    </table></div>
  </>;
}
