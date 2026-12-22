// SPDX-License-Identifier: MIT
import { useId, useState } from 'react';
import type { Point, RoofChoice, RoofShape } from '../domain/types';
import { ROOFS, SHAPES, roofError, shapeDefaults, shapeError, shapeOutline, withRoofShape, type ShapeId, type ShapeOutline } from '../domain/buildingShapes';
import './shapes.css';

const ringPath = (ring: Point[], scale: number, offset: Point) => `M${ring.map(([x, y]) => `${(x * scale + offset[0]).toFixed(2)} ${(-y * scale + offset[1]).toFixed(2)}`).join(' L')} Z`;

/** A plan of the outline, north up, scaled to fit the box. */
export function ShapePlan({ outline, size = 56, label }: { outline: ShapeOutline; size?: number; label?: string }) {
  const xs = outline.exterior.map(p => p[0]), ys = outline.exterior.map(p => p[1]);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const scale = (size - 8) / span, offset: Point = [size / 2 - (Math.max(...xs) + Math.min(...xs)) / 2 * scale, size / 2 + (Math.max(...ys) + Math.min(...ys)) / 2 * scale];
  const d = [outline.exterior, ...outline.holes].map(ring => ringPath(ring, scale, offset)).join(' ');
  return <svg className="shape-plan" viewBox={`0 0 ${size} ${size}`} width={size} height={size} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}><path d={d} fillRule="evenodd"/></svg>;
}

/** A side view of each roof shape over a two-storey block. */
const ROOF_PATHS: Record<RoofShape, string> = {
  flat: 'M8 22 H56 V24 H8 Z',
  mono_pitch: 'M8 24 L56 12 V24 Z',
  gable: 'M8 24 L32 8 L56 24 Z',
  hip: 'M8 24 L22 10 H42 L56 24 Z',
};
export function RoofElevation({ shape, size = 56 }: { shape: RoofShape; size?: number }) {
  return <svg className="roof-elevation" viewBox="0 0 64 48" width={size} height={size * .75} aria-hidden="true">
    <path className="roof-elevation-roof" d={ROOF_PATHS[shape]}/>
    <rect className="roof-elevation-walls" x="12" y="24" width="40" height="20"/>
    <path className="roof-elevation-floors" d="M12 34 H52"/>
    <path className="roof-elevation-ground" d="M2 44 H62"/>
  </svg>;
}

/**
 * Pick a predefined footprint and its dimensions. Applying it replaces the
 * outline; the drawing tools can still change it afterwards.
 */
export function ShapePicker({ onApply }: { onApply: (outline: ShapeOutline, shape: ShapeId) => void }) {
  const [shape, setShape] = useState<ShapeId>('rectangle');
  const [dimensions, setDimensions] = useState<Record<ShapeId, Record<string, number>>>(() => Object.fromEntries(SHAPES.map(item => [item.id, shapeDefaults(item.id)])) as Record<ShapeId, Record<string, number>>);
  const id = useId();
  const descriptor = SHAPES.find(item => item.id === shape)!, values = dimensions[shape];
  const error = shapeError(shape, values), outline = shapeOutline(shape, values);
  return <section className="shape-picker" aria-labelledby={`${id}-title`}>
    <h3 id={`${id}-title`}>Start from a shape</h3>
    <p className="spatial-hint">Pick a footprint and set its size. North is up. You can still move corners afterwards.</p>
    <div className="shape-choices" role="group" aria-label="Footprint shape">
      {SHAPES.map(item => <button key={item.id} type="button" className="shape-choice" aria-pressed={item.id === shape} onClick={() => setShape(item.id)}>
        <ShapePlan outline={shapeOutline(item.id, shapeDefaults(item.id))!}/><span>{item.label}</span>
      </button>)}
    </div>
    <div className="shape-detail">
      <div className="shape-preview">{outline ? <ShapePlan outline={outline} size={120} label={`${descriptor.label} plan`}/> : <span className="spatial-hint">No preview</span>}<p className="spatial-hint">{descriptor.description}</p></div>
      <div className="editor-controls shape-fields">
        {descriptor.fields.map(field => <label key={field.key}>{field.label}<input className="pc-input" type="number" min="1" step="0.5" value={Number.isFinite(values[field.key]) ? values[field.key] : ''} onChange={event => setDimensions(previous => ({ ...previous, [shape]: { ...previous[shape], [field.key]: event.target.value === '' ? Number.NaN : Number(event.target.value) } }))}/></label>)}
        <button type="button" className="pc-button pc-button--primary" disabled={!outline} onClick={() => outline && onApply(outline, shape)}>Use this {descriptor.label.toLowerCase()}</button>
      </div>
    </div>
    {error && <p className="pc-notice spatial-warning" role="status">{error}</p>}
  </section>;
}

/** Choose a roof: flat, mono-pitch, gable or hip, with pitch and direction for pitched roofs. */
export function RoofPicker({ value, onChange, compact = false }: { value: RoofChoice | undefined; onChange: (roof: RoofChoice) => void; compact?: boolean }) {
  const id = useId();
  const roof = value ?? { shape: 'flat' as const };
  const descriptor = ROOFS.find(item => item.id === roof.shape) ?? ROOFS[0];
  const error = roofError(roof);
  const number = (raw: string) => raw === '' ? null : Number(raw);
  return <fieldset className={compact ? 'roof-picker roof-picker--compact' : 'roof-picker'} aria-describedby={`${id}-help`}>
    <legend>Roof shape</legend>
    <div className="roof-choices" role="group" aria-label="Roof shape">
      {ROOFS.map(item => <button key={item.id} type="button" className="shape-choice" aria-pressed={item.id === roof.shape} onClick={() => onChange(withRoofShape(roof, item.id))}><RoofElevation shape={item.id} size={compact ? 40 : 56}/><span>{item.label}</span></button>)}
    </div>
    <p id={`${id}-help`} className="spatial-hint">{descriptor.description}{roof.shape !== 'flat' ? ' It sits on an unheated attic above the top storey, so the storeys keep their height.' : ''}</p>
    {roof.shape !== 'flat' && <div className="editor-controls roof-fields">
      <label>Pitch (°)<input className="pc-input" type="number" min="1" max="79" step="1" value={roof.pitchDeg ?? ''} placeholder={descriptor.pitchDefault ? String(descriptor.pitchDefault) : ''} onChange={event => onChange({ ...roof, pitchDeg: number(event.target.value) })}/></label>
      {descriptor.direction && <label>{roof.shape === 'gable' ? 'Ridge direction (° from north)' : 'Slope rises towards (° from north)'}<input className="pc-input" type="number" min="0" max="359" step="1" value={roof.directionDeg ?? ''} placeholder="Along the longest side" onChange={event => onChange({ ...roof, directionDeg: number(event.target.value) })}/></label>}
    </div>}
    {error && <p className="pc-notice spatial-error" role="alert">{error}</p>}
  </fieldset>;
}
