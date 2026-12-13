import { useState, useRef, useEffect, useCallback } from 'react';

export function useDragReorder<T>(initialItems: T[], onSave: (items: T[]) => void) {
  const [items, setItems] = useState<T[]>(initialItems);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const pointer = useRef<{ id: number; start: number; current: number; original: T[] } | null>(null);
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const prevInitialItems = useRef<T[]>(initialItems);

  // Sync state if initialItems changes externally (e.g. song added or removed)
  useEffect(() => {
    const isSame =
      initialItems.length === prevInitialItems.current.length &&
      initialItems.every((item, idx) => item === prevInitialItems.current[idx]);

    if (!isSame) {
      pointer.current = null;
      setDraggedIdx(null);
      itemsRef.current = initialItems;
      setItems(initialItems);
    }
    prevInitialItems.current = initialItems;
  }, [initialItems]);

  const cancel = useCallback(() => {
    if (!pointer.current) return;
    itemsRef.current = pointer.current.original;
    setItems(itemsRef.current);
    pointer.current = null;
    setDraggedIdx(null);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancel]);

  const finish = useCallback(() => {
    const active = pointer.current;
    if (!active) return;
    pointer.current = null;
    setDraggedIdx(null);
    if (active.current !== active.start) onSave(itemsRef.current);
  }, [onSave]);

  const movePointer = useCallback((event: React.PointerEvent) => {
    const active = pointer.current;
    if (!active || event.pointerId !== active.id) return;
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-index]');
    const index = target?.getAttribute('data-index');
    if (index == null) return;
    const next = Number(index);
    if (!Number.isInteger(next) || next < 0 || next >= itemsRef.current.length || next === active.current) return;
    const reordered = [...itemsRef.current];
    const [item] = reordered.splice(active.current, 1);
    reordered.splice(next, 0, item);
    active.current = next;
    itemsRef.current = reordered;
    setDraggedIdx(next);
    setItems(reordered);

  }, []);

  return {
    items,
    setItems,
    draggedIdx,
    containerProps: {
      'data-reorder-container': '',
      onPointerMove: movePointer,
      onPointerUp: (e: React.PointerEvent) => { if (pointer.current?.id === e.pointerId) finish(); },
      onPointerCancel: (e: React.PointerEvent) => { if (pointer.current?.id === e.pointerId) cancel(); },
      onLostPointerCapture: (e: React.PointerEvent) => {
        if (e.target === e.currentTarget && pointer.current?.id === e.pointerId) cancel();
      },
    },
    dragProps: (idx: number) => ({ 'data-index': idx }),
    handleProps: (idx: number) => ({
      onPointerDown: (e: React.PointerEvent) => {
        if (pointer.current || !e.isPrimary || e.button !== 0) return;
        const container = e.currentTarget.closest<HTMLElement>('[data-reorder-container]');
        if (!container) return;
        container.setPointerCapture(e.pointerId);
        pointer.current = { id: e.pointerId, start: idx, current: idx, original: itemsRef.current };
        setDraggedIdx(idx);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (pointer.current || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const next = idx + (e.key === 'ArrowUp' ? -1 : 1);
        if (next < 0 || next >= itemsRef.current.length) return;
        const reordered = [...itemsRef.current];
        [reordered[idx], reordered[next]] = [reordered[next], reordered[idx]];
        itemsRef.current = reordered;
        setItems(reordered);
        onSave(reordered);
      },
    }),
  };
}
