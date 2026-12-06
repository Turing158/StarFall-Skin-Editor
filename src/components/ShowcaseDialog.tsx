import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { SkinDocument } from '../editor/document';
import { ACTIONS } from '../preview/poses';
import type { Action } from '../preview/poses';
import { ShowcaseScene } from '../preview/showcase';
import type { ShowcaseView } from '../preview/showcase';
import { Modal } from './Modal';
import '../preview/showcase.css';

export function ShowcaseDialog({ skin, onClose }: { skin: SkinDocument; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ShowcaseScene | null>(null);
  const mounted = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [exportError, setExportError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [action, setAction] = useState<Action>('stand');
  const [playing, setPlaying] = useState(false);
  const [phase, setPhase] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<ShowcaseView | 'custom'>('perspective');
  const [size, setSize] = useState(1024);
  const [transparent, setTransparent] = useState(true);
  const [background, setBackground] = useState('#3a453c');
  const [base, setBase] = useState(false);
  const [outer, setOuter] = useState(true);
  const snapshot = skin.getSnapshot();

  useEffect(() => {
    mounted.current = true;
    try {
      scene.current = new ShowcaseScene(host.current!, skin, {
        onPhase: setPhase,
        onOrbit: () => setView('custom'),
        onError: message => { setError(message); setPlaying(false); },
      });
      setReady(true);
    } catch {
      setError('当前浏览器无法启动 3D 预览，请开启硬件加速后重试。');
    }
    return () => { mounted.current = false; scene.current?.dispose(); scene.current = null; };
  }, [skin]);
  useEffect(() => { scene.current?.configure({ background: transparent ? null : background, base, outer }); }, [transparent, background, base, outer]);

  const changeAction = (next: Action) => {
    setAction(next); setPlaying(false); setExported(false);
    scene.current?.setAction(next);
  };
  const changeView = (next: ShowcaseView) => { setView(next); scene.current?.view(next); };
  const exportImage = async () => {
    if (!scene.current || exporting) return;
    setPlaying(false); setExporting(true); setExportError(''); setExported(false);
    try {
      const blob = await scene.current.exportPng(size);
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const name = snapshot.name.replace(/[/\\:*?"<>|]/g, '_') || 'my-skin';
      anchor.download = `${name}-展示图-${ACTIONS.find(item => item.id === action)!.label}-${size}.png`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExported(true);
    } catch (cause) {
      if (mounted.current) setExportError(cause instanceof Error ? cause.message : '展示图导出失败，请重试。');
    } finally { if (mounted.current) setExporting(false); }
  };
  const unavailable = !ready || !!error || exporting;

  return <Modal title="动作预览与展示图" onClose={onClose} className="showcase-modal">
    <div className="showcase-content">
      <div className="showcase-preview">
        <div className="showcase-caption"><span>{snapshot.name}</span><span>{snapshot.model === 'classic' ? '标准手臂' : '纤细手臂'}</span></div>
        <div className={`showcase-stage ${transparent ? 'is-transparent' : ''}`} ref={host} style={{ backgroundColor: transparent ? undefined : background }}>
          {error && <div className="canvas-error" role="alert"><p>{error}</p></div>}
        </div>
        <div className="showcase-camera">
          <label className="showcase-view-label"><span className="sr-only">展示视角</span><select aria-label="展示视角" value={view} disabled={unavailable} onChange={event => changeView(event.target.value as ShowcaseView)}>
            {view === 'custom' && <option value="custom" disabled>自由视角</option>}
            <option value="perspective">透视视角</option><option value="front">正面</option><option value="back">背面</option><option value="left">左侧</option><option value="right">右侧</option>
          </select></label>
          <button type="button" className="icon-button" aria-label="缩小展示模型" disabled={unavailable} onClick={() => scene.current?.zoom(1 / 1.15)}><Minus size={17} aria-hidden="true" /></button>
          <button type="button" className="icon-button" aria-label="放大展示模型" disabled={unavailable} onClick={() => scene.current?.zoom(1.15)}><Plus size={17} aria-hidden="true" /></button>
          <button type="button" className="icon-button" aria-label="重置展示视角" disabled={unavailable} onClick={() => changeView('perspective')}><RotateCcw size={17} aria-hidden="true" /></button>
        </div>
        <p className="showcase-hint">拖动旋转，滚轮或双指缩放。导出时定格当前动作与视角。</p>
      </div>
      <fieldset className="showcase-settings" disabled={unavailable}>
        <legend className="sr-only">动作与展示设置</legend>
        <div className="showcase-section">
          <h3>动作</h3>
          <div className="showcase-actions" role="group" aria-label="预设动作">{ACTIONS.map(item => <button key={item.id} type="button" className={`button ${action === item.id ? 'selected' : ''}`} aria-pressed={action === item.id} onClick={() => changeAction(item.id)}>{item.label}</button>)}</div>
          <div className="showcase-playback">
            <button type="button" className="button button-secondary" disabled={action === 'stand'} onClick={() => { scene.current?.play(!playing); setPlaying(!playing); }}>
              {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{playing ? '暂停动作' : '播放动作'}
            </button>
            <label><span className="sr-only">播放速度</span><select aria-label="播放速度" value={speed} disabled={action === 'stand'} onChange={event => { const next = Number(event.target.value); setSpeed(next); scene.current?.setSpeed(next); }}>
              {[0.5, 1, 1.5, 2].map(value => <option key={value} value={value}>{value}× 速度</option>)}
            </select></label>
          </div>
          <label className="showcase-progress"><span>动作进度 <output>{Math.round(phase * 100)}%</output></span>
            <input type="range" min="0" max="100" step="1" value={Math.round(phase * 100)} disabled={action === 'stand'} aria-label="动作进度" aria-valuetext={`${Math.round(phase * 100)}%`} onChange={event => { scene.current?.play(false); setPlaying(false); scene.current?.seek(Number(event.target.value) / 100); }} />
          </label>
        </div>
        <div className="showcase-section">
          <h3>画面</h3>
          <label className="showcase-check"><input type="checkbox" checked={outer} onChange={event => setOuter(event.target.checked)} />显示外层</label>
          <label className="showcase-check"><input type="checkbox" checked={base} onChange={event => setBase(event.target.checked)} />显示草方块底座</label>
          <label className="showcase-check"><input type="checkbox" checked={transparent} onChange={event => setTransparent(event.target.checked)} />透明背景</label>
          {!transparent && <label className="showcase-color">背景颜色<input type="color" value={background} onChange={event => setBackground(event.target.value)} /></label>}
        </div>
        <label className="showcase-size">展示图尺寸<select aria-label="展示图尺寸" value={size} onChange={event => { setSize(Number(event.target.value)); setExported(false); }}>
          {[512, 1024, 2048].map(value => <option key={value} value={value}>{value} × {value} px</option>)}
        </select></label>
      </fieldset>
    </div>
    <div className="showcase-footer">
      <div className="showcase-export-status">
        <p>PNG · {size} × {size} · {transparent ? '透明背景' : '纯色背景'}</p>
        <p className="showcase-hint">游戏用皮肤请使用编辑器中的「导出」。</p>
        {exportError && <p className="showcase-error" role="alert">{exportError}</p>}
        {exported && <p className="showcase-success" role="status">展示图已导出。</p>}
      </div>
      <button type="button" className="button button-primary" disabled={unavailable} onClick={() => void exportImage()}><ArrowDownToLine size={17} aria-hidden="true" />{exporting ? '正在导出…' : '导出展示图'}</button>
    </div>
  </Modal>;
}
