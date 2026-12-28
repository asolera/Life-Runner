import * as THREE from 'three';
import type { BiomeId } from '../game/types';
import { ensureAoUv, type V2ProceduralTextureSet } from './proceduralTextures';
import type { V2FoliageLibrary } from './v2Foliage';

/**
 * V2 GPU Instance Scattering System (`THREE.InstancedMesh`):
 * Scatters 880+ realistic botanical & environment details across the endless curved track
 * in only 5 instanced draw calls with per-instance scale, rotation, GPU wind sway & `setColorAt` variation:
 * 1. Lush Multi-Blade Grass Clumps (420 instanced 3-card crossed grass tufts with alpha-cutout blades, root AO & SSS)
 * 2. Curbside Pebbles & Gravel Stones along road shoulders (180 instances)
 * 3. Wind-Scattered Fallen Leaves & Flower Petals (160 instances)
 * 4. Distant Horizon Botanical Grove Trees (120 flared trunks + 120 layered leaf-card canopies)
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

// Bright, natural per-biome tint palettes for the sunlit RGBA grass clump cards
const GRASS_PALETTES: Record<BiomeId, number[]> = {
  school: [0x82bf5c, 0x93cb66, 0x6ea94e, 0xa2d470],
  forest: [0x5ea950, 0x72bc56, 0x4b9444, 0x86c85e],
  home: [0x95bc58, 0xa8c660, 0x7ba84f, 0xc4be62],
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
 * Creates a lush 3-crossed arched grass clump card geometry pivoted at y = 0.
 * Each card carries clean 0..1 UVs (v=0 anchored in soil, v=1 at fluttering tips)
 * so the painted 19-blade RGBA texture + GPU wind shader + SSS translucency read richly from every angle.
 */
function createCrossedGrassClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  const halfW = 0.36;
  const midH = 0.34;
  const topH = 0.64;

  const addArchedCard = (rotY: number, archOut: number) => {
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);

    // 3 rows (base, mid, tip) x 2 cols (left, right) so blades arch gracefully outward
    const localPts: [number, number, number, number, number][] = [
      [-halfW, 0.0, 0.0, 0, 0],
      [halfW, 0.0, 0.0, 1, 0],
      [-halfW * 1.06, midH, archOut * 0.35, 0, 0.52],
      [halfW * 1.06, midH, archOut * 0.35, 1, 0.52],
      [-halfW * 1.15, topH, archOut, 0, 1],
      [halfW * 1.15, topH, archOut, 1, 1],
    ];

    for (const [lx, ly, lz, u, v] of localPts) {
      const wx = lx * cos - lz * sin;
      const wz = lx * sin + lz * cos;
      positions.push(wx, ly, wz);
      // Upward-biased botanical normal so grass smoothly catches sky & sunlight without harsh dark backfaces
      normals.push(wx * 0.35, 0.92, wz * 0.35);
      uvs.push(u, v);
    }

    indices.push(
      vOffset + 0, vOffset + 1, vOffset + 3,
      vOffset + 0, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 5,
      vOffset + 2, vOffset + 5, vOffset + 4,
    );
    vOffset += 6;
  };

  addArchedCard(0, 0.09);
  addArchedCard(Math.PI / 3, -0.09);
  addArchedCard((2 * Math.PI) / 3, 0.08);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return ensureAoUv(geo);
}

export class V2InstanceScatterSystem {
  public readonly group: THREE.Group;

  private grassMesh: THREE.InstancedMesh;
  private pebbleMesh: THREE.InstancedMesh;
  private leafMesh: THREE.InstancedMesh;
  private groveTrunkMesh: THREE.InstancedMesh;
  private groveCanopyMesh: THREE.InstancedMesh;

  private grassData: ScatterRecord[] = [];
  private pebbleData: ScatterRecord[] = [];
  private leafData: ScatterRecord[] = [];
  private groveData: ScatterRecord[] = [];

  // Only locally created geometries & materials (shared foliageLib resources are disposed by foliageLib)
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor(v2Tex: V2ProceduralTextureSet, foliage: V2FoliageLibrary) {
    this.group = new THREE.Group();

    // 1. Lush Multi-Blade Grass Clumps (300 instances using foliage.grassCardMat with SSS & GPU wind!)
    const grassGeo = createCrossedGrassClumpGeometry();
    this.geometries.push(grassGeo);

    this.grassMesh = new THREE.InstancedMesh(grassGeo, foliage.grassCardMat, 300);
    this.grassMesh.receiveShadow = true;
    this.grassMesh.frustumCulled = false;

    // 2. Roadside Pebbles & Cobbles (120 instances)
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

    this.pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, 120);
    this.pebbleMesh.castShadow = false;
    this.pebbleMesh.receiveShadow = true;
    this.pebbleMesh.frustumCulled = false;

    // 3. Fallen Leaves & Petals (100 instances)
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

    this.leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, 100);
    this.leafMesh.receiveShadow = true;
    this.leafMesh.frustumCulled = false;

    // 4. Distant Horizon Botanical Grove Trees (84 flared trunks + 84 layered botanical leaf canopies!)
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x6b4b2e,
      map: v2Tex.bark.albedoDetail,
      bumpMap: v2Tex.bark.bumpMap,
      bumpScale: 0.06,
      roughness: 1.0,
      roughnessMap: v2Tex.bark.roughnessMap,
    });
    this.materials.push(trunkMat);

    this.groveTrunkMesh = new THREE.InstancedMesh(foliage.flaredTrunkGeo, trunkMat, 84);
    this.groveTrunkMesh.frustumCulled = false;
    this.groveCanopyMesh = new THREE.InstancedMesh(
      foliage.distantCanopyGeo,
      foliage.distantCanopyMat,
      84,
    );
    this.groveCanopyMesh.frustumCulled = false;

    this.group.add(
      this.grassMesh,
      this.pebbleMesh,
      this.leafMesh,
      this.groveTrunkMesh,
      this.groveCanopyMesh,
    );

    this.seedAll('school');
  }

  private seedAll(initialBiome: BiomeId): void {
    // Seed 300 dense lush grass clumps along road verges, curb seams & rolling side meadows
    for (let i = 0; i < 300; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const distFromEdge = Math.pow(Math.random(), 1.45) * 14.5;
      const baseX = side * (4.3 + distFromEdge);
      const z = FRONT_Z - Math.random() * SPAN_Z;
      const s = 0.82 + Math.random() * 0.88;
      this.grassData.push({
        baseX,
        z,
        scaleX: s * (0.88 + Math.random() * 0.36),
        scaleY: s * (0.76 + Math.random() * 0.62),
        scaleZ: s * (0.88 + Math.random() * 0.36),
        rotY: Math.random() * Math.PI * 2,
        tiltX: (Math.random() - 0.5) * 0.12,
        tiltZ: (Math.random() - 0.5) * 0.12,
        phase: Math.random() * Math.PI * 2,
        yOffset: -0.02,
      });
      this.assignColor(this.grassMesh, i, GRASS_PALETTES[initialBiome]);
    }

    // Seed pebbles hugging the curb seam & verge edges
    for (let i = 0; i < 120; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const onRoadEdge = Math.random() < 0.35;
      const baseX = onRoadEdge
        ? side * (3.68 + Math.random() * 0.55)
        : side * (4.35 + Math.random() * 5.8);
      const z = FRONT_Z - Math.random() * SPAN_Z;
      const s = 0.55 + Math.random() * 0.95;
      this.pebbleData.push({
        baseX,
        z,
        scaleX: s * (0.9 + Math.random() * 0.5),
        scaleY: s * (0.42 + Math.random() * 0.32),
        scaleZ: s * (0.85 + Math.random() * 0.45),
        rotY: Math.random() * Math.PI * 2,
        tiltX: (Math.random() - 0.5) * 0.4,
        tiltZ: (Math.random() - 0.5) * 0.4,
        phase: 0,
        yOffset: 0.03,
      });
      this.assignColor(this.pebbleMesh, i, PEBBLE_PALETTE);
    }

    // Seed scattered leaves & petals along shoulders and sidewalks
    for (let i = 0; i < 100; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const baseX = side * (3.45 + Math.random() * 7.5);
      const z = FRONT_Z - Math.random() * SPAN_Z;
      const s = 0.7 + Math.random() * 0.75;
      this.leafData.push({
        baseX,
        z,
        scaleX: s,
        scaleY: 1,
        scaleZ: s * (0.8 + Math.random() * 0.4),
        rotY: Math.random() * Math.PI * 2,
        tiltX: (Math.random() - 0.5) * 0.12,
        tiltZ: (Math.random() - 0.5) * 0.12,
        phase: Math.random() * Math.PI * 2,
        yOffset: 0.035 + Math.random() * 0.015,
      });
      this.assignColor(this.leafMesh, i, LEAF_PALETTES[initialBiome]);
    }

    // Seed outer horizon instanced botanical grove trees (x = ±16..42)
    for (let i = 0; i < 84; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const baseX = side * (16.5 + Math.random() * 25.0);
      const z = FRONT_Z - Math.random() * SPAN_Z;
      const s = 0.88 + Math.random() * 0.9;
      this.groveData.push({
        baseX,
        z,
        scaleX: s * (0.88 + Math.random() * 0.32),
        scaleY: s * (0.88 + Math.random() * 0.52),
        scaleZ: s * (0.88 + Math.random() * 0.32),
        rotY: Math.random() * Math.PI * 2,
        tiltX: (Math.random() - 0.5) * 0.06,
        tiltZ: (Math.random() - 0.5) * 0.06,
        phase: Math.random() * Math.PI * 2,
        yOffset: -0.05,
      });
      this.assignColor(this.groveCanopyMesh, i, GROVE_PALETTES[initialBiome]);
    }

    this.markColorsDirty();
    this.update(0, 0, 0, 0, initialBiome, true);
  }

  private assignColor(mesh: THREE.InstancedMesh, idx: number, palette: number[]): void {
    const hex = palette[Math.floor(Math.random() * palette.length)];
    _color.setHex(hex);
    // Subtle per-instance brightness variation (±10%) for organic naturalism
    const lumJitter = 0.9 + Math.random() * 0.2;
    _color.multiplyScalar(lumJitter);
    mesh.setColorAt(idx, _color);
  }

  private markColorsDirty(): void {
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;
    if (this.pebbleMesh.instanceColor) this.pebbleMesh.instanceColor.needsUpdate = true;
    if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true;
    if (this.groveCanopyMesh.instanceColor) this.groveCanopyMesh.instanceColor.needsUpdate = true;
  }

  public resetBiome(biome: BiomeId): void {
    for (let i = 0; i < this.grassData.length; i++) {
      this.assignColor(this.grassMesh, i, GRASS_PALETTES[biome]);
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
    time: number,
    forwardSpeed: number,
    curveAmount: number,
    currentBiome: BiomeId,
    force = false,
  ): void {
    const dz = forwardSpeed * dt;
    // When stationary in menu idle, GPU shaders still animate grass/canopy wind smoothly — skip CPU matrix churn!
    if (!force && dz === 0) return;
    let grassColorDirty = false;
    let leafColorDirty = false;
    let groveColorDirty = false;

    // 1. Update lush grass clumps (primary breeze sway is computed in GPU vertex shader!)
    for (let i = 0; i < this.grassData.length; i++) {
      const r = this.grassData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
        this.assignColor(this.grassMesh, i, GRASS_PALETTES[currentBiome]);
        grassColorDirty = true;
      }
      const d = Math.max(0, -r.z);
      _dummy.position.set(r.baseX + curveAmount * d * d, r.yOffset, r.z);
      _dummy.rotation.set(r.tiltX, r.rotY, r.tiltZ);
      _dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
      _dummy.updateMatrix();
      this.grassMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.grassMesh.instanceMatrix.needsUpdate = true;
    if (grassColorDirty && this.grassMesh.instanceColor) {
      this.grassMesh.instanceColor.needsUpdate = true;
    }

    // 2. Update roadside pebbles
    for (let i = 0; i < this.pebbleData.length; i++) {
      const r = this.pebbleData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
      }
      const d = Math.max(0, -r.z);
      _dummy.position.set(r.baseX + curveAmount * d * d, r.yOffset, r.z);
      _dummy.rotation.set(r.tiltX, r.rotY, r.tiltZ);
      _dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
      _dummy.updateMatrix();
      this.pebbleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.pebbleMesh.instanceMatrix.needsUpdate = true;

    // 3. Update wind-scattered leaves & petals
    for (let i = 0; i < this.leafData.length; i++) {
      const r = this.leafData[i];
      r.z += dz;
      if (r.z > FRONT_Z) {
        r.z -= SPAN_Z;
        this.assignColor(this.leafMesh, i, LEAF_PALETTES[currentBiome]);
        leafColorDirty = true;
      }
      const d = Math.max(0, -r.z);
      _dummy.position.set(r.baseX + curveAmount * d * d, r.yOffset, r.z);
      _dummy.rotation.set(r.tiltX, r.rotY + Math.sin(time * 1.4 + r.phase) * 0.12, r.tiltZ);
      _dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
      _dummy.updateMatrix();
      this.leafMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.leafMesh.instanceMatrix.needsUpdate = true;
    if (leafColorDirty && this.leafMesh.instanceColor) {
      this.leafMesh.instanceColor.needsUpdate = true;
    }

    // 4. Update distant horizon botanical grove trees
    for (let i = 0; i < this.groveData.length; i++) {
      const r = this.groveData[i];
      r.z += dz;
      if (r.z > FRONT_Z + 4) {
        r.z -= SPAN_Z;
        this.assignColor(this.groveCanopyMesh, i, GROVE_PALETTES[currentBiome]);
        groveColorDirty = true;
      }
      const d = Math.max(0, -r.z);
      _dummy.position.set(r.baseX + curveAmount * d * d, r.yOffset, r.z);
      _dummy.rotation.set(r.tiltX, r.rotY, r.tiltZ);
      _dummy.scale.set(r.scaleX, r.scaleY, r.scaleZ);
      _dummy.updateMatrix();
      this.groveTrunkMesh.setMatrixAt(i, _dummy.matrix);
      this.groveCanopyMesh.setMatrixAt(i, _dummy.matrix);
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
    this.pebbleMesh.dispose();
    this.leafMesh.dispose();
    this.groveTrunkMesh.dispose();
    this.groveCanopyMesh.dispose();
  }
}
