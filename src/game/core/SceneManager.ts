import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GraphicsQuality } from '../types';

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch (err) {
    console.warn('WebGL renderer probe failed:', err);
    return false;
  }
}

export function createNoiseDetailTexture(size = 256, contrast = 28): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * contrast * 2;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createGridSurfaceTexture(
  baseHex: string,
  lineHex: string,
  size = 256,
  cells = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle surface grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
  }

  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 3;
  const step = size / cells;
  for (let i = 0; i <= cells; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createSoftShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.65)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class SceneManager {
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;
  public renderer: THREE.WebGLRenderer;
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public rimLight: THREE.DirectionalLight;
  public oceanMesh: THREE.Mesh;
  public skyDome: THREE.Mesh;
  public isSoftwareGl: boolean;
  public maxAnisotropy: number;

  private container: HTMLElement;
  private skyMat: THREE.ShaderMaterial;
  private oceanMat: THREE.MeshStandardMaterial;
  private oceanUniforms = { uTime: { value: 0 } };
  private envRT: THREE.WebGLRenderTarget | null = null;
  private frameId = 0;
  private disposed = false;

  constructor(container: HTMLElement, quality: GraphicsQuality = 'high', fov = 72) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    const horizonColor = new THREE.Color('#7dd3fc');
    this.scene.background = horizonColor;
    this.scene.fog = new THREE.FogExp2(0x8fd3f4, 0.0021);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(fov, w / h, 0.25, 950);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // Mandatory studio environment reflections via RoomEnvironment + PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();

    // Warm/cool 3-point outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xa5f3fc, 0x3b4d36, 0.72);
    this.hemiLight.position.set(0, 120, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    this.sunLight.position.set(110, 155, 85);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 360;
    const d = 75;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    this.rimLight.position.set(-100, 70, -110);
    this.scene.add(this.rimLight);

    // Stylized gradient sky dome with sun glow
    const skyGeo = new THREE.SphereGeometry(780, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#0284c7') },
        uHorizonColor: { value: new THREE.Color('#bae6fd') },
        uSunDir: { value: new THREE.Vector3(110, 155, 85).normalize() },
        uStormFactor: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform float uStormFactor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.58));
          float sunDot = max(dot(dir, uSunDir), 0.0);
          sky += vec3(1.0, 0.92, 0.72) * pow(sunDot, 48.0) * 0.55;
          sky += vec3(1.0, 0.85, 0.65) * pow(sunDot, 6.0) * 0.14;
          vec3 stormTint = vec3(0.24, 0.12, 0.36);
          sky = mix(sky, stormTint, uStormFactor * 0.68);
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyDome);

    // Animated PBR ocean surrounding Frontier Island
    const oceanGeo = new THREE.PlaneGeometry(1650, 1650, 72, 72);
    oceanGeo.rotateX(-Math.PI / 2);
    this.oceanMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.18,
      metalness: 0.12,
      transparent: true,
      opacity: 0.92,
    });
    this.oceanMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.oceanUniforms.uTime;
      shader.vertexShader =
        'uniform float uTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wave = sin(transformed.x * 0.08 + uTime * 1.6) * 0.25 + cos(transformed.z * 0.07 + uTime * 1.2) * 0.22;
          transformed.y += wave;`
        );
    };
    this.oceanMesh = new THREE.Mesh(oceanGeo, this.oceanMat);
    this.oceanMesh.position.y = -0.35;
    this.oceanMesh.receiveShadow = true;
    this.scene.add(this.oceanMesh);

    this.applyQuality(quality);
    window.addEventListener('resize', this.handleResize);
  }

  public applyQuality(quality: GraphicsQuality): void {
    const baseDpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    if (quality === 'low') {
      this.renderer.setPixelRatio(Math.min(baseDpr, 1));
      this.renderer.shadowMap.enabled = false;
      this.scene.fog = new THREE.FogExp2(0x9bd7f5, 0.0028);
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(baseDpr, 1.25));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.scene.fog = new THREE.FogExp2(0x9bd7f5, 0.0023);
    } else if (quality === 'high') {
      this.renderer.setPixelRatio(Math.min(baseDpr, 1.6));
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.scene.fog = new THREE.FogExp2(0x9bd7f5, 0.0019);
    } else {
      this.renderer.setPixelRatio(baseDpr);
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.scene.fog = new THREE.FogExp2(0x9bd7f5, 0.0016);
    }
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
  }

  public setFov(fov: number): void {
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  public updateEnvironment(elapsed: number, focusPos: THREE.Vector3, inStorm: boolean): void {
    this.oceanUniforms.uTime.value = elapsed;
    this.skyDome.position.set(focusPos.x, 0, focusPos.z);

    // Keep shadow frustum centered near player
    this.sunLight.position.set(focusPos.x + 110, 155, focusPos.z + 85);
    this.sunLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.sunLight.target.updateMatrixWorld();

    const targetStorm = inStorm ? 1.0 : 0.0;
    this.skyMat.uniforms.uStormFactor.value +=
      (targetStorm - this.skyMat.uniforms.uStormFactor.value) * 0.08;
    if (this.scene.fog instanceof THREE.FogExp2) {
      const clearColor = new THREE.Color(0x9bd7f5);
      const stormColor = new THREE.Color(0x4c1d95);
      this.scene.fog.color.copy(clearColor).lerp(stormColor, this.skyMat.uniforms.uStormFactor.value * 0.75);
    }
  }

  public prewarmShaders(): void {
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  public startLoop(onTick: (dt: number, elapsed: number) => void): void {
    let lastTime = performance.now();
    const startTime = lastTime;

    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (this.disposed) return;
          const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      const elapsed = (now - startTime) / 1000;
      lastTime = now;

      onTick(dt, elapsed);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.envRT?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
