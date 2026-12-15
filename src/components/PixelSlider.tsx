import type { CSSProperties, InputHTMLAttributes } from 'react';
import './pixelSlider.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max'> & {
  value: number;
  min: number;
  max: number;
};

export function PixelSlider({ value, min, max, className = '', style, ...props }: Props) {
  const position = max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  return <input {...props} type="range" min={min} max={max} value={value}
    className={`pixel-slider ${className}`}
    style={{ '--slider-position': position, ...style } as CSSProperties} />;
}
