export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

export type WeaponCategory =
  | 'assault_rifle'
  | 'shotgun'
  | 'smg'
  | 'sniper'
  | 'pistol'
  | 'energy'
  | 'rocket';

export type AmmoType = 'medium' | 'shells' | 'light' | 'heavy' | 'energy' | 'rockets';

export type ConsumableType =
  | 'medkit'
  | 'bandages'
  | 'shield_potion'
  | 'mini_shield'
  | 'energy_surge';

export type MaterialType = 'wood' | 'stone' | 'metal';

export type StructureType = 'wall' | 'floor' | 'ramp' | 'roof';

export type GameMode = 'solo' | 'duos' | 'squads' | 'squad10' | 'practice' | 'online';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type MatchPhase =
  | 'menu'
  | 'loading'
  | 'bus'
  | 'skydive'
  | 'playing'
  | 'victory'
  | 'eliminated';

export type MenuTab =
  | 'play'
  | 'battlepass'
  | 'locker'
  | 'shop'
  | 'quests'
  | 'career'
  | 'settings';

export type AnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'fall'
  | 'land'
  | 'crouch'
  | 'shoot'
  | 'reload'
  | 'build'
  | 'glide'
  | 'drive'
  | 'victory'
  | 'elimination';

export interface WeaponStats {
  id: string;
  name: string;
  category: WeaponCategory;
  rarity: Rarity;
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  range: number;
  spread: number; // radians
  adsSpread: number;
  recoil: number;
  pellets?: number;
  projectileSpeed?: number; // if undefined -> hitscan
  splashRadius?: number;
  ammoType: AmmoType;
  automatic: boolean;
}

export interface ConsumableStats {
  id: ConsumableType;
  name: string;
  rarity: Rarity;
  useTime: number; // seconds
  healAmount: number;
  maxHealTo: number;
  shieldAmount: number;
  maxShieldTo: number;
  speedBoostDuration?: number;
  maxStack: number;
}

export interface InventorySlot {
  uid: string;
  kind: 'weapon' | 'consumable';
  weapon?: WeaponStats;
  ammoInMag?: number;
  consumable?: ConsumableStats;
  count?: number;
}

export interface DamageNumberEvent {
  id: number;
  x: number; // screen normalized 0..1
  y: number;
  amount: number;
  isHeadshot: boolean;
  isShield: boolean;
  createdAt: number;
}

export interface EliminationFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  isHeadshot: boolean;
  timestamp: number;
}

export interface PoiLocation {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  biome: string;
  color: string;
}

export interface MapMarker {
  x: number;
  z: number;
}

export interface PlayerSettings {
  graphics: GraphicsQuality;
  masterVolume: number;
  sfxVolume: number;
  musicVolume: number;
  mouseSensitivity: number;
  invertY: boolean;
  fov: number;
  showFps: boolean;
}

export interface SkinDefinition {
  id: string;
  name: string;
  rarity: Rarity;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  visorColor: string;
  price: number;
}

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  xpReward: number;
  type: 'eliminations' | 'damage' | 'chests' | 'builds' | 'matches' | 'top5';
}

export interface PlayerProfile {
  playerName: string;
  xp: number;
  level: number;
  credits: number;
  unlockedSkins: string[];
  equippedSkin: string;
  equippedGlider: string;
  unlockedGliders: string[];
  matchesPlayed: number;
  wins: number;
  eliminations: number;
  totalDamage: number;
  chestsOpened: number;
  structuresBuilt: number;
  questProgress: Record<string, number>;
  claimedQuests: string[];
  settings: PlayerSettings;
}

export interface HudSnapshot {
  phase: MatchPhase;
  mode: GameMode;
  health: number;
  maxHealth: number;
  shield: number;
  maxShield: number;
  aliveCount: number;
  totalPlayers: number;
  eliminations: number;
  damageDealt: number;
  matchTime: number;
  activeSlot: number; // -1 = pickaxe, 0..4 = inventory slots
  slots: (InventorySlot | null)[];
  ammo: Record<AmmoType, number>;
  materials: Record<MaterialType, number>;
  buildMode: boolean;
  selectedStructure: StructureType;
  selectedMaterial: MaterialType;
  canPlaceBuild: boolean;
  isReloading: boolean;
  reloadProgress: number;
  isUsingConsumable: boolean;
  consumableProgress: number;
  consumableName: string;
  isAiming: boolean;
  isGliding: boolean;
  isInBus: boolean;
  inVehicle: boolean;
  vehicleName: string;
  vehicleSpeed: number;
  stormPhase: number;
  stormTimeRemaining: number;
  stormShrinking: boolean;
  inStorm: boolean;
  stormDamagePerSec: number;
  stormCurrentCenter: { x: number; z: number };
  stormCurrentRadius: number;
  stormNextCenter: { x: number; z: number };
  stormNextRadius: number;
  playerPos: { x: number; y: number; z: number; yaw: number };
  interactPrompt: string | null;
  pointerLocked: boolean;
  hitMarkerAt: number;
  hitMarkerHeadshot: boolean;
  damageIndicatorAt: number;
  notification: string | null;
  feed: EliminationFeedEntry[];
  damageNumbers: DamageNumberEvent[];
  mapMarker: MapMarker | null;
  teammates: {
    id: number;
    name: string;
    x: number;
    z: number;
    health: number;
    alive: boolean;
    role?: 'fighter' | 'medic';
  }[];
  isOnline: boolean;
  onlineRoomCode: string | null;
  onlinePingMs: number;
  fps: number;
  xpEarned: number;
  placement: number;
}
