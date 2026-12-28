import * as THREE from 'three';

/**
 * V2 True Planar Reflection Pass on the Curved Road Surface:
 * - Renders the 3D scene from a virtual camera mirrored across the road plane (y = 0)
 *   with an active clipping plane so underground geometry never bleeds in.
 * - Projects the mirrored reflection onto a bendable overlay strip flush with the road (y = 0.012),
 *   modulated by Fresnel grazing-angle falloff, procedural FBM puddle mask, and animated rain ripples!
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
  private frameCounter = 0;

  constructor(puddleMask: THREE.DataTexture, enabled: boolean) {
    this.enabled = enabled;

    // Compact reflection RT keeps desktop & mobile 60fps silky smooth while looking crisp on rippled asphalt
    this.renderTarget = new THREE.WebGLRenderTarget(384, 384, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });

    this.reflectCamera = new THREE.PerspectiveCamera(58, 1, 0.1, 160);
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.01);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        tReflection: { value: this.renderTarget.texture },
        tPuddleMask: { value: puddleMask },
        uTextureMatrix: { value: this.textureMatrix },
        uUvOffsetY: { value: 0 },
        uTime: { value: 0 },
        uWetness: { value: 0.22 },
        uRainIntensity: { value: 0 },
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
        uniform sampler2D tPuddleMask;
        uniform float uUvOffsetY;
        uniform float uTime;
        uniform float uWetness;
        uniform float uRainIntensity;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;

        varying vec4 vReflectCoord;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying float vFogDepth;

        void main() {
          vec2 projUv = vReflectCoord.xy / max(0.0001, vReflectCoord.w);
          if (projUv.x < 0.0 || projUv.x > 1.0 || projUv.y < 0.0 || projUv.y > 1.0) {
            discard;
          }

          // Sample scrolling procedural FBM puddle mask aligned with the road texture
          vec2 roadUv = vec2(vUv.x, vUv.y * 14.0 + uUvOffsetY);
          float puddle = texture2D(tPuddleMask, roadUv).r;

          // Subtle raindrop ripple distortion in the reflection when raining
          vec2 ripple = vec2(
            sin(roadUv.y * 28.0 + uTime * 9.0 + roadUv.x * 16.0),
            cos(roadUv.y * 22.0 - uTime * 7.5 + roadUv.x * 19.0)
          ) * (0.0022 + uRainIntensity * 0.0055);

          vec3 reflColor = texture2D(tReflection, clamp(projUv + ripple, 0.002, 0.998)).rgb;

          // Fresnel grazing-angle reflectivity (stronger toward the horizon, subtle right under feet)
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(0.0, viewDir.y), 2.6);

          // Combine subtle dry road sheen + vivid puddle mirror reflection during rain
          float mask = mix(0.28 + puddle * 0.72, 0.58 + puddle * 0.42, uRainIntensity);
          float alpha = clamp((0.06 + uWetness * 0.42) * mask * (0.35 + fresnel * 0.95), 0.0, 0.62);

          // Softly feather lateral road edges so reflection melts into the curbs
          float edgeFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
          alpha *= edgeFade;

          // Match scene horizon fog so reflections fade smoothly into mist
          float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
          reflColor = mix(reflColor, uFogColor, fogFactor);
          alpha *= (1.0 - fogFactor * 0.85);

          gl_FragColor = vec4(reflColor, alpha);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(7.52, 175, 4, 48);
    this.overlayMesh = new THREE.Mesh(geo, this.material);
    this.overlayMesh.rotation.x = -Math.PI / 2;
    this.overlayMesh.position.set(0, 0.012, -65);
    this.overlayMesh.frustumCulled = false;
    this.overlayMesh.visible = this.enabled;
    this.overlayMesh.updateMatrixWorld(true);

    // Record base vertex coordinates so the planar reflection overlay bends identically to the curved road!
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
    const scale = 0.34;
    const rw = Math.max(128, Math.min(384, Math.floor(width * scale)));
    const rh = Math.max(128, Math.min(384, Math.floor(height * scale)));
    this.renderTarget.setSize(rw, rh);
    this.frameCounter = 0;
  }

  public updateUniforms(
    time: number,
    roadUvOffsetY: number,
    rainIntensity: number,
    fogColor: THREE.Color,
    fogNear: number,
    fogFar: number,
  ): void {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uUvOffsetY.value = roadUvOffsetY;
    u.uRainIntensity.value = rainIntensity;
    // Subtle glossy asphalt sheen even when dry (0.18), ramping up to vivid wet mirror (0.95) in rain!
    u.uWetness.value = THREE.MathUtils.lerp(0.2, 0.95, rainIntensity);
    u.uFogColor.value.copy(fogColor);
    u.uFogNear.value = fogNear;
    u.uFogFar.value = fogFar;
  }

  /**
   * Renders the mirrored reflection scene into the offscreen target before the main frame draw.
   */
  public renderReflection(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    objectsToHide: THREE.Object3D[],
  ): void {
    if (!this.enabled) return;

    // Refresh mirrored reflection every 2nd frame (30Hz on 60Hz display) — indistinguishable on rippled asphalt
    // while cutting reflection pass GPU overhead in half!
    const shouldRender = this.frameCounter % 2 === 0;
    this.frameCounter++;
    if (!shouldRender) return;

    // 1. Mirror main camera across horizontal road plane y = 0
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

    // Compute projective texture matrix for exact planar UV alignment
    this.textureMatrix.copy(_biasMatrix);
    this.textureMatrix.multiply(this.reflectCamera.projectionMatrix);
    this.textureMatrix.multiply(this.reflectCamera.matrixWorldInverse);

    // 2. Hide road overlay & contact shadow during reflection pass so we reflect only objects above y = 0
    const prevVis = objectsToHide.map((o) => o.visible);
    for (const o of objectsToHide) o.visible = false;
    this.overlayMesh.visible = false;

    const prevTarget = renderer.getRenderTarget();
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevClip = renderer.clippingPlanes;

    renderer.shadowMap.autoUpdate = false;
    renderer.clippingPlanes = [this.clipPlane];
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear();
    renderer.render(scene, this.reflectCamera);

    // 3. Restore renderer state cleanly
    renderer.setRenderTarget(prevTarget);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadowAuto;

    this.overlayMesh.visible = true;
    for (let i = 0; i < objectsToHide.length; i++) {
      objectsToHide[i].visible = prevVis[i];
    }
  }

  public dispose(): void {
    this.renderTarget.dispose();
    this.overlayMesh.geometry.dispose();
    this.material.dispose();
  }
}
