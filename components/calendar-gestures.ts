import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

export function useCalendarGestures(enabled: boolean, onMove: (step: number) => void, onActions: (date: string) => void) {
  const track = useRef<{ id: number; x: number; y: number; held: boolean; timer?: number } | null>(null);
  const suppress = useRef(false);
  function clear() {
    window.clearTimeout(track.current?.timer);
    track.current = null;
  }
  useEffect(() => clear, []);
  function start(event: PointerEvent<HTMLElement>) {
    suppress.current = false;
    clear();
    if (!event.isPrimary || event.button !== 0) return;
    const date = (event.target as Element).closest<HTMLElement>("[data-press-date]")?.dataset.pressDate;
    const state = { id: event.pointerId, x: event.clientX, y: event.clientY, held: false, timer: undefined as number | undefined };
    track.current = state;
    if (date) state.timer = window.setTimeout(() => {
      state.held = true;
      suppress.current = true;
      onActions(date);
    }, 520);
  }
  function move(event: PointerEvent<HTMLElement>) {
    const state = track.current;
    if (!state || state.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - state.x);
    const dy = Math.abs(event.clientY - state.y);
    if (Math.max(dx, dy) > 9) window.clearTimeout(state.timer);
    if (dy > 14 && dy > dx) clear();
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const state = track.current;
    clear();
    if (!state || state.held || state.id !== event.pointerId || !enabled || event.pointerType === "mouse") return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.7) {
      suppress.current = true;
      onMove(dx < 0 ? 1 : -1);
    }
  }
  return {
    onPointerDown: start, onPointerMove: move, onPointerUp: finish, onPointerCancel: clear, onPointerLeave: clear,
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (suppress.current && event.detail) { event.preventDefault(); event.stopPropagation(); }
      suppress.current = false;
    },
    onContextMenu(event: MouseEvent<HTMLElement>) {
      const date = (event.target as Element).closest<HTMLElement>("[data-press-date]")?.dataset.pressDate;
      if (date) { event.preventDefault(); clear(); onActions(date); }
    },
  };
}
