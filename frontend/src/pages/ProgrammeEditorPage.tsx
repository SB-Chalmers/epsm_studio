// SPDX-License-Identifier: MIT
/**
 * "Copy and edit" a building use's operating programme.
 *
 * The student starts from one use's programme as EPSM Core runs it, changes
 * its values and draws its hours for a weekday, a Saturday and a Sunday. Each
 * change is checked on the Studio server, where EPSM Core builds the operation
 * and adds up its year. Saving keeps it as one of the student's programmes,
 * which a Compare study offers as a version.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Copy, RotateCcw, Save } from 'lucide-react';
import { Loading, Notice, NumberField, PageHeading } from '../components/UI';
import { DayBars } from '../components/DayBars';
import { PROGRAMME_AUTHORING_UNAVAILABLE, PROGRAMME_DAYS, paintHours, programmeClient, scaleOf, type CheckedProgramme, type ProgrammeDay, type ProgrammeEdits, type ProgrammeStart, type ProgrammeTotals } from '../data/programmes';
import { SERIES_COLOURS, schedules as drawnSchedules } from './OperatingSchedules';
import '../study/study.css';

export const SCHEDULE_LABELS: Record<string, string> = {
  occupancy_fraction: 'People present',
  equipment_fraction: 'Equipment',
  lighting_fraction: 'Lighting',
  dhw_fraction: 'Hot water',
  heating_setpoint: 'Heating setpoint',
  cooling_setpoint: 'Cooling setpoint',
};
const SETPOINT_COLOURS: Record<string, string> = { heating_setpoint: '#d1495b', cooling_setpoint: '#2a9d8f' };
export const PROGRAMME_VALUES: { id: string; label: string; unit: string; min: number; max: number; step: number }[] = [
  { id: 'occupant_density_per_m2', label: 'People', unit: 'per m²', min: 0, max: 1, step: 0.005 },
  { id: 'occupant_activity_w', label: 'Heat per person', unit: 'W', min: 0, max: 300, step: 5 },
  { id: 'equipment_gain_w_m2', label: 'Equipment', unit: 'W/m²', min: 0, max: 50, step: 0.5 },
  { id: 'lighting_gain_w_m2', label: 'Lighting', unit: 'W/m²', min: 0, max: 30, step: 0.5 },
  { id: 'dhw_kwh_m2_year', label: 'Hot water', unit: 'kWh/m² a year', min: 0, max: 100, step: 1 },
];
const DAY_NAMES: Record<ProgrammeDay, string> = { weekday: 'Weekday', saturday: 'Saturday', sunday: 'Sunday' };
const TOTALS: { id: keyof ProgrammeTotals; label: string; unit: string }[] = [
  { id: 'occupied_hours', label: 'Hours with everyone present', unit: 'h' },
  { id: 'people_kwh_m2', label: 'Heat from people', unit: 'kWh/m²' },
  { id: 'equipment_kwh_m2', label: 'Heat from equipment', unit: 'kWh/m²' },
  { id: 'lighting_kwh_m2', label: 'Heat from lighting', unit: 'kWh/m²' },
  { id: 'dhw_kwh_m2', label: 'Hot water', unit: 'kWh/m²' },
  { id: 'mean_heating_setpoint', label: 'Mean heating setpoint', unit: '°C' },
];

export const useLabel = (use: string) => drawnSchedules.programmes.find(p => p.id === use)?.label ?? use;
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });

export function ProgrammeEditorPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const use = params.get('use') ?? 'multi_family';
  const [start, setStart] = useState<ProgrammeStart | null>(null);
  const [edits, setEdits] = useState<ProgrammeEdits | null>(null);
  const [checked, setChecked] = useState<CheckedProgramme | null>(null);
  const [schedule, setSchedule] = useState('occupancy_fraction');
  const [day, setDay] = useState<ProgrammeDay>('weekday');
  const [problem, setProblem] = useState('');
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const label = useLabel(use);

  useEffect(() => {
    if (!programmeClient) return;
    let live = true;
    void programmeClient.start(use).then(
      found => { if (live) { setStart(found); setEdits({ use, values: found.values, schedules: found.schedules }); setChecked({ totals: found.totals, baseTotals: found.totals }); } },
      error => { if (live) setProblem(error instanceof Error ? error.message : String(error)); },
    );
    return () => { live = false; };
  }, [use]);

  // Dragging changes many hours a second: check the programme once the student pauses.
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!edits || !programmeClient || edits.values === start?.values && edits.schedules === start?.schedules) return;
    let live = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void programmeClient!.check(edits).then(
        result => { if (live) { setChecked(result); setProblem(''); } },
        error => { if (live) setProblem(error instanceof Error ? error.message : String(error)); },
      );
    }, 250);
    return () => { live = false; window.clearTimeout(timer.current); };
  }, [edits, start]);

  const drawn = useMemo(() => Object.keys(start?.schedules ?? {}), [start]);
  if (!programmeClient) return <><Back/><PageHeading title="Copy and edit a programme"/><Notice>{PROGRAMME_AUTHORING_UNAVAILABLE}</Notice></>;
  if (!start || !edits) return problem ? <><Back/><Notice tone="danger">{problem}</Notice></> : <Loading label="Opening the programme…"/>;

  const week = edits.schedules[schedule];
  const scale = scaleOf(schedule);
  const colour = SERIES_COLOURS[schedule] ?? SETPOINT_COLOURS[schedule] ?? '#59636e';
  const calendared = drawnSchedules.programmes.find(p => p.id === use)?.active_days;
  function paint(from: number, to: number, value: number) {
    setEdits(current => current && { ...current, schedules: { ...current.schedules, [schedule]: paintHours(current.schedules[schedule], day, from, to, value) } });
  }
  function copyDay(to: ProgrammeDay) {
    setEdits(current => current && { ...current, schedules: { ...current.schedules, [schedule]: { ...current.schedules[schedule], [to]: [...current.schedules[schedule][day]] } } });
  }
  function resetDay() {
    setEdits(current => current && { ...current, schedules: { ...current.schedules, [schedule]: { ...current.schedules[schedule], [day]: [...start!.schedules[schedule][day]] } } });
  }
  function setValue(id: string, value: number) {
    setEdits(current => current && { ...current, values: { ...current.values, [id]: value } });
  }
  async function save() {
    if (!edits || !programmeClient) return;
    setSaving(true);
    try {
      const saved = await programmeClient.create(name, edits);
      navigate(`/materials?tab=programmes&selected=${encodeURIComponent(saved.id)}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally { setSaving(false); }
  }

  return <>
    <Back/>
    <PageHeading eyebrow="COPY AND EDIT" title={`${label} programme`} description="Change how the building is used: how many people, how much heat they and the equipment give off, and when. EPSM Core checks every value and adds up the year."/>
    <div className="study-fields programme-editor">
      <fieldset className="study-options">
        <legend>Values</legend>
        <div className="study-input-values">
          {PROGRAMME_VALUES.map(item => <div key={item.id} className="pc-field">
            <label htmlFor={`value-${item.id}`}>{item.label}, {item.unit}</label>
            <NumberField id={`value-${item.id}`} value={edits.values[item.id] ?? 0} min={item.min} max={item.max} step={item.step} onCommit={value => setValue(item.id, value)}/>
          </div>)}
        </div>
        <p className="pc-help">The schedules below say how much of each value applies in every hour: people present, equipment and lighting on, and hot water used.</p>
      </fieldset>

      <section className="programme-hours" aria-label="Hours">
        <div className="programme-schedule-picker" role="radiogroup" aria-label="Schedule">
          {drawn.map(id => <button key={id} type="button" role="radio" aria-checked={id === schedule} className={`legend-toggle${id === schedule ? ' is-selected' : ''}`} onClick={() => setSchedule(id)}>
            <i style={{ background: SERIES_COLOURS[id] ?? SETPOINT_COLOURS[id] }}/>{SCHEDULE_LABELS[id] ?? id}
          </button>)}
        </div>
        <div className="schedule-controls">
          <div className="pc-tabs day-tabs" role="tablist" aria-label="Day">
            {PROGRAMME_DAYS.map(item => <button key={item} type="button" role="tab" aria-selected={day === item} className="pc-tab" onClick={() => setDay(item)}>{DAY_NAMES[item]}</button>)}
          </div>
          <div className="layer-editor-tools">
            {PROGRAMME_DAYS.filter(item => item !== day).map(item => <button key={item} type="button" className="pc-button" onClick={() => copyDay(item)}><Copy size={14}/>Copy to {item === 'weekday' ? 'weekdays' : DAY_NAMES[item]}</button>)}
            <button type="button" className="pc-button" onClick={resetDay}><RotateCcw size={14}/>Reset this day</button>
          </div>
        </div>
        <DayBars values={week[day]} original={start.schedules[schedule][day]} scale={scale} colour={colour} label={`${SCHEDULE_LABELS[schedule] ?? schedule} on a ${DAY_NAMES[day].toLowerCase()}`} onChange={paint}/>
        <p className="pc-help">{day === 'weekday' ? 'Monday to Friday all follow the weekday.' : `Every ${DAY_NAMES[day]} follows this day.`} Your programme repeats the same week all year{calendared ? ', so it has no holidays: an office or school in a study otherwise follows the project calendar' : ''}.</p>
      </section>

      {checked && <div className="pc-table-wrap programme-totals" role="status">
        <table className="pc-table">
          <caption>A year of your programme, per m² of floor</caption>
          <thead><tr><th>What</th><th>Yours</th><th>Copied</th></tr></thead>
          <tbody>{TOTALS.map(item => <tr key={item.id}>
            <th scope="row">{item.label}</th>
            <td><strong>{number.format(checked.totals[item.id])}</strong> {item.unit}</td>
            <td>{number.format(checked.baseTotals[item.id])} {item.unit}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {problem && <Notice tone="danger">{problem}</Notice>}

      <div className="pc-field">
        <label htmlFor="programme-name">Name</label>
        <input id="programme-name" className="pc-input" value={name} onChange={event => setName(event.target.value)} placeholder={`My ${label.toLowerCase()} programme`}/>
      </div>
      <div><button type="button" className="pc-button pc-button--primary" disabled={saving || !name.trim() || Boolean(problem)} onClick={() => void save()}><Save size={16}/>Save programme</button></div>
    </div>
  </>;
}

function Back() {
  return <Link className="text-link" to="/materials?tab=schedule"><ArrowLeft size={14}/>Material Database</Link>;
}
