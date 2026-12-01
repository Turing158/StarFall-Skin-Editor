import { useId } from 'react';
import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '../editor/brush';
import type { PencilTool } from '../editor/skin';

export function BrushControls({ size, tool, onChange }: { size: number; tool: Exclude<PencilTool, 'pencil'> | 'eraser'; onChange: (size: number) => void }) {
  const id = useId();
  const descriptionId = useId();
  const label = tool === 'line' ? '直线宽度' : tool === 'eraser' ? '橡皮大小' : '笔刷大小';
  return <div className={`brush-controls${tool === 'eraser' ? ' eraser-controls' : ''}`}>
    <div className="tone-opacity-label"><label htmlFor={id}>{label}</label><output htmlFor={id}>{size} px</output></div>
    <input id={id} type="range" className="tone-opacity-slider" min={MIN_BRUSH_SIZE} max={MAX_BRUSH_SIZE} step={1}
      value={size} aria-valuetext={`${size} 像素`} aria-describedby={descriptionId} onChange={event => onChange(Number(event.target.value))} />
    <p id={descriptionId} className="tone-description">{tool === 'line' ? '在同一面内拖动绘制，Esc 取消。' : tool === 'eraser' ? '方形橡皮，仅擦除当前面内的像素。' : '方形笔刷，仅绘制当前面内的像素。'}</p>
  </div>;
}
