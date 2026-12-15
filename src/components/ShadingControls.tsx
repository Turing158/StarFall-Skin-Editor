import { useId } from 'react';
import type { ShadingTool } from '../editor/skin';
import { MAX_SHADING_OPACITY, MIN_SHADING_OPACITY } from '../editor/shading';
import { ToolIcon } from './ToolIcon';
import { PixelSlider } from './PixelSlider';

interface Props {
  tool: ShadingTool;
  opacity: number;
  onChange: (tool: ShadingTool, opacity: number) => void;
}

export function ShadingControls({ tool, opacity, onChange }: Props) {
  const opacityId = useId();
  const descriptionId = useId();
  const label = tool === 'shadow' ? '阴影' : '高光';

  return <>
    <div className="section-heading"><h2><ToolIcon name={tool} />{label}</h2></div>
    <p id={descriptionId} className="tone-description">{tool === 'shadow' ? '叠加黑色，让已有颜色更深。' : '叠加白色，让已有颜色更亮。'}</p>
    <div className="tone-opacity-label"><label htmlFor={opacityId}>{label}不透明度</label><output htmlFor={opacityId}>{opacity}%</output></div>
    <PixelSlider id={opacityId} min={MIN_SHADING_OPACITY} max={MAX_SHADING_OPACITY} step={1} value={opacity} aria-valuetext={`${opacity}%`} aria-describedby={descriptionId} onChange={event => onChange(tool, Number(event.target.value))} />
    <div className="tone-opacity-limits"><span>{MIN_SHADING_OPACITY}% · 轻柔</span><span>{MAX_SHADING_OPACITY}% · 强烈</span></div>
  </>;
}
