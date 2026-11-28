import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { SkinDocument } from './document';
import { allFaces, faceAt, SIZE } from './skin';
import type { Layer, Model, OuterLayerMode, Part, PixelHit, Tool } from './skin';
import { clampZoom, fitTextureZoom, pinchView, screenToTexture, wheelZoomFactor } from './view2d';
import type { Pinch2D, Point2D, View2D } from './view2d';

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
  layer: Layer;
  visibleParts: Record<Part, boolean>;
  showLayers: Record<Layer, boolean>;
  grid: boolean;
  interaction: 'draw' | 'pan';
  active: boolean;
  onZoomChange: (zoom: number) => void;
  onPick: (color: string) => void;
  onHover: (hit: PixelHit | null) => void;
}

export const Editor2D = forwardRef<Editor2DHandle, Props>(function Editor2D(props, ref) {
  const { document: skin, model, outerLayerMode, layer, visibleParts, showLayers, grid, active, interaction, onZoomChange } = props;
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View2D>({ zoom: 6, offset: { x: 0, y: 0 } });
  const viewRef = useRef(view);
  const initialized = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const drawing = useRef<number | null>(null);
  const pendingTouch = useRef<{ id: number; point: Point2D } | null>(null);
  const pointers = useRef(new Map<number, Point2D>());
  const gesture = useRef<{ id: number; type: 'pan' | 'zoom' } | null>(null);
  const multiTouch = useRef(false);
  const pinch = useRef<Pinch2D | null>(null);
  const hover = useRef<PixelHit | null>(null);
  const keyboardPixel = useRef({ x: 8, y: 8 });
  const drawRef = useRef<() => void>(() => {});
  const clearHover = useCallback(() => {
    hover.current = null;
    latest.current.onHover(null);
    drawRef.current();
  }, []);
  const finishPaint = useCallback(() => {
    drawing.current = null;
    pendingTouch.current = null;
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
    applyView({ zoom: fitTextureZoom(element.clientWidth, element.clientHeight), offset: { x: 0, y: 0 } });
  }, [cancelInteraction, applyView]);
  useImperativeHandle(ref, () => ({ reset, zoom: zoomBy }), [reset, zoomBy]);
  useEffect(() => { onZoomChange(view.zoom); }, [onZoomChange, view.zoom]);
  useEffect(() => {
    const element = container.current!;
    const observer = new ResizeObserver(() => {
      if (!initialized.current && element.clientWidth && element.clientHeight) reset();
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
      context.drawImage(skin.getCanvas(), 0, 0, element.width, element.height);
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
      const hit = hover.current;
      if (hit) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 2;
        context.strokeRect(hit.x * scale + 1, hit.y * scale + 1, scale - 2, scale - 2);
        context.strokeStyle = '#36454f';
        context.lineWidth = 1;
        context.strokeRect(hit.x * scale + 0.5, hit.y * scale + 0.5, scale - 1, scale - 1);
      }
    };
    const scheduleDraw = () => { if (!frame) frame = requestAnimationFrame(draw); };
    drawRef.current = scheduleDraw;
    draw();
    const unsubscribe = skin.subscribe(scheduleDraw);
    return () => { unsubscribe(); cancelAnimationFrame(frame); };
  }, [skin, model, outerLayerMode, layer, visibleParts, showLayers, grid, view.zoom]);
  useEffect(() => {
    cancelInteraction();
  }, [active, interaction, props.tool, props.color, props.shadingOpacity, layer, model, outerLayerMode, visibleParts, showLayers, cancelInteraction]);
  useEffect(() => {
    window.addEventListener('blur', cancelInteraction);
    return () => { window.removeEventListener('blur', cancelInteraction); cancelInteraction(); };
  }, [cancelInteraction]);
  const pick = (x: number, y: number): PixelHit | null => {
    const face = showLayers[layer] ? faceAt(x, y, model, layer, visibleParts, outerLayerMode) : null;
    return face ? { x, y, face } : null;
  };
  const center = (): Point2D => {
    const bounds = container.current!.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
  };
  const locate = (point: Point2D) => {
    const bounds = container.current!.getBoundingClientRect();
    const inside = point.x >= bounds.left && point.x < bounds.right && point.y >= bounds.top && point.y < bounds.bottom;
    const pixel = inside ? screenToTexture(point, center(), viewRef.current) : null;
    const hit = pixel ? pick(pixel.x, pixel.y) : null;
    hover.current = hit;
    if (hit) keyboardPixel.current = { x: hit.x, y: hit.y };
    props.onHover(hit);
    drawRef.current();
    return hit;
  };
  const paint = (hit: PixelHit | null) => {
    const picked = skin.paint(hit, props.tool, props.color, props.shadingOpacity);
    if (picked) props.onPick(picked);
  };
  const pair = () => {
    const [a, b] = Array.from(pointers.current.values());
    return { distance: Math.hypot(b.x - a.x, b.y - a.y), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!active || event.button > 2) return;
    event.preventDefault();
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
    if (drawing.current === event.pointerId) paint(hit);
  };
  const finishPointer = (event: PointerEvent<HTMLDivElement>, commitTap = false) => {
    if (!pointers.current.has(event.pointerId)) return;
    if (commitTap && active && !multiTouch.current && pendingTouch.current?.id === event.pointerId) paint(locate(pendingTouch.current.point));
    finishPaint();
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
      props.onHover(hover.current);
      drawRef.current();
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      paint(pick(keyboardPixel.current.x, keyboardPixel.current.y));
      skin.endStroke();
    }
  };
  return <div ref={container} className={`viewer-2d ${interaction === 'pan' ? 'is-panning' : ''}`}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={event => finishPointer(event, true)}
    onPointerCancel={event => finishPointer(event)} onLostPointerCapture={event => finishPointer(event)}
    onPointerLeave={() => { clearHover(); skin.breakLine(); }} onContextMenu={event => event.preventDefault()}>
    <div className="texture-sheet" style={{ width: SIZE * view.zoom, height: SIZE * view.zoom, transform: `translate(-50%, -50%) translate(${view.offset.x}px, ${view.offset.y}px)` }}>
      <div className="texture-ruler"><span>0</span><span>16</span><span>32</span><span>48</span><span>64 px</span></div>
      <canvas ref={canvas} data-testid="canvas-2d" tabIndex={0}
        aria-label={interaction === 'pan' ? '2D 皮肤画布，方向键平移' : '2D 皮肤画布，方向键移动，空格绘制'} className="texture-canvas"
        style={{ width: SIZE * view.zoom, height: SIZE * view.zoom }} onKeyDown={onKeyDown} />
    </div>
  </div>;
});
