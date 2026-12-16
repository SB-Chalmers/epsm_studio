// SPDX-License-Identifier: MIT
/**
 * What a renovation measure does to a building, step by step, read from its
 * EPSM Data payload: the same record `epsm_data.renovation` turns into the
 * operations EPSM Core applies (`LayerAddition.operations_for`,
 * `WindowSwap`, `SystemSwap`, `HeatingSwap`, `PVArray`, `DHWReduction`,
 * `Airtightness`).
 */
import type { MeasureChange, SectionLayer } from '../domain/types';

/** A candidate's payload as EPSM Data exports it; only the fields Studio reads. */
export interface ExportPayload {
  kind: string;
  role?: string;
  component_ids?: string[];
  side?: string | null;
  target_boundaries?: string[];
  roof_topologies?: string[];
  window_id?: string;
  from_heating?: string[];
  heat_pump_type?: string;
  from_ventilation?: string[];
  template_id?: string;
  airflow?: { natural_exchange_ach?: number };
  layout?: { mechanical_vent_l_s_m2?: number; new_duct_systems?: Record<string, number>; new_terminals?: Record<string, string[]> };
  specific_fan_power_w_per_l_s?: number;
  tilt_deg?: number; azimuth_deg?: number; module_w_m2?: number; system_losses_pct?: number; flat_roof_share?: number; pitched_roof_share?: number;
  fraction?: number;
  nominal_reduction?: number;
  basis?: string;
}

export interface StepCandidate {
  measure_type: string;
  name: string;
  payload?: ExportPayload;
  performance?: Record<string, number>;
  products?: { description?: string }[];
  companions?: string[];
}

/** Where a layer addition goes when the candidate doesn't say: EPSM Data's MEASURE_TYPES placement. */
const PLACEMENT: Record<string, 'exterior' | 'interior'> = { insulate_wall: 'exterior', insulate_roof: 'exterior', insulate_basement: 'interior' };
/** EPSM Data's MeasureType.retains_existing. */
const RETAINS_EXISTING = new Set(['upgrade_window']);

const PARTS: Record<string, string> = {
  EXT_WALL: 'external walls', ROOF: 'roof', TOP_FLOOR: 'attic floor', GROUND_FLOOR: 'ground floor',
  BASEMENT_WALL: 'basement walls', BASEMENT_FLOOR: 'basement floor', WINDOW: 'windows',
};
const HEATING: Record<string, string> = { district_heat: 'district heating', electric_direct: 'direct electric heating', fuel: 'a boiler', heat_pump: 'a heat pump' };
const VENTILATION: Record<string, string> = { S: 'natural (self-draught) ventilation', F: 'exhaust ventilation (F)', FT: 'balanced ventilation without heat recovery (FT)', FTX: 'balanced ventilation with heat recovery (FTX)' };
const TERMINALS: Record<string, string> = { supply: 'supply air terminals', exhaust: 'exhaust air valves' };

const list = (items: string[]) => items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
const pct = (fraction: number) => `${Math.round(fraction * 100)} %`;
const num = (value: number, digits = 2) => String(Math.round(value * 10 ** digits) / 10 ** digits);

/** The ventilation system a template installs, from its id (`epsm.ventilation.FTX_080` → FTX). */
function systemOf(templateId: string | undefined): string {
  const code = templateId?.split('.').pop()?.split('_')[0] ?? '';
  return VENTILATION[code] ?? 'the new ventilation system';
}

/**
 * The changes one candidate makes, in the order EPSM Core applies them.
 * `layersOf` turns component ids into their layers, outside or upper side first.
 */
export function measureChanges(candidate: StepCandidate, layersOf: (componentIds: string[]) => SectionLayer[]): MeasureChange[] {
  const payload = candidate.payload;
  if (!payload) return [];
  const performance = candidate.performance ?? {};
  const products = (candidate.products ?? []).flatMap(p => p.description ? [p.description] : []);
  switch (payload.kind) {
    case 'layer_addition': {
      const side = (payload.side === 'interior' || payload.side === 'exterior' ? payload.side : PLACEMENT[candidate.measure_type]) ?? 'exterior';
      const part = PARTS[payload.role ?? ''] ?? 'construction';
      const layers = layersOf(payload.component_ids ?? []);
      const wall = payload.role === 'EXT_WALL' || payload.role === 'BASEMENT_WALL';
      const where = wall ? (side === 'exterior' ? 'outside' : 'inside') : (side === 'exterior' ? 'outer (cold) side' : 'inner (warm) side');
      const plural = part.endsWith('s');
      const changes: MeasureChange[] = [
        { action: 'keep', title: `The ${part} as ${plural ? 'they are' : 'it is'}`, detail: 'Every existing layer stays in place; nothing is removed.' },
        { action: 'add', title: `${layers.length === 1 ? 'A new layer' : `${layers.length} new layers`} on the ${where} of the ${part}`, detail: `Added ${side === 'exterior' ? 'outside' : 'inside'} the existing layers, listed from the outer side in.`, layers, side },
      ];
      if (payload.target_boundaries?.includes('Internal')) changes[1].detail += ' Only where the floor is above an unheated basement.';
      if (payload.roof_topologies?.length) changes[1].detail += ` Only on ${payload.roof_topologies.map(t => t.replace(/_/g, ' ')).join(' or ')} roofs.`;
      return changes;
    }
    case 'window_swap': {
      const u = performance.window_u_w_m2k, g = performance.shgc;
      const values = [u !== undefined ? `U ${num(u)} W/(m²·K)` : '', g !== undefined ? `g ${num(g)}` : ''].filter(Boolean).join(', ');
      if (RETAINS_EXISTING.has(candidate.measure_type)) return [
        { action: 'keep', title: 'The window frames and sashes', detail: 'They are refurbished and stay in place.' },
        { action: 'replace', title: 'The glazing', detail: `${products.length ? `${products.join(', ')}. ` : ''}The window then performs as ${values || 'the new record says'}.` },
      ];
      return [
        { action: 'remove', title: 'The existing windows', detail: 'Whole units: frames, sashes and glazing.' },
        { action: 'add', title: 'New windows', detail: values ? `${values}, in the same openings.` : 'In the same openings.' },
      ];
    }
    case 'heating_swap': {
      const from = (payload.from_heating ?? []).map(h => HEATING[h] ?? h);
      return [
        { action: 'remove', title: 'The current space-heat generator', detail: from.length ? `When the building has ${list(from)}.` : undefined },
        { action: 'add', title: payload.heat_pump_type === 'ground' ? 'A ground-source heat pump' : 'An air-to-water heat pump', detail: 'EPSM Core sizes it from the building’s design heat load.' },
        { action: 'keep', title: 'Radiators, pipes and hot water', detail: 'The heat pump feeds the existing distribution; hot water keeps its current supply.' },
      ];
    }
    case 'system_swap': {
      const from = payload.from_ventilation ?? [];
      const ducts = payload.layout?.new_duct_systems ?? {};
      const terminals = payload.layout?.new_terminals ?? {};
      const changes: MeasureChange[] = [
        { action: 'replace', title: `Ventilation: ${systemOf(payload.template_id)}`, detail: from.length ? `Replaces ${list(from.map(f => VENTILATION[f] ?? f))}.` : undefined },
      ];
      const byExisting = from.map(code => {
        const n = ducts[code] ?? 0, t = (terminals[code] ?? []).map(x => TERMINALS[x] ?? x);
        const text = n || t.length ? [n ? `${n === 1 ? 'one new duct system' : `${n} new duct systems`}` : '', t.length ? `new ${t.join(' and ')}` : ''].filter(Boolean).join(', ') : 'its ducts and terminals are kept; only the unit changes';
        return { from: code, text };
      });
      if (byExisting.length) changes.push({ action: 'add', title: 'Ducts and terminals, by the system the building has', byExisting });
      const flow = payload.layout?.mechanical_vent_l_s_m2, recovery = performance.sensible_recovery_effectiveness;
      const values = [flow !== undefined ? `${num(flow)} l/s per m² outdoor air` : '', recovery !== undefined ? `heat recovery ${pct(recovery)}` : '', payload.specific_fan_power_w_per_l_s !== undefined ? `fans ${num(payload.specific_fan_power_w_per_l_s, 1)} W per l/s` : ''].filter(Boolean);
      if (values.length) changes.push({ action: 'change', title: 'Airflow and fans', detail: `${values.join(', ')}.${payload.airflow?.natural_exchange_ach === 0 ? ' Self-draught through the building stops.' : ''}` });
      return changes;
    }
    case 'pv_array': return [
      { action: 'add', title: 'Solar panels on the roof', detail: [payload.tilt_deg !== undefined ? `${num(payload.tilt_deg, 0)}° tilt` : '', payload.azimuth_deg === 180 ? 'facing south' : payload.azimuth_deg !== undefined ? `azimuth ${num(payload.azimuth_deg, 0)}°` : '', payload.flat_roof_share !== undefined && payload.pitched_roof_share !== undefined ? `covering ${pct(payload.flat_roof_share)} of a flat roof or ${pct(payload.pitched_roof_share)} of a pitched one` : '', payload.system_losses_pct !== undefined ? `${num(payload.system_losses_pct, 0)} % system losses` : ''].filter(Boolean).join(', ') + '.' },
    ];
    case 'dhw_reduction': return [
      { action: 'replace', title: 'Taps and shower heads', detail: products.length ? `${products.join(', ')}.` : undefined },
      { action: 'change', title: `Hot water use ${pct(payload.fraction ?? 0)} lower` },
    ];
    case 'airtightness': return [
      { action: 'change', title: `Air leakage up to ${pct(payload.nominal_reduction ?? 0)} lower`, detail: 'Only together with new windows or wall insulation, scaled by the share of the envelope they renovate.' },
    ];
    default: return [];
  }
}
