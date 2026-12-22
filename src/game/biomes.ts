import * as THREE from 'three';
import type { BiomeId } from './types';

export interface BiomeConfig {
  id: BiomeId;
  label: string;
  accentHex: string;
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  roadColor: THREE.Color;
  curbColor: THREE.Color;
  sideGroundColor: THREE.Color;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  sunColor: THREE.Color;
}

export const BIOME_ORDER: BiomeId[] = ['school', 'forest', 'home'];

/** Distance (in world units) spent in each biome before smoothly transitioning to the next */
export const BIOME_LENGTH = 135;

/** Length of the smooth visual transition window at the end of each biome */
export const BIOME_BLEND_WINDOW = 32;

export const BIOMES: Record<BiomeId, BiomeConfig> = {
  school: {
    id: 'school',
    label: 'Escola',
    accentHex: '#3B82F6',
    skyColor: new THREE.Color('#A7D8F5'),
    fogColor: new THREE.Color('#CBE6F7'),
    roadColor: new THREE.Color('#575E6B'),
    curbColor: new THREE.Color('#D7D2C8'),
    sideGroundColor: new THREE.Color('#CFC9BD'),
    hemiSkyColor: new THREE.Color('#D5EEFF'),
    hemiGroundColor: new THREE.Color('#7C766E'),
    sunColor: new THREE.Color('#FFF4DC'),
  },
  forest: {
    id: 'forest',
    label: 'Floresta',
    accentHex: '#22C55E',
    skyColor: new THREE.Color('#B4E2C5'),
    fogColor: new THREE.Color('#CBEAD6'),
    roadColor: new THREE.Color('#9C7552'),
    curbColor: new THREE.Color('#669E4E'),
    sideGroundColor: new THREE.Color('#558C42'),
    hemiSkyColor: new THREE.Color('#DCFAEA'),
    hemiGroundColor: new THREE.Color('#4B6A37'),
    sunColor: new THREE.Color('#FFF3C4'),
  },
  home: {
    id: 'home',
    label: 'Casa',
    accentHex: '#F59E0B',
    skyColor: new THREE.Color('#F5CEAA'),
    fogColor: new THREE.Color('#F7DEC5'),
    roadColor: new THREE.Color('#66626B'),
    curbColor: new THREE.Color('#DFCDB6'),
    sideGroundColor: new THREE.Color('#95A86E'),
    hemiSkyColor: new THREE.Color('#FFE4C4'),
    hemiGroundColor: new THREE.Color('#7B6654'),
    sunColor: new THREE.Color('#FFE0B2'),
  },
};

export interface BiomeBlendState {
  currentBiome: BiomeId;
  nextBiome: BiomeId;
  /** 0..1 blend factor into nextBiome (0 until entering the transition window) */
  blendAlpha: number;
  /** Biome to display on HUD */
  displayBiome: BiomeId;
}

export function evaluateBiomeAtDistance(distance: number): BiomeBlendState {
  const totalCycle = BIOME_LENGTH * BIOME_ORDER.length;
  const wrapped = ((distance % totalCycle) + totalCycle) % totalCycle;
  const index = Math.floor(wrapped / BIOME_LENGTH);
  const localDist = wrapped - index * BIOME_LENGTH;

  const currentBiome = BIOME_ORDER[index];
  const nextBiome = BIOME_ORDER[(index + 1) % BIOME_ORDER.length];

  const transitionStart = BIOME_LENGTH - BIOME_BLEND_WINDOW;
  let blendAlpha = 0;
  if (localDist > transitionStart) {
    const raw = (localDist - transitionStart) / BIOME_BLEND_WINDOW;
    blendAlpha = THREE.MathUtils.smoothstep(raw, 0, 1);
  }

  const displayBiome = blendAlpha >= 0.5 ? nextBiome : currentBiome;
  return { currentBiome, nextBiome, blendAlpha, displayBiome };
}
