import * as THREE from 'three';
import { SkinDefinition, WeaponStats } from '../types';
import { CharacterModel } from '../player/CharacterModel';
import { SKINS_CATALOG } from '../systems/SaveManager';
import {
  createWeapon,
  rollRandomWeaponCategory,
} from '../inventory/ItemDatabase';
import { Terrain, POIS } from '../world/Terrain';
import { Storm } from '../world/Storm';
import { Island } from '../world/Island';
import { BuildSystem } from '../building/BuildSystem';
import { LootManager } from '../inventory/LootManager';
import { AudioManager } from '../core/AudioManager';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

const BOT_NAMES = [
  'ApexViper',
  'SolarDrift',
  'FrostByte',
  'IronKestrel',
  'NeonLynx',
  'CobaltEcho',
  'StormHawk',
  'SkyLab_07',
  'BayRaider',
  'TimberWolf',
  'NovaStrike',
  'TitanSpark',
  'VanguardX',
  'ZephyrOne',
  'PulseShadow',
  'DeltaRanger',
  'AuroraWing',
  'QuasarFox',
  'CipherBolt',
  'BlazeComet',
  'GlacierFang',
  'VectorAce',
  'CrimsonValk',
  'OrionScout',
  'HyperFalcon',
  'OnyxRaven',
  'RiftRunner',
  'PrismSniper',
  'TerraGolem',
  'EchoSpecter',
  'FluxSentinel',
  'VoltPhoenix',
  'AeroJackal',
  'CinderDrake',
  'VortexKnight',
  'DriftNomad',
  'AstroPanther',
  'KiloSierra',
  'ApexHornet',
  'MirageLynx',
  'PolarCyclone',
  'JadeSerpent',
  'GaleStriker',
  'HaloWarden',
  'RogueMantis',
  'IonTempest',
  'ObsidianOwl',
  'SableCoyote',
  'ZenithWolf',
  'OmegaCobra',
];

export interface BotEntity {
  id: number;
  teamId: number; // 0 = player's team, >0 = enemy teams
  role: 'fighter' | 'medic';
  name: string;
  difficulty: BotDifficulty;
  position: THREE.Vector3;
  yaw: number;
  health: number;
  maxHealth: number;
  shield: number;
  weapon: WeaponStats;
  ammoInMag: number;
  reloadTimer: number;
  fireCooldown: number;
  healTimer: number;
  buildCooldown: number;
  alive: boolean;
  targetPos: THREE.Vector3;
  thinkTimer: number;
  strafeDir: number;
  model: CharacterModel;
  hitBoxMesh: THREE.Mesh;
}

export class BotManager {
  public bots: BotEntity[] = [];
  public botHitMeshes: THREE.Mesh[] = [];
  private isPractice = false;

  private root = new THREE.Group();
  private terrain: Terrain;
  private storm: Storm;
  private island: Island;
  private buildSystem: BuildSystem;
  private lootManager: LootManager;
  private audio: AudioManager;

  private raycaster = new THREE.Raycaster();
  private tempVec = new THREE.Vector3();
  private tempDir = new THREE.Vector3();
  private tempEye = new THREE.Vector3();
  private tempShootDir = new THREE.Vector3();
  private tempTracerEnd = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    terrain: Terrain,
    storm: Storm,
    island: Island,
    buildSystem: BuildSystem,
    lootManager: LootManager,
    audio: AudioManager
  ) {
    this.terrain = terrain;
    this.storm = storm;
    this.island = island;
    this.buildSystem = buildSystem;
    this.lootManager = lootManager;
    this.audio = audio;
    scene.add(this.root);
  }

  public clear(): void {
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.bots = [];
    this.botHitMeshes = [];
  }

  public spawnBots(
    count: number,
    teamSize = 1,
    playerSpawnPos?: THREE.Vector3,
    isPractice = false,
    isSquad10 = false
  ): void {
    this.clear();
    this.isPractice = isPractice;
    const hitGeo = new THREE.BoxGeometry(0.95, 1.85, 0.95);
    hitGeo.translate(0, 0.925, 0);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const alliesCount = Math.max(0, teamSize - 1);

    for (let i = 0; i < count; i++) {
      const isAlly = i < alliesCount;
      const teamId = isAlly ? 0 : Math.floor((i - alliesCount) / teamSize) + 1;
      const role: 'fighter' | 'medic' = isSquad10
        ? isAlly
          ? i < 4
            ? 'fighter'
            : 'medic'
          : (i - alliesCount) % 10 < 5
          ? 'fighter'
          : 'medic'
        : 'fighter';

      const skin: SkinDefinition =
        role === 'medic'
          ? {
              ...SKINS_CATALOG[0],
              primaryColor: isAlly ? '#f8fafc' : '#e2e8f0',
              secondaryColor: isAlly ? '#1e293b' : '#475569',
              accentColor: '#10b981',
              visorColor: isAlly ? '#34d399' : '#fbbf24',
            }
          : isAlly
          ? {
              ...SKINS_CATALOG[0],
              primaryColor: '#0284c7',
              accentColor: '#38bdf8',
              visorColor: '#22d3ee',
            }
          : SKINS_CATALOG[(i + 1) % SKINS_CATALOG.length];

      const model = new CharacterModel(skin);

      let x = 0;
      let z = 0;
      if (isAlly && playerSpawnPos) {
        const a = (i + 1) * 2.1;
        x = playerSpawnPos.x + Math.cos(a) * 5;
        z = playerSpawnPos.z + Math.sin(a) * 5;
      } else if (isPractice) {
        const poi = POIS[i % POIS.length];
        const angle = Math.random() * Math.PI * 2;
        const dist = 12 + Math.random() * 55;
        x = THREE.MathUtils.clamp(poi.x + Math.cos(angle) * dist, -260, 260);
        z = THREE.MathUtils.clamp(poi.z + Math.sin(angle) * dist, -260, 260);
      } else {
        // Golden-angle island-wide drop distribution so 49 bots don't clump on frame 1
        const goldenAngle = i * 2.399963 + Math.random() * 0.35;
        const r = 45 + Math.sqrt((i + 1) / Math.max(1, count)) * 225;
        x = THREE.MathUtils.clamp(Math.cos(goldenAngle) * r, -275, 275);
        z = THREE.MathUtils.clamp(Math.sin(goldenAngle) * r, -275, 275);
      }
      const y = Math.max(0.5, this.terrain.getHeightAt(x, z));

      const weapon = createWeapon(
        rollRandomWeaponCategory(),
        isAlly ? 'rare' : i % 4 === 0 ? 'rare' : i % 2 === 0 ? 'uncommon' : 'common'
      );
      if (role === 'medic') {
        model.setHeldItem('bandage');
      } else {
        model.setHeldItem(weapon.category, weapon.rarity);
      }
      model.root.position.set(x, y, z);

      // Teammate marker ring above head
      if (isAlly) {
        const badge = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.18, 0),
          new THREE.MeshBasicMaterial({ color: role === 'medic' ? 0x10b981 : 0x38bdf8 })
        );
        badge.position.y = 2.25;
        model.root.add(badge);
      }

      const hitBoxMesh = new THREE.Mesh(hitGeo, hitMat);
      const botId = i + 1;
      hitBoxMesh.userData.botId = botId;
      model.root.add(hitBoxMesh);
      this.root.add(model.root);
      if (!isAlly) {
        this.botHitMeshes.push(hitBoxMesh);
      }

      const difficulty: BotDifficulty = isAlly
        ? 'hard'
        : i % 5 === 0
        ? 'hard'
        : i % 2 === 0
        ? 'normal'
        : 'easy';

      const rawName =
        i < BOT_NAMES.length
          ? BOT_NAMES[i]
          : `${BOT_NAMES[i % BOT_NAMES.length]}_${Math.floor(i / BOT_NAMES.length) + 1}`;

      const displayName = isAlly
        ? role === 'medic'
          ? `Medic ${rawName}`
          : `Ally ${rawName}`
        : role === 'medic'
        ? `[MED] ${rawName}`
        : rawName;

      this.bots.push({
        id: botId,
        teamId,
        role,
        name: displayName,
        difficulty,
        position: new THREE.Vector3(x, y, z),
        yaw: Math.random() * Math.PI * 2,
        health: 100,
        maxHealth: 100,
        shield: isPractice ? (difficulty === 'hard' ? 50 : 25) : difficulty === 'hard' ? 100 : 75,
        weapon,
        ammoInMag: weapon.magSize,
        reloadTimer: 0,
        fireCooldown: 0,
        healTimer: 0,
        buildCooldown: 0,
        alive: true,
        targetPos: new THREE.Vector3(x, y, z),
        thinkTimer: Math.random() * 0.5,
        strafeDir: Math.random() < 0.5 ? 1 : -1,
        model,
        hitBoxMesh,
      });
    }
  }

  public getAliveCount(): number {
    let n = 0;
    for (const b of this.bots) if (b.alive) n++;
    return n;
  }

  public getEnemyAliveCount(): number {
    let n = 0;
    for (const b of this.bots) if (b.alive && b.teamId !== 0) n++;
    return n;
  }

  public getTeammates(): {
    id: number;
    name: string;
    x: number;
    z: number;
    health: number;
    alive: boolean;
    role: 'fighter' | 'medic';
  }[] {
    return this.bots
      .filter((b) => b.teamId === 0)
      .map((b) => ({
        id: b.id,
        name: b.name,
        x: b.position.x,
        z: b.position.z,
        health: Math.ceil(b.health),
        alive: b.alive,
        role: b.role,
      }));
  }

  public teleportTeammatesNear(pos: THREE.Vector3): void {
    let idx = 0;
    for (const b of this.bots) {
      if (b.teamId !== 0) continue;
      idx++;
      const angle = idx * 2.1;
      const tx = THREE.MathUtils.clamp(pos.x + Math.cos(angle) * 5, -280, 280);
      const tz = THREE.MathUtils.clamp(pos.z + Math.sin(angle) * 5, -280, 280);
      const ty = Math.max(0.5, this.terrain.getHeightAt(tx, tz));
      b.position.set(tx, ty, tz);
      b.targetPos.copy(b.position);
      b.model.root.position.copy(b.position);
    }
  }

  public damageBot(
    bot: BotEntity,
    amount: number,
    attackerPos: THREE.Vector3,
    attackerName: string,
    weaponName: string,
    isHeadshot: boolean,
    onEliminated: (bot: BotEntity, killerName: string, weaponName: string, isHeadshot: boolean) => void
  ): { shieldHit: boolean; eliminated: boolean } {
    if (!bot.alive) return { shieldHit: false, eliminated: false };

    let remaining = amount;
    let shieldHit = false;
    if (bot.shield > 0) {
      shieldHit = true;
      const absorbed = Math.min(bot.shield, remaining);
      bot.shield -= absorbed;
      remaining -= absorbed;
    }
    bot.health = Math.max(0, bot.health - remaining);

    // Defensive build reaction when hit
    if (bot.alive && bot.health > 0 && bot.buildCooldown <= 0 && bot.difficulty !== 'easy') {
      bot.buildCooldown = 5.5;
      const dirToAttacker = this.tempDir.subVectors(attackerPos, bot.position);
      dirToAttacker.y = 0;
      if (dirToAttacker.lengthSq() > 0.01) {
        dirToAttacker.normalize();
        const wallYaw = Math.atan2(-dirToAttacker.x, -dirToAttacker.z);
        const wx = Math.round((bot.position.x + dirToAttacker.x * 2.5) / 4) * 4;
        const wz = Math.round((bot.position.z + dirToAttacker.z * 2.5) / 4) * 4;
        const wy = this.terrain.getHeightAt(wx, wz);
        this.buildSystem.placeStructure('wall', 'wood', new THREE.Vector3(wx, wy, wz), wallYaw);
      }
    }

    if (bot.health <= 0) {
      bot.alive = false;
      bot.hitBoxMesh.visible = false;
      if (bot.role === 'medic') {
        this.lootManager.spawnConsumableLoot(
          bot.position.clone().add(new THREE.Vector3(0, 0.1, 0)),
          'bandages',
          3
        );
      } else {
        this.lootManager.spawnWeaponLoot(
          bot.position.clone().add(new THREE.Vector3(0, 0.1, 0)),
          bot.weapon
        );
      }
      this.lootManager.spawnConsumableLoot(
        bot.position.clone().add(new THREE.Vector3(0.7, 0.1, 0.4)),
        'mini_shield',
        1
      );
      this.lootManager.spawnMaterialLoot(
        bot.position.clone().add(new THREE.Vector3(-0.7, 0.1, -0.4)),
        'wood',
        35
      );
      onEliminated(bot, attackerName, weaponName, isHeadshot);
      return { shieldHit, eliminated: true };
    }

    return { shieldHit, eliminated: false };
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerAlive: boolean,
    onHitPlayer: (amount: number, attackerPos: THREE.Vector3, attackerName: string, weaponName: string) => void,
    onBotEliminated: (bot: BotEntity, killerName: string, weaponName: string, isHeadshot: boolean) => void,
    onSpawnTracer: (from: THREE.Vector3, to: THREE.Vector3, color: number) => void,
    matchTime = 0,
    isBusPhase = false,
    playerHealth = 100,
    playerMaxHealth = 100,
    onHealPlayer?: (amount: number, healerName: string) => void
  ): void {
    const obstacles = [...this.island.solidMeshes, ...this.buildSystem.solidMeshes];
    const inDropGrace = !this.isPractice && (isBusPhase || matchTime < 22);
    const totalMatchSlots = this.bots.length + 1;
    const targetMinAlive = this.isPractice
      ? 1
      : Math.max(2, Math.round(totalMatchSlots * Math.pow(Math.max(0, 1 - matchTime / 660), 0.72)));
    let currentAliveCount = this.getAliveCount() + (playerAlive ? 1 : 0);

    for (const bot of this.bots) {
      const dToPlayer = bot.position.distanceTo(playerPos);
      if (!bot.alive) {
        if (dToPlayer < 95) {
          bot.model.updateAnimation(dt, 'elimination', false);
        }
        continue;
      }

      bot.fireCooldown = Math.max(0, bot.fireCooldown - dt);
      bot.buildCooldown = Math.max(0, bot.buildCooldown - dt);

      if (bot.reloadTimer > 0) {
        bot.reloadTimer -= dt;
        if (bot.reloadTimer <= 0) {
          bot.ammoInMag = bot.weapon.magSize;
        }
      }

      // Storm damage
      if (!inDropGrace && !this.storm.isInsideSafeZone(bot.position.x, bot.position.z)) {
        bot.health -= this.storm.damagePerSec * dt;
        if (bot.health <= 0) {
          bot.alive = false;
          bot.hitBoxMesh.visible = false;
          currentAliveCount = Math.max(0, currentAliveCount - 1);
          onBotEliminated(bot, 'The Storm', 'Storm', false);
          continue;
        }
      }

      if (bot.health < 55 && bot.healTimer <= 0) {
        bot.healTimer = 3.2;
      }
      if (bot.healTimer > 0) {
        bot.healTimer -= dt;
        if (bot.healTimer <= 0) {
          bot.health = Math.min(100, bot.health + 45);
          bot.shield = Math.min(100, bot.shield + 20);
        }
      }

      bot.thinkTimer -= dt;

      if (bot.role === 'medic') {
        // Infinite bandages: medics never carry or pick up weapons; they follow and heal teammates
        if (bot.health < 90 && bot.fireCooldown <= 0) {
          bot.fireCooldown = 2.4;
          bot.health = Math.min(bot.maxHealth, bot.health + 15);
          bot.model.triggerBuild();
        }

        let hurtTargetPos: THREE.Vector3 | null = null;
        let hurtTargetBot: BotEntity | null = null;
        let hurtTargetIsPlayer = false;
        let lowestHp = 100;

        if (bot.teamId === 0 && playerAlive && playerHealth < playerMaxHealth) {
          hurtTargetPos = playerPos;
          hurtTargetIsPlayer = true;
          lowestHp = playerHealth - 15; // Prioritize the human player whenever hurt
        }
        for (const mate of this.bots) {
          if (mate === bot || !mate.alive || mate.teamId !== bot.teamId) continue;
          if (mate.health < mate.maxHealth && mate.health < lowestHp) {
            lowestHp = mate.health;
            hurtTargetPos = mate.position;
            hurtTargetBot = mate;
            hurtTargetIsPlayer = false;
          }
        }

        const distToSafe = Math.hypot(
          bot.position.x - this.storm.nextCenter.x,
          bot.position.z - this.storm.nextCenter.y
        );
        const outsideSafe = distToSafe > this.storm.currentRadius * 0.82;

        if (bot.thinkTimer <= 0) {
          bot.thinkTimer = 0.4 + Math.random() * 0.35;
          if (outsideSafe) {
            bot.targetPos.set(
              this.storm.nextCenter.x + (Math.random() - 0.5) * 30,
              0,
              this.storm.nextCenter.y + (Math.random() - 0.5) * 30
            );
          } else if (hurtTargetPos) {
            const ang = (bot.id % 5) * 1.25;
            bot.targetPos.set(
              hurtTargetPos.x + Math.cos(ang) * 3.5,
              0,
              hurtTargetPos.z + Math.sin(ang) * 3.5
            );
          } else if (bot.teamId === 0 && playerAlive) {
            const followAngle = bot.id * 1.9;
            bot.targetPos.set(
              playerPos.x + Math.cos(followAngle) * 6.5,
              0,
              playerPos.z + Math.sin(followAngle) * 6.5
            );
          } else {
            // Enemy medics stick near an alive fighter on their squad
            const squadFighter = this.bots.find(
              (m) => m !== bot && m.alive && m.teamId === bot.teamId && m.role === 'fighter'
            );
            if (squadFighter) {
              const ang = (bot.id % 5) * 1.25;
              bot.targetPos.set(
                squadFighter.position.x + Math.cos(ang) * 5,
                0,
                squadFighter.position.z + Math.sin(ang) * 5
              );
            } else if (bot.position.distanceTo(bot.targetPos) < 6) {
              const poi = POIS[Math.floor(Math.random() * POIS.length)];
              bot.targetPos.set(
                poi.x + (Math.random() - 0.5) * 65,
                0,
                poi.z + (Math.random() - 0.5) * 65
              );
            }
          }
        }

        let moving = false;
        this.tempDir.subVectors(bot.targetPos, bot.position);
        this.tempDir.y = 0;
        const distTarget = this.tempDir.length();
        if (distTarget > 2.0) {
          this.tempDir.divideScalar(distTarget);
          const speed = outsideSafe
            ? 8.0
            : hurtTargetPos
            ? 7.2
            : bot.teamId === 0 && distTarget > 16
            ? 8.4
            : 5.8;
          const nextX = bot.position.x + this.tempDir.x * speed * dt;
          const nextZ = bot.position.z + this.tempDir.z * speed * dt;
          if (!this.isInsideBuilding(nextX, nextZ, bot.position.y)) {
            bot.position.x = nextX;
            bot.position.z = nextZ;
          } else {
            bot.targetPos.set(
              bot.position.x + (Math.random() - 0.5) * 28,
              0,
              bot.position.z + (Math.random() - 0.5) * 28
            );
          }
          bot.yaw = Math.atan2(this.tempDir.x, this.tempDir.z);
          moving = true;
        }

        if (!outsideSafe && hurtTargetPos && bot.fireCooldown <= 0) {
          const distToHurt = bot.position.distanceTo(hurtTargetPos);
          if (distToHurt <= 11.5) {
            bot.yaw = Math.atan2(hurtTargetPos.x - bot.position.x, hurtTargetPos.z - bot.position.z);
            bot.fireCooldown = 2.4;
            bot.model.triggerBuild();

            if (dToPlayer < 140) {
              const origin = this.tempVec.set(bot.position.x, bot.position.y + 1.35, bot.position.z);
              const targetEye = this.tempEye.set(
                hurtTargetPos.x,
                hurtTargetPos.y + 1.2,
                hurtTargetPos.z
              );
              onSpawnTracer(origin, targetEye, 0x34d399);
            }

            if (hurtTargetIsPlayer) {
              onHealPlayer?.(15, bot.name);
            } else if (hurtTargetBot) {
              hurtTargetBot.health = Math.min(hurtTargetBot.maxHealth, hurtTargetBot.health + 15);
            }
          }
        }

        bot.position.x = THREE.MathUtils.clamp(bot.position.x, -315, 315);
        bot.position.z = THREE.MathUtils.clamp(bot.position.z, -315, 315);
        const gy = Math.max(-0.3, this.terrain.getHeightAt(bot.position.x, bot.position.z));
        bot.position.y = THREE.MathUtils.lerp(bot.position.y, gy, 1 - Math.exp(-15 * dt));

        bot.model.root.position.copy(bot.position);
        bot.model.root.rotation.y = bot.yaw;
        if (dToPlayer < 145) {
          bot.model.updateAnimation(dt, moving ? 'run' : 'idle', false);
        }
        continue;
      }

      let nearestEnemyPos: THREE.Vector3 | null = null;
      let nearestBot: BotEntity | null = null;
      let nearestDist = this.isPractice ? 75 : 44;

      // Enemy detection (skip during initial sky-drop grace period)
      if (!inDropGrace) {
        if (playerAlive && bot.teamId !== 0) {
          const dp = bot.position.distanceTo(playerPos);
          if (dp < 64 && dp < nearestDist + 20) {
            nearestDist = dp;
            nearestEnemyPos = playerPos;
          }
        }

        for (const other of this.bots) {
          if (other === bot || !other.alive || other.teamId === bot.teamId) continue;
          const db = bot.position.distanceTo(other.position);
          if (db < nearestDist) {
            nearestDist = db;
            nearestEnemyPos = other.position;
            nearestBot = other;
          }
        }
      }

      if (bot.thinkTimer <= 0) {
        bot.thinkTimer = 0.45 + Math.random() * 0.45;

        for (const item of this.lootManager.lootItems) {
          if (!item.collected && item.kind === 'weapon' && item.weapon) {
            if (item.position.distanceTo(bot.position) < 2.8) {
              bot.weapon = item.weapon;
              bot.ammoInMag = item.weapon.magSize;
              bot.model.setHeldItem(item.weapon.category, item.weapon.rarity);
              this.lootManager.removeLootItem(item);
              break;
            }
          }
        }

        const distToSafe = Math.hypot(
          bot.position.x - this.storm.nextCenter.x,
          bot.position.z - this.storm.nextCenter.y
        );
        if (distToSafe > this.storm.currentRadius * 0.82) {
          bot.targetPos.set(
            this.storm.nextCenter.x + (Math.random() - 0.5) * 35,
            0,
            this.storm.nextCenter.y + (Math.random() - 0.5) * 35
          );
        } else if (bot.teamId === 0 && playerAlive && !nearestEnemyPos) {
          // Allies stick near the player in Duos/Squads
          const followAngle = bot.id * 1.9;
          bot.targetPos.set(
            playerPos.x + Math.cos(followAngle) * 7,
            0,
            playerPos.z + Math.sin(followAngle) * 7
          );
        } else if (!nearestEnemyPos) {
          if (bot.position.distanceTo(bot.targetPos) < 6) {
            const poi = POIS[Math.floor(Math.random() * POIS.length)];
            bot.targetPos.set(
              poi.x + (Math.random() - 0.5) * 75,
              0,
              poi.z + (Math.random() - 0.5) * 75
            );
          }
        } else if (Math.random() < 0.25) {
          bot.strafeDir *= -1;
        }
      }

      let moving = false;
      if (nearestEnemyPos && nearestDist < 68) {
        this.tempDir.subVectors(nearestEnemyPos, bot.position);
        this.tempDir.y = 0;
        const dist = this.tempDir.length();
        if (dist > 0.01) this.tempDir.divideScalar(dist);

        bot.yaw = Math.atan2(this.tempDir.x, this.tempDir.z);

        const moveSpeed = bot.difficulty === 'hard' ? 6.2 : 4.9;
        if (dist > 22) {
          bot.position.x += this.tempDir.x * moveSpeed * dt;
          bot.position.z += this.tempDir.z * moveSpeed * dt;
          moving = true;
        } else if (dist > 8) {
          bot.position.x += -this.tempDir.z * bot.strafeDir * (moveSpeed * 0.7) * dt;
          bot.position.z += this.tempDir.x * bot.strafeDir * (moveSpeed * 0.7) * dt;
          moving = true;
        }

        if (bot.reloadTimer <= 0 && bot.fireCooldown <= 0) {
          if (bot.ammoInMag <= 0) {
            bot.reloadTimer = bot.weapon.reloadTime;
            bot.model.triggerReload();
          } else {
            const origin = this.tempVec.set(bot.position.x, bot.position.y + 1.45, bot.position.z);
            const targetEye = this.tempEye.set(nearestEnemyPos.x, nearestEnemyPos.y + 1.35, nearestEnemyPos.z);
            this.tempShootDir.subVectors(targetEye, origin).normalize();

            let blocked = false;
            if (dToPlayer < 120 || !nearestBot) {
              this.raycaster.set(origin, this.tempShootDir);
              this.raycaster.far = Math.max(0.2, dist - 0.4);
              blocked = this.raycaster.intersectObjects(obstacles, false).length > 0;
            } else {
              // Lightweight LOS approximation for distant off-camera bot skirmishes
              blocked = Math.random() < 0.4;
            }

            if (!blocked) {
              bot.ammoInMag--;
              const baseRateMult =
                bot.difficulty === 'hard' ? 1.0 : bot.difficulty === 'normal' ? 1.45 : 2.1;
              const botVsBotSlowdown = !this.isPractice && nearestBot ? 2.6 : 1.0;
              bot.fireCooldown = (1 / bot.weapon.fireRate) * baseRateMult * botVsBotSlowdown;
              if (dToPlayer < 120) {
                bot.model.triggerShoot();
                this.audio.playWeaponFire(bot.weapon.category, dToPlayer);
              }

              const accuracy = bot.difficulty === 'hard' ? 0.62 : bot.difficulty === 'normal' ? 0.42 : 0.24;
              const hitSuccess = Math.random() < accuracy * Math.max(0.35, 1 - dist / 95);

              if (dToPlayer < 140) {
                if (hitSuccess) {
                  this.tempTracerEnd.copy(targetEye);
                } else {
                  this.tempTracerEnd.set(
                    targetEye.x + (Math.random() - 0.5) * 3.2,
                    targetEye.y + (Math.random() - 0.5) * 2,
                    targetEye.z + (Math.random() - 0.5) * 3.2
                  );
                }
                onSpawnTracer(origin, this.tempTracerEnd, bot.teamId === 0 ? 0x38bdf8 : 0xfbbf24);
              }

              if (hitSuccess) {
                let dmg = Math.max(
                  6,
                  Math.round(bot.weapon.damage * (bot.difficulty === 'hard' ? 0.75 : 0.55))
                );
                if (nearestBot) {
                  if (!this.isPractice) {
                    dmg = Math.max(3, Math.round(dmg * 0.38));
                  }
                  const targetDToPlayer = nearestBot.position.distanceTo(playerPos);
                  // Pace distant off-camera bot-vs-bot eliminations along a 10+ min Battle Royale curve
                  if (
                    !this.isPractice &&
                    bot.teamId !== 0 &&
                    targetDToPlayer > 85 &&
                    currentAliveCount <= targetMinAlive &&
                    nearestBot.shield <= 0 &&
                    nearestBot.health - dmg <= 0
                  ) {
                    nearestBot.health = 22;
                    nearestBot.healTimer = 3.2;
                  } else {
                    const res = this.damageBot(
                      nearestBot,
                      dmg,
                      bot.position,
                      bot.name,
                      bot.weapon.name,
                      false,
                      onBotEliminated
                    );
                    if (res.eliminated) {
                      currentAliveCount = Math.max(0, currentAliveCount - 1);
                    }
                  }
                } else if (playerAlive && bot.teamId !== 0) {
                  onHitPlayer(dmg, bot.position, bot.name, bot.weapon.name);
                }
              }
            }
          }
        }
      } else {
        this.tempDir.subVectors(bot.targetPos, bot.position);
        this.tempDir.y = 0;
        const d = this.tempDir.length();
        if (d > 2.2) {
          this.tempDir.divideScalar(d);
          const speed = bot.teamId === 0 && d > 18 ? 8.2 : 5.5;
          const nextX = bot.position.x + this.tempDir.x * speed * dt;
          const nextZ = bot.position.z + this.tempDir.z * speed * dt;
          if (!this.isInsideBuilding(nextX, nextZ, bot.position.y)) {
            bot.position.x = nextX;
            bot.position.z = nextZ;
          } else {
            bot.targetPos.set(
              bot.position.x + (Math.random() - 0.5) * 40,
              0,
              bot.position.z + (Math.random() - 0.5) * 40
            );
          }
          bot.yaw = Math.atan2(this.tempDir.x, this.tempDir.z);
          moving = true;
        }
      }

      bot.position.x = THREE.MathUtils.clamp(bot.position.x, -315, 315);
      bot.position.z = THREE.MathUtils.clamp(bot.position.z, -315, 315);
      const gy = Math.max(-0.3, this.terrain.getHeightAt(bot.position.x, bot.position.z));
      bot.position.y = THREE.MathUtils.lerp(bot.position.y, gy, 1 - Math.exp(-15 * dt));

      bot.model.root.position.copy(bot.position);
      bot.model.root.rotation.y = bot.yaw;
      if (dToPlayer < 145) {
        bot.model.updateAnimation(dt, moving ? 'run' : 'idle', !!nearestEnemyPos && nearestDist < 55);
      }
    }
  }

  private isInsideBuilding(x: number, z: number, y: number): boolean {
    for (const b of this.island.staticBoxes) {
      if (y + 0.5 < b.maxY && y + 1.6 > b.minY) {
        if (x + 0.5 > b.minX && x - 0.5 < b.maxX && z + 0.5 > b.minZ && z - 0.5 < b.maxZ) {
          return true;
        }
      }
    }
    return false;
  }
}
