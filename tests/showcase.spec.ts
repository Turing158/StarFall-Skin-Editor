import { expect, test } from '@playwright/test';

test('actions play, pause, seek and export without changing skin pixels or editor state', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2D 纹理' }).click();
  const downloadSkin = async () => {
    const pending = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出当前皮肤', exact: true }).click();
    const stream = await (await pending).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(chunk);
    return Buffer.concat(chunks);
  };
  const before = await downloadSkin();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '动作预览与展示图' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: '播放动作' })).toBeDisabled();
  await dialog.getByRole('button', { name: '行走', exact: true }).click();
  const progress = dialog.getByRole('slider', { name: '动作进度' });
  await expect(progress).toHaveValue('13');
  await dialog.getByRole('button', { name: '播放动作' }).click();
  await expect.poll(() => progress.inputValue()).not.toBe('13');
  await dialog.getByRole('button', { name: '暂停动作' }).click();
  await progress.fill('25');
  await progress.focus();
  await page.keyboard.press('ArrowRight');
  await expect(progress).toHaveValue('26');
  await dialog.getByLabel('播放速度').selectOption('2');
  await dialog.getByLabel('展示视角', { exact: true }).selectOption('back');
  await dialog.getByLabel('展示图尺寸').selectOption('512');
  await dialog.getByRole('button', { name: '播放动作' }).click();
  const pending = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '导出展示图', exact: true }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/-展示图-行走-512\.png$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const png = Buffer.concat(chunks);
  expect(png.readUInt32BE(16)).toBe(512);
  expect(png.readUInt32BE(20)).toBe(512);
  await expect(dialog.getByRole('button', { name: '播放动作' })).toBeEnabled();
  const paused = await progress.inputValue();
  await dialog.getByRole('button', { name: '放大展示模型' }).click();
  await expect(progress).toHaveValue(paused);
  await page.keyboard.press('b');
  await page.keyboard.press('2');
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button', { name: '动作预览', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: '2D 纹理' })).toHaveAttribute('aria-pressed', 'true');
  expect(await downloadSkin()).toEqual(before);
  await expect(page.getByRole('button', { name: '撤销', exact: false })).toBeDisabled();
});

test.describe('high-density display exports', () => {
  test.use({ deviceScaleFactor: 2 });

  for (const model of ['classic', 'slim'] as const) {
    test(`${model}: rendered PNGs preserve alpha, current pose and camera, excluding hover pixels`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.goto('/');
      const result = await page.evaluate(async model => {
        const scenePath = '/src/preview/showcase.ts';
        const documentPath = '/src/editor/document.ts';
        const skinPath = '/src/editor/skin.ts';
        const { ShowcaseScene } = await import(scenePath) as typeof import('../src/preview/showcase');
        const { SkinDocument } = await import(documentPath) as typeof import('../src/editor/document');
        const { faceFor, createTemplate } = await import(skinPath) as typeof import('../src/editor/skin');
        const skin = new SkinDocument();
        skin.replaceInitial(createTemplate(), 'Showcase', model);
        const original = skin.pixels.slice();
        const snapshot = skin.getSnapshot();
        const face = faceFor('head', 'base', 'front', model)!;
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;inset:0;width:320px;height:320px';
        document.body.append(host);
        const scene = new ShowcaseScene(host, skin, { onPhase() {}, onOrbit() {}, onError(message) { throw new Error(message); } });
        const capture = async (size = 512) => {
          const bitmap = await createImageBitmap(await scene.exportPng(size));
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          const context = canvas.getContext('2d')!;
          context.drawImage(bitmap, 0, 0);
          bitmap.close();
          return context.getImageData(0, 0, size, size);
        };
        try {
          await new Promise(requestAnimationFrame);
          scene.view('front');
          const stand = await capture();
          skin.previewHover('3d', { face, x: face.x + 3, y: face.y + 3 }, 'brush', '#FF0000', 20, 8);
          const hover = await capture();
          scene.setAction('walk'); scene.seek(0.25);
          const walk = await capture();
          scene.setAction('wave'); scene.seek(0.25);
          const wave = await capture();
          scene.setAction('stand');
          const restored = await capture();
          scene.view('back');
          const back = await capture();
          scene.configure({ background: '#123456', base: true, outer: true });
          const solid = await capture(1024);
          scene.configure({ background: null, base: false, outer: false });
          const canvas = host.querySelector('canvas')!;
          const bufferChanges = new MutationObserver(() => {});
          bufferChanges.observe(canvas, { attributeFilter: ['width', 'height'], attributeOldValue: true });
          const largeCapture = capture(2048);
          // The export restores the preview synchronously, so include intermediate canvas sizes.
          const maxBufferSize = Math.max(canvas.width, canvas.height, ...bufferChanges.takeRecords().map(record => Number(record.oldValue)));
          bufferChanges.disconnect();
          const large = await largeCapture;
          return {
            alpha: stand.data[3], visiblePixels: stand.data.filter((value, i) => i % 4 === 3 && value > 0).length,
            hoverIgnored: stand.data.every((value, i) => hover.data[i] === value),
            walkChanged: stand.data.some((value, i) => walk.data[i] !== value),
            waveChanged: stand.data.some((value, i) => wave.data[i] !== value),
            restored: stand.data.every((value, i) => restored.data[i] === value),
            cameraChanged: stand.data.some((value, i) => back.data[i] !== value),
            solidCorner: Array.from(solid.data.slice(0, 4)), sizes: [stand.width, solid.width, large.width],
            allSolid: solid.data.every((value, i) => i % 4 !== 3 || value === 255),
            largeAlpha: large.data[3], canvasSize: [canvas.width, canvas.height], maxBufferSize,
            unchanged: skin.pixels.every((value, i) => value === original[i]) && skin.getSnapshot() === snapshot,
          };
        } finally { scene.dispose(); host.remove(); }
      }, model);
      expect(result).toMatchObject({ alpha: 0, hoverIgnored: true, walkChanged: true, waveChanged: true, restored: true, cameraChanged: true, solidCorner: [18, 52, 86, 255], sizes: [512, 1024, 2048], allSolid: true, largeAlpha: 0, canvasSize: [640, 640], maxBufferSize: 2048, unchanged: true });
      expect(result.visiblePixels).toBeGreaterThan(10_000);
    });
  }
});

test('export errors can be retried and a lost context can be reopened', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('展示图尺寸').selectOption('512');
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      HTMLCanvasElement.prototype.toBlob = original;
      if (this.width === 512) callback(null);
      else original.call(this, callback, ...args);
    };
  });
  await dialog.getByRole('button', { name: '导出展示图', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('导出失败');
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: '导出展示图', exact: true }).click();
  await download;
  await dialog.getByTestId('showcase-canvas').evaluate(canvas => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await expect(dialog.getByRole('alert')).toContainText('预览暂时中断');
  await expect(dialog.getByRole('button', { name: '导出展示图', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: '关闭弹窗' }).click();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await expect(dialog.getByRole('button', { name: '导出展示图', exact: true })).toBeEnabled();
});

test.describe('touch and responsive presentation', () => {
  test.use({ hasTouch: true, reducedMotion: 'reduce' });
  test('controls fit small screens, stay keyboard accessible and do not autoplay', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    for (const viewport of [{ width: 320, height: 740 }, { width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1440, height: 1080 }, { width: 812, height: 375 }]) {
      await page.setViewportSize(viewport);
      await page.getByRole('button', { name: '动作预览', exact: true }).tap();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: '挥手', exact: true }).tap();
      await expect(dialog.getByRole('button', { name: '播放动作' })).toBeEnabled();
      await expect(dialog.getByRole('slider', { name: '动作进度' })).toHaveValue('13');
      await dialog.getByLabel('透明背景', { exact: true }).uncheck();
      await expect(dialog.getByLabel('背景颜色')).toBeVisible();
      await dialog.getByLabel('显示草方块底座').check();
      const bounds = await dialog.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const content = element.querySelector('.showcase-content')!;
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, overflow: content.scrollWidth - content.clientWidth, pageOverflow: document.documentElement.scrollWidth - innerWidth };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.top).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(viewport.width);
      expect(bounds.bottom).toBeLessThanOrEqual(viewport.height);
      expect(bounds.overflow).toBeLessThanOrEqual(1);
      expect(bounds.pageOverflow).toBeLessThanOrEqual(1);
      await dialog.getByRole('button', { name: '导出展示图', exact: true }).focus();
      await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: '关闭弹窗' })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: '动作预览', exact: true })).toBeFocused();
    }
  });
});
