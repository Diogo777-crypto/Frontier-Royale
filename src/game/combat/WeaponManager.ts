import * as THREE from 'three';
import { DamageNumberEvent, MaterialType, Rarity, WeaponCategory, WeaponStats } from '../types';
import { AudioManager } from '../core/AudioManager';
import { Island } from '../world/Island';
import { BuildSystem } from '../building/BuildSystem';
import { BotEntity, BotManager } from '../bots/BotManager';
import { RARITY_COLORS } from '../inventory/ItemDatabase';
import { RemotePlayerManager } from '../net/RemotePlayerManager';

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface ProjectileEntity {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  weapon: WeaponStats;
  life: number;
  gravity: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
}

export class WeaponManager {
  public fireCooldown = 0;
  public reloadTimer = 0;
  public isReloading = false;
  public reloadTotal = 1;
  public damageNumbers: DamageNumberEvent[] = [];

  private scene: THREE.Scene;
  private audio: AudioManager;
  private island: Island;
  private buildSystem: BuildSystem;
  private botManager: BotManager;
  private remotePlayerManager: RemotePlayerManager | null = null;

  public onOnlineShot?: (info: {
    origin: THREE.Vector3;
    muzzlePos: THREE.Vector3;
    endPoint: THREE.Vector3;
    weaponCategory: WeaponCategory | 'pickaxe';
    weaponRarity: Rarity;
    hitTargetId?: string;
    hitIsHeadshot?: boolean;
    hitStructureKey?: string;
  }) => void;
  public onOnlineStructureDamage?: (key: string, amount: number) => void;

  private tracers: Tracer[] = [];
  private projectiles: ProjectileEntity[] = [];
  private sparks: SparkParticle[] = [];
  private raycaster = new THREE.Raycaster();
  private nextDmgId = 1;

  private tracerGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 6);
  private sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);

  constructor(
    scene: THREE.Scene,
    audio: AudioManager,
    island: Island,
    buildSystem: BuildSystem,
    botManager: BotManager,
    remotePlayerManager?: RemotePlayerManager
  ) {
    this.scene = scene;
    this.audio = audio;
    this.island = island;
    this.buildSystem = buildSystem;
    this.botManager = botManager;
    this.remotePlayerManager = remotePlayerManager ?? null;
    this.tracerGeo.rotateX(Math.PI / 2);
  }

  public clearEffects(): void {
    for (const t of this.tracers) this.scene.remove(t.mesh);
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const s of this.sparks) this.scene.remove(s.mesh);
    this.tracers = [];
    this.projectiles = [];
    this.sparks = [];
    this.damageNumbers = [];
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
  }

  public spawnTracer(from: THREE.Vector3, to: THREE.Vector3, colorHex: number): void {
    const dist = from.distanceTo(to);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.scale.set(1, 1, dist);
    mesh.lookAt(to);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.12, maxLife: 0.12 });
  }

  public spawnSparks(pos: THREE.Vector3, colorHex: number, count = 6): void {
    if (this.sparks.length > 60) return;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.sparks.push({
        mesh: m,
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * 9,
          2 + Math.random() * 6,
          (Math.random() - 0.5) * 9
        ),
        life: 0.35 + Math.random() * 0.2,
      });
    }
  }

  public swingPickaxe(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    playerPos: THREE.Vector3,
    onGainMaterial: (mat: MaterialType, amount: number) => void,
    onBotEliminated: (bot: BotEntity, killerName: string, weaponName: string, isHeadshot: boolean) => void,
    onHitFeedback: (dmg: number, isHeadshot: boolean) => void,
    camera: THREE.PerspectiveCamera
  ): void {
    if (this.fireCooldown > 0) return;
    this.fireCooldown = 0.45;

    for (const bot of this.botManager.bots) {
      if (!bot.alive || bot.teamId === 0) continue;
      if (bot.position.distanceTo(playerPos) < 3.1) {
        const res = this.botManager.damageBot(
          bot,
          25,
          playerPos,
          'You',
          'Frontier Pickaxe',
          false,
          onBotEliminated
        );
        this.audio.playHitMarker(false);
        this.pushDamageNumber(bot.position.clone().add(new THREE.Vector3(0, 1.8, 0)), 25, false, res.shieldHit, camera);
        onHitFeedback(25, false);
        return;
      }
    }

    if (this.remotePlayerManager) {
      for (const actor of this.remotePlayerManager.actors.values()) {
        if (!actor.state.alive || actor.state.inBus || actor.isAlly) continue;
        if (actor.model.root.position.distanceTo(playerPos) < 3.1) {
          this.audio.playHitMarker(false);
          this.pushDamageNumber(
            actor.model.root.position.clone().add(new THREE.Vector3(0, 1.8, 0)),
            25,
            false,
            actor.state.shield > 0,
            camera
          );
          onHitFeedback(25, false);
          this.onOnlineShot?.({
            origin,
            muzzlePos: playerPos.clone().add(new THREE.Vector3(0, 1.4, 0)),
            endPoint: actor.model.root.position.clone().add(new THREE.Vector3(0, 1.2, 0)),
            weaponCategory: 'pickaxe',
            weaponRarity: 'common',
            hitTargetId: actor.id,
            hitIsHeadshot: false,
          });
          return;
        }
      }
    }

    this.raycaster.set(origin, dir);
    this.raycaster.far = 5.2;
    const structHits = this.raycaster.intersectObjects(this.buildSystem.solidMeshes, false);
    if (structHits.length > 0) {
      const sid = structHits[0].object.userData.structureId;
      const skey = structHits[0].object.userData.structureKey as string | undefined;
      if (sid) {
        if (this.onOnlineStructureDamage && skey) {
          this.onOnlineStructureDamage(skey, 45);
        } else {
          this.buildSystem.damageStructureById(sid, 45);
        }
        this.audio.playHarvestImpact('wood');
        this.spawnSparks(structHits[0].point, 0xfbbf24, 5);
        return;
      }
    }

    let bestNode = null;
    let bestScore = Infinity;
    for (const node of this.island.harvestables) {
      if (node.destroyed) continue;
      const d = node.position.distanceTo(playerPos);
      if (d < 4.4 + node.radius) {
        const toNode = node.position.clone().sub(playerPos).normalize();
        const align = toNode.dot(new THREE.Vector3(dir.x, 0, dir.z).normalize());
        if (align > 0.25 && d < bestScore) {
          bestScore = d;
          bestNode = node;
        }
      }
    }
    if (bestNode) {
      const res = this.island.damageHarvestable(bestNode, 35);
      this.audio.playHarvestImpact(res.mat);
      this.spawnSparks(
        bestNode.position.clone().add(new THREE.Vector3(0, 1.3, 0)),
        res.mat === 'wood' ? 0x854d0e : res.mat === 'stone' ? 0x94a3b8 : 0x38bdf8,
        6
      );
      onGainMaterial(res.mat, res.gained);
    }
  }

  public fireWeapon(
    weapon: WeaponStats,
    muzzlePos: THREE.Vector3,
    aimOrigin: THREE.Vector3,
    aimDir: THREE.Vector3,
    isAiming: boolean,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    onHitFeedback: (dmg: number, isHeadshot: boolean) => void,
    onBotEliminated: (bot: BotEntity, killerName: string, weaponName: string, isHeadshot: boolean) => void
  ): boolean {
    if (this.fireCooldown > 0 || this.isReloading) return false;
    this.fireCooldown = 1 / weapon.fireRate;
    this.audio.playWeaponFire(weapon.category, 0);

    const spread = isAiming ? weapon.adsSpread : weapon.spread;
    const pellets = weapon.pellets ?? 1;
    const tracerColor =
      weapon.category === 'energy' ? 0x22d3ee : RARITY_COLORS[weapon.rarity].num;

    // Physical projectiles for Rocket Launcher, Energy Plasma Carbine, and Sniper Rifle
    if (weapon.projectileSpeed) {
      const dir = aimDir.clone();
      dir.x += (Math.random() - 0.5) * spread * 2;
      dir.y += (Math.random() - 0.5) * spread * 2;
      dir.z += (Math.random() - 0.5) * spread * 2;
      dir.normalize();

      let projMesh: THREE.Mesh;
      if (weapon.category === 'rocket') {
        projMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.18, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xf97316 })
        );
      } else if (weapon.category === 'energy') {
        projMesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0x22d3ee })
        );
      } else {
        // Sniper slug
        projMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 0.6, 6),
          new THREE.MeshBasicMaterial({ color: 0xfde047 })
        );
        projMesh.geometry.rotateX(Math.PI / 2);
        projMesh.lookAt(muzzlePos.clone().add(dir));
      }

      projMesh.position.copy(muzzlePos);
      this.scene.add(projMesh);
      this.projectiles.push({
        mesh: projMesh,
        velocity: dir.multiplyScalar(weapon.projectileSpeed),
        weapon,
        life: weapon.category === 'rocket' ? 3.5 : 1.8,
        gravity: weapon.category === 'sniper' ? 3.8 : 0,
      });
      this.onOnlineShot?.({
        origin: aimOrigin,
        muzzlePos,
        endPoint: muzzlePos.clone().addScaledVector(dir, 45),
        weaponCategory: weapon.category,
        weaponRarity: weapon.rarity,
      });
      return true;
    }

    // Hitscan raycast (AR, Shotgun, SMG, Pistol)
    const worldObstacles = [...this.island.solidMeshes, ...this.buildSystem.solidMeshes];
    const remoteMeshes = this.remotePlayerManager ? this.remotePlayerManager.hitMeshes : [];
    const allTargets = [...worldObstacles, ...this.botManager.botHitMeshes, ...remoteMeshes];

    let anyRemoteHitId: string | undefined;
    let anyRemoteHeadshot = false;
    let anyStructureKey: string | undefined;
    let lastEndPoint = aimOrigin.clone().addScaledVector(aimDir, weapon.range);

    for (let i = 0; i < pellets; i++) {
      const dir = aimDir.clone();
      dir.x += (Math.random() - 0.5) * spread * 2;
      dir.y += (Math.random() - 0.5) * spread * 2;
      dir.z += (Math.random() - 0.5) * spread * 2;
      dir.normalize();

      this.raycaster.set(aimOrigin, dir);
      this.raycaster.far = weapon.range;
      const hits = this.raycaster.intersectObjects(allTargets, false);

      let endPoint = aimOrigin.clone().addScaledVector(dir, weapon.range);
      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point;
        const botId = hit.object.userData.botId as number | undefined;
        const remoteId = hit.object.userData.remotePlayerId as string | undefined;
        if (botId) {
          const bot = this.botManager.bots.find((b) => b.id === botId);
          if (bot && bot.alive && bot.teamId !== 0) {
            const isHeadshot = hit.point.y > bot.position.y + 1.42;
            const dmg = Math.round(weapon.damage * (isHeadshot ? weapon.headshotMult : 1));
            const res = this.botManager.damageBot(
              bot,
              dmg,
              playerPos,
              'You',
              weapon.name,
              isHeadshot,
              onBotEliminated
            );
            this.audio.playHitMarker(isHeadshot);
            this.spawnSparks(hit.point, isHeadshot ? 0xfbbf24 : 0xef4444, 6);
            this.pushDamageNumber(hit.point, dmg, isHeadshot, res.shieldHit, camera);
            onHitFeedback(dmg, isHeadshot);
          }
        } else if (remoteId && this.remotePlayerManager) {
          const actor = this.remotePlayerManager.actors.get(remoteId);
          if (actor && actor.state.alive && !actor.state.inBus && !actor.isAlly) {
            const isHeadshot = hit.point.y > actor.model.root.position.y + 1.42;
            const dmg = Math.round(weapon.damage * (isHeadshot ? weapon.headshotMult : 1));
            this.audio.playHitMarker(isHeadshot);
            this.spawnSparks(hit.point, isHeadshot ? 0xfbbf24 : 0xef4444, 6);
            this.pushDamageNumber(hit.point, dmg, isHeadshot, actor.state.shield > 0, camera);
            onHitFeedback(dmg, isHeadshot);
            anyRemoteHitId = remoteId;
            anyRemoteHeadshot = anyRemoteHeadshot || isHeadshot;
          }
        } else {
          const sid = hit.object.userData.structureId as number | undefined;
          const skey = hit.object.userData.structureKey as string | undefined;
          if (sid) {
            if (this.onOnlineStructureDamage && skey) {
              anyStructureKey = skey;
            } else {
              this.buildSystem.damageStructureById(sid, weapon.damage);
            }
          }
          this.spawnSparks(hit.point, 0xe2e8f0, 4);
        }
      }
      lastEndPoint = endPoint;
      this.spawnTracer(muzzlePos, endPoint, tracerColor);
    }

    this.onOnlineShot?.({
      origin: aimOrigin,
      muzzlePos,
      endPoint: lastEndPoint,
      weaponCategory: weapon.category,
      weaponRarity: weapon.rarity,
      hitTargetId: anyRemoteHitId,
      hitIsHeadshot: anyRemoteHeadshot,
      hitStructureKey: anyStructureKey,
    });

    return true;
  }

  public pushDamageNumber(
    worldPos: THREE.Vector3,
    amount: number,
    isHeadshot: boolean,
    isShield: boolean,
    camera: THREE.PerspectiveCamera
  ): void {
    const proj = worldPos.clone().project(camera);
    if (proj.z > 1) return;
    const sx = (proj.x + 1) * 0.5;
    const sy = (-proj.y + 1) * 0.5;
    this.damageNumbers.push({
      id: this.nextDmgId++,
      x: sx + (Math.random() - 0.5) * 0.03,
      y: sy - 0.03,
      amount,
      isHeadshot,
      isShield,
      createdAt: performance.now(),
    });
    if (this.damageNumbers.length > 14) {
      this.damageNumbers.shift();
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    onHitFeedback: (dmg: number, isHeadshot: boolean) => void,
    onBotEliminated: (bot: BotEntity, killerName: string, weaponName: string, isHeadshot: boolean) => void,
    onPlayerKnockback?: (impulse: THREE.Vector3) => void
  ): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    const now = performance.now();
    this.damageNumbers = this.damageNumbers.filter((d) => now - d.createdAt < 950);

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = (t.life / t.maxLife) * 0.85;
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
      } else {
        s.velocity.y -= 18 * dt;
        s.mesh.position.addScaledVector(s.velocity, dt);
        s.mesh.scale.setScalar(Math.max(0.1, s.life * 2.5));
      }
    }

    const remoteMeshes = this.remotePlayerManager ? this.remotePlayerManager.hitMeshes : [];
    const obstacles = [
      ...this.island.solidMeshes,
      ...this.buildSystem.solidMeshes,
      ...this.botManager.botHitMeshes,
      ...remoteMeshes,
    ];
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.gravity > 0) {
        p.velocity.y -= p.gravity * dt;
      }
      const stepDist = p.velocity.length() * dt;
      const dir = p.velocity.clone().normalize();
      this.raycaster.set(p.mesh.position, dir);
      this.raycaster.far = stepDist + 0.35;
      const hits = this.raycaster.intersectObjects(obstacles, false);

      if (hits.length > 0 || p.life <= 0) {
        const hit = hits[0];
        const impactPos = hit ? hit.point : p.mesh.position.clone();
        if (p.weapon.category === 'rocket') {
          this.explodeRocket(
            impactPos,
            p.weapon,
            playerPos,
            camera,
            onHitFeedback,
            onBotEliminated,
            onPlayerKnockback
          );
        } else if (hit) {
          const botId = hit.object.userData.botId as number | undefined;
          const remoteId = hit.object.userData.remotePlayerId as string | undefined;
          if (botId) {
            const bot = this.botManager.bots.find((b) => b.id === botId);
            if (bot && bot.alive && bot.teamId !== 0) {
              const isHeadshot = hit.point.y > bot.position.y + 1.42;
              const dmg = Math.round(p.weapon.damage * (isHeadshot ? p.weapon.headshotMult : 1));
              const res = this.botManager.damageBot(
                bot,
                dmg,
                playerPos,
                'You',
                p.weapon.name,
                isHeadshot,
                onBotEliminated
              );
              this.audio.playHitMarker(isHeadshot);
              this.spawnSparks(hit.point, isHeadshot ? 0xfbbf24 : 0x22d3ee, 7);
              this.pushDamageNumber(hit.point, dmg, isHeadshot, res.shieldHit, camera);
              onHitFeedback(dmg, isHeadshot);
            }
          } else if (remoteId && this.remotePlayerManager) {
            const actor = this.remotePlayerManager.actors.get(remoteId);
            if (actor && actor.state.alive && !actor.state.inBus && !actor.isAlly) {
              const isHeadshot = hit.point.y > actor.model.root.position.y + 1.42;
              const dmg = Math.round(p.weapon.damage * (isHeadshot ? p.weapon.headshotMult : 1));
              this.audio.playHitMarker(isHeadshot);
              this.spawnSparks(hit.point, isHeadshot ? 0xfbbf24 : 0x22d3ee, 7);
              this.pushDamageNumber(hit.point, dmg, isHeadshot, actor.state.shield > 0, camera);
              onHitFeedback(dmg, isHeadshot);
              this.onOnlineShot?.({
                origin: playerPos,
                muzzlePos: playerPos,
                endPoint: hit.point,
                weaponCategory: p.weapon.category,
                weaponRarity: p.weapon.rarity,
                hitTargetId: remoteId,
                hitIsHeadshot: isHeadshot,
              });
            }
          } else {
            const sid = hit.object.userData.structureId as number | undefined;
            const skey = hit.object.userData.structureKey as string | undefined;
            if (sid) {
              if (this.onOnlineStructureDamage && skey) {
                this.onOnlineStructureDamage(skey, p.weapon.damage);
              } else {
                this.buildSystem.damageStructureById(sid, p.weapon.damage);
              }
            }
            this.spawnSparks(hit.point, p.weapon.category === 'energy' ? 0x22d3ee : 0xfde047, 5);
          }
        }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.velocity, dt);
      }
    }
  }

  private explodeRocket(
    pos: THREE.Vector3,
    weapon: WeaponStats,
    playerPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    onHitFeedback: (dmg: number, isHeadshot: boolean) => void,
    onBotEliminated: (bot: BotEntity, killerName: string, weaponName: string, isHeadshot: boolean) => void,
    onPlayerKnockback?: (impulse: THREE.Vector3) => void
  ): void {
    const radius = weapon.splashRadius ?? 6.5;
    this.audio.playExplosion();
    this.spawnSparks(pos, 0xf97316, 18);

    // Rocket knockback on player if close
    const dPlayer = playerPos.distanceTo(pos);
    if (dPlayer < radius && onPlayerKnockback) {
      const push = playerPos.clone().sub(pos);
      push.y = 1.6;
      push.normalize().multiplyScalar(14 * (1 - dPlayer / radius));
      onPlayerKnockback(push);
    }

    for (const bot of this.botManager.bots) {
      if (!bot.alive || bot.teamId === 0) continue;
      const d = bot.position.distanceTo(pos);
      if (d < radius) {
        const falloff = Math.max(0.35, 1 - d / radius);
        const dmg = Math.round(weapon.damage * falloff);
        // Knockback bot away from explosion
        const push = bot.position.clone().sub(pos);
        push.y = 0;
        if (push.lengthSq() > 0.01) {
          push.normalize().multiplyScalar(3.5 * falloff);
          bot.position.add(push);
        }
        const res = this.botManager.damageBot(
          bot,
          dmg,
          playerPos,
          'You',
          weapon.name,
          false,
          onBotEliminated
        );
        this.pushDamageNumber(bot.position.clone().add(new THREE.Vector3(0, 1.8, 0)), dmg, false, res.shieldHit, camera);
        onHitFeedback(dmg, false);
      }
    }

    if (this.remotePlayerManager) {
      for (const actor of this.remotePlayerManager.actors.values()) {
        if (!actor.state.alive || actor.state.inBus || actor.isAlly) continue;
        const d = actor.model.root.position.distanceTo(pos);
        if (d < radius) {
          const falloff = Math.max(0.35, 1 - d / radius);
          const dmg = Math.round(weapon.damage * falloff);
          this.pushDamageNumber(
            actor.model.root.position.clone().add(new THREE.Vector3(0, 1.8, 0)),
            dmg,
            false,
            actor.state.shield > 0,
            camera
          );
          onHitFeedback(dmg, false);
          this.onOnlineShot?.({
            origin: playerPos,
            muzzlePos: pos,
            endPoint: actor.model.root.position,
            weaponCategory: weapon.category,
            weaponRarity: weapon.rarity,
            hitTargetId: actor.id,
            hitIsHeadshot: false,
          });
        }
      }
    }

    const toDamage = this.buildSystem.structures.filter((s) => s.position.distanceTo(pos) < radius + 1.5);
    for (const s of toDamage) {
      if (this.onOnlineStructureDamage) {
        this.onOnlineStructureDamage(s.key, weapon.damage * 2.5);
      } else {
        this.buildSystem.damageStructureById(s.id, weapon.damage * 2.5);
      }
    }
  }
}
