import { PlayerProfile, PlayerSettings, QuestDefinition, SkinDefinition } from '../types';

const STORAGE_KEY = 'frontier_royale_save_v1';

export const SKINS_CATALOG: SkinDefinition[] = [
  {
    id: 'ranger_cobalt',
    name: 'Cobalt Vanguard',
    rarity: 'common',
    primaryColor: '#2563eb',
    secondaryColor: '#1e293b',
    accentColor: '#38bdf8',
    visorColor: '#f59e0b',
    price: 0,
  },
  {
    id: 'solar_striker',
    name: 'Solar Striker',
    rarity: 'rare',
    primaryColor: '#ea580c',
    secondaryColor: '#27272a',
    accentColor: '#facc15',
    visorColor: '#38bdf8',
    price: 400,
  },
  {
    id: 'mist_stalker',
    name: 'Misty Ranger',
    rarity: 'uncommon',
    primaryColor: '#15803d',
    secondaryColor: '#1f2937',
    accentColor: '#a3e635',
    visorColor: '#fef08a',
    price: 250,
  },
  {
    id: 'frost_apex',
    name: 'Frostbite Apex',
    rarity: 'epic',
    primaryColor: '#e2e8f0',
    secondaryColor: '#0f172a',
    accentColor: '#22d3ee',
    visorColor: '#06b6d4',
    price: 750,
  },
  {
    id: 'skylab_chroma',
    name: 'SkyLab Sovereign',
    rarity: 'legendary',
    primaryColor: '#4f46e5',
    secondaryColor: '#09090b',
    accentColor: '#f43f5e',
    visorColor: '#fde047',
    price: 1200,
  },
  {
    id: 'mythic_titan',
    name: 'Frontier Titan',
    rarity: 'mythic',
    primaryColor: '#b45309',
    secondaryColor: '#18181b',
    accentColor: '#fbbf24',
    visorColor: '#ef4444',
    price: 1800,
  },
];

export const GLIDERS_CATALOG = [
  { id: 'aero_wing', name: 'Aero Wing', rarity: 'common' as const, color: '#38bdf8', price: 0 },
  { id: 'solar_kite', name: 'Solar Phoenix', rarity: 'rare' as const, color: '#f97316', price: 350 },
  { id: 'frost_jet', name: 'Glacier Delta', rarity: 'epic' as const, color: '#22d3ee', price: 650 },
  { id: 'titan_arc', name: 'Gold Sovereign', rarity: 'legendary' as const, color: '#fbbf24', price: 1000 },
];

export const QUESTS_CATALOG: QuestDefinition[] = [
  {
    id: 'q_elims_3',
    title: 'Island Hunter',
    description: 'Eliminate 3 opponents in any Battle Royale match.',
    target: 3,
    xpReward: 400,
    type: 'eliminations',
  },
  {
    id: 'q_damage_500',
    title: 'Heavy Firepower',
    description: 'Deal 500 total damage to opponents.',
    target: 500,
    xpReward: 350,
    type: 'damage',
  },
  {
    id: 'q_chests_5',
    title: 'Treasure Seeker',
    description: 'Open 5 supply chests across Frontier Island.',
    target: 5,
    xpReward: 300,
    type: 'chests',
  },
  {
    id: 'q_builds_10',
    title: 'Master Architect',
    description: 'Construct 10 defensive structures.',
    target: 10,
    xpReward: 300,
    type: 'builds',
  },
  {
    id: 'q_top5',
    title: 'Final Circle Survivor',
    description: 'Reach Top 5 placement in a match.',
    target: 1,
    xpReward: 500,
    type: 'top5',
  },
];

export const DEFAULT_SETTINGS: PlayerSettings = {
  graphics: 'high',
  masterVolume: 0.7,
  sfxVolume: 0.85,
  musicVolume: 0.35,
  mouseSensitivity: 1.0,
  invertY: false,
  fov: 72,
  showFps: false,
};

function createDefaultProfile(): PlayerProfile {
  const tag = Math.floor(1000 + Math.random() * 9000);
  return {
    playerName: `Ranger_${tag}`,
    xp: 250,
    level: 1,
    credits: 600,
    unlockedSkins: ['ranger_cobalt'],
    equippedSkin: 'ranger_cobalt',
    equippedGlider: 'aero_wing',
    unlockedGliders: ['aero_wing'],
    matchesPlayed: 0,
    wins: 0,
    eliminations: 0,
    totalDamage: 0,
    chestsOpened: 0,
    structuresBuilt: 0,
    questProgress: {
      q_elims_3: 0,
      q_damage_500: 0,
      q_chests_5: 0,
      q_builds_10: 0,
      q_top5: 0,
    },
    claimedQuests: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

export class SaveManager {
  private profile: PlayerProfile;
  private listeners: Set<(p: PlayerProfile) => void> = new Set();

  constructor() {
    this.profile = this.load();
  }

  private load(): PlayerProfile {
    const def = createDefaultProfile();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      return {
        ...def,
        ...parsed,
        settings: { ...def.settings, ...(parsed.settings || {}) },
        questProgress: { ...def.questProgress, ...(parsed.questProgress || {}) },
        unlockedSkins: Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length > 0
          ? parsed.unlockedSkins
          : def.unlockedSkins,
        unlockedGliders: Array.isArray(parsed.unlockedGliders) && parsed.unlockedGliders.length > 0
          ? parsed.unlockedGliders
          : def.unlockedGliders,
        claimedQuests: Array.isArray(parsed.claimedQuests) ? parsed.claimedQuests : [],
      };
    } catch (err) {
      console.warn('SaveManager load failed, using default profile:', err);
      return def;
    }
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch (err) {
      console.warn('SaveManager save failed:', err);
    }
    this.listeners.forEach((cb) => cb(this.getProfile()));
  }

  public subscribe(cb: (p: PlayerProfile) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  public getProfile(): PlayerProfile {
    return {
      ...this.profile,
      settings: { ...this.profile.settings },
      questProgress: { ...this.profile.questProgress },
      unlockedSkins: [...this.profile.unlockedSkins],
      unlockedGliders: [...this.profile.unlockedGliders],
      claimedQuests: [...this.profile.claimedQuests],
    };
  }

  public updateSettings(partial: Partial<PlayerSettings>): void {
    this.profile.settings = { ...this.profile.settings, ...partial };
    this.save();
  }

  public updatePlayerName(name: string): void {
    const cleaned = name.replace(/[<>]/g, '').trim().slice(0, 18);
    if (!cleaned) return;
    this.profile.playerName = cleaned;
    this.save();
  }

  public equipSkin(skinId: string): void {
    if (this.profile.unlockedSkins.includes(skinId)) {
      this.profile.equippedSkin = skinId;
      this.save();
    }
  }

  public equipGlider(gliderId: string): void {
    if (this.profile.unlockedGliders.includes(gliderId)) {
      this.profile.equippedGlider = gliderId;
      this.save();
    }
  }

  public purchaseSkin(skinId: string): boolean {
    const skin = SKINS_CATALOG.find((s) => s.id === skinId);
    if (!skin) return false;
    if (this.profile.unlockedSkins.includes(skinId)) {
      this.equipSkin(skinId);
      return true;
    }
    if (this.profile.credits < skin.price) return false;
    this.profile.credits -= skin.price;
    this.profile.unlockedSkins.push(skinId);
    this.profile.equippedSkin = skinId;
    this.save();
    return true;
  }

  public purchaseGlider(gliderId: string): boolean {
    const glider = GLIDERS_CATALOG.find((g) => g.id === gliderId);
    if (!glider) return false;
    if (this.profile.unlockedGliders.includes(gliderId)) {
      this.equipGlider(gliderId);
      return true;
    }
    if (this.profile.credits < glider.price) return false;
    this.profile.credits -= glider.price;
    this.profile.unlockedGliders.push(gliderId);
    this.profile.equippedGlider = gliderId;
    this.save();
    return true;
  }

  public claimQuest(questId: string): boolean {
    const quest = QUESTS_CATALOG.find((q) => q.id === questId);
    if (!quest) return false;
    if (this.profile.claimedQuests.includes(questId)) return false;
    const progress = this.profile.questProgress[questId] ?? 0;
    if (progress < quest.target) return false;
    this.profile.claimedQuests.push(questId);
    this.addXp(quest.xpReward);
    this.profile.credits += 150;
    this.save();
    return true;
  }

  public addXp(amount: number): void {
    this.profile.xp += Math.max(0, Math.round(amount));
    const newLevel = Math.floor(this.profile.xp / 500) + 1;
    if (newLevel > this.profile.level) {
      const levelsGained = newLevel - this.profile.level;
      this.profile.level = newLevel;
      this.profile.credits += levelsGained * 200;
    }
  }

  public recordMatchResult(params: {
    won: boolean;
    placement: number;
    eliminations: number;
    damage: number;
    chestsOpened: number;
    structuresBuilt: number;
    xpEarned: number;
  }): void {
    this.profile.matchesPlayed += 1;
    if (params.won) {
      this.profile.wins += 1;
      this.profile.credits += 250;
    } else {
      this.profile.credits += 50 + params.eliminations * 25;
    }
    this.profile.eliminations += params.eliminations;
    this.profile.totalDamage += Math.round(params.damage);
    this.profile.chestsOpened += params.chestsOpened;
    this.profile.structuresBuilt += params.structuresBuilt;

    this.profile.questProgress.q_elims_3 =
      (this.profile.questProgress.q_elims_3 ?? 0) + params.eliminations;
    this.profile.questProgress.q_damage_500 =
      (this.profile.questProgress.q_damage_500 ?? 0) + Math.round(params.damage);
    this.profile.questProgress.q_chests_5 =
      (this.profile.questProgress.q_chests_5 ?? 0) + params.chestsOpened;
    this.profile.questProgress.q_builds_10 =
      (this.profile.questProgress.q_builds_10 ?? 0) + params.structuresBuilt;
    if (params.placement <= 5) {
      this.profile.questProgress.q_top5 = (this.profile.questProgress.q_top5 ?? 0) + 1;
    }

    this.addXp(params.xpEarned);
    this.save();
  }
}
