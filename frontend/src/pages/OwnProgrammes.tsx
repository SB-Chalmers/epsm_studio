// SPDX-License-Identifier: MIT
/** The Material Database tab with the operating programmes a student made, to look at, rename or delete. */
import { useEffect, useState } from 'react';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { EmptyState, Loading, Notice, ResponsiveInspector } from '../components/UI';
import { PROGRAMME_AUTHORING_UNAVAILABLE, programmeClient, type SavedProgramme } from '../data/programmes';
import { PROGRAMME_VALUES, SCHEDULE_LABELS, useLabel } from './ProgrammeEditorPage';
import { SERIES_COLOURS } from './OperatingSchedules';

const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 3 });

/** A small picture of a weekday: one row per schedule, darker where more of it applies. */
function WeekdayStrip({ programme }: { programme: SavedProgramme }) {
  const rows = Object.entries(programme.schedules).filter(([id]) => id in SERIES_COLOURS);
  return <div className="programme-strip" aria-hidden="true">
    {rows.map(([id, week]) => <div key={id} className="programme-strip-row"><span>{SCHEDULE_LABELS[id] ?? id}</span>
      <div>{week.weekday.map((value, hour) => <i key={hour} style={{ background: SERIES_COLOURS[id], opacity: 0.12 + 0.88 * value }}/>)}</div></div>)}
  </div>;
}

function UseName({ use }: { use: string }) { return <>{useLabel(use)}</>; }

export function OwnProgrammes({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const [saved, setSaved] = useState<SavedProgramme[] | null>(null);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');
  useEffect(() => {
    if (!programmeClient) return;
    let live = true;
    void programmeClient.list().then(found => { if (live) setSaved(found); }, error => { if (live) setProblem(error instanceof Error ? error.message : String(error)); });
    return () => { live = false; };
  }, []);
  const selected = saved?.find(item => item.id === selectedId);
  useEffect(() => { setName(selected?.name ?? ''); }, [selected]);

  if (!programmeClient) return <Notice>{PROGRAMME_AUTHORING_UNAVAILABLE}</Notice>;
  if (!saved) return problem ? <Notice tone="danger">{problem}</Notice> : <Loading label="Loading your programmes…"/>;

  async function rename(item: SavedProgramme) {
    try {
      const renamed = await programmeClient!.rename(item.id, name);
      setSaved(current => current?.map(entry => entry.id === renamed.id ? renamed : entry) ?? null);
      setProblem('');
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  }
  async function remove(item: SavedProgramme) {
    if (!window.confirm(`Delete ${item.name}? Studies that already compare it keep their copy.`)) return;
    await programmeClient!.remove(item.id);
    setSaved(current => current?.filter(entry => entry.id !== item.id) ?? null);
    onSelect(null);
  }

  return <div className={`catalogue-layout ${selected ? 'has-selection' : ''}`}>
    <div className="pc-table-wrap">
      <table className="pc-table">
        <caption>Operating programmes you made</caption>
        <thead><tr><th>Name</th><th>Copied from</th><th>Hours with everyone present, a year</th></tr></thead>
        <tbody>{saved.map(item => <tr key={item.id} data-selected={selected?.id === item.id}>
          <th scope="row"><button className="table-link" onClick={() => onSelect(item.id)}>{item.name}</button></th>
          <td><UseName use={item.use}/></td>
          <td>{number.format(item.totals.occupied_hours)}</td>
        </tr>)}</tbody>
      </table>
      {!saved.length && <EmptyState title="No programmes yet">Open the Operating schedules tab, pick a building use and choose Copy and edit this programme.</EmptyState>}
    </div>
    {selected ? <ResponsiveInspector className="record-inspector" label="Selected programme" onClose={() => onSelect(null)}>
      <button className="text-link" onClick={() => onSelect(null)}><ArrowLeft size={14}/>Close</button>
      <p className="eyebrow">YOUR PROGRAMME</p>
      <h2>{selected.name}</h2>
      <WeekdayStrip programme={selected}/>
      <dl className="property-list">
        <div><dt>Copied from</dt><dd><UseName use={selected.use}/></dd></div>
        {PROGRAMME_VALUES.filter(item => item.id in selected.values).map(item => <div key={item.id}><dt>{item.label}</dt><dd>{number.format(selected.values[item.id])} {item.unit}</dd></div>)}
        <div><dt>Heat from people and equipment, a year</dt><dd>{number.format(selected.totals.people_kwh_m2 + selected.totals.equipment_kwh_m2)} kWh/m²</dd></div>
        <div><dt>Checked with</dt><dd>{Object.entries(selected.versions).map(([pkg, version]) => `${pkg} ${version}`).join(', ')}</dd></div>
      </dl>
      <div className="pc-field">
        <label htmlFor="programme-rename">Name</label>
        <input id="programme-rename" className="pc-input" value={name} onChange={event => setName(event.target.value)}/>
      </div>
      {problem && <Notice tone="danger">{problem}</Notice>}
      <div className="page-actions">
        <button className="pc-button" disabled={!name.trim() || name === selected.name} onClick={() => void rename(selected)}><Pencil size={14}/>Rename</button>
        <button className="pc-button" onClick={() => void remove(selected)}><Trash2 size={14}/>Delete</button>
      </div>
      <p className="pc-help">A Compare study offers your programmes as versions in its Inputs step.</p>
    </ResponsiveInspector> : null}
  </div>;
}
