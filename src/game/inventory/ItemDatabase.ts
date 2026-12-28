import { ConsumableStats, ConsumableType, Rarity, WeaponCategory, WeaponStats } from '../types';

export const RARITY_COLORS: Record<Rarity, { hex: string; num: number; label: string }> = {
  common: { hex: '#94a3b8', num: 0x94a3b8, label: 'Common' },
  uncommon: { hex: '#22c55e', num: 0x22c55e, label: 'Uncommon' },
  rare: { hex: '#38bdf8', num: 0x38bdf8, label: 'Rare' },
  epic: { hex: '#a855f7', num: 0xa855f7, label: 'Epic' },
  legendary: { hex: '#f59e0b', num: 0xf59e0b, label: 'Legendary' },
  mythic: { hex: '#f43f5e', num: 0xf43f5e, label: 'Mythic' },
};

const RARITY_MULT: Record<Rarity, number> = {
  common: 1.0,
  uncommon: 1.12,
  rare: 1.25,
  epic: 1.38,
  legendary: 1.52,
  mythic: 1.68,
};

interface WeaponBlueprint {
  name: string;
  category: WeaponCategory;
  baseDamage: number;
  headshotMult: number;
  fireRate: number;
  magSize: number;
  reloadTime: number;
  range: number;
  spread: number;
  adsSpread: number;
  recoil: number;
  pellets?: number;
  projectileSpeed?: number;
  splashRadius?: number;
  ammoType: WeaponStats['ammoType'];
  automatic: boolean;
}

const WEAPON_BLUEPRINTS: Record<WeaponCategory, WeaponBlueprint> = {
  assault_rifle: {
    name: 'Vanguard Rifle',
    category: 'assault_rifle',
    baseDamage: 24,
    headshotMult: 1.65,
    fireRate: 5.8,
    magSize: 30,
    reloadTime: 2.1,
    range: 145,
    spread: 0.032,
    adsSpread: 0.008,
    recoil: 0.015,
    ammoType: 'medium',
    automatic: true,
  },
  shotgun: {
    name: 'Tactical Breacher',
    category: 'shotgun',
    baseDamage: 12,
    headshotMult: 1.5,
    fireRate: 1.35,
    magSize: 8,
    reloadTime: 2.4,
    range: 42,
    spread: 0.095,
    adsSpread: 0.065,
    recoil: 0.045,
    pellets: 8,
    ammoType: 'shells',
    automatic: false,
  },
  smg: {
    name: 'Vector Pulse SMG',
    category: 'smg',
    baseDamage: 15,
    headshotMult: 1.5,
    fireRate: 10.5,
    magSize: 32,
    reloadTime: 1.8,
    range: 75,
    spread: 0.045,
    adsSpread: 0.02,
    recoil: 0.011,
    ammoType: 'light',
    automatic: true,
  },
  sniper: {
    name: 'Apex Longshot',
    category: 'sniper',
    baseDamage: 78,
    headshotMult: 2.2,
    fireRate: 0.65,
    magSize: 5,
    reloadTime: 2.8,
    range: 260,
    spread: 0.04,
    adsSpread: 0.001,
    recoil: 0.06,
    projectileSpeed: 210,
    ammoType: 'heavy',
    automatic: false,
  },
  pistol: {
    name: 'Striker Sidearm',
    category: 'pistol',
    baseDamage: 20,
    headshotMult: 1.75,
    fireRate: 4.5,
    magSize: 16,
    reloadTime: 1.4,
    range: 85,
    spread: 0.028,
    adsSpread: 0.01,
    recoil: 0.018,
    ammoType: 'light',
    automatic: false,
  },
  energy: {
    name: 'SkyLab Plasma Carbine',
    category: 'energy',
    baseDamage: 27,
    headshotMult: 1.6,
    fireRate: 6.4,
    magSize: 24,
    reloadTime: 1.9,
    range: 155,
    spread: 0.02,
    adsSpread: 0.005,
    recoil: 0.012,
    projectileSpeed: 135,
    ammoType: 'energy',
    automatic: true,
  },
  rocket: {
    name: 'Titan Launcher',
    category: 'rocket',
    baseDamage: 88,
    headshotMult: 1.0,
    fireRate: 0.55,
    magSize: 1,
    reloadTime: 2.7,
    range: 160,
    spread: 0.015,
    adsSpread: 0.004,
    recoil: 0.08,
    projectileSpeed: 48,
    splashRadius: 6.5,
    ammoType: 'rockets',
    automatic: false,
  },
};

export function createWeapon(category: WeaponCategory, rarity: Rarity): WeaponStats {
  const bp = WEAPON_BLUEPRINTS[category];
  const mult = RARITY_MULT[rarity];
  return {
    id: `${category}_${rarity}`,
    name: `${RARITY_COLORS[rarity].label} ${bp.name}`,
    category,
    rarity,
    damage: Math.round(bp.baseDamage * mult),
    headshotMult: bp.headshotMult,
    fireRate: Number((bp.fireRate * (1 + (mult - 1) * 0.25)).toFixed(2)),
    magSize: bp.magSize,
    reloadTime: Number((bp.reloadTime * (1 - (mult - 1) * 0.22)).toFixed(2)),
    range: bp.range,
    spread: bp.spread,
    adsSpread: bp.adsSpread,
    recoil: bp.recoil,
    pellets: bp.pellets,
    projectileSpeed: bp.projectileSpeed,
    splashRadius: bp.splashRadius,
    ammoType: bp.ammoType,
    automatic: bp.automatic,
  };
}

export const CONSUMABLES_CATALOG: Record<ConsumableType, ConsumableStats> = {
  medkit: {
    id: 'medkit',
    name: 'Med Kit',
    rarity: 'rare',
    useTime: 4.0,
    healAmount: 100,
    maxHealTo: 100,
    shieldAmount: 0,
    maxShieldTo: 100,
    maxStack: 3,
  },
  bandages: {
    id: 'bandages',
    name: 'Bandages',
    rarity: 'common',
    useTime: 2.0,
    healAmount: 20,
    maxHealTo: 75,
    shieldAmount: 0,
    maxShieldTo: 100,
    maxStack: 10,
  },
  shield_potion: {
    id: 'shield_potion',
    name: 'Shield Potion',
    rarity: 'rare',
    useTime: 3.2,
    healAmount: 0,
    maxHealTo: 100,
    shieldAmount: 50,
    maxShieldTo: 100,
    maxStack: 3,
  },
  mini_shield: {
    id: 'mini_shield',
    name: 'Mini Shield',
    rarity: 'uncommon',
    useTime: 1.6,
    healAmount: 0,
    maxHealTo: 100,
    shieldAmount: 25,
    maxShieldTo: 50,
    maxStack: 6,
  },
  energy_surge: {
    id: 'energy_surge',
    name: 'Energy Surge',
    rarity: 'epic',
    useTime: 1.8,
    healAmount: 25,
    maxHealTo: 100,
    shieldAmount: 25,
    maxShieldTo: 100,
    speedBoostDuration: 10,
    maxStack: 3,
  },
};

export function rollRandomRarity(supplyDrop = false): Rarity {
  const r = Math.random();
  if (supplyDrop) {
    if (r < 0.25) return 'mythic';
    if (r < 0.65) return 'legendary';
    return 'epic';
  }
  if (r < 0.34) return 'common';
  if (r < 0.62) return 'uncommon';
  if (r < 0.82) return 'rare';
  if (r < 0.93) return 'epic';
  if (r < 0.985) return 'legendary';
  return 'mythic';
}

export function rollRandomWeaponCategory(): WeaponCategory {
  const cats: WeaponCategory[] = [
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
  return cats[Math.floor(Math.random() * cats.length)];
}

export function rollRandomConsumable(): ConsumableType {
  const list: ConsumableType[] = [
    'bandages',
    'bandages',
    'mini_shield',
    'mini_shield',
    'shield_potion',
    'medkit',
    'energy_surge',
  ];
  return list[Math.floor(Math.random() * list.length)];
}
