// SPDX-License-Identifier: MIT
/**
 * Small preview drawings for Material Database records: a material as a
 * block, a construction as its layers to scale, a building type coloured by
 * its parts' U-values, a renovation measure by what it adds, and a package by
 * its steps. They follow the catalogue cards of Studio's earlier Material
 * Database (Sanjay's branch feature/catalogue-thumbnails-reference) and use
 * the same colours as the section and building drawings.
 */
import { AppWindow, BrickWall, Droplets, Fan, Flame, House as HouseIcon, Layers3, Sun, Wind } from 'lucide-react';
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

const ICONS: Record<string, typeof Sun> = { insulate_wall: BrickWall, insulate_roof: HouseIcon, insulate_basement: Layers3, replace_window: AppWindow, upgrade_window: AppWindow, upgrade_ventilation: Fan, install_heat_pump: Flame, install_pv: Sun, reduce_dhw: Droplets, seal_envelope: Wind };

function Icons({ types }: { types: string[] }) {
  const shown = types.slice(0, 5), size = 18, gap = 6, start = (W - shown.length * size - (shown.length - 1) * gap) / 2;
  return <>{shown.map((type, i) => {
    const Icon = ICONS[type];
    const x = start + i * (size + gap);
    return Icon ? <Icon key={i} x={x} y={(H - size) / 2} width={size} height={size} strokeWidth={1.4} color="#4c5a52"/> : <rect key={i} x={x + 2} y={(H - size) / 2 + 2} width={size - 4} height={size - 4} rx="2" fill="#fff4d4" stroke="#b59a52" strokeWidth=".8"/>;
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
    body = added ? <Strip layers={added.layers!} existing={added.side === 'interior' ? 'before' : 'after'}/> : <Icons types={[item.measureType ?? '']}/>;
  } else if (item.kind === 'package' && item.steps?.length) body = <Icons types={item.steps.map(s => s.measureType ?? '')}/>;
  if (!body) return null;
  return <svg className="catalogue-thumb" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">{body}</svg>;
}
