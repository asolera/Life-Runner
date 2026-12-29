import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { PlayerRig } from '../game/playerModel';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 Anatomically Sculpted Bunny Protagonist (Life)
 * Applies `threejs-procedural-creatures`, `threejs-object-sculptor`, and `threejs-procedural-geometry`:
 * - Closed organic pear-shaped rabbit torso (`LatheGeometry` + 3D anatomical dorsal/haunch/chest shaping)
 * - Conformed dark-brown saddle coat & soft warm-cream chest ruff (zero intersecting primitive balls)
 * - Sculpted tapered rabbit cranium, plump whisker pads, Y-shaped pink nose, white nose blaze,
 *   delicate curved whiskers (`TubeGeometry`), glossy clearcoat eyes with double catchlights
 * - Hollow-cupped long tapered rabbit ears with concave pink inner pinna & dark feathered tips
 * - Sculpted tapered limbs with 3-toed snow-white front paws & long snow-white hind feet
 * - Organic cloud-tuft fluffy white cottontail
 * - Velvet fur PBR shading (`MeshPhysicalMaterial` sheen + V2 directional fur bump & roughness variation)
 * - 100% compatible with `PlayerRig` & `animatePlayer()` (running bounds, jump arc, slide, binky spin, hind-paw shake)
 */

export interface V2PlayerBundle {
  rig: PlayerRig;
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
    throw new Error('Failed to merge V2 player geometries');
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
 * Sculpts an organic rabbit torso facing -Z (front chest at -Z, rounded haunch rump at +Z).
 */
function createSculptedBunnyTorsoGeo(): THREE.BufferGeometry {
  // Lathe profile along Y (later rotated to Z so y=-0.52 -> front chest, y=+0.50 -> rump)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.49),
    new THREE.Vector2(0.15, -0.46),
    new THREE.Vector2(0.27, -0.36),
    new THREE.Vector2(0.32, -0.18),
    new THREE.Vector2(0.35, 0.0),
    new THREE.Vector2(0.385, 0.18),
    new THREE.Vector2(0.37, 0.34),
    new THREE.Vector2(0.28, 0.46),
    new THREE.Vector2(0.14, 0.52),
    new THREE.Vector2(0.001, 0.54),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateX(Math.PI / 2); // Lathe +Y now maps to +Z (rump), -Y to -Z (chest)

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    // Narrower shoulders at front (-Z), fuller rounded hips at back (+Z)
    const hipT = THREE.MathUtils.clamp((z + 0.5) / 1.04, 0, 1);
    const lateralScale = THREE.MathUtils.lerp(0.84, 1.02, Math.sin(hipT * Math.PI * 0.72));
    x *= lateralScale;

    // Arched rabbit spine along upper back (+Y) and gently flattened belly (-Y)
    const spineArch = Math.sin(hipT * Math.PI) * 0.085;
    if (y > 0) {
      y = y * 0.94 + spineArch;
    } else {
      y = y * 0.78 + spineArch * 0.35;
    }

    // Subtle fluffy fur contour ripple so the silhouette feels plush rather than plastic
    const fluff =
      Math.sin(z * 16 + x * 12) * 0.008 + Math.cos(y * 18 - z * 11) * 0.006;
    x += Math.sign(x || 1) * fluff * 0.5;
    y += fluff;

    pos.setXYZ(i, x, y + 0.47, z + 0.02);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Creates a smooth dorsal saddle coat cap conformed over the bunny's arched back.
 */
function createBunnySaddleGeo(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.34),
    new THREE.Vector2(0.16, -0.28),
    new THREE.Vector2(0.26, -0.1),
    new THREE.Vector2(0.31, 0.1),
    new THREE.Vector2(0.29, 0.28),
    new THREE.Vector2(0.18, 0.4),
    new THREE.Vector2(0.001, 0.44),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.98;
    let y = pos.getY(i);
    const z = pos.getZ(i);

    const t = THREE.MathUtils.clamp((z + 0.34) / 0.78, 0, 1);
    const arch = Math.sin(t * Math.PI) * 0.075;
    y = (y > 0 ? y * 0.74 : y * 0.38) + arch;
    pos.setXYZ(i, x, y + 0.61, z + 0.05);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Creates a sculpted warm-cream fluffy chest dewlap / front ruff.
 */
function createBunnyChestRuffGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.29, 18, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * 0.88;
    let y = pos.getY(i) * 0.88;
    let z = pos.getZ(i) * 0.82;
    // Soft teardrop fullness at lower front chest
    if (y < 0) {
      x *= 1 + Math.abs(y) * 0.32;
      z *= 1 + Math.abs(y) * 0.25;
    }
    const tuft = Math.sin(x * 22 + y * 18) * 0.01;
    pos.setXYZ(i, x + tuft, y + 0.44, z - 0.27);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Sculpts an anatomical rabbit cranium facing -Z: rounded crown, gently sloped nasal bridge,
 * full cheeks, and tucked chin.
 */
function createSculptedBunnyHeadGeo(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.31, 24, 18);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Elongate gently forward into a soft rabbit muzzle (-Z)
    if (z < 0) {
      const f = THREE.MathUtils.clamp(-z / 0.31, 0, 1);
      z *= 1.18;
      // Taper forehead smoothly down toward the cute nose tip
      x *= 1.0 - f * 0.24;
      y = y * (1.0 - f * 0.22) - f * 0.045;
      // Plump lower cheeks on both sides of the muzzle
      if (y < 0.02 && Math.abs(x) > 0.06) {
        x += Math.sign(x) * Math.sin(f * Math.PI) * 0.045;
      }
    } else {
      // Rounded cozy back of skull
      x *= 0.96;
      y *= 0.93;
      z *= 0.98;
    }

    // Gentle orbital brow ridge above eyes
    if (y > 0.06 && z < -0.04 && Math.abs(x) > 0.08) {
      y += 0.016;
    }

    pos.setXYZ(i, x, y, z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}

/**
 * Builds a true anatomical hollow-cupped tapered rabbit ear (outer velvety shell + recessed
 * concave pink inner pinna + darkened tip accent) pivoted at the base `(0, 0, 0)`.
 */
function createSculptedRabbitEarGeos(): {
  outerGeo: THREE.BufferGeometry;
  innerGeo: THREE.BufferGeometry;
} {
  // Custom lofted cross-section ear shell (narrow base -> wide mid-blade -> softly rounded rabbit tip)
  const buildCuppedShell = (
    length: number,
    maxHalfW: number,
    thickness: number,
    cupDepth: number,
    zOffset: number,
    yStart: number,
  ): THREE.BufferGeometry => {
    const rows = 14;
    const cols = 12;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let r = 0; r <= rows; r++) {
      const t = r / rows; // 0 = base, 1 = tip
      const y = yStart + t * length;
      // Realistic rabbit ear width envelope: narrow stalk -> broad mid-ear -> smoothly rounded tip
      const wEnv = Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.48 + 0.52 * (1 - t * 0.2));
      const halfW = t >= 0.999 ? 0.002 : Math.max(0.012, maxHalfW * (0.28 * (1 - t) + wEnv * 0.92));
      const thick = t >= 0.999 ? 0.002 : Math.max(0.008, thickness * (0.68 * (1 - t * 0.58)));
      // Subtle graceful backward/outward bow along ear length
      const curveZ = Math.sin(t * Math.PI) * 0.042 + t * t * 0.025;
      const cup = Math.sin(t * Math.PI) * cupDepth;

      for (let c = 0; c <= cols; c++) {
        const phi = (c / cols) * Math.PI * 2;
        const cosP = Math.cos(phi);
        const sinP = Math.sin(phi);

        const lx = cosP * halfW;
        // Front face (sinP < 0, facing -Z) is concave-cupped; back face (sinP > 0) is convex
        let lz = sinP * thick;
        const centerFactor = 1.0 - cosP * cosP; // 1 at midline, 0 at edges
        if (sinP < 0) {
          lz += centerFactor * cup * 0.95; // push front midline back into a hollow cup
        } else {
          lz += centerFactor * cup * 0.35; // gentle convex spine on back of ear
        }

        positions.push(lx, y, lz + curveZ + zOffset);
        uvs.push(c / cols, t);
      }
    }

    const stride = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * stride + c;
        const b = a + 1;
        const d = (r + 1) * stride + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return ensureAoUv(geo);
  };

  const outerGeo = buildCuppedShell(0.55, 0.105, 0.036, 0.038, 0, 0.0);

  // Soft concave pink inner pinna nestled inside the ear cup
  const innerGeo = buildCuppedShell(0.41, 0.064, 0.014, 0.026, -0.022, 0.055);

  return { outerGeo, innerGeo };
}

/**
 * Sculpts a 3-toed fluffy white bunny paw (shared by front paws & toes of hind feet).
 */
function createSculptedPawGeo(
  width: number,
  height: number,
  length: number,
  isHindFoot: boolean,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Main metatarsal / palm pad
  const padGeo = new THREE.SphereGeometry(width * 0.56, 12, 10);
  padGeo.scale(1.0, height / (width * 0.56), (length * 0.65) / (width * 0.56));
  parts.push(placeClone(padGeo, 0, 0, isHindFoot ? 0.03 : 0.01));

  // 3 distinct sculpted bunny toes splayed gently at the front (-Z)
  const toeGeo = new THREE.SphereGeometry(width * 0.26, 10, 8);
  toeGeo.scale(0.86, 0.72, 1.38);
  const toeSpread = width * 0.34;
  const toeZ = isHindFoot ? -length * 0.44 : -length * 0.36;
  parts.push(placeClone(toeGeo, -toeSpread, -height * 0.14, toeZ + 0.015, 0, 0.16, 0));
  parts.push(placeClone(toeGeo, 0, -height * 0.12, toeZ - 0.015, 0, 0, 0));
  parts.push(placeClone(toeGeo, toeSpread, -height * 0.14, toeZ + 0.015, 0, -0.16, 0));

  if (isHindFoot) {
    // Elongated snow-white rabbit heel / ankle beam
    const heelGeo = new THREE.CapsuleGeometry(width * 0.44, length * 0.68, 6, 12);
    heelGeo.rotateX(Math.PI / 2);
    heelGeo.scale(1.0, 0.68, 1.0);
    parts.push(placeClone(heelGeo, 0, 0.01, 0.06));
    heelGeo.dispose();
  }

  padGeo.dispose();
  toeGeo.dispose();
  const merged = mergeCleanParts(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Creates a sculpted organic fluffy cloud-tuft cottontail (single merged manifold cluster).
 */
function createFluffyCottontailGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.SphereGeometry(0.148, 16, 14);
  core.scale(1.04, 1.08, 1.02);
  parts.push(core);

  const lobe = new THREE.SphereGeometry(0.088, 12, 10);
  const offsets: [number, number, number, number][] = [
    [0.075, 0.065, 0.035, 1.05],
    [-0.075, 0.06, 0.035, 1.02],
    [0.06, -0.055, 0.055, 0.95],
    [-0.06, -0.05, 0.055, 0.95],
    [0.0, 0.085, -0.015, 1.08],
    [0.0, 0.015, 0.095, 1.04],
    [0.0, -0.072, 0.02, 0.92],
  ];
  for (const [ox, oy, oz, sc] of offsets) {
    parts.push(placeClone(lobe, ox, oy, oz, 0, 0, 0, sc, sc, sc));
  }
  lobe.dispose();

  const merged = mergeCleanParts(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Builds Life's upgraded V2 3D-sculpted bunny rig with velvet fur sheen, cupped ears,
 * whiskers, expressive glossy eyes, 3-toed white paws, and full `PlayerRig` compatibility.
 */
export function createV2PlayerModel(
  contactShadowTexture: THREE.Texture,
  v2Tex: V2ProceduralTextureSet,
): V2PlayerBundle {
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

  // Velvet rabbit fur PBR materials (`MeshPhysicalMaterial` with soft backlit sheen + fur bump!)
  const makeFurMat = (hex: number, sheenHex: number, roughnessBase = 0.96) =>
    regMat(
      new THREE.MeshPhysicalMaterial({
        color: hex,
        map: v2Tex.fur.albedoDetail,
        bumpMap: v2Tex.fur.bumpMap,
        bumpScale: 0.046,
        roughness: roughnessBase,
        roughnessMap: v2Tex.fur.roughnessMap,
        metalness: 0.02,
        sheen: 0.88,
        sheenRoughness: 0.56,
        sheenColor: new THREE.Color(sheenHex),
        envMapIntensity: 1.12,
      }),
    );

  const furBrownMat = makeFurMat(0x8d5b3a, 0xd8a880, 0.96);
  const furDarkBrownMat = makeFurMat(0x673d24, 0xb57f58, 0.98);
  const furWarmBellyMat = makeFurMat(0xbd8f6d, 0xf2d2b6, 0.95);
  const whiteFurMat = makeFurMat(0xfdf9f4, 0xffffff, 0.9);
  const innerEarMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe3a3a6,
      roughness: 0.72,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xffd0d4),
      envMapIntensity: 1.0,
    }),
  );
  const noseMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xea8797,
      roughness: 0.34,
      metalness: 0.04,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
      envMapIntensity: 1.25,
    }),
  );
  const eyeMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a110c,
      roughness: 0.04,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.52,
      envMapIntensity: 2.1,
    }),
  );
  const eyeHighlightMat = regMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const whiskerMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4ede4,
      roughness: 0.45,
      metalness: 0.05,
    }),
  );

  const root = new THREE.Group();
  root.name = 'PlayerBunnyRootV2';

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'BunnyBodyGroupV2';
  root.add(bodyGroup);

  // 1. Primary sculpted torso + conformed dark saddle + warm fluffy chest ruff
  const torso = new THREE.Mesh(regGeo(createSculptedBunnyTorsoGeo()), furBrownMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  const saddle = new THREE.Mesh(regGeo(createBunnySaddleGeo()), furDarkBrownMat);
  saddle.castShadow = true;
  saddle.receiveShadow = true;
  bodyGroup.add(saddle);

  const chest = new THREE.Mesh(regGeo(createBunnyChestRuffGeo()), furWarmBellyMat);
  chest.receiveShadow = true;
  bodyGroup.add(chest);

  // 2. Anatomically sculpted bunny head + plump whisker pads + split pink nose + white blaze + whiskers + glossy eyes
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.76, -0.34);
  bodyGroup.add(headGroup);

  const cranium = new THREE.Mesh(regGeo(createSculptedBunnyHeadGeo()), furBrownMat);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headGroup.add(cranium);

  // Twin plump warm-cream whisker pads + soft chin
  const cheekPadGeo = new THREE.SphereGeometry(0.135, 14, 12);
  cheekPadGeo.scale(1.08, 0.82, 0.94);
  const chinGeo = new THREE.SphereGeometry(0.09, 10, 8);
  chinGeo.scale(1.1, 0.7, 0.9);
  const muzzleParts = [
    placeClone(cheekPadGeo, -0.115, -0.075, -0.23),
    placeClone(cheekPadGeo, 0.115, -0.075, -0.23),
    placeClone(chinGeo, 0, -0.14, -0.22),
  ];
  const mergedMuzzleGeo = regGeo(mergeCleanParts(muzzleParts));
  muzzleParts.forEach((g) => g.dispose());
  cheekPadGeo.dispose();
  chinGeo.dispose();
  const muzzleMesh = new THREE.Mesh(mergedMuzzleGeo, furWarmBellyMat);
  headGroup.add(muzzleMesh);

  // Cute sculpted heart/Y-shaped satin pink nose
  const noseShape = new THREE.Shape();
  noseShape.moveTo(0, -0.036);
  noseShape.quadraticCurveTo(0.058, 0.005, 0.052, 0.034);
  noseShape.quadraticCurveTo(0.02, 0.048, 0, 0.028);
  noseShape.quadraticCurveTo(-0.02, 0.048, -0.052, 0.034);
  noseShape.quadraticCurveTo(-0.058, 0.005, 0, -0.036);
  const noseGeo = regGeo(
    ensureAoUv(
      new THREE.ExtrudeGeometry(noseShape, {
        depth: 0.028,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.012,
        bevelSegments: 3,
        curveSegments: 10,
      }),
    ),
  );
  noseGeo.translate(0, 0, -0.014);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.position.set(0, -0.038, -0.365);
  headGroup.add(nose);

  // Life's signature snow-white teardrop nose blaze!
  const blazeGeo = regGeo(ensureAoUv(new THREE.SphereGeometry(0.044, 12, 10)));
  blazeGeo.scale(0.84, 1.24, 0.45);
  const noseBlaze = new THREE.Mesh(blazeGeo, whiteFurMat);
  noseBlaze.position.set(0, 0.022, -0.352);
  headGroup.add(noseBlaze);

  // Expressive glossy clearcoat eyes + soft eye-rings + twin sparkle catchlights
  const eyeBallGeo = new THREE.SphereGeometry(0.058, 16, 14);
  const eyeParts = [
    placeClone(eyeBallGeo, -0.168, 0.055, -0.228),
    placeClone(eyeBallGeo, 0.168, 0.055, -0.228),
  ];
  const mergedEyesGeo = regGeo(mergeCleanParts(eyeParts));
  eyeParts.forEach((g) => g.dispose());
  eyeBallGeo.dispose();
  headGroup.add(new THREE.Mesh(mergedEyesGeo, eyeMat));

  const mainCatchGeo = new THREE.SphereGeometry(0.018, 8, 8);
  const subCatchGeo = new THREE.SphereGeometry(0.009, 6, 6);
  const catchParts = [
    placeClone(mainCatchGeo, -0.184, 0.08, -0.275),
    placeClone(mainCatchGeo, 0.184, 0.08, -0.275),
    placeClone(subCatchGeo, -0.16, 0.038, -0.28),
    placeClone(subCatchGeo, 0.16, 0.038, -0.28),
  ];
  const mergedCatchGeo = regGeo(mergeCleanParts(catchParts));
  catchParts.forEach((g) => g.dispose());
  mainCatchGeo.dispose();
  subCatchGeo.dispose();
  headGroup.add(new THREE.Mesh(mergedCatchGeo, eyeHighlightMat));

  // Delicate curved rabbit whiskers (3 swept tubes per cheek, merged into 1 draw call!)
  const whiskerParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const angles = [0.16, 0.0, -0.18];
    const yOffs = [-0.045, -0.072, -0.098];
    for (let w = 0; w < 3; w++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.12, yOffs[w], -0.295),
        new THREE.Vector3(side * 0.24, yOffs[w] + angles[w] * 0.08, -0.285),
        new THREE.Vector3(side * 0.34, yOffs[w] + angles[w] * 0.16 - 0.02, -0.245),
      ]);
      whiskerParts.push(new THREE.TubeGeometry(curve, 6, 0.0045, 4, false));
    }
  }
  const mergedWhiskersGeo = regGeo(mergeCleanParts(whiskerParts));
  whiskerParts.forEach((g) => g.dispose());
  headGroup.add(new THREE.Mesh(mergedWhiskersGeo, whiskerMat));

  // 3. Long hollow-cupped sculpted rabbit ears (pivoted identically to V1)
  const earGeos = createSculptedRabbitEarGeos();
  regGeo(earGeos.outerGeo);
  regGeo(earGeos.innerGeo);

  const buildEar = (side: number): THREE.Group => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.115, 0.22, 0.02);

    const outer = new THREE.Mesh(earGeos.outerGeo, furBrownMat);
    outer.castShadow = true;
    outer.receiveShadow = true;
    earPivot.add(outer);

    const inner = new THREE.Mesh(earGeos.innerGeo, innerEarMat);
    earPivot.add(inner);

    earPivot.rotation.z = -side * 0.18;
    earPivot.rotation.x = -0.26;
    return earPivot;
  };

  const leftEarPivot = buildEar(-1);
  const rightEarPivot = buildEar(1);
  headGroup.add(leftEarPivot);
  headGroup.add(rightEarPivot);

  // 4. Sculpted front legs with tapered forearms & 3-toed snow-white paws
  const frontArmPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.23),
    new THREE.Vector2(0.056, -0.21),
    new THREE.Vector2(0.068, -0.12),
    new THREE.Vector2(0.082, -0.02),
    new THREE.Vector2(0.072, 0.05),
    new THREE.Vector2(0.001, 0.07),
  ];
  const frontArmGeo = regGeo(ensureAoUv(new THREE.LatheGeometry(frontArmPts, 14)));
  const frontPawGeo = regGeo(createSculptedPawGeo(0.145, 0.056, 0.21, false));

  const buildFrontLeg = (side: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.2, 0.3, -0.26);

    const arm = new THREE.Mesh(frontArmGeo, furBrownMat);
    arm.castShadow = true;
    arm.receiveShadow = true;
    legPivot.add(arm);

    const paw = new THREE.Mesh(frontPawGeo, whiteFurMat);
    paw.position.set(0, -0.24, -0.03);
    paw.castShadow = true;
    legPivot.add(paw);

    return legPivot;
  };

  const frontLeftLeg = buildFrontLeg(-1);
  const frontRightLeg = buildFrontLeg(1);
  bodyGroup.add(frontLeftLeg);
  bodyGroup.add(frontRightLeg);

  // 5. Powerful sculpted hind haunches & long 3-toed snow-white hind feet
  const haunchGeo = regGeo(ensureAoUv(new THREE.SphereGeometry(0.205, 16, 14)));
  {
    const pos = haunchGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * 0.74;
      let y = pos.getY(i) * 1.08;
      let z = pos.getZ(i) * 1.18;
      // Taper gently toward the lower hock joint
      if (y < -0.05) {
        const t = THREE.MathUtils.clamp((-y - 0.05) / 0.18, 0, 1);
        x *= 1 - t * 0.28;
        z = z * (1 - t * 0.25) + t * 0.04;
      }
      pos.setXYZ(i, x, y - 0.04, z + 0.02);
    }
    pos.needsUpdate = true;
    haunchGeo.computeVertexNormals();
  }
  const hindFootGeo = regGeo(createSculptedPawGeo(0.165, 0.062, 0.36, true));

  const buildHindLeg = (side: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.255, 0.34, 0.24);

    const haunch = new THREE.Mesh(haunchGeo, furDarkBrownMat);
    haunch.castShadow = true;
    haunch.receiveShadow = true;
    legPivot.add(haunch);

    const foot = new THREE.Mesh(hindFootGeo, whiteFurMat);
    foot.position.set(0, -0.275, -0.1);
    foot.castShadow = true;
    legPivot.add(foot);

    return legPivot;
  };

  const hindLeftLeg = buildHindLeg(-1);
  const hindRightLeg = buildHindLeg(1);
  bodyGroup.add(hindLeftLeg);
  bodyGroup.add(hindRightLeg);

  // 6. Sculpted organic fluffy white cottontail (1 single merged mesh!)
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.44, 0.54);
  bodyGroup.add(tailGroup);

  const cottontail = new THREE.Mesh(regGeo(createFluffyCottontailGeo()), whiteFurMat);
  cottontail.castShadow = true;
  tailGroup.add(cottontail);

  // 7. Soft warm golden-pink glow aura (visible during mid-air Easter Egg!)
  const auraGeo = regGeo(new THREE.SphereGeometry(0.86, 20, 16));
  const auraMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd6e7,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    }),
  );
  const glowAura = new THREE.Mesh(auraGeo, auraMat);
  glowAura.position.set(0, 0.56, 0);
  bodyGroup.add(glowAura);

  // 8. Soft radial contact shadow (managed at ground level by engine)
  const shadowGeo = regGeo(new THREE.PlaneGeometry(1.35, 1.75));
  const shadowMat = regMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0.05);

  const rig: PlayerRig = {
    root,
    bodyGroup,
    headGroup,
    leftEarPivot,
    rightEarPivot,
    frontLeftLeg,
    frontRightLeg,
    hindLeftLeg,
    hindRightLeg,
    tailGroup,
    glowAura,
    contactShadow,
  };

  return {
    rig,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
