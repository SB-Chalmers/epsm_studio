// SPDX-License-Identifier: MIT
/**
 * "Copy and edit" a construction from the Material Database.
 *
 * The student starts from a building type's constructions and changes the
 * layers of one building part: a layer's thickness, the material of a
 * single-material layer, a new material made here, and which layers there are
 * and in what order. Each change is one step in a list the server replays. Every change is sent to
 * the Studio server, where EPSM Data rebuilds the part and checks the values;
 * the layers and U-value shown are the ones EPSM Data returned. Saving keeps
 * the result as one of the student's own constructions, which the Compare
 * study's versions step offers.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Save, Trash2, Undo2 } from 'lucide-react';
import { Loading, Notice, NumberField, PageHeading } from '../components/UI';
import { LayerSection } from '../components/LayerSection';
import { AUTHORING_UNAVAILABLE, addEdit, constructionClient, insertPlace, type CheckedConstruction, type EditMaterial, type LayerEdit, type LayerRow } from '../data/constructions';
import { BUILDING_PARTS, loadDataCatalogue, type DataCatalogueExport } from '../data/epsmData';
import type { CatalogueItem } from '../domain/types';
import '../study/study.css';

const NEW_MATERIAL = '__new__';

interface NewMaterial { name: string; conductivity: number; density: number; specific_heat: number }
interface MaterialChoice { id: string; name: string; conductivity: number }

const NEW_MATERIAL_DRAFT: NewMaterial = { name: 'New material', conductivity: 0.04, density: 100, specific_heat: 1000 };

/** A row's key changes when a different layer comes to its place, so its fields start fresh. */
const rowKey = (row: LayerRow) => `${row.component}:${row.layer}:${row.name}`;
const place = (row: LayerRow) => ({ component: row.component, layer: row.layer });

export function ConstructionEditorPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [catalogue, setCatalogue] = useState<{ data: DataCatalogueExport; items: CatalogueItem[] } | null>(null);
  const [base, setBase] = useState(0);
  const [edits, setEdits] = useState<LayerEdit[]>([]);
  const [checked, setChecked] = useState<{ edits: LayerEdit[]; result: CheckedConstruction } | null>(null);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { void loadDataCatalogue().then(setCatalogue, error => setProblem(String(error))); }, []);
  const source = catalogue?.items.find(item => item.id === params.get('from') && item.kind === 'construction');
  const bases = source?.usedIn ?? [];
  const chosen = bases[base];
  const materials = useMemo<MaterialChoice[]>(() => Object.entries(catalogue?.data.catalogue.materials ?? {})
    .filter(([, material]) => material.kind === 'opaque')
    .map(([id, material]) => ({ id, name: material.name, conductivity: Number(material.properties.conductivity) }))
    .sort((a, b) => a.name.localeCompare(b.name)), [catalogue]);
  const request = useMemo(() => chosen && source?.role ? { archetype: chosen.archetype, state: chosen.state, part: source.role, edits } : null, [chosen, source, edits]);

  useEffect(() => {
    if (!request || !constructionClient) return;
    let live = true;
    void constructionClient.check(request).then(
      result => { if (live) setChecked({ edits: request.edits, result }); },
      error => {
        if (!live) return;
        setProblem(error instanceof Error ? error.message : String(error));
        // A step EPSM Data refuses is taken back, so the layers shown stay the ones it built.
        setEdits(current => current === request.edits && current.length ? current.slice(0, -1) : current);
      },
    );
    return () => { live = false; };
  }, [request]);

  if (!constructionClient) return <><Back/><PageHeading title="Copy and edit a construction"/><Notice>{AUTHORING_UNAVAILABLE}</Notice></>;
  if (catalogue && !source) return <><Back/><PageHeading title="Copy and edit a construction"/><Notice tone="warning">This construction isn't in the Material Database.</Notice></>;
  if (!source || !chosen) return <Loading label="Opening the construction…"/>;

  const part = BUILDING_PARTS[source.role ?? ''] ?? source.category;
  const shown = checked?.result;
  const rows = shown?.layers ?? [];
  // Every step names layers as the server last built them, so wait for it before the next one.
  const busy = checked?.edits !== edits;
  function step(edit: LayerEdit) { if (!busy) { setProblem(''); setEdits(current => addEdit(current, edit)); } }
  function startOver(index: number) { setBase(index); setEdits([]); setChecked(null); setProblem(''); }
  async function save() {
    if (!request || !constructionClient) return;
    setSaving(true);
    try {
      const saved = await constructionClient.create(name, request);
      navigate(`/materials?tab=mine&selected=${encodeURIComponent(saved.id)}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally { setSaving(false); }
  }

  return <>
    <Back/>
    <PageHeading eyebrow="COPY AND EDIT" title={source.name} description={`Change, add, remove or reorder the layers of this ${part.toLowerCase()}. EPSM Data checks every value and works out the U-value.`}/>
    <div className="study-fields construction-editor">
      {bases.length > 1 && <div className="pc-field">
        <label htmlFor="construction-base">Start from the constructions of</label>
        <select id="construction-base" className="pc-input" value={base} onChange={event => startOver(Number(event.target.value))}>
          {bases.map((item, index) => <option key={`${item.archetype}-${item.state}`} value={index}>{item.label}</option>)}
        </select>
        <p className="pc-help">A study uses your construction for the whole building: the other building parts stay as this building type has them. Changing this starts your edits over.</p>
      </div>}
      {bases.length === 1 && <p className="pc-help">Copied from the constructions of {chosen.label}. The other building parts stay as this building type has them.</p>}

      {shown && <div className="construction-preview">
        <LayerSection layers={rows.map(row => ({ name: row.name, thickness: row.thicknessM, materials: row.materials.map(m => ({ id: m.id, name: m.name, fraction: m.fraction })) }))} role={source.role} sideConvention={source.sideConvention} label={`your ${part.toLowerCase()}`}/>
        {source.layers && <details><summary>Compare with the copied construction</summary><LayerSection layers={source.layers} role={source.role} sideConvention={source.sideConvention} label={`the copied ${part.toLowerCase()}`}/></details>}
      </div>}
      {shown && <p role="status"><strong>U-value {shown.uValue.toFixed(3)} W/(m²·K)</strong>{' '}<span className="muted">(the copied construction has {shown.baseUValue.toFixed(3)})</span></p>}
      {problem && <Notice tone="danger">{problem}</Notice>}

      <fieldset className="study-options layer-editor" aria-busy={busy}>
        <legend>Layers, from the outside or upper side in</legend>
        <div className="layer-editor-tools">
          <button type="button" className="pc-button" disabled={busy || edits.length === 0} onClick={() => setEdits(current => current.slice(0, -1))}><Undo2 size={14}/>Undo</button>
          <button type="button" className="pc-button" disabled={busy || edits.length === 0} onClick={() => startOver(base)}>Start over</button>
          <span className="muted">{edits.length === 0 ? 'No changes yet.' : `${edits.length} ${edits.length === 1 ? 'change' : 'changes'}`}</span>
        </div>
        {rows.map((row, index) => <LayerFields key={rowKey(row)} row={row} index={index} count={rows.length} materials={materials} disabled={busy} onStep={step}/>)}
        {shown && <AddLayer rows={rows} materials={materials} disabled={busy} onAdd={step}/>}
      </fieldset>

      <div className="pc-field">
        <label htmlFor="construction-name">Name</label>
        <input id="construction-name" className="pc-input" value={name} onChange={event => setName(event.target.value)} placeholder={`My ${part.toLowerCase()}`}/>
      </div>
      <div><button type="button" className="pc-button pc-button--primary" disabled={saving || busy || !name.trim() || !shown} onClick={() => void save()}><Save size={16}/>Save construction</button></div>
    </div>
  </>;
}

function Back() {
  return <Link className="text-link" to="/materials?tab=construction"><ArrowLeft size={14}/>Material Database</Link>;
}

function MaterialSelect({ id, value, current, materials, disabled, onChange }: { id: string; value: string; current?: { id: string; name: string }; materials: MaterialChoice[]; disabled: boolean; onChange: (value: string) => void }) {
  return <select id={id} className="pc-input" value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
    {current && !materials.some(item => item.id === current.id) && <option value={current.id}>{current.name}</option>}
    {materials.map(item => <option key={item.id} value={item.id}>{item.name} · λ {item.conductivity.toFixed(3)}</option>)}
    <option value={NEW_MATERIAL}>A new material…</option>
  </select>;
}

function NewMaterialFields({ id, draft, onChange }: { id: string; draft: NewMaterial; onChange: (draft: NewMaterial) => void }) {
  return <div className="study-input-values">
    <div className="pc-field"><label htmlFor={`${id}-name`}>Material name</label><input id={`${id}-name`} className="pc-input" value={draft.name} onChange={event => onChange({ ...draft, name: event.target.value })}/></div>
    <div className="pc-field"><label htmlFor={`${id}-conductivity`}>Conductivity, W/(m·K)</label><NumberField id={`${id}-conductivity`} value={draft.conductivity} min={0.01} max={400} step={0.001} onCommit={value => onChange({ ...draft, conductivity: value })}/></div>
    <div className="pc-field"><label htmlFor={`${id}-density`}>Density, kg/m³</label><NumberField id={`${id}-density`} value={draft.density} min={1} max={10000} step={10} onCommit={value => onChange({ ...draft, density: value })}/></div>
    <div className="pc-field"><label htmlFor={`${id}-heat`}>Specific heat, J/(kg·K)</label><NumberField id={`${id}-heat`} value={draft.specific_heat} min={1} max={10000} step={10} onCommit={value => onChange({ ...draft, specific_heat: value })}/></div>
  </div>;
}

function LayerFields({ row, index, count, materials, disabled, onStep }: { row: LayerRow; index: number; count: number; materials: MaterialChoice[]; disabled: boolean; onStep: (edit: LayerEdit) => void }) {
  const id = `layer-${index}`;
  const [draft, setDraft] = useState<NewMaterial | null>(null);
  const current = row.materials[0];
  return <div className="study-option study-input layer-row">
    <span><strong>{row.name}</strong><small>{row.materials.map(item => `${item.name}${row.composite ? ` (${Math.round(item.fraction * 100)} %)` : ''}`).join(', ')}</small></span>
    <div className="layer-row-actions" role="group" aria-label={`Move or remove ${row.name}`}>
      <button type="button" className="pc-button layer-icon-button" disabled={disabled || index === 0} aria-label={`Move ${row.name} outwards`} title="Move outwards" onClick={() => onStep({ op: 'move', ...place(row), by: -1 })}><ArrowUp size={14}/></button>
      <button type="button" className="pc-button layer-icon-button" disabled={disabled || index === count - 1} aria-label={`Move ${row.name} inwards`} title="Move inwards" onClick={() => onStep({ op: 'move', ...place(row), by: 1 })}><ArrowDown size={14}/></button>
      <button type="button" className="pc-button layer-icon-button" disabled={disabled || count === 1} aria-label={`Remove ${row.name}`} title="Remove" onClick={() => onStep({ op: 'remove', ...place(row) })}><Trash2 size={14}/></button>
    </div>
    <div className="study-input-values">
      <div className="pc-field">
        <label htmlFor={`${id}-thickness`}>Thickness (mm)</label>
        <NumberField id={`${id}-thickness`} value={Number((row.thicknessM * 1000).toFixed(1))} min={1} max={1000} step={5} onCommit={value => onStep({ ...place(row), thickness_m: value / 1000 })}/>
      </div>
      {row.composite ? <p className="pc-help">This layer mixes materials, so only its thickness can change.</p> : <div className="pc-field">
        <label htmlFor={`${id}-material`}>Material</label>
        <MaterialSelect id={`${id}-material`} value={draft ? NEW_MATERIAL : current?.id ?? ''} current={current} materials={materials} disabled={disabled}
          onChange={value => { if (value === NEW_MATERIAL) setDraft(NEW_MATERIAL_DRAFT); else { setDraft(null); onStep({ ...place(row), material: { id: value } }); } }}/>
      </div>}
    </div>
    {draft && <>
      <NewMaterialFields id={id} draft={draft} onChange={setDraft}/>
      <div className="layer-editor-tools">
        <button type="button" className="pc-button" disabled={disabled || !draft.name.trim()} onClick={() => { onStep({ ...place(row), material: draft }); setDraft(null); }}>Use this material</button>
        <button type="button" className="pc-button" onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </>}
  </div>;
}

function AddLayer({ rows, materials, disabled, onAdd }: { rows: LayerRow[]; materials: MaterialChoice[]; disabled: boolean; onAdd: (edit: LayerEdit) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(rows.length);
  const [material, setMaterial] = useState(materials[0]?.id ?? '');
  const [draft, setDraft] = useState<NewMaterial>(NEW_MATERIAL_DRAFT);
  const [thickness, setThickness] = useState(50);
  if (!open) return <div><button type="button" className="pc-button" disabled={disabled} onClick={() => { setAt(rows.length); setOpen(true); }}><Plus size={14}/>Add a layer</button></div>;
  const making = material === NEW_MATERIAL;
  const chosen: EditMaterial | null = making ? (draft.name.trim() ? draft : null) : material ? { id: material } : null;
  return <div className="study-option study-input layer-add">
    <span><strong>A new layer</strong><small>One material, the whole width of the building part.</small></span>
    <div className="study-input-values">
      <div className="pc-field">
        <label htmlFor="new-layer-place">Put it</label>
        <select id="new-layer-place" className="pc-input" value={Math.min(at, rows.length)} onChange={event => setAt(Number(event.target.value))}>
          <option value={0}>on the outside or upper side</option>
          {rows.map((row, index) => <option key={rowKey(row)} value={index + 1}>{index === rows.length - 1 ? 'on the inside or lower side' : `after ${row.name}`}</option>)}
        </select>
      </div>
      <div className="pc-field">
        <label htmlFor="new-layer-material">Material</label>
        <MaterialSelect id="new-layer-material" value={material} materials={materials} disabled={false} onChange={setMaterial}/>
      </div>
      <div className="pc-field">
        <label htmlFor="new-layer-thickness">Thickness (mm)</label>
        <NumberField id="new-layer-thickness" value={thickness} min={1} max={1000} step={5} onCommit={setThickness}/>
      </div>
    </div>
    {making && <NewMaterialFields id="new-layer" draft={draft} onChange={setDraft}/>}
    <div className="layer-editor-tools">
      <button type="button" className="pc-button pc-button--primary" disabled={disabled || !chosen} onClick={() => { if (!chosen) return; onAdd({ op: 'insert', ...insertPlace(rows, Math.min(at, rows.length)), thickness_m: thickness / 1000, material: chosen }); setOpen(false); }}><Plus size={14}/>Add layer</button>
      <button type="button" className="pc-button" onClick={() => setOpen(false)}>Cancel</button>
    </div>
  </div>;
}
