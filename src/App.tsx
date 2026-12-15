import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowDownToLine, Box, Check, CheckCheck, ChevronLeft, CircleHelp,
  Eye, EyeOff, Film, Grid2X2, Keyboard, Lock, LockOpen, ScrollText,
  Columns2, Menu, MousePointer2, Pencil,
  Redo2, ShieldCheck, Undo2, X,
} from 'lucide-react';
import { SkinDocument } from './editor/document';
import { Editor2D } from './editor/Editor2D';
import type { Editor2DHandle } from './editor/Editor2D';
import { createWhiteSkin, FACE_LABELS, hexToRgba, PART_LABELS, PARTS, withColorAlpha } from './editor/skin';
import type { ColorTool, Layer, Mode, PaletteTool, Part, PencilTool, PixelHit, ShadingTool, Tool } from './editor/skin';
import { clampShadingOpacity, DEFAULT_SHADING_OPACITY } from './editor/shading';
import { Viewer3D } from './preview/Viewer3D';
import type { ViewerHandle } from './preview/Viewer3D';
import { ColorPicker } from './components/ColorPicker';
import { ColorPalette } from './components/ColorPalette';
import { useColorLibrary } from './storage/useColorLibrary';
import { ModelSwitch } from './components/ModelSwitch';
import { ToolIcon } from './components/ToolIcon';
import { PencilTools, PENCIL_TOOLS } from './components/PencilTools';
import { BrushControls } from './components/BrushControls';
import { clampBrushSize, DEFAULT_BRUSH } from './editor/brush';
import { ToneTools } from './components/ToneTools';
import { ShadingControls } from './components/ShadingControls';
import { SymmetryControls } from './components/SymmetryControls';
import { MirrorDialog } from './components/MirrorDialog';
import { ShowcaseWorkbench } from './components/ShowcaseWorkbench';
import { Modal } from './components/Modal';
import { ChangelogDialog } from './components/ChangelogDialog';
import { NewSkinDialog } from './components/NewSkinDialog';
import { SkinLibrary } from './components/SkinLibrary';
import { SkinThumbnail } from './components/SkinThumbnail';
import { EditorViewControls } from './components/EditorViewControls';
import type { ViewPreset } from './components/ViewSelect';
import { deleteProject, loadWorkspace, readSkinFile, saveProject } from './storage/projects';
import type { SavedSkin } from './storage/projects';
import { createSkinId } from './storage/skinId';
import brandIcon from './assets/sfmcl-t.png';
import { version } from '../package.json';

const TOOLS = [
  { id: 'pencil', label: '铅笔', key: 'B' },
  { id: 'eraser', label: '橡皮', key: 'E' },
  { id: 'fill', label: '填充', key: 'G' },
  { id: 'picker', label: '取色', key: 'I' },
  { id: 'shadow', label: '阴影', key: 'S' },
  { id: 'highlight', label: '高光', key: 'D' },
] as const;
const SHORTCUTS = [
  ...TOOLS,
  { label: '笔刷', key: 'Shift + B' },
  { label: '直线', key: 'L' },
  { label: '取消直线预览', key: 'Esc' },
  { label: '撤销', key: 'Ctrl / ⌘ + Z' },
  { label: '重做', key: 'Ctrl / ⌘ + Shift + Z' },
  { label: '导出 PNG', key: 'Ctrl / ⌘ + S' },
  { label: '切换视角操作', key: 'H' },
  { label: '切换 2D / 3D / 同屏', key: '1 / 2 / 3' },
  { label: '打开快捷键表', key: '?' },
  { label: '2D 移动绘制位置 / 平移', key: '方向键' },
  { label: '2D 应用当前工具', key: '空格 / Enter' },
];
const allVisible = Object.fromEntries(PARTS.map(part => [part, true])) as Record<Part, boolean>;
const COLOR_TOOL_LABELS = { pencil: '铅笔', fill: '填充', skin: '肤色', hair: '发色' };

export default function App() {
  const [skin] = useState(() => new SkinDocument());
  const locks = useSyncExternalStore(skin.subscribe, skin.getLocks);
  const snapshot = useSyncExternalStore(skin.subscribe, skin.getSnapshot);
  const colorLibrary = useColorLibrary();
  const rememberToolColor = colorLibrary.remember;
  useEffect(() => skin.subscribeColorUse(rememberToolColor), [skin, rememberToolColor]);
  const [ready, setReady] = useState(false);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [mode, setMode] = useState<Mode | 'split'>('3d');
  const [tool, setTool] = useState<Tool>('pencil');
  const [pencilTool, setPencilTool] = useState<PencilTool>('pencil');
  const [pencilPanelOpen, setPencilPanelOpen] = useState(false);
  const [brushSize, setBrushSize] = useState(3);
  const [brush, setBrush] = useState(DEFAULT_BRUSH);
  const [eraserSize, setEraserSize] = useState(1);
  const activeBrushSize = tool === 'eraser' ? eraserSize : brushSize;
  const [openPalette, setOpenPalette] = useState<PaletteTool | null>(null);
  const [shadingOpacities, setShadingOpacities] = useState<Record<ShadingTool, number>>({ shadow: DEFAULT_SHADING_OPACITY, highlight: DEFAULT_SHADING_OPACITY });
  const shadingOpacity = tool === 'shadow' || tool === 'highlight' ? shadingOpacities[tool] : DEFAULT_SHADING_OPACITY;
  const [toolColors, setToolColors] = useState<Record<ColorTool, string>>({ pencil: '#8CC8B5', fill: '#8CC8B5', skin: '#D5A080', hair: '#5C3A2A' });
  const [colorTool, setColorTool] = useState<ColorTool>('pencil');
  const color = toolColors[colorTool];
  const recentColorTool = colorTool === 'pencil' ? pencilTool : colorTool === 'fill' ? 'fill' : null;
  const rememberColor = useCallback((next: string) => {
    if (recentColorTool) rememberToolColor(next, recentColorTool);
  }, [recentColorTool, rememberToolColor]);
  const [layer, setLayer] = useState<Layer>('base');
  const [showLayers, setShowLayers] = useState({ base: true, outer: true });
  const [visibleParts, setVisibleParts] = useState(allVisible);
  const [symmetryEnabled, setSymmetryEnabled] = useState(false);
  const symmetry = useMemo(() => ({ enabled: symmetryEnabled, visibleParts }), [symmetryEnabled, visibleParts]);
  const [isolated, setIsolated] = useState<Part | null>(null);
  const [grid, setGrid] = useState(false);
  const [interaction, setInteraction] = useState<'draw' | 'orbit'>('draw');
  const [zoom, setZoom] = useState(6);
  const [baseZoom, setBaseZoom] = useState(6);
  const updateZoom = useCallback((next: number, baseline: number) => { setZoom(next); setBaseZoom(baseline); }, []);
  const [viewPreset, setViewPreset] = useState<ViewPreset>('perspective');
  const [hover, setHover] = useState<PixelHit | null>(null);
  const hoverSource = useRef<Mode | null>(null);
  const reportHover = useCallback((source: Mode, hit: PixelHit | null) => {
    if (hit) {
      const sameSource = hoverSource.current === source;
      hoverSource.current = source;
      setHover(current => sameSource && current?.x === hit.x && current.y === hit.y && current.face.key === hit.face.key ? current : hit);
    } else if (hoverSource.current === source) {
      hoverSource.current = null;
      setHover(null);
    }
  }, []);
  const hover2D = useCallback((hit: PixelHit | null) => reportHover('2d', hit), [reportHover]);
  const hover3D = useCallback((hit: PixelHit | null) => reportHover('3d', hit), [reportHover]);
  const [dialog, setDialog] = useState<'help' | 'new-skin' | 'changelog' | 'mirror' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SavedSkin | null>(null);
  const [deleting, setDeleting] = useState(false);
  const dialogOpen = dialog !== null || deleteTarget !== null;
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [saveState, setSaveState] = useState<'loading' | 'saving' | 'saved' | 'error'>('loading');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState(snapshot.name);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [savedSkins, setSavedSkins] = useState<SavedSkin[]>([]);
  const savedAtById = useRef(new Map<string, number>());
  const [initialId] = useState(createSkinId);
  const currentId = useRef(initialId);
  const viewer = useRef<ViewerHandle>(null);
  const editor2d = useRef<Editor2DHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const notify = useCallback((text: string, error = false) => setNotice({ text, error }), []);
  const captureProject = useCallback((): SavedSkin => {
    const state = skin.getSnapshot();
    const savedAt = savedAtById.current.get(currentId.current) ?? Date.now();
    return { id: currentId.current, pixels: skin.pixels.slice(), name: state.name, model: state.model, outerLayerMode: state.outerLayerMode, savedAt };
  }, [skin]);
  const updateLibrary = useCallback((...projects: SavedSkin[]) => {
    projects.forEach(project => savedAtById.current.set(project.id, project.savedAt));
    setSavedSkins(current => {
      const entries = new Map(current.map(project => [project.id, project]));
      projects.forEach(project => entries.set(project.id, project));
      return [...entries.values()].sort((a, b) => b.savedAt - a.savedAt);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    loadWorkspace().then(({ current, skins }) => {
      if (cancelled) return;
      if (current) {
        currentId.current = current.id;
        skin.replaceInitial(current.pixels, current.name, current.model, current.outerLayerMode);
      }
      const projects = current ? skins : [captureProject(), ...skins];
      projects.forEach(project => savedAtById.current.set(project.id, project.savedAt));
      setSavedSkins(projects);
      setReady(true);
    }).catch(() => {
      if (cancelled) return;
      setReady(true);
      const project = captureProject();
      savedAtById.current.set(project.id, project.savedAt);
      setSavedSkins([project]);
      setSaveState('error');
      notify('浏览器本地存储不可用，请及时导出作品。', true);
    });
    return () => { cancelled = true; };
  }, [skin, notify, captureProject]);
  useEffect(() => {
    if (!ready || deleting) return;
    let current = true;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      const project = captureProject();
      saveProject(project)
        .then(() => {
          if (!current) return;
          updateLibrary(project);
          setSaveState('saved');
        })
        .catch(() => { if (current) setSaveState('error'); });
    }, 600);
    return () => { current = false; clearTimeout(timer); };
  }, [ready, snapshot, captureProject, updateLibrary, deleting]);
  useEffect(() => {
    if (!ready || deleting) return;
    const saveNow = () => {
      if (document.visibilityState !== 'hidden') return;
      skin.endStroke();
      void saveProject(captureProject()).catch(() => {});
    };
    document.addEventListener('visibilitychange', saveNow);
    return () => document.removeEventListener('visibilitychange', saveNow);
  }, [ready, skin, captureProject, deleting]);
  useEffect(() => setName(snapshot.name), [snapshot.name]);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 4200);
    return () => clearTimeout(timer);
  }, [notice]);

  const changeTool = useCallback((next: Tool) => {
    skin.endStroke();
    setTool(next);
    if (next === 'pencil' || next === 'brush' || next === 'line') { setPencilTool(next); setColorTool('pencil'); }
    setPencilPanelOpen(false);
    if (next === 'pencil' || next === 'fill' || next === 'skin' || next === 'hair') setColorTool(next);
    setInteraction('draw');
    setOpenPalette(null);
  }, [skin]);
  const changeMode = useCallback((next: Mode | 'split') => { skin.endStroke(); skin.clearHoverPreview(); hoverSource.current = null; setPencilPanelOpen(false); setHover(null); setMode(next); }, [skin]);
  const changeColor = useCallback((next: string) => {
    skin.endStroke();
    setToolColors(current => ({ ...current, [colorTool]: next }));
  }, [skin, colorTool]);
  const picked = useCallback((next: string) => {
    setToolColors(current => ({ ...current, [colorTool]: next }));
    rememberColor(next);
  }, [colorTool, rememberColor]);
  const openHelp = useCallback(() => { skin.endStroke(); setPencilPanelOpen(false); setOpenPalette(null); setDialog('help'); }, [skin]);
  const closeDialog = () => setDialog(null);

  const exportProject = useCallback((project: SavedSkin) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(project.pixels), 64, 64), 0, 0);
    canvas.toBlob(blob => {
      if (!blob) { notify('导出失败，请重试。', true); return; }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `${project.name.replace(/[/\\:*?"<>|]/g, '_') || 'my-skin'}.png`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('皮肤已导出，准备好开启下一场冒险。');
    }, 'image/png');
  }, [notify]);
  const exportSkin = useCallback(() => {
    skin.endStroke();
    exportProject(captureProject());
  }, [skin, captureProject, exportProject]);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (dialogOpen || !ready || target.closest('[role="menu"]') || target.matches('input, textarea, select, [contenteditable="true"], [role="slider"], [role="combobox"]')) return;
      if (showcaseOpen) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); exportSkin(); }
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) skin.redo(); else skin.undo(); }
        else if (event.key.toLowerCase() === 'y') { event.preventDefault(); skin.redo(); }
        else if (event.key.toLowerCase() === 's') { event.preventDefault(); exportSkin(); }
        return;
      }
      if (event.altKey) return;
      const selected = TOOLS.find(item => item.key.toLowerCase() === event.key.toLowerCase());
      if (event.key.toLowerCase() === 'l') { event.preventDefault(); changeTool('line'); }
      else if (event.key.toLowerCase() === 'b' && event.shiftKey) { event.preventDefault(); changeTool('brush'); }
      else if (selected) { event.preventDefault(); changeTool(selected.id); }
      else if (event.key === '1') changeMode('2d');
      else if (event.key === '2') changeMode('3d');
      else if (event.key === '3') changeMode('split');
      else if (event.key.toLowerCase() === 'h') { skin.endStroke(); setInteraction(value => value === 'draw' ? 'orbit' : 'draw'); }
      else if (event.key === '?') openHelp();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [skin, ready, dialogOpen, showcaseOpen, changeMode, changeTool, exportSkin, openHelp]);

  const activateProject = (next: SavedSkin) => {
    if (!ready || next.id === currentId.current) return;
    skin.endStroke();
    const previous = captureProject();
    updateLibrary(previous, next);
    currentId.current = next.id;
    skin.replaceInitial(next.pixels, next.name, next.model, next.outerLayerMode);
    setLayer('base'); setHover(null);
    setVisibleParts(allVisible); setIsolated(null); setShowLayers({ base: true, outer: true });
    void saveProject(next, previous).catch(() => {
      notify('皮肤保存失败，请及时导出作品。', true);
      setSaveState('error');
    });
  };
  const editProject = (next: SavedSkin) => {
    activateProject(next);
    setLibraryOpen(false);
    requestAnimationFrame(() => document.getElementById('workspace')?.focus({ preventScroll: true }));
  };
  const copyProject = (project: SavedSkin) => {
    if (!ready || busy || deleting) return;
    skin.endStroke();
    const current = captureProject();
    const source = project.id === current.id ? current : project;
    const names = new Set(savedSkins.map(entry => entry.id === current.id ? current.name : entry.name));
    let suffix = 1;
    const nameWithSuffix = () => `${source.name.slice(0, 48 - String(suffix).length - 1)}-${suffix}`;
    while (names.has(nameWithSuffix())) suffix++;
    const copyName = nameWithSuffix();
    activateProject({
      ...source, id: createSkinId(), name: copyName,
      pixels: source.pixels.slice(), savedAt: Date.now(),
    });
    notify(`已复制为「${copyName}」。`);
  };
  const removeProject = async () => {
    if (!deleteTarget || deleting) return;
    skin.endStroke();
    setDeleting(true);
    const removingCurrent = deleteTarget.id === currentId.current;
    const next = removingCurrent
      ? savedSkins.find(project => project.id !== deleteTarget.id) ?? {
        id: createSkinId(), name: '未命名皮肤', pixels: createWhiteSkin(), model: 'classic' as const,
        outerLayerMode: 'full' as const, savedAt: Date.now(),
      }
      : captureProject();
    try {
      await deleteProject(deleteTarget.id, next);
      savedAtById.current.delete(deleteTarget.id);
      savedAtById.current.set(next.id, next.savedAt);
      if (removingCurrent) {
        currentId.current = next.id;
        skin.replaceInitial(next.pixels, next.name, next.model, next.outerLayerMode);
        setLayer('base'); setHover(null);
        setVisibleParts(allVisible); setIsolated(null); setShowLayers({ base: true, outer: true });
      }
      setSavedSkins(current => {
        const remaining = current.filter(project => project.id !== deleteTarget.id);
        const index = remaining.findIndex(project => project.id === next.id);
        if (index < 0) remaining.push(next);
        else remaining[index] = next;
        return remaining.sort((a, b) => b.savedAt - a.savedAt);
      });
      setSaveState('saved');
      setDeleteTarget(null);
      notify(`已删除「${deleteTarget.name}」。`);
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.skin-choice[aria-pressed="true"]')?.focus({ preventScroll: true }));
    } catch {
      notify('删除失败，皮肤仍保留在列表中，请重试。', true);
    } finally { setDeleting(false); }
  };
  const createSkin = (preset: Pick<SavedSkin, 'name' | 'model' | 'outerLayerMode' | 'pixels'>) => {
    if (!ready || busy) return;
    activateProject({ ...preset, id: createSkinId(), savedAt: Date.now() });
    closeDialog();
  };
  const importSkin = async (file?: File) => {
    if (!file) return;
    skin.endStroke();
    setBusy(true);
    try {
      const pixels = await readSkinFile(file);
      const state = skin.getSnapshot();
      activateProject({ id: createSkinId(), pixels, name: file.name.replace(/\.png$/i, '') || '导入的皮肤', model: state.model, outerLayerMode: state.outerLayerMode, savedAt: Date.now() });
      notify('皮肤已导入。请在模型设置中确认标准或纤细手臂。');
    } catch (error) { notify(error instanceof Error ? error.message : '无法读取这张图片，请换一个 PNG 文件。', true); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ''; }
  };
  const selectLayer = (next: Layer) => {
    skin.endStroke(); setLayer(next); setShowLayers(current => ({ ...current, [next]: true })); setHover(null);
  };
  const togglePart = (part: Part) => {
    skin.endStroke(); setIsolated(null); setVisibleParts(current => ({ ...current, [part]: !current[part] })); setHover(null);
  };
  const isolatePart = (part: Part) => {
    skin.endStroke();
    if (isolated === part) { setVisibleParts(allVisible); setIsolated(null); }
    else { setVisibleParts(Object.fromEntries(PARTS.map(item => [item, item === part])) as Record<Part, boolean>); setIsolated(part); }
    setHover(null);
  };
  const zoomBy = (direction: number, view: Mode) => {
    if (view === '3d') viewer.current?.zoom(direction > 0 ? 1.15 : 1 / 1.15);
    else editor2d.current?.zoom(direction > 0 ? 1.15 : 1 / 1.15);
  };
  const resetView = (view: Mode) => { if (view === '3d') { viewer.current?.reset(); setViewPreset('perspective'); } else editor2d.current?.reset(); };
  const changeViewPreset = (preset: ViewPreset) => {
    setViewPreset(preset);
    if (preset === 'perspective') viewer.current?.reset();
    else viewer.current?.view(preset);
  };
  const sceneSettings = useMemo(() => ({
    model: snapshot.model, outerLayerMode: snapshot.outerLayerMode, tool, color, shadingOpacity, brushSize: activeBrushSize, brush, symmetry, layer, showLayers, visibleParts, grid, interaction, active: mode !== '2d' && !dialogOpen && !showcaseOpen,
  }), [snapshot.model, snapshot.outerLayerMode, tool, color, shadingOpacity, activeBrushSize, brush, symmetry, layer, showLayers, visibleParts, grid, interaction, mode, dialogOpen, showcaseOpen]);
  const sceneCallbacks = useMemo(() => ({ onPick: picked, onHover: hover3D, onOrbit: () => setViewPreset('perspective'), onError: (message: string) => notify(message, true) }), [picked, hover3D, notify]);
  const saveLabel = saveState === 'saved' ? '已保存到本地' : saveState === 'saving' ? '正在保存…' : saveState === 'error' ? '保存失败，请导出' : '正在恢复作品…';
  const selectedToolLabel = PENCIL_TOOLS.find(item => item.id === tool)?.label ?? TOOLS.find(item => item.id === tool)?.label ?? (tool === 'skin' || tool === 'hair' ? COLOR_TOOL_LABELS[tool] : tool === 'shadow' ? '阴影' : '高光');
  const currentSkin = savedSkins.find(project => project.id === currentId.current);
  const librarySkins = useMemo(() => {
    if (!libraryOpen || !ready) return savedSkins;
    const savedAt = savedSkins.find(project => project.id === currentId.current)?.savedAt ?? Date.now();
    const current: SavedSkin = { id: currentId.current, pixels: skin.pixels.slice(), name: snapshot.name, model: snapshot.model, outerLayerMode: snapshot.outerLayerMode, savedAt };
    return savedSkins.map(project => project.id === current.id ? current : project);
  }, [libraryOpen, ready, savedSkins, snapshot, skin]);

  return <div className="app-shell">
    <a className="skip-link" href="#workspace">跳转到编辑器</a>
    <header className="app-header">
      <div className="brand"><img className="brand-mark" src={brandIcon} width={32} height={32} alt="" aria-hidden="true" draggable={false} /><span className="wordmark" title="StarFall Skin Editor">SFSE</span><span className="brand-name">StarFall Skin Editor</span><span className="brand-badge">v{version}</span></div>
      <div className="header-actions">
        <button type="button" className="button button-secondary changelog-button" aria-haspopup="dialog"
          onClick={() => { skin.endStroke(); setOpenPalette(null); setDialog('changelog'); }}>
          <ScrollText size={17} aria-hidden="true" /><span>更新日志</span>
        </button>
        <a className="icon-button github-link" href="https://github.com/Turing158/StarFall-Skin-Editor" target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub · StarFall Skin Editor">
          {/* GitHub's official Octicons mark-github-24; license in src/assets/LICENSE-Octicons.txt. */}
          <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943" />
          </svg>
        </a>
      </div>
      <input ref={fileInput} type="file" accept="image/png,.png" className="sr-only" aria-label="导入 PNG 皮肤文件" onChange={event => void importSkin(event.target.files?.[0])} />
    </header>

    <main className="main-content">
      <section className="page-intro">
        <div className="intro-copy">
        <div className="eyebrow"><span aria-hidden="true" /> MINECRAFT SKIN EDITOR</div>
        <h1>为方块冒险，换个新模样<span>。</span></h1>
        <p>打造你的 Minecraft 皮肤，让每次探索都带上自己的风格。</p>
        </div>
      </section>
      <ShowcaseWorkbench skin={skin} active={showcaseOpen} suspended={dialogOpen}>{showcase => <div className={`editor-layout ${showcaseOpen ? 'showcase-mode' : ''} ${libraryOpen ? 'library-open' : ''}`} id="workspace" tabIndex={-1}>
        <aside className="tool-rail" aria-label={showcaseOpen ? '动作工具栏' : libraryOpen ? '皮肤库' : '绘图工具'}>
          <div className="tool-mode-stack">
          <div className="showcase-tools mode-panel" data-active={showcaseOpen} inert={!showcaseOpen} aria-hidden={!showcaseOpen}>{showcase.actions}</div>
          <div className="editor-tools mode-panel" data-active={!showcaseOpen} inert={showcaseOpen} aria-hidden={showcaseOpen}>
          <div className="rail-content">
            <div className="rail-library" inert={!libraryOpen} aria-hidden={!libraryOpen}>
              <SkinLibrary
                skins={librarySkins}
                currentId={currentId.current}
                open={libraryOpen}
                disabled={!ready || busy || deleting}
                onSelect={activateProject}
                onEdit={editProject}
                onCopy={copyProject}
                onExport={project => { if (project.id === currentId.current) exportSkin(); else exportProject(project); }}
                onDelete={project => { skin.endStroke(); setOpenPalette(null); setDeleteTarget(project); }}
                onAdd={() => { skin.endStroke(); setDialog('new-skin'); }}
                onImport={() => fileInput.current?.click()}
              />
            </div>
            <div className="rail-tools" inert={libraryOpen} aria-hidden={libraryOpen}>
              <div className="drawing-tools">
                <PencilTools tool={pencilTool} selected={(tool === 'pencil' || tool === 'brush' || tool === 'line') && interaction === 'draw'}
                  color={toolColors.pencil} open={pencilPanelOpen && !libraryOpen && !dialogOpen && openPalette === null}
                  onOpenChange={setPencilPanelOpen} onChange={changeTool} />
                {TOOLS.filter(item => item.id !== 'pencil').map(({ id, label, key }) => <button key={id} className={`tool-button ${tool === id && interaction === 'draw' ? 'selected' : ''}`} onClick={() => changeTool(id)} aria-label={`${label} (${key})`} aria-keyshortcuts={key} aria-pressed={tool === id && interaction === 'draw'} title={`${label} · ${key}${id === 'fill' ? ` · ${toolColors[id]}` : ''}`}>
                  <ToolIcon name={id} color={id === 'fill' ? toolColors[id] : undefined} />
                  <span>{label}</span><kbd>{key}</kbd>
                </button>)}
                <ToneTools
                  openPalette={openPalette}
                  onPaletteOpenChange={setOpenPalette}
                  colors={toolColors}
                  onTone={(target, next) => {
                    changeTool(target);
                    const value = withColorAlpha(next, hexToRgba(toolColors[target])[3]);
                    setToolColors(current => ({ ...current, [target]: value }));
                  }}
                />
                <div className="rail-divider" />
                <button className={`tool-button ${interaction === 'orbit' ? 'selected' : ''}`} aria-label={mode === 'split' ? '平移／旋转视图 (H)' : mode === '2d' ? '平移视图 (H)' : '旋转视角 (H)'} aria-pressed={interaction === 'orbit'} onClick={() => { skin.endStroke(); setInteraction(current => current === 'draw' ? 'orbit' : 'draw'); }} title={mode === 'split' ? '平移／旋转视图 · H' : mode === '2d' ? '平移视图 · H' : '旋转视角 · H'}><ToolIcon name="hand" /><span>{mode === 'split' ? '移动' : mode === '2d' ? '平移' : '旋转'}</span><kbd>H</kbd></button>
              </div>
            </div>
          </div>
          <div className="rail-bottom">
            {!libraryOpen && <>
              <button className="icon-button" aria-label="撤销" title="撤销 · Ctrl/⌘ Z" disabled={!snapshot.canUndo} onClick={skin.undo}><Undo2 size={20} /></button>
              <button className="icon-button" aria-label="重做" title="重做 · Ctrl/⌘ Shift Z" disabled={!snapshot.canRedo} onClick={skin.redo}><Redo2 size={20} /></button>
              <div className="rail-divider" />
            </>}
            <div className="rail-utilities">
              <button className="icon-button shortcut-button" aria-label="快捷键" title="快捷键 · ?" onClick={openHelp}>
                <Keyboard size={19} aria-hidden="true" />
                {libraryOpen && <span>快捷键</span>}
              </button>
              <button
                className={`icon-button library-toggle ${libraryOpen ? 'selected' : ''}`}
                aria-label={libraryOpen ? '收起皮肤列表' : '皮肤列表'}
                aria-expanded={libraryOpen}
                aria-controls="skin-library"
                title={libraryOpen ? '收起皮肤列表' : '展开皮肤列表'}
                onClick={() => { skin.endStroke(); setHover(null); setLibraryOpen(current => !current); }}
              >
                <span className="library-toggle-icon" aria-hidden="true">
                  <Menu className="library-toggle-menu-icon" size={20} />
                  <ChevronLeft className="library-toggle-collapse-icon" size={20} />
                </span>
                {libraryOpen && <span>收起</span>}
              </button>
            </div>
          </div>
          </div>
          </div>
        </aside>

        <section className="workspace-card" aria-label={showcaseOpen ? '动作预览工作区' : '皮肤编辑工作区'}>
          <div className="canvas-header"><div className="project-name">
            <span className="project-icon">
              {currentSkin && <SkinThumbnail portrait pixels={currentSkin.pixels} model={currentSkin.model} outerLayerMode={currentSkin.outerLayerMode} />}
            </span>
            <input aria-label="作品名称" value={name} maxLength={48} onChange={event => setName(event.target.value)} onBlur={() => { skin.rename(name); setName(skin.getSnapshot().name); }} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /><Pencil size={12} className="name-pencil" /></div>
            <div className="canvas-header-actions">
              <div className="mode-tabs mode-control" data-active={!showcaseOpen} inert={showcaseOpen} aria-hidden={showcaseOpen} aria-label="编辑模式">
                <button className={mode === '2d' ? 'selected' : ''} aria-pressed={mode === '2d'} onClick={() => changeMode('2d')}><Grid2X2 size={15} aria-hidden="true" /><span>2D 纹理</span></button>
                <button className={mode === '3d' ? 'selected' : ''} aria-pressed={mode === '3d'} onClick={() => changeMode('3d')}><Box size={15} aria-hidden="true" /><span>3D 模型</span></button>
                <button className={mode === 'split' ? 'selected' : ''} aria-pressed={mode === 'split'} onClick={() => changeMode('split')} title="2D／3D 同屏与位置联动 · 3"><Columns2 size={15} aria-hidden="true" /><span>同屏</span></button>
              </div>
              <div className="preview-export-actions">
                <button type="button" className={`button showcase-toggle ${showcaseOpen ? 'selected' : ''}`} aria-pressed={showcaseOpen}
                  title={showcaseOpen ? '返回绘制编辑器' : '切换到动作预览'} disabled={!ready || busy}
                  onClick={() => { skin.endStroke(); skin.clearHoverPreview(); setHover(null); setPencilPanelOpen(false); setOpenPalette(null); setLibraryOpen(false); setShowcaseOpen(current => !current); }}>
                  <Film size={16} aria-hidden="true" /><span>{showcaseOpen ? '返回编辑' : '动作预览'}</span>
                </button>
                <div className="canvas-export-slot">
                  {showcase.exportControl}
                  <button type="button" className="button canvas-export mode-control" data-active={!showcaseOpen} inert={showcaseOpen} aria-hidden={showcaseOpen} aria-label="导出当前皮肤" title="导出当前皮肤 PNG" onClick={exportSkin} disabled={!ready || busy}>
                    <ArrowDownToLine size={16} aria-hidden="true" /><span>导出</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div className="canvas-mode-stack">
          {showcase.preview}
          <div className="editor-surface mode-panel" data-active={!showcaseOpen} inert={showcaseOpen} aria-hidden={showcaseOpen}>
          <div className={`viewport ${mode === '2d' ? 'is-2d' : ''} ${mode === 'split' ? 'is-split' : ''}`} data-editor-mode={mode}>
            <div className="stage-top"><span className="size-badge"><span aria-hidden="true" />64 × 64 PX</span><div className="stage-actions">
              <button className={`icon-button stage-button ${grid ? 'selected' : ''}`} onClick={() => setGrid(current => !current)} aria-label="显示像素网格" aria-pressed={grid} title="显示像素网格"><Grid2X2 size={18} /></button>
            </div></div>
            {ready ? <>
              <div className="view-layer view-2d" data-visible={mode !== '3d'} inert={mode === '3d'} aria-hidden={mode === '3d'} role="group" aria-label="2D 纹理编辑">
                <div className="split-view-label"><Grid2X2 size={14} aria-hidden="true" /><span>2D 纹理</span></div>
                <Editor2D ref={editor2d} document={skin} model={snapshot.model} outerLayerMode={snapshot.outerLayerMode} tool={tool} color={color} shadingOpacity={shadingOpacity} brushSize={activeBrushSize} brush={brush} symmetry={symmetry} layer={layer} showLayers={showLayers} visibleParts={visibleParts} interaction={interaction === 'orbit' ? 'pan' : 'draw'} onZoomChange={updateZoom} grid={grid} active={mode !== '3d' && !dialogOpen && !showcaseOpen} linkedHit={mode === 'split' && interaction === 'draw' && !dialogOpen && !showcaseOpen && hoverSource.current === '3d' ? hover : null} onHover={hover2D} onPick={picked} />
                <EditorViewControls mode="2d" zoom={zoom} baseZoom={baseZoom} viewPreset={viewPreset} onZoom={direction => zoomBy(direction, '2d')} onReset={() => resetView('2d')} onViewChange={changeViewPreset} />
              </div>
              <div className="view-layer view-3d" data-visible={mode !== '2d'} inert={mode === '2d'} aria-hidden={mode === '2d'} role="group" aria-label="3D 模型编辑">
                <div className="split-view-label"><Box size={14} aria-hidden="true" /><span>3D 模型</span></div>
                <Viewer3D ref={viewer} document={skin} settings={sceneSettings} callbacks={sceneCallbacks} linkedHit={mode === 'split' && interaction === 'draw' && !dialogOpen && !showcaseOpen && hoverSource.current === '2d' ? hover : null} />
                <EditorViewControls mode="3d" zoom={zoom} viewPreset={viewPreset} onZoom={direction => zoomBy(direction, '3d')} onReset={() => resetView('3d')} onViewChange={changeViewPreset} />
              </div>
            </> : <div className="loading-state"><div className="loading-pixels"><i /><i /><i /></div><span>正在准备你的画布…</span></div>}
            {busy && <div className="busy-overlay" role="status">正在导入皮肤…</div>}
          </div>
          <div className="canvas-status"><div className="cursor-status"><MousePointer2 size={13} /><span>{hover ? `${PART_LABELS[hover.face.part]}${locks.parts[hover.face.part] ? '（已锁定）' : ''} · ${hover.face.layer === 'base' ? '内层' : '外层'} · ${FACE_LABELS[hover.face.name]} · ${hover.x}, ${hover.y}` : `${selectedToolLabel} · ${mode === 'split' ? '两侧均可绘制，悬停联动定位' : mode === '3d' ? '点击或拖动色块进行编辑' : '方向键移动，空格绘制'}`}</span></div><span className={`save-state ${saveState}`} role="status">{saveState === 'saved' ? <CheckCheck size={14} /> : <span className="save-dot" />}{saveLabel}</span></div>
          </div>
          </div>
        </section>

        <aside className="inspector-slot" aria-label={showcaseOpen ? '动作与展示设置' : '颜色与模型设置'} inert={libraryOpen} aria-hidden={libraryOpen}>
          <div className="inspector">
            <div className="showcase-inspector mode-panel" data-active={showcaseOpen} inert={!showcaseOpen} aria-hidden={!showcaseOpen}>{showcase.settings}</div>
            <div className="editor-inspector mode-panel" data-active={!showcaseOpen} inert={showcaseOpen} aria-hidden={showcaseOpen}>
            <section className="inspector-section color-section">
              {tool === 'shadow' || tool === 'highlight' ? <ShadingControls
                tool={tool}
                opacity={shadingOpacity}
                onChange={(target, opacity) => { skin.endStroke(); setShadingOpacities(current => ({ ...current, [target]: clampShadingOpacity(opacity) })); }}
              /> : tool === 'eraser' ? <>
                <div className="section-heading"><h2><ToolIcon name="eraser" />橡皮</h2></div>
                <BrushControls size={eraserSize} tool="eraser" onChange={size => { skin.endStroke(); setEraserSize(clampBrushSize(size)); }} />
              </> : <>
                <div className="section-heading"><h2><ToolIcon name="skin" color="#ddb684" />颜色</h2><span className="section-meta color-tool-label">{tool === 'brush' || tool === 'line' ? selectedToolLabel : COLOR_TOOL_LABELS[colorTool]}</span></div>
                <ColorPicker key={recentColorTool ?? colorTool} color={color} onChange={changeColor} onCommit={rememberColor} />
                {recentColorTool && <ColorPalette color={color} recent={colorLibrary.recent[recentColorTool]}
                  storageError={colorLibrary.storageError} onSelect={next => { changeColor(next); rememberColor(next); }} />}
              </>}
              {(tool === 'brush' || tool === 'line') && <BrushControls size={brushSize} tool={tool} brush={brush} onBrushChange={next => { skin.endStroke(); skin.clearHoverPreview(); setBrush(next); }} onChange={size => { skin.endStroke(); setBrushSize(clampBrushSize(size)); }} />}
            </section>
            <section className="inspector-section layer-section">
              <div className="section-heading"><h2><ToolIcon name="layers" />图层</h2></div>
              <div className="layer-options">
                {(['outer', 'base'] as Layer[]).map(item => <div key={item} className={`layer-row ${layer === item ? 'selected' : ''}`}>
                  <button className="layer-choice" onClick={() => selectLayer(item)} aria-pressed={layer === item}>
                    <span className={`layer-thumbnail ${item}`}><ToolIcon name={item === 'base' ? 'model' : 'layers'} /></span>
                    <span>{item === 'base' ? '内层' : '外层'}</span>
                  </button>
                  <button className="icon-button layer-eye" aria-label={`${showLayers[item] ? '隐藏' : '显示'}${item === 'base' ? '内层' : '外层'}`} aria-pressed={showLayers[item]} onClick={() => { skin.endStroke(); setShowLayers(current => ({ ...current, [item]: !current[item] })); setHover(null); }}>
                    {showLayers[item] ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                </div>)}
              </div>
              <button type="button" className="button button-secondary alpha-lock" aria-pressed={locks.transparency}
                title="只修改已有颜色，保留每个像素的透明度" onClick={() => skin.toggleLock('transparency')}>
                {locks.transparency ? <Lock size={14} /> : <LockOpen size={14} />}锁定透明区域
              </button>
            </section>
            <section className="inspector-section model-section">
              <div className="section-heading"><h2><ToolIcon name="model" />模型</h2><ModelSwitch model={snapshot.model} onChange={model => skin.setModel(model)} /></div>
              <div className="parts-heading"><span>身体部位</span>{isolated ? <button className="text-button" onClick={() => { setIsolated(null); setVisibleParts(allVisible); }}>显示全部</button> : <span>点选隔离</span>}</div>
              <div className="parts-grid">{PARTS.map(part => {
                const locked = !!locks.parts[part];
                const label = PART_LABELS[part];
                return <div className={`part-item ${isolated === part ? 'isolated' : ''} ${!visibleParts[part] ? 'part-hidden' : ''}`} key={part}>
                  <button className="part-label" onClick={() => isolatePart(part)} aria-label={`隔离${label}`} aria-pressed={isolated === part}>{label}</button>
                  <button className="part-lock" onClick={() => skin.toggleLock(part)} aria-label={`锁定${label}`}
                    aria-pressed={locked} title={`${locked ? '解锁' : '锁定'}${label}`}>
                    {locked ? <Lock size={14} /> : <LockOpen size={14} />}
                  </button>
                  <button className="part-eye" onClick={() => togglePart(part)} aria-label={`${visibleParts[part] ? '隐藏' : '显示'}${label}`} aria-pressed={visibleParts[part]}>
                    {visibleParts[part] ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                </div>;
              })}</div>
              <SymmetryControls enabled={symmetryEnabled} disabled={!ready || busy} onToggle={() => {
                skin.endStroke(); skin.clearHoverPreview(); setSymmetryEnabled(current => !current);
              }} onMirror={() => { skin.endStroke(); skin.clearHoverPreview(); setOpenPalette(null); setDialog('mirror'); }} />
            </section>
            </div>
          </div>
        </aside>
      </div>}</ShowcaseWorkbench>
    </main>
    <footer className="app-footer"><span>SFSE <span className="footer-dot">·</span> StarFall Skin Editor</span><span>100% 本地编辑 <ShieldCheck size={13} /></span></footer>

    {notice && <div className={`toast ${notice.error ? 'toast-error' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.error ? <CircleHelp size={17} /> : <Check size={17} />}<span>{notice.text}</span><button className="icon-button" aria-label="关闭提示" onClick={() => setNotice(null)}><X size={15} /></button></div>}
    {dialog === 'new-skin' && <NewSkinDialog onClose={closeDialog} onCreate={createSkin} />}
    {dialog === 'changelog' && <ChangelogDialog onClose={closeDialog} />}
    {dialog === 'mirror' && <MirrorDialog locks={locks} initialPart={isolated ?? 'rightArm'} layer={layer} outerLayerMode={snapshot.outerLayerMode}
      onClose={closeDialog} onApply={(part, scope) => {
        const changed = skin.mirrorPart(part, scope);
        closeDialog(); setHover(null);
        notify(changed ? '部位镜像已完成，可撤销。' : '没有可修改的像素。');
      }} />}
    {deleteTarget && <Modal title="删除皮肤" onClose={() => { if (!deleting) setDeleteTarget(null); }}>
      <div className="delete-skin-content">
        <p>确定删除「{deleteTarget.name}」吗？删除后无法恢复。</p>
        {savedSkins.length === 1 && <p>删除后会创建一张空白皮肤，供你继续编辑。</p>}
        <div className="delete-skin-actions">
          <button type="button" className="button button-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>取消</button>
          <button type="button" className="button button-danger" disabled={deleting} onClick={() => void removeProject()}>{deleting ? '正在删除…' : '删除'}</button>
        </div>
      </div>
    </Modal>}
    {dialog === 'help' && <Modal title="快捷键" onClose={closeDialog}>
      <dl className="shortcut-grid">
        {SHORTCUTS.map(shortcut => <div key={shortcut.label}>
          <dt>{shortcut.label}</dt>
          <dd><kbd>{shortcut.key}</kbd></dd>
        </div>)}
      </dl>
    </Modal>}
  </div>;
}
