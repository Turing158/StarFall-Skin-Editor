import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent } from 'react';
import { hexToRgba, withColorAlpha } from '../editor/skin';
import { PixelSlider } from './PixelSlider';

function toHsv(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s: max === 0 ? 0 : d / max, v: max };
}
function toHex(h: number, s: number, v: number) {
  const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
  const channels = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + channels.map(value => Math.round((value + m) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function ColorPicker({ color, onChange, onCommit }: { color: string; onChange: (color: string) => void; onCommit: (color: string) => void }) {
  const rgb = color.slice(0, 7);
  const alpha = hexToRgba(color)[3];
  const opacity = Math.round(alpha / 255 * 100);
  const opacityId = useId();
  const [hsv, setHsv] = useState(() => toHsv(color));
  const [draft, setDraft] = useState(rgb.toUpperCase());
  const [opacityDraft, setOpacityDraft] = useState(String(opacity));
  const ownColor = useRef(rgb);
  const pendingColor = useRef<string | null>(null);
  const nativeInput = useRef<HTMLInputElement>(null);
  const updateColor = (next: string) => { pendingColor.current = next; onChange(next); };
  const commitColor = () => {
    if (pendingColor.current !== null) onCommit(pendingColor.current);
    pendingColor.current = null;
  };
  useEffect(() => {
    const input = nativeInput.current!;
    // Native color dialogs emit input while previewing and change on acceptance.
    const commit = () => { onCommit(withColorAlpha(input.value, alpha)); pendingColor.current = null; };
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [alpha, onCommit]);
  useEffect(() => {
    setDraft(rgb.toUpperCase());
    if (ownColor.current !== rgb) {
      setHsv(toHsv(rgb));
      ownColor.current = rgb;
    }
  }, [rgb]);
  useEffect(() => setOpacityDraft(String(opacity)), [opacity]);
  const change = (next: typeof hsv) => {
    setHsv(next);
    ownColor.current = toHex(next.h, next.s, next.v);
    updateColor(withColorAlpha(ownColor.current, alpha));
  };
  const position = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    change({ ...hsv, s: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), v: 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) });
  };
  const commitHex = () => {
    const hex = draft.startsWith('#') ? draft : '#' + draft;
    if (/^#[0-9a-f]{6}$/i.test(hex) && hex.toUpperCase() !== rgb.toUpperCase()) updateColor(withColorAlpha(hex, alpha));
    else setDraft(rgb.toUpperCase());
  };
  const changeOpacity = (value: number) => {
    const next = Math.round(Math.max(0, Math.min(100, value)));
    setOpacityDraft(String(next));
    updateColor(withColorAlpha(rgb, Math.round(next / 100 * 255)));
  };
  const commitOpacity = () => {
    const value = Number(opacityDraft);
    if (opacityDraft.trim() && Number.isFinite(value)) {
      // Preserve an eyedropped alpha byte when its rounded percentage was not edited.
      if (value !== opacity) changeOpacity(value);
      else setOpacityDraft(String(opacity));
    } else setOpacityDraft(String(opacity));
  };
  return <div className="color-picker" onPointerUp={commitColor} onPointerCancel={commitColor} onLostPointerCapture={commitColor} onKeyUp={commitColor} onBlur={commitColor}>
    <div className="saturation-field" role="slider" tabIndex={0} aria-label="颜色饱和度与明度，左右调整饱和度，上下调整明度"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(hsv.s * 100)} aria-valuetext={`饱和度 ${Math.round(hsv.s * 100)}%，明度 ${Math.round(hsv.v * 100)}%`}
      style={{ '--hue': `hsl(${hsv.h} 100% 50%)` } as CSSProperties}
      onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); position(event); }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) position(event); }}
      onKeyDown={event => {
        if (!event.key.startsWith('Arrow')) return;
        event.preventDefault();
        change({ ...hsv, s: Math.max(0, Math.min(1, hsv.s + (event.key === 'ArrowRight' ? 0.02 : event.key === 'ArrowLeft' ? -0.02 : 0))), v: Math.max(0, Math.min(1, hsv.v + (event.key === 'ArrowUp' ? 0.02 : event.key === 'ArrowDown' ? -0.02 : 0))) });
      }}><span className="color-cursor" style={{ left: `calc(${hsv.s * 100}% - 6px)`, top: `calc(${(1 - hsv.v) * 100}% - 6px)`, backgroundColor: rgb }} /></div>
    <label className="sr-only" htmlFor={opacityId}>颜色不透明度</label>
    <PixelSlider id={opacityId} className="color-alpha-slider" min={0} max={100} step={1} value={opacity} aria-orientation="vertical" aria-valuetext={`${opacity}%`} title="不透明度" style={{ '--alpha-color': rgb } as CSSProperties} onChange={event => changeOpacity(Number(event.target.value))} />
    <PixelSlider className="hue-slider" min={0} max={359} value={Math.round(hsv.h)} aria-label="色相" onChange={event => change({ ...hsv, h: Number(event.target.value) })} />
    <div className="color-value"><label className="native-color" title="打开系统取色器"><input ref={nativeInput} type="color" value={rgb} aria-label="系统取色器" onChange={event => updateColor(withColorAlpha(event.target.value, alpha))} /><span style={{ '--swatch-color': color } as CSSProperties} /></label>
      <label className="hex-field"><span>HEX</span><input value={draft} aria-label="十六进制颜色" spellCheck={false} maxLength={7} onChange={event => setDraft(event.target.value)} onBlur={commitHex} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>
      <label className="color-opacity"><input type="number" min="0" max="100" step="1" inputMode="numeric" aria-label="颜色不透明度百分比" value={opacityDraft} onChange={event => setOpacityDraft(event.target.value)} onBlur={commitOpacity} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /><span>%</span></label>
    </div>
  </div>;
}
