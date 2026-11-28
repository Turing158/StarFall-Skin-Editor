import { useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import type { Tool } from '../editor/skin';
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

const TONE_TOOLS = [
  { id: 'skin', label: '肤色' },
  { id: 'shadow', label: '阴影' },
  { id: 'highlight', label: '高光' },
] as const;

interface Props {
  paletteOpen: boolean;
  onPaletteOpenChange: (open: boolean) => void;
  tool: Tool;
  drawing: boolean;
  color: string;
  onToolChange: (tool: Tool) => void;
  onSkinTone: (color: string) => void;
}

export function ToneTools({ paletteOpen, onPaletteOpenChange, tool, drawing, color, onToolChange, onSkinTone }: Props) {
  const skinButton = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const popupId = useId();
  const labelId = useId();

  useLayoutEffect(() => {
    if (!paletteOpen) return;
    const element = popup.current!;
    const trigger = skinButton.current!;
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
  }, [paletteOpen]);

  useEffect(() => {
    if (!paletteOpen) return;
    const dismissOutside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(popup.current!) && !path.includes(skinButton.current!)) onPaletteOpenChange(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onPaletteOpenChange(false);
      skinButton.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', escape);
    };
  }, [paletteOpen, onPaletteOpenChange]);

  const close = () => {
    skinButton.current?.focus({ preventScroll: true });
    onPaletteOpenChange(false);
  };

  return <>
    {TONE_TOOLS.map(({ id, label }) => <button
      key={id}
      ref={id === 'skin' ? skinButton : undefined}
      type="button"
      className={`tool-button ${id !== 'skin' && tool === id && drawing ? 'selected' : ''}`}
      aria-label={label}
      aria-pressed={id === 'skin' ? undefined : tool === id && drawing}
      aria-haspopup={id === 'skin' ? 'dialog' : undefined}
      aria-expanded={id === 'skin' ? paletteOpen : undefined}
      aria-controls={id === 'skin' && paletteOpen ? popupId : undefined}
      title={id === 'skin' ? `${label} · ${color}` : label}
      onClick={() => {
        if (id === 'skin') onPaletteOpenChange(!paletteOpen);
        else onToolChange(id);
      }}
    ><ToolIcon name={id} color={id === 'skin' ? color : undefined} /><span>{label}</span></button>)}
    {paletteOpen && createPortal(<div ref={popup} id={popupId} className="tone-popover" role="dialog" aria-labelledby={labelId}>
      <div className="tone-popover-heading">
        <h2 id={labelId}>肤色</h2>
        <span>12 种预设</span>
        <button className="icon-button" type="button" aria-label="关闭肤色面板" onClick={close}><X size={16} aria-hidden="true" /></button>
      </div>
      <p className="tone-description">选择肤色，使用肤色画笔绘制。</p>
      <div className="skin-tone-grid" role="group" aria-label="肤色预设">
        {SKIN_TONES.map(({ name, hex }, index) => <button
          key={hex}
          type="button"
          className="skin-tone"
          aria-label={`肤色 ${name} ${hex}`}
          aria-pressed={color.slice(0, 7).toUpperCase() === hex}
          title={`${name} · ${hex}`}
          onClick={() => { onSkinTone(hex); close(); }}
        ><span className="skin-tone-swatch" style={{ backgroundColor: hex, color: index < 7 ? '#252525' : '#FFFFFF' }}>{color.slice(0, 7).toUpperCase() === hex && <Check size={17} aria-hidden="true" />}</span><span>{name}</span></button>)}
      </div>
    </div>, document.body)}
  </>;
}
