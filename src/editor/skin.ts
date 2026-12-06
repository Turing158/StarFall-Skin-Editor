export type Part = 'head' | 'body' | 'rightArm' | 'leftArm' | 'rightLeg' | 'leftLeg';
export type Layer = 'base' | 'outer';
export type Model = 'classic' | 'slim';
export type OuterLayerMode = 'full' | 'head-only';
export type FaceName = 'right' | 'left' | 'top' | 'bottom' | 'front' | 'back';
export type ShadingTool = 'shadow' | 'highlight';
export type PaletteTool = 'skin' | 'hair';
export type ColorTool = 'pencil' | 'fill' | PaletteTool;
export type PencilTool = 'pencil' | 'brush' | 'line';
export type RecentColorTool = PencilTool | 'fill';
export type Tool = ColorTool | PencilTool | 'eraser' | 'picker' | ShadingTool;
export type Mode = '2d' | '3d';
export type Rgba = [number, number, number, number];
export interface Face {
  key: string;
  part: Part;
  layer: Layer;
  name: FaceName;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PixelHit { x: number; y: number; face: Face }

export const SIZE = 64;
export const PARTS: Part[] = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];
export const PART_LABELS: Record<Part, string> = {
  head: '头部', body: '身体', rightArm: '右臂', leftArm: '左臂', rightLeg: '右腿', leftLeg: '左腿',
};
export const FACE_LABELS: Record<FaceName, string> = {
  front: '正面', back: '背面', left: '左侧', right: '右侧', top: '顶部', bottom: '底部',
};

export function dimensions(part: Part, model: Model): [number, number, number] {
  if (part === 'head') return [8, 8, 8];
  if (part === 'body') return [8, 12, 4];
  return [part.endsWith('Arm') && model === 'slim' ? 3 : 4, 12, 4];
}

const origins: Record<Part, Record<Layer, [number, number]>> = {
  head: { base: [0, 0], outer: [32, 0] },
  body: { base: [16, 16], outer: [16, 32] },
  rightArm: { base: [40, 16], outer: [40, 32] },
  leftArm: { base: [32, 48], outer: [48, 48] },
  rightLeg: { base: [0, 16], outer: [0, 32] },
  leftLeg: { base: [16, 48], outer: [0, 48] },
};

export function facesFor(part: Part, layer: Layer, model: Model): Face[] {
  const [w, h, d] = dimensions(part, model);
  const [u, v] = origins[part][layer];
  const rects: [FaceName, number, number, number, number][] = [
    ['left', u + d + w, v + d, d, h],
    ['right', u, v + d, d, h],
    ['top', u + d, v, w, d],
    ['bottom', u + d + w, v, w, d],
    ['front', u + d, v + d, w, h],
    ['back', u + d + w + d, v + d, w, h],
  ];
  return rects.map(([name, x, y, width, height]) => ({
    key: `${part}:${layer}:${name}`, part, layer, name, x, y, width, height,
  }));
}

export function allFaces(model: Model, outerLayerMode: OuterLayerMode = 'full') {
  return PARTS.flatMap(part => (['base', 'outer'] as Layer[])
    .filter(layer => layer === 'base' || outerLayerMode === 'full' || part === 'head')
    .flatMap(layer => facesFor(part, layer, model)));
}

export function faceAt(x: number, y: number, model: Model, layer: Layer, visible: Record<Part, boolean>, outerLayerMode: OuterLayerMode = 'full') {
  return allFaces(model, outerLayerMode).find(face => face.layer === layer && visible[face.part] &&
    x >= face.x && y >= face.y && x < face.x + face.width && y < face.y + face.height);
}

export function uvToPixel(u: number, v: number, face: Face): PixelHit {
  return {
    x: Math.max(face.x, Math.min(face.x + face.width - 1, Math.floor(u * SIZE))),
    y: Math.max(face.y, Math.min(face.y + face.height - 1, Math.floor((1 - v) * SIZE))),
    face,
  };
}

export function hexToRgba(hex: string): Rgba {
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), hex.length === 9 ? parseInt(hex.slice(7, 9), 16) : 255];
}

export function withColorAlpha(hex: string, alpha: number) {
  const byte = Number.isFinite(alpha) ? Math.max(0, Math.min(255, Math.round(alpha))) : 255;
  return hex.slice(0, 7).toUpperCase() + (byte === 255 ? '' : byte.toString(16).padStart(2, '0').toUpperCase());
}

export function rgbaToHex(color: ArrayLike<number>) {
  const rgb = '#' + Array.from(color).slice(0, 3).map(c => c.toString(16).padStart(2, '0')).join('');
  return withColorAlpha(rgb, color[3] ?? 255);
}

export function createWhiteSkin() {
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (const face of PARTS.flatMap(part => facesFor(part, 'base', 'classic'))) {
    for (let y = face.y; y < face.y + face.height; y++) {
      const start = (y * SIZE + face.x) * 4;
      pixels.fill(255, start, start + face.width * 4);
    }
  }
  return pixels;
}

/** Returns the texture atlas position of a part/layer face, if that surface exists in the selected skin type. */
export function faceFor(part: Part, layer: Layer, name: FaceName, model: Model, outerLayerMode: OuterLayerMode) {
  return allFaces(model, outerLayerMode).find(face => face.part === part && face.layer === layer && face.name === name);
}

export const PALETTES = {
  mint: ['#8CC8B5', '#65A995', '#447D6D', '#DDECE4', '#F1D0B4', '#D5A88D', '#342E32', '#504449', '#3F4B58', '#667788', '#F4F0E7', '#FFFFFF'],
  sunset: ['#E9A279', '#CC775D', '#9B4D43', '#F3D9B6', '#F1C8A7', '#BE8C70', '#453438', '#6D4840', '#495A66', '#7C96A0', '#F5EBDD', '#FFFFFF'],
  midnight: ['#A49ACA', '#8077B0', '#60588E', '#DCD8ED', '#EBC7B8', '#CA9D92', '#292B3A', '#49475C', '#343F56', '#617492', '#E5EAF3', '#FFFFFF'],
};
export type TemplateId = keyof typeof PALETTES;

export function createTemplate(id: TemplateId = 'mint', model: Model = 'classic') {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const p = PALETTES[id];
  const put = (x: number, y: number, color: string) => data.set(hexToRgba(color), (y * SIZE + x) * 4);
  for (const part of PARTS) {
    for (const face of facesFor(part, 'base', model)) {
      for (let y = 0; y < face.height; y++) {
        for (let x = 0; x < face.width; x++) {
          let color: string;
          if (part === 'head') {
            color = face.name === 'top' || face.name === 'back' ? p[6] : p[4];
            if (y < 2 || (face.name !== 'front' && x < 2)) color = p[6];
            if (face.name === 'front') {
              if (y === 2 && (x === 0 || x === 6 || x === 7)) color = p[6];
              if (y === 4 && (x === 1 || x === 5)) color = p[11];
              if (y === 4 && (x === 2 || x === 6)) color = p[6];
              if (y === 6 && (x === 3 || x === 4)) color = p[5];
            }
            if (face.name === 'top' && (x + y) % 5 === 0) color = p[7];
          } else if (part === 'body') {
            color = y === 11 ? p[1] : p[0];
            if (face.name === 'front') {
              if (y < 2 && x >= 2 && x <= 5) color = p[4];
              if (y >= 2 && y <= 5 && (x === 2 || x === 5)) color = p[10];
              if (y >= 7 && y <= 9 && x >= 2 && x <= 5) color = p[1];
              if (y === 7 && x >= 2 && x <= 5) color = p[2];
            }
            if (face.name === 'back' && y < 3 && x > 1 && x < 6) color = p[1];
          } else if (part.endsWith('Arm')) {
            color = y >= 9 || face.name === 'bottom' ? p[4] : y === 8 ? p[1] : p[0];
          } else {
            color = y >= 10 || face.name === 'bottom' ? p[10] : y === 9 ? p[9] : p[8];
            if (face.name === 'back' && y > 1 && y < 5 && x > 0 && x < 3) color = p[9];
          }
          put(face.x + x, face.y + y, color);
        }
      }
    }
  }
  return data;
}
