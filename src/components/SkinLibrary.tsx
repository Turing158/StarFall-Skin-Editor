import { useCallback, useEffect, useState } from 'react';
import { ArrowUpFromLine, Check, Plus } from 'lucide-react';
import type { SavedSkin } from '../storage/projects';
import { SkinThumbnail } from './SkinThumbnail';
import { SkinContextMenu } from './SkinContextMenu';

export function SkinLibrary({ skins, currentId, open, disabled, onSelect, onEdit, onCopy, onExport, onDelete, onAdd, onImport }: {
  skins: SavedSkin[];
  currentId: string;
  open: boolean;
  disabled: boolean;
  onSelect: (skin: SavedSkin) => void;
  onEdit: (skin: SavedSkin) => void;
  onCopy: (skin: SavedSkin) => void;
  onExport: (skin: SavedSkin) => void;
  onDelete: (skin: SavedSkin) => void;
  onAdd: () => void;
  onImport: () => void;
}) {
  const [context, setContext] = useState<{ id: string; x: number; y: number; trigger: HTMLButtonElement } | null>(null);
  const target = skins.find(skin => skin.id === context?.id);
  const closeMenu = useCallback((restoreFocus = false) => {
    if (restoreFocus) context?.trigger.focus({ preventScroll: true });
    setContext(null);
  }, [context]);

  useEffect(() => { if (!open || disabled) setContext(null); }, [open, disabled]);

  const openMenu = (skin: SavedSkin, trigger: HTMLButtonElement, x?: number, y?: number) => {
    if (disabled) return;
    const bounds = trigger.getBoundingClientRect();
    trigger.focus({ preventScroll: true });
    setContext({ id: skin.id, trigger, x: x ?? bounds.left + 12, y: y ?? bounds.bottom });
  };

  return <section className="skin-library" id="skin-library" aria-label="已保存和导入的皮肤">
    <div className="skin-library-heading">
      <h2>皮肤列表 <span>{skins.length}</span></h2>
      <div className="skin-library-actions">
        <button className="icon-button" aria-label="添加皮肤" aria-haspopup="dialog" title="添加皮肤" disabled={disabled} onClick={onAdd}><Plus size={18} aria-hidden="true" /></button>
        <button className="icon-button" aria-label="导入皮肤到列表" title="导入皮肤" disabled={disabled} onClick={onImport}><ArrowUpFromLine size={17} aria-hidden="true" /></button>
      </div>
    </div>
    <p className="skin-library-description">点击切换皮肤，右键打开操作菜单。</p>
    <ul className="skin-list">
      {skins.map(skin => <li key={skin.id}>
        <button className={`skin-choice ${skin.id === currentId ? 'selected' : ''}`} aria-label={`选择皮肤：${skin.name}`} aria-pressed={skin.id === currentId}
          aria-haspopup="menu" aria-expanded={open && context?.id === skin.id} disabled={disabled} onClick={() => onSelect(skin)}
          onContextMenu={event => {
            event.preventDefault();
            openMenu(skin, event.currentTarget, event.clientX || undefined, event.clientY || undefined);
          }}
          onKeyDown={event => {
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
              event.preventDefault();
              openMenu(skin, event.currentTarget);
            }
          }}>
          <span className="skin-thumbnail-frame"><SkinThumbnail pixels={skin.pixels} model={skin.model} outerLayerMode={skin.outerLayerMode} /></span>
          <span className="skin-choice-info"><strong title={skin.name}>{skin.name}</strong><small>{skin.model === 'slim' ? '纤细 · 3 px' : '标准 · 4 px'}<span>{skin.outerLayerMode === 'head-only' ? '单层' : '双层'}</span><span>64 × 64</span></small></span>
          {skin.id === currentId && <span className="skin-current"><Check size={14} /><span>当前</span></span>}
        </button>
      </li>)}
    </ul>
    {open && !disabled && context && target && <SkinContextMenu key={target.id} name={target.name} x={context.x} y={context.y}
      onClose={closeMenu} onEdit={() => onEdit(target)} onCopy={() => onCopy(target)} onExport={() => onExport(target)} onDelete={() => onDelete(target)} />}
  </section>;
}
