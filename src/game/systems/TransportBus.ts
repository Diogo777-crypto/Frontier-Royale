import * as THREE from 'three';

export class TransportBus {
  public group = new THREE.Group();
  public position = new THREE.Vector3();
  public active = false;
  public progress = 0;

  private startPos = new THREE.Vector3(-250, 118, -220);
  private endPos = new THREE.Vector3(240, 118, 220);
  private rotors: THREE.Mesh[] = [];

  constructor(scene: THREE.Scene) {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32, metalness: 0.68 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.3, metalness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.4 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
    });

    const hull = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.2, 11.5), hullMat);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.2, 4), trimMat);
    nose.rotation.x = Math.PI / 2;
    nose.rotation.y = Math.PI / 4;
    nose.position.z = 7.2;

    const balloon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 12.5, 14), trimMat);
    balloon.rotation.x = Math.PI / 2;
    balloon.position.y = 4.2;

    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.6, 0.4), darkMat);
    strutL.position.set(-1.3, 2.2, 2.5);
    const strutR = strutL.clone();
    strutR.position.x = 1.3;

    const wingL = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.25, 2.4), darkMat);
    wingL.position.set(-4.2, 0.5, 0);
    const wingR = wingL.clone();
    wingR.position.x = 4.2;

    const rotorGeo = new THREE.BoxGeometry(3.2, 0.1, 0.35);
    const rotorL = new THREE.Mesh(rotorGeo, glowMat);
    rotorL.position.set(-5.8, 0.85, 0);
    const rotorR = new THREE.Mesh(rotorGeo, glowMat);
    rotorR.position.set(5.8, 0.85, 0);
    this.rotors.push(rotorL, rotorR);

    this.group.add(hull, nose, balloon, strutL, strutR, wingL, wingR, rotorL, rotorR);
    this.group.visible = false;
    scene.add(this.group);
  }

  public startFlight(angle = Math.random() * Math.PI * 2, progress = 0.08): void {
    const r = 275;
    this.startPos.set(Math.cos(angle) * r, 115, Math.sin(angle) * r);
    this.endPos.set(-Math.cos(angle) * r, 115, -Math.sin(angle) * r);
    this.progress = progress;
    this.active = true;
    this.group.visible = true;
    this.position.lerpVectors(this.startPos, this.endPos, this.progress);
    this.group.position.copy(this.position);
    this.group.lookAt(this.endPos);
  }

  public syncProgress(progress: number): void {
    if (!this.active) return;
    this.progress = Math.min(1, progress);
    this.position.lerpVectors(this.startPos, this.endPos, this.progress);
    this.group.position.copy(this.position);
    this.group.lookAt(this.endPos);
    if (this.progress >= 1) {
      this.stop();
    }
  }

  public stop(): void {
    this.active = false;
    this.group.visible = false;
  }

  public update(dt: number): boolean {
    if (!this.active) return false;
    this.progress += dt * 0.038; // ~24 seconds across island
    this.position.lerpVectors(this.startPos, this.endPos, Math.min(1, this.progress));
    this.group.position.copy(this.position);
    this.group.lookAt(this.endPos);

    for (const r of this.rotors) {
      r.rotation.y += dt * 18;
    }

    if (this.progress >= 1) {
      this.stop();
      return true; // reached end of route
    }
    return false;
  }
}
