import * as THREE from 'three';
import { ensureAoUv } from './proceduralTextures';

/**
 * Procedural Building Grammar & Material-Slot Compiler (V2)
 * Implements the architectural compilation pipeline:
 * 1. Deterministic seeded mass-operator plan (compound footprints, setbacks, wings, porches, penthouses)
 * 2. Height-band exposed-boundary subtraction (no internal facades buried inside adjacent masses)
 * 3. Legal bay quantization (equal rhythmic bays, zero narrow remainders, reserved street entrances)
 * 4. Module registry with single facade local-frame transform (+X along wall, +Y up, +Z outward)
 * 5. World-distance physical UVs (uv = surfaceDistanceMeters / metersPerRepeat) & AO UV channel
 * 6. Material-slot indexed BufferGeometry compilation (draw-call collapse: ~5-7 draw calls per building)
 */

export type BuildingMaterialSlot =
  | 'wallPrimary'
  | 'wallSecondary'
  | 'plinthStone'
  | 'trim'
  | 'roof'
  | 'glass'
  | 'windowLit'
  | 'darkMetal'
  | 'wood'
  | 'awning'
  | 'lampGlow';

export type SideKey = '+x' | '-x' | '+z' | '-z';

export type FacadeRole = 'academic' | 'urban' | 'shop' | 'residential' | 'cabin' | 'blank';

export interface MassVolume {
  id: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  wallSlot: 'wallPrimary' | 'wallSecondary' | 'wood' | 'plinthStone';
  facadeRole: FacadeRole;
  floors: number;
  floorHeight: number;
  plinthHeight: number;
  corniceHeight: number;
  parapetHeight: number;
  roofStyle: 'flat' | 'gabled' | 'hipped' | 'none';
  roofOverhang?: number;
  roofPitchHeight?: number;
  roofRidgeAxis?: 'x' | 'z';
  bayWidthMin?: number;
  bayWidthMax?: number;
  targetBayWidth?: number;
  hasBalconies?: boolean;
  hasAwning?: boolean;
  hasDoor?: boolean;
  streetSide?: SideKey;
  cornerPilasters?: boolean;
}

export interface ExposedInterval {
  id: string;
  massId: string;
  side: SideKey;
  y0: number;
  y1: number;
  s0: number;
  s1: number;
  isOuterStart: boolean;
  isOuterEnd: boolean;
}

export interface FacadePlacement {
  placementId: string;
  moduleId: string;
  massId: string;
  intervalId: string;
  side: SideKey;
  floorIndex: number;
  s0: number;
  s1: number;
  y0: number;
  y1: number;
  role: 'opening' | 'door' | 'storefront' | 'balcony' | 'trim' | 'corner' | 'awning' | 'blank';
}

export interface RooftopPropSpec {
  id: string;
  kind: 'chimney' | 'hvac' | 'skylight' | 'watertank';
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

export interface BuildingPlan {
  planId: string;
  seed: number;
  masses: MassVolume[];
  exposedIntervals: ExposedInterval[];
  placements: FacadePlacement[];
  rooftopProps: RooftopPropSpec[];
  valid: boolean;
  issues: string[];
}

export interface CompiledBuildingArchetype {
  planId: string;
  slotGeometries: Partial<Record<BuildingMaterialSlot, THREE.BufferGeometry>>;
  triangleCount: number;
  slotCount: number;
  boundingBox: THREE.Box3;
}

// ============================================================================
// DETERMINISTIC SEEDED PRNG (Mulberry32)
// ============================================================================

export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// MATERIAL-SLOT INDEXED GEOMETRY WRITER WITH WORLD-DISTANCE PHYSICAL UVS
// ============================================================================

interface SlotBufferData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
  vertexCount: number;
}

const SLOT_METERS_PER_REPEAT: Record<BuildingMaterialSlot, number> = {
  wallPrimary: 2.8,
  wallSecondary: 2.6,
  plinthStone: 2.2,
  trim: 2.4,
  roof: 2.4,
  glass: 2.0,
  windowLit: 2.0,
  darkMetal: 1.8,
  wood: 2.2,
  awning: 1.6,
  lampGlow: 1.0,
};

export class SlotMeshWriter {
  private slots = new Map<BuildingMaterialSlot, SlotBufferData>();

  private getSlot(slot: BuildingMaterialSlot): SlotBufferData {
    let data = this.slots.get(slot);
    if (!data) {
      data = { positions: [], normals: [], uvs: [], indices: [], vertexCount: 0 };
      this.slots.set(slot, data);
    }
    return data;
  }

  /**
   * Emits a single outward-facing quad with counter-clockwise winding (p0 -> p1 -> p2, p0 -> p2 -> p3)
   * and world-distance physical UVs derived from the edge lengths.
   */
  public addQuad(
    slot: BuildingMaterialSlot,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    uOffset = 0,
    vOffset = 0,
  ): void {
    const buf = this.getSlot(slot);
    const e1 = _e1.subVectors(p1, p0);
    const e2 = _e2.subVectors(p3, p0);
    const n = _n.crossVectors(e1, e2);
    const lenSq = n.lengthSq();
    if (lenSq < 1e-10) return;
    n.multiplyScalar(1 / Math.sqrt(lenSq));

    const mpr = SLOT_METERS_PER_REPEAT[slot];
    const uSpan = e1.length() / mpr;
    const vSpan = e2.length() / mpr;

    const base = buf.vertexCount;
    buf.positions.push(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
      p3.x, p3.y, p3.z,
    );
    buf.normals.push(
      n.x, n.y, n.z,
      n.x, n.y, n.z,
      n.x, n.y, n.z,
      n.x, n.y, n.z,
    );
    buf.uvs.push(
      uOffset, vOffset,
      uOffset + uSpan, vOffset,
      uOffset + uSpan, vOffset + vSpan,
      uOffset, vOffset + vSpan,
    );
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    buf.vertexCount += 4;
  }

  /**
   * Emits a single outward-facing triangle (p0 -> p1 -> p2) with physical UVs.
   */
  public addTriangle(
    slot: BuildingMaterialSlot,
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
  ): void {
    const buf = this.getSlot(slot);
    const e1 = _e1.subVectors(p1, p0);
    const e2 = _e2.subVectors(p2, p0);
    const n = _n.crossVectors(e1, e2);
    const lenSq = n.lengthSq();
    if (lenSq < 1e-10) return;
    n.multiplyScalar(1 / Math.sqrt(lenSq));

    const mpr = SLOT_METERS_PER_REPEAT[slot];
    const u1 = e1.length() / mpr;
    const e1Dir = e1.clone().normalize();
    const u2 = e2.dot(e1Dir) / mpr;
    const perp = e2.clone().addScaledVector(e1Dir, -e2.dot(e1Dir));
    const v2 = perp.length() / mpr;

    const base = buf.vertexCount;
    buf.positions.push(
      p0.x, p0.y, p0.z,
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z,
    );
    buf.normals.push(
      n.x, n.y, n.z,
      n.x, n.y, n.z,
      n.x, n.y, n.z,
    );
    buf.uvs.push(0, 0, u1, 0, u2, v2);
    buf.indices.push(base, base + 1, base + 2);
    buf.vertexCount += 3;
  }

  /**
   * Emits an axis-aligned box [x0,x1] x [y0,y1] x [z0,z1] with optional face mask and world-distance UVs.
   */
  public addBox(
    slot: BuildingMaterialSlot,
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    skipBottom = false,
  ): void {
    if (x1 - x0 <= 1e-5 || y1 - y0 <= 1e-5 || z1 - z0 <= 1e-5) return;
    const mpr = SLOT_METERS_PER_REPEAT[slot];

    // +Z face (front)
    this.addQuad(
      slot,
      _p0.set(x0, y0, z1),
      _p1.set(x1, y0, z1),
      _p2.set(x1, y1, z1),
      _p3.set(x0, y1, z1),
      x0 / mpr,
      y0 / mpr,
    );
    // -Z face (back)
    this.addQuad(
      slot,
      _p0.set(x1, y0, z0),
      _p1.set(x0, y0, z0),
      _p2.set(x0, y1, z0),
      _p3.set(x1, y1, z0),
      -x1 / mpr,
      y0 / mpr,
    );
    // +X face (right)
    this.addQuad(
      slot,
      _p0.set(x1, y0, z1),
      _p1.set(x1, y0, z0),
      _p2.set(x1, y1, z0),
      _p3.set(x1, y1, z1),
      -z1 / mpr,
      y0 / mpr,
    );
    // -X face (left)
    this.addQuad(
      slot,
      _p0.set(x0, y0, z0),
      _p1.set(x0, y0, z1),
      _p2.set(x0, y1, z1),
      _p3.set(x0, y1, z0),
      z0 / mpr,
      y0 / mpr,
    );
    // +Y face (top)
    this.addQuad(
      slot,
      _p0.set(x0, y1, z1),
      _p1.set(x1, y1, z1),
      _p2.set(x1, y1, z0),
      _p3.set(x0, y1, z0),
      x0 / mpr,
      -z1 / mpr,
    );
    // -Y face (bottom soffit)
    if (!skipBottom) {
      this.addQuad(
        slot,
        _p0.set(x0, y0, z0),
        _p1.set(x1, y0, z0),
        _p2.set(x1, y0, z1),
        _p3.set(x0, y0, z1),
        x0 / mpr,
        z0 / mpr,
      );
    }
  }

  /**
   * Emits a box expressed in facade-local coordinates:
   *   +X = along facade interval, +Y = up, +Z = outward from wall face.
   * Transformed by the single unified `facadeTransform` so winding & normals are invariant on all 4 sides.
   */
  public addFacadeBox(
    slot: BuildingMaterialSlot,
    frame: FacadeFrame,
    lx0: number,
    ly0: number,
    lz0: number,
    lx1: number,
    ly1: number,
    lz1: number,
    skipBack = false,
  ): void {
    if (lx1 - lx0 <= 1e-5 || ly1 - ly0 <= 1e-5 || lz1 - lz0 <= 1e-5) return;

    const pt = (x: number, y: number, z: number, out: THREE.Vector3) =>
      out
        .copy(frame.origin)
        .addScaledVector(frame.tangent, x)
        .addScaledVector(frame.up, y)
        .addScaledVector(frame.normal, z);

    // +Z outward front
    this.addQuad(slot, pt(lx0, ly0, lz1, _p0), pt(lx1, ly0, lz1, _p1), pt(lx1, ly1, lz1, _p2), pt(lx0, ly1, lz1, _p3));
    // -Z back
    if (!skipBack) {
      this.addQuad(slot, pt(lx1, ly0, lz0, _p0), pt(lx0, ly0, lz0, _p1), pt(lx0, ly1, lz0, _p2), pt(lx1, ly1, lz0, _p3));
    }
    // +X right jamb
    this.addQuad(slot, pt(lx1, ly0, lz1, _p0), pt(lx1, ly0, lz0, _p1), pt(lx1, ly1, lz0, _p2), pt(lx1, ly1, lz1, _p3));
    // -X left jamb
    this.addQuad(slot, pt(lx0, ly0, lz0, _p0), pt(lx0, ly0, lz1, _p1), pt(lx0, ly1, lz1, _p2), pt(lx0, ly1, lz0, _p3));
    // +Y top lintel/sill cap
    this.addQuad(slot, pt(lx0, ly1, lz1, _p0), pt(lx1, ly1, lz1, _p1), pt(lx1, ly1, lz0, _p2), pt(lx0, ly1, lz0, _p3));
    // -Y bottom soffit
    this.addQuad(slot, pt(lx0, ly0, lz0, _p0), pt(lx1, ly0, lz0, _p1), pt(lx1, ly0, lz1, _p2), pt(lx0, ly0, lz1, _p3));
  }

  /**
   * Emits a sloped wedge (used for architectural awnings & roof eaves) in facade-local space.
   */
  public addFacadeSlopedAwning(
    slot: BuildingMaterialSlot,
    frame: FacadeFrame,
    lx0: number,
    lx1: number,
    yWall: number,
    yFront: number,
    zOut: number,
    thickness: number,
  ): void {
    const pt = (x: number, y: number, z: number, out: THREE.Vector3) =>
      out
        .copy(frame.origin)
        .addScaledVector(frame.tangent, x)
        .addScaledVector(frame.up, y)
        .addScaledVector(frame.normal, z);

    // Top sloped fabric canopy
    this.addQuad(
      slot,
      pt(lx0, yFront, zOut, _p0),
      pt(lx1, yFront, zOut, _p1),
      pt(lx1, yWall, 0, _p2),
      pt(lx0, yWall, 0, _p3),
    );
    // Front valance lip
    this.addQuad(
      slot,
      pt(lx0, yFront - thickness, zOut, _p0),
      pt(lx1, yFront - thickness, zOut, _p1),
      pt(lx1, yFront, zOut, _p2),
      pt(lx0, yFront, zOut, _p3),
    );
    // Underside soffit
    this.addQuad(
      slot,
      pt(lx0, yWall - thickness * 0.65, 0, _p0),
      pt(lx1, yWall - thickness * 0.65, 0, _p1),
      pt(lx1, yFront - thickness, zOut, _p2),
      pt(lx0, yFront - thickness, zOut, _p3),
    );
    // Left triangular/trapezoid side cap
    this.addQuad(
      slot,
      pt(lx0, yWall - thickness * 0.65, 0, _p0),
      pt(lx0, yFront - thickness, zOut, _p1),
      pt(lx0, yFront, zOut, _p2),
      pt(lx0, yWall, 0, _p3),
    );
    // Right side cap
    this.addQuad(
      slot,
      pt(lx1, yFront - thickness, zOut, _p0),
      pt(lx1, yWall - thickness * 0.65, 0, _p1),
      pt(lx1, yWall, 0, _p2),
      pt(lx1, yFront, zOut, _p3),
    );
  }

  /**
   * Emits a vertical faceted prism/cylinder (used for porch columns, fence finials, water tanks).
   */
  public addCylinder(
    slot: BuildingMaterialSlot,
    cx: number,
    y0: number,
    cz: number,
    rBottom: number,
    rTop: number,
    height: number,
    segments = 8,
  ): void {
    const y1 = y0 + height;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);

      this.addQuad(
        slot,
        _p0.set(cx + c0 * rBottom, y0, cz + s0 * rBottom),
        _p1.set(cx + c1 * rBottom, y0, cz + s1 * rBottom),
        _p2.set(cx + c1 * rTop, y1, cz + s1 * rTop),
        _p3.set(cx + c0 * rTop, y1, cz + s0 * rTop),
      );

      // Top cap triangle
      if (rTop > 1e-4) {
        this.addTriangle(
          slot,
          _p0.set(cx, y1, cz),
          _p1.set(cx + c1 * rTop, y1, cz + s1 * rTop),
          _p2.set(cx + c0 * rTop, y1, cz + s0 * rTop),
        );
      }
    }
  }

  /**
   * Emits a pitched gabled roof with overhanging eaves, triangular gable walls, soffits, and ridge trim.
   */
  public addGabledRoof(
    roofSlot: BuildingMaterialSlot,
    gableWallSlot: BuildingMaterialSlot,
    trimSlot: BuildingMaterialSlot,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yBase: number,
    pitchHeight: number,
    overhang: number,
    ridgeAxis: 'x' | 'z',
  ): void {
    const rx0 = x0 - overhang;
    const rx1 = x1 + overhang;
    const rz0 = z0 - overhang;
    const rz1 = z1 + overhang;
    const yRidge = yBase + pitchHeight;
    const eaveDrop = overhang * (pitchHeight / Math.max(0.5, (ridgeAxis === 'z' ? x1 - x0 : z1 - z0) * 0.5));
    const yEave = yBase - Math.min(0.28, eaveDrop * 0.65);
    const thick = 0.14;

    if (ridgeAxis === 'z') {
      const mx = (x0 + x1) * 0.5;
      // Left roof slope (-X)
      this.addQuad(
        roofSlot,
        _p0.set(rx0, yEave + thick, rz0),
        _p1.set(rx0, yEave + thick, rz1),
        _p2.set(mx, yRidge + thick, rz1),
        _p3.set(mx, yRidge + thick, rz0),
      );
      // Right roof slope (+X)
      this.addQuad(
        roofSlot,
        _p0.set(rx1, yEave + thick, rz1),
        _p1.set(rx1, yEave + thick, rz0),
        _p2.set(mx, yRidge + thick, rz0),
        _p3.set(mx, yRidge + thick, rz1),
      );
      // Underside soffits so eaves look solid from below
      this.addQuad(
        trimSlot,
        _p0.set(rx0, yEave, rz1),
        _p1.set(rx0, yEave, rz0),
        _p2.set(mx, yRidge, rz0),
        _p3.set(mx, yRidge, rz1),
      );
      this.addQuad(
        trimSlot,
        _p0.set(rx1, yEave, rz0),
        _p1.set(rx1, yEave, rz1),
        _p2.set(mx, yRidge, rz1),
        _p3.set(mx, yRidge, rz0),
      );
      // Fascia boards at eaves
      this.addQuad(
        trimSlot,
        _p0.set(rx0, yEave, rz0),
        _p1.set(rx0, yEave, rz1),
        _p2.set(rx0, yEave + thick, rz1),
        _p3.set(rx0, yEave + thick, rz0),
      );
      this.addQuad(
        trimSlot,
        _p0.set(rx1, yEave, rz1),
        _p1.set(rx1, yEave, rz0),
        _p2.set(rx1, yEave + thick, rz0),
        _p3.set(rx1, yEave + thick, rz1),
      );
      // Front & Back gable end triangles (flush with walls z1 & z0)
      this.addTriangle(
        gableWallSlot,
        _p0.set(x0, yBase, z1),
        _p1.set(x1, yBase, z1),
        _p2.set(mx, yRidge, z1),
      );
      this.addTriangle(
        gableWallSlot,
        _p0.set(x1, yBase, z0),
        _p1.set(x0, yBase, z0),
        _p2.set(mx, yRidge, z0),
      );
      // Bargeboard fascia along gable edges
      this.addBox(trimSlot, mx - 0.1, yRidge + thick * 0.4, rz0 - 0.04, mx + 0.1, yRidge + thick + 0.09, rz1 + 0.04, true);
    } else {
      const mz = (z0 + z1) * 0.5;
      // Front roof slope (+Z)
      this.addQuad(
        roofSlot,
        _p0.set(rx0, yEave + thick, rz1),
        _p1.set(rx1, yEave + thick, rz1),
        _p2.set(rx1, yRidge + thick, mz),
        _p3.set(rx0, yRidge + thick, mz),
      );
      // Back roof slope (-Z)
      this.addQuad(
        roofSlot,
        _p0.set(rx1, yEave + thick, rz0),
        _p1.set(rx0, yEave + thick, rz0),
        _p2.set(rx0, yRidge + thick, mz),
        _p3.set(rx1, yRidge + thick, mz),
      );
      // Underside soffits
      this.addQuad(
        trimSlot,
        _p0.set(rx1, yEave, rz1),
        _p1.set(rx0, yEave, rz1),
        _p2.set(rx0, yRidge, mz),
        _p3.set(rx1, yRidge, mz),
      );
      this.addQuad(
        trimSlot,
        _p0.set(rx0, yEave, rz0),
        _p1.set(rx1, yEave, rz0),
        _p2.set(rx1, yRidge, mz),
        _p3.set(rx0, yRidge, mz),
      );
      // Fascia boards
      this.addQuad(
        trimSlot,
        _p0.set(rx0, yEave, rz1),
        _p1.set(rx1, yEave, rz1),
        _p2.set(rx1, yEave + thick, rz1),
        _p3.set(rx0, yEave + thick, rz1),
      );
      this.addQuad(
        trimSlot,
        _p0.set(rx1, yEave, rz0),
        _p1.set(rx0, yEave, rz0),
        _p2.set(rx0, yEave + thick, rz0),
        _p3.set(rx1, yEave + thick, rz0),
      );
      // +X and -X gable end triangles
      this.addTriangle(
        gableWallSlot,
        _p0.set(x1, yBase, z1),
        _p1.set(x1, yBase, z0),
        _p2.set(x1, yRidge, mz),
      );
      this.addTriangle(
        gableWallSlot,
        _p0.set(x0, yBase, z0),
        _p1.set(x0, yBase, z1),
        _p2.set(x0, yRidge, mz),
      );
      // Ridge cap beam
      this.addBox(trimSlot, rx0 - 0.04, yRidge + thick * 0.4, mz - 0.1, rx1 + 0.04, yRidge + thick + 0.09, mz + 0.1, true);
    }
  }

  /**
   * Emits a realistic 4-slope hipped roof with overhanging eaves, fascia trim, and top ridge beam.
   */
  public addHippedRoof(
    roofSlot: BuildingMaterialSlot,
    trimSlot: BuildingMaterialSlot,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yBase: number,
    pitchHeight: number,
    overhang: number,
  ): void {
    const rx0 = x0 - overhang;
    const rx1 = x1 + overhang;
    const rz0 = z0 - overhang;
    const rz1 = z1 + overhang;
    const w = rx1 - rx0;
    const d = rz1 - rz0;
    const yRidge = yBase + pitchHeight;
    const eaveH = 0.16;

    // Eave fascia collar around perimeter
    this.addBox(trimSlot, rx0, yBase - eaveH * 0.5, rz0, rx1, yBase + eaveH * 0.5, rz1, false);

    const yTop = yBase + eaveH * 0.5;
    if (d >= w) {
      const mx = (rx0 + rx1) * 0.5;
      const ridgeInset = w * 0.42;
      const rza = Math.min((rz0 + rz1) * 0.5 - 0.05, rz0 + ridgeInset);
      const rzb = Math.max((rz0 + rz1) * 0.5 + 0.05, rz1 - ridgeInset);

      // -X & +X trapezoid slopes
      this.addQuad(roofSlot, _p0.set(rx0, yTop, rz0), _p1.set(rx0, yTop, rz1), _p2.set(mx, yRidge, rzb), _p3.set(mx, yRidge, rza));
      this.addQuad(roofSlot, _p0.set(rx1, yTop, rz1), _p1.set(rx1, yTop, rz0), _p2.set(mx, yRidge, rza), _p3.set(mx, yRidge, rzb));
      // +Z & -Z triangular hips
      this.addTriangle(roofSlot, _p0.set(rx0, yTop, rz1), _p1.set(rx1, yTop, rz1), _p2.set(mx, yRidge, rzb));
      this.addTriangle(roofSlot, _p0.set(rx1, yTop, rz0), _p1.set(rx0, yTop, rz0), _p2.set(mx, yRidge, rza));
      // Ridge cap
      this.addBox(trimSlot, mx - 0.09, yRidge - 0.04, rza, mx + 0.09, yRidge + 0.08, rzb, true);
    } else {
      const mz = (rz0 + rz1) * 0.5;
      const ridgeInset = d * 0.42;
      const rxa = Math.min((rx0 + rx1) * 0.5 - 0.05, rx0 + ridgeInset);
      const rxb = Math.max((rx0 + rx1) * 0.5 + 0.05, rx1 - ridgeInset);

      this.addQuad(roofSlot, _p0.set(rx0, yTop, rz1), _p1.set(rx1, yTop, rz1), _p2.set(rxb, yRidge, mz), _p3.set(rxa, yRidge, mz));
      this.addQuad(roofSlot, _p0.set(rx1, yTop, rz0), _p1.set(rx0, yTop, rz0), _p2.set(rxa, yRidge, mz), _p3.set(rxb, yRidge, mz));
      this.addTriangle(roofSlot, _p0.set(rx1, yTop, rz1), _p1.set(rx1, yTop, rz0), _p2.set(rxb, yRidge, mz));
      this.addTriangle(roofSlot, _p0.set(rx0, yTop, rz0), _p1.set(rx0, yTop, rz1), _p2.set(rxa, yRidge, mz));
      this.addBox(trimSlot, rxa, yRidge - 0.04, mz - 0.09, rxb, yRidge + 0.08, mz + 0.09, true);
    }
  }

  public compile(): {
    slotGeometries: Partial<Record<BuildingMaterialSlot, THREE.BufferGeometry>>;
    triangleCount: number;
    slotCount: number;
    boundingBox: THREE.Box3;
  } {
    const slotGeometries: Partial<Record<BuildingMaterialSlot, THREE.BufferGeometry>> = {};
    let triangleCount = 0;
    let slotCount = 0;
    const boundingBox = new THREE.Box3();

    for (const [slot, data] of this.slots.entries()) {
      if (data.indices.length === 0) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(data.uvs, 2));
      geo.setIndex(data.indices);
      ensureAoUv(geo);
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      if (geo.boundingBox) {
        boundingBox.union(geo.boundingBox);
      }
      slotGeometries[slot] = geo;
      triangleCount += data.indices.length / 3;
      slotCount++;
    }

    return { slotGeometries, triangleCount, slotCount, boundingBox };
  }
}

// Reusable scratch vectors for geometry emission
const _p0 = new THREE.Vector3();
const _p1 = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _p3 = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _n = new THREE.Vector3();

// ============================================================================
// FACADE LOCAL FRAME (+X along wall, +Y up, +Z outward)
// ============================================================================

export interface FacadeFrame {
  origin: THREE.Vector3;
  tangent: THREE.Vector3;
  up: THREE.Vector3;
  normal: THREE.Vector3;
}

function getMassFacadeFrame(mass: MassVolume, side: SideKey): { frame: FacadeFrame; spanLength: number } {
  const up = new THREE.Vector3(0, 1, 0);
  switch (side) {
    case '+z':
      return {
        frame: {
          origin: new THREE.Vector3(mass.x0, 0, mass.z1),
          tangent: new THREE.Vector3(1, 0, 0),
          up,
          normal: new THREE.Vector3(0, 0, 1),
        },
        spanLength: mass.x1 - mass.x0,
      };
    case '-z':
      return {
        frame: {
          origin: new THREE.Vector3(mass.x1, 0, mass.z0),
          tangent: new THREE.Vector3(-1, 0, 0),
          up,
          normal: new THREE.Vector3(0, 0, -1),
        },
        spanLength: mass.x1 - mass.x0,
      };
    case '+x':
      return {
        frame: {
          origin: new THREE.Vector3(mass.x1, 0, mass.z1),
          tangent: new THREE.Vector3(0, 0, -1),
          up,
          normal: new THREE.Vector3(1, 0, 0),
        },
        spanLength: mass.z1 - mass.z0,
      };
    case '-x':
      return {
        frame: {
          origin: new THREE.Vector3(mass.x0, 0, mass.z0),
          tangent: new THREE.Vector3(0, 0, 1),
          up,
          normal: new THREE.Vector3(-1, 0, 0),
        },
        spanLength: mass.z1 - mass.z0,
      };
  }
}

// ============================================================================
// STEP 2: HEIGHT-BAND EXPOSED BOUNDARY SUBTRACTION
// ============================================================================

const PLANE_TOL = 0.02;
const MIN_EXPOSED_SPAN = 0.42;

function subtractIntervals1D(
  s0: number,
  s1: number,
  blockers: Array<[number, number]>,
): Array<{ a: number; b: number; clippedStart: boolean; clippedEnd: boolean }> {
  const valid = blockers
    .map(([a, b]): [number, number] => [Math.max(s0, a), Math.min(s1, b)])
    .filter(([a, b]) => b - a > 1e-4)
    .sort((u, v) => u[0] - v[0]);

  if (valid.length === 0) {
    return [{ a: s0, b: s1, clippedStart: false, clippedEnd: false }];
  }

  // Merge overlapping blockers
  const merged: Array<[number, number]> = [valid[0]];
  for (let i = 1; i < valid.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = valid[i];
    if (curr[0] <= prev[1] + 1e-4) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }

  const survivors: Array<{ a: number; b: number; clippedStart: boolean; clippedEnd: boolean }> = [];
  let cursor = s0;
  let clippedStart = false;

  for (const [b0, b1] of merged) {
    if (b0 > cursor + 1e-4) {
      survivors.push({ a: cursor, b: b0, clippedStart, clippedEnd: true });
    }
    cursor = Math.max(cursor, b1);
    clippedStart = true;
  }

  if (s1 > cursor + 1e-4) {
    survivors.push({ a: cursor, b: s1, clippedStart, clippedEnd: false });
  }

  return survivors;
}

export function resolveExposedBoundaries(masses: MassVolume[]): ExposedInterval[] {
  // Collect all vertical height-band endpoints across every mass
  const ySet = new Set<number>();
  for (const m of masses) {
    ySet.add(Number(m.y0.toFixed(4)));
    ySet.add(Number(m.y1.toFixed(4)));
  }
  const yBreaks = Array.from(ySet).sort((a, b) => a - b);

  const sides: SideKey[] = ['+x', '-x', '+z', '-z'];
  const exposed: ExposedInterval[] = [];

  for (const mass of masses) {
    for (const side of sides) {
      const { spanLength } = getMassFacadeFrame(mass, side);
      if (spanLength <= 1e-4) continue;

      for (let bi = 0; bi < yBreaks.length - 1; bi++) {
        const by0 = yBreaks[bi];
        const by1 = yBreaks[bi + 1];
        if (by1 <= mass.y0 + 1e-4 || by0 >= mass.y1 - 1e-4) continue;

        const bandY0 = Math.max(mass.y0, by0);
        const bandY1 = Math.min(mass.y1, by1);
        if (bandY1 - bandY0 < 0.15) continue;

        // Find all other masses touching/blocking this side plane in this height band
        const blockers: Array<[number, number]> = [];
        for (const other of masses) {
          if (other.id === mass.id) continue;
          if (other.y1 <= bandY0 + 1e-4 || other.y0 >= bandY1 - 1e-4) continue;

          if (side === '+x' && other.x0 <= mass.x1 + PLANE_TOL && other.x1 > mass.x1 - PLANE_TOL) {
            // +x tangent runs from mass.z1 -> mass.z0
            const sA = mass.z1 - Math.min(mass.z1, other.z1);
            const sB = mass.z1 - Math.max(mass.z0, other.z0);
            if (sB > sA) blockers.push([sA, sB]);
          } else if (side === '-x' && other.x1 >= mass.x0 - PLANE_TOL && other.x0 < mass.x0 + PLANE_TOL) {
            // -x tangent runs from mass.z0 -> mass.z1
            const sA = Math.max(mass.z0, other.z0) - mass.z0;
            const sB = Math.min(mass.z1, other.z1) - mass.z0;
            if (sB > sA) blockers.push([sA, sB]);
          } else if (side === '+z' && other.z0 <= mass.z1 + PLANE_TOL && other.z1 > mass.z1 - PLANE_TOL) {
            // +z tangent runs from mass.x0 -> mass.x1
            const sA = Math.max(mass.x0, other.x0) - mass.x0;
            const sB = Math.min(mass.x1, other.x1) - mass.x0;
            if (sB > sA) blockers.push([sA, sB]);
          } else if (side === '-z' && other.z1 >= mass.z0 - PLANE_TOL && other.z0 < mass.z0 + PLANE_TOL) {
            // -z tangent runs from mass.x1 -> mass.x0
            const sA = mass.x1 - Math.min(mass.x1, other.x1);
            const sB = mass.x1 - Math.max(mass.x0, other.x0);
            if (sB > sA) blockers.push([sA, sB]);
          }
        }

        const survivors = subtractIntervals1D(0, spanLength, blockers);
        survivors.forEach((seg, segIdx) => {
          if (seg.b - seg.a < MIN_EXPOSED_SPAN) return;
          exposed.push({
            id: `${mass.id}:${side}:b${bi}:s${segIdx}`,
            massId: mass.id,
            side,
            y0: bandY0,
            y1: bandY1,
            s0: seg.a,
            s1: seg.b,
            isOuterStart: !seg.clippedStart && seg.a < 1e-3,
            isOuterEnd: !seg.clippedEnd && spanLength - seg.b < 1e-3,
          });
        });
      }
    }
  }

  return exposed;
}

// ============================================================================
// STEP 3: LEGAL BAY QUANTIZATION & PLAN GENERATION
// ============================================================================

export function quantizeLegalBays(
  length: number,
  bayWidthMin: number,
  bayWidthMax: number,
  targetBayWidth: number,
): { count: number; bayWidth: number } | null {
  if (!Number.isFinite(length) || length <= 0 || bayWidthMin <= 0 || bayWidthMax < bayWidthMin) {
    return null;
  }
  const nMin = Math.max(1, Math.ceil(length / bayWidthMax - 1e-6));
  const nMax = Math.floor(length / bayWidthMin + 1e-6);
  if (nMin > nMax) return null;

  let bestN = nMin;
  let bestPenalty = Infinity;
  for (let k = nMin; k <= nMax; k++) {
    const w = length / k;
    if (w < bayWidthMin - 1e-4 || w > bayWidthMax + 1e-4) continue;
    const rhythmPenalty = Math.abs(w - targetBayWidth);
    const symmetryBias = k % 2 === 1 ? -0.04 : 0; // Slight preference for balanced odd bays with central accent
    const score = rhythmPenalty + symmetryBias;
    if (score < bestPenalty) {
      bestPenalty = score;
      bestN = k;
    }
  }
  return { count: bestN, bayWidth: length / bestN };
}

export function createBuildingPlan(
  planId: string,
  seed: number,
  masses: MassVolume[],
  rooftopProps: RooftopPropSpec[] = [],
): BuildingPlan {
  const issues: string[] = [];

  for (const m of masses) {
    if (m.x1 <= m.x0 || m.z1 <= m.z0 || m.y1 <= m.y0) {
      issues.push(`Invalid mass volume dimensions on ${m.id}`);
    }
  }

  const exposedIntervals = resolveExposedBoundaries(masses);
  const placements: FacadePlacement[] = [];
  const massMap = new Map<string, MassVolume>(masses.map((m) => [m.id, m]));
  const rng = createSeededRng(seed);

  for (const interval of exposedIntervals) {
    const mass = massMap.get(interval.massId);
    if (!mass || mass.facadeRole === 'blank') continue;

    const span = interval.s1 - interval.s0;
    const isStreet = mass.streetSide === interval.side;
    const cornerMargin = mass.cornerPilasters ? 0.24 : 0.14;
    const usableStart = interval.s0 + (interval.isOuterStart ? cornerMargin : 0.12);
    const usableEnd = interval.s1 - (interval.isOuterEnd ? cornerMargin : 0.12);
    const usableSpan = usableEnd - usableStart;

    if (usableSpan < 0.85) continue;

    // Corner pilaster trims strictly on outer corners
    if (mass.cornerPilasters) {
      if (interval.isOuterStart) {
        placements.push({
          placementId: `${interval.id}:corner:start`,
          moduleId: 'pilaster_corner',
          massId: mass.id,
          intervalId: interval.id,
          side: interval.side,
          floorIndex: -1,
          s0: interval.s0,
          s1: interval.s0 + 0.22,
          y0: interval.y0,
          y1: interval.y1,
          role: 'corner',
        });
      }
      if (interval.isOuterEnd) {
        placements.push({
          placementId: `${interval.id}:corner:end`,
          moduleId: 'pilaster_corner',
          massId: mass.id,
          intervalId: interval.id,
          side: interval.side,
          floorIndex: -1,
          s0: interval.s1 - 0.22,
          s1: interval.s1,
          y0: interval.y0,
          y1: interval.y1,
          role: 'corner',
        });
      }
    }

    // Quantize horizontal bays cleanly without narrow remainders
    const minW = mass.bayWidthMin ?? 1.25;
    const maxW = mass.bayWidthMax ?? 2.35;
    const targetW = mass.targetBayWidth ?? (mass.facadeRole === 'shop' ? 1.85 : 1.68);
    const quantized = quantizeLegalBays(usableSpan, minW, maxW, targetW);
    if (!quantized) continue;

    // Ground floor awning spanning the street-facing shopfront
    if (
      mass.hasAwning &&
      isStreet &&
      interval.y0 <= mass.y0 + 0.05 &&
      interval.y1 >= mass.y0 + 2.55
    ) {
      placements.push({
        placementId: `${interval.id}:awning`,
        moduleId: 'awning_sloped',
        massId: mass.id,
        intervalId: interval.id,
        side: interval.side,
        floorIndex: 0,
        s0: usableStart + 0.06,
        s1: usableEnd - 0.06,
        y0: mass.y0 + 2.35,
        y1: mass.y0 + 2.75,
        role: 'awning',
      });
    }

    // Iterate over legal vertical floors inside this exposed height band
    const baseFloorStart = mass.y0 + mass.plinthHeight * 0.45;
    for (let f = 0; f < mass.floors; f++) {
      const fy0 = mass.y0 + f * mass.floorHeight;
      const fy1 = Math.min(mass.y1 - mass.corniceHeight * 0.5, fy0 + mass.floorHeight);
      if (fy1 <= interval.y0 + 0.25 || fy0 >= interval.y1 - 0.25) continue;
      if (fy1 - fy0 < 1.55) continue;

      // Inter-floor molded stringcourse ledge on multi-story facades
      if (f > 0 && mass.floors >= 2) {
        placements.push({
          placementId: `${interval.id}:f${f}:stringcourse`,
          moduleId: 'stringcourse_ledge',
          massId: mass.id,
          intervalId: interval.id,
          side: interval.side,
          floorIndex: f,
          s0: interval.s0,
          s1: interval.s1,
          y0: fy0 - 0.07,
          y1: fy0 + 0.07,
          role: 'trim',
        });
      }

      // Reserve central or offset bay for entrance door on ground floor facing street
      const reservedDoorBay =
        f === 0 && mass.hasDoor && isStreet
          ? quantized.count === 1
            ? 0
            : Math.floor(quantized.count / 2)
          : -1;

      for (let b = 0; b < quantized.count; b++) {
        const bs0 = usableStart + b * quantized.bayWidth;
        const bs1 = bs0 + quantized.bayWidth;
        const pid = `${interval.id}:f${f}:b${b}`;

        if (b === reservedDoorBay) {
          placements.push({
            placementId: pid,
            moduleId: mass.facadeRole === 'shop' ? 'door_shopfront' : 'door_framed',
            massId: mass.id,
            intervalId: interval.id,
            side: interval.side,
            floorIndex: f,
            s0: bs0,
            s1: bs1,
            y0: mass.y0,
            y1: Math.min(fy1 - 0.18, mass.y0 + 2.15),
            role: 'door',
          });
          continue;
        }

        if (f === 0 && mass.facadeRole === 'shop' && isStreet) {
          placements.push({
            placementId: pid,
            moduleId: 'window_storefront',
            massId: mass.id,
            intervalId: interval.id,
            side: interval.side,
            floorIndex: f,
            s0: bs0,
            s1: bs1,
            y0: Math.max(baseFloorStart, mass.y0 + 0.42),
            y1: Math.min(fy1 - 0.25, mass.y0 + 2.2),
            role: 'storefront',
          });
          continue;
        }

        // Standard window / balcony module selection
        const wantsBalcony =
          mass.hasBalconies &&
          f >= 1 &&
          isStreet &&
          (quantized.count <= 2 || b % 2 === 1 || rng() < 0.42);

        const winModule =
          mass.facadeRole === 'academic'
            ? 'window_tall_mullioned'
            : mass.facadeRole === 'cabin'
              ? 'window_cabin_timber'
              : wantsBalcony
                ? 'window_with_balcony'
                : 'window_recessed';

        const sillY = f === 0 ? Math.max(baseFloorStart + 0.28, fy0 + 0.72) : fy0 + 0.58;
        const headY = Math.min(fy1 - 0.26, fy0 + mass.floorHeight - 0.34);
        if (headY - sillY < 0.65) continue;

        placements.push({
          placementId: pid,
          moduleId: winModule,
          massId: mass.id,
          intervalId: interval.id,
          side: interval.side,
          floorIndex: f,
          s0: bs0,
          s1: bs1,
          y0: sillY,
          y1: headY,
          role: wantsBalcony ? 'balcony' : 'opening',
        });
      }
    }

    // Subtle cornice overhang along top of exposed facade
    if (mass.corniceHeight > 0 && Math.abs(interval.y1 - mass.y1) < 0.05 && span > 0.5) {
      placements.push({
        placementId: `${interval.id}:cornice`,
        moduleId: 'cornice_molded',
        massId: mass.id,
        intervalId: interval.id,
        side: interval.side,
        floorIndex: mass.floors,
        s0: interval.s0,
        s1: interval.s1,
        y0: mass.y1 - mass.corniceHeight,
        y1: mass.y1,
        role: 'trim',
      });
    }
  }

  return {
    planId,
    seed,
    masses,
    exposedIntervals,
    placements,
    rooftopProps,
    valid: issues.length === 0,
    issues,
  };
}

// ============================================================================
// STEP 4 & 5: MODULE REGISTRY & MATERIAL-SLOT COMPILER
// ============================================================================

function emitRecessedWindow(
  writer: SlotMeshWriter,
  frame: FacadeFrame,
  p: FacadePlacement,
  opts: {
    frameSlot: BuildingMaterialSlot;
    glassSlot: BuildingMaterialSlot;
    litChance: number;
    hasCrossMullion: boolean;
    hasShutters?: boolean;
    shutterSlot?: BuildingMaterialSlot;
    hasBalcony?: boolean;
  },
  rng: () => number,
): void {
  const bayW = p.s1 - p.s0;
  const winW = Math.min(bayW * 0.62, 1.18);
  const cx = (p.s0 + p.s1) * 0.5;
  const x0 = cx - winW * 0.5;
  const x1 = cx + winW * 0.5;
  const y0 = p.y0;
  const y1 = p.y1;
  const frameT = 0.085;
  const jambDepth = 0.13;

  // Deep shadow reveal backing pane (lit warm window or reflective dark glass)
  const paneSlot: BuildingMaterialSlot = rng() < opts.litChance ? 'windowLit' : opts.glassSlot;
  writer.addFacadeBox(paneSlot, frame, x0 + 0.04, y0 + 0.04, 0.0, x1 - 0.04, y1 - 0.04, 0.045, true);

  // Outer perimeter casing jambs (left, right, top lintel, projecting sill)
  writer.addFacadeBox(opts.frameSlot, frame, x0 - frameT, y0, 0.0, x0 + 0.03, y1, jambDepth, true);
  writer.addFacadeBox(opts.frameSlot, frame, x1 - 0.03, y0, 0.0, x1 + frameT, y1, jambDepth, true);
  // Projecting stone/wood lintel header
  writer.addFacadeBox(opts.frameSlot, frame, x0 - frameT * 1.45, y1 - 0.02, 0.0, x1 + frameT * 1.45, y1 + 0.14, jambDepth + 0.05, true);
  // Projecting sloped window sill ledge
  writer.addFacadeBox(opts.frameSlot, frame, x0 - frameT * 1.35, y0 - 0.1, 0.0, x1 + frameT * 1.35, y0 + 0.03, jambDepth + 0.08, true);

  // Interior mullions (vertical center bar + horizontal transom)
  if (opts.hasCrossMullion) {
    const mx = cx;
    const my = y0 + (y1 - y0) * 0.56;
    writer.addFacadeBox(opts.frameSlot, frame, mx - 0.028, y0 + 0.03, 0.03, mx + 0.028, y1 - 0.02, 0.095, true);
    writer.addFacadeBox(opts.frameSlot, frame, x0 + 0.03, my - 0.028, 0.03, x1 - 0.03, my + 0.028, 0.095, true);
  }

  // Optional decorative residential shutters
  if (opts.hasShutters && bayW - winW > 0.42) {
    const sw = Math.min(0.24, (bayW - winW) * 0.34);
    const sSlot = opts.shutterSlot ?? 'wood';
    writer.addFacadeBox(sSlot, frame, x0 - frameT - sw - 0.02, y0 + 0.02, 0.0, x0 - frameT - 0.02, y1 - 0.02, 0.075, true);
    writer.addFacadeBox(sSlot, frame, x1 + frameT + 0.02, y0 + 0.02, 0.0, x1 + frameT + sw + 0.02, y1 - 0.02, 0.075, true);
  }

  // Optional projecting Juliet / urban balcony with iron balustrade
  if (opts.hasBalcony) {
    const bx0 = x0 - 0.22;
    const bx1 = x1 + 0.22;
    const balDepth = 0.58;
    const slabY = y0 - 0.14;
    // Concrete/stone cantilevered balcony slab
    writer.addFacadeBox('trim', frame, bx0, slabY - 0.12, 0.0, bx1, slabY, balDepth, false);
    // Decorative support corbels beneath balcony
    writer.addFacadeBox('trim', frame, bx0 + 0.08, slabY - 0.28, 0.0, bx0 + 0.2, slabY - 0.12, balDepth * 0.65, true);
    writer.addFacadeBox('trim', frame, bx1 - 0.2, slabY - 0.28, 0.0, bx1 - 0.08, slabY - 0.12, balDepth * 0.65, true);
    // Wrought-iron top handrail & side rails
    const railH = 0.54;
    writer.addFacadeBox('darkMetal', frame, bx0 + 0.03, slabY + railH, balDepth - 0.07, bx1 - 0.03, slabY + railH + 0.055, balDepth - 0.01, false);
    writer.addFacadeBox('darkMetal', frame, bx0 + 0.03, slabY + railH, 0.0, bx0 + 0.08, slabY + railH + 0.055, balDepth - 0.01, false);
    writer.addFacadeBox('darkMetal', frame, bx1 - 0.08, slabY + railH, 0.0, bx1 - 0.03, slabY + railH + 0.055, balDepth - 0.01, false);
    // Vertical balusters
    const postCount = 5;
    for (let i = 0; i <= postCount; i++) {
      const px = bx0 + 0.05 + (i / postCount) * (bx1 - bx0 - 0.1);
      writer.addFacadeBox('darkMetal', frame, px - 0.02, slabY, balDepth - 0.06, px + 0.02, slabY + railH, balDepth - 0.02, false);
    }
  }
}

function emitFramedDoor(
  writer: SlotMeshWriter,
  frame: FacadeFrame,
  p: FacadePlacement,
  isShopfront: boolean,
): void {
  const bayW = p.s1 - p.s0;
  const doorW = Math.min(bayW * 0.68, isShopfront ? 1.32 : 1.05);
  const cx = (p.s0 + p.s1) * 0.5;
  const x0 = cx - doorW * 0.5;
  const x1 = cx + doorW * 0.5;
  const y0 = p.y0;
  const y1 = p.y1;

  // Stone entry stoop step
  writer.addFacadeBox('plinthStone', frame, x0 - 0.18, y0, 0.0, x1 + 0.18, y0 + 0.16, 0.42, false);

  // Recessed door leaf (glazed wood/metal for shopfront, solid paneled timber for residential)
  writer.addFacadeBox(isShopfront ? 'darkMetal' : 'wood', frame, x0, y0 + 0.16, 0.0, x1, y1, 0.06, true);
  if (isShopfront) {
    writer.addFacadeBox('windowLit', frame, x0 + 0.12, y0 + 0.56, 0.04, x1 - 0.12, y1 - 0.14, 0.08, true);
  } else {
    // Upper transom light above residential door
    writer.addFacadeBox('windowLit', frame, x0 + 0.12, y1 - 0.42, 0.04, x1 - 0.12, y1 - 0.1, 0.08, true);
  }

  // Surrounding stone/trim portal jambs & projecting pediment lintel
  writer.addFacadeBox('trim', frame, x0 - 0.13, y0 + 0.16, 0.0, x0 + 0.02, y1, 0.16, true);
  writer.addFacadeBox('trim', frame, x1 - 0.02, y0 + 0.16, 0.0, x1 + 0.13, y1, 0.16, true);
  writer.addFacadeBox('trim', frame, x0 - 0.2, y1 - 0.02, 0.0, x1 + 0.2, y1 + 0.18, 0.24, true);
}

function emitStorefrontBay(
  writer: SlotMeshWriter,
  frame: FacadeFrame,
  p: FacadePlacement,
): void {
  const bayW = p.s1 - p.s0;
  const w = Math.min(bayW * 0.82, 1.65);
  const cx = (p.s0 + p.s1) * 0.5;
  const x0 = cx - w * 0.5;
  const x1 = cx + w * 0.5;

  // Bulkhead knee wall under display window
  writer.addFacadeBox('plinthStone', frame, x0 - 0.06, p.y0 - 0.36, 0.0, x1 + 0.06, p.y0, 0.12, true);
  // Wide illuminated display window pane
  writer.addFacadeBox('windowLit', frame, x0 + 0.04, p.y0 + 0.04, 0.0, x1 - 0.04, p.y1 - 0.04, 0.055, true);
  // Slim metallic storefront mullions & frame
  writer.addFacadeBox('darkMetal', frame, x0 - 0.05, p.y0, 0.0, x0 + 0.04, p.y1, 0.11, true);
  writer.addFacadeBox('darkMetal', frame, x1 - 0.04, p.y0, 0.0, x1 + 0.05, p.y1, 0.11, true);
  writer.addFacadeBox('darkMetal', frame, x0 - 0.05, p.y1 - 0.04, 0.0, x1 + 0.05, p.y1 + 0.06, 0.12, true);
  writer.addFacadeBox('darkMetal', frame, x0 - 0.05, p.y0 - 0.02, 0.0, x1 + 0.05, p.y0 + 0.05, 0.13, true);
  writer.addFacadeBox('darkMetal', frame, cx - 0.025, p.y0 + 0.04, 0.03, cx + 0.025, p.y1 - 0.04, 0.09, true);
}

export function compileBuildingPlan(plan: BuildingPlan): CompiledBuildingArchetype {
  const writer = new SlotMeshWriter();
  const rng = createSeededRng(plan.seed ^ 0x9e3779b9);
  const massMap = new Map<string, MassVolume>(plan.masses.map((m) => [m.id, m]));

  // 1. Emit closed structural mass shells (plinth base + main shaft + roof cap/parapet/pitched roof)
  for (const m of plan.masses) {
    // Ground stone foundation plinth
    if (m.plinthHeight > 0.05 && m.y0 <= 0.05) {
      const pPad = 0.07;
      writer.addBox(
        'plinthStone',
        m.x0 - pPad,
        m.y0,
        m.z0 - pPad,
        m.x1 + pPad,
        m.y0 + m.plinthHeight,
        m.z1 + pPad,
        true,
      );
      // Plinth bevel cap molding
      writer.addBox(
        'trim',
        m.x0 - pPad - 0.03,
        m.y0 + m.plinthHeight - 0.08,
        m.z0 - pPad - 0.03,
        m.x1 + pPad + 0.03,
        m.y0 + m.plinthHeight + 0.04,
        m.z1 + pPad + 0.03,
        true,
      );
    }

    // Main closed architectural mass body
    const bodyY0 = m.y0 <= 0.05 ? m.y0 + Math.max(0, m.plinthHeight - 0.02) : m.y0;
    writer.addBox(m.wallSlot, m.x0, bodyY0, m.z0, m.x1, m.y1, m.z1, m.y0 <= 0.05);

    // Roof closure & silhouette crown
    if (m.roofStyle === 'flat') {
      const pH = Math.max(0.24, m.parapetHeight);
      const wallT = 0.24;
      // Recessed roof deck slab
      writer.addBox('roof', m.x0 + wallT * 0.5, m.y1 - 0.05, m.z0 + wallT * 0.5, m.x1 - wallT * 0.5, m.y1 + 0.06, m.z1 - wallT * 0.5, true);
      // 4 parapet rim walls creating realistic architectural rooftop recess
      writer.addBox(m.wallSlot, m.x0, m.y1, m.z1 - wallT, m.x1, m.y1 + pH, m.z1, true);
      writer.addBox(m.wallSlot, m.x0, m.y1, m.z0, m.x1, m.y1 + pH, m.z0 + wallT, true);
      writer.addBox(m.wallSlot, m.x0, m.y1, m.z0 + wallT, m.x0 + wallT, m.y1 + pH, m.z1 - wallT, true);
      writer.addBox(m.wallSlot, m.x1 - wallT, m.y1, m.z0 + wallT, m.x1, m.y1 + pH, m.z1 - wallT, true);
      // Coping stone cap atop parapet
      const cPad = 0.06;
      writer.addBox('trim', m.x0 - cPad, m.y1 + pH, m.z1 - wallT - cPad, m.x1 + cPad, m.y1 + pH + 0.1, m.z1 + cPad, false);
      writer.addBox('trim', m.x0 - cPad, m.y1 + pH, m.z0 - cPad, m.x1 + cPad, m.y1 + pH + 0.1, m.z0 + wallT + cPad, false);
      writer.addBox('trim', m.x0 - cPad, m.y1 + pH, m.z0 + wallT, m.x0 + wallT + cPad, m.y1 + pH + 0.1, m.z1 - wallT, false);
      writer.addBox('trim', m.x1 - wallT - cPad, m.y1 + pH, m.z0 + wallT, m.x1 + cPad, m.y1 + pH + 0.1, m.z1 - wallT, false);
    } else if (m.roofStyle === 'gabled') {
      writer.addGabledRoof(
        'roof',
        m.wallSlot,
        m.facadeRole === 'cabin' ? 'wood' : 'trim',
        m.x0,
        m.x1,
        m.z0,
        m.z1,
        m.y1,
        m.roofPitchHeight ?? 1.75,
        m.roofOverhang ?? 0.36,
        m.roofRidgeAxis ?? 'z',
      );
    } else if (m.roofStyle === 'hipped') {
      writer.addHippedRoof(
        'roof',
        m.facadeRole === 'cabin' ? 'wood' : 'trim',
        m.x0,
        m.x1,
        m.z0,
        m.z1,
        m.y1,
        m.roofPitchHeight ?? 1.85,
        m.roofOverhang ?? 0.34,
      );
    }
  }

  // 2. Emit all validated facade placements via unified facade local frames
  for (const p of plan.placements) {
    const mass = massMap.get(p.massId);
    if (!mass) continue;
    const { frame } = getMassFacadeFrame(mass, p.side);

    switch (p.moduleId) {
      case 'pilaster_corner':
        writer.addFacadeBox('trim', frame, p.s0, p.y0 + mass.plinthHeight * 0.5, 0.0, p.s1, p.y1, 0.075, true);
        break;

      case 'stringcourse_ledge':
        writer.addFacadeBox('trim', frame, p.s0 - 0.04, p.y0, 0.0, p.s1 + 0.04, p.y1, 0.11, true);
        break;

      case 'cornice_molded':
        // Two-stepped classical cornice molding
        writer.addFacadeBox('trim', frame, p.s0 - 0.06, p.y0, 0.0, p.s1 + 0.06, p.y0 + (p.y1 - p.y0) * 0.45, 0.12, true);
        writer.addFacadeBox('trim', frame, p.s0 - 0.12, p.y0 + (p.y1 - p.y0) * 0.45, 0.0, p.s1 + 0.12, p.y1 + 0.04, 0.24, false);
        break;

      case 'window_recessed':
        emitRecessedWindow(
          writer,
          frame,
          p,
          {
            frameSlot: 'trim',
            glassSlot: 'glass',
            litChance: mass.facadeRole === 'residential' ? 0.72 : 0.62,
            hasCrossMullion: true,
            hasShutters: mass.facadeRole === 'residential',
            shutterSlot: 'wallSecondary',
          },
          rng,
        );
        break;

      case 'window_tall_mullioned':
        emitRecessedWindow(
          writer,
          frame,
          p,
          {
            frameSlot: 'trim',
            glassSlot: 'glass',
            litChance: 0.78,
            hasCrossMullion: true,
          },
          rng,
        );
        break;

      case 'window_cabin_timber':
        emitRecessedWindow(
          writer,
          frame,
          p,
          {
            frameSlot: 'wood',
            glassSlot: 'glass',
            litChance: 0.85,
            hasCrossMullion: true,
          },
          rng,
        );
        break;

      case 'window_with_balcony':
        emitRecessedWindow(
          writer,
          frame,
          p,
          {
            frameSlot: 'trim',
            glassSlot: 'glass',
            litChance: 0.65,
            hasCrossMullion: true,
            hasBalcony: true,
          },
          rng,
        );
        break;

      case 'door_framed':
        emitFramedDoor(writer, frame, p, false);
        break;

      case 'door_shopfront':
        emitFramedDoor(writer, frame, p, true);
        break;

      case 'window_storefront':
        emitStorefrontBay(writer, frame, p);
        break;

      case 'awning_sloped':
        writer.addFacadeSlopedAwning('awning', frame, p.s0, p.s1, p.y1, p.y0, 1.05, 0.16);
        // Subtle metallic support brackets under awning ends
        writer.addFacadeBox('darkMetal', frame, p.s0 + 0.08, p.y0 - 0.18, 0.0, p.s0 + 0.14, p.y0 - 0.08, 0.92, true);
        writer.addFacadeBox('darkMetal', frame, p.s1 - 0.14, p.y0 - 0.18, 0.0, p.s1 - 0.08, p.y0 - 0.08, 0.92, true);
        break;
    }
  }

  // 3. Emit rooftop mechanical & architectural crown props (chimneys, HVAC units, water tanks)
  for (const prop of plan.rooftopProps) {
    const hx = prop.w * 0.5;
    const hz = prop.d * 0.5;
    if (prop.kind === 'chimney') {
      writer.addBox('wallSecondary', prop.x - hx, prop.y, prop.z - hz, prop.x + hx, prop.y + prop.h, prop.z + hz, true);
      // Chimney stone crown cap + twin clay flue pots
      writer.addBox('trim', prop.x - hx - 0.08, prop.y + prop.h, prop.z - hz - 0.08, prop.x + hx + 0.08, prop.y + prop.h + 0.12, prop.z + hz + 0.08, false);
      writer.addCylinder('plinthStone', prop.x - hx * 0.35, prop.y + prop.h + 0.12, prop.z, 0.1, 0.09, 0.24, 6);
      writer.addCylinder('plinthStone', prop.x + hx * 0.35, prop.y + prop.h + 0.12, prop.z, 0.1, 0.09, 0.24, 6);
    } else if (prop.kind === 'hvac') {
      writer.addBox('plinthStone', prop.x - hx, prop.y, prop.z - hz, prop.x + hx, prop.y + prop.h, prop.z + hz, true);
      writer.addBox('darkMetal', prop.x - hx * 0.72, prop.y + prop.h, prop.z - hz * 0.72, prop.x + hx * 0.72, prop.y + prop.h + 0.09, prop.z + hz * 0.72, true);
    } else if (prop.kind === 'skylight') {
      writer.addBox('darkMetal', prop.x - hx, prop.y, prop.z - hz, prop.x + hx, prop.y + 0.16, prop.z + hz, true);
      writer.addBox('glass', prop.x - hx + 0.08, prop.y + 0.16, prop.z - hz + 0.08, prop.x + hx - 0.08, prop.y + prop.h, prop.z + hz - 0.08, true);
    } else if (prop.kind === 'watertank') {
      // Elevated cedar rooftop water tank on steel tripod legs
      const legH = prop.h * 0.45;
      for (const lx of [-hx * 0.6, hx * 0.6]) {
        for (const lz of [-hz * 0.6, hz * 0.6]) {
          writer.addBox('darkMetal', prop.x + lx - 0.05, prop.y, prop.z + lz - 0.05, prop.x + lx + 0.05, prop.y + legH, prop.z + lz + 0.05, true);
        }
      }
      writer.addCylinder('wood', prop.x, prop.y + legH, prop.z, hx, hx, prop.h * 0.55, 10);
      writer.addCylinder('roof', prop.x, prop.y + prop.h, prop.z, hx + 0.08, 0.02, 0.48, 10);
    }
  }

  const compiled = writer.compile();
  return {
    planId: plan.planId,
    slotGeometries: compiled.slotGeometries,
    triangleCount: compiled.triangleCount,
    slotCount: compiled.slotCount,
    boundingBox: compiled.boundingBox,
  };
}
