import * as THREE from 'three';
import { CharacterModel } from '../player/CharacterModel';
import { GLIDERS_CATALOG, SKINS_CATALOG } from '../systems/SaveManager';
import { RemotePlayerState } from './protocol';

interface RemoteActor {
  id: string;
  numericId: number;
  state: RemotePlayerState;
  model: CharacterModel;
  hitBoxMesh: THREE.Mesh;
  nameSprite: THREE.Sprite;
  targetPos: THREE.Vector3;
  targetYaw: number;
  lastHeldKey: string;
  isAlly: boolean;
}

export class RemotePlayerManager {
  public actors = new Map<string, RemoteActor>();
  public hitMeshes: THREE.Mesh[] = [];
  public localTeamId = -1;

  private root = new THREE.Group();
  private hitGeo = new THREE.BoxGeometry(0.95, 1.85, 0.95);
  private hitMat = new THREE.MeshBasicMaterial({ visible: false });
  private nextNumericId = 1;

  constructor(scene: THREE.Scene) {
    this.hitGeo.translate(0, 0.925, 0);
    scene.add(this.root);
  }

  public clear(): void {
    for (const actor of this.actors.values()) {
      this.root.remove(actor.model.root);
      (actor.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
      (actor.nameSprite.material as THREE.SpriteMaterial).dispose();
    }
    this.actors.clear();
    this.hitMeshes = [];
    this.localTeamId = -1;
  }

  private createNameSprite(
    name: string,
    isBot: boolean,
    isAlly: boolean,
    isMedic = false
  ): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle =
        isAlly && isMedic
          ? 'rgba(6, 95, 70, 0.92)'
          : isAlly
          ? 'rgba(2, 132, 199, 0.9)'
          : isBot
          ? 'rgba(15, 23, 42, 0.72)'
          : 'rgba(153, 27, 27, 0.82)';
      ctx.fillRect(16, 12, 224, 40);
      ctx.strokeStyle =
        isAlly && isMedic
          ? '#34d399'
          : isAlly
          ? '#38bdf8'
          : isBot
          ? 'rgba(255,255,255,0.2)'
          : '#f87171';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 12, 224, 40);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 22px Chakra Petch, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name.slice(0, 16), 128, 32);
    }
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.35, 0);
    sprite.scale.set(2.1, 0.52, 1);
    return sprite;
  }

  public syncSnapshot(states: RemotePlayerState[], localPlayerId: string | null): void {
    const localState = states.find((st) => st.id === localPlayerId);
    if (localState) {
      this.localTeamId = localState.teamId;
    }

    const activeIds = new Set<string>();

    for (const s of states) {
      if (s.id === localPlayerId) continue;
      activeIds.add(s.id);
      const isAlly = this.localTeamId >= 0 && s.teamId === this.localTeamId;

      let actor = this.actors.get(s.id);
      const isMedic = s.role === 'medic';
      if (!actor) {
        const baseSkin = SKINS_CATALOG.find((sk) => sk.id === s.skinId) || SKINS_CATALOG[0];
        const skin = isMedic
          ? {
              ...baseSkin,
              primaryColor: isAlly ? '#f8fafc' : '#e2e8f0',
              secondaryColor: isAlly ? '#1e293b' : '#475569',
              accentColor: '#10b981',
              visorColor: isAlly ? '#34d399' : '#fbbf24',
            }
          : baseSkin;
        const glider = GLIDERS_CATALOG.find((g) => g.id === s.gliderId) || GLIDERS_CATALOG[0];
        const model = new CharacterModel(skin, glider.color);
        model.root.position.set(s.x, s.y, s.z);

        const hitBoxMesh = new THREE.Mesh(this.hitGeo, this.hitMat);
        hitBoxMesh.userData.remotePlayerId = s.id;
        model.root.add(hitBoxMesh);

        const nameSprite = this.createNameSprite(s.name, s.isBot, isAlly, isMedic);
        model.root.add(nameSprite);

        this.root.add(model.root);

        actor = {
          id: s.id,
          numericId: this.nextNumericId++,
          state: s,
          model,
          hitBoxMesh,
          nameSprite,
          targetPos: new THREE.Vector3(s.x, s.y, s.z),
          targetYaw: s.characterYaw,
          lastHeldKey: '',
          isAlly,
        };
        this.actors.set(s.id, actor);
      } else if (actor.isAlly !== isAlly) {
        actor.isAlly = isAlly;
        actor.model.root.remove(actor.nameSprite);
        (actor.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
        (actor.nameSprite.material as THREE.SpriteMaterial).dispose();
        actor.nameSprite = this.createNameSprite(s.name, s.isBot, isAlly, isMedic);
        actor.model.root.add(actor.nameSprite);
      }

      actor.state = s;
      actor.targetPos.set(s.x, s.y, s.z);
      actor.targetYaw = s.characterYaw;

      const heldKey = `${s.heldCategory}_${s.heldRarity}`;
      if (heldKey !== actor.lastHeldKey) {
        actor.lastHeldKey = heldKey;
        actor.model.setHeldItem(s.heldCategory, s.heldRarity);
      }
    }

    for (const [id, actor] of this.actors.entries()) {
      if (!activeIds.has(id)) {
        this.root.remove(actor.model.root);
        (actor.nameSprite.material as THREE.SpriteMaterial).map?.dispose();
        (actor.nameSprite.material as THREE.SpriteMaterial).dispose();
        this.actors.delete(id);
      }
    }
    this.rebuildHitMeshes();
  }

  private rebuildHitMeshes(): void {
    const list: THREE.Mesh[] = [];
    for (const actor of this.actors.values()) {
      if (actor.state.alive && !actor.state.inBus && !actor.isAlly) {
        list.push(actor.hitBoxMesh);
      }
    }
    this.hitMeshes = list;
  }

  public getTeammates(): {
    id: number;
    name: string;
    x: number;
    z: number;
    health: number;
    alive: boolean;
    role?: 'fighter' | 'medic';
  }[] {
    const list: {
      id: number;
      name: string;
      x: number;
      z: number;
      health: number;
      alive: boolean;
      role?: 'fighter' | 'medic';
    }[] = [];
    for (const actor of this.actors.values()) {
      if (!actor.isAlly) continue;
      list.push({
        id: actor.numericId,
        name: actor.state.name,
        x: actor.state.x,
        z: actor.state.z,
        health: Math.ceil(actor.state.health),
        alive: actor.state.alive,
        role: actor.state.role,
      });
    }
    return list;
  }

  public triggerShotAnim(playerId: string): void {
    const actor = this.actors.get(playerId);
    if (actor) {
      actor.model.triggerShoot();
    }
  }

  public triggerHealAnim(playerId: string): void {
    const actor = this.actors.get(playerId);
    if (actor) {
      actor.model.triggerBuild();
    }
  }

  public update(dt: number, playerPos?: THREE.Vector3): void {
    const k = 1 - Math.exp(-14 * dt);
    for (const actor of this.actors.values()) {
      const visible = !actor.state.inBus;
      actor.model.root.visible = visible;
      actor.nameSprite.visible = actor.state.alive && !actor.state.inBus;
      if (!visible) continue;

      actor.model.root.position.lerp(actor.targetPos, k);
      let diff = actor.targetYaw - actor.model.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      actor.model.root.rotation.y += diff * k;

      const dist = playerPos ? actor.model.root.position.distanceTo(playerPos) : 0;
      if (!playerPos || dist < 145) {
        const anim = actor.state.alive ? actor.state.animState : 'elimination';
        actor.model.updateAnimation(dt, anim, actor.state.aiming);
      }
    }
  }
}
