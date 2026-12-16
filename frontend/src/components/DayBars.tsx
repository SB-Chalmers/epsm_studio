// SPDX-License-Identifier: MIT
/**
 * One day of a schedule as 24 hourly bars a student can draw.
 *
 * Drag across the bars to paint them at the pointer's height, or tab to an
 * hour and use the arrow keys: up and down change it by one step, Page Up and
 * Page Down by five, Home and End to the lowest and highest value, left and
 * right move to the neighbouring hour. A dashed line keeps the copied day in
 * view.
 */
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { snap, type ScheduleScale } from '../data/programmes';

const W = 720, H = 240, L = 46, R = 8, T = 12, B = 30;
const BAR = (W - L - R) / 24;
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

export interface DayBarsProps {
  values: number[];
  original?: number[];
  scale: ScheduleScale;
  colour: string;
  /** What the bars are, for screen readers: "People present on a weekday". */
  label: string;
  onChange: (from: number, to: number, value: number) => void;
}

export function DayBars({ values, original, scale, colour, label, onChange }: DayBarsProps) {
  const svg = useRef<SVGSVGElement>(null);
  const bars = useRef<(SVGRectElement | null)[]>([]);
  const drag = useRef<number | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const span = scale.max - scale.min;
  const y = (v: number) => T + (1 - (v - scale.min) / span) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => scale.min + f * span);

  function point(event: PointerEvent<SVGSVGElement>): { hour: number; value: number } {
    const box = svg.current!.getBoundingClientRect();
    const sx = ((event.clientX - box.left) / box.width) * W;
    const sy = ((event.clientY - box.top) / box.height) * H;
    const hour = Math.min(23, Math.max(0, Math.floor((sx - L) / BAR)));
    const value = snap(scale.min + (1 - (sy - T) / (H - T - B)) * span, scale);
    return { hour, value };
  }
  function down(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { hour, value } = point(event);
    drag.current = hour;
    setAt(hour);
    onChange(hour, hour, value);
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const { hour, value } = point(event);
    setAt(hour);
    if (drag.current === null) return;
    // Paint every hour passed since the last move, so a quick drag leaves no gaps.
    onChange(drag.current, hour, value);
    drag.current = hour;
  }
  function up() { drag.current = null; }
  function key(event: KeyboardEvent<SVGRectElement>, hour: number) {
    const big = scale.step * 5;
    const next: Record<string, number> = {
      ArrowUp: values[hour] + scale.step, ArrowDown: values[hour] - scale.step,
      PageUp: values[hour] + big, PageDown: values[hour] - big, Home: scale.min, End: scale.max,
    };
    if (event.key in next) {
      event.preventDefault();
      onChange(hour, hour, snap(next[event.key], scale));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const to = Math.min(23, Math.max(0, hour + (event.key === 'ArrowLeft' ? -1 : 1)));
      bars.current[to]?.focus();
      setAt(to);
    }
  }
  const shown = at ?? null;
  const originalPath = original?.map((v, h) => `${h === 0 ? 'M' : 'L'}${L + h * BAR} ${y(v)} H${L + (h + 1) * BAR}`).join(' ');

  return <figure className="day-bars">
    <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${label}: 24 hours you can change`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (drag.current === null) setAt(null); }}>
      {ticks.map(v => <g key={v} aria-hidden="true">
        <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="day-bars-grid"/>
        <text x={L - 6} y={y(v) + 3} textAnchor="end" className="day-bars-axis">{scale.format(v)}</text>
      </g>)}
      {values.map((v, h) => {
        const top = y(v), base = y(scale.min);
        return <rect key={h} ref={el => { bars.current[h] = el; }} x={L + h * BAR + 1} width={BAR - 2} y={Math.min(top, base - 2)} height={Math.max(2, base - top)} rx={3}
          fill={colour} fillOpacity={shown === h ? 1 : 0.82} className="day-bars-bar"
          tabIndex={0} role="slider" aria-label={`${hourLabel(h)} to ${hourLabel(h + 1)}`} aria-valuemin={scale.min} aria-valuemax={scale.max} aria-valuenow={v} aria-valuetext={scale.format(v)}
          onKeyDown={event => key(event, h)} onFocus={() => setAt(h)}/>;
      })}
      {originalPath && <path d={originalPath} className="day-bars-original" aria-hidden="true"/>}
      {[0, 6, 12, 18, 24].map(h => <text key={h} x={L + h * BAR} y={H - 10} textAnchor={h === 24 ? 'end' : h === 0 ? 'start' : 'middle'} className="day-bars-axis" aria-hidden="true">{hourLabel(h)}</text>)}
    </svg>
    <figcaption className="day-bars-reading" aria-live="polite">
      {shown === null ? 'Drag across the bars, or tab to an hour and use the arrow keys. The dashed line is the copied day.'
        : `${hourLabel(shown)}–${hourLabel(shown + 1)}: ${scale.format(values[shown])}${original ? ` (copied: ${scale.format(original[shown])})` : ''}`}
    </figcaption>
  </figure>;
}
