// SPDX-License-Identifier: MIT
/**
 * A handle between a list and its detail panel that changes the panel's width
 * by dragging or with the arrow keys, remembered in this browser.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export const INSPECTOR_MIN = 300;
export const INSPECTOR_MAX = 760;
export const INSPECTOR_DEFAULT = 440;
export const clamp = (w: number) => Math.round(Math.min(INSPECTOR_MAX, Math.max(INSPECTOR_MIN, w)));

/** useState that keeps its value in localStorage under `key`. */
export function useStoredState<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try { const stored = localStorage.getItem(key); return stored === null ? initial : JSON.parse(stored) as T; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep it for this visit */ } }, [key, value]);
  return [value, setValue];
}

export function PanelResizer({ width, onWidth }: { width: number; onWidth: (width: number) => void }) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const shown = clamp(width);
  const down = (event: PointerEvent<HTMLDivElement>) => { drag.current = { x: event.clientX, width: shown }; event.currentTarget.setPointerCapture(event.pointerId); };
  // The panel is on the right, so moving left widens it.
  const move = (event: PointerEvent<HTMLDivElement>) => { if (drag.current) onWidth(clamp(drag.current.width + drag.current.x - event.clientX)); };
  const up = () => { drag.current = null; };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 80 : 20;
    const next = event.key === 'ArrowLeft' ? shown + step : event.key === 'ArrowRight' ? shown - step : event.key === 'Home' ? INSPECTOR_MAX : event.key === 'End' ? INSPECTOR_MIN : null;
    if (next !== null) { event.preventDefault(); onWidth(clamp(next)); }
  };
  return <div className="panel-resizer" role="separator" aria-orientation="vertical" aria-label="Detail panel width" aria-valuemin={INSPECTOR_MIN} aria-valuemax={INSPECTOR_MAX} aria-valuenow={shown} tabIndex={0}
    title="Drag to change the width of the detail panel" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key} onDoubleClick={() => onWidth(INSPECTOR_DEFAULT)}/>;
}
