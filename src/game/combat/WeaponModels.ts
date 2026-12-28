import * as THREE from 'three';
import { Rarity, WeaponCategory } from '../types';
import { RARITY_COLORS } from '../inventory/ItemDatabase';

/**
 * Creates composite multi-part procedural 3D weapon models (4-8 distinct parts each)
 * oriented along +Z forward so attaching to the character's right hand points naturally.
 */
export function createWeaponMesh(category: WeaponCategory, rarity: Rarity = 'common'): THREE.Group {
  const group = new THREE.Group();
  const accentColor = RARITY_COLORS[rarity].num;

  const gunMetal = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.85 });
  const darkGrip = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.25,
    metalness: 0.6,
    emissive: accentColor,
    emissiveIntensity: rarity === 'common' ? 0.05 : 0.28,
  });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.22, metalness: 0.92 });

  if (category === 'assault_rifle') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.55), gunMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.48, 8), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, 0.48);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.13, 0.28), darkGrip);
    stock.position.set(0, -0.02, -0.36);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.1), accentMat);
    mag.position.set(0, -0.16, 0.1);
    mag.rotation.x = 0.22;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.07), darkGrip);
    grip.position.set(0, -0.13, -0.14);
    grip.rotation.x = -0.25;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.065, 0.16), accentMat);
    optic.position.set(0, 0.11, 0.02);
    group.add(receiver, barrel, stock, mag, grip, optic);
  } else if (category === 'shotgun') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.52), darkGrip);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.55, 8), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.45);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.26), accentMat);
    pump.position.set(0, -0.04, 0.34);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.3), gunMetal);
    stock.position.set(0, -0.03, -0.35);
    group.add(body, barrel, pump, stock);
  } else if (category === 'smg') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.38), gunMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 8), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, 0.28);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.07), accentMat);
    mag.position.set(0, -0.18, 0.08);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.07), darkGrip);
    grip.position.set(0, -0.13, -0.1);
    group.add(body, barrel, mag, grip);
  } else if (category === 'sniper') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, 0.68), gunMetal);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.75, 8), barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, 0.68);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.36, 10), accentMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0, 0.12, 0.06);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.34), darkGrip);
    stock.position.set(0, -0.02, -0.45);
    group.add(body, barrel, scope, stock);
  } else if (category === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.28), barrelMat);
    slide.position.set(0, 0.03, 0.06);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.06, 0.24), accentMat);
    frame.position.set(0, -0.02, 0.04);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.08), darkGrip);
    grip.position.set(0, -0.1, -0.04);
    grip.rotation.x = -0.25;
    group.add(slide, frame, grip);
  } else if (category === 'energy') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.56), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.4 }));
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.42, 10),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x22d3ee, emissiveIntensity: 1.2, roughness: 0.15 })
    );
    core.rotation.x = Math.PI / 2;
    core.position.set(0, 0.03, 0.28);
    const fins = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.34), accentMat);
    fins.position.set(0, 0.04, 0.22);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.26), darkGrip);
    stock.position.set(0, -0.02, -0.35);
    group.add(chassis, core, fins, stock);
  } else {
    // Rocket launcher
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.05, 12), gunMetal);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.05, 0.15);
    const coneFront = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.18, 12), accentMat);
    coneFront.rotation.x = Math.PI / 2;
    coneFront.position.set(0, 0.05, 0.72);
    const warhead = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 10), new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 }));
    warhead.rotation.x = Math.PI / 2;
    warhead.position.set(0, 0.05, 0.84);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.18, 0.08), darkGrip);
    grip.position.set(0, -0.1, 0.05);
    group.add(tube, coneFront, warhead, grip);
  }

  return group;
}

export function createPickaxeMesh(): THREE.Group {
  const group = new THREE.Group();
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 });
  const bladeMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.22, metalness: 0.85, emissive: 0x0284c7, emissiveIntensity: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.7 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.92, 8), handleMat);
  handle.position.y = 0.35;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), trimMat);
  collar.position.y = 0.78;
  const bladeL = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.34, 6), bladeMat);
  bladeL.rotation.z = Math.PI / 2;
  bladeL.position.set(-0.2, 0.78, 0);
  const bladeR = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 6), bladeMat);
  bladeR.rotation.z = -Math.PI / 2;
  bladeR.position.set(0.17, 0.78, 0);

  group.add(handle, collar, bladeL, bladeR);
  return group;
}

export function createBandageMesh(): THREE.Group {
  const group = new THREE.Group();
  const wrapMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.75,
    metalness: 0.05,
  });
  const crossMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.2, 12), wrapMat);
  roll.rotation.z = Math.PI / 2;
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.14), wrapMat);
  strap.position.set(0, -0.02, 0.02);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.03), crossMat);
  crossH.position.set(0, 0, 0.095);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.11, 0.03), crossMat);
  crossV.position.set(0, 0, 0.095);

  group.add(roll, strap, crossH, crossV);
  return group;
}
