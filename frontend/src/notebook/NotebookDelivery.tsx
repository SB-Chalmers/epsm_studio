// SPDX-License-Identifier: MIT
import { useEffect, useState } from 'react';
import type { DeliveryTarget, NotebookStudy } from './model';
import { exportedWorkflowSource, isPlanCurrent, isReviewCurrent, studySource, workflowSource } from './model';
import workflowsIcon from '../../../design/pocket-cad/icons/svg/epsm_workflows.svg';
import coreIcon from '../../../design/pocket-cad/icons/svg/epsm_core.svg';
import './notebook-evidence.css';

type Playback = 'queued' | 'running' | 'complete' | 'cancelled';
interface PrototypeReceipt {
  id: string; target: DeliveryTarget; studyId: string; revision: number; createdAt: string;
  workflowSource: string; phase: Playback; qualification: string;
}
export interface PrototypeKitFile { name: string; contents: string; }
const targetNames: Record<DeliveryTarget, string> = { server: 'Studio server', local: 'Local machine', vera: 'Vera' };

/** Standard uncompressed ZIP packaging; it performs no scientific preparation. */
export function prototypeZip(files: PrototypeKitFile[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0, centralLength = 0;
  const checksum = (bytes: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  for (const file of files) {
    if (!/^[a-zA-Z0-9_.-]+$/.test(file.name)) throw new Error('Use simple file names inside the prototype kit.');
    const name = encoder.encode(file.name), bytes = encoder.encode(file.contents), crc = checksum(bytes);
    const header = new Uint8Array(30 + name.length), view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x0800, true);
    view.setUint16(12, 33, true); // 1980-01-01, fixed for reproducible packaging.
    view.setUint32(14, crc, true); view.setUint32(18, bytes.length, true); view.setUint32(22, bytes.length, true);
    view.setUint16(26, name.length, true); header.set(name, 30);
    const directory = new Uint8Array(46 + name.length), entry = new DataView(directory.buffer);
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true); entry.setUint16(14, 33, true); entry.setUint32(16, crc, true);
    entry.setUint32(20, bytes.length, true); entry.setUint32(24, bytes.length, true); entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true); directory.set(name, 46);
    chunks.push(header, bytes); central.push(directory); offset += header.length + bytes.length; centralLength += directory.length;
  }
  const end = new Uint8Array(22), trailer = new DataView(end.buffer);
  trailer.setUint32(0, 0x06054b50, true); trailer.setUint16(8, files.length, true); trailer.setUint16(10, files.length, true);
  trailer.setUint32(12, centralLength, true); trailer.setUint32(16, offset, true);
  const archive = new Uint8Array(offset + centralLength + end.length);
  let cursor = 0;
  for (const chunk of [...chunks, ...central, end]) { archive.set(chunk, cursor); cursor += chunk.length; }
  return archive;
}

/** The editable authored specification travels intact, with explicit missing assets. */
export function prototypeKitFiles(study: NotebookStudy, target: 'local' | 'vera'): PrototypeKitFile[] {
  const label = targetNames[target];
  const metadata = {
    format: 'epsm-studio-prototype-delivery/1', qualification: 'Prototype authoring export; not prepared, physically validated or executed',
    target, studyId: study.id, studyRevision: study.revision,
    reviewed: isReviewCurrent(study), preparedPlan: false, enginesExecuted: false, submitted: false,
    assetsIncluded: false, weatherResolutionRequired: true,
  };
  return [
    { name: 'study.json', contents: studySource(study.spec) },
    { name: 'workflow.json', contents: exportedWorkflowSource(study) },
    { name: 'prototype-delivery.json', contents: `${JSON.stringify(metadata, null, 2)}\n` },
    { name: 'README.txt', contents: `EPSM Studio — ${label} prototype kit\n\nThis is your current authored setup, not a prepared execution plan. No engine has run and no job has been submitted.\n\nContents\nstudy.json: composed Study specification, including protocol and unchanged workflow.\nworkflow.json: the same embedded workflow, for compatible owner tools.\nprototype-delivery.json: presentation metadata; not scientific validation evidence.\nexample-launcher.py: deliberately disabled example, with no execution or submission code.\n${target === 'vera' ? 'job.slurm: deliberately disabled scheduler scaffold. It exits with an error and contains no owner execution or submission command. No account, partition or resource allocation is assumed.\n' : ''}\nBefore real execution\nUse a compatible, installed EPSM platform cohort. Resolve source and weather requests with owner APIs after relocation. This kit does not bundle weather bytes, complete native artifacts, credentials or a runtime environment. Any .resolved.json local paths must be regenerated by the owner resolver.\n\nInspect the installed owner CLI help and use the platform's documented resolve, validation, preparation and ${target === 'vera' ? 'Vera staging/submission' : 'local execution'} operations. Do not treat this browser review as physical readiness. No generic one-command launcher can safely resolve every draft.\n\nThe current compact owner preview may expand a large design internally. Start with an explicitly bounded pilot. A checked or executed pilot does not qualify the complete design. Keep all input identities, output coverage and failed/unrun cases in a real export.\n\nResults\nThis kit contains no results, DuckDB database or scientific archive. Demonstration values and the verified six-case example remain separate sources in Studio. Save the immutable owner archive with an exported dataset for complete evidence.\n` },
    ...(target === 'vera' ? [{ name: 'job.slurm', contents: '#!/usr/bin/env bash\n# EPSM Studio prototype scheduler scaffold — deliberately disabled.\n# No account, partition or resource allocation has been selected.\n# Use a compatible platform and its documented workflow after owner validation.\n# This file contains no scientific execution or submission command.\nprintf \'%s\\n\' \'Disabled prototype scaffold. Read README.txt before configuring a real job.\' >&2\nexit 1\n' }] : []),
    { name: 'example-launcher.py', contents: `"""Disabled ${label} example. Does not prepare, run or submit EPSM work."""\n\nif __name__ == "__main__":\n    raise SystemExit(\n        "This prototype launcher is deliberately disabled. "\n        "Resolve and validate study.json using a compatible EPSM platform, "\n        "then follow its documented ${target === 'vera' ? 'Vera preparation and submission' : 'local preparation and execution'} workflow."\n    )\n` },
  ];
}

export function downloadPrototypeKit(study: NotebookStudy, target: 'local' | 'vera'): void {
  const bytes = prototypeZip(prototypeKitFiles(study, target));
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer], { type: 'application/zip' }));
  const link = document.createElement('a'); link.href = url; link.download = `epsm-${study.id.replace(/[^a-zA-Z0-9_-]/g, '-')}-${target}-prototype.zip`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export interface NotebookDeliveryProps {
  projectId: string; study: NotebookStudy; reviewValid: boolean; onReview: () => void;
  onSelectTarget?: (target: DeliveryTarget) => void | Promise<void>;
}

export function NotebookDelivery({ projectId, study, reviewValid, onReview, onSelectTarget }: NotebookDeliveryProps) {
  const [receipt, setReceipt] = useState<PrototypeReceipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reviewed = reviewValid && isReviewCurrent(study);
  const planCurrent = isPlanCurrent(study);
  const currentSource = workflowSource(study.spec);
  const receiptCurrent = !!receipt && receipt.studyId === study.id && receipt.revision === study.revision && receipt.workflowSource === currentSource;
  useEffect(() => { setReceipt(null); setError(null); }, [projectId, study.id, study.accountId]);
  useEffect(() => {
    if (!receiptCurrent || !receipt || !reviewed) return;
    if (receipt.phase !== 'queued' && receipt.phase !== 'running') return;
    const timer = setTimeout(() => setReceipt(current => current && current.id === receipt.id ? { ...current, phase: current.phase === 'queued' ? 'running' : 'complete' } : current), 1100);
    return () => clearTimeout(timer);
  }, [receipt?.id, receipt?.phase, receiptCurrent, reviewed]);
  async function select(target: DeliveryTarget) {
    if (!reviewed || busy) return;
    setBusy(true); setError(null);
    try {
      await onSelectTarget?.(target);
      setReceipt({ id: `prototype-${crypto.randomUUID()}`, target, studyId: study.id, revision: study.revision,
        workflowSource: currentSource, createdAt: new Date().toISOString(), phase: 'queued',
        qualification: 'Illustrative submission playback only. No plan was prepared, no engine ran and no job was submitted.' });
      if (target !== 'server') downloadPrototypeKit(study, target);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'The delivery choice could not be saved.'); }
    finally { setBusy(false); }
  }
  const activePlayback = receiptCurrent && receipt && reviewed;
  return <div className="notebook-evidence notebook-delivery">
    <div className="notebook-evidence-heading"><img src={workflowsIcon} alt="" /><div><p className="eyebrow">EXECUTION</p><h2>Choose where the study will go.</h2><p>The setup stays portable. This prototype demonstrates delivery without launching calculations.</p></div></div>
    {!reviewed ? <section className="pc-panel notebook-review-gate"><h3>Review this revision first.</h3><p>The setup has changed or has not been reviewed. Return to Review to confirm the current inputs and unresolved requirements.</p><button className="pc-button pc-button--primary" onClick={onReview}>Return to Review</button></section> : <>
      <p className="notebook-source-warning">Browser review is complete for revision {study.revision}. Physical owner validation and a prepared plan are still required for real execution.</p>
      <div className="notebook-delivery-grid">
        <section className="pc-panel notebook-target"><img src={workflowsIcon} alt="" /><p className="eyebrow">GUIDED DELIVERY</p><h3>Studio server</h3><p>Explore a queue and submission receipt in the interface.</p><p className="pc-help">Prototype playback · no server request or numerical output.</p><button className="pc-button pc-button--primary" disabled={busy} onClick={() => void select('server')}>Preview server submission</button></section>
        <section className="pc-panel notebook-target"><img src={coreIcon} alt="" /><p className="eyebrow">YOUR ENVIRONMENT</p><h3>Local machine</h3><p>Take the current study and workflow to a compatible EPSM installation.</p><p className="pc-help">Prototype ZIP · source assets and platform setup still needed.</p><button className="pc-button" disabled={busy} onClick={() => void select('local')}>Download local prototype kit</button></section>
        <section className="pc-panel notebook-target"><img src={workflowsIcon} alt="" /><p className="eyebrow">RESEARCH COMPUTE</p><h3>Vera</h3><p>Keep the authored setup ready for the platform’s documented remote workflow.</p><p className="pc-help">Prototype ZIP · launcher disabled; nothing is submitted.</p><button className="pc-button" disabled={busy} onClick={() => void select('vera')}>Download Vera prototype kit</button></section>
      </div>
    </>}
    {error && <p className="pc-notice pc-status--danger" role="alert">{error}</p>}
    {busy && <p role="status">Saving delivery choice…</p>}
    {study.latestPlan && <details className="notebook-retained-choice"><summary>{planCurrent ? 'Saved delivery choice' : 'Earlier delivery choice · setup has changed'}</summary><p className="pc-help">{study.latestPlan.qualification}</p><dl className="notebook-evidence-definitions"><div><dt>Prototype choice</dt><dd><code>{study.latestPlan.id}</code></dd></div><div><dt>Setup revision</dt><dd>{study.latestPlan.studyRevision}</dd></div><div><dt>Target</dt><dd>{targetNames[study.latestPlan.target]}</dd></div></dl><p>No results are associated with this presentation record.</p></details>}
    {activePlayback && <section className="pc-panel notebook-playback" aria-label="Prototype submission receipt"><div className="notebook-evidence-title"><div><p className="eyebrow">PROTOTYPE PLAYBACK</p><h3>{receipt.phase === 'queued' ? 'Queued in the demonstration' : receipt.phase === 'running' ? 'Demonstrating an active job' : receipt.phase === 'cancelled' ? 'Playback cancelled' : 'Playback complete'}</h3></div><span className="pc-badge">{receipt.phase}</span></div><p role="status">{receipt.phase === 'complete' ? 'The interface demonstration has finished. No scientific results were generated.' : receipt.phase === 'cancelled' ? 'Only the interface playback was cancelled. No remote job existed.' : 'Illustrative state only. No scientific execution is taking place.'}</p><ol className="notebook-playback-steps"><li data-active={receipt.phase === 'queued'}>Queue</li><li data-active={receipt.phase === 'running'}>Active</li><li data-active={receipt.phase === 'complete'}>Demonstration complete</li></ol>{(receipt.phase === 'queued' || receipt.phase === 'running') && <button className="pc-button" onClick={() => setReceipt(current => current ? { ...current, phase: 'cancelled' } : current)}>Cancel playback</button>}<details><summary>Submission setup metadata</summary><p>{receipt.qualification}</p><dl className="notebook-evidence-definitions"><div><dt>Receipt</dt><dd>{receipt.id}</dd></div><div><dt>Study revision</dt><dd>{receipt.revision}</dd></div><div><dt>Target</dt><dd>{targetNames[receipt.target]}</dd></div><div><dt>Created</dt><dd>{receipt.createdAt}</dd></div></dl><p className="pc-help">This receipt contains setup metadata only. It has no evaluation, archive or result reference.</p></details></section>}
    {receipt && !receiptCurrent && <p className="pc-notice">This prototype receipt belongs to an earlier setup. Review the current revision before making a new delivery choice.</p>}
  </div>;
}
