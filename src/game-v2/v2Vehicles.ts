import * as THREE from 'three';
import type { ObstacleEntity, WorldMaterialLibrary } from '../game/worldModels';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 High-Poly Sculpted Vehicles with Automotive Clearcoat (`MeshPhysicalMaterial`):
 * - Uses smooth multi-segment beveled `ExtrudeGeometry` for aerodynamic chassis & fastback cabin
 * - True physically-based Clearcoat ("casaco transparente") lacquer (`clearcoat: 1.0`,
 *   `clearcoatRoughness: 0.05`, metallic flake micro-bump, roughness variation, HDRI reflections)
 * - Sculpted fender arches, chrome slatted grille, wrap-around LED headlights/taillights,
 *   aerodynamic mirrors, roof fin, dual chrome exhausts, and 32-segment beveled tires with
 *   5-spoke alloy rims & red brake calipers.
 * - All geometries & physical materials are pre-built once and shared across spawned vehicles
 *   for instant spawning and silky 60fps performance.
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

  bodyGeo: THREE.BufferGeometry;
  cabinGeo: THREE.BufferGeometry;
  windshieldGeo: THREE.BufferGeometry;
  sideWindowGeo: THREE.BufferGeometry;
  grilleGeo: THREE.BufferGeometry;
  grilleSlatGeo: THREE.BufferGeometry;
  frontBumperGeo: THREE.BufferGeometry;
  rearBumperGeo: THREE.BufferGeometry;
  fenderArchGeo: THREE.BufferGeometry;
  tireGeo: THREE.BufferGeometry;
  rimBarrelGeo: THREE.BufferGeometry;
  rimSpokeGeo: THREE.BufferGeometry;
  rimHubGeo: THREE.BufferGeometry;
  brakeDiscGeo: THREE.BufferGeometry;
  caliperGeo: THREE.BufferGeometry;
  headlightGeo: THREE.BufferGeometry;
  taillightGeo: THREE.BufferGeometry;
  mirrorArmGeo: THREE.BufferGeometry;
  mirrorCapGeo: THREE.BufferGeometry;
  doorHandleGeo: THREE.BufferGeometry;
  exhaustGeo: THREE.BufferGeometry;
  roofFinGeo: THREE.BufferGeometry;
  plateGeo: THREE.BufferGeometry;

  dispose: () => void;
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
  // Center width along Z before rotating onto X
  geo.translate(0, 0, -width * 0.5);
  // Rotate -90 deg around Y: shape X (+front) -> world +Z, extrusion Z -> world X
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
  const geo = new THREE.LatheGeometry(pts, 32);
  // Lathe revolves around Y -> rotate around Z so axle runs along X!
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
  // HIGH-POLY SCULPTED GEOMETRIES (Aerodynamic curves & smooth multi-segment bevels)
  // ============================================================================

  // Lower sculpted body side profile (+X = car front/+Z, -X = car rear/-Z)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-1.58, 0.32);
  bodyShape.lineTo(-1.34, 0.32);
  // Rear wheel arch cutout
  bodyShape.absarc(-1.02, 0.34, 0.39, Math.PI, 0, true);
  bodyShape.lineTo(0.63, 0.32);
  // Front wheel arch cutout
  bodyShape.absarc(1.02, 0.34, 0.39, Math.PI, 0, true);
  bodyShape.lineTo(1.54, 0.32);
  // Smooth front bumper nose & sculpted sloped hood
  bodyShape.quadraticCurveTo(1.7, 0.36, 1.7, 0.56);
  bodyShape.quadraticCurveTo(1.68, 0.78, 1.44, 0.86);
  bodyShape.quadraticCurveTo(1.06, 0.94, 0.72, 0.98);
  // Beltline across doors to rear haunch
  bodyShape.lineTo(-1.12, 1.0);
  bodyShape.quadraticCurveTo(-1.54, 0.98, -1.66, 0.84);
  bodyShape.quadraticCurveTo(-1.72, 0.6, -1.58, 0.32);

  const bodyGeo = regGeo(buildSideProfileExtrusion(bodyShape, 1.56, 0.14, 0.15, 24, 6));

  // Fastback aerodynamic greenhouse / cabin profile
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-1.16, 0.94);
  cabinShape.lineTo(0.76, 0.94);
  // Steeply raked sporty windshield
  cabinShape.quadraticCurveTo(0.56, 1.24, 0.24, 1.48);
  // Smooth crowned roofline
  cabinShape.quadraticCurveTo(-0.24, 1.56, -0.74, 1.46);
  // Fastback rear deck slope
  cabinShape.quadraticCurveTo(-1.02, 1.28, -1.16, 0.94);

  const cabinGeo = regGeo(buildSideProfileExtrusion(cabinShape, 1.24, 0.11, 0.12, 22, 5));

  // Front & rear glass shell conforming cleanly inside the cabin pillars
  const windshieldShape = new THREE.Shape();
  windshieldShape.moveTo(-1.08, 0.99);
  windshieldShape.lineTo(0.7, 0.99);
  windshieldShape.quadraticCurveTo(0.52, 1.24, 0.24, 1.42);
  windshieldShape.quadraticCurveTo(-0.22, 1.48, -0.7, 1.4);
  windshieldShape.quadraticCurveTo(-0.96, 1.24, -1.08, 0.99);

  const windshieldGeo = regGeo(
    buildSideProfileExtrusion(windshieldShape, 1.16, 0.05, 0.05, 18, 3),
  );

  // Side window glass band slightly wider than cabin pillars
  const sideWinShape = new THREE.Shape();
  sideWinShape.moveTo(-0.92, 1.02);
  sideWinShape.lineTo(0.54, 1.02);
  sideWinShape.quadraticCurveTo(0.38, 1.25, 0.18, 1.38);
  sideWinShape.quadraticCurveTo(-0.24, 1.43, -0.66, 1.36);
  sideWinShape.quadraticCurveTo(-0.84, 1.22, -0.92, 1.02);

  const sideWindowGeo = regGeo(
    buildSideProfileExtrusion(sideWinShape, 1.42, 0.03, 0.03, 18, 3),
  );

  // Sculpted front & rear bumper lips, grille & horizontal chrome slats
  const frontBumperGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(1.88, 0.16, 0.26, 4, 2, 2)));
  const rearBumperGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(1.86, 0.18, 0.22, 4, 2, 2)));
  const grilleGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(0.86, 0.26, 0.08)));
  const grilleSlatGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(0.82, 0.032, 0.1)));

  // Sculpted fender wheel-arch flare
  const fenderArchGeo = regGeo(
    ensureAoUv(new THREE.TorusGeometry(0.41, 0.055, 10, 20, Math.PI)),
  );
  fenderArchGeo.rotateY(Math.PI / 2);

  // High-poly lathe tire + 5-spoke sculpted alloy rim + brake rotor + red caliper
  const tireGeo = regGeo(createHighPolyTireGeometry());
  const rimBarrelGeo = regGeo(
    ensureAoUv(new THREE.CylinderGeometry(0.21, 0.21, 0.2, 24)),
  );
  rimBarrelGeo.rotateZ(Math.PI / 2);
  const rimSpokeGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(0.06, 0.36, 0.055)));
  const rimHubGeo = regGeo(ensureAoUv(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 16)));
  rimHubGeo.rotateZ(Math.PI / 2);
  const brakeDiscGeo = regGeo(ensureAoUv(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 20)));
  brakeDiscGeo.rotateZ(Math.PI / 2);
  const caliperGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(0.07, 0.13, 0.09)));

  // Wrap-around sculpted LED headlights & taillight bar
  const headlightGeo = regGeo(ensureAoUv(new THREE.CapsuleGeometry(0.09, 0.24, 8, 16)));
  headlightGeo.rotateZ(Math.PI / 2);
  const taillightGeo = regGeo(ensureAoUv(new THREE.CapsuleGeometry(0.075, 0.34, 8, 16)));
  taillightGeo.rotateZ(Math.PI / 2);

  // Mirrors, door handles, dual chrome exhaust tips, shark-fin antenna & license plate
  const mirrorArmGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(0.18, 0.05, 0.06)));
  const mirrorCapGeo = regGeo(ensureAoUv(new THREE.SphereGeometry(0.1, 14, 10)));
  mirrorCapGeo.scale(1.15, 0.72, 0.85);
  const doorHandleGeo = regGeo(ensureAoUv(new THREE.CapsuleGeometry(0.022, 0.16, 4, 8)));
  doorHandleGeo.rotateX(Math.PI / 2);
  const exhaustGeo = regGeo(ensureAoUv(new THREE.CylinderGeometry(0.055, 0.06, 0.18, 16, 1, true)));
  exhaustGeo.rotateX(Math.PI / 2);
  const roofFinGeo = regGeo(ensureAoUv(new THREE.ConeGeometry(0.065, 0.22, 6)));
  roofFinGeo.scale(0.55, 1.0, 2.2);
  const plateGeo = regGeo(ensureAoUv(new THREE.BoxGeometry(0.42, 0.15, 0.03)));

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
    bodyGeo,
    cabinGeo,
    windshieldGeo,
    sideWindowGeo,
    grilleGeo,
    grilleSlatGeo,
    frontBumperGeo,
    rearBumperGeo,
    fenderArchGeo,
    tireGeo,
    rimBarrelGeo,
    rimSpokeGeo,
    rimHubGeo,
    brakeDiscGeo,
    caliperGeo,
    headlightGeo,
    taillightGeo,
    mirrorArmGeo,
    mirrorCapGeo,
    doorHandleGeo,
    exhaustGeo,
    roofFinGeo,
    plateGeo,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}

/**
 * Assembles a High-Poly Sculpted Car with Clearcoat metallic paint, matching V1's exact
 * collision hitbox (`halfWidth: 0.88`, `halfDepth: 1.55`, `maxY: 1.95`) and spinning wheels.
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

  // 1. Sculpted Clearcoat Lower Chassis & Fastback Greenhouse
  const body = new THREE.Mesh(assets.bodyGeo, paintMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cabin = new THREE.Mesh(assets.cabinGeo, paintMat);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  group.add(cabin);

  // 2. Glossy Clearcoat Windshields & Side Windows
  const windshield = new THREE.Mesh(assets.windshieldGeo, assets.clearcoatGlass);
  group.add(windshield);

  const sideWindows = new THREE.Mesh(assets.sideWindowGeo, assets.clearcoatGlass);
  group.add(sideWindows);

  // 3. Lower Front Splitter, Rear Diffuser, Chrome Slatted Grille & License Plates
  const frontBumper = new THREE.Mesh(assets.frontBumperGeo, assets.matteTrim);
  frontBumper.position.set(0, 0.34, 1.66);
  frontBumper.castShadow = true;
  group.add(frontBumper);

  const rearBumper = new THREE.Mesh(assets.rearBumperGeo, assets.matteTrim);
  rearBumper.position.set(0, 0.35, -1.66);
  group.add(rearBumper);

  const grille = new THREE.Mesh(assets.grilleGeo, assets.matteTrim);
  grille.position.set(0, 0.62, 1.79);
  group.add(grille);

  for (const sy of [0.55, 0.62, 0.69]) {
    const slat = new THREE.Mesh(assets.grilleSlatGeo, assets.chromeTrim);
    slat.position.set(0, sy, 1.805);
    group.add(slat);
  }

  const frontPlate = new THREE.Mesh(assets.plateGeo, assets.plateMat);
  frontPlate.position.set(0, 0.42, 1.81);
  group.add(frontPlate);

  const rearPlate = new THREE.Mesh(assets.plateGeo, assets.plateMat);
  rearPlate.position.set(0, 0.56, -1.78);
  group.add(rearPlate);

  // 4. Wrap-around Clearcoat LED Headlights & Taillights
  [-0.64, 0.64].forEach((hx) => {
    const hl = new THREE.Mesh(assets.headlightGeo, assets.headlightLens);
    hl.position.set(hx, 0.68, 1.75);
    hl.rotation.y = hx > 0 ? -0.22 : 0.22;
    group.add(hl);

    const tl = new THREE.Mesh(assets.taillightGeo, assets.taillightLens);
    tl.position.set(hx * 0.96, 0.72, -1.74);
    tl.rotation.y = hx > 0 ? 0.18 : -0.18;
    group.add(tl);
  });

  // 5. Aerodynamic Side Mirrors, Chrome Door Handles, Dual Exhausts & Shark-Fin Antenna
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(assets.mirrorArmGeo, assets.matteTrim);
    arm.position.set(side * 0.84, 1.06, 0.46);
    group.add(arm);

    const cap = new THREE.Mesh(assets.mirrorCapGeo, paintMat);
    cap.position.set(side * 0.96, 1.08, 0.44);
    cap.castShadow = true;
    group.add(cap);

    const handle = new THREE.Mesh(assets.doorHandleGeo, assets.chromeTrim);
    handle.position.set(side * 0.94, 0.86, -0.05);
    group.add(handle);

    const exhaust = new THREE.Mesh(assets.exhaustGeo, assets.chromeTrim);
    exhaust.position.set(side * 0.54, 0.29, -1.78);
    group.add(exhaust);
  });

  const roofFin = new THREE.Mesh(assets.roofFinGeo, paintMat);
  roofFin.position.set(0, 1.56, -0.58);
  roofFin.rotation.x = -0.35;
  group.add(roofFin);

  // 6. Sculpted Fender Arches & 4 High-Poly Wheels (5-spoke alloy rims + brake rotors & red calipers)
  const wheelCoords: [number, number, number][] = [
    [-0.92, 0.35, 1.02],
    [0.92, 0.35, 1.02],
    [-0.92, 0.35, -1.02],
    [0.92, 0.35, -1.02],
  ];

  const wheelGroups: THREE.Group[] = [];
  for (const [wx, wy, wz] of wheelCoords) {
    const side = Math.sign(wx);

    // Fender arch lip framing wheel well
    const arch = new THREE.Mesh(assets.fenderArchGeo, assets.matteTrim);
    arch.position.set(side * 0.91, 0.35, wz);
    group.add(arch);

    // Stationary brake rotor & bright red caliper tucked inside the alloy rim
    const disc = new THREE.Mesh(assets.brakeDiscGeo, assets.brakeDisc);
    disc.position.set(wx - side * 0.04, wy, wz);
    group.add(disc);

    const caliper = new THREE.Mesh(assets.caliperGeo, assets.brakeCaliper);
    caliper.position.set(wx - side * 0.02, wy + 0.09, wz + 0.09);
    group.add(caliper);

    // Wheel sub-group (high-poly lathe tire + 5-spoke chrome alloy rim)
    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(wx, wy, wz);

    const tire = new THREE.Mesh(assets.tireGeo, worldMats.tireRubber);
    tire.castShadow = true;
    wheelGroup.add(tire);

    const rimBarrel = new THREE.Mesh(assets.rimBarrelGeo, assets.chromeTrim);
    wheelGroup.add(rimBarrel);

    const hub = new THREE.Mesh(assets.rimHubGeo, assets.chromeTrim);
    wheelGroup.add(hub);

    // 5 radial alloy spokes around the outer face of the wheel
    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(assets.rimSpokeGeo, assets.chromeTrim);
      spoke.position.x = side * 0.1;
      spoke.rotation.x = (s / 5) * Math.PI;
      wheelGroup.add(spoke);
    }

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
