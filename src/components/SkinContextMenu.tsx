import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownToLine, Copy, Pencil, Trash2 } from 'lucide-react';

interface Props {
  name: string;
  x: number;
  y: number;
  onClose: (restoreFocus?: boolean) => void;
  onEdit: () => void;
  onCopy: () => void;
  onExport: () => void;
  onDelete: () => void;
}

export function SkinContextMenu({ name, x, y, onClose, onEdit, onCopy, onExport, onDelete }: Props) {
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = menu.current!;
    const bounds = element.getBoundingClientRect();
    element.style.left = `${Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8))}px`;
    element.style.top = `${Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))}px`;
    element.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const outside = (event: Event) => {
      if (!menu.current?.contains(event.target as Node)) onClose(false);
    };
    const dismiss = () => onClose(true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [onClose]);

  const actions = [
    { label: '编辑', Icon: Pencil, run: onEdit },
    { label: '复制', Icon: Copy, run: onCopy },
    { label: '导出', Icon: ArrowDownToLine, run: onExport },
    { label: '删除', Icon: Trash2, run: onDelete },
  ];

  return createPortal(<div ref={menu} className="skin-context-menu" role="menu" aria-label={`${name}的操作`}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      event.stopPropagation();
      const items = Array.from(menu.current!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
      const index = items.indexOf(document.activeElement as HTMLButtonElement);
      let next: number;
      switch (event.key) {
        case 'ArrowDown': next = (index + 1) % items.length; break;
        case 'ArrowUp': next = (index - 1 + items.length) % items.length; break;
        case 'Home': next = 0; break;
        case 'End': next = items.length - 1; break;
        case 'Escape': event.preventDefault(); onClose(true); return;
        case 'Tab': onClose(true); return;
        default: return;
      }
      event.preventDefault();
      items[next].focus({ preventScroll: true });
    }}>
    {actions.map(({ label, Icon, run }) => <button key={label} type="button" role="menuitem" tabIndex={-1}
      className={`skin-context-action${label === '删除' ? ' is-danger' : ''}`}
      onPointerMove={event => { if (event.pointerType === 'mouse') event.currentTarget.focus({ preventScroll: true }); }}
      onClick={() => { onClose(true); run(); }}>
      <Icon size={16} aria-hidden="true" /><span>{label}</span>
    </button>)}
  </div>, document.body);
}
