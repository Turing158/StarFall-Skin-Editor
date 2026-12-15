import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { SkinDocument } from './document';
import { allFaces, faceAt, SIZE } from './skin';
import type { Layer, Model, OuterLayerMode, Part, PixelHit, Tool } from './skin';
import { clampZoom, fitTextureZoom, pinchView, screenToTexture, wheelZoomFactor } from './view2d';
import type { Pinch2D, Point2D, View2D } from './view2d';
import { brushBounds, brushOutline, toolSize } from './brush';
import type { BrushSettings } from './brush';
import type { SymmetryOptions } from './symmetry';

export interface Editor2DHandle {
  reset: () => void;
  zoom: (factor: number) => void;
}

interface Props {
  document: SkinDocument;
  model: Model;
  outerLayerMode: OuterLayerMode;
  tool: Tool;
  color: string;
  shadingOpacity: number;
  brushSize: number;
  brush?: BrushSettings;
  symmetry?: SymmetryOptions;
  layer: Layer;
  visibleParts: Record<Part, boolean>;
  showLayers: Record<Layer, boolean>;
  grid: boolean;
  interaction: 'draw' | 'pan';
  active: boolean;
  linkedHit?: PixelHit | null;
  onZoomChange: (zoom: number, baseZoom: number) => void;
  onPick: (color: string) => void;
  onHover: (hit: PixelHit | null) => void;
}

export const Editor2D = forwardRef<Editor2DHandle, Props>(function Editor2D(props, ref) {
  const { document: skin, model, outerLayerMode, layer, visibleParts, showLayers, grid, active, interaction, onZoomChange } = props;
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View2D>({ zoom: 6, offset: { x: 0, y: 0 } });
  const [baseZoom, setBaseZoom] = useState(6);
  const viewRef = useRef(view);
  const initialized = useRef(false);
  const fitting = useRef(true);
  const latest = useRef(props);
  latest.current = props;
  const drawing = useRef<number | null>(null);
  const pendingTouch = useRef<{ id: number; point: Point2D } | null>(null);
  const pointers = useRef(new Map<number, Point2D>());
  const gesture = useRef<{ id: number; type: 'pan' | 'zoom' } | null>(null);
  const multiTouch = useRef(false);
  const pinch = useRef<Pinch2D | null>(null);
  const hover = useRef<PixelHit | null>(null);
  const hoverPoint = useRef<Point2D | null>(null);
  const keyboardPixel = useRef({ x: 8, y: 8 });
  const keyboardLine = useRef(false);
  const drawRef = useRef<() => void>(() => {});
  const clearHover = useCallback(() => {
    hover.current = null;
    skin.clearHoverPreview('2d');
    latest.current.onHover(null);
    drawRef.current();
  }, [skin]);
  const previewHover = useCallback((hit: PixelHit | null) => {
    const current = latest.current;
    const idle = current.active && current.interaction === 'draw' && drawing.current === null && !pendingTouch.current && !gesture.current && !multiTouch.current && !keyboardLine.current;
    skin.previewHover('2d', idle ? hit : null, current.tool, current.color, current.shadingOpacity, current.brushSize, current.symmetry, current.brush);
  }, [skin]);
  const finishPaint = useCallback(() => {
    drawing.current = null;
    pendingTouch.current = null;
    keyboardLine.current = false;
    skin.endStroke();
  }, [skin]);
  const cancelInteraction = useCallback(() => {
    finishPaint();
    gesture.current = null;
    multiTouch.current = false;
    pinch.current = null;
    const ids = Array.from(pointers.current.keys());
    pointers.current.clear();
    for (const id of ids) {
      if (container.current?.hasPointerCapture(id)) container.current.releasePointerCapture(id);
    }
    clearHover();
  }, [finishPaint, clearHover]);
  const applyView = useCallback((next: View2D) => {
    fitting.current = false;
    const clamped = { ...next, zoom: clampZoom(next.zoom) };
    viewRef.current = clamped;
    setView(clamped);
    clearHover();
  }, [clearHover]);
  const zoomBy = useCallback((factor: number) => {
    finishPaint();
    applyView({ ...viewRef.current, zoom: viewRef.current.zoom * factor });
  }, [finishPaint, applyView]);
  const reset = useCallback(() => {
    cancelInteraction();
    const element = container.current;
    if (!element?.clientWidth || !element.clientHeight) {
      initialized.current = false;
      return;
    }
    initialized.current = true;
    const fittedZoom = fitTextureZoom(element.clientWidth, element.clientHeight);
    setBaseZoom(fittedZoom);
    applyView({ zoom: fittedZoom, offset: { x: 0, y: 0 } });
    fitting.current = true;
  }, [cancelInteraction, applyView]);
  useImperativeHandle(ref, () => ({ reset, zoom: zoomBy }), [reset, zoomBy]);
  useEffect(() => { onZoomChange(view.zoom, baseZoom); }, [onZoomChange, view.zoom, baseZoom]);
  useEffect(() => {
    const element = container.current!;
    const observer = new ResizeObserver(() => {
      if ((!initialized.current || fitting.current) && element.clientWidth && element.clientHeight) reset();
    });
    observer.observe(element);
    const wheel = (event: WheelEvent) => {
      if (!latest.current.active) return;
      event.preventDefault();
      zoomBy(wheelZoomFactor(event));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => { observer.disconnect(); element.removeEventListener('wheel', wheel); };
  }, [reset, zoomBy]);
  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d')!;
    const scale = Math.ceil(view.zoom);
    let frame = 0;
    element.width = element.height = SIZE * scale;
    const draw = () => {
      frame = 0;
      context.clearRect(0, 0, element.width, element.height);
      context.imageSmoothingEnabled = false;
      context.drawImage(skin.getDisplayCanvas(), 0, 0, element.width, element.height);
      for (const face of allFaces(model, outerLayerMode)) {
        const hidden = !visibleParts[face.part] || !showLayers[face.layer];
        if (hidden) {
          context.clearRect(face.x * scale, face.y * scale, face.width * scale, face.height * scale);
        } else if (face.layer !== layer) {
          context.fillStyle = 'rgba(235, 239, 240, 0.68)';
          context.fillRect(face.x * scale, face.y * scale, face.width * scale, face.height * scale);
        }
      }
      if (grid) {
        context.strokeStyle = 'rgba(54, 69, 79, 0.15)';
        context.lineWidth = 1;
        context.beginPath();
        for (let i = 0; i <= SIZE; i++) {
          context.moveTo(i * scale + 0.5, 0); context.lineTo(i * scale + 0.5, SIZE * scale);
          context.moveTo(0, i * scale + 0.5); context.lineTo(SIZE * scale, i * scale + 0.5);
        }
        context.stroke();
        context.strokeStyle = 'rgba(54, 69, 79, 0.48)';
        for (const face of allFaces(model, outerLayerMode)) {
          if (face.layer === layer && visibleParts[face.part] && showLayers[face.layer]) context.strokeRect(face.x * scale + 0.5, face.y * scale + 0.5, face.width * scale, face.height * scale);
        }
      }
      const linked = latest.current.linkedHit;
      const hit = linked ?? hover.current;
      if (hit) {
        const current = latest.current;
        const size = linked ? 1 : toolSize(current.tool, current.brushSize);
        const type = !linked && current.tool === 'brush' ? current.brush?.type : 'square';
        const bounds = brushBounds(hit, size);
        if (type === 'circle' || type === 'dither') {
          const outline = brushOutline(hit, size, type);
          context.beginPath();
          for (const [x1, y1, x2, y2] of outline) {
            context.moveTo(x1 * scale, y1 * scale);
            context.lineTo(x2 * scale, y2 * scale);
          }
          context.strokeStyle = '#36454f'; context.lineWidth = 3; context.stroke();
          context.strokeStyle = '#ffffff'; context.lineWidth = 1; context.stroke();
          return;
        }
        context.strokeStyle = linked ? '#ffe19d' : '#ffffff';
        context.lineWidth = 2;
        context.strokeRect(bounds.x * scale + 1, bounds.y * scale + 1, bounds.width * scale - 2, bounds.height * scale - 2);
        context.strokeStyle = '#36454f';
        context.lineWidth = 1;
        context.strokeRect(bounds.x * scale + 0.5, bounds.y * scale + 0.5, bounds.width * scale - 1, bounds.height * scale - 1);
      }
    };
    const scheduleDraw = () => { if (!frame) frame = requestAnimationFrame(draw); };
    drawRef.current = scheduleDraw;
    draw();
    const unsubscribe = skin.subscribe(scheduleDraw);
    return () => { unsubscribe(); cancelAnimationFrame(frame); };
  }, [skin, model, outerLayerMode, layer, visibleParts, showLayers, grid, view.zoom]);
  useEffect(() => { drawRef.current(); }, [props.linkedHit]);
  useEffect(() => {
    const blur = () => { hoverPoint.current = null; cancelInteraction(); };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && latest.current.active) blur();
    };
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    return () => { window.removeEventListener('keydown', escape); window.removeEventListener('blur', blur); cancelInteraction(); };
  }, [cancelInteraction]);
  const pick = useCallback((x: number, y: number): PixelHit | null => {
    const current = latest.current;
    const face = current.showLayers[current.layer] ? faceAt(x, y, current.model, current.layer, current.visibleParts, current.outerLayerMode) : null;
    return face ? { x, y, face } : null;
  }, []);
  const center = useCallback((): Point2D => {
    const bounds = container.current!.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  }, []);
  const locate = useCallback((point: Point2D) => {
    const bounds = container.current!.getBoundingClientRect();
    const inside = point.x >= bounds.left && point.x < bounds.right && point.y >= bounds.top && point.y < bounds.bottom;
    const pixel = inside ? screenToTexture(point, center(), viewRef.current) : null;
    const hit = pixel ? pick(pixel.x, pixel.y) : null;
    hover.current = hit;
    previewHover(hit);
    if (hit) keyboardPixel.current = { x: hit.x, y: hit.y };
    latest.current.onHover(hit);
    drawRef.current();
    return hit;
  }, [center, pick, previewHover]);
  useEffect(() => {
    cancelInteraction();
    if (!active || interaction !== 'draw') hoverPoint.current = null;
    if (hoverPoint.current) locate(hoverPoint.current);
  }, [active, interaction, props.tool, props.color, props.shadingOpacity, props.brushSize, props.brush, props.symmetry, layer, model, outerLayerMode, visibleParts, showLayers, cancelInteraction, locate]);
  const paint = (hit: PixelHit | null) => {
    const picked = skin.paint(hit, props.tool, props.color, props.shadingOpacity, props.brushSize, props.symmetry, props.brush);
    if (picked) props.onPick(picked);
  };
  const pair = () => {
    const [a, b] = Array.from(pointers.current.values());
    return { distance: Math.hypot(b.x - a.x, b.y - a.y), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || event.button > 2) return;
    event.preventDefault();
    skin.clearHoverPreview('2d');
    if (event.pointerType === 'touch' || event.button !== 0) hoverPoint.current = null;
    if (keyboardLine.current) finishPaint();
    const point = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size > 1) {
      finishPaint();
      gesture.current = null;
      multiTouch.current = true;
      pinch.current = pair();
      clearHover();
      return;
    }
    if (multiTouch.current) return;
    canvas.current?.focus({ preventScroll: true });
    if (event.button !== 0 || interaction === 'pan') {
      finishPaint();
      gesture.current = { id: event.pointerId, type: event.button === 1 ? 'zoom' : 'pan' };
      clearHover();
      return;
    }
    if (event.pointerType === 'touch') {
      // Defer a tap until release so the second finger can start a gesture without painting.
      pendingTouch.current = { id: event.pointerId, point };
      return;
    }
    drawing.current = event.pointerId;
    paint(locate(point));
    if (props.tool === 'fill' || props.tool === 'picker') finishPaint();
  };
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!active) return;
    const point = { x: event.clientX, y: event.clientY };
    hoverPoint.current = event.pointerType === 'touch' ? null : point;
    const previous = pointers.current.get(event.pointerId);
    if (previous) pointers.current.set(event.pointerId, point);
    if (multiTouch.current) {
      if (pointers.current.size >= 2) {
        const next = pair(), before = pinch.current;
        if (before) applyView(pinchView(viewRef.current, center(), before, next));
        pinch.current = next;
      }
      return;
    }
    if (gesture.current?.id === event.pointerId && previous) {
      if (gesture.current.type === 'zoom') zoomBy(wheelZoomFactor({ deltaY: point.y - previous.y, deltaMode: 0, ctrlKey: false }));
      else applyView({ ...viewRef.current, offset: {
        x: viewRef.current.offset.x + point.x - previous.x,
        y: viewRef.current.offset.y + point.y - previous.y,
      } });
      return;
    }
    if (interaction !== 'draw') return;
    if (pendingTouch.current?.id === event.pointerId) {
      const start = pendingTouch.current.point;
      if (Math.hypot(point.x - start.x, point.y - start.y) < 5) return;
      pendingTouch.current = null;
      drawing.current = event.pointerId;
      paint(locate(start));
      if (props.tool === 'fill' || props.tool === 'picker') { finishPaint(); return; }
    }
    const hit = locate(point);
    if (event.pointerType === 'touch') skin.clearHoverPreview('2d');
    if (drawing.current === event.pointerId) paint(hit);
  };
  const finishPointer = (event: PointerEvent<HTMLDivElement>, commitTap = false) => {
    if (!pointers.current.has(event.pointerId)) return;
    if (commitTap && active && !multiTouch.current && pendingTouch.current?.id === event.pointerId) paint(locate(pendingTouch.current.point));
    if (commitTap && active && !multiTouch.current && drawing.current === event.pointerId) paint(locate({ x: event.clientX, y: event.clientY }));
    if (commitTap && props.tool === 'line') skin.commitLine();
    finishPaint();
    skin.clearHoverPreview('2d');
    if (!commitTap || event.pointerType === 'touch') clearHover();
    gesture.current = null;
    pinch.current = null;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) multiTouch.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLCanvasElement>) => {
    if (!active) return;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (interaction === 'pan') {
      if (delta[event.key]) {
        event.preventDefault();
        const [dx, dy] = delta[event.key];
        applyView({ ...viewRef.current, offset: { x: viewRef.current.offset.x + dx * 24, y: viewRef.current.offset.y + dy * 24 } });
      }
      return;
    }
    if (delta[event.key]) {
      event.preventDefault();
      const [dx, dy] = delta[event.key];
      keyboardPixel.current = {
        x: Math.max(0, Math.min(63, keyboardPixel.current.x + dx)),
        y: Math.max(0, Math.min(63, keyboardPixel.current.y + dy)),
      };
      hover.current = pick(keyboardPixel.current.x, keyboardPixel.current.y);
      previewHover(hover.current);
      if (keyboardLine.current) paint(hover.current);
      props.onHover(hover.current);
      drawRef.current();
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      const hit = pick(keyboardPixel.current.x, keyboardPixel.current.y);
      paint(hit);
      if (props.tool === 'line' && !keyboardLine.current) keyboardLine.current = !!hit;
      else {
        if (props.tool === 'line') skin.commitLine();
        finishPaint();
      }
    }
  };
  return <div ref={container} className={`viewer-2d ${interaction === 'pan' ? 'is-panning' : ''}`}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={event => finishPointer(event, true)}
    onPointerCancel={event => finishPointer(event)} onLostPointerCapture={event => finishPointer(event)}
    onPointerLeave={() => { hoverPoint.current = null; clearHover(); skin.breakLine(); }} onContextMenu={event => event.preventDefault()}>
    <div className="texture-sheet" style={{ width: SIZE * view.zoom, height: SIZE * view.zoom, transform: `translate(-50%, -50%) translate(${view.offset.x}px, ${view.offset.y}px)` }}>
      <div className="texture-ruler"><span>0</span><span>16</span><span>32</span><span>48</span><span>64 px</span></div>
      <canvas ref={canvas} data-testid="canvas-2d" tabIndex={0}
        aria-description={props.linkedHit ? `关联像素：${props.linkedHit.x}, ${props.linkedHit.y}` : undefined}
        aria-label={interaction === 'pan' ? '2D 皮肤画布，方向键平移' : props.tool === 'line' ? '2D 皮肤画布，空格确定起点和终点，方向键移动，Esc 取消' : '2D 皮肤画布，方向键移动，空格绘制'} className="texture-canvas"
        style={{ width: SIZE * view.zoom, height: SIZE * view.zoom }} onKeyDown={onKeyDown} onBlur={() => { if (keyboardLine.current) finishPaint(); }} />
    </div>
  </div>;
});
