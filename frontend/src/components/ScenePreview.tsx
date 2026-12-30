// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useRef, useState } from 'react';
import { mountViewer, type Scene, type SceneObject, type ViewerHandle } from '@sb-chalmers/epsm-viewer';
import type { Building, Point } from '../domain/types';
import { centre, signedArea, toLocal } from './spatial';
import { roofSketch } from './roofSketch';
import './spatial.css';

export interface ScenePreviewProps { buildings: Building[]; context?: Building[]; selectedId?: string; onSelect?: (id: string) => void; }

/** Studio-only massing adapter. It intentionally does not produce scientific geometry. */
export function buildPreviewScene(buildings: Building[], context: Building[] = []): Scene {
  const geographic = [...buildings, ...context].find(building => building.coordinateSpace === 'geographic');
  const reference: Point = geographic ? centre(geographic.footprint) : [0, 0];
  const objects: SceneObject[] = [];
  for (const building of [...buildings, ...context]) {
    const isContext = context.some(item => item.id === building.id);
    const parts = building.components.length ? building.components : [{ id: `${building.id}-volume`, name: 'Volume', footprint: building.footprint, height: Number(building.fields.height.value) || null }];
    for (const component of parts) {
      const raw = component.footprint.length ? component.footprint : building.footprint;
      let ring = raw.map(point => building.coordinateSpace === 'geographic' ? toLocal(point, reference) : point);
      if (ring.length < 3) continue;
      if (signedArea(ring) < 0) ring = [...ring].reverse();
      const height = component.height ?? (Number(building.fields.height.value) || 3);
      // Courtyards belong to the whole footprint; parts that keep their own outline have none.
      const holes = raw !== building.footprint && JSON.stringify(raw) !== JSON.stringify(building.footprint) ? [] : (building.holes ?? []).map(hole => {
        const local = hole.map(point => building.coordinateSpace === 'geographic' ? toLocal(point, reference) : point);
        return signedArea(local) > 0 ? [...local].reverse() : local;
      });
      const metadata = { building_id: building.id, component_id: component.id, studio_preview: true, height_assumed: component.height === null, included: building.included };
      // A pitched roof is sketched over the footprint; walls rise to meet it.
      const sketch = isContext ? null : roofSketch(ring, holes, height, building.roof);
      if (sketch) sketch.faces.forEach((face, index) => objects.push({ id: `${component.id}-roof-${index}`, name: `${building.name} · ${component.name} roof`, kind: 'surface', vertices: face, holes: [], metadata: { ...metadata, surface_type: 'Roof', roof_sketch: building.roof?.shape ?? 'flat' }, boundary: 'Outdoors', epjson: { surface_type: 'Roof' } }));
      else objects.push({ id: `${component.id}-roof`, name: `${building.name} · ${component.name} roof`, kind: isContext ? 'context' : 'surface', vertices: ring.map(p => [p[0], p[1], height]), holes: holes.map(hole => hole.map(p => [p[0], p[1], height])), metadata: { ...metadata, surface_type: 'Roof' }, boundary: 'Outdoors', epjson: { surface_type: 'Roof' } });
      objects.push({ id: `${component.id}-floor`, name: `${building.name} · ground`, kind: isContext ? 'context' : 'surface', vertices: [...ring].reverse().map(p => [p[0], p[1], 0]), holes: holes.map(hole => [...hole].reverse().map(p => [p[0], p[1], 0])), metadata: { ...metadata, surface_type: 'Floor' }, boundary: 'Ground', epjson: { surface_type: 'Floor' } });
      [ring, ...holes].flatMap(loop => loop.map((a, index) => [a, loop[(index + 1) % loop.length]] as const)).forEach(([a, b], index) => {
        const top = sketch ? sketch.breaks(a, b).reverse().map(p => [p[0], p[1], sketch.heightAt(p)] as [number, number, number]) : [[b[0], b[1], height], [a[0], a[1], height]] as [number, number, number][];
        objects.push({ id: `${component.id}-wall-${index}`, name: `${building.name} · wall ${index + 1}`, kind: isContext ? 'context' : 'surface', vertices: [[a[0], a[1], 0], [b[0], b[1], 0], ...top], holes: [], metadata: { ...metadata, surface_type: 'Wall' }, boundary: 'Outdoors', epjson: { surface_type: 'Wall' } });
      });
    }
  }
  return { schema: 'epsm.scene/1', units: 'm', up_axis: 'Z', objects, report: { geometry_only: true, studio_preview: true, coordinate_method: 'Local equirectangular drafting approximation', geographic_reference: reference }, diagnostics: { notice: 'A simple 3D sketch. The model used in a study comes from EPSM Core.' }, preparation: null, internal_mass: {} };
}

/**
 * The vendored viewer keeps its control panel beside the model at every width, which leaves
 * the model a sliver on a phone. Below 640 px of preview width the panel moves under the model.
 * Constructed sheets survive the viewer redrawing its template on every scene. #216 asks the
 * viewer to do this itself; drop this once Studio vendors a viewer that does.
 */
export const NARROW_VIEWER_CSS = `:host{container-type:inline-size}
@container (max-width:640px){
header{height:44px;padding:10px 16px}header b{font-size:17px}header span{font-size:12px}
main{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) 38%;height:calc(100% - 44px)}
aside{border-left:0;border-top:1px solid #cad5dc;padding:12px}
#legend{left:8px;right:8px;bottom:8px;padding:8px;font-size:11px}
}`;

export function fitNarrowScreens(container: HTMLElement): void {
  const root = container.lastElementChild?.shadowRoot;
  if (!root || typeof CSSStyleSheet === 'undefined' || !('adoptedStyleSheets' in root)) return;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(NARROW_VIEWER_CSS);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } catch { /* Older browsers keep the side-by-side layout. */ }
}

export function ScenePreview({ buildings, context = [], selectedId, onSelect }: ScenePreviewProps) {
  const host = useRef<HTMLDivElement>(null), viewer = useRef<ViewerHandle>(), callback = useRef(onSelect);
  const [error, setError] = useState('');
  callback.current = onSelect;
  const scene = useMemo(() => buildPreviewScene(buildings, context), [buildings, context]);
  useEffect(() => {
    if (!host.current) return;
    try {
      viewer.current = mountViewer(host.current, scene, { height: '540px', onSelect: selection => { const id = selection?.metadata.building_id; if (typeof id === 'string') callback.current?.(id); } });
      fitNarrowScreens(host.current);
      setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The 3D viewer could not initialise.'); }
    return () => { viewer.current?.dispose(); viewer.current = undefined; };
  // The handle is mounted once, then consumes subsequent scenes below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { try { viewer.current?.setScene(scene); setError(''); } catch (failure) { setError(String(failure)); } }, [scene]);
  useEffect(() => {
    const object = scene.objects.find(item => item.metadata.building_id === selectedId);
    try { viewer.current?.select(object?.id ?? null); } catch { /* A replacement scene may have removed the selection. */ }
  }, [selectedId, scene]);
  return <section className="spatial-preview" aria-label="Interactive building massing preview">
    <p className="pc-notice">A simple 3D sketch in metres. It is not the model a study uses, and doesn't show shading.</p>
    {error && <p className="pc-notice" role="status">3D preview unavailable: {error}. The building table and map remain available.</p>}
    <div ref={host} className="spatial-viewer-host" />
  </section>;
}
export default ScenePreview;
