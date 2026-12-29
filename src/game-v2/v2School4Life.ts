import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WorldMaterialLibrary } from '../game/worldModels';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';
import { buildV2BroadleafTree, type V2FoliageLibrary } from './v2Foliage';

/**
 * V2 Landmark Easter Egg — 4Life School ("Berçário e Educação Infantil — A Escola da Família")
 * Models Life the bunny's real-life birthplace school using `threejs-procedural-buildings-and-cities`
 * + `threejs-procedural-materials` techniques:
 * - Stepped horizontal terracotta-cedar wood slatted upper fascia (`brise`) over dark shadow backing
 * - Beige ceramic micro-tile (`pastilha`) lower masonry facade with projecting left showcase bay
 * - Frosted showcase window framed in terracotta orange reading:
 *   "EDUCAR COM QUALIDADE, UMA RELAÇÃO DE AMOR E CARINHO!" with cute bee & hearts
 * - Royal-blue entrance canopy awning, pastel patchwork door & flanking classroom curtains
 * - Twin colorful X-braced geometric mosaic double iron gates (pink, lime, turquoise, blue triangles)
 * - Paved forecourt apron with yellow diagonal parking bay lines + lush sidewalk shade tree
 * - Prominent "4Life — Berçário e Educação Infantil — A Escola da Família" signboard +
 *   colorful faceted geometric triangle parapet ribbon + perpendicular approach corner sign
 * Pre-compiled once during V2 async loading (~10 draw calls total).
 */

export interface V2School4LifeLibrary {
  // Pre-merged architectural meshes
  tileWallGeo: THREE.BufferGeometry;
  slatsGeo: THREE.BufferGeometry;
  darkBackingGeo: THREE.BufferGeometry;
  orangeTrimGeo: THREE.BufferGeometry;
  whiteTrimGeo: THREE.BufferGeometry;
  blueAwningGeo: THREE.BufferGeometry;
  forecourtGeo: THREE.BufferGeometry;
  quoteWindowGeo: THREE.BufferGeometry;
  doorAndCurtainsGeo: THREE.BufferGeometry;
  mosaicGatesGeo: THREE.BufferGeometry;
  signboardGeo: THREE.BufferGeometry;
  cornerSignGeo: THREE.BufferGeometry;
  geoRibbonGeo: THREE.BufferGeometry;

  // Dedicated PBR materials
  tileWallMat: THREE.MeshStandardMaterial;
  slatWoodMat: THREE.MeshStandardMaterial;
  darkBackingMat: THREE.MeshStandardMaterial;
  orangeTrimMat: THREE.MeshStandardMaterial;
  whiteTrimMat: THREE.MeshStandardMaterial;
  blueAwningMat: THREE.MeshStandardMaterial;
  forecourtMat: THREE.MeshStandardMaterial;
  quoteWindowMat: THREE.MeshStandardMaterial;
  doorAndCurtainsMat: THREE.MeshStandardMaterial;
  mosaicGatesMat: THREE.MeshStandardMaterial;
  signboardMat: THREE.MeshStandardMaterial;
  geoRibbonMat: THREE.MeshStandardMaterial;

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
    throw new Error('Failed to merge V2 4Life school geometries');
  }
  return ensureAoUv(merged);
}

function makeBox(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
  g.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  return ensureAoUv(g);
}

/**
 * Creates a vertical textured panel facing `-X` (toward the street when `side = +1`)
 * with text reading left-to-right from `-Z` to `+Z` (and staying left-to-right on `side = -1`!).
 */
function makeStreetFacePanel(
  x: number,
  yCenter: number,
  zCenter: number,
  widthAlongZ: number,
  height: number,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(widthAlongZ, height);
  // Default PlaneGeometry faces +Z with +X right; rotateY(-PI/2) -> faces -X with +Z right!
  g.rotateY(-Math.PI / 2);
  g.translate(x, yCenter, zCenter);
  return ensureAoUv(g);
}

// ============================================================================
// HIGH-RESOLUTION PROCEDURAL TEXTURES FOR 4LIFE SCHOOL
// ============================================================================

function createBeigeMosaicTileTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c9bfae';
  ctx.fillRect(0, 0, size, size);

  const cols = 16;
  const rows = 32;
  const tw = size / cols;
  const th = size / rows;
  const tones = ['#d2c8b6', '#cbc1af', '#dbd2c2', '#c3b8a5', '#d6ccb9'];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = (r * 7 + c * 13 + ((r * c) % 5)) % tones.length;
      ctx.fillStyle = tones[idx];
      ctx.fillRect(c * tw + 1, r * th + 1, tw - 1.5, th - 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 2.2);
  tex.anisotropy = maxAniso;
  return tex;
}

function createForecourtParkingTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Smooth urban concrete apron
  ctx.fillStyle = '#a3a8ae';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete grain & weathering patches
  for (let i = 0; i < 450; i++) {
    const x = (Math.sin(i * 47.3) * 0.5 + 0.5) * w;
    const y = (Math.cos(i * 29.7) * 0.5 + 0.5) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(40,45,52,0.06)';
    ctx.fillRect(x, y, 8 + (i % 14), 5 + (i % 9));
  }

  // Concrete slab expansion seams
  ctx.strokeStyle = 'rgba(72,77,84,0.38)';
  ctx.lineWidth = 2;
  for (let x = 64; x < w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, h * 0.55);
  ctx.lineTo(w, h * 0.55);
  ctx.stroke();

  // Diagonal golden-yellow parking bay lines matching Photo 1!
  ctx.strokeStyle = '#e5bd3e';
  ctx.lineWidth = 6;
  for (let i = 0; i < 4; i++) {
    const sx = 155 + i * 86;
    ctx.beginPath();
    ctx.moveTo(sx, 16);
    ctx.lineTo(sx + 52, h * 0.62);
    ctx.stroke();
  }
  // Yellow front curb stripe along sidewalk edge
  ctx.fillStyle = '#d9b23a';
  ctx.fillRect(0, h - 12, w, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Paints the iconic frosted showcase window from Photo 1:
 * "EDUCAR COM QUALIDADE, UMA RELAÇÃO DE AMOR E CARINHO!" with little bee & hearts.
 */
function createQuoteWindowTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Soft frosted translucent white-silver window glass gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#eef1f4');
  grad.addColorStop(0.5, '#dfe5ea');
  grad.addColorStop(1, '#cfd7de');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Diagonal subtle window reflection sheen
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.45, 0);
  ctx.lineTo(w * 0.12, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Little hand-drawn bee + trail (left of middle line, just like Photo 1!)
  ctx.fillStyle = '#f2c738';
  ctx.beginPath();
  ctx.ellipse(98, 198, 16, 11, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#332b24';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(92, 189);
  ctx.lineTo(92, 208);
  ctx.moveTo(101, 188);
  ctx.lineTo(101, 208);
  ctx.stroke();
  ctx.fillStyle = 'rgba(180,220,248,0.8)';
  ctx.beginPath();
  ctx.ellipse(98, 183, 8, 6, 0.3, 0, Math.PI * 2);
  ctx.fill();

  // Hand-lettered friendly school motto matching Photo 1's exact blue + warm terracotta palette
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#4c80a8';
  ctx.fillText('EDUCAR COM QUALIDADE,', w * 0.52, 134);
  ctx.fillText('UMA RELAÇÃO DE', w * 0.54, 192);

  ctx.font = 'bold 38px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#d46a43';
  ctx.fillText('AMOR E CARINHO!', w * 0.52, 254);

  // Cute tiny colorful confetti hearts/swirls
  const dots: [number, number, string][] = [
    [186, 84, '#e57b52'],
    [390, 92, '#5a9ec9'],
    [422, 250, '#e57b52'],
    [118, 268, '#79bd5c'],
  ];
  for (const [dx, dy, col] of dots) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(dx, dy, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Paints the pastel patchwork entrance door + flanking baby-blue classroom curtains (atlas).
 */
function createDoorAndCurtainsTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Left half (u: 0..0.5): Pastel patchwork entrance door from Photo 1!
  const patchColors = [
    ['#54b582', '#d45a78'],
    ['#d45a78', '#68a4d6'],
    ['#68a4d6', '#a479c2'],
    ['#e68fa8', '#60b88f'],
    ['#60b88f', '#d45a78'],
  ];
  const dw = w * 0.5;
  const rows = 5;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = patchColors[r][0];
    ctx.fillRect(0, r * rh, dw * 0.5, rh);
    ctx.fillStyle = patchColors[r][1];
    ctx.fillRect(dw * 0.5, r * rh, dw * 0.5, rh);
  }
  // Subtle crisp white seam grid on door
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(dw * 0.5, 0);
  ctx.lineTo(dw * 0.5, h);
  for (let r = 1; r < rows; r++) {
    ctx.moveTo(0, r * rh);
    ctx.lineTo(dw, r * rh);
  }
  ctx.stroke();

  // Maroon curved welcome ribbon plaque across upper door
  ctx.fillStyle = '#7e2236';
  ctx.beginPath();
  ctx.roundRect(dw * 0.14, h * 0.24, dw * 0.72, 30, 12);
  ctx.fill();
  ctx.fillStyle = '#ffe9d6';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('BEM-VINDOS', dw * 0.5, h * 0.24 + 20);

  // Right half (u: 0.5..1.0): Baby-blue classroom curtain window with cute teddy bear silhouette
  const wx = w * 0.5;
  const grad = ctx.createLinearGradient(wx, 0, wx, h);
  grad.addColorStop(0, '#7eb4d8');
  grad.addColorStop(0.65, '#a8cfe8');
  grad.addColorStop(1, '#d8e8f4');
  ctx.fillStyle = grad;
  ctx.fillRect(wx, 0, w * 0.5, h);

  // Subtle vertical curtain pleats
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  for (let x = wx + 12; x < w; x += 28) {
    ctx.fillRect(x, 0, 10, h);
  }
  // Cute cream teddy bear illustration on curtain
  const bx = wx + w * 0.25;
  const by = h * 0.54;
  ctx.fillStyle = '#d4b494';
  ctx.beginPath();
  ctx.arc(bx - 24, by - 36, 13, 0, Math.PI * 2);
  ctx.arc(bx + 24, by - 36, 13, 0, Math.PI * 2);
  ctx.arc(bx, by - 16, 28, 0, Math.PI * 2);
  ctx.ellipse(bx, by + 30, 32, 36, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2e0cc';
  ctx.beginPath();
  ctx.ellipse(bx, by - 10, 14, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Paints the iconic colorful geometric X-braced stained-panel double iron gates from Photo 1!
 */
function createMosaicGatesTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b939c';
  ctx.fillRect(0, 0, w, h);

  const cols = 4;
  const rows = 4;
  const cw = w / cols;
  const ch = h / rows;

  const palette = ['#e85f78', '#38a7c7', '#56b947', '#3f8cd6'];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * cw;
      const y0 = r * ch;
      const cx = x0 + cw * 0.5;
      const cy = y0 + ch * 0.5;
      const x1 = x0 + cw;
      const y1 = y0 + ch;
      const base = (r * 3 + c * 2) % palette.length;

      // 4 crisp triangles meeting at the center of each iron pane (exact Photo 1 X-diamond mosaic!)
      const tris: [number, number, number, number, string][] = [
        [x0, y0, x1, y0, palette[base]],
        [x1, y0, x1, y1, palette[(base + 1) % 4]],
        [x1, y1, x0, y1, palette[(base + 2) % 4]],
        [x0, y1, x0, y0, palette[(base + 3) % 4]],
      ];
      for (const [ax, ay, bx, by, col] of tris) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.closePath();
        ctx.fill();
      }

      // Metallic silver-grey X mullions and pane frame
      ctx.strokeStyle = '#9aa3ad';
      ctx.lineWidth = 7;
      ctx.strokeRect(x0 + 3, y0 + 3, cw - 6, ch - 6);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.moveTo(x1, y0);
      ctx.lineTo(x0, y1);
      ctx.stroke();
    }
  }

  // Heavy double-gate central vertical split stile
  ctx.fillStyle = '#7b838c';
  ctx.fillRect(w * 0.5 - 6, 0, 12, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Paints the iconic "4Life — Berçário e Educação Infantil — A Escola da Família" signboard
 * faithfully matching Photo 2 with crisp typography, arched subtitle, interlocking emblem,
 * and vibrant multicolor hand-lettered "4Life" logo!
 */
function create4LifeSignboardTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 680;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Soft architectural off-white / pearl-grey signboard face matching Photo 2
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, '#e8ebee');
  bgGrad.addColorStop(0.55, '#dfe3e7');
  bgGrad.addColorStop(1, '#d3d8dd');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle metallic frame inset
  ctx.strokeStyle = '#aeb6bf';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // 1. Arched uppercase header: "BERÇÁRIO E EDUCAÇÃO INFANTIL"
  const headerText = 'BERÇÁRIO E EDUCAÇÃO INFANTIL';
  ctx.save();
  ctx.font = 'bold 34px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#4e6375';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const arcCenterX = w * 0.5;
  const arcCenterY = 470;
  const arcRadius = 385;
  const totalAngle = 1.08;
  for (let i = 0; i < headerText.length; i++) {
    const frac = headerText.length > 1 ? i / (headerText.length - 1) - 0.5 : 0;
    const angle = -Math.PI / 2 + frac * totalAngle;
    ctx.save();
    ctx.translate(arcCenterX + Math.cos(angle) * arcRadius, arcCenterY + Math.sin(angle) * arcRadius);
    ctx.rotate(angle + Math.PI / 2);
    ctx.fillText(headerText[i], 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // 2. Iconic colorful interlocking square-ribbon emblem above "4Life"
  ctx.save();
  ctx.translate(w * 0.5, 194);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 16;
  // Soft drop shadow
  ctx.shadowColor = 'rgba(0,0,0,0.22)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;

  // Green left-upward corner
  ctx.strokeStyle = '#6bb446';
  ctx.beginPath();
  ctx.moveTo(-42, 34);
  ctx.lineTo(-42, -32);
  ctx.lineTo(14, -4);
  ctx.stroke();

  // Blue diagonal ribbon
  ctx.strokeStyle = '#3a7bd5';
  ctx.beginPath();
  ctx.moveTo(-36, 38);
  ctx.lineTo(36, -34);
  ctx.stroke();

  // Warm orange-yellow right corner
  ctx.strokeStyle = '#efb32c';
  ctx.beginPath();
  ctx.moveTo(-12, -26);
  ctx.lineTo(42, -38);
  ctx.lineTo(42, 32);
  ctx.lineTo(6, 12);
  ctx.stroke();
  ctx.restore();

  // 3. Big joyful multicolor hand-lettered "4Life" logo!
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.26)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 4;
  ctx.shadowOffsetY = 8;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  const letters: { ch: string; x: number; y: number; color: string; rot: number; font: string }[] = [
    { ch: '4', x: 256, y: 392, color: '#ef7347', rot: -0.04, font: 'italic 900 228px Georgia, "Times New Roman", serif' },
    { ch: 'L', x: 422, y: 396, color: '#3979d2', rot: -0.05, font: 'italic 900 236px Georgia, "Times New Roman", serif' },
    { ch: 'i', x: 548, y: 404, color: '#6cb647', rot: 0.03, font: 'italic 900 218px Georgia, "Times New Roman", serif' },
    { ch: 'f', x: 648, y: 410, color: '#eab92e', rot: 0.05, font: 'italic 900 228px Georgia, "Times New Roman", serif' },
    { ch: 'e', x: 766, y: 406, color: '#e66356', rot: -0.03, font: 'italic 900 216px Georgia, "Times New Roman", serif' },
  ];

  for (const l of letters) {
    ctx.save();
    ctx.translate(l.x, l.y);
    ctx.rotate(l.rot);
    ctx.font = l.font;
    // Crisp soft highlight edge + rich saturated letter fill
    ctx.fillStyle = l.color;
    ctx.fillText(l.ch, 0, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.strokeText(l.ch, 0, 0);
    ctx.restore();
  }
  ctx.restore();

  // 4. Crisp charcoal subtitle: "A Escola da Família"
  ctx.save();
  ctx.font = 'bold 58px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.fillStyle = '#434a52';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('A Escola da Família', w * 0.5, 596);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Paints Photo 2's iconic colorful faceted geometric triangle ribbon fascia!
 */
function createGeometricRibbonTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const colors = ['#2b66b8', '#469447', '#f0a63a', '#d14b3c', '#2b66b8', '#469447', '#f0a63a', '#2b66b8'];
  const segs = 10;
  const sw = w / segs;

  ctx.fillStyle = '#2b66b8';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < segs; i++) {
    const x0 = i * sw;
    const x1 = x0 + sw;
    const mid = x0 + sw * (0.45 + (i % 2) * 0.15);

    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.moveTo(x0, h);
    ctx.lineTo(mid, 0);
    ctx.lineTo(x1, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = colors[(i + 2) % colors.length];
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(mid, 0);
    ctx.lineTo(x0, h);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

// ============================================================================
// PRE-COMPILED 4LIFE SCHOOL LIBRARY BUILDER
// ============================================================================

export function createV2School4LifeLibrary(
  v2Tex: V2ProceduralTextureSet,
  maxAniso: number,
): V2School4LifeLibrary {
  const aniso = Math.min(8, Math.max(1, maxAniso));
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

  const tileTex = createBeigeMosaicTileTexture(aniso);
  const forecourtTex = createForecourtParkingTexture(aniso);
  const quoteTex = createQuoteWindowTexture(aniso);
  const doorCurtainTex = createDoorAndCurtainsTexture(aniso);
  const gatesTex = createMosaicGatesTexture(aniso);
  const signTex = create4LifeSignboardTexture(aniso);
  const ribbonTex = createGeometricRibbonTexture(aniso);
  textures.push(tileTex, forecourtTex, quoteTex, doorCurtainTex, gatesTex, signTex, ribbonTex);

  // 1. Materials
  const tileWallMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tileTex,
      bumpMap: v2Tex.brick.bumpMap,
      bumpScale: 0.025,
      roughness: 0.82,
      metalness: 0.04,
      envMapIntensity: 1.05,
    }),
  );

  // Warm terracotta-cedar slatted fascia (`brise`) matching Photo 1
  const slatWoodMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b4d2a,
      map: v2Tex.bark.albedoDetail,
      bumpMap: v2Tex.bark.bumpMap,
      bumpScale: 0.022,
      roughness: 0.62,
      metalness: 0.14,
      envMapIntensity: 1.15,
    }),
  );

  const darkBackingMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e1917,
      roughness: 0.9,
      metalness: 0.1,
    }),
  );

  const orangeTrimMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xc25b2d,
      roughness: 0.48,
      metalness: 0.12,
      envMapIntensity: 1.15,
    }),
  );

  const whiteTrimMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0f2f4,
      roughness: 0.56,
      metalness: 0.05,
      envMapIntensity: 1.1,
    }),
  );

  const blueAwningMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x20479e,
      roughness: 0.52,
      metalness: 0.08,
      envMapIntensity: 1.2,
    }),
  );

  const forecourtMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: forecourtTex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.95,
    }),
  );

  const quoteWindowMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: quoteTex,
      roughness: 0.24,
      metalness: 0.08,
      envMapIntensity: 1.35,
    }),
  );

  const doorAndCurtainsMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: doorCurtainTex,
      roughness: 0.46,
      metalness: 0.06,
      envMapIntensity: 1.15,
    }),
  );

  const mosaicGatesMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gatesTex,
      roughness: 0.36,
      metalness: 0.32,
      envMapIntensity: 1.35,
    }),
  );

  const signboardMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: signTex,
      emissive: 0xffffff,
      emissiveMap: signTex,
      emissiveIntensity: 0.18, // Gently self-lit so "4Life" stays legible even at sunset/night!
      roughness: 0.4,
      metalness: 0.04,
      envMapIntensity: 1.15,
    }),
  );

  const geoRibbonMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ribbonTex,
      roughness: 0.44,
      metalness: 0.06,
      envMapIntensity: 1.1,
    }),
  );

  // 2. Pre-compiled 3D Architectural Geometries (local -X faces road, Z runs -6.2..+6.2)
  // A. Beige tiled masonry shell (left projecting showcase bay + recessed main classroom wing)
  const tileWallGeo = regGeo(
    mergeCleanParts([
      // Projecting left room with frosted motto window
      makeBox(-0.45, 0.0, -6.0, 3.8, 2.85, -2.55),
      // Recessed main classroom & gate wing
      makeBox(0.35, 0.0, -2.55, 3.8, 2.85, 6.0),
      // Right-hand side boundary pier
      makeBox(-0.25, 0.0, 5.45, 0.55, 2.85, 6.0),
      // Upper main structural box behind slats & rooftop parapet
      makeBox(0.55, 2.85, -5.85, 3.8, 4.45, 5.85),
    ]),
  );

  // B. Recessed dark shadow backing behind horizontal wood louvers
  const darkBackingGeo = regGeo(
    mergeCleanParts([
      makeBox(-0.52, 2.8, -6.08, 3.72, 4.92, -2.48),
      makeBox(-0.18, 2.8, -2.48, 3.72, 4.22, 6.08),
    ]),
  );

  // C. Signature horizontal terracotta-cedar wood louver slats (`brise` — Photo 1!)
  const slatParts: THREE.BufferGeometry[] = [];
  // Taller left stepped slatted bay (10 crisp horizontal louvers)
  for (let i = 0; i < 10; i++) {
    const y0 = 2.84 + i * 0.205;
    slatParts.push(makeBox(-0.62, y0, -6.14, -0.48, y0 + 0.135, -2.45));
    // Wrap slat cleanly along left side edge
    slatParts.push(makeBox(-0.62, y0, -6.14, 1.8, y0 + 0.135, -6.04));
  }
  // Longer lower-stepped main slatted fascia across entrance & gates (7 crisp horizontal louvers)
  for (let i = 0; i < 7; i++) {
    const y0 = 2.84 + i * 0.195;
    slatParts.push(makeBox(-0.28, y0, -2.46, -0.14, y0 + 0.13, 6.14));
    // Wrap slat along right side edge
    slatParts.push(makeBox(-0.28, y0, 6.04, 1.8, y0 + 0.13, 6.14));
  }
  const slatsGeo = regGeo(mergeCleanParts(slatParts));
  slatParts.forEach((g) => g.dispose());

  // D. Warm orange window frames (around left frosted quote window + 2 classroom windows)
  const makeWindowFrame = (
    x: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    t = 0.09,
  ): THREE.BufferGeometry[] => [
    makeBox(x - 0.08, y1 - t, z0, x + 0.04, y1, z1), // top
    makeBox(x - 0.08, y0, z0, x + 0.04, y0 + t, z1), // bottom
    makeBox(x - 0.08, y0, z0, x + 0.04, y1, z0 + t), // left
    makeBox(x - 0.08, y0, z1 - t, x + 0.04, y1, z1), // right
  ];

  const orangeTrimParts: THREE.BufferGeometry[] = [
    ...makeWindowFrame(-0.46, 0.45, 2.38, -5.65, -2.9, 0.11), // Left large quote window
    ...makeWindowFrame(0.34, 0.72, 2.34, -2.35, -1.62, 0.08), // Left of door window
    ...makeWindowFrame(0.34, 0.72, 2.34, 0.15, 1.02, 0.08),   // Right of door window
  ];
  const orangeTrimGeo = regGeo(mergeCleanParts(orangeTrimParts));
  orangeTrimParts.forEach((g) => g.dispose());

  // E. Crisp white door jambs, signboard frame housing, and corner totem sign pole/frame
  const whiteTrimParts: THREE.BufferGeometry[] = [
    // Entrance door white side jambs
    makeBox(0.24, 0.04, -1.48, 0.42, 2.36, -1.32),
    makeBox(0.24, 0.04, -0.34, 0.42, 2.36, -0.18),
    // Main rooftop 4Life signboard backing slab & crisp border housing
    makeBox(-0.22, 4.46, -2.35, 0.18, 7.66, 3.25),
    // Corner sidewalk approach sign post & housing (double-sided facing +/-Z so approaching players spot "4Life" from far away!)
    makeBox(-1.95, 0.04, 5.55, -1.78, 3.35, 5.72),
    makeBox(-2.15, 2.15, 5.56, -0.25, 3.45, 5.71),
  ];
  const whiteTrimGeo = regGeo(mergeCleanParts(whiteTrimParts));
  whiteTrimParts.forEach((g) => g.dispose());

  // F. Royal-blue entrance canopy awning + right-side accent door panel (Photo 1!)
  const blueAwningGeo = regGeo(
    mergeCleanParts([
      makeBox(-0.18, 2.32, -1.52, 0.44, 2.74, -0.14),
      makeBox(0.32, 0.04, 5.95, 0.48, 2.75, 6.08),
    ]),
  );

  // G. Paved forecourt parking apron with yellow diagonal parking bay lines
  const forecourtGeo = new THREE.PlaneGeometry(12.6, 3.1);
  forecourtGeo.rotateX(-Math.PI / 2);
  forecourtGeo.rotateY(Math.PI / 2);
  forecourtGeo.translate(-1.1, 0.045, 0);
  regGeo(ensureAoUv(forecourtGeo));

  // H. Left frosted quote showcase window plane ("EDUCAR COM QUALIDADE...")
  const quoteWindowGeo = regGeo(makeStreetFacePanel(-0.48, 1.415, -4.275, 2.58, 1.76));

  // I. Pastel patchwork door + flanking teddy-bear curtain windows (UV-mapped cleanly to atlas halves!)
  const makeAtlasPanel = (
    x: number,
    yCenter: number,
    zCenter: number,
    wZ: number,
    h: number,
    u0: number,
    u1: number,
  ): THREE.BufferGeometry => {
    const g = makeStreetFacePanel(x, yCenter, zCenter, wZ, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, THREE.MathUtils.lerp(u0, u1, uv.getX(i)));
    }
    uv.needsUpdate = true;
    return g;
  };

  const doorCurtainParts = [
    makeAtlasPanel(0.31, 1.18, -0.83, 0.98, 2.28, 0.0, 0.5),  // Pastel patchwork door
    makeAtlasPanel(0.31, 1.53, -1.985, 0.62, 1.48, 0.5, 1.0), // Left classroom window
    makeAtlasPanel(0.31, 1.53, 0.585, 0.74, 1.48, 0.5, 1.0),  // Right classroom window
  ];
  const doorAndCurtainsGeo = regGeo(mergeCleanParts(doorCurtainParts));
  doorCurtainParts.forEach((g) => g.dispose());

  // J. Twin colorful X-braced diamond mosaic double iron gates (Photo 1 right half!)
  const gateParts = [
    makeStreetFacePanel(0.31, 1.24, 2.65, 1.88, 2.38),
    makeStreetFacePanel(0.31, 1.24, 4.55, 1.82, 2.38),
  ];
  const mosaicGatesGeo = regGeo(mergeCleanParts(gateParts));
  gateParts.forEach((g) => g.dispose());

  // K. Giant Iconic "4Life — Berçário e Educação Infantil — A Escola da Família" Main Rooftop Signboard
  const signboardGeo = regGeo(makeStreetFacePanel(-0.24, 6.06, 0.45, 5.42, 3.04));

  // L. Double-sided perpendicular corner "4Life" sidewalk sign facing BOTH +Z and -Z so players
  //    immediately read "4Life — A Escola da Família" from 40m away as they approach on EITHER side!
  const cornerFront = new THREE.PlaneGeometry(1.78, 1.18);
  cornerFront.translate(-1.2, 2.8, 5.73);
  const cornerBack = new THREE.PlaneGeometry(1.78, 1.18);
  cornerBack.rotateY(Math.PI);
  cornerBack.translate(-1.2, 2.8, 5.54);
  const cornerSignGeo = regGeo(mergeCleanParts([cornerFront, cornerBack]));
  cornerFront.dispose();
  cornerBack.dispose();

  // M. Photo 2's colorful geometric triangle fascia band crowning the transition beneath the 4Life billboard!
  const geoRibbonGeo = regGeo(makeStreetFacePanel(-0.25, 4.35, 1.82, 8.48, 0.44));

  return {
    tileWallGeo,
    slatsGeo,
    darkBackingGeo,
    orangeTrimGeo,
    whiteTrimGeo,
    blueAwningGeo,
    forecourtGeo,
    quoteWindowGeo,
    doorAndCurtainsGeo,
    mosaicGatesGeo,
    signboardGeo,
    cornerSignGeo,
    geoRibbonGeo,
    tileWallMat,
    slatWoodMat,
    darkBackingMat,
    orangeTrimMat,
    whiteTrimMat,
    blueAwningMat,
    forecourtMat,
    quoteWindowMat,
    doorAndCurtainsMat,
    mosaicGatesMat,
    signboardMat,
    geoRibbonMat,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Instantiates the 4Life School Easter Egg Landmark facing the street cleanly on either side
 * of the city road (`side = -1` left, `side = +1` right), complete with its leafy sidewalk tree!
 */
export function buildV2School4LifeLandmark(
  side: -1 | 1,
  lib: V2School4LifeLibrary,
  mats: WorldMaterialLibrary,
  foliage: V2FoliageLibrary,
): THREE.Group {
  const group = new THREE.Group();
  const building = new THREE.Group();

  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow = false,
    receiveShadow = true,
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    building.add(m);
  };

  addPart(lib.tileWallGeo, lib.tileWallMat, true, true);
  addPart(lib.darkBackingGeo, lib.darkBackingMat, false, false);
  addPart(lib.slatsGeo, lib.slatWoodMat, true, true);
  addPart(lib.orangeTrimGeo, lib.orangeTrimMat, false, true);
  addPart(lib.whiteTrimGeo, lib.whiteTrimMat, true, true);
  addPart(lib.blueAwningGeo, lib.blueAwningMat, true, true);
  addPart(lib.forecourtGeo, lib.forecourtMat, false, true);
  addPart(lib.quoteWindowGeo, lib.quoteWindowMat, false, false);
  addPart(lib.doorAndCurtainsGeo, lib.doorAndCurtainsMat, false, false);
  addPart(lib.mosaicGatesGeo, lib.mosaicGatesMat, false, false);
  addPart(lib.signboardGeo, lib.signboardMat, false, false);
  addPart(lib.cornerSignGeo, lib.signboardMat, false, false);
  addPart(lib.geoRibbonGeo, lib.geoRibbonMat, false, false);

  // Leafy sidewalk shade tree right beside the right edge of the forecourt (just like Photo 1!)
  const streetTree = buildV2BroadleafTree(foliage, mats, 'lush', 0.96, true);
  streetTree.position.set(-1.95, 0, 4.15);
  building.add(streetTree);

  // Align street-facing `-X` facade directly toward the road (`x = 0`) on BOTH sides
  building.position.set(side * 2.15, 0, 0);
  building.rotation.y = side === 1 ? 0 : Math.PI;
  group.add(building);

  return group;
}
