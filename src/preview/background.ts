export const SHOWCASE_BACKGROUNDS = [
  { value: 'transparent', label: '透明背景' },
  { value: 'solid', label: '纯色背景' },
  { value: 'image', label: '图片背景' },
] as const;
export type ShowcaseBackgroundMode = typeof SHOWCASE_BACKGROUNDS[number]['value'];
export interface BackgroundImage { image: HTMLImageElement; url: string; name: string }

/** The caller owns the object URL after decoding succeeds. */
export async function loadBackgroundImage(file: File): Promise<BackgroundImage> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('请选择 PNG、JPG 或 WebP 图片。');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, url, name: file.name };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('无法读取这张图片，请重新选择。');
  }
}

/** Match the preview's centered background-size: cover at the export dimensions. */
export function drawBackgroundImage(context: CanvasRenderingContext2D, image: HTMLImageElement, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  context.drawImage(image, (image.naturalWidth - sourceWidth) / 2, (image.naturalHeight - sourceHeight) / 2,
    sourceWidth, sourceHeight, 0, 0, width, height);
}
