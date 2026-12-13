import { renderHook, act } from '@testing-library/react';
import { useDragReorder } from '../useDragReorder';
import { afterEach, describe, it, expect, vi } from 'vitest';

const hitTest = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
afterEach(() => {
  if (hitTest) Object.defineProperty(document, 'elementFromPoint', hitTest);
  else Reflect.deleteProperty(document, 'elementFromPoint');
});

function pointer(type: string) {
  const container = { setPointerCapture: vi.fn() };
  return { isPrimary: true, button: 0, pointerId: 7, pointerType: type, clientX: 100, clientY: 200,
    currentTarget: { closest: () => container } } as unknown as React.PointerEvent;
}

function hit(index: number) {
  const row = document.createElement('div');
  row.dataset.index = String(index);
  Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: vi.fn(() => row) });
}

describe('useDragReorder Hook', () => {
  it('initializes with the provided items', () => {
    const onSave = vi.fn();
    const initialItems = ['A', 'B', 'C'];
    const { result } = renderHook(() => useDragReorder(initialItems, onSave));

    expect(result.current.items).toEqual(initialItems);
    expect(result.current.draggedIdx).toBeNull();
  });

  it('syncs items when initialItems changes externally', () => {
    const onSave = vi.fn();
    const initialItems = ['A', 'B', 'C'];
    const { result, rerender } = renderHook(({ items }) => useDragReorder(items, onSave), {
      initialProps: { items: initialItems },
    });

    expect(result.current.items).toEqual(initialItems);

    const updatedItems = ['D', 'E'];
    rerender({ items: updatedItems });

    expect(result.current.items).toEqual(updatedItems);
  });

  it.each(['mouse', 'touch'])('previews %s movement and saves exactly once on release', (type) => {
    const onSave = vi.fn();
    const initialItems = ['A', 'B', 'C'];
    const { result } = renderHook(() => useDragReorder(initialItems, onSave));

    const event = pointer(type);
    act(() => result.current.handleProps(0).onPointerDown(event));
    expect(event.currentTarget.closest<HTMLElement>('[data-reorder-container]')?.setPointerCapture).toHaveBeenCalledWith(7);
    expect(result.current.draggedIdx).toBe(0);

    hit(type === 'touch' ? 2 : 1);
    act(() => result.current.containerProps.onPointerMove(event));
    const expected = type === 'touch' ? ['B', 'C', 'A'] : ['B', 'A', 'C'];
    expect(result.current.items).toEqual(expected);
    expect(result.current.draggedIdx).toBe(type === 'touch' ? 2 : 1);
    expect(document.elementFromPoint).toHaveBeenCalledWith(100, 200);
    expect(onSave).not.toHaveBeenCalled();
    act(() => {
      result.current.containerProps.onPointerUp(event);
      result.current.containerProps.onPointerUp(event);
    });

    expect(result.current.draggedIdx).toBeNull();
    expect(onSave).toHaveBeenCalledExactlyOnceWith(expected);
  });

  it.each(['cancel', 'Escape', 'lost capture'])('restores the draft on %s without saving', (method) => {
    const onSave = vi.fn();
    const initialItems = ['A', 'B', 'C'];
    const { result } = renderHook(() => useDragReorder(initialItems, onSave));

    const event = pointer('touch');
    act(() => result.current.handleProps(0).onPointerDown(event));
    hit(2);
    act(() => result.current.containerProps.onPointerMove(event));
    expect(result.current.items).toEqual(['B', 'C', 'A']);
    act(() => {
      if (method === 'Escape') window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      else if (method === 'lost capture') result.current.containerProps.onLostPointerCapture({ ...event, target: event.currentTarget });
      else result.current.containerProps.onPointerCancel(event);
      result.current.containerProps.onPointerUp(event);
    });
    expect(result.current.items).toEqual(initialItems);
    expect(result.current.draggedIdx).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('moves through the same save path from the keyboard', () => {
    const onSave = vi.fn();
    const initialItems = ['A', 'B', 'C'];
    const { result } = renderHook(() => useDragReorder(initialItems, onSave));
    const arrow = { key: 'ArrowDown', preventDefault: vi.fn() } as unknown as React.KeyboardEvent;
    act(() => result.current.handleProps(0).onKeyDown(arrow));
    expect(arrow.preventDefault).toHaveBeenCalled();
    expect(result.current.items).toEqual(['B', 'A', 'C']);
    expect(onSave).toHaveBeenCalledExactlyOnceWith(['B', 'A', 'C']);
  });

  it('discards an active draft when authoritative entries change', () => {
    const onSave = vi.fn();
    const { result, rerender } = renderHook(({ items }) => useDragReorder(items, onSave), { initialProps: { items: ['A', 'B', 'C'] } });
    const event = pointer('mouse');
    act(() => result.current.handleProps(0).onPointerDown(event));
    hit(2);
    act(() => result.current.containerProps.onPointerMove(event));
    expect(result.current.items).toEqual(['B', 'C', 'A']);
    rerender({ items: ['C', 'A'] });
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      result.current.containerProps.onPointerUp(event);
    });
    expect(result.current.items).toEqual(['C', 'A']);
    expect(result.current.draggedIdx).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('does not restore a rejected order when the current drag already matches the rollback', () => {
    const onSave = vi.fn();
    const { result, rerender } = renderHook(({ items }) => useDragReorder(items, onSave), { initialProps: { items: ['B', 'A', 'C'] } });
    const event = pointer('mouse');
    act(() => result.current.handleProps(0).onPointerDown(event));
    hit(1);
    act(() => result.current.containerProps.onPointerMove(event));
    expect(result.current.items).toEqual(['A', 'B', 'C']);
    rerender({ items: ['A', 'B', 'C'] });
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(result.current.items).toEqual(['A', 'B', 'C']);
    expect(result.current.draggedIdx).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });
});
