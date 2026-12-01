import { Fragment, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';
import type { PencilTool } from '../editor/skin';
import { ToolIcon } from './ToolIcon';

export const PENCIL_TOOLS = [
  { id: 'pencil', label: '铅笔', hint: '单像素绘制', key: 'B' },
  { id: 'brush', label: '笔刷', hint: '方形笔刷，自由绘制', key: 'Shift + B' },
  { id: 'line', label: '直线', hint: '拖动预览，松开落笔', key: 'L' },
] as const;

interface Props {
  tool: PencilTool;
  selected: boolean;
  color: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (tool: PencilTool) => void;
}

export function PencilTools({ tool, selected, color, open, onOpenChange, onChange }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const current = PENCIL_TOOLS.find(item => item.id === tool)!;

  useLayoutEffect(() => {
    if (!open) return;
    const element = popup.current!;
    const position = () => {
      const anchor = trigger.current!.getBoundingClientRect();
      const bounds = element.getBoundingClientRect();
      const mobile = window.innerWidth <= 720;
      element.style.left = `${Math.max(12, Math.min(mobile ? anchor.left : anchor.right + 12, window.innerWidth - bounds.width - 12))}px`;
      element.style.top = `${Math.max(12, Math.min(mobile ? anchor.bottom + 10 : anchor.top, window.innerHeight - bounds.height - 12))}px`;
    };
    position();
    element.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: Event) => {
      const path = event.composedPath();
      if (!path.includes(popup.current!) && !path.includes(trigger.current!)) onOpenChange(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      onOpenChange(false);
      trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open, onOpenChange]);

  const close = () => {
    onOpenChange(false);
    trigger.current?.focus({ preventScroll: true });
  };

  return <>
    <button ref={trigger} type="button" className={`tool-button pencil-tool-trigger ${selected ? 'selected' : ''}`}
      aria-label={`${current.label} (${current.key})`} aria-pressed={selected} aria-haspopup="dialog" aria-expanded={open}
      aria-controls={open ? id : undefined} title={`${current.label} · ${current.key} · 点击切换铅笔、笔刷或直线`}
      onClick={() => { onChange(tool); onOpenChange(!open); }}>
      <ToolIcon name={tool} color={color} /><span>{current.label}</span><ChevronDown size={12} aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={popup} id={id} className="tone-popover pencil-popover" role="dialog" aria-label="铅笔工具切换">
      <div className="tone-popover-heading"><h2>绘制方式</h2><button type="button" className="icon-button" aria-label="关闭绘制方式" onClick={close}><X size={16} aria-hidden="true" /></button></div>
      <div className="pencil-options" role="group" aria-label="绘制方式">
        {PENCIL_TOOLS.map(item => <button key={item.id} type="button" className={`tool-button pencil-option ${tool === item.id ? 'selected' : ''}`}
          aria-label={item.label} aria-keyshortcuts={item.key.replaceAll(' ', '')} aria-pressed={tool === item.id} onClick={() => { onChange(item.id); close(); }}>
          <ToolIcon name={item.id} color={color} />
          <span className="pencil-option-label">{item.label}</span>
          <span className="pencil-shortcut" aria-hidden="true">
            {item.key.split(' + ').map((key, index) => <Fragment key={key}>
              {index > 0 && <span className="pencil-shortcut-plus">+</span>}
              <kbd>{key}</kbd>
            </Fragment>)}
          </span>
          <small>{item.hint}</small>
        </button>)}
      </div>
    </div>, document.body)}
  </>;
}
