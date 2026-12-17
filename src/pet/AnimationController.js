import { useEffect, useRef, useState, useCallback } from 'react';
import { getPetConfig, DEFAULT_PET_ID } from './petRegistry';

const REACTION_COOLDOWN_MS = 450;

export function useAnimationController({
  paused = false,
  petId = DEFAULT_PET_ID,
  selectedAnimation = 'auto',
  loopAnimation = false,
  isRoamingMoving = false,
} = {}) {
  const pet = getPetConfig(petId);
  const animations = pet.animations;
  const reactions = pet.playfulReactions;

  const [state, setState] = useState('idle');
  const [frame, setFrame] = useState(0);

  const stateRef = useRef('idle');
  const frameRef = useRef(0);
  const repeatLeftRef = useRef(0);
  const lastReactionTimeRef = useRef(0);
  const lastReactionNameRef = useRef(null);
  const blinkTimerRef = useRef(null);
  const frameTimerRef = useRef(null);

  const clearBlinkTimer = useCallback(() => {
    if (blinkTimerRef.current) {
      clearTimeout(blinkTimerRef.current);
      blinkTimerRef.current = null;
    }
  }, []);

  const scheduleBlink = useCallback(() => {
    clearBlinkTimer();
    const delay = 3200 + Math.random() * 2800;
    blinkTimerRef.current = setTimeout(() => {
      if (stateRef.current === 'idle' && !isRoamingMoving && !(loopAnimation && selectedAnimation !== 'auto')) {
        stateRef.current = 'blink';
        frameRef.current = 0;
        repeatLeftRef.current = 1;
        setState('blink');
        setFrame(0);
      }
    }, delay);
  }, [clearBlinkTimer, isRoamingMoving, loopAnimation, selectedAnimation]);

  const setAnimation = useCallback(
    (nextState, { force = false } = {}) => {
      const def = animations[nextState];
      if (!def) return false;

      if (!force && nextState !== 'idle' && nextState !== 'blink') {
        const now = Date.now();
        if (now - lastReactionTimeRef.current < REACTION_COOLDOWN_MS) {
          return false;
        }
        lastReactionTimeRef.current = now;
      }

      clearBlinkTimer();
      stateRef.current = nextState;
      frameRef.current = 0;
      repeatLeftRef.current = def.loop ? 0 : def.repeat || 1;
      setState(nextState);
      setFrame(0);
      return true;
    },
    [animations, clearBlinkTimer]
  );

  const triggerRandomReaction = useCallback(() => {
    const candidates = reactions.filter(
      (name) => name !== lastReactionNameRef.current
    );
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const started = setAnimation(chosen);
    if (started) {
      lastReactionNameRef.current = chosen;
    }
    return started ? chosen : null;
  }, [reactions, setAnimation]);

  // React to roaming walk state or selected animation changes
  useEffect(() => {
    if (isRoamingMoving && animations.walk) {
      setAnimation('walk', { force: true });
      return;
    }

    if (selectedAnimation !== 'auto' && animations[selectedAnimation]) {
      setAnimation(selectedAnimation, { force: true });
      return;
    }

    if (stateRef.current === 'walk' || loopAnimation) {
      setAnimation('idle', { force: true });
    }
  }, [isRoamingMoving, selectedAnimation, loopAnimation, animations, setAnimation]);

  // Frame ticker driven by current animation's FPS (suspended when hidden/sleeping)
  useEffect(() => {
    if (paused) {
      clearBlinkTimer();
      clearInterval(frameTimerRef.current);
      return;
    }

    const def = animations[state] || animations.idle;
    const intervalMs = Math.max(40, Math.round(1000 / def.fps));

    const isContinuousSelected =
      !isRoamingMoving &&
      loopAnimation &&
      selectedAnimation !== 'auto' &&
      state === selectedAnimation;

    if (state === 'idle' && !isContinuousSelected && !isRoamingMoving) {
      scheduleBlink();
    }

    frameTimerRef.current = setInterval(() => {
      const currentDef = animations[stateRef.current] || animations.idle;
      const nextFrame = frameRef.current + 1;

      if (nextFrame < currentDef.frames) {
        frameRef.current = nextFrame;
        setFrame(nextFrame);
        return;
      }

      const shouldLoop =
        currentDef.loop ||
        (isRoamingMoving && stateRef.current === 'walk') ||
        (loopAnimation && selectedAnimation !== 'auto' && stateRef.current === selectedAnimation);

      if (shouldLoop) {
        frameRef.current = 0;
        setFrame(0);
        return;
      }

      if (repeatLeftRef.current > 1) {
        repeatLeftRef.current -= 1;
        frameRef.current = 0;
        setFrame(0);
        return;
      }

      // One-shot animation complete -> return to idle (or looped selection)
      const fallbackState =
        loopAnimation && selectedAnimation !== 'auto' && animations[selectedAnimation]
          ? selectedAnimation
          : 'idle';
      stateRef.current = fallbackState;
      frameRef.current = 0;
      setState(fallbackState);
      setFrame(0);
    }, intervalMs);

    return () => {
      clearInterval(frameTimerRef.current);
      clearBlinkTimer();
    };
  }, [
    state,
    paused,
    animations,
    isRoamingMoving,
    loopAnimation,
    selectedAnimation,
    scheduleBlink,
    clearBlinkTimer,
  ]);

  return {
    animationState: state,
    frame,
    setAnimation,
    triggerRandomReaction,
  };
}
