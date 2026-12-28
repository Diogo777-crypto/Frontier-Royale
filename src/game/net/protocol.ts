import type {
  AnimState,
  MaterialType,
  Rarity,
  StructureType,
  WeaponCategory,
} from '../types.ts';

export type OnlineRoomPhase = 'lobby' | 'bus' | 'playing' | 'ended';
export type OnlineSubMode = 'solo' | 'duos' | 'squads' | 'squad10';

export interface RoomSummary {
  id: string;
  code: string;
  hostName: string;
  playerCount: number;
  maxPlayers: number;
  phase: OnlineRoomPhase;
  subMode: OnlineSubMode;
  isPublic: boolean;
  fillBots: boolean;
}

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  skinId: string;
  gliderId: string;
  ready: boolean;
  isHost: boolean;
  teamId: number;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  teamId: number;
  role?: 'fighter' | 'medic';
  skinId: string;
  gliderId: string;
  isBot: boolean;
  alive: boolean;
  health: number;
  shield: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  characterYaw: number;
  animState: AnimState;
  aiming: boolean;
  heldCategory: WeaponCategory | 'pickaxe' | 'bandage' | 'none';
  heldRarity: Rarity;
  inBus: boolean;
  eliminations: number;
}

export interface OnlineStormState {
  phase: number;
  shrinking: boolean;
  timeRemaining: number;
  damagePerSec: number;
  currentCenterX: number;
  currentCenterZ: number;
  currentRadius: number;
  nextCenterX: number;
  nextCenterZ: number;
  nextRadius: number;
}

export interface OnlineStructureState {
  key: string;
  type: StructureType;
  material: MaterialType;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
}

export interface OnlineSupplyDropState {
  id: number;
  x: number;
  z: number;
  opened: boolean;
}

export type ClientNetMessage =
  | {
      type: 'lobby:create';
      name: string;
      skinId: string;
      gliderId: string;
      isPublic: boolean;
      fillBots: boolean;
      subMode?: OnlineSubMode;
    }
  | {
      type: 'lobby:join';
      code: string;
      name: string;
      skinId: string;
      gliderId: string;
    }
  | {
      type: 'lobby:quick_match';
      name: string;
      skinId: string;
      gliderId: string;
      subMode?: OnlineSubMode;
    }
  | { type: 'lobby:leave' }
  | { type: 'lobby:ready'; ready: boolean }
  | { type: 'lobby:set_fill_bots'; fillBots: boolean }
  | { type: 'lobby:set_submode'; subMode: OnlineSubMode }
  | { type: 'lobby:update_profile'; name: string; skinId: string; gliderId: string }
  | { type: 'lobby:start' }
    | {
      type: 'player:state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      characterYaw: number;
      animState: AnimState;
      aiming: boolean;
      heldCategory: WeaponCategory | 'pickaxe' | 'bandage' | 'none';
      heldRarity: Rarity;
      inBus: boolean;
    }
  | {
      type: 'player:fire';
      origin: [number, number, number];
      muzzlePos: [number, number, number];
      endPoint: [number, number, number];
      weaponCategory: WeaponCategory | 'pickaxe' | 'bandage';
      weaponRarity: Rarity;
      hitTargetId?: string;
      hitIsHeadshot?: boolean;
      hitStructureKey?: string;
    }
  | {
      type: 'player:heal';
      health: number;
      shield: number;
    }
  | { type: 'world:open_chest'; chestIndex: number }
  | { type: 'world:pickup_loot'; lootIndex: number }
  | { type: 'world:open_drop'; dropId: number }
  | {
      type: 'build:place';
      key: string;
      structureType: StructureType;
      material: MaterialType;
      x: number;
      y: number;
      z: number;
      yaw: number;
    }
  | {
      type: 'build:damage';
      key: string;
      amount: number;
    }
  | { type: 'ping'; ts: number };

export type ServerNetMessage =
  | { type: 'welcome'; playerId: string }
  | { type: 'pong'; ts: number }
  | { type: 'error'; message: string }
  | {
      type: 'lobby:state';
      room: RoomSummary;
      players: LobbyPlayerInfo[];
    }
  | { type: 'lobby:left' }
  | {
      type: 'match:started';
      roomCode: string;
      matchSeed: number;
      busAngle: number;
      busProgress: number;
      storm: OnlineStormState;
      players: RemotePlayerState[];
      structures: OnlineStructureState[];
      openedChests: number[];
      collectedLoot: number[];
      supplyDrops: OnlineSupplyDropState[];
    }
  | {
      type: 'world:snapshot';
      phase: OnlineRoomPhase;
      busProgress: number;
      storm: OnlineStormState;
      players: RemotePlayerState[];
      aliveCount: number;
      totalPlayers: number;
    }
  | {
      type: 'world:shot';
      shooterId: string;
      muzzlePos: [number, number, number];
      endPoint: [number, number, number];
      weaponCategory: WeaponCategory | 'pickaxe' | 'bandage';
      weaponRarity: Rarity;
    }
  | {
      type: 'player:damaged';
      victimId: string;
      attackerId: string;
      attackerName: string;
      weaponName: string;
      damage: number;
      isHeadshot: boolean;
      isShield: boolean;
      health: number;
      shield: number;
    }
  | {
      type: 'player:eliminated';
      victimId: string;
      victimName: string;
      killerId: string;
      killerName: string;
      weaponName: string;
      isHeadshot: boolean;
      placement: number;
      aliveCount: number;
    }
  | {
      type: 'world:chest_opened';
      chestIndex: number;
    }
  | {
      type: 'world:loot_collected';
      lootIndex: number;
    }
  | {
      type: 'world:supply_drop_spawned';
      drop: OnlineSupplyDropState;
    }
  | {
      type: 'world:supply_drop_opened';
      dropId: number;
    }
  | {
      type: 'build:placed';
      structure: OnlineStructureState;
    }
  | {
      type: 'build:damaged';
      key: string;
      hp: number;
    }
  | {
      type: 'build:destroyed';
      key: string;
    }
  | {
      type: 'match:ended';
      winnerId: string | null;
      winnerName: string;
      placements: { id: string; name: string; placement: number; eliminations: number; damageDealt: number }[];
    };
