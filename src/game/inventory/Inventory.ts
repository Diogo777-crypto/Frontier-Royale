import {
  AmmoType,
  ConsumableType,
  InventorySlot,
  MaterialType,
  WeaponStats,
} from '../types';
import { CONSUMABLES_CATALOG, createWeapon } from './ItemDatabase';

let nextUid = 1;
export function genItemUid(): string {
  return `item_${nextUid++}`;
}

export class Inventory {
  public slots: (InventorySlot | null)[] = [null, null, null, null, null];
  public activeSlot = 0; // -1 = pickaxe, 0..4 = slot
  public ammo: Record<AmmoType, number> = {
    medium: 60,
    shells: 16,
    light: 60,
    heavy: 12,
    energy: 40,
    rockets: 2,
  };
  public materials: Record<MaterialType, number> = {
    wood: 120,
    stone: 60,
    metal: 30,
  };

  public reset(practiceMode = false): void {
    this.slots = [null, null, null, null, null];
    this.ammo = {
      medium: practiceMode ? 180 : 30,
      shells: practiceMode ? 48 : 8,
      light: practiceMode ? 180 : 30,
      heavy: practiceMode ? 30 : 0,
      energy: practiceMode ? 120 : 0,
      rockets: practiceMode ? 6 : 0,
    };
    this.materials = {
      wood: practiceMode ? 350 : 90,
      stone: practiceMode ? 250 : 40,
      metal: practiceMode ? 150 : 20,
    };

    // Starter loadout: Common Pistol (or AR in practice)
    const starterWeapon = practiceMode
      ? createWeapon('assault_rifle', 'rare')
      : createWeapon('pistol', 'common');
    this.slots[0] = {
      uid: genItemUid(),
      kind: 'weapon',
      weapon: starterWeapon,
      ammoInMag: starterWeapon.magSize,
    };
    if (practiceMode) {
      const sg = createWeapon('shotgun', 'uncommon');
      this.slots[1] = {
        uid: genItemUid(),
        kind: 'weapon',
        weapon: sg,
        ammoInMag: sg.magSize,
      };
      this.slots[2] = {
        uid: genItemUid(),
        kind: 'consumable',
        consumable: CONSUMABLES_CATALOG.mini_shield,
        count: 4,
      };
    } else {
      this.slots[1] = {
        uid: genItemUid(),
        kind: 'consumable',
        consumable: CONSUMABLES_CATALOG.bandages,
        count: 3,
      };
    }
    this.activeSlot = 0;
  }

  public getActiveItem(): InventorySlot | null {
    if (this.activeSlot < 0 || this.activeSlot > 4) return null;
    return this.slots[this.activeSlot];
  }

  public addWeapon(weapon: WeaponStats, ammoInMag?: number): { added: boolean; dropped?: InventorySlot } {
    const mag = ammoInMag ?? weapon.magSize;
    const slotItem: InventorySlot = {
      uid: genItemUid(),
      kind: 'weapon',
      weapon,
      ammoInMag: mag,
    };
    // Grant bonus reserve ammo when picking up weapon
    this.ammo[weapon.ammoType] += Math.max(4, Math.floor(weapon.magSize * 0.6));

    const emptyIdx = this.slots.findIndex((s) => s === null);
    if (emptyIdx !== -1) {
      this.slots[emptyIdx] = slotItem;
      if (this.activeSlot === -1) this.activeSlot = emptyIdx;
      return { added: true };
    }

    // Replace currently active slot if it's a slot
    const targetIdx = this.activeSlot >= 0 ? this.activeSlot : 0;
    const dropped = this.slots[targetIdx] ?? undefined;
    this.slots[targetIdx] = slotItem;
    this.activeSlot = targetIdx;
    return { added: true, dropped };
  }

  public addConsumable(type: ConsumableType, amount = 1): boolean {
    const def = CONSUMABLES_CATALOG[type];
    // Try stacking with existing
    for (let i = 0; i < 5; i++) {
      const s = this.slots[i];
      if (s && s.kind === 'consumable' && s.consumable?.id === type && (s.count ?? 0) < def.maxStack) {
        s.count = Math.min(def.maxStack, (s.count ?? 0) + amount);
        return true;
      }
    }
    const emptyIdx = this.slots.findIndex((s) => s === null);
    if (emptyIdx !== -1) {
      this.slots[emptyIdx] = {
        uid: genItemUid(),
        kind: 'consumable',
        consumable: def,
        count: Math.min(def.maxStack, amount),
      };
      return true;
    }
    return false;
  }

  public dropSlot(idx: number): InventorySlot | null {
    if (idx < 0 || idx > 4) return null;
    const item = this.slots[idx];
    if (!item) return null;
    this.slots[idx] = null;
    if (this.activeSlot === idx) {
      const next = this.slots.findIndex((s) => s !== null);
      this.activeSlot = next !== -1 ? next : -1;
    }
    return item;
  }

  public swapSlots(a: number, b: number): void {
    if (a < 0 || a > 4 || b < 0 || b > 4 || a === b) return;
    const tmp = this.slots[a];
    this.slots[a] = this.slots[b];
    this.slots[b] = tmp;
    if (this.activeSlot === a) this.activeSlot = b;
    else if (this.activeSlot === b) this.activeSlot = a;
  }
}
