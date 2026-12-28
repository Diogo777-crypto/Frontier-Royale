import * as THREE from 'three';
import type RAPIER_TYPE from '@dimforge/rapier3d-compat';
import { Terrain } from './Terrain';

export const CHRISTMAS_CENTER_X = 0;
export const CHRISTMAS_CENTER_Z = 195;

export interface ChristmasZoneContext {
  root: THREE.Group;
  solidMeshes: THREE.Object3D[];
  staticBoxes: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    minZ: number;
    maxZ: number;
  }[];
  chestPositions: THREE.Vector3[];
  groundLootPositions: THREE.Vector3[];
  world: RAPIER_TYPE.World;
  RAPIER: typeof RAPIER_TYPE;
  terrain: Terrain;
  maxAnisotropy: number;
  addStaticBox: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    material: THREE.Material,
    castShadow?: boolean
  ) => THREE.Mesh;
}

export interface ChristmasZoneHandle {
  update: (dt: number, elapsed: number) => void;
}

function createCandyCaneTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 128, 128);

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 20;
  for (let i = -128; i < 256; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
  }
  // Fine gold pinstripe between red and white
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  for (let i = -128; i < 256; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i + 11, 0);
    ctx.lineTo(i + 139, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSnowflakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 28);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.45, 'rgba(240, 249, 255, 0.8)');
  grad.addColorStop(1, 'rgba(224, 242, 254, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFestiveStarGeometry(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function addGiftBox(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  yaw: number,
  boxColor: number,
  ribbonColor: number
): void {
  const g = new THREE.Group();
  const boxMat = new THREE.MeshStandardMaterial({
    color: boxColor,
    roughness: 0.58,
    metalness: 0.08,
  });
  const lidMat = new THREE.MeshStandardMaterial({
    color: boxColor,
    roughness: 0.45,
    metalness: 0.14,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: ribbonColor,
    roughness: 0.25,
    metalness: 0.65,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
  body.position.y = h / 2;
  body.castShadow = true;
  body.receiveShadow = true;

  const lid = new THREE.Mesh(new THREE.BoxGeometry(w * 1.07, h * 0.24, d * 1.07), lidMat);
  lid.position.y = h * 0.9;
  lid.castShadow = true;

  const ribX = new THREE.Mesh(new THREE.BoxGeometry(w * 1.09, h * 1.04, d * 0.18), ribMat);
  ribX.position.y = h * 0.52;
  const ribZ = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 1.04, d * 1.09), ribMat);
  ribZ.position.y = h * 0.52;

  const bowL = new THREE.Mesh(new THREE.TorusGeometry(w * 0.18, w * 0.045, 6, 12), ribMat);
  bowL.position.set(-w * 0.15, h * 1.08, 0);
  bowL.rotation.set(Math.PI / 2, 0.4, 0.4);
  const bowR = new THREE.Mesh(new THREE.TorusGeometry(w * 0.18, w * 0.045, 6, 12), ribMat);
  bowR.position.set(w * 0.15, h * 1.08, 0);
  bowR.rotation.set(Math.PI / 2, -0.4, -0.4);

  g.add(body, lid, ribX, ribZ, bowL, bowR);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  parent.add(g);
}

function addSnowman(
  ctx: ChristmasZoneContext,
  x: number,
  z: number,
  yaw: number,
  scale = 1.0
): void {
  const y = ctx.terrain.getHeightAt(x, z);
  const g = new THREE.Group();

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.92,
    metalness: 0.02,
  });
  const coalMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.72,
    metalness: 0.15,
  });
  const carrotMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    roughness: 0.65,
    metalness: 0.04,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.85,
    metalness: 0.02,
  });
  const hatMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.25,
  });
  const stickMat = new THREE.MeshStandardMaterial({
    color: 0x5c3a21,
    roughness: 0.94,
  });

  const base = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), snowMat);
  base.position.y = 0.8;
  base.scale.set(1.05, 0.92, 1.05);
  base.castShadow = true;

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.68, 14, 12), snowMat);
  belly.position.y = 1.95;
  belly.castShadow = true;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 12), snowMat);
  head.position.y = 2.82;
  head.castShadow = true;

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.44, 8), carrotMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 2.82, 0.58);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), coalMat);
  eyeL.position.set(-0.15, 2.94, 0.4);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.15;

  const btn1 = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), coalMat);
  btn1.position.set(0, 2.12, 0.65);
  const btn2 = btn1.clone();
  btn2.position.set(0, 1.85, 0.68);
  const btn3 = btn1.clone();
  btn3.position.set(0, 1.58, 0.6);

  const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.09, 8, 16), scarfMat);
  scarfRing.rotation.x = Math.PI / 2;
  scarfRing.position.y = 2.45;
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 0.07), scarfMat);
  scarfTail.position.set(0.28, 2.18, 0.36);
  scarfTail.rotation.z = -0.25;

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.07, 14), hatMat);
  hatBrim.position.y = 3.2;
  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 14), scarfMat);
  hatBand.position.y = 3.29;
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.34, 0.52, 14), hatMat);
  hatTop.position.y = 3.58;
  hatTop.castShadow = true;

  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 1.05, 6), stickMat);
  armL.position.set(-0.92, 2.15, 0);
  armL.rotation.z = 1.05;
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 1.05, 6), stickMat);
  armR.position.set(0.92, 2.15, 0);
  armR.rotation.z = -1.05;

  g.add(
    base,
    belly,
    head,
    nose,
    eyeL,
    eyeR,
    btn1,
    btn2,
    btn3,
    scarfRing,
    scarfTail,
    hatBrim,
    hatBand,
    hatTop,
    armL,
    armR
  );
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  g.scale.setScalar(scale);
  ctx.root.add(g);

  // Physics collider for snowman
  const body = ctx.world.createRigidBody(
    ctx.RAPIER.RigidBodyDesc.fixed().setTranslation(x, y + 1.5 * scale, z)
  );
  ctx.world.createCollider(ctx.RAPIER.ColliderDesc.cylinder(1.5 * scale, 0.85 * scale), body);
}

function addFestiveCabinTrim(
  ctx: ChristmasZoneContext,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  height: number,
  floors: number,
  doorSide: 'north' | 'south' | 'east' | 'west'
): void {
  const baseY = ctx.terrain.getHeightAt(cx, cz);
  const totalH = height * floors;
  const roofTopY = baseY + 0.22 + totalH + 0.45;

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.94,
    metalness: 0.02,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.82,
    metalness: 0.05,
  });
  const wreathMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.84,
  });
  const bowMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.35,
    metalness: 0.2,
  });
  const windowGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.1,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x78350f,
    roughness: 0.72,
  });

  // Pitched A-frame snow-capped roof
  const g = new THREE.Group();
  const pitchAngle = 0.48;
  const slopeLen = Math.hypot(width / 2 + 0.9, 2.5);
  const gableLeft = new THREE.Mesh(
    new THREE.BoxGeometry(slopeLen, 0.38, depth + 1.4),
    snowMat
  );
  gableLeft.position.set(-Math.cos(pitchAngle) * (slopeLen * 0.46), roofTopY + 1.05, 0);
  gableLeft.rotation.z = pitchAngle;
  gableLeft.castShadow = true;
  gableLeft.receiveShadow = true;

  const gableRight = new THREE.Mesh(
    new THREE.BoxGeometry(slopeLen, 0.38, depth + 1.4),
    snowMat
  );
  gableRight.position.set(Math.cos(pitchAngle) * (slopeLen * 0.46), roofTopY + 1.05, 0);
  gableRight.rotation.z = -pitchAngle;
  gableRight.castShadow = true;
  gableRight.receiveShadow = true;

  const ridgeBeam = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.48, depth + 1.6),
    brickMat
  );
  ridgeBeam.position.set(0, roofTopY + 2.38, 0);

  // Brick chimney with snow rim
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.6, 1.4), brickMat);
  chimney.position.set(width * 0.28, roofTopY + 2.5, -depth * 0.22);
  chimney.castShadow = true;
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.28, 1.7), snowMat);
  chimneyCap.position.set(width * 0.28, roofTopY + 3.85, -depth * 0.22);

  // Festive glowing windows around the cabin
  const winPositions: { x: number; z: number; rotY: number }[] = [
    { x: -width * 0.26, z: depth / 2 + 0.25, rotY: 0 },
    { x: width * 0.26, z: depth / 2 + 0.25, rotY: 0 },
    { x: -width * 0.26, z: -depth / 2 - 0.25, rotY: Math.PI },
    { x: width * 0.26, z: -depth / 2 - 0.25, rotY: Math.PI },
  ];
  for (const wp of winPositions) {
    // Skip lower window overlapping north/south doors
    const nearDoor =
      (doorSide === 'south' && wp.z > 0) || (doorSide === 'north' && wp.z < 0);
    if (nearDoor && floors === 1) continue;
    const wy = nearDoor ? baseY + 0.22 + height * 1.45 : baseY + 0.22 + height * 0.55;
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.45, 0.14), frameMat);
    winFrame.position.set(wp.x, wy, wp.z);
    winFrame.rotation.y = wp.rotY;
    const winGlass = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.12, 0.18), windowGlowMat);
    winGlass.position.set(wp.x, wy, wp.z);
    winGlass.rotation.y = wp.rotY;
    g.add(winFrame, winGlass);
  }

  // Evergreen wreath above doorway
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.2, 8, 16), wreathMat);
  const wreathBow = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.22), bowMat);
  const wY = baseY + 0.22 + height - 0.35;
  if (doorSide === 'east') {
    wreath.position.set(width / 2 + 0.32, wY, 0);
    wreath.rotation.y = Math.PI / 2;
    wreathBow.position.set(width / 2 + 0.42, wY - 0.58, 0);
    wreathBow.rotation.y = Math.PI / 2;
  } else if (doorSide === 'west') {
    wreath.position.set(-width / 2 - 0.32, wY, 0);
    wreath.rotation.y = Math.PI / 2;
    wreathBow.position.set(-width / 2 - 0.42, wY - 0.58, 0);
    wreathBow.rotation.y = Math.PI / 2;
  } else if (doorSide === 'north') {
    wreath.position.set(0, wY, -depth / 2 - 0.32);
    wreathBow.position.set(0, wY - 0.58, -depth / 2 - 0.42);
  } else {
    wreath.position.set(0, wY, depth / 2 + 0.32);
    wreathBow.position.set(0, wY - 0.58, depth / 2 + 0.42);
  }

  g.add(gableLeft, gableRight, ridgeBeam, chimney, chimneyCap, wreath, wreathBow);
  g.position.set(cx, 0, cz);
  ctx.root.add(g);

  // Subtle exterior loot spot in front of doorway
  const ox = doorSide === 'east' ? width / 2 + 3.2 : doorSide === 'west' ? -width / 2 - 3.2 : 0;
  const oz = doorSide === 'south' ? depth / 2 + 3.2 : doorSide === 'north' ? -depth / 2 - 3.2 : 0;
  ctx.groundLootPositions.push(new THREE.Vector3(cx + ox, baseY + 0.15, cz + oz));
}

function addCandyCaneLamp(
  ctx: ChristmasZoneContext,
  candyMat: THREE.Material,
  x: number,
  z: number,
  yaw: number
): void {
  const y = ctx.terrain.getHeightAt(x, z);
  const g = new THREE.Group();

  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 3.6, 0),
    new THREE.Vector3(0, 4.75, 0.32),
    new THREE.Vector3(0, 5.05, 0.9),
    new THREE.Vector3(0, 4.55, 1.35),
  ]);
  const poleGeo = new THREE.TubeGeometry(curve, 18, 0.18, 8, false);
  const pole = new THREE.Mesh(poleGeo, candyMat);
  pole.castShadow = true;

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.4,
    metalness: 0.75,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.45, 10), baseMat);
  base.position.y = 0.22;

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.28, 8), baseMat);
  cap.position.set(0, 4.42, 1.35);

  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 1.4,
    roughness: 0.18,
  });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), glowMat);
  globe.position.set(0, 4.18, 1.35);

  g.add(base, pole, cap, globe);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  ctx.root.add(g);
}

function addCandyArchway(
  ctx: ChristmasZoneContext,
  candyMat: THREE.Material,
  x: number,
  z: number
): void {
  const y = ctx.terrain.getHeightAt(x, z);
  const g = new THREE.Group();

  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-5.6, 0, 0),
    new THREE.Vector3(-5.5, 4.5, 0),
    new THREE.Vector3(-3.8, 7.3, 0),
    new THREE.Vector3(0, 8.2, 0),
    new THREE.Vector3(3.8, 7.3, 0),
    new THREE.Vector3(5.5, 4.5, 0),
    new THREE.Vector3(5.6, 0, 0),
  ]);
  const archGeo = new THREE.TubeGeometry(archCurve, 28, 0.42, 10, false);
  const arch = new THREE.Mesh(archGeo, candyMat);
  arch.castShadow = true;

  // Evergreen garland wrapping top of arch
  const garlandMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.85 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.22,
    metalness: 0.85,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.2,
    metalness: 0.72,
  });

  for (let i = -3; i <= 3; i++) {
    const px = i * 1.45;
    const py = 8.15 - Math.abs(i) * 0.22 - i * i * 0.06;
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), garlandMat);
    puff.position.set(px, py, 0.25);
    g.add(puff);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      i % 2 === 0 ? goldMat : redMat
    );
    bulb.position.set(px, py - 0.58, 0.35);
    g.add(bulb);
  }

  // Hanging centerpiece golden bell
  const bellBody = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.65, 0.85, 14), goldMat);
  bellBody.position.set(0, 7.05, 0);
  const bellClapper = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), redMat);
  bellClapper.position.set(0, 6.55, 0);

  // Two stone base plinths
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.88 });
  const plinthL = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.75, 1.35), plinthMat);
  plinthL.position.set(-5.6, 0.35, 0);
  const plinthR = plinthL.clone();
  plinthR.position.x = 5.6;

  g.add(arch, bellBody, bellClapper, plinthL, plinthR);
  g.position.set(x, y, z);
  ctx.root.add(g);

  // Colliders for the two arch pillars so players can walk right under the arch
  for (const sx of [-5.6, 5.6]) {
    const body = ctx.world.createRigidBody(
      ctx.RAPIER.RigidBodyDesc.fixed().setTranslation(x + sx, y + 2.5, z)
    );
    ctx.world.createCollider(ctx.RAPIER.ColliderDesc.cylinder(2.5, 0.65), body);
  }
}

function addSantaSleigh(ctx: ChristmasZoneContext, x: number, z: number, yaw: number): void {
  const y = ctx.terrain.getHeightAt(x, z);
  const g = new THREE.Group();

  const redPaint = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.24,
    metalness: 0.45,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.2,
    metalness: 0.88,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    roughness: 0.85,
  });

  // Main sleigh body
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.32, 4.1), redPaint);
  floor.position.y = 0.92;
  floor.castShadow = true;

  const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.1, 3.8), redPaint);
  sideL.position.set(-1.12, 1.5, -0.1);
  sideL.castShadow = true;
  const sideR = sideL.clone();
  sideR.position.x = 1.12;

  const backRest = new THREE.Mesh(new THREE.BoxGeometry(2.46, 1.65, 0.28), redPaint);
  backRest.position.set(0, 1.82, -1.95);
  backRest.rotation.x = -0.18;
  backRest.castShadow = true;

  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.85, 0.25), redPaint);
  frontLip.position.set(0, 1.38, 1.95);
  frontLip.rotation.x = 0.35;

  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.42, 1.1), seatMat);
  seat.position.set(0, 1.25, -0.3);

  // Curved gold runners
  for (const sx of [-0.95, 0.95]) {
    const runnerCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, 0.14, -2.35),
      new THREE.Vector3(sx, 0.14, 1.6),
      new THREE.Vector3(sx, 0.42, 2.35),
      new THREE.Vector3(sx, 0.95, 2.65),
    ]);
    const runner = new THREE.Mesh(
      new THREE.TubeGeometry(runnerCurve, 16, 0.09, 8, false),
      goldMat
    );
    runner.castShadow = true;
    g.add(runner);

    for (const sz of [-1.25, 1.15]) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.78, 6), goldMat);
      strut.position.set(sx, 0.52, sz);
      g.add(strut);
    }
  }

  g.add(floor, sideL, sideR, backRest, frontLip, seat);
  addGiftBox(g, -0.42, 1.08, -1.2, 0.82, 0.75, 0.75, 0.25, 0x16a34a, 0xfacc15);
  addGiftBox(g, 0.45, 1.08, -1.15, 0.76, 0.62, 0.78, -0.3, 0x0284c7, 0xffffff);
  addGiftBox(g, 0.0, 1.78, -1.18, 0.62, 0.52, 0.62, 0.55, 0x9333ea, 0xfacc15);

  g.position.set(x, y, z);
  g.rotation.y = yaw;
  ctx.root.add(g);

  // Add static box collider for cover
  ctx.staticBoxes.push({
    minX: x - 1.6,
    maxX: x + 1.6,
    minY: y,
    maxY: y + 2.4,
    minZ: z - 2.3,
    maxZ: z + 2.3,
  });
  const body = ctx.world.createRigidBody(
    ctx.RAPIER.RigidBodyDesc.fixed().setTranslation(x, y + 1.1, z)
  );
  ctx.world.createCollider(ctx.RAPIER.ColliderDesc.cuboid(1.4, 1.1, 2.2), body);
}

export function buildChristmasZone(
  ctx: ChristmasZoneContext,
  buildEnterableStructure: (opts: {
    cx: number;
    cz: number;
    width: number;
    depth: number;
    height: number;
    wallColor: number;
    trimColor: number;
    roofColor: number;
    doorSide?: 'north' | 'south' | 'east' | 'west';
    floors?: number;
    addChest?: boolean;
  }) => void
): ChristmasZoneHandle {
  const cx = CHRISTMAS_CENTER_X;
  const cz = CHRISTMAS_CENTER_Z;
  const centerY = ctx.terrain.getHeightAt(cx, cz);

  const candyTex = createCandyCaneTexture(ctx.maxAnisotropy);
  const candyMat = new THREE.MeshStandardMaterial({
    map: candyTex,
    roughness: 0.25,
    metalness: 0.12,
  });

  // 1. Cozy festive cobblestone plaza ring beneath the giant Christmas tree
  const plazaMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.85,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 0.26, 28), plazaMat);
  plaza.position.set(cx, centerY + 0.04, cz);
  plaza.receiveShadow = true;
  ctx.root.add(plaza);

  const redRingMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.55,
    metalness: 0.18,
  });
  const plazaTrim = new THREE.Mesh(new THREE.TorusGeometry(16.1, 0.28, 8, 36), redRingMat);
  plazaTrim.rotation.x = Math.PI / 2;
  plazaTrim.position.set(cx, centerY + 0.18, cz);
  ctx.root.add(plazaTrim);

  // 2. Hero Giant Decorated Christmas Tree in the heart of Vila Natal
  const treeGroup = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.92 });
  const pineMatA = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.84 });
  const pineMatB = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
  const frostMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.92 });
  const goldStarMat = new THREE.MeshStandardMaterial({
    color: 0xfde047,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.2,
    roughness: 0.18,
    metalness: 0.88,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 4.4, 10), trunkMat);
  trunk.position.y = 2.2;
  trunk.castShadow = true;
  treeGroup.add(trunk);

  const tiers = [
    { r: 6.4, h: 6.2, y: 5.5, mat: pineMatA },
    { r: 5.0, h: 5.5, y: 9.2, mat: pineMatB },
    { r: 3.6, h: 4.8, y: 12.6, mat: pineMatA },
    { r: 2.2, h: 4.0, y: 15.6, mat: pineMatB },
  ];

  const ornamentColors = [0xef4444, 0xfacc15, 0x38bdf8, 0xf8fafc, 0xa855f7];
  const ornamentMats = ornamentColors.map(
    (col) =>
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.16,
        metalness: 0.82,
      })
  );
  const fairyGlowMats = [
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    }),
    new THREE.MeshStandardMaterial({
      color: 0xfca5a5,
      emissive: 0xef4444,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    }),
    new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    }),
  ];

  tiers.forEach((tier, tIdx) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 11), tier.mat);
    cone.position.y = tier.y;
    cone.rotation.y = tIdx * 0.35;
    cone.castShadow = true;
    cone.receiveShadow = true;
    treeGroup.add(cone);

    // Subtle snow rim hugging base of each tier
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(tier.r * 0.92, 0.22, 6, 16),
      frostMat
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = tier.y - tier.h * 0.44;
    treeGroup.add(rim);

    // Metallic ornaments & twinkling fairy lights around each tier
    const orbCount = Math.max(6, 14 - tIdx * 2);
    for (let i = 0; i < orbCount; i++) {
      const ang = (i / orbCount) * Math.PI * 2 + tIdx * 0.5;
      const frac = 0.25 + (i % 2) * 0.22;
      const rad = tier.r * (0.5 + frac * 0.48);
      const oy = tier.y - tier.h * (frac - 0.12);
      const isLight = i % 3 === 0;
      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(isLight ? 0.2 : 0.34, 10, 8),
        isLight
          ? fairyGlowMats[(i + tIdx) % fairyGlowMats.length]
          : ornamentMats[(i + tIdx) % ornamentMats.length]
      );
      orb.position.set(Math.cos(ang) * rad, oy, Math.sin(ang) * rad);
      treeGroup.add(orb);
    }
  });

  // Glowing golden topper star (slowly spins in update!)
  const starTopper = new THREE.Mesh(
    createFestiveStarGeometry(1.55, 0.65, 0.35),
    goldStarMat
  );
  starTopper.position.y = 18.6;
  treeGroup.add(starTopper);

  // Wrapped gifts stacked around the base of the tree
  const giftSpecs: [number, number, number, number, number, number, number, number][] = [
    [3.6, 2.2, 1.9, 1.6, 1.9, 0.3, 0xdc2626, 0xfacc15],
    [-3.4, 2.6, 2.1, 1.4, 1.7, -0.4, 0x16a34a, 0xffffff],
    [1.2, 4.1, 1.5, 1.2, 1.5, 0.8, 0x0284c7, 0xfacc15],
    [-2.1, -3.5, 2.0, 1.5, 1.6, 0.5, 0x9333ea, 0xfacc15],
    [3.1, -2.9, 1.6, 1.8, 1.6, -0.25, 0xf59e0b, 0xdc2626],
    [-4.3, -0.6, 1.5, 1.1, 1.8, 1.1, 0xec4899, 0xffffff],
    [4.4, -0.3, 1.4, 1.3, 1.4, 0.15, 0x10b981, 0xfacc15],
    [0.0, -4.1, 2.2, 1.2, 1.5, 0.05, 0xef4444, 0xffffff],
  ];
  for (const [gx, gz, gw, gh, gd, gyaw, gCol, rCol] of giftSpecs) {
    addGiftBox(treeGroup, gx, 0.16, gz, gw, gh, gd, gyaw, gCol, rCol);
  }

  treeGroup.position.set(cx, centerY, cz);
  ctx.root.add(treeGroup);

  // Solid trunk collider so players can fight & take cover around the giant tree
  const treeBody = ctx.world.createRigidBody(
    ctx.RAPIER.RigidBodyDesc.fixed().setTranslation(cx, centerY + 3.0, cz)
  );
  ctx.world.createCollider(ctx.RAPIER.ColliderDesc.cylinder(3.0, 1.5), treeBody);
  ctx.staticBoxes.push({
    minX: cx - 1.5,
    maxX: cx + 1.5,
    minY: centerY,
    maxY: centerY + 6.0,
    minZ: cz - 1.5,
    maxZ: cz + 1.5,
  });

  // High-tier loot chests tucked right next to the gifts under the tree
  ctx.chestPositions.push(new THREE.Vector3(cx + 0, centerY + 0.22, cz + 5.6));
  ctx.chestPositions.push(new THREE.Vector3(cx - 5.2, centerY + 0.22, cz - 2.6));
  ctx.groundLootPositions.push(new THREE.Vector3(cx + 5.4, centerY + 0.22, cz - 1.4));

  // 3. Four Festive Enterable Cabins / Toy Workshops framing the square
  const cabins: {
    cx: number;
    cz: number;
    width: number;
    depth: number;
    height: number;
    floors: number;
    wallColor: number;
    trimColor: number;
    roofColor: number;
    doorSide: 'north' | 'south' | 'east' | 'west';
  }[] = [
    // Toy Workshop (West)
    { cx: -27, cz: 190, width: 12, depth: 11, height: 4.2, floors: 1, wallColor: 0x991b1b, trimColor: 0xfef3c7, roofColor: 0xf8fafc, doorSide: 'east' },
    // Santa's Lodge (East, 2 floors)
    { cx: 27, cz: 190, width: 13, depth: 12, height: 4.4, floors: 2, wallColor: 0x78350f, trimColor: 0x15803d, roofColor: 0xf8fafc, doorSide: 'west' },
    // Cocoa Bakery (South-West)
    { cx: -18, cz: 224, width: 11, depth: 10, height: 4.0, floors: 1, wallColor: 0xfef3c7, trimColor: 0xdc2626, roofColor: 0xf8fafc, doorSide: 'north' },
    // Elf Post Office (South-East)
    { cx: 19, cz: 224, width: 11, depth: 10, height: 4.0, floors: 1, wallColor: 0x166534, trimColor: 0xfacc15, roofColor: 0xf8fafc, doorSide: 'north' },
  ];

  for (const c of cabins) {
    buildEnterableStructure({ ...c, addChest: true });
    addFestiveCabinTrim(ctx, c.cx, c.cz, c.width, c.depth, c.height, c.floors, c.doorSide);
  }

  // 4. Grand Candy-Cane Entrance Archway welcoming players from Solar City
  addCandyArchway(ctx, candyMat, cx, cz - 31);

  // 5. Candy-Cane Street Lamps around the festive plaza
  const lampSpots: [number, number, number][] = [
    [-11, cz - 14, 0.7],
    [11, cz - 14, -0.7],
    [-16, cz + 6, 1.8],
    [16, cz + 6, -1.8],
    [-11, cz + 17, 2.5],
    [11, cz + 17, -2.5],
  ];
  for (const [lx, lz, lyaw] of lampSpots) {
    addCandyCaneLamp(ctx, candyMat, lx, lz, lyaw);
  }

  // 6. Cheerful Snowmen & Santa's Sleigh
  addSnowman(ctx, -10.5, cz - 24, 0.65, 1.05);
  addSnowman(ctx, 10.5, cz - 24, -0.65, 0.95);
  addSnowman(ctx, -14, cz + 14, 2.1, 1.15);
  addSantaSleigh(ctx, 12.5, cz + 10.5, -0.55);

  // 7. Gentle Animated Local Snowfall Particles above Vila Natal
  const flakeCount = 260;
  const flakePositions = new Float32Array(flakeCount * 3);
  const flakeSpeeds = new Float32Array(flakeCount);
  const flakeDrifts = new Float32Array(flakeCount);
  for (let i = 0; i < flakeCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 58;
    flakePositions[i * 3] = cx + Math.cos(a) * r;
    flakePositions[i * 3 + 1] = centerY + Math.random() * 28;
    flakePositions[i * 3 + 2] = cz + Math.sin(a) * r;
    flakeSpeeds[i] = 1.6 + Math.random() * 1.8;
    flakeDrifts[i] = Math.random() * Math.PI * 2;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(flakePositions, 3));
  const snowPointMat = new THREE.PointsMaterial({
    size: 0.65,
    map: createSnowflakeTexture(),
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    color: 0xffffff,
  });
  const snowPoints = new THREE.Points(snowGeo, snowPointMat);
  snowPoints.frustumCulled = false;
  ctx.root.add(snowPoints);

  return {
    update(dt: number, elapsed: number) {
      // Gently spin the golden tree topper star
      starTopper.rotation.y = elapsed * 0.9;

      // Soft twinkling glow pulse on fairy lights
      const glowA = 1.15 + Math.sin(elapsed * 2.8) * 0.45;
      const glowB = 1.15 + Math.sin(elapsed * 2.8 + 2.1) * 0.45;
      const glowC = 1.15 + Math.sin(elapsed * 2.8 + 4.2) * 0.45;
      fairyGlowMats[0].emissiveIntensity = glowA;
      fairyGlowMats[1].emissiveIntensity = glowB;
      fairyGlowMats[2].emissiveIntensity = glowC;

      // Gentle falling snow above Vila Natal
      const posAttr = snowGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < flakeCount; i++) {
        const idx = i * 3;
        arr[idx + 1] -= flakeSpeeds[i] * dt;
        arr[idx] += Math.sin(elapsed * 0.9 + flakeDrifts[i]) * 0.45 * dt;
        if (arr[idx + 1] < centerY - 0.5) {
          arr[idx + 1] = centerY + 28;
        }
      }
      posAttr.needsUpdate = true;
    },
  };
}
