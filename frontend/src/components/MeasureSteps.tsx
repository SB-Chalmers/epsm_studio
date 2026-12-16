// SPDX-License-Identifier: MIT
/**
 * What a renovation measure does to a building, step by step: what stays, what
 * is added, removed, replaced or changed, in the order EPSM Core applies it.
 * New layers are drawn against the kept construction, on the side they go.
 */
import { ArrowRightLeft, Check, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import type { MeasureChange } from '../domain/types';
import { materialStyle } from './LayerSection';
import { formatNumber } from './UI';

const ACTIONS: Record<MeasureChange['action'], { label: string; Icon: typeof Plus }> = {
  keep: { label: 'Kept', Icon: Check },
  add: { label: 'Added', Icon: Plus },
  remove: { label: 'Removed', Icon: Minus },
  replace: { label: 'Replaced', Icon: ArrowRightLeft },
  change: { label: 'Changed', Icon: SlidersHorizontal },
};

function NewLayers({ change }: { change: MeasureChange }) {
  const layers = change.layers ?? [];
  const existing = <li className="stack-existing" key="existing"><span>Existing construction, kept</span></li>;
  const added = layers.map((layer, i) => {
    const style = materialStyle(layer.materials[0]?.name ?? layer.name);
    return <li className="stack-new" key={i}><span><i className="layer-swatch" style={{ background: style.fill, borderColor: style.edge }} aria-hidden="true"/>{layer.name}</span><strong>{formatNumber(layer.thickness * 1000)} mm</strong></li>;
  });
  return <ol className="change-stack" aria-label="Layers from the outer side in, with the new ones marked">
    <li className="stack-side" aria-hidden="true">Outer side</li>
    {change.side === 'interior' ? [existing, ...added] : [...added, existing]}
    <li className="stack-side" aria-hidden="true">Inner side</li>
  </ol>;
}

export function MeasureSteps({ changes, compact = false }: { changes: MeasureChange[]; compact?: boolean }) {
  if (!changes.length) return null;
  return <ol className={`measure-steps${compact ? ' is-compact' : ''}`}>
    {changes.map((change, i) => {
      const { label, Icon } = ACTIONS[change.action];
      return <li key={i} className={`measure-step is-${change.action}`}>
        <span className="step-badge"><Icon size={12} aria-hidden="true"/>{label}</span>
        <strong>{change.title}</strong>
        {!compact && change.detail && <p>{change.detail}</p>}
        {!compact && change.layers?.length ? <NewLayers change={change}/> : null}
        {!compact && change.byExisting?.length ? <dl className="by-existing">{change.byExisting.map(row => <div key={row.from}><dt>From {row.from}</dt><dd>{row.text}</dd></div>)}</dl> : null}
      </li>;
    })}
  </ol>;
}
