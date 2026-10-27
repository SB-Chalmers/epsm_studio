// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, RefreshCw, X } from 'lucide-react';
import type { Scene } from 'epsm_viewer';
import type { JsonRecord, StudyDocument } from '../domain/studyJourney';
import type { NotebookAdapter } from './adapter';
import { BuildingPlanDrawing, BuildingPreview } from './BuildingPreview';
import { OwnerBuildingError, shapeLabel, type BuildingAuthoringCatalogue, type BuildingAuthoringRequest, type BuildingAuthoringResult, type BuildingField, type BuildingRoof, type BuildingShape } from './buildingAuthoring';
import { applyBuildingVariantChoices } from './buildingVariants';
import { asList, asRecord, type NotebookEditor, type NotebookStudy } from './model';
import './notebook-building-variants.css';

const BUFFER = 'building-variants:setup';
interface VariantForm {
  targetId: string;
  footprints: BuildingShape[];
  roofs: BuildingRoof[];
  common: Record<string, string>;
  dimensions: Record<string, Record<string, string>>;
  pitch: string;
  direction: string;
}
type Pair = { key: string; shape: BuildingShape; roof: BuildingRoof; label: string };
type PairResult = Pair & ({ status: 'ready'; result: BuildingAuthoringResult } | { status: 'rejected' | 'unavailable'; reason: string });
interface CheckedVariants { key: string; results: PairResult[] }
export interface NotebookBuildingVariantsProps {
  study: NotebookStudy;
  catalogue: BuildingAuthoringCatalogue;
  scenes: Record<string, Scene>;
  client: NotebookAdapter;
  onApply: (spec: StudyDocument, editor: NotebookEditor) => void;
  onBuffer: (editor: NotebookEditor) => void;
  onClose: () => void;
}
const fieldLabel = (field: BuildingField) => `${field.label}${field.unit ? ` (${field.unit === '°' ? 'deg' : field.unit})` : ''}`;
const roofName = (roof: BuildingRoof) => ({ flat: 'Flat', mono_pitch: 'Mono-pitch', gable: 'Gable', hip: 'Hip' })[roof];
function startingForm(study: NotebookStudy, catalogue: BuildingAuthoringCatalogue): VariantForm {
  const source = study.editor.buffers[BUFFER]?.text;
  let stored = study.editor.geometryVariants?.form;
  try { if (source) stored = JSON.parse(source); } catch { /* Retain an unreadable buffer; show a clean unapplied form. */ }
  const record = asRecord(stored), common = asRecord(record.common), dimensions = asRecord(record.dimensions);
  const knownShapes = catalogue.shapes.map(shape => shape.id), knownRoofs = catalogue.roofs.map(roof => roof.id);
  const defaults: VariantForm = {
    targetId: String(asRecord(asList(study.spec.workflow.subjects)[0]).id ?? ''),
    footprints: ['rectangle'], roofs: ['flat'],
    common: Object.fromEntries(catalogue.commonFields.map(field => [field.key, String(field.default)])),
    dimensions: Object.fromEntries(catalogue.shapes.map(shape => [shape.id, Object.fromEntries(shape.fields.map(field => [field.key, String(field.default)]))])),
    pitch: '25', direction: '',
  };
  return {
    targetId: typeof record.targetId === 'string' ? record.targetId : defaults.targetId,
    footprints: Array.isArray(record.footprints) ? record.footprints.filter((shape): shape is BuildingShape => knownShapes.includes(shape as BuildingShape)) : defaults.footprints,
    roofs: Array.isArray(record.roofs) ? record.roofs.filter((roof): roof is BuildingRoof => knownRoofs.includes(roof as BuildingRoof)) : defaults.roofs,
    common: Object.fromEntries(catalogue.commonFields.map(field => [field.key, typeof common[field.key] === 'string' ? common[field.key] : defaults.common[field.key]])) as Record<string, string>,
    dimensions: Object.fromEntries(catalogue.shapes.map(shape => {
      const saved = asRecord(dimensions[shape.id]);
      return [shape.id, Object.fromEntries(shape.fields.map(field => [field.key, typeof saved[field.key] === 'string' ? saved[field.key] : defaults.dimensions[shape.id][field.key]]))];
    })) as Record<string, Record<string, string>>,
    pitch: typeof record.pitch === 'string' ? record.pitch : defaults.pitch,
    direction: typeof record.direction === 'string' ? record.direction : defaults.direction,
  };
}

export function NotebookBuildingVariants({ study, catalogue, scenes, client, onApply, onBuffer, onClose }: NotebookBuildingVariantsProps) {
  const [form, setForm] = useState(() => startingForm(study, catalogue));
  const [checked, setChecked] = useState<CheckedVariants | null>(null), [checking, setChecking] = useState(false), [accepted, setAccepted] = useState(false), [selected, setSelected] = useState(''), [issue, setIssue] = useState('');
  const controller = useRef<AbortController | null>(null), generation = useRef(0);
  const subjects = asList(study.spec.workflow.subjects).map(asRecord), target = subjects.find(subject => subject.id === form.targetId);
  const correspondence = JSON.stringify({ form, subject: target }), current = checked?.key === correspondence ? checked : null;
  const method = String(asRecord(study.spec.workflow.sampling).method ?? 'explicit');
  const supportedMethod = ['grid', 'lhs', 'monte_carlo'].includes(method);
  const pairs = useMemo(() => form.footprints.flatMap(shape => form.roofs.map(roof => ({ key: `${shape}/${roof}`, shape, roof, label: `${shapeLabel(shape)} · ${roofName(roof)}` }))), [form.footprints, form.roofs]);
  const ready = current?.results.flatMap(result => result.status === 'ready' ? [result] : []) ?? [];
  const rejected = current?.results.filter(result => result.status === 'rejected') ?? [], unavailable = current?.results.filter(result => result.status === 'unavailable') ?? [];
  const complete = Boolean(current && current.results.length === pairs.length && !checking);
  const selectedResult = ready.find(result => result.key === selected) ?? ready[0];
  useEffect(() => () => { controller.current?.abort(); generation.current += 1; }, []);

  function update(next: VariantForm) {
    controller.current?.abort(); generation.current += 1; setChecking(false); setChecked(null); setAccepted(false); setIssue(''); setForm(next);
    onBuffer({ ...study.editor, buffers: { ...study.editor.buffers, [BUFFER]: { text: JSON.stringify(next), source: 'building-variants', label: 'Footprint and roof variants', chapter: 'buildings' } } });
  }
  function toggle<K extends 'footprints' | 'roofs'>(key: K, value: VariantForm[K][number]) {
    const list = form[key] as string[];
    update({ ...form, [key]: list.includes(value) ? list.filter(item => item !== value) : [...list, value] });
  }
  function requests(): Array<Pair & { request: BuildingAuthoringRequest }> {
    if (!target) throw new Error('Select an existing building whose geometry will vary.');
    if (!pairs.length) throw new Error('Select at least one footprint and one roof option.');
    return pairs.map(pair => {
      const shape = catalogue.shapes.find(item => item.id === pair.shape)!, roof = catalogue.roofs.find(item => item.id === pair.roof)!;
      const dimensions: Record<string, number> = {};
      for (const field of [...catalogue.commonFields, ...shape.fields]) {
        const value = catalogue.commonFields.some(common => common.key === field.key) ? form.common[field.key] : form.dimensions[pair.shape]?.[field.key];
        if (value === undefined || !value.trim() || !Number.isFinite(Number(value))) throw new Error(`Complete ${field.label.toLowerCase()} for ${shapeLabel(pair.shape)} before checking combinations.`);
        dimensions[field.key] = Number(value);
      }
      if (pair.roof !== 'flat' && (!form.pitch.trim() || !Number.isFinite(Number(form.pitch)))) throw new Error('Enter a finite roof pitch before checking pitched roofs.');
      if (roof.direction && form.direction.trim() && !Number.isFinite(Number(form.direction))) throw new Error('Enter a finite roof direction, or leave it blank for the owner default.');
      return { ...pair, request: { id: form.targetId, subject: target, shape: pair.shape, dimensions, roof: { shape: pair.roof, ...(pair.roof !== 'flat' ? { pitchDeg: Number(form.pitch) } : {}), ...(roof.direction && form.direction.trim() ? { directionDeg: Number(form.direction) } : {}) }, partRoofs: true } };
    });
  }
  let formIssue = '';
  try { requests(); } catch (error) { formIssue = error instanceof Error ? error.message : String(error); }
  async function checkCombinations() {
    let work: ReturnType<typeof requests>;
    try { work = requests(); } catch (error) { setIssue(error instanceof Error ? error.message : String(error)); return; }
    controller.current?.abort(); const abort = new AbortController(); controller.current = abort;
    const token = ++generation.current; setChecking(true); setAccepted(false); setIssue(''); setChecked({ key: correspondence, results: [] });
    const results: PairResult[] = [];
    await Promise.allSettled(work.map(async ({ request, ...pair }) => {
      let outcome: PairResult;
      try { outcome = { ...pair, status: 'ready', result: await client.authorBuilding(request, abort.signal) }; }
      catch (error) {
        if (abort.signal.aborted) return;
        outcome = { ...pair, status: error instanceof OwnerBuildingError && error.status === 422 && error.code === 'owner_rejected_input' ? 'rejected' : 'unavailable', reason: error instanceof Error ? error.message : String(error) };
      }
      results.push(outcome);
      if (!abort.signal.aborted && token === generation.current) setChecked({ key: correspondence, results: [...results] });
    }));
    if (!abort.signal.aborted && token === generation.current) setChecking(false);
  }
  const application = useMemo(() => {
    if (!complete || !ready.length || unavailable.length || !supportedMethod) return { spec: null, error: '' };
    try { return { spec: applyBuildingVariantChoices(study.spec, form.targetId, ready.map(pair => pair.result)), error: '' }; }
    catch (error) { return { spec: null, error: error instanceof Error ? error.message : String(error) }; }
  }, [complete, current, study.spec, form.targetId, supportedMethod]);
  function apply() {
    if (!application.spec || !complete || unavailable.length || rejected.length && !accepted) return;
    const buffers = { ...study.editor.buffers }; delete buffers[BUFFER];
    onApply(application.spec, { ...study.editor, buffers, geometryVariants: { targetId: form.targetId, footprints: form.footprints, roofs: form.roofs, labels: ready.map(pair => pair.label), form: JSON.parse(JSON.stringify(form)) as JsonRecord } });
    onClose();
  }
  return <section className="nb-variants" aria-label="Footprint and roof variant editor">
    <header className="nb-variants-header"><div><p className="eyebrow">COUPLED GEOMETRY CHOICES</p><h3>Footprints × roofs</h3></div><button className="pc-button" aria-label="Close variant editor" onClick={onClose}><X size={14}/></button></header>
    <p className="nb-variants-intro">Choose footprints and roofs independently. The geometry owner checks each pairing and creates complete variants while retaining this building’s other definitions.</p>
    <label className="nb-field">Building to vary<select aria-label="Building to vary" value={target ? form.targetId : ''} onChange={event => update({ ...form, targetId: event.target.value })}><option value="" disabled>Select a building</option>{subjects.map(subject => <option key={String(subject.id)} value={String(subject.id)}>{study.editor.buildingModels?.[String(subject.id)]?.label ?? String(subject.id)}</option>)}</select></label>
    <fieldset className="nb-variants-fieldset"><legend>01 / Footprints</legend><div className="nb-variants-footprints">{catalogue.shapes.map(shape => <label key={shape.id} className={form.footprints.includes(shape.id) ? 'is-selected' : ''}><input type="checkbox" aria-label={shapeLabel(shape.id)} checked={form.footprints.includes(shape.id)} onChange={() => toggle('footprints', shape.id)}/>{scenes[shape.sceneUrl] ? <BuildingPlanDrawing scene={scenes[shape.sceneUrl]} label={shapeLabel(shape.id)} compact/> : <span className="nb-variants-no-drawing">Plan unavailable</span>}<strong>{shapeLabel(shape.id)}</strong></label>)}</div></fieldset>
    <fieldset className="nb-variants-fieldset"><legend>02 / Roof options</legend><div className="nb-variants-roofs">{catalogue.roofs.map(roof => <label key={roof.id} className={form.roofs.includes(roof.id) ? 'is-selected' : ''}><input type="checkbox" aria-label={roofName(roof.id)} checked={form.roofs.includes(roof.id)} onChange={() => toggle('roofs', roof.id)}/><BuildingPreview scene={scenes[roof.sceneUrl ?? ''] ?? null} caption={`${roofName(roof.id)} roof`} compact/><strong>{roofName(roof.id)}</strong></label>)}</div></fieldset>
    <fieldset className="nb-variants-fieldset"><legend>03 / Shared dimensions</legend><p className="nb-caption">Use the same bounding dimensions across footprint choices. Shape-specific dimensions stay explicit below. Existing area, storey and height inputs can override these starting values during owner preparation.</p><div className="nb-fields">{catalogue.commonFields.map(field => <label key={field.key} className="nb-field">{fieldLabel(field)}<input type="number" aria-label={fieldLabel(field)} min={field.min} max={field.max} step={field.step} value={form.common[field.key] ?? ''} onChange={event => update({ ...form, common: { ...form.common, [field.key]: event.target.value } })}/></label>)}</div>
      {form.footprints.map(id => { const shape = catalogue.shapes.find(item => item.id === id)!; return shape.fields.length ? <details key={id} className="nb-variants-shape-details"><summary>{shapeLabel(id)} dimensions</summary><div className="nb-fields">{shape.fields.map(field => <label key={field.key} className="nb-field">{fieldLabel(field)}<input type="number" aria-label={`${shapeLabel(id)} ${fieldLabel(field)}`} min={field.min} max={field.max} step={field.step} value={form.dimensions[id]?.[field.key] ?? ''} onChange={event => update({ ...form, dimensions: { ...form.dimensions, [id]: { ...form.dimensions[id], [field.key]: event.target.value } } })}/></label>)}</div></details> : null; })}
      {form.roofs.some(roof => roof !== 'flat') && <div className="nb-fields nb-variants-pitch"><label className="nb-field">Roof pitch (deg)<input type="number" min="1" max="75" step="1" value={form.pitch} onChange={event => update({ ...form, pitch: event.target.value })}/></label>{form.roofs.some(id => catalogue.roofs.find(roof => roof.id === id)?.direction) && <label className="nb-field">Roof direction (deg)<span>Blank uses the owner default</span><input type="number" step="1" placeholder="Owner default" value={form.direction} onChange={event => update({ ...form, direction: event.target.value })}/></label>}</div>}
    </fieldset>
    {!supportedMethod && <p className="nb-variants-note">Choose Grid, LHS or Monte Carlo in Experiment design to apply geometry variants. A fixed explicit assessment cannot use this choice set.</p>}
    <div className="nb-variants-check"><button className="pc-button" disabled={checking || Boolean(formIssue)} onClick={() => void checkCombinations()}><RefreshCw size={13}/>{checking ? 'Checking combinations…' : current ? 'Recheck combinations' : 'Check combinations'}</button><p>{formIssue || 'Geometry checks create candidate definitions; they do not run an engine or establish physical readiness.'}</p></div>
    {(current || checking) && <section className="nb-variants-report" aria-label="Geometry compatibility results" aria-busy={checking}><div className="nb-variants-matrix-scroll"><table className="nb-variants-matrix"><caption>Owner geometry compatibility</caption><thead><tr><th scope="col">Footprint / roof</th>{form.roofs.map(roof => <th key={roof} scope="col">{roofName(roof)}</th>)}</tr></thead><tbody>{form.footprints.map(shape => <tr key={shape}><th scope="row">{shapeLabel(shape)}</th>{form.roofs.map(roof => {
      const result = current?.results.find(pair => pair.key === `${shape}/${roof}`);
      return <td key={roof} data-status={result?.status ?? 'pending'}>{result?.status === 'ready' ? <button aria-label={`Inspect ${result.label}`} aria-pressed={selectedResult?.key === result.key} onClick={() => setSelected(result.key)}><Check size={12}/><span>Compatible</span></button> : <span>{result?.status === 'rejected' ? 'Incompatible' : result?.status === 'unavailable' ? 'Unavailable' : 'Checking…'}</span>}</td>;
    })}</tr>)}</tbody></table></div>
      {checking && <p className="nb-caption" role="status">The owner is checking the selected pairs. Applied geometry is unchanged.</p>}
      {[...rejected, ...unavailable].map(pair => <p key={pair.key} className={pair.status === 'unavailable' ? 'nb-error' : 'nb-variants-rejection'} role={pair.status === 'unavailable' ? 'alert' : undefined}><strong>{pair.label} · {pair.status === 'rejected' ? 'Incompatible' : 'Unavailable'}</strong><span>{pair.status !== 'ready' && pair.reason}</span></p>)}
      {unavailable.length > 0 && <p className="nb-variants-note">Some checks could not reach a usable owner response. Recheck combinations before applying; these pairs have not been classified as incompatible.</p>}
      {complete && !ready.length && !unavailable.length && <p className="nb-variants-note">No selected pairs were compatible. Adjust the footprints, roofs or explicit dimensions, then recheck combinations.</p>}
      {selectedResult && <><BuildingPreview scene={selectedResult.result.scene} caption={selectedResult.label}/><details className="nb-variants-qualifications"><summary>Geometry qualifications</summary>{selectedResult.result.qualifications.map((text, index) => <p key={index}>{text}</p>)}</details></>}
      {complete && rejected.length > 0 && <label className="nb-variants-accept"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)}/><span>Use only the compatible combinations shown. I accept the excluded pairs.{method !== 'grid' && <small>Accepted pairs form one coupled choice. Exclusions change the sampling probabilities of footprint and roof options.</small>}</span></label>}
    </section>}
    {application.error && <p className="nb-error" role="alert">{application.error}</p>}{issue && <p className="nb-error" role="alert">{issue}</p>}
    <footer className="nb-variants-footer"><p>{method === 'grid' ? 'Grid enumerates the accepted geometry choices. Other finite inputs retain their existing combination rules.' : method === 'lhs' || method === 'monte_carlo' ? 'Each design samples one accepted footprint–roof pair. The pairs remain coupled within the design; they do not create an additional evaluation axis.' : 'Your study method, sample settings and reference remain unchanged.'}</p><button className="pc-button pc-button--primary" disabled={!application.spec || !complete || unavailable.length > 0 || rejected.length > 0 && !accepted} onClick={apply}><Check size={13}/>Apply compatible variants</button></footer>
  </section>;
}
