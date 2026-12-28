import * as THREE from 'three';
import { Terrain } from '../world/Terrain';
import { InputManager } from '../core/InputManager';
import { StaticBoxCollider } from '../world/Island';

export type VehicleKind = 'offroad' | 'sports' | 'buggy' | 'motorbike';

export interface VehicleInstance {
  id: number;
  kind: VehicleKind;
  name: string;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  maxSpeed: number;
  accel: number;
  turnSpeed: number;
  occupied: boolean;
  group: THREE.Group;
  wheels: THREE.Mesh[];
}

export class VehicleManager {
  public vehicles: VehicleInstance[] = [];
  private root = new THREE.Group();
  private terrain: Terrain;
  private nextId = 1;

  constructor(scene: THREE.Scene, terrain: Terrain) {
    this.terrain = terrain;
    scene.add(this.root);
  }

  public clear(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.vehicles = [];
  }

  public spawnAll(
    spawns: { pos: THREE.Vector3; yaw: number; type: VehicleKind }[]
  ): void {
    this.clear();
    for (const s of spawns) {
      this.spawnVehicle(s.type, s.pos, s.yaw);
    }
  }

  private spawnVehicle(kind: VehicleKind, pos: THREE.Vector3, yaw: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;
    const wheels: THREE.Mesh[] = [];

    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.1 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.9 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.7, transparent: true, opacity: 0.7 });
    const headLightMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 0.8 });

    const bodyColor =
      kind === 'sports' ? 0xef4444 :
      kind === 'offroad' ? 0x16a34a :
      kind === 'buggy' ? 0x6366f1 : 0xf59e0b;
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.3, metalness: 0.65 });

    const addWheel = (wx: number, wy: number, wz: number, r: number, w: number) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, wy, wz);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.03, 10), rimMat);
      wheel.add(hub);
      group.add(wheel);
      wheels.push(wheel);
    };

    if (kind === 'motorbike') {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 1.85), bodyMat);
      frame.position.set(0, 0.58, 0);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.75), tireMat);
      seat.position.set(0, 0.86, -0.2);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.08), rimMat);
      handle.position.set(0, 1.02, 0.65);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.12), headLightMat);
      lamp.position.set(0, 0.85, 0.88);
      group.add(frame, seat, handle, lamp);
      addWheel(0, 0.36, 0.78, 0.36, 0.22);
      addWheel(0, 0.36, -0.78, 0.36, 0.24);
    } else if (kind === 'buggy') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.45, 3.1), bodyMat);
      hull.position.set(0, 0.56, 0);
      const cage = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.82, 1.65), rimMat);
      cage.position.set(0, 1.12, -0.1);
      const core = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.35, 0.9), glassMat);
      core.position.set(0, 0.85, 0.65);
      const lampL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.1), headLightMat);
      lampL.position.set(-0.55, 0.65, 1.56);
      const lampR = lampL.clone();
      lampR.position.x = 0.55;
      group.add(hull, cage, core, lampL, lampR);
      addWheel(-0.98, 0.44, 1.1, 0.44, 0.34);
      addWheel(0.98, 0.44, 1.1, 0.44, 0.34);
      addWheel(-0.98, 0.44, -1.1, 0.44, 0.34);
      addWheel(0.98, 0.44, -1.1, 0.44, 0.34);
    } else {
      const isOffroad = kind === 'offroad';
      const w = isOffroad ? 2.05 : 1.92;
      const l = isOffroad ? 4.1 : 4.25;
      const h = isOffroad ? 0.72 : 0.54;
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), bodyMat);
      chassis.position.set(0, isOffroad ? 0.74 : 0.56, 0);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, isOffroad ? 0.68 : 0.52, l * 0.48), glassMat);
      cabin.position.set(0, isOffroad ? 1.38 : 1.05, -0.18);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.1, l * 0.44), bodyMat);
      roof.position.set(0, isOffroad ? 1.74 : 1.32, -0.18);
      const lampL = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.1), headLightMat);
      lampL.position.set(-w * 0.34, isOffroad ? 0.78 : 0.58, l / 2 + 0.02);
      const lampR = lampL.clone();
      lampR.position.x = w * 0.34;
      group.add(chassis, cabin, roof, lampL, lampR);

      if (!isOffroad) {
        const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 0.34), tireMat);
        spoiler.position.set(0, 1.05, -l / 2 + 0.22);
        group.add(spoiler);
      }

      const wr = isOffroad ? 0.48 : 0.36;
      addWheel(-w * 0.52, wr, l * 0.33, wr, 0.34);
      addWheel(w * 0.52, wr, l * 0.33, wr, 0.34);
      addWheel(-w * 0.52, wr, -l * 0.33, wr, 0.34);
      addWheel(w * 0.52, wr, -l * 0.33, wr, 0.34);
    }

    group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.root.add(group);

    this.vehicles.push({
      id: this.nextId++,
      kind,
      name:
        kind === 'offroad'
          ? 'Frontier 4x4'
          : kind === 'sports'
          ? 'Apex Coupe'
          : kind === 'buggy'
          ? 'Plasma Buggy'
          : 'Trailblazer Moto',
      position: pos.clone(),
      yaw,
      speed: 0,
      maxSpeed: kind === 'sports' ? 34 : kind === 'motorbike' ? 32 : kind === 'buggy' ? 29 : 25,
      accel: kind === 'sports' ? 24 : 20,
      turnSpeed: kind === 'motorbike' ? 2.5 : 1.9,
      occupied: false,
      group,
      wheels,
    });
  }

  public findNearest(pos: THREE.Vector3, maxDist = 4.2): VehicleInstance | null {
    let best: VehicleInstance | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      const d = v.position.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  public updateActiveVehicle(
    vehicle: VehicleInstance,
    dt: number,
    input: InputManager,
    staticBoxes: StaticBoxCollider[]
  ): void {
    const throttle = (input.isDown('KeyW') ? 1 : 0) - (input.isDown('KeyS') ? 1 : 0);
    const steer = (input.isDown('KeyA') ? 1 : 0) - (input.isDown('KeyD') ? 1 : 0);
    const braking = input.isDown('Space');

    if (braking) {
      vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, 0, 1 - Math.exp(-8 * dt));
    } else if (throttle !== 0) {
      const target = throttle > 0 ? vehicle.maxSpeed : -vehicle.maxSpeed * 0.45;
      vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, target, 1 - Math.exp(-1.5 * dt));
    } else {
      vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, 0, 1 - Math.exp(-1.8 * dt));
    }

    if (Math.abs(vehicle.speed) > 0.6 && steer !== 0) {
      const dir = vehicle.speed >= 0 ? 1 : -1;
      vehicle.yaw += steer * vehicle.turnSpeed * dir * dt * Math.min(1, Math.abs(vehicle.speed) / 8);
    }

    const nextX = vehicle.position.x + Math.sin(vehicle.yaw) * vehicle.speed * dt;
    const nextZ = vehicle.position.z + Math.cos(vehicle.yaw) * vehicle.speed * dt;

    // Simple AABB collision against static buildings
    let blocked = false;
    const radius = vehicle.kind === 'motorbike' ? 0.9 : 1.75;
    for (const b of staticBoxes) {
      if (
        vehicle.position.y + 0.5 < b.maxY &&
        vehicle.position.y + 1.8 > b.minY &&
        nextX + radius > b.minX &&
        nextX - radius < b.maxX &&
        nextZ + radius > b.minZ &&
        nextZ - radius < b.maxZ
      ) {
        blocked = true;
        break;
      }
    }

    if (blocked) {
      vehicle.speed *= -0.35;
    } else {
      vehicle.position.x = THREE.MathUtils.clamp(nextX, -325, 325);
      vehicle.position.z = THREE.MathUtils.clamp(nextZ, -325, 325);
    }

    const groundY = Math.max(-0.4, this.terrain.getHeightAt(vehicle.position.x, vehicle.position.z));
    vehicle.position.y = THREE.MathUtils.lerp(vehicle.position.y, groundY, 1 - Math.exp(-14 * dt));

    vehicle.group.position.copy(vehicle.position);
    vehicle.group.rotation.y = vehicle.yaw;

    // Spin wheels
    const wheelSpin = vehicle.speed * dt * 2.2;
    for (const w of vehicle.wheels) {
      w.rotation.x += wheelSpin;
    }
  }
}
