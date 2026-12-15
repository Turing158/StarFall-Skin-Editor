import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react';
import type { Mode } from '../editor/skin';
import { MAX_2D_ZOOM, MIN_2D_ZOOM } from '../editor/view2d';
import { ViewSelect } from './ViewSelect';
import type { ViewPreset } from './ViewSelect';

interface Props {
  mode: Mode;
  zoom: number;
  baseZoom?: number;
  viewPreset: ViewPreset;
  onZoom: (direction: number) => void;
  onReset: () => void;
  onViewChange: (preset: ViewPreset) => void;
}

export function EditorViewControls({ mode, zoom, baseZoom = 6, viewPreset, onZoom, onReset, onViewChange }: Props) {
  return <div className="stage-bottom" role="group" aria-label={`${mode === '2d' ? '2D' : '3D'} 视图控制`}>
    <div className="axis-indicator" aria-hidden="true"><span className="axis-y">Y</span><span className="axis-z">Z</span><span className="axis-x">X</span><svg viewBox="0 0 48 48"><path d="M24 27V8m0 19L8 36m16-9 16 9" /></svg></div>
    <div className="view-controls">
      <button className="icon-button" aria-label="缩小" onClick={() => onZoom(-1)} disabled={mode === '2d' && zoom <= MIN_2D_ZOOM}><Minus size={16} /></button>
      <button className="view-reset" onClick={onReset} title="重置视角">{mode === '3d' ? <><Maximize size={14} /><span>适应画布</span></> : `${Math.round(zoom / baseZoom * 100)}%`}</button>
      <button className="icon-button" aria-label="放大" onClick={() => onZoom(1)} disabled={mode === '2d' && zoom >= MAX_2D_ZOOM}><Plus size={16} /></button>
      <span className="controls-divider" />
      <button className="icon-button" aria-label="重置视角" title="重置视角" onClick={onReset}><RotateCcw size={15} /></button>
    </div>
    {mode === '3d' ? <ViewSelect value={viewPreset} onChange={onViewChange} /> : <span className="texture-label">PNG TEXTURE</span>}
  </div>;
}
