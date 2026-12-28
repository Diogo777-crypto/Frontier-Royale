import * as THREE from 'three';
import type RAPIER_TYPE from '@dimforge/rapier3d-compat';
import { MaterialType, StructureType } from '../types';
import { Terrain } from '../world/Terrain';
import { createGridSurfaceTexture } from '../core/SceneManager';

export const BUILD_GRID_SIZE = 4.0;
export const BUILD_HEIGHT = 3.2;
export const BUILD_COST = 10;

export interface PlacedStructure {
  id: number;
  key: string;
  type: StructureType;
  material: MaterialType;
  position: THREE.Vector3;
  yaw: number;
  mesh: THREE.Group;
  hp: number;
  maxHp: number;
  colliderHandle: number;
  rigidBodyHandle: number;
  animScale: number;
}

export class BuildSystem {
  public enabled = false;
  public selectedType: StructureType = 'wall';
  public selectedMaterial: MaterialType = 'wood';
  public structures: PlacedStructure[] = [];
  public solidMeshes: THREE.Object3D[] = [];
  public canPlace = false;

  private occupiedKeys = new Set<string>();
  private scene: THREE.Scene;
  private world: RAPIER_TYPE.World;
  private RAPIER: typeof RAPIER_TYPE;
  private terrain: Terrain;

  private previewGroup = new THREE.Group();
  private previewValidMat: THREE.MeshBasicMaterial;
  private previewInvalidMat: THREE.MeshBasicMaterial;
  private previewMeshes: Record<StructureType, THREE.Mesh>;

  private materialSkins: Record<MaterialType, THREE.MeshStandardMaterial>;
  private nextId = 1;

  private candidatePos = new THREE.Vector3();
  private candidateYaw = 0;

  constructor(
    scene: THREE.Scene,
    world: RAPIER_TYPE.World,
    RAPIER: typeof RAPIER_TYPE,
    terrain: Terrain,
    maxAnisotropy: number
  ) {
    this.scene = scene;
    this.world = world;
    this.RAPIER = RAPIER;
    this.terrain = terrain;

    this.previewValidMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      wireframe: false,
      depthWrite: false,
    });
    this.previewInvalidMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    const woodTex = createGridSurfaceTexture('#a16207', '#713f12', 256, 4);
    woodTex.anisotropy = maxAnisotropy;
    const stoneTex = createGridSurfaceTexture('#64748b', '#334155', 256, 3);
    stoneTex.anisotropy = maxAnisotropy;
    const metalTex = createGridSurfaceTexture('#475569', '#94a3b8', 256, 4);
    metalTex.anisotropy = maxAnisotropy;

    this.materialSkins = {
      wood: new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85, metalness: 0.05 }),
      stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.9, metalness: 0.1 }),
      metal: new THREE.MeshStandardMaterial({ map: metalTex, roughness: 0.35, metalness: 0.78 }),
    };

    const wallGeo = this.createGeometry('wall');
    const floorGeo = this.createGeometry('floor');
    const rampGeo = this.createGeometry('ramp');
    const roofGeo = this.createGeometry('roof');

    this.previewMeshes = {
      wall: new THREE.Mesh(wallGeo, this.previewValidMat),
      floor: new THREE.Mesh(floorGeo, this.previewValidMat),
      ramp: new THREE.Mesh(rampGeo, this.previewValidMat),
      roof: new THREE.Mesh(roofGeo, this.previewValidMat),
    };

    Object.values(this.previewMeshes).forEach((m) => {
      m.visible = false;
      this.previewGroup.add(m);
    });
    this.scene.add(this.previewGroup);
  }

  private createGeometry(type: StructureType): THREE.BufferGeometry {
    if (type === 'wall') {
      const geo = new THREE.BoxGeometry(BUILD_GRID_SIZE, BUILD_HEIGHT, 0.28);
      geo.translate(0, BUILD_HEIGHT / 2, 0);
      return geo;
    }
    if (type === 'floor') {
      const geo = new THREE.BoxGeometry(BUILD_GRID_SIZE, 0.26, BUILD_GRID_SIZE);
      geo.translate(0, 0.13, 0);
      return geo;
    }
    if (type === 'ramp') {
      const length = Math.hypot(BUILD_GRID_SIZE, BUILD_HEIGHT);
      const geo = new THREE.BoxGeometry(BUILD_GRID_SIZE, 0.26, length);
      geo.rotateX(-Math.atan2(BUILD_HEIGHT, BUILD_GRID_SIZE));
      geo.translate(0, BUILD_HEIGHT / 2, 0);
      return geo;
    }
    // Pyramid Roof
    const geo = new THREE.ConeGeometry(BUILD_GRID_SIZE * 0.7, BUILD_HEIGHT * 0.65, 4);
    geo.rotateY(Math.PI / 4);
    geo.translate(0, BUILD_HEIGHT * 0.325, 0);
    return geo;
  }

  public clear(): void {
    for (const s of this.structures) {
      this.scene.remove(s.mesh);
      const col = this.world.getCollider(s.colliderHandle);
      if (col) this.world.removeCollider(col, true);
      const body = this.world.getRigidBody(s.rigidBodyHandle);
      if (body) this.world.removeRigidBody(body);
    }
    this.structures = [];
    this.solidMeshes = [];
    this.occupiedKeys.clear();
  }

  public cycleMaterial(): MaterialType {
    const order: MaterialType[] = ['wood', 'stone', 'metal'];
    const idx = order.indexOf(this.selectedMaterial);
    this.selectedMaterial = order[(idx + 1) % order.length];
    return this.selectedMaterial;
  }

  public updatePreview(
    playerPos: THREE.Vector3,
    cameraYaw: number,
    cameraPitch: number,
    availableMaterials: Record<MaterialType, number>
  ): void {
    if (!this.enabled) {
      this.previewGroup.visible = false;
      this.canPlace = false;
      return;
    }

    this.previewGroup.visible = true;

    // Snap yaw to 4 cardinal directions
    const cardinalYaw = Math.round(cameraYaw / (Math.PI / 2)) * (Math.PI / 2);
    const forwardX = -Math.sin(cardinalYaw);
    const forwardZ = -Math.cos(cardinalYaw);

    const reach = this.selectedType === 'wall' ? 3.8 : 4.2;
    const rawX = playerPos.x + forwardX * reach;
    const rawZ = playerPos.z + forwardZ * reach;

    const gx = Math.round(rawX / BUILD_GRID_SIZE) * BUILD_GRID_SIZE;
    const gz = Math.round(rawZ / BUILD_GRID_SIZE) * BUILD_GRID_SIZE;

    const groundY = this.terrain.getHeightAt(gx, gz);
    const lookUpOffset = cameraPitch > 0.25 ? BUILD_HEIGHT : 0;
    const baseLevel = Math.max(
      Math.floor((playerPos.y + 0.5) / BUILD_HEIGHT) * BUILD_HEIGHT,
      Math.floor(groundY / BUILD_HEIGHT) * BUILD_HEIGHT
    );
    const gy = Math.max(groundY - 0.35, baseLevel + lookUpOffset);

    if (this.selectedType === 'wall') {
      // Offset wall onto the edge of the grid cell facing the player
      this.candidatePos.set(
        gx + forwardX * (BUILD_GRID_SIZE * 0.5),
        gy,
        gz + forwardZ * (BUILD_GRID_SIZE * 0.5)
      );
      this.candidateYaw = cardinalYaw;
    } else {
      this.candidatePos.set(gx, gy, gz);
      this.candidateYaw = cardinalYaw;
    }

    const key = this.makeKey(this.selectedType, this.candidatePos, this.candidateYaw);
    const hasMats = availableMaterials[this.selectedMaterial] >= BUILD_COST;
    const notOccupied = !this.occupiedKeys.has(key);
    const aboveWater = groundY > -1.0;
    const grounded =
      gy <= groundY + BUILD_HEIGHT + 0.9 || this.hasNearbySupport(this.candidatePos);

    this.canPlace = hasMats && notOccupied && aboveWater && grounded;

    this.previewGroup.position.copy(this.candidatePos);
    this.previewGroup.rotation.y = this.candidateYaw;

    (Object.keys(this.previewMeshes) as StructureType[]).forEach((t) => {
      const m = this.previewMeshes[t];
      m.visible = t === this.selectedType;
      if (m.visible) {
        m.material = this.canPlace ? this.previewValidMat : this.previewInvalidMat;
      }
    });
  }

  private hasNearbySupport(pos: THREE.Vector3): boolean {
    for (const s of this.structures) {
      if (s.position.distanceTo(pos) <= BUILD_GRID_SIZE * 1.45) {
        return true;
      }
    }
    return false;
  }

  private makeKey(type: StructureType, pos: THREE.Vector3, yaw: number): string {
    const qYaw = Math.round(((yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI / 2)) % 4;
    const rx = Math.round(pos.x * 2) / 2;
    const ry = Math.round(pos.y / BUILD_HEIGHT);
    const rz = Math.round(pos.z * 2) / 2;
    return `${type}_${rx}_${ry}_${rz}_${type === 'wall' ? qYaw % 2 : 0}`;
  }

  public tryPlacePlayerStructure(materials: Record<MaterialType, number>): PlacedStructure | null {
    if (!this.enabled || !this.canPlace) return null;
    if (materials[this.selectedMaterial] < BUILD_COST) return null;

    materials[this.selectedMaterial] -= BUILD_COST;
    return this.placeStructure(
      this.selectedType,
      this.selectedMaterial,
      this.candidatePos.clone(),
      this.candidateYaw
    );
  }

  public placeStructure(
    type: StructureType,
    material: MaterialType,
    pos: THREE.Vector3,
    yaw: number,
    forcedKey?: string
  ): PlacedStructure | null {
    const key = forcedKey ?? this.makeKey(type, pos, yaw);
    if (this.occupiedKeys.has(key)) return null;

    const group = new THREE.Group();
    group.position.copy(pos);
    group.rotation.y = yaw;

    const mat = this.materialSkins[material];
    const geo = this.createGeometry(type);
    const mainMesh = new THREE.Mesh(geo, mat);
    mainMesh.castShadow = true;
    mainMesh.receiveShadow = true;
    group.add(mainMesh);

    // Structural frame trim so builds look handcrafted
    const trimMat = new THREE.MeshStandardMaterial({
      color: material === 'wood' ? 0x451a03 : material === 'stone' ? 0x1e293b : 0x0f172a,
      roughness: 0.6,
      metalness: material === 'metal' ? 0.85 : 0.2,
    });
    if (type === 'wall') {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(BUILD_GRID_SIZE + 0.08, 0.2, 0.36), trimMat);
      cap.position.y = BUILD_HEIGHT;
      group.add(cap);
    }

    group.scale.set(1, 0.1, 1);
    this.scene.add(group);

    // Create Rapier physics collider
    const RAPIER = this.RAPIER;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    let bodyDesc: RAPIER_TYPE.RigidBodyDesc;
    let colDesc: RAPIER_TYPE.ColliderDesc;

    if (type === 'wall') {
      bodyDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(pos.x, pos.y + BUILD_HEIGHT / 2, pos.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      colDesc = RAPIER.ColliderDesc.cuboid(BUILD_GRID_SIZE / 2, BUILD_HEIGHT / 2, 0.16);
    } else if (type === 'floor') {
      bodyDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(pos.x, pos.y + 0.13, pos.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      colDesc = RAPIER.ColliderDesc.cuboid(BUILD_GRID_SIZE / 2, 0.14, BUILD_GRID_SIZE / 2);
    } else if (type === 'ramp') {
      const slopeAngle = -Math.atan2(BUILD_HEIGHT, BUILD_GRID_SIZE);
      const rampQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(slopeAngle, yaw, 0, 'YXZ'));
      const length = Math.hypot(BUILD_GRID_SIZE, BUILD_HEIGHT);
      bodyDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(pos.x, pos.y + BUILD_HEIGHT / 2, pos.z)
        .setRotation({ x: rampQ.x, y: rampQ.y, z: rampQ.z, w: rampQ.w });
      colDesc = RAPIER.ColliderDesc.cuboid(BUILD_GRID_SIZE / 2, 0.16, length / 2);
    } else {
      bodyDesc = RAPIER.RigidBodyDesc.fixed()
        .setTranslation(pos.x, pos.y + BUILD_HEIGHT * 0.25, pos.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
      colDesc = RAPIER.ColliderDesc.cuboid(BUILD_GRID_SIZE * 0.42, BUILD_HEIGHT * 0.25, BUILD_GRID_SIZE * 0.42);
    }

    const body = this.world.createRigidBody(bodyDesc);
    const col = this.world.createCollider(colDesc, body);

    const maxHp = material === 'wood' ? 150 : material === 'stone' ? 300 : 500;
    const structureId = this.nextId++;
    mainMesh.userData.structureId = structureId;
    mainMesh.userData.structureKey = key;
    this.solidMeshes.push(mainMesh);
    this.occupiedKeys.add(key);

    const placed: PlacedStructure = {
      id: structureId,
      key,
      type,
      material,
      position: pos,
      yaw,
      mesh: group,
      hp: maxHp,
      maxHp,
      colliderHandle: col.handle,
      rigidBodyHandle: body.handle,
      animScale: 0.1,
    };
    this.structures.push(placed);
    return placed;
  }

  public damageStructureById(id: number, amount: number): boolean {
    const idx = this.structures.findIndex((s) => s.id === id);
    if (idx === -1) return false;
    const s = this.structures[idx];
    s.hp -= amount;
    if (s.hp <= 0) {
      this.scene.remove(s.mesh);
      const col = this.world.getCollider(s.colliderHandle);
      if (col) this.world.removeCollider(col, true);
      const body = this.world.getRigidBody(s.rigidBodyHandle);
      if (body) this.world.removeRigidBody(body);
      this.occupiedKeys.delete(s.key);
      this.solidMeshes = this.solidMeshes.filter((m) => m.userData.structureId !== id);
      this.structures.splice(idx, 1);
      return true;
    }
    const ratio = 0.72 + 0.28 * (s.hp / s.maxHp);
    s.mesh.scale.setScalar(ratio);
    return false;
  }

  public setStructureHpByKey(key: string, hp: number): void {
    const s = this.structures.find((st) => st.key === key);
    if (!s) return;
    s.hp = hp;
    const ratio = 0.72 + 0.28 * Math.max(0.1, s.hp / s.maxHp);
    s.mesh.scale.setScalar(ratio);
  }

  public removeStructureByKey(key: string): void {
    const idx = this.structures.findIndex((st) => st.key === key);
    if (idx === -1) return;
    const s = this.structures[idx];
    this.scene.remove(s.mesh);
    const col = this.world.getCollider(s.colliderHandle);
    if (col) this.world.removeCollider(col, true);
    const body = this.world.getRigidBody(s.rigidBodyHandle);
    if (body) this.world.removeRigidBody(body);
    this.occupiedKeys.delete(s.key);
    this.solidMeshes = this.solidMeshes.filter((m) => m.userData.structureId !== s.id);
    this.structures.splice(idx, 1);
  }

  public update(dt: number): void {
    for (const s of this.structures) {
      if (s.animScale < 1) {
        s.animScale = Math.min(1, s.animScale + dt * 9.5);
        s.mesh.scale.set(1, s.animScale, 1);
      }
    }
  }
}
