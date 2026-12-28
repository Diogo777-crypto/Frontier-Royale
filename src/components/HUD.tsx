import React, { useEffect, useRef } from 'react';
import { Crosshair, Flame, Hammer, Heart, Shield, Users } from 'lucide-react';
import { HudSnapshot } from '../game/types';
import { RARITY_COLORS } from '../game/inventory/ItemDatabase';
import { POIS } from '../game/world/Terrain';

interface HUDProps {
  hud: HudSnapshot;
  showFps: boolean;
  onSelectSlot: (idx: number) => void;
  onRequestLock: () => void;
  onOpenMap: () => void;
  onOpenInventory: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  hud,
  showFps,
  onSelectSlot,
  onRequestLock,
  onOpenMap,
  onOpenInventory,
}) => {
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  // Render crisp 2D minimap
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 164;
    const half = size / 2;
    const worldRadius = 350;
    const scale = half / worldRadius;

    ctx.clearRect(0, 0, size, size);
    // Ocean background
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, size, size);

    // Island landmass circle approximation
    ctx.fillStyle = '#3f7d3a';
    ctx.beginPath();
    ctx.arc(half, half, 295 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Frost north tint
    ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
    ctx.beginPath();
    ctx.arc(half - 25 * scale, half - 180 * scale, 82 * scale, 0, Math.PI * 2);
    ctx.fill();

    // Vila Natal (Christmas village south snow tint)
    ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.beginPath();
    ctx.arc(half, half + 195 * scale, 60 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // POIs
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    for (const poi of POIS) {
      const px = half + poi.x * scale;
      const pz = half + poi.z * scale;
      ctx.fillStyle = poi.biome === 'christmas' ? '#dc2626' : 'rgba(255,255,255,0.85)';
      ctx.fillText(poi.biome === 'christmas' ? 'NATAL' : poi.name.split(' ')[0], px, pz);
    }

    // Current storm boundary (violet)
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      half + hud.stormCurrentCenter.x * scale,
      half + hud.stormCurrentCenter.z * scale,
      hud.stormCurrentRadius * scale,
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Next safe zone (white dashed)
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(
      half + hud.stormNextCenter.x * scale,
      half + hud.stormNextCenter.z * scale,
      hud.stormNextRadius * scale,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();

    // Map marker
    if (hud.mapMarker) {
      const mx = half + hud.mapMarker.x * scale;
      const mz = half + hud.mapMarker.z * scale;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(mx, mz, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Teammates
    for (const mate of hud.teammates) {
      if (!mate.alive) continue;
      const tx = half + mate.x * scale;
      const tz = half + mate.z * scale;
      ctx.fillStyle = mate.role === 'medic' ? '#34d399' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(tx, tz, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Player arrow
    const px = half + hud.playerPos.x * scale;
    const pz = half + hud.playerPos.z * scale;
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-hud.playerPos.yaw);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud]);

  const now = performance.now();
  const showHitMarker = now - hud.hitMarkerAt < 180;
  const showDamageFlash = now - hud.damageIndicatorAt < 260;

  const activeItem =
    hud.activeSlot >= 0 && hud.activeSlot <= 4 ? hud.slots[hud.activeSlot] : null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Storm & Damage Screen Vignettes */}
      {hud.inStorm && (
        <div className="fixed inset-0 border-[10px] border-purple-500/45 bg-purple-900/15" />
      )}
      {showDamageFlash && (
        <div className="fixed inset-0 border-[12px] border-red-500/50 bg-red-700/15" />
      )}

      {/* Top-Left: FPS + Elimination Feed */}
      <div className="fixed top-4 left-4 flex flex-col gap-2 max-w-xs">
        {showFps && (
          <div className="bg-slate-950/80 border border-white/10 px-2.5 py-1 rounded text-xs font-mono-num text-emerald-400 w-fit">
            {hud.fps} FPS
          </div>
        )}
        {hud.feed.map((f) => (
          <div
            key={f.id}
            className="bg-slate-950/80 border border-white/10 px-3 py-1.5 rounded text-xs text-slate-200 flex items-center gap-1.5"
          >
            <span className={f.killer === 'You' ? 'text-amber-400 font-bold' : 'font-semibold'}>
              {f.killer}
            </span>
            <span className="text-slate-400">eliminated</span>
            <span className="text-rose-400 font-semibold">{f.victim}</span>
            {f.isHeadshot && <span className="text-amber-300 font-bold">(HS)</span>}
          </div>
        ))}
      </div>

      {/* Top-Center: Match Notification Banner */}
      {hud.notification && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-amber-400/50 px-5 py-2 rounded-lg font-display font-bold text-sm tracking-wider text-amber-300">
          {hud.notification}
        </div>
      )}

      {/* Top-Right: Minimap + Match Counters */}
      <div className="fixed top-4 right-4 flex flex-col items-end gap-2">
        <div className="bg-slate-950/88 border border-white/15 rounded-lg p-1.5 pointer-events-auto">
          <canvas
            ref={minimapRef}
            width={164}
            height={164}
            onClick={onOpenMap}
            title="Click or press M for Full Map"
            className="rounded cursor-pointer block"
          />
          <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-300 pt-1.5 px-1">
            <span className={hud.stormShrinking ? 'text-purple-400 font-bold' : 'text-slate-300'}>
              {hud.stormShrinking ? 'STORM SHRINKING' : `PHASE ${hud.stormPhase}`}
            </span>
            <span className="font-bold text-white">{hud.stormTimeRemaining}s</span>
          </div>
        </div>

        <div className="flex items-center gap-3 bg-slate-950/88 border border-white/15 rounded-lg px-3.5 py-2 text-xs font-mono-num">
          <div className="flex items-center gap-1.5 text-white font-bold">
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>{hud.aliveCount} ALIVE</span>
          </div>
          <span className="text-slate-600">|</span>
          <div className="flex items-center gap-1.5 text-amber-400 font-bold">
            <Crosshair className="w-3.5 h-3.5" />
            <span>{hud.eliminations} ELIMS</span>
          </div>
        </div>
        {hud.isOnline && (
          <div className="bg-slate-950/88 border border-emerald-400/35 rounded-lg px-3 py-1 text-[11px] font-mono-num text-emerald-300">
            ONLINE · ROOM {hud.onlineRoomCode ?? '—'} · {hud.onlinePingMs}ms
          </div>
        )}
      </div>

      {/* Center Crosshair + Hitmarker + Floating Damage Numbers */}
      {hud.phase === 'playing' && !hud.inVehicle && (
        <div className="fixed inset-0 flex items-center justify-center">
          <div className="relative flex items-center justify-center">
            <div
              className={`w-1.5 h-1.5 rounded-full ${
                hud.buildMode ? 'bg-sky-400' : 'bg-white'
              }`}
            />
            {!hud.buildMode && (
              <>
                <div className="absolute -top-3 w-0.5 h-2 bg-white/85" />
                <div className="absolute -bottom-3 w-0.5 h-2 bg-white/85" />
                <div className="absolute -left-3 h-0.5 w-2 bg-white/85" />
                <div className="absolute -right-3 h-0.5 w-2 bg-white/85" />
              </>
            )}
            {showHitMarker && (
              <div
                className={`absolute w-6 h-6 border-2 rotate-45 ${
                  hud.hitMarkerHeadshot ? 'border-amber-400' : 'border-red-500'
                }`}
              />
            )}
          </div>
        </div>
      )}

      {/* Floating Damage Numbers */}
      {hud.damageNumbers.map((d) => (
        <div
          key={d.id}
          className={`fixed font-display font-bold text-lg pointer-events-none -translate-x-1/2 -translate-y-1/2 ${
            d.isHeadshot
              ? 'text-amber-300 text-2xl'
              : d.isShield
              ? 'text-sky-400'
              : 'text-white'
          }`}
          style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%` }}
        >
          {d.amount}
        </div>
      ))}

      {/* Reload / Consumable Progress */}
      {(hud.isReloading || hud.isUsingConsumable) && (
        <div className="fixed bottom-44 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-white/15 rounded-lg px-4 py-2 w-56">
          <div className="text-xs font-display font-bold text-white text-center mb-1.5">
            {hud.isReloading ? 'RELOADING...' : `USING ${hud.consumableName.toUpperCase()}`}
          </div>
          <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full ${hud.isReloading ? 'bg-amber-400' : 'bg-emerald-400'}`}
              style={{
                width: `${Math.round(
                  (hud.isReloading ? hud.reloadProgress : hud.consumableProgress) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Interact Prompt */}
      {hud.interactPrompt && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-amber-400/60 px-4 py-1.5 rounded-md text-xs font-display font-bold text-amber-300 tracking-wide">
          {hud.interactPrompt}
        </div>
      )}

      {/* Bus / Glider Quick Prompt */}
      {hud.isInBus && (
        <div className="fixed bottom-36 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-sky-400/60 px-6 py-3 rounded-lg font-display font-bold text-base text-white">
          PRESS <span className="text-amber-400">SPACE</span> TO JUMP FROM SKY-CARRIER
        </div>
      )}

      {/* Click-to-Lock Mouse Prompt if Pointer Unlocked during gameplay */}
      {!hud.pointerLocked && (hud.phase === 'bus' || hud.phase === 'skydive' || hud.phase === 'playing') && (
        <div className="fixed inset-x-0 top-20 flex justify-center pointer-events-auto">
          <button
            type="button"
            onClick={onRequestLock}
            className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-display font-bold text-sm px-5 py-2.5 rounded-lg shadow-lg cursor-pointer"
          >
            CLICK TO LOCK MOUSE & RESUME AIMING (TAB: INVENTORY · M: MAP)
          </button>
        </div>
      )}

      {/* Vehicle Speedometer */}
      {hud.inVehicle && (
        <div className="fixed bottom-28 left-1/2 -translate-x-1/2 bg-slate-950/90 border border-white/15 rounded-lg px-5 py-2 text-center">
          <div className="text-xs font-display font-bold text-sky-400">{hud.vehicleName}</div>
          <div className="font-mono-num text-2xl font-bold text-white">{hud.vehicleSpeed} KM/H</div>
        </div>
      )}

      {/* Bottom-Left: Squad Roster + Health & Shield */}
      <div className="fixed bottom-5 left-5 flex flex-col gap-2 w-72">
        {hud.teammates.length > 0 && (
          <div className="bg-slate-950/88 border border-sky-400/25 rounded-xl p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-display font-bold tracking-wider text-sky-400">
              <span>SQUAD STATUS</span>
              <span className="font-mono-num text-slate-400">
                {hud.teammates.filter((m) => m.alive).length}/{hud.teammates.length}
              </span>
            </div>
            <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto pr-1">
              {hud.teammates.map((mate) => {
                const isMedic = mate.role === 'medic';
                return (
                  <div key={mate.id} className="flex items-center gap-1.5">
                    {isMedic && (
                      <span className="text-[9px] font-display font-bold px-1 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                        MED
                      </span>
                    )}
                    <span
                      className={`text-xs font-semibold truncate flex-1 min-w-0 ${
                        mate.alive
                          ? isMedic
                            ? 'text-emerald-200'
                            : 'text-sky-200'
                          : 'text-slate-500 line-through'
                      }`}
                    >
                      {mate.name}
                    </span>
                    <div className="w-20 h-2 bg-slate-800 rounded overflow-hidden shrink-0">
                      <div
                        className={`h-full transition-all ${
                          mate.alive ? (isMedic ? 'bg-emerald-400' : 'bg-sky-400') : 'bg-slate-700'
                        }`}
                        style={{ width: `${Math.max(0, Math.min(100, mate.health))}%` }}
                      />
                    </div>
                    <span className="font-mono-num text-[11px] font-bold text-slate-300 w-7 text-right shrink-0">
                      {mate.alive ? Math.ceil(mate.health) : 'KO'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="bg-slate-950/88 border border-white/15 rounded-xl p-3.5 flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <Shield className="w-4 h-4 text-sky-400 shrink-0" />
            <div className="flex-1 h-3 bg-slate-800 rounded overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-all"
                style={{ width: `${(hud.shield / hud.maxShield) * 100}%` }}
              />
            </div>
            <span className="font-mono-num text-xs font-bold text-sky-300 w-9 text-right">
              {hud.shield}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Heart className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="flex-1 h-3.5 bg-slate-800 rounded overflow-hidden">
              <div
                className={`h-full transition-all ${
                  hud.health < 30 ? 'bg-red-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${(hud.health / hud.maxHealth) * 100}%` }}
              />
            </div>
            <span className="font-mono-num text-xs font-bold text-emerald-300 w-9 text-right">
              {hud.health}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom-Right: Materials, Active Ammo, Building Bar, & 5 Inventory Slots */}
      <div className="fixed bottom-5 right-5 flex flex-col items-end gap-2.5">
        {/* Materials & Utility Quick Actions */}
        <div className="flex items-center gap-3 bg-slate-950/88 border border-white/15 rounded-lg px-3.5 py-2 text-xs font-mono-num pointer-events-auto">
          <span className="text-amber-300 font-bold">WOOD {hud.materials.wood}</span>
          <span className="text-slate-300 font-bold">STONE {hud.materials.stone}</span>
          <span className="text-sky-300 font-bold">METAL {hud.materials.metal}</span>
          <button
            type="button"
            onClick={onOpenInventory}
            className="ml-2 px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 cursor-pointer"
          >
            TAB
          </button>
          <button
            type="button"
            onClick={onOpenMap}
            className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-200 cursor-pointer"
          >
            M
          </button>
        </div>

        {/* Building Piece Selector when Build Mode active */}
        {hud.buildMode ? (
          <div className="flex items-center gap-2 bg-slate-950/92 border border-sky-400/60 rounded-xl p-2">
            {[
              { id: 'wall', key: '1', label: 'WALL' },
              { id: 'floor', key: '2', label: 'FLOOR' },
              { id: 'ramp', key: '3', label: 'RAMP' },
              { id: 'roof', key: '4', label: 'ROOF' },
            ].map((b) => (
              <div
                key={b.id}
                className={`px-3 py-2 rounded-lg text-center border ${
                  hud.selectedStructure === b.id
                    ? hud.canPlaceBuild
                      ? 'bg-sky-500/25 border-sky-400 text-white'
                      : 'bg-red-500/25 border-red-400 text-red-200'
                    : 'bg-slate-900 border-white/10 text-slate-400'
                }`}
              >
                <div className="text-[10px] font-mono-num">{b.key}</div>
                <div className="font-display font-bold text-xs">{b.label}</div>
              </div>
            ))}
            <div className="px-2 text-[11px] text-slate-300 font-mono-num">
              G: {hud.selectedMaterial.toUpperCase()} (10) · RMB: CANCEL
            </div>
          </div>
        ) : (
          /* Active Weapon Ammo Readout + 5 Weapon Slots */
          <div className="flex items-end gap-2">
            {activeItem?.kind === 'weapon' && activeItem.weapon && (
              <div className="bg-slate-950/88 border border-white/15 rounded-lg px-3.5 py-2 mr-1 text-right">
                <div className="font-mono-num text-xl font-bold text-white leading-none">
                  {activeItem.ammoInMag ?? 0}
                  <span className="text-sm text-slate-400">
                    /{hud.ammo[activeItem.weapon.ammoType]}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 uppercase mt-1">
                  {activeItem.weapon.ammoType}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 bg-slate-950/88 border border-white/15 rounded-xl p-1.5 pointer-events-auto">
              {/* Pickaxe Slot */}
              <button
                type="button"
                onClick={() => onSelectSlot(-1)}
                className={`w-14 h-14 rounded-lg border flex flex-col items-center justify-center cursor-pointer ${
                  hud.activeSlot === -1
                    ? 'bg-sky-500/25 border-sky-400 text-white'
                    : 'bg-slate-900 border-white/10 text-slate-400'
                }`}
              >
                <Hammer className="w-5 h-5" />
                <span className="text-[10px] font-mono-num mt-1">F</span>
              </button>

              {hud.slots.map((slot, idx) => {
                const isActive = hud.activeSlot === idx;
                const rarityHex = slot
                  ? slot.kind === 'weapon' && slot.weapon
                    ? RARITY_COLORS[slot.weapon.rarity].hex
                    : slot.consumable
                    ? RARITY_COLORS[slot.consumable.rarity].hex
                    : '#94a3b8'
                  : 'transparent';

                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectSlot(idx)}
                    className={`w-16 h-14 rounded-lg border flex flex-col items-center justify-between p-1.5 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-slate-800 border-amber-400'
                        : 'bg-slate-900/90 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                      <span>{idx + 1}</span>
                      {slot?.kind === 'consumable' && (
                        <span className="text-emerald-300 font-bold">x{slot.count}</span>
                      )}
                      {slot?.kind === 'weapon' && (
                        <span className="text-amber-300 font-bold">{slot.ammoInMag}</span>
                      )}
                    </div>
                    <div className="text-[10px] font-display font-bold text-white truncate w-full text-center">
                      {slot?.kind === 'weapon'
                        ? slot.weapon?.category.replace('_', ' ').toUpperCase()
                        : slot?.kind === 'consumable'
                        ? slot.consumable?.name.toUpperCase()
                        : '—'}
                    </div>
                    <div
                      className="w-full h-1 rounded-full"
                      style={{ backgroundColor: rarityHex }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
