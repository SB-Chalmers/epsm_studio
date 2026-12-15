// SPDX-License-Identifier: MIT
/**
 * EPSM Data's reference datasets in the Material Database: operating
 * profiles, ventilation and heating templates, the renovation cost model and
 * cost indices, service lives, end-of-life factors, energy carriers and
 * Boverket's energy-class rules. They come from the catalogue export's
 * `reference` section exactly as EPSM Data ships them; Studio only lays them
 * out and puts names and units on their keys.
 */
import type { ReactNode } from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { CatalogueItem } from '../domain/types';
import { loadDataCatalogue, referenceDataset, type ReferenceDatasetJson } from '../data/epsmData';
import { Loading, Notice } from '../components/UI';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Record_ = { [key: string]: Json };

const isRecord = (value: Json | undefined): value is Record_ => typeof value === 'object' && value !== null && !Array.isArray(value);
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Units that EPSM Data writes into its key names, in words. */
const UNITS: [RegExp, string][] = [
  [/_kgco2e_per_kg$/, 'kg CO₂e/kg'], [/_kgco2e_per_kwh$/, 'kg CO₂e/kWh'], [/_kwh_m2_year$/, 'kWh/m² a year'], [/_kwh_m2$/, 'kWh/m²'],
  [/_w_m2$/, 'W/m²'], [/_l_s_m2$/, 'L/(s·m²)'], [/_l_s$/, 'L/s'], [/_w_m2k$/, 'W/(m²·K)'], [/_m2$/, 'm²'], [/_years$/, 'years'],
  [/_c$/, '°C'], [/_m$/, 'm'], [/_kw$/, 'kW'], [/_kwh$/, 'kWh'], [/_w$/, 'W'], [/_h$/, 'h'], [/_sek$/, 'SEK'],
];

/** Keys whose plain reading isn't their spelling. */
const WORDS: Record<string, string> = { source_uri: 'Source', profile_id: 'Profile ID', boverket_id: 'Boverket ID', area_basis: 'Area basis' };

/** A key as a label with its unit, for example "dhw_kwh_m2_year" → "Dhw (kWh/m² a year)". */
export function keyLabel(key: string): string {
  if (WORDS[key]) return WORDS[key];
  for (const [pattern, unit] of UNITS) {
    if (pattern.test(key)) {
      const name = key.replace(pattern, '').replace(/_/g, ' ').trim();
      return `${sentence(name || key)} (${unit})`;
    }
  }
  return sentence(key.replace(/_/g, ' '));
}

const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 4 });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function scalar(value: Json, key = ''): string {
  if (value === null) return '–';
  if (typeof value === 'number') return /year|era/.test(key) && Number.isInteger(value) ? String(value) : number.format(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.map(item => scalar(item)).join(', ');
  return String(value);
}
/** A scalar, with web addresses as links. */
function Shown({ value, name = '' }: { value: Json; name?: string }) {
  return typeof value === 'string' && /^https?:\/\/\S+$/.test(value) ? <a href={value} target="_blank" rel="noreferrer">{value}</a> : <>{scalar(value, name)}</>;
}
const isScalar = (value: Json) => !isRecord(value) && !(Array.isArray(value) && value.some(item => isRecord(item) || Array.isArray(item)));
const flatRecords = (value: Json[]) => value.length > 0 && value.every(item => isRecord(item));

/** Rows of records as a table, one column per key; nested values are summarised. */
function RecordTable({ rows, idLabel, label }: { rows: [string | null, Record_][]; idLabel?: string; label: string }) {
  const columns = [...new Set(rows.flatMap(([, row]) => Object.keys(row)))];
  return <div className="pc-table-wrap reference-table" tabIndex={0} role="region" aria-label={label}><table className="pc-table">
    <thead><tr>{idLabel && <th scope="col">{idLabel}</th>}{columns.map(column => <th key={column} scope="col">{keyLabel(column)}</th>)}</tr></thead>
    <tbody>{rows.map(([id, row], index) => <tr key={id ?? index}>
      {idLabel && <th scope="row"><code className="record-id">{id}</code></th>}
      {columns.map(column => <td key={column}>{column in row ? (isScalar(row[column]) ? <Shown value={row[column]} name={column}/> : <Value value={row[column]} depth={2} label={`${label}, ${id ?? index + 1}, ${keyLabel(column)}`}/>) : ''}</td>)}
    </tr>)}</tbody>
  </table></div>;
}

/** Any value of a dataset, laid out by its shape. */
function Value({ value, depth = 0, label }: { value: Json; depth?: number; label: string }): ReactNode {
  const compact = depth > 0;
  const open = depth === 1;
  if (isScalar(value)) {
    if (Array.isArray(value) && value.length === 12 && value.every(item => typeof item === 'number')) {
      return <table className="pc-table monthly" tabIndex={0} aria-label={`${label}, by month`}><thead><tr>{MONTHS.map(month => <th key={month} scope="col">{month}</th>)}</tr></thead><tbody><tr>{value.map((item, index) => <td key={index}>{scalar(item)}</td>)}</tr></tbody></table>;
    }
    return <>{scalar(value)}</>;
  }
  if (Array.isArray(value)) {
    if (flatRecords(value)) return compact ? <details open={open}><summary>{value.length} entries</summary><RecordTable rows={value.map(row => [null, row as Record_])} label={label}/></details> : <RecordTable rows={value.map(row => [null, row as Record_])} label={label}/>;
    return <ol>{value.map((item, index) => <li key={index}><Value value={item} depth={depth + 1} label={`${label}, ${index + 1}`}/></li>)}</ol>;
  }
  const record = value as Record_;
  const entries = Object.entries(record);
  // A map of IDs to records reads best as a table with the ID first.
  if (entries.length > 1 && entries.every(([, item]) => isRecord(item) && Object.values(item).every(inner => isScalar(inner)))) {
    const table = <RecordTable rows={entries.map(([id, item]) => [id, item as Record_])} idLabel="ID" label={label}/>;
    return compact ? <details open={open}><summary>{entries.length} entries</summary>{table}</details> : table;
  }
  const list = <dl className="property-list reference-properties">{entries.map(([key, item]) => <div key={key}><dt>{keyLabel(key)}</dt><dd>{isScalar(item) ? <Shown value={item} name={key}/> : <Value value={item} depth={depth + 1} label={`${label}, ${keyLabel(key)}`}/>}</dd></div>)}</dl>;
  return compact ? <details open={open}><summary>{entries.length} values</summary>{list}</details> : list;
}

const HEADER_KEYS = ['basis', 'purpose', 'description', 'standard_name', 'in_force_from', 'publication_date', 'version', 'source_uri', 'currency', 'price_year', 'includes_vat', 'area_basis'];
const HIDDEN_KEYS = ['schema_version', 'sources', 'source_sha256'];

/** One reference dataset, full width: what it is, where it comes from, then its contents. */
export function ReferenceDataset({ dataset }: { dataset: ReferenceDatasetJson }) {
  const sources = isRecord(dataset.sources) ? Object.entries(dataset.sources) : [];
  const header = [...HEADER_KEYS.filter(key => key in dataset && isScalar(dataset[key])), ...Object.keys(dataset).filter(key => !HEADER_KEYS.includes(key) && !HIDDEN_KEYS.includes(key) && isScalar(dataset[key]))];
  const sections = Object.entries(dataset).filter(([key]) => !header.includes(key) && !HIDDEN_KEYS.includes(key));
  return <div className="reference-dataset">
    {header.length > 0 && <dl className="property-list reference-properties">{header.map(key => <div key={key}><dt>{keyLabel(key)}</dt><dd><Shown value={dataset[key]} name={key}/></dd></div>)}</dl>}
    {sources.length > 0 && <><h3>Sources</h3><ul className="reference-sources">{sources.map(([id, source]) => {
      const item = isRecord(source) ? source : {};
      return <li key={id}><strong>{scalar(item.title ?? id)}</strong>{item.publisher ? `, ${scalar(item.publisher)}` : ''}{item.year ? ` (${scalar(item.year, 'year')})` : ''}. {item.licence ? <>Licence: {scalar(item.licence).replace(/\.$/, '')}. </> : null}{typeof item.url === 'string' && /^https?:/.test(item.url) ? <a href={item.url} target="_blank" rel="noreferrer">Link</a> : null}{item.note ? <small className="cell-detail">{scalar(item.note)}</small> : null}<small className="cell-detail">Source ID <code className="record-id">{id}</code></small></li>;
    })}</ul></>}
    {sections.map(([key, value]) => <Fragment key={key}><h3>{keyLabel(key)}</h3><Value value={value} label={keyLabel(key)}/></Fragment>)}
  </div>;
}

/** The selected reference record, in place of the list, with its dataset loaded from the bundled export. */
export function ReferencePanel({ item, onClose }: { item: CatalogueItem; onClose: () => void }) {
  const [dataset, setDataset] = useState<ReferenceDatasetJson | null | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let active = true;
    setDataset(undefined);
    void loadDataCatalogue().then(({ data }) => { if (active) setDataset(referenceDataset(data, item.id)); }).catch(() => { if (active) setDataset(null); });
    return () => { active = false; };
  }, [item.id]);
  useEffect(() => { heading.current?.scrollIntoView?.({ block: 'start' }); heading.current?.focus({ preventScroll: true }); }, [item.id]);
  return <section className="reference-panel" aria-labelledby="reference-title">
    <div className="section-heading"><div><p className="eyebrow">REFERENCE DATA · {item.category.toUpperCase()}</p><h2 id="reference-title" ref={heading} tabIndex={-1}>{item.name}</h2></div><button className="text-link" onClick={onClose}><ArrowLeft size={14}/>All reference data</button></div>
    <p className="pc-help">Read-only · EPSM Data ID <code className="record-id">{item.id.replace(/^reference:/, '')}</code> · {item.source}</p>
    {dataset === undefined ? <Loading label="Loading the dataset…"/> : dataset === null ? <Notice tone="danger">This dataset isn't in the bundled EPSM Data export.</Notice> : <ReferenceDataset dataset={dataset}/>}
  </section>;
}
