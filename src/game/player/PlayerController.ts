import * as THREE from 'three';
import type RAPIER_TYPE from '@dimforge/rapier3d-compat';
import { AnimState, SkinDefinition } from '../types';
import { CharacterModel } from './CharacterModel';
import { InputManager } from '../core/InputManager';
import { AudioManager } from '../core/AudioManager';
import { Terrain } from '../world/Terrain';

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _desiredMove = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

export class PlayerController {
  public model: CharacterModel;
  public position = new THREE.Vector3(0, 12, 0);
  public velocity = new THREE.Vector3();
  public yaw = 0;
  public pitch = -0.15;
  public characterYaw = 0;

  public health = 100;
  public maxHealth = 100;
  public shield = 50;
  public maxShield = 100;
  public speedBoostTimer = 0;

  public grounded = false;
  public crouching = false;
  public sprinting = false;
  public aiming = false;
  public skydiving = false;
  public gliding = false;
  public inBus = false;
  public alive = true;
  public currentAnimState: AnimState = 'idle';

  public cameraCurrentPos = new THREE.Vector3(0, 15, 10);
  public cameraLookAt = new THREE.Vector3(0, 12, 0);

  private rigidBody: RAPIER_TYPE.RigidBody;
  private collider: RAPIER_TYPE.Collider;
  private charController: RAPIER_TYPE.KinematicCharacterController;
  private RAPIER: typeof RAPIER_TYPE;
  private world: RAPIER_TYPE.World;
  private terrain: Terrain;

  private footstepTimer = 0;
  private wasGrounded = false;
  private camRaycaster = new THREE.Raycaster();
  private currentCamDist = 5.4;
  private recoilPitch = 0;

  constructor(
    scene: THREE.Scene,
    world: RAPIER_TYPE.World,
    RAPIER: typeof RAPIER_TYPE,
    terrain: Terrain,
    skin: SkinDefinition,
    gliderColor: string
  ) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.terrain = terrain;

    this.model = new CharacterModel(skin, gliderColor);
    this.model.root.position.copy(this.position);
    scene.add(this.model.root);

    // Kinematic position-based capsule + Rapier CharacterController
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 12, 0);
    this.rigidBody = world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(0.55, 0.36); // total height ~1.82m
    this.collider = world.createCollider(colDesc, this.rigidBody);

    this.charController = world.createCharacterController(0.05);
    this.charController.enableAutostep(0.55, 0.25, true);
    this.charController.enableSnapToGround(0.35);
    this.charController.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.charController.setMinSlopeSlideAngle((52 * Math.PI) / 180);
  }

  public getColliderHandle(): number {
    return this.collider.handle;
  }

  public teleport(pos: THREE.Vector3): void {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.rigidBody.setNextKinematicTranslation({
      x: pos.x,
      y: pos.y + 0.92,
      z: pos.z,
    });
    this.model.root.position.copy(pos);
  }

  public resetForMatch(startPos: THREE.Vector3, inBus: boolean): void {
    this.health = 100;
    this.shield = inBus ? 0 : 50;
    this.speedBoostTimer = 0;
    this.alive = true;
    this.inBus = inBus;
    this.skydiving = false;
    this.gliding = false;
    this.crouching = false;
    this.sprinting = false;
    this.aiming = false;
    this.recoilPitch = 0;
    this.model.root.visible = !inBus;
    this.teleport(startPos);
  }

  public addRecoil(amount: number): void {
    this.recoilPitch = Math.min(0.28, this.recoilPitch + amount);
  }

  public updateLook(input: InputManager, sensitivity: number, invertY: boolean): void {
    const sens = 0.0022 * sensitivity;
    this.yaw -= input.mouseDeltaX * sens;
    const ySign = invertY ? 1 : -1;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + input.mouseDeltaY * sens * ySign,
      -1.15,
      1.25
    );
  }

  public updateMovement(
    dt: number,
    input: InputManager,
    audio: AudioManager,
    isDriving: boolean
  ): void {
    if (!this.alive) {
      this.model.updateAnimation(dt, 'elimination', false);
      return;
    }

    if (this.speedBoostTimer > 0) {
      this.speedBoostTimer = Math.max(0, this.speedBoostTimer - dt);
    }
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, 1 - Math.exp(-12 * dt));

    if (this.inBus || isDriving) {
      this.model.root.visible = !this.inBus;
      if (isDriving) {
        this.model.updateAnimation(dt, 'drive', false);
      }
      return;
    }

    this.model.root.visible = true;

    // Input vector
    const moveZ = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const moveX = (input.isDown('KeyD') ? 1 : 0) - (input.isDown('KeyA') ? 1 : 0);

    if (input.consumeJustPressed('ControlLeft') || input.consumeJustPressed('KeyC')) {
      if (!this.skydiving && !this.gliding) this.crouching = !this.crouching;
    }

    const wantsSprint = input.isDown('ShiftLeft') && moveZ > 0 && !this.crouching && !this.aiming;
    this.sprinting = wantsSprint;
    this.aiming = input.rightMouseDown && !this.skydiving && !this.gliding;

    // Compute camera-relative movement directions
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();

    _desiredMove.set(0, 0, 0);
    _desiredMove.addScaledVector(_fwd, moveZ);
    _desiredMove.addScaledVector(_right, moveX);
    if (_desiredMove.lengthSq() > 0.001) _desiredMove.normalize();

    // Skydive & Glider controls
    if (this.skydiving || this.gliding) {
      if (input.consumeJustPressed('Space')) {
        this.gliding = !this.gliding;
        this.skydiving = !this.gliding;
        audio.playJump();
      }
      const groundH = this.terrain.getHeightAt(this.position.x, this.position.z);
      if (this.position.y - groundH < 18 && !this.gliding) {
        // Auto-deploy glider near ground
        this.gliding = true;
        this.skydiving = false;
      }

      const horizSpeed = this.gliding ? 16.5 : 13.0;
      const fallSpeed = this.gliding ? -6.2 : -24.0;
      const targetVx = _desiredMove.x * horizSpeed + _fwd.x * (this.gliding ? 5.5 : 0);
      const targetVz = _desiredMove.z * horizSpeed + _fwd.z * (this.gliding ? 5.5 : 0);

      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, 1 - Math.exp(-5 * dt));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, 1 - Math.exp(-5 * dt));
      this.velocity.y = THREE.MathUtils.lerp(this.velocity.y, fallSpeed, 1 - Math.exp(-6 * dt));
    } else {
      const boost = this.speedBoostTimer > 0 ? 1.35 : 1.0;
      const baseSpeed = this.crouching
        ? 4.2
        : this.aiming
        ? 5.0
        : this.sprinting
        ? 10.6
        : 7.2;
      const targetSpeed = baseSpeed * boost;

      const accel = this.grounded ? 16 : 6;
      this.velocity.x = THREE.MathUtils.lerp(
        this.velocity.x,
        _desiredMove.x * targetSpeed,
        1 - Math.exp(-accel * dt)
      );
      this.velocity.z = THREE.MathUtils.lerp(
        this.velocity.z,
        _desiredMove.z * targetSpeed,
        1 - Math.exp(-accel * dt)
      );

      if (this.grounded) {
        this.velocity.y = -1.2;
        if (input.consumeJustPressed('Space')) {
          this.velocity.y = 9.4;
          this.grounded = false;
          this.crouching = false;
          audio.playJump();
        }
      } else {
        this.velocity.y = Math.max(-36, this.velocity.y - 23.5 * dt);
      }
    }

    // Move via Rapier KinematicCharacterController
    const moveVec = {
      x: this.velocity.x * dt,
      y: this.velocity.y * dt,
      z: this.velocity.z * dt,
    };
    this.charController.computeColliderMovement(this.collider, moveVec);
    const corrected = this.charController.computedMovement();

    this.position.x += corrected.x;
    this.position.y += corrected.y;
    this.position.z += corrected.z;

    // Keep within ocean bounds
    this.position.x = THREE.MathUtils.clamp(this.position.x, -340, 340);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -340, 340);

    // Fallback terrain safety clamp so player can never fall beneath world
    const terrainY = this.terrain.getHeightAt(this.position.x, this.position.z);
    if (this.position.y < terrainY - 0.05) {
      this.position.y = terrainY;
      this.velocity.y = 0;
    }

    this.grounded =
      this.charController.computedGrounded() || this.position.y <= terrainY + 0.08;

    // Shallow water slowdown / buoyancy
    if (this.position.y < -0.5) {
      this.position.y = -0.5;
      this.grounded = true;
      this.velocity.y = 0;
    }

    if (this.grounded) {
      if (!this.wasGrounded && (this.skydiving || this.gliding || this.velocity.y < -8)) {
        this.model.triggerLand();
      }
      this.skydiving = false;
      this.gliding = false;
    }
    this.wasGrounded = this.grounded;

    // Sync Rapier rigidbody
    this.rigidBody.setNextKinematicTranslation({
      x: this.position.x,
      y: this.position.y + 0.92,
      z: this.position.z,
    });

    // Character rotation: face aim direction when aiming/shooting, otherwise movement direction
    const horizSpeedSq = this.velocity.x * this.velocity.x + this.velocity.z * this.velocity.z;
    let targetCharYaw = this.yaw + Math.PI;
    if (!this.aiming && horizSpeedSq > 0.6) {
      targetCharYaw = Math.atan2(this.velocity.x, this.velocity.z);
    }
    // Shortest-angle lerp
    let diff = targetCharYaw - this.characterYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.characterYaw += diff * (1 - Math.exp(-14 * dt));

    this.model.root.position.copy(this.position);
    this.model.root.rotation.y = this.characterYaw;

    // Footsteps audio
    if (this.grounded && horizSpeedSq > 1.8) {
      this.footstepTimer -= dt * (this.sprinting ? 1.45 : 1.0);
      if (this.footstepTimer <= 0) {
        this.footstepTimer = 0.36;
        audio.playFootstep(this.sprinting);
      }
    }

    // Choose animation state
    let animState: AnimState = 'idle';
    if (this.gliding) animState = 'glide';
    else if (this.skydiving) animState = 'fall';
    else if (!this.grounded) animState = this.velocity.y > 0.5 ? 'jump' : 'fall';
    else if (this.crouching) animState = 'crouch';
    else if (horizSpeedSq > 68) animState = 'sprint';
    else if (horizSpeedSq > 18) animState = 'run';
    else if (horizSpeedSq > 0.5) animState = 'walk';

    this.currentAnimState = animState;
    this.model.updateAnimation(dt, animState, this.aiming);
  }

  public updateCamera(
    dt: number,
    camera: THREE.PerspectiveCamera,
    colliders: THREE.Object3D[],
    baseFov: number,
    overridePos?: THREE.Vector3,
    overrideDist = 18
  ): void {
    if (overridePos) {
      const lookPitch = this.pitch;
      const dist = overrideDist;
      const cx = overridePos.x + Math.sin(this.yaw) * Math.cos(lookPitch) * dist;
      const cy = overridePos.y - Math.sin(lookPitch) * dist + 4;
      const cz = overridePos.z + Math.cos(this.yaw) * Math.cos(lookPitch) * dist;
      _camDesired.set(cx, cy, cz);
      this.cameraCurrentPos.lerp(_camDesired, 1 - Math.exp(-8 * dt));
      this.cameraLookAt.lerp(overridePos, 1 - Math.exp(-10 * dt));
      camera.position.copy(this.cameraCurrentPos);
      camera.lookAt(this.cameraLookAt);
      return;
    }

    const effectivePitch = THREE.MathUtils.clamp(this.pitch + this.recoilPitch, -1.2, 1.25);
    const targetFov = this.aiming ? Math.max(44, baseFov - 22) : this.sprinting ? baseFov + 5 : baseFov;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-12 * dt));
      camera.updateProjectionMatrix();
    }

    const shoulderOffset = this.aiming ? 0.72 : 0.62;
    const pivotHeight = this.crouching ? 1.18 : 1.58;
    const desiredDist = this.aiming ? 2.65 : this.gliding ? 7.2 : 5.1;

    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    _camTarget
      .copy(this.position)
      .addScaledVector(_right, shoulderOffset);
    _camTarget.y += pivotHeight;

    const backX = Math.sin(this.yaw) * Math.cos(effectivePitch);
    const backY = -Math.sin(effectivePitch);
    const backZ = Math.cos(this.yaw) * Math.cos(effectivePitch);
    _rayDir.set(backX, backY, backZ).normalize();

    // Camera collision raycast against solid world geometry
    let hitDist = desiredDist;
    if (colliders.length > 0 && !this.skydiving) {
      this.camRaycaster.set(_camTarget, _rayDir);
      this.camRaycaster.far = desiredDist;
      const hits = this.camRaycaster.intersectObjects(colliders, false);
      if (hits.length > 0 && hits[0].distance < desiredDist) {
        hitDist = Math.max(1.1, hits[0].distance - 0.35);
      }
    }

    this.currentCamDist = THREE.MathUtils.lerp(
      this.currentCamDist,
      hitDist,
      1 - Math.exp(-18 * dt)
    );

    _camDesired.copy(_camTarget).addScaledVector(_rayDir, this.currentCamDist);
    const groundAtCam = this.terrain.getHeightAt(_camDesired.x, _camDesired.z) + 0.55;
    if (_camDesired.y < groundAtCam) _camDesired.y = groundAtCam;

    this.cameraCurrentPos.lerp(_camDesired, 1 - Math.exp(-22 * dt));
    this.cameraLookAt.copy(_camTarget).addScaledVector(_rayDir, -10);

    camera.position.copy(this.cameraCurrentPos);
    camera.lookAt(this.cameraLookAt);
  }
}
