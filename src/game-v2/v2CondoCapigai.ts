import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 Landmark Easter Egg — Residencial Capigai nº 45 (Life the bunny's home condominium)
 * Models the real-life condo facade from the reference photograph using procedural architecture
 * (`threejs-procedural-buildings-and-cities` + `threejs-procedural-materials`):
 * - Warm sandy-beige textured stucco (`grafiato`) front wall, pillars & 2-story townhouse tower
 *   with crisp horizontal white architectural reveal grooves (`frisos brancos`) and white corner pilasters
 * - Continuous bright white pitched overhang canopy (`marquise`) spanning the full facade
 * - Wide white horizontal-slat automatic garage gate with "PROIBIDO (E) Estacionar" plaque
 * - Mid-wall open white horizontal-slat fence over solid stucco base with 5 louvered utility meter boxes,
 *   recessed X-braced white trash door with "LIXO AQUI" sign, black iron mailbox & blue/red "VENDE" sign
 * - Right entrance pillar with frosted pale-green glass "Residencial Capigai nº 45" nameplate on
 *   stainless standoffs, intercom keypad, and matching white slatted pedestrian gate
 * - Sloped dark-charcoal asphalt driveway apron + perpendicular corner address blade sign for clear
 *   long-distance readability on both sides of the street
 * Pre-compiled once during V2 async loading (~12 draw calls total).
 */

export interface V2CondoCapigaiLibrary {
  stuccoWallGeo: THREE.BufferGeometry;
  whiteMetalGeo: THREE.BufferGeometry;
  whiteCanopyGeo: THREE.BufferGeometry;
  darkInteriorGeo: THREE.BufferGeometry;
  darkMetalGeo: THREE.BufferGeometry;
  drivewayGeo: THREE.BufferGeometry;
  roofTileGeo: THREE.BufferGeometry;
  plaqueGeo: THREE.BufferGeometry;
  cornerBladeGeo: THREE.BufferGeometry;
  detailsAtlasGeo: THREE.BufferGeometry;

  stuccoMat: THREE.MeshStandardMaterial;
  whiteMetalMat: THREE.MeshStandardMaterial;
  whiteCanopyMat: THREE.MeshStandardMaterial;
  darkInteriorMat: THREE.MeshStandardMaterial;
  darkMetalMat: THREE.MeshStandardMaterial;
  drivewayMat: THREE.MeshStandardMaterial;
  roofTileMat: THREE.MeshStandardMaterial;
  plaqueMat: THREE.MeshStandardMaterial;
  detailsAtlasMat: THREE.MeshStandardMaterial;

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
    throw new Error('Failed to merge V2 Condo Capigai geometries');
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
  const w = Math.max(0.01, x1 - x0);
  const h = Math.max(0.01, y1 - y0);
  const d = Math.max(0.01, z1 - z0);
  const geo = new THREE.BoxGeometry(w, h, d);
  geo.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
  return geo;
}

/**
 * Street-facing panel on the `-X` side of the condo (normal pointing `-X`, facing road).
 * UV `u=0..1` maps left-to-right when standing on the street facing the facade (`-Z -> +Z`).
 */
function makeStreetFacePanel(
  x: number,
  centerY: number,
  centerZ: number,
  widthZ: number,
  heightY: number,
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 1,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(widthZ, heightY);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u0 + u * (u1 - u0), v0 + v * (v1 - v0));
  }
  geo.rotateY(-Math.PI / 2);
  geo.translate(x, centerY, centerZ);
  return geo;
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES MATCHING THE CONDO PHOTOGRAPH
// ============================================================================

/** Textured sandy-beige Brazilian `grafiato` stucco wall with crisp white reveal grooves */
function createStuccoTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c4b195';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle vertical grafiato trowel plaster striations + fine aggregate grain
  for (let y = 0; y < 512; y += 2) {
    for (let x = 0; x < 512; x += 3) {
      const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const n = h - Math.floor(h);
      const streak = Math.sin(x * 0.42 + n * 1.4) * 0.5 + 0.5;
      const delta = (n - 0.5) * 14 + (streak - 0.5) * 6;
      const r = Math.min(255, Math.max(0, Math.round(196 + delta)));
      const g = Math.min(255, Math.max(0, Math.round(177 + delta)));
      const b = Math.min(255, Math.max(0, Math.round(149 + delta)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 3, 2);
    }
  }

  // Soft rain-wash weathering gradient near bottom/top edges
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, 'rgba(70, 58, 42, 0.08)');
  grad.addColorStop(0.5, 'rgba(255, 250, 240, 0.03)');
  grad.addColorStop(1, 'rgba(65, 56, 44, 0.14)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.0);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/** Dark charcoal weathered asphalt/stone driveway sidewalk apron */
function createDrivewayTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#4c5157';
  ctx.fillRect(0, 0, 512, 512);

  // Mineral aggregate speckle + tire track patina
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const shade = 58 + Math.floor(Math.random() * 44);
    ctx.fillStyle = `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.55)`;
    ctx.fillRect(x, y, 2.2, 2.2);
  }

  // Subtle concrete/asphalt expansion seams & curb edge highlight
  ctx.strokeStyle = 'rgba(30, 34, 38, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  const curbGrad = ctx.createLinearGradient(0, 0, 0, 60);
  curbGrad.addColorStop(0, 'rgba(215, 212, 206, 0.35)');
  curbGrad.addColorStop(1, 'rgba(215, 212, 206, 0)');
  ctx.fillStyle = curbGrad;
  ctx.fillRect(0, 0, 512, 60);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.0);
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/**
 * Iconic frosted pale-green glass condo nameplate:
 * "Residencial / Capigai / nº 45" with 4 stainless corner standoffs!
 */
function createCapigaiPlaqueTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Frosted pale sage-green tempered glass plate
  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#c8d7c5');
  bg.addColorStop(0.45, '#b6c9b4');
  bg.addColorStop(1, '#9fb69e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle frosted glass diagonal sheen
  const sheen = ctx.createLinearGradient(0, 0, 512, 240);
  sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
  sheen.addColorStop(0.5, 'rgba(255,255,255,0.04)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  // Beveled glass border
  ctx.strokeStyle = 'rgba(240, 250, 240, 0.75)';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 492);

  // 4 brushed stainless steel corner standoff bolts
  const bolts: [number, number][] = [
    [42, 42],
    [470, 42],
    [42, 470],
    [470, 470],
  ];
  for (const [bx, by] of bolts) {
    ctx.fillStyle = 'rgba(40, 52, 42, 0.35)';
    ctx.beginPath();
    ctx.arc(bx + 3, by + 4, 15, 0, Math.PI * 2);
    ctx.fill();

    const metal = ctx.createRadialGradient(bx - 4, by - 4, 2, bx, by, 14);
    metal.addColorStop(0, '#ffffff');
    metal.addColorStop(0.55, '#b8c0c4');
    metal.addColorStop(1, '#5d666b');
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.arc(bx, by, 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Elegant italic serif lettering matching the photograph
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5d645a';
  ctx.font = 'italic 600 72px "Georgia", "Times New Roman", serif';
  ctx.fillText('Residencial', 256, 132);

  ctx.font = 'italic 700 84px "Georgia", "Times New Roman", serif';
  ctx.fillText('Capigai', 256, 250);

  // Dark olive-charcoal oval badge containing "nº 45"
  ctx.fillStyle = '#4e554d';
  ctx.beginPath();
  ctx.ellipse(256, 372, 108, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(235, 245, 235, 0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#eef4ec';
  ctx.font = '700 50px "Georgia", "Times New Roman", serif';
  ctx.fillText('nº 45', 256, 375);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/**
 * Packed 2x2 high-resolution detail texture atlas for the facade's signature signs & fixtures:
 * - Top-Left  (u: 0..0.5, v: 0.5..1.0): Blue/white/red "VENDE" real estate sign
 * - Top-Right (u: 0.5..1.0, v: 0.5..1.0): "PROIBIDO (E) Estacionar" garage gate plaque
 * - Bot-Left  (u: 0..0.5, v: 0..0.5): Louvered white utility meter cabinet door (slotted grille + latch)
 * - Bot-Right (u: 0.5..1.0, v: 0..0.5): Red/white "LIXO AQUI" sign + intercom panel (split horizontally)
 */
function createDetailsAtlasTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f2f2f0';
  ctx.fillRect(0, 0, 1024, 1024);

  // --- QUADRANT 1: TOP-LEFT (0..512, 0..512) -> "VENDE" Sign (UV v: 0.5..1.0) ---
  ctx.fillStyle = '#0d47a1';
  ctx.fillRect(10, 10, 492, 492);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 484, 484);

  // Small blue emblem circle at top
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(256, 72, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0d47a1';
  ctx.beginPath();
  ctx.moveTo(256, 46);
  ctx.lineTo(278, 86);
  ctx.lineTo(234, 86);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Inter", "Arial", sans-serif';
  ctx.fillText('MIRANTTE', 256, 144);
  ctx.font = '600 18px "Inter", "Arial", sans-serif';
  ctx.fillStyle = '#dbeafe';
  ctx.fillText('IMÓVEIS • RESIDENCIAL', 256, 178);

  // White middle banner with bold red "VENDE"
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(24, 204, 464, 146);
  ctx.fillStyle = '#dc2626';
  ctx.font = '900 112px "Arial Black", "Impact", sans-serif';
  ctx.fillText('VENDE', 256, 282);

  // Lower blue phone strip
  ctx.fillStyle = '#1565c0';
  ctx.fillRect(24, 362, 464, 126);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 44px "Inter", "Arial", sans-serif';
  ctx.fillText('94242-8126', 256, 404);
  ctx.fillText('2997-7900', 256, 456);

  // --- QUADRANT 2: TOP-RIGHT (512..1024, 0..512) -> "PROIBIDO (E) Estacionar" ---
  ctx.fillStyle = '#f8f6ef';
  ctx.fillRect(524, 14, 486, 484);
  ctx.strokeStyle = '#9b2226';
  ctx.lineWidth = 10;
  ctx.strokeRect(536, 26, 462, 460);

  // Red "PROIBIDO" header
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(560, 48, 414, 78);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px "Arial Black", sans-serif';
  ctx.fillText('PROIBIDO', 768, 90);

  // Bold "E" inside red prohibition circle with diagonal slash
  ctx.fillStyle = '#1e1e1e';
  ctx.font = '900 165px "Arial Black", sans-serif';
  ctx.fillText('E', 768, 274);

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.arc(768, 270, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(690, 192);
  ctx.lineTo(846, 348);
  ctx.stroke();

  ctx.fillStyle = '#1f2937';
  ctx.font = '800 52px "Inter", "Arial", sans-serif';
  ctx.fillText('Estacionar', 768, 434);

  // --- QUADRANT 3: BOTTOM-LEFT (0..512, 512..1024) -> White Louvered Utility Meter Box ---
  ctx.fillStyle = '#ecebe7';
  ctx.fillRect(0, 512, 512, 512);
  ctx.strokeStyle = '#b4b0a8';
  ctx.lineWidth = 14;
  ctx.strokeRect(18, 530, 476, 476);

  // Inner door seam
  ctx.strokeStyle = '#c9c6be';
  ctx.lineWidth = 6;
  ctx.strokeRect(42, 554, 428, 428);

  // Dark slotted ventilation louvers in upper-left half (just like photo!)
  ctx.fillStyle = '#2d3338';
  for (let row = 0; row < 10; row++) {
    const ly = 594 + row * 19;
    for (let col = 0; col < 10; col++) {
      const lx = 78 + col * 24;
      ctx.fillRect(lx, ly, 15, 11);
    }
  }
  // Small dark keyhole / latch on right edge + embossed inspection circle
  ctx.fillStyle = '#555b60';
  ctx.beginPath();
  ctx.arc(426, 768, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d2cfc7';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(256, 892, 42, 0, Math.PI * 2);
  ctx.stroke();

  // --- QUADRANT 4: BOTTOM-RIGHT (512..1024, 512..1024) -> Top half "LIXO AQUI" / Bot half Intercom ---
  // Top half (y: 512..768 -> UV v: 0.25..0.5) = Red "LIXO AQUI" sign
  ctx.fillStyle = '#c81e2b';
  ctx.fillRect(524, 524, 488, 232);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(536, 536, 464, 208);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px "Arial Black", sans-serif';
  ctx.fillText('LIXO', 768, 604);
  ctx.font = '800 50px "Inter", "Arial", sans-serif';
  ctx.fillText('▼ AQUI ▼', 768, 692);

  // Bottom half (y: 768..1024 -> UV v: 0.0..0.25) = Stainless steel condo intercom keypad
  const steelGrad = ctx.createLinearGradient(512, 768, 1024, 1024);
  steelGrad.addColorStop(0, '#cfd5da');
  steelGrad.addColorStop(0.5, '#9ea6ad');
  steelGrad.addColorStop(1, '#7a8288');
  ctx.fillStyle = steelGrad;
  ctx.fillRect(524, 780, 488, 232);
  ctx.strokeStyle = '#474f56';
  ctx.lineWidth = 10;
  ctx.strokeRect(536, 792, 464, 208);

  // Speaker grille dots on left, keypad buttons on right
  ctx.fillStyle = '#262b30';
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.beginPath();
      ctx.arc(606 + c * 28, 834 + r * 28, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#1f2428';
  ctx.fillRect(748, 818, 214, 156);
  ctx.fillStyle = '#e5e7eb';
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillRect(768 + c * 62, 832 + r * 34, 44, 22);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  return tex;
}

/**
 * Pre-compiles the entire Residencial Capigai nº 45 landmark library once during V2 async load.
 */
export function createV2CondoCapigaiLibrary(
  v2Tex: V2ProceduralTextureSet,
  maxAniso: number,
): V2CondoCapigaiLibrary {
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
  const regTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  // --- Procedural PBR Materials ---
  const stuccoTex = regTex(createStuccoTexture(maxAniso));
  const drivewayTex = regTex(createDrivewayTexture(maxAniso));
  const plaqueTex = regTex(createCapigaiPlaqueTexture(maxAniso));
  const detailsTex = regTex(createDetailsAtlasTexture(maxAniso));

  const stuccoMat = regMat(
    new THREE.MeshStandardMaterial({
      map: stuccoTex,
      normalMap: v2Tex.stone.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: v2Tex.stone.roughnessMap,
      aoMap: v2Tex.stone.aoMap,
      aoMapIntensity: 0.5,
      color: 0xf4eee4,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const whiteMetalMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5f6f3,
      roughness: 0.36,
      metalness: 0.24,
    }),
  );

  const whiteCanopyMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfafbfa,
      roughness: 0.22,
      metalness: 0.12,
    }),
  );

  const darkInteriorMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x30363b,
      roughness: 0.92,
      metalness: 0.04,
    }),
  );

  const darkMetalMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2226,
      roughness: 0.38,
      metalness: 0.62,
    }),
  );

  const drivewayMat = regMat(
    new THREE.MeshStandardMaterial({
      map: drivewayTex,
      normalMap: v2Tex.stone.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  const roofTileMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xb65c3a,
      normalMap: v2Tex.brick.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.76,
      metalness: 0.04,
    }),
  );

  const plaqueMat = regMat(
    new THREE.MeshStandardMaterial({
      map: plaqueTex,
      roughness: 0.22,
      metalness: 0.14,
      emissive: 0xdff0dc,
      emissiveMap: plaqueTex,
      emissiveIntensity: 0.16,
    }),
  );

  const detailsAtlasMat = regMat(
    new THREE.MeshStandardMaterial({
      map: detailsTex,
      roughness: 0.36,
      metalness: 0.08,
      emissive: 0xffffff,
      emissiveMap: detailsTex,
      emissiveIntensity: 0.08,
    }),
  );

  // ==========================================================================
  // ARCHITECTURAL GEOMETRY (Local Space: -X faces street, Z spans -5.9..+5.9)
  // ==========================================================================

  // A. Warm Sandy-Beige Stucco Walls, Pillars & Rising 2-Story Townhouse Tower
  const stuccoParts: THREE.BufferGeometry[] = [
    // Front perimeter pillars & lower solid mid-wall
    makeBox(0.0, 0.0, -5.9, 0.48, 2.92, -5.42), // Far-left pillar
    makeBox(0.0, 0.0, -1.46, 0.48, 2.92, -0.88), // Center-left pillar
    makeBox(0.0, 0.0, -0.88, 0.46, 1.50, 3.66), // Mid-section lower solid wall
    makeBox(0.0, 0.0, 3.66, 0.48, 2.92, 4.38), // Right entrance nameplate pillar
    makeBox(0.0, 0.0, 5.52, 0.48, 2.92, 5.9), // Far-right pillar
    // Side enclosure walls closing the courtyard depth
    makeBox(0.48, 0.0, -5.9, 5.8, 3.15, -5.55),
    makeBox(0.48, 0.0, 5.55, 5.8, 3.15, 5.9),
    // Iconic central 2-story condo townhouse block rising directly behind wall!
    makeBox(1.85, 0.0, -1.78, 6.25, 7.32, 2.65),
    // Stepped lower left wing with small high window (just like left side of photo!)
    makeBox(2.25, 0.0, -4.35, 6.25, 5.18, -1.78),
    // Subtle rear-right patio wall volume
    makeBox(2.55, 0.0, 2.65, 6.25, 4.15, 5.55),
  ];
  const stuccoWallGeo = regGeo(mergeCleanParts(stuccoParts));
  stuccoParts.forEach((g) => g.dispose());

  // B. Crisp White Metal Gates, Horizontal Slatted Fence, Trash Door, Pilasters & Grooves
  const whiteMetalParts: THREE.BufferGeometry[] = [
    // Horizontal white reveal trim strips (`frisos brancos`) on front pillars & mid-wall
    makeBox(-0.02, 0.70, -5.91, 0.03, 0.74, -5.41),
    makeBox(-0.02, 1.48, -5.91, 0.03, 1.52, -5.41),
    makeBox(-0.02, 2.24, -5.91, 0.03, 2.28, -5.41),

    makeBox(-0.02, 0.70, -1.47, 0.03, 0.74, 3.67), // Continuous horizontal line across center pillar & lower wall
    makeBox(-0.02, 1.48, -1.47, 0.03, 1.52, -0.87),
    makeBox(-0.02, 2.24, -1.47, 0.03, 2.28, -0.87),

    makeBox(-0.02, 0.70, 3.65, 0.03, 0.74, 4.39),
    makeBox(-0.02, 1.48, 3.65, 0.03, 1.52, 4.39),

    makeBox(-0.02, 0.70, 5.51, 0.03, 0.74, 5.91),
    makeBox(-0.02, 1.48, 5.51, 0.03, 1.52, 5.91),
    makeBox(-0.02, 2.24, 5.51, 0.03, 2.28, 5.91),

    // Crisp white sill ledge topping the mid-section lower wall
    makeBox(-0.04, 1.49, -0.88, 0.50, 1.56, 3.66),

    // --- Wide Automatic Sliding Garage Gate Frame (z = -5.42 .. -1.46) ---
    makeBox(0.05, 0.02, -5.42, 0.24, 2.86, -5.28), // Left jamb
    makeBox(0.05, 0.02, -1.60, 0.24, 2.86, -1.46), // Right jamb
    makeBox(0.05, 2.74, -5.42, 0.24, 2.86, -1.46), // Top beam
    makeBox(0.06, 0.04, -5.30, 0.20, 0.14, -1.58), // Bottom rail
    // 2 vertical backing stiles behind garage slats
    makeBox(0.16, 0.08, -4.15, 0.22, 2.76, -4.08),
    makeBox(0.16, 0.08, -2.85, 0.22, 2.76, -2.78),

    // --- Mid-Section Upper White Slatted Fence Frame (z = -0.88 .. +3.66, y = 1.56 .. 2.82) ---
    makeBox(0.08, 1.56, -0.88, 0.18, 2.82, -0.80),
    makeBox(0.08, 1.56, 0.62, 0.18, 2.82, 0.70), // Center-left mullion
    makeBox(0.08, 1.56, 2.12, 0.18, 2.82, 2.20), // Center-right mullion
    makeBox(0.08, 1.56, 3.58, 0.18, 2.82, 3.66),
    makeBox(0.08, 2.74, -0.88, 0.18, 2.82, 3.66),

    // --- Recessed White X-Braced Trash Compartment Door (z = 2.40 .. 3.40, y = 0.08 .. 1.06) ---
    makeBox(-0.04, 0.08, 2.40, 0.04, 1.06, 2.48), // Left frame
    makeBox(-0.04, 0.08, 3.32, 0.04, 1.06, 3.40), // Right frame
    makeBox(-0.04, 0.98, 2.40, 0.04, 1.06, 3.40), // Top frame
    makeBox(-0.04, 0.08, 2.40, 0.04, 0.16, 3.40), // Bottom frame
    makeBox(-0.01, 0.14, 2.46, 0.04, 1.00, 3.34), // Door recessed panel

    // --- Right Pedestrian Slatted Gate Frame (z = 4.38 .. 5.52, y = 0.02 .. 2.86) ---
    makeBox(0.05, 0.02, 4.38, 0.24, 2.86, 4.48),
    makeBox(0.05, 0.02, 5.42, 0.24, 2.86, 5.52),
    makeBox(0.05, 2.74, 4.38, 0.24, 2.86, 5.52),
    makeBox(0.06, 0.04, 4.46, 0.20, 0.14, 5.44),

    // --- 2-Story Townhouse Crisp White Corner Pilasters, Cornice & Reveal Bands ---
    makeBox(1.78, 2.85, -1.86, 2.02, 7.46, -1.62), // Left vertical white corner pilaster
    makeBox(1.78, 2.85, 2.49, 2.02, 7.46, 2.73), // Right vertical white corner pilaster
    makeBox(1.72, 7.26, -1.94, 6.32, 7.56, 2.82), // Stepped white crown parapet cornice
    makeBox(1.80, 4.58, -1.78, 1.88, 4.66, 2.65), // Lower horizontal white reveal band
    makeBox(1.80, 5.96, -1.78, 1.88, 6.04, 2.65), // Upper horizontal white reveal band
    // Stepped left wing cornice & small awning window frame
    makeBox(2.18, 5.10, -4.42, 6.30, 5.30, -1.78),
    makeBox(2.20, 4.10, -2.56, 2.30, 4.56, -2.06),

    // --- Courtyard White Globe Lamp Post & Stair Railing visible through fence slats ---
    makeBox(0.95, 1.75, 0.32, 1.15, 2.62, 0.52),
    // Corner address blade bracket arm
    makeBox(-0.62, 2.62, 5.64, 0.08, 2.70, 5.74),
  ];

  // Add X-brace diagonal crossbars on the white trash door
  const diagLen = Math.hypot(0.86, 0.82);
  const diag1 = new THREE.BoxGeometry(0.05, 0.06, diagLen);
  diag1.rotateX(Math.atan2(0.82, 0.86));
  diag1.translate(-0.03, 0.57, 2.90);
  whiteMetalParts.push(diag1);

  const diag2 = new THREE.BoxGeometry(0.05, 0.06, diagLen);
  diag2.rotateX(-Math.atan2(0.82, 0.86));
  diag2.translate(-0.03, 0.57, 2.90);
  whiteMetalParts.push(diag2);

  // Add 24 crisp white horizontal tubular slats on the wide automatic garage gate
  const garageSlatCount = 24;
  for (let i = 0; i < garageSlatCount; i++) {
    const sy = 0.20 + (i / (garageSlatCount - 1)) * 2.48;
    whiteMetalParts.push(makeBox(0.08, sy - 0.026, -5.29, 0.16, sy + 0.026, -1.59));
  }

  // Add 12 crisp white horizontal slats on the mid-section fence
  const fenceSlatCount = 12;
  for (let i = 0; i < fenceSlatCount; i++) {
    const sy = 1.62 + (i / (fenceSlatCount - 1)) * 1.06;
    whiteMetalParts.push(makeBox(0.09, sy - 0.022, -0.82, 0.15, sy + 0.022, 3.60));
  }

  // Add 22 crisp white horizontal slats on the right pedestrian gate
  const pedSlatCount = 22;
  for (let i = 0; i < pedSlatCount; i++) {
    const sy = 0.20 + (i / (pedSlatCount - 1)) * 2.48;
    whiteMetalParts.push(makeBox(0.08, sy - 0.025, 4.46, 0.16, sy + 0.025, 5.44));
  }

  const whiteMetalGeo = regGeo(mergeCleanParts(whiteMetalParts));
  whiteMetalParts.forEach((g) => g.dispose());

  // C. Glossy Bright White Continuous Pitched Canopy Overhang (`marquise` along full facade!)
  const canopyShape = new THREE.Shape();
  canopyShape.moveTo(-0.42, 2.86);
  canopyShape.lineTo(0.86, 2.86);
  canopyShape.lineTo(0.86, 3.24);
  canopyShape.lineTo(-0.18, 3.16);
  canopyShape.lineTo(-0.42, 2.96);
  canopyShape.closePath();

  const canopyExtrude = new THREE.ExtrudeGeometry(canopyShape, {
    depth: 12.14,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  // ExtrudeGeometry extrudes along +Z from 0..depth; shift so it spans z = -6.07 .. +6.07
  canopyExtrude.translate(0, 0, -6.07);
  const whiteCanopyGeo = regGeo(mergeCleanParts([canopyExtrude]));
  canopyExtrude.dispose();

  // D. Shaded Interior Courtyard / Garage Backing Plane behind slats + dark window recess
  const darkInteriorParts: THREE.BufferGeometry[] = [
    makeBox(0.62, 0.02, -5.45, 0.72, 2.86, -1.45), // Garage interior shadow backdrop
    makeBox(1.18, 1.48, -0.88, 1.28, 2.86, 3.66), // Shaded front patio backdrop behind fence
    makeBox(0.62, 0.02, 4.38, 0.72, 2.86, 5.52), // Pedestrian hallway shadow backdrop
    makeBox(2.18, 4.16, -2.50, 2.25, 4.50, -2.12), // Recessed small upper-left window glass
  ];
  const darkInteriorGeo = regGeo(mergeCleanParts(darkInteriorParts));
  darkInteriorParts.forEach((g) => g.dispose());

  // E. Black Wrought-Iron Mailbox on Fence + Left Garage Warning Beacon Housing
  const darkMetalParts: THREE.BufferGeometry[] = [
    // Black iron mailbox mounted at lower-right of white fence (just like photo!)
    makeBox(-0.08, 1.54, 3.16, 0.14, 1.98, 3.52),
    makeBox(-0.12, 1.92, 3.13, 0.16, 2.02, 3.55), // Curved/overhanging mailbox lid
    // Small garage strobe light bracket on far-left pillar
    makeBox(-0.12, 2.66, -5.88, 0.06, 2.78, -5.58),
  ];
  const darkMetalGeo = regGeo(mergeCleanParts(darkMetalParts));
  darkMetalParts.forEach((g) => g.dispose());

  // F. Dark Charcoal Sloped Asphalt Driveway Sidewalk Apron (`x = -2.35 .. +0.35`, `z = -5.95 .. +5.95`)
  const drivewayParts: THREE.BufferGeometry[] = [
    makeBox(-2.35, 0.0, -5.95, 0.45, 0.06, 5.95),
  ];
  const drivewayGeo = regGeo(mergeCleanParts(drivewayParts));
  drivewayParts.forEach((g) => g.dispose());

  // G. Subtle Terracotta Clay-Tile Neighboring Roof Edge on Right Rear Wing (matching photo right edge!)
  const roofTileGeoRaw = new THREE.BoxGeometry(2.6, 0.14, 3.1);
  roofTileGeoRaw.rotateZ(0.24);
  roofTileGeoRaw.translate(3.2, 4.28, 4.1);
  const roofTileGeo = regGeo(mergeCleanParts([roofTileGeoRaw]));
  roofTileGeoRaw.dispose();

  // H. Frosted Pale-Green Glass "Residencial Capigai nº 45" Main Pillar Nameplate (Photo right pillar!)
  const plaqueGeo = regGeo(makeStreetFacePanel(-0.03, 2.36, 4.02, 0.64, 0.68));

  // I. Double-Sided Perpendicular Street-Corner "Residencial Capigai nº 45" Address Blade Sign
  //    Facing BOTH +Z and -Z so approaching players immediately spot "Residencial Capigai nº 45"!
  const bladeFront = new THREE.PlaneGeometry(1.18, 1.18);
  bladeFront.translate(-1.02, 2.54, 5.74);
  const bladeBack = new THREE.PlaneGeometry(1.18, 1.18);
  bladeBack.rotateY(Math.PI);
  bladeBack.translate(-1.02, 2.54, 5.62);
  const cornerBladeGeo = regGeo(mergeCleanParts([bladeFront, bladeBack]));
  bladeFront.dispose();
  bladeBack.dispose();

  // J. Packed Detail Signs & Fixtures Atlas:
  //    - Blue/Red "VENDE" sign on fence
  //    - "PROIBIDO (E) Estacionar" on garage gate
  //    - 5 white louvered utility meter cabinets on lower wall (2 top row + 3 bottom row)
  //    - Red "LIXO AQUI" sign above trash door
  //    - Stainless intercom keypad below Capigai plaque
  const detailParts: THREE.BufferGeometry[] = [
    // "VENDE" sign (u: 0..0.5, v: 0.5..1.0)
    makeStreetFacePanel(0.04, 2.34, 0.08, 0.62, 0.72, 0.0, 0.5, 0.5, 1.0),
    // "PROIBIDO (E) Estacionar" on garage gate (u: 0.5..1.0, v: 0.5..1.0)
    makeStreetFacePanel(0.04, 1.66, -3.44, 0.34, 0.38, 0.5, 0.5, 1.0, 1.0),
    // 5 louvered utility meter boxes (u: 0..0.5, v: 0..0.5)
    // Top row (2 boxes)
    makeStreetFacePanel(-0.03, 1.15, -0.04, 0.56, 0.42, 0.0, 0.0, 0.5, 0.5),
    makeStreetFacePanel(-0.03, 1.15, 0.68, 0.56, 0.42, 0.0, 0.0, 0.5, 0.5),
    // Bottom row (3 boxes)
    makeStreetFacePanel(-0.03, 0.62, -0.04, 0.56, 0.42, 0.0, 0.0, 0.5, 0.5),
    makeStreetFacePanel(-0.03, 0.62, 0.68, 0.56, 0.42, 0.0, 0.0, 0.5, 0.5),
    makeStreetFacePanel(-0.03, 0.62, 1.40, 0.56, 0.42, 0.0, 0.0, 0.5, 0.5),
    // Red "LIXO AQUI" sign above X-braced trash door (u: 0.5..1.0, v: 0.25..0.5)
    makeStreetFacePanel(-0.03, 1.24, 2.90, 0.46, 0.24, 0.5, 0.25, 1.0, 0.5),
    // Stainless steel intercom keypad below Capigai plaque (u: 0.5..1.0, v: 0..0.25)
    makeStreetFacePanel(-0.03, 1.64, 4.02, 0.26, 0.24, 0.5, 0.0, 1.0, 0.25),
  ];
  const detailsAtlasGeo = regGeo(mergeCleanParts(detailParts));
  detailParts.forEach((g) => g.dispose());

  return {
    stuccoWallGeo,
    whiteMetalGeo,
    whiteCanopyGeo,
    darkInteriorGeo,
    darkMetalGeo,
    drivewayGeo,
    roofTileGeo,
    plaqueGeo,
    cornerBladeGeo,
    detailsAtlasGeo,
    stuccoMat,
    whiteMetalMat,
    whiteCanopyMat,
    darkInteriorMat,
    darkMetalMat,
    drivewayMat,
    roofTileMat,
    plaqueMat,
    detailsAtlasMat,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Instantiates the Residencial Capigai nº 45 Easter Egg Landmark facing the street cleanly
 * on either side of the road (`side = -1` left, `side = +1` right).
 */
export function buildV2CondoCapigaiLandmark(
  side: -1 | 1,
  lib: V2CondoCapigaiLibrary,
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

  addPart(lib.stuccoWallGeo, lib.stuccoMat, true, true);
  addPart(lib.whiteMetalGeo, lib.whiteMetalMat, true, true);
  addPart(lib.whiteCanopyGeo, lib.whiteCanopyMat, true, true);
  addPart(lib.darkInteriorGeo, lib.darkInteriorMat, false, false);
  addPart(lib.darkMetalGeo, lib.darkMetalMat, false, true);
  addPart(lib.drivewayGeo, lib.drivewayMat, false, true);
  addPart(lib.roofTileGeo, lib.roofTileMat, true, true);
  addPart(lib.plaqueGeo, lib.plaqueMat, false, false);
  addPart(lib.cornerBladeGeo, lib.plaqueMat, false, false);
  addPart(lib.detailsAtlasGeo, lib.detailsAtlasMat, false, false);

  // Align street-facing `-X` facade directly toward the road (`x = 0`) on BOTH sides
  building.position.set(side * 2.05, 0, 0);
  building.rotation.y = side === 1 ? 0 : Math.PI;
  group.add(building);

  return group;
}
