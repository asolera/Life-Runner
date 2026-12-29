import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BiomeId, ObstacleKind } from '../game/types';
import type { ObstacleEntity, WorldMaterialLibrary } from '../game/worldModels';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';
import type { V2FoliageLibrary } from './v2Foliage';

/**
 * V2 Pre-Sculpted Organic Obstacles & Creatures Suite
 * Applies `threejs-object-sculptor`, `threejs-procedural-creatures`, and `threejs-procedural-geometry`:
 * - Sculpted organic sibling cats (lathed torso, rounded cranium/cheeks, cupped ears with inner pinna,
 *   tapered limbs + rounded paws, glossy feline eyes, and articulated parallel-transport S-curve tail)
 * - Gnarled curved fallen logs with bark fluting, forked twigs, moss cushions & woodland shelf mushrooms
 * - Root-flared ancient forest stumps & multi-octave displaced stratified granite park boulders
 * - Irregular fractured pothole craters with stepped recessed walls, crumbled debris & lathed safety cones
 * - Beveled rounded overhead streetwork barriers with riveted hazard chevron plate & glowing amber beacons,
 *   plus continuous arched gnarled woodland branches draped with feathered botanical foliage cards
 * - Sculpted rustic forest split-rail fences with tapered gnarled cedar posts & curved rails
 * All geometries are pre-sculpted & pre-merged by material once during V2 async loading for 60fps desktop perf.
 */

export interface V2ObstacleAssetLibrary {
  // Dedicated V2 obstacle PBR materials
  hazardSignMat: THREE.MeshStandardMaterial;
  coneOrangeMat: THREE.MeshStandardMaterial;
  coneReflectWhiteMat: THREE.MeshStandardMaterial;
  mushroomMat: THREE.MeshStandardMaterial;
  eyeCatchlightMat: THREE.MeshBasicMaterial;

  // Low fallen log (4 merged slots)
  logBarkGeo: THREE.BufferGeometry;
  logHeartwoodGeo: THREE.BufferGeometry;
  logMossGeo: THREE.BufferGeometry;
  logMushroomGeo: THREE.BufferGeometry;

  // High urban barrier (4 merged slots)
  urbanGateMetalGeo: THREE.BufferGeometry;
  urbanGateBaseGeo: THREE.BufferGeometry;
  urbanGateSignGeo: THREE.BufferGeometry;
  urbanGateBeaconGeo: THREE.BufferGeometry;

  // High forest arched branch (2 merged slots)
  forestArchWoodGeo: THREE.BufferGeometry;
  forestArchLeavesGeo: THREE.BufferGeometry;

  // Forest root-flared stump (4 merged slots)
  stumpBarkGeo: THREE.BufferGeometry;
  stumpCutGeo: THREE.BufferGeometry;
  stumpRockGeo: THREE.BufferGeometry;
  stumpLeavesGeo: THREE.BufferGeometry;

  // Urban stratified boulder cluster (2 merged slots)
  boulderMainGeo: THREE.BufferGeometry;
  boulderDarkGeo: THREE.BufferGeometry;

  // Sculpted irregular crater pothole (urban & forest)
  holeRimGeo: THREE.BufferGeometry;
  holeWallGeo: THREE.BufferGeometry;
  holeVoidGeo: THREE.BufferGeometry;
  holeDebrisGeo: THREE.BufferGeometry;
  holeConesOrangeGeo: THREE.BufferGeometry;
  holeConesWhiteGeo: THREE.BufferGeometry;
  holeConesBaseGeo: THREE.BufferGeometry;
  holeForestRootsGeo: THREE.BufferGeometry;

  // Sculpted organic feline sibling cats (merged static body slots + articulated curved tail!)
  catBaseBodyGeo: THREE.BufferGeometry;
  catTailGeo: THREE.BufferGeometry;
  catTailStripesGeo: THREE.BufferGeometry;
  catOrangeStripesGeo: THREE.BufferGeometry;
  catOrangeWhiteGeo: THREE.BufferGeometry;
  catTuxedoWhiteGeo: THREE.BufferGeometry;
  catTuxedoNoseGeo: THREE.BufferGeometry;
  catEarInnerGeo: THREE.BufferGeometry;
  catNoseGeo: THREE.BufferGeometry;
  catIrisGeo: THREE.BufferGeometry;
  catPupilGeo: THREE.BufferGeometry;
  catCatchlightGeo: THREE.BufferGeometry;

  // Rustic forest split-rail fence (2 merged slots)
  fenceWoodGeo: THREE.BufferGeometry;
  fenceMetalGeo: THREE.BufferGeometry;

  dispose: () => void;
}

// ============================================================================
// GEOMETRY MERGING & ORGANIC SCULPTING HELPERS
// ============================================================================

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    ensureAoUv(g);
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
        g.deleteAttribute(key);
      }
    }
    return g;
  });
  const merged = mergeGeometries(normalized, false);
  normalized.forEach((g) => g.dispose());
  if (!merged) {
    throw new Error('Failed to merge V2 sculpted obstacle geometry parts');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return ensureAoUv(merged);
}

function transformGeo(
  src: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const g = src.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  return g;
}

function hash3(x: number, y: number, z: number, seed: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * 19.19) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Creates a stratified, weathered natural boulder by displacing a high-segment icosahedron
 * with deterministic 3D strata ridges and flattening its bottom contact seat.
 */
function sculptOrganicBoulder(
  radius: number,
  detail: number,
  seed: number,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const nx = v.x / radius;
    const ny = v.y / radius;
    const nz = v.z / radius;

    const ridge1 = Math.sin(nx * 3.1 + ny * 2.4 + seed) * Math.cos(nz * 2.8 - ny * 1.9 + seed * 0.7);
    const strata = Math.sin(ny * 6.5 + nx * 1.6 + seed * 1.3) * 0.08;
    const micro = (hash3(Math.round(nx * 6), Math.round(ny * 6), Math.round(nz * 6), seed) - 0.5) * 0.1;
    const disp = 1.0 + ridge1 * 0.16 + strata + micro;

    v.multiplyScalar(disp);
    v.set(v.x * sx, v.y * sy, v.z * sz);
    // Slightly flatten bottom face for solid ground seating
    if (v.y < -radius * sy * 0.55) {
      v.y = -radius * sy * 0.55 + (v.y + radius * sy * 0.55) * 0.28;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }

  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Sweeps a tapered, organically ribbed bark tube along a 3D spline with rotation-minimizing frames.
 */
function sculptTaperedTube(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusAt: (t: number, angle: number) => number,
  capStart = false,
  capEnd = false,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, pt);
    n.copy(frames.normals[i]);
    b.copy(frames.binormals[i]);

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const r = Math.max(0.004, radiusAt(t, theta));
      const c = Math.cos(theta);
      const s = Math.sin(theta);

      v.copy(pt).addScaledVector(n, c * r).addScaledVector(b, s * r);
      positions.push(v.x, v.y, v.z);
      uvs.push(u * 2.0, t * 3.0);
    }
  }

  const stride = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * stride + j;
      const c = (i + 1) * stride + j;
      const bIdx = a + 1;
      const d = c + 1;
      indices.push(a, bIdx, c, bIdx, d, c);
    }
  }

  if (capStart) {
    const centerIdx = positions.length / 3;
    curve.getPointAt(0, pt);
    positions.push(pt.x, pt.y, pt.z);
    uvs.push(0.5, 0.5);
    for (let j = 0; j < radialSegments; j++) {
      indices.push(centerIdx, j + 1, j);
    }
  }

  if (capEnd) {
    const centerIdx = positions.length / 3;
    curve.getPointAt(1, pt);
    positions.push(pt.x, pt.y, pt.z);
    uvs.push(0.5, 0.5);
    const ringStart = tubularSegments * stride;
    for (let j = 0; j < radialSegments; j++) {
      indices.push(centerIdx, ringStart + j, ringStart + j + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

function createHazardChevronTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Rich industrial safety amber-yellow background
  ctx.fillStyle = '#f2b729';
  ctx.fillRect(0, 0, w, h);

  // Diagonal charcoal-black chevron stripes
  ctx.fillStyle = '#1f2328';
  const stripeW = 46;
  for (let x = -h; x < w + h; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + stripeW, 0);
    ctx.lineTo(x + stripeW - h * 0.85, h);
    ctx.lineTo(x - h * 0.85, h);
    ctx.closePath();
    ctx.fill();
  }

  // Brushed aluminum border frame & corner rivets
  ctx.strokeStyle = '#d4dae2';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  // Subtle grime weathering along bottom edge
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.12)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Rivet dots
  ctx.fillStyle = '#7b8490';
  for (const rx of [20, w * 0.5, w - 20]) {
    for (const ry of [20, h - 20]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  return tex;
}

// ============================================================================
// SCULPTED OBSTACLE BUILDERS (Executed once during async V2 loading!)
// ============================================================================

function buildSculptedFallenLog(): {
  bark: THREE.BufferGeometry;
  heartwood: THREE.BufferGeometry;
  moss: THREE.BufferGeometry;
  mushrooms: THREE.BufferGeometry;
} {
  // Gently curved fallen trunk lying across the lane (x: -1.04 -> +1.04)
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.04, 0.36, 0.05),
    new THREE.Vector3(-0.35, 0.38, -0.05),
    new THREE.Vector3(0.38, 0.37, 0.04),
    new THREE.Vector3(1.04, 0.34, -0.04),
  ]);

  const trunkGeo = sculptTaperedTube(
    mainCurve,
    20,
    14,
    (t, angle) => {
      const baseR = THREE.MathUtils.lerp(0.39, 0.33, t);
      const knot = Math.exp(-Math.pow((t - 0.68) * 9, 2)) * 0.055;
      const fluting = Math.sin(angle * 5 + t * 4.5) * 0.018 + Math.cos(angle * 3 - t * 6) * 0.012;
      return baseR + knot + fluting;
    },
    false,
    false,
  );

  // Two gnarled forked stub twigs sweeping organically out of the bark
  const twigA = sculptTaperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.45, 0.48, 0.06),
      new THREE.Vector3(0.62, 0.64, 0.12),
      new THREE.Vector3(0.76, 0.72, 0.08),
    ]),
    7,
    8,
    (t) => THREE.MathUtils.lerp(0.11, 0.038, t),
    false,
    true,
  );

  const twigB = sculptTaperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.62, 0.42, -0.18),
      new THREE.Vector3(-0.74, 0.53, -0.32),
      new THREE.Vector3(-0.82, 0.56, -0.38),
    ]),
    6,
    7,
    (t) => THREE.MathUtils.lerp(0.085, 0.032, t),
    false,
    true,
  );

  // Cut heartwood end caps
  const leftCap = transformGeo(new THREE.CylinderGeometry(0.34, 0.35, 0.06, 12), -1.03, 0.36, 0.05, 0, -0.1, Math.PI / 2);
  const rightCap = transformGeo(new THREE.CylinderGeometry(0.29, 0.30, 0.06, 12), 1.03, 0.34, -0.04, 0, -0.1, Math.PI / 2);

  // Organic mossy cushion pads hugging upper trunk
  const mossParts = [
    sculptOrganicBoulder(0.22, 1, 14, 1.85, 0.42, 1.05),
    transformGeo(sculptOrganicBoulder(0.17, 1, 29, 1.45, 0.38, 0.95), 0.14, 0.68, 0.06, 0.1, 0.4, -0.12),
  ];
  mossParts[0].translate(-0.38, 0.68, -0.03);

  // Cute woodland shelf mushrooms (LatheGeometry caps) clinging to damp bark
  const capPts = [
    new THREE.Vector2(0.001, 0.08),
    new THREE.Vector2(0.06, 0.075),
    new THREE.Vector2(0.11, 0.045),
    new THREE.Vector2(0.12, 0.015),
    new THREE.Vector2(0.04, 0.0),
    new THREE.Vector2(0.001, 0.0),
  ];
  const baseCap = new THREE.LatheGeometry(capPts, 10);
  const mushroomParts = [
    transformGeo(baseCap, -0.12, 0.48, 0.31, 0.25, 0.2, -0.15, 1.15, 0.85, 1.1),
    transformGeo(baseCap, 0.02, 0.41, 0.34, 0.3, -0.2, 0.12, 0.85, 0.75, 0.85),
    transformGeo(baseCap, -0.25, 0.43, 0.32, 0.22, 0.4, -0.2, 0.72, 0.7, 0.72),
  ];
  baseCap.dispose();

  const bark = mergeParts([trunkGeo, twigA, twigB]);
  const heartwood = mergeParts([leftCap, rightCap]);
  const moss = mergeParts(mossParts);
  const mushrooms = mergeParts(mushroomParts);

  [trunkGeo, twigA, twigB, leftCap, rightCap, ...mossParts, ...mushroomParts].forEach((g) => g.dispose());
  return { bark, heartwood, moss, mushrooms };
}

function buildSculptedUrbanBarrier(): {
  metal: THREE.BufferGeometry;
  base: THREE.BufferGeometry;
  sign: THREE.BufferGeometry;
  beacon: THREE.BufferGeometry;
} {
  const metalParts: THREE.BufferGeometry[] = [];
  const baseParts: THREE.BufferGeometry[] = [];
  const beaconParts: THREE.BufferGeometry[] = [];

  // Weighted beveled rubber foot base profile
  const baseShape = new THREE.Shape();
  const bw = 0.26;
  const bd = 0.34;
  const br = 0.07;
  baseShape.moveTo(-bw + br, -bd);
  baseShape.lineTo(bw - br, -bd);
  baseShape.quadraticCurveTo(bw, -bd, bw, -bd + br);
  baseShape.lineTo(bw, bd - br);
  baseShape.quadraticCurveTo(bw, bd, bw - br, bd);
  baseShape.lineTo(-bw + br, bd);
  baseShape.quadraticCurveTo(-bw, bd, -bw, bd - br);
  baseShape.lineTo(-bw, -bd + br);
  baseShape.quadraticCurveTo(-bw, -bd, -bw + br, -bd);
  const rubberBase = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 2,
  });
  rubberBase.rotateX(Math.PI / 2);

  // Turned metal collar lathe
  const collarPts = [
    new THREE.Vector2(0.085, 0),
    new THREE.Vector2(0.14, 0),
    new THREE.Vector2(0.125, 0.06),
    new THREE.Vector2(0.095, 0.12),
    new THREE.Vector2(0.085, 0.16),
  ];
  const collarGeo = new THREE.LatheGeometry(collarPts, 12);

  for (const px of [-1.04, 1.04]) {
    baseParts.push(transformGeo(rubberBase, px, 0.135, 0));
    metalParts.push(transformGeo(collarGeo, px, 0.13, 0));
    // Fluted tubular steel upright post
    metalParts.push(transformGeo(new THREE.CylinderGeometry(0.068, 0.082, 1.98, 12), px, 1.12, 0));
    // Mounting bracket collars gripping overhead signboard
    metalParts.push(transformGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12), px, 1.24, 0));
    metalParts.push(transformGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 12), px, 1.66, 0));
    // Beacon collar + glowing amber dome on top of each post
    metalParts.push(transformGeo(new THREE.CylinderGeometry(0.095, 0.105, 0.09, 12), px, 2.13, 0));
    beaconParts.push(transformGeo(new THREE.SphereGeometry(0.095, 12, 10), px, 2.22, 0, 0, 0, 0, 1.0, 1.15, 1.0));
  }

  // Upper tubular steel crossbar supporting sign
  metalParts.push(transformGeo(new THREE.CylinderGeometry(0.042, 0.042, 2.12, 10), 0, 1.82, 0, 0, 0, Math.PI / 2));

  // Beveled rounded aluminum signboard (mapped cleanly [0,1] for hazard chevron texture!)
  const sw = 1.08;
  const sh = 0.27;
  const sr = 0.06;
  const signShape = new THREE.Shape();
  signShape.moveTo(-sw + sr, -sh);
  signShape.lineTo(sw - sr, -sh);
  signShape.quadraticCurveTo(sw, -sh, sw, -sh + sr);
  signShape.lineTo(sw, sh - sr);
  signShape.quadraticCurveTo(sw, sh, sw - sr, sh);
  signShape.lineTo(-sw + sr, sh);
  signShape.quadraticCurveTo(-sw, sh, -sw, sh - sr);
  signShape.lineTo(-sw, -sh + sr);
  signShape.quadraticCurveTo(-sw, -sh, -sw + sr, -sh);

  const signGeo = new THREE.ExtrudeGeometry(signShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 8,
  });
  signGeo.translate(0, 1.45, -0.07);
  // Normalize UVs cleanly across the sign face so the hazard chevron texture maps edge-to-edge!
  const posAttr = signGeo.getAttribute('position') as THREE.BufferAttribute;
  const uvAttr = signGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    uvAttr.setXY(i, (px + sw + 0.03) / ((sw + 0.03) * 2), (py - (1.45 - sh - 0.03)) / ((sh + 0.03) * 2));
  }
  uvAttr.needsUpdate = true;
  signGeo.computeVertexNormals();

  const metal = mergeParts(metalParts);
  const base = mergeParts(baseParts);
  const sign = mergeParts([signGeo]);
  const beacon = mergeParts(beaconParts);

  rubberBase.dispose();
  collarGeo.dispose();
  signGeo.dispose();
  [...metalParts, ...baseParts, ...beaconParts].forEach((g) => g.dispose());
  return { metal, base, sign, beacon };
}

function buildSculptedForestArch(foliage: V2FoliageLibrary): {
  wood: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
} {
  // Organic continuous arching gnarled woodland branch rising from both road shoulders
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.08, 0.0, 0.04),
    new THREE.Vector3(-1.04, 0.95, -0.05),
    new THREE.Vector3(-0.62, 1.46, 0.04),
    new THREE.Vector3(0.0, 1.52, -0.04),
    new THREE.Vector3(0.66, 1.44, 0.05),
    new THREE.Vector3(1.05, 0.92, -0.03),
    new THREE.Vector3(1.09, 0.0, 0.04),
  ]);

  const archWood = sculptTaperedTube(
    archCurve,
    24,
    10,
    (t, angle) => {
      // Thicker rooted bases tapering gracefully into the overhead gnarled bough
      const rootFlare = Math.pow(Math.abs(t - 0.5) * 2, 2.2) * 0.075;
      const rib = Math.sin(angle * 4 + t * 9) * 0.014;
      return 0.145 + rootFlare + rib;
    },
    false,
    false,
  );

  // Two smaller forked twigs growing upward from the arch crown
  const twig1 = sculptTaperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 1.48, 0.02),
      new THREE.Vector3(-0.22, 1.78, 0.14),
      new THREE.Vector3(-0.04, 1.94, 0.18),
    ]),
    6,
    6,
    (t) => THREE.MathUtils.lerp(0.065, 0.02, t),
    false,
    true,
  );
  const twig2 = sculptTaperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.38, 1.46, -0.02),
      new THREE.Vector3(0.55, 1.76, -0.14),
      new THREE.Vector3(0.72, 1.92, -0.12),
    ]),
    6,
    6,
    (t) => THREE.MathUtils.lerp(0.06, 0.018, t),
    false,
    true,
  );

  // Lush V2 feathered botanical leaf cards clustered organically along the overhead arch
  const leafSpots: Array<[number, number, number, number, number, number]> = [
    [-0.78, 1.54, 0.08, 0.25, 0.4, 0.62],
    [-0.42, 1.66, -0.06, -0.22, 1.2, 0.68],
    [-0.08, 1.74, 0.12, 0.28, 2.1, 0.72],
    [0.24, 1.68, -0.09, -0.25, 0.8, 0.68],
    [0.62, 1.62, 0.08, 0.22, 1.8, 0.64],
    [0.82, 1.46, -0.06, 0.35, 2.7, 0.56],
    [-0.22, 1.56, -0.16, -0.35, 0.2, 0.58],
    [0.34, 1.54, 0.16, 0.32, 2.5, 0.58],
  ];

  const leafParts = leafSpots.map(([lx, ly, lz, rx, ry, sc]) =>
    transformGeo(foliage.leafCardGeo, lx, ly, lz, rx, ry, 0.1, sc, sc, sc),
  );

  const wood = mergeParts([archWood, twig1, twig2]);
  const leaves = mergeParts(leafParts);
  [archWood, twig1, twig2, ...leafParts].forEach((g) => g.dispose());
  return { wood, leaves };
}

function buildSculptedStumpAndBoulders(foliage: V2FoliageLibrary): {
  stumpBark: THREE.BufferGeometry;
  stumpCut: THREE.BufferGeometry;
  stumpRock: THREE.BufferGeometry;
  stumpLeaves: THREE.BufferGeometry;
  boulderMain: THREE.BufferGeometry;
  boulderDark: THREE.BufferGeometry;
} {
  // 1. Multi-lobe root-flared ancient forest tree stump
  const stumpCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0.02, 0.42, -0.02),
    new THREE.Vector3(-0.02, 0.88, 0.01),
    new THREE.Vector3(0, 1.26, 0),
  ]);
  const stumpBark = sculptTaperedTube(
    stumpCurve,
    12,
    18,
    (t, angle) => {
      // 5 dramatic root buttress flutes flaring outward into the soil at y = 0!
      const flare = Math.pow(1 - t, 2.1) * 0.28;
      const rootLobes = Math.pow(Math.max(0, Math.cos(angle * 2.5)), 2) * flare * 1.45;
      const barkRibs = Math.sin(angle * 7 + t * 3) * 0.022;
      return THREE.MathUtils.lerp(0.56, 0.46, t) + flare * 0.55 + rootLobes + barkRibs;
    },
    false,
    false,
  );

  const stumpCut = transformGeo(new THREE.CylinderGeometry(0.45, 0.46, 0.06, 16), 0, 1.26, 0, 0.04, 0, -0.03);
  const stumpRock = transformGeo(sculptOrganicBoulder(0.42, 2, 77, 1.15, 0.88, 1.05), 0.46, 0.36, 0.16, 0.15, 0.8, 0.1);

  const stumpLeafParts = [
    transformGeo(foliage.leafCardGeo, -0.38, 1.38, -0.05, 0.2, 0.4, 0.1, 0.62, 0.62, 0.62),
    transformGeo(foliage.leafCardGeo, -0.28, 1.42, 0.1, -0.25, 1.9, -0.1, 0.56, 0.56, 0.56),
    transformGeo(foliage.leafCardGeo, -0.44, 1.28, -0.14, 0.35, 3.1, 0.1, 0.52, 0.52, 0.52),
  ];
  const stumpLeaves = mergeParts(stumpLeafParts);
  stumpLeafParts.forEach((g) => g.dispose());

  // 2. Sculpted stratified urban granite boulder cluster (multi-octave displaced rocks, NOT dodecahedra!)
  const mainRock = transformGeo(sculptOrganicBoulder(0.76, 2, 108, 1.06, 1.18, 0.92), 0.0, 0.68, 0.0, 0.1, 0.4, -0.08);
  const darkRockA = transformGeo(sculptOrganicBoulder(0.46, 2, 219, 1.12, 0.88, 1.04), -0.52, 0.34, 0.24, -0.12, 1.1, 0.15);
  const darkRockB = transformGeo(sculptOrganicBoulder(0.36, 2, 331, 1.05, 0.92, 0.96), 0.42, 1.16, -0.12, 0.22, 2.0, -0.14);

  const boulderMain = mergeParts([mainRock]);
  const boulderDark = mergeParts([darkRockA, darkRockB]);
  [mainRock, darkRockA, darkRockB].forEach((g) => g.dispose());

  return { stumpBark, stumpCut, stumpRock, stumpLeaves, boulderMain, boulderDark };
}

function buildSculptedCraterHole(): {
  rim: THREE.BufferGeometry;
  wall: THREE.BufferGeometry;
  voidGeo: THREE.BufferGeometry;
  debris: THREE.BufferGeometry;
  conesOrange: THREE.BufferGeometry;
  conesWhite: THREE.BufferGeometry;
  conesBase: THREE.BufferGeometry;
  forestRoots: THREE.BufferGeometry;
} {
  // Irregular 18-point jagged organic crater contour (NOT a flat rectangle!)
  const count = 18;
  const outerPts: THREE.Vector2[] = [];
  const innerPts: THREE.Vector2[] = [];

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const jitter = 1.0 + Math.sin(a * 3 + 0.7) * 0.11 + Math.cos(a * 5 - 0.4) * 0.07;
    const innerJitter = 1.0 + Math.sin(a * 4 + 1.1) * 0.1 + Math.cos(a * 6 + 0.3) * 0.06;
    outerPts.push(new THREE.Vector2(Math.cos(a) * 1.04 * jitter, Math.sin(a) * 1.32 * jitter));
    innerPts.push(new THREE.Vector2(Math.cos(a) * 0.78 * innerJitter, Math.sin(a) * 1.04 * innerJitter));
  }

  // Outer fractured crater rim collar (ExtrudeGeometry with irregular hole!)
  const rimShape = new THREE.Shape(outerPts);
  const holePath = new THREE.Path(innerPts.slice().reverse());
  rimShape.holes.push(holePath);

  const rimRaw = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  rimRaw.rotateX(-Math.PI / 2);
  rimRaw.translate(0, 0.015, 0);

  // Sloped shadowed inner crater funnel wall (connects inner rim down toward dark abyss floor)
  const wallPos: number[] = [];
  const wallUvs: number[] = [];
  const wallIdx: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = innerPts[i % count];
    const u = i / count;
    // Top rim edge
    wallPos.push(p.x, 0.075, -p.y);
    wallUvs.push(u * 4, 1);
    // Recessed stepped bottom lip
    wallPos.push(p.x * 0.86, 0.018, -p.y * 0.86);
    wallUvs.push(u * 4, 0);
  }
  for (let i = 0; i < count; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    wallIdx.push(a, c, b, b, c, d);
  }
  const wallRaw = new THREE.BufferGeometry();
  wallRaw.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallRaw.setAttribute('uv', new THREE.Float32BufferAttribute(wallUvs, 2));
  wallRaw.setIndex(wallIdx);
  wallRaw.computeVertexNormals();

  // Deep pitch-black organic void interior filling the irregular crater
  const voidShape = new THREE.Shape(innerPts.map((p) => new THREE.Vector2(p.x * 0.94, p.y * 0.94)));
  const voidRaw = new THREE.ShapeGeometry(voidShape);
  voidRaw.rotateX(-Math.PI / 2);
  voidRaw.translate(0, 0.032, 0);

  // Crumbled rock/asphalt debris chunks scattered naturally around fractured rim
  const debrisParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const idx = Math.floor((i / 8) * count);
    const p = outerPts[idx];
    const r = 0.07 + (i % 3) * 0.028;
    const chunk = sculptOrganicBoulder(r, 1, 500 + i * 17, 1.35, 0.55, 1.15);
    chunk.translate(p.x * 0.98, r * 0.42, -p.y * 0.98);
    debrisParts.push(chunk);
  }

  // Urban Warning Props: 2 sculpted LatheGeometry safety traffic cones with reflective collars!
  const conePts = [
    new THREE.Vector2(0.145, 0.05),
    new THREE.Vector2(0.115, 0.18),
    new THREE.Vector2(0.088, 0.34),
    new THREE.Vector2(0.058, 0.5),
    new THREE.Vector2(0.036, 0.56),
    new THREE.Vector2(0.022, 0.57),
    new THREE.Vector2(0.001, 0.57),
  ];
  const coneSingle = new THREE.LatheGeometry(conePts, 14);
  const whiteBandSingle = new THREE.CylinderGeometry(0.068, 0.095, 0.14, 14, 1, true);
  const coneBaseSingle = new THREE.CylinderGeometry(0.18, 0.21, 0.055, 8);

  const conePositions: Array<[number, number]> = [
    [-0.94, 1.08],
    [0.92, -1.08],
  ];
  const conesOrangeParts = conePositions.map(([cx, cz]) => transformGeo(coneSingle, cx, 0, cz));
  const conesWhiteParts = conePositions.map(([cx, cz]) => transformGeo(whiteBandSingle, cx, 0.36, cz));
  const conesBaseParts = conePositions.map(([cx, cz]) => transformGeo(coneBaseSingle, cx, 0.028, cz, 0, Math.PI / 8, 0));
  coneSingle.dispose();
  whiteBandSingle.dispose();
  coneBaseSingle.dispose();

  // Forest Warning Props: 2 gnarled exposed roots curving along the sinkhole lips
  const rootA = sculptTaperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.98, 0.02, 1.16),
      new THREE.Vector3(-0.42, 0.11, 1.34),
      new THREE.Vector3(0.32, 0.1, 1.28),
      new THREE.Vector3(0.88, 0.02, 1.1),
    ]),
    10,
    7,
    (t) => 0.042 + Math.sin(t * Math.PI) * 0.048,
    true,
    true,
  );
  const rootB = sculptTaperedTube(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.92, 0.02, -1.14),
      new THREE.Vector3(-0.22, 0.1, -1.3),
      new THREE.Vector3(0.45, 0.12, -1.26),
      new THREE.Vector3(0.96, 0.02, -1.06),
    ]),
    10,
    7,
    (t) => 0.04 + Math.sin(t * Math.PI) * 0.045,
    true,
    true,
  );

  const rim = mergeParts([rimRaw]);
  const wall = mergeParts([wallRaw]);
  const voidGeo = mergeParts([voidRaw]);
  const debris = mergeParts(debrisParts);
  const conesOrange = mergeParts(conesOrangeParts);
  const conesWhite = mergeParts(conesWhiteParts);
  const conesBase = mergeParts(conesBaseParts);
  const forestRoots = mergeParts([rootA, rootB]);

  [
    rimRaw,
    wallRaw,
    voidRaw,
    ...debrisParts,
    ...conesOrangeParts,
    ...conesWhiteParts,
    ...conesBaseParts,
    rootA,
    rootB,
  ].forEach((g) => g.dispose());

  return { rim, wall, voidGeo, debris, conesOrange, conesWhite, conesBase, forestRoots };
}

/**
 * Sculpted Organic Feline Sibling Cats (`threejs-procedural-creatures` + `threejs-object-sculptor`):
 * Smooth organic feline anatomy (plump curved torso, rounded cranium + twin cheek puffs,
 * cupped triangular ears with recessed pink inner pinna, tapered legs + rounded paws,
 * glossy spherical eyes with vertical slit pupils, and an articulated S-curve swept tail).
 */
function buildSculptedSiblingCats(): {
  baseBody: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  tailStripes: THREE.BufferGeometry;
  orangeStripes: THREE.BufferGeometry;
  orangeWhite: THREE.BufferGeometry;
  tuxedoWhite: THREE.BufferGeometry;
  tuxedoNose: THREE.BufferGeometry;
  earInner: THREE.BufferGeometry;
  nose: THREE.BufferGeometry;
  iris: THREE.BufferGeometry;
  pupil: THREE.BufferGeometry;
  catchlight: THREE.BufferGeometry;
} {
  const coatParts: THREE.BufferGeometry[] = [];

  // 1. Plump organic feline torso (LatheGeometry rotated horizontally along Z: rump -Z -> chest +Z)
  const torsoPts = [
    new THREE.Vector2(0.001, -0.58),
    new THREE.Vector2(0.18, -0.54),
    new THREE.Vector2(0.31, -0.38), // Rounded haunches
    new THREE.Vector2(0.33, -0.14),
    new THREE.Vector2(0.31, 0.14), // Soft waist/ribcage
    new THREE.Vector2(0.34, 0.36), // Broad fluffy chest
    new THREE.Vector2(0.24, 0.52),
    new THREE.Vector2(0.001, 0.57),
  ];
  const torsoGeo = new THREE.LatheGeometry(torsoPts, 18);
  torsoGeo.rotateX(Math.PI / 2);
  torsoGeo.scale(1.04, 0.92, 1.0);
  torsoGeo.translate(0, 0.56, 0.0);
  coatParts.push(torsoGeo);

  // Soft neck bridge connecting shoulders to feline cranium
  coatParts.push(transformGeo(new THREE.SphereGeometry(0.22, 14, 10), 0, 0.78, 0.34, 0, 0, 0, 1.0, 1.05, 1.05));

  // 2. Sculpted rounded feline cranium + plump cheeks
  const cranium = new THREE.SphereGeometry(0.31, 18, 14);
  cranium.scale(1.08, 0.94, 0.98);
  cranium.translate(0, 0.98, 0.42);
  coatParts.push(cranium);

  // Upper cheek fur ruffs flanking the face
  coatParts.push(transformGeo(new THREE.SphereGeometry(0.15, 12, 10), -0.21, 0.9, 0.48, 0, 0, 0, 1.15, 0.85, 0.95));
  coatParts.push(transformGeo(new THREE.SphereGeometry(0.15, 12, 10), 0.21, 0.9, 0.48, 0, 0, 0, 1.15, 0.85, 0.95));

  // 3. Sculpted cupped feline ears (curved smooth outer shell + pink inner ear recess)
  const earShape = new THREE.Shape();
  earShape.moveTo(-0.11, 0);
  earShape.quadraticCurveTo(-0.12, 0.16, -0.02, 0.28);
  earShape.quadraticCurveTo(0.0, 0.3, 0.02, 0.28);
  earShape.quadraticCurveTo(0.12, 0.16, 0.11, 0);
  earShape.closePath();

  const earRaw = new THREE.ExtrudeGeometry(earShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.028,
    bevelSize: 0.02,
    bevelSegments: 2,
    curveSegments: 8,
  });
  earRaw.translate(0, 0, -0.03);

  const earInnerRaw = new THREE.SphereGeometry(0.065, 10, 8);
  earInnerRaw.scale(0.85, 1.55, 0.32);

  const earInnerParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    coatParts.push(transformGeo(earRaw, side * 0.21, 1.18, 0.41, 0.12, side * 0.22, -side * 0.22));
    earInnerParts.push(transformGeo(earInnerRaw, side * 0.215, 1.26, 0.455, 0.14, side * 0.22, -side * 0.22));
  }
  earRaw.dispose();
  earInnerRaw.dispose();

  // 4. Four tapered organic legs (LatheGeometry) + rounded haunch thighs + soft paws
  const legPts = [
    new THREE.Vector2(0.078, 0.04),
    new THREE.Vector2(0.072, 0.18),
    new THREE.Vector2(0.088, 0.32),
    new THREE.Vector2(0.115, 0.44),
  ];
  const legGeo = new THREE.LatheGeometry(legPts, 12);
  const pawBaseGeo = new THREE.SphereGeometry(0.092, 12, 8);
  pawBaseGeo.scale(1.02, 0.65, 1.32);

  const legSpots: Array<[number, number]> = [
    [-0.19, 0.32],
    [0.19, 0.32],
    [-0.21, -0.34],
    [0.21, -0.34],
  ];
  const whitePawParts: THREE.BufferGeometry[] = [];
  for (const [lx, lz] of legSpots) {
    coatParts.push(transformGeo(legGeo, lx, 0.02, lz));
    coatParts.push(transformGeo(pawBaseGeo, lx, 0.06, lz + 0.035));
    // White sock/paw overlay for orange tabby & tuxedo cats
    whitePawParts.push(transformGeo(pawBaseGeo, lx, 0.062, lz + 0.038, 0, 0, 0, 1.05, 1.08, 1.05));
    whitePawParts.push(transformGeo(new THREE.CylinderGeometry(0.08, 0.084, 0.13, 12), lx, 0.11, lz));
  }
  // Rounded muscular hind thighs blending into torso
  coatParts.push(transformGeo(new THREE.SphereGeometry(0.16, 12, 10), -0.22, 0.42, -0.3, 0, 0, 0, 0.85, 1.15, 1.2));
  coatParts.push(transformGeo(new THREE.SphereGeometry(0.16, 12, 10), 0.22, 0.42, -0.3, 0, 0, 0, 0.85, 1.15, 1.2));
  legGeo.dispose();
  pawBaseGeo.dispose();

  // 5. Expressive glossy feline eyes + vertical slit pupils + crisp white catchlight!
  const irisParts: THREE.BufferGeometry[] = [];
  const pupilParts: THREE.BufferGeometry[] = [];
  const catchlightParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    irisParts.push(transformGeo(new THREE.SphereGeometry(0.072, 12, 10), side * 0.135, 1.01, 0.675, 0, side * 0.18, 0, 1.08, 0.98, 0.55));
    pupilParts.push(transformGeo(new THREE.SphereGeometry(0.044, 10, 8), side * 0.138, 1.01, 0.708, 0, side * 0.18, 0, 0.46, 1.22, 0.45));
    catchlightParts.push(transformGeo(new THREE.SphereGeometry(0.017, 6, 6), side * 0.155, 1.032, 0.722));
  }

  // Sculpted cute rounded triangular feline nose
  const noseGeo = transformGeo(new THREE.SphereGeometry(0.048, 10, 8), 0, 0.915, 0.732, 0, 0, 0, 1.25, 0.82, 0.72);

  // 6. Sibling-specific organic coat markings curving seamlessly with the torso & face!
  // Rounded plump white muzzle pads + fluffy chest bib (shared base for orange tabby & tuxedo)
  const muzzleL = transformGeo(new THREE.SphereGeometry(0.105, 12, 10), -0.075, 0.885, 0.655, 0, 0, 0, 1.15, 0.88, 0.85);
  const muzzleR = transformGeo(new THREE.SphereGeometry(0.105, 12, 10), 0.075, 0.885, 0.655, 0, 0, 0, 1.15, 0.88, 0.85);
  const chin = transformGeo(new THREE.SphereGeometry(0.085, 10, 8), 0, 0.82, 0.63, 0, 0, 0, 1.15, 0.75, 0.85);
  const chestBib = transformGeo(new THREE.SphereGeometry(0.24, 14, 12), 0, 0.54, 0.43, 0, 0, 0, 1.05, 1.12, 0.78);
  const blaze = transformGeo(new THREE.SphereGeometry(0.055, 10, 8), 0, 1.03, 0.695, 0, 0, 0, 0.75, 1.85, 0.55);

  const orangeWhite = mergeParts([
    muzzleL.clone(),
    muzzleR.clone(),
    chin.clone(),
    chestBib.clone(),
    blaze,
    ...whitePawParts.map((g) => g.clone()),
  ]);

  // Tuxedo cat also has its distinctive white flank patch & signature black nose smudge!
  const flankPatch = transformGeo(new THREE.SphereGeometry(0.23, 12, 10), 0, 0.44, -0.06, 0, 0, 0, 1.52, 0.72, 1.15);
  const tuxedoWhite = mergeParts([
    muzzleL,
    muzzleR,
    chin,
    chestBib,
    flankPatch,
    ...whitePawParts,
  ]);
  const tuxedoNose = transformGeo(new THREE.SphereGeometry(0.062, 10, 8), 0, 0.915, 0.728, 0, 0, 0, 1.32, 1.05, 0.78);

  // Curved saddle tabby stripes hugging the orange tabby's rounded back!
  const stripeParts: THREE.BufferGeometry[] = [];
  for (const sz of [-0.28, -0.02, 0.22]) {
    const saddle = new THREE.TorusGeometry(0.295, 0.052, 8, 16, Math.PI * 0.92);
    saddle.rotateZ(Math.PI * 0.04);
    saddle.scale(1.06, 0.94, 1.0);
    saddle.translate(0, 0.58, sz);
    stripeParts.push(saddle);
  }
  const orangeStripes = mergeParts(stripeParts);
  stripeParts.forEach((g) => g.dispose());

  // 7. Articulated graceful S-curve swept cat tail (origin at tailPivot (0, 0.7, -0.48)!)
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.0, 0.0),
    new THREE.Vector3(0, 0.16, -0.14),
    new THREE.Vector3(0, 0.42, -0.18),
    new THREE.Vector3(0, 0.66, -0.08),
    new THREE.Vector3(0, 0.78, -0.15),
  ]);
  const tail = sculptTaperedTube(
    tailCurve,
    14,
    10,
    (t) => THREE.MathUtils.lerp(0.072, 0.046, t * 0.75) + Math.sin(t * Math.PI) * 0.01,
    true,
    true,
  );

  // Banded tabby rings curving naturally along the S-tail for cat_orange
  const tailStripeParts: THREE.BufferGeometry[] = [];
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  for (const tt of [0.28, 0.56, 0.82]) {
    tailCurve.getPointAt(tt, pt);
    tailCurve.getTangentAt(tt, tan);
    q.setFromUnitVectors(up, tan);
    const band = new THREE.CylinderGeometry(0.068, 0.068, 0.085, 10);
    band.applyMatrix4(new THREE.Matrix4().compose(pt, q, new THREE.Vector3(1, 1, 1)));
    tailStripeParts.push(band);
  }
  const tailStripes = mergeParts(tailStripeParts);
  tailStripeParts.forEach((g) => g.dispose());

  const baseBody = mergeParts(coatParts);
  const earInner = mergeParts(earInnerParts);
  const iris = mergeParts(irisParts);
  const pupil = mergeParts(pupilParts);
  const catchlight = mergeParts(catchlightParts);

  [...coatParts, ...earInnerParts, ...irisParts, ...pupilParts, ...catchlightParts, ...whitePawParts].forEach((g) =>
    g.dispose(),
  );

  return {
    baseBody,
    tail,
    tailStripes,
    orangeStripes,
    orangeWhite,
    tuxedoWhite,
    tuxedoNose,
    earInner,
    nose: mergeParts([noseGeo]),
    iris,
    pupil,
    catchlight,
  };
}

function buildSculptedForestFence(): {
  wood: THREE.BufferGeometry;
  metal: THREE.BufferGeometry;
} {
  const woodParts: THREE.BufferGeometry[] = [];
  const metalParts: THREE.BufferGeometry[] = [];

  // 3 gnarled tapered organic cedar posts (slightly weathered tilt)
  const postData: Array<[number, number, number]> = [
    [-1.85, 0.04, -0.03],
    [0.0, -0.02, 0.02],
    [1.85, 0.03, 0.04],
  ];
  for (const [pz, tiltX, tiltZ] of postData) {
    const pCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, pz),
      new THREE.Vector3(tiltX * 0.5, 0.62, pz + tiltZ * 0.5),
      new THREE.Vector3(tiltX, 1.24, pz + tiltZ),
    ]);
    woodParts.push(
      sculptTaperedTube(
        pCurve,
        6,
        8,
        (t, a) => THREE.MathUtils.lerp(0.115, 0.082, t) + Math.sin(a * 4) * 0.008,
        false,
        true,
      ),
    );
    // Iron binding wire loops holding rails to post
    for (const ry of [0.46, 0.92]) {
      metalParts.push(transformGeo(new THREE.TorusGeometry(0.105, 0.014, 6, 10), tiltX * 0.5, ry, pz, Math.PI / 2, 0, 0));
    }
  }

  // Two slightly bowed split-cedar horizontal rails
  for (const [ry, bow] of [
    [0.46, 0.04],
    [0.92, -0.035],
  ] as const) {
    const rCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.05, ry - 0.02, -2.18),
      new THREE.Vector3(0.05 + bow, ry + 0.03, -0.7),
      new THREE.Vector3(0.05 - bow * 0.7, ry - 0.01, 0.75),
      new THREE.Vector3(0.05, ry + 0.02, 2.18),
    ]);
    woodParts.push(
      sculptTaperedTube(
        rCurve,
        12,
        7,
        (t, a) => 0.062 + Math.sin(a * 3 + t * 5) * 0.009,
        true,
        true,
      ),
    );
  }

  const wood = mergeParts(woodParts);
  const metal = mergeParts(metalParts);
  [...woodParts, ...metalParts].forEach((g) => g.dispose());
  return { wood, metal };
}

// ============================================================================
// PUBLIC LIBRARY FACTORY & V2 OBSTACLE INSTANTIATOR
// ============================================================================

export function createV2ObstacleLibrary(
  v2Tex: V2ProceduralTextureSet,
  foliage: V2FoliageLibrary,
  maxAniso: number,
): V2ObstacleAssetLibrary {
  const hazardTex = createHazardChevronTexture(maxAniso);

  const hazardSignMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    bumpMap: v2Tex.hazardMetal.bumpMap,
    bumpScale: 0.024,
    roughness: 0.85,
    roughnessMap: v2Tex.hazardMetal.roughnessMap,
    metalness: 0.36,
    envMapIntensity: 1.45,
  });

  const coneOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf95c16,
    bumpMap: v2Tex.hazardMetal.bumpMap,
    bumpScale: 0.015,
    roughness: 0.36,
    metalness: 0.05,
    envMapIntensity: 1.25,
  });

  const coneReflectWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.22,
    roughness: 0.22,
    metalness: 0.15,
    envMapIntensity: 1.5,
  });

  const mushroomMat = new THREE.MeshStandardMaterial({
    color: 0xf1e2c8,
    roughness: 0.76,
    metalness: 0.0,
  });

  const eyeCatchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const log = buildSculptedFallenLog();
  const gate = buildSculptedUrbanBarrier();
  const forestArch = buildSculptedForestArch(foliage);
  const stumpRock = buildSculptedStumpAndBoulders(foliage);
  const hole = buildSculptedCraterHole();
  const cats = buildSculptedSiblingCats();
  const fence = buildSculptedForestFence();

  const allGeos = [
    log.bark,
    log.heartwood,
    log.moss,
    log.mushrooms,
    gate.metal,
    gate.base,
    gate.sign,
    gate.beacon,
    forestArch.wood,
    forestArch.leaves,
    stumpRock.stumpBark,
    stumpRock.stumpCut,
    stumpRock.stumpRock,
    stumpRock.stumpLeaves,
    stumpRock.boulderMain,
    stumpRock.boulderDark,
    hole.rim,
    hole.wall,
    hole.voidGeo,
    hole.debris,
    hole.conesOrange,
    hole.conesWhite,
    hole.conesBase,
    hole.forestRoots,
    cats.baseBody,
    cats.tail,
    cats.tailStripes,
    cats.orangeStripes,
    cats.orangeWhite,
    cats.tuxedoWhite,
    cats.tuxedoNose,
    cats.earInner,
    cats.nose,
    cats.iris,
    cats.pupil,
    cats.catchlight,
    fence.wood,
    fence.metal,
  ];

  const allMats = [
    hazardSignMat,
    coneOrangeMat,
    coneReflectWhiteMat,
    mushroomMat,
    eyeCatchlightMat,
  ];

  return {
    hazardSignMat,
    coneOrangeMat,
    coneReflectWhiteMat,
    mushroomMat,
    eyeCatchlightMat,
    logBarkGeo: log.bark,
    logHeartwoodGeo: log.heartwood,
    logMossGeo: log.moss,
    logMushroomGeo: log.mushrooms,
    urbanGateMetalGeo: gate.metal,
    urbanGateBaseGeo: gate.base,
    urbanGateSignGeo: gate.sign,
    urbanGateBeaconGeo: gate.beacon,
    forestArchWoodGeo: forestArch.wood,
    forestArchLeavesGeo: forestArch.leaves,
    stumpBarkGeo: stumpRock.stumpBark,
    stumpCutGeo: stumpRock.stumpCut,
    stumpRockGeo: stumpRock.stumpRock,
    stumpLeavesGeo: stumpRock.stumpLeaves,
    boulderMainGeo: stumpRock.boulderMain,
    boulderDarkGeo: stumpRock.boulderDark,
    holeRimGeo: hole.rim,
    holeWallGeo: hole.wall,
    holeVoidGeo: hole.voidGeo,
    holeDebrisGeo: hole.debris,
    holeConesOrangeGeo: hole.conesOrange,
    holeConesWhiteGeo: hole.conesWhite,
    holeConesBaseGeo: hole.conesBase,
    holeForestRootsGeo: hole.forestRoots,
    catBaseBodyGeo: cats.baseBody,
    catTailGeo: cats.tail,
    catTailStripesGeo: cats.tailStripes,
    catOrangeStripesGeo: cats.orangeStripes,
    catOrangeWhiteGeo: cats.orangeWhite,
    catTuxedoWhiteGeo: cats.tuxedoWhite,
    catTuxedoNoseGeo: cats.tuxedoNose,
    catEarInnerGeo: cats.earInner,
    catNoseGeo: cats.nose,
    catIrisGeo: cats.iris,
    catPupilGeo: cats.pupil,
    catCatchlightGeo: cats.catchlight,
    fenceWoodGeo: fence.wood,
    fenceMetalGeo: fence.metal,
    dispose: () => {
      allGeos.forEach((g) => g.dispose());
      allMats.forEach((m) => m.dispose());
      hazardTex.dispose();
    },
  };
}

/**
 * Instantiates a sculpted V2 non-vehicle obstacle using pre-merged geometries (2–7 draw calls!).
 * Preserves 100% identical collision envelopes and Easter Egg behavior as V1.
 */
export function buildV2Obstacle(
  kind: ObstacleKind,
  lane: number,
  biome: BiomeId,
  mats: WorldMaterialLibrary,
  foliage: V2FoliageLibrary,
  obsLib: V2ObstacleAssetLibrary,
): ObstacleEntity {
  const group = new THREE.Group();
  let halfWidth = 0.82;
  let halfDepth = 0.55;
  let minY = 0;
  let maxY = 1.6;
  let isHole = false;
  let isFriendlyOrangeCat = false;
  let animatedPart: THREE.Object3D | undefined;

  if (kind === 'low_log') {
    const bark = new THREE.Mesh(obsLib.logBarkGeo, mats.barkDark);
    bark.castShadow = true;
    bark.receiveShadow = true;
    group.add(bark);

    const heartwood = new THREE.Mesh(obsLib.logHeartwoodGeo, mats.barkLight);
    heartwood.receiveShadow = true;
    group.add(heartwood);

    const moss = new THREE.Mesh(obsLib.logMossGeo, mats.foliageBright);
    moss.castShadow = true;
    group.add(moss);

    const mushrooms = new THREE.Mesh(obsLib.logMushroomGeo, obsLib.mushroomMat);
    group.add(mushrooms);

    // Subtle organic mirror flip (rotation only, zero negative scale!)
    if (Math.random() < 0.5) group.rotation.y = Math.PI;

    halfWidth = 0.9;
    halfDepth = 0.42;
    minY = 0;
    maxY = 0.72;
  } else if (kind === 'high_branch') {
    if (biome !== 'forest') {
      const metal = new THREE.Mesh(obsLib.urbanGateMetalGeo, mats.darkMetal);
      metal.castShadow = true;
      metal.receiveShadow = true;
      group.add(metal);

      const base = new THREE.Mesh(obsLib.urbanGateBaseGeo, mats.tireRubber);
      base.receiveShadow = true;
      group.add(base);

      const sign = new THREE.Mesh(obsLib.urbanGateSignGeo, obsLib.hazardSignMat);
      sign.castShadow = true;
      sign.receiveShadow = true;
      group.add(sign);

      const beacon = new THREE.Mesh(obsLib.urbanGateBeaconGeo, mats.lampGlow);
      group.add(beacon);
    } else {
      const wood = new THREE.Mesh(obsLib.forestArchWoodGeo, mats.barkDark);
      wood.castShadow = true;
      wood.receiveShadow = true;
      group.add(wood);

      const leaves = new THREE.Mesh(obsLib.forestArchLeavesGeo, foliage.broadleafLushMat);
      leaves.castShadow = true;
      group.add(leaves);
    }

    halfWidth = 0.92;
    halfDepth = 0.38;
    minY = 0.88;
    maxY = 2.15;
  } else if (kind === 'rock_stump') {
    if (biome === 'forest') {
      const stump = new THREE.Mesh(obsLib.stumpBarkGeo, mats.barkDark);
      stump.castShadow = true;
      stump.receiveShadow = true;
      group.add(stump);

      const cut = new THREE.Mesh(obsLib.stumpCutGeo, mats.barkLight);
      cut.receiveShadow = true;
      group.add(cut);

      const rock = new THREE.Mesh(obsLib.stumpRockGeo, mats.stone);
      rock.castShadow = true;
      rock.receiveShadow = true;
      group.add(rock);

      const leaves = new THREE.Mesh(obsLib.stumpLeavesGeo, foliage.broadleafLushMat);
      leaves.castShadow = true;
      group.add(leaves);
    } else {
      const main = new THREE.Mesh(obsLib.boulderMainGeo, mats.stone);
      main.castShadow = true;
      main.receiveShadow = true;
      group.add(main);

      const dark = new THREE.Mesh(obsLib.boulderDarkGeo, mats.stoneDark);
      dark.castShadow = true;
      dark.receiveShadow = true;
      group.add(dark);

      group.rotation.y = Math.random() * Math.PI * 2;
    }

    halfWidth = 0.78;
    halfDepth = 0.58;
    minY = 0;
    maxY = 1.85;
  } else if (kind === 'hole') {
    const rim = new THREE.Mesh(obsLib.holeRimGeo, biome === 'forest' ? mats.barkDark : mats.pitRim);
    rim.receiveShadow = true;
    group.add(rim);

    const wall = new THREE.Mesh(obsLib.holeWallGeo, mats.stoneDark);
    group.add(wall);

    const abyss = new THREE.Mesh(obsLib.holeVoidGeo, mats.pitVoid);
    group.add(abyss);

    const debris = new THREE.Mesh(obsLib.holeDebrisGeo, biome === 'forest' ? mats.stone : mats.stoneDark);
    debris.castShadow = true;
    debris.receiveShadow = true;
    group.add(debris);

    if (biome === 'forest') {
      const roots = new THREE.Mesh(obsLib.holeForestRootsGeo, mats.barkDark);
      roots.castShadow = true;
      group.add(roots);
    } else {
      const conesO = new THREE.Mesh(obsLib.holeConesOrangeGeo, obsLib.coneOrangeMat);
      conesO.castShadow = true;
      group.add(conesO);

      const conesW = new THREE.Mesh(obsLib.holeConesWhiteGeo, obsLib.coneReflectWhiteMat);
      group.add(conesW);

      const conesB = new THREE.Mesh(obsLib.holeConesBaseGeo, mats.tireRubber);
      conesB.receiveShadow = true;
      group.add(conesB);
    }

    halfWidth = 0.78;
    halfDepth = 1.1;
    minY = -2;
    maxY = 0.16;
    isHole = true;
  } else if (kind === 'cat_orange' || kind === 'cat_tuxedo' || kind === 'cat_black') {
    isFriendlyOrangeCat = kind === 'cat_orange';
    const coatMat = kind === 'cat_orange' ? mats.catOrange : mats.catBlack;

    const body = new THREE.Mesh(obsLib.catBaseBodyGeo, coatMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const earIn = new THREE.Mesh(obsLib.catEarInnerGeo, mats.catNosePink);
    group.add(earIn);

    const iris = new THREE.Mesh(obsLib.catIrisGeo, mats.catEyeGreen);
    group.add(iris);

    const pupil = new THREE.Mesh(obsLib.catPupilGeo, mats.petEye);
    group.add(pupil);

    const catchlight = new THREE.Mesh(obsLib.catCatchlightGeo, obsLib.eyeCatchlightMat);
    group.add(catchlight);

    if (kind === 'cat_orange') {
      const stripes = new THREE.Mesh(obsLib.catOrangeStripesGeo, mats.catOrangeStripe);
      group.add(stripes);

      const white = new THREE.Mesh(obsLib.catOrangeWhiteGeo, mats.catCream);
      white.castShadow = true;
      group.add(white);

      const nose = new THREE.Mesh(obsLib.catNoseGeo, mats.catNosePink);
      group.add(nose);
    } else if (kind === 'cat_tuxedo') {
      const white = new THREE.Mesh(obsLib.catTuxedoWhiteGeo, mats.catCream);
      white.castShadow = true;
      group.add(white);

      const noseSmudge = new THREE.Mesh(obsLib.catTuxedoNoseGeo, mats.catBlack);
      group.add(noseSmudge);
    } else {
      const blackNose = new THREE.Mesh(obsLib.catNoseGeo, mats.petEye);
      group.add(blackNose);
    }

    // Articulated upright S-curve swishing tail!
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.7, -0.48);
    const tailMesh = new THREE.Mesh(obsLib.catTailGeo, coatMat);
    tailMesh.castShadow = true;
    tailPivot.add(tailMesh);

    if (kind === 'cat_orange') {
      const tailBands = new THREE.Mesh(obsLib.catTailStripesGeo, mats.catOrangeStripe);
      tailPivot.add(tailBands);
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
    extraSpeed: 0,
    animatedPart,
  };
}

/**
 * Builds the sculpted rustic forest split-rail fence prop (2 draw calls total).
 */
export function buildV2RusticFence(
  mats: WorldMaterialLibrary,
  obsLib: V2ObstacleAssetLibrary,
): THREE.Group {
  const fence = new THREE.Group();
  const wood = new THREE.Mesh(obsLib.fenceWoodGeo, mats.woodFence);
  wood.castShadow = true;
  wood.receiveShadow = true;
  fence.add(wood);

  const metal = new THREE.Mesh(obsLib.fenceMetalGeo, mats.darkMetal);
  fence.add(metal);
  return fence;
}
