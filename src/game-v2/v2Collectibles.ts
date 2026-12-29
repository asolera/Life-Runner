import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { CollectibleKind } from '../game/types';
import type { CollectibleEntity, WorldMaterialLibrary } from '../game/worldModels';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 Pre-Sculpted Organic Score Collectibles Suite
 * Applies `threejs-object-sculptor` + `threejs-procedural-geometry`:
 * - Crisp Ruffled Lettuce (+5): 2-tier spiraling rosette of 10 curved cupped ruffled botanical
 *   leaves with wavy margins, central midrib ribs & tender inner heart (2 draw calls)
 * - Gourmet Ringed Carrot (+10): Lathed organic root with horizontal growth-ring creases,
 *   rounded shoulder & 5 arched feathery green foliage fronds (2 draw calls)
 * - Radiant Golden Broccoli (+25): Curved branching emerald stalk + organic bumpy micro-budded
 *   brushed-gold clearcoat floret crown (2 draw calls)
 * - Glossy Ruby Strawberry (+25): Heart-shaped lathed clearcoat berry + 24 Fibonacci-spiral
 *   golden teardrop seeds + 6-petal curved leafy calyx & stem (3 draw calls)
 * - Feathered sculpted airborne wings (`ExtrudeGeometry`) & shared pooled ground/beam markers
 *   with zero per-spawn geometry allocations.
 */

export interface V2CollectibleAssetLibrary {
  lettuceOuterMat: THREE.MeshPhysicalMaterial;
  lettuceHeartMat: THREE.MeshStandardMaterial;
  carrotRootMat: THREE.MeshPhysicalMaterial;
  leafGreenMat: THREE.MeshPhysicalMaterial;
  goldFloretMat: THREE.MeshPhysicalMaterial;
  strawberryRubyMat: THREE.MeshPhysicalMaterial;
  strawberrySeedMat: THREE.MeshStandardMaterial;
  featheredWingMat: THREE.MeshPhysicalMaterial;

  lettuceLeavesGeo: THREE.BufferGeometry;
  lettuceHeartGeo: THREE.BufferGeometry;

  carrotRootGeo: THREE.BufferGeometry;
  carrotFrondsGeo: THREE.BufferGeometry;

  broccoliStalkGeo: THREE.BufferGeometry;
  broccoliCrownGeo: THREE.BufferGeometry;

  strawberryBerryGeo: THREE.BufferGeometry;
  strawberrySeedsGeo: THREE.BufferGeometry;
  strawberryCalyxGeo: THREE.BufferGeometry;

  // Shared ground & airborne indicator geometries (zero per-spawn allocation!)
  groundShadowAirGeo: THREE.BufferGeometry;
  groundShadowLowGeo: THREE.BufferGeometry;
  groundRingAirGeo: THREE.BufferGeometry;
  groundRingLowGeo: THREE.BufferGeometry;
  airBeamUnitGeo: THREE.BufferGeometry;
  risingRingGeo: THREE.BufferGeometry;
  airHaloGeo: THREE.BufferGeometry;
  leftWingGeo: THREE.BufferGeometry;
  rightWingGeo: THREE.BufferGeometry;

  dispose: () => void;
}

function mergeCleanParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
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
    throw new Error('Failed to merge V2 collectible geometries');
  }
  return ensureAoUv(merged);
}

function placeClone(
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

/**
 * Procedural crisp lettuce leaf canvas texture with pale-white central midrib & branching veins.
 */
function createLettuceLeafTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0.0, '#d8f29e'); // crisp pale stem base
  grad.addColorStop(0.32, '#7fd656');
  grad.addColorStop(0.75, '#4db83b');
  grad.addColorStop(1.0, '#6cd44a'); // sunlit ruffled edge
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle organic mottling
  for (let i = 0; i < 65; i++) {
    const x = (Math.sin(i * 19.7) * 0.5 + 0.5) * size;
    const y = (Math.cos(i * 31.3) * 0.5 + 0.5) * size;
    const r = 12 + (i % 16);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(215, 250, 155, 0.14)' : 'rgba(34, 110, 28, 0.12)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central pale crisp midrib + delicate lateral veins
  ctx.strokeStyle = 'rgba(232, 252, 192, 0.72)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.quadraticCurveTo(size * 0.51, size * 0.5, size * 0.5, size * 0.12);
  ctx.stroke();

  ctx.lineWidth = 3.2;
  ctx.strokeStyle = 'rgba(218, 248, 168, 0.52)';
  for (let i = 0; i < 7; i++) {
    const sy = size * (0.88 - i * 0.11);
    const span = size * (0.18 + (1 - Math.abs(i - 3) / 4) * 0.24);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(size * 0.5, sy);
      ctx.quadraticCurveTo(
        size * 0.5 + side * span * 0.55,
        sy - 12,
        size * 0.5 + side * span,
        sy - 34,
      );
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Sculpts a single cupped, wavy-edged crisp botanical lettuce leaf (origin at leaf stem base).
 */
function createRuffledLettuceLeafGeo(
  width: number,
  height: number,
  cupDepth: number,
  ruffleAmp: number,
  phase: number,
): THREE.BufferGeometry {
  const segU = 8;
  const segV = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = base stem, 1 = ruffled upper margin
    // Fan-shaped leaf envelope (narrow base -> broad round upper blade)
    const wEnv = Math.sin(Math.pow(v, 0.62) * Math.PI * 0.92);
    const halfW = width * (0.18 + wEnv * 0.82);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0..1 across width
      const s = u * 2 - 1; // -1..1
      const x = s * halfW;

      // Cupped bowl curvature + graceful outward curl near the top edge
      const cupZ = (1 - s * s) * Math.sin(v * Math.PI) * cupDepth - v * v * cupDepth * 0.45;

      // Wavy ruffled margin concentrated near the outer rim (v > 0.45 and |s| > 0.35)
      const rimMask = THREE.MathUtils.smoothstep(v, 0.35, 1.0) * (0.45 + 0.55 * Math.abs(s));
      const ruffle =
        (Math.sin(s * 9.5 + phase) * 0.65 + Math.cos(s * 16.0 - phase * 1.4) * 0.35) *
        ruffleAmp *
        rimMask;

      const y = v * height + ruffle * 0.35;
      const z = cupZ + ruffle;

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const d = (iv + 1) * stride + iu;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Builds a complete crisp multi-layered ruffled lettuce rosette (outer leaves + tender heart).
 */
function buildLettuceGeos(): { leavesGeo: THREE.BufferGeometry; heartGeo: THREE.BufferGeometry } {
  const leafParts: THREE.BufferGeometry[] = [];

  // Outer rosette tier (6 lush wide ruffled leaves blooming outward)
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const leaf = createRuffledLettuceLeafGeo(0.27, 0.46, 0.13, 0.044, i * 1.7);
    // Tilt outward from center and wrap around Y
    const m = new THREE.Matrix4()
      .makeRotationY(angle)
      .multiply(new THREE.Matrix4().makeTranslation(0, -0.2, 0.11))
      .multiply(new THREE.Matrix4().makeRotationX(0.46 + (i % 2) * 0.08));
    leaf.applyMatrix4(m);
    leafParts.push(leaf);
  }

  // Inner upright tier (4 tighter curling crisp leaves cradling the heart)
  for (let i = 0; i < 4; i++) {
    const angle = ((i + 0.5) / 4) * Math.PI * 2;
    const leaf = createRuffledLettuceLeafGeo(0.22, 0.38, 0.11, 0.032, i * 2.3 + 0.8);
    const m = new THREE.Matrix4()
      .makeRotationY(angle)
      .multiply(new THREE.Matrix4().makeTranslation(0, -0.17, 0.055))
      .multiply(new THREE.Matrix4().makeRotationX(0.22));
    leaf.applyMatrix4(m);
    leafParts.push(leaf);
  }

  const leavesGeo = mergeCleanParts(leafParts);
  leafParts.forEach((g) => g.dispose());

  // Tender pale-lime crisp inner heart bud
  const heartGeo = new THREE.SphereGeometry(0.19, 14, 12);
  heartGeo.scale(1.0, 1.12, 1.0);
  heartGeo.translate(0, -0.02, 0);
  const pos = heartGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const f = 1 + Math.sin(Math.atan2(z, x) * 5 + y * 9) * 0.06;
    pos.setXYZ(i, x * f, y, z * f);
  }
  pos.needsUpdate = true;
  heartGeo.computeVertexNormals();

  return { leavesGeo, heartGeo: ensureAoUv(heartGeo) };
}

/**
 * Sculpts a gourmet tapered organic carrot root with horizontal root growth-ring creases
 * plus 5 arched curved botanical green fronds (zero cones!).
 */
function buildCarrotGeos(): { rootGeo: THREE.BufferGeometry; frondsGeo: THREE.BufferGeometry } {
  // Lathe profile from pointed bottom tip (y=-0.38) up to rounded shoulder crown (y=+0.34)
  const pts: THREE.Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = tip, 1 = shoulder
    const y = -0.38 + t * 0.72;
    let r: number;
    if (t < 0.06) {
      r = 0.002 + (t / 0.06) * 0.03;
    } else if (t > 0.88) {
      // Rounded carrot shoulder crown
      const c = (t - 0.88) / 0.12;
      r = 0.175 * Math.cos(c * Math.PI * 0.48);
    } else {
      // Plump organic taper with gentle horizontal growth-ring creases
      const bodyT = (t - 0.06) / 0.82;
      const baseR = 0.03 + Math.pow(bodyT, 0.72) * 0.15;
      const crease = Math.sin(bodyT * Math.PI * 12) * 0.0065;
      r = Math.max(0.008, baseR + crease);
    }
    pts.push(new THREE.Vector2(Math.max(0.001, r), y));
  }
  pts.push(new THREE.Vector2(0.001, 0.345));

  const rootGeo = new THREE.LatheGeometry(pts, 20);
  // Subtle organic natural curvature & jaunty presentation tilt
  const pos = rootGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const bend = Math.sin(((y + 0.38) / 0.72) * Math.PI) * 0.025;
    x += bend;
    z += bend * 0.3;
    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  rootGeo.rotateZ(0.24);
  rootGeo.computeVertexNormals();

  // 5 arched multi-segment feathery green carrot fronds (curved ribbed leaves!)
  const frondParts: THREE.BufferGeometry[] = [];
  const buildCurvedFrond = (len: number, maxW: number, arch: number): THREE.BufferGeometry => {
    const segs = 6;
    const fPos: number[] = [];
    const fUvs: number[] = [];
    const fIdx: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = maxW * Math.sin(Math.pow(t, 0.55) * Math.PI) + (1 - t) * 0.012;
      const y = t * len;
      const z = t * t * arch;
      const fold = 0.014 * Math.sin(t * Math.PI);
      // 3 verts per row: left edge, central midrib, right edge (V-folded botanical leaf!)
      fPos.push(-w, y, z + fold, 0, y, z - fold * 0.5, w, y, z + fold);
      fUvs.push(0, t, 0.5, t, 1, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = s * 3;
      const r1 = (s + 1) * 3;
      fIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      fIdx.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(fUvs, 2));
    g.setIndex(fIdx);
    g.computeVertexNormals();
    return ensureAoUv(g);
  };

  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.3;
    const len = 0.3 + (i % 2) * 0.06;
    const frond = buildCurvedFrond(len, 0.065, 0.13);
    frond.rotateX(0.28);
    frond.rotateY(angle);
    frond.translate(0, 0.32, 0);
    frond.rotateZ(0.24);
    frondParts.push(frond);
  }
  const frondsGeo = mergeCleanParts(frondParts);
  frondParts.forEach((g) => g.dispose());

  return { rootGeo: ensureAoUv(rootGeo), frondsGeo };
}

/**
 * Sculpts a Radiant Golden Broccoli with a curved branching organic stalk and a lush
 * multi-clustered micro-budded golden floret crown.
 */
function buildGoldenBroccoliGeos(): {
  stalkGeo: THREE.BufferGeometry;
  crownGeo: THREE.BufferGeometry;
} {
  // Curved main stalk + 3 forked upper sub-branches (swept smooth tubes)
  const stalkParts: THREE.BufferGeometry[] = [];
  const mainPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.36),
    new THREE.Vector2(0.115, -0.34),
    new THREE.Vector2(0.11, -0.18),
    new THREE.Vector2(0.13, -0.02),
    new THREE.Vector2(0.155, 0.09),
    new THREE.Vector2(0.001, 0.12),
  ];
  stalkParts.push(new THREE.LatheGeometry(mainPts, 14));

  const branchTargets: [number, number, number][] = [
    [-0.17, 0.14, 0.09],
    [0.18, 0.13, 0.08],
    [0.0, 0.15, -0.16],
  ];
  for (const [bx, by, bz] of branchTargets) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.06, 0),
      new THREE.Vector3(bx * 0.55, 0.04, bz * 0.55),
      new THREE.Vector3(bx, by, bz),
    ]);
    stalkParts.push(new THREE.TubeGeometry(curve, 8, 0.058, 8, false));
  }

  const stalkGeo = mergeCleanParts(stalkParts);
  stalkParts.forEach((g) => g.dispose());

  // Sculpted organic bumpy broccoli floret dome clusters (displaced high-detail icosahedra!)
  const makeFloretCluster = (radius: number, seed: number): THREE.BufferGeometry => {
    const g = new THREE.IcosahedronGeometry(radius, 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const len = Math.sqrt(x * x + y * y + z * z) || 1;
      const nx = x / len;
      const ny = y / len;
      const nz = z / len;
      // Organic clustered broccoli micro-buds
      const bud =
        Math.sin(nx * 13 + seed) * Math.cos(ny * 13 - seed) * Math.sin(nz * 13 + seed * 0.7) * 0.14 +
        Math.cos(nx * 23 - nz * 19 + seed) * 0.06;
      const rScale = 1.0 + bud;
      // Gently dome top, slightly flatter underside
      const yScale = ny < 0 ? 0.76 : 1.02;
      pos.setXYZ(i, x * rScale, y * rScale * yScale, z * rScale);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return ensureAoUv(g);
  };

  const crownSpecs: [number, number, number, number, number][] = [
    [0, 0.23, 0, 0.22, 1.1],
    [-0.19, 0.15, 0.1, 0.165, 2.7],
    [0.19, 0.14, 0.09, 0.165, 4.3],
    [0.01, 0.15, -0.18, 0.17, 5.9],
    [-0.12, 0.22, -0.1, 0.145, 7.4],
    [0.13, 0.21, -0.09, 0.145, 9.1],
    [0.0, 0.14, 0.18, 0.15, 10.6],
  ];
  const crownParts = crownSpecs.map(([cx, cy, cz, r, s]) => {
    const f = makeFloretCluster(r, s);
    f.translate(cx, cy, cz);
    return f;
  });
  const crownGeo = mergeCleanParts(crownParts);
  crownParts.forEach((g) => g.dispose());

  return { stalkGeo, crownGeo };
}

/**
 * Sculpts a Glossy Heart-Shaped Ruby Strawberry with 24 Fibonacci-spiral golden seeds
 * and a curved 6-petal star-shaped green leafy calyx crown + stem.
 */
function buildStrawberryGeos(): {
  berryGeo: THREE.BufferGeometry;
  seedsGeo: THREE.BufferGeometry;
  calyxGeo: THREE.BufferGeometry;
} {
  // Heart-shaped plump strawberry profile via LatheGeometry
  const berryRadiusAt = (t: number): number => {
    // t = 0 (pointed bottom tip at y=-0.30) -> t = 1 (dimpled crown top at y=+0.30)
    if (t <= 0.001 || t >= 0.999) return 0.001;
    // Broad rounded shoulders around t = 0.72, gently tapering to sweet point at t = 0
    return Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.285 + 0.05 * Math.sin(t * Math.PI * 1.3));
  };

  const pts: THREE.Vector2[] = [];
  const segs = 20;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = -0.3 + t * 0.6;
    pts.push(new THREE.Vector2(Math.max(0.001, berryRadiusAt(t)), y));
  }
  const berryGeo = new THREE.LatheGeometry(pts, 24);
  berryGeo.computeVertexNormals();

  // 24 golden teardrop achenes (seeds) placed along a Fibonacci spiral directly on the berry surface!
  const seedProto = new THREE.SphereGeometry(0.024, 8, 6);
  seedProto.scale(0.8, 1.35, 0.65);
  const seedParts: THREE.BufferGeometry[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 24; i++) {
    const t = 0.16 + (i / 23) * 0.68;
    const theta = i * goldenAngle;
    const y = -0.3 + t * 0.6;
    const r = berryRadiusAt(t) * 0.99;
    const sx = Math.cos(theta) * r;
    const sz = Math.sin(theta) * r;
    seedParts.push(placeClone(seedProto, sx, y, sz, 0, -theta + Math.PI / 2, 0));
  }
  seedProto.dispose();
  const seedsGeo = mergeCleanParts(seedParts);
  seedParts.forEach((g) => g.dispose());

  // 6-petal curved leafy green star calyx + curved little stem
  const calyxParts: THREE.BufferGeometry[] = [];
  const sepalShape = new THREE.Shape();
  sepalShape.moveTo(0, 0);
  sepalShape.quadraticCurveTo(0.068, 0.07, 0.035, 0.18);
  sepalShape.quadraticCurveTo(0, 0.24, 0, 0.25);
  sepalShape.quadraticCurveTo(0, 0.24, -0.035, 0.18);
  sepalShape.quadraticCurveTo(-0.068, 0.07, 0, 0);

  const sepalGeo = new THREE.ExtrudeGeometry(sepalShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 8,
  });
  sepalGeo.translate(0, 0, -0.009);
  sepalGeo.rotateX(Math.PI / 2);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const g = sepalGeo.clone();
    // Curve sepal slightly down over the berry's top shoulders
    g.rotateX(0.32 + (i % 2) * 0.1);
    g.rotateY(a);
    g.translate(0, 0.3, 0);
    calyxParts.push(g);
  }
  sepalGeo.dispose();

  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.28, 0),
    new THREE.Vector3(0.015, 0.38, 0.01),
    new THREE.Vector3(0.055, 0.46, -0.015),
  ]);
  calyxParts.push(new THREE.TubeGeometry(stemCurve, 8, 0.022, 6, false));

  const calyxGeo = mergeCleanParts(calyxParts);
  calyxParts.forEach((g) => g.dispose());

  return { berryGeo: ensureAoUv(berryGeo), seedsGeo, calyxGeo };
}

/**
 * Sculpts a beveled 3-feather swept angel wing (pivoted at inner root `(0, 0, 0)` so
 * flap rotation looks graceful and organic instead of flat boxes!).
 */
function buildSculptedWingGeo(side: -1 | 1): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Wing extends outward along +X from root (0,0), then mirrored cleanly via vertex sign if side === -1
  shape.moveTo(0.0, 0.02);
  shape.quadraticCurveTo(0.14, 0.13, 0.34, 0.15);
  shape.quadraticCurveTo(0.41, 0.14, 0.39, 0.085);
  // Feather scallop 1
  shape.quadraticCurveTo(0.31, 0.06, 0.34, 0.02);
  // Feather scallop 2
  shape.quadraticCurveTo(0.26, -0.01, 0.27, -0.048);
  // Feather scallop 3
  shape.quadraticCurveTo(0.18, -0.07, 0.17, -0.095);
  shape.quadraticCurveTo(0.06, -0.085, 0.0, -0.04);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.012);

  if (side === -1) {
    // Rotate 180 deg around Y (zero negative scale -> preserves valid normals & winding!)
    geo.rotateY(Math.PI);
  }
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

export function createV2CollectibleLibrary(
  v2Tex: V2ProceduralTextureSet,
  maxAniso: number,
): V2CollectibleAssetLibrary {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const lettuceTex = createLettuceLeafTexture(Math.min(8, Math.max(1, maxAniso)));
  textures.push(lettuceTex);

  // Physically-based collectible materials with rich roughness/clearcoat contrast
  const lettuceOuterMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: lettuceTex,
      bumpMap: v2Tex.foliage.bumpMap,
      bumpScale: 0.045,
      roughness: 0.42,
      roughnessMap: v2Tex.foliage.roughnessMap,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.28,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
    }),
  );

  const lettuceHeartMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4f288,
      map: v2Tex.foliage.albedoDetail,
      bumpMap: v2Tex.foliage.bumpMap,
      bumpScale: 0.035,
      roughness: 0.56,
      envMapIntensity: 1.15,
    }),
  );

  const carrotRootMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xff761c,
      map: v2Tex.carrot.albedoDetail,
      bumpMap: v2Tex.carrot.bumpMap,
      bumpScale: 0.06,
      roughness: 0.58,
      roughnessMap: v2Tex.carrot.roughnessMap,
      metalness: 0.02,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
      envMapIntensity: 1.3,
    }),
  );

  const leafGreenMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x3eb844,
      map: v2Tex.foliage.albedoDetail,
      bumpMap: v2Tex.foliage.bumpMap,
      bumpScale: 0.04,
      roughness: 0.54,
      metalness: 0.02,
      clearcoat: 0.28,
      clearcoatRoughness: 0.32,
      side: THREE.DoubleSide,
      envMapIntensity: 1.2,
    }),
  );

  const goldFloretMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffd036,
      emissive: 0x7a4f00,
      emissiveIntensity: 0.45,
      map: v2Tex.organicDimple.albedoDetail,
      bumpMap: v2Tex.organicDimple.bumpMap,
      bumpScale: 0.075,
      roughness: 0.32,
      roughnessMap: v2Tex.organicDimple.roughnessMap,
      metalness: 0.74,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 2.0,
    }),
  );

  const strawberryRubyMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe61c34,
      emissive: 0x42040d,
      emissiveIntensity: 0.25,
      map: v2Tex.organicDimple.albedoDetail,
      bumpMap: v2Tex.organicDimple.bumpMap,
      bumpScale: 0.048,
      roughness: 0.28,
      roughnessMap: v2Tex.organicDimple.roughnessMap,
      metalness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      ior: 1.48,
      envMapIntensity: 1.85,
    }),
  );

  const strawberrySeedMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe478,
      emissive: 0x6b4e00,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.25,
      envMapIntensity: 1.4,
    }),
  );

  const featheredWingMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfffef8,
      emissive: 0xfff0b8,
      emissiveIntensity: 0.32,
      roughness: 0.32,
      metalness: 0.05,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
      transparent: true,
      opacity: 0.92,
      envMapIntensity: 1.4,
    }),
  );

  // Pre-sculpt all 4 collectibles
  const lettuce = buildLettuceGeos();
  const carrot = buildCarrotGeos();
  const broccoli = buildGoldenBroccoliGeos();
  const strawberry = buildStrawberryGeos();

  const lettuceLeavesGeo = regGeo(lettuce.leavesGeo);
  const lettuceHeartGeo = regGeo(lettuce.heartGeo);
  const carrotRootGeo = regGeo(carrot.rootGeo);
  const carrotFrondsGeo = regGeo(carrot.frondsGeo);
  const broccoliStalkGeo = regGeo(broccoli.stalkGeo);
  const broccoliCrownGeo = regGeo(broccoli.crownGeo);
  const strawberryBerryGeo = regGeo(strawberry.berryGeo);
  const strawberrySeedsGeo = regGeo(strawberry.seedsGeo);
  const strawberryCalyxGeo = regGeo(strawberry.calyxGeo);

  // Shared pooled ground & airborne indicators
  const groundShadowAirGeo = regGeo(new THREE.CircleGeometry(0.36, 18));
  groundShadowAirGeo.rotateX(-Math.PI / 2);
  const groundShadowLowGeo = regGeo(new THREE.CircleGeometry(0.34, 18));
  groundShadowLowGeo.rotateX(-Math.PI / 2);

  const groundRingAirGeo = regGeo(new THREE.RingGeometry(0.44, 0.6, 24));
  groundRingAirGeo.rotateX(-Math.PI / 2);
  const groundRingLowGeo = regGeo(new THREE.RingGeometry(0.35, 0.46, 24));
  groundRingLowGeo.rotateX(-Math.PI / 2);

  const airBeamUnitGeo = regGeo(new THREE.CylinderGeometry(0.085, 0.32, 1.0, 14, 1, true));
  const risingRingGeo = regGeo(new THREE.TorusGeometry(0.32, 0.032, 8, 20));
  risingRingGeo.rotateX(Math.PI / 2);

  const airHaloGeo = regGeo(new THREE.TorusGeometry(0.47, 0.034, 8, 24));
  airHaloGeo.rotateX(Math.PI / 2.6);

  const leftWingGeo = regGeo(buildSculptedWingGeo(-1));
  const rightWingGeo = regGeo(buildSculptedWingGeo(1));

  return {
    lettuceOuterMat,
    lettuceHeartMat,
    carrotRootMat,
    leafGreenMat,
    goldFloretMat,
    strawberryRubyMat,
    strawberrySeedMat,
    featheredWingMat,
    lettuceLeavesGeo,
    lettuceHeartGeo,
    carrotRootGeo,
    carrotFrondsGeo,
    broccoliStalkGeo,
    broccoliCrownGeo,
    strawberryBerryGeo,
    strawberrySeedsGeo,
    strawberryCalyxGeo,
    groundShadowAirGeo,
    groundShadowLowGeo,
    groundRingAirGeo,
    groundRingLowGeo,
    airBeamUnitGeo,
    risingRingGeo,
    airHaloGeo,
    leftWingGeo,
    rightWingGeo,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Instantiates a pre-sculpted V2 collectible item with exact V1 gameplay values,
 * airborne jump-signaling visuals, and ultra-low draw calls.
 */
export function buildV2Collectible(
  kind: CollectibleKind,
  lane: number,
  baseY: number,
  mats: WorldMaterialLibrary,
  lib: V2CollectibleAssetLibrary,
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

    const heart = new THREE.Mesh(lib.lettuceHeartGeo, lib.lettuceHeartMat);
    spinGroup.add(heart);

    const leaves = new THREE.Mesh(lib.lettuceLeavesGeo, lib.lettuceOuterMat);
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    spinGroup.add(leaves);
  } else if (kind === 'carrot') {
    points = 10;
    ringMat = mats.glowRingOrange;

    const root = new THREE.Mesh(lib.carrotRootGeo, lib.carrotRootMat);
    root.castShadow = true;
    root.receiveShadow = true;
    spinGroup.add(root);

    const fronds = new THREE.Mesh(lib.carrotFrondsGeo, lib.leafGreenMat);
    fronds.castShadow = true;
    spinGroup.add(fronds);
  } else if (kind === 'golden_broccoli') {
    points = 25;
    ringMat = mats.glowRingGold;

    const stalk = new THREE.Mesh(lib.broccoliStalkGeo, lib.leafGreenMat);
    stalk.castShadow = true;
    spinGroup.add(stalk);

    const crown = new THREE.Mesh(lib.broccoliCrownGeo, lib.goldFloretMat);
    crown.castShadow = true;
    crown.receiveShadow = true;
    spinGroup.add(crown);
  } else {
    points = 25;
    ringMat = mats.glowRingGold;

    const berry = new THREE.Mesh(lib.strawberryBerryGeo, lib.strawberryRubyMat);
    berry.castShadow = true;
    berry.receiveShadow = true;
    spinGroup.add(berry);

    const seeds = new THREE.Mesh(lib.strawberrySeedsGeo, lib.strawberrySeedMat);
    spinGroup.add(seeds);

    const calyx = new THREE.Mesh(lib.strawberryCalyxGeo, lib.leafGreenMat);
    calyx.castShadow = true;
    spinGroup.add(calyx);
  }

  // Ground reference shadow & glowing ring directly on road surface (y = 0.04)
  const groundShadow = new THREE.Mesh(
    isAirborne ? lib.groundShadowAirGeo : lib.groundShadowLowGeo,
    mats.airGroundShadow,
  );
  groundShadow.position.y = 0.038;
  group.add(groundShadow);

  const groundRing = new THREE.Mesh(
    isAirborne ? lib.groundRingAirGeo : lib.groundRingLowGeo,
    ringMat,
  );
  groundRing.position.y = 0.045;
  group.add(groundRing);

  if (isAirborne) {
    const airHalo = new THREE.Mesh(lib.airHaloGeo, ringMat);
    visualGroup.add(airHalo);

    // Sculpted 3-feather fluttering wings pivoted cleanly at inner shoulder!
    leftWing = new THREE.Mesh(lib.leftWingGeo, lib.featheredWingMat);
    leftWing.position.set(-0.36, 0.06, 0);
    leftWing.rotation.z = 0.25;
    visualGroup.add(leftWing);

    rightWing = new THREE.Mesh(lib.rightWingGeo, lib.featheredWingMat);
    rightWing.position.set(0.36, 0.06, 0);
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
