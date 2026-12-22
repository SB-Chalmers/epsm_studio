// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import type { Building } from '../domain/types';
import { FOOTPRINT_CHECK_UNAVAILABLE, type CheckedFootprint, type FootprintClient } from '../data/footprints';
import { footprintInMetres, holesInMetres, storeysAndHeight } from '../study/subjects';
import { roofError, roofLabel, workflowRoof } from '../domain/buildingShapes';
import { polygonError } from './spatial';

type State = { kind: 'idle' } | { kind: 'checking' } | { kind: 'checked'; result: CheckedFootprint } | { kind: 'refused'; message: string };

const DELAY_MS = 400;
const format = (value: number) => value.toLocaleString('en-GB', { maximumFractionDigits: 1 });

/** What EPSM Core makes of the selected building's footprint, refreshed as the student edits it. */
export function FootprintCheck({ building, client }: { building: Building; client: FootprintClient | null }) {
  const [state, setState] = useState<State>({ kind: 'idle' });
  const exterior = footprintInMetres(building), holes = holesInMetres(building);
  const size = storeysAndHeight(building);
  const roof = workflowRoof(building.roof);
  const local = polygonError(exterior) ?? roofError(building.roof);
  const key = JSON.stringify([exterior, holes, size, roof]);
  useEffect(() => {
    if (!client || !size || local) { setState({ kind: 'idle' }); return; }
    let current = true;
    setState({ kind: 'checking' });
    const timer = setTimeout(() => {
      client.check({ exterior, holes, storeys: size.storeys, storeyHeightM: size.height / size.storeys, ...(roof ? { roof } : {}) })
        .then(result => { if (current) setState({ kind: 'checked', result }); })
        .catch((error: unknown) => { if (current) setState({ kind: 'refused', message: error instanceof Error ? error.message : String(error) }); });
    }, DELAY_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [client, key, local]);

  let body;
  if (!client) body = <p className="spatial-hint">{FOOTPRINT_CHECK_UNAVAILABLE}</p>;
  else if (local) body = <p className="spatial-hint">Fix the outline and roof first.</p>;
  else if (!size) body = <p className="spatial-hint">Add the building's height and number of storeys to check it.</p>;
  else if (state.kind === 'refused') body = <p className="pc-notice spatial-error" role="alert">EPSM Core can't use this footprint: {state.message}</p>;
  else if (state.kind === 'checked') {
    const r = state.result;
    body = <div className="spatial-summary">
      <span>Footprint <strong>{format(r.footprintAreaM2)} m²</strong></span>
      <span>Perimeter <strong>{format(r.perimeterM)} m</strong></span>
      <span>Floor area <strong>{format(r.floorAreaM2)} m²</strong></span>
      <span>Volume <strong>{format(r.volumeM3)} m³</strong></span>
      <span>Height <strong>{format(r.heightM)} m</strong></span>
      <span>Roof <strong>{roofLabel(building.roof)}</strong></span>
      {r.roofAreaM2 != null && <span>Roof area <strong>{format(r.roofAreaM2)} m²</strong></span>}
      {r.ridgeHeightM != null && <span>Top of roof <strong>{format(r.ridgeHeightM)} m</strong></span>}
    </div>;
  } else body = <p className="spatial-hint">Checking…</p>;
  return <section className="spatial-section" aria-label="EPSM Core footprint check" aria-live="polite">
    <h3>Checked by EPSM Core{state.kind === 'checked' ? ` ${state.result.coreVersion}` : ''}</h3>
    {body}
  </section>;
}
export default FootprintCheck;
