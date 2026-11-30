// SPDX-License-Identifier: MIT
import { useId } from 'react';
import './distribution-preview.css';

export interface DistributionPreviewProps {
  label: string;
  distribution: string;
  minimum: string;
  maximum: string;
  mean?: string;
  deviation?: string;
  unit: string;
  boundsPolicy: 'truncate' | 'validate';
  integer?: boolean;
}
interface CurvePoint { x: number; y: number }
export type DistributionSketch = { error: string } | {
  points: CurvePoint[];
  minX: number;
  maxX: number;
  name: string;
  explanation: string;
  bounds: string;
};
const LEFT = 26, RIGHT = 334, TOP = 22, BASE = 108;
const names: Record<string, string> = { uniform: 'Uniform', log_uniform: 'Log-uniform', normal: 'Normal' };
const finiteText = (text: string | undefined) => text?.trim() && Number.isFinite(Number(text)) ? Number(text) : null;
const readable = (value: number) => new Intl.NumberFormat('en', { maximumSignificantDigits: 5 }).format(value);

/** Analytic drawing only: no samples, probability estimates, or owner validation. */
export function distributionSketch(props: DistributionPreviewProps): DistributionSketch {
  const min = finiteText(props.minimum), max = finiteText(props.maximum);
  if (min === null || max === null) return { error: 'Enter both finite bounds to see the distribution.' };
  if (max <= min) return { error: 'Set the maximum above the minimum to see the distribution.' };
  if (!(props.distribution in names)) return { error: 'A sketch is unavailable for this distribution.' };
  if (props.distribution === 'log_uniform' && min <= 0) return { error: 'Log-uniform needs a positive minimum to draw its curve.' };
  const mean = props.distribution === 'normal' ? finiteText(props.mean) : null;
  const std = props.distribution === 'normal' ? finiteText(props.deviation) : null;
  if (props.distribution === 'normal' && (mean === null || std === null || std <= 0)) return { error: 'Enter a finite mean and positive standard deviation to see the bell curve.' };
  const domainMin = props.distribution === 'normal' ? Math.min(min, mean! - 3.5 * std!) : min;
  const domainMax = props.distribution === 'normal' ? Math.max(max, mean! + 3.5 * std!) : max;
  const span = domainMax - domainMin;
  if (!Number.isFinite(span) || span <= 0 || !Number.isFinite(domainMin) || !Number.isFinite(domainMax)) return { error: 'These values exceed the drawing scale. Use smaller finite bounds.' };
  const project = (value: number) => LEFT + (value - domainMin) / span * (RIGHT - LEFT);
  // Include the normal's peak and shoulders explicitly, even when bounds are broad.
  const values = [...Array.from({ length: 101 }, (_, i) => domainMin + span * (i / 100)), min, max];
  if (props.distribution === 'normal') for (let i = -70; i <= 70; i++) values.push(mean! + std! * i / 20);
  const unique = [...new Set(values)].filter(value => Number.isFinite(value) && value >= domainMin && value <= domainMax).sort((a, b) => a - b);
  const points = unique.map(value => {
    const relative = props.distribution === 'normal' ? Math.exp(-0.5 * ((value - mean!) / std!) ** 2)
      : props.distribution === 'log_uniform' ? min / value : 1;
    return { x: project(value), y: BASE - relative * (BASE - TOP) };
  });
  const unit = props.unit ? ` ${props.unit}` : '';
  const explanation = props.distribution === 'uniform' ? 'Equal-width intervals are equally likely.'
    : props.distribution === 'log_uniform' ? 'Smaller values have greater density; equal ratios are equally likely.'
      : `Values cluster around ${readable(mean!)}${unit}; standard deviation ${readable(std!)}${unit}.`;
  return { points, minX: project(min), maxX: project(max), name: names[props.distribution], explanation, bounds: `${readable(min)}–${readable(max)}${unit}` };
}

export function DistributionPreview(props: DistributionPreviewProps) {
  const id = useId().replace(/:/g, ''), sketch = distributionSketch(props);
  if ('error' in sketch) return <figure className="nb-distribution nb-distribution--pending" aria-label={`${props.label} distribution preview`}><figcaption><strong>Distribution sketch</strong><p role="status">{sketch.error}</p></figcaption></figure>;
  const path = sketch.points.map((point, i) => `${i ? 'L' : 'M'}${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  const area = `M${sketch.points[0].x.toFixed(2)},${BASE} ${path.replace(/^M/, 'L')} L${sketch.points[sketch.points.length - 1].x.toFixed(2)},${BASE} Z`;
  const normal = props.distribution === 'normal';
  const policy = normal ? props.boundsPolicy === 'truncate' ? 'Truncate: only the shaded region within the bounds is retained.' : 'Validate: bounds are checked by the owner; the bell curve still has tails outside them.' : 'The selected bounds define this distribution’s domain.';
  return <figure className="nb-distribution" aria-label={`${props.label} distribution preview`}>
    <figcaption className="nb-distribution-heading"><strong>{sketch.name} distribution</strong><span>Relative density · illustration</span></figcaption>
    <svg viewBox="0 0 360 138" role="img" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}>
      <title id={`${id}-title`}>{props.label}: {sketch.name.toLowerCase()} distribution</title>
      <desc id={`${id}-description`}>{sketch.explanation} Bounds {sketch.bounds}. {policy} This curve illustrates the selected assumptions; no samples have been generated.</desc>
      <defs><clipPath id={`${id}-bounds`}><rect x={sketch.minX} y="12" width={Math.max(0, sketch.maxX - sketch.minX)} height={BASE - 12}/></clipPath></defs>
      <path className="nb-distribution-axis" d={`M${LEFT},16 V${BASE} H${RIGHT + 7}`}/>
      <path className="nb-distribution-guide" d={`M${LEFT},${(TOP + BASE) / 2} H${RIGHT}`}/>
      {normal && <path className="nb-distribution-tail" d={path}/>}
      <g clipPath={`url(#${id}-bounds)`}><path className="nb-distribution-fill" d={area}/><path className="nb-distribution-curve" d={path}/></g>
      <path className="nb-distribution-bound" d={`M${sketch.minX},${TOP - 8} V${BASE + 5} M${sketch.maxX},${TOP - 8} V${BASE + 5}`}/>
      <text className="nb-distribution-tick" x={sketch.minX} y="128" textAnchor="start">min</text><text className="nb-distribution-tick" x={sketch.maxX} y="128" textAnchor="end">max</text>
    </svg>
    <div className="nb-distribution-bounds"><span>Selected bounds</span><strong>{sketch.bounds}</strong></div>
    <p>{sketch.explanation} {normal && <span>{policy}</span>} {props.integer && <span>The owner applies the whole-number domain.</span>}</p>
  </figure>;
}
