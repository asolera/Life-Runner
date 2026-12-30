import * as THREE from 'three';
import type { BiomeId, CollectibleKind, ObstacleKind } from './types';

// Shared reusable materials to keep draw calls & shader compilation lean on mobile GPUs
export interface WorldMaterialLibrary {
  barkDark: THREE.MeshStandardMaterial;
  barkLight: THREE.MeshStandardMaterial;
  woodFence: THREE.MeshStandardMaterial;
  foliageDeep: THREE.MeshStandardMaterial;
  foliageBright: THREE.MeshStandardMaterial;
  foliageAutumn: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  pitVoid: THREE.MeshBasicMaterial;
  pitRim: THREE.MeshStandardMaterial;
  brickWall: THREE.MeshStandardMaterial;
  creamPlaster: THREE.MeshStandardMaterial;
  buildingSoftBlue: THREE.MeshStandardMaterial;
  buildingTerracotta: THREE.MeshStandardMaterial;
  awningRed: THREE.MeshStandardMaterial;
  hillGrass: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  darkMetal: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshStandardMaterial;
  windowWarm: THREE.MeshStandardMaterial;
  warningYellow: THREE.MeshStandardMaterial;
  warningStripe: THREE.MeshStandardMaterial;
  carGlass: THREE.MeshStandardMaterial;
  tireRubber: THREE.MeshStandardMaterial;
  wheelRim: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  taillight: THREE.MeshStandardMaterial;
  carColors: THREE.MeshStandardMaterial[];
  lettuceLeaf: THREE.MeshStandardMaterial;
  lettuceCore: THREE.MeshStandardMaterial;
  carrotOrange: THREE.MeshStandardMaterial;
  goldBroccoli: THREE.MeshStandardMaterial;
  strawberryRed: THREE.MeshStandardMaterial;
  strawberrySeed: THREE.MeshStandardMaterial;
  glowRingGreen: THREE.MeshBasicMaterial;
  glowRingOrange: THREE.MeshBasicMaterial;
  glowRingGold: THREE.MeshBasicMaterial;
  airBeamGold: THREE.MeshBasicMaterial;
  airGroundShadow: THREE.MeshBasicMaterial;
  airWingWhite: THREE.MeshBasicMaterial;
  boostPadBase: THREE.MeshStandardMaterial;
  boostBorder: THREE.MeshStandardMaterial;
  boostChevron: THREE.MeshBasicMaterial;
  catOrange: THREE.MeshStandardMaterial;
  catOrangeStripe: THREE.MeshStandardMaterial;
  catCream: THREE.MeshStandardMaterial;
  catBlack: THREE.MeshStandardMaterial;
  catEyeGreen: THREE.MeshStandardMaterial;
  catNosePink: THREE.MeshStandardMaterial;
  petEye: THREE.MeshStandardMaterial;
  flowerColors: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

export function createWorldMaterials(): WorldMaterialLibrary {
  const all: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    all.push(m);
    return m;
  };

  const lib: WorldMaterialLibrary = {
    barkDark: reg(new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.92 })),
    barkLight: reg(new THREE.MeshStandardMaterial({ color: 0x8a5f3b, roughness: 0.88 })),
    woodFence: reg(new THREE.MeshStandardMaterial({ color: 0x9c7248, roughness: 0.85 })),
    foliageDeep: reg(new THREE.MeshStandardMaterial({ color: 0x2f6d3a, roughness: 0.82 })),
    foliageBright: reg(new THREE.MeshStandardMaterial({ color: 0x4b9445, roughness: 0.78 })),
    foliageAutumn: reg(new THREE.MeshStandardMaterial({ color: 0xd9843b, roughness: 0.8 })),
    stone: reg(new THREE.MeshStandardMaterial({ color: 0x808488, roughness: 0.9 })),
    stoneDark: reg(new THREE.MeshStandardMaterial({ color: 0x585c62, roughness: 0.92 })),
    pitVoid: reg(new THREE.MeshBasicMaterial({ color: 0x0c0a0e })),
    pitRim: reg(new THREE.MeshStandardMaterial({ color: 0x3b332d, roughness: 0.95 })),
    brickWall: reg(new THREE.MeshStandardMaterial({ color: 0xb65d44, roughness: 0.86 })),
    creamPlaster: reg(new THREE.MeshStandardMaterial({ color: 0xebe0ce, roughness: 0.84 })),
    buildingSoftBlue: reg(new THREE.MeshStandardMaterial({ color: 0x9fb5c9, roughness: 0.86 })),
    buildingTerracotta: reg(new THREE.MeshStandardMaterial({ color: 0xd99c72, roughness: 0.85 })),
    awningRed: reg(new THREE.MeshStandardMaterial({ color: 0xc94a4a, roughness: 0.72 })),
    hillGrass: reg(new THREE.MeshStandardMaterial({ color: 0x3f7d41, roughness: 0.92 })),
    roofTile: reg(new THREE.MeshStandardMaterial({ color: 0xb54b35, roughness: 0.72 })),
    roofSlate: reg(new THREE.MeshStandardMaterial({ color: 0x4c5868, roughness: 0.7 })),
    darkMetal: reg(new THREE.MeshStandardMaterial({ color: 0x2d343b, roughness: 0.4, metalness: 0.65 })),
    lampGlow: reg(
      new THREE.MeshStandardMaterial({
        color: 0xfff2c2,
        emissive: 0xffd275,
        emissiveIntensity: 0.7,
        roughness: 0.2,
      }),
    ),
    windowWarm: reg(
      new THREE.MeshStandardMaterial({
        color: 0xffdf9e,
        emissive: 0xffb84d,
        emissiveIntensity: 0.45,
        roughness: 0.25,
      }),
    ),
    warningYellow: reg(new THREE.MeshStandardMaterial({ color: 0xf4b938, roughness: 0.45 })),
    warningStripe: reg(new THREE.MeshStandardMaterial({ color: 0x26262a, roughness: 0.55 })),
    carGlass: reg(new THREE.MeshStandardMaterial({ color: 0x2b3e52, roughness: 0.14, metalness: 0.35 })),
    tireRubber: reg(new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9 })),
    wheelRim: reg(new THREE.MeshStandardMaterial({ color: 0xd9dde2, roughness: 0.28, metalness: 0.7 })),
    headlight: reg(
      new THREE.MeshStandardMaterial({
        color: 0xfff8d6,
        emissive: 0xffe694,
        emissiveIntensity: 0.9,
        roughness: 0.15,
      }),
    ),
    taillight: reg(
      new THREE.MeshStandardMaterial({
        color: 0xe63946,
        emissive: 0xd62828,
        emissiveIntensity: 0.7,
        roughness: 0.25,
      }),
    ),
    carColors: [
      reg(new THREE.MeshStandardMaterial({ color: 0xd94848, roughness: 0.32, metalness: 0.25 })),
      reg(new THREE.MeshStandardMaterial({ color: 0x3b78c2, roughness: 0.32, metalness: 0.25 })),
      reg(new THREE.MeshStandardMaterial({ color: 0xe8a838, roughness: 0.34, metalness: 0.22 })),
      reg(new THREE.MeshStandardMaterial({ color: 0x3d9970, roughness: 0.34, metalness: 0.22 })),
      reg(new THREE.MeshStandardMaterial({ color: 0xeae6df, roughness: 0.35, metalness: 0.18 })),
    ],
    lettuceLeaf: reg(
      new THREE.MeshStandardMaterial({
        color: 0x67d256,
        emissive: 0x1a5e18,
        emissiveIntensity: 0.22,
        roughness: 0.52,
      }),
    ),
    lettuceCore: reg(new THREE.MeshStandardMaterial({ color: 0xc2f29b, roughness: 0.6 })),
    carrotOrange: reg(
      new THREE.MeshStandardMaterial({
        color: 0xff7b24,
        emissive: 0x802d00,
        emissiveIntensity: 0.24,
        roughness: 0.42,
      }),
    ),
    goldBroccoli: reg(
      new THREE.MeshStandardMaterial({
        color: 0xffd23f,
        emissive: 0xc47e00,
        emissiveIntensity: 0.42,
        roughness: 0.25,
        metalness: 0.55,
      }),
    ),
    strawberryRed: reg(
      new THREE.MeshStandardMaterial({
        color: 0xf43f5e,
        emissive: 0x9f1239,
        emissiveIntensity: 0.38,
        roughness: 0.28,
        metalness: 0.12,
      }),
    ),
    strawberrySeed: reg(new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.4 })),
    glowRingGreen: reg(
      new THREE.MeshBasicMaterial({
        color: 0x86efac,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    glowRingOrange: reg(
      new THREE.MeshBasicMaterial({
        color: 0xfdba74,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    glowRingGold: reg(
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    airBeamGold: reg(
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    airGroundShadow: reg(
      new THREE.MeshBasicMaterial({
        color: 0x161210,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    ),
    airWingWhite: reg(
      new THREE.MeshBasicMaterial({
        color: 0xfffbeb,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      }),
    ),
    boostPadBase: reg(
      new THREE.MeshStandardMaterial({
        color: 0x10283a,
        emissive: 0x0b4f6c,
        emissiveIntensity: 0.55,
        roughness: 0.35,
        metalness: 0.25,
      }),
    ),
    boostBorder: reg(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }),
    ),
    boostChevron: reg(
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.95,
      }),
    ),
    catOrange: reg(new THREE.MeshStandardMaterial({ color: 0xe88a34, roughness: 0.76 })),
    catOrangeStripe: reg(new THREE.MeshStandardMaterial({ color: 0xc25c1a, roughness: 0.82 })),
    catCream: reg(new THREE.MeshStandardMaterial({ color: 0xfaf6f0, roughness: 0.78 })),
    catBlack: reg(new THREE.MeshStandardMaterial({ color: 0x1b1b21, roughness: 0.58 })),
    catEyeGreen: reg(
      new THREE.MeshStandardMaterial({
        color: 0xc5e34b,
        emissive: 0x627c14,
        emissiveIntensity: 0.45,
        roughness: 0.18,
      }),
    ),
    catNosePink: reg(new THREE.MeshStandardMaterial({ color: 0xeba0a8, roughness: 0.45 })),
    petEye: reg(new THREE.MeshStandardMaterial({ color: 0x111115, roughness: 0.08, metalness: 0.15 })),
    flowerColors: [
      reg(new THREE.MeshStandardMaterial({ color: 0xf472b6, roughness: 0.6 })),
      reg(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 })),
      reg(new THREE.MeshStandardMaterial({ color: 0xa78bfa, roughness: 0.6 })),
      reg(new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.6 })),
    ],
    dispose: () => {
      all.forEach((m) => m.dispose());
    },
  };

  return lib;
}

export interface ObstacleEntity {
  group: THREE.Group;
  kind: ObstacleKind;
  lane: number;
  halfWidth: number;
  halfDepth: number;
  minY: number;
  maxY: number;
  isHole: boolean;
  /** True for Life's favorite orange sibling cat (Easter Egg: +30 pts + heart instead of Game Over!) */
  isFriendlyOrangeCat: boolean;
  triggered: boolean;
  /** Extra forward speed (units/sec toward player) for moving cars */
  extraSpeed: number;
  /** Optional animated child (cat tail) */
  animatedPart?: THREE.Object3D;
}

export interface CollectibleEntity {
  /** Root placed on the track at (x, 0, z) so ground shadows & beams stay locked to the road */
  group: THREE.Group;
  /** Floating container raised to baseY + bobbing offset */
  visualGroup: THREE.Group;
  /** Spinning food mesh inside visualGroup */
  spinGroup: THREE.Group;
  /** Optional rising shimmer rings along the vertical jump beam for airborne food */
  risingRings: THREE.Mesh[];
  /** Optional cute floating wings for airborne food */
  leftWing?: THREE.Mesh;
  rightWing?: THREE.Mesh;
  isAirborne: boolean;
  kind: CollectibleKind;
  points: number;
  lane: number;
  baseY: number;
  collected: boolean;
  phaseOffset: number;
}

export interface BoostPadEntity {
  group: THREE.Group;
  chevrons: THREE.Group[];
  lane: number;
  baseX: number;
  halfWidth: number;
  halfDepth: number;
  triggered: boolean;
}

// ============================================================================
// OBSTACLE BUILDERS (all composite 3-12 part meshes, bottom-center pivoted)
// ============================================================================

export function buildObstacle(
  kind: ObstacleKind,
  lane: number,
  biome: BiomeId,
  mats: WorldMaterialLibrary,
): ObstacleEntity {
  const group = new THREE.Group();
  let halfWidth = 0.82;
  let halfDepth = 0.55;
  let minY = 0;
  let maxY = 1.6;
  let isHole = false;
  let isFriendlyOrangeCat = false;
  let extraSpeed = 0;
  let animatedPart: THREE.Object3D | undefined;

  if (kind === 'low_log') {
    // Fallen forest log with bark ends, wood cut rings, and small side branch/moss
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 2.05, 12), mats.barkDark);
    log.rotation.z = Math.PI / 2;
    log.position.y = 0.36;
    log.castShadow = true;
    log.receiveShadow = true;
    group.add(log);

    const cutRingGeo = new THREE.CylinderGeometry(0.3, 0.3, 2.08, 10);
    const cutRing = new THREE.Mesh(cutRingGeo, mats.barkLight);
    cutRing.rotation.z = Math.PI / 2;
    cutRing.position.y = 0.36;
    group.add(cutRing);

    const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.45, 7), mats.barkDark);
    twig.position.set(0.55, 0.62, 0.08);
    twig.rotation.z = -0.5;
    twig.castShadow = true;
    group.add(twig);

    const moss = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mats.foliageBright);
    moss.scale.set(1.5, 0.45, 0.9);
    moss.position.set(-0.38, 0.66, -0.05);
    group.add(moss);

    halfWidth = 0.9;
    halfDepth = 0.42;
    minY = 0;
    maxY = 0.72; // Jumpable!
  } else if (kind === 'high_branch') {
    // Slide-under obstacle: leafy forest arch in forest, school/street barrier sign in urban biomes
    const isUrban = biome !== 'forest';
    const postMat = isUrban ? mats.darkMetal : mats.barkDark;

    [-1.04, 1.04].forEach((px) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.15, 8), postMat);
      post.position.set(px, 1.075, 0);
      post.castShadow = true;
      group.add(post);
    });

    if (isUrban) {
      // Striped urban overhead street barrier (clearly slide underneath!)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.56, 0.24), mats.warningYellow);
      bar.position.y = 1.44;
      bar.castShadow = true;
      group.add(bar);

      for (let i = -2; i <= 2; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.26), mats.warningStripe);
        stripe.position.set(i * 0.42, 1.44, 0);
        stripe.rotation.z = 0.35;
        group.add(stripe);
      }
    } else {
      // Low overarching leafy forest branch
      const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 2.25, 10), mats.barkDark);
      branch.rotation.z = Math.PI / 2;
      branch.position.y = 1.38;
      branch.castShadow = true;
      group.add(branch);

      const leafPositions = [
        [-0.65, 1.56, 0.08],
        [0, 1.62, -0.06],
        [0.62, 1.54, 0.06],
        [-0.25, 1.46, 0.15],
        [0.28, 1.48, -0.14],
      ];
      leafPositions.forEach(([lx, ly, lz], idx) => {
        const puff = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.36, 0),
          idx % 2 === 0 ? mats.foliageDeep : mats.foliageBright,
        );
        puff.scale.set(1.2, 0.78, 0.9);
        puff.position.set(lx, ly, lz);
        puff.castShadow = true;
        group.add(puff);
      });
    }

    halfWidth = 0.92;
    halfDepth = 0.38;
    minY = 0.88; // Standing bunny (top ~1.15) hits it; sliding bunny (top ~0.58) glides safely underneath!
    maxY = 2.15;
  } else if (kind === 'rock_stump') {
    if (biome === 'forest') {
      // Thick mossy tree stump + boulder (tall enough to dodge!)
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.72, 1.25, 10), mats.barkDark);
      stump.position.y = 0.625;
      stump.castShadow = true;
      stump.receiveShadow = true;
      group.add(stump);

      const topWood = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.06, 10), mats.barkLight);
      topWood.position.y = 1.26;
      group.add(topWood);

      const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), mats.stone);
      boulder.position.set(0.42, 0.45, 0.18);
      boulder.scale.set(1.0, 0.9, 1.0);
      boulder.castShadow = true;
      group.add(boulder);

      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), mats.foliageBright);
      bush.position.set(-0.36, 1.38, -0.05);
      bush.castShadow = true;
      group.add(bush);
    } else {
      // Cluster of large park boulders / concrete planter block
      const mainRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.84, 0), mats.stone);
      mainRock.scale.set(1.05, 1.2, 0.92);
      mainRock.position.set(0, 0.78, 0);
      mainRock.castShadow = true;
      mainRock.receiveShadow = true;
      group.add(mainRock);

      const sideRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), mats.stoneDark);
      sideRock.position.set(-0.52, 0.4, 0.25);
      sideRock.castShadow = true;
      group.add(sideRock);

      const topRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), mats.stoneDark);
      topRock.position.set(0.38, 1.22, -0.1);
      topRock.castShadow = true;
      group.add(topRock);
    }

    halfWidth = 0.78;
    halfDepth = 0.58;
    minY = 0;
    maxY = 1.85;
  } else if (kind === 'hole') {
    // Unmistakable recessed pit / gap on the track surface
    const rimOuter = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.08, 2.7), mats.pitRim);
    rimOuter.position.y = 0.02;
    rimOuter.receiveShadow = true;
    group.add(rimOuter);

    // Deep pitch-black void center slightly above road to avoid Z-fighting
    const voidPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 2.34), mats.pitVoid);
    voidPlane.rotation.x = -Math.PI / 2;
    voidPlane.position.y = 0.068;
    group.add(voidPlane);

    // Subtle warning pebbles / cracked edges along front & back lips
    [-1.25, 1.25].forEach((rz) => {
      const curbLip = new THREE.Mesh(
        new THREE.BoxGeometry(1.98, 0.09, 0.14),
        biome === 'forest' ? mats.barkDark : mats.warningYellow,
      );
      curbLip.position.set(0, 0.05, rz);
      group.add(curbLip);
    });

    halfWidth = 0.78;
    halfDepth = 1.1;
    minY = -2;
    maxY = 0.16;
    isHole = true;
  } else if (kind === 'car_static' || kind === 'car_moving') {
    // Stylized composite compact car (body, cabin, windshield, 4 wheels + rims, headlights/taillights)
    const bodyMat = mats.carColors[Math.floor(Math.random() * mats.carColors.length)];

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.68, 3.35), bodyMat);
    chassis.position.y = 0.62;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    group.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.62, 1.75), bodyMat);
    cabin.position.set(0, 1.22, -0.1);
    cabin.castShadow = true;
    group.add(cabin);

    // Front & rear windshields (car faces +Z toward bunny)
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.46, 1.82), mats.carGlass);
    windshield.position.set(0, 1.2, -0.1);
    group.add(windshield);

    const sideWindow = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.42, 1.38), mats.carGlass);
    sideWindow.position.set(0, 1.2, -0.1);
    group.add(sideWindow);

    // Bumpers
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.22, 0.22), mats.darkMetal);
    frontBumper.position.set(0, 0.36, 1.66);
    group.add(frontBumper);

    // Headlights facing player (+Z)
    [-0.6, 0.6].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), mats.headlight);
      hl.position.set(hx, 0.66, 1.68);
      group.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.08), mats.taillight);
      tl.position.set(hx, 0.68, -1.68);
      group.add(tl);
    });

    // 4 wheels with shiny rims
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.22, 12);
    const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10);
    [
      [-0.92, 0.34, 1.02],
      [0.92, 0.34, 1.02],
      [-0.92, 0.34, -1.02],
      [0.92, 0.34, -1.02],
    ].forEach(([wx, wy, wz]) => {
      const wheel = new THREE.Mesh(wheelGeo, mats.tireRubber);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, wy, wz);
      wheel.castShadow = true;
      group.add(wheel);

      const rim = new THREE.Mesh(rimGeo, mats.wheelRim);
      rim.rotation.z = Math.PI / 2;
      rim.position.set(wx, wy, wz);
      group.add(rim);
    });

    halfWidth = 0.88;
    halfDepth = 1.55;
    minY = 0;
    maxY = 1.95;
    extraSpeed = kind === 'car_moving' ? 5.8 : 0;
  } else if (kind === 'cat_orange' || kind === 'cat_tuxedo' || kind === 'cat_black') {
    // Life's 3 real sibling cats modeled after the user's photo:
    // 1. cat_orange: Ginger & white tabby (Life's favorite -> secret +30 pts + heart Easter Egg!)
    // 2. cat_black: Sleek solid black cat with bright yellow-green eyes
    // 3. cat_tuxedo: Black & white tuxedo cat with white chest/muzzle, white flank patch & black nose smudge
    isFriendlyOrangeCat = kind === 'cat_orange';
    const coatMat = kind === 'cat_orange' ? mats.catOrange : mats.catBlack;
    const whiteMat = mats.catCream;

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.56, 1.06), coatMat);
    body.position.set(0, 0.54, 0);
    body.castShadow = true;
    group.add(body);

    // Coat markings specific to each sibling cat
    if (kind === 'cat_orange') {
      // Ginger tabby stripes along back & flanks
      for (const sz of [-0.3, -0.02, 0.24]) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.16, 0.11), mats.catOrangeStripe);
        stripe.position.set(0, 0.74, sz);
        group.add(stripe);
      }
      // Large fluffy white bib/chest (just like the photo)
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.48, 0.26), whiteMat);
      chest.position.set(0, 0.46, 0.46);
      group.add(chest);
    } else if (kind === 'cat_tuxedo') {
      // White chest bib & distinctive white flank patch from the photo
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.24), whiteMat);
      chest.position.set(0, 0.47, 0.46);
      group.add(chest);

      const flankPatch = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.22, 0.34), whiteMat);
      flankPatch.position.set(0, 0.38, -0.08);
      group.add(flankPatch);
    }

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.5, 0.54), coatMat);
    head.position.set(0, 0.96, 0.38);
    head.castShadow = true;
    group.add(head);

    // Facial markings & nose matching each sibling cat
    if (kind === 'cat_orange') {
      // White lower face/cheeks + narrow white blaze between eyes + pink nose
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.12), whiteMat);
      muzzle.position.set(0, 0.85, 0.63);
      group.add(muzzle);

      const blaze = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.22, 0.08), whiteMat);
      blaze.position.set(0, 1.0, 0.64);
      group.add(blaze);

      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.06), mats.catNosePink);
      nose.position.set(0, 0.89, 0.7);
      group.add(nose);
    } else if (kind === 'cat_tuxedo') {
      // White muzzle/cheeks with the signature black nose smudge in the center!
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.12), whiteMat);
      muzzle.position.set(0, 0.85, 0.63);
      group.add(muzzle);

      const noseSmudge = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), mats.catBlack);
      noseSmudge.position.set(0, 0.88, 0.68);
      group.add(noseSmudge);
    } else {
      // Solid black cat: subtle sleek black muzzle & nose
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.1), mats.catBlack);
      muzzle.position.set(0, 0.86, 0.63);
      group.add(muzzle);
    }

    // Pointed triangular cat ears & expressive yellow-green eyes with dark pupils
    const earGeo = new THREE.ConeGeometry(0.13, 0.28, 4);
    [-0.19, 0.19].forEach((ex) => {
      const ear = new THREE.Mesh(earGeo, coatMat);
      ear.position.set(ex, 1.3, 0.38);
      ear.rotation.y = Math.PI / 4;
      group.add(ear);

      const iris = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.05), mats.catEyeGreen);
      iris.position.set(ex * 0.78, 1.0, 0.65);
      group.add(iris);

      const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.095, 0.06), mats.petEye);
      pupil.position.set(ex * 0.78, 1.0, 0.665);
      group.add(pupil);
    });

    // 4 legs (white socks on orange tabby & tuxedo; solid black on black cat)
    const legGeo = new THREE.BoxGeometry(0.16, 0.34, 0.18);
    const pawGeo = new THREE.BoxGeometry(0.17, 0.12, 0.22);
    [
      [-0.2, 0.17, 0.34],
      [0.2, 0.17, 0.34],
      [-0.2, 0.17, -0.34],
      [0.2, 0.17, -0.34],
    ].forEach(([lx, ly, lz]) => {
      const leg = new THREE.Mesh(legGeo, coatMat);
      leg.position.set(lx, ly, lz);
      leg.castShadow = true;
      group.add(leg);

      if (kind === 'cat_tuxedo' || kind === 'cat_orange') {
        const paw = new THREE.Mesh(pawGeo, whiteMat);
        paw.position.set(lx, 0.06, lz + 0.02);
        group.add(paw);
      }
    });

    // Upright swishing cat tail (banded stripes for the orange tabby!)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.74, -0.5);
    const tailBar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.74, 8), coatMat);
    tailBar.position.set(0, 0.35, -0.08);
    tailBar.rotation.x = -0.22;
    tailBar.castShadow = true;
    tailPivot.add(tailBar);

    if (kind === 'cat_orange') {
      for (const ty of [0.22, 0.44, 0.62]) {
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(0.072, 0.072, 0.09, 8),
          mats.catOrangeStripe,
        );
        band.position.set(0, ty, -0.08 + (0.35 - ty) * 0.22);
        band.rotation.x = -0.22;
        tailPivot.add(band);
      }
    }

    group.add(tailPivot);
    animatedPart = tailPivot;

    halfWidth = 0.64;
    halfDepth = 0.64;
    minY = 0;
    maxY = 1.5;
  }

  return {
    group,
    kind,
    lane,
    halfWidth,
    halfDepth,
    minY,
    maxY,
    isHole,
    isFriendlyOrangeCat,
    triggered: false,
    extraSpeed,
    animatedPart,
  };
}

// ============================================================================
// COLLECTIBLE BUILDERS (Lettuce +5, Carrot +10, Golden Broccoli / Strawberry +25)
// ============================================================================

export function buildCollectible(
  kind: CollectibleKind,
  lane: number,
  baseY: number,
  mats: WorldMaterialLibrary,
): CollectibleEntity {
  const group = new THREE.Group();
  const visualGroup = new THREE.Group();
  const spinGroup = new THREE.Group();
  visualGroup.add(spinGroup);
  group.add(visualGroup);

  const isAirborne = baseY >= 1.25;
  const risingRings: THREE.Mesh[] = [];
  let leftWing: THREE.Mesh | undefined;
  let rightWing: THREE.Mesh | undefined;

  let points = 5;
  let ringMat = mats.glowRingGreen;

  if (kind === 'lettuce') {
    points = 5;
    ringMat = mats.glowRingGreen;

    // Layered crisp lettuce head with ruffled outer leaves
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), mats.lettuceCore);
    spinGroup.add(core);

    const leafGeo = new THREE.SphereGeometry(0.22, 10, 8);
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(leafGeo, mats.lettuceLeaf);
      leaf.scale.set(1.2, 0.95, 0.45);
      leaf.position.set(Math.cos(angle) * 0.18, Math.sin(angle * 2) * 0.06, Math.sin(angle) * 0.18);
      leaf.rotation.y = -angle;
      leaf.rotation.x = 0.35;
      leaf.castShadow = true;
      spinGroup.add(leaf);
    }
  } else if (kind === 'carrot') {
    points = 10;
    ringMat = mats.glowRingOrange;

    // Tapered vibrant orange carrot with leafy green top plume
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 10), mats.carrotOrange);
    body.rotation.x = Math.PI;
    body.rotation.z = 0.25;
    body.castShadow = true;
    spinGroup.add(body);

    const topGroup = new THREE.Group();
    topGroup.position.set(-0.08, 0.36, 0);
    topGroup.rotation.z = 0.25;
    for (let i = 0; i < 3; i++) {
      const frond = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 6), mats.foliageBright);
      frond.position.set((i - 1) * 0.08, 0.12, i === 1 ? 0.05 : -0.03);
      frond.rotation.z = (i - 1) * -0.35;
      topGroup.add(frond);
    }
    spinGroup.add(topGroup);
  } else if (kind === 'golden_broccoli') {
    points = 25;
    ringMat = mats.glowRingGold;

    // Radiant golden broccoli floret cluster
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.44, 8), mats.lettuceLeaf);
    stalk.position.y = -0.15;
    spinGroup.add(stalk);

    const crownOffsets = [
      [0, 0.22, 0, 0.24],
      [-0.19, 0.13, 0.09, 0.18],
      [0.19, 0.13, 0.09, 0.18],
      [0, 0.14, -0.17, 0.18],
      [0.11, 0.23, -0.06, 0.16],
    ];
    for (const [cx, cy, cz, r] of crownOffsets) {
      const floret = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mats.goldBroccoli);
      floret.position.set(cx, cy, cz);
      floret.castShadow = true;
      spinGroup.add(floret);
    }
  } else {
    points = 25;
    ringMat = mats.glowRingGold;

    // Shiny ruby strawberry with golden seeds & green leafy calyx
    const berry = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.6, 12), mats.strawberryRed);
    berry.rotation.x = Math.PI;
    berry.castShadow = true;
    spinGroup.add(berry);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), mats.strawberryRed);
    cap.scale.set(1, 0.55, 1);
    cap.position.y = 0.21;
    spinGroup.add(cap);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.24, 5), mats.foliageBright);
      leaf.position.set(Math.cos(a) * 0.13, 0.36, Math.sin(a) * 0.13);
      leaf.rotation.z = -Math.cos(a) * 0.9;
      leaf.rotation.x = Math.sin(a) * 0.9;
      spinGroup.add(leaf);
    }

    const seedGeo = new THREE.SphereGeometry(0.032, 6, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const seed = new THREE.Mesh(seedGeo, mats.strawberrySeed);
      seed.position.set(Math.cos(a) * 0.23, 0.04 + (i % 2) * 0.1, Math.sin(a) * 0.23);
      spinGroup.add(seed);
    }
  }

  // Always place a clear ground reference directly on the road (y = 0.04) so height is immediately legible!
  const groundShadow = new THREE.Mesh(
    new THREE.CircleGeometry(isAirborne ? 0.36 : 0.34, 16),
    mats.airGroundShadow,
  );
  groundShadow.rotation.x = -Math.PI / 2;
  groundShadow.position.y = 0.038;
  group.add(groundShadow);

  const groundRing = new THREE.Mesh(
    new THREE.RingGeometry(isAirborne ? 0.44 : 0.35, isAirborne ? 0.6 : 0.46, 22),
    ringMat,
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.045;
  group.add(groundRing);

  if (isAirborne) {
    // Unmistakable visual height cues for floating jump-to-collect food:
    // 1. Slender translucent golden vertical light pillar from road up to the floating food
    const beamHeight = Math.max(0.8, baseY - 0.32);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.32, beamHeight, 12, 1, true),
      mats.airBeamGold,
    );
    beam.position.y = 0.05 + beamHeight * 0.5;
    group.add(beam);

    // 2. Two animated upward-rising golden shimmer rings climbing the light beam (signals "JUMP UP!")
    const ringGeo = new THREE.TorusGeometry(0.32, 0.032, 6, 18);
    for (let i = 0; i < 2; i++) {
      const rMesh = new THREE.Mesh(ringGeo, ringMat);
      rMesh.rotation.x = Math.PI / 2;
      rMesh.position.y = 0.2 + i * (beamHeight * 0.5);
      group.add(rMesh);
      risingRings.push(rMesh);
    }

    // 3. Tilted luminous halo + cute fluttering little wings flanking the floating food!
    const airHalo = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.035, 8, 22), ringMat);
    airHalo.rotation.x = Math.PI / 2.6;
    visualGroup.add(airHalo);

    const wingGeo = new THREE.BoxGeometry(0.36, 0.14, 0.04);
    leftWing = new THREE.Mesh(wingGeo, mats.airWingWhite);
    leftWing.position.set(-0.52, 0.06, 0);
    leftWing.rotation.z = 0.25;
    visualGroup.add(leftWing);

    rightWing = new THREE.Mesh(wingGeo, mats.airWingWhite);
    rightWing.position.set(0.52, 0.06, 0);
    rightWing.rotation.z = -0.25;
    visualGroup.add(rightWing);
  }

  visualGroup.position.y = baseY;

  return {
    group,
    visualGroup,
    spinGroup,
    risingRings,
    leftWing,
    rightWing,
    isAirborne,
    kind,
    points,
    lane,
    baseY,
    collected: false,
    phaseOffset: Math.random() * Math.PI * 2,
  };
}

// ============================================================================
// SPEED BOOST PAD BUILDER (Glowing lane strip with animated >>> chevrons)
// ============================================================================

const _boostPadGeo = new THREE.BoxGeometry(1.86, 0.06, 3.85);
const _boostRailGeo = new THREE.BoxGeometry(0.11, 0.09, 3.9);
const _boostArmGeo = new THREE.BoxGeometry(0.68, 0.03, 0.22);

export function buildBoostPad(
  lane: number,
  laneWidth: number,
  mats: WorldMaterialLibrary,
): BoostPadEntity {
  const group = new THREE.Group();

  // Flush track base strip
  const pad = new THREE.Mesh(_boostPadGeo, mats.boostPadBase);
  pad.position.y = 0.032;
  pad.receiveShadow = true;
  group.add(pad);

  // Glowing side rails framing the boost strip
  [-0.92, 0.92].forEach((rx) => {
    const rail = new THREE.Mesh(_boostRailGeo, mats.boostBorder);
    rail.position.set(rx, 0.048, 0);
    group.add(rail);
  });

  // 3 forward-pointing chevrons (>>> pointing toward -Z) that pulse in sequence!
  const chevrons: THREE.Group[] = [];

  for (let i = 0; i < 3; i++) {
    const chev = new THREE.Group();
    const leftArm = new THREE.Mesh(_boostArmGeo, mats.boostChevron);
    leftArm.position.set(-0.26, 0, 0.16);
    leftArm.rotation.y = 0.62;
    chev.add(leftArm);

    const rightArm = new THREE.Mesh(_boostArmGeo, mats.boostChevron);
    rightArm.position.set(0.26, 0, 0.16);
    rightArm.rotation.y = -0.62;
    chev.add(rightArm);

    chev.position.set(0, 0.075, 1.15 - i * 1.15);
    group.add(chev);
    chevrons.push(chev);
  }

  return {
    group,
    chevrons,
    lane,
    baseX: lane * laneWidth,
    halfWidth: 0.88,
    halfDepth: 1.85,
    triggered: false,
  };
}

// ============================================================================
// BIOME SCENERY PROP BUILDERS (School / Forest / Neighborhood Home)
// ============================================================================

export function buildSchoolGateArch(mats: WorldMaterialLibrary): THREE.Group {
  const arch = new THREE.Group();

  // Brick pillars on both sides of the 3-lane track
  [-4.6, 4.6].forEach((px) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 4.4, 1.1), mats.brickWall);
    pillar.position.set(px, 2.2, 0);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    arch.add(pillar);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 1.3), mats.creamPlaster);
    cap.position.set(px, 4.5, 0);
    arch.add(cap);
  });

  // Overhead wrought-iron school archway beam
  const beam = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.48, 0.4), mats.darkMetal);
  beam.position.set(0, 4.2, 0);
  beam.castShadow = true;
  arch.add(beam);

  const plaque = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.72, 0.28), mats.creamPlaster);
  plaque.position.set(0, 4.65, 0);
  arch.add(plaque);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 0.34), mats.brickWall);
  trim.position.set(0, 4.65, 0);
  arch.add(trim);

  return arch;
}

export function buildSceneryProp(biome: BiomeId, side: -1 | 1, mats: WorldMaterialLibrary): THREE.Group {
  const group = new THREE.Group();
  const r = Math.random();

  if (biome === 'school') {
    if (r < 0.32) {
      // Low brick school perimeter wall + iron fence bars
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.35, 5.2), mats.brickWall);
      wall.position.set(0, 0.675, 0);
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.18, 5.3), mats.creamPlaster);
      cap.position.set(0, 1.42, 0);
      group.add(cap);

      for (let z = -2.0; z <= 2.0; z += 0.8) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), mats.darkMetal);
        bar.position.set(0, 1.9, z);
        group.add(bar);
      }
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 5.1), mats.darkMetal);
      topRail.position.set(0, 2.34, 0);
      group.add(topRail);
    } else if (r < 0.58) {
      // Street lamp post + cozy sidewalk wooden park bench & planter bush
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8), mats.darkMetal);
      pole.position.set(0, 2.2, 0);
      pole.castShadow = true;
      group.add(pole);

      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.1, 0.1), mats.darkMetal);
      arm.position.set(-side * 0.52, 4.35, 0);
      group.add(arm);

      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mats.lampGlow);
      lamp.position.set(-side * 1.0, 4.18, 0);
      group.add(lamp);

      // Wooden sidewalk bench next to the lamppost
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 1.85), mats.woodFence);
      seat.position.set(side * 0.48, 0.48, 1.55);
      seat.castShadow = true;
      group.add(seat);

      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.85), mats.woodFence);
      backrest.position.set(side * 0.72, 0.72, 1.55);
      group.add(backrest);

      [-0.72, 0.72].forEach((bz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.1), mats.darkMetal);
        leg.position.set(side * 0.48, 0.225, 1.55 + bz);
        group.add(leg);
      });
    } else if (r < 0.82) {
      // Sidewalk planter street tree + flowering shrub
      const planter = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.42, 1.4), mats.creamPlaster);
      planter.position.y = 0.21;
      planter.receiveShadow = true;
      group.add(planter);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 2.1, 8), mats.barkDark);
      trunk.position.y = 1.25;
      trunk.castShadow = true;
      group.add(trunk);

      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), mats.foliageBright);
      crown1.position.set(0, 2.85, 0);
      crown1.castShadow = true;
      group.add(crown1);

      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.78, 0), mats.foliageDeep);
      crown2.position.set(side * 0.45, 2.55, 0.35);
      group.add(crown2);

      const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.58, 0), mats.foliageDeep);
      shrub.position.set(side * 0.2, 0.42, -1.65);
      group.add(shrub);
    } else {
      // School classroom wing facade set back behind the wall
      const building = new THREE.Mesh(new THREE.BoxGeometry(4.6, 4.8, 6.2), mats.creamPlaster);
      building.position.set(side * 3.4, 2.4, 0);
      building.castShadow = true;
      building.receiveShadow = true;
      group.add(building);

      const roofBand = new THREE.Mesh(new THREE.BoxGeometry(4.9, 0.45, 6.5), mats.brickWall);
      roofBand.position.set(side * 3.4, 4.95, 0);
      group.add(roofBand);

      for (let wz = -1.8; wz <= 1.8; wz += 1.8) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.1, 1.05), mats.windowWarm);
        win.position.set(side * 1.08, 3.05, wz);
        group.add(win);
      }
    }
  } else if (biome === 'forest') {
    if (r < 0.38) {
      // Tall layered pine tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 1.9, 8), mats.barkDark);
      trunk.position.y = 0.95;
      trunk.castShadow = true;
      group.add(trunk);

      const tiers = [
        [1.55, 2.1, 2.3],
        [1.2, 1.85, 3.35],
        [0.82, 1.5, 4.35],
      ];
      tiers.forEach(([rad, h, y], idx) => {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(rad, h, 8),
          idx % 2 === 0 ? mats.foliageDeep : mats.foliageBright,
        );
        cone.position.y = y;
        cone.castShadow = true;
        group.add(cone);
      });
    } else if (r < 0.64) {
      // Leafy garden / oak tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 2.4, 8), mats.barkLight);
      trunk.position.y = 1.2;
      trunk.castShadow = true;
      group.add(trunk);

      const mainCanopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), mats.foliageBright);
      mainCanopy.position.set(0, 3.2, 0);
      mainCanopy.castShadow = true;
      group.add(mainCanopy);

      const subCanopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 0), mats.foliageDeep);
      subCanopy.position.set(side * 0.7, 2.7, -0.5);
      group.add(subCanopy);
    } else if (r < 0.84) {
      // Rustic wooden split-rail fence + wildflowers
      [-1.8, 0, 1.8].forEach((fz) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.15, 0.18), mats.woodFence);
        post.position.set(0, 0.575, fz);
        post.castShadow = true;
        group.add(post);
      });
      [0.45, 0.88].forEach((ry) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 4.2), mats.woodFence);
        rail.position.set(0, ry, 0);
        group.add(rail);
      });

      const flowerMat = mats.flowerColors[Math.floor(Math.random() * mats.flowerColors.length)];
      for (let i = 0; i < 4; i++) {
        const flower = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), flowerMat);
        flower.position.set(-side * 0.35 + (Math.random() - 0.5) * 0.25, 0.22, (i - 1.5) * 0.9);
        group.add(flower);
      }
    } else {
      // Flowering garden bush + mossy stone
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), mats.foliageBright);
      bush.scale.set(1.2, 0.85, 1.15);
      bush.position.y = 0.65;
      bush.castShadow = true;
      group.add(bush);

      const flowerMat = mats.flowerColors[Math.floor(Math.random() * mats.flowerColors.length)];
      for (let i = 0; i < 5; i++) {
        const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), flowerMat);
        bloom.position.set(
          (Math.random() - 0.5) * 1.1,
          0.7 + Math.random() * 0.5,
          (Math.random() - 0.5) * 1.0,
        );
        group.add(bloom);
      }
    }
  } else {
    // BIOME: HOME (Cozy golden-hour residential neighborhood!)
    if (r < 0.38) {
      // Cozy residential house with pitched roof, glowing window & front garden wall
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.2, 5.2), mats.creamPlaster);
      wall.position.set(0, 0.6, 0);
      wall.castShadow = true;
      group.add(wall);

      const gate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.25, 1.6), mats.woodFence);
      gate.position.set(0, 0.625, 0);
      group.add(gate);

      const houseBody = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.3, 4.6), mats.creamPlaster);
      houseBody.position.set(side * 3.5, 1.65, 0);
      houseBody.castShadow = true;
      houseBody.receiveShadow = true;
      group.add(houseBody);

      const roofMat = Math.random() < 0.6 ? mats.roofTile : mats.roofSlate;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.55, 2.0, 4), roofMat);
      roof.position.set(side * 3.5, 4.25, 0);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      group.add(roof);

      const win = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 1.1), mats.windowWarm);
      win.position.set(side * 1.38, 1.9, 0.9);
      group.add(win);

      const door = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.75, 0.95), mats.barkDark);
      door.position.set(side * 1.38, 0.9, -0.95);
      group.add(door);
    } else if (r < 0.68) {
      // Tree-lined residential street tree (mix of golden-warm & lush foliage)
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 2.2, 8), mats.barkDark);
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      group.add(trunk);

      const canopyMat = Math.random() < 0.4 ? mats.foliageAutumn : mats.foliageBright;
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.25, 0), canopyMat);
      crown.position.y = 2.9;
      crown.castShadow = true;
      group.add(crown);

      const hedge = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 2.8), mats.foliageDeep);
      hedge.position.set(side * 0.45, 0.36, 0);
      hedge.castShadow = true;
      group.add(hedge);
    } else {
      // Warm residential street lantern + wooden mailbox
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.6, 8), mats.darkMetal);
      pole.position.y = 1.8;
      pole.castShadow = true;
      group.add(pole);

      const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 6), mats.lampGlow);
      lantern.position.y = 3.72;
      group.add(lantern);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.05, 6), mats.woodFence);
      post.position.set(side * 0.35, 0.525, 1.2);
      group.add(post);

      const box = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, 0.48), mats.brickWall);
      box.position.set(side * 0.35, 1.12, 1.2);
      box.castShadow = true;
      group.add(box);

      // Cozy flower bush beside the lantern
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), mats.foliageBright);
      bush.position.set(side * 0.42, 0.45, -1.35);
      group.add(bush);
    }
  }

  return group;
}

/**
 * Outer widescreen backdrop scenery layer (spawned at x = ±12..24) so desktop monitors
 * show lush layered neighborhoods, city/school skylines, rolling forest hills, and pine groves
 * rather than empty ground beyond the roadside!
 */
export function buildBackdropSceneryProp(
  biome: BiomeId,
  side: -1 | 1,
  mats: WorldMaterialLibrary,
): THREE.Group {
  const group = new THREE.Group();
  const r = Math.random();

  if (biome === 'school') {
    if (r < 0.42) {
      // Multi-story urban school / neighborhood apartment block with glowing windows
      const h = 6.2 + Math.random() * 4.5;
      const w = 5.4 + Math.random() * 2.2;
      const d = 6.0 + Math.random() * 2.4;
      const wallMat =
        Math.random() < 0.36
          ? mats.creamPlaster
          : Math.random() < 0.5
            ? mats.buildingSoftBlue
            : mats.buildingTerracotta;

      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      body.position.set(0, h * 0.5, 0);
      group.add(body);

      const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.42, d + 0.35), mats.roofSlate);
      roofTrim.position.set(0, h + 0.2, 0);
      group.add(roofTrim);

      // Warm lit windows facing the road
      const faceX = -side * (w * 0.5 + 0.05);
      const floors = Math.floor(h / 2.2);
      for (let f = 0; f < floors; f++) {
        for (const wz of [-1.6, 0, 1.6]) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.92), mats.windowWarm);
          win.position.set(faceX, 1.8 + f * 2.1, wz);
          group.add(win);
        }
      }
    } else if (r < 0.72) {
      // School courtyard / urban park grove with trees & warm lamp
      for (let i = 0; i < 3; i++) {
        const ox = (i - 1) * 2.3;
        const oz = (i % 2 === 0 ? -1.4 : 1.5);
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.3, 7), mats.barkDark);
        trunk.position.set(ox, 1.15, oz);
        group.add(trunk);

        const canopy = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.45 + (i % 2) * 0.25, 0),
          i === 1 ? mats.foliageDeep : mats.foliageBright,
        );
        canopy.position.set(ox, 3.1, oz);
        group.add(canopy);
      }

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.2, 6), mats.darkMetal);
      pole.position.set(-side * 1.4, 2.1, 0);
      group.add(pole);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), mats.lampGlow);
      bulb.position.set(-side * 1.4, 4.3, 0);
      group.add(bulb);
    } else {
      // Brick campus pavilion / neighborhood corner shop with awning
      const body = new THREE.Mesh(new THREE.BoxGeometry(5.6, 4.2, 6.4), mats.brickWall);
      body.position.set(0, 2.1, 0);
      group.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.45, 6.8), mats.creamPlaster);
      roof.position.set(0, 4.4, 0);
      group.add(roof);

      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 4.8), mats.awningRed);
      awning.position.set(-side * 3.1, 2.7, 0);
      awning.rotation.z = side * 0.25;
      group.add(awning);

      for (const wz of [-1.5, 1.5]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.25, 1.4), mats.windowWarm);
        win.position.set(-side * 2.84, 1.75, wz);
        group.add(win);
      }
    }
  } else if (biome === 'forest') {
    if (r < 0.48) {
      // Lush dense pine cluster + grassy forest mound
      const mound = new THREE.Mesh(new THREE.SphereGeometry(3.8, 10, 7), mats.hillGrass);
      mound.scale.set(1.3, 0.42, 1.4);
      mound.position.set(0, 0.3, 0);
      group.add(mound);

      const offsets = [
        [-1.8, -1.4, 1.15],
        [1.4, -0.4, 1.35],
        [-0.3, 1.9, 1.0],
      ];
      offsets.forEach(([ox, oz, sc], idx) => {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * sc, 0.34 * sc, 2.1 * sc, 7), mats.barkDark);
        trunk.position.set(ox, 1.05 * sc, oz);
        group.add(trunk);

        const c1 = new THREE.Mesh(
          new THREE.ConeGeometry(1.75 * sc, 2.5 * sc, 7),
          idx % 2 === 0 ? mats.foliageDeep : mats.foliageBright,
        );
        c1.position.set(ox, 2.6 * sc, oz);
        group.add(c1);

        const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.25 * sc, 2.1 * sc, 7), mats.foliageBright);
        c2.position.set(ox, 4.0 * sc, oz);
        group.add(c2);
      });
    } else if (r < 0.8) {
      // Rolling meadow hillock with broad oak trees, mossy boulders & wildflowers
      const hill = new THREE.Mesh(new THREE.SphereGeometry(4.4, 10, 7), mats.hillGrass);
      hill.scale.set(1.4, 0.5, 1.5);
      hill.position.set(side * 1.2, 0.5, 0);
      group.add(hill);

      for (const [ox, oz] of [
        [-1.2, -1.6],
        [1.1, 1.2],
      ]) {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.38, 2.8, 7), mats.barkLight);
        trunk.position.set(ox, 1.8, oz);
        group.add(trunk);

        const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.9, 0), mats.foliageBright);
        crown.position.set(ox, 4.1, oz);
        group.add(crown);
      }

      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), mats.stone);
      rock.scale.set(1.2, 0.75, 1.0);
      rock.position.set(-side * 2.1, 0.55, 0.6);
      group.add(rock);
    } else {
      // Cozy woodland log cabin peeking between trees with warm lit window!
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(4.4, 2.8, 4.8), mats.barkLight);
      cabin.position.set(0, 1.4, 0);
      group.add(cabin);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.7, 2.0, 4), mats.barkDark);
      roof.position.set(0, 3.75, 0);
      roof.rotation.y = Math.PI / 4;
      group.add(roof);

      const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 1.0), mats.windowWarm);
      win.position.set(-side * 2.24, 1.5, 0.4);
      group.add(win);

      const pineTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 2.0, 7), mats.barkDark);
      pineTrunk.position.set(-side * 1.2, 1.0, -3.1);
      group.add(pineTrunk);
      const pineTop = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 7), mats.foliageDeep);
      pineTop.position.set(-side * 1.2, 3.1, -3.1);
      group.add(pineTop);
    }
  } else {
    // BIOME: HOME (Layered cozy neighborhood background!)
    if (r < 0.52) {
      // Second-row cozy residential house with pitched roof, chimney, warm windows & garden tree
      const bodyMat = Math.random() < 0.45 ? mats.creamPlaster : Math.random() < 0.5 ? mats.buildingTerracotta : mats.buildingSoftBlue;
      const house = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.8, 5.2), bodyMat);
      house.position.set(0, 1.9, 0);
      group.add(house);

      const roofMat = Math.random() < 0.55 ? mats.roofTile : mats.roofSlate;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.0, 2.3, 4), roofMat);
      roof.position.set(0, 4.9, 0);
      roof.rotation.y = Math.PI / 4;
      group.add(roof);

      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.4, 0.65), mats.brickWall);
      chimney.position.set(side * 1.1, 5.2, -1.0);
      group.add(chimney);

      for (const wz of [-1.1, 1.1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 1.0), mats.windowWarm);
        win.position.set(-side * 2.44, 2.2, wz);
        group.add(win);
      }

      // Backyard shade tree
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.2, 7), mats.barkDark);
      trunk.position.set(-side * 1.5, 1.1, 3.5);
      group.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.45, 0),
        Math.random() < 0.45 ? mats.foliageAutumn : mats.foliageBright,
      );
      crown.position.set(-side * 1.5, 3.0, 3.5);
      group.add(crown);
    } else if (r < 0.8) {
      // Neighborhood pocket park with trees, warm lantern & flowering hedges
      const mound = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 6), mats.hillGrass);
      mound.scale.set(1.2, 0.3, 1.4);
      mound.position.set(0, 0.15, 0);
      group.add(mound);

      for (let i = 0; i < 2; i++) {
        const ox = i === 0 ? -1.1 : 1.5;
        const oz = i === 0 ? -1.5 : 1.4;
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 2.4, 7), mats.barkDark);
        trunk.position.set(ox, 1.2, oz);
        group.add(trunk);
        const canopy = new THREE.Mesh(
          new THREE.DodecahedronGeometry(1.55, 0),
          i === 0 ? mats.foliageAutumn : mats.foliageBright,
        );
        canopy.position.set(ox, 3.2, oz);
        group.add(canopy);
      }

      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.8, 6), mats.darkMetal);
      pole.position.set(-side * 1.6, 1.9, 0.2);
      group.add(pole);
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.42, 6), mats.lampGlow);
      lamp.position.set(-side * 1.6, 3.92, 0.2);
      group.add(lamp);
    } else {
      // Cozy neighborhood corner cafe/bakery with red awning & glowing windows
      const shop = new THREE.Mesh(new THREE.BoxGeometry(5.0, 4.0, 5.6), mats.creamPlaster);
      shop.position.set(0, 2.0, 0);
      group.add(shop);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.5, 6.0), mats.roofTile);
      roof.position.set(0, 4.2, 0);
      group.add(roof);

      const awning = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, 4.4), mats.awningRed);
      awning.position.set(-side * 2.85, 2.45, 0);
      awning.rotation.z = side * 0.26;
      group.add(awning);

      for (const wz of [-1.2, 1.2]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.15, 1.35), mats.windowWarm);
        win.position.set(-side * 2.54, 1.55, wz);
        group.add(win);
      }
    }
  }

  return group;
}
