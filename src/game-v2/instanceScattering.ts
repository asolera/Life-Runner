import * as THREE from 'three';
import type { BiomeId } from '../game/types';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';
import type { FoliageWindUniforms, V2FoliageLibrary } from './v2Foliage';

/**
 * V2 GPU Procedural Vegetation & Instance Scattering System (`THREE.InstancedMesh`)
 * Applies `threejs-procedural-vegetation` + `threejs-procedural-geometry`:
 * 1. True 3D Sculpted Multi-Blade Roadside Grass Carpet (920 instanced 14-blade 3D V-creased
 *    tapered grass tufts = 12,880 individual 3D blades in ONE opaque draw call — zero flat cards,
 *    zero alpha-cutout shimmering, root AO -> sunlit tips, travelling gust waves & backlit SSS)
 * 2. Ecological Curb-Edge Layering (dense verge grass ribbon hugging both road shoulders +
 *    outer meadow belt transitioning into trees)
 * 3. Sculpted 3D Roadside Wildflowers & Clover (220 instances with shared wind-locked stems &
 *    biome-colored 5-petal cupped blossoms: daisies/buttercups, woodland bluebells, cosmos)
 * 4. Roadside Pebbles & Cobbles (120 instances)
 * 5. Wind-Scattered Fallen Leaves & Petals (100 instances)
 * 6. Distant Horizon Botanical Grove Trees (84 flared trunks + 84 layered leaf-card canopies)
 */

interface ScatterRecord {
  baseX: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  phase: number;
  yOffset: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

const SPAN_Z = 118;
const FRONT_Z = 10;

// Rich, sunlit botanical biome grass palettes (multiplied against vertex-color root-AO -> tip gradient)
const GRASS_PALETTES: Record<BiomeId, number[]> = {
  school: [0x6fb546, 0x80c450, 0x5da43e, 0x91cc5a, 0x76bc4c],
  forest: [0x4c9a42, 0x5fae49, 0x3b8439, 0x70ba4f, 0x529e44],
  home: [0x82b249, 0x98bf52, 0x6ea043, 0xb8ba54, 0x8bb64d],
};

// Biome-matched wildflower blossom palettes
const FLOWER_PALETTES: Record<BiomeId, number[]> = {
  school: [0xfffef4, 0xffe054, 0xff9ec2, 0xfff3b0, 0xd8c8ff],
  forest: [0xfffdf5, 0x8fb8ff, 0xc39eff, 0xffe66b, 0xffb3cf],
  home: [0xffd24c, 0xff86b4, 0xfffdf2, 0xffa654, 0xd9a8ff],
};

const LEAF_PALETTES: Record<BiomeId, number[]> = {
  school: [0xe8b056, 0xf28db2, 0x7dc25b, 0xf5d66b],
  forest: [0x6bb048, 0xd8833c, 0xc76632, 0xe8b54f],
  home: [0xe89448, 0xf27da8, 0xf7ce65, 0x8cc25c],
};

const PEBBLE_PALETTE = [0x8b8e93, 0x72767c, 0x9b958b, 0x63666c, 0xa69f92];

const GROVE_PALETTES: Record<BiomeId, number[]> = {
  school: [0xb4e09e, 0x9fd08d, 0xc7eaab, 0xaad696],
  forest: [0x8cc982, 0xa0d68e, 0x7ab875, 0xb2e098],
  home: [0xc0de96, 0xf5be7e, 0xa8cf88, 0xdecf84],
};

/**
 * Deterministic PRNG for organic, reproducible tuft blade geometry.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Injects GPU travelling-gust wind sway (strictly anchored at y=0 root so roots never drift!)
 * and sunlit Subsurface Scattering (SSS) onto an opaque PBR vegetation material.
 */
function apply3DVegetationWindShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: FoliageWindUniforms,
  windAmp: number,
  sssHex: number,
  cacheKey: string,
): void {
  const sssCol = new THREE.Color(sssHex);
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniforms.uWindTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSssIntensity = uniforms.uSssIntensity;
    shader.uniforms.uWindAmp = { value: windAmp };
    shader.uniforms.uSssColor = { value: sssCol };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform float uWindAmp;
        varying vec3 vVegWorldPos;
        varying float vVegTipMask;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 vegLocal = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          vec4 vegWorld = modelMatrix * instanceMatrix * vegLocal;
        #else
          vec4 vegWorld = modelMatrix * vegLocal;
        #endif
        // Root-anchored cubic bend (zero movement at y=0 soil anchor, natural arch to tip)
        float tipMask = clamp(uv.y, 0.0, 1.0);
        float bendFactor = tipMask * tipMask * (0.45 + 0.55 * tipMask);
        // Travelling meadow gust wave across world Z & X + gentle blade-tip flutter
        float gustWave = sin(uWindTime * 2.15 + vegWorld.z * 0.24 + vegWorld.x * 0.17);
        float crossGust = cos(uWindTime * 1.45 + vegWorld.z * 0.14 - vegWorld.x * 0.22);
        float flutter = sin(uWindTime * 5.2 + vegWorld.x * 2.4 + vegWorld.z * 1.9) * 0.22;
        float amp = uWindAmp * uWindStrength * bendFactor;
        transformed.x += (gustWave * 0.72 + flutter) * amp;
        transformed.z += (crossGust * 0.48 + flutter * 0.6) * amp;
        // Preserve arc length slightly as blade bends over
        transformed.y -= abs(gustWave) * amp * 0.24;
        vVegTipMask = tipMask;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 vwPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          vwPos = instanceMatrix * vwPos;
        #endif
        vVegWorldPos = (modelMatrix * vwPos).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uSssIntensity;
        uniform vec3 uSssColor;
        varying vec3 vVegWorldPos;
        varying float vVegTipMask;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Sunlit grass-blade Subsurface Scattering (SSS) + soft grazing sunlit tip sheen
        vec3 vegView = normalize(cameraPosition - vVegWorldPos);
        vec3 vegSun = normalize(uSunDir);
        float backTrans = pow(clamp(dot(vegView, -vegSun), 0.0, 1.0), 2.3);
        float grazeRim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
        float tipGlow = smoothstep(0.18, 1.0, vVegTipMask);
        float sss = (backTrans * 0.72 + grazeRim * 0.32 + 0.1) * tipGlow * uSssIntensity;
        gl_FragColor.rgb += uSssColor * diffuseColor.rgb * sss;
        #include <dithering_fragment>`,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Creates a true 3D sculpted 14-blade grass tuft geometry (`BufferGeometry`) with:
 * - Individual tapered, gracefully arched, V-creased 3D grass blades radiating from soil anchor y=0
 * - Smooth upward-biased botanical normals for natural sky/sun shading without dark backfaces
 * - Per-vertex `color` gradient (deep earthy root AO at y=0 -> vibrant sunlit tips at y=1)
 * - Clean `uv.y` (0 at soil root -> 1 at tip) driving root-locked GPU wind bending!
 */
function create3DGrassTuftGeometry(): THREE.BufferGeometry {
  const rand = mulberry32(41791);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const bladeCount = 14;
  let vOffset = 0;

  // Root-to-tip vertex color stops (multiplied by per-instance biome grass tint)
  const cRoot = new THREE.Color(0x4b5c34); // Deep ground AO shadow at soil root
  const cMid = new THREE.Color(0xaed082);  // Rich chlorophyll mid-blade
  const cTip = new THREE.Color(0xf6ffbe);  // Warm sunlit yellow-green tip highlight
  const cWork = new THREE.Color();

  for (let b = 0; b < bladeCount; b++) {
    // Organic golden-angle distribution inside a 0.25m soil clump footprint
    const isOuter = b >= 5;
    const baseAngle = (b / bladeCount) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const radialDist = isOuter ? 0.08 + rand() * 0.16 : rand() * 0.09;
    const rootX = Math.cos(baseAngle) * radialDist;
    const rootZ = Math.sin(baseAngle) * radialDist;

    // Blade proportions: inner blades taller & upright, outer blades slightly shorter & arching outward
    const height = isOuter ? 0.34 + rand() * 0.26 : 0.48 + rand() * 0.28;
    const baseHalfW = 0.028 + rand() * 0.018;
    const archOut = (isOuter ? 0.14 : 0.07) + rand() * 0.13;
    const yaw = baseAngle + (rand() - 0.5) * 0.55;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    // Subtle per-blade shade jitter so adjacent blades separate crisply
    const shadeJitter = 0.88 + rand() * 0.22;

    // 3 cross-section rows (v = 0, 0.36, 0.72) with 3 verts each (left, center V-crease, right) + 1 tip vertex (v = 1.0)
    const rowFracs = [0.0, 0.36, 0.72];
    const widthScales = [1.0, 0.78, 0.42];

    for (let r = 0; r < rowFracs.length; r++) {
      const t = rowFracs[r];
      const hw = baseHalfW * widthScales[r];
      const ly = t * height - t * t * archOut * 0.18;
      const forward = t * t * archOut;
      const creaseDepth = hw * 0.38; // subtle V-fold along midrib catches specular & depth!

      // Interpolate root -> mid -> tip color
      if (t < 0.5) {
        cWork.copy(cRoot).lerp(cMid, t * 2);
      } else {
        cWork.copy(cMid).lerp(cTip, (t - 0.5) * 2);
      }
      cWork.multiplyScalar(shadeJitter);

      // Local blade coords: X = width across blade, Z = outward arch direction
      const pts: [number, number, number, number][] = [
        [-hw, ly, forward + creaseDepth, 0.0],
        [0, ly, forward - creaseDepth * 0.45, 0.5],
        [hw, ly, forward + creaseDepth, 1.0],
      ];

      for (const [bx, by, bz, u] of pts) {
        // Rotate blade by yaw and offset to root position
        const wx = rootX + bx * cosY + bz * sinY;
        const wz = rootZ - bx * sinY + bz * cosY;
        positions.push(wx, by, wz);

        // Smooth upward-biased normal blended with outward splay for lush meadow shading
        const nx = sinY * (0.28 + t * 0.25) + (u - 0.5) * 0.32 * cosY;
        const ny = 0.9;
        const nz = cosY * (0.28 + t * 0.25) - (u - 0.5) * 0.32 * sinY;
        const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        normals.push(nx / nLen, ny / nLen, nz / nLen);

        uvs.push(u, t);
        colors.push(cWork.r, cWork.g, cWork.b);
      }
    }

    // Pointed blade tip vertex (t = 1.0)
    const tipY = height - archOut * 0.2;
    const tipFwd = archOut * 1.15;
    const tipWx = rootX + tipFwd * sinY;
    const tipWz = rootZ + tipFwd * cosY;
    positions.push(tipWx, tipY, tipWz);
    normals.push(sinY * 0.35, 0.92, cosY * 0.35);
    uvs.push(0.5, 1.0);
    cWork.copy(cTip).multiplyScalar(shadeJitter);
    colors.push(cWork.r, cWork.g, cWork.b);

    // Connect 3 rows -> 2 quad bands (8 tris) + top cap to pointed tip (2 tris) = 10 tris/blade
    for (let r = 0; r < 2; r++) {
      const r0 = vOffset + r * 3;
      const r1 = vOffset + (r + 1) * 3;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
    const topRow = vOffset + 6;
    const tipIdx = vOffset + 9;
    indices.push(topRow, topRow + 1, tipIdx);
    indices.push(topRow + 1, topRow + 2, tipIdx);

    vOffset += 10;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return ensureAoUv(geo);
}

/**
 * Creates a pair of wind-synchronized sculpted 3D roadside wildflower geometries:
 * - `stemsGeo`: 3 gently curved emerald stems + basal clover/meadow leaves
 * - `bloomsGeo`: 3 cupped 5-petal wildflower crowns positioned directly on the stem tips
 *   (with `uv.y` encoding height so wind deformation keeps blossoms locked to stems!)
 */
function create3DWildflowerClusterGeometries(): {
  stemsGeo: THREE.BufferGeometry;
  bloomsGeo: THREE.BufferGeometry;
} {
  const sPos: number[] = [];
  const sNorm: number[] = [];
  const sUv: number[] = [];
  const sIdx: number[] = [];
  let sOff = 0;

  const bPos: number[] = [];
  const bNorm: number[] = [];
  const bUv: number[] = [];
  const bCol: number[] = [];
  const bIdx: number[] = [];
  let bOff = 0;

  const flowerSpecs: [number, number, number, number, number][] = [
    [0.0, 0.0, 0.44, 0.075, 0.0],
    [-0.1, 0.06, 0.34, 0.062, 1.8],
    [0.09, -0.05, 0.38, 0.066, 3.7],
  ];

  for (const [ox, oz, height, petalR, yaw] of flowerSpecs) {
    const leanX = Math.cos(yaw) * 0.065;
    const leanZ = Math.sin(yaw) * 0.065;

    // 1. Curved slender 3-sided stem from soil root (y=0) up to blossom base (y=height)
    const segs = 3;
    const stemRad = 0.011;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const cx = ox + t * t * leanX;
      const cy = t * height;
      const cz = oz + t * t * leanZ;
      for (let c = 0; c < 3; c++) {
        const a = (c / 3) * Math.PI * 2 + yaw;
        const nx = Math.cos(a);
        const nz = Math.sin(a);
        sPos.push(cx + nx * stemRad, cy, cz + nz * stemRad);
        sNorm.push(nx, 0.35, nz);
        sUv.push(c / 3, t);
      }
    }
    for (let s = 0; s < segs; s++) {
      const r0 = sOff + s * 3;
      const r1 = sOff + (s + 1) * 3;
      for (let c = 0; c < 3; c++) {
        const cn = (c + 1) % 3;
        sIdx.push(r0 + c, r0 + cn, r1 + c, r0 + cn, r1 + cn, r1 + c);
      }
    }
    sOff += (segs + 1) * 3;

    // Small basal leaf blade at root of stem
    const lAngle = yaw + 2.1;
    const lx = Math.cos(lAngle);
    const lz = Math.sin(lAngle);
    const px = -lz * 0.032;
    const pz = lx * 0.032;
    sPos.push(
      ox, 0.02, oz,
      ox + lx * 0.08 + px, 0.11, oz + lz * 0.08 + pz,
      ox + lx * 0.08 - px, 0.11, oz + lz * 0.08 - pz,
      ox + lx * 0.16, 0.15, oz + lz * 0.16,
    );
    for (let k = 0; k < 4; k++) {
      sNorm.push(0, 1, 0);
      sUv.push(0.5, k === 0 ? 0.05 : k < 3 ? 0.22 : 0.34);
    }
    sIdx.push(sOff, sOff + 1, sOff + 3, sOff, sOff + 3, sOff + 2);
    sOff += 4;

    // 2. Sculpted 5-petal cupped wildflower blossom at stem tip (uv.y = 1.0 -> exact stem-tip wind lock!)
    const tx = ox + leanX;
    const ty = height;
    const tz = oz + leanZ;

    // Golden pollen center disc (subtle warm center tint in vertex color)
    const centerIdx = bOff;
    bPos.push(tx, ty + 0.014, tz);
    bNorm.push(0, 1, 0);
    bUv.push(0.5, 1.0);
    bCol.push(1.0, 0.85, 0.25);
    bOff += 1;

    const petalCount = 5;
    for (let p = 0; p < petalCount; p++) {
      const a = (p / petalCount) * Math.PI * 2 + yaw;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sideX = -sa * petalR * 0.44;
      const sideZ = ca * petalR * 0.44;

      const p0 = bOff;
      // Inner base, left lobe, right lobe, outer rounded petal tip (cupped upward slightly!)
      bPos.push(
        tx + ca * petalR * 0.18, ty + 0.004, tz + sa * petalR * 0.18,
        tx + ca * petalR * 0.62 + sideX, ty + 0.022, tz + sa * petalR * 0.62 + sideZ,
        tx + ca * petalR * 0.62 - sideX, ty + 0.022, tz + sa * petalR * 0.62 - sideZ,
        tx + ca * petalR * 1.05, ty + 0.036, tz + sa * petalR * 1.05,
      );
      for (let k = 0; k < 4; k++) {
        bNorm.push(ca * 0.25, 0.96, sa * 0.25);
        bUv.push(0.5, 1.0);
        // Pure white petals -> cleanly tinted by per-instance biome flower color!
        const lum = k === 0 ? 0.82 : 1.0;
        bCol.push(lum, lum, lum);
      }
      bIdx.push(centerIdx, p0 + 1, p0 + 3, centerIdx, p0 + 3, p0 + 2);
      bOff += 4;
    }
  }

  const stemsGeo = new THREE.BufferGeometry();
  stemsGeo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
  stemsGeo.setAttribute('normal', new THREE.Float32BufferAttribute(sNorm, 3));
  stemsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
  stemsGeo.setIndex(sIdx);

  const bloomsGeo = new THREE.BufferGeometry();
  bloomsGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
  bloomsGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
  bloomsGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
  bloomsGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
  bloomsGeo.setIndex(bIdx);

  return { stemsGeo: ensureAoUv(stemsGeo), bloomsGeo: ensureAoUv(bloomsGeo) };
}

export class V2InstanceScatterSystem {
  public readonly group: THREE.Group;

  private grassMesh: THREE.InstancedMesh;
  private flowerStemMesh: THREE.InstancedMesh;
  private flowerBloomMesh: THREE.InstancedMesh;
  private pebbleMesh: THREE.InstancedMesh;
  private leafMesh: THREE.InstancedMesh;
  private groveTrunkMesh: THREE.InstancedMesh;
  private groveCanopyMesh: THREE.InstancedMesh;

  private grassData: ScatterRecord[] = [];
  private flowerData: ScatterRecord[] = [];
  private pebbleData: ScatterRecord[] = [];
  private leafData: ScatterRecord[] = [];
  private groveData: ScatterRecord[] = [];

  private readonly grassCount: number;
  private readonly flowerCount: number;
  private readonly pebbleCount: number;
  private readonly leafCount: number;
  private readonly groveCount: number;
  private readonly compactGpu: boolean;

  // Only locally created geometries & materials (shared foliageLib resources are disposed by foliageLib)
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(v2Tex: V2ProceduralTextureSet, foliage: V2FoliageLibrary, compactGpu = false) {
    this.group = new THREE.Group();
    this.compactGpu = compactGpu;
    this.grassCount = compactGpu ? 560 : 920;
    this.flowerCount = compactGpu ? 140 : 220;
    this.pebbleCount = compactGpu ? 72 : 120;
    this.leafCount = compactGpu ? 64 : 100;
    this.groveCount = compactGpu ? 60 : 84;

    // 1. Dense 3D Sculpted Multi-Blade Roadside Grass Carpet (920 tufts x 14 blades = 12,880 3D blades in 1 draw call!)
    const grassGeo = create3DGrassTuftGeometry();
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 1.08,
    });
    apply3DVegetationWindShader(grassMat, foliage.windUniforms, 0.16, 0xbef568, 'v2_3d_grass_blade');
    this.geometries.push(grassGeo);
    this.materials.push(grassMat);

    this.grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, this.grassCount);
    this.grassMesh.receiveShadow = !compactGpu;
    this.grassMesh.frustumCulled = false;

    // 2. Sculpted 3D Roadside Wildflowers & Meadow Blooms (stems & blossoms wind-locked!)
    const flowerGeos = create3DWildflowerClusterGeometries();
    const flowerStemMat = new THREE.MeshStandardMaterial({
      color: 0x4f8e3b,
      roughness: 0.7,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 1.0,
    });
    apply3DVegetationWindShader(
      flowerStemMat,
      foliage.windUniforms,
      0.14,
      0x9ce852,
      'v2_3d_flower_stem',
    );
    const flowerBloomMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.46,
      metalness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 1.15,
    });
    apply3DVegetationWindShader(
      flowerBloomMat,
      foliage.windUniforms,
      0.14,
      0xfff0b0,
      'v2_3d_flower_bloom',
    );
    this.geometries.push(flowerGeos.stemsGeo, flowerGeos.bloomsGeo);
    this.materials.push(flowerStemMat, flowerBloomMat);

    this.flowerStemMesh = new THREE.InstancedMesh(flowerGeos.stemsGeo, flowerStemMat, this.flowerCount);
    this.flowerStemMesh.receiveShadow = !compactGpu;
    this.flowerStemMesh.frustumCulled = false;

    this.flowerBloomMesh = new THREE.InstancedMesh(flowerGeos.bloomsGeo, flowerBloomMat, this.flowerCount);
    this.flowerBloomMesh.receiveShadow = !compactGpu;
    this.flowerBloomMesh.frustumCulled = false;

    // 3. Roadside Pebbles & Cobbles
    const pebbleGeo = ensureAoUv(new THREE.DodecahedronGeometry(0.14, 0));
    const pebbleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: v2Tex.stone.albedoDetail,
      bumpMap: v2Tex.stone.bumpMap,
      bumpScale: 0.06,
      roughness: 1.0,
      roughnessMap: v2Tex.stone.roughnessMap,
      envMapIntensity: 1.1,
    });
    this.geometries.push(pebbleGeo);
    this.materials.push(pebbleMat);

    this.pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, this.pebbleCount);
    this.pebbleMesh.castShadow = false;
    this.pebbleMesh.receiveShadow = !compactGpu;
    this.pebbleMesh.frustumCulled = false;

    // 4. Fallen Leaves & Petals
    const leafGeo = ensureAoUv(new THREE.PlaneGeometry(0.24, 0.16));
    leafGeo.rotateX(-Math.PI / 2);
    const leafMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: v2Tex.foliage.albedoDetail,
      bumpMap: v2Tex.foliage.bumpMap,
      bumpScale: 0.03,
      roughness: 0.85,
      roughnessMap: v2Tex.foliage.roughnessMap,
      side: THREE.DoubleSide,
    });
    this.geometries.push(leafGeo);
    this.materials.push(leafMat);

    this.leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, this.leafCount);
    this.leafMesh.receiveShadow = !compactGpu;
    this.leafMesh.frustumCulled = false;

    // 5. Distant Horizon Botanical Grove Trees
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x6b4b2e,
      map: v2Tex.bark.albedoDetail,
      bumpMap: v2Tex.bark.bumpMap,
      bumpScale: 0.06,
      roughness: 1.0,
      roughnessMap: v2Tex.bark.roughnessMap,
    });
    this.materials.push(trunkMat);

    this.groveTrunkMesh = new THREE.InstancedMesh(foliage.distantWoodGeo, trunkMat, this.groveCount);
    this.groveTrunkMesh.frustumCulled = false;
    this.groveCanopyMesh = new THREE.InstancedMesh(
      foliage.distantCanopyGeo,
      foliage.distantCanopyMat,
      this.groveCount,
    );
    this.groveCanopyMesh.frustumCulled = false;

    this.group.add(
      this.grassMesh,
      this.flowerStemMesh,
      this.flowerBloomMesh,
      this.pebbleMesh,
      this.leafMesh,
      this.groveTrunkMesh,
      this.groveCanopyMesh,
    );

    this.seedAll('school');
  }

  private seedAll(initialBiome: BiomeId): void {
    const rand = mulberry32(902107);
    const vergeCount = Math.floor(this.grassCount * 0.57);
    const vergeLanes = Math.max(1, Math.floor(vergeCount / 2));
    const grassScaleBoost = this.compactGpu ? 1.12 : 1.0;

    // 1. Seed dense 3D grass tufts using ecological verge layering
    for (let i = 0; i < this.grassCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const isVergeBand = i < vergeCount;
      let baseX: number;
      let z: number;
      let s: number;

      if (isVergeBand) {
        const laneIndex = Math.floor(i / 2);
        const zBand = (laneIndex + rand()) / vergeLanes;
        z = FRONT_Z - zBand * SPAN_Z;
        const dist = Math.pow(rand(), 1.65) * 2.65;
        baseX = side * (4.24 + dist);
        const heightBias = 0.72 + Math.min(1, dist / 1.4) * 0.38;
        s = (0.85 + rand() * 0.55) * heightBias * grassScaleBoost;
      } else {
        z = FRONT_Z - rand() * SPAN_Z;
        const dist = Math.pow(rand(), 1.25) * 11.4;
        baseX = side * (6.45 + dist);
        s = (0.95 + rand() * 0.85) * grassScaleBoost;
      }

      const rec: ScatterRecord = {
        baseX,
        z,
        scaleX: s * (0.9 + rand() * 0.42),
        scaleY: s * (0.76 + rand() * 0.62),
        scaleZ: s * (0.9 + rand() * 0.42),
        rotY: rand() * Math.PI * 2,
        tiltX: (rand() - 0.5) * 0.1,
        tiltZ: (rand() - 0.5) * 0.1,
        phase: rand() * Math.PI * 2,
        yOffset: -0.025,
      };
      this.grassData.push(rec);
      this.bakeStaticMatrix(this.grassMesh, i, rec);
      this.assignColor(this.grassMesh, i, GRASS_PALETTES[initialBiome]);
    }

    // 2. Seed sculpted 3D roadside wildflower clusters nestled in the grassy verge
    const flowerLanes = Math.max(1, Math.floor(this.flowerCount / 2));
    for (let i = 0; i < this.flowerCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const zBand = (Math.floor(i / 2) + rand()) / flowerLanes;
      const z = FRONT_Z - zBand * SPAN_Z;
      const dist = Math.pow(rand(), 1.35) * 7.8;
      const baseX = side * (4.52 + dist);
      const s = (0.82 + rand() * 0.52) * (this.compactGpu ? 1.08 : 1.0);

      const rec: ScatterRecord = {
        baseX,
        z,
        scaleX: s,
        scaleY: s * (0.85 + rand() * 0.38),
        scaleZ: s,
        rotY: rand() * Math.PI * 2,
        tiltX: (rand() - 0.5) * 0.1,
        tiltZ: (rand() - 0.5) * 0.1,
        phase: rand() * Math.PI * 2,
        yOffset: -0.02,
      };
      this.flowerData.push(rec);
      this.bakeStaticMatrix(this.flowerStemMesh, i, rec);
      this.flowerBloomMesh.setMatrixAt(i, _dummy.matrix);
      this.assignColor(this.flowerBloomMesh, i, FLOWER_PALETTES[initialBiome]);
    }

    // 3. Seed pebbles hugging the curb seam & verge edges
    for (let i = 0; i < this.pebbleCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const onRoadEdge = rand() < 0.35;
      const baseX = onRoadEdge
        ? side * (3.68 + rand() * 0.55)
        : side * (4.35 + rand() * 5.8);
      const z = FRONT_Z - rand() * SPAN_Z;
      const s = 0.55 + rand() * 0.95;
      const rec: ScatterRecord = {
        baseX,
        z,
        scaleX: s * (0.9 + rand() * 0.5),
        scaleY: s * (0.42 + rand() * 0.32),
        scaleZ: s * (0.85 + rand() * 0.45),
        rotY: rand() * Math.PI * 2,
        tiltX: (rand() - 0.5) * 0.4,
        tiltZ: (rand() - 0.5) * 0.4,
        phase: 0,
        yOffset: 0.03,
      };
      this.pebbleData.push(rec);
      this.bakeStaticMatrix(this.pebbleMesh, i, rec);
      this.assignColor(this.pebbleMesh, i, PEBBLE_PALETTE);
    }

    // 4. Seed scattered leaves & petals along shoulders and sidewalks
    for (let i = 0; i < this.leafCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const baseX = side * (3.45 + rand() * 7.5);
      const z = FRONT_Z - rand() * SPAN_Z;
      const s = 0.7 + rand() * 0.75;
      const rec: ScatterRecord = {
        baseX,
        z,
        scaleX: s,
        scaleY: 1,
        scaleZ: s * (0.8 + rand() * 0.4),
        rotY: rand() * Math.PI * 2,
        tiltX: (rand() - 0.5) * 0.12,
        tiltZ: (rand() - 0.5) * 0.12,
        phase: rand() * Math.PI * 2,
        yOffset: 0.035 + rand() * 0.015,
      };
      this.leafData.push(rec);
      this.bakeStaticMatrix(this.leafMesh, i, rec);
      this.assignColor(this.leafMesh, i, LEAF_PALETTES[initialBiome]);
    }

    // 5. Seed outer horizon instanced botanical grove trees (x = ±16..42)
    for (let i = 0; i < this.groveCount; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const baseX = side * (16.5 + rand() * 25.0);
      const z = FRONT_Z - rand() * SPAN_Z;
      const s = 0.88 + rand() * 0.9;
      const rec: ScatterRecord = {
        baseX,
        z,
        scaleX: s * (0.88 + rand() * 0.32),
        scaleY: s * (0.88 + rand() * 0.52),
        scaleZ: s * (0.88 + rand() * 0.32),
        rotY: rand() * Math.PI * 2,
        tiltX: (rand() - 0.5) * 0.06,
        tiltZ: (rand() - 0.5) * 0.06,
        phase: rand() * Math.PI * 2,
        yOffset: -0.05,
      };
      this.groveData.push(rec);
      this.bakeStaticMatrix(this.groveTrunkMesh, i, rec);
      this.groveCanopyMesh.setMatrixAt(i, _dummy.matrix);
      this.assignColor(this.groveCanopyMesh, i, GROVE_PALETTES[initialBiome]);
    }

    this.markColorsDirty();
    this.update(0, 0, 0, 0, initialBiome, true);
  }

  /**
   * Bakes static rotation + scale + Y-offset into an instance's 4x4 matrix once at startup.
   * Subsequent per-frame scrolling updates ONLY X and Z translation directly in the Float32Array!
   */
  private bakeStaticMatrix(mesh: THREE.InstancedMesh, idx: number, r: ScatterRecord): void {
    _dummy.position.set(r.baseX, r.yOffset, r.z);
    _dummy.rotation.set(r.tiltX, r.rotY, r.tiltZ);
    _dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
    _dummy.updateMatrix();
    mesh.setMatrixAt(idx, _dummy.matrix);
  }

  private assignColor(mesh: THREE.InstancedMesh, idx: number, palette: number[]): void {
    const hex = palette[Math.floor(Math.random() * palette.length)];
    _color.setHex(hex);
    // Subtle per-instance brightness variation (±10%) for natural meadow patchiness
    const lumJitter = 0.9 + Math.random() * 0.2;
    _color.multiplyScalar(lumJitter);
    mesh.setColorAt(idx, _color);
  }

  private markColorsDirty(): void {
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    if (this.flowerBloomMesh.instanceColor) this.flowerBloomMesh.instanceColor.needsUpdate = true;
    if (this.pebbleMesh.instanceColor) this.pebbleMesh.instanceColor.needsUpdate = true;
    if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true;
    if (this.groveCanopyMesh.instanceColor) this.groveCanopyMesh.instanceColor.needsUpdate = true;
  }

  public resetBiome(biome: BiomeId): void {
    for (let i = 0; i < this.grassData.length; i++) {
      this.assignColor(this.grassMesh, i, GRASS_PALETTES[biome]);
    }
    for (let i = 0; i < this.flowerData.length; i++) {
      this.assignColor(this.flowerBloomMesh, i, FLOWER_PALETTES[biome]);
    }
    for (let i = 0; i < this.leafData.length; i++) {
      this.assignColor(this.leafMesh, i, LEAF_PALETTES[biome]);
    }
    for (let i = 0; i < this.groveData.length; i++) {
      this.assignColor(this.groveCanopyMesh, i, GROVE_PALETTES[biome]);
    }
    this.markColorsDirty();
  }

  public update(
    dt: number,
    _time: number,
    forwardSpeed: number,
    curveAmount: number,
    currentBiome: BiomeId,
    force = false,
  ): void {
    const dz = forwardSpeed * dt;
    // When stationary in menu idle, GPU shaders still animate grass/flower/canopy wind smoothly!
    if (!force && dz === 0) return;
    let grassColorDirty = false;
    let flowerColorDirty = false;
    let leafColorDirty = false;
    let groveColorDirty = false;

    // 1. Fast direct Float32Array translation updates (rotation + scale pre-baked once at startup!)
    const grassArr = this.grassMesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.grassData.length; i++) {
      const r = this.grassData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
        this.assignColor(this.grassMesh, i, GRASS_PALETTES[currentBiome]);
        grassColorDirty = true;
      }
      const d = r.z < 0 ? -r.z : 0;
      const off = i * 16;
      grassArr[off + 12] = r.baseX + curveAmount * d * d;
      grassArr[off + 14] = r.z;
    }
    this.grassMesh.instanceMatrix.needsUpdate = true;
    if (grassColorDirty && this.grassMesh.instanceColor) {
      this.grassMesh.instanceColor.needsUpdate = true;
    }

    // 2. Update 3D roadside wildflowers (shared X/Z keeps stems & petals locked together!)
    const stemArr = this.flowerStemMesh.instanceMatrix.array as Float32Array;
    const bloomArr = this.flowerBloomMesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.flowerData.length; i++) {
      const r = this.flowerData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
        this.assignColor(this.flowerBloomMesh, i, FLOWER_PALETTES[currentBiome]);
        flowerColorDirty = true;
      }
      const d = r.z < 0 ? -r.z : 0;
      const x = r.baseX + curveAmount * d * d;
      const off = i * 16;
      stemArr[off + 12] = x;
      stemArr[off + 14] = r.z;
      bloomArr[off + 12] = x;
      bloomArr[off + 14] = r.z;
    }
    this.flowerStemMesh.instanceMatrix.needsUpdate = true;
    this.flowerBloomMesh.instanceMatrix.needsUpdate = true;
    if (flowerColorDirty && this.flowerBloomMesh.instanceColor) {
      this.flowerBloomMesh.instanceColor.needsUpdate = true;
    }

    // 3. Update roadside pebbles
    const pebbleArr = this.pebbleMesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.pebbleData.length; i++) {
      const r = this.pebbleData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
      }
      const d = r.z < 0 ? -r.z : 0;
      const off = i * 16;
      pebbleArr[off + 12] = r.baseX + curveAmount * d * d;
      pebbleArr[off + 14] = r.z;
    }
    this.pebbleMesh.instanceMatrix.needsUpdate = true;

    // 4. Update wind-scattered leaves & petals
    const leafArr = this.leafMesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.leafData.length; i++) {
      const r = this.leafData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
        this.assignColor(this.leafMesh, i, LEAF_PALETTES[currentBiome]);
        leafColorDirty = true;
      }
      const d = r.z < 0 ? -r.z : 0;
      const off = i * 16;
      leafArr[off + 12] = r.baseX + curveAmount * d * d;
      leafArr[off + 14] = r.z;
    }
    this.leafMesh.instanceMatrix.needsUpdate = true;
    if (leafColorDirty && this.leafMesh.instanceColor) {
      this.leafMesh.instanceColor.needsUpdate = true;
    }

    // 5. Update distant horizon botanical grove trees
    const trunkArr = this.groveTrunkMesh.instanceMatrix.array as Float32Array;
    const canopyArr = this.groveCanopyMesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < this.groveData.length; i++) {
      const r = this.groveData[i];
      r.z += dz;
      if (r.z > FRONT_Z + 4) {
        r.z -= SPAN_Z;
        this.assignColor(this.groveCanopyMesh, i, GROVE_PALETTES[currentBiome]);
        groveColorDirty = true;
      }
      const d = r.z < 0 ? -r.z : 0;
      const x = r.baseX + curveAmount * d * d;
      const off = i * 16;
      trunkArr[off + 12] = x;
      trunkArr[off + 14] = r.z;
      canopyArr[off + 12] = x;
      canopyArr[off + 14] = r.z;
    }
    this.groveTrunkMesh.instanceMatrix.needsUpdate = true;
    this.groveCanopyMesh.instanceMatrix.needsUpdate = true;
    if (groveColorDirty && this.groveCanopyMesh.instanceColor) {
      this.groveCanopyMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.grassMesh.dispose();
    this.flowerStemMesh.dispose();
    this.flowerBloomMesh.dispose();
    this.pebbleMesh.dispose();
    this.leafMesh.dispose();
    this.groveTrunkMesh.dispose();
    this.groveCanopyMesh.dispose();
  }
}
