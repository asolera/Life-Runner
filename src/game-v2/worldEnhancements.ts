import * as THREE from 'three';
import type { WorldMaterialLibrary } from '../game/worldModels';
import {
  ensureAoUv,
  type ObjectDetailTexturePack,
  type V2ProceduralTextureSet,
} from './proceduralTextures';

/**
 * V2 Scene & Material Enhancements:
 * - Upgrades every object class in V2's isolated WorldMaterialLibrary (vehicles, obstacles,
 *   collectibles, sibling cats, foliage, architecture) with procedural Albedo Detail,
 *   Bump Mapping / Normal Mapping, Roughness Variation, and AO maps.
 * - Upgrades Life's bunny coat in V2 with directional fur bump mapping & roughness variation.
 * - Creates soft additive Volumetric Streetlamp Light Cones and 3D Atmospheric Motes/Fireflies.
 */

function applyNormalPbr(
  mat: THREE.MeshStandardMaterial,
  pack: ObjectDetailTexturePack,
  normalScale: number,
  aoIntensity: number,
  envIntensity = 1.15,
): void {
  mat.map = pack.albedoDetail;
  if (pack.normalMap) {
    mat.normalMap = pack.normalMap;
    mat.normalScale.set(normalScale, normalScale);
  } else {
    mat.bumpMap = pack.bumpMap;
    mat.bumpScale = normalScale * 0.06;
  }
  mat.roughness = 1.0; // Roughness variation map directly encodes final physical roughness
  mat.roughnessMap = pack.roughnessMap;
  if (pack.aoMap) {
    mat.aoMap = pack.aoMap;
    mat.aoMapIntensity = aoIntensity;
  }
  mat.envMapIntensity = envIntensity;
  mat.needsUpdate = true;
}

function applyBumpRoughnessPbr(
  mat: THREE.MeshStandardMaterial,
  pack: ObjectDetailTexturePack,
  bumpScale: number,
  envIntensity = 1.15,
  roughnessMultiplier = 1.0,
): void {
  mat.map = pack.albedoDetail;
  mat.bumpMap = pack.bumpMap;
  mat.bumpScale = bumpScale;
  mat.roughness = roughnessMultiplier;
  mat.roughnessMap = pack.roughnessMap;
  mat.envMapIntensity = envIntensity;
  mat.needsUpdate = true;
}

export function enhanceV2Materials(
  mats: WorldMaterialLibrary,
  v2Tex: V2ProceduralTextureSet,
): void {
  // 1. Bark, Fallen Logs, Tree Stumps & Wood Fences
  applyNormalPbr(mats.barkDark, v2Tex.bark, 0.92, 0.76, 1.05);
  applyNormalPbr(mats.barkLight, v2Tex.bark, 0.82, 0.68, 1.05);
  applyNormalPbr(mats.woodFence, v2Tex.bark, 0.72, 0.64, 1.05);

  // 2. Masonry, Brick Walls & Tiled Roofs
  applyNormalPbr(mats.brickWall, v2Tex.brick, 1.0, 0.8, 1.1);
  applyNormalPbr(mats.roofTile, v2Tex.brick, 0.82, 0.68, 1.15);

  // 3. Weathered Plaster, Concrete, Boulders & Pit Rims
  applyNormalPbr(mats.creamPlaster, v2Tex.stone, 0.58, 0.6, 1.1);
  applyNormalPbr(mats.buildingSoftBlue, v2Tex.stone, 0.52, 0.58, 1.1);
  applyNormalPbr(mats.buildingTerracotta, v2Tex.stone, 0.56, 0.58, 1.1);
  applyNormalPbr(mats.stone, v2Tex.stone, 1.0, 0.78, 1.15);
  applyNormalPbr(mats.stoneDark, v2Tex.stone, 1.05, 0.82, 1.15);
  applyNormalPbr(mats.pitRim, v2Tex.stone, 1.0, 0.85, 1.0);
  applyNormalPbr(mats.roofSlate, v2Tex.stone, 0.65, 0.64, 1.2);

  // 4. Vehicles (Car Paint w/ panel seams & dust roughness variation, Tire Treads, Alloy Rims & Glass)
  mats.carColors.forEach((carMat) => {
    carMat.metalness = 0.44;
    applyBumpRoughnessPbr(carMat, v2Tex.carPaint, 0.032, 1.65, 1.0);
  });
  applyBumpRoughnessPbr(mats.tireRubber, v2Tex.tireTread, 0.085, 1.0, 1.0);
  mats.wheelRim.metalness = 0.82;
  applyBumpRoughnessPbr(mats.wheelRim, v2Tex.brushedMetal, 0.035, 1.65, 0.92);
  mats.darkMetal.metalness = 0.72;
  applyBumpRoughnessPbr(mats.darkMetal, v2Tex.brushedMetal, 0.04, 1.45, 1.0);
  mats.carGlass.metalness = 0.62;
  applyBumpRoughnessPbr(mats.carGlass, v2Tex.carGlass, 0.015, 1.85, 1.0);

  // 5. Urban Barriers, Warning Signs & Speed Boost Pads (riveted painted metal w/ chipped wear)
  mats.warningYellow.metalness = 0.18;
  applyBumpRoughnessPbr(mats.warningYellow, v2Tex.hazardMetal, 0.045, 1.25, 1.0);
  mats.warningStripe.metalness = 0.22;
  applyBumpRoughnessPbr(mats.warningStripe, v2Tex.hazardMetal, 0.045, 1.2, 1.0);
  applyBumpRoughnessPbr(mats.boostPadBase, v2Tex.hazardMetal, 0.05, 1.35, 0.9);
  applyBumpRoughnessPbr(mats.boostBorder, v2Tex.brushedMetal, 0.03, 1.5, 0.82);

  // 6. Collectible Items (Crisp Veined Lettuce, Ringed Carrots, Dimpled Golden Broccoli & Strawberries)
  applyBumpRoughnessPbr(mats.lettuceLeaf, v2Tex.foliage, 0.06, 1.2, 0.88);
  applyBumpRoughnessPbr(mats.lettuceCore, v2Tex.foliage, 0.05, 1.15, 0.92);
  applyBumpRoughnessPbr(mats.carrotOrange, v2Tex.carrot, 0.065, 1.25, 0.95);
  mats.goldBroccoli.metalness = 0.62;
  applyBumpRoughnessPbr(mats.goldBroccoli, v2Tex.organicDimple, 0.075, 1.8, 0.82);
  mats.strawberryRed.metalness = 0.14;
  applyBumpRoughnessPbr(mats.strawberryRed, v2Tex.organicDimple, 0.07, 1.45, 0.78);

  // 7. Foliage Canopies, Shrubs, Hills, Awnings & Flowers
  applyBumpRoughnessPbr(mats.foliageDeep, v2Tex.foliage, 0.065, 1.1, 1.05);
  applyBumpRoughnessPbr(mats.foliageBright, v2Tex.foliage, 0.065, 1.15, 1.0);
  applyBumpRoughnessPbr(mats.foliageAutumn, v2Tex.foliage, 0.065, 1.15, 1.0);
  applyBumpRoughnessPbr(mats.hillGrass, v2Tex.foliage, 0.055, 1.0, 1.15);
  applyBumpRoughnessPbr(mats.awningRed, v2Tex.fabric, 0.05, 1.05, 1.0);
  mats.flowerColors.forEach((fm) => {
    applyBumpRoughnessPbr(fm, v2Tex.fabric, 0.03, 1.1, 0.88);
  });

  // 8. Life's 3 Sibling Cats (directional fur bump + silky roughness variation)
  applyBumpRoughnessPbr(mats.catOrange, v2Tex.fur, 0.048, 1.1, 1.0);
  applyBumpRoughnessPbr(mats.catOrangeStripe, v2Tex.fur, 0.048, 1.05, 1.02);
  applyBumpRoughnessPbr(mats.catCream, v2Tex.fur, 0.045, 1.1, 1.0);
  applyBumpRoughnessPbr(mats.catBlack, v2Tex.fur, 0.048, 1.25, 0.86);
}

/**
 * Enhances Life's bunny coat materials inside V2 with directional fur bump mapping
 * and subtle roughness variation while keeping her glossy eyes and pink nose smooth.
 */
export function enhanceV2PlayerFur(
  playerRoot: THREE.Group,
  v2Tex: V2ProceduralTextureSet,
): void {
  const touched = new Set<THREE.Material>();

  playerRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    ensureAoUv(obj.geometry);
    const mat = obj.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || touched.has(mat)) return;
    touched.add(mat);

    // Preserve shiny eyes / tiny glossy accents (roughness < 0.38)
    if (mat.roughness < 0.38) {
      mat.envMapIntensity = 1.65;
      mat.needsUpdate = true;
      return;
    }

    mat.map = v2Tex.fur.albedoDetail;
    mat.bumpMap = v2Tex.fur.bumpMap;
    mat.bumpScale = 0.042;
    mat.roughness = 1.0;
    mat.roughnessMap = v2Tex.fur.roughnessMap;
    mat.envMapIntensity = 1.15;
    mat.needsUpdate = true;
  });
}

export function createVolumetricLampConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffd68a') },
      uIntensity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vFresnel;
      void main() {
        vUv = uv;
        vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
        vFresnel = pow(abs(dot(worldNormal, viewDir)), 1.35);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      varying float vFresnel;

      void main() {
        // vUv.y = 1 at lamp tip, 0 at ground base -> brightest near lamp, fading smoothly to ground
        float verticalFade = smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
        float alpha = verticalFade * vFresnel * uIntensity;
        gl_FragColor = vec4(uColor * alpha, alpha);
      }
    `,
  });
}

const _sharedLampConeGeo = new THREE.ConeGeometry(1.55, 3.85, 14, 1, true);

/**
 * Ensures all meshes in a group carry uv1 for aoMap and optionally attaches
 * volumetric light cones underneath glowing streetlamps.
 */
export function prepareV2Group(
  group: THREE.Group,
  mats: WorldMaterialLibrary,
  lampConeMat?: THREE.ShaderMaterial,
): void {
  const lampNodes: THREE.Vector3[] = [];

  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      ensureAoUv(obj.geometry);
      if (lampConeMat && obj.material === mats.lampGlow) {
        lampNodes.push(obj.position.clone());
      }
    }
  });

  if (lampConeMat && lampNodes.length > 0) {
    for (const pos of lampNodes) {
      const cone = new THREE.Mesh(_sharedLampConeGeo, lampConeMat);
      cone.position.set(pos.x, pos.y - 1.95, pos.z);
      group.add(cone);
    }
  }
}

/**
 * Floating 3D atmospheric particles (golden sun dust motes / forest pollen / glowing night fireflies)
 * rendered in a single GPU THREE.Points draw call with soft radial glow sprite.
 */
export class AtmosphericMotesSystem {
  public readonly points: THREE.Points;
  private positions: Float32Array;
  private phases: Float32Array;
  private material: THREE.PointsMaterial;
  private readonly count = 110;

  constructor(glowTexture: THREE.Texture) {
    this.positions = new Float32Array(this.count * 3);
    this.phases = new Float32Array(this.count);

    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = (Math.random() - 0.5) * 26;
      this.positions[i * 3 + 1] = 0.5 + Math.random() * 6.5;
      this.positions[i * 3 + 2] = 6 - Math.random() * 58;
      this.phases[i] = Math.random() * Math.PI * 2;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));

    this.material = new THREE.PointsMaterial({
      map: glowTexture,
      color: 0xfff3cc,
      size: 0.42,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
  }

  public update(
    dt: number,
    time: number,
    forwardSpeed: number,
    playerX: number,
    biome: 'school' | 'forest' | 'home',
    sunsetWeight: number,
    nightWeight: number,
    rainIntensity: number,
  ): void {
    // Motes hide gently during heavy rain, transform into glowing fireflies at night & golden pollen in forest!
    const vis =
      (1 - rainIntensity * 0.85) *
      (biome === 'forest' ? 1.0 : 0.65 + nightWeight * 0.35 + sunsetWeight * 0.25);
    this.points.visible = vis > 0.04;
    if (!this.points.visible) return;

    this.material.opacity = vis * (0.45 + nightWeight * 0.4);
    this.material.size = 0.34 + nightWeight * 0.22 + (biome === 'forest' ? 0.08 : 0);

    if (nightWeight > 0.45) {
      this.material.color.setHex(0xd9ff7a);
    } else if (sunsetWeight > 0.4) {
      this.material.color.setHex(0xffc985);
    } else if (biome === 'forest') {
      this.material.color.setHex(0xfff4b8);
    } else {
      this.material.color.setHex(0xfff9e6);
    }

    const pos = this.positions;
    const dz = forwardSpeed * 0.48 * dt;

    for (let i = 0; i < this.count; i++) {
      const idx = i * 3;
      const ph = this.phases[i];
      pos[idx] += Math.sin(time * 1.4 + ph) * 0.45 * dt;
      pos[idx + 1] += Math.cos(time * 1.8 + ph * 1.3) * 0.32 * dt;
      pos[idx + 2] += dz;

      if (pos[idx + 2] > 7.5 || pos[idx + 1] < 0.25 || pos[idx + 1] > 8.0) {
        pos[idx] = playerX + (Math.random() - 0.5) * 26;
        pos[idx + 1] = 0.6 + Math.random() * 5.8;
        pos[idx + 2] = 6 - Math.random() * 58;
      }
    }

    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}
