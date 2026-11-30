// SPDX-License-Identifier: MIT
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Box, Focus, Layers3, Scan, Square } from 'lucide-react';
import { mountViewer, prepareScene, type Scene, type Selection, type ViewerHandle, type Vec3 } from 'epsm_viewer';
import './building-preview.css';

export interface BuildingPreviewProps {
  /** A complete, unmodified epsm.scene/1 response from the geometry owner. */
  scene: Scene | null;
  caption: string;
  loading?: boolean;
  error?: string;
  compact?: boolean;
}
type PlanPoint = [number, number];
export interface PlanPolygon { rings: PlanPoint[][]; }
type DrawingFace = ReturnType<typeof prepareScene>['objects'][number];
const surfaceType = (face: DrawingFace) => String(face.metadata.surface_type ?? face.epjson.surface_type ?? '').toLowerCase();

/** Hide tessellation seams within one roof plane, retaining its eaves/ridges.
 * Coordinates and faces remain the owner's; this only chooses drawing strokes. */
function roofOutlineEdges(faces: DrawingFace[]): Map<string, Vec3[][]> {
  const roofs = faces.filter(face => surfaceType(face).includes('roof'));
  const key = (a: Vec3, b: Vec3) => [a, b].map(point => point.map(value => value.toFixed(7)).join(',')).sort().join('|');
  const edges = new Map<string, Array<{ face: DrawingFace; points: Vec3[] }>>();
  for (const face of roofs) for (const ring of [face.vertices, ...face.holes]) {
    for (let i = 0; i < ring.length; i++) {
      const points = [ring[i], ring[(i + 1) % ring.length]];
      const id = key(points[0], points[1]);
      edges.set(id, [...(edges.get(id) ?? []), { face, points }]);
    }
  }
  const result = new Map<string, Vec3[][]>();
  for (const entries of edges.values()) for (const entry of entries) {
    const coplanar = entries.some(other => other.face.id !== entry.face.id
      && other.face.normal.reduce((dot, value, i) => dot + value * entry.face.normal[i], 0) > 1 - 1e-8);
    if (!coplanar) result.set(entry.face.id, [...(result.get(entry.face.id) ?? []), entry.points]);
  }
  return result;
}

function ring(value: unknown): PlanPoint[] | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const points = value.map(point => Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]) ? [Number(point[0]), Number(point[1])] as PlanPoint : null);
  return points.every(point => point !== null) ? points as PlanPoint[] : null;
}
function polygon(value: unknown): PlanPolygon | null {
  if (!Array.isArray(value) || !value.length) return null;
  const rings = value.map(ring);
  return rings.every(points => points !== null) ? { rings: rings as PlanPoint[][] } : null;
}

/** Display projection only: this neither creates geometry nor modifies owner input. */
export function scenePlanPolygons(scene: Scene): PlanPolygon[] {
  const footprint = scene.preparation?.cleaned_geometry ?? scene.preparation?.source_geometry;
  if (footprint?.type === 'Polygon') {
    const result = polygon(footprint.coordinates);
    if (result) return [result];
  }
  if (footprint?.type === 'MultiPolygon' && Array.isArray(footprint.coordinates)) {
    const result = footprint.coordinates.map(polygon);
    if (result.length && result.every(item => item !== null)) return result as PlanPolygon[];
  }
  // Roof projection preserves pitched roof planes and multipart outlines. Ground
  // faces are the fallback for a scene whose producer intentionally omitted roofs.
  const target = scene.objects.filter(object => object.kind !== 'context');
  const type = (object: Scene['objects'][number]) => String(object.metadata.surface_type ?? object.epjson?.surface_type ?? '').toLowerCase();
  const roofs = target.filter(object => ['roof', 'roofceiling', 'roof_ceiling'].includes(type(object)));
  const surfaces = roofs.length ? roofs : target.filter(object => ['floor', 'groundfloor', 'ground_floor'].includes(type(object)));
  const seen = new Set<string>();
  return surfaces.flatMap(surface => {
    const result = polygon([surface.vertices, ...surface.holes]);
    if (!result) return [];
    const key = JSON.stringify(result);
    if (seen.has(key)) return [];
    seen.add(key);
    return [result];
  });
}

export function BuildingPlanDrawing({ scene, label, compact = false }: { scene: Scene; label: string; compact?: boolean }) {
  const titleId = useId();
  const polygons = useMemo(() => scenePlanPolygons(scene), [scene]);
  const points = polygons.flatMap(part => part.rings.flat());
  if (!points.length) return <p className="nb-building-preview-empty">No plan faces were supplied in this scene.</p>;
  const minX = Math.min(...points.map(point => point[0])), maxX = Math.max(...points.map(point => point[0]));
  const minY = Math.min(...points.map(point => point[1])), maxY = Math.max(...points.map(point => point[1]));
  const width = maxX - minX || 1, depth = maxY - minY || 1;
  const scale = Math.min((compact ? 150 : 420) / width, (compact ? 84 : 220) / depth);
  const canvasWidth = compact ? 200 : 520, canvasHeight = compact ? 120 : 290;
  const left = (canvasWidth - width * scale) / 2, top = (canvasHeight - depth * scale) / 2;
  const path = (part: PlanPolygon) => part.rings.map(points => points.map((point, index) => `${index ? 'L' : 'M'}${(left + (point[0] - minX) * scale).toFixed(3)},${(top + (maxY - point[1]) * scale).toFixed(3)}`).join(' ') + ' Z').join(' ');
  return <svg className="nb-building-plan" viewBox={`0 0 ${canvasWidth} ${canvasHeight}`} role="img" aria-labelledby={titleId}>
    <title id={titleId}>{`${label} · plan projected from owner geometry`}</title>
    {!compact && <g className="nb-building-drawing-grid" aria-hidden="true">{Array.from({ length: 20 }, (_, index) => <path key={index} d={`M${index * 28} 0V${canvasHeight} M0 ${index * 28}H${canvasWidth}`} />)}</g>}
    <g className="nb-building-drawing-polygons">{polygons.map((part, index) => <path key={index} d={path(part)} fillRule="evenodd" />)}</g>
    {!compact && <g className="nb-building-drawing-north" aria-hidden="true"><path d="M487 48V24m-4 6 4-6 4 6" /><text x="487" y="17" textAnchor="middle">+Y</text></g>}
    {!compact && <text className="nb-building-drawing-scale" x={canvasWidth / 2} y={canvasHeight - 12} textAnchor="middle">Drawing extent {Number(width.toFixed(2))} × {Number(depth.toFixed(2))} m</text>}
  </svg>;
}

/** A metric face projection, using the viewer's own validation/normal preparation.
 * It never synthesises a footprint, storey, roof or opening. The interactive
 * viewer remains available for visibility, selection and complete inspection. */
export function BuildingIsometricDrawing({ scene, label, compact = false }: { scene: Scene; label: string; compact?: boolean }) {
  const titleId = useId();
  const prepared = useMemo(() => {
    try { return { objects: prepareScene(scene).objects, error: '' }; }
    catch (failure) { return { objects: [], error: failure instanceof Error ? failure.message : String(failure) }; }
  }, [scene]);
  // This view shows the opaque exterior shell. Internal contact/slab faces are
  // useful in the native inspector, but would mask pitched roofs in a flat SVG.
  // The projection looks from +X/+Y/+Z: its null axis is exactly (1, 1, 1).
  const faces = prepared.objects.filter(object => object.kind !== 'context'
    && object.kind !== 'slab_visual' && object.boundary?.toLowerCase() !== 'surface'
    && object.normal[0] + object.normal[1] + object.normal[2] > 1e-8);
  if (!faces.length) return <p className="nb-building-preview-empty">{prepared.error ? `Owner scene cannot be drawn: ${prepared.error}` : 'No building faces were supplied in this scene.'}</p>;
  const project = (point: Vec3): PlanPoint => [(point[0] - point[1]) * Math.sqrt(3) / 2, (point[0] + point[1]) / 2 - point[2]];
  const points = faces.flatMap(face => face.vertices.map(project));
  const minX = Math.min(...points.map(point => point[0])), maxX = Math.max(...points.map(point => point[0]));
  const minY = Math.min(...points.map(point => point[1])), maxY = Math.max(...points.map(point => point[1]));
  const width = maxX - minX || 1, height = maxY - minY || 1;
  const canvasWidth = compact ? 200 : 520, canvasHeight = compact ? 135 : 310;
  const scale = Math.min((canvasWidth - (compact ? 24 : 72)) / width, (canvasHeight - (compact ? 20 : 60)) / height);
  const left = (canvasWidth - width * scale) / 2, top = (canvasHeight - height * scale) / 2;
  const path = (rings: Vec3[][], closed = true) => rings.map(ring => ring.map((point, index) => {
    const projected = project(point);
    return `${index ? 'L' : 'M'}${(left + (projected[0] - minX) * scale).toFixed(3)},${(top + (projected[1] - minY) * scale).toFixed(3)}`;
  }).join(' ') + (closed ? ' Z' : '')).join(' ');
  // Draw distant faces first. Native 3D provides depth-tested inspection when
  // students need to examine overlapping volumes or individual surfaces.
  const depth = (face: typeof faces[number]) => face.vertices.reduce((total, point) => total + point[0] + point[1] + point[2], 0) / face.vertices.length;
  const ordered = [...faces].sort((a, b) => depth(a) - depth(b));
  const roofOutlines = roofOutlineEdges(faces);
  const style = (face: typeof faces[number]) => {
    const surface = surfaceType(face);
    if (face.kind === 'opening') return 'opening';
    if (surface.includes('roof')) return 'roof';
    if (surface.includes('floor') || face.boundary === 'Ground') return 'floor';
    return face.normal[0] > face.normal[1] ? 'wall-light' : 'wall-shade';
  };
  return <svg className="nb-building-isometric" viewBox={`0 0 ${canvasWidth} ${canvasHeight}`} role="img" aria-labelledby={titleId}>
    <title id={titleId}>{`${label} · isometric projection of owner geometry`}</title>
    {!compact && <g className="nb-building-drawing-grid" aria-hidden="true">{Array.from({ length: 20 }, (_, index) => <path key={index} d={`M${index * 28} 0V${canvasHeight} M0 ${index * 28}H${canvasWidth}`} />)}</g>}
    <g className="nb-building-isometric-faces">{ordered.map(face => <g key={face.id}>
      <path data-owner-object-id={face.id} d={path([face.vertices, ...face.holes])} fillRule="evenodd" className={`nb-building-face--${style(face)}`}><title>{face.name}</title></path>
      {roofOutlines.has(face.id) && <path className="nb-building-roof-outline" d={path(roofOutlines.get(face.id)!, false)} aria-hidden="true"/>}
    </g>)}</g>
    {!compact && <text className="nb-building-drawing-scale" x={canvasWidth / 2} y={canvasHeight - 11} textAnchor="middle">Isometric projection · geometry owner coordinates</text>}
  </svg>;
}

/** The viewer owns triangulation and 3D interaction. These overrides only make
 * its existing controls fit an embedded Pocket CAD notebook panel. */
function themeViewer(host: HTMLDivElement, inspector: boolean) {
  const shadow = host.firstElementChild?.shadowRoot;
  if (!shadow) return;
  let style = shadow.querySelector<HTMLStyleElement>('style[data-studio-embed]');
  if (!style) {
    style = document.createElement('style');
    style.dataset.studioEmbed = 'true';
    shadow.appendChild(style);
  }
  style.textContent = `:host{font:11px Inter,system-ui;color:#272b2b;background:#fbfbf9}header{display:none}main{height:100%;grid-template-columns:${inspector ? 'minmax(130px,1fr) 240px' : 'minmax(0,1fr)'}}aside{${inspector ? '' : 'display:none;'}padding:12px;border-color:#dfe2dc}#legend{font-size:9px;line-height:1.6;left:12px;bottom:12px;border-radius:0;padding:8px;color:#414b45;background:#fbfbf9ed}button,select{border-radius:0;font:10px Inter,system-ui;border-color:#bdc3bb}label{font-size:10px}fieldset{border-color:#dfe2dc}#status{background:#f1f2ed;font-size:10px;padding:9px}#details,pre{font-size:9px;line-height:1.7}h2{font-size:11px;font-weight:550}.muted{color:#616a63}@media(max-width:600px){main{grid-template-columns:${inspector ? 'minmax(0,1fr) 180px' : 'minmax(0,1fr)'}}aside{padding:8px}}`;
}

function NativeBuildingViewer({ scene, inspector }: { scene: Scene; inspector: boolean }) {
  const host = useRef<HTMLDivElement>(null), viewer = useRef<ViewerHandle>();
  const [error, setError] = useState(''), [selection, setSelection] = useState<Selection | null>(null);
  useEffect(() => {
    if (!host.current) return;
    try {
      viewer.current = mountViewer(host.current, scene, { height: '390px', onSelect: setSelection });
      themeViewer(host.current, inspector);
      setError('');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The native viewer could not initialise.'); }
    return () => { viewer.current?.dispose(); viewer.current = undefined; };
  // A replacement scene is handled through the public viewer below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      viewer.current?.setScene(scene);
      if (host.current) themeViewer(host.current, inspector);
      setSelection(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
  }, [scene]);
  useEffect(() => { if (host.current) themeViewer(host.current, inspector); }, [inspector]);
  return <>
    {error && <p className="nb-building-preview-message" role="status">Interactive 3D unavailable: {error}. The owner geometry remains available in Plan.</p>}
    <div ref={host} className="nb-building-native" aria-label="EPSM Viewer interactive owner geometry" />
    {!error && <div className="nb-building-native-footer"><span aria-live="polite">{selection ? <>Selected: {selection.name}</> : 'Orbit, zoom or select a surface to inspect.'}</span><button className="pc-button" onClick={() => viewer.current?.fit(false)}><Focus size={13} aria-hidden="true" />Fit building</button></div>}
  </>;
}

export function BuildingPreview({ scene, caption, loading = false, error = '', compact = false }: BuildingPreviewProps) {
  const [view, setView] = useState<'isometric' | 'plan' | '3d'>('isometric'), [inspector, setInspector] = useState(false);
  if (compact) return scene ? <BuildingIsometricDrawing scene={scene} label={caption} compact /> : <span className="nb-building-preview-empty">{loading ? 'Loading drawing…' : 'Drawing unavailable'}</span>;
  return <figure className="nb-building-preview" aria-label="Building geometry preview" aria-busy={loading}>
    <div className="nb-building-preview-heading"><div><span className="eyebrow">Pocket CAD preview</span><h4>{caption}</h4></div><div className="nb-building-preview-views" aria-label="Building preview view">
      <button aria-pressed={view === 'isometric'} onClick={() => setView('isometric')}><Box size={13} aria-hidden="true" />Isometric</button>
      <button aria-pressed={view === 'plan'} onClick={() => setView('plan')}><Square size={13} aria-hidden="true" />Plan</button>
      <button aria-pressed={view === '3d'} onClick={() => setView('3d')}><Layers3 size={13} aria-hidden="true" />Interactive 3D</button>
    </div></div>
    {loading && <p className="nb-building-preview-message" role="status">Updating owner geometry…</p>}
    {error && <p className="nb-building-preview-message nb-building-preview-error" role="alert">Geometry preview unavailable: {error}</p>}
    {!error && scene && (view === 'isometric' ? <BuildingIsometricDrawing scene={scene} label={caption} /> : view === 'plan' ? <BuildingPlanDrawing scene={scene} label={caption} /> : <><div className="nb-building-inspection-toggle"><button className="pc-button" aria-pressed={inspector} onClick={() => setInspector(value => !value)}><Scan size={13} aria-hidden="true" />{inspector ? 'Hide geometry inspector' : 'Inspect surfaces and details'}</button></div><NativeBuildingViewer scene={scene} inspector={inspector} /></>)}
    {!scene && !loading && !error && <p className="nb-building-preview-empty">Choose a shape to load its owner geometry.</p>}
    <figcaption>Core-generated geometry in metres. This drawing does not establish physical readiness or engine compatibility.</figcaption>
  </figure>;
}
