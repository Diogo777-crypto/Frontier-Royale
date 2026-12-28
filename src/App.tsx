import { useEffect, useRef, useState } from 'react';
import { Game } from './game/core/Game';
import { SaveManager } from './game/systems/SaveManager';
import { GameMode, HudSnapshot, PlayerProfile } from './game/types';
import { OnlineLobbySnapshot } from './game/net/NetworkClient';
import { MainMenu } from './components/MainMenu';
import { OnlineLobbyModal } from './components/OnlineLobbyModal';
import { HUD } from './components/HUD';
import { InventoryUI } from './components/InventoryUI';
import { FullMapModal } from './components/FullMapModal';
import { GameOverUI } from './components/GameOverUI';

export default function App() {
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const saveMgrRef = useRef<SaveManager | null>(null);

  if (!saveMgrRef.current) {
    saveMgrRef.current = new SaveManager();
  }

  const [inviteRoomCode] = useState<string | undefined>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase();
    return code || undefined;
  });

  const [profile, setProfile] = useState<PlayerProfile>(() => saveMgrRef.current!.getProfile());
  const [selectedMode, setSelectedMode] = useState<GameMode>(() =>
    inviteRoomCode ? 'online' : 'online'
  );
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [lobbySnapshot, setLobbySnapshot] = useState<OnlineLobbySnapshot>({
    connectionState: 'disconnected',
    playerId: null,
    pingMs: 0,
    room: null,
    players: [],
    error: null,
  });
  const [onlineLobbyOpen, setOnlineLobbyOpen] = useState<boolean>(() => Boolean(inviteRoomCode));
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [engineReady, setEngineReady] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const inventoryOpenRef = useRef(false);
  const mapOpenRef = useRef(false);

  useEffect(() => {
    inventoryOpenRef.current = inventoryOpen;
    mapOpenRef.current = mapOpen;
    gameRef.current?.setUiModalOpen(inventoryOpen || mapOpen);
  }, [inventoryOpen, mapOpen]);

  useEffect(() => {
    const saveMgr = saveMgrRef.current!;
    const unsub = saveMgr.subscribe((p) => setProfile(p));

    const container = canvasContainerRef.current;
    if (!container) return;

    const game = new Game(
      saveMgr,
      (snap) => setHud(snap),
      () => {
        setMapOpen(false);
        setInventoryOpen((prev) => !prev);
      },
      () => {
        setInventoryOpen(false);
        setMapOpen((prev) => !prev);
      }
    );
    gameRef.current = game;

    const unsubLobby = game.network.subscribeLobby((snap) => setLobbySnapshot(snap));
    if (inviteRoomCode) {
      game.network.connect();
    }

    game
      .init(container)
      .then(() => {
        setEngineReady(true);
      })
      .catch((err) => {
        setWebglError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL engine');
      });

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL graphics context was interrupted. Please reload the page.');
    };
    container.addEventListener('webglcontextlost', handleContextLost, true);

    return () => {
      unsub();
      unsubLobby();
      container.removeEventListener('webglcontextlost', handleContextLost, true);
      game.dispose();
    };
  }, [inviteRoomCode]);

  const phase = hud?.phase ?? 'menu';
  const inActiveMatch = phase === 'bus' || phase === 'skydive' || phase === 'playing';

  useEffect(() => {
    if (phase !== 'menu' && onlineLobbyOpen) {
      setOnlineLobbyOpen(false);
    }
  }, [phase, onlineLobbyOpen]);

  const openOnlineLobby = () => {
    gameRef.current?.network.connect();
    setOnlineLobbyOpen(true);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      {/* Isolated WebGL Canvas Container */}
      <div ref={canvasContainerRef} className="fixed inset-0 w-screen h-screen" />

      {/* Initial Engine Loading Screen */}
      {!engineReady && !webglError && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex flex-col items-center justify-center gap-3">
          <h1 className="font-display text-4xl font-bold tracking-widest text-amber-400">
            FRONTIER ROYALE
          </h1>
          <p className="text-sm text-slate-400">Loading Frontier Island & Physics Engine...</p>
        </div>
      )}

      {/* WebGL Error Fallback */}
      {webglError && (
        <div className="fixed inset-0 z-50 bg-slate-950 flex items-center justify-center p-6">
          <div className="bg-slate-900 border border-red-500/40 rounded-xl p-6 max-w-md text-center">
            <h2 className="font-display text-xl font-bold text-red-400 mb-2">
              3D Engine Unavailable
            </h2>
            <p className="text-sm text-slate-300">{webglError}</p>
          </div>
        </div>
      )}

      {/* Main Menu Overlay */}
      {engineReady && phase === 'menu' && (
        <MainMenu
          profile={profile}
          selectedMode={selectedMode}
          onSelectMode={setSelectedMode}
          onStartMatch={(mode) => {
            setInventoryOpen(false);
            setMapOpen(false);
            gameRef.current?.startMatch(mode);
          }}
          onOpenOnlineLobby={openOnlineLobby}
          onEquipSkin={(id) => saveMgrRef.current?.equipSkin(id)}
          onEquipGlider={(id) => saveMgrRef.current?.equipGlider(id)}
          onPurchaseSkin={(id) => saveMgrRef.current?.purchaseSkin(id)}
          onPurchaseGlider={(id) => saveMgrRef.current?.purchaseGlider(id)}
          onClaimQuest={(id) => saveMgrRef.current?.claimQuest(id)}
          onUpdateSettings={(s) => saveMgrRef.current?.updateSettings(s)}
          onUiClick={() => gameRef.current?.audio.playUiClick()}
        />
      )}

      {/* Online Multiplayer Lobby Modal */}
      {engineReady && phase === 'menu' && onlineLobbyOpen && (
        <OnlineLobbyModal
          lobby={lobbySnapshot}
          profile={profile}
          initialRoomCode={inviteRoomCode}
          onClose={() => setOnlineLobbyOpen(false)}
          onUpdatePlayerName={(name) => {
            saveMgrRef.current?.updatePlayerName(name);
            const p = saveMgrRef.current!.getProfile();
            gameRef.current?.network.send({
              type: 'lobby:update_profile',
              name: p.playerName,
              skinId: p.equippedSkin,
              gliderId: p.equippedGlider,
            });
          }}
          onQuickMatch={(subMode) => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({
              type: 'lobby:quick_match',
              name: profile.playerName,
              skinId: profile.equippedSkin,
              gliderId: profile.equippedGlider,
              subMode,
            });
          }}
          onCreateRoom={(isPublic, fillBots, subMode) => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({
              type: 'lobby:create',
              name: profile.playerName,
              skinId: profile.equippedSkin,
              gliderId: profile.equippedGlider,
              isPublic,
              fillBots,
              subMode,
            });
          }}
          onJoinRoom={(code) => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({
              type: 'lobby:join',
              code,
              name: profile.playerName,
              skinId: profile.equippedSkin,
              gliderId: profile.equippedGlider,
            });
          }}
          onLeaveRoom={() => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({ type: 'lobby:leave' });
          }}
          onToggleReady={(ready) => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({ type: 'lobby:ready', ready });
          }}
          onSetFillBots={(fillBots) => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({ type: 'lobby:set_fill_bots', fillBots });
          }}
          onSetSubMode={(subMode) => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({ type: 'lobby:set_submode', subMode });
          }}
          onStartMatch={() => {
            gameRef.current?.audio.playUiClick();
            gameRef.current?.network.send({ type: 'lobby:start' });
          }}
        />
      )}

      {/* Match Loading Overlay */}
      {phase === 'loading' && (
        <div className="fixed inset-0 z-40 bg-slate-950/95 flex flex-col items-center justify-center gap-3">
          <div className="font-display text-3xl font-bold tracking-wider text-amber-400">
            DEPLOYING TO FRONTIER ISLAND
          </div>
          <div className="text-sm text-slate-400">
            Preparing Loot, Sky-Carrier, and Opponents...
          </div>
        </div>
      )}

      {/* Live Battle Royale HUD */}
      {hud && inActiveMatch && (
        <HUD
          hud={hud}
          showFps={profile.settings.showFps}
          onSelectSlot={(idx) => gameRef.current?.selectSlot(idx)}
          onRequestLock={() => gameRef.current?.input.requestPointerLock()}
          onOpenMap={() => {
            setInventoryOpen(false);
            setMapOpen(true);
          }}
          onOpenInventory={() => {
            setMapOpen(false);
            setInventoryOpen(true);
          }}
        />
      )}

      {/* Inventory Modal (TAB) */}
      {hud && inActiveMatch && inventoryOpen && (
        <InventoryUI
          hud={hud}
          onClose={() => setInventoryOpen(false)}
          onSelectSlot={(idx) => gameRef.current?.selectSlot(idx)}
          onDropSlot={(idx) => gameRef.current?.dropInventorySlot(idx)}
          onSwapSlots={(a, b) => gameRef.current?.swapInventorySlots(a, b)}
        />
      )}

      {/* Interactive Full Map Modal (M) */}
      {hud && inActiveMatch && mapOpen && (
        <FullMapModal
          hud={hud}
          onClose={() => setMapOpen(false)}
          onSetMarker={(m) => gameRef.current?.setMapMarker(m)}
        />
      )}

      {/* Victory / Elimination Screen */}
      {hud && (phase === 'victory' || phase === 'eliminated') && (
        <GameOverUI
          hud={hud}
          onPlayAgain={() => {
            setInventoryOpen(false);
            setMapOpen(false);
            if (hud.isOnline) {
              gameRef.current?.returnToLobby();
              openOnlineLobby();
            } else {
              gameRef.current?.startMatch(selectedMode);
            }
          }}
          onReturnLobby={() => {
            setInventoryOpen(false);
            setMapOpen(false);
            gameRef.current?.returnToLobby();
          }}
        />
      )}
    </div>
  );
}
