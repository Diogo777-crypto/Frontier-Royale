import * as THREE from 'three';
import { OnlineStormState } from '../net/protocol';

interface StormStage {
  waitTime: number;
  shrinkTime: number;
  targetRadius: number;
  damagePerSec: number;
}

const BATTLE_ROYALE_STORM_STAGES: StormStage[] = [
  { waitTime: 90, shrinkTime: 75, targetRadius: 230, damagePerSec: 1 },
  { waitTime: 75, shrinkTime: 65, targetRadius: 155, damagePerSec: 2 },
  { waitTime: 60, shrinkTime: 55, targetRadius: 95, damagePerSec: 4 },
  { waitTime: 45, shrinkTime: 45, targetRadius: 50, damagePerSec: 7 },
  { waitTime: 35, shrinkTime: 40, targetRadius: 20, damagePerSec: 11 },
  { waitTime: 25, shrinkTime: 35, targetRadius: 4, damagePerSec: 16 },
];

const PRACTICE_STORM_STAGES: StormStage[] = [
  { waitTime: 25, shrinkTime: 28, targetRadius: 215, damagePerSec: 2 },
  { waitTime: 20, shrinkTime: 25, targetRadius: 135, damagePerSec: 4 },
  { waitTime: 18, shrinkTime: 22, targetRadius: 72, damagePerSec: 7 },
  { waitTime: 14, shrinkTime: 20, targetRadius: 28, damagePerSec: 12 },
  { waitTime: 10, shrinkTime: 18, targetRadius: 4, damagePerSec: 18 },
];

export class Storm {
  public currentCenter = new THREE.Vector2(0, 0);
  public currentRadius = 360;
  public nextCenter = new THREE.Vector2(0, 0);
  public nextRadius = 215;

  public phase = 1;
  public shrinking = false;
  public timeRemaining = 90;
  public damagePerSec = 1;

  public wallMesh: THREE.Mesh;
  private wallMat: THREE.ShaderMaterial;

  private startCenter = new THREE.Vector2(0, 0);
  private startRadius = 360;
  private stageIndex = 0;
  private elapsedInState = 0;
  private stages: StormStage[] = BATTLE_ROYALE_STORM_STAGES;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.CylinderGeometry(1, 1, 240, 64, 1, true);
    this.wallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uColorA: { value: new THREE.Color('#7c3aed') },
        uColorB: { value: new THREE.Color('#ec4899') },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        void main() {
          float wave1 = sin(vUv.x * 48.0 + uTime * 2.2) * 0.5 + 0.5;
          float wave2 = cos(vUv.y * 22.0 - uTime * 3.1 + vUv.x * 16.0) * 0.5 + 0.5;
          float band = smoothstep(0.25, 0.9, wave1 * 0.55 + wave2 * 0.45);
          vec3 col = mix(uColorA, uColorB, band);
          float alpha = 0.28 + band * 0.26;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.wallMesh = new THREE.Mesh(geo, this.wallMat);
    this.wallMesh.position.y = 100;
    this.wallMesh.renderOrder = 20;
    scene.add(this.wallMesh);

    this.reset();
  }

  public reset(fastMode = false): void {
    this.stages = fastMode ? PRACTICE_STORM_STAGES : BATTLE_ROYALE_STORM_STAGES;
    this.currentCenter.set(0, 0);
    this.currentRadius = 360;
    this.startCenter.set(0, 0);
    this.startRadius = 360;
    this.stageIndex = 0;
    this.phase = 1;
    this.shrinking = false;
    this.elapsedInState = 0;
    this.pickNextZone();
    this.timeRemaining = this.stages[0].waitTime;
    this.damagePerSec = this.stages[0].damagePerSec;
    this.syncMesh();
  }

  private pickNextZone(): void {
    const stage = this.stages[Math.min(this.stageIndex, this.stages.length - 1)];
    this.nextRadius = stage.targetRadius;
    const maxShift = Math.max(0, this.currentRadius - this.nextRadius) * 0.55;
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * maxShift;
    this.nextCenter.set(
      THREE.MathUtils.clamp(this.currentCenter.x + Math.cos(angle) * dist, -170, 170),
      THREE.MathUtils.clamp(this.currentCenter.y + Math.sin(angle) * dist, -170, 170)
    );
  }

  public update(dt: number, elapsed: number): void {
    this.wallMat.uniforms.uTime.value = elapsed;
    const stage = this.stages[Math.min(this.stageIndex, this.stages.length - 1)];
    this.damagePerSec = stage.damagePerSec;
    this.elapsedInState += dt;

    if (!this.shrinking) {
      this.timeRemaining = Math.max(0, stage.waitTime - this.elapsedInState);
      if (this.elapsedInState >= stage.waitTime) {
        this.shrinking = true;
        this.elapsedInState = 0;
        this.startCenter.copy(this.currentCenter);
        this.startRadius = this.currentRadius;
      }
    } else {
      const t = Math.min(1, this.elapsedInState / stage.shrinkTime);
      this.timeRemaining = Math.max(0, stage.shrinkTime - this.elapsedInState);
      this.currentCenter.lerpVectors(this.startCenter, this.nextCenter, t);
      this.currentRadius = THREE.MathUtils.lerp(this.startRadius, this.nextRadius, t);

      if (t >= 1) {
        this.shrinking = false;
        this.elapsedInState = 0;
        if (this.stageIndex < this.stages.length - 1) {
          this.stageIndex++;
          this.phase = this.stageIndex + 1;
          this.pickNextZone();
          this.timeRemaining = this.stages[this.stageIndex].waitTime;
        } else {
          this.timeRemaining = 0;
        }
      }
    }

    this.syncMesh();
  }

  public applyOnlineState(state: OnlineStormState, elapsed: number): void {
    this.wallMat.uniforms.uTime.value = elapsed;
    this.phase = state.phase;
    this.shrinking = state.shrinking;
    this.timeRemaining = state.timeRemaining;
    this.damagePerSec = state.damagePerSec;
    this.currentCenter.set(state.currentCenterX, state.currentCenterZ);
    this.currentRadius = state.currentRadius;
    this.nextCenter.set(state.nextCenterX, state.nextCenterZ);
    this.nextRadius = state.nextRadius;
    this.syncMesh();
  }

  private syncMesh(): void {
    this.wallMesh.position.set(this.currentCenter.x, 100, this.currentCenter.y);
    this.wallMesh.scale.set(this.currentRadius, 1, this.currentRadius);
  }

  public isInsideSafeZone(x: number, z: number): boolean {
    const dx = x - this.currentCenter.x;
    const dz = z - this.currentCenter.y;
    return dx * dx + dz * dz <= this.currentRadius * this.currentRadius;
  }
}
