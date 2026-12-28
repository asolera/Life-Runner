import * as THREE from 'three';

/**
 * V2 Procedural Noise & PBR Texture Suite:
 * - Tileable periodic 2D FBM (Fractal Brownian Motion) procedural noise
 * - Tangent-space Normal Maps (Sobel gradient from procedural heightfields)
 * - Dedicated Bump Maps (heightfields for fine relief on vehicles, obstacles, foliage, fur & items)
 * - Multi-scale Roughness Variation Maps (glossy vs matte weathering, tire wear, dew, scratches, fur sheen)
 * - Ambient Occlusion (AO) Maps (micro-crevices & curb-edge shading)
 * - Subtle neutral-white Albedo Detail Maps so every colored object breaks up flat plastic shading
 * - Soft radial glow sprite for V2 atmospheric particles
 */

export interface PbrTextureMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap: THREE.DataTexture;
}

export interface ObjectDetailTexturePack {
  albedoDetail: THREE.DataTexture;
  bumpMap: THREE.DataTexture;
  normalMap?: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  aoMap?: THREE.DataTexture;
}

export interface V2ProceduralTextureSet {
  road: PbrTextureMaps;
  roadPuddleMask: THREE.DataTexture;
  sideGround: PbrTextureMaps;
  stone: ObjectDetailTexturePack;
  bark: ObjectDetailTexturePack;
  brick: ObjectDetailTexturePack;
  carPaint: ObjectDetailTexturePack;
  tireTread: ObjectDetailTexturePack;
  brushedMetal: ObjectDetailTexturePack;
  carGlass: ObjectDetailTexturePack;
  hazardMetal: ObjectDetailTexturePack;
  foliage: ObjectDetailTexturePack;
  carrot: ObjectDetailTexturePack;
  organicDimple: ObjectDetailTexturePack;
  fur: ObjectDetailTexturePack;
  fabric: ObjectDetailTexturePack;
  contactShadowTexture: THREE.CanvasTexture;
  particleGlowTexture: THREE.CanvasTexture;
  dispose: () => void;
}

// Deterministic periodic 2D hash -> [0, 1]
function hash2Periodic(ix: number, iy: number, periodX: number, periodY: number, seed: number): number {
  const x = ((ix % periodX) + periodX) % periodX;
  const y = ((iy % periodY) + periodY) % periodY;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

// Smooth quintic interpolation for C2-continuous value noise
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

// Seamless tileable 2D value noise over u, v in [0, 1)
function valueNoise2DPeriodic(u: number, v: number, freqX: number, freqY: number, seed: number): number {
  const x = u * freqX;
  const y = v * freqY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);

  const a = hash2Periodic(ix, iy, freqX, freqY, seed);
  const b = hash2Periodic(ix + 1, iy, freqX, freqY, seed);
  const c = hash2Periodic(ix, iy + 1, freqX, freqY, seed);
  const d = hash2Periodic(ix + 1, iy + 1, freqX, freqY, seed);

  const ab = a + (b - a) * fx;
  const cd = c + (d - c) * fx;
  return ab + (cd - ab) * fy;
}

// Multi-octave seamless FBM procedural noise returning [0, 1]
function fbmPeriodic(
  u: number,
  v: number,
  baseFreqX: number,
  baseFreqY: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let fx = baseFreqX;
  let fy = baseFreqY;

  for (let o = 0; o < octaves; o++) {
    sum += valueNoise2DPeriodic(u, v, fx, fy, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    fx *= 2;
    fy *= 2;
  }
  return sum / norm;
}

function buildNormalMapFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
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
      // 3x3 Sobel kernel for crisp, artifact-free tangent-space normals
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

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildGrayscaleDataTexture(
  values: Float32Array,
  size: number,
  repeatX: number,
  repeatY: number,
  maxAniso: number,
  isSrgb = false,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  if (isSrgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createRoadPbrSuite(maxAniso: number): { pbr: PbrTextureMaps; puddleMask: THREE.DataTexture } {
  const size = 256;
  const repeatX = 1;
  const repeatY = 14;

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);
  const puddles = new Float32Array(size * size);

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

      // Multi-scale asphalt aggregate + macro weathering + puddle depressions
      const macro = fbmPeriodic(u, v, 4, 4, 3, 11);
      const grain = fbmPeriodic(u, v, 24, 24, 3, 47);
      const crackNoise = Math.abs(fbmPeriodic(u, v, 8, 8, 3, 93) - 0.5) * 2;
      const crack = crackNoise < 0.065 ? (0.065 - crackNoise) / 0.065 : 0;

      // Curb-edge ambient occlusion darkening along left & right gutters
      const edgeDist = Math.min(u, 1 - u);
      const gutterAo = Math.min(1, edgeDist / 0.11);

      // Subtle tire wear polish in the 3 lanes (lanes centered around u = 0.19, 0.5, 0.81)
      const laneWear =
        Math.exp(-Math.pow((u - 0.19) / 0.09, 2)) +
        Math.exp(-Math.pow((u - 0.5) / 0.09, 2)) +
        Math.exp(-Math.pow((u - 0.81) / 0.09, 2));

      // Heightfield drives normal map & micro-AO
      const h = macro * 0.45 + grain * 0.55 - crack * 0.45;
      height[i] = h;

      // Puddle mask (smooth basins where rainwater pools & reflects sharply)
      const puddleVal = THREE.MathUtils.smoothstep(0.46 - macro + laneWear * 0.07, 0.0, 0.24);
      puddles[i] = puddleVal;

      // Roughness: smoother in tire wear & puddles, rougher on coarse aggregate & edges
      rough[i] = THREE.MathUtils.clamp(0.84 - laneWear * 0.12 - puddleVal * 0.28 + grain * 0.14, 0.28, 0.96);

      // AO: darkens cracks, aggregate crevices, and road edges near the raised curbs
      ao[i] = THREE.MathUtils.clamp((0.68 + gutterAo * 0.32) * (0.86 + grain * 0.14) * (1 - crack * 0.35), 0.35, 1.0);

      // Albedo grayscale base (tinted cleanly per biome via roadMaterial.color)
      const base = Math.round(
        THREE.MathUtils.clamp((192 + (macro - 0.5) * 28 + (grain - 0.5) * 32 - crack * 46) * (0.88 + gutterAo * 0.12), 95, 240),
      );
      const pIdx = i * 4;
      img.data[pIdx] = base;
      img.data[pIdx + 1] = base;
      img.data[pIdx + 2] = base;
      img.data[pIdx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle dashed 3-lane dividers & crisp shoulder stripes
  ctx.fillStyle = 'rgba(255, 250, 238, 0.62)';
  [size / 3, (size * 2) / 3].forEach((lx) => {
    ctx.fillRect(lx - 2.5, 16, 5, 68);
    ctx.fillRect(lx - 2.5, 144, 5, 68);
  });
  ctx.fillStyle = 'rgba(255, 248, 232, 0.32)';
  ctx.fillRect(4, 0, 4, size);
  ctx.fillRect(size - 8, 0, 4, size);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAniso;
  map.colorSpace = THREE.SRGBColorSpace;

  const normalMap = buildNormalMapFromHeight(height, size, 2.2, repeatX, repeatY, maxAniso);
  const roughnessMap = buildGrayscaleDataTexture(rough, size, repeatX, repeatY, maxAniso);
  const aoMap = buildGrayscaleDataTexture(ao, size, repeatX, repeatY, maxAniso);
  const puddleMask = buildGrayscaleDataTexture(puddles, size, repeatX, repeatY, maxAniso);

  return { pbr: { map, normalMap, roughnessMap, aoMap }, puddleMask };
}

function createSideGroundPbrSuite(maxAniso: number): PbrTextureMaps {
  const size = 256;
  const repeatX = 24;
  const repeatY = 20;

  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  // 1. Organic mossy thatch & soil underlayer (neutral-tinted so biome grass tint applies richly)
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;

      const patch = fbmPeriodic(u, v, 5, 5, 3, 211);
      const turf = fbmPeriodic(u, v, 18, 18, 3, 307);
      const soilMask = THREE.MathUtils.smoothstep(0.36 - patch, 0.0, 0.16);

      height[i] = patch * 0.35 + turf * 0.25 - soilMask * 0.2;
      rough[i] = THREE.MathUtils.clamp(0.84 + turf * 0.14 + soilMask * 0.08, 0.72, 0.98);
      ao[i] = THREE.MathUtils.clamp(0.56 + patch * 0.24 - soilMask * 0.12, 0.4, 0.88);

      const baseShade = THREE.MathUtils.clamp(165 + (patch - 0.5) * 44 + (turf - 0.5) * 26, 110, 210);
      const pIdx = i * 4;
      // Subtle warm earth in recessed thatch, cool lush tint in dense turf patches
      img.data[pIdx] = Math.round(baseShade * (0.94 + soilMask * 0.1));
      img.data[pIdx + 1] = Math.round(baseShade * (1.03 - soilMask * 0.08));
      img.data[pIdx + 2] = Math.round(baseShade * (0.86 - soilMask * 0.04));
      img.data[pIdx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // 2. Paint 1,250 seamlessly tiled individual curved grass blades + clover flecks for crisp botanical texture!
  let seed = 4291;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  // Helper to stamp a curved grass blade with seamless toroidal wrap & heightfield elevation
  const drawWrappedBlade = (
    bx: number,
    by: number,
    len: number,
    angle: number,
    curve: number,
    width: number,
    brightness: number,
    warmShift: number,
  ) => {
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;
    const cx = bx + dx * 0.5 - dy * curve;
    const cy = by + dy * 0.5 + dx * curve;
    const ex = bx + dx;
    const ey = by + dy;

    const r = Math.min(255, Math.round(brightness * (0.9 + warmShift * 0.16)));
    const g = Math.min(255, Math.round(brightness * (1.06 + warmShift * 0.02)));
    const b = Math.min(255, Math.round(brightness * (0.76 - warmShift * 0.08)));

    ctx.lineCap = 'round';
    ctx.lineWidth = width;
    ctx.strokeStyle = `rgb(${r},${g},${b})`;

    for (let ox = -size; ox <= size; ox += size) {
      if (bx + ox < -len && ex + ox < -len) continue;
      if (bx + ox > size + len && ex + ox > size + len) continue;
      for (let oy = -size; oy <= size; oy += size) {
        if (by + oy < -len && ey + oy < -len) continue;
        if (by + oy > size + len && ey + oy > size + len) continue;
        ctx.beginPath();
        ctx.moveTo(bx + ox, by + oy);
        ctx.quadraticCurveTo(cx + ox, cy + oy, ex + ox, ey + oy);
        ctx.stroke();
      }
    }

    // Imprint blade ridge into height, dewy roughness & AO buffers
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const omt = 1 - t;
      const px = Math.floor(((omt * omt * bx + 2 * omt * t * cx + t * t * ex) % size + size) % size);
      const py = Math.floor(((omt * omt * by + 2 * omt * t * cy + t * t * ey) % size + size) % size);
      const idx = py * size + px;
      const hVal = 0.58 + t * 0.42;
      if (hVal > height[idx]) height[idx] = hVal;
      // Dewy glossy grass blade tips vs matte soil base
      rough[idx] = Math.min(rough[idx], 0.52 + (1 - t) * 0.26);
      ao[idx] = Math.max(ao[idx], 0.72 + t * 0.28);
    }
  };

  // Layer 1: Deep shaded grass thatch
  for (let i = 0; i < 550; i++) {
    drawWrappedBlade(
      rand() * size,
      rand() * size,
      7 + rand() * 9,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.5,
      1.6 + rand() * 0.9,
      152 + rand() * 32,
      rand() * 0.35,
    );
  }
  // Layer 2: Sunlit mid- and top-layer blades + occasional dry straw highlights
  for (let i = 0; i < 700; i++) {
    const isDryStraw = rand() < 0.08;
    drawWrappedBlade(
      rand() * size,
      rand() * size,
      6 + rand() * 10,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.65,
      1.1 + rand() * 0.85,
      isDryStraw ? 225 + rand() * 24 : 188 + rand() * 54,
      isDryStraw ? 0.95 : rand() * 0.3,
    );
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAniso;
  map.colorSpace = THREE.SRGBColorSpace;

  return {
    map,
    normalMap: buildNormalMapFromHeight(height, size, 3.0, repeatX, repeatY, maxAniso),
    roughnessMap: buildGrayscaleDataTexture(rough, size, repeatX, repeatY, maxAniso),
    aoMap: buildGrayscaleDataTexture(ao, size, repeatX, repeatY, maxAniso),
  };
}

type ObjectSurfaceStyle =
  | 'stone'
  | 'bark'
  | 'brick'
  | 'carPaint'
  | 'tireTread'
  | 'brushedMetal'
  | 'carGlass'
  | 'hazardMetal'
  | 'foliage'
  | 'carrot'
  | 'organicDimple'
  | 'fur'
  | 'fabric';

/**
 * Generates dedicated procedural Albedo Detail + Bump Map + Roughness Variation (+ Normal/AO)
 * tailored to each physical object class in V2 (vehicles, obstacles, veggies, cats, foliage & props).
 */
function createObjectSurfacePack(
  style: ObjectSurfaceStyle,
  maxAniso: number,
): ObjectDetailTexturePack {
  const size = 128;
  const albedo = new Float32Array(size * size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const ao = new Float32Array(size * size);

  let repX = 1;
  let repY = 1;
  let includeNormalAndAo = false;
  let normalStrength = 2.0;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;

      if (style === 'bark') {
        includeNormalAndAo = true;
        normalStrength = 2.8;
        const ridge = fbmPeriodic(u, v, 14, 4, 3, 503);
        const fine = fbmPeriodic(u, v, 28, 10, 2, 541);
        const knot = Math.abs(fbmPeriodic(u, v, 6, 3, 2, 569) - 0.5);
        const h = THREE.MathUtils.clamp(ridge * 0.68 + fine * 0.22 + (knot < 0.08 ? 0.14 : 0), 0, 1);
        height[i] = h;
        albedo[i] = THREE.MathUtils.clamp(0.76 + ridge * 0.24 + (fine - 0.5) * 0.08, 0.64, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.72 + (1 - ridge) * 0.26, 0.66, 0.98);
        ao[i] = THREE.MathUtils.clamp(0.55 + ridge * 0.45, 0.44, 1.0);
      } else if (style === 'brick') {
        includeNormalAndAo = true;
        normalStrength = 3.1;
        repX = 2;
        repY = 2;
        const rows = 8;
        const cols = 4;
        const rowIdx = Math.floor(v * rows);
        const fy = (v * rows) % 1;
        const shiftedU = (u * cols + (rowIdx % 2) * 0.5) % 1;
        const brickId = hash2Periodic(Math.floor(u * cols + (rowIdx % 2) * 0.5), rowIdx, cols + 1, rows, 719);
        const isMortar = fy < 0.1 || fy > 0.92 || shiftedU < 0.06 || shiftedU > 0.94;
        const grain = fbmPeriodic(u, v, 16, 16, 3, 701);
        height[i] = isMortar ? 0.14 + grain * 0.1 : 0.72 + grain * 0.28;
        albedo[i] = isMortar ? 0.74 + grain * 0.08 : THREE.MathUtils.clamp(0.84 + (brickId - 0.5) * 0.18 + (grain - 0.5) * 0.08, 0.72, 1.0);
        rough[i] = isMortar ? 0.96 : THREE.MathUtils.clamp(0.68 + (1 - brickId) * 0.16 + grain * 0.12, 0.6, 0.94);
        ao[i] = isMortar ? 0.5 : THREE.MathUtils.clamp(0.84 + grain * 0.16, 0.72, 1.0);
      } else if (style === 'stone') {
        includeNormalAndAo = true;
        normalStrength = 2.2;
        const n1 = fbmPeriodic(u, v, 8, 8, 3, 821);
        const n2 = fbmPeriodic(u, v, 24, 24, 2, 877);
        const pit = fbmPeriodic(u, v, 12, 12, 2, 911);
        const chip = pit < 0.24 ? (0.24 - pit) * 1.4 : 0;
        const h = THREE.MathUtils.clamp(n1 * 0.58 + n2 * 0.42 - chip * 0.5, 0, 1);
        height[i] = h;
        albedo[i] = THREE.MathUtils.clamp(0.82 + (n1 - 0.5) * 0.22 + (n2 - 0.5) * 0.14 - chip * 0.18, 0.65, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.66 + (1 - n1) * 0.24 + chip * 0.15, 0.56, 0.98);
        ao[i] = THREE.MathUtils.clamp(0.72 + h * 0.28, 0.55, 1.0);
      } else if (style === 'carPaint') {
        // Automotive metallic flake + recessed panel seam bump + glossy-to-lower-dust roughness variation
        includeNormalAndAo = false;
        const flake = fbmPeriodic(u, v, 48, 48, 2, 1103);
        const swirl = fbmPeriodic(u, v, 10, 10, 3, 1151);
        const seamU = Math.min(Math.abs(u - 0.5), Math.min(u, 1 - u));
        const seamV = Math.abs(v - 0.34);
        const panelGroove = (seamU < 0.016 || seamV < 0.016) ? 1.0 : 0.0;
        const roadDust = THREE.MathUtils.smoothstep(0.28 - v, 0.0, 0.28) * (0.55 + swirl * 0.45);

        height[i] = THREE.MathUtils.clamp(0.62 + (flake - 0.5) * 0.18 + (swirl - 0.5) * 0.1 - panelGroove * 0.55, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.95 + (flake - 0.5) * 0.07 - panelGroove * 0.22 - roadDust * 0.11, 0.68, 1.0);
        // Glossy polished paint (0.16..0.28) with dusty lower skirts & micro-swirl roughness variation (up to 0.58)
        rough[i] = THREE.MathUtils.clamp(0.17 + swirl * 0.14 + roadDust * 0.32 + panelGroove * 0.42, 0.13, 0.72);
        ao[i] = 1.0 - panelGroove * 0.45;
      } else if (style === 'tireTread') {
        // Deep repeating V-chevron tire tread bump + matte groove vs slightly smoother worn tread blocks
        repX = 2;
        repY = 4;
        const chevron = Math.sin((v * 12.0 + Math.abs(u - 0.5) * 7.0) * Math.PI * 2);
        const centerGroove = Math.abs(u - 0.5) < 0.08 ? 1.0 : 0.0;
        const rubberGrain = fbmPeriodic(u, v, 24, 24, 2, 1217);
        const block = chevron > -0.15 && centerGroove < 0.5 ? 1.0 : 0.0;

        height[i] = THREE.MathUtils.clamp((block ? 0.78 : 0.16) + (rubberGrain - 0.5) * 0.18, 0, 1);
        albedo[i] = THREE.MathUtils.clamp((block ? 0.94 : 0.72) + (rubberGrain - 0.5) * 0.1, 0.62, 1.0);
        rough[i] = THREE.MathUtils.clamp((block ? 0.72 : 0.95) + (rubberGrain - 0.5) * 0.1, 0.62, 0.98);
        ao[i] = block ? 0.96 : 0.52;
      } else if (style === 'brushedMetal') {
        // Anisotropic horizontal brushed grain + subtle micro-scratch roughness variation
        repX = 2;
        repY = 2;
        const streak = fbmPeriodic(u, v, 6, 44, 3, 1301);
        const smudge = fbmPeriodic(u, v, 8, 8, 2, 1361);
        height[i] = THREE.MathUtils.clamp(0.5 + (streak - 0.5) * 0.55, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.88 + (streak - 0.5) * 0.16 + (smudge - 0.5) * 0.08, 0.72, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.22 + streak * 0.18 + smudge * 0.16, 0.16, 0.56);
        ao[i] = 1.0;
      } else if (style === 'carGlass') {
        // Subtle wiper-arc sheen & light water-spot roughness variation
        const mist = fbmPeriodic(u, v, 10, 10, 3, 1423);
        const r = Math.hypot(u - 0.5, v - 0.05);
        const wiperSweep = THREE.MathUtils.smoothstep(r, 0.62, 0.74);
        height[i] = 0.5 + (mist - 0.5) * 0.14;
        albedo[i] = THREE.MathUtils.clamp(0.94 + (1 - wiperSweep) * 0.06, 0.88, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.06 + wiperSweep * 0.18 + mist * 0.07, 0.05, 0.34);
        ao[i] = 1.0;
      } else if (style === 'hazardMetal') {
        // Riveted painted barrier / boost plate with chipped edge scratches & roughness contrast
        repX = 2;
        repY = 1;
        const wear = fbmPeriodic(u, v, 10, 10, 3, 1511);
        const scratch = fbmPeriodic(u, v, 32, 8, 2, 1559);
        const edgeChip = wear > 0.68 && scratch > 0.6 ? 1.0 : 0.0;
        const rivetDist = Math.hypot(((u * 4) % 1) - 0.5, ((v * 2) % 1) - 0.5);
        const rivet = rivetDist < 0.08 ? 1.0 - rivetDist / 0.08 : 0.0;

        height[i] = THREE.MathUtils.clamp(0.55 + (wear - 0.5) * 0.2 + rivet * 0.42 - edgeChip * 0.32, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.92 + (wear - 0.5) * 0.14 + rivet * 0.08 - edgeChip * 0.2, 0.68, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.32 + wear * 0.24 + edgeChip * 0.36, 0.24, 0.88);
        ao[i] = 1.0 - edgeChip * 0.2;
      } else if (style === 'foliage') {
        // Botanical veined leaf structure + waxy dewy highlights vs matte leaf undersides
        repX = 2;
        repY = 2;
        const midrib = Math.exp(-Math.pow((u - 0.5) / 0.04, 2));
        const lateralVeins = Math.pow(0.5 + 0.5 * Math.sin((v * 10 - Math.abs(u - 0.5) * 7) * Math.PI * 2), 6);
        const crinkle = fbmPeriodic(u, v, 12, 12, 3, 1607);
        const cell = fbmPeriodic(u, v, 28, 28, 2, 1663);
        const vein = Math.min(1, midrib * 0.9 + lateralVeins * 0.42);

        height[i] = THREE.MathUtils.clamp(0.45 + crinkle * 0.35 + cell * 0.12 + vein * 0.28, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.84 + crinkle * 0.14 + vein * 0.1 - (1 - cell) * 0.06, 0.72, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.44 + (1 - crinkle) * 0.36 - vein * 0.12, 0.32, 0.84);
        ao[i] = THREE.MathUtils.clamp(0.76 + crinkle * 0.24, 0.65, 1.0);
      } else if (style === 'carrot') {
        // Authentic horizontal root rings + tiny soil dimples & crisp waxy-to-matte roughness
        repX = 1;
        repY = 2;
        const ringWave = Math.sin(v * 18 * Math.PI * 2 + fbmPeriodic(u, v, 6, 6, 2, 1721) * 3.0);
        const groove = ringWave < -0.58 ? (-0.58 - ringWave) / 0.42 : 0;
        const skin = fbmPeriodic(u, v, 16, 28, 3, 1777);

        height[i] = THREE.MathUtils.clamp(0.68 + (skin - 0.5) * 0.22 - groove * 0.56, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.95 + (skin - 0.5) * 0.1 - groove * 0.22, 0.7, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.32 + skin * 0.18 + groove * 0.34, 0.26, 0.78);
        ao[i] = 1.0 - groove * 0.32;
      } else if (style === 'organicDimple') {
        // Stippled floret / juicy berry dimples with glossy specular highlights between recessed pockets
        repX = 2;
        repY = 2;
        const cells = 10;
        const fx = (u * cells) % 1;
        const fy = (v * cells) % 1;
        const d = Math.hypot(fx - 0.5, fy - 0.5);
        const dimple = THREE.MathUtils.smoothstep(d, 0.1, 0.42);
        const micro = fbmPeriodic(u, v, 20, 20, 2, 1847);

        height[i] = THREE.MathUtils.clamp(0.28 + dimple * 0.58 + (micro - 0.5) * 0.18, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.84 + dimple * 0.16 + (micro - 0.5) * 0.08, 0.74, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.18 + (1 - dimple) * 0.34 + micro * 0.12, 0.14, 0.62);
        ao[i] = 0.72 + dimple * 0.28;
      } else if (style === 'fur') {
        // Directional soft fur strands for Life & her 3 sibling cats + silky tip roughness variation
        repX = 2;
        repY = 2;
        const strands = fbmPeriodic(u, v, 36, 9, 3, 1913);
        const tufts = fbmPeriodic(u, v, 12, 6, 3, 1979);
        const h = THREE.MathUtils.clamp(strands * 0.62 + tufts * 0.38, 0, 1);
        height[i] = h;
        albedo[i] = THREE.MathUtils.clamp(0.83 + tufts * 0.15 + (strands - 0.5) * 0.12, 0.72, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.64 + (1 - strands) * 0.28, 0.58, 0.94);
        ao[i] = THREE.MathUtils.clamp(0.75 + h * 0.25, 0.64, 1.0);
      } else {
        // Woven canvas fabric (awnings, accents)
        repX = 3;
        repY = 3;
        const warp = Math.sin(u * 24 * Math.PI * 2);
        const weft = Math.sin(v * 24 * Math.PI * 2);
        const weave = 0.5 + 0.25 * warp + 0.25 * weft;
        const clothNoise = fbmPeriodic(u, v, 10, 10, 2, 2029);
        height[i] = THREE.MathUtils.clamp(weave * 0.72 + clothNoise * 0.28, 0, 1);
        albedo[i] = THREE.MathUtils.clamp(0.88 + (weave - 0.5) * 0.14 + (clothNoise - 0.5) * 0.08, 0.76, 1.0);
        rough[i] = THREE.MathUtils.clamp(0.74 + (1 - weave) * 0.2, 0.68, 0.96);
        ao[i] = 0.86 + weave * 0.14;
      }
    }
  }

  const pack: ObjectDetailTexturePack = {
    albedoDetail: buildGrayscaleDataTexture(albedo, size, repX, repY, maxAniso, true),
    bumpMap: buildGrayscaleDataTexture(height, size, repX, repY, maxAniso, false),
    roughnessMap: buildGrayscaleDataTexture(rough, size, repX, repY, maxAniso, false),
  };

  if (includeNormalAndAo) {
    pack.normalMap = buildNormalMapFromHeight(height, size, normalStrength, repX, repY, maxAniso);
    pack.aoMap = buildGrayscaleDataTexture(ao, size, repX, repY, maxAniso, false);
  }

  return pack;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(12, 10, 9, 0.72)');
  grad.addColorStop(0.42, 'rgba(12, 10, 9, 0.36)');
  grad.addColorStop(0.78, 'rgba(12, 10, 9, 0.08)');
  grad.addColorStop(1, 'rgba(12, 10, 9, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParticleGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.32, 'rgba(255, 248, 224, 0.72)');
  grad.addColorStop(0.68, 'rgba(255, 232, 180, 0.18)');
  grad.addColorStop(1, 'rgba(255, 220, 150, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Ensures geometry carries uv1 attribute for Three.js aoMap sampling */
export function ensureAoUv(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geometry.getAttribute('uv');
  if (uv && !geometry.getAttribute('uv1')) {
    geometry.setAttribute('uv1', uv);
  }
  return geometry;
}

export function createV2ProceduralTextures(maxAniso: number): V2ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAniso));
  const roadResult = createRoadPbrSuite(aniso);
  const sideGround = createSideGroundPbrSuite(aniso);
  const stone = createObjectSurfacePack('stone', aniso);
  const bark = createObjectSurfacePack('bark', aniso);
  const brick = createObjectSurfacePack('brick', aniso);
  const carPaint = createObjectSurfacePack('carPaint', aniso);
  const tireTread = createObjectSurfacePack('tireTread', aniso);
  const brushedMetal = createObjectSurfacePack('brushedMetal', aniso);
  const carGlass = createObjectSurfacePack('carGlass', aniso);
  const hazardMetal = createObjectSurfacePack('hazardMetal', aniso);
  const foliage = createObjectSurfacePack('foliage', aniso);
  const carrot = createObjectSurfacePack('carrot', aniso);
  const organicDimple = createObjectSurfacePack('organicDimple', aniso);
  const fur = createObjectSurfacePack('fur', aniso);
  const fabric = createObjectSurfacePack('fabric', aniso);
  const contactShadowTexture = createContactShadowTexture();
  const particleGlowTexture = createParticleGlowTexture();

  const packs = [
    stone,
    bark,
    brick,
    carPaint,
    tireTread,
    brushedMetal,
    carGlass,
    hazardMetal,
    foliage,
    carrot,
    organicDimple,
    fur,
    fabric,
  ];

  const all: THREE.Texture[] = [
    roadResult.pbr.map,
    roadResult.pbr.normalMap,
    roadResult.pbr.roughnessMap,
    roadResult.pbr.aoMap,
    roadResult.puddleMask,
    sideGround.map,
    sideGround.normalMap,
    sideGround.roughnessMap,
    sideGround.aoMap,
    contactShadowTexture,
    particleGlowTexture,
  ];

  for (const p of packs) {
    all.push(p.albedoDetail, p.bumpMap, p.roughnessMap);
    if (p.normalMap) all.push(p.normalMap);
    if (p.aoMap) all.push(p.aoMap);
  }

  return {
    road: roadResult.pbr,
    roadPuddleMask: roadResult.puddleMask,
    sideGround,
    stone,
    bark,
    brick,
    carPaint,
    tireTread,
    brushedMetal,
    carGlass,
    hazardMetal,
    foliage,
    carrot,
    organicDimple,
    fur,
    fabric,
    contactShadowTexture,
    particleGlowTexture,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}

function yieldToBrowserFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

/**
 * Generates the entire V2 procedural texture suite incrementally across animation frames
 * so the React Loading Bar stays buttery-smooth with zero main-thread freezing.
 */
export async function createV2ProceduralTexturesAsync(
  maxAniso: number,
  onStepProgress?: (fraction: number, detailLabel: string) => void,
  isCancelled?: () => boolean,
): Promise<V2ProceduralTextureSet | null> {
  const aniso = Math.min(8, Math.max(1, maxAniso));
  const created: THREE.Texture[] = [];

  const registerPack = (p: ObjectDetailTexturePack): ObjectDetailTexturePack => {
    created.push(p.albedoDetail, p.bumpMap, p.roughnessMap);
    if (p.normalMap) created.push(p.normalMap);
    if (p.aoMap) created.push(p.aoMap);
    return p;
  };

  const abortIfCancelled = (): boolean => {
    if (isCancelled?.()) {
      created.forEach((t) => t.dispose());
      return true;
    }
    return false;
  };

  onStepProgress?.(0.05, 'Gerando asfalto procedural e mapa de poças...');
  await yieldToBrowserFrame();
  if (abortIfCancelled()) return null;
  const roadResult = createRoadPbrSuite(aniso);
  created.push(
    roadResult.pbr.map,
    roadResult.pbr.normalMap,
    roadResult.pbr.roughnessMap,
    roadResult.pbr.aoMap,
    roadResult.puddleMask,
  );

  onStepProgress?.(0.22, 'Gerando terreno, pedras e vegetação...');
  await yieldToBrowserFrame();
  if (abortIfCancelled()) return null;
  const sideGround = createSideGroundPbrSuite(aniso);
  created.push(
    sideGround.map,
    sideGround.normalMap,
    sideGround.roughnessMap,
    sideGround.aoMap,
  );

  onStepProgress?.(0.38, 'Criando bump maps de madeira, pedra e tijolos...');
  await yieldToBrowserFrame();
  if (abortIfCancelled()) return null;
  const stone = registerPack(createObjectSurfacePack('stone', aniso));
  const bark = registerPack(createObjectSurfacePack('bark', aniso));
  const brick = registerPack(createObjectSurfacePack('brick', aniso));

  onStepProgress?.(0.56, 'Preparando pintura clearcoat, pneus e metais...');
  await yieldToBrowserFrame();
  if (abortIfCancelled()) return null;
  const carPaint = registerPack(createObjectSurfacePack('carPaint', aniso));
  const tireTread = registerPack(createObjectSurfacePack('tireTread', aniso));
  const brushedMetal = registerPack(createObjectSurfacePack('brushedMetal', aniso));
  const carGlass = registerPack(createObjectSurfacePack('carGlass', aniso));
  const hazardMetal = registerPack(createObjectSurfacePack('hazardMetal', aniso));

  onStepProgress?.(0.78, 'Criando texturas de vegetais, folhas e pelos...');
  await yieldToBrowserFrame();
  if (abortIfCancelled()) return null;
  const foliage = registerPack(createObjectSurfacePack('foliage', aniso));
  const carrot = registerPack(createObjectSurfacePack('carrot', aniso));
  const organicDimple = registerPack(createObjectSurfacePack('organicDimple', aniso));
  const fur = registerPack(createObjectSurfacePack('fur', aniso));
  const fabric = registerPack(createObjectSurfacePack('fabric', aniso));

  onStepProgress?.(0.95, 'Finalizando mapas de sombra e partículas...');
  await yieldToBrowserFrame();
  if (abortIfCancelled()) return null;
  const contactShadowTexture = createContactShadowTexture();
  const particleGlowTexture = createParticleGlowTexture();
  created.push(contactShadowTexture, particleGlowTexture);

  return {
    road: roadResult.pbr,
    roadPuddleMask: roadResult.puddleMask,
    sideGround,
    stone,
    bark,
    brick,
    carPaint,
    tireTread,
    brushedMetal,
    carGlass,
    hazardMetal,
    foliage,
    carrot,
    organicDimple,
    fur,
    fabric,
    contactShadowTexture,
    particleGlowTexture,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}

