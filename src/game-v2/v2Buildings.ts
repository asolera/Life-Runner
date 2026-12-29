import * as THREE from 'three';
import type { WorldMaterialLibrary } from '../game/worldModels';
import {
  compileBuildingPlan,
  createBuildingPlan,
  SlotMeshWriter,
  type BuildingMaterialSlot,
  type CompiledBuildingArchetype,
  type MassVolume,
  type RooftopPropSpec,
} from './proceduralBuildings';
import type { V2ProceduralTextureSet } from './proceduralTextures';

/**
 * V2 Pre-Compiled Procedural Architectural Library
 * Pre-compiles validated compound-mass building plans into compact per-material-slot
 * indexed BufferGeometries once during V2 async loading:
 * - Zero runtime geometry allocation during gameplay
 * - Draw-call collapse: each multi-story detailed building renders in only 5–7 draw calls
 * - Deterministic geometry replay with world-distance physical UVs and AO channels
 */

export interface BuildingPalette {
  wallPrimary: THREE.Material;
  wallSecondary: THREE.Material;
  plinthStone: THREE.Material;
  trim: THREE.Material;
  roof: THREE.Material;
  glass: THREE.Material;
  windowLit: THREE.Material;
  darkMetal: THREE.Material;
  wood: THREE.Material;
  awning: THREE.Material;
  lampGlow: THREE.Material;
}

export interface V2BuildingLibrary {
  // Dedicated V2 architectural PBR materials
  archGlassMat: THREE.MeshPhysicalMaterial;
  limestoneTrimMat: THREE.MeshStandardMaterial;
  stripedAwningMat: THREE.MeshStandardMaterial;
  stripedAwningTealMat: THREE.MeshStandardMaterial;

  // Pre-compiled architectural archetypes
  schoolGateArch: CompiledBuildingArchetype;
  schoolPerimeterWall: CompiledBuildingArchetype;
  homeGardenWall: CompiledBuildingArchetype;
  schoolAcademicWings: CompiledBuildingArchetype[];
  urbanApartments: CompiledBuildingArchetype[];
  cornerShops: CompiledBuildingArchetype[];
  residentialHouses: CompiledBuildingArchetype[];
  forestCabins: CompiledBuildingArchetype[];

  dispose: () => void;
}

function createStripedAwningTexture(
  stripeHexA: string,
  stripeHexB: string,
  maxAniso: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const stripes = 8;
  const sw = size / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeHexA : stripeHexB;
    ctx.fillRect(i * sw, 0, sw, size);
  }

  // Subtle woven canvas fabric grain + weathering shading near valance bottom
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let y = 0; y < size; y += 4) {
    ctx.fillRect(0, y, size, 1);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, 'rgba(0,0,0,0.16)');
  grad.addColorStop(0.25, 'rgba(0,0,0,0.0)');
  grad.addColorStop(0.85, 'rgba(0,0,0,0.04)');
  grad.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  return tex;
}

// ============================================================================
// ARCHITECTURAL PLAN FACTORIES (Compound Massing, Setbacks, Wings & Roofs)
// ============================================================================

function buildSchoolGateArchArchetype(): CompiledBuildingArchetype {
  const writer = new SlotMeshWriter();

  // Twin monumental gate piers at x = ±4.65
  for (const px of [-4.65, 4.65]) {
    // Stepped stone foundation plinth
    writer.addBox('plinthStone', px - 0.78, 0.0, -0.78, px + 0.78, 0.45, 0.78, true);
    writer.addBox('trim', px - 0.72, 0.45, -0.72, px + 0.72, 0.62, 0.72, true);
    // Main rusticated brick pier shaft
    writer.addBox('wallPrimary', px - 0.58, 0.62, -0.58, px + 0.58, 4.18, 0.58, true);
    // Mid-height stone belt course
    writer.addBox('trim', px - 0.65, 2.35, -0.65, px + 0.65, 2.52, 0.65, true);
    // Classical stepped stone capital cornice
    writer.addBox('trim', px - 0.7, 4.18, -0.7, px + 0.7, 4.38, 0.7, false);
    writer.addBox('trim', px - 0.78, 4.38, -0.78, px + 0.78, 4.56, 0.78, false);
    // Decorative pedestal & warm wrought-iron gatehouse lantern on top of each pier
    writer.addBox('plinthStone', px - 0.34, 4.56, -0.34, px + 0.34, 4.78, 0.34, true);
    writer.addBox('darkMetal', px - 0.24, 4.78, -0.24, px + 0.24, 4.86, 0.24, true);
    writer.addBox('lampGlow', px - 0.18, 4.86, -0.18, px + 0.18, 5.26, 0.18, true);
    // Lantern corner mullions & pyramidal finial cap
    for (const cx of [-0.19, 0.19]) {
      for (const cz of [-0.19, 0.19]) {
        writer.addBox('darkMetal', px + cx - 0.025, 4.86, cz - 0.025, px + cx + 0.025, 5.28, cz + 0.025, true);
      }
    }
    writer.addCylinder('darkMetal', px, 5.26, 0, 0.28, 0.03, 0.3, 4);
  }

  // Lower & upper spanning wrought-iron archway truss beams
  writer.addBox('darkMetal', -4.2, 4.05, -0.18, 4.2, 4.24, 0.18, false);
  writer.addBox('darkMetal', -4.2, 4.62, -0.14, 4.2, 4.76, 0.14, false);

  // Rhythmic wrought-iron vertical balusters spanning between lower & upper beams (outside central plaque)
  for (let x = -3.85; x <= 3.85; x += 0.42) {
    if (Math.abs(x) < 1.92) continue;
    writer.addBox('darkMetal', x - 0.032, 4.24, -0.032, x + 0.032, 4.62, 0.032, true);
    // Decorative spear tip finial above upper rail
    writer.addCylinder('darkMetal', x, 4.76, 0, 0.045, 0.008, 0.18, 4);
  }

  // Ornamental diagonal corner knee braces connecting piers to overhead beam
  for (const side of [-1, 1]) {
    const px = side * 4.07;
    writer.addBox('darkMetal', px - side * 0.55, 3.65, -0.07, px, 4.05, 0.07, false);
  }

  // Central classical pedimented school crest frieze & signboard
  writer.addBox('trim', -2.02, 4.02, -0.22, 2.02, 4.96, 0.22, false);
  writer.addBox('wallPrimary', -1.82, 4.18, -0.26, 1.82, 4.8, 0.26, false);
  writer.addBox('trim', -1.62, 4.34, -0.29, 1.62, 4.64, 0.29, false);
  // Classical triangular gable pediment cap atop plaque
  writer.addGabledRoof('trim', 'trim', 'darkMetal', -2.06, 2.06, -0.24, 0.24, 4.96, 0.52, 0.08, 'z');

  const compiled = writer.compile();
  return {
    planId: 'landmark:school_gate_arch',
    slotGeometries: compiled.slotGeometries,
    triangleCount: compiled.triangleCount,
    slotCount: compiled.slotCount,
    boundingBox: compiled.boundingBox,
  };
}

function buildSchoolPerimeterWallArchetype(): CompiledBuildingArchetype {
  const writer = new SlotMeshWriter();

  // Stepped stone plinth curb (z in [-2.65, 2.65])
  writer.addBox('plinthStone', -0.38, 0.0, -2.65, 0.38, 0.34, 2.65, true);
  // Main brick knee wall
  writer.addBox('wallPrimary', -0.3, 0.34, -2.6, 0.3, 1.32, 2.6, true);
  // Molded limestone coping cap
  writer.addBox('trim', -0.39, 1.32, -2.68, 0.39, 1.48, 2.68, false);

  // Structural brick piers at bay endpoints
  for (const pz of [-2.45, 2.45]) {
    writer.addBox('plinthStone', -0.45, 0.0, pz - 0.34, 0.45, 0.4, pz + 0.34, true);
    writer.addBox('wallPrimary', -0.38, 0.4, pz - 0.28, 0.38, 2.28, pz + 0.28, true);
    writer.addBox('trim', -0.46, 2.28, pz - 0.36, 0.46, 2.46, pz + 0.36, false);
    writer.addCylinder('trim', 0, 2.46, pz, 0.16, 0.08, 0.18, 6);
  }

  // Wrought-iron top & bottom rails + spear-tipped fence pickets
  writer.addBox('darkMetal', -0.055, 1.56, -2.18, 0.055, 1.63, 2.18, false);
  writer.addBox('darkMetal', -0.06, 2.24, -2.18, 0.06, 2.33, 2.18, false);
  for (let z = -1.96; z <= 1.96; z += 0.392) {
    writer.addBox('darkMetal', -0.025, 1.48, z - 0.025, 0.025, 2.33, z + 0.025, true);
    writer.addCylinder('darkMetal', 0, 2.33, z, 0.04, 0.006, 0.16, 4);
  }

  const compiled = writer.compile();
  return {
    planId: 'wall:school_perimeter',
    slotGeometries: compiled.slotGeometries,
    triangleCount: compiled.triangleCount,
    slotCount: compiled.slotCount,
    boundingBox: compiled.boundingBox,
  };
}

function buildHomeGardenWallArchetype(): CompiledBuildingArchetype {
  const writer = new SlotMeshWriter();

  // Left & right low stucco garden wall segments flanking wooden entry gate
  for (const [z0, z1] of [
    [-2.55, -0.82],
    [0.82, 2.55],
  ] as const) {
    writer.addBox('plinthStone', -0.26, 0.0, z0, 0.26, 0.28, z1, true);
    writer.addBox('wallPrimary', -0.21, 0.28, z0, 0.21, 1.12, z1, true);
    writer.addBox('trim', -0.28, 1.12, z0 - 0.04, 0.28, 1.24, z1 + 0.04, false);
  }

  // Gate posts
  for (const pz of [-0.84, 0.84]) {
    writer.addBox('wallPrimary', -0.28, 0.0, pz - 0.16, 0.28, 1.38, pz + 0.16, true);
    writer.addBox('trim', -0.34, 1.38, pz - 0.22, 0.34, 1.5, pz + 0.22, false);
  }

  // Framed slatted timber garden gate
  writer.addBox('wood', -0.06, 0.18, -0.68, 0.06, 0.28, 0.68, false);
  writer.addBox('wood', -0.06, 1.05, -0.68, 0.06, 1.15, 0.68, false);
  for (let z = -0.6; z <= 0.6; z += 0.2) {
    writer.addBox('wood', -0.04, 0.12, z - 0.065, 0.04, 1.26, z + 0.065, true);
  }

  const compiled = writer.compile();
  return {
    planId: 'wall:home_garden',
    slotGeometries: compiled.slotGeometries,
    triangleCount: compiled.triangleCount,
    slotCount: compiled.slotCount,
    boundingBox: compiled.boundingBox,
  };
}

function buildSchoolAcademicWing(seed: number, variant: 0 | 1): CompiledBuildingArchetype {
  const masses: MassVolume[] =
    variant === 0
      ? [
          // Main 2-story classical school pavilion (streetSide '-x' faces the road)
          {
            id: 'mass:main',
            x0: -2.2,
            x1: 2.4,
            z0: -3.1,
            z1: 3.1,
            y0: 0,
            y1: 5.2,
            wallSlot: 'wallPrimary',
            facadeRole: 'academic',
            floors: 2,
            floorHeight: 2.45,
            plinthHeight: 0.62,
            corniceHeight: 0.34,
            parapetHeight: 0.36,
            roofStyle: 'flat',
            bayWidthMin: 1.3,
            bayWidthMax: 2.1,
            targetBayWidth: 1.72,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: true,
          },
          // Stepped projecting brick entry vestibule wing on street face
          {
            id: 'mass:entry_bay',
            x0: -2.65,
            x1: -2.2,
            z0: -1.1,
            z1: 1.1,
            y0: 0,
            y1: 5.7,
            wallSlot: 'wallSecondary',
            facadeRole: 'academic',
            floors: 2,
            floorHeight: 2.45,
            plinthHeight: 0.62,
            corniceHeight: 0.36,
            parapetHeight: 0.3,
            roofStyle: 'gabled',
            roofPitchHeight: 0.9,
            roofOverhang: 0.18,
            roofRidgeAxis: 'x',
            bayWidthMin: 1.2,
            bayWidthMax: 2.2,
            targetBayWidth: 1.8,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: true,
          },
        ]
      : [
          // Brick & limestone stepped classroom hall with pitched hipped roof
          {
            id: 'mass:hall',
            x0: -2.3,
            x1: 2.3,
            z0: -3.2,
            z1: 3.2,
            y0: 0,
            y1: 4.9,
            wallSlot: 'wallSecondary',
            facadeRole: 'academic',
            floors: 2,
            floorHeight: 2.32,
            plinthHeight: 0.58,
            corniceHeight: 0.3,
            parapetHeight: 0.0,
            roofStyle: 'hipped',
            roofPitchHeight: 1.45,
            roofOverhang: 0.34,
            bayWidthMin: 1.35,
            bayWidthMax: 2.15,
            targetBayWidth: 1.75,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: true,
          },
        ];

  const rooftopProps: RooftopPropSpec[] =
    variant === 0
      ? [{ id: 'prop:skylight', kind: 'skylight', x: 0.4, y: 5.26, z: 0, w: 1.8, h: 0.42, d: 2.8 }]
      : [{ id: 'prop:chimney', kind: 'chimney', x: 1.1, y: 5.5, z: -1.3, w: 0.68, h: 1.25, d: 0.68 }];

  const plan = createBuildingPlan(`school_wing:${variant}`, seed, masses, rooftopProps);
  return compileBuildingPlan(plan);
}

function buildUrbanApartmentArchetype(seed: number, variant: 0 | 1 | 2 | 3): CompiledBuildingArchetype {
  let masses: MassVolume[];
  let props: RooftopPropSpec[];

  if (variant === 0) {
    // 4-story stepped-setback urban apartment with rooftop penthouse & water tank
    masses = [
      {
        id: 'mass:base',
        x0: -3.0,
        x1: 3.0,
        z0: -3.4,
        z1: 3.4,
        y0: 0,
        y1: 7.4,
        wallSlot: 'wallPrimary',
        facadeRole: 'urban',
        floors: 3,
        floorHeight: 2.35,
        plinthHeight: 0.75,
        corniceHeight: 0.34,
        parapetHeight: 0.34,
        roofStyle: 'flat',
        bayWidthMin: 1.35,
        bayWidthMax: 2.15,
        targetBayWidth: 1.75,
        hasBalconies: true,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
      {
        id: 'mass:setback',
        x0: -2.0,
        x1: 2.4,
        z0: -2.5,
        z1: 2.5,
        y0: 7.4,
        y1: 9.85,
        wallSlot: 'wallSecondary',
        facadeRole: 'urban',
        floors: 1,
        floorHeight: 2.35,
        plinthHeight: 0,
        corniceHeight: 0.28,
        parapetHeight: 0.3,
        roofStyle: 'flat',
        bayWidthMin: 1.25,
        bayWidthMax: 2.1,
        targetBayWidth: 1.65,
        hasBalconies: false,
        streetSide: '-x',
        cornerPilasters: true,
      },
    ];
    props = [
      { id: 'prop:tank', kind: 'watertank', x: 1.1, y: 9.9, z: -1.1, w: 0.95, h: 1.45, d: 0.95 },
      { id: 'prop:hvac', kind: 'hvac', x: -0.6, y: 9.9, z: 1.1, w: 1.0, h: 0.45, d: 0.85 },
    ];
  } else if (variant === 1) {
    // Compound L-shaped courtyard apartment (demonstrates height-band exposed-boundary subtraction!)
    masses = [
      {
        id: 'mass:main_block',
        x0: -2.8,
        x1: 2.8,
        z0: -3.6,
        z1: 0.8,
        y0: 0,
        y1: 9.2,
        wallSlot: 'wallPrimary',
        facadeRole: 'urban',
        floors: 4,
        floorHeight: 2.22,
        plinthHeight: 0.72,
        corniceHeight: 0.34,
        parapetHeight: 0.36,
        roofStyle: 'flat',
        bayWidthMin: 1.3,
        bayWidthMax: 2.05,
        targetBayWidth: 1.65,
        hasBalconies: true,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
      {
        id: 'mass:side_wing',
        x0: -1.2,
        x1: 2.8,
        z0: 0.8,
        z1: 3.6,
        y0: 0,
        y1: 6.8,
        wallSlot: 'wallSecondary',
        facadeRole: 'urban',
        floors: 3,
        floorHeight: 2.22,
        plinthHeight: 0.72,
        corniceHeight: 0.3,
        parapetHeight: 0.3,
        roofStyle: 'flat',
        bayWidthMin: 1.2,
        bayWidthMax: 2.0,
        targetBayWidth: 1.55,
        hasBalconies: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
    ];
    props = [
      { id: 'prop:hvac1', kind: 'hvac', x: 0.8, y: 9.26, z: -1.6, w: 1.15, h: 0.48, d: 0.9 },
      { id: 'prop:sky1', kind: 'skylight', x: 0.9, y: 6.86, z: 2.2, w: 1.3, h: 0.32, d: 1.3 },
    ];
  } else if (variant === 2) {
    // Tall 5-story classic city corner tower with stepped crown & mechanical penthouse
    masses = [
      {
        id: 'mass:tower_shaft',
        x0: -2.9,
        x1: 2.9,
        z0: -2.9,
        z1: 2.9,
        y0: 0,
        y1: 11.1,
        wallSlot: 'wallPrimary',
        facadeRole: 'urban',
        floors: 5,
        floorHeight: 2.15,
        plinthHeight: 0.8,
        corniceHeight: 0.38,
        parapetHeight: 0.38,
        roofStyle: 'flat',
        bayWidthMin: 1.3,
        bayWidthMax: 2.05,
        targetBayWidth: 1.65,
        hasBalconies: true,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
      {
        id: 'mass:crown',
        x0: -1.7,
        x1: 1.7,
        z0: -1.7,
        z1: 1.7,
        y0: 11.1,
        y1: 12.6,
        wallSlot: 'wallSecondary',
        facadeRole: 'blank',
        floors: 1,
        floorHeight: 1.5,
        plinthHeight: 0,
        corniceHeight: 0.24,
        parapetHeight: 0.26,
        roofStyle: 'flat',
        cornerPilasters: true,
      },
    ];
    props = [{ id: 'prop:hvac_top', kind: 'hvac', x: 0, y: 12.66, z: 0, w: 1.2, h: 0.55, d: 1.1 }];
  } else {
    // Paired unequal-height urban townhouses (strict height-band seam subtraction!)
    masses = [
      {
        id: 'mass:town_north',
        x0: -2.7,
        x1: 2.7,
        z0: -3.5,
        z1: 0.0,
        y0: 0,
        y1: 7.1,
        wallSlot: 'wallPrimary',
        facadeRole: 'urban',
        floors: 3,
        floorHeight: 2.28,
        plinthHeight: 0.66,
        corniceHeight: 0.3,
        parapetHeight: 0.32,
        roofStyle: 'flat',
        bayWidthMin: 1.25,
        bayWidthMax: 1.95,
        targetBayWidth: 1.55,
        hasBalconies: true,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
      {
        id: 'mass:town_south',
        x0: -2.5,
        x1: 2.9,
        z0: 0.0,
        z1: 3.5,
        y0: 0,
        y1: 5.2,
        wallSlot: 'wallSecondary',
        facadeRole: 'residential',
        floors: 2,
        floorHeight: 2.42,
        plinthHeight: 0.66,
        corniceHeight: 0.26,
        parapetHeight: 0.0,
        roofStyle: 'gabled',
        roofPitchHeight: 1.35,
        roofOverhang: 0.28,
        roofRidgeAxis: 'z',
        bayWidthMin: 1.25,
        bayWidthMax: 1.95,
        targetBayWidth: 1.55,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
    ];
    props = [
      { id: 'prop:chim', kind: 'chimney', x: 1.2, y: 5.8, z: 2.1, w: 0.62, h: 1.2, d: 0.62 },
      { id: 'prop:hvac', kind: 'hvac', x: 0.6, y: 7.16, z: -1.8, w: 0.95, h: 0.42, d: 0.85 },
    ];
  }

  const plan = createBuildingPlan(`urban_apt:${variant}`, seed, masses, props);
  return compileBuildingPlan(plan);
}

function buildCornerShopArchetype(seed: number, variant: 0 | 1): CompiledBuildingArchetype {
  const masses: MassVolume[] =
    variant === 0
      ? [
          // Ground-floor wide storefront base with awning + upper recessed living apartment
          {
            id: 'mass:shop_base',
            x0: -2.8,
            x1: 2.8,
            z0: -3.2,
            z1: 3.2,
            y0: 0,
            y1: 3.2,
            wallSlot: 'wallPrimary',
            facadeRole: 'shop',
            floors: 1,
            floorHeight: 3.1,
            plinthHeight: 0.42,
            corniceHeight: 0.28,
            parapetHeight: 0.22,
            roofStyle: 'flat',
            bayWidthMin: 1.5,
            bayWidthMax: 2.3,
            targetBayWidth: 1.9,
            hasAwning: true,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: true,
          },
          {
            id: 'mass:upper_flat',
            x0: -2.1,
            x1: 2.8,
            z0: -2.8,
            z1: 2.8,
            y0: 3.2,
            y1: 5.65,
            wallSlot: 'wallSecondary',
            facadeRole: 'residential',
            floors: 1,
            floorHeight: 2.35,
            plinthHeight: 0,
            corniceHeight: 0.26,
            parapetHeight: 0,
            roofStyle: 'hipped',
            roofPitchHeight: 1.35,
            roofOverhang: 0.32,
            bayWidthMin: 1.35,
            bayWidthMax: 2.15,
            targetBayWidth: 1.75,
            hasBalconies: true,
            streetSide: '-x',
            cornerPilasters: true,
          },
        ]
      : [
          // Cozy single-story neighborhood bakery/café with pitched roof & high signboard parapet
          {
            id: 'mass:bakery',
            x0: -2.6,
            x1: 2.6,
            z0: -3.0,
            z1: 3.0,
            y0: 0,
            y1: 3.8,
            wallSlot: 'wallPrimary',
            facadeRole: 'shop',
            floors: 1,
            floorHeight: 3.55,
            plinthHeight: 0.42,
            corniceHeight: 0.34,
            parapetHeight: 0.45,
            roofStyle: 'flat',
            bayWidthMin: 1.45,
            bayWidthMax: 2.25,
            targetBayWidth: 1.85,
            hasAwning: true,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: true,
          },
        ];

  const props: RooftopPropSpec[] =
    variant === 0
      ? [{ id: 'prop:chim', kind: 'chimney', x: 1.4, y: 6.1, z: -1.1, w: 0.6, h: 1.15, d: 0.6 }]
      : [{ id: 'prop:hvac', kind: 'hvac', x: 0.7, y: 3.86, z: 0.2, w: 0.9, h: 0.42, d: 0.85 }];

  const plan = createBuildingPlan(`corner_shop:${variant}`, seed, masses, props);
  return compileBuildingPlan(plan);
}

function buildResidentialHouseArchetype(seed: number, variant: 0 | 1 | 2): CompiledBuildingArchetype {
  let masses: MassVolume[];
  let props: RooftopPropSpec[];

  if (variant === 0) {
    // Cozy 1.5-story gabled house + projecting front entryway wing
    masses = [
      {
        id: 'mass:house_main',
        x0: -2.0,
        x1: 2.2,
        z0: -2.6,
        z1: 2.6,
        y0: 0,
        y1: 3.35,
        wallSlot: 'wallPrimary',
        facadeRole: 'residential',
        floors: 1,
        floorHeight: 3.1,
        plinthHeight: 0.48,
        corniceHeight: 0.18,
        parapetHeight: 0,
        roofStyle: 'gabled',
        roofPitchHeight: 1.85,
        roofOverhang: 0.38,
        roofRidgeAxis: 'z',
        bayWidthMin: 1.35,
        bayWidthMax: 2.2,
        targetBayWidth: 1.72,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
      {
        id: 'mass:front_bay',
        x0: -2.75,
        x1: -2.0,
        z0: -2.2,
        z1: 0.2,
        y0: 0,
        y1: 2.95,
        wallSlot: 'wallSecondary',
        facadeRole: 'residential',
        floors: 1,
        floorHeight: 2.8,
        plinthHeight: 0.48,
        corniceHeight: 0.16,
        parapetHeight: 0,
        roofStyle: 'gabled',
        roofPitchHeight: 1.1,
        roofOverhang: 0.26,
        roofRidgeAxis: 'x',
        bayWidthMin: 1.2,
        bayWidthMax: 2.2,
        targetBayWidth: 1.7,
        hasDoor: false,
        streetSide: '-x',
        cornerPilasters: true,
      },
    ];
    props = [{ id: 'prop:chim', kind: 'chimney', x: 0.85, y: 4.1, z: -1.1, w: 0.62, h: 1.45, d: 0.62 }];
  } else if (variant === 1) {
    // Warm hipped-roof family house with two-story compound massing
    masses = [
      {
        id: 'mass:villa_main',
        x0: -2.3,
        x1: 2.3,
        z0: -2.7,
        z1: 2.7,
        y0: 0,
        y1: 4.85,
        wallSlot: 'wallPrimary',
        facadeRole: 'residential',
        floors: 2,
        floorHeight: 2.35,
        plinthHeight: 0.52,
        corniceHeight: 0.22,
        parapetHeight: 0,
        roofStyle: 'hipped',
        roofPitchHeight: 1.75,
        roofOverhang: 0.38,
        bayWidthMin: 1.35,
        bayWidthMax: 2.1,
        targetBayWidth: 1.7,
        hasBalconies: true,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
    ];
    props = [{ id: 'prop:chim', kind: 'chimney', x: 0.95, y: 5.5, z: 0.9, w: 0.64, h: 1.35, d: 0.64 }];
  } else {
    // L-shaped suburban cottage with lower side garage/sunroom annex
    masses = [
      {
        id: 'mass:cottage_core',
        x0: -2.2,
        x1: 2.2,
        z0: -2.8,
        z1: 0.8,
        y0: 0,
        y1: 3.8,
        wallSlot: 'wallPrimary',
        facadeRole: 'residential',
        floors: 1,
        floorHeight: 3.45,
        plinthHeight: 0.5,
        corniceHeight: 0.2,
        parapetHeight: 0,
        roofStyle: 'hipped',
        roofPitchHeight: 1.7,
        roofOverhang: 0.36,
        bayWidthMin: 1.3,
        bayWidthMax: 2.15,
        targetBayWidth: 1.65,
        hasDoor: true,
        streetSide: '-x',
        cornerPilasters: true,
      },
      {
        id: 'mass:sunroom',
        x0: -1.8,
        x1: 2.2,
        z0: 0.8,
        z1: 2.9,
        y0: 0,
        y1: 2.85,
        wallSlot: 'wallSecondary',
        facadeRole: 'residential',
        floors: 1,
        floorHeight: 2.65,
        plinthHeight: 0.5,
        corniceHeight: 0.16,
        parapetHeight: 0,
        roofStyle: 'gabled',
        roofPitchHeight: 0.95,
        roofOverhang: 0.28,
        roofRidgeAxis: 'x',
        bayWidthMin: 1.2,
        bayWidthMax: 2.0,
        targetBayWidth: 1.6,
        streetSide: '-x',
        cornerPilasters: false,
      },
    ];
    props = [{ id: 'prop:chim', kind: 'chimney', x: 0.9, y: 4.5, z: -1.4, w: 0.6, h: 1.35, d: 0.6 }];
  }

  const plan = createBuildingPlan(`residential_house:${variant}`, seed, masses, props);
  return compileBuildingPlan(plan);
}

function buildForestCabinArchetype(seed: number, variant: 0 | 1): CompiledBuildingArchetype {
  const masses: MassVolume[] =
    variant === 0
      ? [
          // Rustic woodland timber cabin with overhanging gabled roof & stone plinth
          {
            id: 'mass:cabin_body',
            x0: -2.1,
            x1: 2.3,
            z0: -2.5,
            z1: 2.5,
            y0: 0,
            y1: 2.95,
            wallSlot: 'wood',
            facadeRole: 'cabin',
            floors: 1,
            floorHeight: 2.75,
            plinthHeight: 0.56,
            corniceHeight: 0.14,
            parapetHeight: 0,
            roofStyle: 'gabled',
            roofPitchHeight: 1.95,
            roofOverhang: 0.52,
            roofRidgeAxis: 'z',
            bayWidthMin: 1.35,
            bayWidthMax: 2.2,
            targetBayWidth: 1.65,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: false,
          },
        ]
      : [
          // Two-part alpine ranger lodge with side hearth wing
          {
            id: 'mass:lodge_main',
            x0: -2.2,
            x1: 2.2,
            z0: -2.8,
            z1: 1.2,
            y0: 0,
            y1: 3.15,
            wallSlot: 'wood',
            facadeRole: 'cabin',
            floors: 1,
            floorHeight: 2.95,
            plinthHeight: 0.6,
            corniceHeight: 0.14,
            parapetHeight: 0,
            roofStyle: 'gabled',
            roofPitchHeight: 2.1,
            roofOverhang: 0.54,
            roofRidgeAxis: 'z',
            bayWidthMin: 1.35,
            bayWidthMax: 2.2,
            targetBayWidth: 1.75,
            hasDoor: true,
            streetSide: '-x',
            cornerPilasters: false,
          },
          {
            id: 'mass:lodge_annex',
            x0: -1.4,
            x1: 2.2,
            z0: 1.2,
            z1: 3.0,
            y0: 0,
            y1: 2.5,
            wallSlot: 'plinthStone',
            facadeRole: 'cabin',
            floors: 1,
            floorHeight: 2.35,
            plinthHeight: 0.4,
            corniceHeight: 0.12,
            parapetHeight: 0,
            roofStyle: 'gabled',
            roofPitchHeight: 1.0,
            roofOverhang: 0.36,
            roofRidgeAxis: 'x',
            bayWidthMin: 1.2,
            bayWidthMax: 2.0,
            targetBayWidth: 1.5,
            streetSide: '-x',
            cornerPilasters: false,
          },
        ];

  const props: RooftopPropSpec[] = [
    { id: 'prop:stone_chimney', kind: 'chimney', x: 1.05, y: 3.7, z: -0.9, w: 0.72, h: 1.65, d: 0.72 },
  ];

  const plan = createBuildingPlan(`forest_cabin:${variant}`, seed, masses, props);
  return compileBuildingPlan(plan);
}

// ============================================================================
// PUBLIC LIBRARY FACTORY & INSTANTIATION HELPERS
// ============================================================================

export function createV2BuildingLibrary(
  v2Tex: V2ProceduralTextureSet,
  maxAniso: number,
): V2BuildingLibrary {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const archetypes: CompiledBuildingArchetype[] = [];

  // Dedicated high-craft architectural PBR materials
  const archGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d3145,
    roughness: 0.12,
    metalness: 0.32,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.95,
  });

  const limestoneTrimMat = new THREE.MeshStandardMaterial({
    color: 0xeae1d3,
    map: v2Tex.stone.albedoDetail,
    normalMap: v2Tex.stone.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.88,
    roughnessMap: v2Tex.stone.roughnessMap,
    aoMap: v2Tex.stone.aoMap,
    aoMapIntensity: 0.55,
    envMapIntensity: 1.1,
  });

  const redStripeTex = createStripedAwningTexture('#c23f3f', '#f4ead8', maxAniso);
  const stripedAwningMat = new THREE.MeshStandardMaterial({
    map: redStripeTex,
    bumpMap: v2Tex.fabric.bumpMap,
    bumpScale: 0.035,
    roughness: 0.86,
    roughnessMap: v2Tex.fabric.roughnessMap,
    envMapIntensity: 1.0,
  });

  const tealStripeTex = createStripedAwningTexture('#2d6b66', '#f4ead8', maxAniso);
  const stripedAwningTealMat = new THREE.MeshStandardMaterial({
    map: tealStripeTex,
    bumpMap: v2Tex.fabric.bumpMap,
    bumpScale: 0.035,
    roughness: 0.86,
    roughnessMap: v2Tex.fabric.roughnessMap,
    envMapIntensity: 1.0,
  });

  textures.push(redStripeTex, tealStripeTex);
  materials.push(archGlassMat, limestoneTrimMat, stripedAwningMat, stripedAwningTealMat);

  // Pre-compile all architectural archetypes deterministically
  const schoolGateArch = buildSchoolGateArchArchetype();
  const schoolPerimeterWall = buildSchoolPerimeterWallArchetype();
  const homeGardenWall = buildHomeGardenWallArchetype();

  const schoolAcademicWings = [
    buildSchoolAcademicWing(10101, 0),
    buildSchoolAcademicWing(20202, 1),
  ];

  const urbanApartments = [
    buildUrbanApartmentArchetype(30301, 0),
    buildUrbanApartmentArchetype(30302, 1),
    buildUrbanApartmentArchetype(30303, 2),
    buildUrbanApartmentArchetype(30304, 3),
  ];

  const cornerShops = [
    buildCornerShopArchetype(40401, 0),
    buildCornerShopArchetype(40402, 1),
  ];

  const residentialHouses = [
    buildResidentialHouseArchetype(50501, 0),
    buildResidentialHouseArchetype(50502, 1),
    buildResidentialHouseArchetype(50503, 2),
  ];

  const forestCabins = [
    buildForestCabinArchetype(60601, 0),
    buildForestCabinArchetype(60602, 1),
  ];

  archetypes.push(
    schoolGateArch,
    schoolPerimeterWall,
    homeGardenWall,
    ...schoolAcademicWings,
    ...urbanApartments,
    ...cornerShops,
    ...residentialHouses,
    ...forestCabins,
  );

  return {
    archGlassMat,
    limestoneTrimMat,
    stripedAwningMat,
    stripedAwningTealMat,
    schoolGateArch,
    schoolPerimeterWall,
    homeGardenWall,
    schoolAcademicWings,
    urbanApartments,
    cornerShops,
    residentialHouses,
    forestCabins,
    dispose: () => {
      for (const arch of archetypes) {
        for (const geo of Object.values(arch.slotGeometries)) {
          geo?.dispose();
        }
      }
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

/**
 * Instantiates a pre-compiled architectural archetype as a lightweight THREE.Group
 * with one mesh per used semantic material slot (typically 5–7 draw calls total).
 */
export function instantiateCompiledBuilding(
  archetype: CompiledBuildingArchetype,
  palette: BuildingPalette,
  castShadow: boolean,
  receiveShadow = true,
): THREE.Group {
  const group = new THREE.Group();
  const entries = Object.entries(archetype.slotGeometries) as Array<
    [BuildingMaterialSlot, THREE.BufferGeometry]
  >;

  for (const [slot, geo] of entries) {
    const mat = palette[slot];
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow && slot !== 'windowLit' && slot !== 'lampGlow' && slot !== 'glass';
    mesh.receiveShadow = receiveShadow && slot !== 'windowLit' && slot !== 'lampGlow';
    group.add(mesh);
  }

  return group;
}

export function makeBuildingPalette(
  mats: WorldMaterialLibrary,
  buildings: V2BuildingLibrary,
  overrides: Partial<BuildingPalette> = {},
): BuildingPalette {
  return {
    wallPrimary: mats.creamPlaster,
    wallSecondary: mats.brickWall,
    plinthStone: mats.stone,
    trim: buildings.limestoneTrimMat,
    roof: mats.roofSlate,
    glass: buildings.archGlassMat,
    windowLit: mats.windowWarm,
    darkMetal: mats.darkMetal,
    wood: mats.barkDark,
    awning: buildings.stripedAwningMat,
    lampGlow: mats.lampGlow,
    ...overrides,
  };
}

/**
 * Builds the V2 monumental compiled School Gate Archway (5 draw calls total).
 */
export function buildV2SchoolGateArch(
  mats: WorldMaterialLibrary,
  buildings: V2BuildingLibrary,
): THREE.Group {
  const palette = makeBuildingPalette(mats, buildings, {
    wallPrimary: mats.brickWall,
    plinthStone: mats.stoneDark,
    trim: buildings.limestoneTrimMat,
    darkMetal: mats.darkMetal,
    lampGlow: mats.lampGlow,
  });
  return instantiateCompiledBuilding(buildings.schoolGateArch, palette, true, true);
}
