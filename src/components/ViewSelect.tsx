import { PixelSelect } from './PixelSelect';

const VIEW_OPTIONS = [
  { value: 'perspective', label: '透视视角' },
  { value: 'front', label: '正面' },
  { value: 'back', label: '背面' },
  { value: 'left', label: '左侧' },
  { value: 'right', label: '右侧' },
] as const;

export type ViewPreset = (typeof VIEW_OPTIONS)[number]['value'];

export function ViewSelect({ value, onChange, label = '模型视角', disabled = false, compact = true }: {
  value: ViewPreset | 'custom';
  onChange: (value: ViewPreset) => void;
  label?: string;
  disabled?: boolean;
  compact?: boolean;
}) {
  return <PixelSelect value={value === 'custom' ? null : value} options={VIEW_OPTIONS} onChange={onChange}
    label={label} disabled={disabled} compact={compact} placement={compact ? 'up' : 'down'} fallbackLabel="自由视角" />;
}
