import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { allFaces, SIZE, uvToPixel } from '../editor/skin';
import { createSkinSurface } from './surfaces';
import { createDisplayBlock } from './displayBlock';
import type { Face, Layer, Model, OuterLayerMode, Part, PixelHit, Tool } from '../editor/skin';
import type { SkinDocument } from '../editor/document';
import { brushBounds, brushOutline, toolSize } from '../editor/brush';
import type { BrushSettings, BrushType } from '../editor/brush';
import type { SymmetryOptions } from '../editor/symmetry';

export interface SceneSettings {
  model: Model;
  outerLayerMode: OuterLayerMode;
  layer: Layer;
  showLayers: Record<Layer, boolean>;
  visibleParts: Record<Part, boolean>;
  tool: Tool;
  color: string;
  shadingOpacity: number;
  brushSize: number;
  brush?: BrushSettings;
  symmetry?: SymmetryOptions;
  grid: boolean;
  interaction: 'draw' | 'orbit';
  active: boolean;
}
export interface SceneCallbacks {
  onPick: (color: string) => void;
  onHover: (hit: PixelHit | null) => void;
  onError: (message: string) => void;
  onOrbit: () => void;
}
interface Surface { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>; grid: THREE.LineSegments; face: Face }

export class SkinScene {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 500);
  private renderer: THREE.WebGLRenderer;
  private controls: OrbitControls;
  private texture: THREE.CanvasTexture;
  private occlusionMaterial: THREE.MeshBasicMaterial;
  private body = new THREE.Group();
  private displayBlock = createDisplayBlock();
  private surfaces: Surface[] = [];
  private highlight: THREE.LineSegments;
  private highlightKey = '';
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private renderSize = new THREE.Vector2();
  private observer: ResizeObserver;
  private unsubscribe: () => void;
  private drawing = false;
  private pendingTouch: { id: number; x: number; y: number } | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchDistance = 0;
  private frame = 0;
  private dirty = true;
  private textureDirty = false;
  private disposed = false;
  private hoverKey = '';
  private hoverPoint: { x: number; y: number } | null = null;
  private linkedHit: PixelHit | null = null;

  constructor(
    private container: HTMLElement,
    private document: SkinDocument,
    private settings: SceneSettings,
    private callbacks: SceneCallbacks,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xffffff, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.setAttribute('aria-label', '3D 皮肤画布');
    this.renderer.domElement.setAttribute('data-testid', 'canvas-3d');
    this.renderer.domElement.setAttribute('tabindex', '0');
    container.appendChild(this.renderer.domElement);
    this.camera.position.set(42, 30, 66);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 16, 0);
    this.controls.enablePan = false;
    this.controls.enableDamping = false;
    this.controls.minDistance = 35;
    this.controls.maxDistance = 140;
    this.controls.minPolarAngle = 0.1;
    this.controls.maxPolarAngle = Math.PI - 0.1;
    this.controls.mouseButtons = { LEFT: undefined as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: undefined as unknown as THREE.TOUCH, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.controls.addEventListener('change', this.invalidate);
    this.controls.addEventListener('start', this.onOrbit);
    this.controls.update();
    this.texture = new THREE.CanvasTexture(document.getDisplayCanvas());
    this.texture.magFilter = this.texture.minFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    // Only fully opaque texels write depth before the blended color pass. Sorting
    // whole faces alone cannot occlude the intersecting sleeves and torso correctly.
    this.occlusionMaterial = new THREE.MeshBasicMaterial({ map: this.texture, alphaTest: 1, colorWrite: false });
    this.scene.add(new THREE.AmbientLight(0xffffff, 2.1));
    const light = new THREE.DirectionalLight(0xffffff, 1.4);
    light.position.set(-20, 50, 40);
    this.scene.add(light);
    this.scene.add(this.body, this.displayBlock);
    const outline = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, -0.5, 0), new THREE.Vector3(0.5, -0.5, 0),
      new THREE.Vector3(0.5, -0.5, 0), new THREE.Vector3(0.5, 0.5, 0),
      new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(-0.5, 0.5, 0),
      new THREE.Vector3(-0.5, 0.5, 0), new THREE.Vector3(-0.5, -0.5, 0),
    ]);
    this.highlight = new THREE.LineSegments(outline, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false }));
    this.highlight.renderOrder = 100;
    this.highlight.visible = false;
    this.scene.add(this.highlight);
    this.buildModel();
    this.update(settings);
    this.observer = new ResizeObserver(this.invalidate);
    this.observer.observe(container);
    this.unsubscribe = document.subscribe(() => {
      this.textureDirty = true;
      this.invalidate();
    });
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onDown, true);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('lostpointercapture', this.onLost);
    canvas.addEventListener('pointerleave', this.onLeave);
    window.addEventListener('keydown', this.onKeyDown);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('blur', this.onLost);
    this.animate();
  }

  private buildModel() {
    for (const surface of this.surfaces) {
      surface.mesh.geometry.dispose();
      surface.mesh.material.dispose();
      surface.grid.geometry.dispose();
      (surface.grid.material as THREE.Material).dispose();
    }
    this.body.clear();
    this.surfaces = [];
    for (const face of allFaces(this.settings.model, this.settings.outerLayerMode)) {
      const material = new THREE.MeshLambertMaterial({ map: this.texture, transparent: true, alphaTest: 1 / 255, depthWrite: false });
      const mesh = createSkinSurface(face, this.settings.model, material);
      // Share geometry and inherit visibility; picking still targets only the skin plane.
      mesh.add(new THREE.Mesh(mesh.geometry, this.occlusionMaterial));
      const { width: horizontal, height: vertical } = mesh.geometry.parameters;
      const points: THREE.Vector3[] = [];
      for (let x = 0; x <= face.width; x++) {
        const px = -horizontal / 2 + x * horizontal / face.width;
        points.push(new THREE.Vector3(px, -vertical / 2, 0.012), new THREE.Vector3(px, vertical / 2, 0.012));
      }
      for (let y = 0; y <= face.height; y++) {
        const py = -vertical / 2 + y * vertical / face.height;
        points.push(new THREE.Vector3(-horizontal / 2, py, 0.012), new THREE.Vector3(horizontal / 2, py, 0.012));
      }
      const grid = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: 0x293d35, transparent: true, opacity: 0.22, depthWrite: false }));
      mesh.add(grid);
      mesh.userData.face = face;
      this.body.add(mesh);
      this.surfaces.push({ mesh, grid, face });
    }
    this.scene.updateMatrixWorld(true);
  }

  update(settings: SceneSettings) {
    this.document.clearHoverPreview('3d');
    const rebuild = settings.model !== this.settings.model || settings.outerLayerMode !== this.settings.outerLayerMode;
    if (settings.layer !== this.settings.layer || settings.tool !== this.settings.tool || settings.shadingOpacity !== this.settings.shadingOpacity || settings.brushSize !== this.settings.brushSize || settings.brush !== this.settings.brush || settings.symmetry !== this.settings.symmetry || settings.color !== this.settings.color || settings.visibleParts !== this.settings.visibleParts || settings.showLayers !== this.settings.showLayers || settings.active !== this.settings.active || settings.interaction !== this.settings.interaction) this.finish();
    this.settings = settings;
    if (rebuild) { this.finish(); this.buildModel(); }
    this.controls.mouseButtons.LEFT = settings.interaction === 'orbit' ? THREE.MOUSE.ROTATE : undefined as unknown as THREE.MOUSE;
    this.controls.touches.ONE = settings.interaction === 'orbit' ? THREE.TOUCH.ROTATE : undefined as unknown as THREE.TOUCH;
    for (const { mesh, grid, face } of this.surfaces) {
      mesh.visible = settings.visibleParts[face.part] && settings.showLayers[face.layer];
      grid.visible = settings.grid && face.layer === settings.layer;
    }
    this.highlight.visible = false;
    if (!settings.active || settings.interaction !== 'draw') {
      this.hoverPoint = null;
      this.callbacks.onHover(null);
    }
    this.hoverKey = '';
    this.renderer.domElement.style.cursor = settings.interaction === 'orbit' ? 'grab' : 'crosshair';
    this.updateLinkedHighlight();
    this.invalidate();
  }

  setLinkedHit(hit: PixelHit | null) {
    this.linkedHit = hit;
    if (hit) {
      // Keyboard navigation can take over while the mouse still rests on 3D.
      // Stop re-picking that stale pointer and let the originating view own preview.
      this.hoverPoint = null;
      this.hoverKey = '';
      this.document.clearHoverPreview('3d');
    }
    this.updateLinkedHighlight();
    this.invalidate();
  }

  private updateLinkedHighlight() {
    const hit = this.linkedHit;
    const surface = hit && this.settings.active && this.settings.interaction === 'draw' && hit.face.layer === this.settings.layer
      ? this.surfaces.find(surface => surface.face.key === hit.face.key && surface.mesh.visible) : null;
    const canvas = this.renderer.domElement;
    if (surface && hit) {
      this.positionHighlight(surface.mesh, hit, 1);
      (this.highlight.material as THREE.LineBasicMaterial).color.set(0xffe19d);
      this.highlight.visible = true;
      canvas.setAttribute('aria-description', `关联像素：${hit.x}, ${hit.y}`);
    } else {
      canvas.removeAttribute('aria-description');
      if (!this.hoverPoint) this.highlight.visible = false;
    }
  }

  private positionHighlight(mesh: THREE.Mesh<THREE.PlaneGeometry>, hit: PixelHit, size: number, type: BrushType = 'square') {
    const { width, height } = mesh.geometry.parameters;
    const bounds = brushBounds(hit, size);
    const key = `${hit.face.key}:${hit.x}:${hit.y}:${size}:${type}`;
    if (key !== this.highlightKey) {
      const point = (x: number, y: number) => new THREE.Vector3((x - bounds.x) / bounds.width - 0.5,
        (0.5 - (y - bounds.y) / bounds.height) * (hit.face.name === 'bottom' ? -1 : 1), 0);
      const points = brushOutline(hit, size, type).flatMap(([x1, y1, x2, y2]) => [point(x1, y1), point(x2, y2)]);
      this.highlight.geometry.dispose();
      this.highlight.geometry = new THREE.BufferGeometry().setFromPoints(points);
      this.highlightKey = key;
    }
    const x = ((bounds.x - hit.face.x + bounds.width / 2) / hit.face.width - 0.5) * width;
    const rawY = (0.5 - (bounds.y - hit.face.y + bounds.height / 2) / hit.face.height) * height;
    this.highlight.position.copy(mesh.localToWorld(new THREE.Vector3(x, hit.face.name === 'bottom' ? -rawY : rawY, 0.025)));
    this.highlight.quaternion.copy(mesh.quaternion);
    this.highlight.scale.set(bounds.width * width / hit.face.width, bounds.height * height / hit.face.height, 1);
  }

  private pick(clientX: number, clientY: number) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((clientX - rect.left) / rect.width * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    // Picking can run after a view change and before the renderer updates the camera.
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects(this.surfaces.filter(s => s.mesh.visible).map(s => s.mesh), false);
    for (const intersection of intersections) {
      const face = intersection.object.userData.face as Face;
      if (!intersection.uv) continue;
      const hit = uvToPixel(intersection.uv.x, intersection.uv.y, face);
      if (face.layer !== this.settings.layer) {
        if (this.document.pixels[(hit.y * SIZE + hit.x) * 4 + 3] > 0) return null;
        continue;
      }
      return { hit, mesh: intersection.object as THREE.Mesh<THREE.PlaneGeometry> };
    }
    return null;
  }

  private hover(clientX: number, clientY: number) {
    const result = this.pick(clientX, clientY);
    const key = result ? `${result.hit.face.key}:${result.hit.x}:${result.hit.y}` : '';
    if (key !== this.hoverKey) {
      this.hoverKey = key;
      this.callbacks.onHover(result?.hit ?? null);
    }
    this.highlight.visible = !!result && this.settings.interaction === 'draw' && (this.pointers.size === 0 || this.drawing);
    const idle = this.settings.active && this.settings.interaction === 'draw' && !this.drawing && !this.pendingTouch && this.pointers.size === 0;
    this.document.previewHover('3d', idle ? result?.hit ?? null : null, this.settings.tool, this.settings.color, this.settings.shadingOpacity, this.settings.brushSize, this.settings.symmetry, this.settings.brush);
    if (result) {
      const { mesh, hit } = result;
      this.positionHighlight(mesh, hit, toolSize(this.settings.tool, this.settings.brushSize), this.settings.tool === 'brush' ? this.settings.brush?.type : 'square');
      (this.highlight.material as THREE.LineBasicMaterial).color.set(0xffffff);
    }
    this.dirty = true;
    return result?.hit ?? null;
  }

  private drawAt(clientX: number, clientY: number) {
    const hit = this.hover(clientX, clientY);
    const color = this.document.paint(hit, this.settings.tool, this.settings.color, this.settings.shadingOpacity, this.settings.brushSize, this.settings.symmetry, this.settings.brush);
    if (color) this.callbacks.onPick(color);
  }
  private onDown = (event: PointerEvent) => {
    if (!this.settings.active) return;
    this.document.clearHoverPreview('3d');
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size > 1) {
      this.onLeave();
      this.finish();
      if (event.pointerType === 'touch' && this.settings.interaction === 'draw') {
        this.controls.enabled = false;
        const [a, b] = Array.from(this.pointers.values());
        this.pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
        this.renderer.domElement.setPointerCapture(event.pointerId);
      }
      return;
    }
    if (event.button !== 0 || this.settings.interaction !== 'draw') return;
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    if (event.pointerType === 'touch') {
      // Wait for a tap or deliberate drag so a second finger can start a pinch cleanly.
      this.pendingTouch = { id: event.pointerId, x: event.clientX, y: event.clientY };
      return;
    }
    this.drawing = true;
    this.drawAt(event.clientX, event.clientY);
    if (this.settings.tool === 'fill' || this.settings.tool === 'picker') this.finish();
  };
  private onMove = (event: PointerEvent) => {
    if (!this.settings.active) return;
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (this.pointers.size > 1 && event.pointerType === 'touch' && this.settings.interaction === 'draw') {
      const [a, b] = Array.from(this.pointers.values());
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDistance > 0 && distance > 0) this.zoom(distance / this.pinchDistance);
      this.pinchDistance = distance;
      this.hoverPoint = null;
      this.highlight.visible = false;
      return;
    }
    this.hoverPoint = event.pointerType === 'touch' ? null : { x: event.clientX, y: event.clientY };
    if (this.pendingTouch?.id === event.pointerId) {
      const start = this.pendingTouch;
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
      this.pendingTouch = null;
      this.drawing = true;
      this.drawAt(start.x, start.y);
      if (this.settings.tool === 'fill' || this.settings.tool === 'picker') this.finish();
    }
    if (this.drawing) this.drawAt(event.clientX, event.clientY);
    this.invalidate();
  };
  private onUp = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return;
    if (this.pendingTouch?.id === event.pointerId) this.drawAt(this.pendingTouch.x, this.pendingTouch.y);
    else if (this.drawing) this.drawAt(event.clientX, event.clientY);
    if (this.settings.tool === 'line') this.document.commitLine();
    this.onCancel(event);
  };
  private onCancel = (event: PointerEvent) => {
    this.onLeave();
    this.pointers.delete(event.pointerId);
    this.pinchDistance = 0;
    this.finish();
    if (this.renderer.domElement.hasPointerCapture(event.pointerId)) this.renderer.domElement.releasePointerCapture(event.pointerId);
  };
  private onLost = () => { this.pointers.clear(); this.finish(); this.onLeave(); };
  private onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && this.settings.active) { this.finish(); this.onLeave(); }
  };
  private onLeave = () => {
    this.document.clearHoverPreview('3d');
    this.hoverPoint = null;
    this.hoverKey = '';
    this.document.breakLine();
    this.highlight.visible = false;
    this.callbacks.onHover(null);
    this.invalidate();
  };
  private onContextMenu = (event: Event) => event.preventDefault();
  private onOrbit = () => this.callbacks.onOrbit();
  private onContextLost = (event: Event) => {
    event.preventDefault();
    this.finish();
    this.callbacks.onError('3D 显示暂时中断，作品已保留。请切换至 2D 编辑，或刷新页面恢复。');
  };
  private finish() {
    this.document.clearHoverPreview('3d');
    this.drawing = false;
    this.pendingTouch = null;
    this.controls.enabled = true;
    this.document.endStroke();
  }
  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height || (width === this.renderSize.x && height === this.renderSize.y)) return;
    this.renderSize.set(width, height);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  private invalidate = () => { this.dirty = true; };
  private animate = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.animate);
    if (!this.settings.active || !this.dirty) return;
    // Resizing clears the WebGL buffer, so redraw before yielding to the browser.
    this.resize();
    if (this.hoverPoint && !this.drawing) this.hover(this.hoverPoint.x, this.hoverPoint.y);
    if (this.textureDirty) {
      this.document.getDisplayCanvas();
      this.texture.needsUpdate = true;
      this.textureDirty = false;
    }
    // Leave soles, isolated parts and transparent layers clear for editing.
    this.displayBlock.visible = this.camera.position.y > 1 && this.settings.showLayers.base &&
      Object.values(this.settings.visibleParts).every(Boolean);
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  };
  reset = () => {
    this.camera.position.set(42, 30, 66);
    this.controls.target.set(0, 16, 0);
    this.controls.update();
    this.invalidate();
  };
  view = (view: 'front' | 'back' | 'left' | 'right') => {
    const positions = { front: [0, 16, 78], back: [0, 16, -78], left: [78, 16, 0], right: [-78, 16, 0] };
    const [x, y, z] = positions[view];
    this.camera.position.set(x, y, z);
    this.controls.target.set(0, 16, 0);
    this.controls.update();
    this.invalidate();
  };
  zoom = (factor: number) => {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() / factor, 35, 140));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.invalidate();
  };
  dispose() {
    this.disposed = true;
    this.finish();
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.unsubscribe();
    this.controls.dispose();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onDown, true);
    canvas.removeEventListener('pointermove', this.onMove);
    canvas.removeEventListener('pointerup', this.onUp);
    canvas.removeEventListener('pointercancel', this.onCancel);
    canvas.removeEventListener('lostpointercapture', this.onLost);
    canvas.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('keydown', this.onKeyDown);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('blur', this.onLost);
    for (const { mesh, grid } of this.surfaces) {
      mesh.geometry.dispose(); mesh.material.dispose(); grid.geometry.dispose();
      (grid.material as THREE.Material).dispose();
    }
    this.displayBlock.geometry.dispose();
    this.displayBlock.material.map?.dispose();
    this.displayBlock.material.dispose();
    this.texture.dispose();
    this.occlusionMaterial.dispose();
    this.highlight.geometry.dispose();
    (this.highlight.material as THREE.Material).dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}
