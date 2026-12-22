// SPDX-License-Identifier: MIT
/**
 * Small preview drawings for Material Database records: a material as a
 * block, a construction as its layers to scale, a building type coloured by
 * its parts' U-values, a renovation measure by what it adds (or a small
 * drawing of the equipment), and a package by its steps. They follow the catalogue cards of Studio's earlier Material
 * Database (Sanjay's branch feature/catalogue-thumbnails-reference) and use
 * the same colours as the section and building drawings.
 */
import type { CatalogueItem, SectionLayer } from '../domain/types';
import { materialStyle } from './LayerSection';
import { INTERNAL_PARTS, uValueColour } from './BuildingDiagram';

const W = 120, H = 56;

/** Layers to scale as a block seen from above the outer corner, outer side on the left. */
function Strip({ layers, existing }: { layers: SectionLayer[]; existing?: 'after' | 'before' }) {
  const total = layers.reduce((sum, l) => sum + l.thickness, 0);
  if (!(total > 0)) return null;
  const span = existing ? 70 : 96, depth = 10, top = 14, height = 34;
  let x = existing === 'before' ? 10 + 26 : 10;
  const shapes = layers.map((layer, i) => {
    const style = materialStyle(layer.materials[0]?.name ?? layer.name);
    const w = Math.max(2, (layer.thickness / total) * span), start = x; x += w;
    return <g key={i}>
      <path d={`M${start} ${top}l${depth} -${depth}h${w}l-${depth} ${depth}Z`} fill={style.fill} stroke={style.edge} strokeWidth=".6" opacity=".8"/>
      <rect x={start} y={top} width={w} height={height} fill={style.fill} stroke={style.edge} strokeWidth=".6"/>
    </g>;
  });
  const kept = existing && <g key="kept">
    <rect x={existing === 'before' ? 10 : x} y={top} width={26} height={height} fill="url(#thumb-kept)" stroke="#9aa09a" strokeWidth=".6" strokeDasharray="2 2"/>
  </g>;
  const end = existing === 'before' ? x : existing ? x + 26 : x;
  return <>
    <defs><pattern id="thumb-kept" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#f1f2ed"/><line x1="0" y1="0" x2="0" y2="5" stroke="#d6d9d1" strokeWidth="2"/></pattern></defs>
    {existing === 'before' && kept}{shapes}{existing === 'after' && kept}
    <path d={`M${end} ${top}l${depth} -${depth}v${height}l-${depth} ${depth}Z`} fill="#e1e6e0" stroke="#677069" strokeWidth=".6"/>
  </>;
}

function Block({ name }: { name: string }) {
  const s = materialStyle(name);
  return <>
    <path d="M60 6l30 13-30 13-30-13Z" fill={s.fill} stroke={s.edge} strokeWidth=".7" opacity=".75"/>
    <path d="M30 19l30 13v20l-30-13Z" fill={s.fill} stroke={s.edge} strokeWidth=".7"/>
    <path d="M90 19l-30 13v20l30-13Z" fill={s.fill} stroke={s.edge} strokeWidth=".7" opacity=".9"/>
  </>;
}

/** A small house: walls, roof, floor and windows coloured by each part's U-value. */
function House({ parts }: { parts: NonNullable<CatalogueItem['parts']> }) {
  const u = (...roles: string[]) => parts.find(p => roles.includes(p.role) && !INTERNAL_PARTS.has(p.role))?.uValue;
  const wall = uValueColour(u('EXT_WALL')), roof = uValueColour(u('ROOF', 'TOP_FLOOR')), floor = uValueColour(u('GROUND_FLOOR', 'BASEMENT_FLOOR')), window = uValueColour(u('WINDOW'));
  return <>
    <path d="M24 44l36 9 36-14-36-9Z" fill={floor} stroke="#65706b" strokeWidth=".6"/>
    <path d="M24 20l36 9v24l-36-9Z" fill={wall} stroke="#65706b" strokeWidth=".6"/>
    <path d="M60 29l36-14v24l-36 14Z" fill={wall} stroke="#65706b" strokeWidth=".6" opacity=".8"/>
    <path d="M24 20l36 9 36-14-36-9Z" fill={roof} stroke="#65706b" strokeWidth=".6"/>
    <path d="M31 28l9 2.3v8l-9-2.3Z M45 31.5l9 2.3v8l-9-2.3Z M68 33l10-4v8l-10 4Z M83 27l9-3.5v8l-9 3.5Z" fill={window} stroke="#53646d" strokeWidth=".5"/>
  </>;
}

const K = 13 / 30; // the drawings' isometric slope, as in Block

/**
 * An isometric box. (x, y) is its back top corner; `a` runs down to the
 * right, `b` down to the left, `h` straight down. `face` draws on the front
 * left face, in that face's own units (u along a, v down).
 */
function Box({ x, y, a, b, h, fill, edge, face }: { x: number; y: number; a: number; b: number; h: number; fill: string; edge: string; face?: JSX.Element }) {
  const pb = [x - b, y + K * b], pab = [x - b + a, y + K * (a + b)], pa = [x + a, y + K * a];
  return <g stroke={edge} strokeWidth=".7" strokeLinejoin="round">
    <path d={`M${x} ${y}L${pa}L${pab}L${pb}Z`} fill={fill} opacity=".75"/>
    <path d={`M${pb}L${pab}l0 ${h}L${pb[0]} ${pb[1] + h}Z`} fill={fill}/>
    <path d={`M${pab}L${pa}l0 ${h}L${pab[0]} ${pab[1] + h}Z`} fill={fill} opacity=".88"/>
    {face && <g transform={`matrix(1 ${K} 0 1 ${pb[0]} ${pb[1]})`}>{face}</g>}
  </g>;
}

const BODY = '#e6e8e3', EDGE = '#677069';

/** Outdoor heat-pump unit with its fan grille. */
const HeatPump = () => <Box x={20} y={7} a={34} b={14} h={23} fill={BODY} edge={EDGE} face={<>
  <circle cx="14" cy="11.5" r="8.5" fill="#d3d8d2"/>
  <circle cx="14" cy="11.5" r="2" fill={EDGE} stroke="none"/>
  <path d="M14 3v17M5.5 11.5h17M8 5.5l12 12M20 5.5l-12 12" strokeWidth=".45"/>
  <path d="M27 5v13M30 5v13" strokeWidth=".6"/>
</>}/>;

/** Tilted solar panel on its stand. */
function SolarPanel() {
  const L = [6, 32], R = [42, 32 + 36 * K], up = [14, -20];
  const at = (s: number, t: number) => [L[0] + (R[0] - L[0]) * s + up[0] * t, L[1] + (R[1] - L[1]) * s + up[1] * t];
  const line = (p: number[], q: number[]) => `M${p}L${q}`;
  return <g strokeLinejoin="round">
    <path d={`M${at(1, 1)}l0 15M${at(0.08, 0)}l0 6M${at(0.92, 0)}l0 6`} stroke={EDGE} strokeWidth="1"/>
    <path d={`M${at(0, 0)}L${at(1, 0)}l0 2.5L${at(0, 0)[0]} ${at(0, 0)[1] + 2.5}Z`} fill="#8b97a3" stroke="#3c4d5e" strokeWidth=".6"/>
    <path d={`M${at(0, 0)}L${at(1, 0)}L${at(1, 1)}L${at(0, 1)}Z`} fill="#2f4b6e" stroke="#22344a" strokeWidth=".7"/>
    <path d={[0.25, 0.5, 0.75].map(s => line(at(s, 0), at(s, 1))).join('') + [1 / 3, 2 / 3].map(t => line(at(0, t), at(1, t))).join('')} stroke="#7d9cc0" strokeWidth=".5"/>
  </g>;
}

/** A piece of wall; the window and sealing drawings put their detail on its face. */
const Wall = ({ face }: { face: JSX.Element }) => <Box x={13} y={4} a={40} b={6} h={30} fill="#eadfcb" edge="#8f8068" face={face}/>;

const WindowPart = () => <Wall face={<>
  <rect x="9" y="6" width="22" height="18" fill="#f6f4ee" stroke="#6d6a60" strokeWidth=".7"/>
  <rect x="11" y="8" width="8" height="14" fill="#bcd6e6" stroke="#53646d" strokeWidth=".5"/>
  <rect x="21" y="8" width="8" height="14" fill="#bcd6e6" stroke="#53646d" strokeWidth=".5"/>
  <path d="M12.5 10l3-1.5M22.5 10l3-1.5" stroke="#fff" strokeWidth=".8"/>
</>}/>;

const Sealing = () => <Wall face={<>
  <rect x="11" y="7" width="18" height="15" fill="#d9cdb5" stroke="#8f8068" strokeWidth=".5"/>
  <rect x="11" y="7" width="18" height="15" fill="none" stroke="#e07b39" strokeWidth="1.6" strokeDasharray="3 1.4"/>
  <path d="M0 29.2h40M0 .8h40" stroke="#e07b39" strokeWidth="1.6" strokeDasharray="3 1.4"/>
</>}/>;

/** Air-handling unit with a duct rising from it. */
const Ventilation = () => <g>
  <Box x={24} y={22} a={28} b={16} h={16} fill="#dfe3e6" edge={EDGE} face={<>
    <circle cx="8" cy="8" r="5" fill="#c7ced3"/><circle cx="20" cy="8" r="5" fill="#c7ced3"/>
    <path d="M8 3.5v9M3.5 8h9M20 3.5v9M15.5 8h9" strokeWidth=".45"/>
  </>}/>
  <g stroke={EDGE} strokeWidth=".7">
    <path d="M30 5v24a5 2.2 0 0 0 10 0V5" fill="#d0d6da"/>
    <ellipse cx="35" cy="5" rx="5" ry="2.2" fill="#eef0f1"/>
  </g>
</g>;

/** Hot-water tank with a water drop. */
const HotWater = () => <g stroke={EDGE} strokeWidth=".7">
  <path d="M15 10v33a15 6.5 0 0 0 30 0V10" fill="#ece9e2"/>
  <path d="M30 16.5v32" stroke="#fff" strokeWidth="2" opacity=".6"/>
  <ellipse cx="30" cy="10" rx="15" ry="6.5" fill="#f6f4ef"/>
  <path d="M24 9V3" strokeWidth="2.2" strokeLinecap="round" stroke="#c4553f"/>
  <path d="M36 9V3" strokeWidth="2.2" strokeLinecap="round" stroke="#3d7fb3"/>
  <path d="M30 23c-4 5.5-5.5 8-5.5 10.5a5.5 5.5 0 0 0 11 0c0-2.5-1.5-5-5.5-10.5Z" fill="#8fb7d6" stroke="#4f7fa3"/>
</g>;

const WOOL = materialStyle('Mineral wool insulation'), CONCRETE = materialStyle('Concrete'), BRICK = materialStyle('Brick');

/** Insulation board outside a brick wall. */
const WallInsulation = () => <g>
  <Box x={15} y={4} a={38} b={6} h={28} fill={BRICK.fill} edge={BRICK.edge}/>
  <Box x={9} y={4 + 6 * K} a={38} b={6} h={28} fill={WOOL.fill} edge={WOOL.edge}/>
</g>;

/** A thick layer of insulation on the attic floor. */
const RoofInsulation = () => <g>
  <Box x={32} y={26} a={26} b={24} h={5} fill={CONCRETE.fill} edge={CONCRETE.edge}/>
  <Box x={32} y={15} a={26} b={24} h={11} fill={WOOL.fill} edge={WOOL.edge}/>
</g>;

/** Insulation under the floor above the basement. */
const BasementInsulation = () => <g>
  <Box x={32} y={23} a={26} b={24} h={9} fill={WOOL.fill} edge={WOOL.edge}/>
  <Box x={32} y={16} a={26} b={24} h={7} fill={CONCRETE.fill} edge={CONCRETE.edge}/>
</g>;

/** A plain board, for a measure with no drawing of its own. */
const Board = () => <Box x={18} y={9} a={34} b={10} h={24} fill={WOOL.fill} edge={WOOL.edge}/>;

const OBJECTS: Record<string, () => JSX.Element> = {
  insulate_wall: WallInsulation, insulate_roof: RoofInsulation, insulate_basement: BasementInsulation,
  replace_window: WindowPart, upgrade_window: WindowPart, upgrade_ventilation: Ventilation,
  install_heat_pump: HeatPump, install_pv: SolarPanel, reduce_dhw: HotWater, seal_envelope: Sealing,
};

/** One drawing per measure, side by side and scaled down to fit (a package shows its steps). */
function Measures({ types }: { types: string[] }) {
  const shown = types.filter((t, i) => types.indexOf(t) === i).slice(0, 4);
  if (!shown.length) return null;
  const cell = 60, scale = shown.length === 1 ? 1.1 : Math.min(1, W / (shown.length * cell)), start = (W - shown.length * cell * scale) / 2;
  return <>{shown.map((type, i) => {
    const Draw = OBJECTS[type] ?? Board;
    return <g key={type} transform={`translate(${start + i * cell * scale} ${(H - H * scale) / 2}) scale(${scale})`}><Draw/></g>;
  })}</>;
}

/** The drawing for one record, or null when there is nothing to draw. */
export function CatalogueThumb({ item }: { item: CatalogueItem }) {
  let body: JSX.Element | null = null;
  if (item.kind === 'material') body = <Block name={item.name}/>;
  else if (item.kind === 'construction' && item.layers?.length) body = <Strip layers={item.layers}/>;
  else if (item.kind === 'building-type' && item.parts?.length) body = <House parts={item.parts}/>;
  else if (item.kind === 'renovation') {
    const added = item.changes?.find(c => c.action === 'add' && c.layers?.length);
    body = added ? <Strip layers={added.layers!} existing={added.side === 'interior' ? 'before' : 'after'}/> : <Measures types={[item.measureType ?? '']}/>;
  } else if (item.kind === 'package' && item.steps?.length) body = <Measures types={item.steps.map(s => s.measureType ?? '')}/>;
  if (!body) return null;
  return <svg className="catalogue-thumb" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">{body}</svg>;
}
