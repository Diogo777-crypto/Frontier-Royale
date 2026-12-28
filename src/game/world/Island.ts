import * as THREE from 'three';
import type RAPIER_TYPE from '@dimforge/rapier3d-compat';
import { MaterialType } from '../types';
import { Terrain, TERRAIN_SEGMENTS, TERRAIN_SIZE } from './Terrain';
import { createGridSurfaceTexture } from '../core/SceneManager';
import {
  buildChristmasZone,
  CHRISTMAS_CENTER_X,
  CHRISTMAS_CENTER_Z,
  ChristmasZoneHandle,
} from './ChristmasZone';

export interface StaticBoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface HarvestableNode {
  id: number;
  meshType: 'pine' | 'oak' | 'rock' | 'barrel';
  instanceIndex: number;
  material: MaterialType;
  position: THREE.Vector3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
  baseMatrix: THREE.Matrix4;
  colliderHandle?: number;
}

export class Island {
  public root = new THREE.Group();
  public solidMeshes: THREE.Object3D[] = [];
  public staticBoxes: StaticBoxCollider[] = [];
  public harvestables: HarvestableNode[] = [];
  public chestPositions: THREE.Vector3[] = [];
  public groundLootPositions: THREE.Vector3[] = [];
  public vehicleSpawns: { pos: THREE.Vector3; yaw: number; type: 'offroad' | 'sports' | 'buggy' | 'motorbike' }[] = [];

  private pineTrunks!: THREE.InstancedMesh;
  private pineCrownsA!: THREE.InstancedMesh;
  private pineCrownsB!: THREE.InstancedMesh;
  private oakTrunks!: THREE.InstancedMesh;
  private oakCrowns!: THREE.InstancedMesh;
  private rocksMesh!: THREE.InstancedMesh;
  private barrelsMesh!: THREE.InstancedMesh;

  private world: RAPIER_TYPE.World;
  private RAPIER: typeof RAPIER_TYPE;
  private terrain: Terrain;
  private christmasZone: ChristmasZoneHandle | null = null;

  constructor(
    scene: THREE.Scene,
    world: RAPIER_TYPE.World,
    RAPIER: typeof RAPIER_TYPE,
    terrain: Terrain,
    maxAnisotropy: number
  ) {
    this.world = world;
    this.RAPIER = RAPIER;
    this.terrain = terrain;

    this.root.add(terrain.mesh);
    this.solidMeshes.push(terrain.mesh);

    this.buildTerrainCollider();
    this.buildRoadsAndBridges(maxAnisotropy);
    this.buildFrozenLake();
    this.buildAllPois(maxAnisotropy);
    this.buildFoliageAndHarvestables();
    this.registerVehicleSpawns();

    scene.add(this.root);
  }

  private buildTerrainCollider(): void {
    const RAPIER = this.RAPIER;
    const nrows = TERRAIN_SEGMENTS + 1;
    const ncols = TERRAIN_SEGMENTS + 1;
    // Rapier Heightfield expects column-major heights for (row, col) matching X/Z
    const heights = new Float32Array(nrows * ncols);
    for (let xIdx = 0; xIdx < ncols; xIdx++) {
      for (let zIdx = 0; zIdx < nrows; zIdx++) {
        const vx = -TERRAIN_SIZE / 2 + (xIdx / TERRAIN_SEGMENTS) * TERRAIN_SIZE;
        const vz = -TERRAIN_SIZE / 2 + (zIdx / TERRAIN_SEGMENTS) * TERRAIN_SIZE;
        heights[xIdx * nrows + zIdx] = Terrain.computeHeightAt(vx, vz);
      }
    }
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const collider = RAPIER.ColliderDesc.heightfield(
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS,
      heights,
      new RAPIER.Vector3(TERRAIN_SIZE, 1.0, TERRAIN_SIZE)
    );
    this.world.createCollider(collider, body);
  }

  private addStaticBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    castShadow = true
  ): THREE.Mesh {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.solidMeshes.push(mesh);

    this.staticBoxes.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y - h / 2,
      maxY: y + h / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });

    const body = this.world.createRigidBody(this.RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z));
    this.world.createCollider(this.RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), body);
    return mesh;
  }

  /**
   * Builds an enterable multi-part building with doorway, roof, corner trim, and interior chest/loot spot
   */
  private buildEnterableStructure(opts: {
    cx: number;
    cz: number;
    width: number;
    depth: number;
    height: number;
    wallColor: number;
    trimColor: number;
    roofColor: number;
    doorSide?: 'north' | 'south' | 'east' | 'west';
    floors?: number;
    addChest?: boolean;
  }): void {
    const baseY = this.terrain.getHeightAt(opts.cx, opts.cz);
    const floors = opts.floors ?? 1;
    const wallThick = 0.45;
    const doorWidth = 2.6;

    const wallMat = new THREE.MeshStandardMaterial({
      color: opts.wallColor,
      roughness: 0.78,
      metalness: 0.08,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: opts.trimColor,
      roughness: 0.42,
      metalness: 0.35,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: opts.roofColor,
      roughness: 0.65,
      metalness: 0.15,
    });

    // Foundation slab slightly embedded into terrain so nothing floats on slopes
    this.addStaticBox(
      opts.cx,
      baseY - 0.5,
      opts.cz,
      opts.width + 0.6,
      1.4,
      opts.depth + 0.6,
      trimMat,
      false
    );

    const floorY = baseY + 0.22;
    const totalH = opts.height * floors;

    for (let f = 0; f < floors; f++) {
      const fy = floorY + f * opts.height;
      const midY = fy + opts.height / 2;

      // Upper floor slab with stairwell opening
      if (f > 0) {
        this.addStaticBox(
          opts.cx - opts.width * 0.15,
          fy,
          opts.cz,
          opts.width * 0.68,
          0.3,
          opts.depth - 0.6,
          trimMat
        );
      }

      const doorSide = f === 0 ? (opts.doorSide ?? 'south') : 'none';

      // North wall (-Z)
      if (doorSide === 'north') {
        const segW = (opts.width - doorWidth) / 2;
        this.addStaticBox(opts.cx - (doorWidth / 2 + segW / 2), midY, opts.cz - opts.depth / 2, segW, opts.height, wallThick, wallMat);
        this.addStaticBox(opts.cx + (doorWidth / 2 + segW / 2), midY, opts.cz - opts.depth / 2, segW, opts.height, wallThick, wallMat);
        this.addStaticBox(opts.cx, fy + opts.height - 0.55, opts.cz - opts.depth / 2, doorWidth, 1.1, wallThick, trimMat);
      } else {
        this.addStaticBox(opts.cx, midY, opts.cz - opts.depth / 2, opts.width, opts.height, wallThick, wallMat);
      }

      // South wall (+Z)
      if (doorSide === 'south') {
        const segW = (opts.width - doorWidth) / 2;
        this.addStaticBox(opts.cx - (doorWidth / 2 + segW / 2), midY, opts.cz + opts.depth / 2, segW, opts.height, wallThick, wallMat);
        this.addStaticBox(opts.cx + (doorWidth / 2 + segW / 2), midY, opts.cz + opts.depth / 2, segW, opts.height, wallThick, wallMat);
        this.addStaticBox(opts.cx, fy + opts.height - 0.55, opts.cz + opts.depth / 2, doorWidth, 1.1, wallThick, trimMat);
      } else {
        this.addStaticBox(opts.cx, midY, opts.cz + opts.depth / 2, opts.width, opts.height, wallThick, wallMat);
      }

      // West wall (-X)
      if (doorSide === 'west') {
        const segD = (opts.depth - doorWidth) / 2;
        this.addStaticBox(opts.cx - opts.width / 2, midY, opts.cz - (doorWidth / 2 + segD / 2), wallThick, opts.height, segD, wallMat);
        this.addStaticBox(opts.cx - opts.width / 2, midY, opts.cz + (doorWidth / 2 + segD / 2), wallThick, opts.height, segD, wallMat);
        this.addStaticBox(opts.cx - opts.width / 2, fy + opts.height - 0.55, opts.cz, wallThick, 1.1, doorWidth, trimMat);
      } else {
        this.addStaticBox(opts.cx - opts.width / 2, midY, opts.cz, wallThick, opts.height, opts.depth, wallMat);
      }

      // East wall (+X)
      if (doorSide === 'east') {
        const segD = (opts.depth - doorWidth) / 2;
        this.addStaticBox(opts.cx + opts.width / 2, midY, opts.cz - (doorWidth / 2 + segD / 2), wallThick, opts.height, segD, wallMat);
        this.addStaticBox(opts.cx + opts.width / 2, midY, opts.cz + (doorWidth / 2 + segD / 2), wallThick, opts.height, segD, wallMat);
        this.addStaticBox(opts.cx + opts.width / 2, fy + opts.height - 0.55, opts.cz, wallThick, 1.1, doorWidth, trimMat);
      } else {
        this.addStaticBox(opts.cx + opts.width / 2, midY, opts.cz, wallThick, opts.height, opts.depth, wallMat);
      }
    }

    // Roof + parapet accents
    const roofY = floorY + totalH + 0.2;
    this.addStaticBox(opts.cx, roofY, opts.cz, opts.width + 0.8, 0.45, opts.depth + 0.8, roofMat);

    // Decorative corner pillars (accent detail)
    const corners = [
      [-opts.width / 2, -opts.depth / 2],
      [opts.width / 2, -opts.depth / 2],
      [-opts.width / 2, opts.depth / 2],
      [opts.width / 2, opts.depth / 2],
    ];
    for (const [dx, dz] of corners) {
      const colMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, totalH + 0.5, 0.65),
        trimMat
      );
      colMesh.position.set(opts.cx + dx, floorY + totalH / 2, opts.cz + dz);
      colMesh.castShadow = true;
      this.root.add(colMesh);
    }

    if (opts.addChest) {
      this.chestPositions.push(new THREE.Vector3(opts.cx, floorY + 0.05, opts.cz));
    }
    this.groundLootPositions.push(
      new THREE.Vector3(opts.cx + 2.2, floorY + 0.05, opts.cz - 1.5)
    );
  }

  private buildRoadsAndBridges(maxAnisotropy: number): void {
    const roadTex = createGridSurfaceTexture('#334155', '#94a3b8', 256, 2);
    roadTex.repeat.set(1, 18);
    roadTex.anisotropy = maxAnisotropy;

    const roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.85,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Main north-south avenue through Solar City
    const addRoadSegment = (x: number, z: number, len: number, width: number, yaw: number) => {
      const steps = Math.max(4, Math.floor(len / 8));
      const stepLen = len / steps;
      for (let i = 0; i < steps; i++) {
        const t = -len / 2 + (i + 0.5) * stepLen;
        const px = x + Math.sin(yaw) * t;
        const pz = z + Math.cos(yaw) * t;
        const py = this.terrain.getHeightAt(px, pz) + 0.08;
        if (py < 0.8) continue;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(width, 0.14, stepLen + 0.5), roadMat);
        seg.position.set(px, py, pz);
        seg.rotation.y = yaw;
        seg.receiveShadow = true;
        this.root.add(seg);
      }
    };

    addRoadSegment(0, 45, 130, 8, 0);
    addRoadSegment(0, 45, 130, 8, Math.PI / 2);
    addRoadSegment(0, 140, 62, 7.5, 0); // Festive avenue connecting Solar City south to Vila Natal
    addRoadSegment(75, 100, 120, 6.5, 0.72);
    addRoadSegment(-72, 100, 110, 6.5, -0.68);

    // Wooden river bridge connecting Solar City to Misty Forest
    const bridgeMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.7 });
    const bridgeX = -52;
    const bridgeZ = 18;
    const bridgeY = 1.95;
    this.addStaticBox(bridgeX, bridgeY, bridgeZ, 26, 0.45, 6.2, bridgeMat);
    this.addStaticBox(bridgeX, bridgeY + 0.75, bridgeZ - 2.9, 26, 0.85, 0.3, railMat);
    this.addStaticBox(bridgeX, bridgeY + 0.75, bridgeZ + 2.9, 26, 0.85, 0.3, railMat);
  }

  private buildFrozenLake(): void {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      roughness: 0.12,
      metalness: 0.25,
    });
    const lake = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 0.4, 32), iceMat);
    lake.position.set(-60, 4.45, -150);
    lake.receiveShadow = true;
    this.root.add(lake);
  }

  private buildAllPois(maxAnisotropy: number): void {
    // 1. SOLAR CITY (0, 45) — colorful modern urban hub
    this.buildEnterableStructure({ cx: -18, cz: 25, width: 12, depth: 12, height: 4.5, floors: 2, wallColor: 0xfef3c7, trimColor: 0xd97706, roofColor: 0x0ea5e9, doorSide: 'east', addChest: true });
    this.buildEnterableStructure({ cx: 18, cz: 25, width: 13, depth: 11, height: 4.5, floors: 2, wallColor: 0xe0f2fe, trimColor: 0x0284c7, roofColor: 0xf59e0b, doorSide: 'west', addChest: true });
    this.buildEnterableStructure({ cx: -18, cz: 66, width: 11, depth: 13, height: 4.4, floors: 1, wallColor: 0xfce7f3, trimColor: 0xdb2777, roofColor: 0x334155, doorSide: 'east', addChest: true });
    this.buildEnterableStructure({ cx: 19, cz: 66, width: 14, depth: 12, height: 4.6, floors: 2, wallColor: 0xdcfce7, trimColor: 0x059669, roofColor: 0x1e293b, doorSide: 'north', addChest: true });
    // Central Solar Plaza monument
    const plazaY = this.terrain.getHeightAt(0, 45);
    const solarPanelMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.7, roughness: 0.2 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.28 });
    this.addStaticBox(0, plazaY + 2.2, 45, 2.2, 4.4, 2.2, steelMat);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(6, 0.2, 4), solarPanelMat);
    panel.position.set(0, plazaY + 4.8, 45);
    panel.rotation.x = 0.35;
    this.root.add(panel);
    this.chestPositions.push(new THREE.Vector3(0, plazaY + 0.1, 49));

    // 2. MISTY FOREST (-145, -15) — wooden cabins
    this.buildEnterableStructure({ cx: -145, cz: -15, width: 10, depth: 9, height: 3.8, wallColor: 0x92400e, trimColor: 0x451a03, roofColor: 0x14532d, doorSide: 'east', addChest: true });
    this.buildEnterableStructure({ cx: -168, cz: -42, width: 9, depth: 9, height: 3.8, wallColor: 0x78350f, trimColor: 0x292524, roofColor: 0x166534, doorSide: 'south', addChest: true });
    this.buildEnterableStructure({ cx: -122, cz: 18, width: 10, depth: 8, height: 3.8, wallColor: 0xa16207, trimColor: 0x422006, roofColor: 0x365314, doorSide: 'west', addChest: true });

    // 3. IRONWORKS (150, 15) — industrial warehouses & gantries
    this.buildEnterableStructure({ cx: 145, cz: 15, width: 18, depth: 14, height: 5.5, wallColor: 0x475569, trimColor: 0xf97316, roofColor: 0x1e293b, doorSide: 'west', addChest: true });
    this.buildEnterableStructure({ cx: 168, cz: -15, width: 14, depth: 12, height: 5.0, wallColor: 0x57534e, trimColor: 0xeab308, roofColor: 0x27272a, doorSide: 'south', addChest: true });
    const iwY = this.terrain.getHeightAt(130, 35);
    this.addStaticBox(130, iwY + 3, 35, 6, 6, 6, steelMat);
    this.chestPositions.push(new THREE.Vector3(130, iwY + 6.1, 35));

    // 4. FROST RIDGE (-25, -180) — alpine outpost & watchtower
    this.buildEnterableStructure({ cx: -25, cz: -175, width: 12, depth: 11, height: 4.2, wallColor: 0xcbd5e1, trimColor: 0x0284c7, roofColor: 0x0f172a, doorSide: 'south', addChest: true });
    this.buildEnterableStructure({ cx: -55, cz: -195, width: 9, depth: 9, height: 4.0, wallColor: 0x94a3b8, trimColor: 0x38bdf8, roofColor: 0x1e293b, doorSide: 'east', addChest: true });

    // 5. CRYSTAL BAY (-145, 155) — coastal pier, boathouse, offshore loot island
    this.buildEnterableStructure({ cx: -140, cz: 145, width: 11, depth: 9, height: 4.0, wallColor: 0xfef9c3, trimColor: 0x06b6d4, roofColor: 0x0e7490, doorSide: 'south', addChest: true });
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x9a6b3f, roughness: 0.85 });
    this.addStaticBox(-162, 1.35, 178, 5, 0.4, 28, dockMat);
    this.chestPositions.push(new THREE.Vector3(-162, 1.6, 189));
    // Small offshore island chest
    const smallY = this.terrain.getHeightAt(-225, 225);
    this.chestPositions.push(new THREE.Vector3(-225, smallY + 0.1, 225));

    // 6. SKYLAB (135, -145) — futuristic high-tech research complex
    const labTex = createGridSurfaceTexture('#1e293b', '#38bdf8', 256, 4);
    labTex.anisotropy = maxAnisotropy;
    const labMat = new THREE.MeshStandardMaterial({ map: labTex, roughness: 0.35, metalness: 0.65 });
    this.buildEnterableStructure({ cx: 135, cz: -145, width: 16, depth: 16, height: 5.0, floors: 2, wallColor: 0xe2e8f0, trimColor: 0x7c3aed, roofColor: 0x0f172a, doorSide: 'south', addChest: true });
    const skyY = this.terrain.getHeightAt(156, -135);
    this.addStaticBox(156, skyY + 0.5, -135, 12, 1.0, 12, labMat);
    // Futuristic radar dish
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.4, roughness: 0.2, transparent: true, opacity: 0.72 })
    );
    dome.position.set(135, this.terrain.getHeightAt(135, -145) + 10.5, -145);
    this.root.add(dome);
    this.chestPositions.push(new THREE.Vector3(156, skyY + 1.1, -135));

    // 7. OLD TOWN (115, 150) — village cottages & stone bell tower
    this.buildEnterableStructure({ cx: 105, cz: 140, width: 9, depth: 9, height: 4.0, wallColor: 0xfde68a, trimColor: 0x9a3412, roofColor: 0xb91c1c, doorSide: 'east', addChest: true });
    this.buildEnterableStructure({ cx: 128, cz: 158, width: 10, depth: 9, height: 4.0, wallColor: 0xfed7aa, trimColor: 0x7c2d12, roofColor: 0x991b1b, doorSide: 'west', addChest: true });
    this.buildEnterableStructure({ cx: 115, cz: 166, width: 8, depth: 8, height: 7.5, wallColor: 0xd6d3d1, trimColor: 0x57534e, roofColor: 0x7f1d1d, doorSide: 'north', addChest: true });

    // 8. VILA NATAL (0, 195) — festive Christmas village with giant tree, gifts, cabins, sleigh & snowfall
    this.christmasZone = buildChristmasZone(
      {
        root: this.root,
        solidMeshes: this.solidMeshes,
        staticBoxes: this.staticBoxes,
        chestPositions: this.chestPositions,
        groundLootPositions: this.groundLootPositions,
        world: this.world,
        RAPIER: this.RAPIER,
        terrain: this.terrain,
        maxAnisotropy,
        addStaticBox: (x, y, z, w, h, d, material, castShadow) =>
          this.addStaticBox(x, y, z, w, h, d, material, castShadow),
      },
      (opts) => this.buildEnterableStructure(opts)
    );
  }

  public update(dt: number, elapsed: number): void {
    this.christmasZone?.update(dt, elapsed);
  }

  private buildFoliageAndHarvestables(): void {
    const pineCount = 175;
    const oakCount = 135;
    const rockCount = 115;
    const barrelCount = 70;

    // Composite Pine Tree (3 instanced parts: trunk + 2 foliage tiers)
    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.52, 3.2, 7);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });

    const coneAGeo = new THREE.ConeGeometry(2.3, 4.2, 8);
    coneAGeo.translate(0, 4.3, 0);
    const coneBGeo = new THREE.ConeGeometry(1.7, 3.4, 8);
    coneBGeo.translate(0, 6.4, 0);
    const pineLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });

    this.pineTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pineCount);
    this.pineCrownsA = new THREE.InstancedMesh(coneAGeo, pineLeafMat, pineCount);
    this.pineCrownsB = new THREE.InstancedMesh(coneBGeo, pineLeafMat, pineCount);

    // Composite Oak Tree (trunk + stylized dodecahedron canopy)
    const oakTrunkGeo = new THREE.CylinderGeometry(0.4, 0.65, 3.5, 7);
    oakTrunkGeo.translate(0, 1.75, 0);
    const oakCrownGeo = new THREE.DodecahedronGeometry(2.7, 1);
    oakCrownGeo.translate(0, 5.2, 0);
    const oakLeafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });

    this.oakTrunks = new THREE.InstancedMesh(oakTrunkGeo, trunkMat, oakCount);
    this.oakCrowns = new THREE.InstancedMesh(oakCrownGeo, oakLeafMat, oakCount);

    // Composite Rocks
    const rockGeo = new THREE.DodecahedronGeometry(1.65, 0);
    rockGeo.translate(0, 0.95, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.05 });
    this.rocksMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);

    // Industrial Metal Barrels / Crates
    const barrelGeo = new THREE.CylinderGeometry(0.7, 0.72, 1.65, 10);
    barrelGeo.translate(0, 0.825, 0);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.78 });
    this.barrelsMesh = new THREE.InstancedMesh(barrelGeo, barrelMat, barrelCount);

    const meshes = [
      this.pineTrunks,
      this.pineCrownsA,
      this.pineCrownsB,
      this.oakTrunks,
      this.oakCrowns,
      this.rocksMesh,
      this.barrelsMesh,
    ];
    meshes.forEach((m) => {
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
    });

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let nodeId = 1;

    const isClearOfBuildings = (x: number, z: number, pad = 4): boolean => {
      // Keep central Vila Natal plaza & entrance avenue clear of random foliage
      if (Math.hypot(x - CHRISTMAS_CENTER_X, z - CHRISTMAS_CENTER_Z) < 22) {
        return false;
      }
      if (Math.abs(x - CHRISTMAS_CENTER_X) < 8 && z > 152 && z < 176) {
        return false;
      }
      for (const b of this.staticBoxes) {
        if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
          return false;
        }
      }
      return true;
    };

    const pickIslandPos = (biasX?: number, biasZ?: number, spread?: number): THREE.Vector3 => {
      for (let attempt = 0; attempt < 25; attempt++) {
        let x: number;
        let z: number;
        if (biasX !== undefined && biasZ !== undefined && spread !== undefined) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * spread;
          x = biasX + Math.cos(a) * r;
          z = biasZ + Math.sin(a) * r;
        } else {
          const a = Math.random() * Math.PI * 2;
          const r = 20 + Math.sqrt(Math.random()) * 245;
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
        }
        const y = this.terrain.getHeightAt(x, z);
        if (y > 1.4 && isClearOfBuildings(x, z, 5.5)) {
          return new THREE.Vector3(x, y, z);
        }
      }
      return new THREE.Vector3(45, this.terrain.getHeightAt(45, 0), 0);
    };

    const registerCylinderCollider = (pos: THREE.Vector3, radius: number, height: number): number => {
      const body = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y + height / 2, pos.z)
      );
      const col = this.world.createCollider(
        this.RAPIER.ColliderDesc.cylinder(height / 2, radius),
        body
      );
      return col.handle;
    };

    // Place Pines (heavy in Misty Forest, Frost Ridge, & Vila Natal ring)
    for (let i = 0; i < pineCount; i++) {
      let pos: THREE.Vector3;
      if (i < 65) {
        pos = pickIslandPos(-145, -15, 92);
      } else if (i < 105) {
        pos = pickIslandPos(-25, -170, 95);
      } else if (i < 130) {
        pos = pickIslandPos(CHRISTMAS_CENTER_X, CHRISTMAS_CENTER_Z, 64);
      } else {
        pos = pickIslandPos();
      }
      const s = 0.85 + Math.random() * 0.35;
      dummy.position.copy(pos);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();

      this.pineTrunks.setMatrixAt(i, dummy.matrix);
      this.pineCrownsA.setMatrixAt(i, dummy.matrix);
      this.pineCrownsB.setMatrixAt(i, dummy.matrix);

      const isSnow = pos.z < -115;
      const isChristmas = Math.hypot(pos.x - CHRISTMAS_CENTER_X, pos.z - CHRISTMAS_CENTER_Z) < 68;
      if (isChristmas) {
        color.set('#0f5132').offsetHSL(0, 0, (Math.random() - 0.5) * 0.05);
        this.pineCrownsA.setColorAt(i, color);
        color.set('#e0f2fe').offsetHSL(0, 0, (Math.random() - 0.5) * 0.04);
        this.pineCrownsB.setColorAt(i, color);
      } else {
        color.set(isSnow ? '#bae6fd' : '#15803d').offsetHSL(0, 0, (Math.random() - 0.5) * 0.08);
        this.pineCrownsA.setColorAt(i, color);
        color.offsetHSL(0, 0, 0.05);
        this.pineCrownsB.setColorAt(i, color);
      }

      const handle = registerCylinderCollider(pos, 0.65 * s, 5.0 * s);
      this.harvestables.push({
        id: nodeId++,
        meshType: 'pine',
        instanceIndex: i,
        material: 'wood',
        position: pos.clone(),
        radius: 1.5 * s,
        height: 7.5 * s,
        hp: 100,
        maxHp: 100,
        destroyed: false,
        hitFlash: 0,
        baseMatrix: dummy.matrix.clone(),
        colliderHandle: handle,
      });
    }

    // Place Oaks
    for (let i = 0; i < oakCount; i++) {
      const pos = i < 45 ? pickIslandPos(-145, -15, 95) : pickIslandPos();
      const s = 0.85 + Math.random() * 0.32;
      dummy.position.copy(pos);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();

      this.oakTrunks.setMatrixAt(i, dummy.matrix);
      this.oakCrowns.setMatrixAt(i, dummy.matrix);
      color.set('#22c55e').offsetHSL((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.1);
      this.oakCrowns.setColorAt(i, color);

      const handle = registerCylinderCollider(pos, 0.7 * s, 4.5 * s);
      this.harvestables.push({
        id: nodeId++,
        meshType: 'oak',
        instanceIndex: i,
        material: 'wood',
        position: pos.clone(),
        radius: 1.8 * s,
        height: 6.5 * s,
        hp: 120,
        maxHp: 120,
        destroyed: false,
        hitFlash: 0,
        baseMatrix: dummy.matrix.clone(),
        colliderHandle: handle,
      });
    }

    // Place Rocks
    for (let i = 0; i < rockCount; i++) {
      const pos = pickIslandPos();
      const s = 0.85 + Math.random() * 0.45;
      dummy.position.copy(pos);
      dummy.rotation.set(Math.random() * 0.3, Math.random() * Math.PI * 2, Math.random() * 0.3);
      dummy.scale.set(s * 1.15, s * 0.85, s);
      dummy.updateMatrix();

      this.rocksMesh.setMatrixAt(i, dummy.matrix);
      color.set('#64748b').offsetHSL(0, 0, (Math.random() - 0.5) * 0.14);
      this.rocksMesh.setColorAt(i, color);

      const handle = registerCylinderCollider(pos, 1.45 * s, 2.2 * s);
      this.harvestables.push({
        id: nodeId++,
        meshType: 'rock',
        instanceIndex: i,
        material: 'stone',
        position: pos.clone(),
        radius: 1.75 * s,
        height: 2.3 * s,
        hp: 140,
        maxHp: 140,
        destroyed: false,
        hitFlash: 0,
        baseMatrix: dummy.matrix.clone(),
        colliderHandle: handle,
      });
    }

    // Place Metal Barrels (near Ironworks, Solar City, SkyLab)
    for (let i = 0; i < barrelCount; i++) {
      const pos = i < 35
        ? pickIslandPos(150, 15, 62)
        : i < 55
        ? pickIslandPos(135, -145, 55)
        : pickIslandPos(0, 45, 65);
      const s = 0.9 + Math.random() * 0.2;
      dummy.position.copy(pos);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();

      this.barrelsMesh.setMatrixAt(i, dummy.matrix);
      color.set(i % 3 === 0 ? '#ea580c' : i % 3 === 1 ? '#0284c7' : '#94a3b8');
      this.barrelsMesh.setColorAt(i, color);

      const handle = registerCylinderCollider(pos, 0.78 * s, 1.7 * s);
      this.harvestables.push({
        id: nodeId++,
        meshType: 'barrel',
        instanceIndex: i,
        material: 'metal',
        position: pos.clone(),
        radius: 1.0 * s,
        height: 1.8 * s,
        hp: 80,
        maxHp: 80,
        destroyed: false,
        hitFlash: 0,
        baseMatrix: dummy.matrix.clone(),
        colliderHandle: handle,
      });
    }

    meshes.forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
    });
  }

  public damageHarvestable(node: HarvestableNode, amount: number): { mat: MaterialType; gained: number; destroyed: boolean } {
    if (node.destroyed) return { mat: node.material, gained: 0, destroyed: false };
    node.hp = Math.max(0, node.hp - amount);
    node.hitFlash = 0.14;
    const gained = Math.max(4, Math.round(amount * 0.35));

    if (node.hp <= 0) {
      node.destroyed = true;
      const zeroMat = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
      this.setNodeMatrix(node, zeroMat);
      if (node.colliderHandle !== undefined) {
        const col = this.world.getCollider(node.colliderHandle);
        if (col) this.world.removeCollider(col, true);
        node.colliderHandle = undefined;
      }
      return { mat: node.material, gained: gained + 12, destroyed: true };
    }

    // Slight shrink feedback on hit
    const scaleFactor = 0.85 + 0.15 * (node.hp / node.maxHp);
    const mat = node.baseMatrix.clone().scale(new THREE.Vector3(scaleFactor, scaleFactor, scaleFactor));
    this.setNodeMatrix(node, mat);
    return { mat: node.material, gained, destroyed: false };
  }

  private setNodeMatrix(node: HarvestableNode, mat: THREE.Matrix4): void {
    if (node.meshType === 'pine') {
      this.pineTrunks.setMatrixAt(node.instanceIndex, mat);
      this.pineCrownsA.setMatrixAt(node.instanceIndex, mat);
      this.pineCrownsB.setMatrixAt(node.instanceIndex, mat);
      this.pineTrunks.instanceMatrix.needsUpdate = true;
      this.pineCrownsA.instanceMatrix.needsUpdate = true;
      this.pineCrownsB.instanceMatrix.needsUpdate = true;
    } else if (node.meshType === 'oak') {
      this.oakTrunks.setMatrixAt(node.instanceIndex, mat);
      this.oakCrowns.setMatrixAt(node.instanceIndex, mat);
      this.oakTrunks.instanceMatrix.needsUpdate = true;
      this.oakCrowns.instanceMatrix.needsUpdate = true;
    } else if (node.meshType === 'rock') {
      this.rocksMesh.setMatrixAt(node.instanceIndex, mat);
      this.rocksMesh.instanceMatrix.needsUpdate = true;
    } else if (node.meshType === 'barrel') {
      this.barrelsMesh.setMatrixAt(node.instanceIndex, mat);
      this.barrelsMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private registerVehicleSpawns(): void {
    const spots: { x: number; z: number; yaw: number; type: 'offroad' | 'sports' | 'buggy' | 'motorbike' }[] = [
      { x: 10, z: 12, yaw: 0.2, type: 'sports' },
      { x: -32, z: 58, yaw: 1.4, type: 'offroad' },
      { x: 120, z: 24, yaw: -0.6, type: 'offroad' },
      { x: 118, z: -125, yaw: 0.9, type: 'buggy' },
      { x: -125, z: 132, yaw: 2.1, type: 'buggy' },
      { x: 95, z: 135, yaw: -1.2, type: 'motorbike' },
      { x: -110, z: -30, yaw: 0.4, type: 'motorbike' },
      { x: -10, z: -145, yaw: 2.5, type: 'offroad' },
      { x: 10, z: 152, yaw: 0.0, type: 'buggy' },
    ];
    for (const s of spots) {
      const y = this.terrain.getHeightAt(s.x, s.z);
      this.vehicleSpawns.push({
        pos: new THREE.Vector3(s.x, y + 0.5, s.z),
        yaw: s.yaw,
        type: s.type,
      });
    }
  }
}
