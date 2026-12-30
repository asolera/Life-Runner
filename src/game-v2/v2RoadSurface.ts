import * as THREE from 'three';

/**
 * V2 Physically-Based Dual-Surface Weather Road System
 * Implements `threejs-procedural-materials` & `threejs-rain-snow-and-wet-surfaces`:
 * - Two distinct material identities on one road mesh (zero extra draw calls):
 *   1. City / Neighborhood Asphalt: granular crushed stone aggregate, weathered bitumen,
 *      subtle tire-wear tracks, tar cracks, chipped thermoplastic lane markings, gutter AO,
 *      and discrete drainage puddle basins. Completely matte when dry (metalness = 0)!
 *   2. Forest Unpaved Dirt & Mud Trail: warm compacted earth, longitudinal wheel ruts,
 *      embedded gravel pebbles, mossy/grassy trail edges, zero painted road lines, and
 *      rut-pooled mud puddles that turn dry soil into dark slick mud during rain.
 * - Single shared puddle eligibility & wetness contract shared with `PlanarRoadReflection`
 *   so roughness, porosity darkening, normal leveling, circular raindrop ripples, and
 *   mirror reflections stay 100% synchronized and are strictly OFF when the road is dry.
 */

export interface V2RoadUniforms {
  uRoadScrollY: { value: number };
  uForestWeight: { value: number };
  uWetness: { value: number };
  uRainIntensity: { value: number };
  uTime: { value: number };
  uEnvReflectScale: { value: number };
}

export interface V2RoadSurfaceSystem {
  material: THREE.MeshStandardMaterial;
  uniforms: V2RoadUniforms;
  asphaltDataTex: THREE.DataTexture;
  dirtDataTex: THREE.DataTexture;
  dispose: () => void;
}

// ============================================================================
// TILEABLE PERIODIC FBM & CELLULAR PEBBLE NOISE
// ============================================================================

function hash2P(ix: number, iy: number, px: number, py: number, seed: number): number {
  const x = ((ix % px) + px) % px;
  const y = ((iy % py) + py) % py;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function vNoiseP(u: number, v: number, fx: number, fy: number, seed: number): number {
  const x = u * fx;
  const y = v * fy;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const sx = fade(x - ix);
  const sy = fade(y - iy);

  const a = hash2P(ix, iy, fx, fy, seed);
  const b = hash2P(ix + 1, iy, fx, fy, seed);
  const c = hash2P(ix, iy + 1, fx, fy, seed);
  const d = hash2P(ix + 1, iy + 1, fx, fy, seed);

  return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
}

function fbmP(u: number, v: number, bx: number, by: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = bx;
  let fy = by;
  for (let o = 0; o < octaves; o++) {
    sum += vNoiseP(u, v, fx, fy, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function buildNormalTexFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  maxAniso: number,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// IDENTITY A: AUTHENTIC URBAN ASPHALT TEXTURE SUITE (512x512)
// ============================================================================

function generateAsphaltTextures(maxAniso: number): {
  albedo: THREE.CanvasTexture;
  normal: THREE.DataTexture;
  data: THREE.DataTexture;
} {
  const size = 512;
  const height = new Float32Array(size * size);
  const packed = new Uint8Array(size * size * 4);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;

      // Multi-scale asphalt aggregate: coarse weathering, medium tarmac blotches, fine mineral grit
      const macro = fbmP(u, v, 3, 4, 3, 101);
      const mid = fbmP(u, v, 10, 12, 3, 211);
      const stoneChips = fbmP(u, v, 38, 38, 2, 307);
      const fineGrit = hash2P(x, y, size, size, 409);

      // Subtle bitumen hairline crack network (tar-sealed dark seams)
      const crackRaw = Math.abs(fbmP(u, v, 6, 8, 3, 503) - 0.5) * 2;
      const crack = crackRaw < 0.036 ? (0.036 - crackRaw) / 0.036 : 0;

      // Subtle tire tracks centered in each of the 3 running lanes (u = 0.19, 0.50, 0.81)
      const tireLeft =
        Math.exp(-Math.pow((u - 0.14) / 0.042, 2)) + Math.exp(-Math.pow((u - 0.24) / 0.042, 2));
      const tireCenter =
        Math.exp(-Math.pow((u - 0.45) / 0.042, 2)) + Math.exp(-Math.pow((u - 0.55) / 0.042, 2));
      const tireRight =
        Math.exp(-Math.pow((u - 0.76) / 0.042, 2)) + Math.exp(-Math.pow((u - 0.86) / 0.042, 2));
      const tireTrack = Math.min(1.0, (tireLeft + tireCenter + tireRight) * 0.78);

      // Gutter / curb edge dirt accumulation & occlusion near u = 0 and u = 1
      const edgeDist = Math.min(u, 1 - u);
      const gutterFactor = 1.0 - THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.09);

      // Mineral granite speckle (tiny pale quartz & dark basalt stones embedded in bitumen)
      const sparkleChip = fineGrit > 0.86 ? (fineGrit - 0.86) / 0.14 : 0;
      const darkChip = fineGrit < 0.14 ? (0.14 - fineGrit) / 0.14 : 0;

      // Paint mask: dashed 3-lane dividers + subtle weathered shoulder stripes
      const laneDividerX =
        Math.abs(u - 1 / 3) < 0.0115 || Math.abs(u - 2 / 3) < 0.0115;
      const dashPhase = (v * 2.0) % 1.0;
      const isDash = laneDividerX && dashPhase > 0.14 && dashPhase < 0.64;
      const isShoulderLine = (u > 0.022 && u < 0.036) || (u > 0.964 && u < 0.978);

      // Paint wears realistically where aggregate peeks through
      let paintMask = 0;
      if (isDash) {
        paintMask = THREE.MathUtils.clamp(0.88 - (1 - stoneChips) * 0.34 - crack * 0.55, 0.25, 0.95);
      } else if (isShoulderLine) {
        paintMask = THREE.MathUtils.clamp(0.58 - (1 - stoneChips) * 0.38 - gutterFactor * 0.25, 0.12, 0.68);
      }

      // Heightfield: granular stone chips + subtle rutting + recessed cracks + slight paint relief
      height[i] =
        macro * 0.22 +
        mid * 0.24 +
        stoneChips * 0.34 +
        fineGrit * 0.2 -
        tireTrack * 0.1 -
        crack * 0.55 +
        paintMask * 0.06;

      // Realistic charcoal-slate urban asphalt albedo (with subtle warm-cool mineral variance)
      let r = 74 + (macro - 0.5) * 18 + (mid - 0.5) * 14 + (stoneChips - 0.5) * 20;
      let g = 77 + (macro - 0.5) * 18 + (mid - 0.5) * 14 + (stoneChips - 0.5) * 20;
      let b = 84 + (macro - 0.5) * 19 + (mid - 0.5) * 15 + (stoneChips - 0.5) * 21;

      // Aggregate granite mineral chips
      r += sparkleChip * 28 - darkChip * 20;
      g += sparkleChip * 28 - darkChip * 20;
      b += sparkleChip * 26 - darkChip * 18;

      // Tire wear slightly darkens bitumen & tar cracks are deep charcoal
      r -= tireTrack * 10 + crack * 38;
      g -= tireTrack * 10 + crack * 38;
      b -= tireTrack * 9 + crack * 38;

      // Slight dusty sandy sediment in curb gutters
      r = THREE.MathUtils.lerp(r, r * 0.78 + 20, gutterFactor * 0.65);
      g = THREE.MathUtils.lerp(g, g * 0.77 + 18, gutterFactor * 0.65);
      b = THREE.MathUtils.lerp(b, b * 0.74 + 13, gutterFactor * 0.65);

      // Blend weathered thermoplastic lane markings (warm off-white paint)
      if (paintMask > 0.01) {
        const paintR = isShoulderLine ? 228 : 238;
        const paintG = isShoulderLine ? 216 : 234;
        const paintB = isShoulderLine ? 186 : 222;
        r = THREE.MathUtils.lerp(r, paintR, paintMask);
        g = THREE.MathUtils.lerp(g, paintG, paintMask);
        b = THREE.MathUtils.lerp(b, paintB, paintMask);
      }

      const pIdx = i * 4;
      img.data[pIdx] = Math.round(THREE.MathUtils.clamp(r, 24, 248));
      img.data[pIdx + 1] = Math.round(THREE.MathUtils.clamp(g, 24, 248));
      img.data[pIdx + 2] = Math.round(THREE.MathUtils.clamp(b, 26, 248));
      img.data[pIdx + 3] = 255;

      // Packed Data Map:
      // R: Dry roughness (0.85..0.97 -> genuinely matte granular stone when dry!)
      const dryRough = THREE.MathUtils.clamp(
        0.91 - tireTrack * 0.055 + (1 - stoneChips) * 0.045 + fineGrit * 0.03 - paintMask * 0.06,
        0.81,
        0.97,
      );
      // G: Micro-crevice & gutter AO
      const ao = THREE.MathUtils.clamp(
        (1.0 - gutterFactor * 0.34) * (0.84 + stoneChips * 0.16) * (1.0 - crack * 0.42),
        0.35,
        1.0,
      );
      // B: Puddle Eligibility Basins — discrete pools along low spots, tire tracks & gutters (NOT uniform!)
      const basinNoise = fbmP(u, v, 3, 5, 3, 619);
      const puddleElig = THREE.MathUtils.clamp(
        THREE.MathUtils.smoothstep(0.60 - basinNoise + tireTrack * 0.11 + gutterFactor * 0.16, 0.02, 0.42),
        0,
        1,
      );
      // A: Porosity (high on porous tarmac so it darkens strongly when wet, lower on thermoplastic paint)
      const porosity = THREE.MathUtils.clamp(0.88 - paintMask * 0.56, 0.25, 0.92);

      packed[pIdx] = Math.round(dryRough * 255);
      packed[pIdx + 1] = Math.round(ao * 255);
      packed[pIdx + 2] = Math.round(puddleElig * 255);
      packed[pIdx + 3] = Math.round(porosity * 255);
    }
  }

  ctx.putImageData(img, 0, 0);

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAniso;

  const normal = buildNormalTexFromHeight(height, size, 1.85, maxAniso);

  const data = new THREE.DataTexture(packed, size, size, THREE.RGBAFormat);
  data.wrapS = THREE.RepeatWrapping;
  data.wrapT = THREE.RepeatWrapping;
  data.anisotropy = maxAniso;
  data.generateMipmaps = true;
  data.minFilter = THREE.LinearMipmapLinearFilter;
  data.magFilter = THREE.LinearFilter;
  data.needsUpdate = true;

  return { albedo, normal, data };
}

// ============================================================================
// IDENTITY B: AUTHENTIC FOREST DIRT & MUD TRAIL TEXTURE SUITE (512x512)
// ============================================================================

function generateForestDirtTextures(maxAniso: number): {
  albedo: THREE.CanvasTexture;
  normal: THREE.DataTexture;
  data: THREE.DataTexture;
} {
  const size = 512;
  const height = new Float32Array(size * size);
  const packed = new Uint8Array(size * size * 4);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;

      // Multi-scale earth, soil clumps, fine sand & scattered pebbles
      const macro = fbmP(u, v, 3, 4, 3, 701);
      const clods = fbmP(u, v, 12, 14, 3, 809);
      const gravel = fbmP(u, v, 32, 32, 2, 907);
      const grain = hash2P(x, y, size, size, 1013);

      // Subtle organic wobble along wheel ruts so the forest trail feels naturally carved!
      const rutWobble = (fbmP(u, v, 2, 3, 2, 1103) - 0.5) * 0.032;
      const uw = u + rutWobble;

      // Twin depressed wheel ruts + gentle middle compacted footpath
      const rutA = Math.exp(-Math.pow((uw - 0.22) / 0.075, 2));
      const rutB = Math.exp(-Math.pow((uw - 0.78) / 0.075, 2));
      const rutCenter = Math.exp(-Math.pow((uw - 0.5) / 0.095, 2)) * 0.65;
      const ruts = Math.min(1.0, rutA + rutB + rutCenter);

      // Raised grassy/mossy shoulder encroachment along trail edges (u < 0.14 & u > 0.86)
      const edgeDist = Math.min(u, 1 - u);
      const grassShoulder = THREE.MathUtils.clamp(
        1.0 - THREE.MathUtils.smoothstep(edgeDist + (clods - 0.5) * 0.08, 0.015, 0.135),
        0,
        1,
      );
      // Slight patchy grass tufts on the raised berms between ruts (u ~ 0.35 & 0.65)
      const berm =
        Math.exp(-Math.pow((uw - 0.36) / 0.045, 2)) + Math.exp(-Math.pow((uw - 0.64) / 0.045, 2));
      const bermGrass = THREE.MathUtils.smoothstep(clods * berm, 0.38, 0.68) * 0.55;
      const grassMask = Math.min(1.0, grassShoulder + bermGrass);

      // Embedded river-gravel pebbles (more visible on berms & shoulders)
      const pebblePeak = THREE.MathUtils.smoothstep(gravel, 0.67, 0.84) * (1.0 - grassMask * 0.65);

      // Heightfield: depressed ruts, raised berms & shoulders, lumpy soil clods & protruding pebbles
      height[i] =
        0.5 +
        macro * 0.22 +
        clods * 0.28 +
        grain * 0.12 -
        ruts * 0.34 +
        berm * 0.14 +
        grassShoulder * 0.18 +
        pebblePeak * 0.32;

      // Rich natural dry earth / sandy clay loam palette
      let r = 148 + (macro - 0.5) * 30 + (clods - 0.5) * 24 + (grain - 0.5) * 16;
      let g = 114 + (macro - 0.5) * 24 + (clods - 0.5) * 20 + (grain - 0.5) * 14;
      let b = 78 + (macro - 0.5) * 18 + (clods - 0.5) * 16 + (grain - 0.5) * 10;

      // Slightly darker compacted clay inside wheel ruts
      r = THREE.MathUtils.lerp(r, r * 0.78, ruts * 0.55);
      g = THREE.MathUtils.lerp(g, g * 0.76, ruts * 0.55);
      b = THREE.MathUtils.lerp(b, b * 0.73, ruts * 0.55);

      // Pale gray-tan embedded gravel stones
      if (pebblePeak > 0.01) {
        const stoneTone = 152 + (grain - 0.5) * 28;
        r = THREE.MathUtils.lerp(r, stoneTone, pebblePeak * 0.72);
        g = THREE.MathUtils.lerp(g, stoneTone - 4, pebblePeak * 0.72);
        b = THREE.MathUtils.lerp(b, stoneTone - 12, pebblePeak * 0.72);
      }

      // Mossy forest grass edges & sparse berm tufts
      if (grassMask > 0.01) {
        const grassR = 78 + clods * 26;
        const grassG = 118 + clods * 34;
        const grassB = 54 + clods * 16;
        r = THREE.MathUtils.lerp(r, grassR, grassMask * 0.85);
        g = THREE.MathUtils.lerp(g, grassG, grassMask * 0.85);
        b = THREE.MathUtils.lerp(b, grassB, grassMask * 0.85);
      }

      const pIdx = i * 4;
      img.data[pIdx] = Math.round(THREE.MathUtils.clamp(r, 24, 235));
      img.data[pIdx + 1] = Math.round(THREE.MathUtils.clamp(g, 24, 235));
      img.data[pIdx + 2] = Math.round(THREE.MathUtils.clamp(b, 20, 225));
      img.data[pIdx + 3] = 255;

      // Packed Data Map:
      // R: Dry soil roughness (0.91..0.98 -> ultra-matte powdery dry earth!)
      const dryRough = THREE.MathUtils.clamp(
        0.95 - pebblePeak * 0.08 - ruts * 0.025 + grain * 0.03,
        0.86,
        0.98,
      );
      // G: Earth crevice & rut-wall AO
      const ao = THREE.MathUtils.clamp(
        (0.76 + clods * 0.24) * (1.0 - ruts * 0.16) * (1.0 - grassShoulder * 0.18),
        0.42,
        1.0,
      );
      // B: Mud-Puddle Eligibility — rainwater pools naturally in depressed wheel ruts & low soil hollows!
      const basinNoise = fbmP(u, v, 3, 5, 3, 1217);
      const puddleElig = THREE.MathUtils.clamp(
        THREE.MathUtils.smoothstep(
          0.42 - basinNoise * 0.65 + ruts * 0.44 - grassMask * 0.48,
          0.02,
          0.42,
        ),
        0,
        1,
      );
      // A: Soil mud porosity (high -> wet dirt turns into rich dark glossy mud!)
      const porosity = THREE.MathUtils.clamp(0.95 - pebblePeak * 0.35 - grassMask * 0.25, 0.45, 0.96);

      packed[pIdx] = Math.round(dryRough * 255);
      packed[pIdx + 1] = Math.round(ao * 255);
      packed[pIdx + 2] = Math.round(puddleElig * 255);
      packed[pIdx + 3] = Math.round(porosity * 255);
    }
  }

  ctx.putImageData(img, 0, 0);

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAniso;

  const normal = buildNormalTexFromHeight(height, size, 2.35, maxAniso);

  const data = new THREE.DataTexture(packed, size, size, THREE.RGBAFormat);
  data.wrapS = THREE.RepeatWrapping;
  data.wrapT = THREE.RepeatWrapping;
  data.anisotropy = maxAniso;
  data.generateMipmaps = true;
  data.minFilter = THREE.LinearMipmapLinearFilter;
  data.magFilter = THREE.LinearFilter;
  data.needsUpdate = true;

  return { albedo, normal, data };
}

// ============================================================================
// DUAL-SURFACE PHYSICALLY-BASED WEATHER ROAD MATERIAL (onBeforeCompile)
// ============================================================================

export function createV2RoadSurfaceSystem(maxAniso: number): V2RoadSurfaceSystem {
  const aniso = Math.min(8, Math.max(1, maxAniso));
  const asphalt = generateAsphaltTextures(aniso);
  const dirt = generateForestDirtTextures(aniso);

  const uniforms: V2RoadUniforms = {
    uRoadScrollY: { value: 0 },
    uForestWeight: { value: 0 },
    uWetness: { value: 0 },
    uRainIntensity: { value: 0 },
    uTime: { value: 0 },
    uEnvReflectScale: { value: 0.48 },
  };

  // Dielectric base material (metalness = 0.0 ALWAYS — asphalt and dirt are non-metals!)
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.tAsphaltAlbedo = { value: asphalt.albedo };
    shader.uniforms.tAsphaltNormal = { value: asphalt.normal };
    shader.uniforms.tAsphaltData = { value: asphalt.data };
    shader.uniforms.tDirtAlbedo = { value: dirt.albedo };
    shader.uniforms.tDirtNormal = { value: dirt.normal };
    shader.uniforms.tDirtData = { value: dirt.data };
    shader.uniforms.uRoadScrollY = uniforms.uRoadScrollY;
    shader.uniforms.uForestWeight = uniforms.uForestWeight;
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.uniforms.uRainIntensity = uniforms.uRainIntensity;
    shader.uniforms.uTime = uniforms.uTime;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vRoadUv;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vRoadUv = uv;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D tAsphaltAlbedo;
        uniform sampler2D tAsphaltNormal;
        uniform sampler2D tAsphaltData;
        uniform sampler2D tDirtAlbedo;
        uniform sampler2D tDirtNormal;
        uniform sampler2D tDirtData;
        uniform float uRoadScrollY;
        uniform float uForestWeight;
        uniform float uWetness;
        uniform float uRainIntensity;
        uniform float uTime;
        varying vec2 vRoadUv;

        // Fast 2x2 nearest-cell expanding circular raindrop ripples (56% fewer GPU ops than 3x3!)
        vec2 evalRoadRainRipples(vec2 uv, float t) {
          vec2 cellScale = vec2(7.0, 9.0);
          vec2 p = uv * cellScale;
          vec2 id = floor(p - 0.5);
          vec2 f = p - id;
          vec2 grad = vec2(0.0);

          for (int dy = 0; dy <= 1; dy++) {
            for (int dx = 0; dx <= 1; dx++) {
              vec2 nb = id + vec2(float(dx), float(dy));
              float h1 = fract(sin(dot(nb, vec2(127.1, 311.7))) * 43758.5453);
              float h2 = fract(sin(dot(nb, vec2(269.5, 183.3))) * 43758.5453);
              float phase = fract(t * (0.95 + h1 * 0.55) + h2);
              vec2 center = vec2(float(dx), float(dy)) + vec2(0.25 + 0.5 * h1, 0.25 + 0.5 * h2);
              vec2 diff = f - center;
              float dist = length(diff);
              float radius = phase * 0.48;
              float ring = exp(-pow((dist - radius) * 14.0, 2.0)) * (1.0 - phase);
              float wave = sin((dist - radius) * 34.0) * ring;
              grad += (diff / max(0.001, dist)) * wave;
            }
          }
          return grad;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec2 roadTileUv = vec2(vRoadUv.x, vRoadUv.y * 14.0 + uRoadScrollY);
        vec3 asphCol = texture2D(tAsphaltAlbedo, roadTileUv).rgb;
        vec4 asphDat = texture2D(tAsphaltData, roadTileUv);
        vec3 dirtCol = texture2D(tDirtAlbedo, roadTileUv).rgb;
        vec4 dirtDat = texture2D(tDirtData, roadTileUv);

        // Organic noise-modulated transition between urban asphalt and forest dirt trail
        float organicBlend = clamp(uForestWeight * 1.25 - 0.125 + (dirtDat.g - 0.5) * 0.22, 0.0, 1.0);
        float fw = smoothstep(0.0, 1.0, mix(uForestWeight, organicBlend, step(0.01, uForestWeight) * step(uForestWeight, 0.99)));

        vec3 baseCol = mix(asphCol, dirtCol, fw);
        float dryRough = mix(asphDat.r, dirtDat.r, fw);
        float roadAo = mix(asphDat.g, dirtDat.g, fw);
        float puddleElig = mix(asphDat.b, dirtDat.b, fw);
        float porosity = mix(asphDat.a, dirtDat.a, fw);

        // Stage 1: Early wetness porosity absorption darkening (strictly 0 when dry!)
        float wetFilm = smoothstep(0.02, 0.65, uWetness);
        float absorb = mix(1.0, 1.0 - porosity * mix(0.50, 0.58, fw), wetFilm);
        baseCol *= absorb;

        // Forest wet mud develops deeper rich wet clay/mud tone along saturated ruts & puddle rims
        float mudMask = fw * wetFilm * smoothstep(0.22, 0.78, puddleElig + 0.18 * wetFilm);
        vec3 richMudColor = vec3(0.055, 0.036, 0.021);
        baseCol = mix(baseCol, richMudColor, mudMask * 0.62);

        // Stage 2: Discrete puddle basin filling (GUARANTEED 0.0 when dry!)
        float puddleThresh = 1.0 - uWetness * 0.50;
        float roadPuddleFill = smoothstep(puddleThresh, puddleThresh + 0.20, puddleElig) * smoothstep(0.06, 0.28, uWetness);

        // Standing water in forest mud puddles has a slightly murky silt tint
        vec3 murkyMudWater = vec3(0.045, 0.035, 0.024);
        baseCol = mix(baseCol, murkyMudWater, roadPuddleFill * fw * 0.55);

        // Apply baked micro-crevice & gutter AO cleanly
        diffuseColor.rgb *= baseCol * mix(0.68, 1.0, roadAo);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness;
        // Blend GGX alpha = r^2 per threejs-procedural-materials for physically accurate wet transitions
        float dampRough = mix(0.64, 0.50, fw);
        float puddleRough = mix(0.16, 0.20, fw);
        float alphaDry = dryRough * dryRough;
        float alphaWet = mix(alphaDry, dampRough * dampRough, wetFilm * 0.85);
        float alphaMud = mix(alphaWet, 0.34 * 0.34, mudMask * 0.65);
        float alphaFinal = mix(alphaMud, puddleRough * puddleRough, roadPuddleFill);
        roughnessFactor = sqrt(clamp(alphaFinal, 0.0025, 1.0));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 asphN = texture2D(tAsphaltNormal, roadTileUv).xyz * 2.0 - 1.0;
        vec3 dirtN = texture2D(tDirtNormal, roadTileUv).xyz * 2.0 - 1.0;
        vec3 roadN = normalize(mix(asphN, dirtN, fw));

        // Micro-relief flattens smoothly under standing rainwater puddles
        float reliefScale = mix(1.0, 0.72, wetFilm * 0.6);
        roadN.xy *= reliefScale * (1.0 - roadPuddleFill * 0.94);

        // Stage 3: Animated circular raindrop ripple normals strictly inside active puddles when raining!
        float rippleGate = roadPuddleFill * smoothstep(0.08, 0.42, uRainIntensity);
        if (rippleGate > 0.01) {
          vec2 ripGrad = evalRoadRainRipples(roadTileUv, uTime);
          roadN.xy += ripGrad * (0.16 * rippleGate);
        }
        roadN = normalize(roadN);

        // Self-contained cotangent frame TBN perturbation (compatible with curved bendable road mesh)
        vec3 dp1 = dFdx(-vViewPosition);
        vec3 dp2 = dFdy(-vViewPosition);
        vec2 duv1 = dFdx(vRoadUv);
        vec2 duv2 = dFdy(vRoadUv);
        vec3 dp2perp = cross(dp2, normal);
        vec3 dp1perp = cross(normal, dp1);
        vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
        vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
        float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-6);
        mat3 roadTbn = mat3(T * invmax, B * invmax, normal);
        normal = normalize(roadTbn * roadN);`,
      );
  };

  material.customProgramCacheKey = () => 'v2-dual-weather-road-pbr-v1';

  return {
    material,
    uniforms,
    asphaltDataTex: asphalt.data,
    dirtDataTex: dirt.data,
    dispose: () => {
      asphalt.albedo.dispose();
      asphalt.normal.dispose();
      asphalt.data.dispose();
      dirt.albedo.dispose();
      dirt.normal.dispose();
      dirt.data.dispose();
      material.dispose();
    },
  };
}
