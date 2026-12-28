import React, { useState } from 'react';
import { ArrowLeftRight, Trash2, X } from 'lucide-react';
import { AmmoType, HudSnapshot } from '../game/types';
import { RARITY_COLORS } from '../game/inventory/ItemDatabase';

interface InventoryUIProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSelectSlot: (idx: number) => void;
  onDropSlot: (idx: number) => void;
  onSwapSlots: (a: number, b: number) => void;
}

export const InventoryUI: React.FC<InventoryUIProps> = ({
  hud,
  onClose,
  onSelectSlot,
  onDropSlot,
  onSwapSlots,
}) => {
  const [swapSource, setSwapSource] = useState<number | null>(null);

  const handleSlotClick = (idx: number) => {
    if (swapSource !== null) {
      onSwapSlots(swapSource, idx);
      setSwapSource(null);
    } else {
      onSelectSlot(idx);
    }
  };

  return (
    <div className="fixed inset-0 z-30 bg-slate-950/75 flex items-center justify-center p-6">
      <div className="bg-slate-900 border border-white/15 rounded-xl p-6 w-full max-w-3xl">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">BACKPACK INVENTORY</h2>
            <p className="text-xs text-slate-400">
              Click Equip, Swap slots to reorder, or Drop items onto the island. Press TAB to close.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5 Slots */}
        <div className="grid grid-cols-5 gap-3 mb-6">
          {hud.slots.map((slot, idx) => {
            const isActive = hud.activeSlot === idx;
            const isSwapOrigin = swapSource === idx;
            const rarityHex =
              slot?.kind === 'weapon' && slot.weapon
                ? RARITY_COLORS[slot.weapon.rarity].hex
                : slot?.consumable
                ? RARITY_COLORS[slot.consumable.rarity].hex
                : '#334155';

            return (
              <div
                key={idx}
                className={`p-3 rounded-lg border flex flex-col justify-between min-h-[152px] ${
                  isSwapOrigin
                    ? 'bg-sky-900/40 border-sky-400'
                    : isActive
                    ? 'bg-slate-800 border-amber-400'
                    : 'bg-slate-950 border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs font-mono-num text-slate-400 mb-2">
                    <span>SLOT {idx + 1}</span>
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: rarityHex }} />
                  </div>
                  {slot ? (
                    <>
                      <div className="font-display font-bold text-sm text-white leading-tight">
                        {slot.kind === 'weapon' ? slot.weapon?.name : slot.consumable?.name}
                      </div>
                      <div className="text-xs text-slate-400 mt-1 font-mono-num">
                        {slot.kind === 'weapon'
                          ? `DMG ${slot.weapon?.damage} · MAG ${slot.ammoInMag}/${slot.weapon?.magSize}`
                          : `STACK x${slot.count}`}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-600 mt-4">Empty Slot</div>
                  )}
                </div>

                {slot && (
                  <div className="flex items-center gap-1.5 mt-3">
                    <button
                      type="button"
                      onClick={() => handleSlotClick(idx)}
                      className="flex-1 py-1.5 px-2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-[11px] cursor-pointer"
                    >
                      {swapSource !== null ? 'HERE' : 'EQUIP'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSwapSource(isSwapOrigin ? null : idx)}
                      title="Swap slot"
                      className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDropSlot(idx)}
                      title="Drop item"
                      className="p-1.5 rounded bg-red-900/50 hover:bg-red-700 text-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {!slot && swapSource !== null && (
                  <button
                    type="button"
                    onClick={() => handleSlotClick(idx)}
                    className="w-full py-1.5 rounded bg-sky-500 text-slate-950 font-bold text-[11px] cursor-pointer"
                  >
                    MOVE HERE
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Ammo & Building Materials */}
        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 rounded-lg bg-slate-950 border border-white/10">
            <div className="text-xs font-semibold text-slate-400 mb-2">AMMUNITION RESERVES</div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
              {(Object.keys(hud.ammo) as AmmoType[]).map((a) => (
                <div key={a} className="flex justify-between bg-slate-900 px-2.5 py-1.5 rounded">
                  <span className="text-slate-400 uppercase">{a}</span>
                  <span className="text-white font-bold">{hud.ammo[a]}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-950 border border-white/10">
            <div className="text-xs font-semibold text-slate-400 mb-2">BUILDING MATERIALS</div>
            <div className="grid grid-cols-3 gap-2 text-xs font-mono-num">
              <div className="bg-slate-900 p-2.5 rounded text-center">
                <div className="text-amber-400 font-bold text-base">{hud.materials.wood}</div>
                <div className="text-slate-400">WOOD</div>
              </div>
              <div className="bg-slate-900 p-2.5 rounded text-center">
                <div className="text-slate-200 font-bold text-base">{hud.materials.stone}</div>
                <div className="text-slate-400">STONE</div>
              </div>
              <div className="bg-slate-900 p-2.5 rounded text-center">
                <div className="text-sky-400 font-bold text-base">{hud.materials.metal}</div>
                <div className="text-slate-400">METAL</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
