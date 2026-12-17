import React, { useState, useCallback, useEffect } from 'react';
import MoosePet from './components/MoosePet';
import CompactControls from './components/CompactControls';
import AudioEngineView from './audio/AudioEngineView';
import { useAnimationController } from './pet/AnimationController';
import { useMouseInteraction } from './pet/MouseInteractionController';

const DEFAULT_SETTINGS = {
  selectedPet: 'moose',
  selectedAnimation: 'auto',
  loopAnimation: false,
  roamEnabled: false,
};

const DEFAULT_MUSIC_STATE = {
  queue: [],
  currentIndex: -1,
  currentTrack: null,
  favourites: [],
  localTracks: [],
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  loading: false,
  error: null,
};

function getViewName() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'controls') return 'controls';
  if (view === 'audio') return 'audio';
  return 'pet';
}

function PetView({ appMode, petSettings, roamingState }) {
  const isPaused = appMode !== 'visible';
  const { animationState, frame, setAnimation, triggerRandomReaction } =
    useAnimationController({
      paused: isPaused,
      petId: petSettings.selectedPet,
      selectedAnimation: petSettings.selectedAnimation,
      loopAnimation: petSettings.loopAnimation,
      isRoamingMoving: roamingState.isMoving,
    });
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

  const flipX = roamingState.isMoving && roamingState.direction === 'left';

  return (
    <main className="pet-stage">
      <MoosePet
        petId={petSettings.selectedPet}
        animationState={animationState}
        frame={frame}
        flipX={flipX}
        isDragging={isDragging}
        pointerHandlers={pointerHandlers}
      />
    </main>
  );
}

export default function App() {
  const [view] = useState(() => getViewName());
  const [appMode, setAppMode] = useState('visible');
  const [petSettings, setPetSettings] = useState(DEFAULT_SETTINGS);
  const [musicState, setMusicState] = useState(DEFAULT_MUSIC_STATE);
  const [roamingState, setRoamingState] = useState({
    isMoving: false,
    direction: 'right',
  });

  useEffect(() => {
    if (view === 'audio') return;
    let mounted = true;

    window.musipetAPI?.getMode?.().then((mode) => {
      if (mounted && mode) setAppMode(mode);
    });
    window.musipetAPI?.getPetSettings?.().then((settings) => {
      if (mounted && settings) setPetSettings(settings);
    });
    window.musipetAPI?.getMusicState?.().then((state) => {
      if (mounted && state) setMusicState(state);
    });

    const unsubMode = window.musipetAPI?.onModeChange?.((mode) => {
      if (mounted) setAppMode(mode);
    });
    const unsubSettings = window.musipetAPI?.onPetSettingsChange?.((settings) => {
      if (mounted && settings) setPetSettings(settings);
    });
    const unsubRoam = window.musipetAPI?.onRoamingStateChange?.((state) => {
      if (mounted && state) setRoamingState(state);
    });
    const unsubMusic = window.musipetAPI?.onMusicStateChange?.((state) => {
      if (mounted && state) setMusicState(state);
    });

    return () => {
      mounted = false;
      unsubMode?.();
      unsubSettings?.();
      unsubRoam?.();
      unsubMusic?.();
    };
  }, [view]);

  if (view === 'audio') {
    return <AudioEngineView />;
  }

  if (view === 'controls') {
    return (
      <main className="controls-stage">
        <CompactControls
          appMode={appMode}
          petSettings={petSettings}
          musicState={musicState}
        />
      </main>
    );
  }

  return (
    <PetView
      appMode={appMode}
      petSettings={petSettings}
      roamingState={roamingState}
    />
  );
}
