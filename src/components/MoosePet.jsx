import React, { useEffect } from 'react';
import { getPetConfig, DEFAULT_PET_ID } from '../pet/petRegistry';

export default function MoosePet({
  petId = DEFAULT_PET_ID,
  animationState,
  frame,
  flipX = false,
  isDragging,
  pointerHandlers,
}) {
  const pet = getPetConfig(petId);
  const def = pet.animations[animationState] || pet.animations.idle;
  const displaySize = pet.displaySize;
  const safeFrame = Math.min(frame, def.frames - 1);
  const bgWidth = def.frames * displaySize;
  const bgPosX = -(safeFrame * displaySize);

  // Preload sprite sheets once per pet so transitions never flicker
  useEffect(() => {
    Object.values(pet.animations).forEach((anim) => {
      const img = new Image();
      img.src = anim.src;
    });
  }, [pet]);

  return (
    <div
      className={`pet-hit-area ${isDragging ? 'dragging' : ''}`}
      {...pointerHandlers}
      role="button"
      aria-label={`MusiPet ${pet.name}`}
      tabIndex={0}
    >
      <div
        className="moose-sprite"
        style={{
          width: `${displaySize}px`,
          height: `${displaySize}px`,
          backgroundImage: `url(${def.src})`,
          backgroundSize: `${bgWidth}px ${displaySize}px`,
          backgroundPosition: `${bgPosX}px 0px`,
          transform: flipX ? 'scaleX(-1)' : 'none',
        }}
      />
    </div>
  );
}
