export const FRAME_SIZE = 56;
export const DISPLAY_SIZE = 112; // 2x crisp pixel-art scale (within 100-130px)

export const ANIMATIONS = {
  idle: {
    src: './sprites/moose-idle.png',
    frames: 5,
    fps: 5,
    loop: true,
  },
  blink: {
    src: './sprites/moose-blink.png',
    frames: 3,
    fps: 10,
    loop: false,
  },
  excited: {
    src: './sprites/moose-excited.png',
    frames: 5,
    fps: 9,
    loop: false,
    repeat: 2,
  },
  happy: {
    src: './sprites/moose-happy.png',
    frames: 4,
    fps: 8,
    loop: false,
  },
  headTilt: {
    src: './sprites/moose-headTilt.png',
    frames: 4,
    fps: 6,
    loop: false,
  },
  wave: {
    src: './sprites/moose-wave.png',
    frames: 4,
    fps: 8,
    loop: false,
    repeat: 2,
  },
  surprised: {
    src: './sprites/moose-surprised.png',
    frames: 3,
    fps: 7,
    loop: false,
  },
  shake: {
    src: './sprites/moose-shake.png',
    frames: 4,
    fps: 10,
    loop: false,
    repeat: 2,
  },
};

export const PLAYFUL_REACTIONS = [
  'happy',
  'wave',
  'headTilt',
  'surprised',
  'shake',
  'excited',
];
