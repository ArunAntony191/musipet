import React, { useState, useCallback, useEffect } from 'react';
import MoosePet from './components/MoosePet';
import CompactControls from './components/CompactControls';
import { useAnimationController } from './pet/AnimationController';
import { useMouseInteraction } from './pet/MouseInteractionController';

function getViewName() {
  const params = new URLSearchParams(window.location.search);
  return params.get('view') === 'controls' ? 'controls' : 'pet';
}

function PetView({ appMode }) {
  const isPaused = appMode !== 'visible';
  const { animationState, frame, setAnimation, triggerRandomReaction } =
    useAnimationController({ paused: isPaused });
  const [isDragging, setIsDragging] = useState(false);

  const handleSingleClick = useCallback(() => {
    window.musipetAPI?.toggleControls?.();
    setAnimation('happy');
  }, [setAnimation]);

  const handleDoubleClick = useCallback(() => {
    setAnimation('excited', { force: true });
  }, [setAnimation]);

  const handleRapidClicks = useCallback(() => {
    triggerRandomReaction();
  }, [triggerRandomReaction]);

  const handleDragStart = useCallback(() => {
    setIsDragging(true);
  }, []);

  const handleDragEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  const { pointerHandlers } = useMouseInteraction({
    onSingleClick: handleSingleClick,
    onDoubleClick: handleDoubleClick,
    onRapidClicks: handleRapidClicks,
    onDragStart: handleDragStart,
    onDragEnd: handleDragEnd,
  });

  return (
    <main className="pet-stage">
      <MoosePet
        animationState={animationState}
        frame={frame}
        isDragging={isDragging}
        pointerHandlers={pointerHandlers}
      />
    </main>
  );
}

export default function App() {
  const [view] = useState(() => getViewName());
  const [appMode, setAppMode] = useState('visible');

  useEffect(() => {
    let mounted = true;
    window.musipetAPI?.getMode?.().then((mode) => {
      if (mounted && mode) setAppMode(mode);
    });
    const unsubscribe = window.musipetAPI?.onModeChange?.((mode) => {
      if (mounted) setAppMode(mode);
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, []);

  if (view === 'controls') {
    return (
      <main className="controls-stage">
        <CompactControls appMode={appMode} />
      </main>
    );
  }

  return <PetView appMode={appMode} />;
}
