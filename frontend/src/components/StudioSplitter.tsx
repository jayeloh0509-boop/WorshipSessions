import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';

const MIN = 32;
const MAX = 68;
const MID = 50;

export function StudioSplitter() {
  const [value, setValue] = useState(MID);
  const active = useRef<{ id: number; start: number } | null>(null);
  const adjust = (element: HTMLElement, next: number) => {
    const clamped = Math.max(MIN, Math.min(MAX, Math.round(next)));
    element.parentElement?.style.setProperty('--studio-split', `${clamped}%`);
    setValue(clamped);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const bounds = e.currentTarget.parentElement?.getBoundingClientRect();
    if (bounds?.width) adjust(e.currentTarget, 100 * (e.clientX - bounds.left) / bounds.width);
  };
  return <div className="studio-splitter" role="separator" aria-label="Resize chart source and preview" aria-orientation="vertical"
    aria-valuemin={MIN} aria-valuemax={MAX} aria-valuenow={value} aria-valuetext={`${value}% source`} tabIndex={0}
    onPointerDown={(e) => {
      if (!e.isPrimary || e.button !== 0 || active.current) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.focus({ preventScroll: true });
      active.current = { id: e.pointerId, start: value };
    }}
    onPointerMove={(e) => { if (active.current?.id === e.pointerId) move(e); }}
    onPointerUp={(e) => { if (active.current?.id === e.pointerId) active.current = null; }}
    onPointerCancel={(e) => { if (active.current?.id === e.pointerId) { adjust(e.currentTarget, active.current.start); active.current = null; } }}
    onLostPointerCapture={(e) => { if (active.current?.id === e.pointerId) { adjust(e.currentTarget, active.current.start); active.current = null; } }}
    onDoubleClick={(e) => adjust(e.currentTarget, MID)}
    onKeyDown={(e) => {
      const next = { ArrowLeft: value - 2, ArrowRight: value + 2, Home: MIN, End: MAX }[e.key];
      if (next === undefined) return;
      e.preventDefault(); adjust(e.currentTarget, next);
    }} />;
}
