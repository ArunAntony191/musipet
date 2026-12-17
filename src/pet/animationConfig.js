import { getPetConfig, DEFAULT_PET_ID } from './petRegistry';

const defaultPet = getPetConfig(DEFAULT_PET_ID);

export const FRAME_SIZE = defaultPet.frameSize;
export const DISPLAY_SIZE = defaultPet.displaySize;
export const ANIMATIONS = defaultPet.animations;
export const PLAYFUL_REACTIONS = defaultPet.playfulReactions;
