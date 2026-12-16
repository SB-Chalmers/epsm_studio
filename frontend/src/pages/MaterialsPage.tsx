// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
import { CategoryBadge } from '../components/catalogueColors';
import { CatalogueCards } from '../components/CatalogueCards';
import { CatalogueDetails, catalogueParents } from '../components/CatalogueDetails';
import { CatalogueEditor } from '../components/CatalogueEditor';
import { EntityActions } from '../components/EntityActions';
import { EntityDialog } from '../components/EntityDialog';
import { catalogueSource, humanClassification, isDataSource, isReadOnlySource, readOnlySourceReason } from '../components/catalogueSource';
import { studioClient } from '../data/client';
import { useStudio } from '../state/StudioContext';
import type { CatalogueItem, CatalogueLevel } from '../domain/types';
import { EmptyState, Notice, PageHeading, ResponsiveInspector } from '../components/UI';
import '../components/catalogue-library.css';

const levels: { id: CatalogueLevel; label: string; single: string }[] = [
  { id: 'material', label: 'Materials', single: 'material' },
  { id: 'layer', label: 'Layers', single: 'layer' },
  { id: 'component', label: 'Components', single: 'component' },
  { id: 'element', label: 'Elements', single: 'element' },
  { id: 'glazing', label: 'Glazing', single: 'glazing definition' },
  { id: 'window', label: 'Windows', single: 'window' },
  { id: 'construction-set', label: 'Construction Sets', single: 'construction set' },
  { id: 'archetype', label: 'Archetypes', single: 'archetype' },
];
const pageSize = 24;
const legacySelections: Record<string, string> = { 'mat-mineral-wool': 'layer-wool-80', 'mat-concrete': 'layer-concrete-180', 'mat-timber': 'layer-framed-wool-140' };
type CatalogueDialog = { mode: 'preview' | 'edit' | 'create' | 'delete'; item: CatalogueItem };
type Library = 'data' | 'workspace' | 'all';
const inLibrary = (item: CatalogueItem, library: Library) => library === 'all' || (library === 'data' ? isDataSource(item) : !isDataSource(item));
const classification = (item: CatalogueItem, key: 'category' | 'era' | 'state') => {
  const source = catalogueSource(item)?.classification;
  if (source && isReadOnlySource(item)) return key === 'state' ? source.state ?? 'single configuration' : source[key];
  return String(item.properties[key === 'category' ? 'Category' : key === 'era' ? 'Era' : 'State'] ?? '');
};
const choices = (items: CatalogueItem[], key: 'category' | 'era' | 'state') => [...new Set(items.map(item => classification(item, key)).filter(Boolean))].sort();
const climateZones = (item: CatalogueItem): string[] => isReadOnlySource(item) ? catalogueSource(item)?.classification?.climateZones ?? [] : [];

function newItem(kind: CatalogueLevel): CatalogueItem {
  const defaults: Record<CatalogueLevel, CatalogueItem['properties']> = {
    material: { conductivity: .2, density: 500, specificHeat: 1000, roughness: 'MediumRough' },
    glazing: { conductivity: .9, solarTransmittance: .7, solarReflectanceFront: .1, solarReflectanceBack: .1, emissivity: .84, dirtCorrection: 1, solarDiffusing: 'No' },
    window: { uValue: 1.2, shgc: .55, vt: .65 }, layer: { 'Thickness (mm)': 100, Composition: 'Homogeneous' },
    component: { Application: 'External wall', 'Shearing layer': 'Skin' }, element: { uValue: .5 }, 'construction-set': {}, archetype: { Era: 'Custom', State: 'Existing' },
  };
  return { id: `new-${kind}`, kind, name: '', category: kind === 'glazing' ? 'Glazing' : kind === 'window' ? 'Window' : kind === 'construction-set' ? 'Construction set' : kind === 'archetype' ? 'Multi-family' : kind === 'material' ? 'Structure' : 'External wall', description: '', source: 'User authored · browser workspace', version: 'draft-1', properties: defaults[kind], ...(kind === 'layer' ? { materialSlots: [] } : ['component', 'element', 'construction-set', 'archetype'].includes(kind) ? { references: [] } : {}) };
}

export function MaterialsPage() {
  const { account } = useStudio();
  const [items, setItems] = useState<CatalogueItem[]>([]), [error, setError] = useState(''), [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState<CatalogueDialog | null>(null);
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const library: Library = params.get('library') === 'workspace' ? 'workspace' : params.get('library') === 'all' ? 'all' : 'data';
  const production = params.get('carbon') === 'typical' ? 'typical' : 'conservative';
  const tab = levels.some(level => level.id === requested) ? requested as CatalogueLevel : requested === 'construction' ? 'element' : 'material';
  const level = levels.find(entry => entry.id === tab)!;
  const search = params.get('q') ?? '', category = params.get('category') ?? 'all', buildingType = params.get('type') ?? 'all', era = params.get('era') ?? 'all', state = params.get('state') ?? 'all', zone = params.get('zone') ?? 'all';
  const includeVariants = params.get('variants') === '1';
  const selectedId = params.get('selected') ?? '';
  const selected = items.find(item => item.kind === tab && inLibrary(item, library) && item.id === (tab === 'layer' ? legacySelections[selectedId] ?? selectedId : selectedId));
  const libraryItems = items.filter(item => inLibrary(item, library) && item.kind === tab);
  const categories = [...new Set(libraryItems.map(item => item.category))].sort();
  const classified = tab === 'archetype' || tab === 'construction-set';
  const zoneOptions = [...new Set(libraryItems.flatMap(climateZones))].sort();
  if (libraryItems.some(item => !climateZones(item).length)) zoneOptions.push('unassigned');
  const filtered = libraryItems.filter(item => (includeVariants || !isDataSource(item) || !catalogueSource(item)?.classification?.variant)
    && (category === 'all' || item.category === category)
    && (!classified || buildingType === 'all' || classification(item, 'category') === buildingType)
    && (!classified || era === 'all' || classification(item, 'era') === era)
    && (!classified || state === 'all' || classification(item, 'state') === state)
    && (!classified || zone === 'all' || (zone === 'unassigned' ? !climateZones(item).length : climateZones(item).includes(zone)))
    && `${item.name} ${item.category} ${catalogueSource(item)?.nativeId ?? ''} ${classification(item, 'category')}`.toLowerCase().includes(search.toLowerCase()));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requestedPage = Number(params.get('page') ?? 1);
  const page = Math.min(pageCount, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
  const dataItems = items.filter(isDataSource), source = dataItems.length ? catalogueSource(dataItems[0]) : undefined;
  const variantsHidden = libraryItems.filter(item => isDataSource(item) && catalogueSource(item)?.classification?.variant).length;
  function update(patch: Record<string, string | null>, replace = false) {
    setParams(previous => { const next = new URLSearchParams(previous); Object.entries(patch).forEach(([key, value]) => { if (value == null || value === '' || value === 'all' && key !== 'library') next.delete(key); else next.set(key, value); }); return next; }, { replace });
  }
  const resetFilters = { q: null, category: null, type: null, era: null, state: null, zone: null, page: null, selected: null };
  useEffect(() => {
    let active = true;
    setItems([]); setDialog(null); setError(''); setMessage(''); setLoading(true);
    void studioClient.getCatalogue().then(records => { if (active) setItems(records); }).catch(cause => { if (active) setError(cause instanceof Error ? cause.message : String(cause)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account?.id]);
  async function reload() { const records = await studioClient.getCatalogue(); setItems(records); return records; }
  function select(item: CatalogueItem, forceWorkspace = false, records = items) {
    const nextLibrary: Library = forceWorkspace ? 'workspace' : library === 'all' ? 'all' : isDataSource(item) ? 'data' : 'workspace';
    const variant = isDataSource(item) && catalogueSource(item)?.classification?.variant;
    const retainFilters = !forceWorkspace && nextLibrary === library && item.kind === tab && filtered.some(record => record.id === item.id);
    const visible = retainFilters ? filtered : records.filter(record => record.kind === item.kind && inLibrary(record, nextLibrary) && (variant || includeVariants || !isDataSource(record) || !catalogueSource(record)?.classification?.variant));
    const index = visible.findIndex(record => record.id === item.id);
    update({ ...(retainFilters ? {} : resetFilters), library: nextLibrary, tab: item.kind, selected: item.id, page: index >= pageSize ? String(Math.floor(index / pageSize) + 1) : null, ...(variant ? { variants: '1' } : {}) });
  }
  function closeInspector() {
    update({ selected: null });
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-catalogue-id="${CSS.escape(selected?.id ?? '')}"]`)?.focus());
  }
  function open(mode: CatalogueDialog['mode'], item: CatalogueItem) {
    if ((mode === 'edit' || mode === 'delete') && isReadOnlySource(item)) { setError(readOnlySourceReason); return; }
    setError(''); setMessage(''); setDialog({ mode, item });
  }
  function create() { update({ ...resetFilters, library: 'workspace', tab }); open('create', newItem(tab)); }
  async function duplicate(item: CatalogueItem) {
    setBusy(true); setError('');
    try { const result = await studioClient.duplicateCatalogueItem(item.id); const records = await reload(); select(result, true, records); setMessage(catalogueSource(item) ? 'Private prototype copy saved in your workspace with pinned source provenance.' : 'Duplicate saved in this browser.'); setDialog({ mode: 'edit', item: result }); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  async function save(input: CatalogueItem) {
    setBusy(true);
    try { const result = await studioClient.saveCatalogueItem(input, dialog?.mode === 'create' ? undefined : input.id); const records = await reload(); select(result, true, records); setDialog({ mode: 'preview', item: result }); setMessage('Definition saved in this browser.'); }
    finally { setBusy(false); }
  }
  async function remove(item: CatalogueItem) {
    if (isReadOnlySource(item)) { setError(readOnlySourceReason); return; }
    setBusy(true); setError('');
    try { await studioClient.deleteCatalogueItem(item.id); await reload(); setDialog(null); if (selected?.id === item.id) update({ selected: null }); setMessage('Removed from your browser catalogue.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }
  const actions = (item: CatalogueItem) => <EntityActions label={item.name} onPreview={() => open('preview', item)} onDuplicate={() => void duplicate(item)} onEdit={() => open('edit', item)} onDelete={() => open('delete', item)} disabled={busy} editDisabled={isReadOnlySource(item)} editReason={readOnlySourceReason} deleteDisabled={isReadOnlySource(item)} deleteReason={readOnlySourceReason} />;
  const dependents = dialog?.mode === 'delete' ? catalogueParents(dialog.item, items) : [];
  const selectFilter = (label: string, key: string, values: string[], current: string) => <label className="pc-field"><span>{label}</span><select aria-label={label} className="pc-input" value={current} onChange={event => update({ [key]: event.target.value, page: null, selected: null })}><option value="all">{key === 'category' ? 'All categories' : `All ${label.toLowerCase()}s`}</option>{values.map(value => <option key={value} value={value}>{key === 'zone' && value === 'unassigned' ? 'Not assigned' : key === 'type' || key === 'state' ? humanClassification(value) : value}</option>)}</select></label>;
  return <>
    <PageHeading title="Material database" actions={<><span className="pc-badge">{library === 'workspace' ? 'Browser catalogue' : source ? `EPSM Data ${source.release}` : 'EPSM Data library'}</span><button className="pc-button pc-button--primary" disabled={loading || busy} onClick={create}><Plus size={16} />New {level.single}</button></>} />
    <nav className="pc-tabs section-tabs" aria-label="Catalogue views">{levels.map(entry => <button key={entry.id} className="pc-tab" aria-current={tab === entry.id ? 'page' : undefined} onClick={() => update({ ...resetFilters, tab: entry.id })}>{entry.label}</button>)}</nav>
    <div className="catalogue-library-intro"><strong>{library === 'data' ? `EPSM Data${source ? ` · release ${source.release} · ${source.revision.slice(0, 12)}` : ''}` : library === 'workspace' ? 'Your workspace catalogue' : 'Data library & workspace'}</strong><p>{library === 'data' ? 'Pinned source definitions with catalogue composition, operating profiles and evidence. Preview any record, or duplicate it to make a private prototype. Definitions are not applied to project simulations.' : library === 'workspace' ? 'Your private definitions, Data-derived prototypes and the original demonstration examples. Saved work remains in this browser.' : 'Browse pinned EPSM Data definitions alongside your private definitions and demonstration examples.'}</p></div>
    {error && <Notice tone="danger">{error}</Notice>}{message && <p className="pc-help" role="status">{message}</p>}
    <div className="catalogue-library-controls">
      <label className="pc-field"><span>Catalogue library</span><select aria-label="Catalogue library" className="pc-input" value={library} onChange={event => update({ ...resetFilters, library: event.target.value })}><option value="data">Data library</option><option value="workspace">Workspace</option><option value="all">All records</option></select></label>
      <label className="pc-field search-field"><span>Search catalogue</span><input aria-label="Search catalogue" className="pc-input" value={search} onChange={event => update({ q: event.target.value, page: null, selected: null }, true)} placeholder="Search name, category or native identity…" /></label>
      {selectFilter('Category', 'category', categories, category)}
      {classified && <>{selectFilter('Building type', 'type', choices(libraryItems, 'category'), buildingType)}{selectFilter('Construction era', 'era', choices(libraryItems, 'era'), era)}{selectFilter('Reference state', 'state', choices(libraryItems, 'state'), state)}{selectFilter('Climate zone', 'zone', zoneOptions, zone)}</>}
      <label className="pc-field"><span>Carbon production factors</span><select aria-label="Carbon production factors" className="pc-input" value={production} onChange={event => update({ carbon: event.target.value })}><option value="conservative">Conservative carbon</option><option value="typical">Typical carbon</option></select></label>
      {(classified || variantsHidden > 0) && library !== 'workspace' && <label className="catalogue-variant-toggle"><input type="checkbox" checked={includeVariants} onChange={event => update({ variants: event.target.checked ? '1' : null, page: null, selected: null })} />Include source variants{variantsHidden > 0 ? ` (${variantsHidden})` : ''}</label>}
    </div>
    {classified && zone !== 'all' && <p className="pc-help">Climate zones describe catalogue classification. Current constructions are shared across zones; weather is selected separately.</p>}
    {!loading && <p className="catalogue-result-count" role="status">{filtered.length} records{filtered.length > 0 && ` · showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, filtered.length)}`}{!includeVariants && variantsHidden > 0 && library !== 'workspace' && ' · source variants excluded'}</p>}
    {loading ? <p role="status">Opening catalogue…</p> : <div className={`catalogue-layout ${selected ? 'has-selection' : ''}`}>
      <div><CatalogueCards items={pageItems} records={items} label={level.label} selectedId={selected?.id} production={production} onSelect={select} onPreview={item => open('preview', item)} onDuplicate={item => void duplicate(item)} onEdit={item => open('edit', item)} onDelete={item => open('delete', item)} busy={busy} />
        {!filtered.length && <EmptyState title={tab === 'glazing' && library === 'data' ? 'No raw glazing materials in this Data release' : 'No matches'}>{tab === 'glazing' && library === 'data' ? <><p>The Data catalogue supplies whole-window performance definitions. It does not supply a pane-material library or infer pane layers.</p><button className="pc-button" onClick={create}>Create workspace glazing</button></> : <><p>Try another search or filter.</p><button className="pc-button" onClick={() => update(resetFilters)}>Clear filters</button></>}</EmptyState>}
        {pageCount > 1 && <nav className="catalogue-pagination" aria-label="Catalogue pagination"><button className="pc-button" disabled={page === 1} onClick={() => update({ page: String(page - 1) })}>Previous page</button><span>Page {page} of {pageCount} · {pageSize} per page</span><button className="pc-button" disabled={page === pageCount} onClick={() => update({ page: String(page + 1) })}>Next page</button></nav>}
      </div>
      {selected && !dialog ? <ResponsiveInspector className="record-inspector" label="Selected catalogue record" onClose={closeInspector}><button className="text-link" onClick={closeInspector}><ArrowLeft size={14} />Close record</button>{error && <Notice tone="danger">{error}</Notice>}<p className="eyebrow">{selected.kind} · quick view</p><h2>{selected.name}</h2><CategoryBadge category={selected.category} /><div className="catalogue-quick-actions">{actions(selected)}</div><CatalogueDetails item={selected} records={items} production={production} onSelect={select} /></ResponsiveInspector> : <aside className="record-inspector empty-inspector"><p>Select a record.</p></aside>}
    </div>}
    {dialog && <EntityDialog key={`${dialog.mode}-${dialog.item.id}`} open title={dialog.mode === 'create' ? `New ${level.single}` : `${dialog.mode === 'preview' ? 'Preview' : dialog.mode === 'edit' ? 'Edit' : 'Delete'} ${dialog.item.name}`} onClose={() => { if (!busy) setDialog(null); }} wide={dialog.mode !== 'delete'}>
      {error && dialog.mode !== 'delete' && <Notice tone="danger">{error}</Notice>}
      {dialog.mode === 'preview' ? <><div className="catalogue-preview-summary"><div><CategoryBadge category={dialog.item.category} /><p>{dialog.item.kind} · revision {dialog.item.revision ?? 1}</p></div>{actions(dialog.item)}</div><CatalogueDetails item={dialog.item} records={items} production={production} onSelect={item => { select(item); open('preview', item); }} full /></> : dialog.mode === 'edit' || dialog.mode === 'create' ? <CatalogueEditor item={dialog.item} records={items} onSave={save} onCancel={() => setDialog(null)} /> : <>
        {error && <Notice tone="danger">{error}</Notice>}
        {dependents.length ? <><p>This definition is still used by {dependents.length} {dependents.length === 1 ? 'record' : 'records'}. Edit or remove those references first.</p><ul className="catalogue-relations">{dependents.map(parent => <li key={parent.id}><button className="table-link" onClick={() => { select(parent); open('preview', parent); }}>{parent.name}</button></li>)}</ul></> : <p>Remove <strong>{dialog.item.name}</strong> from your browser catalogue? Saved run snapshots are retained.</p>}
        <div className="entity-dialog-actions"><button className="pc-button" disabled={busy} onClick={() => setDialog(null)}>Cancel</button><button className="pc-button pc-button--danger" disabled={busy || dependents.length > 0 || isReadOnlySource(dialog.item)} onClick={() => void remove(dialog.item)}>{busy ? 'Deleting…' : 'Delete definition'}</button></div>
      </>}
    </EntityDialog>}
  </>;
}
