import type { Model, OuterLayerMode } from '../editor/skin';
import { createSkinId } from './skinId';

export interface SavedProject {
  pixels: Uint8ClampedArray;
  name: string;
  model: Model;
  outerLayerMode: OuterLayerMode;
  savedAt: number;
}

export interface SavedSkin extends SavedProject {
  id: string;
}

function isProject(value: unknown): value is SavedProject {
  if (!value || typeof value !== 'object') return false;
  const data = value as SavedProject;
  return data.pixels instanceof Uint8ClampedArray && data.pixels.length === 16384 &&
    typeof data.name === 'string' && (data.model === 'classic' || data.model === 'slim') &&
    (data.outerLayerMode === undefined || data.outerLayerMode === 'full' || data.outerLayerMode === 'head-only') &&
    typeof data.savedAt === 'number';
}

function isSavedSkin(value: unknown): value is SavedSkin {
  return isProject(value) && 'id' in value && typeof value.id === 'string' && value.id.length > 0;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    // Keep the legacy database name so rebranding to SFSE preserves saved projects.
    const request = indexedDB.open('skin-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('本地存储被其他页面占用'));
  });
}

export async function loadWorkspace(): Promise<{ current: SavedSkin | null; skins: SavedSkin[] }> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    const projects = tx.objectStore('projects');
    const request = projects.get('current');
    const library = projects.getAll(IDBKeyRange.bound('skin:', 'skin:\uffff'));
    let current: SavedSkin | null = null;
    let skins: SavedSkin[] = [];
    request.onsuccess = () => {
      const data: unknown = request.result;
      if (!isProject(data)) return;
      const migrated = { ...data, outerLayerMode: data.outerLayerMode ?? 'full' };
      current = isSavedSkin(migrated) ? migrated : { ...migrated, id: createSkinId() };
      // Migrate the existing autosave in the same store, preserving version 1 clients.
      projects.put(current, 'current');
      projects.put(current, `skin:${current.id}`);
    };
    library.onsuccess = () => { skins = (library.result as unknown[]).filter(isProject).map(skin => ({ ...skin, outerLayerMode: skin.outerLayerMode ?? 'full' })).filter(isSavedSkin); };
    tx.oncomplete = () => {
      db.close();
      const unique = new Map(skins.map(skin => [skin.id, skin]));
      if (current) unique.set(current.id, current);
      resolve({ current, skins: [...unique.values()].sort((a, b) => b.savedAt - a.savedAt) });
    };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

let pendingSave = Promise.resolve();

export function saveProject(project: SavedSkin, previous?: SavedSkin): Promise<void> {
  // Serialize writes so a delayed autosave cannot replace a newer selection.
  const save = pendingSave.catch(() => {}).then(() => writeProject(project, previous));
  pendingSave = save;
  return save;
}

export function deleteProject(id: string, current: SavedSkin): Promise<void> {
  // Share the save queue so an older write cannot recreate the deleted entry.
  const deletion = pendingSave.catch(() => {}).then(async () => {
    if (id === current.id) throw new Error('删除当前皮肤前需要选择替代皮肤');
    const db = await openDatabase();
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      const projects = tx.objectStore('projects');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      projects.delete(`skin:${id}`);
      projects.put(current, `skin:${current.id}`);
      projects.put(current, 'current');
    });
  });
  pendingSave = deletion;
  return deletion;
}

async function writeProject(project: SavedSkin, previous?: SavedSkin): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    const projects = tx.objectStore('projects');
    if (previous) projects.put(previous, `skin:${previous.id}`);
    projects.put(project, `skin:${project.id}`);
    projects.put(project, 'current');
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

export async function readSkinFile(file: Blob) {
  if (file.size > 5 * 1024 * 1024) throw new Error('请选择小于 5 MB 的 PNG 皮肤文件。');
  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (![137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => signature[i] === value)) {
    throw new Error('请选择 PNG 格式的 Minecraft 皮肤。');
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width !== 64 || bitmap.height !== 64) throw new Error('目前支持 64 × 64 像素皮肤，请检查图片尺寸。');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, 64, 64).data;
  } finally { bitmap.close(); }
}
