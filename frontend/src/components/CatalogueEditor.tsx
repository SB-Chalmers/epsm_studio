// SPDX-License-Identifier: MIT
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type { CatalogueItem } from '../domain/types';
import { validateArchetypeSpecs } from '../domain/archetypeSpecs';
import { ArchetypeSpecsEditor } from './ArchetypeSpecsEditor';
import { CataloguePreview } from './CataloguePreview';
import { constructionRoles, glazingFields, materialFields, normalizedConstructionRole, renovationFields, roughnessValues, windowFields, type CatalogueNumericField } from './catalogueEditorFields';
import './catalogue-editor.css';

export interface CatalogueEditorProps { item: CatalogueItem; records: CatalogueItem[]; onSave: (input: CatalogueItem) => Promise<void>; onCancel: () => void; }
interface MaterialRow { materialId: string; share: string; depth: string; }
interface ReferenceRow { id: string; role?: string; }
interface FormIssue { field: string; message: string; }
const textNumber = (value: number) => Number.isFinite(value) ? String(Number(value.toFixed(8))) : '';
const present = (value: unknown) => value !== '' && value !== null && value !== undefined;
const finite = (raw: string) => raw.trim() !== '' && Number.isFinite(Number(raw));
const copy = <T,>(value: T): T => structuredClone(value);
const editableReferences = (item: CatalogueItem, records: CatalogueItem[]): ReferenceRow[] => {
  const ordered = [...(item.references ?? [])].sort((a, b) => a.position - b.position);
  const sets = String(item.kind) === 'archetype' ? ordered.filter(reference => String(records.find(record => record.id === reference.id)?.kind) === 'construction-set') : [];
  // A set already contains the physical elements; legacy element links are inspection aliases.
  return (sets.length ? sets : ordered).map(reference => ({ id: reference.id, role: reference.role }));
};

/** Edit private catalogue definitions without changing shared records or source factors. */
export function CatalogueEditor({ item, records, onSave, onCancel }: CatalogueEditorProps) {
  const [draft, setDraft] = useState(() => copy(item));
  const [slots, setSlots] = useState<MaterialRow[]>(() => (item.materialSlots ?? []).map(slot => ({ materialId: slot.materialId, share: textNumber(slot.areaFraction), depth: textNumber(slot.thickness * 1000) })));
  const [references, setReferences] = useState<ReferenceRow[]>(() => editableReferences(item, records));
  const [issues, setIssues] = useState<FormIssue[]>([]), [failure, setFailure] = useState(''), [saving, setSaving] = useState(false);
  const summary = useRef<HTMLDivElement>(null), prefix = useId().replace(/:/g, '');
  const kind = String(draft.kind), fieldId = (field: string) => `${prefix}-${field.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  const issue = (field: string) => issues.find(error => error.field === field);
  useEffect(() => {
    setDraft(copy(item)); setSlots((item.materialSlots ?? []).map(slot => ({ materialId: slot.materialId, share: textNumber(slot.areaFraction), depth: textNumber(slot.thickness * 1000) })));
    setReferences(editableReferences(item, records));
    setIssues([]); setFailure('');
  // A refreshed source revision must not silently overwrite an open editor's draft.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);
  const numericFields: CatalogueNumericField[] = kind === 'material' ? materialFields : kind === 'glazing' ? glazingFields : kind === 'window' ? windowFields : kind === 'renovation' ? renovationFields : kind === 'layer' ? [{ key: 'Thickness (mm)', label: 'Layer depth · mm', min: 0, exclusiveMin: true }] : kind === 'archetype' ? [{ key: 'Construction year (illustrative)', label: 'Reference construction year', min: 1 }] : [];
  const allowedChildren = kind === 'component' ? ['layer'] : kind === 'element' ? ['component'] : kind === 'construction-set' ? ['element', 'window'] : kind === 'archetype' ? ['construction-set'] : [];
  const childChoices = records.filter(record => record.id !== draft.id && allowedChildren.includes(String(record.kind)));
  const sourceMaterials = records.filter(record => String(record.kind) === 'material');
  const hasInspectionAliases = kind === 'archetype' && editableReferences(item, records).some(reference => String(records.find(record => record.id === reference.id)?.kind) === 'construction-set') && (item.references ?? []).some(reference => String(records.find(record => record.id === reference.id)?.kind) === 'element');
  const legacyArchetype = kind === 'archetype' && references.length > 0 && references.every(reference => String(records.find(record => record.id === reference.id)?.kind) === 'element') && JSON.stringify(references) === JSON.stringify([...(item.references ?? [])].sort((a, b) => a.position - b.position).map(reference => ({ id: reference.id, role: reference.role })));
  const setProperty = (key: string, value: string, numeric = false) => setDraft(previous => {
    const properties = { ...previous.properties };
    if (!value.trim()) delete properties[key]; else properties[key] = numeric && finite(value) ? Number(value) : value;
    return { ...previous, properties };
  });
  const candidate = useMemo(() => {
    const next = copy(draft);
    if (kind === 'layer') {
      next.materialSlots = slots.flatMap(slot => finite(slot.share) && finite(slot.depth) && slot.materialId ? [{ materialId: slot.materialId, areaFraction: Number(slot.share), thickness: Number(slot.depth) / 1000 }] : []);
      next.properties.Composition = slots.length > 1 ? 'Composite' : 'Homogeneous';
    }
    if (allowedChildren.length) next.references = references.filter(reference => reference.id).map((reference, position) => ({ ...reference, position }));
    return next;
  }, [draft, slots, references, kind]);
  const previewRecords = useMemo(() => [...records.filter(record => record.id !== candidate.id), candidate], [records, candidate]);
  const updateSlot = (index: number, patch: Partial<MaterialRow>) => setSlots(previous => previous.map((slot, position) => index === position ? { ...slot, ...patch } : slot));
  const moveReference = (index: number, offset: number) => setReferences(previous => { const next = [...previous]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; return next; });
  const validate = (): FormIssue[] => {
    const errors: FormIssue[] = [];
    if (!draft.name.trim()) errors.push({ field: 'name', message: 'Enter a name.' });
    if (!draft.category.trim()) errors.push({ field: 'category', message: 'Enter a category.' });
    for (const field of numericFields) {
      const value = candidate.properties[field.key];
      if (!present(value)) {
        if (kind === 'window' || kind === 'layer' || (kind === 'material' && ['conductivity', 'density', 'specificHeat'].includes(field.key)) || (kind === 'glazing' && field.key === 'conductivity')) errors.push({ field: field.key, message: `${field.label} is required.` });
        continue;
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) errors.push({ field: field.key, message: `${field.label} must be a finite number.` });
      else if (field.min !== undefined && (field.exclusiveMin ? value <= field.min : value < field.min)) errors.push({ field: field.key, message: `${field.label} must be ${field.exclusiveMin ? 'greater than' : 'at least'} ${field.min}.` });
      else if (field.max !== undefined && value > field.max) errors.push({ field: field.key, message: `${field.label} must not exceed ${field.max}.` });
    }
    if (kind === 'layer') {
      if (!slots.length) errors.push({ field: 'slots', message: 'Add at least one material share.' });
      slots.forEach((slot, index) => {
        if (!sourceMaterials.some(material => material.id === slot.materialId)) errors.push({ field: `slot-${index}-material`, message: `Material share ${index + 1}: choose an available opaque material.` });
        if (!finite(slot.share) || Number(slot.share) < 0 || Number(slot.share) > 1) errors.push({ field: `slot-${index}-share`, message: `Material share ${index + 1}: enter an area fraction between 0 and 1.` });
        if (!finite(slot.depth) || Number(slot.depth) <= 0) errors.push({ field: `slot-${index}-depth`, message: `Material share ${index + 1}: thickness must be positive.` });
      });
      if (slots.every(slot => finite(slot.share)) && Math.abs(slots.reduce((sum, slot) => sum + Number(slot.share), 0) - 1) > 1e-6) errors.push({ field: 'slots', message: 'Material area fractions must sum to 1 (within 0.000001).' });
    }
    if (allowedChildren.length) {
      if (!references.length) errors.push({ field: 'references', message: `Choose ${kind === 'archetype' ? 'one construction set' : 'at least one composition item'}.` });
      if (kind === 'archetype' && references.length !== 1 && !legacyArchetype) errors.push({ field: 'references', message: 'An archetype must reference exactly one construction set. Replace legacy direct element links explicitly.' });
      references.forEach((reference, index) => {
        const child = childChoices.find(record => record.id === reference.id);
        if (!child && !legacyArchetype) errors.push({ field: `reference-${index}`, message: `Composition item ${index + 1}: select an available ${allowedChildren.join(' or ')}.` });
        if (kind === 'element' && child) {
          const application = normalizedConstructionRole(String(draft.properties.Application ?? draft.category));
          const childApplication = normalizedConstructionRole(String(child.properties.Application ?? child.category));
          if (application && childApplication !== application) errors.push({ field: `reference-${index}`, message: `${child.name} uses ${childApplication}; select components matching the element's ${application} role.` });
        }
        if (kind === 'construction-set') {
          const role = normalizedConstructionRole(reference.role ?? '');
          if (!constructionRoles.some(([key]) => key === role)) errors.push({ field: `role-${index}`, message: `Composition item ${index + 1}: select a construction role.` });
          if (child && String(child.kind) === 'window' && role !== 'WINDOW') errors.push({ field: `role-${index}`, message: 'A whole-window definition must use the WINDOW role.' });
          const childRole = child?.properties.Application;
          if (typeof childRole === 'string' && normalizedConstructionRole(childRole) !== role) errors.push({ field: `role-${index}`, message: `The assigned role must match ${child?.name} (${childRole}).` });
        }
      });
      if (kind === 'construction-set') {
        const roles = references.map(reference => normalizedConstructionRole(reference.role ?? '')).filter(Boolean);
        if (new Set(roles).size !== roles.length) errors.push({ field: 'references', message: 'Each construction role may be assigned only once.' });
      }
    }
    if (kind === 'archetype' && draft.properties.Era === 'SE.07' && ['existing', 'standard', 'advanced'].includes(String(draft.properties.State).toLowerCase())) errors.push({ field: 'State', message: 'SE.07 has one configuration; choose single configuration or leave the reference state unspecified.' });
    if (kind === 'archetype' && present(candidate.properties['Construction year (illustrative)']) && !Number.isInteger(candidate.properties['Construction year (illustrative)'])) errors.push({ field: 'Construction year (illustrative)', message: 'Reference construction year must be a whole year.' });
    if (kind === 'archetype' && draft.buildingSpecs) errors.push(...validateArchetypeSpecs(draft.buildingSpecs));
    return errors;
  };
  const save = async (event: FormEvent) => {
    event.preventDefault(); if (saving) return;
    const errors = validate(); setIssues(errors); setFailure('');
    if (errors.length) { requestAnimationFrame(() => summary.current?.focus()); return; }
    setSaving(true);
    try {
      const output = { ...candidate, name: candidate.name.trim(), category: candidate.category.trim() };
      if (kind === 'construction-set') output.references = output.references?.map(reference => ({ ...reference, role: normalizedConstructionRole(reference.role ?? '') }));
      await onSave(output);
    } catch (error) { setFailure(error instanceof Error ? error.message : 'The definition could not be saved. Your edits are retained.'); requestAnimationFrame(() => summary.current?.focus()); }
    finally { setSaving(false); }
  };
  const fieldError = (key: string) => issue(key) ? <span className="catalogue-editor-error" id={`${fieldId(key)}-error`}>{issue(key)!.message}</span> : null;
  const numeric = (field: CatalogueNumericField) => <div className="pc-field" key={field.key}><label htmlFor={fieldId(field.key)}>{field.label}</label><input id={fieldId(field.key)} className="pc-input" type="number" step="any" min={field.min} max={field.max} value={draft.properties[field.key] ?? ''} placeholder="Not supplied" aria-invalid={!!issue(field.key)} aria-describedby={issue(field.key) ? `${fieldId(field.key)}-error` : undefined} onChange={event => setProperty(field.key, event.target.value, true)} />{fieldError(field.key)}</div>;
  const selectProperty = (key: string, label: string, choices: string[]) => <div className="pc-field"><label htmlFor={fieldId(key)}>{label}</label><select id={fieldId(key)} className="pc-input" value={String(draft.properties[key] ?? '')} aria-invalid={!!issue(key)} aria-describedby={issue(key) ? `${fieldId(key)}-error` : undefined} onChange={event => setProperty(key, event.target.value)}><option value="">Not supplied</option>{[...new Set([String(draft.properties[key] ?? ''), ...choices])].filter(Boolean).map(value => <option key={value}>{value}</option>)}</select>{fieldError(key)}</div>;
  const compositionName = kind === 'component' ? 'Layers' : kind === 'element' ? 'Components' : kind === 'construction-set' ? 'Envelope roles' : 'Construction set';
  const known = new Set([...numericFields.map(field => field.key), 'roughness', 'solarDiffusing', 'Composition', 'Application', 'Shearing layer', 'Era', 'State', 'Category']);
  const extraProperties = Object.entries(draft.properties).filter(([key]) => !known.has(key));
  const unequalDepths = kind === 'layer' && slots.some(slot => finite(slot.depth) && present(draft.properties['Thickness (mm)']) && Number(slot.depth) !== Number(draft.properties['Thickness (mm)']));
  return <form className="catalogue-editor" onSubmit={event => void save(event)} noValidate aria-label={`Edit ${kind} definition`}>
    {(issues.length > 0 || failure) && <div ref={summary} tabIndex={-1} className="pc-notice pc-status--danger catalogue-editor-summary" role="alert"><strong>{failure ? 'Definition could not be saved.' : 'Review the highlighted fields.'}</strong>{failure && <p>{failure} Your form values are retained.</p>}{issues.length > 0 && <ul>{issues.map((error, index) => <li key={`${error.field}-${index}`}><a href={`#${fieldId(error.field)}`} onClick={event => { event.preventDefault(); document.getElementById(fieldId(error.field))?.focus(); }}>{error.message}</a></li>)}</ul>}</div>}
    <fieldset disabled={saving} className="catalogue-editor-fields"><legend className="visually-hidden">Catalogue definition</legend><div className="catalogue-editor-grid"><div className="catalogue-editor-main">
      <section><h3>Identity & description</h3><div className="catalogue-editor-field-grid"><div className="pc-field"><label htmlFor={fieldId('name')}>Name · required</label><input id={fieldId('name')} className="pc-input" value={draft.name} aria-invalid={!!issue('name')} aria-describedby={issue('name') ? `${fieldId('name')}-error` : undefined} onChange={event => setDraft(previous => ({ ...previous, name: event.target.value }))} />{fieldError('name')}</div><div className="pc-field"><label htmlFor={fieldId('category')}>Category · required</label><input id={fieldId('category')} className="pc-input" value={draft.category} aria-invalid={!!issue('category')} aria-describedby={issue('category') ? `${fieldId('category')}-error` : undefined} onChange={event => setDraft(previous => ({ ...previous, category: event.target.value }))} />{fieldError('category')}</div></div><div className="pc-field"><label htmlFor={fieldId('description')}>Description & assumptions</label><textarea id={fieldId('description')} className="pc-input" rows={3} value={draft.description} onChange={event => setDraft(previous => ({ ...previous, description: event.target.value }))} /></div><div className="pc-field"><label htmlFor={fieldId('source')}>Source or authoring note</label><textarea id={fieldId('source')} className="pc-input" rows={2} value={draft.source} onChange={event => setDraft(previous => ({ ...previous, source: event.target.value }))} /></div></section>
      {numericFields.length > 0 && <section><h3>{kind === 'window' ? 'Whole-window performance' : kind === 'glazing' ? 'Explicit glazing properties' : kind === 'layer' ? 'Layer dimensions' : kind === 'archetype' ? 'Classification' : kind === 'renovation' ? 'Measure parameters' : 'Physical properties'}</h3><p className="pc-help">Empty fields remain unknown. Fractions are dimensionless; thicknesses below use millimetres.</p><div className="catalogue-editor-field-grid">{numericFields.map(numeric)}{kind === 'material' && selectProperty('roughness', 'Surface roughness', roughnessValues)}{kind === 'glazing' && selectProperty('solarDiffusing', 'Solar diffusing', ['No', 'Yes'])}</div></section>}
      {kind === 'window' && <p className="pc-notice">Whole-window Uw, SHGC and visible transmittance are independent inputs. This definition does not invent pane layers, gas gaps, frame construction or material mass.</p>}
      {kind === 'glazing' && <p className="pc-notice pc-status--warning">This is explicit glazing data. Solar transmittance is neither SHGC nor visible transmittance. Pane thickness is a Studio preview value; layered glazing assembly and engine handoff are not supported by the current Data adapter.</p>}
      {(kind === 'component' || kind === 'element') && <section><h3>Physical classification</h3><div className="catalogue-editor-field-grid">{selectProperty('Application', 'Element application', constructionRoles.map(([key]) => key))}{kind === 'component' && selectProperty('Shearing layer', 'Shearing layer', ['Skin', 'Structure', 'Services', 'Space', 'Stuff'])}</div></section>}
      {kind === 'archetype' && <section><div className="catalogue-editor-field-grid">{selectProperty('Category', 'Building classification', ['single_family', 'multi_family', 'office', 'school', 'generic_other', 'unknown'])}{selectProperty('Era', 'Construction era', ['SE.01', 'SE.02', 'SE.03', 'SE.04', 'SE.05', 'SE.06', 'SE.07'])}{selectProperty('State', 'Reference fabric state', ['existing', 'standard', 'advanced', 'single configuration', 'unknown'])}</div><p className="pc-help">SE.07 represents 2022 onward and has one configuration. Catalogue reference states do not establish the installed condition of a real building.</p></section>}
      {kind === 'layer' && <section aria-labelledby={fieldId('slots')}><h3 id={fieldId('slots')} tabIndex={-1}>Material shares</h3><p className="pc-help">Parallel shares must sum to 1. Each material keeps its own physical depth.</p>{fieldError('slots')}<div className="catalogue-editor-composition">{slots.map((slot, index) => <fieldset className="catalogue-editor-row" key={index}><legend>Material share {index + 1}</legend><div className="catalogue-editor-field-grid"><div className="pc-field"><label htmlFor={fieldId(`slot-${index}-material`)}>Opaque material</label><select id={fieldId(`slot-${index}-material`)} className="pc-input" value={slot.materialId} aria-invalid={!!issue(`slot-${index}-material`)} aria-describedby={issue(`slot-${index}-material`) ? `${fieldId(`slot-${index}-material`)}-error` : undefined} onChange={event => updateSlot(index, { materialId: event.target.value })}><option value="">Choose a material</option>{slot.materialId && !sourceMaterials.some(material => material.id === slot.materialId) && <option value={slot.materialId}>Unavailable · {slot.materialId}</option>}{sourceMaterials.map(material => <option value={material.id} key={material.id}>{material.name}</option>)}</select>{fieldError(`slot-${index}-material`)}</div><div className="pc-field"><label htmlFor={fieldId(`slot-${index}-share`)}>Area fraction · 0–1</label><input id={fieldId(`slot-${index}-share`)} className="pc-input" type="number" min="0" max="1" step="any" value={slot.share} aria-invalid={!!issue(`slot-${index}-share`)} aria-describedby={issue(`slot-${index}-share`) ? `${fieldId(`slot-${index}-share`)}-error` : undefined} onChange={event => updateSlot(index, { share: event.target.value })} />{fieldError(`slot-${index}-share`)}</div><div className="pc-field"><label htmlFor={fieldId(`slot-${index}-depth`)}>Material thickness · mm</label><input id={fieldId(`slot-${index}-depth`)} className="pc-input" type="number" min="0" step="any" value={slot.depth} aria-invalid={!!issue(`slot-${index}-depth`)} aria-describedby={issue(`slot-${index}-depth`) ? `${fieldId(`slot-${index}-depth`)}-error` : undefined} onChange={event => updateSlot(index, { depth: event.target.value })} />{fieldError(`slot-${index}-depth`)}</div></div><button type="button" className="pc-button" onClick={() => setSlots(previous => previous.filter((_, position) => position !== index))}>Remove material share {index + 1}</button></fieldset>)}</div><div className="pc-row"><button type="button" className="pc-button" onClick={() => setSlots(previous => [...previous, { materialId: '', share: '', depth: present(draft.properties['Thickness (mm)']) ? String(draft.properties['Thickness (mm)']) : '' }])}>Add material share</button><button type="button" className="pc-button" disabled={!finite(String(draft.properties['Thickness (mm)'] ?? ''))} onClick={() => setSlots(previous => previous.map(slot => ({ ...slot, depth: String(draft.properties['Thickness (mm)']) })))}>Match all material depths to layer</button><span className="pc-help">Total area fraction: {slots.every(slot => finite(slot.share)) ? slots.reduce((sum, slot) => sum + Number(slot.share), 0).toFixed(3) : 'Incomplete'}</span></div>{unequalDepths && <p className="pc-notice pc-status--warning">Constituent depths differ from the layer depth. Quantities can retain these depths; current Data thermal equivalencing does not support them.</p>}</section>}
      {allowedChildren.length > 0 && <section aria-labelledby={fieldId('references')}><h3 id={fieldId('references')} tabIndex={-1}>{compositionName}</h3><p className="pc-help">{kind === 'archetype' ? 'Choose one reusable construction set. Building specifications below carry optional operating, HVAC and envelope assumptions.' : kind === 'construction-set' ? 'Assign each envelope role once. Window roles accept whole-window performance definitions.' : 'Order runs from outside to inside. Referenced definitions remain independent and are not modified here.'}</p>{fieldError('references')}{hasInspectionAliases && <p className="pc-notice">The construction set is authoritative. Loaded direct element links are compatibility inspection links, not additional physical composition. Saving retains the construction-set composition.</p>}{legacyArchetype && <div className="pc-notice pc-status--warning"><p>This inherited archetype links directly to elements. Those links are retained for compatibility. Replace them explicitly to adopt one construction set.</p><button type="button" className="pc-button" onClick={() => setReferences([{ id: '' }])}>Replace legacy links with a construction set</button></div>}<div className="catalogue-editor-composition">{references.map((reference, index) => <fieldset className="catalogue-editor-row" key={index}><legend>{kind === 'archetype' ? 'Construction set' : `Position ${index + 1}`}</legend><div className="catalogue-editor-field-grid"><div className="pc-field"><label htmlFor={fieldId(`reference-${index}`)}>{kind === 'archetype' ? 'Construction set definition' : `Composition item ${index + 1}`}</label><select id={fieldId(`reference-${index}`)} className="pc-input" value={reference.id} aria-invalid={!!issue(`reference-${index}`)} aria-describedby={issue(`reference-${index}`) ? `${fieldId(`reference-${index}`)}-error` : undefined} onChange={event => setReferences(previous => previous.map((row, position) => position === index ? { ...row, id: event.target.value } : row))}><option value="">Choose a definition</option>{reference.id && !childChoices.some(child => child.id === reference.id) && <option value={reference.id}>Legacy or unavailable · {records.find(record => record.id === reference.id)?.name ?? reference.id}</option>}{childChoices.map(child => <option key={child.id} value={child.id}>{child.name}</option>)}</select>{fieldError(`reference-${index}`)}</div>{kind === 'construction-set' && <div className="pc-field"><label htmlFor={fieldId(`role-${index}`)}>Construction role {index + 1}</label><select id={fieldId(`role-${index}`)} className="pc-input" value={normalizedConstructionRole(reference.role ?? '')} aria-invalid={!!issue(`role-${index}`)} aria-describedby={issue(`role-${index}`) ? `${fieldId(`role-${index}`)}-error` : undefined} onChange={event => setReferences(previous => previous.map((row, position) => position === index ? { ...row, role: event.target.value } : row))}><option value="">Choose a role</option>{constructionRoles.map(([key, label]) => <option key={key} value={key}>{label} · {key}</option>)}</select>{fieldError(`role-${index}`)}</div>}</div><div className="pc-row">{kind !== 'archetype' && <><button type="button" className="pc-button" disabled={index === 0} aria-label={`Move composition item ${index + 1} up`} onClick={() => moveReference(index, -1)}>Move up</button><button type="button" className="pc-button" disabled={index === references.length - 1} aria-label={`Move composition item ${index + 1} down`} onClick={() => moveReference(index, 1)}>Move down</button></>}<button type="button" className="pc-button" onClick={() => setReferences(previous => previous.filter((_, position) => position !== index))}>Remove {kind === 'archetype' ? 'construction set' : `item ${index + 1}`}</button></div></fieldset>)}</div><button type="button" className="pc-button" disabled={kind === 'archetype' && references.length >= 1} onClick={() => setReferences(previous => [...previous, { id: '', ...(kind === 'construction-set' ? { role: '' } : {}) }])}>{kind === 'archetype' ? 'Add construction set' : 'Add composition item'}</button></section>}
      {kind === 'archetype' && <ArchetypeSpecsEditor key={draft.id} value={draft.buildingSpecs} issues={issues} idForField={fieldId} onChange={value => setDraft(previous => { const next = { ...previous }; if (value === undefined) delete next.buildingSpecs; else next.buildingSpecs = value; return next; })} />}
      {extraProperties.length > 0 && <details className="catalogue-editor-retained"><summary>Other retained properties · {extraProperties.length}</summary><p className="pc-help">These loaded values are preserved. Derived properties are recalculated by their owning adapter when supported.</p><dl>{extraProperties.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{String(value)}</dd></div>)}</dl></details>}
    </div><aside className="catalogue-editor-preview" aria-label="Live definition preview"><h3>Definition preview</h3><CataloguePreview item={candidate} records={previewRecords} /><p className="pc-help">Schematic composition of the current form. It does not establish scientific model readiness or product geometry.</p><section><h3>Pinned provenance</h3><dl><div><dt>Definition ID</dt><dd>{item.id}</dd></div><div><dt>Loaded version</dt><dd>{item.version}</dd></div><div><dt>Original source</dt><dd>{item.source || 'Not supplied'}</dd></div></dl>{item.carbonReference ? <><p className="pc-help">Boverket {item.carbonReference.resourceId} · {item.carbonReference.datasetVersion} · {item.carbonReference.mapping}</p><a href={item.carbonReference.sourceUrl} target="_blank" rel="noreferrer">Inspect pinned carbon source ↗</a><dl><div><dt>A1–A3 · typical</dt><dd>{item.carbonReference.factors.typical.A1A3 ?? 'Not supplied'} {item.carbonReference.unit}</dd></div><div><dt>A1–A3 · conservative</dt><dd>{item.carbonReference.factors.conservative.A1A3 ?? 'Not supplied'} {item.carbonReference.unit}</dd></div></dl></> : <p className="pc-help">No pinned material carbon reference is supplied.</p>}{item.carbonReference && <p className="pc-notice pc-status--warning">Source carbon factors remain pinned when physical inputs or quantities are edited. Saving an edit does not verify that the factor still describes the new definition.</p>}</section></aside></div></fieldset>
    <div className="catalogue-editor-actions"><button type="submit" className="pc-button pc-button--primary" disabled={saving}>{saving ? 'Saving definition…' : 'Save definition'}</button><button type="button" className="pc-button" disabled={saving} onClick={onCancel}>Cancel</button><span className="pc-help">{saving ? 'Saving your private definition.' : 'Changes apply only after saving.'}</span></div>
  </form>;
}
export default CatalogueEditor;
