import * as THREE from 'three';
import { SoundEffects } from '../game/audio';
import {
  BIOMES,
  evaluateBiomeAtDistance,
  evaluateTimeOfDay,
  evaluateWeatherAtDistance,
} from '../game/biomes';
import { animatePlayer, type PlayerRig } from '../game/playerModel';
import type {
  BiomeId,
  CollectibleKind,
  EasterEggKind,
  GameCallbacks,
  GamePhase,
  HudSnapshot,
  ObstacleKind,
  TimeOfDay,
  WeatherState,
} from '../game/types';
import {
  buildBoostPad,
  createWorldMaterials,
  type BoostPadEntity,
  type CollectibleEntity,
  type ObstacleEntity,
  type WorldMaterialLibrary,
} from '../game/worldModels';
import {
  createProceduralHdriEnvironment,
  ProceduralSkyDome,
  VolumetricLightShafts,
} from './atmosphereAndSky';
import { V2InstanceScatterSystem } from './instanceScattering';
import { PlanarRoadReflection } from './planarReflection';
import { V2PostProcessor } from './postProcessing';
import {
  createV2ProceduralTexturesAsync,
  ensureAoUv,
  type V2ProceduralTextureSet,
} from './proceduralTextures';
import {
  buildV2BackdropSceneryProp,
  buildV2SceneryProp,
  createV2FoliageLibrary,
  type V2FoliageLibrary,
} from './v2Foliage';
import {
  buildV2HighPolyCar,
  createV2VehicleAssets,
  type V2VehicleAssetLibrary,
} from './v2Vehicles';
import {
  buildV2Obstacle,
  createV2ObstacleLibrary,
  type V2ObstacleAssetLibrary,
} from './v2Obstacles';
import {
  buildV2Collectible,
  createV2CollectibleLibrary,
  type V2CollectibleAssetLibrary,
} from './v2Collectibles';
import { createV2PlayerModel, type V2PlayerBundle } from './v2PlayerModel';
import {
  buildV2SchoolGateArch,
  createV2BuildingLibrary,
  type V2BuildingLibrary,
} from './v2Buildings';
import {
  buildV2School4LifeLandmark,
  createV2School4LifeLibrary,
  type V2School4LifeLibrary,
} from './v2School4Life';
import {
  buildV2CondoCapigaiLandmark,
  createV2CondoCapigaiLibrary,
  type V2CondoCapigaiLibrary,
} from './v2CondoCapigai';
import {
  createV2RoadSurfaceSystem,
  type V2RoadSurfaceSystem,
} from './v2RoadSurface';
import {
  createVolumetricLampConeMaterial,
  enhanceV2Materials,
  prepareV2Group,
} from './worldEnhancements';

export interface V2LoadProgress {
  percent: number;
  label: string;
}

interface V2PrebuiltAssets {
  isSoftwareGl: boolean;
  isCompactGpu: boolean;
  renderer: THREE.WebGLRenderer;
  envRenderTarget: THREE.WebGLRenderTarget;
  v2Textures: V2ProceduralTextureSet;
  materials: WorldMaterialLibrary;
  vehicleAssets: V2VehicleAssetLibrary;
  foliageLib: V2FoliageLibrary;
  obstacleLib: V2ObstacleAssetLibrary;
  collectibleLib: V2CollectibleAssetLibrary;
  buildingLib: V2BuildingLibrary;
  school4LifeLib: V2School4LifeLibrary;
  condoCapigaiLib: V2CondoCapigaiLibrary;
  roadSurface: V2RoadSurfaceSystem;
  instanceScatter: V2InstanceScatterSystem;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

/**
 * Life Runner V2 Engine:
 * Identical gameplay to V1 while implementing 12 real-time visual rendering upgrades:
 * 1. Procedural FBM Noise     7. Planar Road Reflection
 * 2. Tangent-Space Normal Map 8. Atmospheric Light Scattering + Bloom
 * 3. Procedural Roughness Map 9. Enhanced 3D Particles (motes/fireflies/splashes/sparks)
 * 4. Ambient Occlusion Maps  10. Volumetric God Rays & Streetlamp Cones
 * 5. Procedural HDRI Sky IBL 11. Velocity Radial Motion Blur
 * 6. High-Res Soft Shadows   12. Filmic Color Correction & Split-Toning
 */

const HIGH_SCORE_STORAGE_KEY = 'coelha_runner_highscore_v2';

const LANE_WIDTH = 2.4;
const START_SPEED = 16.0;
const MAX_SPEED = 58.0;

const JUMP_VELOCITY = 14.5;
const GRAVITY = 36.5;
const SLIDE_DURATION = 0.62;
const EASTER_EGG_DURATION = 0.56;
const BOOST_DURATION = 3.6;
const BOOST_SPEED_ADD = 11.5;

interface ParticleSlot {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
  gravity: number;
}

interface BunnyPelletSlot {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  active: boolean;
}

interface RainSplashSlot {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  active: boolean;
}

interface SceneryItem {
  group: THREE.Group;
  baseX: number;
  z: number;
}

interface BendableTrackMesh {
  mesh: THREE.Mesh;
  baseX: Float32Array;
  worldZ: Float32Array;
}

// Reusable math objects (zero GC allocations inside render loop)
const _projVec = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _zenithColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _groundBounceColor = new THREE.Color();
const _sunDir = new THREE.Vector3();

const _dayZenith = new THREE.Color('#3e85d1');
const _forestZenith = new THREE.Color('#4d9d82');
const _homeZenith = new THREE.Color('#6f96c4');
const _sunsetZenith = new THREE.Color('#4a3060');
const _sunsetHorizon = new THREE.Color('#f48b53');
const _sunsetSunColor = new THREE.Color('#ffa259');
const _sunsetHemiSky = new THREE.Color('#ffb884');
const _sunsetHemiGround = new THREE.Color('#5a3e4a');
const _nightZenith = new THREE.Color('#060b1a');
const _nightHorizon = new THREE.Color('#192748');
const _nightSunColor = new THREE.Color('#b6cff7');
const _nightHemiSky = new THREE.Color('#354b80');
const _nightHemiGround = new THREE.Color('#182034');
const _stormSkyColor = new THREE.Color('#3b4a5c');
const _stormFogColor = new THREE.Color('#4e5f73');
const _nightStormSkyColor = new THREE.Color('#09101f');
const _nightStormFogColor = new THREE.Color('#131e33');
const _stormTargetSky = new THREE.Color();
const _stormTargetFog = new THREE.Color();
const _lightningFlashColor = new THREE.Color('#e2f0ff');

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectCompactMobileGpu(): boolean {
  try {
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    return coarse || uaMobile;
  } catch {
    return false;
  }
}

function loadSavedHighScore(): number {
  try {
    const raw = window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(score: number): void {
  try {
    window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage errors gracefully
  }
}

export class GameEngineV2 {
  private container: HTMLElement;
  private callbacks: GameCallbacks;
  private isSoftwareGl: boolean;
  private isCompactGpu: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.Fog;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  // V2 Advanced Rendering Systems
  private skyDome: ProceduralSkyDome;
  private godRays: VolumetricLightShafts;
  private planarReflection: PlanarRoadReflection;
  private postProcessor: V2PostProcessor | null = null;
  private instanceScatter: V2InstanceScatterSystem;
  private lampConeMat: THREE.ShaderMaterial;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private v2Textures: V2ProceduralTextureSet;
  private materials: WorldMaterialLibrary;
  private vehicleAssets: V2VehicleAssetLibrary;
  private foliageLib: V2FoliageLibrary;
  private obstacleLib: V2ObstacleAssetLibrary;
  private collectibleLib: V2CollectibleAssetLibrary;
  private buildingLib: V2BuildingLibrary;
  private school4LifeLib: V2School4LifeLibrary;
  private condoCapigaiLib: V2CondoCapigaiLibrary;
  private roadSurface: V2RoadSurfaceSystem;
  private sound: SoundEffects;

  private roadMaterial: THREE.MeshStandardMaterial;
  private roadScrollY = 0;
  private roadWetness = 0;
  private forestWeight = 0;
  private curbMaterial: THREE.MeshStandardMaterial;
  private sideGroundMaterial: THREE.MeshStandardMaterial;
  private roadMesh: THREE.Mesh;
  private bendableTrackMeshes: BendableTrackMesh[] = [];

  private playerBundle: V2PlayerBundle;
  private player: PlayerRig;
  private obstacles: ObstacleEntity[] = [];
  private collectibles: CollectibleEntity[] = [];
  private boostPads: BoostPadEntity[] = [];
  private scenery: SceneryItem[] = [];
  private backdropScenery: SceneryItem[] = [];
  private backdropGroup: THREE.Group;
  private particles: ParticleSlot[] = [];
  private pellets: BunnyPelletSlot[] = [];
  private rainSplashes: RainSplashSlot[] = [];
  private pelletGeo: THREE.SphereGeometry | null = null;
  private pelletMat: THREE.MeshStandardMaterial | null = null;
  private splashGeo: THREE.RingGeometry | null = null;
  private splashMat: THREE.MeshBasicMaterial | null = null;
  private pelletTimer = 3.8;
  private splashTimer = 0;

  // Dynamic Weather & 3D Lightning
  private rainIntensity = 0;
  private stormIntensity = 0;
  private currentWeather: WeatherState = 'clear';
  private currentTimeOfDay: TimeOfDay = 'day';
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private rainSpeeds: Float32Array | null = null;
  private readonly rainDropCount = 340;

  private lightningLines: THREE.LineSegments | null = null;
  private lightningPositions: Float32Array | null = null;
  private lightningFlash = 0;
  private lightningCooldown = 2.6;

  // Game state (identical to V1)
  private phase: GamePhase = 'menu';
  private paused = false;
  private score = 0;
  private distanceScoreAccum = 0;
  private highScore = loadSavedHighScore();
  private isNewRecord = false;
  private veggiesCollected = 0;
  private easterEggsDone = 0;

  private runTime = 0;
  private distance = 0;
  private speed = START_SPEED;
  private boostTimer = 0;
  private boostSpeedBonus = 0;
  private wavesSinceLastBoost = 2;

  private curveAmount = 0;
  private targetCurve = 0;
  private lastAppliedCurve = 0;
  private curvePhase: 'straight' | 'curving' = 'straight';
  private curvePhaseTimer = 7.5;
  private lastCurveSign = 1;

  private currentBiome: BiomeId = 'school';
  private activeSpawnBiome: BiomeId = 'school';

  private targetLane = 0;
  private playerX = 0;
  private prevPlayerX = 0;
  private playerY = 0;
  private velocityY = 0;
  private isGrounded = true;
  private isSliding = false;
  private slideTimer = 0;
  private fastFallQueuedSlide = false;
  private jumpBufferTimer = 0;
  private fallingIntoHole = false;

  private runCycle = 0;
  private idleTime = 0;
  private dustTimer = 0;

  private easterEggKind: EasterEggKind | null = null;
  private easterEggTime = 0;
  private easterEggCooldown = 0;

  private distUntilNextWave = 26;
  private distUntilNextScenery = 0;
  private distUntilNextBackdrop = 0;
  private nextLandmarkCountdown = 5;
  private nextLandmarkKind: 'school4life' | 'condo_capigai' = 'school4life';
  private nextLandmarkSide: -1 | 1 = 1;
  private lastLandmarkSpawnBiome: BiomeId = 'school';
  private skipNextScenerySide: -1 | 0 | 1 = 0;
  private nextFeedbackId = 1;

  private camShakeTimer = 0;
  private camShakeIntensity = 0;

  private frameId = 0;
  private lastTimestamp = 0;
  private disposed = false;
  private lastHudPushTime = 0;
  private lastPushedScore = -1;
  private reflectionHideList: THREE.Object3D[] = [];

  // Adaptive FPS guard (gracefully steps down optional effects only if sustained FPS drops on slower devices)
  private perfTier: 0 | 1 | 2 = 0;
  private perfSampleTime = 0;
  private perfSampleFrames = 0;
  private shadowFrameCounter = 0;
  private shadowEveryOtherFrame = false;

  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  /**
   * Asynchronously builds all V2 textures, HDRI environment, high-poly clearcoat vehicle meshes,
   * GPU instance scattering buffers, and compiles shaders across animation frames so the UI
   * renders a smooth, responsive loading bar with zero main-thread freezing.
   */
  public static async createAsync(
    container: HTMLElement,
    callbacks: GameCallbacks,
    onProgress?: (progress: V2LoadProgress) => void,
    isCancelled?: () => boolean,
  ): Promise<GameEngineV2 | null> {
    const report = (percent: number, label: string) => {
      onProgress?.({ percent: Math.round(percent), label });
    };

    report(6, 'Inicializando motor gráfico 3D V2...');
    await yieldFrame();
    if (isCancelled?.()) return null;

    const isSoftwareGl = detectSoftwareWebGL();
    const isCompactGpu = detectCompactMobileGpu();
    // Main V2 pipeline renders through EffectComposer offscreen target, so hardware canvas MSAA is unused
    // and disabling it avoids allocating an expensive 4x MSAA tile buffer on mobile GPUs.
    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, isCompactGpu ? 1.15 : 1.25),
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = isCompactGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    report(16, 'Gerando céu HDRI e iluminação atmosférica...');
    await yieldFrame();
    if (isCancelled?.()) {
      renderer.dispose();
      return null;
    }
    const envRenderTarget = createProceduralHdriEnvironment(renderer);

    // Build all procedural noise, normal, bump, roughness & AO textures incrementally
    const rawMaxAniso = renderer.capabilities.getMaxAnisotropy();
    const maxAniso = isCompactGpu ? Math.min(4, rawMaxAniso) : rawMaxAniso;
    const v2Textures = await createV2ProceduralTexturesAsync(
      maxAniso,
      (frac, detailLabel) => {
        report(22 + frac * 44, detailLabel);
      },
      isCancelled,
    );
    if (!v2Textures || isCancelled?.()) {
      v2Textures?.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }

    report(68, 'Esculpindo veículos high-poly com clearcoat...');
    await yieldFrame();
    if (isCancelled?.()) {
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const materials = createWorldMaterials();
    enhanceV2Materials(materials, v2Textures);
    const vehicleAssets = createV2VehicleAssets(v2Textures);

    report(76, 'Gerando árvores, folhas e gramas realísticas...');
    await yieldFrame();
    if (isCancelled?.()) {
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const foliageLib = createV2FoliageLibrary(v2Textures, maxAniso);

    report(79, 'Esculpindo gatos, troncos, buracos, barreiras e cercas 3D...');
    await yieldFrame();
    if (isCancelled?.()) {
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const obstacleLib = createV2ObstacleLibrary(v2Textures, foliageLib, maxAniso);

    report(81, 'Esculpindo itens de pontuação e a coelha Life 3D...');
    await yieldFrame();
    if (isCancelled?.()) {
      obstacleLib.dispose();
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const collectibleLib = createV2CollectibleLibrary(v2Textures, maxAniso);

    report(84, 'Compilando prédios e arquitetura procedural 3D...');
    await yieldFrame();
    if (isCancelled?.()) {
      collectibleLib.dispose();
      obstacleLib.dispose();
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const buildingLib = createV2BuildingLibrary(v2Textures, maxAniso);

    report(85, 'Construindo a escola 4Life e o Residencial Capigai...');
    await yieldFrame();
    if (isCancelled?.()) {
      buildingLib.dispose();
      collectibleLib.dispose();
      obstacleLib.dispose();
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const school4LifeLib = createV2School4LifeLibrary(v2Textures, maxAniso);
    const condoCapigaiLib = createV2CondoCapigaiLibrary(v2Textures, maxAniso);

    report(88, 'Gerando asfalto urbano, estrada de terra e poças PBR...');
    await yieldFrame();
    if (isCancelled?.()) {
      condoCapigaiLib.dispose();
      school4LifeLib.dispose();
      buildingLib.dispose();
      collectibleLib.dispose();
      obstacleLib.dispose();
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const roadSurface = createV2RoadSurfaceSystem(maxAniso);

    report(91, 'Plantando gramado 3D, flores silvestres e floresta...');
    await yieldFrame();
    if (isCancelled?.()) {
      roadSurface.dispose();
      condoCapigaiLib.dispose();
      school4LifeLib.dispose();
      buildingLib.dispose();
      collectibleLib.dispose();
      obstacleLib.dispose();
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }
    const instanceScatter = new V2InstanceScatterSystem(v2Textures, foliageLib, isCompactGpu);

    report(93, 'Montando cena, reflexo planar e pós-processamento...');
    await yieldFrame();
    if (isCancelled?.()) {
      instanceScatter.dispose();
      roadSurface.dispose();
      condoCapigaiLib.dispose();
      school4LifeLib.dispose();
      buildingLib.dispose();
      collectibleLib.dispose();
      obstacleLib.dispose();
      foliageLib.dispose();
      vehicleAssets.dispose();
      materials.dispose();
      v2Textures.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      return null;
    }

    const engine = new GameEngineV2(container, callbacks, {
      isSoftwareGl,
      isCompactGpu,
      renderer,
      envRenderTarget,
      v2Textures,
      materials,
      vehicleAssets,
      foliageLib,
      obstacleLib,
      collectibleLib,
      buildingLib,
      school4LifeLib,
      condoCapigaiLib,
      roadSurface,
      instanceScatter,
    });

    report(96, 'Compilando shaders 3D...');
    await yieldFrame();
    if (isCancelled?.()) {
      engine.dispose();
      return null;
    }

    engine.warmupAndStart();
    report(100, 'Pronto!');
    return engine;
  }

  private constructor(
    container: HTMLElement,
    callbacks: GameCallbacks,
    prebuilt: V2PrebuiltAssets,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = prebuilt.isSoftwareGl;
    this.isCompactGpu = prebuilt.isCompactGpu;
    this.sound = new SoundEffects();

    // 1. Attach pre-configured Renderer
    this.renderer = prebuilt.renderer;
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Horizon Fog & Procedural HDRI PMREM Environment Map
    const schoolPalette = BIOMES.school;
    this.scene = new THREE.Scene();
    this.scene.background = schoolPalette.skyColor.clone();
    this.fog = new THREE.Fog(schoolPalette.fogColor.getHex(), 40, 114);
    this.scene.fog = this.fog;

    this.envRenderTarget = prebuilt.envRenderTarget;
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.85;

    // 3. Procedural Atmospheric Scattering Sky Dome & Volumetric God Rays
    this.skyDome = new ProceduralSkyDome();
    this.scene.add(this.skyDome.mesh);

    this.godRays = new VolumetricLightShafts();
    this.scene.add(this.godRays.group);

    // 4. Camera
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.1, 240);
    this.camera.position.set(0, 4.15, 7.2);
    this.camera.lookAt(0, 1.15, -6);

    // 5. Soft Shadow Sun Light + Hemisphere Atmospheric Fill + Rim Light
    this.hemiLight = new THREE.HemisphereLight(
      schoolPalette.hemiSkyColor.getHex(),
      schoolPalette.hemiGroundColor.getHex(),
      0.88,
    );
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(schoolPalette.sunColor.getHex(), 1.85);
    this.sunLight.position.set(-14, 24, 14);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowMapSize = this.isCompactGpu ? 512 : 1024;
    this.sunLight.shadow.mapSize.width = shadowMapSize;
    this.sunLight.shadow.mapSize.height = shadowMapSize;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = this.isCompactGpu ? 44 : 56;
    const d = this.isCompactGpu ? 12 : 15;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.shadow.radius = this.isCompactGpu ? 2 : 3.2;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0xfff1dc, 0.52);
    rimLight.position.set(10, 9, -18);
    this.scene.add(rimLight);

    // 6. V2 Prebuilt Procedural Textures, Enhanced Materials, Realistic Foliage & Clearcoat Vehicle Assets
    this.v2Textures = prebuilt.v2Textures;
    this.materials = prebuilt.materials;
    this.vehicleAssets = prebuilt.vehicleAssets;
    this.foliageLib = prebuilt.foliageLib;
    this.obstacleLib = prebuilt.obstacleLib;
    this.collectibleLib = prebuilt.collectibleLib;
    this.buildingLib = prebuilt.buildingLib;
    this.school4LifeLib = prebuilt.school4LifeLib;
    this.condoCapigaiLib = prebuilt.condoCapigaiLib;
    this.roadSurface = prebuilt.roadSurface;
    this.lampConeMat = createVolumetricLampConeMaterial();

    // 7. PBR Dual-Surface Road (Urban Asphalt + Forest Dirt/Mud Trail), Curbs, Side Terrain & Wet Puddle Reflections
    this.sideGroundMaterial = new THREE.MeshStandardMaterial({
      map: this.v2Textures.sideGround.map,
      normalMap: this.v2Textures.sideGround.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.v2Textures.sideGround.roughnessMap,
      aoMap: this.v2Textures.sideGround.aoMap,
      aoMapIntensity: 0.72,
      color: schoolPalette.sideGroundColor.clone(),
      roughness: 1.0,
      metalness: 0.0,
    });
    const sideGround = new THREE.Mesh(
      ensureAoUv(new THREE.PlaneGeometry(180, 175, 6, 32)),
      this.sideGroundMaterial,
    );
    sideGround.rotation.x = -Math.PI / 2;
    sideGround.position.set(0, -0.04, -65);
    sideGround.receiveShadow = true;
    this.scene.add(sideGround);
    this.registerBendableTrackMesh(sideGround);

    this.roadMaterial = this.roadSurface.material;
    this.roadMesh = new THREE.Mesh(
      ensureAoUv(new THREE.PlaneGeometry(7.6, 175, 4, 32)),
      this.roadMaterial,
    );
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.roadMesh.position.set(0, 0, -65);
    this.roadMesh.receiveShadow = true;
    this.scene.add(this.roadMesh);
    this.registerBendableTrackMesh(this.roadMesh);

    // Planar Rain-Puddle Reflection Overlay (strictly active ONLY during rain, shared puddle masks!)
    this.planarReflection = new PlanarRoadReflection(
      this.roadSurface.asphaltDataTex,
      this.roadSurface.dirtDataTex,
      !this.isSoftwareGl,
      this.isCompactGpu,
    );
    this.scene.add(this.planarReflection.overlayMesh);
    this.bendableTrackMeshes.push({
      mesh: this.planarReflection.overlayMesh,
      baseX: this.planarReflection.baseX,
      worldZ: this.planarReflection.worldZ,
    });

    this.curbMaterial = new THREE.MeshStandardMaterial({
      color: schoolPalette.curbColor.clone(),
      map: this.v2Textures.stone.albedoDetail,
      normalMap: this.v2Textures.stone.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: this.v2Textures.stone.roughnessMap,
      aoMap: this.v2Textures.stone.aoMap,
      aoMapIntensity: 0.78,
      roughness: 1.0,
    });
    [-4.12, 4.12].forEach((cx) => {
      const curb = new THREE.Mesh(
        ensureAoUv(new THREE.BoxGeometry(0.65, 0.16, 175, 1, 1, 32)),
        this.curbMaterial,
      );
      curb.position.set(cx, 0.06, -65);
      curb.receiveShadow = true;
      curb.castShadow = false;
      this.scene.add(curb);
      this.registerBendableTrackMesh(curb);
    });

    // 8. Anatomically sculpted V2 bunny rig (velvet fur sheen, cupped ears, whiskers & 3-toed paws)
    this.playerBundle = createV2PlayerModel(this.v2Textures.contactShadowTexture, this.v2Textures);
    this.player = this.playerBundle.rig;
    this.scene.add(this.player.root);
    this.scene.add(this.player.contactShadow);

    // 9. GPU Instance Scattering (grass tufts, roadside pebbles, scattered leaves & outer groves)
    this.instanceScatter = prebuilt.instanceScatter;
    this.scene.add(this.instanceScatter.group);

    // 10. Enhanced Particle Systems (Dust/Sparks, Rain Splashes, Pellets, Rain & Lightning)
    this.initParticlePool();
    this.initPelletPool();
    this.initRainSplashPool();
    this.initRainSystem();
    this.initLightningSystem();

    // 11. Post-Processing Pipeline (Bloom Light Scattering + Velocity Motion Blur + Filmic Color Grading)
    const initW = Math.max(1, this.container.clientWidth);
    const initH = Math.max(1, this.container.clientHeight);
    if (!this.isSoftwareGl) {
      this.postProcessor = new V2PostProcessor(
        this.renderer,
        this.scene,
        this.camera,
        initW,
        initH,
        this.isCompactGpu,
      );
    }

    // 12. Populate initial scenic corridor + wide backdrop (grouped so planar reflection skips off-road backdrop!)
    this.backdropGroup = new THREE.Group();
    this.scene.add(this.backdropGroup);
    this.reflectionHideList = [
      this.roadMesh,
      this.player.contactShadow,
      this.instanceScatter.group,
      this.backdropGroup,
      this.godRays.group,
    ];
    this.populateInitialScenery();

    // 13. Resize & WebGL context lifecycle
    this.boundResize = () => this.handleResize();
    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.boundContextRestored = () => {
      if (!this.disposed) {
        this.lastTimestamp = performance.now();
        this.scheduleNextFrame();
      }
    };

    window.addEventListener('resize', this.boundResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.boundContextRestored);

    this.handleResize();
  }

  /**
   * Pre-compiles shaders (including Clearcoat MeshPhysicalMaterial vehicle shaders)
   * while the loading bar is still visible, then starts the live 60fps loop!
   */
  private warmupAndStart(): void {
    if (!this.isSoftwareGl) {
      // Briefly attach a sample high-poly clearcoat car + pine & autumn botanical cards during compile
      // so all physical clearcoat & botanical SSS/wind shaders compile up front during the loading bar!
      const warmupGroup = new THREE.Group();
      warmupGroup.position.set(0, -50, -30);
      const warmupCar = buildV2HighPolyCar('car_static', 0, this.vehicleAssets, this.materials);
      warmupGroup.add(warmupCar.group);
      const warmupCat = buildV2Obstacle(
        'cat_orange',
        0,
        'home',
        this.materials,
        this.foliageLib,
        this.obstacleLib,
      );
      warmupGroup.add(warmupCat.group);
      const warmupBerry = buildV2Collectible(
        'shiny_strawberry',
        0,
        2.2,
        this.materials,
        this.collectibleLib,
      );
      warmupGroup.add(warmupBerry.group);
      warmupGroup.add(new THREE.Mesh(this.foliageLib.pineBoughGeo, this.foliageLib.pineBoughMat));
      warmupGroup.add(new THREE.Mesh(this.foliageLib.leafCardGeo, this.foliageLib.broadleafAutumnMat));
      this.scene.add(warmupGroup);
      this.renderer.compile(this.scene, this.camera);
      this.scene.remove(warmupGroup);
    }

    this.applyBiomeVisuals(0, 0);
    this.pushHud(true);
    this.lastTimestamp = performance.now();
    this.tick(this.lastTimestamp);
  }

  // ==========================================================================
  // PUBLIC CONTROLS & GAME LIFECYCLE API (100% compatible with V1)
  // ==========================================================================

  public startGame(): void {
    this.paused = false;
    this.sound.unlock(true);
    this.resetWorldForRun();
    this.phase = 'playing';
    this.pushHud(true);
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.sound.setRainLevel(paused ? 0 : this.phase === 'playing' ? this.rainIntensity : 0);
    if (!paused) {
      this.lastTimestamp = performance.now();
    }
  }

  public returnToMenu(): void {
    this.paused = false;
    this.resetWorldForRun();
    this.phase = 'menu';
    this.pushHud(true);
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public isMuted(): boolean {
    return this.sound.isMuted();
  }

  public setMusicEnabled(enabled: boolean): void {
    this.sound.setMusicEnabled(enabled);
  }

  public isMusicEnabled(): boolean {
    return this.sound.isMusicEnabled();
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public moveLeft(): void {
    if (this.phase !== 'playing' || !this.isGrounded) return;
    if (this.targetLane > -1) {
      this.targetLane -= 1;
      this.sound.playLaneShift();
    }
  }

  public moveRight(): void {
    if (this.phase !== 'playing' || !this.isGrounded) return;
    if (this.targetLane < 1) {
      this.targetLane += 1;
      this.sound.playLaneShift();
    }
  }

  public jump(): void {
    if (this.phase !== 'playing') return;
    if (this.isGrounded) {
      this.executeJump();
    } else {
      this.jumpBufferTimer = 0.14;
    }
  }

  public slideOrFastFall(): void {
    if (this.phase !== 'playing') return;
    if (this.isGrounded) {
      this.isSliding = true;
      this.slideTimer = SLIDE_DURATION;
      this.sound.playSlide();
      this.spawnDustBurst(this.playerX, 0.15, 0.2, 6, 0xd9cbb8);
    } else {
      this.velocityY = Math.min(this.velocityY, -25.5);
      this.fastFallQueuedSlide = true;
      this.sound.playSlide();
    }
  }

  public tapOrSpaceAction(): void {
    if (this.phase !== 'playing') return;
    if (this.isGrounded) {
      this.executeJump();
    } else {
      this.triggerEasterEgg();
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.stopLoop();
    window.removeEventListener('resize', this.boundResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.boundContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.boundContextRestored);

    this.clearDynamicEntities();
    this.skyDome.dispose();
    this.godRays.dispose();
    this.planarReflection.dispose();
    this.postProcessor?.dispose();
    this.instanceScatter.dispose();
    this.lampConeMat.dispose();

    if (this.rainLines) {
      this.scene.remove(this.rainLines);
      this.rainLines.geometry.dispose();
      (this.rainLines.material as THREE.Material).dispose();
      this.rainLines = null;
    }
    if (this.lightningLines) {
      this.scene.remove(this.lightningLines);
      this.lightningLines.geometry.dispose();
      (this.lightningLines.material as THREE.Material).dispose();
      this.lightningLines = null;
    }
    this.pelletGeo?.dispose();
    this.pelletMat?.dispose();
    this.splashGeo?.dispose();
    this.splashMat?.dispose();
    this.playerBundle.dispose();
    this.vehicleAssets.dispose();
    this.obstacleLib.dispose();
    this.collectibleLib.dispose();
    this.foliageLib.dispose();
    this.buildingLib.dispose();
    this.school4LifeLib.dispose();
    this.condoCapigaiLib.dispose();
    this.roadSurface.dispose();
    this.v2Textures.dispose();
    this.materials.dispose();
    this.curbMaterial.dispose();
    this.sideGroundMaterial.dispose();
    this.envRenderTarget?.dispose();
    this.sound.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  // ==========================================================================
  // INTERNAL MECHANICS
  // ==========================================================================

  private executeJump(): void {
    this.isGrounded = false;
    this.isSliding = false;
    this.slideTimer = 0;
    this.fastFallQueuedSlide = false;
    this.jumpBufferTimer = 0;
    this.velocityY = JUMP_VELOCITY;
    this.easterEggKind = null;
    this.easterEggTime = 0;
    this.sound.playJump();
    this.spawnDustBurst(this.playerX, 0.12, 0.1, 8, 0xe8dfd1);
    this.spawnBunnyPellets();
  }

  private triggerEasterEgg(): void {
    if (this.easterEggCooldown > 0 || this.fallingIntoHole) return;

    const kind: EasterEggKind = 'binky';
    this.easterEggKind = kind;
    this.easterEggTime = 0;
    this.easterEggCooldown = 0.36;
    this.easterEggsDone += 1;

    this.sound.playEasterEgg();
    this.spawnSparkleBurst(this.playerX, this.playerY + 0.72, 0, 12, 0xffb3cf);

    const screen = this.projectToScreenPercent(this.playerX, this.playerY + 1.15, 0);
    this.callbacks.onFeedback({
      id: this.nextFeedbackId++,
      kind: 'heart',
      xPercent: screen.x,
      yPercent: screen.y,
    });

    this.score += 2;
    this.callbacks.onFeedback({
      id: this.nextFeedbackId++,
      kind: 'score',
      text: '+2',
      color: '#FDE047',
      xPercent: Math.min(86, screen.x + 7),
      yPercent: Math.min(80, screen.y + 4),
    });
    this.pushHud(true);
  }

  private resetWorldForRun(): void {
    this.clearDynamicEntities();

    this.score = 0;
    this.distanceScoreAccum = 0;
    this.isNewRecord = false;
    this.veggiesCollected = 0;
    this.easterEggsDone = 0;

    this.runTime = 0;
    this.distance = 0;
    this.speed = START_SPEED;
    this.boostTimer = 0;
    this.boostSpeedBonus = 0;
    this.wavesSinceLastBoost = 2;

    this.curveAmount = 0;
    this.targetCurve = 0;
    this.curvePhase = 'straight';
    this.curvePhaseTimer = 7.5;
    this.applyTrackCurveVertices(true);

    this.currentBiome = 'school';
    this.activeSpawnBiome = 'school';

    this.targetLane = 0;
    this.playerX = 0;
    this.prevPlayerX = 0;
    this.playerY = 0;
    this.velocityY = 0;
    this.isGrounded = true;
    this.isSliding = false;
    this.slideTimer = 0;
    this.fastFallQueuedSlide = false;
    this.jumpBufferTimer = 0;
    this.fallingIntoHole = false;

    this.runCycle = 0;
    this.easterEggKind = null;
    this.easterEggTime = 0;
    this.easterEggCooldown = 0;

    this.camShakeTimer = 0;
    this.camShakeIntensity = 0;

    this.distUntilNextWave = 24;
    this.distUntilNextScenery = 0;
    this.distUntilNextBackdrop = 0;
    this.nextLandmarkCountdown = 5 + Math.floor(Math.random() * 2);
    this.nextLandmarkKind = Math.random() < 0.55 ? 'school4life' : 'condo_capigai';
    this.nextLandmarkSide = Math.random() < 0.5 ? 1 : -1;
    this.lastLandmarkSpawnBiome = 'school';
    this.skipNextScenerySide = 0;

    this.player.root.position.set(0, 0, 0);
    this.player.bodyGroup.rotation.set(0, 0, 0);
    this.player.bodyGroup.scale.set(1, 1, 1);
    this.player.contactShadow.visible = true;

    this.rainIntensity = 0;
    this.roadWetness = 0;
    this.forestWeight = 0;
    this.stormIntensity = 0;
    this.currentWeather = 'clear';
    this.currentTimeOfDay = 'day';
    this.lightningFlash = 0;
    this.lightningCooldown = 2.6;
    this.pelletTimer = 3.2 + Math.random() * 2.5;
    for (const pel of this.pellets) {
      pel.active = false;
      pel.mesh.visible = false;
    }
    for (const sp of this.rainSplashes) {
      sp.active = false;
      sp.mesh.visible = false;
    }
    if (this.rainLines) {
      this.rainLines.visible = false;
      (this.rainLines.material as THREE.LineBasicMaterial).opacity = 0;
    }
    if (this.lightningLines) {
      this.lightningLines.visible = false;
      (this.lightningLines.material as THREE.LineBasicMaterial).opacity = 0;
    }
    this.fog.near = 40;
    this.fog.far = 114;
    this.roadMaterial.envMapIntensity = 0.28;
    this.sunLight.intensity = 1.85;
    this.hemiLight.intensity = 0.88;
    this.sound.setRainLevel(0);

    this.applyBiomeVisuals(0, 0);
    this.instanceScatter.resetBiome('school');
    this.instanceScatter.update(0, this.idleTime, 0, 0, 'school', true);
    this.populateInitialScenery();
  }

  private clearDynamicEntities(): void {
    for (const obs of this.obstacles) this.scene.remove(obs.group);
    this.obstacles = [];

    for (const col of this.collectibles) this.scene.remove(col.group);
    this.collectibles = [];

    for (const pad of this.boostPads) this.scene.remove(pad.group);
    this.boostPads = [];

    for (const item of this.scenery) this.scene.remove(item.group);
    this.scenery = [];

    for (const item of this.backdropScenery) this.backdropGroup.remove(item.group);
    this.backdropScenery = [];
  }

  private registerBendableTrackMesh(mesh: THREE.Mesh): void {
    mesh.frustumCulled = false;
    mesh.updateMatrixWorld(true);
    const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const count = posAttr.count;
    const baseX = new Float32Array(count);
    const worldZ = new Float32Array(count);
    const tmp = new THREE.Vector3();

    for (let i = 0; i < count; i++) {
      tmp.fromBufferAttribute(posAttr, i);
      baseX[i] = tmp.x;
      tmp.applyMatrix4(mesh.matrixWorld);
      worldZ[i] = tmp.z;
    }

    this.bendableTrackMeshes.push({ mesh, baseX, worldZ });
  }

  private applyTrackCurveVertices(force = false): void {
    if (!force && Math.abs(this.curveAmount - this.lastAppliedCurve) < 0.000004) {
      return;
    }
    this.lastAppliedCurve = this.curveAmount;
    const c = this.curveAmount;

    for (const item of this.bendableTrackMeshes) {
      const posAttr = item.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const { baseX, worldZ } = item;
      for (let i = 0; i < baseX.length; i++) {
        const d = worldZ[i] < 0 ? -worldZ[i] : 0;
        arr[i * 3] = baseX[i] + c * d * d;
      }
      posAttr.needsUpdate = true;
    }
  }

  private applyCurveToObject(group: THREE.Group, baseX: number, z: number): void {
    const d = z < 0 ? -z : 0;
    group.position.x = baseX + this.curveAmount * d * d;
    group.rotation.y = -Math.atan(2 * this.curveAmount * d);
  }

  private updateCurveDirector(dt: number): void {
    this.curvePhaseTimer -= dt;
    if (this.curvePhaseTimer <= 0) {
      const prog = THREE.MathUtils.clamp(this.runTime / 95, 0, 1);

      if (this.curvePhase === 'straight') {
        this.curvePhase = 'curving';
        const dir = Math.random() < 0.78 ? -this.lastCurveSign : this.lastCurveSign;
        this.lastCurveSign = dir;

        const minAmp = THREE.MathUtils.lerp(0.0017, 0.0029, prog);
        const maxAmp = THREE.MathUtils.lerp(0.0024, 0.0044, prog);
        this.targetCurve = dir * THREE.MathUtils.randFloat(minAmp, maxAmp);
        this.curvePhaseTimer = THREE.MathUtils.randFloat(4.6, 7.2);
      } else {
        this.curvePhase = 'straight';
        this.targetCurve = 0;
        const minStraight = THREE.MathUtils.lerp(7.5, 2.0, prog);
        const maxStraight = THREE.MathUtils.lerp(11.5, 3.8, prog);
        this.curvePhaseTimer = THREE.MathUtils.randFloat(minStraight, maxStraight);
      }
    }

    this.curveAmount = THREE.MathUtils.damp(this.curveAmount, this.targetCurve, 1.35, dt);
    this.applyTrackCurveVertices(false);
  }

  private populateInitialScenery(): void {
    const gate = buildV2SchoolGateArch(this.materials, this.buildingLib);
    prepareV2Group(gate, this.materials);
    gate.position.set(0, 0, -14);
    this.scene.add(gate);
    this.scenery.push({ group: gate, baseX: 0, z: -14 });

    for (let z = 6; z >= -112; z -= 7.5) {
      this.spawnSceneryPairAt(z, 'school');
    }
    for (let z = 8; z >= -114; z -= 9.5) {
      this.spawnBackdropPairAt(z, 'school');
    }
  }

  private spawnSceneryPairAt(z: number, biome: BiomeId): void {
    const trailingSkipSide = this.skipNextScenerySide;
    this.skipNextScenerySide = 0;

    let landmarkSide: -1 | 0 | 1 = 0;
    let landmarkKindToSpawn: 'school4life' | 'condo_capigai' | null = null;
    let leadSkipSide: -1 | 0 | 1 = 0;

    // Entering the "Casa" (home) biome guarantees Residencial Capigai nº 45 appears early & randomly!
    if (biome === 'home' && this.lastLandmarkSpawnBiome !== 'home') {
      this.nextLandmarkKind = 'condo_capigai';
      if (this.nextLandmarkCountdown > 3) {
        this.nextLandmarkCountdown = 2 + Math.floor(Math.random() * 2);
      }
    }
    this.lastLandmarkSpawnBiome = biome;

    if (biome === 'school' || biome === 'home') {
      if (this.nextLandmarkCountdown <= 0) {
        landmarkSide = this.nextLandmarkSide;
        landmarkKindToSpawn = biome === 'home' ? 'condo_capigai' : this.nextLandmarkKind;
        this.skipNextScenerySide = landmarkSide;

        // Randomize next side & next landmark kind (biased to alternate so players see both!)
        this.nextLandmarkSide = Math.random() < 0.72 ? (landmarkSide === 1 ? -1 : 1) : landmarkSide;
        if (biome === 'home') {
          this.nextLandmarkKind = 'condo_capigai';
          this.nextLandmarkCountdown = 7 + Math.floor(Math.random() * 5);
        } else {
          this.nextLandmarkKind =
            landmarkKindToSpawn === 'school4life'
              ? Math.random() < 0.75
                ? 'condo_capigai'
                : 'school4life'
              : Math.random() < 0.75
                ? 'school4life'
                : 'condo_capigai';
          this.nextLandmarkCountdown = 8 + Math.floor(Math.random() * 6);
        }
      } else {
        if (this.nextLandmarkCountdown === 1) {
          leadSkipSide = this.nextLandmarkSide;
        }
        this.nextLandmarkCountdown -= 1;
      }
    }

    ([-1, 1] as const).forEach((side) => {
      if (side === landmarkSide && landmarkKindToSpawn) {
        const landmark =
          landmarkKindToSpawn === 'school4life'
            ? buildV2School4LifeLandmark(
                side,
                this.school4LifeLib,
                this.materials,
                this.foliageLib,
              )
            : buildV2CondoCapigaiLandmark(side, this.condoCapigaiLib);
        const baseX = side * 5.85;
        landmark.position.set(baseX, 0, z);
        this.applyCurveToObject(landmark, baseX, z);
        this.scene.add(landmark);
        this.scenery.push({ group: landmark, baseX, z });
        return;
      }

      if (side === trailingSkipSide || side === leadSkipSide) {
        return;
      }

      const prop = buildV2SceneryProp(
        biome,
        side,
        this.materials,
        this.foliageLib,
        this.buildingLib,
        this.obstacleLib,
      );
      prepareV2Group(prop, this.materials, this.lampConeMat);
      const lateralOffset = 5.5 + Math.random() * 1.1;
      const baseX = side * lateralOffset;
      const propZ = z + (Math.random() - 0.5) * 1.4;
      prop.position.set(baseX, 0, propZ);
      this.applyCurveToObject(prop, baseX, propZ);
      const scaleJitter = 0.92 + Math.random() * 0.16;
      prop.scale.setScalar(scaleJitter);
      this.scene.add(prop);
      this.scenery.push({ group: prop, baseX, z: propZ });
    });
  }

  private spawnBackdropPairAt(z: number, biome: BiomeId): void {
    ([-1, 1] as const).forEach((side) => {
      const prop = buildV2BackdropSceneryProp(
        biome,
        side,
        this.materials,
        this.foliageLib,
        this.buildingLib,
      );
      prepareV2Group(prop, this.materials, this.lampConeMat);
      const lateralOffset = 13.5 + Math.random() * 5.2;
      const baseX = side * lateralOffset;
      const propZ = z + (Math.random() - 0.5) * 2.6;
      prop.position.set(baseX, 0, propZ);
      this.applyCurveToObject(prop, baseX, propZ);
      prop.scale.setScalar(0.9 + Math.random() * 0.24);
      this.backdropGroup.add(prop);
      this.backdropScenery.push({ group: prop, baseX, z: propZ });

      if (Math.random() < 0.42) {
        const farProp = buildV2BackdropSceneryProp(
          biome,
          side,
          this.materials,
          this.foliageLib,
          this.buildingLib,
        );
        prepareV2Group(farProp, this.materials);
        const farX = side * (22.0 + Math.random() * 6.0);
        const farZ = z + (Math.random() - 0.5) * 3.8;
        farProp.position.set(farX, 0, farZ);
        this.applyCurveToObject(farProp, farX, farZ);
        farProp.scale.setScalar(1.0 + Math.random() * 0.3);
        this.backdropGroup.add(farProp);
        this.backdropScenery.push({ group: farProp, baseX: farX, z: farZ });
      }
    });
  }

  // ==========================================================================
  // FAIRNESS-GUARANTEED WAVE SPAWNER (Identical to V1)
  // ==========================================================================

  private spawnWave(): void {
    const spawnZ = -108;
    const biome = this.activeSpawnBiome;
    const lanes = [-1, 0, 1];

    const safeLane = lanes[Math.floor(Math.random() * 3)];
    const otherLanes = lanes.filter((l) => l !== safeLane);

    const safeRoll = Math.random();
    let safeObstacleKind: ObstacleKind | null = null;
    if (safeRoll > 0.55) {
      if (safeRoll < 0.72) safeObstacleKind = 'low_log';
      else if (safeRoll < 0.87) safeObstacleKind = 'high_branch';
      else safeObstacleKind = 'hole';
    }

    if (safeObstacleKind) {
      const obs = buildV2Obstacle(
        safeObstacleKind,
        safeLane,
        biome,
        this.materials,
        this.foliageLib,
        this.obstacleLib,
      );
      prepareV2Group(obs.group, this.materials);
      obs.group.position.set(safeLane * LANE_WIDTH, 0, spawnZ);
      this.scene.add(obs.group);
      this.obstacles.push(obs);

      if (safeObstacleKind === 'low_log' || safeObstacleKind === 'hole') {
        const specialKind: CollectibleKind =
          Math.random() < 0.5 ? 'golden_broccoli' : 'shiny_strawberry';
        this.spawnCollectible(specialKind, safeLane, 2.25, spawnZ);
      } else if (safeObstacleKind === 'high_branch') {
        this.spawnCollectible('carrot', safeLane, 0.52, spawnZ);
      }
    } else {
      const isCarrot = Math.random() < 0.34;
      if (isCarrot) {
        this.spawnCollectible('carrot', safeLane, 0.68, spawnZ - 2.6);
        this.spawnCollectible('carrot', safeLane, 0.68, spawnZ);
        this.spawnCollectible('carrot', safeLane, 0.68, spawnZ + 2.6);
      } else {
        this.spawnCollectible('lettuce', safeLane, 0.58, spawnZ - 3.0);
        this.spawnCollectible('lettuce', safeLane, 0.58, spawnZ);
        this.spawnCollectible('lettuce', safeLane, 0.58, spawnZ + 3.0);
      }
    }

    const difficulty = THREE.MathUtils.clamp((this.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1);
    const numBlockers = Math.random() < 0.45 + difficulty * 0.35 ? 2 : 1;
    const chosenOtherLanes =
      numBlockers === 2 ? otherLanes : [otherLanes[Math.floor(Math.random() * otherLanes.length)]];

    let spawnedMovingCar = false;

    for (const lane of chosenOtherLanes) {
      const kind = this.pickBlockerKindForBiome(biome, spawnedMovingCar);
      if (kind === 'car_moving') spawnedMovingCar = true;

      const obs =
        kind === 'car_static' || kind === 'car_moving'
          ? buildV2HighPolyCar(kind, lane, this.vehicleAssets, this.materials)
          : buildV2Obstacle(
              kind,
              lane,
              biome,
              this.materials,
              this.foliageLib,
              this.obstacleLib,
            );
      if (kind !== 'car_static' && kind !== 'car_moving') {
        prepareV2Group(obs.group, this.materials);
      }
      obs.group.position.set(lane * LANE_WIDTH, 0, spawnZ);
      this.scene.add(obs.group);
      this.obstacles.push(obs);

      if ((kind === 'low_log' || kind === 'hole') && Math.random() < 0.55) {
        const special: CollectibleKind =
          Math.random() < 0.5 ? 'shiny_strawberry' : 'golden_broccoli';
        this.spawnCollectible(special, lane, 2.3, spawnZ);
      } else if ((kind === 'car_static' || kind === 'rock_stump') && Math.random() < 0.35) {
        this.spawnCollectible('carrot', lane, 0.68, spawnZ + 4.4);
      }
    }

    if (numBlockers === 1 && Math.random() < 0.45) {
      const freeLane = otherLanes.find((l) => !chosenOtherLanes.includes(l));
      if (freeLane !== undefined) {
        const roll = Math.random();
        if (roll < 0.25) {
          const special: CollectibleKind =
            Math.random() < 0.5 ? 'golden_broccoli' : 'shiny_strawberry';
          this.spawnCollectible(special, freeLane, 2.3, spawnZ);
        } else if (roll < 0.68) {
          this.spawnCollectible('carrot', freeLane, 0.68, spawnZ);
        } else {
          this.spawnCollectible('lettuce', freeLane, 0.58, spawnZ);
        }
      }
    }

    this.wavesSinceLastBoost += 1;
    const openLanesForBoost: number[] = [];
    if (!safeObstacleKind) openLanesForBoost.push(safeLane);
    if (numBlockers === 1) {
      const extraFree = otherLanes.find((l) => !chosenOtherLanes.includes(l));
      if (extraFree !== undefined) openLanesForBoost.push(extraFree);
    }

    if (
      openLanesForBoost.length > 0 &&
      this.wavesSinceLastBoost >= 3 &&
      Math.random() < 0.34
    ) {
      const boostLane = openLanesForBoost[Math.floor(Math.random() * openLanesForBoost.length)];
      const pad = buildBoostPad(boostLane, LANE_WIDTH, this.materials);
      const padZ = spawnZ + 5.2;
      pad.group.position.set(pad.baseX, 0, padZ);
      this.applyCurveToObject(pad.group, pad.baseX, padZ);
      this.scene.add(pad.group);
      this.boostPads.push(pad);
      this.wavesSinceLastBoost = 0;
    }

    const extraCarPadding = spawnedMovingCar ? 8.0 : 0;
    const effectiveSpeed = this.speed + this.boostSpeedBonus;
    this.distUntilNextWave = 13.0 + effectiveSpeed * 0.35 + extraCarPadding + Math.random() * 3.8;
  }

  private pickBlockerKindForBiome(biome: BiomeId, alreadyHasMovingCar: boolean): ObstacleKind {
    const r = Math.random();
    if (biome === 'forest') {
      if (r < 0.28) return 'rock_stump';
      if (r < 0.54) return 'low_log';
      if (r < 0.78) return 'high_branch';
      return 'hole';
    }

    if (r < 0.22) return 'car_static';
    if (r < 0.34 && !alreadyHasMovingCar) return 'car_moving';
    if (r < 0.49) return 'cat_tuxedo';
    if (r < 0.64) return 'cat_black';
    if (r < 0.71) return 'cat_orange';
    if (r < 0.82) return 'high_branch';
    if (r < 0.92) return 'hole';
    return 'rock_stump';
  }

  private spawnCollectible(kind: CollectibleKind, lane: number, y: number, z: number): void {
    const entity = buildV2Collectible(kind, lane, y, this.materials, this.collectibleLib);
    const baseX = lane * LANE_WIDTH;
    entity.group.position.set(baseX, 0, z);
    this.applyCurveToObject(entity.group, baseX, z);
    this.scene.add(entity.group);
    this.collectibles.push(entity);
  }

  // ==========================================================================
  // BIOME, HDRI SKY, SCATTERING, VOLUMETRICS, WEATHER & POST GRADING
  // ==========================================================================

  private applyBiomeVisuals(distance: number, dt: number): void {
    const blend = evaluateBiomeAtDistance(distance);
    const weather = evaluateWeatherAtDistance(distance);
    const tod = evaluateTimeOfDay(distance);

    const fromCfg = BIOMES[blend.currentBiome];
    const toCfg = BIOMES[blend.nextBiome];
    const t = blend.blendAlpha;

    this.rainIntensity =
      dt > 0 ? THREE.MathUtils.damp(this.rainIntensity, weather.rainTarget, 0.72, dt) : weather.rainTarget;
    this.stormIntensity =
      dt > 0 ? THREE.MathUtils.damp(this.stormIntensity, weather.stormTarget, 0.72, dt) : weather.stormTarget;

    const sw = tod.sunsetWeight;
    const nw = tod.nightWeight;
    const flash = this.lightningFlash;

    // 1. Zenith & Horizon atmospheric scattering colors
    const fromZ =
      blend.currentBiome === 'forest'
        ? _forestZenith
        : blend.currentBiome === 'home'
          ? _homeZenith
          : _dayZenith;
    const toZ =
      blend.nextBiome === 'forest'
        ? _forestZenith
        : blend.nextBiome === 'home'
          ? _homeZenith
          : _dayZenith;
    _zenithColor.copy(fromZ).lerp(toZ, t);
    _horizonColor.copy(fromCfg.fogColor).lerp(toCfg.fogColor, t);

    if (sw > 0.005) {
      _zenithColor.lerp(_sunsetZenith, sw * 0.85);
      _horizonColor.lerp(_sunsetHorizon, sw * 0.85);
    }
    if (nw > 0.005) {
      _zenithColor.lerp(_nightZenith, nw * 0.94);
      _horizonColor.lerp(_nightHorizon, nw * 0.92);
    }
    if (this.rainIntensity > 0.005) {
      const overcast = this.rainIntensity * (0.38 + this.stormIntensity * 0.34);
      _stormTargetSky.copy(_stormSkyColor).lerp(_nightStormSkyColor, nw);
      _stormTargetFog.copy(_stormFogColor).lerp(_nightStormFogColor, nw);
      _zenithColor.lerp(_stormTargetSky, overcast);
      _horizonColor.lerp(_stormTargetFog, overcast);
    }
    if (flash > 0.01) {
      _zenithColor.lerp(_lightningFlashColor, flash * 0.42);
      _horizonColor.lerp(_lightningFlashColor, flash * 0.36);
    }

    (this.scene.background as THREE.Color).copy(_horizonColor);
    this.fog.color.copy(_horizonColor);

    const fogTightness = this.rainIntensity * 0.5 + this.stormIntensity * 0.5;
    this.fog.near = THREE.MathUtils.lerp(40, 23, fogTightness);
    this.fog.far = THREE.MathUtils.lerp(114, 78, fogTightness);

    // 2. Physically-Based Dual-Surface Road (Dry Matte Asphalt <-> Forest Dirt Trail + Wet Puddles & Mud)
    const fw =
      (blend.currentBiome === 'forest' ? 1 - t : 0) +
      (blend.nextBiome === 'forest' ? t : 0);
    this.forestWeight = fw;

    if (dt > 0) {
      const wetRate = this.rainIntensity > this.roadWetness ? 0.95 : 0.42;
      this.roadWetness = THREE.MathUtils.damp(this.roadWetness, this.rainIntensity, wetRate, dt);
      if (this.rainIntensity < 0.005 && this.roadWetness < 0.008) {
        this.roadWetness = 0;
      }
    } else {
      this.roadWetness = this.rainIntensity;
    }

    this.roadSurface.uniforms.uRoadScrollY.value = this.roadScrollY;
    this.roadSurface.uniforms.uForestWeight.value = fw;
    this.roadSurface.uniforms.uWetness.value = this.roadWetness;
    this.roadSurface.uniforms.uRainIntensity.value = this.rainIntensity;
    this.roadSurface.uniforms.uTime.value = this.idleTime;

    // Keep dry asphalt & dry dirt strictly matte; keep wet reflections understated without glare
    const wetRoadEnv = (0.40 - fw * 0.12) * (1 - nw * 0.25);
    this.roadMaterial.envMapIntensity = THREE.MathUtils.lerp(
      0.20,
      wetRoadEnv,
      this.roadWetness,
    );

    this.curbMaterial.color.copy(fromCfg.curbColor).lerp(toCfg.curbColor, t);
    this.curbMaterial.roughness = THREE.MathUtils.lerp(0.92, 0.56, this.roadWetness * (1 - fw * 0.35));
    this.sideGroundMaterial.color.copy(fromCfg.sideGroundColor).lerp(toCfg.sideGroundColor, t);

    // 3. Sun / Moon directional position & atmospheric lighting
    if (nw >= 0.45) {
      _sunDir.set(0.18, 0.28 + (nw - 0.45) * 0.25, -0.92).normalize();
    } else {
      _sunDir.set(-0.22 + sw * 0.1, 0.34 - sw * 0.21, -0.92).normalize();
    }
    this.sunLight.position.set(_sunDir.x * 36 + this.playerX * 0.3, Math.max(8, _sunDir.y * 42), 14);
    this.sunLight.target.position.set(this.playerX * 0.3, 0, -8);
    this.sunLight.target.updateMatrixWorld();

    this.hemiLight.color.copy(fromCfg.hemiSkyColor).lerp(toCfg.hemiSkyColor, t);
    if (sw > 0.005) this.hemiLight.color.lerp(_sunsetHemiSky, sw * 0.78);
    if (nw > 0.005) this.hemiLight.color.lerp(_nightHemiSky, nw * 0.85);

    this.hemiLight.groundColor.copy(fromCfg.hemiGroundColor).lerp(toCfg.hemiGroundColor, t);
    if (sw > 0.005) this.hemiLight.groundColor.lerp(_sunsetHemiGround, sw * 0.65);
    if (nw > 0.005) this.hemiLight.groundColor.lerp(_nightHemiGround, nw * 0.8);

    this.sunLight.color.copy(fromCfg.sunColor).lerp(toCfg.sunColor, t);
    if (sw > 0.005) this.sunLight.color.lerp(_sunsetSunColor, sw * 0.88);
    if (nw > 0.005) this.sunLight.color.lerp(_nightSunColor, nw * 0.88);
    if (flash > 0.01) this.sunLight.color.lerp(_lightningFlashColor, flash * 0.85);

    const baseSunIntensity = 1.85 - sw * 0.22 - nw * 0.92 - this.rainIntensity * 0.36 - this.stormIntensity * 0.24;
    this.sunLight.intensity = Math.max(0.58, baseSunIntensity) + flash * 2.4;
    this.hemiLight.intensity = Math.max(0.48, 0.88 - nw * 0.32 - this.stormIntensity * 0.14) + flash * 0.55;
    this.scene.environmentIntensity = Math.max(0.28, 0.88 - nw * 0.48 - this.stormIntensity * 0.22) + flash * 0.45;

    // 4. Glowing Lamps, Windows & Volumetric Streetlamp Cones
    const warmGlowFactor = Math.min(1, nw * 1.2 + sw * 0.58 + this.stormIntensity * 0.48);
    this.materials.lampGlow.emissiveIntensity = THREE.MathUtils.lerp(0.55, 2.8, warmGlowFactor);
    this.materials.windowWarm.emissiveIntensity = THREE.MathUtils.lerp(0.3, 2.1, warmGlowFactor);
    this.lampConeMat.uniforms.uIntensity.value = Math.max(0, (warmGlowFactor - 0.18) * 0.42);

    // 5. Update Procedural HDRI Sky Dome, Volumetric God Rays & Planar Reflection Uniforms
    _groundBounceColor.copy(this.hemiLight.groundColor);
    this.skyDome.update({
      time: this.idleTime,
      zenithColor: _zenithColor,
      horizonColor: _horizonColor,
      groundColor: _groundBounceColor,
      sunColor: this.sunLight.color,
      sunDirection: _sunDir,
      sunsetWeight: sw,
      nightWeight: nw,
      rainIntensity: this.rainIntensity,
      stormIntensity: this.stormIntensity,
      lightningFlash: flash,
    });

    this.godRays.update(
      this.idleTime,
      this.sunLight.color,
      sw,
      nw,
      this.rainIntensity,
      this.curveAmount,
    );

    this.planarReflection.updateUniforms(
      this.idleTime,
      this.roadScrollY,
      this.roadWetness,
      this.rainIntensity,
      fw,
      this.fog.color,
      this.fog.near,
      this.fog.far,
    );

    // 5b. Drive real-time GPU Wind Flutter & Sunlit Subsurface Scattering (SSS) on all V2 foliage & grass
    this.foliageLib.windUniforms.uWindTime.value = this.idleTime;
    this.foliageLib.windUniforms.uWindStrength.value =
      1.0 + this.rainIntensity * 0.75 + this.stormIntensity * 1.15;
    this.foliageLib.windUniforms.uSunDir.value.copy(_sunDir);
    this.foliageLib.windUniforms.uSssIntensity.value = THREE.MathUtils.clamp(
      0.48 + sw * 0.34 - nw * 0.38 - this.stormIntensity * 0.24,
      0.08,
      0.88,
    );

    // 6. Update Post-Processing (Bloom Scattering + Velocity Motion Blur + Filmic Color Grading)
    if (this.postProcessor) {
      const speedRatio =
        this.phase === 'playing'
          ? THREE.MathUtils.clamp((this.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1)
          : 0;
      const boostFactor =
        this.phase === 'playing' ? THREE.MathUtils.clamp(this.boostSpeedBonus / BOOST_SPEED_ADD, 0, 1) : 0;

      this.postProcessor.update({
        speedRatio,
        boostFactor,
        sunsetWeight: sw,
        nightWeight: nw,
        stormIntensity: this.stormIntensity,
        lightningFlash: flash,
      });
    }

    this.sound.setRainLevel(this.phase === 'playing' && !this.paused ? this.rainIntensity : 0);
    this.activeSpawnBiome = Math.random() < t ? blend.nextBiome : blend.currentBiome;

    const displayWeather: WeatherState =
      this.stormIntensity > 0.42
        ? 'storm'
        : this.rainIntensity > 0.2
          ? 'light_rain'
          : 'clear';

    if (
      this.currentBiome !== blend.displayBiome ||
      this.currentWeather !== displayWeather ||
      this.currentTimeOfDay !== tod.phase
    ) {
      this.currentBiome = blend.displayBiome;
      this.currentWeather = displayWeather;
      this.currentTimeOfDay = tod.phase;
      this.pushHud(true);
    }
  }

  // ==========================================================================
  // RAIN, LIGHTNING & ENHANCED PARTICLE POOLS
  // ==========================================================================

  private initRainSystem(): void {
    const count = this.rainDropCount;
    const positions = new Float32Array(count * 6);
    const speeds = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 26;
      const y = Math.random() * 15;
      const z = 7 - Math.random() * 52;
      const len = 0.65 + Math.random() * 0.45;
      speeds[i] = 19 + Math.random() * 11;

      const idx = i * 6;
      positions[idx] = x;
      positions[idx + 1] = y;
      positions[idx + 2] = z;
      positions[idx + 3] = x - 0.14;
      positions[idx + 4] = y - len;
      positions[idx + 5] = z + 0.08;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);

    this.rainLines = lines;
    this.rainPositions = positions;
    this.rainSpeeds = speeds;
  }

  private initLightningSystem(): void {
    const segCount = 12;
    const positions = new Float32Array(segCount * 6);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: 0xeef6ff,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(geometry, material);
    lines.frustumCulled = false;
    lines.visible = false;
    this.scene.add(lines);

    this.lightningLines = lines;
    this.lightningPositions = positions;
  }

  private triggerLightningBolt(): void {
    if (!this.lightningLines || !this.lightningPositions) return;

    const side = Math.random() < 0.5 ? -1 : 1;
    let curX = side * (7 + Math.random() * 20);
    let curY = 28;
    const baseZ = -(48 + Math.random() * 42);

    const pos = this.lightningPositions;
    const segCount = 12;
    for (let i = 0; i < segCount; i++) {
      const nextX = curX + (Math.random() - 0.5) * 3.4;
      const nextY = curY - (26.5 / segCount) * (0.85 + Math.random() * 0.3);
      const idx = i * 6;
      pos[idx] = curX;
      pos[idx + 1] = curY;
      pos[idx + 2] = baseZ;
      pos[idx + 3] = nextX;
      pos[idx + 4] = nextY;
      pos[idx + 5] = baseZ;
      curX = nextX;
      curY = nextY;
    }

    (this.lightningLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.lightningLines.visible = true;
    this.lightningFlash = 1.0;
    this.sound.playThunder();
  }

  private updateLightning(dt: number): void {
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.1);
      if (this.lightningLines) {
        const flicker = this.lightningFlash > 0.35 && this.lightningFlash < 0.52 ? 0.35 : 1.0;
        const op = this.lightningFlash * flicker;
        (this.lightningLines.material as THREE.LineBasicMaterial).opacity = Math.min(1, op * 1.45);
        this.lightningLines.visible = this.lightningFlash > 0.04;
      }
    } else if (this.lightningLines && this.lightningLines.visible) {
      this.lightningLines.visible = false;
    }

    if (this.phase === 'playing' && this.stormIntensity > 0.52) {
      this.lightningCooldown -= dt;
      if (this.lightningCooldown <= 0) {
        this.triggerLightningBolt();
        this.lightningCooldown = 2.8 + Math.random() * 4.2;
      }
    } else {
      this.lightningCooldown = Math.min(this.lightningCooldown, 1.8);
    }
  }

  private updateRain(dt: number, forwardSpeed: number): void {
    if (!this.rainLines || !this.rainPositions || !this.rainSpeeds) return;

    const visible = this.rainIntensity > 0.02;
    this.rainLines.visible = visible;
    if (!visible) return;

    const activeCount = Math.max(
      45,
      Math.min(this.rainDropCount, Math.floor(this.rainDropCount * (0.28 + this.rainIntensity * 0.72))),
    );
    this.rainLines.geometry.setDrawRange(0, activeCount * 2);

    const mat = this.rainLines.material as THREE.LineBasicMaterial;
    mat.opacity = THREE.MathUtils.lerp(0.28, 0.7, this.rainIntensity);

    const pos = this.rainPositions;
    const speeds = this.rainSpeeds;
    const speedScale = 0.78 + this.stormIntensity * 0.45;
    const slantX = 0.07 + this.stormIntensity * 0.24;
    const windX = -(1.5 + this.stormIntensity * 5.2) * dt;
    const dz = forwardSpeed * 0.55 * dt;

    for (let i = 0; i < activeCount; i++) {
      const idx = i * 6;
      let x = pos[idx] + windX;
      let y = pos[idx + 1] - speeds[i] * speedScale * dt;
      let z = pos[idx + 2] + dz;

      if (y < -0.2 || z > 8.5) {
        x = this.playerX + (Math.random() - 0.5) * 26;
        y = 11.5 + Math.random() * 4.5;
        z = 7 - Math.random() * 52;
      }

      const len = 0.55 + this.stormIntensity * 0.48 + (speeds[i] - 19) * 0.03;
      pos[idx] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
      pos[idx + 3] = x - slantX;
      pos[idx + 4] = y - len;
      pos[idx + 5] = z + 0.08;
    }

    (this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;

    // Spawn expanding wet raindrop splash rings on the road surface!
    this.splashTimer -= dt;
    if (this.splashTimer <= 0) {
      this.spawnRainSplash();
      this.splashTimer = THREE.MathUtils.lerp(0.11, 0.035, this.rainIntensity);
    }
  }

  private initRainSplashPool(): void {
    const geo = new THREE.RingGeometry(0.06, 0.11, 10);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.splashGeo = geo;
    this.splashMat = mat;

    for (let i = 0; i < 24; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.rainSplashes.push({ mesh, life: 0, maxLife: 0.3, active: false });
    }
  }

  private spawnRainSplash(): void {
    for (const sp of this.rainSplashes) {
      if (sp.active) continue;
      sp.active = true;
      sp.life = 0;
      sp.maxLife = 0.24 + Math.random() * 0.16;
      const z = -(2 + Math.random() * 24);
      const d = -z;
      const baseX = (Math.random() - 0.5) * 6.8;
      sp.mesh.position.set(baseX + this.curveAmount * d * d, 0.025, z);
      sp.mesh.scale.setScalar(0.35);
      sp.mesh.visible = true;
      break;
    }
  }

  private updateRainSplashes(dt: number, roadSpeed: number): void {
    for (const sp of this.rainSplashes) {
      if (!sp.active) continue;
      sp.life += dt;
      sp.mesh.position.z += roadSpeed * dt;
      if (sp.life >= sp.maxLife || sp.mesh.position.z > 8) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      const prog = sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(0.35 + prog * 1.75);
    }
  }

  private initParticlePool(): void {
    const geo = new THREE.SphereGeometry(0.11, 6, 6);
    for (let i = 0; i < 56; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.4,
        active: false,
        gravity: 4,
      });
    }
  }

  private spawnDustBurst(x: number, y: number, z: number, count: number, colorHex: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.3 + Math.random() * 0.22;
      p.gravity = 3.5;
      p.mesh.visible = true;
      p.mesh.position.set(
        x + (Math.random() - 0.5) * 0.45,
        y + Math.random() * 0.12,
        z + (Math.random() - 0.5) * 0.35,
      );
      p.mesh.scale.setScalar(0.65 + Math.random() * 0.6);
      p.vel.set(
        (Math.random() - 0.5) * 2.2,
        1.0 + Math.random() * 1.8,
        1.5 + Math.random() * 2.5,
      );
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.65;

      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnSparkleBurst(x: number, y: number, z: number, count: number, colorHex: number): void {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.42 + Math.random() * 0.28;
      p.gravity = 1.2;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.55 + Math.random() * 0.55);

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 2.8;
      p.vel.set(Math.cos(angle) * spd, 1.4 + Math.random() * 2.4, Math.sin(angle) * spd);

      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.95;

      spawned++;
      if (spawned >= count) break;
    }
  }

  private updateParticles(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const progress = p.life / p.maxLife;
      p.vel.y -= p.gravity * dt;
      p.mesh.position.x += p.vel.x * dt;
      p.mesh.position.y += p.vel.y * dt;
      p.mesh.position.z += p.vel.z * dt;
      const s = (1 - progress * 0.7) * 0.9;
      p.mesh.scale.setScalar(Math.max(0.05, s));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.82;
    }
  }

  private initPelletPool(): void {
    const geo = new THREE.SphereGeometry(0.056, 7, 6);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a1410,
      roughness: 0.55,
      metalness: 0.04,
    });
    this.pelletGeo = geo;
    this.pelletMat = mat;

    for (let i = 0; i < 28; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.pellets.push({ mesh, vx: 0, vy: 0, vz: 0, active: false });
    }
  }

  private spawnBunnyPellets(): void {
    const count = 1 + Math.floor(Math.random() * 3);
    let spawned = 0;
    for (const pel of this.pellets) {
      if (pel.active) continue;
      pel.active = true;
      pel.mesh.visible = true;
      pel.mesh.position.set(
        this.playerX + (Math.random() - 0.5) * 0.14,
        this.playerY + 0.22 + Math.random() * 0.06,
        0.52 + Math.random() * 0.1,
      );
      pel.mesh.scale.setScalar(0.85 + Math.random() * 0.3);
      pel.vx = (Math.random() - 0.5) * 0.9;
      pel.vy = 1.2 + Math.random() * 1.1;
      pel.vz = 1.2 + Math.random() * 1.5;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private updatePellets(dt: number, roadSpeed: number): void {
    for (const pel of this.pellets) {
      if (!pel.active) continue;
      pel.vy -= 18 * dt;
      pel.mesh.position.x += pel.vx * dt;
      pel.mesh.position.y += pel.vy * dt;
      pel.mesh.position.z += (roadSpeed + pel.vz) * dt;

      if (pel.mesh.position.y <= 0.056) {
        pel.mesh.position.y = 0.056;
        if (Math.abs(pel.vy) > 0.7) {
          pel.vy = -pel.vy * 0.34;
          pel.vx *= 0.65;
          pel.vz *= 0.5;
        } else {
          pel.vy = 0;
          pel.vx *= 0.85;
          pel.vz = 0;
        }
      }

      if (pel.mesh.position.z > 10.5) {
        pel.active = false;
        pel.mesh.visible = false;
      }
    }
  }

  // ==========================================================================
  // MAIN SIMULATION & RENDER LOOP
  // ==========================================================================

  private triggerGameOver(fellInHole: boolean): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.fallingIntoHole = fellInHole;
    this.camShakeTimer = 0.38;
    this.camShakeIntensity = 0.36;

    this.sound.setRainLevel(0);
    this.sound.playGameOver();
    this.spawnDustBurst(this.playerX, Math.max(0.2, this.playerY + 0.3), 0, 14, 0xf2e4d0);

    const finalScore = Math.floor(this.score);
    if (finalScore > this.highScore) {
      this.highScore = finalScore;
      this.isNewRecord = true;
      saveHighScore(this.highScore);
    }

    this.pushHud(true);
  }

  private updateSimulation(dt: number): void {
    if (this.paused && this.phase === 'playing') {
      return;
    }

    this.idleTime += dt;
    this.updateParticles(dt);

    if (this.phase === 'menu') {
      this.applyBiomeVisuals(0, dt);
      this.instanceScatter.update(dt, this.idleTime, 0, 0, 'school');
      animatePlayer(this.player, {
        isPlaying: false,
        isGameOver: false,
        isGrounded: true,
        isSliding: false,
        runCycle: 0,
        velocityY: 0,
        laneBank: 0,
        easterEggKind: null,
        easterEggTime: 0,
        easterEggDuration: EASTER_EGG_DURATION,
        idleTime: this.idleTime,
        dt,
      });
      this.player.contactShadow.position.set(0, 0.025, 0.05);
      this.camera.position.x = Math.sin(this.idleTime * 0.45) * 0.35;
      this.camera.position.y = 3.55 + Math.sin(this.idleTime * 0.7) * 0.08;
      this.camera.position.z = 6.2;
      this.camera.lookAt(0, 0.95, -5);
      return;
    }

    if (this.phase === 'gameover') {
      if (this.fallingIntoHole && this.playerY > -2.8) {
        this.velocityY -= GRAVITY * dt;
        this.playerY += this.velocityY * dt;
        this.player.root.position.y = this.playerY;
        this.player.contactShadow.visible = false;
      }

      animatePlayer(this.player, {
        isPlaying: false,
        isGameOver: true,
        isGrounded: this.isGrounded,
        isSliding: false,
        runCycle: this.runCycle,
        velocityY: 0,
        laneBank: 0,
        easterEggKind: null,
        easterEggTime: 0,
        easterEggDuration: EASTER_EGG_DURATION,
        idleTime: this.idleTime,
        dt,
      });

      this.foliageLib.windUniforms.uWindTime.value = this.idleTime;
      this.updateRain(dt, 2.5);
      this.updateRainSplashes(dt, 2.5);
      this.updateCamera(dt);
      return;
    }

    // === PLAYING STATE ===
    this.runTime += dt;

    const currentAccel = this.speed < 34 ? 0.26 : this.speed < 46 ? 0.11 : 0.06;
    this.speed = Math.min(MAX_SPEED, this.speed + currentAccel * dt);

    const wasBoosted = this.boostTimer > 0;
    if (this.boostTimer > 0) {
      this.boostTimer = Math.max(0, this.boostTimer - dt);
    }
    const targetBoostBonus = this.boostTimer > 0 ? BOOST_SPEED_ADD : 0;
    this.boostSpeedBonus = THREE.MathUtils.damp(this.boostSpeedBonus, targetBoostBonus, 4.5, dt);
    if (wasBoosted && this.boostTimer <= 0) {
      this.pushHud(true);
    }

    const effectiveSpeed = this.speed + this.boostSpeedBonus;
    const stepDist = effectiveSpeed * dt;
    this.distance += stepDist;

    this.updateCurveDirector(dt);

    this.distanceScoreAccum += stepDist * 0.7;
    if (this.distanceScoreAccum >= 1) {
      const whole = Math.floor(this.distanceScoreAccum);
      this.score += whole;
      this.distanceScoreAccum -= whole;
    }

    // Scroll synced dual-surface road shader & side-ground PBR maps
    const roadDeltaUv = stepDist * 0.08;
    this.roadScrollY += roadDeltaUv;

    const groundDeltaUv = stepDist * 0.114;
    this.v2Textures.sideGround.map.offset.y += groundDeltaUv;
    this.v2Textures.sideGround.normalMap.offset.y += groundDeltaUv;
    this.v2Textures.sideGround.roughnessMap.offset.y += groundDeltaUv;
    this.v2Textures.sideGround.aoMap.offset.y += groundDeltaUv;

    this.updateLightning(dt);
    this.applyBiomeVisuals(this.distance, dt);
    this.updateRain(dt, effectiveSpeed);
    this.updateRainSplashes(dt, effectiveSpeed);
    this.instanceScatter.update(
      dt,
      this.idleTime,
      effectiveSpeed,
      this.curveAmount,
      this.activeSpawnBiome,
    );

    // Player lane damping & physics
    this.prevPlayerX = this.playerX;
    const targetX = this.targetLane * LANE_WIDTH;
    this.playerX = THREE.MathUtils.damp(this.playerX, targetX, 18, dt);
    const lateralVel = dt > 0.0001 ? (this.playerX - this.prevPlayerX) / dt : 0;
    const laneBank = THREE.MathUtils.clamp(lateralVel * 0.09, -1.1, 1.1);

    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
    if (this.easterEggCooldown > 0) this.easterEggCooldown -= dt;

    if (!this.isGrounded) {
      this.velocityY -= GRAVITY * dt;
      this.playerY += this.velocityY * dt;

      if (this.easterEggKind) {
        this.easterEggTime += dt;
        if (this.easterEggTime >= EASTER_EGG_DURATION) {
          this.easterEggKind = null;
        }
      }

      if (this.playerY <= 0) {
        this.playerY = 0;
        this.velocityY = 0;
        this.isGrounded = true;
        this.easterEggKind = null;
        this.easterEggTime = 0;
        const isForestTrail = this.forestWeight > 0.5;
        const landingDustColor =
          this.roadWetness > 0.22
            ? isForestTrail
              ? 0x5c422c
              : 0xbae6fd
            : isForestTrail
              ? 0xb58d63
              : 0xd9d2c7;
        this.spawnDustBurst(this.playerX, 0.1, 0.1, 6, landingDustColor);

        if (this.fastFallQueuedSlide) {
          this.fastFallQueuedSlide = false;
          this.isSliding = true;
          this.slideTimer = SLIDE_DURATION * 0.85;
        } else if (this.jumpBufferTimer > 0) {
          this.executeJump();
        }
      }
    }

    if (this.isSliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) this.isSliding = false;
    }

    this.runCycle += dt * (8.5 + effectiveSpeed * 0.42);
    if (this.isGrounded && !this.isSliding) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        const isForestTrail = this.forestWeight > 0.5;
        if (this.boostTimer > 0) {
          this.dustTimer = 0.08;
          this.spawnDustBurst(this.playerX, 0.12, 0.42, 2, 0x38bdf8);
        } else if (this.roadWetness > 0.22) {
          this.dustTimer = 0.14;
          this.spawnDustBurst(this.playerX, 0.09, 0.38, 2, isForestTrail ? 0x5c422c : 0xbae6fd);
        } else {
          this.dustTimer = 0.22;
          this.spawnDustBurst(this.playerX, 0.08, 0.38, 2, isForestTrail ? 0xb58d63 : 0xd4cec4);
        }
      }
    }

    if (!this.fallingIntoHole) {
      this.pelletTimer -= dt;
      if (this.pelletTimer <= 0) {
        this.spawnBunnyPellets();
        this.pelletTimer = 3.5 + Math.random() * 4.0;
      }
    }
    this.updatePellets(dt, effectiveSpeed);

    this.player.root.position.set(this.playerX, this.playerY, 0);

    this.player.contactShadow.position.set(this.playerX, 0.025, 0.05);
    const shadowScale = THREE.MathUtils.clamp(1 - this.playerY * 0.22, 0.35, 1);
    this.player.contactShadow.scale.setScalar(shadowScale);
    (this.player.contactShadow.material as THREE.MeshBasicMaterial).opacity =
      THREE.MathUtils.clamp(0.55 - this.playerY * 0.16, 0.12, 0.55);

    animatePlayer(this.player, {
      isPlaying: true,
      isGameOver: false,
      isGrounded: this.isGrounded,
      isSliding: this.isSliding,
      runCycle: this.runCycle,
      velocityY: this.velocityY,
      laneBank,
      easterEggKind: this.easterEggKind,
      easterEggTime: this.easterEggTime,
      easterEggDuration: EASTER_EGG_DURATION,
      idleTime: this.idleTime,
      dt,
    });

    // Scenery & wide backdrop
    this.distUntilNextScenery -= stepDist;
    if (this.distUntilNextScenery <= 0) {
      this.spawnSceneryPairAt(-112, this.activeSpawnBiome);
      this.distUntilNextScenery = 7.4;
    }

    for (let i = this.scenery.length - 1; i >= 0; i--) {
      const s = this.scenery[i];
      s.z += stepDist;
      s.group.position.z = s.z;
      this.applyCurveToObject(s.group, s.baseX, s.z);
      if (s.z > 16) {
        this.scene.remove(s.group);
        this.scenery.splice(i, 1);
      }
    }

    this.distUntilNextBackdrop -= stepDist;
    if (this.distUntilNextBackdrop <= 0) {
      this.spawnBackdropPairAt(-114, this.activeSpawnBiome);
      this.distUntilNextBackdrop = 9.4;
    }

    for (let i = this.backdropScenery.length - 1; i >= 0; i--) {
      const b = this.backdropScenery[i];
      b.z += stepDist;
      b.group.position.z = b.z;
      this.applyCurveToObject(b.group, b.baseX, b.z);
      if (b.z > 20) {
        this.backdropGroup.remove(b.group);
        this.backdropScenery.splice(i, 1);
      }
    }

    // Boost pads
    for (let i = this.boostPads.length - 1; i >= 0; i--) {
      const pad = this.boostPads[i];
      pad.group.position.z += stepDist;
      const bz = pad.group.position.z;
      this.applyCurveToObject(pad.group, pad.baseX, bz);

      for (let c = 0; c < pad.chevrons.length; c++) {
        const wave = Math.sin(this.idleTime * 11 - c * 1.4);
        const s = 0.92 + Math.max(0, wave) * 0.24;
        pad.chevrons[c].scale.set(s, 1, s);
      }

      if (
        !pad.triggered &&
        this.playerY <= 0.38 &&
        Math.abs(bz) < pad.halfDepth + 0.35 &&
        Math.abs(this.playerX - pad.baseX) < pad.halfWidth + 0.28
      ) {
        pad.triggered = true;
        this.boostTimer = BOOST_DURATION;
        this.sound.playBoost();
        this.spawnSparkleBurst(this.playerX, 0.45, 0, 14, 0x38bdf8);

        const screen = this.projectToScreenPercent(this.playerX, this.playerY + 1.15, 0);
        this.callbacks.onFeedback({
          id: this.nextFeedbackId++,
          kind: 'score',
          text: 'TURBO!',
          color: '#38BDF8',
          xPercent: screen.x,
          yPercent: screen.y,
        });
        this.pushHud(true);
      }

      if (bz > 16) {
        this.scene.remove(pad.group);
        this.boostPads.splice(i, 1);
      }
    }

    // Obstacles & collision
    this.distUntilNextWave -= stepDist;
    if (this.distUntilNextWave <= 0) {
      this.spawnWave();
    }

    const playerBottom = this.playerY;
    const playerTop = this.playerY + (this.isSliding ? 0.56 : 1.12);
    const playerHalfWidth = 0.32;
    const playerHalfDepth = 0.36;

    let overHole = false;

    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.group.position.z += (effectiveSpeed + obs.extraSpeed) * dt;

      const oz = obs.group.position.z;
      const obsBaseX = obs.lane * LANE_WIDTH;
      this.applyCurveToObject(obs.group, obsBaseX, oz);

      if (obs.animatedPart) {
        obs.animatedPart.rotation.z = Math.sin(this.idleTime * 11 + i) * 0.38;
      }
      if (obs.kind === 'car_moving') {
        const wheels = obs.group.userData.v2Wheels as THREE.Group[] | undefined;
        if (wheels) {
          const spin = (effectiveSpeed + obs.extraSpeed) * dt * 2.85;
          for (let w = 0; w < wheels.length; w++) {
            wheels[w].rotation.x += spin;
          }
        }
      }
      if (obs.isFriendlyOrangeCat && obs.triggered) {
        obs.group.position.y = Math.abs(Math.sin(this.idleTime * 14)) * 0.36;
      }

      if (Math.abs(oz) < obs.halfDepth + playerHalfDepth) {
        if (Math.abs(this.playerX - obsBaseX) < obs.halfWidth + playerHalfWidth) {
          if (obs.isHole) {
            overHole = true;
            if (playerBottom <= 0.16) {
              this.triggerGameOver(true);
              return;
            }
          } else {
            const yOverlap = playerBottom < obs.maxY - 0.05 && playerTop > obs.minY + 0.05;
            if (yOverlap) {
              if (obs.isFriendlyOrangeCat) {
                if (!obs.triggered) {
                  obs.triggered = true;
                  this.score += 30;
                  this.sound.playFriendlyCat();
                  this.spawnSparkleBurst(obsBaseX, 0.95, 0, 16, 0xff9ec4);

                  const screen = this.projectToScreenPercent(obsBaseX, 1.35, 0);
                  this.callbacks.onFeedback({
                    id: this.nextFeedbackId++,
                    kind: 'heart',
                    xPercent: screen.x,
                    yPercent: screen.y,
                  });
                  this.callbacks.onFeedback({
                    id: this.nextFeedbackId++,
                    kind: 'score',
                    text: '+30',
                    color: '#FDBA74',
                    xPercent: Math.min(86, screen.x + 8),
                    yPercent: Math.max(16, screen.y - 4),
                  });
                  this.pushHud(true);
                }
              } else {
                this.triggerGameOver(false);
                return;
              }
            }
          }
        }
      }

      if (oz > 16) {
        this.scene.remove(obs.group);
        this.obstacles.splice(i, 1);
      }
    }

    this.player.contactShadow.visible = !overHole;

    // Collectibles
    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const col = this.collectibles[i];
      col.group.position.z += stepDist;

      const cz = col.group.position.z;
      const colBaseX = col.lane * LANE_WIDTH;
      this.applyCurveToObject(col.group, colBaseX, cz);

      col.spinGroup.rotation.y += dt * (col.isAirborne ? 3.2 : 2.6);
      const bobAmp = col.isAirborne ? 0.16 : 0.09;
      col.visualGroup.position.y =
        col.baseY + Math.sin(this.idleTime * 4.4 + col.phaseOffset) * bobAmp;

      if (col.isAirborne) {
        const beamSpan = Math.max(0.8, col.baseY - 0.32);
        for (let r = 0; r < col.risingRings.length; r++) {
          const ring = col.risingRings[r];
          const progress = (((this.idleTime * 1.15 + col.phaseOffset + r * 0.5) % 1) + 1) % 1;
          ring.position.y = 0.08 + progress * beamSpan;
          ring.scale.setScalar(1.18 - progress * 0.55);
        }
        if (col.leftWing && col.rightWing) {
          const flap = Math.sin(this.idleTime * 11 + col.phaseOffset) * 0.34;
          col.leftWing.rotation.z = 0.25 + flap;
          col.rightWing.rotation.z = -0.25 - flap;
        }
      }

      const cy = col.visualGroup.position.y;

      if (
        !col.collected &&
        Math.abs(cz) < 0.95 &&
        Math.abs(this.playerX - colBaseX) < 0.92 &&
        Math.abs(this.playerY + 0.58 - cy) < 1.02
      ) {
        col.collected = true;
        this.score += col.points;
        this.veggiesCollected += 1;
        this.sound.playCollect(col.points);

        const burstColor =
          col.points >= 25 ? 0xfde047 : col.points >= 10 ? 0xff8c32 : 0x67e878;
        this.spawnSparkleBurst(colBaseX, cy, 0, col.points >= 25 ? 12 : 7, burstColor);

        const screen = this.projectToScreenPercent(colBaseX, cy + 0.35, 0);
        this.callbacks.onFeedback({
          id: this.nextFeedbackId++,
          kind: 'score',
          text: `+${col.points}`,
          color: col.points >= 25 ? '#FDE047' : col.points >= 10 ? '#FDBA74' : '#86EFAC',
          xPercent: screen.x,
          yPercent: screen.y,
        });

        this.scene.remove(col.group);
        this.collectibles.splice(i, 1);
        this.pushHud(true);
        continue;
      }

      if (cz > 14) {
        this.scene.remove(col.group);
        this.collectibles.splice(i, 1);
      }
    }

    this.updateCamera(dt);

    const now = performance.now();
    if (now - this.lastHudPushTime > 120) {
      this.pushHud(false);
    }
  }

  private updateCamera(dt: number): void {
    const targetCamX = this.playerX * 0.48;
    const targetCamY = 4.05 + this.playerY * 0.32 - (this.isSliding ? 0.35 : 0);
    const targetCamZ = 7.35;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 8, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 8, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 6, dt);

    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const baseFov = aspect < 0.7 ? 66 : aspect < 1.0 ? 60 : 54;
    const speedRatio = THREE.MathUtils.clamp((this.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1);
    const boostFov = (this.boostSpeedBonus / BOOST_SPEED_ADD) * 7.5;
    const targetFov = baseFov + speedRatio * 10.5 + boostFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    let shakeX = 0;
    let shakeY = 0;
    if (this.camShakeTimer > 0) {
      this.camShakeTimer = Math.max(0, this.camShakeTimer - dt);
      const decay = this.camShakeTimer / 0.38;
      shakeX = (Math.random() - 0.5) * 2 * this.camShakeIntensity * decay;
      shakeY = (Math.random() - 0.5) * 2 * this.camShakeIntensity * decay;
    }

    const curveLookX = this.curveAmount * 210;
    this.camera.lookAt(
      this.playerX * 0.3 + curveLookX + shakeX,
      1.25 + this.playerY * 0.25 + shakeY,
      -8.5,
    );
    this.camera.rotateZ(-this.curveAmount * 14);
    this.camera.position.x += shakeX * 0.5;
    this.camera.position.y += shakeY * 0.5;
  }

  private projectToScreenPercent(x: number, y: number, z: number): { x: number; y: number } {
    _projVec.set(x, y, z).project(this.camera);
    const xPct = THREE.MathUtils.clamp((_projVec.x * 0.5 + 0.5) * 100, 14, 86);
    const yPct = THREE.MathUtils.clamp((-_projVec.y * 0.5 + 0.5) * 100, 16, 80);
    return { x: xPct, y: yPct };
  }

  public syncHighScore(score: number): void {
    const clean = Math.floor(score);
    if (!Number.isFinite(clean) || clean <= this.highScore) return;
    this.highScore = clean;
    saveHighScore(this.highScore);
    this.pushHud(true);
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPushTime < 120) return;
    const intScore = Math.floor(this.score);
    if (!force && intScore === this.lastPushedScore) return;
    this.lastHudPushTime = now;
    this.lastPushedScore = intScore;

    const snapshot: HudSnapshot = {
      phase: this.phase,
      score: intScore,
      highScore: Math.max(this.highScore, intScore),
      isNewRecord: this.isNewRecord,
      biome: this.currentBiome,
      biomeLabel: BIOMES[this.currentBiome].label,
      veggiesCollected: this.veggiesCollected,
      easterEggsDone: this.easterEggsDone,
      isBoosted: this.boostTimer > 0,
      weather: this.currentWeather,
      timeOfDay: this.currentTimeOfDay,
    };
    this.callbacks.onHudUpdate(snapshot);
  }

  private applyAdaptivePixelRatio(): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    let cap = this.isCompactGpu ? 1.15 : 1.25;
    if (this.perfTier === 1) {
      cap = this.isCompactGpu ? 0.95 : 1.0;
    } else if (this.perfTier === 2) {
      cap = 0.8;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
  }

  private updateAdaptivePerfGuard(rawDt: number): void {
    if (this.isSoftwareGl || this.phase !== 'playing' || this.paused || this.perfTier >= 2) {
      return;
    }
    if (rawDt <= 0 || rawDt >= 0.25) return;
    this.perfSampleTime += rawDt;
    this.perfSampleFrames += 1;
    if (this.perfSampleTime < 1.6) return;

    const avgFps = this.perfSampleFrames / this.perfSampleTime;
    this.perfSampleTime = 0;
    this.perfSampleFrames = 0;

    if (this.perfTier === 0 && avgFps < 40) {
      this.perfTier = 1;
      this.postProcessor?.setBloomEnabled(false);
      this.shadowEveryOtherFrame = true;
      this.renderer.shadowMap.autoUpdate = false;
      this.renderer.shadowMap.needsUpdate = true;
      this.handleResize();
    } else if (this.perfTier === 1 && avgFps < 36) {
      this.perfTier = 2;
      this.planarReflection.setEnabled(false);
      this.handleResize();
    }
  }

  private handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.applyAdaptivePixelRatio();
    this.camera.aspect = width / height;
    const baseFov = this.camera.aspect < 0.7 ? 66 : this.camera.aspect < 1.0 ? 60 : 54;
    this.camera.fov = baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.planarReflection.setSize(width, height);
    this.postProcessor?.setSize(width, height);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = window.setTimeout(cb, 80);
    }
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameId = requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  }

  private tick(timestamp: number): void {
    if (this.disposed) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.updateAdaptivePerfGuard(rawDt);
    this.updateSimulation(dt);

    // Keep sky dome centered around camera so horizon never shifts away
    this.skyDome.mesh.position.copy(this.camera.position);

    if (this.isSoftwareGl) {
      this.renderer.render(this.scene, this.camera);
    } else {
      // 1. Planar Road Reflection Pass (mirrors corridor, cars, player & sky across y = 0;
      //    hides off-road grass/backdrop/shafts using pre-allocated hide list!)
      this.planarReflection.renderReflection(
        this.renderer,
        this.scene,
        this.camera,
        this.reflectionHideList,
      );

      if (this.shadowEveryOtherFrame) {
        this.renderer.shadowMap.needsUpdate = this.shadowFrameCounter % 2 === 0;
        this.shadowFrameCounter += 1;
      }

      // 2. Main Scene + Bloom Light Scattering + Velocity Motion Blur + Filmic Color Correction
      if (this.postProcessor) {
        this.postProcessor.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.scheduleNextFrame();
  }
}
