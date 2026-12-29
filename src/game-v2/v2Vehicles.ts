import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ObstacleEntity, WorldMaterialLibrary } from '../game/worldModels';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 High-Poly 3D-Sculpted Vehicles with Automotive Clearcoat (`MeshPhysicalMaterial`):
 * - Uses `threejs-object-sculptor` + `threejs-procedural-geometry` techniques:
 *   1. Multi-segment beveled side-profile extrusions refined by 3D vertex sculpting
 *      (lateral tumblehome inward taper, barrel door curvature, plan-view nose/tail rounding,
 *      and domed hood/roof crown) so clearcoat highlights sweep smoothly in all 3 axes.
 *   2. Curved wrap-around extruded bumpers, beveled grilles, swept roof rails & rear spoilers
 *      (zero boxy bumpers or slab-sided cabins).
 *   3. Two distinct sculpted archetypes pre-merged at load time:
 *      - Sport Fastback Sedan
 *      - Compact Urban Crossover SUV (with brushed-chrome roof rails & rear hatch spoiler)
 *   4. True physically-based Clearcoat ("casaco transparente") lacquer (`clearcoat: 1.0`,
 *      `clearcoatRoughness: 0.05`), metallic flake bump, HDRI reflections, and spinning
 *      `LatheGeometry` tires with 5-spoke alloy rims & red brake calipers.
 * - Pre-merged by material via `mergeGeometries` so each car renders in only 17 draw calls.
 */

export interface V2VehicleVariantGeometries {
  mergedPaintGeo: THREE.BufferGeometry;
  mergedGlassGeo: THREE.BufferGeometry;
  mergedMatteTrimGeo: THREE.BufferGeometry;
  mergedChromeGeo: THREE.BufferGeometry;
  mergedHeadlightGeo: THREE.BufferGeometry;
  mergedTaillightGeo: THREE.BufferGeometry;
  mergedPlateGeo: THREE.BufferGeometry;
  mergedBrakeDiscGeo: THREE.BufferGeometry;
  mergedCaliperGeo: THREE.BufferGeometry;
}

export interface V2VehicleAssetLibrary {
  clearcoatPaints: THREE.MeshPhysicalMaterial[];
  clearcoatGlass: THREE.MeshPhysicalMaterial;
  chromeTrim: THREE.MeshPhysicalMaterial;
  matteTrim: THREE.MeshStandardMaterial;
  brakeCaliper: THREE.MeshStandardMaterial;
  brakeDisc: THREE.MeshStandardMaterial;
  headlightLens: THREE.MeshPhysicalMaterial;
  taillightLens: THREE.MeshPhysicalMaterial;
  plateMat: THREE.MeshStandardMaterial;

  variants: V2VehicleVariantGeometries[];

  tireGeo: THREE.BufferGeometry;
  alloyRimLeftGeo: THREE.BufferGeometry;
  alloyRimRightGeo: THREE.BufferGeometry;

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
    throw new Error('Failed to merge V2 vehicle geometries');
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
 * Builds an extruded geometry from a 2D side-profile (x = along car length Z, y = height Y),
 * centers its extrusion thickness along X with extra lateral subdivisions (`steps`),
 * rotates it so the profile runs along the car's Z axis (front facing +Z toward the player),
 * and ensures uv1 is ready for AO.
 */
function buildSideProfileExtrusion(
  shape: THREE.Shape,
  width: number,
  bevelSize: number,
  bevelThickness: number,
  curveSegments: number,
  bevelSegments: number,
  depthSteps = 6,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    steps: depthSteps,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Sculpting pass that converts flat side-profile extrusions into compound 3D automotive bodywork:
 * - Plan-view front/rear corner rounding (tapers X smoothly toward the nose and tail)
 * - Door barrel curvature & upper tumblehome (inward lean from beltline to roof)
 * - Domed hood/roof crown across the lateral axis so specular highlights curve organically
 */
function sculptAutomotiveShell(
  geo: THREE.BufferGeometry,
  opts: {
    halfWidth: number;
    yMin: number;
    yMax: number;
    tumblehomeTop: number;
    rockerTuck: number;
    barrelBulge: number;
    crownLift: number;
    crownYThreshold: number;
    frontTaperZ: number;
    frontTaperAmount: number;
    rearTaperZ: number;
    rearTaperAmount: number;
  },
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ySpan = Math.max(0.001, opts.yMax - opts.yMin);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    const yNorm = THREE.MathUtils.clamp((y - opts.yMin) / ySpan, 0, 1);
    const xNorm = THREE.MathUtils.clamp(Math.abs(x) / Math.max(0.001, opts.halfWidth), 0, 1);

    // 1. Vertical cross-section shaping (rocker tuck + mid-door barrel bulge + upper tumblehome)
    const barrel = Math.sin(yNorm * Math.PI) * opts.barrelBulge;
    const rocker = Math.pow(1 - yNorm, 2.4) * opts.rockerTuck;
    const topLean = Math.pow(yNorm, 1.35) * opts.tumblehomeTop;
    let widthFactor = 1.0 + barrel - rocker - topLean;

    // 2. Plan-view nose & tail corner wrap-around rounding
    if (z > opts.frontTaperZ) {
      const f = THREE.MathUtils.clamp((z - opts.frontTaperZ) / 0.65, 0, 1);
      widthFactor *= 1.0 - f * f * opts.frontTaperAmount;
    } else if (z < opts.rearTaperZ) {
      const r = THREE.MathUtils.clamp((opts.rearTaperZ - z) / 0.65, 0, 1);
      widthFactor *= 1.0 - r * r * opts.rearTaperAmount;
    }

    x *= widthFactor;

    // 3. Lateral domed crown across hood, trunk, and roof surfaces
    if (y > opts.crownYThreshold) {
      const crownMask = THREE.MathUtils.smoothstep(
        y,
        opts.crownYThreshold,
        opts.yMax,
      );
      const dome = Math.cos(xNorm * Math.PI * 0.5);
      y += dome * crownMask * opts.crownLift;
    }

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Creates a smooth curved wrap-around automotive bumper / valance bar (zero boxy edges).
 */
function buildWrapAroundBumper(
  width: number,
  height: number,
  depth: number,
  curveBack: number,
  zDir: 1 | -1,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -curveBack);
  shape.quadraticCurveTo(-hw * 0.65, depth * 0.35, 0, depth * 0.45);
  shape.quadraticCurveTo(hw * 0.65, depth * 0.35, hw, -curveBack);
  shape.lineTo(hw * 0.9, -curveBack - depth * 0.55);
  shape.quadraticCurveTo(hw * 0.55, -depth * 0.15, 0, -depth * 0.1);
  shape.quadraticCurveTo(-hw * 0.55, -depth * 0.15, -hw * 0.9, -curveBack - depth * 0.55);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.028,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.translate(0, 0, -height * 0.5);
  geo.rotateX(Math.PI / 2);
  if (zDir === -1) {
    geo.rotateY(Math.PI);
  }
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Creates a beveled hexagonal/trapezoidal front automotive grille frame.
 */
function buildSculptedGrilleShape(width: number, height: number, depth: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw * 0.88, -hh);
  shape.lineTo(hw * 0.88, -hh);
  shape.quadraticCurveTo(hw * 1.04, 0, hw * 0.96, hh);
  shape.lineTo(-hw * 0.96, hh);
  shape.quadraticCurveTo(-hw * 1.04, 0, -hw * 0.88, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.018,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Creates a smooth high-poly tire geometry via LatheGeometry with rounded shoulder profile.
 */
function createHighPolyTireGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.19, -0.12),
    new THREE.Vector2(0.28, -0.125),
    new THREE.Vector2(0.325, -0.11),
    new THREE.Vector2(0.345, -0.075),
    new THREE.Vector2(0.35, 0.0),
    new THREE.Vector2(0.345, 0.075),
    new THREE.Vector2(0.325, 0.11),
    new THREE.Vector2(0.28, 0.125),
    new THREE.Vector2(0.19, 0.12),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

const WHEEL_COORDS: [number, number, number][] = [
  [-0.92, 0.35, 1.02],
  [0.92, 0.35, 1.02],
  [-0.92, 0.35, -1.02],
  [0.92, 0.35, -1.02],
];

/**
 * Builds Archetype 1: Aerodynamic 3D-Sculpted Sport Fastback Sedan.
 */
function buildSportSedanVariant(
  regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  sharedBrakeDisc: THREE.BufferGeometry,
  sharedCaliper: THREE.BufferGeometry,
): V2VehicleVariantGeometries {
  // 1. Sculpted body shell with 3D barrel sides, nose/tail taper & hood crown
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.58, 0.32);
  bodyShape.lineTo(-1.34, 0.32);
  bodyShape.absarc(-1.02, 0.34, 0.39, Math.PI, 0, true);
  bodyShape.lineTo(0.63, 0.32);
  bodyShape.absarc(1.02, 0.34, 0.39, Math.PI, 0, true);
  bodyShape.lineTo(1.54, 0.32);
  bodyShape.quadraticCurveTo(1.72, 0.36, 1.72, 0.56);
  bodyShape.quadraticCurveTo(1.68, 0.78, 1.44, 0.86);
  bodyShape.quadraticCurveTo(1.06, 0.94, 0.72, 0.98);
  bodyShape.lineTo(-1.12, 1.0);
  bodyShape.quadraticCurveTo(-1.54, 0.98, -1.66, 0.84);
  bodyShape.quadraticCurveTo(-1.72, 0.6, -1.58, 0.32);

  const bodyGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(bodyShape, 1.54, 0.14, 0.15, 18, 4, 6),
    {
      halfWidth: 0.92,
      yMin: 0.22,
      yMax: 1.04,
      tumblehomeTop: 0.06,
      rockerTuck: 0.06,
      barrelBulge: 0.055,
      crownLift: 0.05,
      crownYThreshold: 0.78,
      frontTaperZ: 1.16,
      frontTaperAmount: 0.13,
      rearTaperZ: -1.16,
      rearTaperAmount: 0.11,
    },
  );

  // 2. Sculpted fastback cabin greenhouse with graceful inward tumblehome & crowned roof
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.16, 0.94);
  cabinShape.lineTo(0.76, 0.94);
  cabinShape.quadraticCurveTo(0.56, 1.24, 0.24, 1.48);
  cabinShape.quadraticCurveTo(-0.24, 1.56, -0.74, 1.46);
  cabinShape.quadraticCurveTo(-1.02, 1.28, -1.16, 0.94);

  const cabinGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(cabinShape, 1.26, 0.11, 0.12, 16, 4, 5),
    {
      halfWidth: 0.75,
      yMin: 0.92,
      yMax: 1.62,
      tumblehomeTop: 0.17,
      rockerTuck: 0.0,
      barrelBulge: 0.03,
      crownLift: 0.06,
      crownYThreshold: 1.32,
      frontTaperZ: 0.48,
      frontTaperAmount: 0.12,
      rearTaperZ: -0.75,
      rearTaperAmount: 0.14,
    },
  );

  const mirrorCapGeo = ensureAoUv(new THREE.SphereGeometry(0.1, 12, 8));
  mirrorCapGeo.scale(1.18, 0.7, 0.88);
  const roofFinGeo = ensureAoUv(new THREE.ConeGeometry(0.065, 0.22, 8));
  roofFinGeo.scale(0.5, 1.0, 2.2);

  // Subtle sculpted rear lip spoiler
  const lipSpoilerGeo = buildWrapAroundBumper(1.42, 0.065, 0.16, 0.06, -1);

  const paintParts = [
    bodyGeo,
    cabinGeo,
    placeClone(mirrorCapGeo, -0.94, 1.07, 0.44),
    placeClone(mirrorCapGeo, 0.94, 1.07, 0.44),
    placeClone(roofFinGeo, 0, 1.61, -0.58, -0.35, 0, 0),
    placeClone(lipSpoilerGeo, 0, 1.01, -1.56, -0.14, 0, 0),
  ];
  const mergedPaintGeo = regGeo(mergeCleanParts(paintParts));
  paintParts.forEach((g) => g.dispose());
  mirrorCapGeo.dispose();
  roofFinGeo.dispose();
  lipSpoilerGeo.dispose();

  // 3. Matching tumblehome-sculpted windshield & flush side windows
  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(-1.08, 0.99);
  windshieldShape.lineTo(0.7, 0.99);
  windshieldShape.quadraticCurveTo(0.52, 1.24, 0.24, 1.42);
  windshieldShape.quadraticCurveTo(-0.22, 1.48, -0.7, 1.4);
  windshieldShape.quadraticCurveTo(-0.96, 1.24, -1.08, 0.99);
  const windshieldGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(windshieldShape, 1.18, 0.05, 0.05, 14, 2, 4),
    {
      halfWidth: 0.65,
      yMin: 0.96,
      yMax: 1.54,
      tumblehomeTop: 0.16,
      rockerTuck: 0.0,
      barrelBulge: 0.025,
      crownLift: 0.05,
      crownYThreshold: 1.28,
      frontTaperZ: 0.42,
      frontTaperAmount: 0.11,
      rearTaperZ: -0.72,
      rearTaperAmount: 0.12,
    },
  );

  const sideWinShape = new THREE.Shape();
  sideWinShape.moveTo(-0.92, 1.02);
  sideWinShape.lineTo(0.54, 1.02);
  sideWinShape.quadraticCurveTo(0.38, 1.25, 0.18, 1.38);
  sideWinShape.quadraticCurveTo(-0.24, 1.43, -0.66, 1.36);
  sideWinShape.quadraticCurveTo(-0.84, 1.22, -0.92, 1.02);
  const sideWindowGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(sideWinShape, 1.42, 0.03, 0.03, 14, 2, 4),
    {
      halfWidth: 0.74,
      yMin: 0.96,
      yMax: 1.54,
      tumblehomeTop: 0.17,
      rockerTuck: 0.0,
      barrelBulge: 0.03,
      crownLift: 0.04,
      crownYThreshold: 1.3,
      frontTaperZ: 0.42,
      frontTaperAmount: 0.08,
      rearTaperZ: -0.72,
      rearTaperAmount: 0.09,
    },
  );

  const mergedGlassGeo = regGeo(mergeCleanParts([windshieldGeo, sideWindowGeo]));
  windshieldGeo.dispose();
  sideWindowGeo.dispose();

  // 4. Sculpted wrap-around matte bumpers, contoured grille, side skirts & fender arches
  const frontBumperGeo = buildWrapAroundBumper(1.78, 0.15, 0.24, 0.14, 1);
  const rearBumperGeo = buildWrapAroundBumper(1.76, 0.17, 0.22, 0.13, -1);
  const grilleGeo = buildSculptedGrilleShape(0.84, 0.24, 0.09);
  const mirrorArmGeo = ensureAoUv(new THREE.CapsuleGeometry(0.028, 0.14, 4, 8));
  mirrorArmGeo.rotateZ(Math.PI / 2);
  const skirtGeo = ensureAoUv(new THREE.CapsuleGeometry(0.055, 1.12, 4, 8));
  skirtGeo.rotateX(Math.PI / 2);
  const fenderArchGeo = ensureAoUv(new THREE.TorusGeometry(0.41, 0.055, 8, 16, Math.PI));
  fenderArchGeo.rotateY(Math.PI / 2);

  const matteParts: THREE.BufferGeometry[] = [
    placeClone(frontBumperGeo, 0, 0.33, 1.66),
    placeClone(rearBumperGeo, 0, 0.35, -1.66),
    placeClone(grilleGeo, 0, 0.61, 1.78),
    placeClone(mirrorArmGeo, -0.82, 1.05, 0.45),
    placeClone(mirrorArmGeo, 0.82, 1.05, 0.45),
    placeClone(skirtGeo, -0.89, 0.31, 0),
    placeClone(skirtGeo, 0.89, 0.31, 0),
  ];
  for (const [wx, , wz] of WHEEL_COORDS) {
    matteParts.push(placeClone(fenderArchGeo, Math.sign(wx) * 0.9, 0.35, wz));
  }
  const mergedMatteTrimGeo = regGeo(mergeCleanParts(matteParts));
  matteParts.forEach((g) => g.dispose());
  frontBumperGeo.dispose();
  rearBumperGeo.dispose();
  grilleGeo.dispose();
  mirrorArmGeo.dispose();
  skirtGeo.dispose();
  fenderArchGeo.dispose();

  // 5. Chrome trim (curved grille bars, door handles, dual exhausts)
  const grilleSlatGeo = ensureAoUv(new THREE.CapsuleGeometry(0.016, 0.76, 4, 8));
  grilleSlatGeo.rotateZ(Math.PI / 2);
  const doorHandleGeo = ensureAoUv(new THREE.CapsuleGeometry(0.022, 0.16, 4, 6));
  doorHandleGeo.rotateX(Math.PI / 2);
  const exhaustGeo = ensureAoUv(new THREE.CylinderGeometry(0.055, 0.06, 0.18, 12, 1, true));
  exhaustGeo.rotateX(Math.PI / 2);

  const chromeParts: THREE.BufferGeometry[] = [
    placeClone(grilleSlatGeo, 0, 0.55, 1.815),
    placeClone(grilleSlatGeo, 0, 0.615, 1.822),
    placeClone(grilleSlatGeo, 0, 0.68, 1.815),
    placeClone(doorHandleGeo, -0.94, 0.85, -0.05),
    placeClone(doorHandleGeo, 0.94, 0.85, -0.05),
    placeClone(exhaustGeo, -0.52, 0.29, -1.77),
    placeClone(exhaustGeo, 0.52, 0.29, -1.77),
  ];
  const mergedChromeGeo = regGeo(mergeCleanParts(chromeParts));
  chromeParts.forEach((g) => g.dispose());
  grilleSlatGeo.dispose();
  doorHandleGeo.dispose();
  exhaustGeo.dispose();

  // 6. Wrap-around LED Headlights, Taillights & License Plates
  const headlightGeo = ensureAoUv(new THREE.CapsuleGeometry(0.085, 0.26, 6, 12));
  headlightGeo.rotateZ(Math.PI / 2);
  const hlParts = [
    placeClone(headlightGeo, -0.61, 0.68, 1.72, 0, 0.28, 0.05),
    placeClone(headlightGeo, 0.61, 0.68, 1.72, 0, -0.28, -0.05),
  ];
  const mergedHeadlightGeo = regGeo(mergeCleanParts(hlParts));
  hlParts.forEach((g) => g.dispose());
  headlightGeo.dispose();

  const taillightGeo = ensureAoUv(new THREE.CapsuleGeometry(0.072, 0.34, 6, 12));
  taillightGeo.rotateZ(Math.PI / 2);
  const tlParts = [
    placeClone(taillightGeo, -0.59, 0.72, -1.71, 0, -0.22, 0),
    placeClone(taillightGeo, 0.59, 0.72, -1.71, 0, 0.22, 0),
  ];
  const mergedTaillightGeo = regGeo(mergeCleanParts(tlParts));
  tlParts.forEach((g) => g.dispose());
  taillightGeo.dispose();

  const plateGeo = ensureAoUv(new THREE.BoxGeometry(0.42, 0.14, 0.03));
  const plateParts = [
    placeClone(plateGeo, 0, 0.41, 1.82),
    placeClone(plateGeo, 0, 0.55, -1.78),
  ];
  const mergedPlateGeo = regGeo(mergeCleanParts(plateParts));
  plateParts.forEach((g) => g.dispose());
  plateGeo.dispose();

  return {
    mergedPaintGeo,
    mergedGlassGeo,
    mergedMatteTrimGeo,
    mergedChromeGeo,
    mergedHeadlightGeo,
    mergedTaillightGeo,
    mergedPlateGeo,
    mergedBrakeDiscGeo: sharedBrakeDisc,
    mergedCaliperGeo: sharedCaliper,
  };
}

/**
 * Builds Archetype 2: Sculpted Compact Urban Crossover / SUV with roof rails,
 * fuller hatchback profile, rounded skid-plate bumpers & full-width LED tail lightbar.
 * Maintains exact same hitbox clearance (`maxY <= 1.78`, `halfWidth: 0.88`, `halfDepth: 1.55`).
 */
function buildUrbanCrossoverVariant(
  regGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  sharedBrakeDisc: THREE.BufferGeometry,
  sharedCaliper: THREE.BufferGeometry,
): V2VehicleVariantGeometries {
  // 1. Muscular higher-beltline crossover lower body
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.56, 0.36);
  bodyShape.lineTo(-1.34, 0.36);
  bodyShape.absarc(-1.02, 0.35, 0.4, Math.PI, 0, true);
  bodyShape.lineTo(0.62, 0.36);
  bodyShape.absarc(1.02, 0.35, 0.4, Math.PI, 0, true);
  bodyShape.lineTo(1.52, 0.36);
  bodyShape.quadraticCurveTo(1.68, 0.4, 1.69, 0.64);
  bodyShape.quadraticCurveTo(1.66, 0.88, 1.42, 0.96);
  bodyShape.quadraticCurveTo(1.04, 1.02, 0.68, 1.04);
  bodyShape.lineTo(-1.26, 1.05);
  bodyShape.quadraticCurveTo(-1.58, 1.02, -1.66, 0.88);
  bodyShape.quadraticCurveTo(-1.7, 0.62, -1.56, 0.36);

  const bodyGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(bodyShape, 1.56, 0.14, 0.14, 18, 4, 6),
    {
      halfWidth: 0.92,
      yMin: 0.25,
      yMax: 1.08,
      tumblehomeTop: 0.05,
      rockerTuck: 0.07,
      barrelBulge: 0.06,
      crownLift: 0.045,
      crownYThreshold: 0.84,
      frontTaperZ: 1.12,
      frontTaperAmount: 0.12,
      rearTaperZ: -1.18,
      rearTaperAmount: 0.09,
    },
  );

  // 2. Sculpted crossover hatchback cabin (taller rear roof + integrated hatch spoiler)
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.44, 1.0);
  cabinShape.lineTo(0.72, 1.0);
  cabinShape.quadraticCurveTo(0.52, 1.32, 0.22, 1.58);
  cabinShape.quadraticCurveTo(-0.46, 1.65, -1.16, 1.6);
  cabinShape.quadraticCurveTo(-1.38, 1.42, -1.44, 1.0);

  const cabinGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(cabinShape, 1.32, 0.11, 0.11, 16, 4, 5),
    {
      halfWidth: 0.77,
      yMin: 0.98,
      yMax: 1.72,
      tumblehomeTop: 0.14,
      rockerTuck: 0.0,
      barrelBulge: 0.025,
      crownLift: 0.055,
      crownYThreshold: 1.42,
      frontTaperZ: 0.46,
      frontTaperAmount: 0.12,
      rearTaperZ: -1.08,
      rearTaperAmount: 0.1,
    },
  );

  const mirrorCapGeo = ensureAoUv(new THREE.SphereGeometry(0.105, 12, 8));
  mirrorCapGeo.scale(1.15, 0.76, 0.88);
  const hatchSpoilerGeo = buildWrapAroundBumper(1.22, 0.075, 0.2, 0.05, -1);

  const paintParts = [
    bodyGeo,
    cabinGeo,
    placeClone(mirrorCapGeo, -0.95, 1.12, 0.42),
    placeClone(mirrorCapGeo, 0.95, 1.12, 0.42),
    placeClone(hatchSpoilerGeo, 0, 1.62, -1.36, -0.06, 0, 0),
  ];
  const mergedPaintGeo = regGeo(mergeCleanParts(paintParts));
  paintParts.forEach((g) => g.dispose());
  mirrorCapGeo.dispose();
  hatchSpoilerGeo.dispose();

  // 3. Crossover tumblehome windshield + wide panoramic side glass
  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(-1.38, 1.05);
  windshieldShape.lineTo(0.66, 1.05);
  windshieldShape.quadraticCurveTo(0.48, 1.32, 0.22, 1.52);
  windshieldShape.quadraticCurveTo(-0.46, 1.56, -1.14, 1.52);
  windshieldShape.quadraticCurveTo(-1.32, 1.35, -1.38, 1.05);
  const windshieldGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(windshieldShape, 1.24, 0.05, 0.05, 14, 2, 4),
    {
      halfWidth: 0.67,
      yMin: 1.02,
      yMax: 1.64,
      tumblehomeTop: 0.14,
      rockerTuck: 0.0,
      barrelBulge: 0.02,
      crownLift: 0.045,
      crownYThreshold: 1.4,
      frontTaperZ: 0.4,
      frontTaperAmount: 0.11,
      rearTaperZ: -1.02,
      rearTaperAmount: 0.09,
    },
  );

  const sideWinShape = new THREE.Shape();
  sideWinShape.moveTo(-1.2, 1.08);
  sideWinShape.lineTo(0.5, 1.08);
  sideWinShape.quadraticCurveTo(0.36, 1.32, 0.16, 1.48);
  sideWinShape.quadraticCurveTo(-0.46, 1.52, -1.06, 1.48);
  sideWinShape.quadraticCurveTo(-1.18, 1.32, -1.2, 1.08);
  const sideWindowGeo = sculptAutomotiveShell(
    buildSideProfileExtrusion(sideWinShape, 1.48, 0.03, 0.03, 14, 2, 4),
    {
      halfWidth: 0.77,
      yMin: 1.02,
      yMax: 1.64,
      tumblehomeTop: 0.15,
      rockerTuck: 0.0,
      barrelBulge: 0.025,
      crownLift: 0.035,
      crownYThreshold: 1.42,
      frontTaperZ: 0.36,
      frontTaperAmount: 0.08,
      rearTaperZ: -1.02,
      rearTaperAmount: 0.07,
    },
  );

  const mergedGlassGeo = regGeo(mergeCleanParts([windshieldGeo, sideWindowGeo]));
  windshieldGeo.dispose();
  sideWindowGeo.dispose();

  // 4. Rugged crossover matte cladding, wrap-around bumpers & wider fender flares
  const frontBumperGeo = buildWrapAroundBumper(1.8, 0.18, 0.25, 0.14, 1);
  const rearBumperGeo = buildWrapAroundBumper(1.78, 0.19, 0.23, 0.13, -1);
  const grilleGeo = buildSculptedGrilleShape(0.92, 0.3, 0.09);
  const mirrorArmGeo = ensureAoUv(new THREE.CapsuleGeometry(0.028, 0.14, 4, 8));
  mirrorArmGeo.rotateZ(Math.PI / 2);
  const claddingGeo = ensureAoUv(new THREE.CapsuleGeometry(0.07, 1.1, 4, 8));
  claddingGeo.rotateX(Math.PI / 2);
  const fenderArchGeo = ensureAoUv(new THREE.TorusGeometry(0.42, 0.068, 8, 16, Math.PI));
  fenderArchGeo.rotateY(Math.PI / 2);

  const matteParts: THREE.BufferGeometry[] = [
    placeClone(frontBumperGeo, 0, 0.36, 1.65),
    placeClone(rearBumperGeo, 0, 0.38, -1.65),
    placeClone(grilleGeo, 0, 0.69, 1.76),
    placeClone(mirrorArmGeo, -0.84, 1.1, 0.43),
    placeClone(mirrorArmGeo, 0.84, 1.1, 0.43),
    placeClone(claddingGeo, -0.9, 0.35, 0),
    placeClone(claddingGeo, 0.9, 0.35, 0),
  ];
  for (const [wx, , wz] of WHEEL_COORDS) {
    matteParts.push(placeClone(fenderArchGeo, Math.sign(wx) * 0.91, 0.35, wz));
  }
  const mergedMatteTrimGeo = regGeo(mergeCleanParts(matteParts));
  matteParts.forEach((g) => g.dispose());
  frontBumperGeo.dispose();
  rearBumperGeo.dispose();
  grilleGeo.dispose();
  mirrorArmGeo.dispose();
  claddingGeo.dispose();
  fenderArchGeo.dispose();

  // 5. Brushed-chrome roof rails, front/rear skid plates, grille slats & handles
  const roofRailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0.34),
    new THREE.Vector3(0, 0.065, 0.16),
    new THREE.Vector3(0, 0.065, -0.86),
    new THREE.Vector3(0, 0, -1.1),
  ]);
  const roofRailGeo = ensureAoUv(new THREE.TubeGeometry(roofRailCurve, 12, 0.026, 6, false));
  const skidPlateGeo = buildWrapAroundBumper(0.88, 0.09, 0.12, 0.04, 1);
  const grilleSlatGeo = ensureAoUv(new THREE.CapsuleGeometry(0.017, 0.82, 4, 8));
  grilleSlatGeo.rotateZ(Math.PI / 2);
  const doorHandleGeo = ensureAoUv(new THREE.CapsuleGeometry(0.022, 0.16, 4, 6));
  doorHandleGeo.rotateX(Math.PI / 2);
  const exhaustGeo = ensureAoUv(new THREE.CylinderGeometry(0.055, 0.06, 0.18, 12, 1, true));
  exhaustGeo.rotateX(Math.PI / 2);

  const chromeParts: THREE.BufferGeometry[] = [
    placeClone(roofRailGeo, -0.49, 1.66, 0),
    placeClone(roofRailGeo, 0.49, 1.66, 0),
    placeClone(skidPlateGeo, 0, 0.3, 1.72),
    placeClone(grilleSlatGeo, 0, 0.62, 1.805),
    placeClone(grilleSlatGeo, 0, 0.69, 1.812),
    placeClone(grilleSlatGeo, 0, 0.76, 1.805),
    placeClone(doorHandleGeo, -0.95, 0.91, -0.05),
    placeClone(doorHandleGeo, 0.95, 0.91, -0.05),
    placeClone(exhaustGeo, -0.54, 0.31, -1.76),
    placeClone(exhaustGeo, 0.54, 0.31, -1.76),
  ];
  const mergedChromeGeo = regGeo(mergeCleanParts(chromeParts));
  chromeParts.forEach((g) => g.dispose());
  roofRailGeo.dispose();
  skidPlateGeo.dispose();
  grilleSlatGeo.dispose();
  doorHandleGeo.dispose();
  exhaustGeo.dispose();

  // 6. Modern crossover LED headlights & connected rear LED lightbar
  const headlightGeo = ensureAoUv(new THREE.CapsuleGeometry(0.082, 0.28, 6, 12));
  headlightGeo.rotateZ(Math.PI / 2);
  const hlParts = [
    placeClone(headlightGeo, -0.63, 0.77, 1.7, 0, 0.25, 0.04),
    placeClone(headlightGeo, 0.63, 0.77, 1.7, 0, -0.25, -0.04),
  ];
  const mergedHeadlightGeo = regGeo(mergeCleanParts(hlParts));
  hlParts.forEach((g) => g.dispose());
  headlightGeo.dispose();

  const taillightBarGeo = ensureAoUv(new THREE.CapsuleGeometry(0.055, 1.24, 6, 12));
  taillightBarGeo.rotateZ(Math.PI / 2);
  const taillightCornerGeo = ensureAoUv(new THREE.CapsuleGeometry(0.078, 0.24, 6, 12));
  taillightCornerGeo.rotateZ(Math.PI / 2);
  const tlParts = [
    placeClone(taillightBarGeo, 0, 0.86, -1.71),
    placeClone(taillightCornerGeo, -0.61, 0.86, -1.68, 0, -0.22, 0),
    placeClone(taillightCornerGeo, 0.61, 0.86, -1.68, 0, 0.22, 0),
  ];
  const mergedTaillightGeo = regGeo(mergeCleanParts(tlParts));
  tlParts.forEach((g) => g.dispose());
  taillightBarGeo.dispose();
  taillightCornerGeo.dispose();

  const plateGeo = ensureAoUv(new THREE.BoxGeometry(0.42, 0.14, 0.03));
  const plateParts = [
    placeClone(plateGeo, 0, 0.45, 1.81),
    placeClone(plateGeo, 0, 0.63, -1.76),
  ];
  const mergedPlateGeo = regGeo(mergeCleanParts(plateParts));
  plateParts.forEach((g) => g.dispose());
  plateGeo.dispose();

  return {
    mergedPaintGeo,
    mergedGlassGeo,
    mergedMatteTrimGeo,
    mergedChromeGeo,
    mergedHeadlightGeo,
    mergedTaillightGeo,
    mergedPlateGeo,
    mergedBrakeDiscGeo: sharedBrakeDisc,
    mergedCaliperGeo: sharedCaliper,
  };
}

export function createV2VehicleAssets(v2Tex: V2ProceduralTextureSet): V2VehicleAssetLibrary {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Physically-Based Clearcoat ("Casaco Transparente") Metallic Automotive Paints
  const paintPalette = [
    0xd42b38, // Metallic Crimson Ruby
    0x2164bd, // Deep Sapphire Blue
    0xe69524, // Sunburst Metallic Amber
    0x1f825b, // British Racing Emerald
    0xe2e6ec, // Liquid Pearl Silver
    0x563982, // Metallic Midnight Plum
  ];

  const clearcoatPaints = paintPalette.map((hex) =>
    regMat(
      new THREE.MeshPhysicalMaterial({
        color: hex,
        map: v2Tex.carPaint.albedoDetail,
        bumpMap: v2Tex.carPaint.bumpMap,
        bumpScale: 0.016,
        roughness: 0.95,
        roughnessMap: v2Tex.carPaint.roughnessMap,
        metalness: 0.62,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        ior: 1.52,
        reflectivity: 1.0,
        envMapIntensity: 1.95,
      }),
    ),
  );

  // 2. Glossy Clearcoat Tinted Windshield & Cabin Glass
  const clearcoatGlass = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x162436,
      map: v2Tex.carGlass.albedoDetail,
      bumpMap: v2Tex.carGlass.bumpMap,
      bumpScale: 0.008,
      roughness: 0.08,
      roughnessMap: v2Tex.carGlass.roughnessMap,
      metalness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      ior: 1.54,
      reflectivity: 1.0,
      envMapIntensity: 2.25,
    }),
  );

  // 3. Mirror-Chrome Trim, Grille, Roof Rails & Exhaust
  const chromeTrim = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xeef2f7,
      map: v2Tex.brushedMetal.albedoDetail,
      bumpMap: v2Tex.brushedMetal.bumpMap,
      bumpScale: 0.012,
      roughness: 0.14,
      metalness: 0.96,
      clearcoat: 0.85,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.1,
    }),
  );

  // 4. Satin Dark Automotive Trim (diffuser, mirror arms, cladding, fender flares)
  const matteTrim = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x20242a,
      map: v2Tex.hazardMetal.albedoDetail,
      bumpMap: v2Tex.hazardMetal.bumpMap,
      bumpScale: 0.024,
      roughness: 0.82,
      roughnessMap: v2Tex.hazardMetal.roughnessMap,
      metalness: 0.25,
      envMapIntensity: 1.1,
    }),
  );

  const brakeCaliper = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd92626,
      roughness: 0.28,
      metalness: 0.45,
      envMapIntensity: 1.4,
    }),
  );

  const brakeDisc = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xaab2bd,
      map: v2Tex.brushedMetal.albedoDetail,
      roughness: 0.34,
      metalness: 0.85,
      envMapIntensity: 1.5,
    }),
  );

  const headlightLens = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfffce8,
      emissive: 0xffea9e,
      emissiveIntensity: 1.25,
      roughness: 0.08,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.8,
    }),
  );

  const taillightLens = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf42c3c,
      emissive: 0xd91c2a,
      emissiveIntensity: 0.95,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.7,
    }),
  );

  const plateMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5f5f0,
      roughness: 0.38,
      metalness: 0.15,
    }),
  );

  // Shared merged brake discs & red calipers across both archetypes
  const brakeDiscGeo = ensureAoUv(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14));
  brakeDiscGeo.rotateZ(Math.PI / 2);
  const caliperGeo = ensureAoUv(new THREE.BoxGeometry(0.07, 0.13, 0.09));
  const discParts: THREE.BufferGeometry[] = [];
  const calParts: THREE.BufferGeometry[] = [];
  for (const [wx, wy, wz] of WHEEL_COORDS) {
    const side = Math.sign(wx);
    discParts.push(placeClone(brakeDiscGeo, wx - side * 0.04, wy, wz));
    calParts.push(placeClone(caliperGeo, wx - side * 0.02, wy + 0.09, wz + 0.09));
  }
  const sharedBrakeDisc = regGeo(mergeCleanParts(discParts));
  const sharedCaliper = regGeo(mergeCleanParts(calParts));
  discParts.forEach((g) => g.dispose());
  calParts.forEach((g) => g.dispose());
  brakeDiscGeo.dispose();
  caliperGeo.dispose();

  // Compile both sculpted 3D archetypes
  const variants: V2VehicleVariantGeometries[] = [
    buildSportSedanVariant(regGeo, sharedBrakeDisc, sharedCaliper),
    buildUrbanCrossoverVariant(regGeo, sharedBrakeDisc, sharedCaliper),
  ];

  // High-poly lathe tire + merged 5-spoke alloy rim (1 draw call per wheel!)
  const tireGeo = regGeo(createHighPolyTireGeometry());
  const rimBarrelGeo = ensureAoUv(new THREE.CylinderGeometry(0.21, 0.21, 0.2, 18));
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimSpokeGeo = ensureAoUv(new THREE.BoxGeometry(0.06, 0.36, 0.055));
  const rimHubGeo = ensureAoUv(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 12));
  rimHubGeo.rotateZ(Math.PI / 2);

  const buildMergedRim = (side: -1 | 1): THREE.BufferGeometry => {
    const parts: THREE.BufferGeometry[] = [rimBarrelGeo.clone(), rimHubGeo.clone()];
    for (let s = 0; s < 5; s++) {
      parts.push(placeClone(rimSpokeGeo, side * 0.1, 0, 0, (s / 5) * Math.PI, 0, 0));
    }
    const merged = mergeCleanParts(parts);
    parts.forEach((g) => g.dispose());
    return merged;
  };
  const alloyRimLeftGeo = regGeo(buildMergedRim(-1));
  const alloyRimRightGeo = regGeo(buildMergedRim(1));
  rimBarrelGeo.dispose();
  rimSpokeGeo.dispose();
  rimHubGeo.dispose();

  return {
    clearcoatPaints,
    clearcoatGlass,
    chromeTrim,
    matteTrim,
    brakeCaliper,
    brakeDisc,
    headlightLens,
    taillightLens,
    plateMat,
    variants,
    tireGeo,
    alloyRimLeftGeo,
    alloyRimRightGeo,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Assembles a High-Poly 3D-Sculpted Vehicle (Sport Fastback Sedan or Compact Crossover SUV)
 * with Clearcoat metallic paint in only 17 draw calls, matching V1's exact collision hitbox
 * (`halfWidth: 0.88`, `halfDepth: 1.55`, `maxY: 1.95`).
 */
export function buildV2HighPolyCar(
  kind: 'car_static' | 'car_moving',
  lane: number,
  assets: V2VehicleAssetLibrary,
  worldMats: WorldMaterialLibrary,
): ObstacleEntity {
  const group = new THREE.Group();
  const paintMat =
    assets.clearcoatPaints[Math.floor(Math.random() * assets.clearcoatPaints.length)];
  const variant = assets.variants[Math.floor(Math.random() * assets.variants.length)];

  // 1. Sculpted Clearcoat 3D-Crowned Body + Cabin + Mirrors + Spoiler (1 draw call)
  const body = new THREE.Mesh(variant.mergedPaintGeo, paintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2. Clearcoat Tinted Glass + Wrap-Around Trim + Chrome + LED Lights + Plates + Brakes (8 draw calls)
  group.add(new THREE.Mesh(variant.mergedGlassGeo, assets.clearcoatGlass));
  group.add(new THREE.Mesh(variant.mergedMatteTrimGeo, assets.matteTrim));
  group.add(new THREE.Mesh(variant.mergedChromeGeo, assets.chromeTrim));
  group.add(new THREE.Mesh(variant.mergedHeadlightGeo, assets.headlightLens));
  group.add(new THREE.Mesh(variant.mergedTaillightGeo, assets.taillightLens));
  group.add(new THREE.Mesh(variant.mergedPlateGeo, assets.plateMat));
  group.add(new THREE.Mesh(variant.mergedBrakeDiscGeo, assets.brakeDisc));
  group.add(new THREE.Mesh(variant.mergedCaliperGeo, assets.brakeCaliper));

  // 3. 4 Spinning High-Poly Wheels (Tire + merged 5-spoke Alloy Rim = 2 draw calls per wheel)
  const wheelGroups: THREE.Group[] = [];
  for (const [wx, wy, wz] of WHEEL_COORDS) {
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, wy, wz);

    const tire = new THREE.Mesh(assets.tireGeo, worldMats.tireRubber);
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(
      wx < 0 ? assets.alloyRimLeftGeo : assets.alloyRimRightGeo,
      assets.chromeTrim,
    );
    wheelGroup.add(rim);

    group.add(wheelGroup);
    wheelGroups.push(wheelGroup);
  }
  group.userData.v2Wheels = wheelGroups;

  return {
    group,
    kind,
    lane,
    halfWidth: 0.88,
    halfDepth: 1.55,
    minY: 0,
    maxY: 1.95,
    isHole: false,
    isFriendlyOrangeCat: false,
    triggered: false,
    extraSpeed: kind === 'car_moving' ? 5.8 : 0,
  };
}
