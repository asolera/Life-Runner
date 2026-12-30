import * as THREE from 'three';

/**
 * V2 Physically-Based Planar Puddle Reflection Pass:
 * - Strictly DISABLED when dry (rainIntensity < 0.015): zero swimming-pool look on dry asphalt
 *   or dry forest dirt, and skips the offscreen mirrored pass completely for higher desktop FPS!
 * - Shares the exact same `asphaltDataTex` / `dirtDataTex` puddle eligibility mask & `uForestWeight`
 *   as `v2RoadSurface.ts` so specular reflections align 1:1 with standing rainwater puddles on city
 *   asphalt and murky rut-pooled mud puddles on the forest dirt trail.
 */

const _biasMatrix = new THREE.Matrix4().set(
  0.5, 0.0, 0.0, 0.5,
  0.0, 0.5, 0.0, 0.5,
  0.0, 0.0, 0.5, 0.5,
  0.0, 0.0, 0.0, 1.0,
);
const _lookDir = new THREE.Vector3();
const _target = new THREE.Vector3();

export class PlanarRoadReflection {
  public readonly overlayMesh: THREE.Mesh;
  public readonly baseX: Float32Array;
  public readonly worldZ: Float32Array;

  private renderTarget: THREE.WebGLRenderTarget;
  private reflectCamera: THREE.PerspectiveCamera;
  private clipPlane: THREE.Plane;
  private textureMatrix = new THREE.Matrix4();
  private material: THREE.ShaderMaterial;
  private enabled: boolean;
  private readonly compactGpu: boolean;
  private activeWetness = 0;
  private frameCounter = 0;
  private prevVis: boolean[] = [];

  constructor(
    asphaltDataTex: THREE.DataTexture,
    dirtDataTex: THREE.DataTexture,
    enabled: boolean,
    compactGpu = false,
  ) {
    this.enabled = enabled;
    this.compactGpu = compactGpu;

    const initSize = compactGpu ? 256 : 384;
    this.renderTarget = new THREE.WebGLRenderTarget(initSize, initSize, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });

    this.reflectCamera = new THREE.PerspectiveCamera(58, 1, 0.1, 240);
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.01);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        tReflection: { value: this.renderTarget.texture },
        tAsphaltData: { value: asphaltDataTex },
        tDirtData: { value: dirtDataTex },
        uTextureMatrix: { value: this.textureMatrix },
        uUvOffsetY: { value: 0 },
        uTime: { value: 0 },
        uWetness: { value: 0 },
        uRainIntensity: { value: 0 },
        uForestWeight: { value: 0 },
        uFogColor: { value: new THREE.Color('#cbe6f7') },
        uFogNear: { value: 40 },
        uFogFar: { value: 114 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 uTextureMatrix;
        varying vec4 vReflectCoord;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vFogDepth;

        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          vReflectCoord = uTextureMatrix * worldPos;
          vec4 mvPos = viewMatrix * worldPos;
          vFogDepth = -mvPos.z;
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tReflection;
        uniform sampler2D tAsphaltData;
        uniform sampler2D tDirtData;
        uniform float uUvOffsetY;
        uniform float uTime;
        uniform float uWetness;
        uniform float uRainIntensity;
        uniform float uForestWeight;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;

        varying vec4 vReflectCoord;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vFogDepth;

        vec2 evalRippleDistort(vec2 uv, float t) {
          vec2 cellScale = vec2(7.0, 9.0);
          vec2 p = uv * cellScale;
          vec2 id = floor(p - 0.5);
          vec2 f = p - id;
          vec2 offset = vec2(0.0);

          for (int dy = 0; dy <= 1; dy++) {
            for (int dx = 0; dx <= 1; dx++) {
              vec2 nb = id + vec2(float(dx), float(dy));
              float h1 = fract(sin(dot(nb, vec2(127.1, 311.7))) * 43758.5453);
              float h2 = fract(sin(dot(nb, vec2(269.5, 183.3))) * 43758.5453);
              float phase = fract(t * (0.95 + h1 * 0.55) + h2);
              vec2 center = vec2(float(dx), float(dy)) + vec2(0.25 + 0.5 * h1, 0.25 + 0.5 * h2);
              vec2 diff = f - center;
              float dist = length(diff);
              float radius = phase * 0.48;
              float ring = exp(-pow((dist - radius) * 14.0, 2.0)) * (1.0 - phase);
              float wave = sin((dist - radius) * 34.0) * ring;
              offset += (diff / max(0.001, dist)) * wave;
            }
          }
          return offset;
        }

        void main() {
          if (uWetness < 0.015) discard;

          vec2 projUv = vReflectCoord.xy / max(0.0001, vReflectCoord.w);
          if (projUv.x < 0.0 || projUv.x > 1.0 || projUv.y < 0.0 || projUv.y > 1.0) {
            discard;
          }

          // Sample the EXACT same shared puddle eligibility channel (.b) as v2RoadSurface.ts!
          vec2 roadUv = vec2(vUv.x, vUv.y * 14.0 + uUvOffsetY);
          float asphPuddle = texture2D(tAsphaltData, roadUv).b;
          vec4 dirtDat = texture2D(tDirtData, roadUv);
          float organicBlend = clamp(uForestWeight * 1.25 - 0.125 + (dirtDat.g - 0.5) * 0.22, 0.0, 1.0);
          float fw = smoothstep(0.0, 1.0, mix(uForestWeight, organicBlend, step(0.01, uForestWeight) * step(uForestWeight, 0.99)));
          float puddleElig = mix(asphPuddle, dirtDat.b, fw);

          // Exact synchronized puddle basin fill (strictly 0 when dry)
          float puddleThresh = 1.0 - uWetness * 0.50;
          float puddleFill = smoothstep(puddleThresh, puddleThresh + 0.20, puddleElig) * smoothstep(0.06, 0.28, uWetness);

          // Subtle wet-film grazing sheen only on wet urban asphalt (forest mud outside puddles stays diffused)
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = clamp(viewDir.y, 0.0, 1.0);
          float fresnel = 0.04 + 0.96 * pow(1.0 - ndotv, 3.2);

          float wetFilmSheen = (1.0 - fw) * smoothstep(0.30, 0.95, uWetness) * 0.025 * fresnel;
          float puddleStrength = puddleFill * mix(0.22, 0.18, fw) * (0.18 + fresnel * 0.55);
          float alpha = clamp(wetFilmSheen + puddleStrength, 0.0, 0.22);
          if (alpha < 0.008) discard;

          // Circular raindrop impact ripple distortion strictly inside active rainwater puddles
          float rippleGate = puddleFill * smoothstep(0.08, 0.45, uRainIntensity);
          vec2 rippleUv = rippleGate > 0.01
            ? evalRippleDistort(roadUv, uTime) * (0.0075 * rippleGate)
            : vec2(0.0);

          vec3 reflColor = texture2D(tReflection, clamp(projUv + rippleUv, 0.002, 0.998)).rgb * 0.72;

          // Murky warm earth-water tint on forest mud puddles vs clean cool-neutral water on city asphalt
          reflColor = mix(reflColor, reflColor * vec3(0.76, 0.67, 0.54), fw * 0.52);

          // Softly feather lateral road edges so reflections melt into curbs / grassy forest shoulders
          float edgeFade = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
          alpha *= edgeFade;

          // Match scene horizon fog so distant puddle reflections fade naturally into mist
          float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
          reflColor = mix(reflColor, uFogColor, fogFactor);
          alpha *= (1.0 - fogFactor * 0.88);

          gl_FragColor = vec4(reflColor, alpha);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(7.52, 175, 4, 32);
    this.overlayMesh = new THREE.Mesh(geo, this.material);
    this.overlayMesh.rotation.x = -Math.PI / 2;
    this.overlayMesh.position.set(0, 0.011, -65);
    this.overlayMesh.frustumCulled = false;
    this.overlayMesh.visible = false; // Starts dry -> hidden until rain begins!
    this.overlayMesh.updateMatrixWorld(true);

    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const count = posAttr.count;
    this.baseX = new Float32Array(count);
    this.worldZ = new Float32Array(count);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      tmp.fromBufferAttribute(posAttr, i);
      this.baseX[i] = tmp.x;
      tmp.applyMatrix4(this.overlayMesh.matrixWorld);
      this.worldZ[i] = tmp.z;
    }
  }

  public setSize(width: number, height: number): void {
    const scale = this.compactGpu ? 0.25 : 0.34;
    const maxDim = this.compactGpu ? 256 : 384;
    const rw = Math.max(128, Math.min(maxDim, Math.floor(width * scale)));
    const rh = Math.max(128, Math.min(maxDim, Math.floor(height * scale)));
    this.renderTarget.setSize(rw, rh);
    this.frameCounter = 0;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.overlayMesh.visible = false;
    }
  }

  public updateUniforms(
    time: number,
    roadUvOffsetY: number,
    wetness: number,
    rainIntensity: number,
    forestWeight: number,
    fogColor: THREE.Color,
    fogNear: number,
    fogFar: number,
  ): void {
    this.activeWetness = wetness;
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uUvOffsetY.value = roadUvOffsetY;
    u.uWetness.value = wetness;
    u.uRainIntensity.value = rainIntensity;
    u.uForestWeight.value = forestWeight;
    u.uFogColor.value.copy(fogColor);
    u.uFogNear.value = fogNear;
    u.uFogFar.value = fogFar;

    // Strictly hide planar reflection mesh when road is dry (zero swimming-pool sheen!)
    this.overlayMesh.visible = this.enabled && wetness >= 0.015;
  }

  /**
   * Renders the mirrored reflection scene into the offscreen target ONLY when wet.
   * Skips completely on dry roads for a substantial desktop FPS boost!
   */
  public renderReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    objectsToHide: THREE.Object3D[],
  ): void {
    if (!this.enabled || this.activeWetness < 0.015) return;

    // Refresh mirrored reflection every 2nd frame on desktop, every 3rd frame on mobile while wet
    const stride = this.compactGpu ? 3 : 2;
    const shouldRender = this.frameCounter % stride === 0;
    this.frameCounter++;
    if (!shouldRender) return;

    this.reflectCamera.fov = mainCamera.fov;
    this.reflectCamera.aspect = mainCamera.aspect;
    this.reflectCamera.near = mainCamera.near;
    this.reflectCamera.far = mainCamera.far;
    this.reflectCamera.updateProjectionMatrix();

    mainCamera.getWorldDirection(_lookDir);
    _target.copy(mainCamera.position).addScaledVector(_lookDir, 12);

    this.reflectCamera.position.set(
      mainCamera.position.x,
      -mainCamera.position.y,
      mainCamera.position.z,
    );
    this.reflectCamera.up.set(0, 1, 0);
    this.reflectCamera.lookAt(_target.x, -_target.y, _target.z);
    this.reflectCamera.updateMatrixWorld(true);

    this.textureMatrix.copy(_biasMatrix);
    this.textureMatrix.multiply(this.reflectCamera.projectionMatrix);
    this.textureMatrix.multiply(this.reflectCamera.matrixWorldInverse);

    this.prevVis.length = objectsToHide.length;
    for (let i = 0; i < objectsToHide.length; i++) {
      this.prevVis[i] = objectsToHide[i].visible;
      objectsToHide[i].visible = false;
    }
    this.overlayMesh.visible = false;

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevClip = renderer.clippingPlanes;

    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [this.clipPlane];
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.reflectCamera);

    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;

    this.overlayMesh.visible = true;
    for (let i = 0; i < objectsToHide.length; i++) {
      objectsToHide[i].visible = this.prevVis[i];
    }
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.overlayMesh.geometry.dispose();
    this.material.dispose();
  }
}
