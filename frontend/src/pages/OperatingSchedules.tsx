// SPDX-License-Identifier: MIT
/**
 * The Material Database's Operating schedules view: how people, equipment,
 * lighting, hot water and ventilation run through a day, a week and a year in
 * each EPSM Data operating profile, and the values they scale.
 *
 * The hours are EPSM Core's own (`ScheduleSpec.hourly`), written by
 * `scripts/export_operating_schedules.py` from the pinned packages, so the
 * charts show what the engines run.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Building2, GraduationCap, House, Pencil } from 'lucide-react';
import schedulesFile from '../data/epsm-operating-schedules.json';
import { formatNumber } from '../components/UI';

export interface ScheduleSeries { id: string; label: string; kind: 'fraction' | 'setpoint'; week: number[]; monthly: number[] }
export interface Programme { id: string; label: string; profile_id: string; calendar: string; active_days: number | null; values: { id: string; label: string; value: number; unit: string }[]; schedules: ScheduleSeries[] }
interface SchedulesFile { epsm_core_version: string; epsm_data_version: string; year: number; week_start: string; programmes: Programme[] }

export const schedules = schedulesFile as unknown as SchedulesFile;

/** Each schedule keeps its colour on every programme (categorical slots in fixed order). */
export const SERIES_COLOURS: Record<string, string> = {
  occupancy_fraction: '#257de0',
  equipment_fraction: '#f47230',
  dhw_fraction: '#00b894',
  lighting_fraction: '#f2a600',
  mechanical_vent_fraction: '#6a4ce2',
};
/** Homes follow Sveby: household lighting is part of household electricity, the equipment gain. */
const HOMES = new Set(['multi_family', 'single_family']);
export const LIGHTING_IN_EQUIPMENT = 'Included in household electricity (Equipment), per Sveby.';
const ICONS: Record<string, typeof House> = { multi_family: Building2, single_family: House, office: Briefcase, school: GraduationCap };
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pct = (v: number) => `${Math.round(v * 100)} %`;
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** The schedules worth drawing: a lighting schedule only scales something when lighting has its own gain. */
export function drawnSeries(programme: Programme): ScheduleSeries[] {
  const lightingGain = programme.values.find(v => v.id === 'lighting_gain_w_m2')?.value ?? 0;
  return programme.schedules.filter(s => s.kind === 'fraction' && (s.id !== 'lighting_fraction' || lightingGain > 0));
}

/** One day of a series from the drawn week: 0 is Monday, 6 is Sunday. */
export function dayOf(series: ScheduleSeries, day: number): number[] {
  return series.week.slice(day * 24, day * 24 + 24);
}

/** A setpoint in words: one value all week, or its range. */
export function describeSetpoint(series: ScheduleSeries): string {
  const lo = Math.min(...series.week), hi = Math.max(...series.week);
  return lo === hi ? `${formatNumber(lo, 1)} °C all the time` : `${formatNumber(lo, 1)} to ${formatNumber(hi, 1)} °C`;
}

function DayChart({ series, day }: { series: ScheduleSeries[]; day: number }) {
  const [at, setAt] = useState<number | null>(null);
  const W = 560, H = 220, L = 36, R = 12, T = 12, B = 28;
  const x = (h: number) => L + (h / 24) * (W - L - R);
  const y = (v: number) => T + (1 - v) * (H - T - B);
  const step = (values: number[]) => values.map((v, h) => `${h === 0 ? 'M' : 'L'}${x(h)} ${y(v)} H${x(h + 1)}`).join(' ');
  return <div className="schedule-day">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${DAYS[day]}: the share of each schedule hour by hour. The table under the charts has the values.`}
      onMouseMove={event => { const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect(); const h = Math.floor(((event.clientX - box.left) / box.width * W - L) / (W - L - R) * 24); setAt(h >= 0 && h < 24 ? h : null); }}
      onMouseLeave={() => setAt(null)}>
      {[0, 0.25, 0.5, 0.75, 1].map(v => <g key={v}><line className="chart-grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)}/><text className="chart-axis" x={L - 6} y={y(v) + 3} textAnchor="end">{pct(v)}</text></g>)}
      {[0, 6, 12, 18, 24].map(h => <text key={h} className="chart-axis" x={x(h)} y={H - 10} textAnchor={h === 24 ? 'end' : h === 0 ? 'start' : 'middle'}>{hour(h)}</text>)}
      {at !== null && <rect className="chart-hover-band" x={x(at)} y={T} width={x(1) - x(0)} height={H - T - B}/>}
      {series.map(s => <path key={s.id} d={step(dayOf(s, day))} fill="none" stroke={SERIES_COLOURS[s.id] ?? '#666'} strokeWidth={2} strokeLinejoin="round"/>)}
    </svg>
    <div className="chart-tooltip" aria-live="polite">{at === null ? <span className="muted">Point at an hour to read every schedule.</span> : <><strong>{DAYS[day]} {hour(at)}–{hour(at + 1)}</strong>{series.map(s => <span key={s.id}><i style={{ background: SERIES_COLOURS[s.id] }}/>{s.label} {pct(dayOf(s, day)[at])}</span>)}</>}</div>
  </div>;
}

function WeekStrips({ series }: { series: ScheduleSeries[] }) {
  const [at, setAt] = useState<{ s: string; h: number } | null>(null);
  const shown = at ? series.find(s => s.id === at.s) : undefined;
  return <div className="schedule-week">
    <div className="week-days" aria-hidden="true"><span/>{DAYS.map(d => <span key={d}>{d.slice(0, 3)}</span>)}</div>
    {series.map(s => <div className="week-strip" key={s.id}>
      <span className="week-label">{s.label}</span>
      <div className="week-cells" role="img" aria-label={`${s.label} through the week, from Monday 00:00 to Sunday 24:00.`}>
        {s.week.map((v, h) => <span key={h} style={{ background: SERIES_COLOURS[s.id], opacity: 0.08 + 0.92 * v }} onMouseEnter={() => setAt({ s: s.id, h })} onMouseLeave={() => setAt(null)}/>)}
      </div>
    </div>)}
    <p className="chart-tooltip" aria-live="polite">{at && shown ? <><strong>{DAYS[Math.floor(at.h / 24)]} {hour(at.h % 24)}</strong><span><i style={{ background: SERIES_COLOURS[shown.id] }}/>{shown.label} {pct(shown.week[at.h])}</span></> : <span className="muted">Darker is more. Point at an hour to read it.</span>}</p>
  </div>;
}

function MonthBars({ series }: { series: ScheduleSeries[] }) {
  const varying = series.filter(s => Math.max(...s.monthly) - Math.min(...s.monthly) > 0.005);
  if (!varying.length) return <p className="pc-help">Every schedule runs the same in every month.</p>;
  return <div className="schedule-months">{varying.map(s => {
    const max = Math.max(...s.monthly, 0.0001);
    return <figure key={s.id}><figcaption>{s.label}, average share by month</figcaption>
      <svg viewBox="0 0 240 92" role="img" aria-label={`${s.label} by month: ${s.monthly.map((v, m) => `${MONTH_NAMES[m]} ${pct(v)}`).join(', ')}.`}>
        {s.monthly.map((v, m) => { const h = (v / max) * 64; return <g key={m}><rect x={m * 20 + 3} y={72 - h} width={14} height={h} rx={2} fill={SERIES_COLOURS[s.id]}><title>{MONTH_NAMES[m]}: {pct(v)}</title></rect><text className="chart-axis" x={m * 20 + 10} y={86} textAnchor="middle">{MONTHS[m]}</text></g>; })}
      </svg></figure>;
  })}</div>;
}

export function OperatingSchedules() {
  const [id, setId] = useState(schedules.programmes[0]?.id ?? '');
  const [day, setDay] = useState(0);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const programme = schedules.programmes.find(p => p.id === id) ?? schedules.programmes[0];
  if (!programme) return null;
  const all = drawnSeries(programme);
  const series = all.filter(s => !hidden.has(s.id));
  const setpoints = programme.schedules.filter(s => s.kind === 'setpoint');
  const lightingInEquipment = !all.some(s => s.id === 'lighting_fraction') && programme.schedules.some(s => s.id === 'lighting_fraction');
  const toggle = (sid: string) => setHidden(prev => { const next = new Set(prev); if (next.has(sid)) next.delete(sid); else next.add(sid); return next; });
  return <section className="operating-schedules" aria-label="Operating schedules">
    <p className="pc-help">How a building is used through the day, the week and the year: the share of people, equipment, lighting, hot water and ventilation each hour, from EPSM Data's operating profiles as EPSM Core runs them (EPSM Core {schedules.epsm_core_version}, EPSM Data {schedules.epsm_data_version}).</p>
    <div className="programme-picker" role="radiogroup" aria-label="Building use">
      {schedules.programmes.map(p => { const Icon = ICONS[p.id] ?? Building2; return <button key={p.id} type="button" role="radio" aria-checked={p.id === programme.id} className={`programme-option${p.id === programme.id ? ' is-selected' : ''}`} onClick={() => { setId(p.id); setHidden(new Set()); }}><Icon size={20} strokeWidth={1.5}/><span>{p.label}</span></button>; })}
    </div>
    <div><Link className="pc-button" to={`/materials/programme?use=${encodeURIComponent(programme.id)}`}><Pencil size={14}/>Copy and edit this programme</Link></div>
    <dl className="schedule-values">
      {programme.values.filter(v => v.id !== 'lighting_gain_w_m2' || v.value > 0 || HOMES.has(programme.id)).map(v => <div key={v.id}><dt>{v.label}</dt><dd>{formatNumber(v.value, v.value < 0.1 ? 3 : v.value < 10 ? 2 : 1)}<small> {v.unit}</small></dd>{v.id === 'lighting_gain_w_m2' && v.value === 0 && HOMES.has(programme.id) && <p className="value-note">{LIGHTING_IN_EQUIPMENT}</p>}</div>)}
      {setpoints.map(s => <div key={s.id}><dt>{s.label}</dt><dd>{describeSetpoint(s)}</dd></div>)}
    </dl>
    {lightingInEquipment && !HOMES.has(programme.id) && <p className="pc-help">This profile counts lighting in the equipment gain, so lighting has no schedule of its own.</p>}

    <div className="schedule-controls">
      <div className="chart-legend" role="group" aria-label="Schedules shown">{all.map(s => <button key={s.id} type="button" aria-pressed={!hidden.has(s.id)} className="legend-toggle" onClick={() => toggle(s.id)}><i style={{ background: SERIES_COLOURS[s.id] }}/>{s.label}</button>)}</div>
      <div className="pc-tabs day-tabs" role="tablist" aria-label="Day">{[['Weekday', 0], ['Saturday', 5], ['Sunday', 6]].map(([name, d]) => <button key={name} role="tab" aria-selected={day === d} className="pc-tab" onClick={() => setDay(d as number)}>{name}</button>)}</div>
    </div>
    <h3>A day</h3>
    <DayChart series={series} day={day}/>
    <h3>The week</h3>
    <WeekStrips series={series}/>
    <h3>The year</h3>
    {programme.active_days ? <p className="pc-help">An office or school runs on the project's own calendar of normal-use days, so its year depends on the study, not on the profile.</p> : <MonthBars series={series}/>}
    <p className="pc-help">{programme.active_days ? `Drawn for a normal week in March (from ${schedules.week_start}) in a calendar of ${programme.active_days} normal-use days: 2023's weekdays without five summer weeks and late December. A study uses the project's own calendar.` : `Drawn for the week from ${schedules.week_start}; this profile runs the same every week.`} Profile {programme.profile_id}.</p>

    <details className="schedule-table"><summary>The hours as a table</summary>
      <div className="pc-table-wrap"><table className="pc-table"><caption>{programme.label}, {DAYS[day]}, share of each schedule</caption><thead><tr><th>Hour</th>{all.map(s => <th key={s.id}>{s.label}</th>)}</tr></thead>
        <tbody>{Array.from({ length: 24 }, (_, h) => <tr key={h}><th scope="row">{hour(h)}</th>{all.map(s => <td key={s.id}>{pct(dayOf(s, day)[h])}</td>)}</tr>)}</tbody></table></div>
    </details>
  </section>;
}
