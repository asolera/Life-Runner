import * as THREE from 'three';

/**
 * V2 Atmospheric Rendering Systems:
 * 1. Procedural HDRI Equirectangular Environment Map (baked via PMREMGenerator for PBR reflections)
 * 2. Live Atmospheric Scattering Sky Dome (Rayleigh + Mie sun halo + FBM clouds + stars + lightning)
 * 3. Volumetric God Rays / Sunbeams streaming diagonally across the corridor
 */

export interface SkyAtmosphereParams {
  time: number;
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
  groundColor: THREE.Color;
  sunColor: THREE.Color;
  sunDirection: THREE.Vector3;
  sunsetWeight: number;
  nightWeight: number;
  rainIntensity: number;
  stormIntensity: number;
  lightningFlash: number;
}

/**
 * Builds a genuine floating-point HDRI equirectangular sky texture with bright >4.0 HDR sun lobe,
 * warm atmospheric horizon scatter, sky hemisphere gradient, and ground bounce, then pre-filters it
 * into a PMREM cubemap for realistic metallic/wet reflections across the entire V2 scene.
 */
export function createProceduralHdriEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
  const width = 128;
  const height = 64;
  const useFloat = renderer.capabilities.isWebGL2;

  const data = useFloat
    ? new Float32Array(width * height * 4)
    : new Uint8Array(width * height * 4);

  const sunDir = new THREE.Vector3(-0.32, 0.42, -0.85).normalize();
  const dir = new THREE.Vector3();

  for (let y = 0; y < height; y++) {
    // v = 0 at bottom, 1 at top (Three.js DataTexture default flipY = false -> row 0 = bottom)
    const v = (y + 0.5) / height;
    const phi = (v - 0.5) * Math.PI; // -PI/2 (nadir) to +PI/2 (zenith)
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);

    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const theta = (u - 0.5) * Math.PI * 2;
      dir.set(Math.sin(theta) * cosPhi, sinPhi, -Math.cos(theta) * cosPhi);

      let r = 0;
      let g = 0;
      let b = 0;

      if (sinPhi >= 0) {
        // Upper hemisphere: Rayleigh zenith-to-horizon scatter
        const h = Math.pow(1 - sinPhi, 2.2);
        r = THREE.MathUtils.lerp(0.28, 0.92, h);
        g = THREE.MathUtils.lerp(0.56, 0.94, h);
        b = THREE.MathUtils.lerp(0.95, 1.0, h);

        // Mie forward scattering halo + bright HDR sun disc (>4.0 linear radiance!)
        const sunDot = Math.max(0, dir.dot(sunDir));
        const mieHalo = Math.pow(sunDot, 10) * 1.15;
        const sunCore = Math.pow(sunDot, 160) * 6.5;
        r += mieHalo * 1.2 + sunCore * 1.15;
        g += mieHalo * 0.95 + sunCore * 1.0;
        b += mieHalo * 0.65 + sunCore * 0.8;
      } else {
        // Lower hemisphere: soft warm ground bounce for natural underside fill
        const gDepth = Math.min(1, -sinPhi * 2.5);
        r = THREE.MathUtils.lerp(0.45, 0.22, gDepth);
        g = THREE.MathUtils.lerp(0.42, 0.2, gDepth);
        b = THREE.MathUtils.lerp(0.38, 0.18, gDepth);
      }

      const idx = (y * width + x) * 4;
      if (useFloat) {
        const fArr = data as Float32Array;
        fArr[idx] = r;
        fArr[idx + 1] = g;
        fArr[idx + 2] = b;
        fArr[idx + 3] = 1.0;
      } else {
        const uArr = data as Uint8Array;
        uArr[idx] = Math.min(255, Math.round(Math.min(1, r) * 255));
        uArr[idx + 1] = Math.min(255, Math.round(Math.min(1, g) * 255));
        uArr[idx + 2] = Math.min(255, Math.round(Math.min(1, b) * 255));
        uArr[idx + 3] = 255;
      }
    }
  }

  const hdrTex = new THREE.DataTexture(
    data,
    width,
    height,
    THREE.RGBAFormat,
    useFloat ? THREE.FloatType : THREE.UnsignedByteType,
  );
  hdrTex.mapping = THREE.EquirectangularReflectionMapping;
  hdrTex.colorSpace = THREE.LinearSRGBColorSpace;
  hdrTex.magFilter = THREE.LinearFilter;
  hdrTex.minFilter = THREE.LinearFilter;
  hdrTex.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(hdrTex);

  hdrTex.dispose();
  pmrem.dispose();
  return envTarget;
}

/**
 * Live 3D Atmospheric Scattering Sky Dome (Rayleigh + Mie + FBM Clouds + Stars + Lightning).
 */
export class ProceduralSkyDome {
  public readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor() {
    const geometry = new THREE.SphereGeometry(200, 40, 28);
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uZenithColor: { value: new THREE.Color('#4a90d9') },
        uHorizonColor: { value: new THREE.Color('#cbe6f7') },
        uGroundColor: { value: new THREE.Color('#7a7d76') },
        uSunColor: { value: new THREE.Color('#fff2cc') },
        uSunDir: { value: new THREE.Vector3(-0.22, 0.36, -0.9).normalize() },
        uSunset: { value: 0 },
        uNight: { value: 0 },
        uRain: { value: 0 },
        uStorm: { value: 0 },
        uFlash: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uSunset;
        uniform float uNight;
        uniform float uRain;
        uniform float uStorm;
        uniform float uFlash;

        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float fbmClouds(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p = p * 2.04 + vec2(11.3, 5.7);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = dir.y;

          // 1. Rayleigh atmospheric gradient from horizon to zenith
          float horizonFactor = pow(1.0 - clamp(elev, 0.0, 1.0), 2.35);
          vec3 sky = mix(uZenithColor, uHorizonColor, horizonFactor);

          // Subtle ground bounce below horizon
          if (elev < 0.0) {
            sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.25, elev));
          }

          // 2. Restrained Mie forward scattering halo + soft celestial sun/moon disc
          float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
          float visibility = 1.0 - uStorm * 0.88 - uRain * 0.40;
          visibility = clamp(visibility, 0.04, 1.0);

          float mieWide = pow(sunDot, 7.0) * (0.06 + uSunset * 0.14) * (1.0 - uNight * 0.82);
          float mieTight = pow(sunDot, 48.0) * (0.14 + uSunset * 0.16) * (1.0 - uNight * 0.68);
          float disc = smoothstep(0.9975, 0.9992, sunDot) * (0.48 - uNight * 0.18);
          sky += uSunColor * (mieWide + mieTight + disc) * visibility;

          // 3. Curved-shell procedural FBM clouds in linear color space (seamless at night & during rain)
          float cloudCover = 0.0;
          if (elev > 0.01) {
            float shellY = sqrt(elev * elev + 0.18);
            vec2 cloudUv = dir.xz / (shellY + 0.24) * 1.25;
            cloudUv.y -= uTime * (0.022 + uStorm * 0.038);
            cloudUv.x += uTime * 0.008;
            float n = fbmClouds(cloudUv);

            float overcast = clamp(uRain * 0.85 + uStorm * 0.35, 0.0, 1.0);
            float cloudThreshold = mix(0.55, 0.34, overcast);
            float cloudMask = smoothstep(cloudThreshold, cloudThreshold + 0.30, n);
            // Smooth gradual rise from horizon so clouds never form a detached 3D rim
            cloudMask *= smoothstep(0.03, 0.38, elev);
            cloudCover = cloudMask;

            // Linear-space cloud colors anchored to sky palette so night/rain clouds stay naturally dark
            vec3 dayCloudBright = mix(vec3(0.54, 0.56, 0.58), uSunColor * 0.62, uSunset * 0.60 + mieWide * 0.55);
            vec3 dayCloudDark = mix(uHorizonColor * 0.55, vec3(0.11, 0.14, 0.19), overcast * 0.78);
            vec3 nightCloudBright = uHorizonColor * 1.15 + vec3(0.012, 0.018, 0.032);
            vec3 nightCloudDark = uZenithColor * 0.85 + vec3(0.004, 0.007, 0.014);

            vec3 cloudBright = mix(dayCloudBright, nightCloudBright, uNight);
            vec3 cloudDark = mix(dayCloudDark, nightCloudDark, uNight);
            vec3 cloudCol = mix(cloudDark, cloudBright, smoothstep(0.36, 0.84, n) * (1.0 - uStorm * 0.52));

            sky = mix(sky, cloudCol, cloudMask * mix(0.52, 0.78, overcast));
          }

          // 4. Twinkling night starfield (hidden behind clouds & rain)
          if (uNight > 0.08 && elev > 0.08) {
            float starClear = 1.0 - clamp(uRain * 0.92 + uStorm * 0.95 + cloudCover * 0.95, 0.0, 1.0);
            if (starClear > 0.02) {
              vec2 starCell = floor(dir.xz / (elev + 0.35) * 95.0);
              float starRand = hash21(starCell);
              if (starRand > 0.992) {
                float twinkle = 0.6 + 0.4 * sin(uTime * 3.8 + starRand * 200.0);
                float starAlpha = uNight * starClear * smoothstep(0.08, 0.35, elev) * twinkle;
                sky += vec3(0.78, 0.85, 0.96) * starAlpha * 0.85;
              }
            }
          }

          // 5. Electric storm sheet-lightning glow across upper clouds
          if (uFlash > 0.01) {
            sky += vec3(0.55, 0.68, 0.86) * uFlash * (0.18 + smoothstep(0.0, 0.5, elev) * 0.16);
          }

          // 6. Seamless horizon atmospheric mist blend into scene fog
          float horizonHaze = pow(1.0 - clamp(elev, 0.0, 1.0), 3.6);
          sky = mix(sky, uHorizonColor, horizonHaze * (0.42 + uRain * 0.48));

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
  }

  public update(params: SkyAtmosphereParams): void {
    const u = this.material.uniforms;
    u.uTime.value = params.time;
    u.uZenithColor.value.copy(params.zenithColor);
    u.uHorizonColor.value.copy(params.horizonColor);
    u.uGroundColor.value.copy(params.groundColor);
    u.uSunColor.value.copy(params.sunColor);
    u.uSunDir.value.copy(params.sunDirection);
    u.uSunset.value = params.sunsetWeight;
    u.uNight.value = params.nightWeight;
    u.uRain.value = params.rainIntensity;
    u.uStorm.value = params.stormIntensity;
    u.uFlash.value = params.lightningFlash;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * Volumetric God Rays / Sunbeams streaming diagonally across the corridor.
 * Uses additive custom GLSL with soft UV + Fresnel falloff and animated dust-streak shimmer.
 */
export class VolumetricLightShafts {
  public readonly group: THREE.Group;
  private material: THREE.ShaderMaterial;
  private meshes: THREE.Mesh[] = [];

  constructor() {
    this.group = new THREE.Group();

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#ffe5a8') },
        uIntensity: { value: 0.22 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying float vViewAlign;
        void main() {
          vUv = uv;
          vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
          // Fade out cleanly when viewed edge-on to avoid card artifacts
          vViewAlign = abs(dot(worldNormal, viewDir));
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        varying float vViewAlign;

        void main() {
          // Soft horizontal beam envelope + smooth vertical atmospheric dissipation
          float horiz = sin(vUv.x * 3.14159265);
          horiz = pow(max(0.0, horiz), 1.85);
          float vert = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.12, vUv.y);

          // Shimmering procedural light-ray striations inside the shaft
          float rays = 0.62 + 0.38 * sin(vUv.x * 18.0 + uTime * 0.55) * cos(vUv.x * 9.0 - uTime * 0.32);
          float alpha = horiz * vert * rays * smoothstep(0.08, 0.55, vViewAlign) * uIntensity;

          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
    });

    const planeGeo = new THREE.PlaneGeometry(7.2, 24);
    const configs: [number, number, number, number][] = [
      [-6.5, 10.5, -20, -0.34],
      [-4.2, 11.2, -33, -0.32],
      [-7.8, 10.8, -46, -0.36],
      [-3.5, 11.5, -60, -0.33],
      [-6.8, 11.0, -76, -0.35],
    ];

    for (const [x, y, z, rz] of configs) {
      const m = new THREE.Mesh(planeGeo, this.material);
      m.position.set(x, y, z);
      m.rotation.set(0.08, 0.22, rz);
      m.frustumCulled = false;
      this.group.add(m);
      this.meshes.push(m);
    }
  }

  public update(
    time: number,
    sunColor: THREE.Color,
    sunsetWeight: number,
    nightWeight: number,
    rainIntensity: number,
    curveAmount: number,
  ): void {
    // Volumetric shafts stay very subtle so they never wash out road readability
    const baseOpacity =
      (0.035 + sunsetWeight * 0.035 - nightWeight * 0.02) * (1 - rainIntensity * 0.9);
    const clamped = Math.max(0, baseOpacity);
    this.group.visible = clamped > 0.01;
    if (!this.group.visible) return;

    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uColor.value.copy(sunColor);
    this.material.uniforms.uIntensity.value = clamped;

    // Follow track curvature gently so shafts always frame the road ahead
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i];
      const d = -m.position.z;
      const baseOffset = i % 2 === 0 ? -6.2 : -3.8;
      m.position.x = baseOffset + curveAmount * d * d;
    }
  }

  public dispose(): void {
    if (this.meshes.length > 0) {
      this.meshes[0].geometry.dispose();
    }
    this.material.dispose();
  }
}
