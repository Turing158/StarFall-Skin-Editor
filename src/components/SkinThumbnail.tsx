import { useEffect, useRef } from 'react';
import { faceFor, SIZE } from '../editor/skin';
import type { Model, OuterLayerMode, Part } from '../editor/skin';

export function SkinThumbnail({ pixels, model, outerLayerMode = 'full', portrait = false }: {
  pixels: Uint8ClampedArray;
  model: Model;
  outerLayerMode?: OuterLayerMode;
  portrait?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const source = document.createElement('canvas');
    source.width = source.height = SIZE;
    source.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels), SIZE, SIZE), 0, 0);
    const context = canvas.current!.getContext('2d')!;
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.imageSmoothingEnabled = false;
    const armWidth = model === 'slim' ? 3 : 4;
    const positions: [Part, number, number][] = portrait ? [['head', 0, 0]] : [
      ['head', 6, 1], ['body', 6, 9], ['rightArm', 6 - armWidth, 9],
      ['leftArm', 14, 9], ['rightLeg', 6, 21], ['leftLeg', 10, 21],
    ];
    for (const [part, x, y] of positions) {
      for (const layer of ['base', 'outer'] as const) {
        const face = faceFor(part, layer, 'front', model, outerLayerMode);
        if (!face) continue;
        context.drawImage(source, face.x, face.y, face.width, face.height, x, y, face.width, face.height);
      }
    }
  }, [pixels, model, outerLayerMode, portrait]);

  return <canvas ref={canvas} width={portrait ? 8 : 20} height={portrait ? 8 : 34} className="skin-thumbnail" aria-hidden="true" />;
}
