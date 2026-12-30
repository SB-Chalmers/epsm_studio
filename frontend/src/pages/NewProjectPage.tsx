// SPDX-License-Identifier: MIT
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { studioClient, studioDrafts } from '../data/client';
import type { Point, Project, RoofChoice } from '../domain/types';
import { boxAround, isMinorBuilding, projectBuilding, type LakeBuilding } from '../data/lake';
import { FootprintEditor } from '../components/FootprintEditor';
import { SpatialMap } from '../components/SpatialMap';
import { ScenePreview } from '../components/ScenePreview';
import { RoofPicker, ShapePicker } from '../components/ShapePicker';
import { holesError, roofError } from '../domain/buildingShapes';
import { containsPolygon, draftBuilding, polygonsIntersect, polygonArea, polygonError, syntheticPreviewContext, toGeographic } from '../components/spatial';
import '../components/spatial.css';

interface NewProjectDraft { name: string; description: string; route: Project['route']; siteType: Project['siteType']; location: Point; target: Point[] | null; context: Point[] | null; footprint: Point[]; holes?: Point[][]; roof?: RoofChoice; height: number; storeys: number; preset: Project['contextPreset']; }

export function NewProjectPage() {
  const navigate = useNavigate();
  const [name, setName] = useState(''), [description, setDescription] = useState('');
  const [route, setRoute] = useState<Project['route']>('map'), [siteType, setSiteType] = useState<Project['siteType']>('hypothetical');
  const [sample, setSample] = useState<Awaited<ReturnType<typeof studioClient.getSampleBuildings>>>();
  const [location, setLocation] = useState<Point>([11.9665, 57.6983]);
  const [target, setTarget] = useState<Point[] | null>(null), [context, setContext] = useState<Point[] | null>(null);
  const [footprint, setFootprint] = useState<Point[]>([[-10, -6], [10, -6], [10, 6], [-10, 6]]);
  const [holes, setHoles] = useState<Point[][]>([]), [roof, setRoof] = useState<RoofChoice>({ shape: 'flat' });
  const [height, setHeight] = useState(9), [storeys, setStoreys] = useState(3), [preset, setPreset] = useState<Project['contextPreset']>('urban_lowrise_dense');
  const [preview, setPreview] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [draftReady, setDraftReady] = useState(false), [recovered, setRecovered] = useState(false);
  useEffect(() => { let cancelled = false; Promise.all([studioClient.getSampleBuildings(), studioDrafts.get<NewProjectDraft>('new-project')]).then(([data, draft]) => {
    if (cancelled) return;
    setSample(data);
    if (draft) { setName(draft.name); setDescription(draft.description); setRoute(draft.route); setSiteType(draft.siteType); setLocation(draft.location); setTarget(draft.target); setContext(draft.context); setFootprint(draft.footprint); setHoles(draft.holes ?? []); setRoof(draft.roof ?? { shape: 'flat' }); setHeight(draft.height); setStoreys(draft.storeys); setPreset(draft.preset); setRecovered(true); }
    else { setTarget(data.targetBoundary); setContext(data.contextBoundary); setLocation(data.location); }
    setDraftReady(true);
  }).catch(failure => { if (!cancelled) setError(String(failure)); }); return () => { cancelled = true; }; }, []);
  useEffect(() => { if (!draftReady) return; void studioDrafts.set<NewProjectDraft>('new-project', { name, description, route, siteType, location, target, context, footprint, holes, roof, height, storeys, preset }).catch(failure => setError(`Draft could not be saved: ${String(failure)}`)); }, [draftReady, name, description, route, siteType, location, target, context, footprint, holes, roof, height, storeys, preset]);
  const isActual = route === 'map' || siteType === 'actual';
  // Real buildings: null until this Studio says whether it has them.
  const [real, setReal] = useState<boolean | null>(null), [found, setFound] = useState<LakeBuilding[]>([]);
  const [searching, setSearching] = useState(false), [searchError, setSearchError] = useState(''), [attempt, setAttempt] = useState(0);
  useEffect(() => { let live = true; studioClient.hasBuildingData().then(value => { if (live) setReal(value); }, () => { if (live) setReal(false); }); return () => { live = false; }; }, []);
  const box = real && isActual && draftReady ? boxAround(context, route === 'map' ? target : null) : null;
  const boxKey = box?.map(value => value.toFixed(6)).join(',') ?? '';
  useEffect(() => {
    setFound([]); setSearchError('');
    if (!boxKey || !studioClient.findBuildings) { setSearching(false); return; }
    let live = true; setSearching(true);
    // Wait until the corners stop moving before asking the server.
    const timer = setTimeout(() => studioClient.findBuildings!(boxKey.split(',').map(Number) as [number, number, number, number])
      .then(buildings => { if (live) setFound(buildings); }, failure => { if (live) setSearchError(failure instanceof Error ? failure.message : String(failure)); })
      .finally(() => { if (live) setSearching(false); }), 400);
    return () => { live = false; clearTimeout(timer); };
  }, [boxKey, attempt]);
  const custom = useMemo(() => {
    const building = draftBuilding('Custom building', footprint, 'local', height, storeys, holes);
    if (roof.shape !== 'flat') building.roof = roof;
    if (isActual) {
      building.coordinateSpace = 'geographic'; building.footprint = footprint.map(point => toGeographic(point, location));
      if (holes.length) building.holes = holes.map(hole => hole.map(point => toGeographic(point, location)));
      building.components = building.components.map(component => ({ ...component, footprint: building.footprint }));
    }
    return building;
  }, [footprint, holes, roof, height, storeys, isActual, location]);
  const { candidates, selection } = useMemo(() => {
    const inTarget = (footprint: Point[]) => route === 'map' && !!target && polygonsIntersect(footprint, target);
    if (!real) {
      const examples = real === null ? [] : sample?.buildings ?? [];
      return { candidates: examples, selection: route === 'map' ? examples.filter(building => inTarget(building.footprint)) : [custom] };
    }
    // Buildings to study are numbered 1, 2, 3; garages and sheds stay among the surrounding buildings.
    let studied = 0, around = 0;
    const all = found.map(item => {
      const chosen = !isMinorBuilding(item) && inTarget(item.footprint);
      return { chosen, building: projectBuilding(item, chosen ? `Building ${++studied}` : `Neighbour ${++around}`) };
    });
    return { candidates: all.map(item => item.building), selection: route === 'map' ? all.filter(item => item.chosen).map(item => item.building) : [custom] };
  }, [real, found, sample, route, target, custom]);
  const synthetic = useMemo(() => syntheticPreviewContext(custom, preset), [custom, preset]);
  const neighbours = isActual ? context ? [...candidates, ...(real === false ? sample?.context ?? [] : [])].filter(building => polygonsIntersect(building.footprint, context) && !selection.some(selected => selected.id === building.id) && (route === 'map' || !polygonsIntersect(building.footprint, custom.footprint))) : [] : synthetic;
  const selectedOutline = route === 'map' ? target : custom.footprint;
  const boundaryError = isActual && (!context ? 'Draw the surrounding area before you create the project.' : polygonError(context) ? `Surrounding area: ${polygonError(context)}` : !selectedOutline ? 'Draw the area with the buildings to study.' : !containsPolygon(context, selectedOutline) ? 'The surrounding area must hold the whole study area.' : selection.some(building => !containsPolygon(context, building.footprint)) ? 'Make the surrounding area bigger so it holds every chosen building, including buildings that cross the line.' : null);
  const shapeError = route === 'custom' ? polygonError(footprint) ?? holesError(footprint, holes) ?? roofError(roof) : target ? polygonError(target) : 'Draw the area with the buildings to study.';
  const outsideSample = real === false && isActual && sample && selectedOutline && !containsPolygon(sample.contextBoundary, selectedOutline);
  const create = async () => {
    setError('');
    if (!name.trim()) { setError('Enter a project name.'); return; }
    if (shapeError || boundaryError) { setError(shapeError || boundaryError || 'Review the geometry.'); return; }
    if (isActual && searching) { setError('Studio is still finding the buildings. Try again in a moment.'); return; }
    if (isActual && searchError) { setError(searchError); return; }
    if (!selection.length) { setError(real ? 'There are no buildings to study in this area. Draw it over some buildings, or draw your own building.' : 'There are no example buildings in this area. Go back to the Gothenburg example or draw your own building.'); return; }
    if (!Number.isFinite(height) || height <= 0 || !Number.isInteger(storeys) || storeys < 1) { setError('Height must be positive and storeys must be a positive whole number.'); return; }
    setBusy(true);
    try {
      const project = await studioClient.createProject({ name: name.trim(), description, route, siteType: isActual ? 'actual' : 'hypothetical', location, contextPreset: isActual ? 'none' : preset, targetBoundary: isActual ? selectedOutline : null, contextBoundary: isActual ? context : null, buildings: selection.map(building => ({ ...building, included: true })), contextBuildings: neighbours });
      await studioDrafts.remove('new-project'); setDraftReady(false);
      navigate(`/projects/${project.id}/buildings`);
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); } finally { setBusy(false); }
  };
  return <div className="spatial-page">
    <div className="spatial-heading"><div><p className="spatial-eyebrow">A new starting point</p><h1>Create a project</h1><p>Choose the place and the buildings first. Then check what we know about each building.</p></div><Link className="pc-button" to="/home">Back to home</Link></div>
    {recovered && <p className="pc-notice" role="status">We kept your unfinished project. Only you can see it, in this browser.</p>}
    <section className="spatial-section"><h2>01 · Choose your buildings</h2><div className="spatial-choice-grid" role="group" aria-label="Project creation path">
      <button className="spatial-choice" type="button" aria-pressed={route === 'map'} onClick={() => setRoute('map')}><span className="spatial-choice-mark">01</span><strong>Select from map</strong><span>Pick the buildings to study on a map, and the buildings around them.</span></button>
      <button className="spatial-choice" type="button" aria-pressed={route === 'custom'} onClick={() => setRoute('custom')}><span className="spatial-choice-mark">02</span><strong>Draw your own building</strong><span>Draw a new building, on an empty grid or at a real place.</span></button>
    </div></section>
    {route === 'custom' && <section className="spatial-section"><h2>02 · Choose a site</h2><div className="spatial-toolbar" role="group" aria-label="Custom building site type"><button className="pc-button" aria-pressed={siteType === 'hypothetical'} onClick={() => setSiteType('hypothetical')}>Hypothetical site</button><button className="pc-button" aria-pressed={siteType === 'actual'} onClick={() => setSiteType('actual')}>Actual site</button></div>
      {siteType === 'hypothetical' ? <label className="spatial-field">Example neighbours<select className="pc-input" value={preset} onChange={event => setPreset(event.target.value as Project['contextPreset'])}><option value="none">Open site · no neighbours</option><option value="rural">Rural · sparse low neighbours</option><option value="urban_lowrise_dense">Dense low-rise · 6–15 m neighbours</option><option value="urban_highrise_dense">Dense high-rise · 24–60 m neighbours</option></select><span className="spatial-hint">Made-up neighbours within 100 m, shown as an example. EPSM Core makes the real neighbours when the study runs.</span></label> : <p className="pc-notice">Draw the footprint in metres. It is placed at the location below. Draw an area around it to include the buildings next to it.</p>}
    </section>}
    {isActual && <section className="spatial-section"><h2>{route === 'map' ? '02' : '03'} · Define the site</h2><div className="spatial-location"><label>Longitude (°)<input className="pc-input" type="number" step="0.0001" value={location[0]} onChange={event => setLocation([Number(event.target.value), location[1]])} /></label><label>Latitude (°)<input className="pc-input" type="number" step="0.0001" value={location[1]} onChange={event => setLocation([location[0], Number(event.target.value)])} /></label><button className="pc-button" onClick={() => { if (sample) { setTarget(sample.targetBoundary); setContext(sample.contextBoundary); setLocation(sample.location); } }}>{real ? 'Go to the Gothenburg example area' : 'Use Gothenburg example'}</button></div>
      {real ? <div className="pc-notice" role="status">{searching ? <p>Finding the buildings in this area…</p> : searchError ? <><p>{searchError}</p><button type="button" className="pc-button" onClick={() => setAttempt(value => value + 1)}>Try again</button></> : <p>{found.length ? `${found.length} real buildings found, with outlines, heights, construction years and uses from the EPSM data lake. Where a value isn't known, you fill it in on the next step.` : 'Draw an area on the map to find its buildings.'}</p>}</div>
        : real === false && <p className="pc-notice"><strong>These buildings are made up.</strong> The map is real, but its 12 buildings near Landala in Gothenburg are examples. They are not real records.</p>}
      <SpatialMap buildings={route === 'map' ? candidates.map(building => ({ ...building, included: selection.some(selected => selected.id === building.id) })) : [custom]} context={route !== 'map' ? neighbours : real ? undefined : sample?.context} targetBoundary={route === 'map' ? target : custom.footprint} contextBoundary={context} location={location} editable editableRoles={route === 'custom' ? ['context'] : undefined} onBoundaryChange={(role, points) => { if (role === 'context') setContext(points); else if (route === 'map') setTarget(points); }} />
      {outsideSample && <p className="pc-notice spatial-warning">There are no example buildings here. They only exist near Landala in Gothenburg. Draw your own building instead.</p>}
      {boundaryError && <p className="pc-notice spatial-warning">Selection check: {boundaryError}</p>}
      <div className="spatial-summary"><span><strong>{selection.length}</strong> buildings to study</span><span><strong>{neighbours.length}</strong> surrounding buildings</span><span>Buildings that cross the line are kept whole. You can leave any of them out in the next step.</span></div>
    </section>}
    {route === 'custom' && <section className="spatial-section"><h2>{isActual ? '04' : '03'} · Draw the building</h2><ShapePicker onApply={outline => { setFootprint(outline.exterior); setHoles(outline.holes); }} /><FootprintEditor value={footprint} onChange={setFootprint} holes={holes} />{holes.length > 0 && <div className="spatial-toolbar">{holesError(footprint, holes) && <p className="pc-notice spatial-error" role="alert">{holesError(footprint, holes)}</p>}<button type="button" className="pc-button" onClick={() => setHoles([])}>Fill in the courtyard</button></div>}<div className="editor-controls"><label>Building height (m)<input className="pc-input" type="number" min="1" step="0.1" value={height} onChange={event => setHeight(Number(event.target.value))} /></label><label>Above-ground storeys<input className="pc-input" type="number" min="1" step="1" value={storeys} onChange={event => setStoreys(Number(event.target.value))} /></label><span>Illustrative floor area: {((polygonArea(footprint) - holes.reduce((sum, hole) => sum + polygonArea(hole), 0)) * storeys).toFixed(0)} m² · review area basis in the building inspector.</span></div><RoofPicker value={roof} onChange={setRoof} /><p className="spatial-hint">Starts with example values for a home. You set the construction year, use, walls and heating, and the heated floor area in the next step.</p></section>}
    <section className="spatial-section"><div className="spatial-heading"><div><h2>Preview the starting model</h2><p>The next step opens a linked map, table and inspector for each building.</p></div><button className="pc-button" onClick={() => setPreview(value => !value)}>{preview ? 'Hide 3D preview' : 'Show 3D preview'}</button></div>{preview && <ScenePreview buildings={selection} context={neighbours} />}</section>
    <section className="spatial-section"><h2>Name your project</h2><div className="spatial-form-grid"><label>Project name · required<input className="pc-input" required maxLength={120} value={name} onChange={event => setName(event.target.value)} placeholder="For example, Gothenburg courtyard portfolio" /></label><label>Description<textarea className="pc-input" value={description} onChange={event => setDescription(event.target.value)} rows={2} placeholder="What would you like to investigate?" /></label></div>
      {error && <p className="pc-notice spatial-error" role="alert">{error}</p>}<div className="spatial-actions"><button className="pc-button pc-button--primary" disabled={busy || !sample || real === null} onClick={create}>{busy ? 'Creating project…' : 'Create project and check buildings'}</button><span>{studioClient.kind === 'demo' ? 'Saved privately in this browser.' : 'Saved with your account.'}</span></div>
    </section>
  </div>;
}
export default NewProjectPage;
