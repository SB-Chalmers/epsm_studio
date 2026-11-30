// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import retained from '../../public/study-platform/examples/renovation-paired/index.json';
import { NotebookResults, demonstrationCsv, demonstrationIndex, joinNotebookDatasetDownloads } from '../notebook/NotebookResults';
import { NotebookDelivery, prototypeKitFiles, prototypeZip } from '../notebook/NotebookDelivery';
import { emptyNotebookEditor, workflowSource, type NotebookStudy } from '../notebook/model';
import { canonicalJson, type ResultIndex } from '../domain/studyJourney';

const selectionExport = vi.hoisted(() => vi.fn());
vi.mock('../domain/studyResultExports', () => ({ downloadStudySelection: selectionExport }));

function authored(): NotebookStudy {
  const study: NotebookStudy = {
    id: 'authored-private-study', accountId: 'account-a', projectId: 'project-a', presetId: 'pilot', recipeId: 'effects', revision: 3,
    createdAt: '2026-10-22T12:00:00Z', updatedAt: '2026-10-22T12:00:00Z', editor: emptyNotebookEditor(), latestPlan: null, review: null, ownerReport: null,
    spec: { format: 'epsm-study-spec/1', metadata: { name: 'My private heating study' }, protocol: { question: 'A private question' }, reporting: {},
      workflow: { format: 'epsm-workflow/1', sampling: { method: 'lhs', samples: 2, seed: 42 }, weather: [{ id: 'my-weather' }], outputs: [{ name: 'space_heating_demand_kwh', resolution: 'hourly' }] } },
  };
  study.review = { studyRevision: 3, workflowSource: workflowSource(study.spec), workflowFingerprint: 'transport-digest', reviewedAt: study.updatedAt };
  return study;
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  selectionExport.mockClear();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('notebook result sources', () => {
  it('opens authored studies without fetching or attaching results, and keeps demonstration inputs independent', async () => {
    const study = authored(), user = userEvent.setup();
    render(<NotebookResults projectId={study.projectId} study={study} />);
    expect(screen.getByText('No executed results for this study yet.')).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Demonstration data' }));
    expect(screen.getByText('Demonstration data — not calculated from this setup.', { selector: 'p' })).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(11);
    expect(within(table).getAllByText('Unknown').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    await user.selectOptions(screen.getByLabelText('Execution', { selector: 'select' }), 'failed');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('Page 1 of 1')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'This study' }));
    expect(screen.getByText('No executed results for this study yet.')).toBeVisible();
    expect(study.latestPlan).toBeNull();
    expect(study.spec.metadata.name).toBe('My private heating study');
  });

  it('loads the verified index only on selection and case metadata only on inspection', async () => {
    const first = retained.evaluations[0];
    vi.mocked(fetch).mockImplementation(async input => ({ ok: true, json: async () => String(input).endsWith('/index.json') ? retained : {
      caseId: first.caseId, evaluationId: first.evaluationId, signals: [{ name: 'space_heating_demand_kwh', unit: 'kWh', points: 8760,
        transport: 'csv', downloadUrl: '/study-platform/examples/renovation-paired/downloads/hourly-heating.csv' }],
    } }) as Response);
    const study = authored(), user = userEvent.setup();
    render(<NotebookResults projectId={study.projectId} study={study} />);
    expect(fetch).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Verified example · 6 evaluations' }));
    expect(await screen.findByText(retained.title)).toBeVisible();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('link', { name: /Complete portable archive ZIP/ })).toHaveAttribute('href', retained.downloads.find(file => file.id === 'archive')!.url);
    await user.click(screen.getByRole('button', { name: 'Export selected table CSV' }));
    expect(selectionExport).toHaveBeenCalledWith(expect.objectContaining({ archiveId: retained.archiveId, studyId: retained.studyId }), expect.any(Array), {
      projectId: 'bundled-verified-examples', studioStudyId: retained.studyId, runId: retained.planId,
    });
    await user.click(screen.getByRole('button', { name: 'Inspect baseline, RC' }));
    await screen.findByText('Signals and native downloads');
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenLastCalledWith(first.detailUrl);
    expect(screen.getByText(first.caseId)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download signal CSV' })).toHaveAttribute('href', '/study-platform/examples/renovation-paired/downloads/hourly-heating.csv');
    expect(study.spec.metadata.name).toBe('My private heating study');
    expect(study.latestPlan).toBeNull();
  });

  it('retains source identity and unknown values in demonstration CSV', () => {
    const index = demonstrationIndex(), text = demonstrationCsv(index, [index.evaluations[2]]);
    expect(text).toContain('demonstration_not_calculated');
    expect(text).toContain('demonstration-own-study');
    expect(text).toContain('"failed","",');
    expect(text).not.toContain('authored-private-study');
    expect(text).not.toContain('workflowFingerprint');
    expect(() => demonstrationCsv(index, [{ ...index.evaluations[0], caseId: 'unrelated' }])).toThrow();
  });

  it('shows a retry state without silently falling back to another source', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('The evidence is offline.'));
    const user = userEvent.setup();
    render(<NotebookResults projectId="project-a" study={authored()} />);
    await user.click(screen.getByRole('button', { name: 'Verified example · 6 evaluations' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The evidence is offline.');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry example' })).toBeVisible();
  });

  it('adds a joined owner dataset only to its exact archive and retains original provenance', () => {
    const index = retained as ResultIndex;
    const download = { id: 'joined-data', label: 'Inputs and outputs dataset', filename: 'dataset.zip', url: `/study-authoring/results/${index.archiveId}/dataset.zip` };
    const capabilities = { provenance: { datasetSource: { archiveId: index.archiveId, studyId: index.studyId }, qualification: 'Existing recorded owner export' },
      resultDownloads: { [index.archiveId]: [download, { ...download, id: 'other', url: '/study-authoring/results/unrelated/dataset.zip' }] } };
    const joined = joinNotebookDatasetDownloads(index, capabilities);
    expect(joined.downloads).toContainEqual(download);
    expect(joined.downloads.some(item => item.id === 'other')).toBe(false);
    expect(joined.provenance.datasetExport).toEqual(capabilities.provenance);
    expect(joined.provenance.qualification).toEqual(index.provenance.qualification);
    expect(index.downloads).not.toContainEqual(download);
    expect(joinNotebookDatasetDownloads(index, { ...capabilities, provenance: { datasetSource: { archiveId: 'different', studyId: index.studyId } } })).toBe(index);
  });
});

describe('notebook prototype delivery', () => {
  it('requires the current reviewed revision even when the route supplies a true review flag', () => {
    const study = authored(); study.revision += 1;
    const onReview = vi.fn();
    render(<NotebookDelivery projectId="project-a" study={study} reviewValid onReview={onReview} />);
    expect(screen.queryByRole('button', { name: 'Preview server submission' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Return to Review' }));
    expect(onReview).toHaveBeenCalledOnce();
  });

  it('plays an explicit mock receipt without fetching, results or archive association', async () => {
    vi.useFakeTimers();
    const study = authored(), target = vi.fn();
    render(<NotebookDelivery projectId="project-a" study={study} reviewValid onReview={vi.fn()} onSelectTarget={target} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Preview server submission' })); });
    expect(target).toHaveBeenCalledWith('server');
    expect(screen.getByText('Queued in the demonstration')).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(screen.getByText('Demonstrating an active job')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel playback' }));
    expect(screen.getByText('Playback cancelled')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    expect(study.latestPlan).toBeNull();
    expect(screen.queryByText(/Heating demand/)).not.toBeInTheDocument();
  });

  it('finishes playback without turning the authored setup into a result source', async () => {
    vi.useFakeTimers();
    const study = authored();
    const view = render(<NotebookDelivery projectId="project-a" study={study} reviewValid onReview={vi.fn()} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Preview server submission' })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1100); });
    expect(screen.getByRole('heading', { name: 'Playback complete' })).toBeInTheDocument();
    expect(screen.getByText('The interface demonstration has finished. No scientific results were generated.')).toBeVisible();
    view.unmount();
    render(<NotebookResults projectId="project-a" study={study} />);
    expect(screen.getByText('No executed results for this study yet.')).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('exports the current authored setup with a disabled launcher and a valid stored ZIP directory', () => {
    const study = authored();
    const files = prototypeKitFiles(study, 'vera');
    expect(JSON.parse(files.find(file => file.name === 'study.json')!.contents)).toEqual(study.spec);
    expect(JSON.parse(files.find(file => file.name === 'workflow.json')!.contents)).toEqual(study.spec.workflow);
    expect(files.find(file => file.name === 'example-launcher.py')!.contents).toContain('raise SystemExit');
    expect(files.find(file => file.name === 'README.txt')!.contents).toContain('does not bundle weather bytes');
    const scheduler = files.find(file => file.name === 'job.slurm')!.contents;
    expect(scheduler).toContain('deliberately disabled');
    expect(scheduler).toMatch(/^exit 1$/m);
    expect(scheduler).not.toMatch(/#SBATCH|\bsbatch\b|\bsrun\b|epsm-evaluations|epsm-study|\bpython\b/);
    expect(files.some(file => /duckdb|result|archive/.test(file.name))).toBe(false);
    const bytes = prototypeZip(files), view = new DataView(bytes.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(bytes.length - 14, true)).toBe(files.length);
    const decoder = new TextDecoder();
    let offset = 0;
    for (const expected of files) {
      expect(view.getUint32(offset, true)).toBe(0x04034b50);
      const length = view.getUint32(offset + 18, true), nameLength = view.getUint16(offset + 26, true);
      expect(decoder.decode(bytes.slice(offset + 30, offset + 30 + nameLength))).toBe(expected.name);
      expect(decoder.decode(bytes.slice(offset + 30 + nameLength, offset + 30 + nameLength + length))).toBe(expected.contents);
      offset += 30 + nameLength + length;
    }
    expect(view.getUint32(offset, true)).toBe(0x02014b50);
    expect(prototypeZip(files)).toEqual(bytes);
    study.editor.originalWorkflowSource = `${JSON.stringify(study.spec.workflow)}\n\n`;
    study.editor.originalWorkflowCanonical = canonicalJson(study.spec.workflow);
    const local = prototypeKitFiles(study, 'local');
    expect(local.find(file => file.name === 'workflow.json')!.contents).toBe(study.editor.originalWorkflowSource);
    expect(local.some(file => file.name === 'job.slurm')).toBe(false);
  });
});
