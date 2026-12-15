import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { SkinDocument } from '../editor/document';
import { createDisplayBlock } from './displayBlock';
import { createPosedModel } from './posedModel';
import { ACTIONS, samplePose } from './poses';
import type { Action } from './poses';
import { drawBackgroundImage } from './background';

export type ShowcaseView = 'perspective' | 'front' | 'back' | 'left' | 'right';
export interface ShowcaseOptions { background: string | null; backgroundImage?: HTMLImageElement | null; base: boolean; outer: boolean }

/** An isolated presentation scene that only reads committed skin pixels. */
export class ShowcaseScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 500);
  private controls: OrbitControls;
  private texture: THREE.CanvasTexture;
  private model: ReturnType<typeof createPosedModel>;
  private base = createDisplayBlock();
  private observer: ResizeObserver;
  private frame = 0;
  private previousTime: number | null = null;
  private lastReport = 0;
  private disposed = false;
  private contextLost = false;
  private active = true;
  private playing = false;
  private action: Action = 'stand';
  private phase = 0;
  private speed = 1;
  private modelKey: string;
  private backgroundImage: HTMLImageElement | null = null;

  constructor(private container: HTMLElement, skin: SkinDocument, private callbacks: {
    onPhase: (phase: number) => void;
    onOrbit: () => void;
    onError: (message: string) => void;
  }) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-label', '动作预览画布');
    canvas.setAttribute('data-testid', 'showcase-canvas');
    container.append(canvas);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.minDistance = 42;
    this.controls.maxDistance = 140;
    this.controls.minPolarAngle = 0.1;
    this.controls.maxPolarAngle = Math.PI - 0.1;
    this.controls.addEventListener('change', this.invalidate);
    this.controls.addEventListener('start', this.onOrbit);
    this.texture = new THREE.CanvasTexture(skin.getCanvas());
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    const snapshot = skin.getSnapshot();
    this.modelKey = `${snapshot.model}:${snapshot.outerLayerMode}`;
    this.model = createPosedModel(this.texture, snapshot.model, snapshot.outerLayerMode);
    this.scene.add(this.model.root, this.base, new THREE.AmbientLight(0xffffff, 2.1));
    const light = new THREE.DirectionalLight(0xffffff, 1.4);
    light.position.set(-20, 50, 40);
    this.scene.add(light);
    this.model.apply(samplePose(this.action, this.phase));
    this.configure({ background: null, base: false, outer: true });
    this.view('perspective');
    this.observer = new ResizeObserver(this.invalidate);
    this.observer.observe(container);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  updateSkin(skin: SkinDocument) {
    const snapshot = skin.getSnapshot();
    const key = `${snapshot.model}:${snapshot.outerLayerMode}`;
    if (key !== this.modelKey) {
      this.scene.remove(this.model.root);
      this.model.dispose();
      this.model = createPosedModel(this.texture, snapshot.model, snapshot.outerLayerMode);
      this.model.apply(samplePose(this.action, this.phase));
      this.scene.add(this.model.root);
      this.modelKey = key;
    }
    this.texture.image = skin.getCanvas();
    this.texture.needsUpdate = true;
    this.invalidate();
  }
  setActive(active: boolean) {
    this.active = active;
    this.controls.enabled = active;
    if (!active) {
      this.play(false);
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else this.invalidate();
  }
  configure(options: ShowcaseOptions) {
    this.backgroundImage = options.backgroundImage ?? null;
    this.renderer.setClearColor(options.background ?? 0x000000, options.background ? 1 : 0);
    this.base.visible = options.base;
    this.model.showOuter(options.outer);
    this.invalidate();
  }
  setAction(action: Action) {
    this.action = action;
    this.play(false);
    this.seek(action === 'stand' ? 0 : 0.125);
  }
  play(playing: boolean) {
    this.playing = playing && this.action !== 'stand';
    this.previousTime = null;
    this.callbacks.onPhase(this.phase);
    this.invalidate();
  }
  setSpeed(speed: number) { this.speed = speed; }
  seek(phase: number) {
    this.phase = THREE.MathUtils.clamp(phase, 0, 1);
    this.model.apply(samplePose(this.action, this.phase));
    this.callbacks.onPhase(this.phase);
    this.invalidate();
  }
  view(view: ShowcaseView) {
    const positions = { perspective: [42, 30, 66], front: [0, 16, 80], back: [0, 16, -80], left: [80, 16, 0], right: [-80, 16, 0] };
    this.camera.position.fromArray(positions[view]);
    this.controls.target.set(0, 16, 0);
    this.controls.update();
    this.invalidate();
  }
  zoom(factor: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() / factor, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.invalidate();
  }

  async exportPng(size: number): Promise<Blob> {
    if (this.disposed || this.contextLost) throw new Error('预览不可用，请返回编辑后重新进入动作预览。');
    if (![512, 1024, 2048].includes(size)) throw new Error('不支持的展示图尺寸。');
    this.play(false);
    const context = this.renderer.getContext();
    if (size > context.getParameter(context.MAX_RENDERBUFFER_SIZE)) throw new Error('设备不支持此尺寸，请选择较小尺寸。');
    const output = document.createElement('canvas');
    output.width = output.height = size;
    const outputContext = output.getContext('2d');
    if (!outputContext) throw new Error('无法创建展示图，请重试。');
    const previousSize = this.renderer.getSize(new THREE.Vector2());
    const pixelRatio = this.renderer.getPixelRatio();
    const aspect = this.camera.aspect;
    try {
      this.camera.aspect = 1;
      this.camera.updateProjectionMatrix();
      this.renderer.setDrawingBufferSize(size, size, 1);
      this.renderer.render(this.scene, this.camera);
      if (context.isContextLost()) throw new Error('3D 预览暂时中断，请返回编辑后重新进入动作预览。');
      // Copy synchronously before WebGL clears its drawing buffer. Canvas handles
      // unpremultiplication, retaining clean transparent edges in the PNG.
      if (this.backgroundImage) drawBackgroundImage(outputContext, this.backgroundImage, size, size);
      outputContext.drawImage(this.renderer.domElement, 0, 0);
    } finally {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setDrawingBufferSize(previousSize.x, previousSize.y, pixelRatio);
      this.renderer.render(this.scene, this.camera);
    }
    return new Promise((resolve, reject) => output.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('展示图导出失败，请选择较小尺寸后重试。'));
    }, 'image/png'));
  }

  private onOrbit = () => this.callbacks.onOrbit();
  private onContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.playing = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.callbacks.onError('3D 预览暂时中断，请返回编辑后重新进入动作预览。');
  };
  private onVisibility = () => {
    this.previousTime = null;
    if (document.hidden) { cancelAnimationFrame(this.frame); this.frame = 0; }
    else this.invalidate();
  };
  private invalidate = () => {
    if (this.active && !this.frame && !this.disposed && !this.contextLost && !document.hidden) this.frame = requestAnimationFrame(this.render);
  };
  private render = (time: number) => {
    this.frame = 0;
    if (!this.active || this.disposed || this.contextLost) return;
    if (this.playing) {
      const elapsed = this.previousTime === null ? 0 : Math.min((time - this.previousTime) / 1000, 0.1);
      const duration = ACTIONS.find(action => action.id === this.action)!.duration;
      this.phase = (this.phase + elapsed * this.speed / duration) % 1;
      this.model.apply(samplePose(this.action, this.phase));
      if (time - this.lastReport > 100) { this.callbacks.onPhase(this.phase); this.lastReport = time; }
    }
    this.previousTime = time;
    const width = Math.max(1, Math.floor(this.container.clientWidth));
    const height = Math.max(1, Math.floor(this.container.clientHeight));
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== width || size.y !== height) {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    }
    this.renderer.render(this.scene, this.camera);
    if (this.playing) this.invalidate();
  };
  dispose() {
    this.disposed = true;
    this.backgroundImage = null;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.controls.dispose();
    this.model.dispose();
    this.texture.dispose();
    this.base.geometry.dispose();
    this.base.material.map?.dispose();
    this.base.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
