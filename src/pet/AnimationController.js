import { useEffect, useRef, useState, useCallback } from 'react';
import { ANIMATIONS, PLAYFUL_REACTIONS } from './animationConfig';

const REACTION_COOLDOWN_MS = 450;

export function useAnimationController({ paused = false } = {}) {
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
      if (stateRef.current === 'idle') {
        stateRef.current = 'blink';
        frameRef.current = 0;
        repeatLeftRef.current = 1;
        setState('blink');
        setFrame(0);
      }
    }, delay);
  }, [clearBlinkTimer]);

  const setAnimation = useCallback(
    (nextState, { force = false } = {}) => {
      const def = ANIMATIONS[nextState];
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
    [clearBlinkTimer]
  );

  const triggerRandomReaction = useCallback(() => {
    const candidates = PLAYFUL_REACTIONS.filter(
      (name) => name !== lastReactionNameRef.current
    );
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const started = setAnimation(chosen);
    if (started) {
      lastReactionNameRef.current = chosen;
    }
    return started ? chosen : null;
  }, [setAnimation]);

  // Frame ticker driven by current animation's FPS (suspended when hidden/sleeping)
  useEffect(() => {
    if (paused) {
      clearBlinkTimer();
      clearInterval(frameTimerRef.current);
      return;
    }

    const def = ANIMATIONS[state] || ANIMATIONS.idle;
    const intervalMs = Math.max(40, Math.round(1000 / def.fps));

    if (state === 'idle') {
      scheduleBlink();
    }

    frameTimerRef.current = setInterval(() => {
      const currentDef = ANIMATIONS[stateRef.current] || ANIMATIONS.idle;
      const nextFrame = frameRef.current + 1;

      if (nextFrame < currentDef.frames) {
        frameRef.current = nextFrame;
        setFrame(nextFrame);
        return;
      }

      if (currentDef.loop) {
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

      // One-shot animation complete -> return to idle
      stateRef.current = 'idle';
      frameRef.current = 0;
      setState('idle');
      setFrame(0);
    }, intervalMs);

    return () => {
      clearInterval(frameTimerRef.current);
      clearBlinkTimer();
    };
  }, [state, paused, scheduleBlink, clearBlinkTimer]);

  return {
    animationState: state,
    frame,
    setAnimation,
    triggerRandomReaction,
  };
}
