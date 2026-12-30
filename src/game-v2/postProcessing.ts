import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * V2 Post-Processing Pipeline:
 * 1. Light Scattering Bloom (UnrealBloomPass): soft luminous glow around sun, streetlamps, headlights, lightning & golden veggies
 * 2. Radial / Velocity Motion Blur: directional speed blur radiating from the forward vanishing point (surges during high speed & Turbo!)
 * 3. Filmic Color Correction & Split-Toning: adaptive Day / Sunset / Night / Storm color grading, contrast S-curve, saturation & subtle vignette
 */

const CinematicMotionAndColorShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uMotionBlur: { value: 0.0 },
    uCenter: { value: new THREE.Vector2(0.5, 0.53) },
    uExposure: { value: 1.04 },
    uContrast: { value: 1.07 },
    uSaturation: { value: 1.12 },
    uHighlightTint: { value: new THREE.Color('#fff5e6') },
    uShadowTint: { value: new THREE.Color('#dce8ff') },
    uVignette: { value: 0.28 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uMotionBlur;
    uniform vec2 uCenter;
    uniform float uExposure;
    uniform float uContrast;
    uniform float uSaturation;
    uniform vec3 uHighlightTint;
    uniform vec3 uShadowTint;
    uniform float uVignette;

    varying vec2 vUv;

    vec3 acesFilm(vec3 x) {
      float a = 2.51;
      float b = 0.03;
      float c = 2.43;
      float d = 0.59;
      float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    void main() {
      vec2 toEdge = vUv - uCenter;
      float dist = length(toEdge);

      // 1. Physically accurate linear-space radial velocity motion blur (crisp over Life in center)
      float edgeMask = smoothstep(0.14, 0.72, dist);
      float blurAmt = uMotionBlur * edgeMask;

      vec3 col = texture2D(tDiffuse, vUv).rgb;
      if (blurAmt > 0.006) {
        vec2 stepVec = toEdge * blurAmt * 0.25;
        vec3 acc = col * 0.32;
        acc += texture2D(tDiffuse, clamp(vUv - stepVec * 0.55, 0.001, 0.999)).rgb * 0.26;
        acc += texture2D(tDiffuse, clamp(vUv - stepVec * 1.15, 0.001, 0.999)).rgb * 0.20;
        acc += texture2D(tDiffuse, clamp(vUv - stepVec * 1.80, 0.001, 0.999)).rgb * 0.13;
        acc += texture2D(tDiffuse, clamp(vUv - stepVec * 2.50, 0.001, 0.999)).rgb * 0.09;
        col = acc;
      }

      // 2. HDR Exposure + ACES Filmic Tone Mapping + Linear-to-sRGB Output Conversion
      col *= uExposure;
      col = acesFilm(col);
      col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

      // 3. Filmic Color Correction: Contrast S-Curve + Saturation + Warm/Cool Split-Toning
      col = max(vec3(0.0), (col - 0.5) * uContrast + 0.5);

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      vec3 splitTint = mix(uShadowTint, uHighlightTint, smoothstep(0.18, 0.82, luma));
      col *= mix(vec3(1.0), splitTint, 0.24);

      // 4. Soft optical vignette (subtle frame grounding without darkening HUD readability)
      float vig = 1.0 - smoothstep(0.46, 1.05, dist) * uVignette;
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

export interface PostGradeParams {
  speedRatio: number; // 0..1
  boostFactor: number; // 0..1
  sunsetWeight: number;
  nightWeight: number;
  stormIntensity: number;
  lightningFlash: number;
}

const _dayHi = new THREE.Color('#fff4e2');
const _daySh = new THREE.Color('#dde9ff');
const _sunsetHi = new THREE.Color('#ffd0a3');
const _sunsetSh = new THREE.Color('#c9b8eb');
const _nightHi = new THREE.Color('#d2e4ff');
const _nightSh = new THREE.Color('#8ea8e6');
const _stormSh = new THREE.Color('#a8bed4');

export class V2PostProcessor {
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private cinematicPass: ShaderPass;
  private readonly bloomScale: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    compactGpu = false,
  ) {
    this.bloomScale = compactGpu ? 0.25 : 0.35;
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));

    // Compact soft bloom (0.25x on mobile, 0.35x on desktop) tuned so bright emissives glow without washing out the sky
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(
        Math.max(1, Math.floor(width * this.bloomScale)),
        Math.max(1, Math.floor(height * this.bloomScale)),
      ),
      0.10, // strength
      0.36, // radius
      1.05, // threshold
    );
    this.composer.addPass(this.bloomPass);

    // Unified radial Motion Blur + Filmic Color Grading pass
    this.cinematicPass = new ShaderPass(CinematicMotionAndColorShader);
    this.composer.addPass(this.cinematicPass);
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomPass.enabled = enabled;
  }

  public setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(width * this.bloomScale)),
      Math.max(1, Math.floor(height * this.bloomScale)),
    );
  }

  public update(params: PostGradeParams): void {
    // Keep bloom subtle in daylight so the sky never glares; softly accentuate lamps at night & lightning flashes
    if (this.bloomPass.enabled) {
      this.bloomPass.strength =
        0.09 +
        params.sunsetWeight * 0.04 +
        params.nightWeight * 0.09 +
        params.lightningFlash * 0.16;
      this.bloomPass.threshold = THREE.MathUtils.lerp(
        1.06,
        0.90,
        params.nightWeight * 0.75 + params.sunsetWeight * 0.25,
      );
    }

    const u = this.cinematicPass.uniforms;

    // Velocity-scaled Motion Blur (gentle sense of speed as pace climbs, dramatic surge during Turbo Boost!)
    u.uMotionBlur.value = params.speedRatio * 0.085 + params.boostFactor * 0.175;

    // Adaptive Color Correction & Split-Toning across Day -> Sunset -> Night -> Storm
    const hi: THREE.Color = u.uHighlightTint.value;
    const sh: THREE.Color = u.uShadowTint.value;
    hi.copy(_dayHi);
    sh.copy(_daySh);

    if (params.sunsetWeight > 0.01) {
      hi.lerp(_sunsetHi, params.sunsetWeight);
      sh.lerp(_sunsetSh, params.sunsetWeight);
    }
    if (params.nightWeight > 0.01) {
      hi.lerp(_nightHi, params.nightWeight);
      sh.lerp(_nightSh, params.nightWeight);
    }
    if (params.stormIntensity > 0.01) {
      sh.lerp(_stormSh, params.stormIntensity * 0.55);
    }

    u.uExposure.value = 0.98 + params.sunsetWeight * 0.02 - params.stormIntensity * 0.04;
    u.uContrast.value = 1.06 + params.sunsetWeight * 0.04 + params.nightWeight * 0.05;
    u.uSaturation.value = 1.12 + params.sunsetWeight * 0.1 - params.stormIntensity * 0.14;
    u.uVignette.value = 0.24 + params.nightWeight * 0.12 + params.boostFactor * 0.12;
  }

  public render(): void {
    this.composer.render();
  }

  public dispose(): void {
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
