// SPDX-License-Identifier: MIT
import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import './entities.css';

export function EntityDialog({ open, title, onClose, children, wide = false }: { open: boolean; title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement && !dialog.contains(document.activeElement) ? document.activeElement : null;
    if (open && !dialog.open) { if (dialog.showModal) dialog.showModal(); else dialog.setAttribute('open', ''); }
    else if (!open && dialog.open) { if (dialog.close) dialog.close(); else dialog.removeAttribute('open'); }
    return () => {
      if (dialog.open) { if (dialog.close) dialog.close(); else dialog.removeAttribute('open'); }
      queueMicrotask(() => {
        const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
        const top = dialogs[dialogs.length - 1];
        if (opener?.isConnected && (!top || top.contains(opener))) opener.focus();
      });
    };
  }, [open]);
  return createPortal(<dialog ref={ref} className={`entity-dialog ${wide ? 'entity-dialog-wide' : ''}`} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
    <header className="entity-dialog-header"><h2 id={titleId}>{title}</h2><button type="button" className="entity-action" aria-label="Close dialog" title="Close dialog" onClick={onClose}><X size={19} /></button></header>
    <div className="entity-dialog-content">{children}</div>
  </dialog>, document.querySelector('.epsm-pocket-cad') ?? document.body);
}
