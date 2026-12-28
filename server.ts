import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ClientNetMessage,
  LobbyPlayerInfo,
  OnlineRoomPhase,
  OnlineStormState,
  OnlineStructureState,
  OnlineSubMode,
  OnlineSupplyDropState,
  RemotePlayerState,
  RoomSummary,
  ServerNetMessage,
} from './src/game/net/protocol.ts';
import type {
  AnimState,
  MaterialType,
  Rarity,
  StructureType,
  WeaponCategory,
} from './src/game/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';
const MAX_PLAYERS_PER_ROOM = 50;

const RARITY_MULT: Record<Rarity, number> = {
  common: 1.0,
  uncommon: 1.12,
  rare: 1.25,
  epic: 1.38,
  legendary: 1.52,
  mythic: 1.68,
};

const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
  mythic: 'Mythic',
};

const WEAPON_STATS: Record<
  WeaponCategory | 'pickaxe',
  { name: string; baseDamage: number; headshotMult: number; fireRate: number; range: number }
> = {
  assault_rifle: { name: 'Vanguard Rifle', baseDamage: 24, headshotMult: 1.65, fireRate: 5.8, range: 155 },
  shotgun: { name: 'Tactical Breacher', baseDamage: 96, headshotMult: 1.5, fireRate: 1.35, range: 52 },
  smg: { name: 'Vector Pulse SMG', baseDamage: 15, headshotMult: 1.5, fireRate: 10.5, range: 85 },
  sniper: { name: 'Apex Longshot', baseDamage: 78, headshotMult: 2.2, fireRate: 0.65, range: 275 },
  pistol: { name: 'Striker Sidearm', baseDamage: 20, headshotMult: 1.75, fireRate: 4.5, range: 95 },
  energy: { name: 'SkyLab Plasma Carbine', baseDamage: 27, headshotMult: 1.6, fireRate: 6.4, range: 165 },
  rocket: { name: 'Titan Launcher', baseDamage: 88, headshotMult: 1.0, fireRate: 0.55, range: 170 },
  pickaxe: { name: 'Frontier Pickaxe', baseDamage: 25, headshotMult: 1.0, fireRate: 2.5, range: 8 },
};

const STORM_STAGES = [
  { waitTime: 90, shrinkTime: 75, targetRadius: 230, damagePerSec: 1 },
  { waitTime: 75, shrinkTime: 65, targetRadius: 155, damagePerSec: 2 },
  { waitTime: 60, shrinkTime: 55, targetRadius: 95, damagePerSec: 4 },
  { waitTime: 45, shrinkTime: 45, targetRadius: 50, damagePerSec: 7 },
  { waitTime: 35, shrinkTime: 40, targetRadius: 20, damagePerSec: 11 },
  { waitTime: 25, shrinkTime: 35, targetRadius: 4, damagePerSec: 16 },
];

const BOT_NAMES = [
  '[BOT] Viper',
  '[BOT] Drift',
  '[BOT] Frost',
  '[BOT] Kestrel',
  '[BOT] Lynx',
  '[BOT] Cobalt',
  '[BOT] Hawk',
  '[BOT] Raider',
  '[BOT] Nova',
  '[BOT] Titan',
  '[BOT] Zephyr',
  '[BOT] Pulse',
  '[BOT] Aurora',
  '[BOT] Quasar',
  '[BOT] Cipher',
  '[BOT] Blaze',
  '[BOT] Glacier',
  '[BOT] Vector',
  '[BOT] Crimson',
  '[BOT] Orion',
  '[BOT] Falcon',
  '[BOT] Raven',
  '[BOT] Rift',
  '[BOT] Prism',
  '[BOT] Golem',
  '[BOT] Specter',
  '[BOT] Sentinel',
  '[BOT] Phoenix',
  '[BOT] Jackal',
  '[BOT] Drake',
  '[BOT] Vortex',
  '[BOT] Nomad',
  '[BOT] Panther',
  '[BOT] Sierra',
  '[BOT] Hornet',
  '[BOT] Mirage',
  '[BOT] Cyclone',
  '[BOT] Serpent',
  '[BOT] Striker',
  '[BOT] Warden',
  '[BOT] Mantis',
  '[BOT] Tempest',
  '[BOT] Obsidian',
  '[BOT] Coyote',
  '[BOT] Zenith',
  '[BOT] Cobra',
  '[BOT] Echo',
  '[BOT] Vanguard',
  '[BOT] Spark',
  '[BOT] Ranger',
];

const POI_CENTERS = [
  { x: 0, z: 45 },
  { x: -135, z: 25 },
  { x: 140, z: -15 },
  { x: -25, z: -175 },
  { x: 115, z: 145 },
  { x: -120, z: -125 },
  { x: -45, z: 155 },
  { x: 0, z: 195 },
];

interface ServerParticipant extends RemotePlayerState {
  ready: boolean;
  damageDealt: number;
  placement: number;
  lastFireMs: number;
  lastHealMs: number;
  stormDamageAccum: number;
  botTargetX: number;
  botTargetZ: number;
  botThinkTimer: number;
  botFireTimer: number;
}

interface ServerStormInternal extends OnlineStormState {
  stageIndex: number;
  elapsedInState: number;
  startCenterX: number;
  startCenterZ: number;
  startRadius: number;
}

interface OnlineRoom {
  id: string;
  code: string;
  hostId: string;
  isPublic: boolean;
  fillBots: boolean;
  subMode: OnlineSubMode;
  phase: OnlineRoomPhase;
  matchSeed: number;
  busAngle: number;
  busProgress: number;
  matchElapsed: number;
  supplyDropTimer: number;
  nextDropId: number;
  storm: ServerStormInternal;
  players: Map<string, ServerParticipant>;
  bots: Map<string, ServerParticipant>;
  structures: Map<string, OnlineStructureState>;
  openedChests: Set<number>;
  collectedLoot: Set<number>;
  supplyDrops: Map<number, OnlineSupplyDropState>;
  snapshotAccum: number;
}

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomId: string | null;
  msgWindowStart: number;
  msgCount: number;
}

const rooms = new Map<string, OnlineRoom>();
const roomsByCode = new Map<string, string>();
const sessions = new Map<string, ClientSession>();

function sanitizeName(raw: unknown, fallbackId: string): string {
  if (typeof raw !== 'string') return `Ranger_${fallbackId.slice(0, 4)}`;
  const cleaned = raw.replace(/[\x00-\x1F\x7F<>]/g, '').trim().slice(0, 18);
  return cleaned || `Ranger_${fallbackId.slice(0, 4)}`;
}

function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

function sanitizeSkin(raw: unknown): string {
  const allowed = new Set([
    'ranger_cobalt',
    'solar_striker',
    'mist_stalker',
    'frost_apex',
    'skylab_chroma',
    'mythic_titan',
  ]);
  return typeof raw === 'string' && allowed.has(raw) ? raw : 'ranger_cobalt';
}

function sanitizeGlider(raw: unknown): string {
  const allowed = new Set(['aero_wing', 'solar_kite', 'frost_jet', 'titan_arc']);
  return typeof raw === 'string' && allowed.has(raw) ? raw : 'aero_wing';
}

function sanitizeSubMode(raw: unknown): OnlineSubMode {
  if (raw === 'duos' || raw === 'squads' || raw === 'squad10' || raw === 'solo') return raw;
  return 'solo';
}

function getTeamSize(subMode: OnlineSubMode): number {
  return subMode === 'duos' ? 2 : subMode === 'squads' ? 4 : subMode === 'squad10' ? 10 : 1;
}

function assignLobbyTeams(room: OnlineRoom): void {
  const teamSize = getTeamSize(room.subMode);
  let idx = 0;
  for (const p of room.players.values()) {
    p.teamId = Math.floor(idx / teamSize);
    idx++;
  }
}

function clampFinite(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!roomsByCode.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function createInitialStorm(): ServerStormInternal {
  const stage = STORM_STAGES[0];
  const angle = Math.random() * Math.PI * 2;
  const dist = Math.random() * ((360 - stage.targetRadius) * 0.55);
  return {
    phase: 1,
    shrinking: false,
    timeRemaining: stage.waitTime,
    damagePerSec: stage.damagePerSec,
    currentCenterX: 0,
    currentCenterZ: 0,
    currentRadius: 360,
    nextCenterX: Math.max(-170, Math.min(170, Math.cos(angle) * dist)),
    nextCenterZ: Math.max(-170, Math.min(170, Math.sin(angle) * dist)),
    nextRadius: stage.targetRadius,
    stageIndex: 0,
    elapsedInState: 0,
    startCenterX: 0,
    startCenterZ: 0,
    startRadius: 360,
  };
}

function sendMsg(ws: WebSocket, msg: ServerNetMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoom(room: OnlineRoom, msg: ServerNetMessage, excludePlayerId?: string): void {
  const encoded = JSON.stringify(msg);
  for (const pid of room.players.keys()) {
    if (pid === excludePlayerId) continue;
    const sess = sessions.get(pid);
    if (sess && sess.ws.readyState === WebSocket.OPEN) {
      sess.ws.send(encoded);
    }
  }
}

function toRoomSummary(room: OnlineRoom): RoomSummary {
  const host = room.players.get(room.hostId);
  return {
    id: room.id,
    code: room.code,
    hostName: host?.name ?? 'Host',
    playerCount: room.players.size,
    maxPlayers: MAX_PLAYERS_PER_ROOM,
    phase: room.phase,
    subMode: room.subMode,
    isPublic: room.isPublic,
    fillBots: room.fillBots,
  };
}

function toLobbyPlayers(room: OnlineRoom): LobbyPlayerInfo[] {
  return Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    skinId: p.skinId,
    gliderId: p.gliderId,
    ready: p.ready,
    isHost: p.id === room.hostId,
    teamId: p.teamId,
  }));
}

function toPublicStorm(s: ServerStormInternal): OnlineStormState {
  return {
    phase: s.phase,
    shrinking: s.shrinking,
    timeRemaining: s.timeRemaining,
    damagePerSec: s.damagePerSec,
    currentCenterX: s.currentCenterX,
    currentCenterZ: s.currentCenterZ,
    currentRadius: s.currentRadius,
    nextCenterX: s.nextCenterX,
    nextCenterZ: s.nextCenterZ,
    nextRadius: s.nextRadius,
  };
}

function toRemoteState(p: ServerParticipant): RemotePlayerState {
  return {
    id: p.id,
    name: p.name,
    teamId: p.teamId,
    role: p.role,
    skinId: p.skinId,
    gliderId: p.gliderId,
    isBot: p.isBot,
    alive: p.alive,
    health: Math.ceil(p.health),
    shield: Math.ceil(p.shield),
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: p.yaw,
    characterYaw: p.characterYaw,
    animState: p.animState,
    aiming: p.aiming,
    heldCategory: p.heldCategory,
    heldRarity: p.heldRarity,
    inBus: p.inBus,
    eliminations: p.eliminations,
  };
}

function getAllParticipants(room: OnlineRoom): ServerParticipant[] {
  return [...room.players.values(), ...room.bots.values()];
}

function getAliveCount(room: OnlineRoom): number {
  let n = 0;
  for (const p of room.players.values()) if (p.alive) n++;
  for (const b of room.bots.values()) if (b.alive) n++;
  return n;
}

function emitLobbyState(room: OnlineRoom): void {
  broadcastRoom(room, {
    type: 'lobby:state',
    room: toRoomSummary(room),
    players: toLobbyPlayers(room),
  });
}

function leaveCurrentRoom(session: ClientSession, notifyClient = true): void {
  if (!session.roomId) return;
  const room = rooms.get(session.roomId);
  session.roomId = null;
  if (!room) return;

  const leaving = room.players.get(session.id);
  room.players.delete(session.id);

  if (room.players.size === 0) {
    rooms.delete(room.id);
    roomsByCode.delete(room.code);
  } else {
    if (room.hostId === session.id) {
      const nextHost = room.players.keys().next().value;
      if (nextHost) room.hostId = nextHost;
    }
    if (room.phase === 'lobby') {
      assignLobbyTeams(room);
      emitLobbyState(room);
    } else if (leaving && leaving.alive) {
      leaving.alive = false;
      const aliveCount = getAliveCount(room);
      broadcastRoom(room, {
        type: 'player:eliminated',
        victimId: leaving.id,
        victimName: leaving.name,
        killerId: 'disconnect',
        killerName: 'Disconnected',
        weaponName: 'Signal Lost',
        isHeadshot: false,
        placement: aliveCount + 1,
        aliveCount,
      });
      checkMatchEnd(room);
    }
  }

  if (notifyClient) {
    sendMsg(session.ws, { type: 'lobby:left' });
  }
}

function createRoomForSession(
  session: ClientSession,
  name: string,
  skinId: string,
  gliderId: string,
  isPublic: boolean,
  fillBots: boolean,
  subMode: OnlineSubMode = 'solo'
): OnlineRoom {
  leaveCurrentRoom(session, false);
  const id = crypto.randomUUID();
  const code = generateRoomCode();
  const player: ServerParticipant = {
    id: session.id,
    name: sanitizeName(name, session.id),
    teamId: 0,
    role: 'fighter',
    skinId: sanitizeSkin(skinId),
    gliderId: sanitizeGlider(gliderId),
    isBot: false,
    ready: false,
    alive: true,
    health: 100,
    shield: 0,
    x: 0,
    y: 115,
    z: 0,
    yaw: 0,
    characterYaw: 0,
    animState: 'idle',
    aiming: false,
    heldCategory: 'pickaxe',
    heldRarity: 'common',
    inBus: true,
    eliminations: 0,
    damageDealt: 0,
    placement: 1,
    lastFireMs: 0,
    lastHealMs: 0,
    stormDamageAccum: 0,
    botTargetX: 0,
    botTargetZ: 0,
    botThinkTimer: 0,
    botFireTimer: 0,
  };

  const room: OnlineRoom = {
    id,
    code,
    hostId: session.id,
    isPublic,
    fillBots,
    subMode: sanitizeSubMode(subMode),
    phase: 'lobby',
    matchSeed: crypto.randomInt(1, 2_000_000_000),
    busAngle: 0,
    busProgress: 0.08,
    matchElapsed: 0,
    supplyDropTimer: 40,
    nextDropId: 1,
    storm: createInitialStorm(),
    players: new Map([[session.id, player]]),
    bots: new Map(),
    structures: new Map(),
    openedChests: new Set(),
    collectedLoot: new Set(),
    supplyDrops: new Map(),
    snapshotAccum: 0,
  };

  rooms.set(id, room);
  roomsByCode.set(code, id);
  session.roomId = id;
  emitLobbyState(room);
  return room;
}

function joinRoomByCode(
  session: ClientSession,
  codeRaw: string,
  name: string,
  skinId: string,
  gliderId: string
): void {
  const code = sanitizeCode(codeRaw);
  const roomId = roomsByCode.get(code);
  if (!roomId) {
    sendMsg(session.ws, { type: 'error', message: `Room "${code}" not found.` });
    return;
  }
  const room = rooms.get(roomId);
  if (!room) {
    sendMsg(session.ws, { type: 'error', message: `Room "${code}" no longer exists.` });
    return;
  }
  if (room.phase !== 'lobby') {
    sendMsg(session.ws, { type: 'error', message: `Match in room ${code} already started.` });
    return;
  }
  if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
    sendMsg(session.ws, { type: 'error', message: `Room ${code} is full.` });
    return;
  }

  leaveCurrentRoom(session, false);
  const player: ServerParticipant = {
    id: session.id,
    name: sanitizeName(name, session.id),
    teamId: 0,
    role: 'fighter',
    skinId: sanitizeSkin(skinId),
    gliderId: sanitizeGlider(gliderId),
    isBot: false,
    ready: false,
    alive: true,
    health: 100,
    shield: 0,
    x: 0,
    y: 115,
    z: 0,
    yaw: 0,
    characterYaw: 0,
    animState: 'idle',
    aiming: false,
    heldCategory: 'pickaxe',
    heldRarity: 'common',
    inBus: true,
    eliminations: 0,
    damageDealt: 0,
    placement: 1,
    lastFireMs: 0,
    lastHealMs: 0,
    stormDamageAccum: 0,
    botTargetX: 0,
    botTargetZ: 0,
    botThinkTimer: 0,
    botFireTimer: 0,
  };

  room.players.set(session.id, player);
  session.roomId = room.id;
  assignLobbyTeams(room);
  emitLobbyState(room);
}

function startOnlineMatch(room: OnlineRoom): void {
  if (room.phase !== 'lobby') return;
  if (!room.fillBots && room.players.size < 2) {
    const hostSess = sessions.get(room.hostId);
    if (hostSess) {
      sendMsg(hostSess.ws, {
        type: 'error',
        message: 'Need at least 2 players for pure PvP, or enable "Fill with AI Bots".',
      });
    }
    return;
  }

  room.phase = 'bus';
  room.matchSeed = crypto.randomInt(1, 2_000_000_000);
  room.busAngle = Math.random() * Math.PI * 2;
  room.busProgress = 0.08;
  room.matchElapsed = 0;
  room.supplyDropTimer = 40;
  room.nextDropId = 1;
  room.storm = createInitialStorm();
  room.structures.clear();
  room.openedChests.clear();
  room.collectedLoot.clear();
  room.supplyDrops.clear();
  room.bots.clear();

  const busX = Math.cos(room.busAngle) * 275 * (1 - 2 * room.busProgress);
  const busZ = Math.sin(room.busAngle) * 275 * (1 - 2 * room.busProgress);
  const teamSize = getTeamSize(room.subMode);
  assignLobbyTeams(room);

  for (const p of room.players.values()) {
    p.alive = true;
    p.health = 100;
    p.shield = 0;
    p.x = busX;
    p.y = 115;
    p.z = busZ;
    p.inBus = true;
    p.eliminations = 0;
    p.damageDealt = 0;
    p.placement = 1;
    p.stormDamageAccum = 0;
    p.ready = false;
  }

  if (room.fillBots) {
    const humanCount = room.players.size;
    const botCount = Math.max(0, MAX_PLAYERS_PER_ROOM - humanCount);
    const skinIds = [
      'solar_striker',
      'mist_stalker',
      'frost_apex',
      'skylab_chroma',
      'ranger_cobalt',
    ];
    for (let i = 0; i < botCount; i++) {
      const globalIdx = humanCount + i;
      const teamId = Math.floor(globalIdx / teamSize);
      const slotInTeam = globalIdx % teamSize;
      const isMedic = room.subMode === 'squad10' && slotInTeam >= 5;
      const goldenAng = i * 2.399963 + Math.random() * 0.35;
      const r = 45 + Math.sqrt((i + 1) / Math.max(1, botCount)) * 225;
      const bx = Math.max(-275, Math.min(275, Math.cos(goldenAng) * r));
      const bz = Math.max(-275, Math.min(275, Math.sin(goldenAng) * r));
      const botId = `bot_${i + 1}`;
      const rawBotName =
        i < BOT_NAMES.length
          ? BOT_NAMES[i]
          : `${BOT_NAMES[i % BOT_NAMES.length]}_${Math.floor(i / BOT_NAMES.length) + 1}`;
      room.bots.set(botId, {
        id: botId,
        name: isMedic ? `[MED] ${rawBotName.replace('[BOT] ', '')}` : rawBotName,
        teamId,
        role: isMedic ? 'medic' : 'fighter',
        skinId: skinIds[i % skinIds.length],
        gliderId: 'aero_wing',
        isBot: true,
        ready: true,
        alive: true,
        health: 100,
        shield: 75,
        x: bx,
        y: 6,
        z: bz,
        yaw: Math.random() * Math.PI * 2,
        characterYaw: Math.random() * Math.PI * 2,
        animState: 'idle',
        aiming: false,
        heldCategory: isMedic
          ? 'bandage'
          : i % 3 === 0
          ? 'shotgun'
          : i % 2 === 0
          ? 'smg'
          : 'assault_rifle',
        heldRarity: i % 3 === 0 ? 'rare' : 'uncommon',
        inBus: false,
        eliminations: 0,
        damageDealt: 0,
        placement: 1,
        lastFireMs: 0,
        lastHealMs: 0,
        stormDamageAccum: 0,
        botTargetX: bx,
        botTargetZ: bz,
        botThinkTimer: Math.random() * 1.2,
        botFireTimer: 1.0 + Math.random() * 1.4,
      });
    }
  }

  const allStates = getAllParticipants(room).map(toRemoteState);
  broadcastRoom(room, {
    type: 'match:started',
    roomCode: room.code,
    matchSeed: room.matchSeed,
    busAngle: room.busAngle,
    busProgress: room.busProgress,
    storm: toPublicStorm(room.storm),
    players: allStates,
    structures: [],
    openedChests: [],
    collectedLoot: [],
    supplyDrops: [],
  });
}

function checkMatchEnd(room: OnlineRoom): void {
  if (room.phase !== 'bus' && room.phase !== 'playing') return;
  const aliveHumans = Array.from(room.players.values()).filter((p) => p.alive);
  const aliveBots = Array.from(room.bots.values()).filter((b) => b.alive);
  const aliveTeams = new Set<number>();
  for (const p of aliveHumans) aliveTeams.add(p.teamId);
  for (const b of aliveBots) aliveTeams.add(b.teamId);

  // End if <= 1 team left OR all human players were eliminated
  if (aliveTeams.size <= 1 || aliveHumans.length === 0) {
    room.phase = 'ended';
    const winner = aliveHumans[0] ?? aliveBots[0] ?? null;
    if (winner) {
      for (const p of getAllParticipants(room)) {
        if (p.teamId === winner.teamId && p.alive) {
          p.placement = 1;
        }
      }
    }

    const placements = getAllParticipants(room)
      .sort((a, b) => a.placement - b.placement)
      .map((p) => ({
        id: p.id,
        name: p.name,
        placement: p.placement,
        eliminations: p.eliminations,
        damageDealt: Math.round(p.damageDealt),
      }));

    broadcastRoom(room, {
      type: 'match:ended',
      winnerId: winner?.id ?? null,
      winnerName: winner?.name ?? 'No Survivor',
      placements,
    });
  }
}

function applyDamageToParticipant(
  room: OnlineRoom,
  victim: ServerParticipant,
  attacker: ServerParticipant | null,
  attackerName: string,
  weaponName: string,
  amount: number,
  isHeadshot: boolean,
  bypassShield: boolean
): void {
  if (!victim.alive || room.phase === 'lobby' || room.phase === 'ended') return;

  let remaining = amount;
  let shieldHit = false;
  if (!bypassShield && victim.shield > 0) {
    const absorbed = Math.min(victim.shield, remaining);
    victim.shield -= absorbed;
    remaining -= absorbed;
    shieldHit = absorbed > 0;
  }
  victim.health = Math.max(0, victim.health - remaining);

  if (attacker) {
    attacker.damageDealt += amount;
  }

  broadcastRoom(room, {
    type: 'player:damaged',
    victimId: victim.id,
    attackerId: attacker?.id ?? 'storm',
    attackerName,
    weaponName,
    damage: Math.round(amount),
    isHeadshot,
    isShield: shieldHit,
    health: Math.ceil(victim.health),
    shield: Math.ceil(victim.shield),
  });

  if (victim.health <= 0) {
    victim.alive = false;
    const aliveCount = getAliveCount(room);
    victim.placement = aliveCount + 1;
    if (attacker && attacker.id !== victim.id) {
      attacker.eliminations += 1;
    }
    broadcastRoom(room, {
      type: 'player:eliminated',
      victimId: victim.id,
      victimName: victim.name,
      killerId: attacker?.id ?? 'storm',
      killerName: attackerName,
      weaponName,
      isHeadshot,
      placement: victim.placement,
      aliveCount,
    });
    checkMatchEnd(room);
  }
}

function tickRoomStorm(room: OnlineRoom, dt: number): void {
  const s = room.storm;
  const stage = STORM_STAGES[Math.min(s.stageIndex, STORM_STAGES.length - 1)];
  s.damagePerSec = stage.damagePerSec;
  s.elapsedInState += dt;

  if (!s.shrinking) {
    s.timeRemaining = Math.max(0, stage.waitTime - s.elapsedInState);
    if (s.elapsedInState >= stage.waitTime) {
      s.shrinking = true;
      s.elapsedInState = 0;
      s.startCenterX = s.currentCenterX;
      s.startCenterZ = s.currentCenterZ;
      s.startRadius = s.currentRadius;
    }
  } else {
    const t = Math.min(1, s.elapsedInState / stage.shrinkTime);
    s.timeRemaining = Math.max(0, stage.shrinkTime - s.elapsedInState);
    s.currentCenterX = s.startCenterX + (s.nextCenterX - s.startCenterX) * t;
    s.currentCenterZ = s.startCenterZ + (s.nextCenterZ - s.startCenterZ) * t;
    s.currentRadius = s.startRadius + (s.nextRadius - s.startRadius) * t;

    if (t >= 1) {
      s.shrinking = false;
      s.elapsedInState = 0;
      if (s.stageIndex < STORM_STAGES.length - 1) {
        s.stageIndex++;
        s.phase = s.stageIndex + 1;
        const nextStage = STORM_STAGES[s.stageIndex];
        s.nextRadius = nextStage.targetRadius;
        const maxShift = Math.max(0, s.currentRadius - s.nextRadius) * 0.55;
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.random() * maxShift;
        s.nextCenterX = Math.max(-170, Math.min(170, s.currentCenterX + Math.cos(ang) * dist));
        s.nextCenterZ = Math.max(-170, Math.min(170, s.currentCenterZ + Math.sin(ang) * dist));
        s.timeRemaining = nextStage.waitTime;
      } else {
        s.timeRemaining = 0;
      }
    }
  }

  // Apply authoritative storm damage every 1 second of accumulated time
  for (const p of getAllParticipants(room)) {
    if (!p.alive || p.inBus) continue;
    const dx = p.x - s.currentCenterX;
    const dz = p.z - s.currentCenterZ;
    if (dx * dx + dz * dz > s.currentRadius * s.currentRadius) {
      p.stormDamageAccum += s.damagePerSec * dt;
      if (p.stormDamageAccum >= 1) {
        const dmg = Math.floor(p.stormDamageAccum);
        p.stormDamageAccum -= dmg;
        applyDamageToParticipant(room, p, null, 'The Storm', 'Storm', dmg, false, true);
      }
    }
  }
}

function tickRoomBots(room: OnlineRoom, dt: number): void {
  if (room.bots.size === 0 || room.phase === 'lobby' || room.phase === 'ended') return;
  const all = getAllParticipants(room);
  const inDropGrace = room.phase === 'bus' || room.matchElapsed < 22;
  const totalParticipants = room.players.size + room.bots.size;
  const targetMinAlive = Math.max(
    2,
    Math.round(totalParticipants * Math.pow(Math.max(0, 1 - room.matchElapsed / 660), 0.72))
  );
  let aliveCount = getAliveCount(room);

  for (const bot of room.bots.values()) {
    if (!bot.alive) continue;

    if (bot.role === 'medic') {
      bot.botFireTimer = Math.max(0, bot.botFireTimer - dt);
      if (bot.health < 90 && bot.botFireTimer <= 0) {
        bot.botFireTimer = 2.4;
        bot.health = Math.min(100, bot.health + 15);
      }

      const dxStorm = bot.x - room.storm.currentCenterX;
      const dzStorm = bot.z - room.storm.currentCenterZ;
      const outsideSafe =
        dxStorm * dxStorm + dzStorm * dzStorm > Math.pow(room.storm.currentRadius * 0.82, 2);

      let hurtMate: ServerParticipant | null = null;
      let lowestHp = 100;
      for (const other of all) {
        if (other.id === bot.id || !other.alive || other.inBus || other.teamId !== bot.teamId) continue;
        if (other.health < 100) {
          const effHp = !other.isBot ? other.health - 15 : other.health;
          if (effHp < lowestHp) {
            lowestHp = effHp;
            hurtMate = other;
          }
        }
      }

      bot.botThinkTimer -= dt;
      if (outsideSafe) {
        bot.botTargetX = room.storm.currentCenterX + (Math.random() - 0.5) * 35;
        bot.botTargetZ = room.storm.currentCenterZ + (Math.random() - 0.5) * 35;
      } else if (hurtMate) {
        bot.botTargetX = hurtMate.x;
        bot.botTargetZ = hurtMate.z;
      } else if (bot.botThinkTimer <= 0) {
        bot.botThinkTimer = 1.8 + Math.random() * 2.0;
        const leader =
          all.find(
            (m) => m.id !== bot.id && m.alive && !m.inBus && m.teamId === bot.teamId && !m.isBot
          ) ??
          all.find(
            (m) =>
              m.id !== bot.id &&
              m.alive &&
              !m.inBus &&
              m.teamId === bot.teamId &&
              m.role !== 'medic'
          );
        if (leader) {
          const ang = (bot.id.charCodeAt(bot.id.length - 1) % 6) * 1.05;
          bot.botTargetX = Math.max(-280, Math.min(280, leader.x + Math.cos(ang) * 5));
          bot.botTargetZ = Math.max(-280, Math.min(280, leader.z + Math.sin(ang) * 5));
        } else {
          const poi = POI_CENTERS[Math.floor(Math.random() * POI_CENTERS.length)];
          const ang = Math.random() * Math.PI * 2;
          const r = 18 + Math.random() * 55;
          bot.botTargetX = Math.max(-265, Math.min(265, poi.x + Math.cos(ang) * r));
          bot.botTargetZ = Math.max(-265, Math.min(265, poi.z + Math.sin(ang) * r));
        }
      }

      const tx = bot.botTargetX - bot.x;
      const tz = bot.botTargetZ - bot.z;
      const distToTarget = Math.hypot(tx, tz);
      if (distToTarget > 2.2) {
        const speed = outsideSafe ? 8.2 : hurtMate ? 7.2 : 5.8;
        bot.x += (tx / distToTarget) * speed * dt;
        bot.z += (tz / distToTarget) * speed * dt;
        bot.characterYaw = Math.atan2(tx, tz);
        bot.yaw = bot.characterYaw;
        bot.animState = outsideSafe ? 'sprint' : 'run';
      } else {
        bot.animState = 'idle';
      }
      bot.aiming = false;

      if (!outsideSafe && hurtMate && bot.botFireTimer <= 0) {
        const dHurt = Math.hypot(hurtMate.x - bot.x, hurtMate.z - bot.z);
        if (dHurt <= 11.5) {
          bot.botFireTimer = 2.4;
          bot.characterYaw = Math.atan2(hurtMate.x - bot.x, hurtMate.z - bot.z);
          bot.yaw = bot.characterYaw;
          hurtMate.health = Math.min(100, hurtMate.health + 15);

          broadcastRoom(room, {
            type: 'world:shot',
            shooterId: bot.id,
            muzzlePos: [bot.x, bot.y + 1.35, bot.z],
            endPoint: [hurtMate.x, hurtMate.y + 1.2, hurtMate.z],
            weaponCategory: 'bandage',
            weaponRarity: 'uncommon',
          });

          if (!hurtMate.isBot) {
            broadcastRoom(room, {
              type: 'player:damaged',
              victimId: hurtMate.id,
              attackerId: 'medic',
              attackerName: bot.name,
              weaponName: 'Bandage',
              damage: -15,
              isHeadshot: false,
              isShield: false,
              health: Math.ceil(hurtMate.health),
              shield: Math.ceil(hurtMate.shield),
            });
          }
        }
      }
      continue;
    }

    // Self-heal in cover if low HP
    if (bot.health < 50 && bot.botThinkTimer <= 0 && Math.random() < 0.08) {
      bot.health = Math.min(100, bot.health + 30);
    }

    // Find nearest alive enemy target (skip during sky-drop grace period)
    let nearest: ServerParticipant | null = null;
    let nearestDist = 42;
    if (!inDropGrace) {
      for (const other of all) {
        if (other.id === bot.id || !other.alive || other.inBus || other.teamId === bot.teamId) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = other;
        }
      }
    }

    const dxStorm = bot.x - room.storm.currentCenterX;
    const dzStorm = bot.z - room.storm.currentCenterZ;
    const outsideSafe =
      dxStorm * dxStorm + dzStorm * dzStorm > Math.pow(room.storm.currentRadius * 0.82, 2);

    bot.botThinkTimer -= dt;
    if (outsideSafe) {
      bot.botTargetX = room.storm.currentCenterX + (Math.random() - 0.5) * 40;
      bot.botTargetZ = room.storm.currentCenterZ + (Math.random() - 0.5) * 40;
    } else if (nearest) {
      bot.botTargetX = nearest.x;
      bot.botTargetZ = nearest.z;
    } else if (bot.botThinkTimer <= 0) {
      bot.botThinkTimer = 3.0 + Math.random() * 3.0;
      const poi = POI_CENTERS[Math.floor(Math.random() * POI_CENTERS.length)];
      const ang = Math.random() * Math.PI * 2;
      const r = 18 + Math.random() * 55;
      bot.botTargetX = Math.max(-265, Math.min(265, poi.x + Math.cos(ang) * r));
      bot.botTargetZ = Math.max(-265, Math.min(265, poi.z + Math.sin(ang) * r));
    }

    const tx = bot.botTargetX - bot.x;
    const tz = bot.botTargetZ - bot.z;
    const distToTarget = Math.hypot(tx, tz);
    if (distToTarget > 1.5 && (!nearest || nearestDist > 16 || outsideSafe)) {
      const speed = outsideSafe ? 8.2 : 5.4;
      bot.x += (tx / distToTarget) * speed * dt;
      bot.z += (tz / distToTarget) * speed * dt;
      bot.characterYaw = Math.atan2(tx, tz);
      bot.yaw = bot.characterYaw;
      bot.animState = outsideSafe ? 'sprint' : 'run';
    } else {
      bot.animState = 'idle';
    }

    if (nearest && nearestDist <= 40 && !outsideSafe) {
      bot.characterYaw = Math.atan2(nearest.x - bot.x, nearest.z - bot.z);
      bot.yaw = bot.characterYaw;
      bot.aiming = true;
      bot.botFireTimer -= dt;
      if (bot.botFireTimer <= 0) {
        const targetingHuman = !nearest.isBot;
        bot.botFireTimer = targetingHuman ? 1.1 + Math.random() * 0.9 : 2.1 + Math.random() * 1.6;
        broadcastRoom(room, {
          type: 'world:shot',
          shooterId: bot.id,
          muzzlePos: [bot.x, bot.y + 1.4, bot.z],
          endPoint: [nearest.x, nearest.y + 1.1, nearest.z],
          weaponCategory:
            bot.heldCategory === 'none' || bot.heldCategory === 'pickaxe'
              ? 'assault_rifle'
              : bot.heldCategory,
          weaponRarity: bot.heldRarity,
        });

        const hitProb = targetingHuman ? 0.3 : 0.22;
        if (Math.random() < hitProb) {
          const dmg = targetingHuman ? (bot.heldCategory === 'shotgun' ? 14 : 10) : 7;
          // Check distance from target to nearest alive human so off-screen bot duels follow the 10+ min pacing curve
          let nearHuman = false;
          for (const hp of room.players.values()) {
            if (hp.alive && Math.hypot(hp.x - nearest.x, hp.z - nearest.z) < 85) {
              nearHuman = true;
              break;
            }
          }
          if (
            nearest.isBot &&
            !nearHuman &&
            aliveCount <= targetMinAlive &&
            nearest.shield <= 0 &&
            nearest.health - dmg <= 0
          ) {
            nearest.health = 25;
          } else {
            const wasAlive = nearest.alive;
            applyDamageToParticipant(
              room,
              nearest,
              bot,
              bot.name,
              WEAPON_STATS[
                bot.heldCategory === 'none' || bot.heldCategory === 'bandage'
                  ? 'assault_rifle'
                  : bot.heldCategory
              ].name,
              dmg,
              false,
              false
            );
            if (wasAlive && !nearest.alive) {
              aliveCount = Math.max(0, aliveCount - 1);
            }
          }
        }
      }
    } else {
      bot.aiming = false;
    }
  }
}

setInterval(() => {
  const dt = 0.05;
  for (const room of rooms.values()) {
    if (room.phase !== 'bus' && room.phase !== 'playing') continue;
    room.matchElapsed += dt;

    if (room.phase === 'bus') {
      room.busProgress += dt * 0.038;
      if (room.busProgress >= 1) {
        room.busProgress = 1;
        room.phase = 'playing';
        for (const p of room.players.values()) {
          p.inBus = false;
        }
      } else if (room.matchElapsed > 7) {
        // Begin storm timer once players are dropping
        tickRoomStorm(room, dt);
      }
    } else {
      tickRoomStorm(room, dt);
    }

    // Periodic supply drops
    room.supplyDropTimer -= dt;
    if (room.supplyDropTimer <= 0) {
      room.supplyDropTimer = 45;
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * Math.max(15, room.storm.currentRadius * 0.55);
      const drop: OnlineSupplyDropState = {
        id: room.nextDropId++,
        x: room.storm.currentCenterX + Math.cos(ang) * r,
        z: room.storm.currentCenterZ + Math.sin(ang) * r,
        opened: false,
      };
      room.supplyDrops.set(drop.id, drop);
      broadcastRoom(room, { type: 'world:supply_drop_spawned', drop });
    }

    tickRoomBots(room, dt);

    room.snapshotAccum += dt;
    if (room.snapshotAccum >= 0.1) {
      room.snapshotAccum = 0;
      broadcastRoom(room, {
        type: 'world:snapshot',
        phase: room.phase,
        busProgress: room.busProgress,
        storm: toPublicStorm(room.storm),
        players: getAllParticipants(room).map(toRemoteState),
        aliveCount: getAliveCount(room),
        totalPlayers: room.players.size + room.bots.size,
      });
    }
  }
}, 50);

async function bootstrap(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '32kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: rooms.size,
      onlinePlayers: sessions.size,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list: RoomSummary[] = [];
    for (const room of rooms.values()) {
      if (room.isPublic && room.phase === 'lobby') {
        list.push(toRoomSummary(room));
      }
    }
    res.json({ rooms: list });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 64 * 1024,
  });

  wss.on('connection', (ws) => {
    const id = crypto.randomUUID();
    const session: ClientSession = {
      id,
      ws,
      roomId: null,
      msgWindowStart: Date.now(),
      msgCount: 0,
    };
    sessions.set(id, session);
    sendMsg(ws, { type: 'welcome', playerId: id });

    ws.on('message', (raw) => {
      const now = Date.now();
      if (now - session.msgWindowStart > 1000) {
        session.msgWindowStart = now;
        session.msgCount = 0;
      }
      session.msgCount++;
      if (session.msgCount > 140) return;

      let msg: ClientNetMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientNetMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

      if (msg.type === 'ping') {
        sendMsg(ws, { type: 'pong', ts: Number(msg.ts) || now });
        return;
      }

      if (msg.type === 'lobby:create') {
        createRoomForSession(
          session,
          msg.name,
          msg.skinId,
          msg.gliderId,
          Boolean(msg.isPublic),
          msg.fillBots !== false,
          sanitizeSubMode(msg.subMode)
        );
        return;
      }

      if (msg.type === 'lobby:join') {
        joinRoomByCode(session, msg.code, msg.name, msg.skinId, msg.gliderId);
        return;
      }

      if (msg.type === 'lobby:quick_match') {
        const wantedMode = sanitizeSubMode(msg.subMode);
        let openRoom: OnlineRoom | null = null;
        for (const r of rooms.values()) {
          if (
            r.isPublic &&
            r.phase === 'lobby' &&
            r.subMode === wantedMode &&
            r.players.size < MAX_PLAYERS_PER_ROOM
          ) {
            openRoom = r;
            break;
          }
        }
        if (openRoom) {
          joinRoomByCode(session, openRoom.code, msg.name, msg.skinId, msg.gliderId);
        } else {
          createRoomForSession(session, msg.name, msg.skinId, msg.gliderId, true, true, wantedMode);
        }
        return;
      }

      if (msg.type === 'lobby:leave') {
        leaveCurrentRoom(session, true);
        return;
      }

      if (!session.roomId) return;
      const room = rooms.get(session.roomId);
      if (!room) return;
      const player = room.players.get(session.id);
      if (!player) return;

      if (msg.type === 'lobby:ready') {
        if (room.phase !== 'lobby') return;
        player.ready = Boolean(msg.ready);
        emitLobbyState(room);
        return;
      }

      if (msg.type === 'lobby:set_fill_bots') {
        if (room.phase !== 'lobby' || room.hostId !== session.id) return;
        room.fillBots = Boolean(msg.fillBots);
        emitLobbyState(room);
        return;
      }

      if (msg.type === 'lobby:set_submode') {
        if (room.phase !== 'lobby' || room.hostId !== session.id) return;
        room.subMode = sanitizeSubMode(msg.subMode);
        assignLobbyTeams(room);
        emitLobbyState(room);
        return;
      }

      if (msg.type === 'lobby:update_profile') {
        player.name = sanitizeName(msg.name, session.id);
        player.skinId = sanitizeSkin(msg.skinId);
        player.gliderId = sanitizeGlider(msg.gliderId);
        if (room.phase === 'lobby') emitLobbyState(room);
        return;
      }

      if (msg.type === 'lobby:start') {
        if (room.hostId === session.id && room.phase === 'lobby') {
          startOnlineMatch(room);
        }
        return;
      }

      if (room.phase !== 'bus' && room.phase !== 'playing') return;

      if (msg.type === 'player:state') {
        if (!player.alive) return;
        player.x = clampFinite(msg.x, -350, 350, player.x);
        player.y = clampFinite(msg.y, -10, 260, player.y);
        player.z = clampFinite(msg.z, -350, 350, player.z);
        player.yaw = clampFinite(msg.yaw, -100, 100, player.yaw);
        player.characterYaw = clampFinite(msg.characterYaw, -100, 100, player.characterYaw);
        player.aiming = Boolean(msg.aiming);
        player.inBus = Boolean(msg.inBus);
        if (!player.inBus && room.phase === 'bus') {
          // Transition match storm readiness once players start jumping
          room.phase = 'playing';
        }
        const allowedAnims = new Set<AnimState>([
          'idle',
          'walk',
          'run',
          'sprint',
          'jump',
          'fall',
          'land',
          'crouch',
          'shoot',
          'reload',
          'build',
          'glide',
          'drive',
          'victory',
          'elimination',
        ]);
        if (allowedAnims.has(msg.animState)) {
          player.animState = msg.animState;
        }
        if (
          msg.heldCategory === 'pickaxe' ||
          msg.heldCategory === 'bandage' ||
          msg.heldCategory === 'none' ||
          msg.heldCategory in WEAPON_STATS
        ) {
          player.heldCategory = msg.heldCategory;
        }
        if (msg.heldRarity in RARITY_MULT) {
          player.heldRarity = msg.heldRarity;
        }
        return;
      }

      if (msg.type === 'player:heal') {
        if (!player.alive) return;
        if (now - player.lastHealMs < 900) return;
        player.lastHealMs = now;
        player.health = Math.max(player.health, clampFinite(msg.health, 0, 100, player.health));
        player.shield = Math.max(player.shield, clampFinite(msg.shield, 0, 100, player.shield));
        return;
      }

      if (msg.type === 'player:fire') {
        if (!player.alive || player.inBus) return;
        const wCat: WeaponCategory | 'pickaxe' =
          msg.weaponCategory !== 'bandage' && msg.weaponCategory in WEAPON_STATS
            ? msg.weaponCategory
            : 'assault_rifle';
        const wRarity: Rarity = msg.weaponRarity in RARITY_MULT ? msg.weaponRarity : 'common';
        const wStats = WEAPON_STATS[wCat];
        const minIntervalMs = Math.max(60, Math.floor((1000 / wStats.fireRate) * 0.72));
        if (msg.hitTargetId) {
          if (now - player.lastFireMs < minIntervalMs) return;
          player.lastFireMs = now;
        }

        const muzzlePos: [number, number, number] = Array.isArray(msg.muzzlePos)
          ? [
              clampFinite(msg.muzzlePos[0], -350, 350, player.x),
              clampFinite(msg.muzzlePos[1], -10, 260, player.y + 1.4),
              clampFinite(msg.muzzlePos[2], -350, 350, player.z),
            ]
          : [player.x, player.y + 1.4, player.z];
        const endPoint: [number, number, number] = Array.isArray(msg.endPoint)
          ? [
              clampFinite(msg.endPoint[0], -450, 450, player.x),
              clampFinite(msg.endPoint[1], -20, 300, player.y + 1.4),
              clampFinite(msg.endPoint[2], -450, 450, player.z),
            ]
          : muzzlePos;

        broadcastRoom(
          room,
          {
            type: 'world:shot',
            shooterId: player.id,
            muzzlePos,
            endPoint,
            weaponCategory: wCat,
            weaponRarity: wRarity,
          },
          player.id
        );

        // Authoritative hit validation (friendly fire disabled)
        if (typeof msg.hitTargetId === 'string' && msg.hitTargetId !== player.id) {
          const victim = room.players.get(msg.hitTargetId) ?? room.bots.get(msg.hitTargetId);
          if (victim && victim.alive && !victim.inBus && victim.teamId !== player.teamId) {
            const dist = Math.hypot(victim.x - player.x, victim.y - player.y, victim.z - player.z);
            if (dist <= wStats.range + 16) {
              const isHeadshot = Boolean(msg.hitIsHeadshot) && wCat !== 'rocket' && wCat !== 'pickaxe';
              const mult = wCat === 'pickaxe' ? 1 : RARITY_MULT[wRarity];
              const dmg = Math.round(wStats.baseDamage * mult * (isHeadshot ? wStats.headshotMult : 1));
              const wLabel = wCat === 'pickaxe' ? wStats.name : `${RARITY_LABEL[wRarity]} ${wStats.name}`;
              applyDamageToParticipant(room, victim, player, player.name, wLabel, dmg, isHeadshot, false);
            }
          }
        }

        if (typeof msg.hitStructureKey === 'string') {
          const st = room.structures.get(msg.hitStructureKey);
          if (st) {
            const dmg = wCat === 'rocket' ? 220 : Math.round(wStats.baseDamage * RARITY_MULT[wRarity]);
            st.hp -= dmg;
            if (st.hp <= 0) {
              room.structures.delete(st.key);
              broadcastRoom(room, { type: 'build:destroyed', key: st.key });
            } else {
              broadcastRoom(room, { type: 'build:damaged', key: st.key, hp: st.hp });
            }
          }
        }
        return;
      }

      if (msg.type === 'world:open_chest') {
        const idx = Math.floor(Number(msg.chestIndex));
        if (!Number.isFinite(idx) || idx < 0 || idx > 500 || room.openedChests.has(idx)) return;
        room.openedChests.add(idx);
        broadcastRoom(room, { type: 'world:chest_opened', chestIndex: idx });
        return;
      }

      if (msg.type === 'world:pickup_loot') {
        const idx = Math.floor(Number(msg.lootIndex));
        if (!Number.isFinite(idx) || idx < 0 || idx > 2000 || room.collectedLoot.has(idx)) return;
        room.collectedLoot.add(idx);
        broadcastRoom(room, { type: 'world:loot_collected', lootIndex: idx });
        return;
      }

      if (msg.type === 'world:open_drop') {
        const drop = room.supplyDrops.get(Number(msg.dropId));
        if (!drop || drop.opened) return;
        drop.opened = true;
        broadcastRoom(room, { type: 'world:supply_drop_opened', dropId: drop.id });
        return;
      }

      if (msg.type === 'build:place') {
        if (!player.alive) return;
        const key = typeof msg.key === 'string' ? msg.key.slice(0, 64) : '';
        if (!key || room.structures.has(key)) return;
        const allowedTypes = new Set<StructureType>(['wall', 'floor', 'ramp', 'roof']);
        const allowedMats = new Set<MaterialType>(['wood', 'stone', 'metal']);
        if (!allowedTypes.has(msg.structureType) || !allowedMats.has(msg.material)) return;
        const maxHp = msg.material === 'wood' ? 150 : msg.material === 'stone' ? 300 : 500;
        const st: OnlineStructureState = {
          key,
          type: msg.structureType,
          material: msg.material,
          x: clampFinite(msg.x, -340, 340, 0),
          y: clampFinite(msg.y, -5, 220, 0),
          z: clampFinite(msg.z, -340, 340, 0),
          yaw: clampFinite(msg.yaw, -10, 10, 0),
          hp: maxHp,
          maxHp,
        };
        room.structures.set(key, st);
        broadcastRoom(room, { type: 'build:placed', structure: st });
        return;
      }

      if (msg.type === 'build:damage') {
        const key = typeof msg.key === 'string' ? msg.key.slice(0, 64) : '';
        const st = room.structures.get(key);
        if (!st) return;
        const dmg = clampFinite(msg.amount, 1, 300, 25);
        st.hp -= dmg;
        if (st.hp <= 0) {
          room.structures.delete(key);
          broadcastRoom(room, { type: 'build:destroyed', key });
        } else {
          broadcastRoom(room, { type: 'build:damaged', key, hp: st.hp });
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(session, false);
      sessions.delete(id);
    });
  });

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Frontier Royale server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Frontier Royale server:', err);
  process.exit(1);
});
