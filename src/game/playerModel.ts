import * as THREE from 'three';
import type { EasterEggKind } from './types';

export interface PlayerRig {
  /** Root container placed in the world (moves in X, Y, Z) */
  root: THREE.Group;
  /** Animated body pivot inside root (handles hop bob, pitch, squash/stretch, binky spin) */
  bodyGroup: THREE.Group;
  /** Head group for gentle bobbing and expressive look */
  headGroup: THREE.Group;
  /** Left & right long ears pivoted at the top of the head */
  leftEarPivot: THREE.Group;
  rightEarPivot: THREE.Group;
  /** Four white paws / legs pivoted for running, jumping, and hind-paw vibration */
  frontLeftLeg: THREE.Group;
  frontRightLeg: THREE.Group;
  hindLeftLeg: THREE.Group;
  hindRightLeg: THREE.Group;
  /** Fluffy white cottontail */
  tailGroup: THREE.Group;
  /** Soft golden-pink glow aura activated during the mid-air Easter Egg */
  glowAura: THREE.Mesh;
  /** Ground contact shadow mesh (kept at ground level by engine) */
  contactShadow: THREE.Mesh;
  /** Optional AnimationMixer hook when replacing procedural mesh with a .glb model */
  mixer?: THREE.AnimationMixer;
}

export interface PlayerAnimationState {
  isPlaying: boolean;
  isGameOver: boolean;
  isGrounded: boolean;
  isSliding: boolean;
  runCycle: number;
  velocityY: number;
  laneBank: number;
  easterEggKind: EasterEggKind | null;
  easterEggTime: number;
  easterEggDuration: number;
  idleTime: number;
  dt: number;
}

/**
 * Creates the procedural pet bunny character (brown fur, white paws, fluffy white tail, long ears).
 *
 * ============================================================================
 * SUBSTITUIÇÃO FUTURA POR MODELO REALISTA (.GLB) VIA GLTFLoader:
 * ============================================================================
 * Para trocar este protótipo procedural por um arquivo `.glb` realista no futuro:
 *
 * 1. Importe o loader:
 *    import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
 *
 * 2. Carregue o arquivo .glb dentro de uma função assíncrona ou substitua `bodyGroup`:
 *    const loader = new GLTFLoader();
 *    loader.load('/models/coelha.glb', (gltf) => {
 *      const model = gltf.scene;
 *      model.scale.setScalar(0.85);
 *      model.rotation.y = Math.PI; // alinhar frente com -Z
 *      model.traverse((obj) => {
 *        if ((obj as THREE.Mesh).isMesh) {
 *          obj.castShadow = true;
 *          obj.receiveShadow = true;
 *        }
 *      });
 *      rig.bodyGroup.clear();
 *      rig.bodyGroup.add(model);
 *      if (gltf.animations.length > 0) {
 *        rig.mixer = new THREE.AnimationMixer(model);
 *        rig.mixer.clipAction(gltf.animations[0]).play();
 *      }
 *    });
 *
 * Mantendo `rig.root`, `rig.bodyGroup`, `rig.glowAura` e `rig.contactShadow`,
 * toda a física de pista, pulo, deslize, colisão e Easter Egg continuará funcionando!
 * ============================================================================
 */
export function createPlayerModel(contactShadowTexture: THREE.Texture): PlayerRig {
  const root = new THREE.Group();
  root.name = 'PlayerBunnyRoot';

  // Materials with realistic PBR roughness contrast (matte velvet fur vs glossy eyes & satin nose)
  const furBrownMat = new THREE.MeshStandardMaterial({
    color: 0x8d5b3a,
    roughness: 0.86,
    metalness: 0.02,
  });
  const furDarkBrownMat = new THREE.MeshStandardMaterial({
    color: 0x6b4128,
    roughness: 0.88,
    metalness: 0.02,
  });
  const furWarmBellyMat = new THREE.MeshStandardMaterial({
    color: 0xb68766,
    roughness: 0.88,
    metalness: 0.0,
  });
  const whiteFurMat = new THREE.MeshStandardMaterial({
    color: 0xfbf8f3,
    roughness: 0.8,
    metalness: 0.02,
  });
  const innerEarMat = new THREE.MeshStandardMaterial({
    color: 0xdca0a0,
    roughness: 0.72,
    metalness: 0.0,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: 0xe68a98,
    roughness: 0.42,
    metalness: 0.05,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x16110e,
    roughness: 0.08,
    metalness: 0.15,
  });
  const eyeHighlightMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
  });

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'BunnyBodyGroup';
  root.add(bodyGroup);

  // 1. Primary silhouette: sculpted plump bunny torso (facing -Z)
  const torsoGeo = new THREE.SphereGeometry(0.42, 20, 16);
  const torso = new THREE.Mesh(torsoGeo, furBrownMat);
  torso.scale.set(0.86, 0.82, 1.24);
  torso.position.set(0, 0.48, 0.02);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Soft saddle patch along upper back for richer fur silhouette
  const saddleGeo = new THREE.SphereGeometry(0.35, 16, 12);
  const saddle = new THREE.Mesh(saddleGeo, furDarkBrownMat);
  saddle.scale.set(0.82, 0.58, 1.12);
  saddle.position.set(0, 0.61, 0.05);
  saddle.castShadow = true;
  bodyGroup.add(saddle);

  // Warm soft chest/belly fur
  const chestGeo = new THREE.SphereGeometry(0.32, 16, 12);
  const chest = new THREE.Mesh(chestGeo, furWarmBellyMat);
  chest.scale.set(0.82, 0.78, 0.85);
  chest.position.set(0, 0.44, -0.26);
  bodyGroup.add(chest);

  // 2. Head assembly
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.76, -0.34);
  bodyGroup.add(headGroup);

  const craniumGeo = new THREE.SphereGeometry(0.31, 20, 16);
  const cranium = new THREE.Mesh(craniumGeo, furBrownMat);
  cranium.scale.set(0.95, 0.9, 1.08);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headGroup.add(cranium);

  // Plump cheeks / muzzle
  const cheekGeo = new THREE.SphereGeometry(0.15, 14, 12);
  const leftCheek = new THREE.Mesh(cheekGeo, furWarmBellyMat);
  leftCheek.position.set(-0.14, -0.06, -0.2);
  leftCheek.scale.set(1.05, 0.85, 0.9);
  headGroup.add(leftCheek);

  const rightCheek = leftCheek.clone();
  rightCheek.position.x = 0.14;
  headGroup.add(rightCheek);

  // Cute pink nose + Life's signature little white nose spot!
  const noseGeo = new THREE.SphereGeometry(0.055, 12, 10);
  const nose = new THREE.Mesh(noseGeo, noseMat);
  nose.scale.set(1.15, 0.85, 0.8);
  nose.position.set(0, -0.02, -0.32);
  headGroup.add(nose);

  const noseBlazeGeo = new THREE.SphereGeometry(0.042, 10, 8);
  const noseBlaze = new THREE.Mesh(noseBlazeGeo, whiteFurMat);
  noseBlaze.scale.set(0.85, 1.15, 0.5);
  noseBlaze.position.set(0, 0.025, -0.308);
  headGroup.add(noseBlaze);

  // Glossy dark eyes with bright catchlights
  const eyeGeo = new THREE.SphereGeometry(0.055, 12, 10);
  const catchlightGeo = new THREE.SphereGeometry(0.018, 8, 8);
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.17, 0.06, -0.22);
    headGroup.add(eye);

    const highlight = new THREE.Mesh(catchlightGeo, eyeHighlightMat);
    highlight.position.set(side * 0.185, 0.085, -0.265);
    headGroup.add(highlight);
  });

  // 3. Long expressive ears (outer brown + dark tip + pink inner lining)
  const buildEar = (side: number): THREE.Group => {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.12, 0.22, 0.02);

    const outerEarGeo = new THREE.CapsuleGeometry(0.075, 0.42, 8, 12);
    const outerEar = new THREE.Mesh(outerEarGeo, furBrownMat);
    outerEar.scale.set(0.95, 1.0, 0.52);
    outerEar.position.set(0, 0.25, 0);
    outerEar.castShadow = true;
    earPivot.add(outerEar);

    const tipGeo = new THREE.SphereGeometry(0.065, 10, 8);
    const tip = new THREE.Mesh(tipGeo, furDarkBrownMat);
    tip.scale.set(0.92, 1.1, 0.5);
    tip.position.set(0, 0.47, 0);
    earPivot.add(tip);

    const innerEarGeo = new THREE.CapsuleGeometry(0.045, 0.31, 6, 10);
    const innerEar = new THREE.Mesh(innerEarGeo, innerEarMat);
    innerEar.scale.set(0.9, 1.0, 0.35);
    innerEar.position.set(0, 0.24, -0.032);
    earPivot.add(innerEar);

    earPivot.rotation.z = -side * 0.18;
    earPivot.rotation.x = -0.26;
    return earPivot;
  };

  const leftEarPivot = buildEar(-1);
  const rightEarPivot = buildEar(1);
  headGroup.add(leftEarPivot);
  headGroup.add(rightEarPivot);

  // 4. Front legs with WHITE PAWS
  const buildFrontLeg = (side: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.2, 0.3, -0.26);

    const upperArmGeo = new THREE.CapsuleGeometry(0.075, 0.14, 6, 10);
    const upperArm = new THREE.Mesh(upperArmGeo, furBrownMat);
    upperArm.position.set(0, -0.1, 0);
    upperArm.castShadow = true;
    legPivot.add(upperArm);

    // Distinct white front paw!
    const pawGeo = new THREE.SphereGeometry(0.085, 12, 10);
    const paw = new THREE.Mesh(pawGeo, whiteFurMat);
    paw.scale.set(1.0, 0.65, 1.35);
    paw.position.set(0, -0.24, -0.04);
    paw.castShadow = true;
    legPivot.add(paw);

    return legPivot;
  };

  const frontLeftLeg = buildFrontLeg(-1);
  const frontRightLeg = buildFrontLeg(1);
  bodyGroup.add(frontLeftLeg);
  bodyGroup.add(frontRightLeg);

  // 5. Powerful hind legs / haunches with WHITE FEET (used for hop & hind-paw shake Easter Egg!)
  const buildHindLeg = (side: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.26, 0.34, 0.24);

    // Brown muscular haunch
    const haunchGeo = new THREE.SphereGeometry(0.2, 14, 12);
    const haunch = new THREE.Mesh(haunchGeo, furDarkBrownMat);
    haunch.scale.set(0.76, 1.05, 1.16);
    haunch.position.set(0, -0.04, 0.02);
    haunch.castShadow = true;
    legPivot.add(haunch);

    // Prominent white hind foot / paw!
    const footGeo = new THREE.CapsuleGeometry(0.085, 0.2, 8, 12);
    const foot = new THREE.Mesh(footGeo, whiteFurMat);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.05, 1.0, 0.65);
    foot.position.set(0, -0.27, -0.08);
    foot.castShadow = true;
    legPivot.add(foot);

    // Cute white toe pad accent
    const toesGeo = new THREE.SphereGeometry(0.082, 10, 8);
    const toes = new THREE.Mesh(toesGeo, whiteFurMat);
    toes.scale.set(1.1, 0.62, 1.0);
    toes.position.set(0, -0.28, -0.2);
    legPivot.add(toes);

    return legPivot;
  };

  const hindLeftLeg = buildHindLeg(-1);
  const hindRightLeg = buildHindLeg(1);
  bodyGroup.add(hindLeftLeg);
  bodyGroup.add(hindRightLeg);

  // 6. Fluffy WHITE cottontail (rabicó branco) made of clustered puffs
  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.44, 0.54);
  bodyGroup.add(tailGroup);

  const mainTailGeo = new THREE.SphereGeometry(0.15, 14, 12);
  const mainTail = new THREE.Mesh(mainTailGeo, whiteFurMat);
  mainTail.castShadow = true;
  tailGroup.add(mainTail);

  const puffGeo = new THREE.SphereGeometry(0.095, 10, 8);
  const puffOffsets = [
    [0.07, 0.06, 0.03],
    [-0.07, 0.05, 0.03],
    [0, -0.05, 0.07],
    [0, 0.07, -0.02],
  ];
  for (const [px, py, pz] of puffOffsets) {
    const puff = new THREE.Mesh(puffGeo, whiteFurMat);
    puff.position.set(px, py, pz);
    tailGroup.add(puff);
  }

  // 7. Soft warm golden-pink glow aura (visible during Easter Egg!)
  const auraGeo = new THREE.SphereGeometry(0.86, 20, 16);
  const auraMat = new THREE.MeshBasicMaterial({
    color: 0xffd6e7,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
  });
  const glowAura = new THREE.Mesh(auraGeo, auraMat);
  glowAura.position.set(0, 0.56, 0);
  bodyGroup.add(glowAura);

  // 8. Soft radial contact shadow (managed independently at y = 0.025 in engine)
  const shadowGeo = new THREE.PlaneGeometry(1.35, 1.75);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTexture,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0.05);

  return {
    root,
    bodyGroup,
    headGroup,
    leftEarPivot,
    rightEarPivot,
    frontLeftLeg,
    frontRightLeg,
    hindLeftLeg,
    hindRightLeg,
    tailGroup,
    glowAura,
    contactShadow,
  };
}

/**
 * Updates procedural animations for running hops, lane-change banking, sliding,
 * jump arc, menu idle breathing, and the two 50/50 mid-air Easter Eggs!
 */
export function animatePlayer(rig: PlayerRig, state: PlayerAnimationState): void {
  const {
    isPlaying,
    isGameOver,
    isGrounded,
    isSliding,
    runCycle,
    velocityY,
    laneBank,
    easterEggKind,
    easterEggTime,
    easterEggDuration,
    idleTime,
    dt,
  } = state;

  if (rig.mixer) {
    rig.mixer.update(dt);
  }

  const auraMat = rig.glowAura.material as THREE.MeshBasicMaterial;

  // Game Over startled tumble/sit pose
  if (isGameOver) {
    rig.bodyGroup.rotation.x = THREE.MathUtils.damp(rig.bodyGroup.rotation.x, -0.35, 8, dt);
    rig.bodyGroup.rotation.y = THREE.MathUtils.damp(rig.bodyGroup.rotation.y, 0.4, 8, dt);
    rig.bodyGroup.rotation.z = THREE.MathUtils.damp(rig.bodyGroup.rotation.z, 0.28, 8, dt);
    rig.bodyGroup.scale.set(
      THREE.MathUtils.damp(rig.bodyGroup.scale.x, 1.06, 10, dt),
      THREE.MathUtils.damp(rig.bodyGroup.scale.y, 0.88, 10, dt),
      THREE.MathUtils.damp(rig.bodyGroup.scale.z, 1.02, 10, dt),
    );
    rig.leftEarPivot.rotation.x = THREE.MathUtils.damp(rig.leftEarPivot.rotation.x, -1.1, 8, dt);
    rig.rightEarPivot.rotation.x = THREE.MathUtils.damp(rig.rightEarPivot.rotation.x, -0.95, 8, dt);
    auraMat.opacity = THREE.MathUtils.damp(auraMat.opacity, 0, 10, dt);
    return;
  }

  // Menu idle: gentle breathing, cute ear twitches, tail wiggle
  if (!isPlaying) {
    const breath = Math.sin(idleTime * 2.8) * 0.025;
    rig.bodyGroup.position.set(0, breath, 0);
    rig.bodyGroup.rotation.set(0, Math.sin(idleTime * 0.9) * 0.14, 0);
    rig.bodyGroup.scale.set(1, 1 + breath * 0.8, 1);

    rig.headGroup.rotation.x = Math.sin(idleTime * 2.1) * 0.06;
    rig.headGroup.rotation.y = Math.sin(idleTime * 1.4) * 0.12;
    rig.leftEarPivot.rotation.x = -0.22 + Math.sin(idleTime * 3.5) * 0.07;
    rig.rightEarPivot.rotation.x = -0.24 + Math.cos(idleTime * 3.1) * 0.08;
    rig.leftEarPivot.rotation.z = 0.2 + Math.sin(idleTime * 2.2) * 0.04;
    rig.rightEarPivot.rotation.z = -0.2 - Math.cos(idleTime * 2.4) * 0.04;

    rig.frontLeftLeg.rotation.x = 0;
    rig.frontRightLeg.rotation.x = 0;
    rig.hindLeftLeg.rotation.x = 0;
    rig.hindRightLeg.rotation.x = 0;
    rig.hindLeftLeg.rotation.z = 0;
    rig.hindRightLeg.rotation.z = 0;
    rig.tailGroup.rotation.y = Math.sin(idleTime * 6) * 0.15;
    auraMat.opacity = 0;
    return;
  }

  // Base running / jumping / sliding transforms
  let targetScaleX = 1;
  let targetScaleY = 1;
  let targetScaleZ = 1;
  let targetBodyY = 0;
  let targetBodyPitch = 0;
  let targetBodyYaw = -laneBank * 0.22;
  let targetBodyRoll = -laneBank * 0.28;

  let targetFrontLeftX = 0;
  let targetFrontRightX = 0;
  let targetHindLeftX = 0;
  let targetHindRightX = 0;
  let targetHindLeftZ = 0;
  let targetHindRightZ = 0;

  let earBackX = -0.32;

  if (isSliding && isGrounded) {
    // Low streamlined bunny duck/slide under branches & barriers
    targetScaleX = 1.18;
    targetScaleY = 0.52;
    targetScaleZ = 1.24;
    targetBodyY = -0.03;
    targetBodyPitch = -0.06;
    earBackX = -1.25; // ears tucked flat back!
    targetFrontLeftX = -0.75;
    targetFrontRightX = -0.75;
    targetHindLeftX = 0.85;
    targetHindRightX = 0.85;
  } else if (isGrounded) {
    // Joyful bounding bunny stride
    const hopWave = Math.sin(runCycle);
    const hopArc = Math.max(0, hopWave);
    targetBodyY = hopArc * 0.22;
    targetBodyPitch = Math.cos(runCycle) * 0.16;

    // Subtle squash & stretch on each bound
    targetScaleY = 1 + hopArc * 0.07 - (1 - hopArc) * 0.04;
    targetScaleZ = 1 + Math.abs(Math.cos(runCycle)) * 0.06;
    targetScaleX = 1 / Math.sqrt(targetScaleY * targetScaleZ);

    // Coordinated front/hind leg galloping
    targetFrontLeftX = Math.sin(runCycle + 0.5) * 0.65;
    targetFrontRightX = Math.sin(runCycle + 0.8) * 0.65;
    targetHindLeftX = -Math.sin(runCycle - 0.2) * 0.88;
    targetHindRightX = -Math.sin(runCycle + 0.05) * 0.88;

    // Ears bounce happily with stride
    earBackX = -0.34 - hopArc * 0.26;
  } else {
    // Smooth mid-air jump pose (stretch up on ascent, prepare paws on descent)
    const pitchFromVel = THREE.MathUtils.clamp(velocityY * 0.035, -0.34, 0.36);
    targetBodyPitch = pitchFromVel;
    targetScaleY = 1 + Math.abs(pitchFromVel) * 0.18;
    targetScaleZ = 1 + Math.abs(pitchFromVel) * 0.1;
    targetScaleX = 1 / Math.sqrt(targetScaleY);

    targetFrontLeftX = -0.55;
    targetFrontRightX = -0.45;
    targetHindLeftX = 0.72;
    targetHindRightX = 0.72;
    earBackX = -0.55 - Math.max(0, velocityY * 0.03);
  }

  // ============================================================================
  // EASTER EGG IN MID-AIR (50/50 Binky OR Hind-Paw Shake) — purely additive!
  // Never locks physics, lane switching, or fast fall!
  // ============================================================================
  let auraTargetOpacity = 0;
  if (easterEggKind && easterEggTime < easterEggDuration && !isGrounded) {
    const p = THREE.MathUtils.clamp(easterEggTime / easterEggDuration, 0, 1);
    const envelope = Math.sin(p * Math.PI); // smooth 0 -> 1 -> 0

    // Glowing halo pulse around the bunny
    auraTargetOpacity = envelope * 0.52;
    const auraScale = 0.92 + envelope * 0.22 + Math.sin(easterEggTime * 22) * 0.04;
    rig.glowAura.scale.setScalar(auraScale);

    if (easterEggKind === 'binky') {
      // BINKY: joyous mid-air twist/360 spin + happy side kick & ear wiggle!
      const spinAngle = THREE.MathUtils.smoothstep(p, 0, 1) * Math.PI * 2;
      targetBodyYaw += spinAngle;
      targetBodyRoll += Math.sin(p * Math.PI * 4) * 0.45 * envelope;
      targetBodyPitch += Math.sin(p * Math.PI * 2) * 0.28 * envelope;
      targetScaleY *= 1 + 0.14 * envelope;

      // Joyful splayed kick of all four white paws!
      const kick = Math.sin(easterEggTime * 28) * 0.65 * envelope;
      targetFrontLeftX = -0.75 + kick;
      targetFrontRightX = -0.75 - kick;
      targetHindLeftX = 0.95 - kick;
      targetHindRightX = 0.95 + kick;
      targetHindLeftZ = 0.35 * envelope;
      targetHindRightZ = -0.35 * envelope;
      earBackX = -0.15 + Math.sin(easterEggTime * 24) * 0.35 * envelope;
    } else if (easterEggKind === 'hind_shake') {
      // HIND-PAW SHAKE: rapid adorable flutter/vibration of the white hind feet in mid-air!
      const flutter = Math.sin(easterEggTime * 54) * 0.42 * envelope;
      const flutterSide = Math.cos(easterEggTime * 48) * 0.22 * envelope;
      targetBodyPitch -= 0.16 * envelope; // slight cute nose-down tilt so hind paws show off!
      targetHindLeftX = 1.05 + flutter;
      targetHindRightX = 1.05 - flutter;
      targetHindLeftZ = 0.2 + flutterSide;
      targetHindRightZ = -0.2 - flutterSide;
      targetFrontLeftX = -0.4;
      targetFrontRightX = -0.4;
      earBackX = -0.42 + Math.sin(easterEggTime * 30) * 0.12 * envelope;
    }
  }

  // Smooth exponential damping so every transition feels tactile and organic
  const dampSpeed = isSliding ? 18 : 15;
  rig.bodyGroup.position.y = THREE.MathUtils.damp(rig.bodyGroup.position.y, targetBodyY, dampSpeed, dt);
  rig.bodyGroup.scale.x = THREE.MathUtils.damp(rig.bodyGroup.scale.x, targetScaleX, dampSpeed, dt);
  rig.bodyGroup.scale.y = THREE.MathUtils.damp(rig.bodyGroup.scale.y, targetScaleY, dampSpeed, dt);
  rig.bodyGroup.scale.z = THREE.MathUtils.damp(rig.bodyGroup.scale.z, targetScaleZ, dampSpeed, dt);

  rig.bodyGroup.rotation.x = THREE.MathUtils.damp(rig.bodyGroup.rotation.x, targetBodyPitch, 16, dt);
  rig.bodyGroup.rotation.z = THREE.MathUtils.damp(rig.bodyGroup.rotation.z, targetBodyRoll, 16, dt);

  // During binky spin we apply yaw directly so it completes a full crisp 360° twist
  if (easterEggKind === 'binky' && easterEggTime < easterEggDuration && !isGrounded) {
    rig.bodyGroup.rotation.y = targetBodyYaw;
  } else {
    rig.bodyGroup.rotation.y = THREE.MathUtils.damp(rig.bodyGroup.rotation.y, targetBodyYaw, 16, dt);
  }

  // Legs
  const legSpeed = easterEggKind === 'hind_shake' ? 38 : 22;
  rig.frontLeftLeg.rotation.x = THREE.MathUtils.damp(rig.frontLeftLeg.rotation.x, targetFrontLeftX, 20, dt);
  rig.frontRightLeg.rotation.x = THREE.MathUtils.damp(rig.frontRightLeg.rotation.x, targetFrontRightX, 20, dt);
  rig.hindLeftLeg.rotation.x = THREE.MathUtils.damp(rig.hindLeftLeg.rotation.x, targetHindLeftX, legSpeed, dt);
  rig.hindRightLeg.rotation.x = THREE.MathUtils.damp(rig.hindRightLeg.rotation.x, targetHindRightX, legSpeed, dt);
  rig.hindLeftLeg.rotation.z = THREE.MathUtils.damp(rig.hindLeftLeg.rotation.z, targetHindLeftZ, legSpeed, dt);
  rig.hindRightLeg.rotation.z = THREE.MathUtils.damp(rig.hindRightLeg.rotation.z, targetHindRightZ, legSpeed, dt);

  // Ears & head
  const earSway = Math.sin(runCycle * 1.0) * 0.09;
  rig.leftEarPivot.rotation.x = THREE.MathUtils.damp(rig.leftEarPivot.rotation.x, earBackX + earSway, 14, dt);
  rig.rightEarPivot.rotation.x = THREE.MathUtils.damp(rig.rightEarPivot.rotation.x, earBackX - earSway, 14, dt);
  rig.leftEarPivot.rotation.z = THREE.MathUtils.damp(rig.leftEarPivot.rotation.z, 0.2 + laneBank * 0.14, 14, dt);
  rig.rightEarPivot.rotation.z = THREE.MathUtils.damp(rig.rightEarPivot.rotation.z, -0.2 + laneBank * 0.14, 14, dt);
  rig.headGroup.rotation.x = THREE.MathUtils.damp(rig.headGroup.rotation.x, isSliding ? 0.16 : 0, 14, dt);

  // Fluffy white cottontail bounce
  rig.tailGroup.rotation.y = Math.sin(runCycle * 2.0) * 0.24;
  rig.tailGroup.position.y = 0.44 + Math.sin(runCycle * 2.0) * 0.025;

  // Glow aura smooth fade
  auraMat.opacity = THREE.MathUtils.damp(auraMat.opacity, auraTargetOpacity, 14, dt);
}
