// SPDX-License-Identifier: MIT
/**
 * "Copy and edit" a construction from the Material Database.
 *
 * The student starts from a building type's constructions and changes the
 * layers of one building part: a layer's thickness, the material of a
 * single-material layer, or a new material made here. Every change is sent to
 * the Studio server, where EPSM Data rebuilds the part and checks the values;
 * the layers and U-value shown are the ones EPSM Data returned. Saving keeps
 * the result as one of the student's own constructions, which the Compare
 * study's versions step offers.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { Loading, Notice, NumberField, PageHeading } from '../components/UI';
import { LayerSection } from '../components/LayerSection';
import { AUTHORING_UNAVAILABLE, constructionClient, type CheckedConstruction, type LayerEdit, type LayerRow } from '../data/constructions';
import { BUILDING_PARTS, loadDataCatalogue, type DataCatalogueExport } from '../data/epsmData';
import type { CatalogueItem } from '../domain/types';
import '../study/study.css';

const NEW_MATERIAL = '__new__';

interface NewMaterial { name: string; conductivity: number; density: number; specific_heat: number }

const key = (row: { component: number; layer: number }) => `${row.component}:${row.layer}`;

export function ConstructionEditorPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [catalogue, setCatalogue] = useState<{ data: DataCatalogueExport; items: CatalogueItem[] } | null>(null);
  const [base, setBase] = useState(0);
  const [edits, setEdits] = useState<Record<string, LayerEdit>>({});
  const [checked, setChecked] = useState<CheckedConstruction | null>(null);
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { void loadDataCatalogue().then(setCatalogue, error => setProblem(String(error))); }, []);
  const source = catalogue?.items.find(item => item.id === params.get('from') && item.kind === 'construction');
  const bases = source?.usedIn ?? [];
  const chosen = bases[base];
  const materials = useMemo(() => Object.entries(catalogue?.data.catalogue.materials ?? {})
    .filter(([, material]) => material.kind === 'opaque')
    .map(([id, material]) => ({ id, name: material.name, conductivity: Number(material.properties.conductivity) }))
    .sort((a, b) => a.name.localeCompare(b.name)), [catalogue]);
  const request = useMemo(() => chosen && source?.role ? { archetype: chosen.archetype, state: chosen.state, part: source.role, edits: Object.values(edits) } : null, [chosen, source, edits]);

  useEffect(() => {
    if (!request || !constructionClient) return;
    let live = true;
    void constructionClient.check(request).then(
      result => { if (live) { setChecked(result); setProblem(''); } },
      error => { if (live) setProblem(error instanceof Error ? error.message : String(error)); },
    );
    return () => { live = false; };
  }, [request]);

  if (!constructionClient) return <><Back/><PageHeading title="Copy and edit a construction"/><Notice>{AUTHORING_UNAVAILABLE}</Notice></>;
  if (catalogue && !source) return <><Back/><PageHeading title="Copy and edit a construction"/><Notice tone="warning">This construction isn't in the Material Database.</Notice></>;
  if (!source || !chosen) return <Loading label="Opening the construction…"/>;

  const part = BUILDING_PARTS[source.role ?? ''] ?? source.category;
  function change(row: LayerRow, patch: Partial<LayerEdit>) {
    setEdits(current => {
      const next = { ...(current[key(row)] ?? { component: row.component, layer: row.layer }), ...patch };
      return { ...current, [key(row)]: next };
    });
  }
  function startOver(index: number) { setBase(index); setEdits({}); setChecked(null); }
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
    <PageHeading eyebrow="COPY AND EDIT" title={source.name} description={`Change the layers of this ${part.toLowerCase()}. EPSM Data checks every value and works out the U-value.`}/>
    <div className="study-fields construction-editor">
      {bases.length > 1 && <div className="pc-field">
        <label htmlFor="construction-base">Start from the constructions of</label>
        <select id="construction-base" className="pc-input" value={base} onChange={event => startOver(Number(event.target.value))}>
          {bases.map((item, index) => <option key={`${item.archetype}-${item.state}`} value={index}>{item.label}</option>)}
        </select>
        <p className="pc-help">A study uses your construction for the whole building: the other building parts stay as this building type has them. Changing this starts your edits over.</p>
      </div>}
      {bases.length === 1 && <p className="pc-help">Copied from the constructions of {chosen.label}. The other building parts stay as this building type has them.</p>}

      {checked && <div className="construction-preview">
        <LayerSection layers={checked.layers.map(row => ({ name: row.name, thickness: row.thicknessM, materials: row.materials.map(m => ({ id: m.id, name: m.name, fraction: m.fraction })) }))} role={source.role} sideConvention={source.sideConvention} label={`your ${part.toLowerCase()}`}/>
        {source.layers && <details><summary>Compare with the copied construction</summary><LayerSection layers={source.layers} role={source.role} sideConvention={source.sideConvention} label={`the copied ${part.toLowerCase()}`}/></details>}
      </div>}
      <fieldset className="study-options">
        <legend>Layers, from the outside or upper side in</legend>
        {(checked?.layers ?? []).map(row => <LayerFields key={key(row)} row={row} edit={edits[key(row)]} materials={materials} onChange={patch => change(row, patch)}/>)}
      </fieldset>

      {checked && <p role="status"><strong>U-value {checked.uValue.toFixed(3)} W/(m²·K)</strong>{' '}<span className="muted">(the copied construction has {checked.baseUValue.toFixed(3)})</span></p>}
      {problem && <Notice tone="danger">{problem}</Notice>}

      <div className="pc-field">
        <label htmlFor="construction-name">Name</label>
        <input id="construction-name" className="pc-input" value={name} onChange={event => setName(event.target.value)} placeholder={`My ${part.toLowerCase()}`}/>
      </div>
      <div><button type="button" className="pc-button pc-button--primary" disabled={saving || !name.trim() || Boolean(problem) || !checked} onClick={() => void save()}><Save size={16}/>Save construction</button></div>
    </div>
  </>;
}

function Back() {
  return <Link className="text-link" to="/materials?tab=construction"><ArrowLeft size={14}/>Material Database</Link>;
}

function LayerFields({ row, edit, materials, onChange }: { row: LayerRow; edit?: LayerEdit; materials: { id: string; name: string; conductivity: number }[]; onChange: (patch: Partial<LayerEdit>) => void }) {
  const id = `layer-${row.component}-${row.layer}`;
  const material = edit?.material;
  const making = Boolean(material && !('id' in material));
  const selected = making ? NEW_MATERIAL : material && 'id' in material ? material.id : row.materials[0]?.id;
  const draft: NewMaterial = making ? material as NewMaterial : { name: 'New material', conductivity: 0.04, density: 100, specific_heat: 1000 };
  return <div className="study-option study-input">
    <span><strong>{row.name}</strong><small>{row.materials.map(part => `${part.name}${row.composite ? ` (${Math.round(part.fraction * 100)} %)` : ''}`).join(', ')}</small></span>
    <div className="study-input-values">
      <div className="pc-field">
        <label htmlFor={`${id}-thickness`}>Thickness (mm)</label>
        <NumberField id={`${id}-thickness`} value={Number((row.thicknessM * 1000).toFixed(1))} min={1} max={1000} step={5} onCommit={value => onChange({ thickness_m: value / 1000 })}/>
      </div>
      {row.composite ? <p className="pc-help">This layer mixes materials, so only its thickness can change.</p> : <div className="pc-field">
        <label htmlFor={`${id}-material`}>Material</label>
        <select id={`${id}-material`} className="pc-input" value={selected} onChange={event => onChange({ material: event.target.value === NEW_MATERIAL ? draft : { id: event.target.value } })}>
          {!materials.some(item => item.id === row.materials[0]?.id) && !making && <option value={row.materials[0]?.id}>{row.materials[0]?.name}</option>}
          {materials.map(item => <option key={item.id} value={item.id}>{item.name} · λ {item.conductivity.toFixed(3)}</option>)}
          <option value={NEW_MATERIAL}>A new material…</option>
        </select>
      </div>}
    </div>
    {making && <div className="study-input-values">
      <div className="pc-field"><label htmlFor={`${id}-name`}>Material name</label><input id={`${id}-name`} className="pc-input" defaultValue={draft.name} onBlur={event => onChange({ material: { ...draft, name: event.target.value } })}/></div>
      <div className="pc-field"><label htmlFor={`${id}-conductivity`}>Conductivity, W/(m·K)</label><NumberField id={`${id}-conductivity`} value={draft.conductivity} min={0.01} max={400} step={0.001} onCommit={value => onChange({ material: { ...draft, conductivity: value } })}/></div>
      <div className="pc-field"><label htmlFor={`${id}-density`}>Density, kg/m³</label><NumberField id={`${id}-density`} value={draft.density} min={1} max={10000} step={10} onCommit={value => onChange({ material: { ...draft, density: value } })}/></div>
      <div className="pc-field"><label htmlFor={`${id}-heat`}>Specific heat, J/(kg·K)</label><NumberField id={`${id}-heat`} value={draft.specific_heat} min={1} max={10000} step={10} onCommit={value => onChange({ material: { ...draft, specific_heat: value } })}/></div>
    </div>}
  </div>;
}
