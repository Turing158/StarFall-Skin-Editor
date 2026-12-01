import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import type { PaletteTool } from '../editor/skin';
import { ToolIcon } from './ToolIcon';

const SKIN_TONES = [
  { name: '瓷白', hex: '#F6E2D3' },
  { name: '浅桃', hex: '#F3D2BC' },
  { name: '暖米', hex: '#EAC3A3' },
  { name: '浅沙', hex: '#DDB892' },
  { name: '自然', hex: '#D5A080' },
  { name: '蜜桃', hex: '#C98E75' },
  { name: '暖棕', hex: '#BA8260' },
  { name: '古铜', hex: '#A66D4F' },
  { name: '焦糖', hex: '#915B3E' },
  { name: '深棕', hex: '#794C35' },
  { name: '可可', hex: '#603C2D' },
  { name: '乌木', hex: '#4B2F25' },
] as const;

const HAIR_TONES = [
  { name: '铂金', hex: '#EEE8DF' },
  { name: '银灰', hex: '#B7B7B7' },
  { name: '浅金', hex: '#E2BF74' },
  { name: '蜜金', hex: '#C69449' },
  { name: '姜橙', hex: '#B86835' },
  { name: '铜红', hex: '#9E4B30' },
  { name: '栗棕', hex: '#75452F' },
  { name: '自然棕', hex: '#5C3A2A' },
  { name: '灰棕', hex: '#655951' },
  { name: '深棕', hex: '#3B2924' },
  { name: '炭灰', hex: '#353238' },
  { name: '墨黑', hex: '#211C1A' },
] as const;

const PALETTES = {
  skin: { label: '肤色', tones: SKIN_TONES, lightToneCount: 7 },
  hair: { label: '发色', tones: HAIR_TONES, lightToneCount: 4 },
};

const TONE_TOOLS = [
  { id: 'skin', label: '肤色' },
  { id: 'hair', label: '发色' },
] as const;

interface Props {
  openPalette: PaletteTool | null;
  onPaletteOpenChange: (palette: PaletteTool | null) => void;
  colors: Record<PaletteTool, string>;
  onTone: (tool: PaletteTool, color: string) => void;
}

export function ToneTools({ openPalette, onPaletteOpenChange, colors, onTone }: Props) {
  const paletteButtons = useRef<Partial<Record<PaletteTool, HTMLButtonElement | null>>>({});
  const popup = useRef<HTMLDivElement>(null);
  const popupId = useId();
  const labelId = useId();
  const palette = openPalette ? PALETTES[openPalette] : null;
  const selectedColor = openPalette ? colors[openPalette].slice(0, 7).toUpperCase() : null;

  useLayoutEffect(() => {
    if (!openPalette) return;
    const element = popup.current!;
    const trigger = paletteButtons.current[openPalette]!;
    const position = () => {
      const anchor = trigger.getBoundingClientRect();
      const bounds = element.getBoundingClientRect();
      const mobile = window.innerWidth <= 720;
      const left = mobile ? anchor.left + anchor.width / 2 - bounds.width / 2 : anchor.right + 12;
      const top = mobile ? anchor.bottom + 10 : anchor.top;
      element.style.left = `${Math.max(12, Math.min(left, window.innerWidth - bounds.width - 12))}px`;
      element.style.top = `${Math.max(12, Math.min(top, window.innerHeight - bounds.height - 12))}px`;
    };
    position();
    const initialFocus = element.querySelector<HTMLElement>('[aria-pressed="true"]') ?? element.querySelector<HTMLElement>('input, .skin-tone');
    initialFocus?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [openPalette]);

  useEffect(() => {
    if (!openPalette) return;
    const trigger = paletteButtons.current[openPalette]!;
    const dismissOutside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(popup.current!) && !path.includes(trigger)) onPaletteOpenChange(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onPaletteOpenChange(null);
      trigger.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [openPalette, onPaletteOpenChange]);

  const close = () => {
    if (openPalette) paletteButtons.current[openPalette]?.focus({ preventScroll: true });
    onPaletteOpenChange(null);
  };

  return <>
    {TONE_TOOLS.map(({ id, label }) => <button
        key={id}
        ref={element => { paletteButtons.current[id] = element; }}
        type="button"
        className="tool-button"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={openPalette === id}
        aria-controls={openPalette === id ? popupId : undefined}
        title={`${label} · ${colors[id]}`}
        onClick={() => onPaletteOpenChange(openPalette === id ? null : id)}
      ><ToolIcon name={id} color={colors[id]} /><span>{label}</span></button>)}
    {openPalette && palette && createPortal(<div ref={popup} id={popupId} className="tone-popover" role="dialog" aria-labelledby={labelId}>
      <div className="tone-popover-heading">
        <h2 id={labelId}>{palette.label}</h2>
        <span>{palette.tones.length} 种预设</span>
        <button className="icon-button" type="button" aria-label={`关闭${palette.label}面板`} onClick={close}><X size={16} aria-hidden="true" /></button>
      </div>
      <p className="tone-description">选择{palette.label}，使用{palette.label}画笔绘制。</p>
      <div className="skin-tone-grid" role="group" aria-label={`${palette.label}预设`}>
        {palette.tones.map(({ name, hex }, index) => <button
          key={hex}
          type="button"
          className="skin-tone"
          aria-label={`${palette.label} ${name} ${hex}`}
          aria-pressed={selectedColor === hex}
          title={`${name} · ${hex}`}
          onClick={() => { onTone(openPalette, hex); close(); }}
        ><span className="skin-tone-swatch" style={{ backgroundColor: hex, color: index < palette.lightToneCount ? '#252525' : '#FFFFFF' }}>{selectedColor === hex && <Check size={17} aria-hidden="true" />}</span><span>{name}</span></button>)}
      </div>
    </div>, document.body)}
  </>;
}
