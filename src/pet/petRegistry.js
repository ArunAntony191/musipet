export const PETS = {
  moose: {
    id: 'moose',
    name: 'Moose',
    subtitle: 'Pixel Moose with Headphones',
    icon: './sprites/tray-icon.png',
    frameSize: 56,
    displaySize: 112,
    animations: {
      idle: {
        label: 'Idle',
        src: './sprites/moose-idle.png',
        frames: 5,
        fps: 5,
        loop: true,
        selectable: true,
      },
      blink: {
        label: 'Blink',
        src: './sprites/moose-blink.png',
        frames: 3,
        fps: 10,
        loop: false,
        selectable: false,
      },
      walk: {
        label: 'Walk',
        src: './sprites/moose-walk.png',
        frames: 6,
        fps: 8,
        loop: true,
        selectable: true,
      },
      happy: {
        label: 'Happy',
        src: './sprites/moose-happy.png',
        frames: 4,
        fps: 8,
        loop: false,
        selectable: true,
      },
      excited: {
        label: 'Excited',
        src: './sprites/moose-excited.png',
        frames: 5,
        fps: 9,
        loop: false,
        repeat: 2,
        selectable: true,
      },
      wave: {
        label: 'Wave',
        src: './sprites/moose-wave.png',
        frames: 4,
        fps: 8,
        loop: false,
        repeat: 2,
        selectable: true,
      },
      headTilt: {
        label: 'Head Tilt',
        src: './sprites/moose-headTilt.png',
        frames: 4,
        fps: 6,
        loop: false,
        selectable: true,
      },
      surprised: {
        label: 'Surprised',
        src: './sprites/moose-surprised.png',
        frames: 3,
        fps: 7,
        loop: false,
        selectable: true,
      },
      shake: {
        label: 'Shake',
        src: './sprites/moose-shake.png',
        frames: 4,
        fps: 10,
        loop: false,
        repeat: 2,
        selectable: true,
      },
    },
    playfulReactions: [
      'happy',
      'wave',
      'headTilt',
      'surprised',
      'shake',
      'excited',
    ],
  },
};

export const DEFAULT_PET_ID = 'moose';

export function getPetConfig(petId = DEFAULT_PET_ID) {
  return PETS[petId] || PETS[DEFAULT_PET_ID];
}

export function getSelectableAnimations(petId = DEFAULT_PET_ID) {
  const pet = getPetConfig(petId);
  return Object.entries(pet.animations)
    .filter(([, def]) => def.selectable)
    .map(([id, def]) => ({ id, label: def.label }));
}
