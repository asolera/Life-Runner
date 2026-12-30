import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BiomeId } from '../game/types';
import type { WorldMaterialLibrary } from '../game/worldModels';
import {
  createBroadleafFractalPreset,
  createDistantLodFractalPreset,
  createPineFractalPreset,
  generateFractalTree,
  type GeneratedFractalTreeGeometries,
} from './fractalTreeGenerator';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';
import {
  instantiateCompiledBuilding,
  makeBuildingPalette,
  type V2BuildingLibrary,
} from './v2Buildings';
import { buildV2RusticFence, type V2ObstacleAssetLibrary } from './v2Obstacles';

/**
 * V2 Realistic Botanical Foliage, Fractal 3D Trees, Pines & Shrubs Suite:
 * - Recursive fractal 3D tree skeletons (`fractalTreeGenerator.ts`, inspired by Codrops
 *   "Fractals to Forests") with flared roots, gnarled tapered limbs, tropism & crossed
 *   double-billboard leaf clusters anchored directly to terminal twigs (only 2 draw calls/tree!)
 * - High-detail procedural RGBA leaf-cluster & conifer pine-needle bough alpha-cutout textures
 * - Custom PBR `onBeforeCompile` shader adding GPU wind sway & Sunlit Subsurface Scattering (SSS)
 */

export interface FoliageWindUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSssIntensity: { value: number };
}

export interface V2FoliageLibrary {
  windUniforms: FoliageWindUniforms;
  broadleafLushMat: THREE.MeshStandardMaterial;
  broadleafDeepMat: THREE.MeshStandardMaterial;
  broadleafAutumnMat: THREE.MeshStandardMaterial;
  pineBoughMat: THREE.MeshStandardMaterial;
  grassCardMat: THREE.MeshStandardMaterial;
  distantCanopyMat: THREE.MeshStandardMaterial;
  distantWoodGeo: THREE.BufferGeometry;
  distantCanopyGeo: THREE.BufferGeometry;

  broadleafArchetypes: GeneratedFractalTreeGeometries[];
  pineArchetypes: GeneratedFractalTreeGeometries[];
  flaredTrunkGeo: THREE.BufferGeometry;
  shrubWoodGeo: THREE.BufferGeometry;
  shrubLeavesGeo: THREE.BufferGeometry;
  shrubFlowersGeo: THREE.BufferGeometry;
  forestFernGeo: THREE.BufferGeometry;
  forestKnollGeo: THREE.BufferGeometry;
  forestBoulderGeo: THREE.BufferGeometry;
  leafCardGeo: THREE.BufferGeometry;
  pineBoughGeo: THREE.BufferGeometry;
  innerCrownGeo: THREE.BufferGeometry;

  // Shared street-furniture geometries (zero per-spawn BufferGeometry allocations or leaks)
  schoolPoleGeo: THREE.BufferGeometry;
  schoolArmGeo: THREE.BufferGeometry;
  schoolLampGeo: THREE.BufferGeometry;
  benchSeatGeo: THREE.BufferGeometry;
  benchBackGeo: THREE.BufferGeometry;
  benchLegGeo: THREE.BufferGeometry;
  planterBoxGeo: THREE.BufferGeometry;
  homePoleGeo: THREE.BufferGeometry;
  homeLanternGeo: THREE.BufferGeometry;
  mailboxPostGeo: THREE.BufferGeometry;
  mailboxBoxGeo: THREE.BufferGeometry;
  backdropPoleGeo: THREE.BufferGeometry;
  backdropBulbGeo: THREE.BufferGeometry;
  parkPoleGeo: THREE.BufferGeometry;

  dispose: () => void;
}

function mergeNormalizedGeos(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((src) => {
    const g = src.index ? src.toNonIndexed() : src.clone();
    ensureAoUv(g);
    // Keep strictly uniform attributes so mergeGeometries always succeeds cleanly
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
    throw new Error('Failed to merge V2 foliage geometries');
  }
  return ensureAoUv(merged);
}

/**
 * Injects GPU Wind Flutter + Sunlit Subsurface Scattering (SSS) into a standard PBR foliage material
 * while preserving full Three.js directional lighting, soft shadows, HDRI reflections, and scene fog!
 */
export function applyBotanicalPbrShader(
  mat: THREE.MeshStandardMaterial,
  windUniforms: FoliageWindUniforms,
  windAmp: number,
  sssColorHex: number,
  cacheKey: string,
): void {
  const sssColor = new THREE.Color(sssColorHex);

  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uSunDir = windUniforms.uSunDir;
    shader.uniforms.uSssIntensity = windUniforms.uSssIntensity;
    shader.uniforms.uWindAmp = { value: windAmp };
    shader.uniforms.uSssColor = { value: sssColor };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;
        uniform float uWindAmp;
        varying vec3 vBotanicalWorldPos;
        varying vec2 vBotanicalUv;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vBotanicalUv = uv;
        vec4 bWorldPre = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          bWorldPre = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        float flutterWeight = clamp(uv.y, 0.0, 1.0);
        float crownLift = mix(0.72, 1.18, smoothstep(0.8, 4.6, transformed.y));
        float gust = sin(uWindTime * 2.1 + bWorldPre.x * 0.55 + bWorldPre.z * 0.35);
        float microFlutter = cos(uWindTime * 5.2 + bWorldPre.x * 2.3 + bWorldPre.y * 1.9);
        float sway = (gust * 0.72 + microFlutter * 0.28) * uWindAmp * uWindStrength * flutterWeight * crownLift;
        transformed.x += sway;
        transformed.z += sway * 0.55;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 bWorldFinal = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          bWorldFinal = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        vBotanicalWorldPos = bWorldFinal.xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform float uSssIntensity;
        uniform vec3 uSssColor;
        varying vec3 vBotanicalWorldPos;
        varying vec2 vBotanicalUv;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Sunlit Subsurface Scattering (SSS) + soft leaf-tip translucency
        vec3 bViewDir = normalize(cameraPosition - vBotanicalWorldPos);
        vec3 bSunDir = normalize(uSunDir);
        float backLight = pow(clamp(dot(bViewDir, -bSunDir), 0.0, 1.0), 2.4);
        float rimGlow = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.8);
        float tipMask = smoothstep(0.12, 0.95, vBotanicalUv.y);
        float sssTerm = (backLight * 0.75 + rimGlow * 0.38 + 0.14) * tipMask * uSssIntensity;
        gl_FragColor.rgb += uSssColor * diffuseColor.rgb * sssTerm;
        #include <dithering_fragment>`,
      );
  };
  mat.needsUpdate = true;
}

/**
 * Procedurally paints a crisp 256x256 RGBA botanical broadleaf sprig texture (woody stem +
 * 60+ layered serrated leaves with midrib veins, depth shading & sunlit leaf highlights).
 */
function createBroadleafClusterTextures(
  palette: 'lush' | 'deep' | 'autumn',
  maxAniso: number,
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#000000';
  bCtx.fillRect(0, 0, size, size);

  let seed = palette === 'lush' ? 104729 : palette === 'deep' ? 221933 : 338717;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  // Subtle branching woody twigs radiating from center-base
  ctx.strokeStyle = palette === 'autumn' ? '#5e3b24' : '#4a321e';
  ctx.lineCap = 'round';
  const twigs = [
    [128, 226, 128, 128, 128, 52],
    [128, 185, 86, 146, 54, 108],
    [128, 185, 170, 142, 202, 104],
    [128, 138, 92, 92, 68, 56],
    [128, 138, 166, 92, 192, 58],
  ];
  for (const [x0, y0, cx, cy, x1, y1] of twigs) {
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
  }

  const colors =
    palette === 'lush'
      ? ['#1d5424', '#2b6f2d', '#3a8835', '#52a33d', '#70bb47']
      : palette === 'deep'
        ? ['#133c1b', '#1c5223', '#286b2c', '#388234', '#4d973e']
        : ['#7e3418', '#a84b1e', '#cc6b24', '#e08e2c', '#ecb644'];

  const drawLeaf = (
    lx: number,
    ly: number,
    rx: number,
    ry: number,
    rot: number,
    col: string,
    veinCol: string,
    bumpBright: number,
  ) => {
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);

    // Pointed botanical oval leaf silhouette
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.bezierCurveTo(rx * 1.15, ry * 0.45, rx * 0.95, -ry * 0.55, 0, -ry);
    ctx.bezierCurveTo(-rx * 0.95, -ry * 0.55, -rx * 1.15, ry * 0.45, 0, ry);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, ry, 0, -ry);
    grad.addColorStop(0, colors[0]);
    grad.addColorStop(0.45, col);
    grad.addColorStop(1, veinCol);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle midrib & lateral leaf veins
    ctx.strokeStyle = veinCol;
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(0, ry * 0.8);
    ctx.lineTo(0, -ry * 0.78);
    ctx.stroke();
    ctx.restore();

    // Matching leaf bump elevation
    bCtx.save();
    bCtx.translate(lx, ly);
    bCtx.rotate(rot);
    bCtx.beginPath();
    bCtx.moveTo(0, ry);
    bCtx.bezierCurveTo(rx * 1.1, ry * 0.45, rx * 0.9, -ry * 0.55, 0, -ry);
    bCtx.bezierCurveTo(-rx * 0.9, -ry * 0.55, -rx * 1.1, ry * 0.45, 0, ry);
    bCtx.closePath();
    const bVal = Math.round(bumpBright);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fill();
    bCtx.restore();
  };

  // Paint 68 overlapping leaves in 3 depth layers (inner dark -> mid lush -> sunlit outer crown tips)
  for (let i = 0; i < 68; i++) {
    const layer = i < 22 ? 0 : i < 48 ? 1 : 2;
    const angle = rand() * Math.PI * 2;
    const radius = (0.14 + Math.pow(rand(), 0.72) * 0.72) * 102;
    const lx = 128 + Math.cos(angle) * radius;
    const ly = 126 + Math.sin(angle) * radius;
    const len = 18 + rand() * 17;
    const wid = len * (0.46 + rand() * 0.16);
    const leafRot = angle + Math.PI / 2 + (rand() - 0.5) * 0.8;

    const colIdx = Math.min(colors.length - 1, layer + Math.floor(rand() * 2.3));
    const veinIdx = Math.min(colors.length - 1, colIdx + 1);
    drawLeaf(lx, ly, wid, len, leafRot, colors[colIdx], colors[veinIdx], 95 + layer * 62 + rand() * 30);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

/**
 * Procedurally paints a 256x256 RGBA feathered conifer pine-needle bough spray texture.
 */
function createPineBoughTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#000000';
  bCtx.fillRect(0, 0, size, size);

  let seed = 551911;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  // Central woody pine branch & side sub-branches
  const subBranches: [number, number, number, number][] = [
    [128, 248, 128, 26],
    [128, 195, 58, 126],
    [128, 195, 198, 126],
    [128, 140, 68, 76],
    [128, 140, 188, 76],
    [128, 92, 92, 42],
    [128, 92, 164, 42],
  ];

  ctx.strokeStyle = '#47301e';
  ctx.lineCap = 'round';
  for (const [x0, y0, x1, y1] of subBranches) {
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }

  const needlePalette = ['#13351d', '#1c4b27', '#266131', '#34783b', '#4b9245'];

  // Radiate 210 crisp evergreen pine needles off every branchlet!
  for (const [x0, y0, x1, y1] of subBranches) {
    const bAngle = Math.atan2(y1 - y0, x1 - x0);
    const count = 32;
    for (let i = 0; i < count; i++) {
      const t = 0.08 + (i / count) * 0.92;
      const sx = x0 + (x1 - x0) * t;
      const sy = y0 + (y1 - y0) * t;

      for (const side of [-1, 1]) {
        const nAngle = bAngle + side * (0.48 + rand() * 0.58);
        const nLen = (18 + rand() * 22) * (1.08 - t * 0.45);
        const ex = sx + Math.cos(nAngle) * nLen;
        const ey = sy + Math.sin(nAngle) * nLen;

        const colIdx = Math.min(needlePalette.length - 1, Math.floor(t * 2.5 + rand() * 2.5));
        ctx.strokeStyle = needlePalette[colIdx];
        ctx.lineWidth = 2.6 + rand() * 1.4;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();

        const bv = Math.round(105 + t * 90 + rand() * 50);
        bCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.lineWidth = 2.6;
        bCtx.beginPath();
        bCtx.moveTo(sx, sy);
        bCtx.lineTo(ex, ey);
        bCtx.stroke();
      }
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = maxAniso;

  return { map, bumpMap };
}

/**
 * Procedurally paints a crisp 128x256 RGBA sunlit grass clump card texture (root shadow -> lush tips).
 */
function createGrassClumpCardTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  let seed = 88421;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  for (let i = 0; i < 19; i++) {
    const baseX = 16 + (i / 18) * 96 + (rand() - 0.5) * 8;
    const tipHeight = 140 + rand() * 106;
    const lean = (baseX - 64) * (0.45 + rand() * 0.45) + (rand() - 0.5) * 26;
    const bw = 6 + rand() * 5.5;

    const grad = ctx.createLinearGradient(0, h, 0, h - tipHeight);
    grad.addColorStop(0.0, '#445938'); // Ground AO shadow at soil root
    grad.addColorStop(0.35, '#9ec488');
    grad.addColorStop(0.8, '#d4ecad');
    grad.addColorStop(1.0, '#f3ffc9'); // Sunlit tip highlight (tinted cleanly per biome via instanceColor!)

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(baseX - bw * 0.5, h);
    ctx.quadraticCurveTo(baseX + lean * 0.35 - bw * 0.25, h - tipHeight * 0.55, baseX + lean, h - tipHeight);
    ctx.quadraticCurveTo(baseX + lean * 0.35 + bw * 0.25, h - tipHeight * 0.55, baseX + bw * 0.5, h);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Sculpted flared tree trunk (`LatheGeometry`) with organic root buttress flare at y = 0.
 */
function createFlaredTrunkGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.42, 0.0),
    new THREE.Vector2(0.33, 0.22),
    new THREE.Vector2(0.26, 0.65),
    new THREE.Vector2(0.23, 1.35),
    new THREE.Vector2(0.19, 2.05),
    new THREE.Vector2(0.14, 2.65),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return ensureAoUv(geo);
}


export function createV2FoliageLibrary(
  v2Tex: V2ProceduralTextureSet,
  maxAniso: number,
): V2FoliageLibrary {
  const aniso = Math.min(8, Math.max(1, maxAniso));
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const geometries: THREE.BufferGeometry[] = [];

  const windUniforms: FoliageWindUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(-0.3, 0.55, 0.35).normalize() },
    uSssIntensity: { value: 0.46 },
  };

  const lushTex = createBroadleafClusterTextures('lush', aniso);
  const deepTex = createBroadleafClusterTextures('deep', aniso);
  const autumnTex = createBroadleafClusterTextures('autumn', aniso);
  const pineTex = createPineBoughTextures(aniso);
  const grassCardTex = createGrassClumpCardTexture(aniso);
  textures.push(
    lushTex.map,
    lushTex.bumpMap,
    deepTex.map,
    deepTex.bumpMap,
    autumnTex.map,
    autumnTex.bumpMap,
    pineTex.map,
    pineTex.bumpMap,
    grassCardTex,
  );

  const makeLeafMat = (
    tex: { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture },
    sssHex: number,
    windAmp: number,
    key: string,
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      bumpMap: tex.bumpMap,
      bumpScale: 0.055,
      roughness: 0.72,
      roughnessMap: v2Tex.foliage.roughnessMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      envMapIntensity: 1.15,
    });
    applyBotanicalPbrShader(mat, windUniforms, windAmp, sssHex, key);
    materials.push(mat);
    return mat;
  };

  const broadleafLushMat = makeLeafMat(lushTex, 0x9ce852, 0.11, 'v2_leaf_lush');
  const broadleafDeepMat = makeLeafMat(deepTex, 0x6ec94b, 0.09, 'v2_leaf_deep');
  const broadleafAutumnMat = makeLeafMat(autumnTex, 0xffb347, 0.11, 'v2_leaf_autumn');
  const pineBoughMat = makeLeafMat(pineTex, 0x63ba58, 0.075, 'v2_pine_bough');

  const grassCardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: grassCardTex,
    roughness: 0.68,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    envMapIntensity: 1.05,
  });
  applyBotanicalPbrShader(grassCardMat, windUniforms, 0.14, 0xb8f065, 'v2_grass_card');
  materials.push(grassCardMat);

  // Neutral-white tinted leaf canopy for GPU instanced distant groves (`setColorAt` applies biome palette)
  const distantCanopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: lushTex.map,
    roughness: 0.82,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    envMapIntensity: 0.95,
  });
  applyBotanicalPbrShader(distantCanopyMat, windUniforms, 0.09, 0x8cd94e, 'v2_distant_canopy');
  materials.push(distantCanopyMat);

  // Shared sculpted tree & bough geometries
  const flaredTrunkGeo = createFlaredTrunkGeometry();
  const branchGeo = ensureAoUv(new THREE.CylinderGeometry(0.06, 0.13, 1.35, 7));
  branchGeo.translate(0, 0.65, 0);

  // Slightly cupped leaf-cluster plane (2x2 subdivided & gently domed so clusters catch 3D light!)
  const leafCardGeo = new THREE.PlaneGeometry(1.75, 1.75, 2, 2);
  const lp = leafCardGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i);
    const y = lp.getY(i);
    lp.setZ(i, -(x * x + y * y) * 0.16);
  }
  leafCardGeo.computeVertexNormals();
  ensureAoUv(leafCardGeo);

  // Drooping feathered conifer pine bough card pivoted at the trunk attachment!
  const pineBoughGeo = new THREE.PlaneGeometry(1.45, 1.85, 2, 3);
  const pp = pineBoughGeo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i);
    const y = pp.getY(i) + 0.925; // 0 at trunk base -> 1.85 at tip
    const t = y / 1.85;
    // Arch gently outward along +Z and droop gracefully toward the tip
    pp.setXYZ(i, x * (1.0 - t * 0.25), -t * t * 0.42 - Math.abs(x) * 0.14, y);
  }
  pineBoughGeo.computeVertexNormals();
  ensureAoUv(pineBoughGeo);

  const innerCrownGeo = ensureAoUv(new THREE.IcosahedronGeometry(0.82, 1));
  const flowerGeo = ensureAoUv(new THREE.DodecahedronGeometry(0.11, 0));

  // --- Pre-baked Codrops Recursive Fractal Tree Archetypes (2 draw calls per tree!) ---
  // 3 distinct Broadleaf/Oak fractal skeletons + 2 distinct Conifer/Pine skeletons + 1 distant LOD archetype
  const broadleafArchetypes: GeneratedFractalTreeGeometries[] = [
    generateFractalTree(createBroadleafFractalPreset(104729)),
    generateFractalTree(createBroadleafFractalPreset(224737)),
    generateFractalTree(createBroadleafFractalPreset(350377)),
  ];

  const pineArchetypes: GeneratedFractalTreeGeometries[] = [
    generateFractalTree(createPineFractalPreset(499796)),
    generateFractalTree(createPineFractalPreset(611953)),
  ];

  const distantLod = generateFractalTree(createDistantLodFractalPreset(819113));
  const distantWoodGeo = distantLod.woodGeo;
  const distantCanopyGeo = distantLod.leafGeo;

  // --- Pre-sculpted Woody Botanical Shrubs, Woodland Fern Rosettes, Organic Terrain Knolls & Boulders ---
  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _s = new THREE.Vector3();

  // 1. Woody branching shrub skeleton (6 radiating gnarled woody stems from root crown y=0)
  const shrubWoodParts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.25;
    const reach = 0.42 + (i % 3) * 0.1;
    const h = 0.52 + (i % 2) * 0.18;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.02, 0),
      new THREE.Vector3(Math.cos(a) * reach * 0.48, h * 0.56, Math.sin(a) * reach * 0.48),
      new THREE.Vector3(Math.cos(a + 0.14) * reach, h, Math.sin(a + 0.14) * reach),
    ]);
    shrubWoodParts.push(new THREE.TubeGeometry(curve, 6, 0.032, 5, false));
  }
  const shrubWoodGeo = mergeNormalizedGeos(shrubWoodParts);
  shrubWoodParts.forEach((g) => g.dispose());

  // 2. Lush 14-cluster organic crossed botanical leaf canopy (zero oval core sphere!)
  const shrubLeafParts: THREE.BufferGeometry[] = [];
  const shrubClusterSpecs: [number, number, number, number, number, number, number][] = [
    // Lower spreading perimeter ring (7 clusters hugging soil & arching outward)
    [0.44, 0.36, 0.06, 0.34, 0.15, 0.1, 0.56],
    [0.24, 0.34, 0.4, 0.28, 1.05, -0.12, 0.58],
    [-0.22, 0.38, 0.42, -0.32, 1.95, 0.14, 0.54],
    [-0.45, 0.35, 0.05, 0.26, 2.95, -0.1, 0.58],
    [-0.28, 0.37, -0.38, -0.28, 3.85, 0.12, 0.55],
    [0.18, 0.34, -0.42, 0.3, 4.75, -0.14, 0.57],
    [0.4, 0.39, -0.24, -0.24, 5.55, 0.08, 0.52],
    // Mid-upper lush domed irregular crown (5 clusters)
    [0.24, 0.66, 0.16, 0.18, 0.65, 0.14, 0.56],
    [-0.22, 0.68, 0.18, -0.22, 2.05, -0.1, 0.55],
    [-0.26, 0.64, -0.18, 0.2, 3.45, 0.12, 0.54],
    [0.2, 0.69, -0.2, -0.18, 4.85, -0.12, 0.56],
    [0.02, 0.78, 0.02, 0.14, 1.2, 0.16, 0.52],
    // Crossed perpendicular inner volume cards for rich 3D parallax from every camera angle
    [0.0, 0.52, 0.04, 0.1, 0.4, 0.06, 0.62],
    [0.02, 0.54, -0.02, -0.12, 1.95, -0.08, 0.6],
  ];
  for (const [x, y, z, rx, ry, rz, sc] of shrubClusterSpecs) {
    const card = leafCardGeo.clone();
    _p.set(x, y, z);
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _s.set(sc, sc, sc);
    _m.compose(_p, _q, _s);
    card.applyMatrix4(_m);
    shrubLeafParts.push(card);
  }
  const shrubLeavesGeo = mergeNormalizedGeos(shrubLeafParts);
  shrubLeafParts.forEach((g) => g.dispose());

  // 3. Sculpted 5-petal cupped blossoms nestled in outer shrub foliage (zero dodecahedron lumps!)
  const makePetalBlossom = (): THREE.BufferGeometry => {
    const bParts: THREE.BufferGeometry[] = [];
    const petalProto = new THREE.SphereGeometry(0.055, 6, 5);
    petalProto.scale(1.15, 0.35, 0.72);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const g = petalProto.clone();
      g.translate(0.055, 0.012, 0);
      g.rotateZ(0.24);
      g.rotateY(a);
      bParts.push(g);
    }
    petalProto.dispose();
    const merged = mergeNormalizedGeos(bParts);
    bParts.forEach((g) => g.dispose());
    return merged;
  };
  const singleBlossom = makePetalBlossom();
  const shrubFlowerParts: THREE.BufferGeometry[] = [];
  const bloomSpots: [number, number, number, number, number][] = [
    [0.54, 0.58, 0.24, 0.35, 0.4],
    [-0.5, 0.64, 0.3, -0.3, 1.6],
    [0.14, 0.88, 0.36, 0.42, 2.7],
    [-0.38, 0.74, -0.4, -0.35, 3.8],
    [0.48, 0.66, -0.34, 0.32, 4.9],
    [-0.08, 0.94, -0.18, -0.22, 5.7],
    [0.28, 0.48, 0.52, 0.48, 0.9],
  ];
  for (const [bx, by, bz, rx, ry] of bloomSpots) {
    const b = singleBlossom.clone();
    _p.set(bx, by, bz);
    _e.set(rx, ry, 0);
    _q.setFromEuler(_e);
    _s.set(1, 1, 1);
    _m.compose(_p, _q, _s);
    b.applyMatrix4(_m);
    shrubFlowerParts.push(b);
  }
  const shrubFlowersGeo = mergeNormalizedGeos(shrubFlowerParts);
  shrubFlowerParts.forEach((g) => g.dispose());
  singleBlossom.dispose();

  // 4. Sculpted Woodland Fern Rosette (9 arching V-ribbed botanical fern fronds!)
  const fernParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 9; f++) {
    const isInner = f >= 6;
    const angle = (f / (isInner ? 3 : 6)) * Math.PI * 2 + (isInner ? 0.5 : 0);
    const len = isInner ? 0.78 : 1.08 + (f % 2) * 0.16;
    const maxW = isInner ? 0.18 : 0.23;
    const segs = 6;
    const fPos: number[] = [];
    const fUv: number[] = [];
    const fIdx: number[] = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = maxW * Math.sin(Math.pow(t, 0.55) * Math.PI);
      const outR = t * len;
      const archY = Math.sin(t * Math.PI * 0.78) * (isInner ? 0.56 : 0.46) - t * t * 0.14 + 0.04;
      const crease = w * 0.24;
      fPos.push(-w, archY + crease, outR, 0, archY, outR, w, archY + crease, outR);
      fUv.push(0, t, 0.5, t, 1, t);
    }
    for (let s = 0; s < segs; s++) {
      const r0 = s * 3;
      const r1 = (s + 1) * 3;
      fIdx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      fIdx.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }
    const frond = new THREE.BufferGeometry();
    frond.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
    frond.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
    frond.setIndex(fIdx);
    frond.rotateY(angle);
    frond.computeVertexNormals();
    fernParts.push(frond);
  }
  const forestFernGeo = mergeNormalizedGeos(fernParts);
  fernParts.forEach((g) => g.dispose());

  // 5. Flat-skirted organic mossy terrain knoll (replaces giant green alien SphereGeometry ovals!)
  const knollGeo = new THREE.PlaneGeometry(11.5, 11.5, 18, 18);
  knollGeo.rotateX(-Math.PI / 2);
  {
    const kPos = knollGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < kPos.count; i++) {
      const x = kPos.getX(i);
      const z = kPos.getZ(i);
      const dist = Math.sqrt(x * x + z * z) / 5.4;
      if (dist >= 1.0) {
        kPos.setY(i, -0.08);
      } else {
        // Smooth cosine bell tapering gently to ground level + subtle natural ridge noise
        const bell = Math.pow(Math.cos(dist * Math.PI * 0.5), 1.85);
        const ridge =
          Math.sin(x * 0.65 + z * 0.45) * 0.22 +
          Math.cos(x * 1.15 - z * 0.95) * 0.12 +
          Math.sin(x * 0.35 - z * 0.7) * 0.16;
        const h = Math.max(-0.06, bell * (1.25 + ridge) - 0.05 * (1 - bell));
        kPos.setY(i, h);
      }
    }
    kPos.needsUpdate = true;
    knollGeo.computeVertexNormals();
  }
  const forestKnollGeo = ensureAoUv(knollGeo);

  // 6. Sculpted multi-octave stratified woodland boulder (replaces blocky DodecahedronGeometry)
  const forestBoulderGeo = ensureAoUv(new THREE.IcosahedronGeometry(0.95, 2));
  {
    const bPos = forestBoulderGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < bPos.count; i++) {
      let x = bPos.getX(i);
      let y = bPos.getY(i);
      let z = bPos.getZ(i);
      const len = Math.sqrt(x * x + y * y + z * z) || 1;
      const nx = x / len;
      const ny = y / len;
      const nz = z / len;
      const disp =
        Math.sin(nx * 4.2 + nz * 3.1) * 0.14 +
        Math.cos(ny * 5.6 - nx * 2.9) * 0.09 +
        Math.sin((nx + ny + nz) * 7.4) * 0.05;
      const sc = 1 + disp;
      x *= sc * 1.18;
      y = (ny < -0.25 ? y * 0.42 : y * 0.72) * sc;
      z *= sc * 0.96;
      bPos.setXYZ(i, x, y + 0.36, z);
    }
    bPos.needsUpdate = true;
    forestBoulderGeo.computeVertexNormals();
  }

  flowerGeo.dispose();
  branchGeo.dispose();

  for (const arch of broadleafArchetypes) {
    geometries.push(arch.woodGeo, arch.leafGeo);
  }
  for (const arch of pineArchetypes) {
    geometries.push(arch.woodGeo, arch.leafGeo);
  }

  // Shared street-furniture geometries (pre-built with uv1 for AO, disposed on teardown)
  const schoolPoleGeo = ensureAoUv(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 10));
  const schoolArmGeo = ensureAoUv(new THREE.BoxGeometry(1.15, 0.1, 0.1));
  const schoolLampGeo = new THREE.SphereGeometry(0.24, 10, 8);
  const benchSeatGeo = ensureAoUv(new THREE.BoxGeometry(0.55, 0.1, 1.85));
  const benchBackGeo = ensureAoUv(new THREE.BoxGeometry(0.1, 0.42, 1.85));
  const benchLegGeo = ensureAoUv(new THREE.BoxGeometry(0.45, 0.45, 0.1));
  const planterBoxGeo = ensureAoUv(new THREE.BoxGeometry(1.5, 0.42, 1.5));
  const homePoleGeo = ensureAoUv(new THREE.CylinderGeometry(0.07, 0.1, 3.6, 10));
  const homeLanternGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.42, 8);
  const mailboxPostGeo = ensureAoUv(new THREE.CylinderGeometry(0.06, 0.06, 1.05, 6));
  const mailboxBoxGeo = ensureAoUv(new THREE.BoxGeometry(0.36, 0.28, 0.48));
  const backdropPoleGeo = ensureAoUv(new THREE.CylinderGeometry(0.08, 0.11, 4.2, 8));
  const backdropBulbGeo = new THREE.SphereGeometry(0.25, 10, 8);
  const parkPoleGeo = ensureAoUv(new THREE.CylinderGeometry(0.07, 0.1, 3.8, 8));

  geometries.push(
    flaredTrunkGeo,
    shrubWoodGeo,
    shrubLeavesGeo,
    shrubFlowersGeo,
    forestFernGeo,
    forestKnollGeo,
    forestBoulderGeo,
    leafCardGeo,
    pineBoughGeo,
    innerCrownGeo,
    distantWoodGeo,
    distantCanopyGeo,
    schoolPoleGeo,
    schoolArmGeo,
    schoolLampGeo,
    benchSeatGeo,
    benchBackGeo,
    benchLegGeo,
    planterBoxGeo,
    homePoleGeo,
    homeLanternGeo,
    mailboxPostGeo,
    mailboxBoxGeo,
    backdropPoleGeo,
    backdropBulbGeo,
    parkPoleGeo,
  );

  return {
    windUniforms,
    broadleafLushMat,
    broadleafDeepMat,
    broadleafAutumnMat,
    pineBoughMat,
    grassCardMat,
    distantCanopyMat,
    distantWoodGeo,
    distantCanopyGeo,
    broadleafArchetypes,
    pineArchetypes,
    flaredTrunkGeo,
    shrubWoodGeo,
    shrubLeavesGeo,
    shrubFlowersGeo,
    forestFernGeo,
    forestKnollGeo,
    forestBoulderGeo,
    leafCardGeo,
    pineBoughGeo,
    innerCrownGeo,
    schoolPoleGeo,
    schoolArmGeo,
    schoolLampGeo,
    benchSeatGeo,
    benchBackGeo,
    benchLegGeo,
    planterBoxGeo,
    homePoleGeo,
    homeLanternGeo,
    mailboxPostGeo,
    mailboxBoxGeo,
    backdropPoleGeo,
    backdropBulbGeo,
    parkPoleGeo,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
    },
  };
}

// ============================================================================
// REALISTIC V2 FRACTAL TREE, PINE & SHRUB ASSEMBLERS (2 Draw Calls per Tree!)
// ============================================================================

export function buildV2BroadleafTree(
  foliage: V2FoliageLibrary,
  mats: WorldMaterialLibrary,
  variant: 'lush' | 'deep' | 'autumn',
  scale = 1.0,
  castShadow = true,
): THREE.Group {
  const tree = new THREE.Group();
  const trunkMat = variant === 'lush' && Math.random() < 0.45 ? mats.barkLight : mats.barkDark;
  const leafMat =
    variant === 'autumn'
      ? foliage.broadleafAutumnMat
      : variant === 'deep'
        ? foliage.broadleafDeepMat
        : foliage.broadleafLushMat;

  const archetype =
    foliage.broadleafArchetypes[Math.floor(Math.random() * foliage.broadleafArchetypes.length)];

  // 1. Recursive fractal wood skeleton: flared root trunk + forked boughs + fine twigs (1 draw call!)
  const wood = new THREE.Mesh(archetype.woodGeo, trunkMat);
  wood.castShadow = castShadow;
  wood.receiveShadow = castShadow;
  tree.add(wood);

  // 2. Crossed Double-Billboard botanical crown anchored to terminal twigs w/ spherical normals & SSS (1 draw call!)
  const crown = new THREE.Mesh(archetype.leafGeo, leafMat);
  tree.add(crown);

  tree.rotation.y = Math.random() * Math.PI * 2;
  tree.scale.setScalar(scale);
  return tree;
}

export function buildV2PineTree(
  foliage: V2FoliageLibrary,
  mats: WorldMaterialLibrary,
  scale = 1.0,
  castShadow = true,
): THREE.Group {
  const pine = new THREE.Group();
  const archetype =
    foliage.pineArchetypes[Math.floor(Math.random() * foliage.pineArchetypes.length)];

  // 1. Tapered conifer trunk + 15 whorled drooping limbs (1 draw call!)
  const wood = new THREE.Mesh(archetype.woodGeo, mats.barkDark);
  wood.castShadow = castShadow;
  wood.receiveShadow = castShadow;
  pine.add(wood);

  // 2. Feathered Crossed Double-Billboard evergreen pine-needle sprays (1 draw call!)
  const needles = new THREE.Mesh(archetype.leafGeo, foliage.pineBoughMat);
  pine.add(needles);

  pine.rotation.y = Math.random() * Math.PI * 2;
  pine.scale.setScalar(scale);
  return pine;
}

export function buildV2Shrub(
  foliage: V2FoliageLibrary,
  mats: WorldMaterialLibrary,
  withFlowers: boolean,
  scale = 1.0,
  castShadow = true,
): THREE.Group {
  const shrub = new THREE.Group();

  // Branched woody shrub stems anchored in soil (no oval ball core!)
  const stems = new THREE.Mesh(foliage.shrubWoodGeo, mats.barkDark);
  stems.castShadow = castShadow;
  stems.receiveShadow = castShadow;
  shrub.add(stems);

  // Lush 14-cluster feathered botanical foliage canopy w/ GPU wind & SSS
  const leafMat = Math.random() < 0.35 ? foliage.broadleafDeepMat : foliage.broadleafLushMat;
  const leaves = new THREE.Mesh(foliage.shrubLeavesGeo, leafMat);
  shrub.add(leaves);

  if (withFlowers) {
    const flowerMat = mats.flowerColors[Math.floor(Math.random() * mats.flowerColors.length)];
    const blooms = new THREE.Mesh(foliage.shrubFlowersGeo, flowerMat);
    shrub.add(blooms);
  }

  shrub.rotation.y = Math.random() * Math.PI * 2;
  shrub.scale.setScalar(scale);
  return shrub;
}

// ============================================================================
// V2 REALISTIC SCENERY & BACKDROP BUILDERS (Upgrades all trees & bushes in V2!)
// ============================================================================

export function buildV2SceneryProp(
  biome: BiomeId,
  side: -1 | 1,
  mats: WorldMaterialLibrary,
  foliage: V2FoliageLibrary,
  buildings: V2BuildingLibrary,
  obsLib: V2ObstacleAssetLibrary,
): THREE.Group {
  const group = new THREE.Group();
  const r = Math.random();
  const roadFaceRotY = side === 1 ? 0 : Math.PI;

  if (biome === 'school') {
    if (r < 0.32) {
      // Compiled brick & limestone school perimeter wall with wrought-iron balusters (4 draw calls)
      const wall = instantiateCompiledBuilding(
        buildings.schoolPerimeterWall,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: mats.brickWall,
          plinthStone: mats.stoneDark,
        }),
        true,
        true,
      );
      group.add(wall);
    } else if (r < 0.56) {
      const pole = new THREE.Mesh(foliage.schoolPoleGeo, mats.darkMetal);
      pole.position.set(0, 2.2, 0);
      pole.castShadow = true;
      group.add(pole);

      const arm = new THREE.Mesh(foliage.schoolArmGeo, mats.darkMetal);
      arm.position.set(-side * 0.52, 4.35, 0);
      group.add(arm);

      const lamp = new THREE.Mesh(foliage.schoolLampGeo, mats.lampGlow);
      lamp.position.set(-side * 1.0, 4.18, 0);
      group.add(lamp);

      const seat = new THREE.Mesh(foliage.benchSeatGeo, mats.woodFence);
      seat.position.set(side * 0.48, 0.48, 1.55);
      seat.castShadow = true;
      group.add(seat);

      const backrest = new THREE.Mesh(foliage.benchBackGeo, mats.woodFence);
      backrest.position.set(side * 0.72, 0.72, 1.55);
      group.add(backrest);

      [-0.72, 0.72].forEach((bz) => {
        const leg = new THREE.Mesh(foliage.benchLegGeo, mats.darkMetal);
        leg.position.set(side * 0.48, 0.225, 1.55 + bz);
        group.add(leg);
      });
    } else if (r < 0.84) {
      // Realistic botanical sidewalk planter tree + flowering shrub
      const planter = new THREE.Mesh(foliage.planterBoxGeo, buildings.limestoneTrimMat);
      planter.position.y = 0.21;
      planter.receiveShadow = true;
      group.add(planter);

      const tree = buildV2BroadleafTree(foliage, mats, Math.random() < 0.7 ? 'lush' : 'deep', 0.92);
      tree.position.y = 0.25;
      group.add(tree);

      const shrub = buildV2Shrub(foliage, mats, true, 0.85);
      shrub.position.set(side * 0.28, 0, -1.75);
      group.add(shrub);
    } else {
      // Pre-compiled compound 2-story School Academic Wing with stone plinth, pilasters, mullions & parapet
      const arch =
        buildings.schoolAcademicWings[
          Math.floor(Math.random() * buildings.schoolAcademicWings.length)
        ];
      const wing = instantiateCompiledBuilding(
        arch,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: Math.random() < 0.65 ? mats.creamPlaster : mats.buildingTerracotta,
          wallSecondary: mats.brickWall,
          roof: Math.random() < 0.55 ? mats.roofSlate : mats.roofTile,
        }),
        true,
        true,
      );
      wing.position.set(side * 3.55, 0, 0);
      wing.rotation.y = roadFaceRotY;
      group.add(wing);
    }
  } else if (biome === 'forest') {
    if (r < 0.4) {
      // Realistic layered conifer pine + mossy forest fern shrub
      const pine = buildV2PineTree(foliage, mats, 1.02 + Math.random() * 0.22);
      group.add(pine);

      const bush = buildV2Shrub(foliage, mats, Math.random() < 0.45, 0.78);
      bush.position.set(-side * 0.55, 0, 1.45);
      group.add(bush);
    } else if (r < 0.72) {
      // Lush realistic forest oak tree with flared roots & translucent sunlit canopy
      const oak = buildV2BroadleafTree(foliage, mats, Math.random() < 0.65 ? 'lush' : 'deep', 1.08 + Math.random() * 0.18);
      group.add(oak);
    } else if (r < 0.87) {
      // Pre-sculpted gnarled rustic split-rail fence + lush flowering wildflowers
      group.add(buildV2RusticFence(mats, obsLib));
      const shrub = buildV2Shrub(foliage, mats, true, 0.85);
      shrub.position.set(-side * 0.35, 0, 0.4);
      group.add(shrub);
    } else {
      // Lush flowering woody shrub + arching woodland fern rosette + sculpted mossy boulder
      const bush = buildV2Shrub(foliage, mats, true, 1.05);
      group.add(bush);
      const fern = new THREE.Mesh(foliage.forestFernGeo, mats.foliageDeep);
      fern.position.set(side * 0.55, 0, 0.78);
      fern.rotation.y = Math.random() * Math.PI * 2;
      fern.scale.setScalar(0.82);
      group.add(fern);
      const rock = new THREE.Mesh(foliage.forestBoulderGeo, mats.stone);
      rock.scale.setScalar(0.55);
      rock.position.set(-side * 0.58, 0, -0.88);
      rock.rotation.y = Math.random() * Math.PI * 2;
      group.add(rock);
    }
  } else {
    // BIOME: HOME (Cozy neighborhood with golden-autumn & lush residential shade trees)
    if (r < 0.36) {
      // Compiled front stucco garden wall with timber gate + compound gabled/hipped residential house
      const gardenWall = instantiateCompiledBuilding(
        buildings.homeGardenWall,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: mats.creamPlaster,
          wood: mats.woodFence,
        }),
        true,
        true,
      );
      group.add(gardenWall);

      const houseArch =
        buildings.residentialHouses[Math.floor(Math.random() * buildings.residentialHouses.length)];
      const bodyMat =
        Math.random() < 0.48
          ? mats.creamPlaster
          : Math.random() < 0.5
            ? mats.buildingTerracotta
            : mats.buildingSoftBlue;
      const house = instantiateCompiledBuilding(
        houseArch,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: bodyMat,
          wallSecondary: bodyMat === mats.creamPlaster ? mats.buildingTerracotta : mats.creamPlaster,
          roof: Math.random() < 0.62 ? mats.roofTile : mats.roofSlate,
        }),
        true,
        true,
      );
      house.position.set(side * 3.85, 0, 0);
      house.rotation.y = roadFaceRotY;
      group.add(house);
    } else if (r < 0.7) {
      const tree = buildV2BroadleafTree(
        foliage,
        mats,
        Math.random() < 0.45 ? 'autumn' : 'lush',
        0.96 + Math.random() * 0.14,
      );
      group.add(tree);

      const hedge = buildV2Shrub(foliage, mats, true, 0.92);
      hedge.position.set(side * 0.45, 0, -1.55);
      group.add(hedge);
    } else {
      const pole = new THREE.Mesh(foliage.homePoleGeo, mats.darkMetal);
      pole.position.y = 1.8;
      pole.castShadow = true;
      group.add(pole);

      const lantern = new THREE.Mesh(foliage.homeLanternGeo, mats.lampGlow);
      lantern.position.y = 3.72;
      group.add(lantern);

      const post = new THREE.Mesh(foliage.mailboxPostGeo, mats.woodFence);
      post.position.set(side * 0.35, 0.525, 1.2);
      group.add(post);

      const box = new THREE.Mesh(foliage.mailboxBoxGeo, mats.brickWall);
      box.position.set(side * 0.35, 1.12, 1.2);
      box.castShadow = true;
      group.add(box);

      const bush = buildV2Shrub(foliage, mats, true, 0.9);
      bush.position.set(side * 0.42, 0, -1.35);
      group.add(bush);
    }
  }

  return group;
}

export function buildV2BackdropSceneryProp(
  biome: BiomeId,
  side: -1 | 1,
  mats: WorldMaterialLibrary,
  foliage: V2FoliageLibrary,
  buildings: V2BuildingLibrary,
): THREE.Group {
  const group = new THREE.Group();
  const r = Math.random();
  const roadFaceRotY = side === 1 ? 0 : Math.PI;

  if (biome === 'school') {
    if (r < 0.48) {
      // Pre-compiled compound multi-story urban apartment with setbacks, balconies, parapets & rooftop props
      const arch =
        buildings.urbanApartments[Math.floor(Math.random() * buildings.urbanApartments.length)];
      const paletteRoll = Math.random();
      const wallPrimary =
        paletteRoll < 0.34
          ? mats.creamPlaster
          : paletteRoll < 0.67
            ? mats.buildingSoftBlue
            : mats.buildingTerracotta;
      const wallSecondary =
        wallPrimary === mats.creamPlaster ? mats.brickWall : mats.creamPlaster;

      const apt = instantiateCompiledBuilding(
        arch,
        makeBuildingPalette(mats, buildings, {
          wallPrimary,
          wallSecondary,
          roof: Math.random() < 0.65 ? mats.roofSlate : mats.roofTile,
        }),
        false,
        true,
      );
      apt.rotation.y = roadFaceRotY;
      group.add(apt);
    } else if (r < 0.76) {
      // Realistic urban park grove with fractal trees & street lamp (far backdrop -> no shadow casting)
      for (let i = 0; i < 2; i++) {
        const ox = i === 0 ? -1.4 : 1.5;
        const oz = i === 0 ? -1.4 : 1.5;
        const tree = buildV2BroadleafTree(foliage, mats, i === 0 ? 'lush' : 'deep', 1.12, false);
        tree.position.set(ox, 0, oz);
        group.add(tree);
      }

      const pole = new THREE.Mesh(foliage.backdropPoleGeo, mats.darkMetal);
      pole.position.set(-side * 1.4, 2.1, 0);
      group.add(pole);

      const bulb = new THREE.Mesh(foliage.backdropBulbGeo, mats.lampGlow);
      bulb.position.set(-side * 1.4, 4.3, 0);
      group.add(bulb);
    } else {
      // Pre-compiled mixed-use corner café / neighborhood shop with glazed storefront & woven striped awning
      const shopArch =
        buildings.cornerShops[Math.floor(Math.random() * buildings.cornerShops.length)];
      const shop = instantiateCompiledBuilding(
        shopArch,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: Math.random() < 0.55 ? mats.brickWall : mats.buildingTerracotta,
          wallSecondary: mats.creamPlaster,
          roof: mats.roofTile,
          awning: Math.random() < 0.6 ? buildings.stripedAwningMat : buildings.stripedAwningTealMat,
        }),
        false,
        true,
      );
      shop.rotation.y = roadFaceRotY;
      group.add(shop);
    }
  } else if (biome === 'forest') {
    if (r < 0.5) {
      // Flat-skirted organic mossy woodland knoll + pines + fern undergrowth (zero oval spheres!)
      const knoll = new THREE.Mesh(foliage.forestKnollGeo, mats.hillGrass);
      knoll.scale.set(1.05, 0.85, 1.15);
      knoll.rotation.y = Math.random() * Math.PI * 2;
      knoll.receiveShadow = true;
      group.add(knoll);

      const offsets: [number, number, number][] = [
        [-1.7, -1.3, 1.15],
        [1.3, -0.3, 1.32],
        [-0.2, 1.8, 1.05],
      ];
      offsets.forEach(([ox, oz, sc]) => {
        const pine = buildV2PineTree(foliage, mats, sc, false);
        pine.position.set(ox, 0.42, oz);
        group.add(pine);
      });

      const underShrub = buildV2Shrub(foliage, mats, false, 1.15, false);
      underShrub.position.set(-side * 1.4, 0.22, 0.6);
      group.add(underShrub);
    } else if (r < 0.82) {
      // Organic rolling forest bank + broadleaf oaks + fern rosette + sculpted stratified boulder
      const knoll = new THREE.Mesh(foliage.forestKnollGeo, mats.hillGrass);
      knoll.scale.set(1.18, 1.0, 1.22);
      knoll.position.set(side * 1.0, 0, 0);
      knoll.rotation.y = Math.random() * Math.PI * 2;
      knoll.receiveShadow = true;
      group.add(knoll);

      for (const [ox, oz] of [
        [-1.2, -1.6],
        [1.1, 1.2],
      ]) {
        const oak = buildV2BroadleafTree(foliage, mats, Math.random() < 0.6 ? 'lush' : 'deep', 1.22, false);
        oak.position.set(ox, 0.52, oz);
        group.add(oak);
      }

      const rock = new THREE.Mesh(foliage.forestBoulderGeo, mats.stone);
      rock.scale.setScalar(1.15);
      rock.position.set(-side * 2.1, 0.1, 0.6);
      rock.rotation.y = Math.random() * Math.PI * 2;
      group.add(rock);

      const fern = new THREE.Mesh(foliage.forestFernGeo, mats.foliageDeep);
      fern.position.set(-side * 1.2, 0.15, -0.6);
      fern.scale.setScalar(1.2);
      group.add(fern);
    } else {
      // Pre-compiled alpine timber woodland cabin with river-stone plinth, overhanging gables & hearth chimney
      const cabinArch =
        buildings.forestCabins[Math.floor(Math.random() * buildings.forestCabins.length)];
      const cabin = instantiateCompiledBuilding(
        cabinArch,
        makeBuildingPalette(mats, buildings, {
          wood: mats.barkLight,
          wallSecondary: mats.stone,
          plinthStone: mats.stoneDark,
          roof: mats.barkDark,
          trim: mats.woodFence,
        }),
        false,
        true,
      );
      cabin.rotation.y = roadFaceRotY;
      group.add(cabin);

      const pine = buildV2PineTree(foliage, mats, 1.15, false);
      pine.position.set(-side * 1.3, 0, -3.5);
      group.add(pine);
    }
  } else {
    if (r < 0.54) {
      // Pre-compiled compound residential villa / cottage with shuttered windows, chimney & yard tree
      const houseArch =
        buildings.residentialHouses[Math.floor(Math.random() * buildings.residentialHouses.length)];
      const bodyMat =
        Math.random() < 0.45
          ? mats.creamPlaster
          : Math.random() < 0.5
            ? mats.buildingTerracotta
            : mats.buildingSoftBlue;
      const house = instantiateCompiledBuilding(
        houseArch,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: bodyMat,
          wallSecondary: bodyMat === mats.creamPlaster ? mats.brickWall : mats.creamPlaster,
          roof: Math.random() < 0.58 ? mats.roofTile : mats.roofSlate,
        }),
        false,
        true,
      );
      house.rotation.y = roadFaceRotY;
      group.add(house);

      const yardTree = buildV2BroadleafTree(
        foliage,
        mats,
        Math.random() < 0.5 ? 'autumn' : 'lush',
        1.05,
        false,
      );
      yardTree.position.set(-side * 1.6, 0, 3.8);
      group.add(yardTree);
    } else if (r < 0.82) {
      // Gentle residential park lawn knoll + autumn/lush shade trees + flowering shrub
      const knoll = new THREE.Mesh(foliage.forestKnollGeo, mats.hillGrass);
      knoll.scale.set(0.95, 0.48, 1.05);
      knoll.rotation.y = Math.random() * Math.PI * 2;
      group.add(knoll);

      for (let i = 0; i < 2; i++) {
        const ox = i === 0 ? -1.1 : 1.5;
        const oz = i === 0 ? -1.5 : 1.4;
        const tree = buildV2BroadleafTree(foliage, mats, i === 0 ? 'autumn' : 'lush', 1.1, false);
        tree.position.set(ox, 0.16, oz);
        group.add(tree);
      }

      const parkShrub = buildV2Shrub(foliage, mats, true, 0.95, false);
      parkShrub.position.set(side * 0.4, 0.12, -0.2);
      group.add(parkShrub);

      const pole = new THREE.Mesh(foliage.parkPoleGeo, mats.darkMetal);
      pole.position.set(-side * 1.6, 1.9, 0.2);
      group.add(pole);
      const lamp = new THREE.Mesh(foliage.homeLanternGeo, mats.lampGlow);
      lamp.position.set(-side * 1.6, 3.92, 0.2);
      group.add(lamp);
    } else {
      // Pre-compiled cozy neighborhood bakery / café with striped awning & recessed display bays
      const shopArch =
        buildings.cornerShops[Math.floor(Math.random() * buildings.cornerShops.length)];
      const shop = instantiateCompiledBuilding(
        shopArch,
        makeBuildingPalette(mats, buildings, {
          wallPrimary: mats.creamPlaster,
          wallSecondary: mats.buildingTerracotta,
          roof: mats.roofTile,
          awning: Math.random() < 0.5 ? buildings.stripedAwningMat : buildings.stripedAwningTealMat,
        }),
        false,
        true,
      );
      shop.rotation.y = roadFaceRotY;
      group.add(shop);
    }
  }

  return group;
}

/**
 * Enhances forest overhanging branches (`high_branch`) in V2 with feathered botanical leaf cards
 * so forest obstacles share the exact same lush realism as the surrounding trees.
 */
export function enhanceV2ForestObstacle(
  group: THREE.Group,
  kind: string,
  biome: BiomeId,
  foliage: V2FoliageLibrary,
): void {
  if (biome === 'forest' && kind === 'high_branch') {
    const spots: [number, number, number][] = [
      [-0.75, 1.56, 0.08],
      [-0.2, 1.64, -0.05],
      [0.35, 1.58, 0.06],
      [0.78, 1.52, -0.04],
    ];
    spots.forEach(([x, y, z], i) => {
      const card = new THREE.Mesh(
        foliage.leafCardGeo,
        i % 2 === 0 ? foliage.broadleafLushMat : foliage.broadleafDeepMat,
      );
      card.position.set(x, y, z);
      card.rotation.set(0.25, i * 1.1, 0.12);
      card.scale.setScalar(0.55);
      group.add(card);
    });
  }
}
