// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StudyDocument } from '../domain/studyJourney';
import { DistributionPreview, distributionSketch, type DistributionPreviewProps } from './DistributionPreview';
import { InputEditor, NotebookInputs, physicalInputs } from './NotebookInputs';
import { emptyNotebookEditor, type NotebookEditor, type NotebookLibrary, type NotebookStudy } from './model';

const base: DistributionPreviewProps = { label: 'Footprint area', distribution: 'uniform', minimum: '100', maximum: '400', unit: 'm²', boundsPolicy: 'truncate' };
const library = JSON.parse(readFileSync(resolve('public/study-authoring/notebook-library.json'), 'utf8')) as NotebookLibrary;
function study(): NotebookStudy {
  return { id: 'draft', projectId: 'project', accountId: 'student', recipeId: 'uncertainty', presetId: 'standard', revision: 1, createdAt: '', updatedAt: '', spec: JSON.parse(readFileSync(resolve('public/study-authoring/notebook/studies/training-pilot.study.json'), 'utf8')) as StudyDocument, editor: emptyNotebookEditor(), review: null, latestPlan: null, ownerReport: null };
}
afterEach(cleanup);

describe('analytic distribution sketch', () => {
  it('draws uniform density flat with explicit bounds and units', () => {
    const sketch = distributionSketch(base);
    if ('error' in sketch) throw new Error(sketch.error);
    expect(new Set(sketch.points.map(p => p.y)).size).toBe(1);
    render(<DistributionPreview {...base}/>);
    expect(screen.getByRole('img', { name: /Footprint area: uniform distribution/ })).toHaveAccessibleDescription(/no samples have been generated/);
    expect(screen.getByText('100–400 m²')).toBeInTheDocument();
  });
  it('draws a decreasing log-uniform density on the linear input axis', () => {
    const sketch = distributionSketch({ ...base, distribution: 'log_uniform' });
    if ('error' in sketch) throw new Error(sketch.error);
    expect(sketch.points.at(-1)!.y).toBeGreaterThan(sketch.points[0].y);
    expect(sketch.points.every((p, i) => i === 0 || p.y >= sketch.points[i - 1].y)).toBe(true);
    expect(sketch.explanation).toContain('equal ratios');
  });
  it('draws the normal peak at the mean and distinguishes its bounds policy', () => {
    const props = { ...base, distribution: 'normal', mean: '250', deviation: '50' };
    const sketch = distributionSketch(props);
    if ('error' in sketch) throw new Error(sketch.error);
    const peak = sketch.points.reduce((a, b) => a.y < b.y ? a : b);
    expect(peak.x).toBeCloseTo(180, 4);
    expect(sketch.points[0].y).toBeCloseTo(sketch.points.at(-1)!.y, 4);
    const { container, rerender } = render(<DistributionPreview {...props}/>);
    expect(container.querySelector('.nb-distribution-tail')).toBeInTheDocument();
    expect(screen.getByText(/Truncate: only the shaded region/, { selector: 'span' })).toBeInTheDocument();
    rerender(<DistributionPreview {...props} boundsPolicy="validate"/>);
    expect(screen.getByText(/Validate: bounds are checked by the owner/, { selector: 'span' })).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAccessibleDescription(/tails outside them/);
  });
  it.each([
    [{ minimum: '' }, 'both finite bounds'],
    [{ minimum: '500' }, 'maximum above the minimum'],
    [{ distribution: 'log_uniform', minimum: '0' }, 'positive minimum'],
    [{ distribution: 'normal', mean: '250', deviation: '0' }, 'positive standard deviation'],
    [{ minimum: '-1e308', maximum: '1e308' }, 'drawing scale'],
  ])('keeps incomplete or undrawable inputs honest: %o', (changes, message) => {
    const { container } = render(<DistributionPreview {...base} {...changes}/>);
    expect(screen.getByRole('status')).toHaveTextContent(message);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
  });
  it('updates from unsaved range controls without applying or sampling the document', () => {
    const source = study(), original = JSON.stringify(source.spec), apply = vi.fn(), buffer = vi.fn();
    render(<InputEditor input={physicalInputs.find(p => p.binding === 'geometry.footprint_area_m2')!} study={source} library={library} onApply={apply} onBuffer={buffer}/>);
    fireEvent.change(screen.getByLabelText(/Distribution/), { target: { value: 'normal' } });
    fireEvent.change(screen.getByLabelText('Mean'), { target: { value: '1000' } });
    fireEvent.change(screen.getByLabelText('Standard deviation'), { target: { value: '100' } });
    expect(screen.getByRole('img')).toHaveAccessibleName(/normal distribution/);
    expect(screen.getByRole('img')).toHaveAccessibleDescription(/Values cluster around 1,000 m²/);
    fireEvent.change(screen.getByLabelText(/Minimum/), { target: { value: '' } });
    expect(screen.getByRole('status')).toHaveTextContent('both finite bounds');
    expect(apply).not.toHaveBeenCalled();
    expect(buffer).toHaveBeenCalled();
    expect(JSON.stringify(source.spec)).toBe(original);
  });
});

describe('applied input editing', () => {
  it('expands directly below the selected row, with one editor and recoverable edits on collapse', () => {
    const source = study();
    function Inputs() {
      const [editor, setEditor] = useState<NotebookEditor>(source.editor);
      return <NotebookInputs study={{ ...source, editor }} library={library} onApply={vi.fn()} onBuffer={setEditor}/>;
    }
    const { container } = render(<Inputs/>);
    const rowButton = screen.getByRole('button', { name: /Heating setpoint.*Vary a range/ });
    fireEvent.click(rowButton);
    const editor = screen.getByRole('region', { name: 'Heating setpoint editor' });
    expect(editor.parentElement).toBe(rowButton.closest('.nb-applied-item'));
    expect(editor.previousElementSibling).toBe(rowButton.closest('.nb-applied-row'));
    expect(container.querySelectorAll('.nb-input-editor')).toHaveLength(1);
    expect(container.querySelector('.nb-paper>.nb-focus-input')).not.toBeInTheDocument();
    fireEvent.change(within(editor).getByLabelText(/Minimum/), { target: { value: '17' } });
    fireEvent.click(rowButton);
    expect(screen.queryByRole('region', { name: 'Heating setpoint editor' })).not.toBeInTheDocument();
    expect(rowButton).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(rowButton);
    expect(within(screen.getByRole('region', { name: 'Heating setpoint editor' })).getByLabelText(/Minimum/)).toHaveValue(17);
    fireEvent.click(screen.getByRole('button', { name: /Footprint area.*Vary a range/ }));
    expect(screen.queryByRole('region', { name: 'Heating setpoint editor' })).not.toBeInTheDocument();
    expect(container.querySelectorAll('.nb-input-editor')).toHaveLength(1);
  });
  it('restores the selected bounds policy from the retained form buffer', () => {
    const source = study();
    source.editor.buffers['geometry.footprint_area_m2:distribution'] = { text: 'normal', source: 'input-form', label: 'Area', chapter: 'inputs' };
    source.editor.buffers['geometry.footprint_area_m2:bounds'] = { text: 'validate', source: 'input-form', label: 'Area', chapter: 'inputs' };
    render(<InputEditor input={physicalInputs.find(p => p.binding === 'geometry.footprint_area_m2')!} study={source} library={library} onApply={vi.fn()} onBuffer={vi.fn()}/>);
    expect(screen.getByLabelText('Bounds policy')).toHaveValue('validate');
    expect(screen.getByText(/Validate: bounds are checked by the owner/, { selector: 'span' })).toBeInTheDocument();
  });
});
