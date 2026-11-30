// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotebookOwnerEvidence, parseNotebookOwnerReport } from '../notebook/NotebookOwnerEvidence';
import { emptyNotebookEditor, workflowSource, type NotebookStudy } from '../notebook/model';
import type { JsonRecord } from '../domain/studyJourney';

function authored(): NotebookStudy {
  return { id: 'notebook-a', accountId: 'account-a', projectId: 'project-a', recipeId: 'effects', presetId: 'training-data', revision: 1,
    createdAt: '2026-10-22T12:00:00Z', updatedAt: '2026-10-22T12:00:00Z', editor: emptyNotebookEditor(), review: null, latestPlan: null, ownerReport: null,
    spec: { format: 'epsm-study-spec/1', metadata: { name: 'A teaching study' }, protocol: {}, reporting: {},
      workflow: { format: 'epsm-workflow/1', sampling: { method: 'lhs', samples: 2 }, subjects: [] } } };
}
const preview: JsonRecord = { format: 'epsm-design-preview/1', workflow_id: 'owner-workflow', source_sha256: 'a'.repeat(64),
  readiness_checked: true, ready: true, design_count: 6, case_count: 60, diagnostics: [] };
function withReport(report: JsonRecord = preview): NotebookStudy {
  const study = authored();
  study.ownerReport = { report, sourceSha256: String(report.source_sha256), workflowSource: workflowSource(study.spec), importedAt: study.updatedAt };
  return study;
}

beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('notebook owner evidence transport', () => {
  it('requires explicit preview identities, counts and readiness flags', () => {
    expect(parseNotebookOwnerReport(JSON.stringify(preview))).toEqual(preview);
    expect(() => parseNotebookOwnerReport(JSON.stringify({ ...preview, source_sha256: 'short' }))).toThrow(/SHA-256/);
    expect(() => parseNotebookOwnerReport(JSON.stringify({ ...preview, readiness_checked: undefined }))).toThrow(/boolean readiness/);
    expect(() => parseNotebookOwnerReport(JSON.stringify({ ...preview, case_count: '60' }))).toThrow(/explicit counts/);
    expect(() => parseNotebookOwnerReport('{"format":"epsm-study-results/1"}')).toThrow(/Simulation results belong in Results/);
  });

  it('passes report and original matching source bytes to the adapter without requesting preview execution', async () => {
    const study = authored(), imported = vi.fn().mockResolvedValue(undefined), user = userEvent.setup();
    render(<NotebookOwnerEvidence study={study} onImportReport={imported} />);
    await user.click(screen.getByText('Owner evidence & imports', { exact: true }));
    const originalBytes = `${JSON.stringify(study.spec.workflow)}\n\n`;
    await user.upload(screen.getByLabelText(/Matching workflow source file/), new File([originalBytes], 'original-workflow.json', { type: 'application/json' }));
    await screen.findByText(/Matching workflow source selected/);
    await user.upload(screen.getByLabelText('Import owner preview JSON'), new File([JSON.stringify(preview)], 'preview.json', { type: 'application/json' }));
    await waitFor(() => expect(imported).toHaveBeenCalledWith(preview, originalBytes));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Owner-reported design counts')).not.toBeInTheDocument();
    expect(screen.getByText(/No owner report has been imported/)).toBeVisible();
  });

  it('keeps adapter hash rejection visible and does not show unmatched counts', async () => {
    const imported = vi.fn().mockRejectedValue(new Error('This owner report does not match the exact workflow bytes.'));
    const user = userEvent.setup();
    render(<NotebookOwnerEvidence study={authored()} onImportReport={imported} />);
    await user.click(screen.getByText('Owner evidence & imports', { exact: true }));
    await user.click(screen.getByText('Paste an owner preview report', { exact: true }));
    fireEvent.change(screen.getByLabelText('Owner preview JSON'), { target: { value: JSON.stringify(preview) } });
    await user.click(screen.getByRole('button', { name: 'Import pasted owner report' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('does not match the exact workflow bytes');
    expect(screen.queryByLabelText('Owner-reported design counts')).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('separates matched preflight evidence from preparation and execution, hiding it immediately when stale', async () => {
    const study = withReport(), user = userEvent.setup();
    const view = render(<NotebookOwnerEvidence study={study} onImportReport={vi.fn()} />);
    await user.click(screen.getByText('Owner evidence & imports', { exact: true }));
    expect(screen.getByText('Owner reports its readiness checks passed.')).toBeVisible();
    expect(screen.getByText('No diagnostics reported.')).toBeVisible();
    expect(screen.getByText('No prepared plan or numerical result is established by a preview.')).toBeVisible();
    expect(screen.getByLabelText('Owner-reported design counts')).toHaveTextContent('6 physical designs60 evaluations');
    const changed = structuredClone(study); changed.spec.workflow.sampling = { method: 'lhs', samples: 2000 };
    view.rerender(<NotebookOwnerEvidence study={changed} onImportReport={vi.fn()} />);
    expect(screen.getByText(/belongs to an earlier workflow/)).toBeVisible();
    expect(screen.queryByLabelText('Owner-reported design counts')).not.toBeInTheDocument();
    expect(screen.queryByText('Owner reports its readiness checks passed.')).not.toBeInTheDocument();
    expect(screen.queryByText('Complete imported report')).not.toBeInTheDocument();
  });

  it('does not treat membership counts or missing report fields as physical readiness', async () => {
    const user = userEvent.setup(), study = withReport({ ...preview, readiness_checked: false, ready: false });
    const view = render(<NotebookOwnerEvidence study={study} onImportReport={vi.fn()} />);
    await user.click(screen.getByText('Owner evidence & imports', { exact: true }));
    expect(screen.getByText('Not checked — membership preview only.')).toBeVisible();
    expect(screen.queryByText('Owner reports its readiness checks passed.')).not.toBeInTheDocument();
    const incomplete = withReport({ format: 'epsm-design-preview/1', source_sha256: 'a'.repeat(64), workflow_id: 'owner-workflow' });
    view.rerender(<NotebookOwnerEvidence study={incomplete} onImportReport={vi.fn()} />);
    expect(screen.getAllByText('Not recorded in the report.')).toHaveLength(2);
    expect(screen.getByText('Complete owner counts are not recorded; no verified count is shown.')).toBeVisible();
    expect(screen.queryByLabelText('Owner-reported design counts')).not.toBeInTheDocument();
  });

  it('can leave count presentation to the parent Review without hiding the evidence qualification', async () => {
    const user = userEvent.setup();
    render(<NotebookOwnerEvidence study={withReport()} onImportReport={vi.fn()} hideCounts />);
    await user.click(screen.getByText('Owner evidence & imports', { exact: true }));
    expect(screen.queryByLabelText('Owner-reported design counts')).not.toBeInTheDocument();
    expect(screen.getByText('Owner reports its readiness checks passed.')).toBeVisible();
  });

  it('replaces a complete workflow only through the explicit callback and preserves its exact bytes', async () => {
    const replace = vi.fn().mockResolvedValue(undefined), user = userEvent.setup();
    render(<NotebookOwnerEvidence study={authored()} onImportReport={vi.fn()} onImportWorkflow={replace} />);
    await user.click(screen.getByText('Owner evidence & imports', { exact: true }));
    await user.click(screen.getByText('Replace the workflow from a platform export', { exact: true }));
    const source = '{"format":"epsm-workflow/1","subjects":[]}\n';
    await user.upload(screen.getByLabelText('Import complete workflow JSON'), new File([source], 'resolved-workflow.json', { type: 'application/json' }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith(JSON.parse(source), source));
    expect(fetch).not.toHaveBeenCalled();
  });
});
