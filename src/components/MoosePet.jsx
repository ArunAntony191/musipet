import React, { useEffect } from 'react';
import { ANIMATIONS, DISPLAY_SIZE } from '../pet/animationConfig';

export default function MoosePet({ animationState, frame, isDragging, pointerHandlers }) {
  const def = ANIMATIONS[animationState] || ANIMATIONS.idle;
  const safeFrame = Math.min(frame, def.frames - 1);
  const bgWidth = def.frames * DISPLAY_SIZE;
  const bgPosX = -(safeFrame * DISPLAY_SIZE);

  // Preload sprite sheets once so transitions never flicker
  useEffect(() => {
    Object.values(ANIMATIONS).forEach((anim) => {
      const img = new Image();
      img.src = anim.src;
    });
  }, []);

  return (
    <div
      className={`pet-hit-area ${isDragging ? 'dragging' : ''}`}
      {...pointerHandlers}
      role="button"
      aria-label="MusiPet Moose"
      tabIndex={0}
    >
      <div
        className="moose-sprite"
        style={{
          width: `${DISPLAY_SIZE}px`,
          height: `${DISPLAY_SIZE}px`,
          backgroundImage: `url(${def.src})`,
          backgroundSize: `${bgWidth}px ${DISPLAY_SIZE}px`,
          backgroundPosition: `${bgPosX}px 0px`,
        }}
      />
    </div>
  );
}
