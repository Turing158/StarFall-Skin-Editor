import { useId } from 'react';
import type { Model } from '../editor/skin';

interface ModelSwitchProps {
  model: Model;
  onChange: (model: Model) => void;
}

export function ModelSwitch({ model, onChange }: ModelSwitchProps) {
  const labelId = useId();
  const slim = model === 'slim';

  return <button
    type="button"
    className="model-switch"
    role="switch"
    aria-label="手臂模型：标准 / 纤细"
    aria-describedby={labelId}
    aria-checked={slim}
    title={`切换为${slim ? '标准' : '纤细'}手臂`}
    onClick={() => onChange(slim ? 'classic' : 'slim')}
  >
    <span className="model-switch-thumb" aria-hidden="true">
      <svg width="16" height="20" viewBox="0 0 8 10" fill="currentColor" shapeRendering="crispEdges">
        <rect x={slim ? 2.5 : 2} width={slim ? 3 : 4} height="4" opacity=".55" />
        <rect x={slim ? 2.5 : 2} y="4" width={slim ? 3 : 4} height="6" />
      </svg>
    </span>
    <span className="model-switch-label" id={labelId}>{slim ? '纤细' : '标准'}</span>
  </button>;
}
