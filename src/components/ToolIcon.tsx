import type { Tool } from '../editor/skin';

type IconName = Tool | 'hand' | 'layers' | 'model' | 'tools';
type Sprite = readonly [color: string, path: string][];
const outline = '#202820';
const sprites: Record<IconName, Sprite> = {
  brush: [
    [outline, 'M10 0h5v5h-2v2h-2v2H9v4H7v2H1V9h2V7h4V5h2V3h1z'],
    ['#b99d67', 'M11 1h3v3h-2v2h-2v2H8V6h2V4h1z'],
    ['#e5e7ba', 'M6 7h2v1h1v2H7V9H5z'],
    ['ink', 'M3 9h2v1h2v2H5v2H2v-3h1z'],
  ],
  line: [
    [outline, 'M11 1h4v4h-2v2h-2v2H9v2H7v2H5v2H1v-4h2V9h2V7h2V5h2V3h2z'],
    ['ink', 'M12 2h2v2h-2zM10 4h2v2h-2zM8 6h2v2H8zM6 8h2v2H6zM4 10h2v2H4zM2 12h2v2H2z'],
    ['#f5efc7', 'M12 2h1v1h-1zM2 12h1v1H2z'],
  ],
  pencil: [
    [outline, 'M1 11h1V9h2V7h2V5h2V3h2V1h4v1h1v1h1v4h-2v2h-2v2h-2v2H8v2H5v1H1z'],
    ['ink', 'M3 10h1V8h2V6h2V4h2v1h1v2h1v1h-2v2H8v2H6v1H4z'],
    ['#f5cf84', 'M2 12h2v1h2v1H3v1H2z'],
    ['#e29e81', 'M10 3h1V2h2v1h1v1h1v2h-2v1h-1V5h-1V4h-1z'],
    ['#f5efc7', 'M4 9h1V8h1v1H5v1H4zM6 7h1V6h1v1H7v1H6zM8 5h1V4h1v1H9v1H8z'],
  ],
  eraser: [
    [outline, 'M1 9h1V7h2V5h2V3h2V1h4v2h2v2h2v4h-2v2h-2v2h-2v2H5v-1H3v-2H1z'],
    ['#db859a', 'M5 6h2V4h2V2h2v2h2v2h2v2h-2v2h-2v2H9v-2H7V8H5z'],
    ['#f3bece', 'M6 6h2V4h2V3h1v2H9v2H7v1H6z'],
    ['#b9c8bb', 'M2 9h2V7h1v2h2v2h2v2H8v1H6v-1H4v-2H2z'],
  ],
  fill: [
    [outline, 'M4 1h4v2h2v2h2v2h2v3h-2v2h-2v2H8v1H5v-2H3v-2H1V8h1V6h2zM13 10h2v2h1v3h-4v-3h1z'],
    ['#c4d2cb', 'M5 2h2v1H6v3H5zM3 7h2V5h2V4h1v2h2v2h2v1H3z'],
    ['ink', 'M2 9h10v1h-2v2H8v1H6v-1H4v-2H2zM14 12h1v2h-2v-1h1z'],
    ['#f0f2cb', 'M4 7h2V6h1v2H4z'],
  ],
  picker: [
    [outline, 'M10 1h4v1h2v4h-2v2h-2v2h-2v2H8v2H6v1H2v1H0v-4h2V9h2V7h2V5h2V3h2z'],
    ['#84b9c1', 'M2 12h1V9h2V7h2V5h2v2h2v1H9v2H7v2H5v1H2z'],
    ['#e5e7ba', 'M3 11h2V9h2V7h1v2H7v1H5v2H3z'],
    ['#5a8494', 'M9 4h2V2h2v1h2v2h-2v2h-2V6H9z'],
  ],
  skin: [
    [outline, 'M3 3h2V2h2V1h5v12h-2v1H8v2H3z'],
    ['ink', 'M4 7h4V6h1V5h2v7H9v1H8v2H4z'],
    ['#00000033', 'M8 6h1V5h2v7H9v1H8z'],
    ['#21a9ad', 'M4 4h4v3H4z'],
    ['#69c9c5', 'M5 3h2V2h4v1H9v1H4V3z'],
    ['#187a80', 'M8 4h1V3h2v3H9v1H8z'],
    ['#ffffff26', 'M4 7h1v6H4zM5 7h2v1H5z'],
    ['#00000014', 'M6 10h2v1H6zM5 13h1v1H5z'],
  ],
  hair: [
    [outline, 'M4 1h8v1h2v2h1v10h-3v-2h-1v3H5v-3H4v2H1V4h1V2h2z'],
    ['ink', 'M4 2h8v1h1v2h1v8h-1V9h-2V7H9V5H7v2H5v2H3v4H2V5h1V3h1z'],
    ['#ddb98f', 'M7 6h2v2h2v4h-1v2H6v-2H5V8h2z'],
    ['#ffffff33', 'M4 4h2V3h4v1H6v2H4z'],
    ['#00000033', 'M11 4h1v2h1v6h-1V8h-1z'],
  ],
  shadow: [
    [outline, 'M6 1h5v2H9v5h2v2h4v3h-2v1h-2v1H6v-1H4v-1H2v-2H1V6h1V4h2V2h2z'],
    ['#9aabc9', 'M6 3h2v2H7v4h2v2h2v1h2v1h-3v1H6v-1H4v-2H3V6h1V4h2z'],
    ['#c9d2df', 'M4 5h2V4h1v1H6v2H5v3H4z'],
  ],
  highlight: [
    ['#f6d481', 'M7 0h2v3H7zM7 13h2v3H7zM0 7h3v2H0zM13 7h3v2h-3zM2 2h2v2H2zM12 2h2v2h-2zM2 12h2v2H2zM12 12h2v2h-2z'],
    ['#c48b47','M6 4h4v1h2v5h-1v2H6v-1H4V6h2z'],
    ['#ffe59b','M6 5h3v1h2v3H9v2H6V9H5V6h1z'],
  ],
  hand: [
    [outline, 'M1 7h3V3h2V1h3v1h3v1h3v2h1v6h-1v2h-2v2H6v-2H4v-2H2V9H1z'],
    ['#ddb98f', 'M2 8h2v1h1V4h1v3h1V2h1v5h1V3h2v5h1V4h1v4h1V6h1v4h-1v2h-2v2H7v-2H5v-2H3V9H2z'],
    ['#f6dbac','M6 10h2v2H7v-1H6z'],
  ],
  layers: [
    ['#819c6a','M1 9h3v1h3v1h3v-1h3V9h2v3h-2v1h-3v1H7v-1H4v-1H1z'],
    ['#d7be7f','M1 6h3V5h3V4h3v1h3v1h2v2h-2v1h-3v1H7V9H4V8H1z'],
    ['#f4dc96','M4 6h3V5h3v1h2v1H4z'],
  ],
  model: [
    ['#9ace9b','M5 1h6v5H5zM3 7h10v5h-2v3H9v-3H7v3H5v-3H3z'],
    ['#588669','M9 2h2v4H9zM11 7h2v5h-2z'],
  ],
  tools: [
    ['#a6c487','M2 1h4v1h4v2H8v2H6V4H4V3H2z'],
    ['#b99d67','M8 5h2v2h2v2h2v2h2v3h-3v-2h-2v-2H9V8H7z'],
  ],
};

export function ToolIcon({ name, color }: { name: IconName; color?: string }) {
  return <svg viewBox="0 0 16 16" width="24" height="24" aria-hidden="true" focusable="false"
    shapeRendering="crispEdges" className={color ? 'pixel-icon tool-color-fill' : 'pixel-icon'} fill={color}>
    {sprites[name].map(([fill, d]) => <path key={d} d={d} fill={fill === 'ink' ? undefined : fill} />)}
  </svg>;
}
