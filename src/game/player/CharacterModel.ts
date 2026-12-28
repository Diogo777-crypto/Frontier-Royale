import * as THREE from 'three';
import { AnimState, SkinDefinition, WeaponCategory } from '../types';
import { createBandageMesh, createPickaxeMesh, createWeaponMesh } from '../combat/WeaponModels';
import { createSoftShadowTexture } from '../core/SceneManager';

export class CharacterModel {
  public root = new THREE.Group();
  public bodyPivot = new THREE.Group();
  public pelvis = new THREE.Group();
  public torso = new THREE.Group();
  public headGroup = new THREE.Group();

  public leftArm = new THREE.Group();
  public leftForearm = new THREE.Group();
  public rightArm = new THREE.Group();
  public rightForearm = new THREE.Group();
  public handMount = new THREE.Group();

  public leftLeg = new THREE.Group();
  public leftShin = new THREE.Group();
  public rightLeg = new THREE.Group();
  public rightShin = new THREE.Group();

  public gliderGroup = new THREE.Group();
  public contactShadow: THREE.Mesh;

  private primaryMat: THREE.MeshStandardMaterial;
  private secondaryMat: THREE.MeshStandardMaterial;
  private accentMat: THREE.MeshStandardMaterial;
  private visorMat: THREE.MeshStandardMaterial;
  private gliderWingMat: THREE.MeshStandardMaterial;

  private currentWeaponMesh: THREE.Group | null = null;
  private animTime = 0;
  private shootTimer = 0;
  private reloadTimer = 0;
  private buildTimer = 0;
  private landTimer = 0;
  private gliderOpenProgress = 0;

  constructor(skin: SkinDefinition, gliderColor = '#38bdf8') {
    this.primaryMat = new THREE.MeshStandardMaterial({
      color: skin.primaryColor,
      roughness: 0.52,
      metalness: 0.15,
    });
    this.secondaryMat = new THREE.MeshStandardMaterial({
      color: skin.secondaryColor,
      roughness: 0.72,
      metalness: 0.12,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: skin.accentColor,
      roughness: 0.28,
      metalness: 0.72,
    });
    this.visorMat = new THREE.MeshStandardMaterial({
      color: skin.visorColor,
      roughness: 0.14,
      metalness: 0.85,
      emissive: skin.visorColor,
      emissiveIntensity: 0.35,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xe6b89c,
      roughness: 0.65,
      metalness: 0.02,
    });

    // Soft radial contact shadow grounded at Y=0.02
    const shadowTex = createSoftShadowTexture();
    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.4),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.45,
      })
    );
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.03;
    this.root.add(this.contactShadow);

    this.root.add(this.bodyPivot);

    // Pelvis (centered at hip height 0.92m)
    this.pelvis.position.set(0, 0.92, 0);
    const hipMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.28), this.secondaryMat);
    const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.31), this.accentMat);
    beltMesh.position.y = 0.05;
    this.pelvis.add(hipMesh, beltMesh);
    this.bodyPivot.add(this.pelvis);

    // Torso + chest plate + tactical backpack
    this.torso.position.set(0, 0.1, 0);
    const chestMesh = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.3), this.primaryMat);
    chestMesh.position.y = 0.28;
    const armorPlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.34), this.secondaryMat);
    armorPlate.position.y = 0.34;
    const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.36), this.accentMat);
    chestCore.position.y = 0.36;
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.4, 0.18), this.secondaryMat);
    backpack.position.set(0, 0.32, -0.22);
    const packTrim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.2), this.accentMat);
    packTrim.position.set(0, 0.44, -0.23);
    this.torso.add(chestMesh, armorPlate, chestCore, backpack, packTrim);
    this.pelvis.add(this.torso);

    // Head + helmet + glowing tactical visor
    this.headGroup.position.set(0, 0.62, 0);
    const headBase = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 14), skinMat);
    headBase.position.y = 0.14;
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
      this.primaryMat
    );
    helmet.position.y = 0.15;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.14), this.visorMat);
    visor.position.set(0, 0.16, 0.13);
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.26), this.accentMat);
    crest.position.set(0, 0.33, -0.01);
    this.headGroup.add(headBase, helmet, visor, crest);
    this.torso.add(this.headGroup);

    // Arms + Hands
    this.leftArm.position.set(-0.34, 0.5, 0);
    const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 4, 8), this.primaryMat);
    lUpper.position.y = -0.14;
    const lShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.2), this.accentMat);
    lShoulder.position.y = 0.02;
    this.leftArm.add(lUpper, lShoulder);
    this.leftForearm.position.set(0, -0.28, 0);
    const lLower = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 4, 8), this.secondaryMat);
    lLower.position.y = -0.14;
    this.leftForearm.add(lLower);
    this.leftArm.add(this.leftForearm);
    this.torso.add(this.leftArm);

    this.rightArm.position.set(0.34, 0.5, 0);
    const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.22, 4, 8), this.primaryMat);
    rUpper.position.y = -0.14;
    const rShoulder = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.2), this.accentMat);
    rShoulder.position.y = 0.02;
    this.rightArm.add(rUpper, rShoulder);
    this.rightForearm.position.set(0, -0.28, 0);
    const rLower = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.2, 4, 8), this.secondaryMat);
    rLower.position.y = -0.14;
    this.handMount.position.set(0, -0.28, 0.06);
    this.handMount.rotation.x = Math.PI / 2;
    this.rightForearm.add(rLower, this.handMount);
    this.rightArm.add(this.rightForearm);
    this.torso.add(this.rightArm);

    // Legs + Boots
    const buildLeg = (hipGroup: THREE.Group, shinGroup: THREE.Group, sideSign: number) => {
      hipGroup.position.set(sideSign * 0.14, -0.05, 0);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.26, 4, 8), this.secondaryMat);
      thigh.position.y = -0.2;
      hipGroup.add(thigh);

      shinGroup.position.set(0, -0.42, 0);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.26, 4, 8), this.primaryMat);
      shin.position.y = -0.2;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.26), this.accentMat);
      boot.position.set(0, -0.39, 0.04);
      shinGroup.add(shin, boot);
      hipGroup.add(shinGroup);
      this.pelvis.add(hipGroup);
    };
    buildLeg(this.leftLeg, this.leftShin, -1);
    buildLeg(this.rightLeg, this.rightShin, 1);

    // Composite Glider mounted above character
    this.gliderWingMat = new THREE.MeshStandardMaterial({
      color: gliderColor,
      roughness: 0.28,
      metalness: 0.65,
    });
    const gliderFrame = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 1.1), this.secondaryMat);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.78), this.gliderWingMat);
    wingL.position.set(-0.92, 0.04, 0);
    wingL.rotation.z = 0.14;
    const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.07, 0.78), this.gliderWingMat);
    wingR.position.set(0.92, 0.04, 0);
    wingR.rotation.z = -0.14;
    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.35), this.accentMat);
    tailFin.position.set(0, 0.06, -0.62);
    this.gliderGroup.add(gliderFrame, wingL, wingR, tailFin);
    this.gliderGroup.position.set(0, 2.35, -0.1);
    this.gliderGroup.visible = false;
    this.bodyPivot.add(this.gliderGroup);

    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj !== this.contactShadow) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    this.setHeldItem('pickaxe');
  }

  public applySkin(skin: SkinDefinition, gliderColor?: string): void {
    this.primaryMat.color.set(skin.primaryColor);
    this.secondaryMat.color.set(skin.secondaryColor);
    this.accentMat.color.set(skin.accentColor);
    this.visorMat.color.set(skin.visorColor);
    this.visorMat.emissive.set(skin.visorColor);
    if (gliderColor) {
      this.gliderWingMat.color.set(gliderColor);
    }
  }

  public setHeldItem(
    mode: 'pickaxe' | 'bandage' | 'none' | WeaponCategory,
    rarity: SkinDefinition['rarity'] = 'common'
  ): void {
    if (this.currentWeaponMesh) {
      this.handMount.remove(this.currentWeaponMesh);
      this.currentWeaponMesh = null;
    }
    if (mode === 'none') return;
    if (mode === 'pickaxe') {
      this.currentWeaponMesh = createPickaxeMesh();
      this.currentWeaponMesh.rotation.x = -Math.PI / 2;
      this.currentWeaponMesh.position.set(0, 0.05, 0.1);
    } else if (mode === 'bandage') {
      this.currentWeaponMesh = createBandageMesh();
      this.currentWeaponMesh.position.set(0, 0.04, 0.1);
    } else {
      this.currentWeaponMesh = createWeaponMesh(mode, rarity);
      this.currentWeaponMesh.position.set(0, 0.04, 0.14);
    }
    this.handMount.add(this.currentWeaponMesh);
  }

  public triggerShoot(): void {
    this.shootTimer = 0.18;
  }

  public triggerReload(): void {
    this.reloadTimer = 0.9;
  }

  public triggerBuild(): void {
    this.buildTimer = 0.25;
  }

  public triggerLand(): void {
    this.landTimer = 0.22;
  }

  public updateAnimation(dt: number, state: AnimState, isAiming: boolean): void {
    this.animTime += dt;
    this.shootTimer = Math.max(0, this.shootTimer - dt);
    this.reloadTimer = Math.max(0, this.reloadTimer - dt);
    this.buildTimer = Math.max(0, this.buildTimer - dt);
    this.landTimer = Math.max(0, this.landTimer - dt);

    const k = 1 - Math.exp(-14 * dt);

    // Glider wing opening animation
    const showGlider = state === 'glide';
    this.gliderOpenProgress = THREE.MathUtils.lerp(
      this.gliderOpenProgress,
      showGlider ? 1 : 0,
      1 - Math.exp(-10 * dt)
    );
    this.gliderGroup.visible = this.gliderOpenProgress > 0.03;
    this.gliderGroup.scale.set(
      this.gliderOpenProgress,
      0.5 + 0.5 * this.gliderOpenProgress,
      this.gliderOpenProgress
    );

    let pelvisY = 0.92;
    let torsoPitch = 0;
    let torsoYaw = 0;
    let lLegX = 0;
    let rLegX = 0;
    let lShinX = 0;
    let rShinX = 0;
    let lArmX = -0.15;
    let rArmX = -0.35;
    let lArmZ = 0.12;
    let rArmZ = -0.1;
    let lForeX = -0.35;
    let rForeX = -0.65;

    const t = this.animTime;

    if (state === 'idle') {
      pelvisY = 0.92 + Math.sin(t * 2.1) * 0.018;
      torsoPitch = Math.sin(t * 2.1) * 0.025;
      lArmX = -0.12 + Math.sin(t * 2.1) * 0.04;
      rArmX = -0.45;
      rForeX = -0.75;
    } else if (state === 'walk' || state === 'run' || state === 'sprint') {
      const freq = state === 'sprint' ? 12.5 : state === 'run' ? 9.5 : 6.2;
      const amp = state === 'sprint' ? 0.88 : state === 'run' ? 0.68 : 0.42;
      const s = Math.sin(t * freq);
      pelvisY = 0.92 + Math.abs(Math.cos(t * freq)) * (state === 'sprint' ? 0.09 : 0.05);
      torsoPitch = state === 'sprint' ? 0.24 : 0.1;
      lLegX = s * amp;
      rLegX = -s * amp;
      lShinX = Math.max(0, -s) * 0.85;
      rShinX = Math.max(0, s) * 0.85;
      lArmX = -s * amp * 0.65;
      rArmX = isAiming ? -1.35 : -0.55 + s * 0.2;
    } else if (state === 'crouch') {
      pelvisY = 0.62;
      torsoPitch = 0.22;
      lLegX = -0.72;
      rLegX = -0.55;
      lShinX = 1.15;
      rShinX = 1.05;
      rArmX = -1.2;
    } else if (state === 'jump' || state === 'fall') {
      pelvisY = 0.96;
      torsoPitch = state === 'fall' ? 0.25 : -0.08;
      lLegX = -0.45;
      rLegX = 0.25;
      lShinX = 0.65;
      rShinX = 0.35;
      lArmX = -0.8;
      lArmZ = 0.45;
    } else if (state === 'glide') {
      pelvisY = 0.95;
      torsoPitch = 0.35;
      lArmX = -2.75;
      rArmX = -2.75;
      lArmZ = 0.28;
      rArmZ = -0.28;
      lLegX = 0.2 + Math.sin(t * 3) * 0.1;
      rLegX = 0.2 - Math.sin(t * 3) * 0.1;
    } else if (state === 'drive') {
      pelvisY = 0.65;
      lLegX = -1.25;
      rLegX = -1.25;
      lShinX = 1.3;
      rShinX = 1.3;
      lArmX = -1.15;
      rArmX = -1.15;
    } else if (state === 'victory') {
      pelvisY = 0.92 + Math.abs(Math.sin(t * 5.5)) * 0.14;
      lArmX = -2.6 + Math.sin(t * 7) * 0.25;
      rArmX = -2.6 - Math.sin(t * 7) * 0.25;
      lArmZ = 0.35;
      rArmZ = -0.35;
      torsoYaw = Math.sin(t * 2.8) * 0.28;
    } else if (state === 'elimination') {
      pelvisY = 0.22;
      torsoPitch = 1.45;
      lArmZ = 0.6;
      rArmZ = -0.6;
    }

    if (isAiming && state !== 'glide' && state !== 'victory' && state !== 'elimination') {
      rArmX = -1.42;
      rForeX = -0.18;
      lArmX = -1.25;
      lForeX = -0.55;
      lArmZ = -0.24;
    }

    if (this.shootTimer > 0) {
      rArmX -= 0.22;
      torsoPitch -= 0.08;
    }
    if (this.reloadTimer > 0) {
      rArmX = -0.95;
      rForeX = -1.1 + Math.sin(this.reloadTimer * 14) * 0.3;
    }
    if (this.buildTimer > 0) {
      rArmX = -1.55 + Math.sin(this.buildTimer * 22) * 0.45;
    }
    if (this.landTimer > 0) {
      pelvisY -= 0.18;
      lShinX += 0.45;
      rShinX += 0.45;
    }

    this.pelvis.position.y = THREE.MathUtils.lerp(this.pelvis.position.y, pelvisY, k);
    this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, torsoPitch, k);
    this.torso.rotation.y = THREE.MathUtils.lerp(this.torso.rotation.y, torsoYaw, k);
    this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, lLegX, k);
    this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, rLegX, k);
    this.leftShin.rotation.x = THREE.MathUtils.lerp(this.leftShin.rotation.x, lShinX, k);
    this.rightShin.rotation.x = THREE.MathUtils.lerp(this.rightShin.rotation.x, rShinX, k);
    this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, lArmX, k);
    this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, lArmZ, k);
    this.leftForearm.rotation.x = THREE.MathUtils.lerp(this.leftForearm.rotation.x, lForeX, k);
    this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, rArmX, k);
    this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, rArmZ, k);
    this.rightForearm.rotation.x = THREE.MathUtils.lerp(this.rightForearm.rotation.x, rForeX, k);
  }
}
