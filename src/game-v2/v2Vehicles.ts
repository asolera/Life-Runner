import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ObstacleEntity, WorldMaterialLibrary } from '../game/worldModels';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 High-Poly Sculpted Vehicles with Automotive Clearcoat (`MeshPhysicalMaterial`):
 * - Uses smooth multi-segment beveled `ExtrudeGeometry` for aerodynamic chassis & fastback cabin
 * - True physically-based Clearcoat ("casaco transparente") lacquer (`clearcoat: 1.0`,
 *   `clearcoatRoughness: 0.05`, metallic flake micro-bump, roughness variation, HDRI reflections)
 * - Sculpted fender arches, chrome slatted grille, wrap-around LED headlights/taillights,
 *   aerodynamic mirrors, roof fin, dual chrome exhausts, and beveled tires with
 *   5-spoke alloy rims & red brake calipers.
 * - Pre-merged by material via `mergeGeometries` so each high-poly car renders in only 17 draw calls
 *   (down from 55!) with 100% identical high-poly detail and clearcoat gloss.
 */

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

  mergedPaintGeo: THREE.BufferGeometry;
  mergedGlassGeo: THREE.BufferGeometry;
  mergedMatteTrimGeo: THREE.BufferGeometry;
  mergedChromeGeo: THREE.BufferGeometry;
  mergedHeadlightGeo: THREE.BufferGeometry;
  mergedTaillightGeo: THREE.BufferGeometry;
  mergedPlateGeo: THREE.BufferGeometry;
  mergedBrakeDiscGeo: THREE.BufferGeometry;
  mergedCaliperGeo: THREE.BufferGeometry;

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
): THREE.BufferGeometry {
  const g = src.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  return g;
}

/**
 * Builds an extruded geometry from a 2D side-profile (x = along car length Z, y = height Y),
 * centers its extrusion thickness, rotates it so the profile runs along the car's Z axis
 * (front of car facing +Z toward the player!), and ensures uv1 is ready for AO.
 */
function buildSideProfileExtrusion(
  shape: THREE.Shape,
  width: number,
  bevelSize: number,
  bevelThickness: number,
  curveSegments: number,
  bevelSegments: number,
): THREE.BufferGeometry {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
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

  // 3. Mirror-Chrome Trim, Grille & Exhaust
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

  // 4. Satin Dark Automotive Trim (diffuser, mirrors base, wheel-arch lip)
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

  // ============================================================================
  // HIGH-POLY SCULPTED GEOMETRIES (Merged per material for ultra-low draw calls)
  // ============================================================================

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.58, 0.32);
  bodyShape.lineTo(-1.34, 0.32);
  bodyShape.absarc(-1.02, 0.34, 0.39, Math.PI, 0, true);
  bodyShape.lineTo(0.63, 0.32);
  bodyShape.absarc(1.02, 0.34, 0.39, Math.PI, 0, true);
  bodyShape.lineTo(1.54, 0.32);
  bodyShape.quadraticCurveTo(1.7, 0.36, 1.7, 0.56);
  bodyShape.quadraticCurveTo(1.68, 0.78, 1.44, 0.86);
  bodyShape.quadraticCurveTo(1.06, 0.94, 0.72, 0.98);
  bodyShape.lineTo(-1.12, 1.0);
  bodyShape.quadraticCurveTo(-1.54, 0.98, -1.66, 0.84);
  bodyShape.quadraticCurveTo(-1.72, 0.6, -1.58, 0.32);
  const bodyGeo = buildSideProfileExtrusion(bodyShape, 1.56, 0.14, 0.15, 18, 4);

  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.16, 0.94);
  cabinShape.lineTo(0.76, 0.94);
  cabinShape.quadraticCurveTo(0.56, 1.24, 0.24, 1.48);
  cabinShape.quadraticCurveTo(-0.24, 1.56, -0.74, 1.46);
  cabinShape.quadraticCurveTo(-1.02, 1.28, -1.16, 0.94);
  const cabinGeo = buildSideProfileExtrusion(cabinShape, 1.24, 0.11, 0.12, 16, 4);

  const mirrorCapGeo = ensureAoUv(new THREE.SphereGeometry(0.1, 12, 8));
  mirrorCapGeo.scale(1.15, 0.72, 0.85);
  const roofFinGeo = ensureAoUv(new THREE.ConeGeometry(0.065, 0.22, 6));
  roofFinGeo.scale(0.55, 1.0, 2.2);

  // Merge all painted clearcoat body parts -> 1 single draw call!
  const paintParts = [
    bodyGeo,
    cabinGeo,
    placeClone(mirrorCapGeo, -0.96, 1.08, 0.44),
    placeClone(mirrorCapGeo, 0.96, 1.08, 0.44),
    placeClone(roofFinGeo, 0, 1.56, -0.58, -0.35, 0, 0),
  ];
  const mergedPaintGeo = regGeo(mergeCleanParts(paintParts));
  paintParts.forEach((g) => g.dispose());
  mirrorCapGeo.dispose();
  roofFinGeo.dispose();

  // Merge windshield + side windows -> 1 single draw call!
  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(-1.08, 0.99);
  windshieldShape.lineTo(0.7, 0.99);
  windshieldShape.quadraticCurveTo(0.52, 1.24, 0.24, 1.42);
  windshieldShape.quadraticCurveTo(-0.22, 1.48, -0.7, 1.4);
  windshieldShape.quadraticCurveTo(-0.96, 1.24, -1.08, 0.99);
  const windshieldGeo = buildSideProfileExtrusion(windshieldShape, 1.16, 0.05, 0.05, 14, 2);

  const sideWinShape = new THREE.Shape();
  sideWinShape.moveTo(-0.92, 1.02);
  sideWinShape.lineTo(0.54, 1.02);
  sideWinShape.quadraticCurveTo(0.38, 1.25, 0.18, 1.38);
  sideWinShape.quadraticCurveTo(-0.24, 1.43, -0.66, 1.36);
  sideWinShape.quadraticCurveTo(-0.84, 1.22, -0.92, 1.02);
  const sideWindowGeo = buildSideProfileExtrusion(sideWinShape, 1.42, 0.03, 0.03, 14, 2);

  const mergedGlassGeo = regGeo(mergeCleanParts([windshieldGeo, sideWindowGeo]));
  windshieldGeo.dispose();
  sideWindowGeo.dispose();

  // Merge all matte trim parts (front/rear bumpers, grille, mirror arms, 4 fender arches) -> 1 draw call!
  const frontBumperGeo = ensureAoUv(new THREE.BoxGeometry(1.88, 0.16, 0.26));
  const rearBumperGeo = ensureAoUv(new THREE.BoxGeometry(1.86, 0.18, 0.22));
  const grilleGeo = ensureAoUv(new THREE.BoxGeometry(0.86, 0.26, 0.08));
  const mirrorArmGeo = ensureAoUv(new THREE.BoxGeometry(0.18, 0.05, 0.06));
  const fenderArchGeo = ensureAoUv(new THREE.TorusGeometry(0.41, 0.055, 8, 16, Math.PI));
  fenderArchGeo.rotateY(Math.PI / 2);

  const wheelCoords: [number, number, number][] = [
    [-0.92, 0.35, 1.02],
    [0.92, 0.35, 1.02],
    [-0.92, 0.35, -1.02],
    [0.92, 0.35, -1.02],
  ];

  const matteParts: THREE.BufferGeometry[] = [
    placeClone(frontBumperGeo, 0, 0.34, 1.66),
    placeClone(rearBumperGeo, 0, 0.35, -1.66),
    placeClone(grilleGeo, 0, 0.62, 1.79),
    placeClone(mirrorArmGeo, -0.84, 1.06, 0.46),
    placeClone(mirrorArmGeo, 0.84, 1.06, 0.46),
  ];
  for (const [wx, , wz] of wheelCoords) {
    matteParts.push(placeClone(fenderArchGeo, Math.sign(wx) * 0.91, 0.35, wz));
  }
  const mergedMatteTrimGeo = regGeo(mergeCleanParts(matteParts));
  matteParts.forEach((g) => g.dispose());
  frontBumperGeo.dispose();
  rearBumperGeo.dispose();
  grilleGeo.dispose();
  mirrorArmGeo.dispose();
  fenderArchGeo.dispose();

  // Merge all static chrome trim (3 grille slats, 2 door handles, 2 exhausts) -> 1 draw call!
  const grilleSlatGeo = ensureAoUv(new THREE.BoxGeometry(0.82, 0.032, 0.1));
  const doorHandleGeo = ensureAoUv(new THREE.CapsuleGeometry(0.022, 0.16, 4, 6));
  doorHandleGeo.rotateX(Math.PI / 2);
  const exhaustGeo = ensureAoUv(new THREE.CylinderGeometry(0.055, 0.06, 0.18, 12, 1, true));
  exhaustGeo.rotateX(Math.PI / 2);

  const chromeParts: THREE.BufferGeometry[] = [
    placeClone(grilleSlatGeo, 0, 0.55, 1.805),
    placeClone(grilleSlatGeo, 0, 0.62, 1.805),
    placeClone(grilleSlatGeo, 0, 0.69, 1.805),
    placeClone(doorHandleGeo, -0.94, 0.86, -0.05),
    placeClone(doorHandleGeo, 0.94, 0.86, -0.05),
    placeClone(exhaustGeo, -0.54, 0.29, -1.78),
    placeClone(exhaustGeo, 0.54, 0.29, -1.78),
  ];
  const mergedChromeGeo = regGeo(mergeCleanParts(chromeParts));
  chromeParts.forEach((g) => g.dispose());
  grilleSlatGeo.dispose();
  doorHandleGeo.dispose();
  exhaustGeo.dispose();

  // Merge headlights, taillights, license plates, brake rotors & red calipers (1 draw call each!)
  const headlightGeo = ensureAoUv(new THREE.CapsuleGeometry(0.09, 0.24, 6, 12));
  headlightGeo.rotateZ(Math.PI / 2);
  const hlParts = [
    placeClone(headlightGeo, -0.64, 0.68, 1.75, 0, 0.22, 0),
    placeClone(headlightGeo, 0.64, 0.68, 1.75, 0, -0.22, 0),
  ];
  const mergedHeadlightGeo = regGeo(mergeCleanParts(hlParts));
  hlParts.forEach((g) => g.dispose());
  headlightGeo.dispose();

  const taillightGeo = ensureAoUv(new THREE.CapsuleGeometry(0.075, 0.34, 6, 12));
  taillightGeo.rotateZ(Math.PI / 2);
  const tlParts = [
    placeClone(taillightGeo, -0.64 * 0.96, 0.72, -1.74, 0, -0.18, 0),
    placeClone(taillightGeo, 0.64 * 0.96, 0.72, -1.74, 0, 0.18, 0),
  ];
  const mergedTaillightGeo = regGeo(mergeCleanParts(tlParts));
  tlParts.forEach((g) => g.dispose());
  taillightGeo.dispose();

  const plateGeo = ensureAoUv(new THREE.BoxGeometry(0.42, 0.15, 0.03));
  const plateParts = [
    placeClone(plateGeo, 0, 0.42, 1.81),
    placeClone(plateGeo, 0, 0.56, -1.78),
  ];
  const mergedPlateGeo = regGeo(mergeCleanParts(plateParts));
  plateParts.forEach((g) => g.dispose());
  plateGeo.dispose();

  const brakeDiscGeo = ensureAoUv(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 14));
  brakeDiscGeo.rotateZ(Math.PI / 2);
  const caliperGeo = ensureAoUv(new THREE.BoxGeometry(0.07, 0.13, 0.09));
  const discParts: THREE.BufferGeometry[] = [];
  const calParts: THREE.BufferGeometry[] = [];
  for (const [wx, wy, wz] of wheelCoords) {
    const side = Math.sign(wx);
    discParts.push(placeClone(brakeDiscGeo, wx - side * 0.04, wy, wz));
    calParts.push(placeClone(caliperGeo, wx - side * 0.02, wy + 0.09, wz + 0.09));
  }
  const mergedBrakeDiscGeo = regGeo(mergeCleanParts(discParts));
  const mergedCaliperGeo = regGeo(mergeCleanParts(calParts));
  discParts.forEach((g) => g.dispose());
  calParts.forEach((g) => g.dispose());
  brakeDiscGeo.dispose();
  caliperGeo.dispose();

  // High-poly lathe tire + merged 5-spoke alloy rim (1 draw call per wheel instead of 7!)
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
    mergedPaintGeo,
    mergedGlassGeo,
    mergedMatteTrimGeo,
    mergedChromeGeo,
    mergedHeadlightGeo,
    mergedTaillightGeo,
    mergedPlateGeo,
    mergedBrakeDiscGeo,
    mergedCaliperGeo,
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
 * Assembles a High-Poly Sculpted Car with Clearcoat metallic paint in only 17 draw calls,
 * matching V1's exact collision hitbox (`halfWidth: 0.88`, `halfDepth: 1.55`, `maxY: 1.95`).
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

  // 1. Sculpted Clearcoat Body + Cabin + Mirrors + Shark-Fin (1 draw call)
  const body = new THREE.Mesh(assets.mergedPaintGeo, paintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 2. Clearcoat Tinted Glass + Trim + Chrome + LED Lights + Plates + Brakes (8 draw calls)
  group.add(new THREE.Mesh(assets.mergedGlassGeo, assets.clearcoatGlass));
  group.add(new THREE.Mesh(assets.mergedMatteTrimGeo, assets.matteTrim));
  group.add(new THREE.Mesh(assets.mergedChromeGeo, assets.chromeTrim));
  group.add(new THREE.Mesh(assets.mergedHeadlightGeo, assets.headlightLens));
  group.add(new THREE.Mesh(assets.mergedTaillightGeo, assets.taillightLens));
  group.add(new THREE.Mesh(assets.mergedPlateGeo, assets.plateMat));
  group.add(new THREE.Mesh(assets.mergedBrakeDiscGeo, assets.brakeDisc));
  group.add(new THREE.Mesh(assets.mergedCaliperGeo, assets.brakeCaliper));

  // 3. 4 Spinning High-Poly Wheels (Tire + merged 5-spoke Alloy Rim = 2 draw calls per wheel)
  const wheelCoords: [number, number, number][] = [
    [-0.92, 0.35, 1.02],
    [0.92, 0.35, 1.02],
    [-0.92, 0.35, -1.02],
    [0.92, 0.35, -1.02],
  ];

  const wheelGroups: THREE.Group[] = [];
  for (const [wx, wy, wz] of wheelCoords) {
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
