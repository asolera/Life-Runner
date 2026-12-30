import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEffects } from './audio';
import {
  BIOMES,
  evaluateBiomeAtDistance,
  evaluateTimeOfDay,
  evaluateWeatherAtDistance,
} from './biomes';
import { animatePlayer, createPlayerModel, type PlayerRig } from './playerModel';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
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
} from './types';
import {
  buildBackdropSceneryProp,
  buildBoostPad,
  buildCollectible,
  buildObstacle,
  buildSceneryProp,
  buildSchoolGateArch,
  createWorldMaterials,
  type BoostPadEntity,
  type CollectibleEntity,
  type ObstacleEntity,
  type WorldMaterialLibrary,
} from './worldModels';

const HIGH_SCORE_STORAGE_KEY = 'coelha_runner_highscore_v1';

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
const _sunsetSkyColor = new THREE.Color('#E87D4B');
const _sunsetFogColor = new THREE.Color('#F2A679');
const _sunsetSunColor = new THREE.Color('#FF9F5A');
const _sunsetHemiSky = new THREE.Color('#FFB884');
const _sunsetHemiGround = new THREE.Color('#5A3E4A');
const _nightSkyColor = new THREE.Color('#0E162B');
const _nightFogColor = new THREE.Color('#192442');
const _nightSunColor = new THREE.Color('#A6C0F0');
const _nightHemiSky = new THREE.Color('#354B80');
const _nightHemiGround = new THREE.Color('#182034');
const _stormSkyColor = new THREE.Color('#47576B');
const _stormFogColor = new THREE.Color('#5A6B7E');
const _lightningFlashColor = new THREE.Color('#E2F0FF');
const _celestialDayColor = new THREE.Color('#FFF7D6');
const _celestialSunsetColor = new THREE.Color('#FF7E47');
const _celestialMoonColor = new THREE.Color('#EBF2FF');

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

function disposeGroupGeometries(group: THREE.Object3D): void {
  const seen = new Set<THREE.BufferGeometry>();
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo && !seen.has(geo)) {
        seen.add(geo);
        geo.dispose();
      }
    }
  });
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
    // Ignore storage quota / privacy mode errors gracefully
  }
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: GameCallbacks;
  private isSoftwareGl: boolean;
  private isCompactGpu: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private fog: THREE.Fog;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private textures: ProceduralTextureSet;
  private materials: WorldMaterialLibrary;
  private sound: SoundEffects;

  private roadMaterial: THREE.MeshStandardMaterial;
  private curbMaterial: THREE.MeshStandardMaterial;
  private sideGroundMaterial: THREE.MeshStandardMaterial;
  private bendableTrackMeshes: BendableTrackMesh[] = [];

  private player: PlayerRig;
  private obstacles: ObstacleEntity[] = [];
  private collectibles: CollectibleEntity[] = [];
  private boostPads: BoostPadEntity[] = [];
  private scenery: SceneryItem[] = [];
  private backdropScenery: SceneryItem[] = [];
  private particles: ParticleSlot[] = [];
  private pellets: BunnyPelletSlot[] = [];
  private pelletGeo: THREE.SphereGeometry | null = null;
  private pelletMat: THREE.MeshStandardMaterial | null = null;
  private pelletTimer = 3.8;

  // Celestial sky (Sun/Moon & Stars for Sunset & Night modes)
  private celestialOrb: THREE.Mesh | null = null;
  private starField: THREE.Points | null = null;

  // Dynamic alternating Weather & 3D Lightning system (single draw call each)
  private rainIntensity = 0;
  private stormIntensity = 0;
  private currentWeather: WeatherState = 'clear';
  private currentTimeOfDay: TimeOfDay = 'day';
  private rainLines: THREE.LineSegments | null = null;
  private rainPositions: Float32Array | null = null;
  private rainSpeeds: Float32Array | null = null;
  private readonly rainDropCount = 320;

  private lightningLines: THREE.LineSegments | null = null;
  private lightningPositions: Float32Array | null = null;
  private lightningFlash = 0;
  private lightningCooldown = 2.6;

  // Game state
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

  // Dynamic progressive track curve state (less frequent at start, increasing over time)
  private curveAmount = 0;
  private targetCurve = 0;
  private lastAppliedCurve = 0;
  private curvePhase: 'straight' | 'curving' = 'straight';
  private curvePhaseTimer = 7.5;
  private lastCurveSign = 1;

  private currentBiome: BiomeId = 'school';
  private activeSpawnBiome: BiomeId = 'school';

  // Player physics & motion
  private targetLane = 0; // -1, 0, 1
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

  // Easter egg state (strictly visual & additive — never locks physics!)
  private easterEggKind: EasterEggKind | null = null;
  private easterEggTime = 0;
  private easterEggCooldown = 0;

  // Spawner pacing
  private distUntilNextWave = 26;
  private distUntilNextScenery = 0;
  private distUntilNextBackdrop = 0;
  private nextFeedbackId = 1;

  // Camera polish & screen shake
  private camShakeTimer = 0;
  private camShakeIntensity = 0;

  // Loop & lifecycle
  private frameId = 0;
  private lastTimestamp = 0;
  private disposed = false;
  private lastHudPushTime = 0;
  private lastPushedScore = -1;

  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  constructor(container: HTMLElement, callbacks: GameCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isCompactGpu = detectCompactMobileGpu();
    this.sound = new SoundEffects();

    // 1. Renderer setup with modern color pipeline & software-WebGL guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isCompactGpu ? 1.5 : 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = this.isCompactGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, horizon-matched fog & procedural RoomEnvironment IBL
    const schoolPalette = BIOMES.school;
    this.scene = new THREE.Scene();
    this.scene.background = schoolPalette.skyColor.clone();
    this.fog = new THREE.Fog(schoolPalette.fogColor.getHex(), 40, 114);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // 3. Camera (mobile-vertical friendly perspective framing all 3 lanes clearly)
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.1, 160);
    this.camera.position.set(0, 4.15, 7.2);
    this.camera.lookAt(0, 1.15, -6);

    // 4. Balanced 3-point outdoor lighting (Warm Directional Sun + Cool/Biome Hemisphere Fill)
    this.hemiLight = new THREE.HemisphereLight(
      schoolPalette.hemiSkyColor.getHex(),
      schoolPalette.hemiGroundColor.getHex(),
      0.95,
    );
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(schoolPalette.sunColor.getHex(), 1.65);
    this.sunLight.position.set(12, 22, 14);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const shadowMapSize = this.isCompactGpu ? 512 : 1024;
    this.sunLight.shadow.mapSize.width = shadowMapSize;
    this.sunLight.shadow.mapSize.height = shadowMapSize;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = this.isCompactGpu ? 52 : 65;
    const d = this.isCompactGpu ? 13 : 16;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Subtle rim backlight to separate bunny silhouette against road/horizon
    const rimLight = new THREE.DirectionalLight(0xfff1dc, 0.45);
    rimLight.position.set(-8, 9, -18);
    this.scene.add(rimLight);

    // 5. Procedural textures & shared materials
    const rawMaxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const maxAniso = this.isCompactGpu ? Math.min(4, rawMaxAniso) : rawMaxAniso;
    this.textures = createProceduralTextures(maxAniso);
    this.materials = createWorldMaterials();

    // 6. Track & extended outdoor ground (subdivided along Z for smooth progressive 3D curves!)
    this.sideGroundMaterial = new THREE.MeshStandardMaterial({
      map: this.textures.sideGroundTexture,
      color: schoolPalette.sideGroundColor.clone(),
      roughness: 0.94,
      metalness: 0.0,
    });
    const sideGround = new THREE.Mesh(
      new THREE.PlaneGeometry(180, 175, 6, 32),
      this.sideGroundMaterial,
    );
    sideGround.rotation.x = -Math.PI / 2;
    sideGround.position.set(0, -0.04, -65);
    sideGround.receiveShadow = true;
    this.scene.add(sideGround);
    this.registerBendableTrackMesh(sideGround);

    this.roadMaterial = new THREE.MeshStandardMaterial({
      map: this.textures.roadTexture,
      color: schoolPalette.roadColor.clone(),
      roughness: 0.88,
      metalness: 0.02,
    });
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 175, 4, 32), this.roadMaterial);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, -65);
    roadMesh.receiveShadow = true;
    this.scene.add(roadMesh);
    this.registerBendableTrackMesh(roadMesh);

    // Raised sidewalk/grass curbs flanking the 3-lane track (each gets its own geometry so both bend cleanly)
    this.curbMaterial = new THREE.MeshStandardMaterial({
      color: schoolPalette.curbColor.clone(),
      roughness: 0.86,
    });
    [-4.12, 4.12].forEach((cx) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.16, 175, 1, 1, 32), this.curbMaterial);
      curb.position.set(cx, 0.06, -65);
      curb.receiveShadow = true;
      this.scene.add(curb);
      this.registerBendableTrackMesh(curb);
    });

    // 7. Player bunny rig + grounded contact shadow
    this.player = createPlayerModel(this.textures.contactShadowTexture);
    this.scene.add(this.player.root);
    this.scene.add(this.player.contactShadow);

    // 8. Pre-allocated particle & bunny pellet pools + celestial sky + alternating 3D rain & lightning
    this.initParticlePool();
    this.initPelletPool();
    this.initCelestialSky();
    this.initRainSystem();
    this.initLightningSystem();

    // 9. Populate initial school gate & scenic corridor so start screen looks alive immediately!
    this.populateInitialScenery();

    // 10. Handle sizing & WebGL context events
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
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.pushHud(true);
    this.lastTimestamp = performance.now();
    this.tick(this.lastTimestamp);
  }

  // ==========================================================================
  // PUBLIC CONTROLS & GAME LIFECYCLE API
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
    // Lane changes are blocked while jumping in mid-air!
    if (this.phase !== 'playing' || !this.isGrounded) return;
    if (this.targetLane > -1) {
      this.targetLane -= 1;
      this.sound.playLaneShift();
    }
  }

  public moveRight(): void {
    // Lane changes are blocked while jumping in mid-air!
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
      // Short jump buffer so pressing right before landing feels snappy!
      this.jumpBufferTimer = 0.14;
    }
  }

  public slideOrFastFall(): void {
    if (this.phase !== 'playing') return;
    if (this.isGrounded) {
      this.isSliding = true;
      this.slideTimer = SLIDE_DURATION;
      this.sound.playSlide();
      this.spawnDustBurst(this.playerX, 0.15, 0.2, 5, 0xd9cbb8);
    } else {
      // Fast fall immediately! Never blocked by Easter Egg animation!
      this.velocityY = Math.min(this.velocityY, -25.5);
      this.fastFallQueuedSlide = true;
      this.sound.playSlide();
    }
  }

  /**
   * Tap / Click / Spacebar action:
   * - On ground -> Jump
   * - Mid-air -> Trigger 50/50 Easter Egg (Binky OR Hind-Paw Shake) without affecting physics!
   */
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
    if (this.celestialOrb) {
      this.scene.remove(this.celestialOrb);
      this.celestialOrb.geometry.dispose();
      (this.celestialOrb.material as THREE.Material).dispose();
      this.celestialOrb = null;
    }
    if (this.starField) {
      this.scene.remove(this.starField);
      this.starField.geometry.dispose();
      (this.starField.material as THREE.Material).dispose();
      this.starField = null;
    }
    this.pelletGeo?.dispose();
    this.pelletMat?.dispose();
    this.textures.dispose();
    this.materials.dispose();
    this.roadMaterial.dispose();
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
    this.spawnDustBurst(this.playerX, 0.12, 0.1, 7, 0xe8dfd1);
  }

  private triggerEasterEgg(): void {
    if (this.easterEggCooldown > 0 || this.fallingIntoHole) return;

    // Always perform the joyful mid-air Binky animation (+2 pts + heart!)
    const kind: EasterEggKind = 'binky';
    this.easterEggKind = kind;
    this.easterEggTime = 0;
    this.easterEggCooldown = 0.36;
    this.easterEggsDone += 1;

    this.sound.playEasterEgg();

    // Subtle 3D sparkle burst around the bunny
    this.spawnSparkleBurst(this.playerX, this.playerY + 0.72, 0, 10, 0xffb3cf);

    // Emit floating CSS/SVG heart projected from bunny's live 3D position!
    const screen = this.projectToScreenPercent(this.playerX, this.playerY + 1.15, 0);
    this.callbacks.onFeedback({
      id: this.nextFeedbackId++,
      kind: 'heart',
      xPercent: screen.x,
      yPercent: screen.y,
    });

    // Binky Easter Egg awards +2 bonus points!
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

    this.player.root.position.set(0, 0, 0);
    this.player.bodyGroup.rotation.set(0, 0, 0);
    this.player.bodyGroup.scale.set(1, 1, 1);
    this.player.contactShadow.visible = true;

    this.rainIntensity = 0;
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
    this.roadMaterial.roughness = 0.88;
    this.roadMaterial.metalness = 0.02;
    this.sunLight.intensity = 1.65;
    this.hemiLight.intensity = 0.95;
    this.sound.setRainLevel(0);

    this.applyBiomeVisuals(0, 0);
    this.populateInitialScenery();
  }

  private clearDynamicEntities(): void {
    for (const obs of this.obstacles) {
      this.scene.remove(obs.group);
      disposeGroupGeometries(obs.group);
    }
    this.obstacles = [];

    for (const col of this.collectibles) {
      this.scene.remove(col.group);
      disposeGroupGeometries(col.group);
    }
    this.collectibles = [];

    for (const pad of this.boostPads) {
      this.scene.remove(pad.group);
    }
    this.boostPads = [];

    for (const item of this.scenery) {
      this.scene.remove(item.group);
      disposeGroupGeometries(item.group);
    }
    this.scenery = [];

    for (const item of this.backdropScenery) {
      this.scene.remove(item.group);
      disposeGroupGeometries(item.group);
    }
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
      // Progression 0 -> 1 over ~95 seconds of running: curves start rare & gentle, become frequent & sweeping!
      const prog = THREE.MathUtils.clamp(this.runTime / 95, 0, 1);

      if (this.curvePhase === 'straight') {
        this.curvePhase = 'curving';
        // Alternate directions with a slight chance of same-way follow-up
        const dir = Math.random() < 0.78 ? -this.lastCurveSign : this.lastCurveSign;
        this.lastCurveSign = dir;

        const minAmp = THREE.MathUtils.lerp(0.0017, 0.0029, prog);
        const maxAmp = THREE.MathUtils.lerp(0.0024, 0.0044, prog);
        this.targetCurve = dir * THREE.MathUtils.randFloat(minAmp, maxAmp);
        this.curvePhaseTimer = THREE.MathUtils.randFloat(4.6, 7.2);
      } else {
        this.curvePhase = 'straight';
        this.targetCurve = 0;
        // Shorter straight breaks as time progresses -> curves get more frequent!
        const minStraight = THREE.MathUtils.lerp(7.5, 2.0, prog);
        const maxStraight = THREE.MathUtils.lerp(11.5, 3.8, prog);
        this.curvePhaseTimer = THREE.MathUtils.randFloat(minStraight, maxStraight);
      }
    }

    this.curveAmount = THREE.MathUtils.damp(this.curveAmount, this.targetCurve, 1.35, dt);
    this.applyTrackCurveVertices(false);
  }

  private populateInitialScenery(): void {
    // Iconic school gate right ahead of the bunny on the opening frame!
    const gate = buildSchoolGateArch(this.materials);
    gate.position.set(0, 0, -14);
    this.scene.add(gate);
    this.scenery.push({ group: gate, baseX: 0, z: -14 });

    for (let z = 6; z >= -112; z -= 7.5) {
      this.spawnSceneryPairAt(z, 'school');
    }

    // Outer widescreen backdrop layer populated immediately so desktop view feels rich from frame 1!
    for (let z = 8; z >= -114; z -= 9.5) {
      this.spawnBackdropPairAt(z, 'school');
    }
  }

  private spawnSceneryPairAt(z: number, biome: BiomeId): void {
    ([-1, 1] as const).forEach((side) => {
      const prop = buildSceneryProp(biome, side, this.materials);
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
      // Mid-outer row (13..18 units out) + occasional far-outer silhouette (21..26 units out)
      const prop = buildBackdropSceneryProp(biome, side, this.materials);
      const lateralOffset = 13.5 + Math.random() * 5.2;
      const baseX = side * lateralOffset;
      const propZ = z + (Math.random() - 0.5) * 2.6;
      prop.position.set(baseX, 0, propZ);
      this.applyCurveToObject(prop, baseX, propZ);
      const scaleJitter = 0.9 + Math.random() * 0.24;
      prop.scale.setScalar(scaleJitter);
      this.scene.add(prop);
      this.backdropScenery.push({ group: prop, baseX, z: propZ });

      if (Math.random() < 0.58) {
        const farProp = buildBackdropSceneryProp(biome, side, this.materials);
        const farX = side * (22.0 + Math.random() * 6.0);
        const farZ = z + (Math.random() - 0.5) * 3.8;
        farProp.position.set(farX, 0, farZ);
        this.applyCurveToObject(farProp, farX, farZ);
        farProp.scale.setScalar(1.0 + Math.random() * 0.3);
        this.scene.add(farProp);
        this.backdropScenery.push({ group: farProp, baseX: farX, z: farZ });
      }
    });
  }

  // ==========================================================================
  // FAIRNESS-GUARANTEED WAVE SPAWNER (Obstacles + Veggie Hierarchy)
  // ==========================================================================

  private spawnWave(): void {
    const spawnZ = -108;
    const biome = this.activeSpawnBiome;
    const lanes = [-1, 0, 1];

    // Always pick at least one guaranteed navigable lane!
    const safeLane = lanes[Math.floor(Math.random() * 3)];
    const otherLanes = lanes.filter((l) => l !== safeLane);

    // Safe lane is either completely open (55%) or a clean jump/slide action obstacle (45%)
    const safeRoll = Math.random();
    let safeObstacleKind: ObstacleKind | null = null;
    if (safeRoll > 0.55) {
      if (safeRoll < 0.72) safeObstacleKind = 'low_log';
      else if (safeRoll < 0.87) safeObstacleKind = 'high_branch';
      else safeObstacleKind = 'hole';
    }

    if (safeObstacleKind) {
      const obs = buildObstacle(safeObstacleKind, safeLane, biome, this.materials);
      obs.group.position.set(safeLane * LANE_WIDTH, 0, spawnZ);
      this.scene.add(obs.group);
      this.obstacles.push(obs);

      // High-value reward (+25!) hovering over jumpable safe obstacle, or carrot under high branch!
      if (safeObstacleKind === 'low_log' || safeObstacleKind === 'hole') {
        const specialKind: CollectibleKind =
          Math.random() < 0.5 ? 'golden_broccoli' : 'shiny_strawberry';
        this.spawnCollectible(specialKind, safeLane, 2.25, spawnZ);
      } else if (safeObstacleKind === 'high_branch') {
        this.spawnCollectible('carrot', safeLane, 0.52, spawnZ);
      }
    } else {
      // Easy grounded lettuce line (+5 each) or carrot (+10) along the safe open lane!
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

    // Decide how many of the remaining 2 lanes get obstacles (1 or 2, slightly more frequent as speed rises)
    const difficulty = THREE.MathUtils.clamp((this.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1);
    const numBlockers = Math.random() < 0.45 + difficulty * 0.35 ? 2 : 1;
    const chosenOtherLanes =
      numBlockers === 2 ? otherLanes : [otherLanes[Math.floor(Math.random() * otherLanes.length)]];

    let spawnedMovingCar = false;

    for (const lane of chosenOtherLanes) {
      const kind = this.pickBlockerKindForBiome(biome, spawnedMovingCar);
      if (kind === 'car_moving') spawnedMovingCar = true;

      const obs = buildObstacle(kind, lane, biome, this.materials);
      obs.group.position.set(lane * LANE_WIDTH, 0, spawnZ);
      this.scene.add(obs.group);
      this.obstacles.push(obs);

      // Risky high-reward collectible placement!
      if ((kind === 'low_log' || kind === 'hole') && Math.random() < 0.55) {
        const special: CollectibleKind =
          Math.random() < 0.5 ? 'shiny_strawberry' : 'golden_broccoli';
        this.spawnCollectible(special, lane, 2.3, spawnZ);
      } else if ((kind === 'car_static' || kind === 'rock_stump') && Math.random() < 0.35) {
        // Daring carrot right in front of a parked car or rock!
        this.spawnCollectible('carrot', lane, 0.68, spawnZ + 4.4);
      }
    }

    // If only 1 blocker spawned, optionally place a bonus risky carrot/special in the remaining open lane
    if (numBlockers === 1 && Math.random() < 0.45) {
      const freeLane = otherLanes.find((l) => !chosenOtherLanes.includes(l));
      if (freeLane !== undefined) {
        const roll = Math.random();
        if (roll < 0.25) {
          // Floating high jump reward in open lane!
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

    // Randomly spawn a Speed Boost Pad in an open lane to raise the excitement & challenge!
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

    // Extra spacing buffer if a moving car spawned so it can never merge with the next wave and trap the player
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

    // Urban biomes: Escola & Casa include cars (parked & moving), Life's 3 sibling cats, holes, barriers & rocks!
    // Orange sibling cat spawns less frequently because colliding with him is a secret +30 pts heart Easter Egg!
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
    const entity = buildCollectible(kind, lane, y, this.materials);
    // Root sits on the track at y = 0 so its ground shadow & jump beam align with the road
    const baseX = lane * LANE_WIDTH;
    entity.group.position.set(baseX, 0, z);
    this.applyCurveToObject(entity.group, baseX, z);
    this.scene.add(entity.group);
    this.collectibles.push(entity);
  }

  // ==========================================================================
  // BIOME SMOOTH VISUAL TRANSITIONS
  // ==========================================================================

  private applyBiomeVisuals(distance: number, dt: number): void {
    const blend = evaluateBiomeAtDistance(distance);
    const weather = evaluateWeatherAtDistance(distance);
    const tod = evaluateTimeOfDay(distance);

    const fromCfg = BIOMES[blend.currentBiome];
    const toCfg = BIOMES[blend.nextBiome];
    const t = blend.blendAlpha;

    // Smoothly damp alternating rain & storm intensities (clear <-> light_rain <-> storm!)
    this.rainIntensity =
      dt > 0 ? THREE.MathUtils.damp(this.rainIntensity, weather.rainTarget, 0.72, dt) : weather.rainTarget;
    this.stormIntensity =
      dt > 0 ? THREE.MathUtils.damp(this.stormIntensity, weather.stormTarget, 0.72, dt) : weather.stormTarget;

    const sw = tod.sunsetWeight;
    const nw = tod.nightWeight;
    const flash = this.lightningFlash;

    // 1. Sky color: Biome -> Sunset -> Night -> Rain/Storm overcast -> Lightning Flash
    _tmpColor.copy(fromCfg.skyColor).lerp(toCfg.skyColor, t);
    if (sw > 0.005) _tmpColor.lerp(_sunsetSkyColor, sw * 0.78);
    if (nw > 0.005) _tmpColor.lerp(_nightSkyColor, nw * 0.92);
    if (this.rainIntensity > 0.005) {
      const overcastMix = this.rainIntensity * (0.36 + this.stormIntensity * 0.28) * (1 - nw * 0.45);
      _tmpColor.lerp(_stormSkyColor, overcastMix);
    }
    if (flash > 0.01) {
      _tmpColor.lerp(_lightningFlashColor, flash * 0.65);
    }
    (this.scene.background as THREE.Color).copy(_tmpColor);

    // 2. Horizon Fog color & distance (tighter during heavy thunderstorm!)
    _tmpColor.copy(fromCfg.fogColor).lerp(toCfg.fogColor, t);
    if (sw > 0.005) _tmpColor.lerp(_sunsetFogColor, sw * 0.78);
    if (nw > 0.005) _tmpColor.lerp(_nightFogColor, nw * 0.92);
    if (this.rainIntensity > 0.005) {
      const overcastMix = this.rainIntensity * (0.38 + this.stormIntensity * 0.28) * (1 - nw * 0.45);
      _tmpColor.lerp(_stormFogColor, overcastMix);
    }
    if (flash > 0.01) {
      _tmpColor.lerp(_lightningFlashColor, flash * 0.48);
    }
    this.fog.color.copy(_tmpColor);

    const fogTightness = this.rainIntensity * 0.5 + this.stormIntensity * 0.5;
    this.fog.near = THREE.MathUtils.lerp(40, 23, fogTightness);
    this.fog.far = THREE.MathUtils.lerp(114, 78, fogTightness);

    // 3. Road wetness (glossy reflections when raining) + ground biome colors
    this.roadMaterial.roughness = THREE.MathUtils.lerp(0.88, 0.28, this.rainIntensity);
    this.roadMaterial.metalness = THREE.MathUtils.lerp(0.02, 0.2, this.rainIntensity);
    this.roadMaterial.color.copy(fromCfg.roadColor).lerp(toCfg.roadColor, t);
    this.curbMaterial.color.copy(fromCfg.curbColor).lerp(toCfg.curbColor, t);
    this.sideGroundMaterial.color.copy(fromCfg.sideGroundColor).lerp(toCfg.sideGroundColor, t);

    // 4. Lighting: Warm Sunset / Moonlit Night / Storm Overcast / Lightning Flash
    this.hemiLight.color.copy(fromCfg.hemiSkyColor).lerp(toCfg.hemiSkyColor, t);
    if (sw > 0.005) this.hemiLight.color.lerp(_sunsetHemiSky, sw * 0.75);
    if (nw > 0.005) this.hemiLight.color.lerp(_nightHemiSky, nw * 0.85);

    this.hemiLight.groundColor.copy(fromCfg.hemiGroundColor).lerp(toCfg.hemiGroundColor, t);
    if (sw > 0.005) this.hemiLight.groundColor.lerp(_sunsetHemiGround, sw * 0.65);
    if (nw > 0.005) this.hemiLight.groundColor.lerp(_nightHemiGround, nw * 0.8);

    this.sunLight.color.copy(fromCfg.sunColor).lerp(toCfg.sunColor, t);
    if (sw > 0.005) this.sunLight.color.lerp(_sunsetSunColor, sw * 0.85);
    if (nw > 0.005) this.sunLight.color.lerp(_nightSunColor, nw * 0.85);
    if (flash > 0.01) this.sunLight.color.lerp(_lightningFlashColor, flash * 0.85);

    // Keep night well-readable while clearly moody & atmospheric!
    const baseSunIntensity = 1.65 - sw * 0.22 - nw * 0.78 - this.rainIntensity * 0.35 - this.stormIntensity * 0.22;
    this.sunLight.intensity = Math.max(0.55, baseSunIntensity) + flash * 2.2;
    this.hemiLight.intensity = Math.max(0.52, 0.95 - nw * 0.32 - this.stormIntensity * 0.14) + flash * 0.6;

    // 5. Cozy glowing streetlamps & house/school windows shine brightly during Sunset, Night, and Storms!
    const warmGlowFactor = Math.min(1, nw * 1.15 + sw * 0.55 + this.stormIntensity * 0.45);
    this.materials.lampGlow.emissiveIntensity = THREE.MathUtils.lerp(0.5, 2.5, warmGlowFactor);
    this.materials.windowWarm.emissiveIntensity = THREE.MathUtils.lerp(0.28, 1.95, warmGlowFactor);

    // 6. Sun / Moon orb & twinkling starfield
    if (this.celestialOrb) {
      const orbMat = this.celestialOrb.material as THREE.MeshBasicMaterial;
      if (nw >= 0.45) {
        // Moon rises high during night
        orbMat.color.copy(_celestialMoonColor);
        const moonVis = THREE.MathUtils.clamp((nw - 0.45) / 0.35, 0, 1) * (1 - this.stormIntensity * 0.75);
        orbMat.opacity = moonVis * 0.95;
        this.celestialOrb.position.set(16, 20 + moonVis * 7, -124);
        this.celestialOrb.scale.setScalar(1.0);
        this.celestialOrb.visible = moonVis > 0.04;
      } else {
        // Sun sinks warm & big during Sunset, sits subtle & high during Day
        orbMat.color.copy(_celestialDayColor).lerp(_celestialSunsetColor, sw);
        const sunVis = (1 - nw * 2) * (1 - this.rainIntensity * 0.85);
        orbMat.opacity = THREE.MathUtils.clamp(sunVis * (0.45 + sw * 0.55), 0, 1);
        this.celestialOrb.position.set(-14 + sw * 8, 30 - sw * 17, -124);
        this.celestialOrb.scale.setScalar(1.0 + sw * 0.55);
        this.celestialOrb.visible = orbMat.opacity > 0.04;
      }
    }

    if (this.starField) {
      const starOpacity = nw * (1 - this.stormIntensity * 0.82) * 0.9;
      (this.starField.material as THREE.PointsMaterial).opacity = starOpacity;
      this.starField.visible = starOpacity > 0.03;
    }

    // Gentle procedural rain sound synced with gameplay
    this.sound.setRainLevel(this.phase === 'playing' && !this.paused ? this.rainIntensity : 0);

    // Probabilistically blend newly spawned scenery/obstacles across the transition window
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

  private initCelestialSky(): void {
    // Sun / Moon luminous disc (fog: false so it gleams cleanly behind horizon mist)
    const orbGeo = new THREE.SphereGeometry(4.4, 16, 12);
    const orbMat = new THREE.MeshBasicMaterial({
      color: 0xfff7d6,
      transparent: true,
      opacity: 0.45,
      fog: false,
      depthWrite: false,
    });
    const orb = new THREE.Mesh(orbGeo, orbMat);
    orb.position.set(-14, 30, -124);
    orb.frustumCulled = false;
    this.scene.add(orb);
    this.celestialOrb = orb;

    // Night starfield dome (140 subtle stars, single Points draw call)
    const starCount = 140;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const angle = (Math.random() - 0.5) * Math.PI * 1.15;
      const elev = 0.16 + Math.random() * 0.65;
      const radius = 128;
      starPositions[i * 3] = Math.sin(angle) * Math.cos(elev) * radius;
      starPositions[i * 3 + 1] = Math.sin(elev) * radius + 4;
      starPositions[i * 3 + 2] = -Math.cos(angle) * Math.cos(elev) * radius;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xf1f5ff,
      size: 0.85,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    stars.visible = false;
    this.scene.add(stars);
    this.starField = stars;
  }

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
    // Pre-allocated 12-segment jagged 3D lightning bolt (single LineSegments draw call)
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
        // Subtle natural lightning double-flicker as it decays
        const flicker = this.lightningFlash > 0.35 && this.lightningFlash < 0.52 ? 0.35 : 1.0;
        const op = this.lightningFlash * flicker;
        (this.lightningLines.material as THREE.LineBasicMaterial).opacity = Math.min(1, op * 1.4);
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

    // Light rain uses fewer, gentler drops; Thunderstorm unleashes all 320 wind-slanted streaks!
    const activeCount = Math.max(
      40,
      Math.min(this.rainDropCount, Math.floor(this.rainDropCount * (0.28 + this.rainIntensity * 0.72))),
    );
    this.rainLines.geometry.setDrawRange(0, activeCount * 2);

    const mat = this.rainLines.material as THREE.LineBasicMaterial;
    mat.opacity = THREE.MathUtils.lerp(0.28, 0.68, this.rainIntensity);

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

      const len = (0.55 + this.stormIntensity * 0.48) + (speeds[i] - 19) * 0.03;
      pos[idx] = x;
      pos[idx + 1] = y;
      pos[idx + 2] = z;
      pos[idx + 3] = x - slantX;
      pos[idx + 4] = y - len;
      pos[idx + 5] = z + 0.08;
    }

    (this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  // ==========================================================================
  // PARTICLES (ZERO-GC POOL)
  // ==========================================================================

  private initParticlePool(): void {
    const geo = new THREE.SphereGeometry(0.11, 6, 6);
    for (let i = 0; i < 46; i++) {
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
      p.maxLife = 0.28 + Math.random() * 0.22;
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
      p.maxLife = 0.38 + Math.random() * 0.26;
      p.gravity = 1.2;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.55 + Math.random() * 0.55);

      const angle = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 2.8;
      p.vel.set(Math.cos(angle) * spd, 1.4 + Math.random() * 2.4, Math.sin(angle) * spd);

      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.92;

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
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.78;
    }
  }

  private initPelletPool(): void {
    // Tiny dark glossy bunny pellets ("cocozinhos") — shared geometry & material for zero GC
    const geo = new THREE.SphereGeometry(0.056, 7, 6);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a1410,
      roughness: 0.58,
      metalness: 0.04,
    });
    this.pelletGeo = geo;
    this.pelletMat = mat;

    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.pellets.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        active: false,
      });
    }
  }

  private spawnBunnyPellets(): void {
    const count = 1 + Math.floor(Math.random() * 3); // 1 to 3 little round pellets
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

      // Tiny realistic bounce on the asphalt/trail, then settle & scroll away behind Life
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
      // Gentle living menu preview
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

      this.updateRain(dt, 2.5);
      this.updateCamera(dt);
      return;
    }

    // === PLAYING STATE ===
    this.runTime += dt;

    // 1. Progressive multi-stage speed acceleration (keeps ramping well past 10,000+ pts!) + Speed Boost surge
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

    // Update progressive dynamic track curves
    this.updateCurveDirector(dt);

    // Smooth distance score trickle (1 pt per ~1.4m) + exact veggie points (+5/+10/+25)
    this.distanceScoreAccum += stepDist * 0.7;
    if (this.distanceScoreAccum >= 1) {
      const whole = Math.floor(this.distanceScoreAccum);
      this.score += whole;
      this.distanceScoreAccum -= whole;
    }

    // Scroll road & side ground textures seamlessly
    this.textures.roadTexture.offset.y += stepDist * 0.08;
    this.textures.sideGroundTexture.offset.y += stepDist * 0.114;

    // Smooth biome, time-of-day (day/sunset/night), alternating rain & lightning progression
    this.updateLightning(dt);
    this.applyBiomeVisuals(this.distance, dt);
    this.updateRain(dt, effectiveSpeed);

    // 2. Player horizontal lane damping + tilt calculation (extra snappy on ground at high speed)
    this.prevPlayerX = this.playerX;
    const targetX = this.targetLane * LANE_WIDTH;
    this.playerX = THREE.MathUtils.damp(this.playerX, targetX, 18, dt);
    const lateralVel = dt > 0.0001 ? (this.playerX - this.prevPlayerX) / dt : 0;
    const laneBank = THREE.MathUtils.clamp(lateralVel * 0.09, -1.1, 1.1);

    // 3. Player vertical jump physics & slide timer
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
    }
    if (this.easterEggCooldown > 0) {
      this.easterEggCooldown -= dt;
    }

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
        this.spawnDustBurst(this.playerX, 0.1, 0.1, 6, 0xe0d4c2);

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
      if (this.slideTimer <= 0) {
        this.isSliding = false;
      }
    }

    // Running stride cycle & subtle footstep dust (extra golden-cyan turbo sparks when boosted!)
    this.runCycle += dt * (8.5 + effectiveSpeed * 0.42);
    if (this.isGrounded && !this.isSliding) {
      this.dustTimer -= dt;
      if (this.dustTimer <= 0) {
        if (this.boostTimer > 0) {
          this.dustTimer = 0.09;
          this.spawnDustBurst(this.playerX, 0.12, 0.42, 2, 0x38bdf8);
        } else {
          this.dustTimer = 0.22;
          this.spawnDustBurst(this.playerX, 0.08, 0.38, 2, 0xd9cbb6);
        }
      }
    }

    // Occasional realistic tiny bunny pellets ("cocozinhos") hopping out behind Life's tail!
    if (!this.fallingIntoHole) {
      this.pelletTimer -= dt;
      if (this.pelletTimer <= 0) {
        this.spawnBunnyPellets();
        this.pelletTimer = 3.5 + Math.random() * 4.0;
      }
    }
    this.updatePellets(dt, effectiveSpeed);

    this.player.root.position.set(this.playerX, this.playerY, 0);

    // Update contact shadow (shrinks & softens as bunny jumps higher)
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

    // 4. Spawn & advance roadside + wide desktop backdrop scenery props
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
        disposeGroupGeometries(s.group);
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
        this.scene.remove(b.group);
        disposeGroupGeometries(b.group);
        this.backdropScenery.splice(i, 1);
      }
    }

    // 4b. Advance & trigger Speed Boost Pads
    for (let i = this.boostPads.length - 1; i >= 0; i--) {
      const pad = this.boostPads[i];
      pad.group.position.z += stepDist;
      const bz = pad.group.position.z;
      this.applyCurveToObject(pad.group, pad.baseX, bz);

      // Animate glowing >>> chevrons pulsing forward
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
        this.spawnSparkleBurst(this.playerX, 0.45, 0, 12, 0x38bdf8);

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

    // 5. Spawn & advance obstacles + collision check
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

      // Animate cat tails subtly (+ happy little hop if Life just hugged the orange cat!)
      if (obs.animatedPart) {
        obs.animatedPart.rotation.z = Math.sin(this.idleTime * 11 + i) * 0.38;
      }
      if (obs.isFriendlyOrangeCat && obs.triggered) {
        obs.group.position.y = Math.abs(Math.sin(this.idleTime * 14)) * 0.36;
      }

      // Collision check when near player Z = 0 (at z = 0 curve offset is 0, so logical baseX matches visuals!)
      if (Math.abs(oz) < obs.halfDepth + playerHalfDepth) {
        if (Math.abs(this.playerX - obsBaseX) < obs.halfWidth + playerHalfWidth) {
          if (obs.isHole) {
            overHole = true;
            if (playerBottom <= 0.16) {
              this.triggerGameOver(true);
              return;
            }
          } else {
            // Solid 3D obstacle check (jump clears low_log; slide clears high_branch!)
            const yOverlap = playerBottom < obs.maxY - 0.05 && playerTop > obs.minY + 0.05;
            if (yOverlap) {
              if (obs.isFriendlyOrangeCat) {
                // Secret Easter Egg: Life adores her orange sibling cat -> +30 pts + heart instead of Game Over!
                if (!obs.triggered) {
                  obs.triggered = true;
                  this.score += 30;
                  this.sound.playFriendlyCat();
                  this.spawnSparkleBurst(obsBaseX, 0.95, 0, 14, 0xff9ec4);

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
        disposeGroupGeometries(obs.group);
        this.obstacles.splice(i, 1);
      }
    }

    this.player.contactShadow.visible = !overHole;

    // 6. Advance, animate & collect veggies (+5 / +10 / +25)
    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const col = this.collectibles[i];
      col.group.position.z += stepDist;

      const cz = col.group.position.z;
      const colBaseX = col.lane * LANE_WIDTH;
      this.applyCurveToObject(col.group, colBaseX, cz);

      // Gentle spin + bobbing glow (stronger bob + rising jump rings + fluttering wings for airborne items!)
      col.spinGroup.rotation.y += dt * (col.isAirborne ? 3.2 : 2.6);
      const bobAmp = col.isAirborne ? 0.16 : 0.09;
      col.visualGroup.position.y =
        col.baseY + Math.sin(this.idleTime * 4.4 + col.phaseOffset) * bobAmp;

      if (col.isAirborne) {
        const beamSpan = Math.max(0.8, col.baseY - 0.32);
        for (let r = 0; r < col.risingRings.length; r++) {
          const ring = col.risingRings[r];
          const progress = ((this.idleTime * 1.15 + col.phaseOffset + r * 0.5) % 1 + 1) % 1;
          ring.position.y = 0.08 + progress * beamSpan;
          const ringScale = 1.18 - progress * 0.55;
          ring.scale.setScalar(ringScale);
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
        this.spawnSparkleBurst(colBaseX, cy, 0, col.points >= 25 ? 10 : 6, burstColor);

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
        disposeGroupGeometries(col.group);
        this.collectibles.splice(i, 1);
        this.pushHud(true);
        continue;
      }

      if (cz > 14) {
        this.scene.remove(col.group);
        disposeGroupGeometries(col.group);
        this.collectibles.splice(i, 1);
      }
    }

    // 7. Smooth dynamic chase camera
    this.updateCamera(dt);

    // 8. Throttled HUD updates (~8 Hz) for smooth zero-jank score counter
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

    // Subtle speed-based + turbo boost FOV widening (mobile portrait stays comfortably wide)
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    const baseFov = aspect < 0.7 ? 66 : aspect < 1.0 ? 60 : 54;
    const speedRatio = THREE.MathUtils.clamp((this.speed - START_SPEED) / (MAX_SPEED - START_SPEED), 0, 1);
    const boostFov = (this.boostSpeedBonus / BOOST_SPEED_ADD) * 7.5;
    const targetFov = baseFov + speedRatio * 10.5 + boostFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5, dt);
      this.camera.updateProjectionMatrix();
    }

    // Short punchy screen shake on Game Over
    let shakeX = 0;
    let shakeY = 0;
    if (this.camShakeTimer > 0) {
      this.camShakeTimer = Math.max(0, this.camShakeTimer - dt);
      const decay = this.camShakeTimer / 0.38;
      shakeX = (Math.random() - 0.5) * 2 * this.camShakeIntensity * decay;
      shakeY = (Math.random() - 0.5) * 2 * this.camShakeIntensity * decay;
    }

    // Gently look ahead into sweeping track curves & lean camera slightly into the bend!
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

  private handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isCompactGpu ? 1.5 : 2),
    );
    this.camera.aspect = width / height;
    const baseFov = this.camera.aspect < 0.7 ? 66 : this.camera.aspect < 1.0 ? 60 : 54;
    this.camera.fov = baseFov;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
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
    // Clamp delta to prevent physics tunneling when returning from background tab
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.updateSimulation(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }
}
