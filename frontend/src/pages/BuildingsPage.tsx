// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { studioClient, studioDrafts } from '../data/client';
import { getReadiness } from '../domain/logic';
import { dataRelease, loadDataCatalogue, typicalConstructions, type DataCatalogueExport } from '../data/epsmData';
import { describeBuildingType } from '../domain/catalogueLabels';
import { isMadeUp } from '../data/lake';
import { propertyLabels, type Building, type CatalogueItem, type Point, type ProjectPageProps, type PropertyKey } from '../domain/types';
import { ScenePreview } from '../components/ScenePreview';
import { SpatialMap } from '../components/SpatialMap';
import { FootprintEditor } from '../components/FootprintEditor';
import { RoofPicker, ShapePicker } from '../components/ShapePicker';
import type { ShapeOutline } from '../domain/buildingShapes';
import { FootprintCheck } from '../components/FootprintCheck';
import { footprintClient } from '../data/footprints';
import { bulkEdit, centre, resetBuildingField, setBuildingField, toGeographic, toLocal } from '../components/spatial';
import { heatingChoices } from '../study/subjects';
import '../components/spatial.css';

const numericKeys: PropertyKey[] = ['year', 'height', 'storeys', 'area'];
const fabricOptions = ['existing', 'standard', 'advanced', 'single configuration', 'unknown'];
const functionOptions = ['multi_family', 'single_family', 'office', 'school', 'generic'];
const selectOptions: Partial<Record<PropertyKey, string[]>> = { function: functionOptions, fabric: fabricOptions, heating: heatingChoices.map(choice => choice.label) };
const fieldOrder = Object.keys(propertyLabels) as PropertyKey[];
const valueLabel = (value: string | number | null) => value === null || value === '' ? 'Not available' : String(value);
const toValue = (key: PropertyKey, raw: string): string | number | null => raw === '' ? null : numericKeys.includes(key) ? Number(raw) : raw;

export function BuildingsPage({ project, onRefresh }: ProjectPageProps) {
  const [params, setParams] = useSearchParams();
  const [buildings, setBuildings] = useState<Building[]>(() => structuredClone(project.buildings));
  const [data, setData] = useState<DataCatalogueExport | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueItem[]>([]), [group, setGroup] = useState<string[]>([]);
  const [filter, setFilter] = useState(''), [onlyMissing, setOnlyMissing] = useState(false);
  const [dirty, setDirty] = useState(false), [saving, setSaving] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const [bulkKey, setBulkKey] = useState<PropertyKey>('fabric'), [bulkValue, setBulkValue] = useState('existing'), [bulkMode, setBulkMode] = useState<'fill_missing' | 'replace'>('fill_missing'), [preview, setPreview] = useState(false);
  const [archetype, setArchetype] = useState('mf_se02'), [assignmentMode, setAssignmentMode] = useState<'fill_missing' | 'replace'>('fill_missing');
  const [geometryOpen, setGeometryOpen] = useState(false);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 640px)').matches), [inspectorOpen, setInspectorOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null), returnFocus = useRef<HTMLElement | null>(null);
  useEffect(() => { const query = window.matchMedia('(max-width: 640px)'); const update = () => setMobile(query.matches); query.addEventListener('change', update); return () => query.removeEventListener('change', update); }, []);
  useEffect(() => { if (mobile && inspectorOpen && dialog.current && !dialog.current.open) dialog.current.showModal(); else if (dialog.current?.open) dialog.current.close(); }, [mobile, inspectorOpen]);
  const openInspector = () => { returnFocus.current = document.activeElement as HTMLElement; setInspectorOpen(true); };

  const baseRevision = useRef(project.revision);
  const [draftReady, setDraftReady] = useState(false);
  useEffect(() => {
    let cancelled = false; setDraftReady(false); setBuildings(structuredClone(project.buildings)); setDirty(false); baseRevision.current = project.revision;
    void studioDrafts.get<{ baseRevision: number; buildings: Building[] }>(`buildings:${project.id}`).then(draft => {
      if (cancelled) return;
      if (draft) { setBuildings(draft.buildings); baseRevision.current = draft.baseRevision; setDirty(true); setMessage('Recovered your unsaved building edits. Save when you are ready.'); if (draft.baseRevision !== project.revision) setError('Your edits are based on an older version of this project. They are kept. Check or discard them before you save.'); }
      setDraftReady(true);
    }).catch(failure => { if (!cancelled) setError(`Draft recovery unavailable: ${String(failure)}`); });
    return () => { cancelled = true; };
  // Restore per project, while the revision effect below preserves local dirty edits.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);
  useEffect(() => {
    if (!draftReady) return;
    if (!dirty) { setBuildings(structuredClone(project.buildings)); baseRevision.current = project.revision; }
    else if (project.revision !== baseRevision.current) setError('This project changed in another tab. Your edits are kept. Discard them to load the saved version.');
  }, [project.revision, draftReady]);
  useEffect(() => { if (!draftReady || !dirty) return; void studioDrafts.set(`buildings:${project.id}`, { baseRevision: baseRevision.current, buildings }).catch(failure => setError(`Draft could not be saved: ${String(failure)}`)); }, [buildings, dirty, draftReady, project.id]);
  useEffect(() => { loadDataCatalogue().then(found => { setCatalogue(found.items); setData(found.data); }).catch(failure => setError(String(failure))); }, []);
  const selected = buildings.find(building => building.id === params.get('selected')) ?? buildings[0];
  const view = ['table', 'map', '3d'].includes(params.get('view') ?? '') ? params.get('view')! : 'table';
  const select = (id: string) => { if (!buildings.some(building => building.id === id)) { setMessage('Surrounding buildings only cast shade. Select a building you are studying to change its values.'); return; } setParams(previous => { previous.set('selected', id); return previous; }, { replace: true }); setGeometryOpen(false); if (mobile) openInspector(); };
  const changeView = (value: string) => setParams(previous => { previous.set('view', value); if (selected) previous.set('selected', selected.id); return previous; });
  const edit = (next: Building[]) => { setBuildings(next); setDirty(true); setMessage(''); setPreview(false); };
  const withRoof = (building: Building, roof: Building['roof']): Building => { const { roof: _previous, ...rest } = building; return roof && roof.shape !== 'flat' ? { ...rest, roof } : rest; };
  const placeFootprint = (id: string, points: Point[], holes?: Point[][]) => edit(buildings.map(building => {
    if (building.id !== id) return building;
    const reference = centre(building.footprint);
    const place = (ring: Point[]) => building.coordinateSpace === 'geographic' ? ring.map(point => toGeographic(point, reference)) : ring;
    const footprint = place(points);
    const { holes: previousHoles, ...rest } = building;
    const nextHoles = holes === undefined ? previousHoles : holes.map(place);
    return { ...rest, footprint, ...(nextHoles?.length ? { holes: nextHoles } : {}), components: building.components.map(component => ({ ...component, footprint })) };
  }));
  const applyShape = (id: string, outline: ShapeOutline) => {
    const building = buildings.find(item => item.id === id);
    if (!building) return;
    // Keep the building where it stands: centre the new outline on its current centre.
    const offset = building.coordinateSpace === 'geographic' ? [0, 0] : centre(building.footprint);
    const move = (ring: Point[]) => ring.map(([x, y]) => [x + offset[0], y + offset[1]] as Point);
    placeFootprint(id, move(outline.exterior), outline.holes.map(move));
  };
  const editField = (id: string, key: PropertyKey, value: string | number | null) => edit(buildings.map(building => building.id === id ? setBuildingField(building, key, value) : building));
  const missingCount = (building: Building) => fieldOrder.filter(key => building.fields[key].value === null || building.fields[key].value === '').length;
  const shown = buildings.filter(building => building.name.toLowerCase().includes(filter.toLowerCase()) && (!onlyMissing || missingCount(building) > 0));
  const readiness = getReadiness({ ...project, buildings });
  const bulkAfter = useMemo(() => bulkEdit(buildings, group, bulkKey, toValue(bulkKey, bulkValue), bulkMode), [buildings, group, bulkKey, bulkValue, bulkMode]);
  const changes = buildings.map((building, index) => ({ building, before: building.fields[bulkKey].value, after: bulkAfter[index].fields[bulkKey].value })).filter(change => change.before !== change.after);
  const save = async () => {
    setSaving(true); setError('');
    try { const saved = await studioClient.updateProject(project.id, { buildings }, baseRevision.current); baseRevision.current = saved.revision; await studioDrafts.remove(`buildings:${project.id}`); await onRefresh(); setDirty(false); setMessage('Building inputs saved.'); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); } finally { setSaving(false); }
  };
  const applyArchetype = () => {
    const ids = group.length ? group : selected ? [selected.id] : [];
    const definitions: Partial<Record<PropertyKey, string>> = { archetype, ...(data ? typicalConstructions(data, archetype) : {}), operation: archetype.startsWith('office') ? 'Sveby office · explicit calendar' : archetype.startsWith('school') ? 'Sveby school · explicit calendar' : archetype.startsWith('generic') ? '' : 'Sveby residential' };
    edit(buildings.map(building => {
      if (!ids.includes(building.id)) return building;
      const fields = { ...building.fields };
      for (const [rawKey, value] of Object.entries(definitions)) {
        const key = rawKey as PropertyKey, previous = fields[key];
        if (!value || (assignmentMode === 'fill_missing' && previous.value !== null && previous.value !== '')) continue;
        fields[key] = { value, origin: 'catalogue', source: `Typical value for ${describeBuildingType(archetype)?.toLowerCase() ?? 'this building type'}, as built${data ? `, from ${dataRelease(data)}` : ''}. Check it against the building's records.`, original: previous.original ?? { value: previous.value, origin: previous.origin, source: previous.source } };
      }
      return { ...building, fields };
    }));
    setMessage('Typical values for this building type are filled in. Heating, ventilation, the state of the walls and values from records were left as they were.');
  };
  const selectionList = <div className="spatial-selection-list" aria-label="Building selection">{shown.map(building => <button key={building.id} type="button" className="spatial-list-item" aria-pressed={selected?.id === building.id} onClick={() => select(building.id)}><strong>{building.name}</strong><span>{building.included ? 'Included' : 'Excluded'} · {missingCount(building) ? `${missingCount(building)} missing inputs` : 'Values filled in'}</span></button>)}</div>;
  const inspector = selected ? <><div className="spatial-inspector-heading"><p className="spatial-eyebrow">Selected building</p><h2>{selected.name}</h2><code>{selected.id}</code></div><label className="spatial-checkbox"><input type="checkbox" checked={selected.included} onChange={event => edit(buildings.map(building => building.id === selected.id ? { ...building, included: event.target.checked } : building))} />Include in simulations</label>
        <section className="spatial-evidence"><h3>Certificate evidence</h3><p><strong>{selected.epc.status === 'qualified' ? 'Qualified single-building EPC' : selected.epc.status === 'shared' ? 'Shared certificate' : selected.epc.status === 'conflict' ? 'Conflicting certificates' : 'No usable certificate'}</strong></p><p>{selected.epc.label}</p>{selected.epc.status === 'qualified' ? <><p>Observed annual energy: <strong>{selected.epc.observedEnergy === null ? 'Not available' : `${selected.epc.observedEnergy} kWh/m²`}</strong></p><p className="spatial-hint">Measured use from the certificate. It is there to compare with, and doesn't change the model.</p><label className="spatial-checkbox"><input type="checkbox" checked={selected.epc.reviewed ?? false} onChange={event => edit(buildings.map(building => building.id === selected.id ? { ...building, epc: { ...building.epc, reviewed: event.target.checked } } : building))} />I checked the certificate</label></> : <p className="spatial-hint">{selected.epc.status === 'shared' ? 'Shared values are not allocated across individual buildings.' : selected.epc.status === 'conflict' ? 'The certificates disagree, so none is picked for you.' : 'Fill in the missing values yourself.'}</p>}</section>
        <div className="spatial-inspector-fields">{fieldOrder.map(key => { const field = selected.fields[key]; return <label key={key} className="spatial-field" htmlFor={`field-${key}`}><span>{propertyLabels[key]}</span>{selectOptions[key] ? <select id={`field-${key}`} className="pc-input" value={String(field.value ?? '')} onChange={event => editField(selected.id, key, event.target.value || null)}><option value="">Not available</option>{[...new Set([String(field.value ?? ''), ...selectOptions[key]!])].filter(Boolean).map(value => <option key={value}>{value}</option>)}</select> : <input id={`field-${key}`} className="pc-input" type={numericKeys.includes(key) ? 'number' : 'text'} min={numericKeys.includes(key) ? 1 : undefined} step={key === 'height' || key === 'area' ? 'any' : '1'} value={field.value ?? ''} placeholder="Not available" onChange={event => editField(selected.id, key, toValue(key, event.target.value))} list={['wall', 'roof', 'floor'].includes(key) ? `catalogue-${key}` : undefined} />}
          <span className={`spatial-origin spatial-origin--${field.origin}`}>{field.origin === 'source' && isMadeUp(field.source) ? '○ Made-up example' : field.origin === 'source' ? '● Source observation' : field.origin === 'catalogue' ? '△ Catalogue assumption' : field.origin === 'override' ? '◇ User authored' : '□ Missing value'}</span><span className="spatial-source">{field.source}</span>{field.original && <button type="button" className="spatial-text-button" onClick={() => edit(buildings.map(building => building.id === selected.id ? resetBuildingField(building, key) : building))}>Reset to original · {valueLabel(field.original.value)}</button>}{['wall', 'roof', 'floor'].includes(key) && <datalist id={`catalogue-${key}`}>{catalogue.filter(item => item.kind === 'construction').map(item => <option key={item.id} value={item.name} />)}</datalist>}</label>; })}</div>
        <section className="spatial-evidence"><h3>Building parts</h3><p className="spatial-hint">Changing the building's height changes every part. To give parts different heights, change them one by one here.</p>{selected.components.map(component => <label className="spatial-field" key={component.id}>{component.name} height (m)<input className="pc-input" type="number" min="1" step="any" value={component.height ?? ''} placeholder="Not available" onChange={event => { const height = event.target.value === '' ? null : Number(event.target.value); edit(buildings.map(building => { if (building.id !== selected.id) return building; const components = building.components.map(part => part.id === component.id ? { ...part, originalHeight: 'originalHeight' in part ? part.originalHeight : part.height, height } : part); const highest = Math.max(...components.map(part => part.height ?? 0)); return { ...setBuildingField(building, 'height', highest || null), components }; })); }} /></label>)}</section>
        <section className="spatial-evidence"><RoofPicker compact value={selected.roof} onChange={roof => edit(buildings.map(building => building.id === selected.id ? withRoof(building, roof) : building))} /></section>
        {project.route === 'custom' && <button className="pc-button" onClick={() => setGeometryOpen(value => !value)}>{geometryOpen ? 'Close footprint editor' : 'Edit custom footprint'}</button>}
      </> : null;
  return <div className="spatial-page">
    <div className="spatial-heading"><div><p className="spatial-eyebrow">Project inputs · revision {project.revision}{dirty ? ' + unsaved edits' : ''}</p><h1>Buildings</h1><p>Check each building's values. Values from records and values you chose are shown apart.</p></div><div className="spatial-actions"><button className="pc-button pc-button--primary" disabled={!dirty || saving} onClick={save}>{saving ? 'Saving…' : 'Save inputs'}</button><Link className="pc-button" to={`/studies/new?project=${project.id}`}>Start a study</Link></div></div>
    {error && <p className="pc-notice spatial-error" role="alert">{error}</p>}{message && <p className="pc-notice" role="status">{message}</p>}
    {dirty && <div className="pc-notice spatial-warning" role="status"><p>Your unsaved changes are kept in this browser. Save them before you start a study.</p><button className="pc-button" onClick={async () => { await studioDrafts.remove(`buildings:${project.id}`); setBuildings(structuredClone(project.buildings)); baseRevision.current = project.revision; setDirty(false); setError(''); setMessage('Draft discarded. Current saved inputs restored.'); }}>Discard draft & reload saved inputs</button></div>}
    <div className="spatial-summary"><span><strong>{buildings.filter(building => building.included).length}</strong> included buildings</span><span><strong>{buildings.filter(building => missingCount(building) > 0).length}</strong> need input review</span><span><strong>{project.contextBuildings.length}</strong> context buildings</span><span>{readiness.length ? `${readiness.length} model-input requirements` : 'All values filled in. Check them before you start a study.'}</span></div>
    <section className="spatial-section spatial-workspace">
      <div className="spatial-workspace-main">
        <div className="spatial-toolbar"><nav aria-label="Building views" className="spatial-view-tabs">{(['table', 'map', '3d'] as const).map(value => <button className="pc-button" key={value} aria-pressed={view === value} onClick={() => changeView(value)}>{value === '3d' ? '3D preview' : value === 'table' ? 'Table' : 'Map'}</button>)}</nav><label className="spatial-search">Find building<input className="pc-input" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Search by name" /></label><label className="spatial-checkbox"><input type="checkbox" checked={onlyMissing} onChange={event => setOnlyMissing(event.target.checked)} />Needs inputs</label></div>
        {view === 'table' ? <div className="spatial-table-scroll" role="region" aria-label="Building properties table" tabIndex={0}><table className="pc-table spatial-table"><caption>Heights are in metres. Floor area means heated floor area, not the footprint.</caption><thead><tr><th scope="col"><label className="spatial-checkbox"><input type="checkbox" checked={shown.length > 0 && shown.every(building => group.includes(building.id))} onChange={event => setGroup(event.target.checked ? [...new Set([...group, ...shown.map(building => building.id)])] : group.filter(id => !shown.some(building => building.id === id)))} />Group</label></th><th scope="col">Building</th><th scope="col">Year</th><th scope="col">Function</th><th scope="col">Height (m)</th><th scope="col">Fabric</th><th scope="col">Evidence</th><th scope="col">Simulate</th></tr></thead><tbody>{shown.map(building => <tr key={building.id} aria-selected={building.id === selected?.id} className={building.id === selected?.id ? 'spatial-row-selected' : ''}><td><input aria-label={`Add ${building.name} to editing group`} type="checkbox" checked={group.includes(building.id)} onChange={event => setGroup(ids => event.target.checked ? [...ids, building.id] : ids.filter(id => id !== building.id))} /></td><th scope="row"><button className="spatial-text-button" onClick={() => select(building.id)}>{building.name}</button><small>{building.id}</small></th>{(['year', 'function', 'height', 'fabric'] as const).map(key => <td key={key}><input className="pc-input spatial-cell-input" aria-label={`${building.name} ${propertyLabels[key]}`} type={numericKeys.includes(key) ? 'number' : 'text'} value={building.fields[key].value ?? ''} placeholder="Not available" onChange={event => editField(building.id, key, toValue(key, event.target.value))} /><span className={`spatial-origin spatial-origin--${building.fields[key].origin}`}>{building.fields[key].origin}</span></td>)}<td><span className={building.epc.status === 'conflict' ? 'spatial-conflict' : ''}>{building.epc.status === 'qualified' ? 'Qualified EPC' : building.epc.status === 'shared' ? 'Shared EPC' : building.epc.status === 'conflict' ? 'EPC conflict' : 'No EPC'}</span>{missingCount(building) > 0 && <small>{missingCount(building)} missing inputs</small>}</td><td><input aria-label={`Include ${building.name} in simulations`} type="checkbox" checked={building.included} onChange={event => edit(buildings.map(item => item.id === building.id ? { ...item, included: event.target.checked } : item))} /></td></tr>)}</tbody></table>{!shown.length && <p>No buildings match. Clear the search or input filter.</p>}</div> : view === 'map' ? <><SpatialMap buildings={buildings} context={project.contextBuildings} targetBoundary={project.targetBoundary} contextBoundary={project.contextBoundary} location={project.location} selectedId={selected?.id} onSelect={select} />{project.siteType === 'hypothetical' && <p className="pc-notice">This project's building isn't placed on a real map. Use the 3D preview and the footprint editor instead.</p>}{selectionList}</> : <><ScenePreview buildings={buildings} context={project.contextBuildings} selectedId={selected?.id} onSelect={select} />{selectionList}</>}
      </div>
      {selected && (mobile ? <><button className="pc-button spatial-open-inspector" onClick={openInspector}>Inspect {selected.name}</button><dialog ref={dialog} className="spatial-inspector-dialog" aria-label={`Building inspector: ${selected.name}`} onCancel={() => setInspectorOpen(false)} onClose={() => { setInspectorOpen(false); returnFocus.current?.focus(); }}><div className="spatial-drawer-toolbar"><span>Building inspector</span><button className="pc-button" onClick={() => setInspectorOpen(false)}>Close inspector</button></div><div className="spatial-inspector">{inspector}</div></dialog></> : <aside className="spatial-inspector" aria-label="Selected building inspector">{inspector}</aside>)}
    </section>
    {geometryOpen && selected && <section className="spatial-section"><h2>Custom footprint · {selected.name}</h2><ShapePicker onApply={outline => applyShape(selected.id, outline)} /><FootprintEditor value={selected.coordinateSpace === 'geographic' ? selected.footprint.map(point => toLocal(point, centre(selected.footprint))) : selected.footprint} holes={(selected.holes ?? []).map(hole => selected.coordinateSpace === 'geographic' ? hole.map(point => toLocal(point, centre(selected.footprint))) : hole)} onChange={points => placeFootprint(selected.id, points)} />{(selected.holes?.length ?? 0) > 0 && <button type="button" className="pc-button" onClick={() => placeFootprint(selected.id, selected.coordinateSpace === 'geographic' ? selected.footprint.map(point => toLocal(point, centre(selected.footprint))) : selected.footprint, [])}>Fill in the courtyard</button>}<FootprintCheck building={selected} client={footprintClient} /></section>}
    <section className="spatial-section"><h2>Edit a group</h2><p>Tick buildings in the table's Group column. You see every change before it is applied.</p><div className="spatial-toolbar"><span><strong>{group.length}</strong> selected</span><button className="pc-button" onClick={() => setGroup(buildings.filter(building => building.included).map(building => building.id))}>Select all included</button><button className="pc-button" onClick={() => setGroup([])}>Clear group</button></div>
      <div className="editor-controls"><label>Property<select className="pc-input" value={bulkKey} onChange={event => { setBulkKey(event.target.value as PropertyKey); setBulkValue(''); setPreview(false); }}>{fieldOrder.map(key => <option key={key} value={key}>{propertyLabels[key]}</option>)}</select></label><label>New value<input className="pc-input" type={numericKeys.includes(bulkKey) ? 'number' : 'text'} value={bulkValue} onChange={event => { setBulkValue(event.target.value); setPreview(false); }} /></label><label>Assignment mode<select className="pc-input" value={bulkMode} onChange={event => { setBulkMode(event.target.value as typeof bulkMode); setPreview(false); }}><option value="fill_missing">Fill missing · preserve known values</option><option value="replace">Replace · overwrite selected values</option></select></label><button className="pc-button" disabled={!group.length || !bulkValue} onClick={() => setPreview(true)}>Preview changes</button></div>
      {preview && <div className="spatial-bulk-preview"><p><strong>{changes.length} changes</strong> to {propertyLabels[bulkKey].toLowerCase()}. {group.length - changes.length} selected buildings retain their current value.</p><table className="pc-table"><caption>Group changes · not applied yet</caption><thead><tr><th>Building</th><th>Before</th><th>After</th></tr></thead><tbody>{changes.map(change => <tr key={change.building.id}><th>{change.building.name}</th><td>{valueLabel(change.before)}</td><td>{valueLabel(change.after)}</td></tr>)}</tbody></table><button className="pc-button pc-button--primary" disabled={!changes.length} onClick={() => { edit(bulkAfter); setMessage(`${changes.length} changes applied locally. Save inputs to retain them.`); }}>Apply {changes.length} changes</button></div>}
    </section>
    <section className="spatial-section"><h2>Fill in typical values for a building type</h2><p>Fill in typical values for a building type in {group.length ? `${group.length} group buildings` : selected?.name ?? 'the selected building'}. Check the construction year, use and the state of the walls first. Typical values are kept apart from values in records.</p><div className="editor-controls"><label>Building type<select className="pc-input" value={archetype} onChange={event => setArchetype(event.target.value)}>{['mf_se01', 'mf_se02', 'mf_se03', 'mf_se04', 'mf_se05', 'mf_se06', 'mf_se07', 'office_se02', 'school_se02', 'generic_custom'].map(value => <option key={value} value={value}>{describeBuildingType(value) ?? 'Other building (your own values)'}</option>)}</select></label><label>Apply mode<select className="pc-input" value={assignmentMode} onChange={event => setAssignmentMode(event.target.value as typeof assignmentMode)}><option value="fill_missing">Fill missing only</option><option value="replace">Replace catalogue roles</option></select></label><button className="pc-button" disabled={!selected && !group.length} onClick={applyArchetype}>Fill in typical values</button></div><p className="spatial-hint">Wall, roof, floor and windows come from EPSM Data's as-built constructions for the building type. Look them up in the Material Database.</p></section>
    {readiness.length > 0 && <details className="spatial-section"><summary>{readiness.length} inputs still missing</summary><ul>{readiness.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
    <div className="spatial-actions"><button className="pc-button pc-button--primary" disabled={!dirty || saving} onClick={save}>Save inputs</button><Link className="pc-button" to={`/studies/new?project=${project.id}`}>Start a study</Link></div>
  </div>;
}
export default BuildingsPage;
