// SPDX-License-Identifier: MIT
import type { CSSProperties } from 'react';

interface CategoryColor { fill: string; tint: string; ink: string; }
const palette = new Map<string, CategoryColor>([
  ['Finish', { fill: '#C4A28A', tint: '#F6EDE5', ink: '#6E4A34' }],
  ['Insulation', { fill: '#D5BC70', tint: '#FAF3DC', ink: '#6D5516' }],
  ['Structure', { fill: '#95AABB', tint: '#EBF1F5', ink: '#40596D' }],
  ['Composite', { fill: '#AFA0C1', tint: '#F2EDF7', ink: '#645176' }],
  ['External wall', { fill: '#78A79A', tint: '#E9F3EF', ink: '#305E52' }],
  ['Roof', { fill: '#8D9FC7', tint: '#EDF1FA', ink: '#455A82' }],
  ['Ground floor', { fill: '#C2A080', tint: '#F6EDE3', ink: '#725237' }],
  ['Multi-family', { fill: '#9BAC8F', tint: '#EFF4EA', ink: '#526443' }],
  ['Glazing', { fill: '#91B5C0', tint: '#EDF5F7', ink: '#3B626D' }],
  ['Window', { fill: '#92A9B7', tint: '#EDF2F5', ink: '#405A6A' }],
  ['Construction set', { fill: '#A7AC8E', tint: '#F1F3E9', ink: '#596040' }],
]);
const fallback: CategoryColor = { fill: '#A9B2A5', tint: '#EFF2ED', ink: '#53604E' };
export const categoryColor = (category: string): CategoryColor => palette.get(category) ?? fallback;
export const categoryStyle = (category: string): CSSProperties => {
  const color = categoryColor(category);
  return { '--category-color': color.fill, '--category-tint': color.tint, '--category-ink': color.ink } as CSSProperties;
};
export function CategoryBadge({ category }: { category: string }) {
  return <span className="pc-badge category-badge" style={categoryStyle(category)}>{category}</span>;
}
