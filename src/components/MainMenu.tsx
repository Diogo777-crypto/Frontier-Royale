import React, { useState } from 'react';
import {
  Award,
  Check,
  Crosshair,
  Gamepad2,
  Globe,
  Lock,
  Palette,
  Play,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  Trophy,
  Volume2,
} from 'lucide-react';
import {
  GameMode,
  GraphicsQuality,
  MenuTab,
  PlayerProfile,
  PlayerSettings,
} from '../game/types';
import {
  GLIDERS_CATALOG,
  QUESTS_CATALOG,
  SKINS_CATALOG,
} from '../game/systems/SaveManager';
import { RARITY_COLORS } from '../game/inventory/ItemDatabase';

interface MainMenuProps {
  profile: PlayerProfile;
  selectedMode: GameMode;
  onSelectMode: (mode: GameMode) => void;
  onStartMatch: (mode: GameMode) => void;
  onOpenOnlineLobby: () => void;
  onEquipSkin: (id: string) => void;
  onEquipGlider: (id: string) => void;
  onPurchaseSkin: (id: string) => void;
  onPurchaseGlider: (id: string) => void;
  onClaimQuest: (id: string) => void;
  onUpdateSettings: (s: Partial<PlayerSettings>) => void;
  onUiClick: () => void;
}

const NAV_TABS: { id: MenuTab; label: string }[] = [
  { id: 'play', label: 'Play' },
  { id: 'battlepass', label: 'Battle Pass' },
  { id: 'locker', label: 'Locker' },
  { id: 'shop', label: 'Item Shop' },
  { id: 'quests', label: 'Quests' },
  { id: 'career', label: 'Career' },
  { id: 'settings', label: 'Settings' },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  profile,
  selectedMode,
  onSelectMode,
  onStartMatch,
  onOpenOnlineLobby,
  onEquipSkin,
  onEquipGlider,
  onPurchaseSkin,
  onPurchaseGlider,
  onClaimQuest,
  onUpdateSettings,
  onUiClick,
}) => {
  const [activeTab, setActiveTab] = useState<MenuTab>('play');

  const xpInLevel = profile.xp % 500;
  const xpPct = Math.round((xpInLevel / 500) * 100);

  const handleTab = (tab: MenuTab) => {
    onUiClick();
    setActiveTab(tab);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Top Navigation Bar */}
      <header className="pointer-events-auto flex items-center justify-between gap-8 px-8 py-4 bg-slate-950/88 border-b border-white/10">
        <span className="font-display text-xl font-bold tracking-wider text-amber-400 whitespace-nowrap shrink-0">
          FRONTIER ROYALE
        </span>

        <nav className="flex items-center gap-2 overflow-x-auto">
          {NAV_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTab(t.id)}
                className={`px-3.5 py-2 text-sm font-semibold tracking-wide transition-colors whitespace-nowrap shrink-0 rounded-md cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-white/10'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-5 shrink-0 text-sm">
          <div className="text-right">
            <div className="text-xs text-slate-400 font-mono-num">
              LVL {profile.level} · {xpInLevel}/500 XP
            </div>
            <div className="w-28 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
              <div
                className="h-full bg-sky-400 transition-all"
                style={{ width: `${xpPct}%` }}
              />
            </div>
          </div>
          <div className="font-mono-num font-bold text-amber-400 whitespace-nowrap">
            {profile.credits} CR
          </div>
        </div>
      </header>

      {/* Main Content Area — Center kept clear when on Play tab to showcase 3D character */}
      <main className="flex-1 flex items-end justify-between p-8 overflow-y-auto">
        {activeTab === 'play' && (
          <div className="w-full flex flex-col md:flex-row items-start md:items-end justify-between gap-6">
            {/* Bottom-Left Controls Cheat Sheet */}
            <div className="pointer-events-auto bg-slate-950/85 border border-white/10 rounded-xl p-5 max-w-sm">
              <h2 className="font-display text-sm font-bold tracking-wider text-sky-400 mb-3 flex items-center gap-2">
                <Gamepad2 className="w-4 h-4" />
                FIELD CONTROLS
              </h2>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-300">
                <div><span className="font-mono-num text-white font-semibold">WASD</span> Move</div>
                <div><span className="font-mono-num text-white font-semibold">SHIFT / CTRL</span> Sprint / Crouch</div>
                <div><span className="font-mono-num text-white font-semibold">SPACE</span> Jump / Glider</div>
                <div><span className="font-mono-num text-white font-semibold">LMB / RMB</span> Shoot / Aim</div>
                <div><span className="font-mono-num text-white font-semibold">E / F</span> Loot, Drive / Pickaxe</div>
                <div><span className="font-mono-num text-white font-semibold">R</span> Reload</div>
                <div><span className="font-mono-num text-white font-semibold">Q / B</span> Build (1-4, G: Mat)</div>
                <div><span className="font-mono-num text-white font-semibold">TAB / M</span> Inventory / Map</div>
              </div>
            </div>

            {/* Bottom-Right Mode Selector & Launch Button */}
            <div className="pointer-events-auto bg-slate-950/90 border border-white/12 rounded-xl p-6 w-full max-w-sm flex flex-col gap-4">
              <div>
                <div className="text-xs text-slate-400 mb-2 font-semibold tracking-wider">
                  SELECT GAME MODE
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUiClick();
                    onSelectMode('online');
                  }}
                  className={`w-full mb-2 p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between ${
                    selectedMode === 'online'
                      ? 'bg-emerald-500/20 border-emerald-400 text-white'
                      : 'bg-slate-900 border-emerald-400/25 text-slate-200 hover:border-emerald-400/60'
                  }`}
                >
                  <div>
                    <div className="font-display font-bold text-sm flex items-center gap-2">
                      <Globe className="w-4 h-4 text-emerald-400" />
                      ONLINE MULTIPLAYER
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      50P Rooms · Solo / Duos / Squads / Squad 10
                    </div>
                  </div>
                  <span className="text-[10px] font-display font-bold px-2 py-0.5 rounded bg-emerald-400/20 text-emerald-300">
                    LIVE
                  </span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onSelectMode('solo');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedMode === 'solo'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">SOLO ROYALE</div>
                    <div className="text-xs text-slate-400 mt-0.5">50 Players · Sky Drop</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onSelectMode('duos');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedMode === 'duos'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">DUOS</div>
                    <div className="text-xs text-slate-400 mt-0.5">2-Player Squad · 50P</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onSelectMode('squads');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedMode === 'squads'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">SQUADS</div>
                    <div className="text-xs text-slate-400 mt-0.5">4-Player Squad · 50P</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onSelectMode('practice');
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer ${
                      selectedMode === 'practice'
                        ? 'bg-sky-500/20 border-sky-400 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <div className="font-display font-bold text-sm">PRACTICE</div>
                    <div className="text-xs text-slate-400 mt-0.5">9 Players · Instant Combat</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onSelectMode('squad10');
                    }}
                    className={`col-span-2 p-3 rounded-lg border text-left transition-all cursor-pointer flex items-center justify-between ${
                      selectedMode === 'squad10'
                        ? 'bg-emerald-500/20 border-emerald-400 text-white'
                        : 'bg-slate-900 border-emerald-400/20 text-slate-300 hover:border-emerald-400/50'
                    }`}
                  >
                    <div>
                      <div className="font-display font-bold text-sm">SQUAD 10 (5+5)</div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        5 Armed + 5 Medics (Infinite Bandages) · 50P
                      </div>
                    </div>
                    <span className="text-[10px] font-display font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                      10P SQUAD
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onUiClick();
                  if (selectedMode === 'online') {
                    onOpenOnlineLobby();
                  } else {
                    onStartMatch(selectedMode);
                  }
                }}
                className={`w-full py-4 px-6 rounded-lg active:scale-[0.99] text-slate-950 font-display font-bold text-xl tracking-wider flex items-center justify-center gap-3 transition-all cursor-pointer shadow-lg ${
                  selectedMode === 'online'
                    ? 'bg-emerald-400 hover:bg-emerald-300'
                    : 'bg-amber-400 hover:bg-amber-300'
                }`}
              >
                {selectedMode === 'online' ? (
                  <>
                    <Globe className="w-6 h-6" />
                    ONLINE LOBBY
                  </>
                ) : (
                  <>
                    <Play className="w-6 h-6 fill-current" />
                    PLAY MATCH
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'battlepass' && (
          <div className="pointer-events-auto w-full max-w-5xl mx-auto my-auto bg-slate-950/92 border border-white/12 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">SEASON 1: FRONTIER HORIZON</h2>
                <p className="text-sm text-slate-400 mt-0.5">
                  Earn XP in Solo and Practice matches to unlock tiers and Credits.
                </p>
              </div>
              <div className="font-mono-num text-amber-400 font-bold text-lg">
                TIER {profile.level} / 10
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {Array.from({ length: 10 }, (_, idx) => {
                const tier = idx + 1;
                const unlocked = profile.level >= tier;
                const reward =
                  tier === 1
                    ? 'Cobalt Vanguard'
                    : tier === 4
                    ? 'Solar Phoenix Glider'
                    : tier === 7
                    ? 'Frostbite Apex'
                    : tier === 10
                    ? 'Frontier Titan Emblem'
                    : `+${tier * 50} Credits`;
                return (
                  <div
                    key={tier}
                    className={`p-4 rounded-lg border flex flex-col justify-between min-h-[116px] ${
                      unlocked
                        ? 'bg-sky-950/60 border-sky-400/60'
                        : 'bg-slate-900/90 border-white/10 opacity-75'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-xs font-bold text-slate-400">
                        TIER {tier}
                      </span>
                      {unlocked ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div className="font-display font-bold text-sm text-white mt-2">
                      {reward}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {unlocked ? 'Unlocked' : `Req. Level ${tier}`}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'locker' && (
          <div className="pointer-events-auto w-full max-w-2xl bg-slate-950/92 border border-white/12 rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-white mb-4 flex items-center gap-2">
              <Palette className="w-5 h-5 text-amber-400" />
              LOCKER LOADOUT
            </h2>

            <div className="text-xs font-semibold text-slate-400 tracking-wider mb-2">OUTFITS</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-6">
              {SKINS_CATALOG.map((skin) => {
                const owned = profile.unlockedSkins.includes(skin.id);
                const equipped = profile.equippedSkin === skin.id;
                return (
                  <button
                    key={skin.id}
                    type="button"
                    disabled={!owned}
                    onClick={() => {
                      onUiClick();
                      onEquipSkin(skin.id);
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      equipped
                        ? 'bg-amber-500/20 border-amber-400'
                        : 'bg-slate-900 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div
                        className="w-6 h-6 rounded border border-white/20"
                        style={{ backgroundColor: skin.primaryColor }}
                      />
                      <span
                        className="text-[11px] font-bold uppercase"
                        style={{ color: RARITY_COLORS[skin.rarity].hex }}
                      >
                        {skin.rarity}
                      </span>
                    </div>
                    <div className="font-display font-bold text-sm text-white truncate">
                      {skin.name}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {equipped ? 'Equipped' : owned ? 'Owned' : 'Locked (Shop)'}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-semibold text-slate-400 tracking-wider mb-2">GLIDERS</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {GLIDERS_CATALOG.map((g) => {
                const owned = profile.unlockedGliders.includes(g.id);
                const equipped = profile.equippedGlider === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={!owned}
                    onClick={() => {
                      onUiClick();
                      onEquipGlider(g.id);
                    }}
                    className={`p-3 rounded-lg border text-left transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      equipped
                        ? 'bg-sky-500/20 border-sky-400'
                        : 'bg-slate-900 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div
                      className="w-full h-2 rounded mb-2"
                      style={{ backgroundColor: g.color }}
                    />
                    <div className="font-display font-bold text-xs text-white truncate">
                      {g.name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {equipped ? 'Equipped' : owned ? 'Owned' : 'Locked'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'shop' && (
          <div className="pointer-events-auto w-full max-w-4xl mx-auto my-auto bg-slate-950/92 border border-white/12 rounded-xl p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-amber-400" />
                ITEM SHOP
              </h2>
              <div className="font-mono-num text-amber-400 font-bold">
                BALANCE: {profile.credits} CR
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {SKINS_CATALOG.filter((s) => s.price > 0).map((skin) => {
                const owned = profile.unlockedSkins.includes(skin.id);
                const canAfford = profile.credits >= skin.price;
                return (
                  <div
                    key={skin.id}
                    className="p-4 rounded-lg bg-slate-900 border border-white/10 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex gap-1.5">
                          <span className="w-5 h-5 rounded" style={{ backgroundColor: skin.primaryColor }} />
                          <span className="w-5 h-5 rounded" style={{ backgroundColor: skin.accentColor }} />
                          <span className="w-5 h-5 rounded" style={{ backgroundColor: skin.visorColor }} />
                        </div>
                        <span
                          className="text-xs font-bold uppercase"
                          style={{ color: RARITY_COLORS[skin.rarity].hex }}
                        >
                          {skin.rarity}
                        </span>
                      </div>
                      <div className="font-display font-bold text-base text-white">{skin.name}</div>
                      <div className="text-xs text-slate-400 mt-1">Vanguard Combat Suit</div>
                    </div>
                    <button
                      type="button"
                      disabled={!owned && !canAfford}
                      onClick={() => {
                        onUiClick();
                        onPurchaseSkin(skin.id);
                      }}
                      className={`w-full py-2 px-4 rounded font-display font-bold text-sm transition-colors cursor-pointer ${
                        owned
                          ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
                          : canAfford
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {owned ? 'OWNED · EQUIP' : `BUY · ${skin.price} CR`}
                    </button>
                  </div>
                );
              })}

              {GLIDERS_CATALOG.filter((g) => g.price > 0).map((glider) => {
                const owned = profile.unlockedGliders.includes(glider.id);
                const canAfford = profile.credits >= glider.price;
                return (
                  <div
                    key={glider.id}
                    className="p-4 rounded-lg bg-slate-900 border border-white/10 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <span className="w-10 h-3 rounded" style={{ backgroundColor: glider.color }} />
                        <span
                          className="text-xs font-bold uppercase"
                          style={{ color: RARITY_COLORS[glider.rarity].hex }}
                        >
                          {glider.rarity}
                        </span>
                      </div>
                      <div className="font-display font-bold text-base text-white">{glider.name}</div>
                      <div className="text-xs text-slate-400 mt-1">Deployment Glider</div>
                    </div>
                    <button
                      type="button"
                      disabled={!owned && !canAfford}
                      onClick={() => {
                        onUiClick();
                        onPurchaseGlider(glider.id);
                      }}
                      className={`w-full py-2 px-4 rounded font-display font-bold text-sm transition-colors cursor-pointer ${
                        owned
                          ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/40'
                          : canAfford
                          ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {owned ? 'OWNED · EQUIP' : `BUY · ${glider.price} CR`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'quests' && (
          <div className="pointer-events-auto w-full max-w-3xl mx-auto my-auto bg-slate-950/92 border border-white/12 rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-white mb-4 flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-sky-400" />
              FRONTIER QUESTS
            </h2>
            <div className="flex flex-col gap-3">
              {QUESTS_CATALOG.map((q) => {
                const prog = Math.min(q.target, profile.questProgress[q.id] ?? 0);
                const pct = Math.round((prog / q.target) * 100);
                const claimed = profile.claimedQuests.includes(q.id);
                const ready = prog >= q.target && !claimed;
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-between gap-4"
                  >
                    <div className="flex-1">
                      <div className="font-display font-bold text-white">{q.title}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{q.description}</div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="font-mono-num text-xs text-slate-300">
                          {prog} / {q.target}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!ready}
                      onClick={() => {
                        onUiClick();
                        onClaimQuest(q.id);
                      }}
                      className={`px-4 py-2 rounded font-display font-bold text-xs whitespace-nowrap cursor-pointer ${
                        claimed
                          ? 'bg-emerald-900/40 text-emerald-300 border border-emerald-500/30'
                          : ready
                          ? 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {claimed ? 'CLAIMED' : `CLAIM +${q.xpReward} XP`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'career' && (
          <div className="pointer-events-auto w-full max-w-3xl mx-auto my-auto bg-slate-950/92 border border-white/12 rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-white mb-5 flex items-center gap-2">
              <Trophy className="w-5 h-5 text-amber-400" />
              CAREER RECORD
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: 'Matches Played', val: profile.matchesPlayed, icon: Gamepad2 },
                { label: 'Victory Royales', val: profile.wins, icon: Trophy },
                { label: 'Eliminations', val: profile.eliminations, icon: Crosshair },
                {
                  label: 'Win Rate',
                  val:
                    profile.matchesPlayed > 0
                      ? `${Math.round((profile.wins / profile.matchesPlayed) * 100)}%`
                      : '0%',
                  icon: Award,
                },
                { label: 'Total Damage', val: profile.totalDamage, icon: Shield },
                { label: 'Chests Opened', val: profile.chestsOpened, icon: ShoppingBag },
                { label: 'Builds Placed', val: profile.structuresBuilt, icon: Sparkles },
                { label: 'Account Level', val: profile.level, icon: Award },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-4 rounded-lg bg-slate-900 border border-white/10"
                >
                  <div className="text-xs text-slate-400">{stat.label}</div>
                  <div className="font-mono-num text-2xl font-bold text-white mt-1">
                    {stat.val}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="pointer-events-auto w-full max-w-3xl mx-auto my-auto bg-slate-950/92 border border-white/12 rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-white mb-5 flex items-center gap-2">
              <Settings className="w-5 h-5 text-sky-400" />
              SETTINGS
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Graphics */}
              <div className="flex flex-col gap-4">
                <div className="text-xs font-semibold text-sky-400 tracking-wider">GRAPHICS</div>
                <div>
                  <div className="text-sm text-slate-300 mb-2">Quality Preset</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          onUiClick();
                          onUpdateSettings({ graphics: q });
                        }}
                        className={`py-2 rounded text-xs font-bold uppercase cursor-pointer ${
                          profile.settings.graphics === q
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-900 text-slate-300 border border-white/10'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-sm text-slate-300 mb-1">
                    <span>Field of View</span>
                    <span className="font-mono-num">{profile.settings.fov}°</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={95}
                    value={profile.settings.fov}
                    onChange={(e) => onUpdateSettings({ fov: Number(e.target.value) })}
                    className="w-full accent-sky-400"
                  />
                </div>

                <label className="flex items-center justify-between text-sm text-slate-300 cursor-pointer">
                  <span>Show FPS Counter</span>
                  <input
                    type="checkbox"
                    checked={profile.settings.showFps}
                    onChange={(e) => onUpdateSettings({ showFps: e.target.checked })}
                    className="w-4 h-4 accent-sky-400"
                  />
                </label>
              </div>

              {/* Audio & Controls */}
              <div className="flex flex-col gap-4">
                <div className="text-xs font-semibold text-amber-400 tracking-wider flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5" />
                  AUDIO & CONTROLS
                </div>

                <div>
                  <div className="flex justify-between text-sm text-slate-300 mb-1">
                    <span>Master Volume</span>
                    <span className="font-mono-num">
                      {Math.round(profile.settings.masterVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={profile.settings.masterVolume}
                    onChange={(e) => onUpdateSettings({ masterVolume: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm text-slate-300 mb-1">
                    <span>SFX Volume</span>
                    <span className="font-mono-num">
                      {Math.round(profile.settings.sfxVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={profile.settings.sfxVolume}
                    onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm text-slate-300 mb-1">
                    <span>Music Volume</span>
                    <span className="font-mono-num">
                      {Math.round(profile.settings.musicVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={profile.settings.musicVolume}
                    onChange={(e) => onUpdateSettings({ musicVolume: Number(e.target.value) })}
                    className="w-full accent-amber-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm text-slate-300 mb-1">
                    <span>Mouse Sensitivity</span>
                    <span className="font-mono-num">
                      {profile.settings.mouseSensitivity.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.05}
                    value={profile.settings.mouseSensitivity}
                    onChange={(e) =>
                      onUpdateSettings({ mouseSensitivity: Number(e.target.value) })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                <label className="flex items-center justify-between text-sm text-slate-300 cursor-pointer">
                  <span>Invert Y-Axis</span>
                  <input
                    type="checkbox"
                    checked={profile.settings.invertY}
                    onChange={(e) => onUpdateSettings({ invertY: e.target.checked })}
                    className="w-4 h-4 accent-amber-400"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
