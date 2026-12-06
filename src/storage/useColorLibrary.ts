import { useCallback, useEffect, useState } from 'react';
import { rememberColor } from '../editor/palette';
import type { RecentColorTool } from '../editor/skin';
import { loadColorLibrary, saveColorLibrary } from './colors';

export function useColorLibrary() {
  const [library, setLibrary] = useState(loadColorLibrary);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => { setStorageError(!saveColorLibrary(library)); }, [library]);

  const remember = useCallback((color: string, tool: RecentColorTool) => {
    setLibrary(current => {
      const recent = rememberColor(current.recent[tool], color);
      return recent === current.recent[tool] ? current : { ...current, recent: { ...current.recent, [tool]: recent } };
    });
  }, []);
  return { ...library, storageError, remember };
}
