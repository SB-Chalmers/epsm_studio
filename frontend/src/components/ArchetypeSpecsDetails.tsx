// SPDX-License-Identifier: MIT
import { useState } from 'react';
import { Activity, Shield, Wind } from 'lucide-react';
import type { ArchetypeBuildingSpecs } from '../domain/archetypeSpecs';
import { formatNumber } from './UI';
import './archetype-specs-details.css';

const labels: Record<string, string> = {
  use: 'Occupancy & operation', common_use: 'Common spaces', airflow: 'Airflow', facade: 'Façade',
  heating_setpoint: 'Heating setpoint · °C', cooling_setpoint: 'Cooling setpoint · °C', cooling_enabled: 'Active cooling',
  occupancy_category: 'Occupancy category', occupant_density_per_m2: 'Occupants · people/m²', occupant_activity_w: 'Activity · W/person',
  equipment_gain_w_m2: 'Equipment electricity · W/m²', equipment_heat_fraction: 'Equipment heat fraction · 0–1',
  lighting_gain_w_m2: 'Lighting · W/m²', dhw_kwh_m2_year: 'Hot water · kWh/(m² year)',
  occupancy_fraction: 'Occupancy schedule · 0–1', equipment_fraction: 'Equipment schedule · 0–1', lighting_fraction: 'Lighting schedule · 0–1', dhw_fraction: 'Hot-water schedule · 0–1',
  occupant_activity_schedule: 'Activity schedule · W/person', equipment_heat_fraction_schedule: 'Equipment heat schedule · 0–1',
  topology: 'Ventilation system', envelope_infiltration_ach: 'Envelope infiltration · h⁻¹', envelope_infiltration_l_s_m2: 'Envelope infiltration · L/(s m²)',
  natural_exchange_ach: 'Natural exchange · h⁻¹', mechanical_vent_l_s_m2: 'Mechanical ventilation · L/(s m²)',
  sensible_recovery_effectiveness: 'Sensible recovery · 0–1', latent_recovery_effectiveness: 'Latent recovery · 0–1',
  mechanical_vent_fraction: 'Ventilation schedule · 0–1', infiltration_fraction: 'Infiltration schedule · 0–1',
  natural_exchange_fraction: 'Natural exchange schedule · 0–1', heating_availability: 'Heating availability · 0–1', cooling_availability: 'Cooling availability · 0–1',
  delivery: 'Energy delivery', heating: 'Heating', carrier: 'Energy carrier', efficiency: 'Efficiency · 0–1', heat_pump_cop: 'Heat-pump COP',
  net_distribution_loss_kwh_m2_year: 'Net distribution losses · kWh/(m² year)', specific_fan_power_w_per_l_s: 'Specific fan power · W/(L/s)',
  loss_fraction: 'Distribution loss schedule · 0–1', equipment: 'Installed equipment assumptions', renewables: 'Renewables', source: 'Source',
  infiltration_ach: 'Infiltration · h⁻¹', infiltration_l_s_m2: 'Infiltration · L/(s m²)', infiltration_reference_basis: 'Infiltration reference basis',
  thermal_bridge_uplift_fraction: 'Thermal-bridge uplift', values: 'Daily values · 00–23h', weekday_values: 'Weekday profiles · Monday first',
  periods: 'Calendar exceptions', annual_values: 'Annual hourly values', calendar_year: 'Calendar year',
};
const enumLabels: Record<string, string> = {
  conditioned_volume: 'Conditioned volume', tabula_reference_volume: 'TABULA reference volume', Atemp: 'Atemp', conditioned_floor_area: 'Conditioned floor area',
  district_heat: 'District heat', electric_direct: 'Direct electricity', heat_pump: 'Heat pump', fuel: 'Fuel',
  residential: 'Residential', non_residential: 'Non-residential', unspecified: 'Unspecified',
  S: 'S · natural self-draught', F: 'F · exhaust', FT: 'FT · supply and exhaust', FTX: 'FTX · supply and exhaust with recovery',
};
const humanLabel = (key: string) => labels[key] ?? key.replace(/_/g, ' ').replace(/^./, letter => letter.toUpperCase());
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);

function Sequence({ entries }: { entries: unknown[] }) {
  const [expanded, setExpanded] = useState(false);
  return <details className="archetype-spec-sequence" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>{entries.length} values</summary>
    {expanded && <ol>{entries.map((entry, index) => <li key={index}><span>{index}</span><SpecValue value={entry} /></li>)}</ol>}
  </details>;
}

function SpecValue({ value, field }: { value: unknown; field?: string }) {
  if (value === null || value === undefined) return <span className="muted">Not supplied</span>;
  if (typeof value === 'boolean') return <>{value ? 'Yes' : 'No'}</>;
  if (typeof value === 'number') return <>{field === 'calendar_year' ? String(value) : formatNumber(field === 'thermal_bridge_uplift_fraction' ? value * 100 : value, 4)}{field === 'thermal_bridge_uplift_fraction' ? '%' : ''}</>;
  if (typeof value === 'string') return <>{enumLabels[value] ?? value}</>;
  if (Array.isArray(value)) return value.length ? <Sequence entries={value} /> : <span className="muted">None supplied</span>;
  if (object(value) && Array.isArray(value.values) && value.values.length === 24 && value.values.every(entry => typeof entry === 'number') && Object.keys(value).every(key => ['values', 'source', 'weekday_values', 'periods', 'annual_values', 'calendar_year'].includes(key))) {
    const numbers = value.values as number[];
    const min = Math.min(...numbers), max = Math.max(...numbers);
    const calendar = value.annual_values != null || value.weekday_values != null || (Array.isArray(value.periods) && value.periods.length > 0);
    return <details className="archetype-spec-schedule"><summary>{calendar ? 'Calendar schedule' : min === max ? `Constant · ${formatNumber(min, 4)}` : `Daily profile · ${formatNumber(min, 4)}–${formatNumber(max, 4)}`}</summary><InputRecord values={value} /></details>;
  }
  return object(value) ? <InputRecord values={value} /> : <>{String(value)}</>;
}

function InputRecord({ values }: { values: Record<string, unknown> }) {
  const entries = Object.entries(values);
  if (!entries.length) return <p className="pc-help">No values supplied.</p>;
  return <dl className="archetype-spec-values">{entries.map(([key, value]) => <div key={key} className={object(value) && !Array.isArray(value.values) ? 'archetype-spec-group' : undefined}>
    <dt>{humanLabel(key)}</dt><dd><SpecValue value={value} field={key} /></dd>
  </div>)}</dl>;
}

function Provenance({ sources, notes }: { sources: string[]; notes: string[] }) {
  function sourceSummary(source: string) {
    if (!source.trimStart().startsWith('{')) return source;
    try {
      const record: unknown = JSON.parse(source);
      const summaries: string[] = [];
      const keys = new Set(['source', 'source_uri', 'locator', 'classification', 'status', 'decision', 'limitations', 'interpretation', 'native_unit', 'reference_area', 'reference_volume']);
      function inspect(value: unknown, depth = 0) {
        if (!object(value) || depth > 3) return;
        for (const [key, entry] of Object.entries(value)) {
          if (keys.has(key) && typeof entry === 'string' && entry.trim()) summaries.push(entry);
          else if (object(entry)) inspect(entry, depth + 1);
        }
      }
      inspect(record);
      const unique = [...new Set(summaries)];
      return <><span>Structured source evidence · retained in the native record</span>{unique.length > 0 && <ul>{unique.slice(0, 8).map((entry, index) => <li key={index}>{entry}</li>)}</ul>}</>;
    } catch { return source; }
  }
  return <details className="archetype-spec-provenance"><summary>Sources & notes</summary>
    <p className="pc-help">Sources</p>{sources.length ? <ul>{sources.map((source, index) => <li key={index}>{sourceSummary(source)}</li>)}</ul> : <p className="pc-help">Not supplied</p>}
    {notes.length > 0 && <><p className="pc-help">Notes</p><ul>{notes.map((note, index) => <li key={index}>{note}</li>)}</ul></>}
  </details>;
}

/** Reusable definitions only; inspecting these records does not apply them to a building. */
export function ArchetypeSpecsDetails({ specs }: { specs?: ArchetypeBuildingSpecs }) {
  const operating = specs?.operating_profile, hvac = specs?.hvac_template, envelope = specs?.envelope_performance;
  const sections = [operating, hvac, envelope].filter(Boolean).length;
  const operationValues = operating && object(operating.values.building_assumptions) ? operating.values.building_assumptions : operating?.values;
  const extraOperation = operating && object(operating.values.building_assumptions) ? Object.fromEntries(Object.entries(operating.values).filter(([key]) => key !== 'building_assumptions')) : {};
  return <div className="archetype-spec-details">
    <p className="pc-help">Building specifications · {sections}/3 sections supplied. Definition coverage does not establish simulation readiness.</p>
    <section className="catalogue-property-card" aria-label="Operating profile specifications"><h3><Activity size={17} />Operating profile</h3>
      {operating ? <><p className="archetype-spec-identity">{operating.profile_id}</p><InputRecord values={operationValues ?? {}} />{Object.keys(extraOperation).length > 0 && <details className="archetype-spec-provenance"><summary>Additional profile inputs</summary><InputRecord values={extraOperation} /></details>}<Provenance sources={operating.source_references ?? []} notes={operating.notes ?? []} /></> : <p className="pc-help">Not supplied</p>}
    </section>
    <section className="catalogue-property-card" aria-label="HVAC specifications"><h3><Wind size={17} />HVAC template</h3>
      {hvac ? <><p className="archetype-spec-identity">{hvac.template_id}</p><InputRecord values={hvac.values} /><Provenance sources={hvac.source_references ?? []} notes={hvac.notes ?? []} /></> : <p className="pc-help">Not supplied</p>}
    </section>
    <section className="catalogue-property-card" aria-label="Envelope performance specifications"><h3><Shield size={17} />Envelope performance</h3>
      {envelope ? <><InputRecord values={{ infiltration_ach: null, infiltration_l_s_m2: null, infiltration_reference_basis: null, thermal_bridge_uplift_fraction: null, ...Object.fromEntries(Object.entries(envelope).filter(([key]) => !['source_references', 'notes'].includes(key))) }} /><Provenance sources={envelope.source_references ?? []} notes={envelope.notes ?? []} /></> : <p className="pc-help">Not supplied</p>}
    </section>
    <p className="pc-help">Catalogue assumptions only. Geometry, reference areas, weather and installed systems require project evidence. These specifications are not used by the demonstration simulation.</p>
  </div>;
}
