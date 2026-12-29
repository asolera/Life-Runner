import * as THREE from 'three';
import { ensureAoUv } from './proceduralTextures';

/**
 * Procedural Recursive Fractal 3D Tree Generator
 * Inspired by Dan Greenheck's Codrops article:
 * "Fractals to Forests: Creating Realistic 3D Trees with Three.js" (ez-tree architecture).
 *
 * Implements:
 * - Seeded deterministic PRNG so multiple distinct species archetypes are pre-built once at load
 * - Multi-level recursive `generateBranch` skeletal tubing (`sections`, `segments`, `taper`,
 *   radius-scaled `gnarliness`, helical `twist`, root buttress flare, and phototropic/gravity `force`)
 * - Crossed Double-Billboard (`Billboard.Double`) leaf clusters anchored organically along
 *   terminal twigs & upper limbs so authentic dark branching forks peek through the canopy
 * - Outward-blended spherical canopy normals on foliage quads for cohesive painterly volume
 * - Outputs exactly 2 unified BufferGeometries per tree (`woodGeo`, `leafGeo`) = 2 draw calls total!
 */

export interface FractalBranchLevelConfig {
  length: number;
  radius: number;
  sections: number;
  segments: number;
  taper: number;
  gnarliness: number;
  twist: number;
  children: number;
  childStart: number; // 0..1 fraction along parent where children begin sprouting
  childAngle: number; // Radians away from parent axis
  childAngleVariance: number;
}

export interface FractalTreeConfig {
  seed: number;
  type: 'deciduous' | 'evergreen';
  levels: FractalBranchLevelConfig[];
  forceDirection: THREE.Vector3;
  forceStrength: number;
  rootFlare: number;
  leafCountPerTerminal: number;
  leafSize: number;
  leafSizeVariance: number;
  leafStartLevel: number;
  canopyCenterY: number;
}

export interface GeneratedFractalTreeGeometries {
  woodGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface BranchSection {
  origin: THREE.Vector3;
  orientation: THREE.Quaternion;
  radius: number;
  t: number;
}

interface MeshAccumulator {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _euler = new THREE.Euler();
const _rotQ = new THREE.Quaternion();
const _forceQ = new THREE.Quaternion();
const _radial = new THREE.Vector3();
const _vPos = new THREE.Vector3();
const _vNorm = new THREE.Vector3();
const _leafRot = new THREE.Quaternion();

function buildIndexedBufferGeometry(acc: MeshAccumulator): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2));
  geo.setIndex(acc.indices);
  geo.computeBoundingSphere();
  return ensureAoUv(geo);
}

/**
 * Generates a complete procedural fractal tree (`woodGeo` + `leafGeo`) in 2 single-draw-call meshes.
 */
export function generateFractalTree(config: FractalTreeConfig): GeneratedFractalTreeGeometries {
  const rand = createMulberry32(config.seed);
  const randRange = (min: number, max: number) => min + rand() * (max - min);

  const wood: MeshAccumulator = { positions: [], normals: [], uvs: [], indices: [] };
  const leaves: MeshAccumulator = { positions: [], normals: [], uvs: [], indices: [] };

  const forceDir = config.forceDirection.clone().normalize();
  const canopyCenter = new THREE.Vector3(0, config.canopyCenterY, 0);

  /**
   * Appends a crossed Double-Billboard leaf cluster (2 perpendicular cupped quads)
   * anchored cleanly to a terminal branch section, with outward-blended canopy normals!
   */
  const addDoubleBillboardLeaf = (
    origin: THREE.Vector3,
    branchOrientation: THREE.Quaternion,
    size: number,
    isEvergreen: boolean,
  ) => {
    const halfW = size * 0.52;
    const height = size * (isEvergreen ? 1.15 : 1.0);

    // Slight organic orientation variation around the parent twig direction
    _euler.set(
      randRange(-0.45, 0.45),
      randRange(0, Math.PI * 2),
      randRange(-0.45, 0.45),
    );
    _leafRot.copy(branchOrientation).multiply(_rotQ.setFromEuler(_euler));

    // Two intersecting quads at 90° (Codrops `Billboard.Double` pattern) for lush 360° volume
    for (let planeIdx = 0; planeIdx < 2; planeIdx++) {
      const planeAngle = planeIdx * (Math.PI * 0.5);
      const cosP = Math.cos(planeAngle);
      const sinP = Math.sin(planeAngle);
      const baseVertex = leaves.positions.length / 3;

      // 4 corners pivoted near stem base (y = -0.15*h .. +0.85*h) so card hugs the branch naturally
      const localCorners: [number, number, number, number, number][] = [
        [-halfW, -height * 0.14, 0.0, 0, 0],
        [halfW, -height * 0.14, 0.0, 1, 0],
        [halfW, height * 0.86, isEvergreen ? -size * 0.14 : size * 0.08, 1, 1],
        [-halfW, height * 0.86, isEvergreen ? -size * 0.14 : size * 0.08, 0, 1],
      ];

      for (const [lx, ly, lz, u, v] of localCorners) {
        // Rotate around local Y by 0° or 90° for the double-billboard cross
        const rx = lx * cosP - lz * sinP;
        const rz = lx * sinP + lz * cosP;

        _vPos.set(rx, ly, rz).applyQuaternion(_leafRot).add(origin);
        leaves.positions.push(_vPos.x, _vPos.y, _vPos.z);

        // Outward-blended spherical canopy normal (eliminates dark flat-card seams!)
        _vNorm.copy(_vPos).sub(canopyCenter);
        _vNorm.y += 0.65;
        if (_vNorm.lengthSq() < 0.0001) _vNorm.set(0, 1, 0);
        _vNorm.normalize();
        leaves.normals.push(_vNorm.x, _vNorm.y, _vNorm.z);
        leaves.uvs.push(u, v);
      }

      leaves.indices.push(
        baseVertex + 0,
        baseVertex + 1,
        baseVertex + 2,
        baseVertex + 0,
        baseVertex + 2,
        baseVertex + 3,
      );
    }
  };

  /**
   * Core recursive fractal branch builder (`generateBranch` from Codrops / ez-tree):
   * Advances section-by-section, applying radius-scaled gnarliness, twist, taper & tropism force,
   * then spawns child branches & terminal double-billboard leaf clusters.
   */
  const generateBranch = (
    startOrigin: THREE.Vector3,
    startOrientation: THREE.Quaternion,
    levelIdx: number,
    parentRadius: number,
    lengthScale = 1.0,
  ) => {
    const lvl = config.levels[levelIdx];
    const sections = lvl.sections;
    const segments = lvl.segments;
    const branchLength = lvl.length * lengthScale;
    const startRadius = levelIdx === 0 ? lvl.radius : Math.min(lvl.radius, parentRadius * 0.84);
    const sectionLength = branchLength / sections;

    const curOrigin = startOrigin.clone();
    const curOrient = startOrientation.clone();
    const recordedSections: BranchSection[] = [];
    const ringStartIndices: number[] = [];

    // 1. Extrude tapered, gnarled cylindrical rings along the branch path
    for (let s = 0; s <= sections; s++) {
      const t = s / sections;
      let radius = startRadius * (1.0 - lvl.taper * t);

      // Organic root buttress flare at trunk base (level 0)
      if (levelIdx === 0 && t < 0.22 && config.rootFlare > 0) {
        const flareT = 1.0 - t / 0.22;
        radius *= 1.0 + config.rootFlare * flareT * flareT;
      }

      // Close terminal branch tips smoothly into a natural point
      if (s === sections && levelIdx === config.levels.length - 1) {
        radius = Math.max(0.012, radius * 0.35);
      } else {
        radius = Math.max(0.016, radius);
      }

      recordedSections.push({
        origin: curOrigin.clone(),
        orientation: curOrient.clone(),
        radius,
        t,
      });

      const ringBase = wood.positions.length / 3;
      ringStartIndices.push(ringBase);

      // Build ring of vertices (segments + 1 for clean UV seam)
      for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);

        // Subtle root-ridge fluting near the base of level 0 trunk
        const flute =
          levelIdx === 0 && t < 0.25
            ? 1.0 + Math.sin(angle * 5.0) * 0.1 * (1.0 - t / 0.25)
            : 1.0;

        _radial.set(cosA * radius * flute, 0, sinA * radius * flute).applyQuaternion(curOrient);
        _vPos.copy(curOrigin).add(_radial);
        _vNorm.copy(_radial).normalize();

        wood.positions.push(_vPos.x, _vPos.y, _vPos.z);
        wood.normals.push(_vNorm.x, _vNorm.y, _vNorm.z);
        wood.uvs.push(i / segments, (t * branchLength) / Math.max(0.35, startRadius * 3.8));
      }

      // Advance to next section: apply radius-scaled gnarliness, helical twist & external tropism force
      if (s < sections) {
        const gnarlAmp = lvl.gnarliness / Math.sqrt(Math.max(0.06, radius));
        _euler.set(
          randRange(-gnarlAmp, gnarlAmp),
          lvl.twist,
          randRange(-gnarlAmp, gnarlAmp),
        );
        curOrient.multiply(_rotQ.setFromEuler(_euler));

        // Gently steer branch direction toward phototropic/gravity force vector
        _dir.copy(_up).applyQuaternion(curOrient).normalize();
        const forceWeight =
          config.type === 'evergreen' && levelIdx > 0
            ? config.forceStrength * (1.25 - t * 0.65) // Pine boughs droop then gently upturn at tips
            : config.forceStrength * (0.4 + levelIdx * 0.35);
        _forceQ.setFromUnitVectors(_dir, forceDir);
        curOrient.slerp(
          _rotQ.copy(_forceQ).multiply(curOrient),
          THREE.MathUtils.clamp(forceWeight * 0.18, 0, 0.45),
        );
        curOrient.normalize();

        _dir.copy(_up).applyQuaternion(curOrient).multiplyScalar(sectionLength);
        curOrigin.add(_dir);
      }
    }

    // 2. Stitch adjacent rings into clean counter-clockwise triangles
    for (let s = 0; s < sections; s++) {
      const r0 = ringStartIndices[s];
      const r1 = ringStartIndices[s + 1];
      for (let i = 0; i < segments; i++) {
        const a = r0 + i;
        const b = r0 + i + 1;
        const c = r1 + i;
        const d = r1 + i + 1;
        wood.indices.push(a, c, b, b, c, d);
      }
    }

    // 3. Recursively spawn child branches along parent sections
    const nextLevelIdx = levelIdx + 1;
    if (nextLevelIdx < config.levels.length && lvl.children > 0) {
      const goldenAngle = 2.39996323; // ~137.5° phyllotaxis for natural non-overlapping branch spirals!
      const radialPhase = rand() * Math.PI * 2;

      for (let c = 0; c < lvl.children; c++) {
        const frac = lvl.children === 1 ? 0.85 : c / (lvl.children - 1);
        const childT = THREE.MathUtils.clamp(
          lvl.childStart + frac * (0.96 - lvl.childStart) + randRange(-0.04, 0.04),
          lvl.childStart,
          0.97,
        );

        // Interpolate exact origin, orientation & radius along parent sections
        const exactIdx = childT * sections;
        const idx0 = Math.min(sections - 1, Math.floor(exactIdx));
        const idx1 = idx0 + 1;
        const alpha = exactIdx - idx0;

        const sec0 = recordedSections[idx0];
        const sec1 = recordedSections[idx1];
        const childOrigin = sec0.origin.clone().lerp(sec1.origin, alpha);
        const childOrient = sec0.orientation.clone().slerp(sec1.orientation, alpha);
        const parentRadAtSpot = THREE.MathUtils.lerp(sec0.radius, sec1.radius, alpha);

        // Phyllotaxis radial angle + natural outward pitch
        const radialAngle = radialPhase + c * goldenAngle + randRange(-0.28, 0.28);
        const pitchAngle = lvl.childAngle + randRange(-lvl.childAngleVariance, lvl.childAngleVariance);

        _euler.set(pitchAngle, radialAngle, 0, 'YXZ');
        childOrient.multiply(_rotQ.setFromEuler(_euler)).normalize();

        // Evergreen pines taper child bough length cleanly toward the apex (conical crown!)
        const childLenScale =
          config.type === 'evergreen' && levelIdx === 0
            ? THREE.MathUtils.lerp(1.22, 0.28, frac)
            : THREE.MathUtils.lerp(1.06, 0.72, frac) * randRange(0.86, 1.12);

        generateBranch(childOrigin, childOrient, nextLevelIdx, parentRadAtSpot, childLenScale);
      }
    }

    // 4. Populate Crossed Double-Billboard Leaf Clusters along upper limbs & terminal twigs
    if (levelIdx >= config.leafStartLevel) {
      const isEvergreen = config.type === 'evergreen';
      const count = config.leafCountPerTerminal;

      for (let l = 0; l < count; l++) {
        const lt = count === 1 ? 0.96 : THREE.MathUtils.lerp(isEvergreen ? 0.28 : 0.42, 1.0, l / (count - 1));
        const exactIdx = lt * sections;
        const idx0 = Math.min(sections, Math.floor(exactIdx));
        const idx1 = Math.min(sections, idx0 + 1);
        const alpha = exactIdx - idx0;

        const sec0 = recordedSections[idx0];
        const sec1 = recordedSections[idx1];
        const leafPos = sec0.origin.clone().lerp(sec1.origin, alpha);
        const leafOrient = sec0.orientation.clone().slerp(sec1.orientation, alpha);

        // Slight jitter around twig so clusters interlock organically
        leafPos.x += randRange(-0.18, 0.18);
        leafPos.y += randRange(-0.12, 0.16);
        leafPos.z += randRange(-0.18, 0.18);

        const sizeScale = isEvergreen ? THREE.MathUtils.lerp(1.12, 0.75, lt) : 1.0;
        const size =
          config.leafSize *
          sizeScale *
          (1.0 + randRange(-config.leafSizeVariance, config.leafSizeVariance));

        addDoubleBillboardLeaf(leafPos, leafOrient, size, isEvergreen);
      }
    }
  };

  // Start root Level 0 trunk upright from y = -0.05 (grounded flush in soil with root flare!)
  generateBranch(
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Quaternion(),
    0,
    config.levels[0].radius,
    1.0,
  );

  // Add a compact evergreen apex spire tuft at the very top of conifer trunks
  if (config.type === 'evergreen') {
    const apexY = config.levels[0].length * 0.96;
    addDoubleBillboardLeaf(
      new THREE.Vector3(0, apexY, 0),
      new THREE.Quaternion(),
      config.leafSize * 0.85,
      true,
    );
  }

  return {
    woodGeo: buildIndexedBufferGeometry(wood),
    leafGeo: buildIndexedBufferGeometry(leaves),
  };
}

// ============================================================================
// SPECIES PRESETS (Tuned for high botanical realism + ultra-low triangle budget)
// ============================================================================

export function createBroadleafFractalPreset(seed: number): FractalTreeConfig {
  return {
    seed,
    type: 'deciduous',
    rootFlare: 0.58,
    forceDirection: new THREE.Vector3(0, 1, 0),
    forceStrength: 0.48,
    leafStartLevel: 2,
    leafCountPerTerminal: 2,
    leafSize: 1.55,
    leafSizeVariance: 0.22,
    canopyCenterY: 3.45,
    levels: [
      // Level 0: Flared gnarled trunk
      {
        length: 2.35,
        radius: 0.25,
        sections: 5,
        segments: 7,
        taper: 0.42,
        gnarliness: 0.06,
        twist: 0.12,
        children: 5,
        childStart: 0.58,
        childAngle: 0.62,
        childAngleVariance: 0.22,
      },
      // Level 1: Forked primary oak/maple boughs
      {
        length: 1.55,
        radius: 0.13,
        sections: 4,
        segments: 5,
        taper: 0.52,
        gnarliness: 0.09,
        twist: 0.14,
        children: 3,
        childStart: 0.42,
        childAngle: 0.56,
        childAngleVariance: 0.24,
      },
      // Level 2: Fine terminal twigs carrying crossed double-billboard leaf crowns
      {
        length: 0.92,
        radius: 0.06,
        sections: 2,
        segments: 4,
        taper: 0.65,
        gnarliness: 0.1,
        twist: 0.1,
        children: 0,
        childStart: 0.5,
        childAngle: 0.5,
        childAngleVariance: 0.2,
      },
    ],
  };
}

export function createPineFractalPreset(seed: number): FractalTreeConfig {
  return {
    seed,
    type: 'evergreen',
    rootFlare: 0.48,
    forceDirection: new THREE.Vector3(0, -1, 0),
    forceStrength: 0.62,
    leafStartLevel: 1,
    leafCountPerTerminal: 2,
    leafSize: 1.48,
    leafSizeVariance: 0.18,
    canopyCenterY: 3.1,
    levels: [
      // Level 0: Tall straight-tapered conifer trunk
      {
        length: 4.95,
        radius: 0.23,
        sections: 6,
        segments: 7,
        taper: 0.86,
        gnarliness: 0.025,
        twist: 0.05,
        children: 15,
        childStart: 0.26,
        childAngle: 1.18,
        childAngleVariance: 0.14,
      },
      // Level 1: Whorled drooping evergreen boughs carrying feathered double-billboard pine sprays
      {
        length: 1.45,
        radius: 0.075,
        sections: 3,
        segments: 4,
        taper: 0.72,
        gnarliness: 0.045,
        twist: 0.04,
        children: 0,
        childStart: 0.5,
        childAngle: 0.5,
        childAngleVariance: 0.15,
      },
    ],
  };
}

/**
 * Ultra-lean LOD fractal tree preset for the 84 GPU-instanced distant horizon groves.
 * Gives authentic forked trunks & organic crowns across the horizon in only 2 instanced draw calls!
 */
export function createDistantLodFractalPreset(seed: number): FractalTreeConfig {
  return {
    seed,
    type: 'deciduous',
    rootFlare: 0.35,
    forceDirection: new THREE.Vector3(0, 1, 0),
    forceStrength: 0.45,
    leafStartLevel: 1,
    leafCountPerTerminal: 2,
    leafSize: 1.95,
    leafSizeVariance: 0.16,
    canopyCenterY: 3.3,
    levels: [
      {
        length: 2.4,
        radius: 0.26,
        sections: 3,
        segments: 5,
        taper: 0.45,
        gnarliness: 0.05,
        twist: 0.08,
        children: 4,
        childStart: 0.62,
        childAngle: 0.65,
        childAngleVariance: 0.18,
      },
      {
        length: 1.35,
        radius: 0.12,
        sections: 2,
        segments: 4,
        taper: 0.62,
        gnarliness: 0.07,
        twist: 0.08,
        children: 0,
        childStart: 0.5,
        childAngle: 0.5,
        childAngleVariance: 0.2,
      },
    ],
  };
}
