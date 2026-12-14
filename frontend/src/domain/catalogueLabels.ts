// SPDX-License-Identifier: MIT
/** Plain labels and units for Material Database values and building-type codes. */

interface ValueLabel {
  label: string;
  unit?: string;
  /** Stored as a fraction, shown as a percentage. */
  percent?: boolean;
}

const valueLabels: Record<string, ValueLabel> = {
  conductivity: { label: 'Thermal conductivity', unit: 'W/(m·K)' },
  density: { label: 'Density', unit: 'kg/m³' },
  specificHeat: { label: 'Specific heat capacity', unit: 'J/(kg·K)' },
  uValue: { label: 'U-value', unit: 'W/(m²·K)' },
  insulationMm: { label: 'Added insulation', unit: 'mm' },
  shgc: { label: 'Solar heat gain (g-value)' },
  recovery: { label: 'Heat recovery', percent: true },
};

/** A value with its plain label and unit, for example "Thermal conductivity: 0.037 W/(m·K)". */
export function describeValue(key: string, value: string | number): { label: string; value: string } {
  const known = valueLabels[key];
  if (!known) return { label: key, value: String(value) };
  if (typeof value !== 'number') return { label: known.label, value: known.unit ? `${value} ${known.unit}` : value };
  const shown = known.percent ? `${new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }).format(value * 100)} %` : new Intl.NumberFormat('en-GB', { maximumFractionDigits: 4 }).format(value);
  return { label: known.label, value: known.unit ? `${shown} ${known.unit}` : shown };
}

const buildingTypes: Record<string, string> = {
  mf: 'Multi-family building',
  office: 'Office building',
  school: 'School',
};

/**
 * Explain a building-type code such as "MF SE.02" or "mf_se02" in words, for
 * example "Multi-family building, Swedish era 2". Returns null for anything else.
 */
export function describeBuildingType(code: string): string | null {
  const match = /^(mf|office|school)[ _]se\.?(\d{2})$/i.exec(code.trim());
  if (!match) return null;
  return `${buildingTypes[match[1].toLowerCase()]}, Swedish era ${Number(match[2])}`;
}

/** Explain a "MF SE.02 · external wall" style name, or return null when it has no code. */
export function describeCodedName(name: string): string | null {
  const [code, part] = name.split(' · ');
  const type = describeBuildingType(code);
  return type && part ? `${part.charAt(0).toUpperCase()}${part.slice(1)} of a typical ${type.charAt(0).toLowerCase()}${type.slice(1)}` : type;
}
