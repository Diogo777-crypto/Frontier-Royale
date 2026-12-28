import * as THREE from 'three';
import { PoiLocation } from '../types';
import { createNoiseDetailTexture } from '../core/SceneManager';

export const ISLAND_RADIUS = 320;
export const TERRAIN_SIZE = 740;
export const TERRAIN_SEGMENTS = 148;

export const POIS: PoiLocation[] = [
  {
    id: 'solar_city',
    name: 'SOLAR CITY',
    x: 0,
    z: 45,
    radius: 62,
    biome: 'urban',
    color: '#f59e0b',
  },
  {
    id: 'misty_forest',
    name: 'MISTY FOREST',
    x: -145,
    z: -15,
    radius: 68,
    biome: 'forest',
    color: '#22c55e',
  },
  {
    id: 'ironworks',
    name: 'IRONWORKS',
    x: 150,
    z: 15,
    radius: 58,
    biome: 'industrial',
    color: '#64748b',
  },
  {
    id: 'frost_ridge',
    name: 'FROST RIDGE',
    x: -25,
    z: -180,
    radius: 72,
    biome: 'snow',
    color: '#38bdf8',
  },
  {
    id: 'crystal_bay',
    name: 'CRYSTAL BAY',
    x: -145,
    z: 155,
    radius: 60,
    biome: 'coast',
    color: '#06b6d4',
  },
  {
    id: 'skylab',
    name: 'SKYLAB',
    x: 135,
    z: -145,
    radius: 56,
    biome: 'futuristic',
    color: '#a855f7',
  },
  {
    id: 'old_town',
    name: 'OLD TOWN',
    x: 115,
    z: 150,
    radius: 55,
    biome: 'village',
    color: '#ea580c',
  },
  {
    id: 'santa_village',
    name: 'VILA NATAL',
    x: 0,
    z: 195,
    radius: 58,
    biome: 'christmas',
    color: '#ef4444',
  },
];

// Deterministic value noise
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    val += amp * (smoothNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.05;
    amp *= 0.48;
  }
  return val;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export class Terrain {
  public mesh: THREE.Mesh;
  public geometry: THREE.PlaneGeometry;
  public heights: Float32Array;

  constructor(maxAnisotropy = 4) {
    this.geometry = new THREE.PlaneGeometry(
      TERRAIN_SIZE,
      TERRAIN_SIZE,
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS
    );
    this.geometry.rotateX(-Math.PI / 2);

    const pos = this.geometry.attributes.position;
    const count = pos.count;
    this.heights = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = Terrain.computeHeightAt(x, z);
      pos.setY(i, y);
      this.heights[i] = y;

      Terrain.computeVertexColor(x, z, y, col);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.geometry.computeVertexNormals();

    const detailMap = createNoiseDetailTexture(256, 22);
    detailMap.repeat.set(42, 42);
    detailMap.anisotropy = maxAnisotropy;

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      bumpMap: detailMap,
      bumpScale: 0.25,
    });

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
  }

  public static computeHeightAt(x: number, z: number): number {
    const dist = Math.hypot(x, z);
    // Island mask: flat plateau inland, sloping to beach and ocean floor
    const islandMask = 1 - smoothstep(ISLAND_RADIUS - 75, ISLAND_RADIUS + 20, dist);
    if (islandMask <= 0.001) {
      return -5.5;
    }

    let h = 3.2 + fbm(x * 0.006, z * 0.006) * 9.5 + fbm(x * 0.022, z * 0.022) * 1.8;

    // Frost Ridge snowy mountains in the north (z < -105)
    const frostDist = Math.hypot(x + 25, z + 185);
    const frostMount = Math.max(0, 1 - frostDist / 115);
    h += frostMount * frostMount * 28.0;

    // Frozen lake basin in Frost Ridge
    const lakeDist = Math.hypot(x + 60, z + 150);
    if (lakeDist < 34) {
      const lakeBlend = 1 - smoothstep(18, 34, lakeDist);
      h = THREE.MathUtils.lerp(h, 4.5, lakeBlend);
    }

    // Winding river cutting from Frost Ridge down toward Crystal Bay
    const riverCenterX = -48 + Math.sin(z * 0.022) * 28 - (z > 0 ? z * 0.38 : 0);
    const distToRiver = Math.abs(x - riverCenterX);
    if (z > -135 && z < 230 && distToRiver < 16) {
      const rBlend = 1 - smoothstep(6, 16, distToRiver);
      h = THREE.MathUtils.lerp(h, -1.35, rBlend * 0.92);
    }

    // Flatten plateaus around major POIs so buildings & streets sit cleanly
    const flattenPoi = (px: number, pz: number, r: number, targetY: number) => {
      const d = Math.hypot(x - px, z - pz);
      if (d < r + 22) {
        const w = 1 - smoothstep(r - 12, r + 22, d);
        h = THREE.MathUtils.lerp(h, targetY, w);
      }
    };

    flattenPoi(0, 45, 58, 4.5);       // Solar City
    flattenPoi(150, 15, 54, 4.0);     // Ironworks
    flattenPoi(135, -145, 50, 13.5);  // SkyLab high tech mesa
    flattenPoi(115, 150, 50, 4.8);    // Old Town
    flattenPoi(-145, 155, 42, 1.8);   // Crystal Bay beach
    flattenPoi(0, 195, 54, 4.8);      // Vila Natal Christmas village

    // Crystal Bay small offshore island
    const smallIsleDist = Math.hypot(x + 225, z - 225);
    if (smallIsleDist < 42) {
      const sMask = 1 - smoothstep(18, 42, smallIsleDist);
      return -5.5 + sMask * 8.2;
    }

    return -5.5 + (h + 5.5) * islandMask;
  }

  public static computeVertexColor(x: number, z: number, y: number, out: THREE.Color): void {
    // Underwater / sandy shore
    if (y < 1.35) {
      out.set('#e7cf9b');
      return;
    }

    // Frost Ridge snow
    const frostDist = Math.hypot(x + 25, z + 185);
    if (frostDist < 105 || y > 18.5) {
      const snowBlend = smoothstep(12, 20, y) * 0.8 + (frostDist < 85 ? 0.5 : 0);
      if (snowBlend > 0.45) {
        out.set('#e2e8f0');
        return;
      }
    }

    // SkyLab tech plateau
    if (Math.hypot(x - 135, z + 145) < 52) {
      out.set('#475569');
      return;
    }

    // Solar City urban plaza
    if (Math.hypot(x, z - 45) < 54) {
      out.set('#64748b');
      return;
    }

    // Ironworks industrial yard
    if (Math.hypot(x - 150, z - 15) < 50) {
      out.set('#57534e');
      return;
    }

    // Misty Forest deep emerald grass
    if (Math.hypot(x + 145, z + 15) < 82) {
      out.set('#2d6a4f');
      return;
    }

    // Old Town warm meadow
    if (Math.hypot(x - 115, z - 150) < 54) {
      out.set('#78716c');
      return;
    }

    // Vila Natal festive snowy wonderland
    const xmasDist = Math.hypot(x, z - 195);
    if (xmasDist < 68) {
      const snowBlend = 1 - smoothstep(46, 68, xmasDist);
      const n = smoothNoise(x * 0.06, z * 0.06);
      const baseSnow = new THREE.Color('#f1f5f9').lerp(new THREE.Color('#dbeafe'), n * 0.35);
      const grass = new THREE.Color('#4d9e45');
      out.copy(grass).lerp(baseSnow, snowBlend);
      return;
    }

    // Default lush Frontier grass with gentle slope shading
    const n = smoothNoise(x * 0.04, z * 0.04);
    out.set('#4d9e45').lerp(new THREE.Color('#65a30d'), n * 0.45);
  }

  public getHeightAt(x: number, z: number): number {
    return Terrain.computeHeightAt(x, z);
  }

  public getNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.6;
    const hL = this.getHeightAt(x - eps, z);
    const hR = this.getHeightAt(x + eps, z);
    const hD = this.getHeightAt(x, z - eps);
    const hU = this.getHeightAt(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  public getPoiAt(x: number, z: number): PoiLocation | null {
    for (const poi of POIS) {
      if (Math.hypot(x - poi.x, z - poi.z) <= poi.radius) {
        return poi;
      }
    }
    return null;
  }
}
