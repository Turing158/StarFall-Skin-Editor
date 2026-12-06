import type { CSSProperties } from 'react';
import { Check } from 'lucide-react';
import { normalizeColor } from '../editor/palette';
import { hexToRgba } from '../editor/skin';

interface Props {
  color: string;
  recent: string[];
  storageError: boolean;
  onSelect: (color: string) => void;
}

export function ColorPalette({ color, recent, storageError, onSelect }: Props) {
  if (!recent.length) return null;
  return <div className="color-palette">
    <div className="palette-colors" role="group" aria-label="最近颜色">
      {recent.map(value => {
        const opacity = Math.round(hexToRgba(value)[3] / 255 * 100);
        const label = `${value} · 不透明度 ${opacity}%`;
        const selected = normalizeColor(color) === value;
        return <button key={value} type="button" className="palette-swatch" style={{ '--swatch-color': value } as CSSProperties}
          aria-label={`选择颜色 ${label}`} title={label} aria-pressed={selected} onClick={() => onSelect(value)}>
          <span className="palette-swatch-fill" />
          {selected && <span className="palette-swatch-marker"><Check size={12} aria-hidden="true" /></span>}
        </button>;
      })}
    </div>
    {storageError && <p className="palette-storage-error" role="status">最近颜色暂时无法保存，刷新后可能丢失。</p>}
  </div>;
}
