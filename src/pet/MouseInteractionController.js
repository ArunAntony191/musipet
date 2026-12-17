import { useRef, useCallback, useEffect } from 'react';

const DRAG_THRESHOLD_PX = 6;
const MULTI_CLICK_WINDOW_MS = 250;

export function useMouseInteraction({
  onSingleClick,
  onDoubleClick,
  onRapidClicks,
  onDragStart,
  onDragEnd,
}) {
  const dragRef = useRef({
    pointerDown: false,
    isDragging: false,
    pointerId: null,
    startX: 0,
    startY: 0,
  });

  const clickStateRef = useRef({
    count: 0,
    timer: null,
  });

  const clearClickTimer = useCallback(() => {
    if (clickStateRef.current.timer) {
      clearTimeout(clickStateRef.current.timer);
      clickStateRef.current.timer = null;
    }
  }, []);

  const resetDrag = useCallback(() => {
    const drag = dragRef.current;
    if (drag.isDragging) {
      window.musipetAPI?.endDrag?.();
      onDragEnd?.();
    }
    drag.pointerDown = false;
    drag.isDragging = false;
    drag.pointerId = null;
  }, [onDragEnd]);

  useEffect(() => {
    window.addEventListener('blur', resetDrag);
    return () => {
      window.removeEventListener('blur', resetDrag);
      clearClickTimer();
    };
  }, [clearClickTimer, resetDrag]);

  const handlePointerDown = useCallback((e) => {
    if (e.button !== 0) return;

    const drag = dragRef.current;
    drag.pointerDown = true;
    drag.isDragging = false;
    drag.pointerId = e.pointerId;
    drag.startX = e.clientX;
    drag.startY = e.clientY;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  }, []);

  const handlePointerMove = useCallback(
    (e) => {
      const drag = dragRef.current;
      if (!drag.pointerDown) return;

      if (!drag.isDragging) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

        drag.isDragging = true;
        clearClickTimer();
        clickStateRef.current.count = 0;
        window.musipetAPI?.startDrag?.();
        onDragStart?.();
        return;
      }

      window.musipetAPI?.moveDrag?.();
    },
    [clearClickTimer, onDragStart]
  );

  const finishPointer = useCallback(
    (e, cancelled = false) => {
      const drag = dragRef.current;
      if (!drag.pointerDown) return;

      const wasDragging = drag.isDragging;
      drag.pointerDown = false;
      drag.isDragging = false;
      drag.pointerId = null;

      try {
        if (e.currentTarget?.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }

      if (wasDragging) {
        window.musipetAPI?.endDrag?.();
        onDragEnd?.();
        return;
      }

      if (cancelled) return;

      // Handle single, double, and rapid multi-clicks
      const clickState = clickStateRef.current;
      clickState.count += 1;
      clearClickTimer();

      if (clickState.count >= 3) {
        onRapidClicks?.(clickState.count);
        clickState.timer = setTimeout(() => {
          clickState.count = 0;
          clickState.timer = null;
        }, MULTI_CLICK_WINDOW_MS);
        return;
      }

      clickState.timer = setTimeout(() => {
        const finalCount = clickState.count;
        clickState.count = 0;
        clickState.timer = null;

        if (finalCount === 1) {
          onSingleClick?.();
        } else if (finalCount === 2) {
          onDoubleClick?.();
        }
      }, MULTI_CLICK_WINDOW_MS);
    },
    [clearClickTimer, onDragEnd, onDoubleClick, onRapidClicks, onSingleClick]
  );

  const handlePointerUp = useCallback(
    (e) => finishPointer(e, false),
    [finishPointer]
  );

  const handlePointerCancel = useCallback(
    (e) => finishPointer(e, true),
    [finishPointer]
  );

  const handleLostPointerCapture = useCallback(() => {
    resetDrag();
  }, [resetDrag]);

  return {
    pointerHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
      onLostPointerCapture: handleLostPointerCapture,
    },
  };
}
