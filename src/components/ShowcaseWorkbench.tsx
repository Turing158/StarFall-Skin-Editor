import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ImagePlus, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import type { SkinDocument } from '../editor/document';
import { ACTIONS } from '../preview/poses';
import type { Action } from '../preview/poses';
import { ShowcaseScene } from '../preview/showcase';
import type { ShowcaseView } from '../preview/showcase';
import { loadBackgroundImage, SHOWCASE_BACKGROUNDS } from '../preview/background';
import type { BackgroundImage, ShowcaseBackgroundMode } from '../preview/background';
import { ViewSelect } from './ViewSelect';
import { PixelSelect } from './PixelSelect';
import { PixelSlider } from './PixelSlider';
import { ShowcaseExportMenu } from './ShowcaseExportMenu';
import '../preview/showcase.css';

interface ShowcasePanels { actions: ReactNode; preview: ReactNode; settings: ReactNode; exportControl: ReactNode }

export function ShowcaseWorkbench({ skin, active, suspended, children }: {
  skin: SkinDocument;
  active: boolean;
  suspended: boolean;
  children: (panels: ShowcasePanels) => ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ShowcaseScene | null>(null);
  const mounted = useRef(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const imageRequest = useRef(0);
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
  const [backgroundMode, setBackgroundMode] = useState<ShowcaseBackgroundMode>('transparent');
  const [background, setBackground] = useState('#3a453c');
  const [backgroundImage, setBackgroundImage] = useState<BackgroundImage | null>(null);
  const [loadingImage, setLoadingImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const [base, setBase] = useState(true);
  const [outer, setOuter] = useState(true);
  const snapshot = skin.getSnapshot();

  useEffect(() => {
    mounted.current = true;
    imageRequest.current++;
    return () => { mounted.current = false; scene.current?.dispose(); scene.current = null; };
  }, []);
  useEffect(() => () => { if (backgroundImage) URL.revokeObjectURL(backgroundImage.url); }, [backgroundImage]);
  useEffect(() => {
    if (!active) {
      scene.current?.setActive(false);
      setPlaying(false);
      return;
    }
    try {
      if (!scene.current) {
        scene.current = new ShowcaseScene(host.current!, skin, {
          onPhase: setPhase,
          onOrbit: () => setView('custom'),
          onError: message => { setError(message); setPlaying(false); },
        });
        setAction('stand'); setView('perspective'); setSpeed(1);
      } else scene.current.updateSkin(skin);
      scene.current.setActive(true);
      setReady(true); setError(''); setExported(false);
    } catch {
      setError('当前浏览器无法启动 3D 预览，请开启硬件加速后重试。');
    }
  }, [active, skin]);
  useEffect(() => {
    // Re-entering preview recreates a lost WebGL context without losing settings.
    if (!active && error) { scene.current?.dispose(); scene.current = null; setReady(false); }
  }, [active, error]);
  useEffect(() => {
    scene.current?.setActive(active && !suspended);
    if (!active || suspended) setPlaying(false);
  }, [active, suspended]);
  useEffect(() => {
    scene.current?.configure({
      background: backgroundMode === 'solid' ? background : null,
      backgroundImage: backgroundMode === 'image' ? backgroundImage?.image : null,
      base, outer,
    });
  }, [active, backgroundMode, background, backgroundImage, base, outer]);

  const selectBackgroundImage = async (file: File) => {
    const request = ++imageRequest.current;
    setLoadingImage(true); setImageError(''); setExported(false);
    try {
      const next = await loadBackgroundImage(file);
      if (!mounted.current || request !== imageRequest.current) { URL.revokeObjectURL(next.url); return; }
      setBackgroundImage(next);
    } catch (cause) {
      if (mounted.current && request === imageRequest.current) setImageError(cause instanceof Error ? cause.message : '背景图片加载失败，请重试。');
    } finally {
      if (mounted.current && request === imageRequest.current) setLoadingImage(false);
    }
  };

  const changeAction = (next: Action) => {
    setAction(next); setPlaying(false); setExported(false);
    scene.current?.setAction(next);
  };
  const changeView = (next: ShowcaseView) => { setView(next); scene.current?.view(next); };
  const missingBackground = backgroundMode === 'image' && (!backgroundImage || loadingImage);
  const exportImage = async (exportSize: number) => {
    if (!scene.current || !active || suspended || !ready || error || exporting || missingBackground) return;
    setSize(exportSize);
    setPlaying(false); setExporting(true); setExportError(''); setExported(false);
    try {
      const blob = await scene.current.exportPng(exportSize);
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const name = snapshot.name.replace(/[/\\:*?"<>|]/g, '_') || 'my-skin';
      anchor.download = `${name}-展示图-${ACTIONS.find(item => item.id === action)!.label}-${exportSize}.png`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExported(true);
    } catch (cause) {
      if (mounted.current) setExportError(cause instanceof Error ? cause.message : '展示图导出失败，请重试。');
    } finally { if (mounted.current) setExporting(false); }
  };
  const unavailable = !ready || !!error || exporting;

  return children({
    exportControl: <ShowcaseExportMenu size={size} backgroundMode={backgroundMode} active={active} disabled={unavailable || suspended || !active || missingBackground} exporting={exporting} onExport={next => void exportImage(next)} />,
    actions: <fieldset className="showcase-action-panel" disabled={unavailable}>
      <legend className="sr-only">预设动作</legend>
      <h2>动作</h2>
      <div className="showcase-actions" role="group" aria-label="预设动作">{ACTIONS.map(item => <button key={item.id} type="button" className={`button ${action === item.id ? 'selected' : ''}`} aria-pressed={action === item.id} onClick={() => changeAction(item.id)}>{item.label}</button>)}</div>
    </fieldset>,
    preview: <div className="showcase-preview mode-panel" data-active={active} inert={!active} aria-hidden={!active}>
      {exportError && <p className="showcase-export-status showcase-error" role="alert">{exportError}</p>}
      {exported && <p className="showcase-export-status showcase-success" role="status">展示图已导出。</p>}
      <div className="showcase-stage" ref={host} style={{
        backgroundColor: backgroundMode === 'solid' ? background : undefined,
        backgroundImage: backgroundMode === 'image' && backgroundImage ? `url("${backgroundImage.url}")` : undefined,
      }}>
        {error && <div className="canvas-error" role="alert"><p>{error}</p></div>}
      </div>
    </div>,
    settings: <fieldset className="showcase-settings" disabled={unavailable}>
      <legend className="sr-only">动作与展示设置</legend>
      <div className="showcase-section">
        <h3>视角</h3>
        <div className="showcase-camera">
          <ViewSelect value={view} onChange={changeView} label="展示视角" disabled={unavailable} compact={false} />
          <button type="button" className="icon-button" aria-label="缩小展示模型" onClick={() => scene.current?.zoom(1 / 1.15)}><Minus size={17} aria-hidden="true" /></button>
          <button type="button" className="icon-button" aria-label="放大展示模型" onClick={() => scene.current?.zoom(1.15)}><Plus size={17} aria-hidden="true" /></button>
          <button type="button" className="icon-button" aria-label="重置展示视角" onClick={() => changeView('perspective')}><RotateCcw size={17} aria-hidden="true" /></button>
        </div>
      </div>
      <div className="showcase-section">
        <h3>播放设置</h3>
        <div className="showcase-playback">
          <button type="button" className="button button-secondary" disabled={action === 'stand'} onClick={() => { scene.current?.play(!playing); setPlaying(!playing); }}>
            {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}{playing ? '暂停动作' : '播放动作'}
          </button>
          <PixelSelect label="播放速度" value={speed} disabled={unavailable || action === 'stand'}
            options={[0.5, 1, 1.5, 2].map(value => ({ value, label: `${value}× 速度` }))}
            onChange={next => { setSpeed(next); scene.current?.setSpeed(next); }} />
        </div>
        <label className="showcase-progress"><span>动作进度 <output>{Math.round(phase * 100)}%</output></span>
          <PixelSlider min={0} max={100} step={1} value={Math.round(phase * 100)} disabled={action === 'stand'} aria-label="动作进度" aria-valuetext={`${Math.round(phase * 100)}%`} onChange={event => { scene.current?.play(false); setPlaying(false); scene.current?.seek(Number(event.target.value) / 100); }} />
        </label>
      </div>
      <div className="showcase-section">
        <h3>画面</h3>
        <button type="button" className="showcase-check" aria-pressed={outer} onClick={() => setOuter(current => !current)}>显示外层</button>
        <button type="button" className="showcase-check" aria-pressed={base} onClick={() => setBase(current => !current)}>显示草方块底座</button>
        <div className="showcase-background">
          <PixelSelect label="背景类型" value={backgroundMode} options={SHOWCASE_BACKGROUNDS} disabled={unavailable}
            onChange={next => { setBackgroundMode(next); setExported(false); setExportError(''); }} />
          {backgroundMode === 'solid' && <label className="showcase-color">背景颜色<input type="color" value={background} onChange={event => { setBackground(event.target.value); setExported(false); }} /></label>}
          {backgroundMode === 'image' && <div className="showcase-image-settings">
            <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp" aria-label="背景图片" hidden disabled={loadingImage}
              onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void selectBackgroundImage(file); }} />
            <button type="button" className="button button-secondary" disabled={loadingImage} onClick={() => imageInput.current?.click()}>
              <ImagePlus size={16} aria-hidden="true" />{loadingImage ? '正在读取…' : backgroundImage ? '更换图片' : '选择图片'}
            </button>
            <p className="showcase-image-name" role="status">{backgroundImage?.name ?? '请选择一张背景图片。'}</p>
            <p className="showcase-image-hint">PNG / JPG / WebP · 居中裁切铺满</p>
            {imageError && <p className="showcase-image-error showcase-error" role="alert">{imageError}</p>}
          </div>}
        </div>
      </div>
    </fieldset>,
  });
}
