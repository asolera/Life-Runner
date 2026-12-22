import * as THREE from 'three';

export interface ProceduralTextureSet {
  roadTexture: THREE.CanvasTexture;
  sideGroundTexture: THREE.CanvasTexture;
  contactShadowTexture: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates crisp procedural CanvasTextures with sRGB color space and max anisotropy
 * so the 3-lane track, meadow/sidewalks, and contact shadows look sharp on mobile & desktop.
 */
export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Road / trail texture (white base so material.color smoothly tints per biome!)
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rctx = roadCanvas.getContext('2d')!;

  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle organic grain / pebbles
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 198 + Math.floor((Math.random() - 0.5) * 42);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Subtle longitudinal tire/path tracks in each of the 3 lanes
  rctx.fillStyle = 'rgba(0, 0, 0, 0.045)';
  const laneCenters = [85, 256, 427];
  for (const cx of laneCenters) {
    rctx.fillRect(cx - 28, 0, 56, 512);
  }

  // Dashed lane divider lines between Lane -1 | 0 and Lane 0 | +1
  rctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  const dividerXs = [170, 342];
  for (const dx of dividerXs) {
    for (let y = 16; y < 512; y += 96) {
      rctx.fillRect(dx - 4, y, 8, 48);
    }
  }

  // Subtle curb edges along the outer road borders
  rctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  rctx.fillRect(0, 0, 12, 512);
  rctx.fillRect(500, 0, 12, 512);

  const roadTexture = new THREE.CanvasTexture(roadCanvas);
  roadTexture.colorSpace = THREE.SRGBColorSpace;
  roadTexture.wrapS = THREE.RepeatWrapping;
  roadTexture.wrapT = THREE.RepeatWrapping;
  roadTexture.repeat.set(1, 14);
  roadTexture.anisotropy = Math.min(8, maxAnisotropy);

  // 2. Side ground texture (soft grass / sidewalk paving tone, tinted by biome color)
  const sideCanvas = document.createElement('canvas');
  sideCanvas.width = 256;
  sideCanvas.height = 256;
  const sctx = sideCanvas.getContext('2d')!;
  sctx.fillStyle = '#e0e0e0';
  sctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 212 + Math.floor((Math.random() - 0.5) * 34);
    sctx.fillStyle = `rgb(${v},${v},${v})`;
    sctx.fillRect(x, y, 3, 3);
  }

  // Subtle horizontal paving seams near edge
  sctx.fillStyle = 'rgba(0,0,0,0.05)';
  for (let y = 0; y < 256; y += 64) {
    sctx.fillRect(0, y, 256, 2);
  }

  const sideGroundTexture = new THREE.CanvasTexture(sideCanvas);
  sideGroundTexture.colorSpace = THREE.SRGBColorSpace;
  sideGroundTexture.wrapS = THREE.RepeatWrapping;
  sideGroundTexture.wrapT = THREE.RepeatWrapping;
  sideGroundTexture.repeat.set(8, 20);
  sideGroundTexture.anisotropy = Math.min(8, maxAnisotropy);

  // 3. Soft radial contact shadow texture
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const shctx = shadowCanvas.getContext('2d')!;
  const grad = shctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(18, 12, 8, 0.58)');
  grad.addColorStop(0.55, 'rgba(18, 12, 8, 0.25)');
  grad.addColorStop(1, 'rgba(18, 12, 8, 0)');
  shctx.fillStyle = grad;
  shctx.fillRect(0, 0, 128, 128);

  const contactShadowTexture = new THREE.CanvasTexture(shadowCanvas);
  contactShadowTexture.colorSpace = THREE.SRGBColorSpace;

  return {
    roadTexture,
    sideGroundTexture,
    contactShadowTexture,
    dispose: () => {
      roadTexture.dispose();
      sideGroundTexture.dispose();
      contactShadowTexture.dispose();
    },
  };
}
