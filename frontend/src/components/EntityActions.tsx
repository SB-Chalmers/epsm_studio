// SPDX-License-Identifier: MIT
import { useId } from 'react';
import { Copy, Eye, Pencil, Trash2 } from 'lucide-react';
import './entities.css';

export interface EntityActionsProps {
  label: string;
  onPreview: () => void;
  onDuplicate: () => void;
  onEdit: () => void;
  onDelete: () => void;
  disabled?: boolean;
  editDisabled?: boolean;
  editReason?: string;
  deleteDisabled?: boolean;
  deleteReason?: string;
}
export function EntityActions({ label, onPreview, onDuplicate, onEdit, onDelete, disabled, editDisabled, editReason, deleteDisabled, deleteReason }: EntityActionsProps) {
  const reasonId = useId();
  return <div className="entity-actions" role="group" aria-label={`Actions for ${label}`}>
    {[{ action: 'Preview', Icon: Eye, run: onPreview }, { action: 'Duplicate', Icon: Copy, run: onDuplicate }, { action: 'Edit', Icon: Pencil, run: onEdit }, { action: 'Delete', Icon: Trash2, run: onDelete }].map(({ action, Icon, run }) => { const unavailable = action === 'Edit' && editDisabled || action === 'Delete' && deleteDisabled; const reason = action === 'Edit' ? editReason : deleteReason; return <button type="button" className={`entity-action ${action === 'Delete' ? 'entity-action-delete' : ''}`} key={action} aria-label={`${action} ${label}`} aria-describedby={unavailable && reason ? `${reasonId}-${action}` : undefined} title={unavailable ? reason ?? `${action} ${label} unavailable` : `${action} ${label}`} disabled={disabled || unavailable} onClick={event => { event.stopPropagation(); run(); }}><Icon size={16} strokeWidth={1.5} aria-hidden="true" /></button>; })}
    {editDisabled && editReason && <span className="visually-hidden" id={`${reasonId}-Edit`}>{editReason}</span>}
    {deleteDisabled && deleteReason && <span className="visually-hidden" id={`${reasonId}-Delete`}>{deleteReason}</span>}
  </div>;
}
