import * as THREE from 'three';
import {
  AmmoType,
  ConsumableType,
  InventorySlot,
  MaterialType,
  Rarity,
  WeaponStats,
} from '../types';
import {
  CONSUMABLES_CATALOG,
  createWeapon,
  RARITY_COLORS,
  rollRandomConsumable,
  rollRandomRarity,
  rollRandomWeaponCategory,
} from './ItemDatabase';
import { createWeaponMesh } from '../combat/WeaponModels';
import { Terrain } from '../world/Terrain';

export interface WorldChest {
  id: number;
  chestIndex: number;
  position: THREE.Vector3;
  group: THREE.Group;
  lidGroup: THREE.Group;
  glowMesh: THREE.Mesh;
  opened: boolean;
  openProgress: number;
}

export interface WorldLootItem {
  id: number;
  kind: 'weapon' | 'consumable' | 'ammo' | 'material';
  position: THREE.Vector3;
  group: THREE.Group;
  rarity: Rarity;
  weapon?: WeaponStats;
  ammoInMag?: number;
  consumable?: ConsumableType;
  count?: number;
  ammoType?: AmmoType;
  materialType?: MaterialType;
  label: string;
  collected: boolean;
}

export interface SupplyDrop {
  id: number;
  position: THREE.Vector3;
  targetY: number;
  landed: boolean;
  opened: boolean;
  group: THREE.Group;
  chuteGroup: THREE.Group;
}

export class LootManager {
  public chests: WorldChest[] = [];
  public lootItems: WorldLootItem[] = [];
  public supplyDrops: SupplyDrop[] = [];

  private root = new THREE.Group();
  private scene: THREE.Scene;
  private terrain: Terrain;
  private nextId = 1;

  private rng: () => number = Math.random;
  private matchSeed = 0;

  constructor(scene: THREE.Scene, terrain: Terrain) {
    this.scene = scene;
    this.terrain = terrain;
    this.scene.add(this.root);
  }

  private makeSeededRng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  public clear(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.chests = [];
    this.lootItems = [];
    this.supplyDrops = [];
    this.nextId = 1;
  }

  public populateWorld(
    chestPositions: THREE.Vector3[],
    groundLootPositions: THREE.Vector3[],
    seed?: number
  ): void {
    this.clear();
    this.matchSeed = seed ?? Math.floor(Math.random() * 1_000_000_000);
    this.rng = seed !== undefined ? this.makeSeededRng(seed) : Math.random;

    chestPositions.forEach((pos, idx) => {
      this.spawnChest(pos, idx);
    });

    // Spawn floor loot at POI spots + scattered across island
    for (const pos of groundLootPositions) {
      this.spawnRandomGroundLoot(pos);
    }

    for (let i = 0; i < 42; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 18 + Math.sqrt(this.rng()) * 225;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = this.terrain.getHeightAt(x, z);
      if (y > 1.5) {
        this.spawnRandomGroundLoot(new THREE.Vector3(x, y + 0.05, z));
      }
    }
  }

  private spawnChest(pos: THREE.Vector3, chestIndex: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.72, metalness: 0.1 });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.28,
      metalness: 0.85,
      emissive: 0xd97706,
      emissiveIntensity: 0.25,
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.55, 0.78), woodMat);
    base.position.y = 0.275;
    base.castShadow = true;
    const strapL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.82), goldMat);
    strapL.position.set(-0.36, 0.28, 0);
    const strapR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.58, 0.82), goldMat);
    strapR.position.set(0.36, 0.28, 0);

    const lidGroup = new THREE.Group();
    lidGroup.position.set(0, 0.55, -0.39);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.24, 0.8), goldMat);
    lid.position.set(0, 0.12, 0.39);
    lidGroup.add(lid);

    const glowMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.88, 20),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      })
    );
    glowMesh.rotation.x = -Math.PI / 2;
    glowMesh.position.y = 0.04;

    group.add(base, strapL, strapR, lidGroup, glowMesh);
    this.root.add(group);

    this.chests.push({
      id: this.nextId++,
      chestIndex,
      position: pos.clone(),
      group,
      lidGroup,
      glowMesh,
      opened: false,
      openProgress: 0,
    });
  }

  public openChest(chest: WorldChest): void {
    if (chest.opened) return;
    chest.opened = true;
    chest.glowMesh.visible = false;

    const chestRng = this.makeSeededRng(this.matchSeed + chest.chestIndex * 7919 + 13);
    const cats: ('assault_rifle' | 'shotgun' | 'smg' | 'pistol' | 'sniper' | 'energy' | 'rocket')[] = [
      'assault_rifle',
      'assault_rifle',
      'shotgun',
      'shotgun',
      'smg',
      'smg',
      'pistol',
      'sniper',
      'energy',
      'rocket',
    ];
    const rarities: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
    const rr = chestRng();
    const r =
      rr < 0.34 ? rarities[0] : rr < 0.62 ? rarities[1] : rr < 0.82 ? rarities[2] : rr < 0.93 ? rarities[3] : rr < 0.985 ? rarities[4] : rarities[5];
    const cat = cats[Math.floor(chestRng() * cats.length)];
    const weapon = createWeapon(cat, r);
    const offset1 = new THREE.Vector3((chestRng() - 0.5) * 1.4, 0, 1.15);
    this.spawnWeaponLoot(chest.position.clone().add(offset1), weapon);

    const consList: ConsumableType[] = ['bandages', 'mini_shield', 'shield_potion', 'medkit', 'energy_surge'];
    const cons = consList[Math.floor(chestRng() * consList.length)];
    const offset2 = new THREE.Vector3((chestRng() - 0.5) * 1.4 - 0.6, 0, 1.25);
    this.spawnConsumableLoot(chest.position.clone().add(offset2), cons, cons === 'bandages' ? 3 : 1);

    const mats: MaterialType[] = ['wood', 'stone', 'metal'];
    const mat = mats[Math.floor(chestRng() * mats.length)];
    this.spawnMaterialLoot(chest.position.clone().add(new THREE.Vector3(0.7, 0, 1.2)), mat, 30);
  }

  public openChestByIndex(chestIndex: number): void {
    const chest = this.chests.find((c) => c.chestIndex === chestIndex);
    if (chest && !chest.opened) {
      this.openChest(chest);
    }
  }

  public removeLootByIndex(lootId: number): void {
    const item = this.lootItems.find((l) => l.id === lootId);
    if (item && !item.collected) {
      this.removeLootItem(item);
    }
  }

  public openSupplyDropById(dropId: number): void {
    const drop = this.supplyDrops.find((d) => d.id === dropId);
    if (drop && !drop.opened) {
      drop.landed = true;
      this.openSupplyDrop(drop);
    }
  }

  public spawnSupplyDrop(x: number, z: number, forcedId?: number): void {
    if (forcedId !== undefined && this.supplyDrops.some((d) => d.id === forcedId)) return;
    const targetY = this.terrain.getHeightAt(x, z) + 0.05;
    const startY = targetY + 85;

    const group = new THREE.Group();
    group.position.set(x, startY, z);

    const crateMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4, metalness: 0.5 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.8, emissive: 0xf59e0b, emissiveIntensity: 0.35 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 1.7), crateMat);
    crate.position.y = 0.75;
    crate.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.32, 1.76), trimMat);
    band.position.y = 0.75;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 45, 10),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22 })
    );
    beacon.position.y = 22.5;
    group.add(crate, band, beacon);

    const chuteGroup = new THREE.Group();
    chuteGroup.position.y = 3.6;
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      new THREE.MeshStandardMaterial({ color: 0xf97316, side: THREE.DoubleSide, roughness: 0.7 })
    );
    chuteGroup.add(canopy);
    group.add(chuteGroup);

    this.root.add(group);
    this.supplyDrops.push({
      id: forcedId ?? this.nextId++,
      position: group.position.clone(),
      targetY,
      landed: false,
      opened: false,
      group,
      chuteGroup,
    });
  }

  public openSupplyDrop(drop: SupplyDrop): void {
    if (drop.opened || !drop.landed) return;
    drop.opened = true;
    drop.group.visible = false;
    const weapon = createWeapon(rollRandomWeaponCategory(), rollRandomRarity(true));
    this.spawnWeaponLoot(drop.position.clone().add(new THREE.Vector3(-0.8, 0, 0.8)), weapon);
    this.spawnConsumableLoot(drop.position.clone().add(new THREE.Vector3(0.8, 0, 0.8)), 'medkit', 1);
    this.spawnConsumableLoot(drop.position.clone().add(new THREE.Vector3(0, 0, -0.9)), 'shield_potion', 2);
  }

  private spawnRandomGroundLoot(pos: THREE.Vector3): void {
    const roll = this.rng();
    if (roll < 0.55) {
      const cats: ('assault_rifle' | 'shotgun' | 'smg' | 'pistol' | 'sniper' | 'energy' | 'rocket')[] = [
        'assault_rifle',
        'assault_rifle',
        'shotgun',
        'shotgun',
        'smg',
        'smg',
        'pistol',
        'sniper',
        'energy',
        'rocket',
      ];
      const rarities: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
      const rr = this.rng();
      const r =
        rr < 0.34 ? rarities[0] : rr < 0.62 ? rarities[1] : rr < 0.82 ? rarities[2] : rr < 0.93 ? rarities[3] : rr < 0.985 ? rarities[4] : rarities[5];
      const w = createWeapon(cats[Math.floor(this.rng() * cats.length)], r);
      this.spawnWeaponLoot(pos, w);
    } else if (roll < 0.88) {
      const list: ConsumableType[] = ['bandages', 'bandages', 'mini_shield', 'mini_shield', 'shield_potion', 'medkit', 'energy_surge'];
      const c = list[Math.floor(this.rng() * list.length)];
      this.spawnConsumableLoot(pos, c, c === 'bandages' ? 3 : c === 'mini_shield' ? 2 : 1);
    } else {
      const ammos: AmmoType[] = ['medium', 'shells', 'light', 'heavy', 'energy'];
      const a = ammos[Math.floor(this.rng() * ammos.length)];
      this.spawnAmmoLoot(pos, a, 24);
    }
  }

  public spawnWeaponLoot(pos: THREE.Vector3, weapon: WeaponStats, ammoInMag?: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    const mesh = createWeaponMesh(weapon.category, weapon.rarity);
    mesh.position.y = 0.55;
    mesh.scale.setScalar(1.35);

    const ring = this.createRarityRing(weapon.rarity);
    group.add(mesh, ring);
    this.root.add(group);

    this.lootItems.push({
      id: this.nextId++,
      kind: 'weapon',
      position: pos.clone(),
      group,
      rarity: weapon.rarity,
      weapon,
      ammoInMag: ammoInMag ?? weapon.magSize,
      label: weapon.name,
      collected: false,
    });
  }

  public spawnConsumableLoot(pos: THREE.Vector3, type: ConsumableType, count = 1): void {
    const def = CONSUMABLES_CATALOG[type];
    const group = new THREE.Group();
    group.position.copy(pos);

    const color =
      type === 'medkit' ? 0xef4444 :
      type === 'bandages' ? 0xf8fafc :
      type === 'energy_surge' ? 0xf59e0b : 0x38bdf8;

    const mesh = new THREE.Mesh(
      type === 'shield_potion' || type === 'mini_shield'
        ? new THREE.CylinderGeometry(0.18, 0.22, 0.45, 10)
        : new THREE.BoxGeometry(0.45, 0.28, 0.34),
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.25,
        metalness: 0.2,
        emissive: color,
        emissiveIntensity: 0.25,
      })
    );
    mesh.position.y = 0.5;
    const ring = this.createRarityRing(def.rarity);
    group.add(mesh, ring);
    this.root.add(group);

    this.lootItems.push({
      id: this.nextId++,
      kind: 'consumable',
      position: pos.clone(),
      group,
      rarity: def.rarity,
      consumable: type,
      count,
      label: `${def.name}${count > 1 ? ` x${count}` : ''}`,
      collected: false,
    });
  }

  public spawnAmmoLoot(pos: THREE.Vector3, ammoType: AmmoType, count: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.26, 0.3),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.5 })
    );
    box.position.y = 0.42;
    const ring = this.createRarityRing('uncommon');
    group.add(box, ring);
    this.root.add(group);

    this.lootItems.push({
      id: this.nextId++,
      kind: 'ammo',
      position: pos.clone(),
      group,
      rarity: 'uncommon',
      ammoType,
      count,
      label: `${ammoType.toUpperCase()} AMMO x${count}`,
      collected: false,
    });
  }

  public spawnMaterialLoot(pos: THREE.Vector3, mat: MaterialType, count: number): void {
    const group = new THREE.Group();
    group.position.copy(pos);
    const color = mat === 'wood' ? 0x92400e : mat === 'stone' ? 0x64748b : 0x94a3b8;
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.32, 0.46),
      new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: mat === 'metal' ? 0.8 : 0.1 })
    );
    block.position.y = 0.42;
    const ring = this.createRarityRing('common');
    group.add(block, ring);
    this.root.add(group);

    this.lootItems.push({
      id: this.nextId++,
      kind: 'material',
      position: pos.clone(),
      group,
      rarity: 'common',
      materialType: mat,
      count,
      label: `${mat.toUpperCase()} +${count}`,
      collected: false,
    });
  }

  public dropSlotAsLoot(pos: THREE.Vector3, slot: InventorySlot): void {
    if (slot.kind === 'weapon' && slot.weapon) {
      this.spawnWeaponLoot(pos, slot.weapon, slot.ammoInMag);
    } else if (slot.kind === 'consumable' && slot.consumable) {
      this.spawnConsumableLoot(pos, slot.consumable.id, slot.count ?? 1);
    }
  }

  private createRarityRing(rarity: Rarity): THREE.Mesh {
    const col = RARITY_COLORS[rarity].num;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 18),
      new THREE.MeshBasicMaterial({
        color: col,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    return ring;
  }

  public removeLootItem(item: WorldLootItem): void {
    item.collected = true;
    item.group.visible = false;
    this.root.remove(item.group);
  }

  public update(dt: number, elapsed: number): void {
    for (const chest of this.chests) {
      if (chest.opened && chest.openProgress < 1) {
        chest.openProgress = Math.min(1, chest.openProgress + dt * 4.5);
        chest.lidGroup.rotation.x = -chest.openProgress * 1.45;
      } else if (!chest.opened) {
        chest.glowMesh.rotation.z = elapsed * 1.2;
      }
    }

    for (const item of this.lootItems) {
      if (item.collected) continue;
      const child = item.group.children[0];
      if (child) {
        child.rotation.y = elapsed * 1.6 + item.id;
        child.position.y = 0.5 + Math.sin(elapsed * 2.8 + item.id) * 0.1;
      }
    }

    for (const drop of this.supplyDrops) {
      if (drop.opened || drop.landed) continue;
      drop.position.y -= 10.5 * dt;
      if (drop.position.y <= drop.targetY) {
        drop.position.y = drop.targetY;
        drop.landed = true;
        drop.chuteGroup.visible = false;
      }
      drop.group.position.copy(drop.position);
    }
  }
}
