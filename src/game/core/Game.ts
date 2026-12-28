import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import {
  EliminationFeedEntry,
  GameMode,
  HudSnapshot,
  MapMarker,
  MatchPhase,
  MaterialType,
  PlayerProfile,
  StructureType,
} from '../types';
import { SaveManager, SKINS_CATALOG, GLIDERS_CATALOG } from '../systems/SaveManager';
import { AudioManager } from './AudioManager';
import { InputManager } from './InputManager';
import { SceneManager } from './SceneManager';
import { Terrain } from '../world/Terrain';
import { Island } from '../world/Island';
import { Storm } from '../world/Storm';
import { Inventory } from '../inventory/Inventory';
import { LootManager, WorldChest, WorldLootItem, SupplyDrop } from '../inventory/LootManager';
import { BuildSystem } from '../building/BuildSystem';
import { PlayerController } from '../player/PlayerController';
import { VehicleInstance, VehicleManager } from '../vehicles/VehicleManager';
import { TransportBus } from '../systems/TransportBus';
import { BotEntity, BotManager } from '../bots/BotManager';
import { WeaponManager } from '../combat/WeaponManager';
import { NetworkClient } from '../net/NetworkClient';
import { RemotePlayerManager } from '../net/RemotePlayerManager';
import { ServerNetMessage } from '../net/protocol';
import { RARITY_COLORS } from '../inventory/ItemDatabase';

const _aimRaycaster = new THREE.Raycaster();
const _camDir = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();

export class Game {
  public saveManager: SaveManager;
  public audio: AudioManager;
  public input: InputManager;
  public network: NetworkClient;

  private sceneMgr!: SceneManager;
  private world!: RAPIER.World;
  private terrain!: Terrain;
  private island!: Island;
  private storm!: Storm;
  private inventory: Inventory;
  private lootManager!: LootManager;
  private buildSystem!: BuildSystem;
  private player!: PlayerController;
  private vehicleManager!: VehicleManager;
  private transportBus!: TransportBus;
  private botManager!: BotManager;
  private weaponManager!: WeaponManager;
  private remotePlayers!: RemotePlayerManager;

  private phase: MatchPhase = 'menu';
  private mode: GameMode = 'solo';
  private isOnline = false;
  private onlineRoomCode: string | null = null;
  private onlineAliveCount = 0;
  private netStateAccum = 0;
  private matchTime = 0;
  private eliminations = 0;
  private damageDealt = 0;
  private chestsOpened = 0;
  private structuresBuilt = 0;
  private totalPlayers = 50;
  private placement = 50;
  private xpEarned = 0;

  private activeVehicle: VehicleInstance | null = null;
  private mapMarker: MapMarker | null = null;
  private feed: EliminationFeedEntry[] = [];
  private feedId = 1;
  private notification: string | null = null;
  private notificationTimer = 0;
  private hitMarkerAt = 0;
  private hitMarkerHeadshot = false;
  private damageIndicatorAt = 0;
  private supplyDropTimer = 42;
  private stormAudioTimer = 0;

  private isUsingConsumable = false;
  private consumableTimer = 0;
  private consumableTotal = 1;
  private consumableName = '';
  private consumableSlotIdx = -1;

  private lobbyYaw = 0.4;
  private hudEmitAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private disposed = false;

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onToggleInventoryCb?: () => void;
  private onToggleMapCb?: () => void;

  constructor(
    saveManager: SaveManager,
    onHudUpdate: (snap: HudSnapshot) => void,
    onToggleInventory?: () => void,
    onToggleMap?: () => void
  ) {
    this.saveManager = saveManager;
    this.audio = new AudioManager();
    this.input = new InputManager();
    this.network = new NetworkClient();
    this.inventory = new Inventory();
    this.onHudUpdate = onHudUpdate;
    this.onToggleInventoryCb = onToggleInventory;
    this.onToggleMapCb = onToggleMap;

    const s = this.saveManager.getProfile().settings;
    this.audio.setVolumes(s.masterVolume, s.sfxVolume, s.musicVolume);
  }

  public async init(container: HTMLElement): Promise<void> {
    await RAPIER.init();
    if (this.disposed) return;

    const profile = this.saveManager.getProfile();
    this.sceneMgr = new SceneManager(container, profile.settings.graphics, profile.settings.fov);
    this.world = new RAPIER.World({ x: 0, y: -22, z: 0 });

    this.terrain = new Terrain(this.sceneMgr.maxAnisotropy);
    this.island = new Island(
      this.sceneMgr.scene,
      this.world,
      RAPIER,
      this.terrain,
      this.sceneMgr.maxAnisotropy
    );
    this.storm = new Storm(this.sceneMgr.scene);
    this.lootManager = new LootManager(this.sceneMgr.scene, this.terrain);
    this.buildSystem = new BuildSystem(
      this.sceneMgr.scene,
      this.world,
      RAPIER,
      this.terrain,
      this.sceneMgr.maxAnisotropy
    );

    const skin = SKINS_CATALOG.find((s) => s.id === profile.equippedSkin) || SKINS_CATALOG[0];
    const glider = GLIDERS_CATALOG.find((g) => g.id === profile.equippedGlider) || GLIDERS_CATALOG[0];

    this.player = new PlayerController(
      this.sceneMgr.scene,
      this.world,
      RAPIER,
      this.terrain,
      skin,
      glider.color
    );
    this.vehicleManager = new VehicleManager(this.sceneMgr.scene, this.terrain);
    this.transportBus = new TransportBus(this.sceneMgr.scene);
    this.botManager = new BotManager(
      this.sceneMgr.scene,
      this.terrain,
      this.storm,
      this.island,
      this.buildSystem,
      this.lootManager,
      this.audio
    );
    this.remotePlayers = new RemotePlayerManager(this.sceneMgr.scene);
    this.weaponManager = new WeaponManager(
      this.sceneMgr.scene,
      this.audio,
      this.island,
      this.buildSystem,
      this.botManager,
      this.remotePlayers
    );

    this.network.onMessage((msg) => this.handleServerMessage(msg));

    this.input.attach(this.sceneMgr.renderer.domElement, () => {
      this.emitHudSnapshot();
    });

    this.saveManager.subscribe((updated) => this.applyProfileChanges(updated));
    this.setupLobbyScene();
    this.sceneMgr.prewarmShaders();

    this.sceneMgr.startLoop((dt, elapsed) => this.tick(dt, elapsed));
  }

  private applyProfileChanges(profile: PlayerProfile): void {
    this.sceneMgr?.applyQuality(profile.settings.graphics);
    this.sceneMgr?.setFov(profile.settings.fov);
    this.audio.setVolumes(
      profile.settings.masterVolume,
      profile.settings.sfxVolume,
      profile.settings.musicVolume
    );
    const skin = SKINS_CATALOG.find((s) => s.id === profile.equippedSkin) || SKINS_CATALOG[0];
    const glider = GLIDERS_CATALOG.find((g) => g.id === profile.equippedGlider) || GLIDERS_CATALOG[0];
    this.player?.model.applySkin(skin, glider.color);
  }

  private setupLobbyScene(): void {
    this.phase = 'menu';
    this.input.exitPointerLock();
    this.input.uiBlocksInput = true;
    this.buildSystem.enabled = false;
    this.buildSystem.clear();
    this.lootManager.clear();
    this.botManager.clear();
    this.remotePlayers?.clear();
    this.vehicleManager.clear();
    this.weaponManager.clearEffects();
    this.weaponManager.onOnlineShot = undefined;
    this.weaponManager.onOnlineStructureDamage = undefined;
    this.transportBus.stop();
    this.activeVehicle = null;
    this.isOnline = false;
    this.onlineRoomCode = null;

    // Scenic overlook above Solar City
    const x = -6;
    const z = 78;
    const y = this.terrain.getHeightAt(x, z);
    this.player.resetForMatch(new THREE.Vector3(x, y, z), false);
    this.player.characterYaw = 0.25;
    this.player.model.root.rotation.y = 0.25;
    this.player.model.setHeldItem('assault_rifle', 'rare');
    this.emitHudSnapshot();
  }

  public startMatch(mode: GameMode): void {
    this.audio.unlock();
    this.audio.startAmbientMusic();
    this.isOnline = false;
    this.onlineRoomCode = null;
    this.weaponManager.onOnlineShot = undefined;
    this.weaponManager.onOnlineStructureDamage = undefined;
    this.remotePlayers.clear();
    this.mode = mode;
    this.phase = 'loading';
    this.emitHudSnapshot();

    // Reset match state
    this.matchTime = 0;
    this.eliminations = 0;
    this.damageDealt = 0;
    this.chestsOpened = 0;
    this.structuresBuilt = 0;
    this.xpEarned = 0;
    this.feed = [];
    this.mapMarker = null;
    this.activeVehicle = null;
    this.isUsingConsumable = false;
    this.supplyDropTimer = 40;

    this.storm.reset(mode === 'practice');
    this.buildSystem.clear();
    this.buildSystem.enabled = false;
    this.weaponManager.clearEffects();
    this.lootManager.populateWorld(this.island.chestPositions, this.island.groundLootPositions);
    this.vehicleManager.spawnAll(this.island.vehicleSpawns);

    const teamSize = mode === 'duos' ? 2 : mode === 'squads' ? 4 : mode === 'squad10' ? 10 : 1;
    const botCount = mode === 'practice' ? 8 : 49;
    this.totalPlayers = botCount + 1;
    this.placement = this.totalPlayers;
    this.inventory.reset(mode === 'practice');
    this.syncHeldWeaponModel();

    if (mode !== 'practice') {
      this.transportBus.startFlight();
      this.player.resetForMatch(this.transportBus.position.clone(), true);
      this.botManager.spawnBots(
        botCount,
        teamSize,
        new THREE.Vector3(0, 5, 45),
        false,
        mode === 'squad10'
      );
      this.phase = 'bus';
      const modeLabel =
        mode === 'squad10' ? 'SQUAD 10 · 5 ARMED + 5 MEDICS' : mode.toUpperCase();
      this.pushNotification(`ABOARD SKY-CARRIER (${modeLabel}) — PRESS SPACE TO DROP`);
    } else {
      const startY = this.terrain.getHeightAt(0, 52) + 0.5;
      const startPos = new THREE.Vector3(0, startY, 52);
      this.player.resetForMatch(startPos, false);
      this.botManager.spawnBots(botCount, 1, startPos, true, false);
      this.phase = 'playing';
      this.pushNotification('PRACTICE MATCH STARTED — ELIMINATE ALL BOTS');
    }

    this.input.uiBlocksInput = false;
    this.input.requestPointerLock();
    this.emitHudSnapshot();
  }

  private startOnlineMatch(msg: Extract<ServerNetMessage, { type: 'match:started' }>): void {
    this.audio.unlock();
    this.audio.startAmbientMusic();
    this.isOnline = true;
    this.onlineRoomCode = msg.roomCode;
    this.mode = 'online';
    this.phase = 'loading';
    this.matchTime = 0;
    this.eliminations = 0;
    this.damageDealt = 0;
    this.chestsOpened = 0;
    this.structuresBuilt = 0;
    this.xpEarned = 0;
    this.feed = [];
    this.mapMarker = null;
    this.activeVehicle = null;
    this.isUsingConsumable = false;

    this.botManager.clear();
    this.remotePlayers.clear();
    this.buildSystem.clear();
    this.buildSystem.enabled = false;
    this.weaponManager.clearEffects();

    this.lootManager.populateWorld(
      this.island.chestPositions,
      this.island.groundLootPositions,
      msg.matchSeed
    );
    for (const cIdx of msg.openedChests) this.lootManager.openChestByIndex(cIdx);
    for (const lIdx of msg.collectedLoot) this.lootManager.removeLootByIndex(lIdx);
    for (const d of msg.supplyDrops) {
      if (!d.opened) this.lootManager.spawnSupplyDrop(d.x, d.z, d.id);
    }
    for (const st of msg.structures) {
      this.buildSystem.placeStructure(
        st.type,
        st.material,
        new THREE.Vector3(st.x, st.y, st.z),
        st.yaw,
        st.key
      );
    }
    this.vehicleManager.spawnAll(this.island.vehicleSpawns);

    this.weaponManager.onOnlineShot = (info) => {
      this.network.send({
        type: 'player:fire',
        origin: [info.origin.x, info.origin.y, info.origin.z],
        muzzlePos: [info.muzzlePos.x, info.muzzlePos.y, info.muzzlePos.z],
        endPoint: [info.endPoint.x, info.endPoint.y, info.endPoint.z],
        weaponCategory: info.weaponCategory,
        weaponRarity: info.weaponRarity,
        hitTargetId: info.hitTargetId,
        hitIsHeadshot: info.hitIsHeadshot,
        hitStructureKey: info.hitStructureKey,
      });
    };
    this.weaponManager.onOnlineStructureDamage = (key, amount) => {
      this.network.send({ type: 'build:damage', key, amount });
    };

    this.storm.applyOnlineState(msg.storm, 0);
    this.totalPlayers = msg.players.length;
    this.onlineAliveCount = msg.players.filter((p) => p.alive).length;
    this.placement = this.totalPlayers;

    this.inventory.reset(false);
    this.syncHeldWeaponModel();

    this.transportBus.startFlight(msg.busAngle, msg.busProgress);
    this.player.resetForMatch(this.transportBus.position.clone(), true);
    this.remotePlayers.syncSnapshot(msg.players, this.network.playerId);

    this.phase = 'bus';
    this.pushNotification(`ONLINE MATCH (${msg.roomCode}) — PRESS SPACE TO DROP`);
    this.input.uiBlocksInput = false;
    this.input.requestPointerLock();
    this.emitHudSnapshot();
  }

  private handleServerMessage(msg: ServerNetMessage): void {
    if (msg.type === 'match:started') {
      this.startOnlineMatch(msg);
      return;
    }
    if (!this.isOnline) return;

    if (msg.type === 'world:snapshot') {
      this.onlineAliveCount = msg.aliveCount;
      this.totalPlayers = msg.totalPlayers;
      if (this.phase === 'bus') {
        this.transportBus.syncProgress(msg.busProgress);
      }
      this.storm.applyOnlineState(msg.storm, performance.now() * 0.001);
      const adjusted = msg.players.map((p) =>
        p.isBot
          ? { ...p, y: Math.max(0.5, this.terrain.getHeightAt(p.x, p.z)) }
          : p
      );
      this.remotePlayers.syncSnapshot(adjusted, this.network.playerId);
    } else if (msg.type === 'world:shot') {
      if (msg.shooterId === this.network.playerId) return;
      const from = new THREE.Vector3(msg.muzzlePos[0], msg.muzzlePos[1], msg.muzzlePos[2]);
      const to = new THREE.Vector3(msg.endPoint[0], msg.endPoint[1], msg.endPoint[2]);
      const col =
        msg.weaponCategory === 'bandage'
          ? 0x34d399
          : msg.weaponCategory === 'energy'
          ? 0x22d3ee
          : RARITY_COLORS[msg.weaponRarity]?.num ?? 0xfacc15;
      this.weaponManager.spawnTracer(from, to, col);
      if (msg.weaponCategory === 'bandage') {
        this.remotePlayers.triggerHealAnim(msg.shooterId);
      } else {
        this.remotePlayers.triggerShotAnim(msg.shooterId);
        const dist = this.player.position.distanceTo(from);
        this.audio.playWeaponFire(
          msg.weaponCategory === 'pickaxe' ? 'pistol' : msg.weaponCategory,
          dist
        );
      }
    } else if (msg.type === 'player:damaged') {
      if (msg.victimId === this.network.playerId) {
        this.player.health = msg.health;
        this.player.shield = msg.shield;
        if (msg.attackerId !== 'storm' && msg.attackerId !== 'medic' && msg.damage > 0) {
          this.damageIndicatorAt = performance.now();
        }
      }
      if (msg.attackerId === this.network.playerId && msg.damage > 0) {
        this.damageDealt += msg.damage;
      }
    } else if (msg.type === 'player:eliminated') {
      const killerLabel = msg.killerId === this.network.playerId ? 'You' : msg.killerName;
      const victimLabel = msg.victimId === this.network.playerId ? 'You' : msg.victimName;
      this.pushFeed(killerLabel, victimLabel, msg.weaponName, msg.isHeadshot);
      this.onlineAliveCount = msg.aliveCount;
      if (msg.killerId === this.network.playerId) {
        this.eliminations++;
        this.pushNotification(`ELIMINATED ${msg.victimName.toUpperCase()}!`);
      }
      if (msg.victimId === this.network.playerId && this.player.alive) {
        this.player.alive = false;
        this.triggerEliminated(msg.placement);
      }
    } else if (msg.type === 'world:chest_opened') {
      this.lootManager.openChestByIndex(msg.chestIndex);
    } else if (msg.type === 'world:loot_collected') {
      this.lootManager.removeLootByIndex(msg.lootIndex);
    } else if (msg.type === 'world:supply_drop_spawned') {
      this.lootManager.spawnSupplyDrop(msg.drop.x, msg.drop.z, msg.drop.id);
      this.pushNotification('SUPPLY DROP INCOMING ON THE ISLAND!');
    } else if (msg.type === 'world:supply_drop_opened') {
      this.lootManager.openSupplyDropById(msg.dropId);
    } else if (msg.type === 'build:placed') {
      this.buildSystem.placeStructure(
        msg.structure.type,
        msg.structure.material,
        new THREE.Vector3(msg.structure.x, msg.structure.y, msg.structure.z),
        msg.structure.yaw,
        msg.structure.key
      );
    } else if (msg.type === 'build:damaged') {
      this.buildSystem.setStructureHpByKey(msg.key, msg.hp);
    } else if (msg.type === 'build:destroyed') {
      this.buildSystem.removeStructureByKey(msg.key);
    } else if (msg.type === 'match:ended') {
      const mine = msg.placements.find((p) => p.id === this.network.playerId);
      if (msg.winnerId === this.network.playerId || mine?.placement === 1) {
        this.triggerVictory();
      } else if (this.phase === 'bus' || this.phase === 'skydive' || this.phase === 'playing') {
        this.triggerEliminated(mine?.placement ?? 2);
      }
    }
  }

  public returnToLobby(): void {
    if (this.isOnline) {
      this.network.send({ type: 'lobby:leave' });
    }
    this.setupLobbyScene();
  }

  public setUiModalOpen(open: boolean): void {
    this.input.uiBlocksInput = open;
    if (open) {
      this.input.exitPointerLock();
    } else if (this.phase === 'bus' || this.phase === 'skydive' || this.phase === 'playing') {
      this.input.requestPointerLock();
    }
  }

  public setMapMarker(marker: MapMarker | null): void {
    this.mapMarker = marker;
    this.emitHudSnapshot();
  }

  public selectSlot(idx: number): void {
    if (idx < -1 || idx > 4) return;
    this.cancelConsumable();
    this.cancelReload();
    this.buildSystem.enabled = false;
    this.inventory.activeSlot = idx;
    this.syncHeldWeaponModel();
    this.emitHudSnapshot();
  }

  public dropInventorySlot(idx: number): void {
    const dropped = this.inventory.dropSlot(idx);
    if (dropped) {
      const dropPos = this.player.position
        .clone()
        .add(new THREE.Vector3(Math.sin(this.player.characterYaw) * 1.5, 0.1, Math.cos(this.player.characterYaw) * 1.5));
      this.lootManager.dropSlotAsLoot(dropPos, dropped);
      this.syncHeldWeaponModel();
      this.emitHudSnapshot();
    }
  }

  public swapInventorySlots(a: number, b: number): void {
    this.inventory.swapSlots(a, b);
    this.syncHeldWeaponModel();
    this.emitHudSnapshot();
  }

  private syncHeldWeaponModel(): void {
    if (this.buildSystem.enabled) {
      this.player.model.setHeldItem('none');
      return;
    }
    if (this.inventory.activeSlot === -1) {
      this.player.model.setHeldItem('pickaxe');
      return;
    }
    const item = this.inventory.getActiveItem();
    if (item?.kind === 'weapon' && item.weapon) {
      this.player.model.setHeldItem(item.weapon.category, item.weapon.rarity);
    } else {
      this.player.model.setHeldItem('none');
    }
  }

  private pushNotification(msg: string): void {
    this.notification = msg;
    this.notificationTimer = 4.0;
  }

  private pushFeed(killer: string, victim: string, weapon: string, isHeadshot: boolean): void {
    this.feed.unshift({
      id: this.feedId++,
      killer,
      victim,
      weapon,
      isHeadshot,
      timestamp: performance.now(),
    });
    if (this.feed.length > 5) this.feed.pop();
  }

  private cancelReload(): void {
    this.weaponManager.isReloading = false;
    this.weaponManager.reloadTimer = 0;
  }

  private cancelConsumable(): void {
    this.isUsingConsumable = false;
    this.consumableTimer = 0;
  }

  private tick(dt: number, elapsed: number): void {
    // FPS counter
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.notificationTimer > 0) {
      this.notificationTimer -= dt;
      if (this.notificationTimer <= 0) this.notification = null;
    }

    // Lobby mode
    if (this.phase === 'menu') {
      this.lobbyYaw += dt * 0.28;
      this.player.model.updateAnimation(dt, 'idle', false);
      const focus = this.player.position.clone().add(new THREE.Vector3(0, 1.15, 0));
      this.sceneMgr.camera.position.set(
        focus.x + Math.sin(this.lobbyYaw) * 3.8,
        focus.y + 0.55,
        focus.z + Math.cos(this.lobbyYaw) * 3.8
      );
      this.sceneMgr.camera.lookAt(focus);
      this.sceneMgr.updateEnvironment(elapsed, this.player.position, false);
      this.input.endFrame();
      return;
    }

    // Victory / Eliminated slow orbital camera
    if (this.phase === 'victory' || this.phase === 'eliminated') {
      this.lobbyYaw += dt * 0.45;
      this.player.model.updateAnimation(dt, this.phase === 'victory' ? 'victory' : 'elimination', false);
      const focus = this.player.position.clone().add(new THREE.Vector3(0, 1.1, 0));
      this.sceneMgr.camera.position.set(
        focus.x + Math.sin(this.lobbyYaw) * 4.5,
        focus.y + 1.4,
        focus.z + Math.cos(this.lobbyYaw) * 4.5
      );
      this.sceneMgr.camera.lookAt(focus);
      this.sceneMgr.updateEnvironment(elapsed, this.player.position, false);
      this.input.endFrame();
      return;
    }

    // Active Match Simulation
    this.matchTime += dt;
    this.world.step();

    // Shortcuts (Tab = Inventory, M = Map)
    if (this.input.consumeJustPressed('Tab')) {
      this.onToggleInventoryCb?.();
    }
    if (this.input.consumeJustPressed('KeyM')) {
      this.onToggleMapCb?.();
    }

    const settings = this.saveManager.getProfile().settings;
    this.player.updateLook(this.input, settings.mouseSensitivity, settings.invertY);

    // Phase: Bus
    if (this.phase === 'bus') {
      const reachedEnd = this.transportBus.update(dt);
      this.player.position.copy(this.transportBus.position);
      if (this.input.consumeJustPressed('Space') || reachedEnd) {
        this.player.inBus = false;
        this.player.skydiving = true;
        this.player.gliding = false;
        this.player.teleport(this.transportBus.position.clone().add(new THREE.Vector3(0, -3, 0)));
        this.phase = 'skydive';
        this.audio.playJump();
        this.pushNotification('SKYDIVING — PRESS SPACE TO DEPLOY GLIDER');
      }
      this.player.updateCamera(dt, this.sceneMgr.camera, [], settings.fov, this.transportBus.position, 20);
      this.sceneMgr.updateEnvironment(elapsed, this.transportBus.position, false);
      this.updateMatchWorld(dt, elapsed);
      this.input.endFrame();
      return;
    }

    // Phase: Skydive -> transition to playing once grounded
    if (this.phase === 'skydive') {
      this.transportBus.update(dt);
      this.player.updateMovement(dt, this.input, this.audio, false);
      if (this.player.grounded) {
        this.phase = 'playing';
        this.botManager.teleportTeammatesNear(this.player.position);
        this.pushNotification('LANDED — FIND WEAPONS AND SURVIVE THE STORM');
      }
      this.player.updateCamera(dt, this.sceneMgr.camera, this.island.solidMeshes, settings.fov);
      this.sceneMgr.updateEnvironment(elapsed, this.player.position, false);
      this.updateMatchWorld(dt, elapsed);
      this.input.endFrame();
      return;
    }

    // Phase: Playing
    this.handlePlayingControls(dt);
    this.player.updateMovement(dt, this.input, this.audio, this.activeVehicle !== null);

    if (this.activeVehicle) {
      this.vehicleManager.updateActiveVehicle(
        this.activeVehicle,
        dt,
        this.input,
        this.island.staticBoxes
      );
      this.player.teleport(
        this.activeVehicle.position.clone().add(new THREE.Vector3(0, 0.35, 0))
      );
      this.player.updateCamera(
        dt,
        this.sceneMgr.camera,
        this.island.solidMeshes,
        settings.fov,
        this.activeVehicle.position.clone().add(new THREE.Vector3(0, 1.4, 0)),
        7.5
      );
    } else {
      const worldColliders = [...this.island.solidMeshes, ...this.buildSystem.solidMeshes];
      this.player.updateCamera(dt, this.sceneMgr.camera, worldColliders, settings.fov);
    }

    const inStorm = !this.storm.isInsideSafeZone(this.player.position.x, this.player.position.z);
    if (inStorm && this.player.alive) {
      if (!this.isOnline) {
        this.damagePlayer(this.storm.damagePerSec * dt, this.player.position, 'The Storm', 'Storm', true);
      }
      this.stormAudioTimer -= dt;
      if (this.stormAudioTimer <= 0) {
        this.stormAudioTimer = 1.1;
        this.audio.playStormPulse();
      }
    }

    this.sceneMgr.updateEnvironment(elapsed, this.player.position, inStorm);
    this.updateMatchWorld(dt, elapsed);
    this.input.endFrame();
  }

  private handlePlayingControls(dt: number): void {
    // Vehicle enter/exit or Chest/Loot interaction via E
    if (this.input.consumeJustPressed('KeyE')) {
      if (this.activeVehicle) {
        this.activeVehicle.occupied = false;
        const exitPos = this.activeVehicle.position.clone().add(new THREE.Vector3(2.2, 0.4, 0));
        this.activeVehicle = null;
        this.player.teleport(exitPos);
        this.emitHudSnapshot();
        return;
      }

      const interacted = this.tryInteract();
      if (interacted) return;

      const nearVehicle = this.vehicleManager.findNearest(this.player.position, 4.2);
      if (nearVehicle) {
        this.cancelConsumable();
        this.cancelReload();
        this.buildSystem.enabled = false;
        this.activeVehicle = nearVehicle;
        nearVehicle.occupied = true;
        this.pushNotification(`DRIVING ${nearVehicle.name.toUpperCase()}`);
        this.emitHudSnapshot();
        return;
      }
    }

    if (this.activeVehicle) return;

    // Toggle Building mode via Q or B
    if (this.input.consumeJustPressed('KeyQ') || this.input.consumeJustPressed('KeyB')) {
      this.buildSystem.enabled = !this.buildSystem.enabled;
      this.cancelConsumable();
      this.cancelReload();
      this.syncHeldWeaponModel();
    }

    // Pickaxe toggle via F or X or Backquote
    if (this.input.consumeJustPressed('KeyF') || this.input.consumeJustPressed('KeyX')) {
      this.selectSlot(-1);
    }

    // Number keys 1..5
    const digitMap: { code: string; idx: number; struct?: StructureType }[] = [
      { code: 'Digit1', idx: 0, struct: 'wall' },
      { code: 'Digit2', idx: 1, struct: 'floor' },
      { code: 'Digit3', idx: 2, struct: 'ramp' },
      { code: 'Digit4', idx: 3, struct: 'roof' },
      { code: 'Digit5', idx: 4 },
    ];
    for (const d of digitMap) {
      if (this.input.consumeJustPressed(d.code)) {
        if (this.buildSystem.enabled && d.struct) {
          this.buildSystem.selectedType = d.struct;
        } else {
          this.selectSlot(d.idx);
        }
      }
    }

    // Cycle material via G
    if (this.input.consumeJustPressed('KeyG')) {
      const mat = this.buildSystem.cycleMaterial();
      this.pushNotification(`BUILD MATERIAL: ${mat.toUpperCase()}`);
    }

    // Building mode placement & RMB cancel
    if (this.buildSystem.enabled) {
      this.buildSystem.updatePreview(
        this.player.position,
        this.player.yaw,
        this.player.pitch,
        this.inventory.materials
      );
      if (this.input.leftMouseJustPressed) {
        const placed = this.buildSystem.tryPlacePlayerStructure(this.inventory.materials);
        if (placed) {
          this.structuresBuilt++;
          this.player.model.triggerBuild();
          this.audio.playBuild(this.buildSystem.selectedMaterial);
          if (this.isOnline) {
            this.network.send({
              type: 'build:place',
              key: placed.key,
              structureType: placed.type,
              material: placed.material,
              x: placed.position.x,
              y: placed.position.y,
              z: placed.position.z,
              yaw: placed.yaw,
            });
          }
        }
      }
      if (this.input.rightMouseJustPressed) {
        this.buildSystem.enabled = false;
        this.syncHeldWeaponModel();
      }
      return;
    } else {
      this.buildSystem.updatePreview(
        this.player.position,
        this.player.yaw,
        this.player.pitch,
        this.inventory.materials
      );
    }

    // Active Consumable timer
    if (this.isUsingConsumable) {
      if (this.player.sprinting || this.input.leftMouseJustPressed) {
        this.cancelConsumable();
      } else {
        this.consumableTimer -= dt;
        if (this.consumableTimer <= 0) {
          this.finishConsumable();
        }
        return;
      }
    }

    // Active Weapon Reload timer
    const activeItem = this.inventory.getActiveItem();
    if (this.weaponManager.isReloading) {
      this.weaponManager.reloadTimer -= dt;
      if (this.weaponManager.reloadTimer <= 0) {
        this.weaponManager.isReloading = false;
        if (activeItem?.kind === 'weapon' && activeItem.weapon) {
          const needed = activeItem.weapon.magSize - (activeItem.ammoInMag ?? 0);
          const avail = this.inventory.ammo[activeItem.weapon.ammoType];
          const take = Math.min(needed, avail);
          activeItem.ammoInMag = (activeItem.ammoInMag ?? 0) + take;
          this.inventory.ammo[activeItem.weapon.ammoType] -= take;
        }
      }
    }

    // R to reload
    if (this.input.consumeJustPressed('KeyR') && activeItem?.kind === 'weapon' && activeItem.weapon) {
      const inMag = activeItem.ammoInMag ?? 0;
      const avail = this.inventory.ammo[activeItem.weapon.ammoType];
      if (!this.weaponManager.isReloading && inMag < activeItem.weapon.magSize && avail > 0) {
        this.weaponManager.isReloading = true;
        this.weaponManager.reloadTotal = activeItem.weapon.reloadTime;
        this.weaponManager.reloadTimer = activeItem.weapon.reloadTime;
        this.player.model.triggerReload();
        this.audio.playReload();
      }
    }

    // Left Click: Shoot / Pickaxe / Use Consumable
    if (!this.input.pointerLocked) return;

    if (this.inventory.activeSlot === -1) {
      if (this.input.leftMouseJustPressed || this.input.leftMouseDown) {
        this.sceneMgr.camera.getWorldDirection(_camDir);
        const origin = this.sceneMgr.camera.position.clone();
        this.weaponManager.swingPickaxe(
          origin,
          _camDir,
          this.player.position,
          (mat, amount) => {
            this.inventory.materials[mat] += amount;
            this.player.model.triggerBuild();
          },
          (bot, killer, wpn, hs) => this.handleBotEliminated(bot, killer, wpn, hs),
          (dmg, hs) => this.handlePlayerHitFeedback(dmg, hs),
          this.sceneMgr.camera
        );
      }
      return;
    }

    if (activeItem?.kind === 'consumable' && activeItem.consumable) {
      if (this.input.leftMouseJustPressed) {
        this.startConsumable(this.inventory.activeSlot);
      }
      return;
    }

    if (activeItem?.kind === 'weapon' && activeItem.weapon) {
      const wantsFire = activeItem.weapon.automatic
        ? this.input.leftMouseDown
        : this.input.leftMouseJustPressed;
      if (wantsFire && !this.weaponManager.isReloading) {
        const mag = activeItem.ammoInMag ?? 0;
        if (mag <= 0) {
          const avail = this.inventory.ammo[activeItem.weapon.ammoType];
          if (avail > 0) {
            this.weaponManager.isReloading = true;
            this.weaponManager.reloadTotal = activeItem.weapon.reloadTime;
            this.weaponManager.reloadTimer = activeItem.weapon.reloadTime;
            this.player.model.triggerReload();
            this.audio.playReload();
          }
          return;
        }

        // Compute aim point from center crosshair raycast
        this.sceneMgr.camera.getWorldDirection(_camDir);
        _aimRaycaster.set(this.sceneMgr.camera.position, _camDir);
        _aimRaycaster.far = activeItem.weapon.range;
        const aimTargets = [
          ...this.island.solidMeshes,
          ...this.buildSystem.solidMeshes,
          ...this.botManager.botHitMeshes,
        ];
        const aimHits = _aimRaycaster.intersectObjects(aimTargets, false);
        const aimPoint =
          aimHits.length > 0
            ? aimHits[0].point
            : this.sceneMgr.camera.position.clone().addScaledVector(_camDir, activeItem.weapon.range);

        this.player.model.handMount.getWorldPosition(_muzzlePos);
        const bulletDir = aimPoint.clone().sub(_muzzlePos).normalize();

        const fired = this.weaponManager.fireWeapon(
          activeItem.weapon,
          _muzzlePos,
          this.sceneMgr.camera.position,
          _camDir,
          this.player.aiming,
          this.player.position,
          this.sceneMgr.camera,
          (dmg, hs) => this.handlePlayerHitFeedback(dmg, hs),
          (bot, killer, wpn, hs) => this.handleBotEliminated(bot, killer, wpn, hs)
        );
        if (fired) {
          // Ensure bulletDir referenced cleanly
          void bulletDir;
          activeItem.ammoInMag = mag - 1;
          this.player.model.triggerShoot();
          this.player.addRecoil(activeItem.weapon.recoil);
        }
      }
    }
  }

  private startConsumable(slotIdx: number): void {
    const slot = this.inventory.slots[slotIdx];
    if (!slot || slot.kind !== 'consumable' || !slot.consumable) return;
    const c = slot.consumable;
    if (c.healAmount > 0 && this.player.health >= c.maxHealTo && c.shieldAmount === 0) {
      this.pushNotification('HEALTH ALREADY AT MAX FOR THIS ITEM');
      return;
    }
    if (c.shieldAmount > 0 && this.player.shield >= c.maxShieldTo && c.healAmount === 0) {
      this.pushNotification('SHIELD ALREADY AT MAX FOR THIS ITEM');
      return;
    }
    this.isUsingConsumable = true;
    this.consumableTotal = c.useTime;
    this.consumableTimer = c.useTime;
    this.consumableName = c.name;
    this.consumableSlotIdx = slotIdx;
  }

  private finishConsumable(): void {
    this.isUsingConsumable = false;
    const slot = this.inventory.slots[this.consumableSlotIdx];
    if (!slot || slot.kind !== 'consumable' || !slot.consumable) return;
    const c = slot.consumable;
    if (c.healAmount > 0) {
      this.player.health = Math.min(c.maxHealTo, this.player.health + c.healAmount);
    }
    if (c.shieldAmount > 0) {
      this.player.shield = Math.min(c.maxShieldTo, this.player.shield + c.shieldAmount);
    }
    if (c.speedBoostDuration) {
      this.player.speedBoostTimer = c.speedBoostDuration;
    }
    this.audio.playChestOpen();
    if (this.isOnline) {
      this.network.send({
        type: 'player:heal',
        health: this.player.health,
        shield: this.player.shield,
      });
    }
    slot.count = (slot.count ?? 1) - 1;
    if (slot.count <= 0) {
      this.inventory.slots[this.consumableSlotIdx] = null;
      const next = this.inventory.slots.findIndex((s) => s !== null);
      this.inventory.activeSlot = next !== -1 ? next : -1;
      this.syncHeldWeaponModel();
    }
    this.emitHudSnapshot();
  }

  private findNearestInteractable(): {
    type: 'chest' | 'drop' | 'loot' | 'vehicle';
    label: string;
    obj: WorldChest | SupplyDrop | WorldLootItem | VehicleInstance;
  } | null {
    const p = this.player.position;
    let bestDist = 3.4;
    let result: {
      type: 'chest' | 'drop' | 'loot' | 'vehicle';
      label: string;
      obj: WorldChest | SupplyDrop | WorldLootItem | VehicleInstance;
    } | null = null;

    for (const c of this.lootManager.chests) {
      if (c.opened) continue;
      const d = c.position.distanceTo(p);
      if (d < bestDist) {
        bestDist = d;
        result = { type: 'chest', label: '[E] Open Supply Chest', obj: c };
      }
    }

    for (const sd of this.lootManager.supplyDrops) {
      if (!sd.landed || sd.opened) continue;
      const d = sd.position.distanceTo(p);
      if (d < bestDist + 0.8) {
        bestDist = d;
        result = { type: 'drop', label: '[E] Open Supply Drop', obj: sd };
      }
    }

    for (const item of this.lootManager.lootItems) {
      if (item.collected) continue;
      const d = item.position.distanceTo(p);
      if (d < bestDist) {
        bestDist = d;
        result = { type: 'loot', label: `[E] Pick up ${item.label}`, obj: item };
      }
    }

    if (!result) {
      const v = this.vehicleManager.findNearest(p, 4.0);
      if (v) {
        result = { type: 'vehicle', label: `[E] Drive ${v.name}`, obj: v };
      }
    }

    return result;
  }

  private tryInteract(): boolean {
    const target = this.findNearestInteractable();
    if (!target || target.type === 'vehicle') return false;

    if (target.type === 'chest') {
      const chest = target.obj as WorldChest;
      this.lootManager.openChest(chest);
      this.chestsOpened++;
      this.audio.playChestOpen();
      if (this.isOnline) {
        this.network.send({ type: 'world:open_chest', chestIndex: chest.chestIndex });
      }
      this.emitHudSnapshot();
      return true;
    }

    if (target.type === 'drop') {
      const drop = target.obj as SupplyDrop;
      this.lootManager.openSupplyDrop(drop);
      this.chestsOpened++;
      this.audio.playChestOpen();
      if (this.isOnline) {
        this.network.send({ type: 'world:open_drop', dropId: drop.id });
      }
      this.emitHudSnapshot();
      return true;
    }

    if (target.type === 'loot') {
      const item = target.obj as WorldLootItem;
      let picked = false;
      if (item.kind === 'weapon' && item.weapon) {
        const res = this.inventory.addWeapon(item.weapon, item.ammoInMag);
        if (res.dropped) {
          this.lootManager.dropSlotAsLoot(this.player.position.clone(), res.dropped);
        }
        this.lootManager.removeLootItem(item);
        this.syncHeldWeaponModel();
        this.audio.playUiClick();
        picked = true;
      } else if (item.kind === 'consumable' && item.consumable) {
        const ok = this.inventory.addConsumable(item.consumable, item.count ?? 1);
        if (ok) {
          this.lootManager.removeLootItem(item);
          this.audio.playUiClick();
          picked = true;
        } else {
          this.pushNotification('INVENTORY FULL — PRESS TAB TO DROP AN ITEM');
        }
      } else if (item.kind === 'ammo' && item.ammoType) {
        this.inventory.ammo[item.ammoType] += item.count ?? 20;
        this.lootManager.removeLootItem(item);
        this.audio.playUiClick();
        picked = true;
      } else if (item.kind === 'material' && item.materialType) {
        this.inventory.materials[item.materialType] += item.count ?? 25;
        this.lootManager.removeLootItem(item);
        this.audio.playUiClick();
        picked = true;
      }
      if (picked && this.isOnline) {
        this.network.send({ type: 'world:pickup_loot', lootIndex: item.id });
      }
      this.emitHudSnapshot();
      return true;
    }

    return false;
  }

  private handlePlayerHitFeedback(dmg: number, isHeadshot: boolean): void {
    this.damageDealt += dmg;
    this.hitMarkerAt = performance.now();
    this.hitMarkerHeadshot = isHeadshot;
  }

  private handleBotEliminated(
    bot: BotEntity,
    killerName: string,
    weaponName: string,
    isHeadshot: boolean
  ): void {
    this.pushFeed(killerName, bot.name, weaponName, isHeadshot);
    if (killerName === 'You') {
      this.eliminations++;
      this.pushNotification(`ELIMINATED ${bot.name.toUpperCase()}!`);
    }

    const aliveEnemyBots = this.botManager.getEnemyAliveCount();
    if (aliveEnemyBots === 0 && this.player.alive && this.phase === 'playing') {
      this.triggerVictory();
    }
  }

  private damagePlayer(
    amount: number,
    attackerPos: THREE.Vector3,
    attackerName: string,
    weaponName: string,
    bypassShield = false
  ): void {
    if (!this.player.alive || (this.phase !== 'playing' && this.phase !== 'skydive')) return;
    void attackerPos;

    if (!bypassShield) {
      this.damageIndicatorAt = performance.now();
    }

    let remaining = amount;
    if (!bypassShield && this.player.shield > 0) {
      const absorbed = Math.min(this.player.shield, remaining);
      this.player.shield -= absorbed;
      remaining -= absorbed;
    }
    this.player.health = Math.max(0, this.player.health - remaining);

    if (this.player.health <= 0) {
      this.player.alive = false;
      this.pushFeed(attackerName, 'You', weaponName, false);
      this.triggerEliminated();
    }
  }

  private triggerVictory(): void {
    this.phase = 'victory';
    this.placement = 1;
    this.input.exitPointerLock();
    this.input.uiBlocksInput = true;
    this.audio.playVictory();
    this.xpEarned = 350 + this.eliminations * 120 + Math.round(this.damageDealt * 0.25);
    this.saveManager.recordMatchResult({
      won: true,
      placement: 1,
      eliminations: this.eliminations,
      damage: this.damageDealt,
      chestsOpened: this.chestsOpened,
      structuresBuilt: this.structuresBuilt,
      xpEarned: this.xpEarned,
    });
    this.emitHudSnapshot();
  }

  private triggerEliminated(forcedPlacement?: number): void {
    this.phase = 'eliminated';
    this.placement = forcedPlacement ?? this.botManager.getAliveCount() + 1;
    this.input.exitPointerLock();
    this.input.uiBlocksInput = true;
    this.xpEarned = Math.max(
      40,
      Math.round((this.totalPlayers - this.placement) * 25 + this.eliminations * 90 + this.damageDealt * 0.15)
    );
    this.saveManager.recordMatchResult({
      won: false,
      placement: this.placement,
      eliminations: this.eliminations,
      damage: this.damageDealt,
      chestsOpened: this.chestsOpened,
      structuresBuilt: this.structuresBuilt,
      xpEarned: this.xpEarned,
    });
    this.emitHudSnapshot();
  }

  private updateMatchWorld(dt: number, elapsed: number): void {
    this.island.update(dt, elapsed);
    this.lootManager.update(dt, elapsed);
    this.buildSystem.update(dt);

    if (!this.isOnline) {
      this.storm.update(dt, elapsed);

      // Periodic supply drops
      this.supplyDropTimer -= dt;
      if (this.supplyDropTimer <= 0) {
        this.supplyDropTimer = 45;
        const angle = Math.random() * Math.PI * 2;
        const r = Math.random() * Math.max(15, this.storm.currentRadius * 0.55);
        const dx = this.storm.currentCenter.x + Math.cos(angle) * r;
        const dz = this.storm.currentCenter.y + Math.sin(angle) * r;
        this.lootManager.spawnSupplyDrop(dx, dz);
        this.pushNotification('SUPPLY DROP INCOMING ON THE ISLAND!');
      }

      this.botManager.update(
        dt,
        this.player.position,
        this.player.alive && this.phase === 'playing',
        (amt, pos, name, wpn) => this.damagePlayer(amt, pos, name, wpn, false),
        (bot, killer, wpn, hs) => this.handleBotEliminated(bot, killer, wpn, hs),
        (from, to, col) => this.weaponManager.spawnTracer(from, to, col),
        this.matchTime,
        this.phase === 'bus',
        this.player.health,
        this.player.maxHealth,
        (amt) => {
          if (this.player.alive) {
            this.player.health = Math.min(this.player.maxHealth, this.player.health + amt);
          }
        }
      );
    } else {
      this.remotePlayers.update(dt, this.player.position);
      this.netStateAccum += dt;
      if (this.netStateAccum >= 0.065) {
        this.netStateAccum = 0;
        const activeItem = this.inventory.getActiveItem();
        const heldCategory = this.buildSystem.enabled
          ? 'none'
          : this.inventory.activeSlot === -1
          ? 'pickaxe'
          : activeItem?.kind === 'weapon' && activeItem.weapon
          ? activeItem.weapon.category
          : 'none';
        const heldRarity =
          activeItem?.kind === 'weapon' && activeItem.weapon ? activeItem.weapon.rarity : 'common';

        this.network.send({
          type: 'player:state',
          x: this.player.position.x,
          y: this.player.position.y,
          z: this.player.position.z,
          yaw: this.player.yaw,
          characterYaw: this.player.characterYaw,
          animState: this.player.currentAnimState,
          aiming: this.player.aiming,
          heldCategory,
          heldRarity,
          inBus: this.phase === 'bus',
        });
      }
    }

    this.weaponManager.update(
      dt,
      this.player.position,
      this.sceneMgr.camera,
      (dmg, hs) => this.handlePlayerHitFeedback(dmg, hs),
      (bot, killer, wpn, hs) => this.handleBotEliminated(bot, killer, wpn, hs),
      (impulse) => {
        this.player.velocity.add(impulse);
        this.player.grounded = false;
      }
    );

    // Throttled HUD snapshot push (~20Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }
  }

  private emitHudSnapshot(): void {
    const aliveBots = this.botManager ? this.botManager.getAliveCount() : 0;
    const aliveCount = this.isOnline
      ? Math.max(1, this.onlineAliveCount)
      : aliveBots + (this.player?.alive ? 1 : 0);
    const interact =
      this.phase === 'playing' && !this.activeVehicle
        ? this.findNearestInteractable()
        : null;

    const reloadProgress =
      this.weaponManager?.isReloading && this.weaponManager.reloadTotal > 0
        ? 1 - this.weaponManager.reloadTimer / this.weaponManager.reloadTotal
        : 0;
    const consProgress =
      this.isUsingConsumable && this.consumableTotal > 0
        ? 1 - this.consumableTimer / this.consumableTotal
        : 0;

    const inStorm =
      this.storm && this.player
        ? !this.storm.isInsideSafeZone(this.player.position.x, this.player.position.z)
        : false;

    const now = performance.now();
    this.feed = this.feed.filter((f) => now - f.timestamp < 7500);

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      health: Math.ceil(this.player?.health ?? 100),
      maxHealth: this.player?.maxHealth ?? 100,
      shield: Math.ceil(this.player?.shield ?? 0),
      maxShield: this.player?.maxShield ?? 100,
      aliveCount,
      totalPlayers: this.totalPlayers,
      eliminations: this.eliminations,
      damageDealt: Math.round(this.damageDealt),
      matchTime: this.matchTime,
      activeSlot: this.inventory.activeSlot,
      slots: this.inventory.slots.map((s) => (s ? { ...s } : null)),
      ammo: { ...this.inventory.ammo },
      materials: { ...this.inventory.materials },
      buildMode: this.buildSystem?.enabled ?? false,
      selectedStructure: this.buildSystem?.selectedType ?? 'wall',
      selectedMaterial: this.buildSystem?.selectedMaterial ?? 'wood',
      canPlaceBuild: this.buildSystem?.canPlace ?? false,
      isReloading: this.weaponManager?.isReloading ?? false,
      reloadProgress,
      isUsingConsumable: this.isUsingConsumable,
      consumableProgress: consProgress,
      consumableName: this.consumableName,
      isAiming: this.player?.aiming ?? false,
      isGliding: this.player?.gliding ?? false,
      isInBus: this.phase === 'bus',
      inVehicle: this.activeVehicle !== null,
      vehicleName: this.activeVehicle?.name ?? '',
      vehicleSpeed: Math.abs(Math.round((this.activeVehicle?.speed ?? 0) * 3.6)),
      stormPhase: this.storm?.phase ?? 1,
      stormTimeRemaining: Math.ceil(this.storm?.timeRemaining ?? 0),
      stormShrinking: this.storm?.shrinking ?? false,
      inStorm,
      stormDamagePerSec: this.storm?.damagePerSec ?? 2,
      stormCurrentCenter: {
        x: this.storm?.currentCenter.x ?? 0,
        z: this.storm?.currentCenter.y ?? 0,
      },
      stormCurrentRadius: this.storm?.currentRadius ?? 360,
      stormNextCenter: {
        x: this.storm?.nextCenter.x ?? 0,
        z: this.storm?.nextCenter.y ?? 0,
      },
      stormNextRadius: this.storm?.nextRadius ?? 215,
      playerPos: {
        x: this.player?.position.x ?? 0,
        y: this.player?.position.y ?? 0,
        z: this.player?.position.z ?? 0,
        yaw: this.player?.yaw ?? 0,
      },
      interactPrompt: this.activeVehicle ? '[E] Exit Vehicle' : interact?.label ?? null,
      pointerLocked: this.input.pointerLocked,
      hitMarkerAt: this.hitMarkerAt,
      hitMarkerHeadshot: this.hitMarkerHeadshot,
      damageIndicatorAt: this.damageIndicatorAt,
      notification: this.notification,
      feed: [...this.feed],
      damageNumbers: [...(this.weaponManager?.damageNumbers ?? [])],
      mapMarker: this.mapMarker,
      teammates: this.isOnline
        ? this.remotePlayers
          ? this.remotePlayers.getTeammates()
          : []
        : this.botManager
        ? this.botManager.getTeammates()
        : [],
      isOnline: this.isOnline,
      onlineRoomCode: this.onlineRoomCode,
      onlinePingMs: this.network.pingMs,
      fps: this.currentFps,
      xpEarned: this.xpEarned,
      placement: this.placement,
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.network.disconnect();
    this.audio.stopAmbientMusic();
    this.input.detach();
    this.sceneMgr?.dispose();
  }
}
