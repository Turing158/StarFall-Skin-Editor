import { useId } from 'react';
import { BRUSH_TYPES, MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '../editor/brush';
import type { BrushSettings } from '../editor/brush';
import type { PencilTool } from '../editor/skin';
import { PixelSlider } from './PixelSlider';
import { PixelSelect } from './PixelSelect';

interface Props {
  size: number;
  tool: Exclude<PencilTool, 'pencil'> | 'eraser';
  onChange: (size: number) => void;
  brush?: BrushSettings;
  onBrushChange?: (brush: BrushSettings) => void;
}

export function BrushControls({ size, tool, onChange, brush, onBrushChange }: Props) {
  const id = useId();
  const descriptionId = useId();
  const typeId = useId();
  const noiseId = useId();
  const label = tool === 'line' ? '直线宽度' : tool === 'eraser' ? '橡皮大小' : '笔刷大小';
  return <div className={`brush-controls${tool === 'eraser' ? ' eraser-controls' : ''}`}>
    <div className="tone-opacity-label"><label htmlFor={id}>{label}</label><output htmlFor={id}>{size} px</output></div>
    <PixelSlider id={id} min={MIN_BRUSH_SIZE} max={MAX_BRUSH_SIZE} step={1}
      value={size} aria-valuetext={`${size} 像素`} aria-describedby={tool === 'brush' ? undefined : descriptionId} onChange={event => onChange(Number(event.target.value))} />
    {tool === 'brush' && brush && onBrushChange ? <>
      <div className="brush-type-row"><label htmlFor={typeId}>笔刷类型</label>
        <PixelSelect id={typeId} label="笔刷类型" value={brush.type} options={BRUSH_TYPES} onChange={type => onBrushChange({ ...brush, type })} />
      </div>
      {brush.type === 'noise' && <div className="brush-noise-control">
        <div className="tone-opacity-label"><label htmlFor={noiseId}>噪点强度</label><output htmlFor={noiseId}>{brush.noise}%</output></div>
        <PixelSlider id={noiseId} min={1} max={100} step={1} value={brush.noise} aria-valuetext={`${brush.noise}%`} onChange={event => onBrushChange({ ...brush, noise: Number(event.target.value) })} />
      </div>}
    </> : tool !== 'brush' && <p id={descriptionId} className="tone-description">{tool === 'line' ? '在同一面内拖动绘制，Esc 取消。' : '方形橡皮，仅擦除当前面内的像素。'}</p>}
  </div>;
}
