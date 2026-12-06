import { FlipHorizontal2 } from 'lucide-react';

interface Props {
  enabled: boolean;
  disabled: boolean;
  onToggle: () => void;
  onMirror: () => void;
}

export function SymmetryControls({ enabled, disabled, onToggle, onMirror }: Props) {
  return <div className="symmetry-controls">
    <button type="button" className="model-switch symmetry-toggle" role="switch" aria-label="对称绘制"
      aria-checked={enabled} title={`对称绘制：${enabled ? '已开启' : '已关闭'}`} disabled={disabled} onClick={onToggle}>
      <span className="model-switch-thumb" aria-hidden="true"><FlipHorizontal2 size={16} /></span>
      <span className="model-switch-label">对称绘制</span>
    </button>
    <button type="button" className="button button-secondary mirror-open" disabled={disabled} aria-haspopup="dialog" onClick={onMirror}>部位镜像…</button>
  </div>;
}
