// SPDX-License-Identifier: MIT
/** The Material Database tab with the constructions a student made, to rename or delete. */
import { useEffect, useState } from 'react';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { EmptyState, Loading, Notice, ResponsiveInspector } from '../components/UI';
import { AUTHORING_UNAVAILABLE, constructionClient, type SavedConstruction } from '../data/constructions';
import { BUILDING_PARTS, STATES } from '../data/epsmData';
import { describeBuildingType } from '../domain/catalogueLabels';

export function OwnConstructions({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string | null) => void }) {
  const [saved, setSaved] = useState<SavedConstruction[] | null>(null);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');
  useEffect(() => {
    if (!constructionClient) return;
    let live = true;
    void constructionClient.list().then(found => { if (live) setSaved(found); }, error => { if (live) setProblem(error instanceof Error ? error.message : String(error)); });
    return () => { live = false; };
  }, []);
  const selected = saved?.find(item => item.id === selectedId);
  useEffect(() => { setName(selected?.name ?? ''); }, [selected]);

  if (!constructionClient) return <Notice>{AUTHORING_UNAVAILABLE}</Notice>;
  if (!saved) return problem ? <Notice tone="danger">{problem}</Notice> : <Loading label="Loading your constructions…"/>;

  async function rename(item: SavedConstruction) {
    try {
      const renamed = await constructionClient!.rename(item.id, name);
      setSaved(current => current?.map(entry => entry.id === renamed.id ? renamed : entry) ?? null);
      setProblem('');
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  }
  async function remove(item: SavedConstruction) {
    if (!window.confirm(`Delete ${item.name}? Studies that already compare it keep their copy.`)) return;
    await constructionClient!.remove(item.id);
    setSaved(current => current?.filter(entry => entry.id !== item.id) ?? null);
    onSelect(null);
  }
  const from = (item: SavedConstruction) => `${describeBuildingType(item.archetype) ?? item.archetype}, ${STATES[item.state] ?? item.state}`;

  return <div className={`catalogue-layout ${selected ? 'has-selection' : ''}`}>
    <div className="pc-table-wrap">
      <table className="pc-table">
        <caption>Constructions you made</caption>
        <thead><tr><th>Name</th><th>Building part</th><th>U-value, W/(m²·K)</th></tr></thead>
        <tbody>{saved.map(item => <tr key={item.id} data-selected={selected?.id === item.id}>
          <th scope="row"><button className="table-link" onClick={() => onSelect(item.id)}>{item.name}</button><small className="cell-detail">Copied from {from(item)}</small></th>
          <td>{BUILDING_PARTS[item.part] ?? item.part}</td>
          <td>{item.uValue.toFixed(3)}</td>
        </tr>)}</tbody>
      </table>
      {!saved.length && <EmptyState title="No constructions yet">Open a construction in the Constructions tab and choose Copy and edit.</EmptyState>}
    </div>
    {selected ? <ResponsiveInspector className="record-inspector" label="Selected construction" onClose={() => onSelect(null)}>
      <button className="text-link" onClick={() => onSelect(null)}><ArrowLeft size={14}/>Close</button>
      <p className="eyebrow">YOUR CONSTRUCTION</p>
      <h2>{selected.name}</h2>
      <dl className="property-list">
        <div><dt>Building part</dt><dd>{BUILDING_PARTS[selected.part] ?? selected.part}</dd></div>
        <div><dt>Copied from</dt><dd>{from(selected)}</dd></div>
        <div><dt>U-value</dt><dd>{selected.uValue.toFixed(3)} W/(m²·K)</dd></div>
        <div><dt>Copied U-value</dt><dd>{selected.baseUValue.toFixed(3)} W/(m²·K)</dd></div>
        <div><dt>Checked by</dt><dd>EPSM Data {selected.dataVersion}</dd></div>
      </dl>
      <p>Compare it with the building as it is in a Compare study's Versions step.</p>
      <div className="pc-field"><label htmlFor="own-construction-name">Name</label><input id="own-construction-name" className="pc-input" value={name} onChange={event => setName(event.target.value)}/></div>
      <div className="study-row-actions">
        <button type="button" className="pc-button" disabled={!name.trim() || name === selected.name} onClick={() => void rename(selected)}><Pencil size={14}/>Rename</button>
        <button type="button" className="pc-button" onClick={() => void remove(selected)}><Trash2 size={14}/>Delete</button>
      </div>
      {problem && <Notice tone="danger">{problem}</Notice>}
    </ResponsiveInspector> : <aside className="record-inspector empty-inspector" aria-label="Details"><h2>Your own constructions.</h2><p>Select one to rename or delete it.</p></aside>}
  </div>;
}
