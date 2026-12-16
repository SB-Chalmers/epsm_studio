// SPDX-License-Identifier: MIT
/**
 * A building type as a schematic section: each building part EPSM Data gives
 * it, coloured by its U-value, so students can see at a glance where the heat
 * leaves. Hover or focus a part to pick it out (the matching card lights up
 * too); click it to open its construction.
 */
import type { CatalogueBuildingPart } from '../domain/types';

/** Parts inside the heated building: their U-value says nothing about heat lost to the outside, so they are drawn neutral. */
export const INTERNAL_PARTS = new Set(['INTERMEDIATE_FLOOR', 'INT_WALL_NONLOADBEARING', 'INT_WALL_LOADBEARING']);
export const INTERNAL_COLOUR = '#c9ccc4';

/** A U-value as a colour, from green (low heat loss) through yellow to red, on a log scale from 0.1 to 3 W/(m²·K). */
export function uValueColour(u: number | undefined): string {
  if (u === undefined || !Number.isFinite(u)) return '#d9dbd4';
  const t = Math.min(1, Math.max(0, Math.log(u / 0.1) / Math.log(30)));
  const stops: [number, [number, number, number]][] = [[0, [46, 125, 103]], [0.45, [233, 196, 106]], [1, [192, 74, 52]]];
  const i = t <= stops[1][0] ? 0 : 1;
  const [t0, c0] = stops[i], [t1, c1] = stops[i + 1];
  const f = (t - t0) / (t1 - t0);
  const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * f));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

interface Props {
  parts: CatalogueBuildingPart[];
  roofTopology?: string;
  active: string | null;
  onActive: (role: string | null) => void;
  onOpen: (part: CatalogueBuildingPart) => void;
}

export function BuildingDiagram({ parts, active, onActive, onOpen }: Props) {
  const byRole = new Map(parts.map(part => [part.role, part]));
  const has = (role: string) => byRole.has(role);
  const basement = has('BASEMENT_WALL') || has('BASEMENT_FLOOR');
  const pitched = has('TOP_FLOOR');
  const W = 300, ground = basement ? 138 : 150, eaves = 62, left = 46, right = 254, t = 7;
  const storeys = 3, storeyH = (ground - eaves) / storeys;

  const shapes: { role: string; d: JSX.Element[] }[] = [];
  const add = (role: string, ...d: JSX.Element[]) => { if (has(role)) shapes.push({ role, d }); };
  add('EXT_WALL', <rect key="l" x={left} y={eaves} width={t} height={ground - eaves}/>, <rect key="r" x={right - t} y={eaves} width={t} height={ground - eaves}/>);
  add('WINDOW', ...Array.from({ length: storeys }, (_, s) => [
    <rect key={`l${s}`} x={left - 1} y={eaves + s * storeyH + storeyH * 0.3} width={t + 2} height={storeyH * 0.42}/>,
    <rect key={`r${s}`} x={right - t - 1} y={eaves + s * storeyH + storeyH * 0.3} width={t + 2} height={storeyH * 0.42}/>,
  ]).flat());
  add('INTERMEDIATE_FLOOR', ...Array.from({ length: storeys - 1 }, (_, s) => <rect key={s} x={left + t} y={eaves + (s + 1) * storeyH - 2.5} width={right - left - 2 * t} height={5}/>));
  add('INT_WALL_NONLOADBEARING', <rect key="i" x={(left + right) / 2 - 2} y={eaves + 5} width={4} height={ground - eaves - 5}/>);
  add('GROUND_FLOOR', <rect key="g" x={left} y={ground} width={right - left} height={t}/>);
  add('BASEMENT_WALL', <rect key="l" x={left} y={ground + t} width={t} height={34}/>, <rect key="r" x={right - t} y={ground + t} width={t} height={34}/>);
  add('BASEMENT_FLOOR', <rect key="b" x={left} y={ground + t + 34} width={right - left} height={t}/>);
  const attic = pitched && !has('ROOF')
    ? <path className="diagram-context" d={`M${left - 14} ${eaves - t} L${W / 2} ${eaves - 52} L${right + 14} ${eaves - t}`} fill="none"/>
    : null;
  if (pitched) {
    add('TOP_FLOOR', <rect key="t" x={left} y={eaves - t} width={right - left} height={t}/>);
    add('ROOF', <path key="p" d={`M${left - 14} ${eaves - t} L${W / 2} ${eaves - 52} L${right + 14} ${eaves - t} L${right + 6} ${eaves - t} L${W / 2} ${eaves - 44} L${left - 6} ${eaves - t} Z`}/>);
  } else {
    add('ROOF', <rect key="f" x={left - 6} y={eaves - t} width={right - left + 12} height={t}/>);
  }
  const bottom = basement ? ground + t + 34 + t : ground + t;
  const label = (part: CatalogueBuildingPart) => `${part.label}${part.uValue === undefined ? '' : `, U-value ${part.uValue.toFixed(2)} W/(m²·K)`}. Open its construction`;

  return <figure className="building-diagram">
    <svg viewBox={`0 0 ${W} ${bottom + 26}`} role="group" aria-label="The building's parts, coloured by U-value">
      <defs><pattern id="soil" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#efe8d6"/><circle cx="2" cy="2" r=".8" fill="#b7a77d"/><circle cx="6" cy="6" r=".8" fill="#b7a77d"/></pattern></defs>
      <rect x={0} y={ground} width={W} height={bottom + 26 - ground} fill="url(#soil)"/>
      <line x1={0} x2={W} y1={ground} y2={ground} stroke="#8a7b55" strokeWidth={1}/>
      <rect x={left + t} y={eaves} width={right - left - 2 * t} height={ground - eaves} fill="#fbfbf8"/>
      {attic}
      {shapes.map(({ role, d }) => {
        const part = byRole.get(role)!;
        return <g key={role} className={`diagram-part${active === role ? ' is-active' : ''}${active && active !== role ? ' is-dimmed' : ''}`}
          fill={INTERNAL_PARTS.has(role) ? INTERNAL_COLOUR : uValueColour(part.uValue)} tabIndex={0} role="button" aria-label={label(part)}
          onMouseEnter={() => onActive(role)} onMouseLeave={() => onActive(null)} onFocus={() => onActive(role)} onBlur={() => onActive(null)}
          onClick={() => onOpen(part)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onOpen(part); } }}>
          {d}
        </g>;
      })}
      <text className="diagram-side" x={4} y={ground - 4}>OUTSIDE</text>
      <text className="diagram-side" x={4} y={ground + 12}>GROUND</text>
    </svg>
    <figcaption className="u-scale"><span>U-value, W/(m²·K)</span><span className="u-scale-bar" aria-hidden="true"/><span className="u-scale-ends"><span>0.1 · less heat lost</span><span>3 · more</span></span><span><i className="u-chip" style={{ background: INTERNAL_COLOUR }}/>Inside the building: no heat lost to the outside{pitched && !has('ROOF') ? '. Dashed: the unheated attic' : ''}</span></figcaption>
  </figure>;
}
