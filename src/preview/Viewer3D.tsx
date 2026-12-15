import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Box } from 'lucide-react';
import type { SkinDocument } from '../editor/document';
import type { PixelHit } from '../editor/skin';
import { SkinScene } from './scene';
import type { SceneCallbacks, SceneSettings } from './scene';

export interface ViewerHandle {
  reset: () => void;
  zoom: (factor: number) => void;
  view: (view: 'front' | 'back' | 'left' | 'right') => void;
}
interface Props { document: SkinDocument; settings: SceneSettings; callbacks: SceneCallbacks; linkedHit?: PixelHit | null }

export const Viewer3D = forwardRef<ViewerHandle, Props>(function Viewer3D({ document, settings, callbacks, linkedHit }, ref) {
  const container = useRef<HTMLDivElement>(null);
  const scene = useRef<SkinScene | null>(null);
  const latest = useRef({ settings, callbacks });
  latest.current = { settings, callbacks };
  const [error, setError] = useState('');
  useImperativeHandle(ref, () => ({
    reset: () => scene.current?.reset(),
    zoom: factor => scene.current?.zoom(factor),
    view: view => scene.current?.view(view),
  }), []);
  useEffect(() => {
    try {
      scene.current = new SkinScene(container.current!, document, latest.current.settings, {
        onPick: color => latest.current.callbacks.onPick(color),
        onHover: hit => latest.current.callbacks.onHover(hit),
        onOrbit: () => latest.current.callbacks.onOrbit(),
        onError: message => { setError(message); latest.current.callbacks.onError(message); },
      });
    } catch {
      setError('当前浏览器无法启动 3D 画布，请使用 2D 模式继续编辑，或开启浏览器硬件加速。');
    }
    return () => { scene.current?.dispose(); scene.current = null; };
  }, [document]);
  useEffect(() => { scene.current?.update(settings); }, [settings]);
  useEffect(() => { scene.current?.setLinkedHit(linkedHit ?? null); }, [linkedHit]);
  return <div className="viewer-3d" ref={container}>
    {error && <div className="canvas-error" role="alert"><Box size={32} /><p>{error}</p></div>}
  </div>;
});
