import { useEffect, useState } from 'react';
import { Check, Layers2, Layers3 } from 'lucide-react';
import steveUrl from '../assets/skins/steve.png?inline';
import alexUrl from '../assets/skins/alex.png?inline';
import { createWhiteSkin } from '../editor/skin';
import type { Model, OuterLayerMode } from '../editor/skin';
import { readSkinFile } from '../storage/projects';
import { Modal } from './Modal';
import { SkinThumbnail } from './SkinThumbnail';

interface SkinPreset {
  name: string;
  model: Model;
  outerLayerMode: OuterLayerMode;
  pixels: Uint8ClampedArray;
}

const whitePreset: SkinPreset = { name: '全白', model: 'classic', outerLayerMode: 'full', pixels: createWhiteSkin() };
const texturePresets = [
  { name: 'Steve', model: 'classic', url: steveUrl },
  { name: 'Alex', model: 'slim', url: alexUrl },
] as const;

export function NewSkinDialog({ onClose, onCreate }: {
  onClose: () => void;
  onCreate: (skin: SkinPreset) => void;
}) {
  const [name, setName] = useState('');
  const [outerLayerMode, setOuterLayerMode] = useState<OuterLayerMode>('full');
  const [presets, setPresets] = useState<SkinPreset[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const selected = presets[selectedIndex];

  useEffect(() => {
    let cancelled = false;
    Promise.all(texturePresets.map(async ({ name, model, url }) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error('无法加载预设皮肤');
      return { name, model, outerLayerMode: 'full' as const, pixels: await readSkinFile(await response.blob()) };
    })).then(textures => {
      if (!cancelled) setPresets([whitePreset, ...textures]);
    }).catch(() => {
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, []);

  return <Modal title="添加皮肤" onClose={onClose}>
    <form className="new-skin-form" onSubmit={event => {
      event.preventDefault();
      if (selected) onCreate({ ...selected, outerLayerMode, name: name.trim() || selected.name });
    }}>
      <label className="new-skin-name">
        <span>皮肤名称</span>
        <input type="text" maxLength={48} autoComplete="off" value={name} placeholder={selected?.name} onChange={event => setName(event.target.value)} />
      </label>
      <fieldset className="skin-layer-options">
        <legend>皮肤层数</legend>
        <div className="skin-layer-grid">
          <label className="skin-layer-option">
            <input className="sr-only" type="radio" name="outer-layer-mode" value="full" checked={outerLayerMode === 'full'} onChange={() => setOuterLayerMode('full')} />
            <span className="skin-layer-card">
              <span className="skin-layer-icon full" aria-hidden="true"><Layers3 size={22} /></span>
              <span className="skin-layer-copy"><strong>双层皮肤</strong><small>头部、身体、手臂和腿部都有外层</small></span>
              <span className="skin-choice-mark" aria-hidden="true"><Check size={14} /></span>
            </span>
          </label>
          <label className="skin-layer-option">
            <input className="sr-only" type="radio" name="outer-layer-mode" value="head-only" checked={outerLayerMode === 'head-only'} onChange={() => setOuterLayerMode('head-only')} />
            <span className="skin-layer-card">
              <span className="skin-layer-icon head-only" aria-hidden="true"><Layers2 size={22} /></span>
              <span className="skin-layer-copy"><strong>单层皮肤</strong><small>只有头部有外层，适合经典外观</small></span>
              <span className="skin-choice-mark" aria-hidden="true"><Check size={14} /></span>
            </span>
          </label>
        </div>
      </fieldset>
      <fieldset className="skin-presets">
        <legend>预设皮肤</legend>
        {loadFailed ? <p role="alert">预设皮肤读取失败，请重试。</p> : presets.length === 0 ? <p role="status">正在加载预设皮肤…</p> : (
          <div className="skin-preset-grid">
            {presets.map((preset, index) => (
              <label className="skin-preset" key={preset.name}>
                <input className="sr-only" type="radio" name="skin-preset" checked={index === selectedIndex} onChange={() => setSelectedIndex(index)} />
                <span className="skin-preset-card">
                  <span className="skin-preset-preview"><SkinThumbnail pixels={preset.pixels} model={preset.model} outerLayerMode={outerLayerMode} /></span>
                  <span>{preset.name}</span>
                  <Check className="skin-preset-check" size={15} aria-hidden="true" />
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <div className="new-skin-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>取消</button>
        <button type="submit" className="button button-primary" disabled={!selected}>创建皮肤</button>
      </div>
    </form>
  </Modal>;
}
