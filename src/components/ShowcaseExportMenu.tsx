import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownToLine, ChevronDown } from 'lucide-react';
import { SHOWCASE_BACKGROUNDS } from '../preview/background';
import type { ShowcaseBackgroundMode } from '../preview/background';

const sizes = [512, 1024, 2048];

export function ShowcaseExportMenu({ size, backgroundMode, active, disabled, exporting, onExport }: {
  size: number;
  active: boolean;
  backgroundMode: ShowcaseBackgroundMode;
  disabled: boolean;
  exporting: boolean;
  onExport: (size: number) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const infoId = useId();
  const [initialIndex, setInitialIndex] = useState<number | null>(null);
  const [previewSize, setPreviewSize] = useState(size);
  const expanded = !disabled && initialIndex !== null;

  useEffect(() => {
    if (disabled) setInitialIndex(null);
  }, [disabled]);

  useLayoutEffect(() => {
    if (!expanded) return;
    const element = popup.current!;
    const position = () => {
      const rect = trigger.current!.getBoundingClientRect();
      const below = Math.max(0, window.innerHeight - rect.bottom - 14);
      const above = Math.max(0, rect.top - 14);
      const height = element.scrollHeight;
      const openAbove = below < height && above > below;
      element.style.maxHeight = `${openAbove ? above : below}px`;
      element.style.left = `${Math.max(8, Math.min(rect.right - element.offsetWidth, window.innerWidth - element.offsetWidth - 8))}px`;
      element.style.top = `${Math.max(8, openAbove ? rect.top - Math.min(height, above) - 6 : rect.bottom + 6)}px`;
    };
    position();
    element.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[initialIndex!]?.focus({ preventScroll: true });
    const onScroll = (event: Event) => { if (!element.contains(event.target as Node)) position(); };
    window.addEventListener('resize', position);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', position);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [expanded, initialIndex]);

  useEffect(() => {
    if (!expanded) return;
    const outside = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(trigger.current!) && !path.includes(popup.current!)) setInitialIndex(null);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [expanded]);

  const open = (index: number) => {
    trigger.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    setPreviewSize(sizes[index]);
    setInitialIndex(index);
  };
  const close = () => {
    setInitialIndex(null);
    trigger.current?.focus({ preventScroll: true });
  };

  return <>
    <button ref={trigger} type="button" className="button canvas-export showcase-export-trigger mode-control" data-active={active} inert={!active} aria-hidden={!active}
      aria-label="导出展示图" title="导出展示图" aria-haspopup="menu" aria-expanded={expanded}
      aria-controls={expanded ? menuId : undefined} disabled={disabled}
      onClick={() => expanded ? close() : open(Math.max(0, sizes.indexOf(size)))}
      onKeyDown={event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        open(event.key === 'ArrowDown' ? 0 : sizes.length - 1);
      }}>
      <ArrowDownToLine size={16} aria-hidden="true" /><span>{exporting ? '正在导出…' : '导出'}</span><ChevronDown className="showcase-export-chevron" size={14} aria-hidden="true" />
    </button>
    {expanded && createPortal(<div ref={popup} className="showcase-export-menu">
      <p id={infoId} className="showcase-export-info"><span key={previewSize}>PNG · {previewSize} × {previewSize} · {SHOWCASE_BACKGROUNDS.find(option => option.value === backgroundMode)!.label}</span></p>
      <div id={menuId} role="menu" aria-label="展示图尺寸" aria-describedby={infoId}
        onKeyDown={event => {
          event.stopPropagation();
          const items = Array.from(popup.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
          const index = items.indexOf(document.activeElement as HTMLButtonElement);
          let next: number;
          switch (event.key) {
            case 'ArrowDown': next = (index + 1) % items.length; break;
            case 'ArrowUp': next = (index - 1 + items.length) % items.length; break;
            case 'Home': next = 0; break;
            case 'End': next = items.length - 1; break;
            case 'Escape': event.preventDefault(); close(); return;
            case 'Tab': close(); return;
            default: return;
          }
          event.preventDefault();
          items[next].focus();
        }}>
        {sizes.map(value => <button key={value} type="button" role="menuitem" tabIndex={-1}
          className="showcase-export-option"
          onPointerEnter={() => setPreviewSize(value)} onFocus={() => setPreviewSize(value)}
          onClick={() => { close(); onExport(value); }}>
          <span>{value} × {value} px</span>
        </button>)}
      </div>
    </div>, document.body)}
  </>;
}
