import { useState } from 'react';
import { ArrowRight, FlipHorizontal2 } from 'lucide-react';
import { PART_LABELS, PARTS } from '../editor/skin';
import type { Layer, OuterLayerMode, Part } from '../editor/skin';
import { MIRROR_PART } from '../editor/symmetry';
import { Modal } from './Modal';
import { PixelSelect } from './PixelSelect';
import type { EditLocks } from '../editor/document';

interface Props {
  locks: EditLocks;
  initialPart: Part;
  layer: Layer;
  outerLayerMode: OuterLayerMode;
  onApply: (part: Part, scope: Layer | 'both') => void;
  onClose: () => void;
}

export function MirrorDialog({ locks, initialPart, layer, outerLayerMode, onApply, onClose }: Props) {
  const [part, setPart] = useState(initialPart);
  const [scope, setScope] = useState<'current' | 'both'>('current');
  const target = MIRROR_PART[part];
  const locked = locks.parts[target];
  const self = target === part;
  const missingLayer = scope === 'current' && layer === 'outer' && outerLayerMode === 'head-only' && part !== 'head';
  return <Modal title="部位镜像" onClose={onClose} className="mirror-modal">
    <form className="mirror-form" onSubmit={event => { event.preventDefault(); if (!locked && !missingLayer) onApply(part, scope === 'both' ? 'both' : layer); }}>
      <div className="mirror-field"><label htmlFor="mirror-part">来源部位</label>
        <PixelSelect id="mirror-part" label="来源部位" value={part} onChange={setPart}
          options={PARTS.map(value => ({ value, label: PART_LABELS[value] }))} />
      </div>
      <div className="mirror-field"><label htmlFor="mirror-scope">镜像范围</label>
        <PixelSelect<'current' | 'both'> id="mirror-scope" label="镜像范围" value={scope} onChange={setScope}
          options={[{ value: 'current', label: `当前层（${layer === 'base' ? '内层' : '外层'}）` }, { value: 'both', label: '内层与外层' }]} />
      </div>
      <div className="mirror-direction" aria-live="polite">
        <span>{PART_LABELS[part]}</span>
        {self ? <FlipHorizontal2 size={20} aria-hidden="true" /> : <ArrowRight size={20} aria-hidden="true" />}
        <span>{self ? '左右翻转' : PART_LABELS[target]}</span>
      </div>
      <p className="mirror-description" id="mirror-description">
        {locks.transparency ? '已锁定透明区域，仅复制颜色，保留目标像素的透明度。' : self ? '翻转此部位的所有面，保留透明度。' : `将所有面镜像复制到${PART_LABELS[target]}，覆盖目标图案与透明区域，保留来源。`}
        {' '}操作包含隐藏部位，可一次撤销。
        {outerLayerMode === 'head-only' && scope === 'both' && part !== 'head' && ' 此皮肤仅处理该部位的内层。'}
      </p>
      {locked && <p className="mirror-description" role="status">{PART_LABELS[target]}已锁定，请先解锁。</p>}
      {missingLayer && <p className="mirror-description" role="status">此皮肤的该部位没有外层，请选择内层与外层，或切换到内层后重试。</p>}
      <div className="mirror-actions">
        <button type="button" className="button button-secondary" onClick={onClose}>取消</button>
        <button type="submit" className="button" disabled={locked || missingLayer} aria-describedby="mirror-description">{self ? '翻转部位' : '镜像复制'}</button>
      </div>
    </form>
  </Modal>;
}
