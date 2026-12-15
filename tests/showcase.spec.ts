import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function exportShowcase(page: Page, size = 512) {
  await page.getByRole('button', { name: '导出展示图', exact: true }).click();
  await page.getByRole('menuitem', { name: `${size} × ${size} px`, exact: true }).click();
}

test('background modes export transparency, colors and centered images while retaining settings', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  const mode = page.getByRole('combobox', { name: '背景类型' });
  const selectMode = async (name: string) => {
    await mode.click();
    await page.getByRole('option', { name, exact: true }).click();
  };
  const capture = async () => {
    const pending = page.waitForEvent('download');
    await exportShowcase(page);
    const stream = await (await pending).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(chunk);
    return page.evaluate(async data => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0); bitmap.close();
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const at = (x: number, y: number) => Array.from(pixels.slice((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 4));
      return { width: canvas.width, height: canvas.height, topLeft: at(8, 8), bottomRight: at(503, 503), center: at(256, 256) };
    }, Buffer.concat(chunks).toString('base64'));
  };
  await expect(mode).toHaveText('透明背景');
  expect((await capture()).topLeft[3]).toBe(0);
  await selectMode('纯色背景');
  await page.getByLabel('背景颜色').fill('#123456');
  expect((await capture()).topLeft).toEqual([18, 52, 86, 255]);

  await selectMode('图片背景');
  await expect(page.getByLabel('背景颜色')).toBeHidden();
  await expect(page.getByRole('button', { name: '导出展示图', exact: true })).toBeDisabled();
  const files = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 120; canvas.height = 60;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#ff0000'; context.fillRect(0, 0, 120, 60);
    context.fillStyle = '#00ff00'; context.fillRect(30, 0, 60, 30);
    context.fillStyle = '#0000ff'; context.fillRect(30, 30, 60, 30);
    const wide = canvas.toDataURL().split(',')[1];
    context.clearRect(0, 0, 120, 60);
    context.fillStyle = '#ffff00'; context.fillRect(0, 30, 120, 30);
    return { wide, translucent: canvas.toDataURL().split(',')[1] };
  });
  const upload = page.getByLabel('背景图片', { exact: true });
  await upload.setInputFiles({ name: 'landscape.png', mimeType: 'image/png', buffer: Buffer.from(files.wide, 'base64') });
  await expect(page.locator('.showcase-image-name')).toHaveText('landscape.png');
  const first = await capture();
  expect(first).toMatchObject({ width: 512, height: 512, topLeft: [0, 255, 0, 255], bottomRight: [0, 0, 255, 255] });
  expect(first.center).not.toEqual([0, 0, 255, 255]);
  await page.getByRole('button', { name: '导出展示图', exact: true }).click();
  await expect(page.locator('.showcase-export-info')).toContainText('图片背景');
  await page.keyboard.press('Escape');
  const originalUrl = await page.locator('.showcase-stage').evaluate(element => (element as HTMLElement).style.backgroundImage);
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await expect(mode).toHaveText('图片背景');
  expect(await capture()).toEqual(first);

  await selectMode('透明背景');
  expect((await capture()).topLeft[3]).toBe(0);
  await selectMode('纯色背景');
  await expect(page.getByLabel('背景颜色')).toHaveValue('#123456');
  await selectMode('图片背景');
  expect(await capture()).toEqual(first);
  await upload.setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(page.getByRole('alert')).toContainText('无法读取这张图片');
  expect(await capture()).toEqual(first);
  await upload.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('text') });
  await expect(page.getByRole('alert')).toContainText('请选择 PNG、JPG 或 WebP');
  await upload.setInputFiles({ name: 'transparent.png', mimeType: 'image/png', buffer: Buffer.from(files.translucent, 'base64') });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.showcase-image-name')).toHaveText('transparent.png');
  expect(await capture()).toMatchObject({ topLeft: [0, 0, 0, 0], bottomRight: [255, 255, 0, 255] });
  expect(await page.evaluate(async css => {
    try { await fetch(css.slice(5, -2)); return false; } catch { return true; }
  }, originalUrl)).toBe(true);
  for (const viewport of [{ width: 1440, height: 1080 }, { width: 375, height: 812 }, { width: 812, height: 375 }]) {
    await page.setViewportSize(viewport);
    await mode.scrollIntoViewIfNeeded();
    await mode.click();
    await expect(page.getByRole('option', { name: '图片背景', exact: true })).toBeInViewport();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: `artifacts/showcase-image-background-${viewport.width}.png`, fullPage: true });
  }
});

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
  const workbench = page.locator('#workspace');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '返回编辑', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('complementary', { name: '动作工具栏' }).getByRole('button', { name: '站立', exact: true })).toBeVisible();
  await expect(page.getByRole('complementary', { name: '动作与展示设置' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toBeHidden();
  await expect(page.getByTestId('canvas-2d')).toBeHidden();
  await expect(workbench.getByRole('combobox', { name: '展示图尺寸' })).toHaveCount(0);
  await expect(workbench.getByText('游戏用皮肤请点击顶部「导出」。', { exact: true })).toHaveCount(0);
  await expect(workbench.getByRole('button', { name: '播放动作' })).toBeDisabled();
  await expect(workbench.getByRole('combobox', { name: '播放速度' })).toBeDisabled();
  await workbench.getByRole('button', { name: '行走', exact: true }).click();
  const progress = workbench.getByRole('slider', { name: '动作进度' });
  await expect(progress).toHaveValue('13');
  await workbench.getByRole('button', { name: '播放动作' }).click();
  await expect.poll(() => progress.inputValue()).not.toBe('13');
  await workbench.getByRole('button', { name: '暂停动作' }).click();
  await progress.fill('25');
  await progress.focus();
  await page.keyboard.press('ArrowRight');
  await expect(progress).toHaveValue('26');
  await workbench.getByRole('combobox', { name: '播放速度' }).click();
  await workbench.getByRole('option', { name: '2× 速度', exact: true }).click();
  await workbench.getByRole('combobox', { name: '展示视角' }).click();
  await workbench.getByRole('option', { name: '背面', exact: true }).click();
  const exportButton = workbench.getByRole('button', { name: '导出展示图', exact: true });
  await exportButton.click();
  const sizeMenu = page.getByRole('menu', { name: '展示图尺寸' });
  const info = page.locator('.showcase-export-info');
  await expect(info).toHaveText('PNG · 1024 × 1024 · 透明背景');
  await expect(sizeMenu.locator('svg, [data-selected], [aria-selected]')).toHaveCount(0);
  await sizeMenu.getByRole('menuitem', { name: '2048 × 2048 px', exact: true }).hover();
  await expect(info).toHaveText('PNG · 2048 × 2048 · 透明背景');
  await expect(info.locator('span')).toHaveCSS('animation-name', 'showcase-export-info-in');
  await sizeMenu.getByRole('menuitem', { name: '512 × 512 px', exact: true }).hover();
  await expect(info).toHaveText('PNG · 512 × 512 · 透明背景');
  await page.keyboard.press('Escape');
  await workbench.getByRole('button', { name: '播放动作' }).click();
  const pending = page.waitForEvent('download');
  await exportShowcase(page);
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/-展示图-行走-512\.png$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const png = Buffer.concat(chunks);
  expect(png.readUInt32BE(16)).toBe(512);
  expect(png.readUInt32BE(20)).toBe(512);
  await expect(workbench.getByRole('button', { name: '播放动作' })).toBeEnabled();
  const paused = await progress.inputValue();
  await workbench.getByRole('button', { name: '放大展示模型' }).click();
  await expect(progress).toHaveValue(paused);
  await page.keyboard.press('b');
  await page.keyboard.press('2');
  await page.keyboard.press('Control+z');
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await expect(page.getByTestId('showcase-canvas')).toBeHidden();
  await expect(page.getByRole('button', { name: '动作预览', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: '2D 纹理' })).toHaveAttribute('aria-pressed', 'true');
  expect(await downloadSkin()).toEqual(before);
  await expect(page.getByRole('button', { name: '撤销', exact: false })).toBeDisabled();
});

test('switching restores drawing state and preview settings while refreshing edited skins', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2D 纹理' }).click();
  const canvas = page.getByTestId('canvas-2d');
  const hex = page.getByRole('textbox', { name: '十六进制颜色' });
  await hex.fill('#FF0000');
  await hex.press('Enter');
  await canvas.focus();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: '放大', exact: true }).click();
  await page.getByRole('button', { name: '显示像素网格' }).click();
  await page.keyboard.press('Shift+b');
  await page.getByRole('slider', { name: '笔刷大小', exact: true }).fill('5');
  const zoomControl = page.getByRole('group', { name: '2D 视图控制', exact: true }).locator('.view-reset');
  const zoom = await zoomControl.innerText();
  const exportPreview = async () => {
    const pending = page.waitForEvent('download');
    await exportShowcase(page);
    const stream = await (await pending).createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream!) chunks.push(chunk);
    return Buffer.concat(chunks);
  };
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await page.getByRole('button', { name: '奔跑', exact: true }).click();
  await page.getByRole('slider', { name: '动作进度' }).fill('35');
  await page.getByRole('combobox', { name: '播放速度' }).click();
  await page.getByRole('option', { name: '1.5× 速度', exact: true }).click();
  await page.getByRole('button', { name: '显示外层', exact: true }).click();
  await page.getByRole('button', { name: '显示草方块底座' }).click();
  await page.getByRole('combobox', { name: '背景类型' }).click();
  await page.getByRole('option', { name: '纯色背景', exact: true }).click();
  await page.getByRole('combobox', { name: '展示视角' }).click();
  await page.getByRole('option', { name: '正面', exact: true }).click();
  await page.getByRole('button', { name: '放大展示模型' }).click();
  const before = await exportPreview();
  // Drawing shortcuts must not change the hidden editor or its history.
  await page.keyboard.press('e');
  await page.keyboard.press('2');
  await page.keyboard.press('Control+z');
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await expect(page.getByRole('button', { name: '2D 纹理' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '笔刷 (Shift + B)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', { name: '笔刷大小', exact: true })).toHaveValue('5');
  await expect(hex).toHaveValue('#FF0000');
  await expect(zoomControl).toHaveText(zoom);
  await expect(page.getByRole('button', { name: '显示像素网格' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: '重做', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await expect(page.getByRole('button', { name: '奔跑', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', { name: '动作进度' })).toHaveValue('35');
  await expect(page.getByRole('combobox', { name: '播放速度' })).toHaveText('1.5× 速度');
  await expect(page.getByRole('button', { name: '显示外层', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: '显示草方块底座' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('combobox', { name: '背景类型' })).toHaveText('纯色背景');
  expect(await exportPreview()).toEqual(before);
  await page.getByRole('button', { name: '播放动作' }).click();
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await hex.fill('#00FF00');
  await hex.press('Enter');
  await canvas.focus();
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await expect(page.getByRole('button', { name: '播放动作' })).toBeEnabled();
  await page.getByRole('slider', { name: '动作进度' }).fill('35');
  expect(await exportPreview()).not.toEqual(before);
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  expect(await exportPreview()).toEqual(before);
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await page.getByRole('button', { name: '3D 模型' }).click();
  await page.getByRole('combobox', { name: '模型视角' }).click();
  await page.getByRole('option', { name: '背面', exact: true }).click();
  await page.getByRole('switch', { name: '手臂模型：标准 / 纤细' }).click();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  expect(await exportPreview()).not.toEqual(before);
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await expect(page.getByRole('button', { name: '3D 模型' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: '模型视角' })).toContainText('背面');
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

test('preview camera presets work from a free view and scene toggles support the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  const settings = page.getByRole('complementary', { name: '动作与展示设置' });
  const selector = settings.getByRole('combobox', { name: '展示视角' });
  const list = settings.getByRole('listbox', { name: '展示视角' });
  await expect(selector).toBeEnabled();
  await page.getByTestId('showcase-canvas').click();
  await expect(selector).toContainText('自由视角');
  await selector.press('ArrowDown');
  await expect(list).toBeVisible();
  await expect(list.getByRole('option', { selected: true })).toHaveCount(0);
  await selector.press('ArrowDown');
  await selector.press('Enter');
  await expect(selector).toContainText('正面');
  await expect(selector).toBeFocused();
  await expect(list).toBeHidden();
  await selector.click();
  await expect(list.getByRole('option', { name: '正面', exact: true })).toHaveAttribute('aria-selected', 'true');
  await selector.press('Escape');
  await expect(list).toBeHidden();
  await selector.click();
  const background = settings.getByRole('combobox', { name: '背景类型' });
  await background.press('Space');
  await expect(list).toBeHidden();
  await background.press('ArrowDown');
  await background.press('Enter');
  await expect(settings.getByLabel('背景颜色')).toBeVisible();
  const outer = settings.getByRole('button', { name: '显示外层', exact: true });
  await outer.press('Space');
  await expect(outer).toHaveAttribute('aria-pressed', 'false');
  await outer.press('Enter');
  await expect(outer).toHaveAttribute('aria-pressed', 'true');
});

test('export errors can be retried and a lost context can be reopened', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  const workbench = page.locator('#workspace');
  await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      HTMLCanvasElement.prototype.toBlob = original;
      if (this.width === 512) callback(null);
      else original.call(this, callback, ...args);
    };
  });
  await exportShowcase(page);
  await expect(workbench.getByRole('alert')).toContainText('导出失败');
  const download = page.waitForEvent('download');
  await exportShowcase(page);
  await download;
  const selector = workbench.getByRole('combobox', { name: '展示视角' });
  await selector.click();
  await workbench.getByTestId('showcase-canvas').evaluate(canvas => canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await expect(workbench.getByRole('alert')).toContainText('预览暂时中断');
  await expect(workbench.getByRole('button', { name: '导出展示图', exact: true })).toBeDisabled();
  await expect(selector).toBeDisabled();
  await expect(selector).toHaveAttribute('aria-expanded', 'false');
  await expect(workbench.getByRole('listbox', { name: '展示视角' })).toBeHidden();
  await expect(workbench.getByRole('button', { name: '显示外层', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await expect(workbench.getByRole('button', { name: '导出展示图', exact: true })).toBeEnabled();
});

test('mode transitions keep the workbench, controls and page height stationary', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const bounds = () => page.evaluate(() => ({
    panels: ['#workspace', '.tool-rail', '.workspace-card', '.inspector-slot', '.canvas-header', '.showcase-toggle', '.canvas-export-slot', '.app-footer'].map(selector => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return [rect.x + scrollX, rect.y + scrollY, rect.width, rect.height];
    }),
    pageHeight: document.documentElement.scrollHeight,
  }));
  const finish = () => page.evaluate(() => {
    document.getElementById('workspace')!.getAnimations({ subtree: true }).forEach(animation => animation.finish());
  });
  const toggle = async () => {
    await page.evaluate(async () => {
      document.querySelector<HTMLButtonElement>('.showcase-toggle')!.click();
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      document.getElementById('workspace')!.getAnimations({ subtree: true }).forEach(animation => {
        animation.pause();
        animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) / 2;
      });
    });
  };
  const expectTransition = async () => {
    // The export button also changes its disabled opacity while WebGL initializes.
    const panels = await page.locator('.mode-panel, .mode-tabs').evaluateAll(elements => elements.map(element => {
      const style = getComputedStyle(element);
      return { opacity: Number(style.opacity), offset: new DOMMatrixReadOnly(style.transform).m42, panel: element.classList.contains('mode-panel') };
    }));
    for (const { opacity, offset, panel } of panels) {
      expect(opacity).toBeGreaterThan(0);
      expect(opacity).toBeLessThan(1);
      if (panel) {
        expect(Math.abs(offset)).toBeGreaterThan(0);
        expect(Math.abs(offset)).toBeLessThan(12);
      }
    }
  };
  for (const viewport of [{ width: 1440, height: 1080 }, { width: 768, height: 1024 }, { width: 600, height: 900 }, { width: 375, height: 812 }, { width: 320, height: 740 }, { width: 812, height: 375 }]) {
    await page.setViewportSize(viewport);
    await finish();
    const before = await bounds();
    await toggle();
    expect(await bounds()).toEqual(before);
    await expectTransition();
    await expect(page.locator('.editor-surface')).toHaveAttribute('inert', '');
    await finish();
    expect(await bounds()).toEqual(before);
    await expect(page.getByTestId('canvas-3d')).toBeHidden();
    await expect(page.getByTestId('showcase-canvas')).toBeVisible();
    if (viewport.width === 375 || viewport.width === 1440) await page.screenshot({ path: `artifacts/showcase-stable-preview-${viewport.width}.png`, fullPage: true });
    await toggle();
    expect(await bounds()).toEqual(before);
    await expectTransition();
    await finish();
    expect(await bounds()).toEqual(before);
    await expect(page.getByTestId('showcase-canvas')).toBeHidden();
    if (viewport.width === 375 || viewport.width === 1440) await page.screenshot({ path: `artifacts/showcase-stable-editor-${viewport.width}.png`, fullPage: true });
  }
  // Reverse an unfinished transition without leaving stale visibility or input state.
  await toggle();
  await toggle();
  await finish();
  await expect(page.locator('.editor-surface')).not.toHaveAttribute('inert');
  await expect(page.getByTestId('showcase-canvas')).toBeHidden();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const before = await bounds();
  await toggle();
  expect(await bounds()).toEqual(before);
  await expectTransition();
  await expect(page.locator('.showcase-preview')).toHaveCSS('transition-duration', '0.32s, 0.32s, 0s');
  await page.setViewportSize({ width: 375, height: 812 });
  await finish();
  const resized = await bounds();
  await toggle();
  expect(await bounds()).toEqual(resized);
  await expectTransition();
  await finish();
  await expect(page.getByTestId('showcase-canvas')).toBeHidden();
  await expect(page.getByTestId('canvas-3d')).toBeVisible();
});

test.describe('touch and responsive presentation', () => {
  test.use({ hasTouch: true, reducedMotion: 'reduce' });
  test('controls fit small screens, stay keyboard accessible and do not autoplay', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/');
    for (const viewport of [{ width: 320, height: 740 }, { width: 375, height: 812 }, { width: 768, height: 1024 }, { width: 1440, height: 1080 }, { width: 812, height: 375 }]) {
      await page.setViewportSize(viewport);
      await page.getByRole('button', { name: '动作预览', exact: true }).tap();
      const workbench = page.locator('#workspace');
      await workbench.getByRole('button', { name: '挥手', exact: true }).tap();
      await expect(workbench.getByRole('button', { name: '播放动作' })).toBeEnabled();
      await expect(workbench.getByRole('slider', { name: '动作进度' })).toHaveValue('13');
      await workbench.getByRole('combobox', { name: '播放速度' }).tap();
      await workbench.getByRole('option', { name: '1.5× 速度', exact: true }).tap();
      const exportButton = workbench.getByRole('button', { name: '导出展示图', exact: true });
      await exportButton.tap();
      const sizeMenu = page.getByRole('menu', { name: '展示图尺寸' });
      const items = sizeMenu.getByRole('menuitem');
      await expect(sizeMenu).toBeInViewport();
      await expect(items).toHaveText(['512 × 512 px', '1024 × 1024 px', '2048 × 2048 px']);
      const menuBounds = await page.locator('.showcase-export-menu').boundingBox();
      expect(menuBounds!.x).toBeGreaterThanOrEqual(0);
      expect(menuBounds!.x + menuBounds!.width).toBeLessThanOrEqual(viewport.width);
      expect(menuBounds!.y).toBeGreaterThanOrEqual(0);
      expect(menuBounds!.y + menuBounds!.height).toBeLessThanOrEqual(viewport.height);
      if (viewport.width === 375 || viewport.width === 1440) await page.screenshot({ path: `artifacts/showcase-export-menu-${viewport.width}.png`, fullPage: true });
      await page.keyboard.press('End');
      await expect(items.last()).toBeFocused();
      await expect(page.locator('.showcase-export-info')).toContainText('PNG · 2048 × 2048');
      await expect(page.locator('.showcase-export-info > span')).toHaveCSS('animation-name', 'none');
      await page.keyboard.press('Home');
      await expect(items.first()).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(sizeMenu).toBeHidden();
      await expect(exportButton).toBeFocused();
      await exportButton.press('ArrowDown');
      await expect(items.first()).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(items.nth(1)).toBeFocused();
      await page.keyboard.press('ArrowUp');
      const download = page.waitForEvent('download');
      await page.keyboard.press('Enter');
      expect((await download).suggestedFilename()).toMatch(/-512\.png$/);
      await expect(sizeMenu).toBeHidden();
      await exportButton.click();
      await expect(page.locator('.showcase-export-info')).toContainText('PNG · 512 × 512');
      await page.keyboard.press('Tab');
      await expect(sizeMenu).toBeHidden();
      await exportButton.tap();
      await page.touchscreen.tap(2, 2);
      await expect(sizeMenu).toBeHidden();
      await workbench.getByRole('combobox', { name: '展示视角' }).tap();
      await workbench.getByRole('option', { name: '右侧', exact: true }).tap();
      await expect(workbench.getByRole('combobox', { name: '展示视角' })).toContainText('右侧');
      await workbench.getByRole('combobox', { name: '背景类型' }).tap();
      await workbench.getByRole('option', { name: '纯色背景', exact: true }).tap();
      await expect(workbench.getByLabel('背景颜色')).toBeVisible();
      const base = workbench.getByRole('button', { name: '显示草方块底座' });
      if (await base.getAttribute('aria-pressed') === 'false') await base.tap();
      const bounds = await workbench.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const toggle = element.querySelector('.showcase-toggle')!.getBoundingClientRect();
        const exportButton = element.querySelector('.canvas-export')!.getBoundingClientRect();
        const rail = element.querySelector('.tool-rail')!.getBoundingClientRect();
        const preview = element.querySelector('.workspace-card')!.getBoundingClientRect();
        const settings = element.querySelector('.inspector-slot')!.getBoundingClientRect();
        const canvas = element.querySelector('canvas[data-testid="showcase-canvas"]')!.getBoundingClientRect();
        return { left: rect.left, right: rect.right, pageOverflow: document.documentElement.scrollWidth - innerWidth,
          toggleLeftOfExport: toggle.right <= exportButton.left && Math.abs(toggle.y - exportButton.y) < 3,
          columns: rail.right <= preview.left && preview.right <= settings.left,
          canvasWidth: canvas.width, canvasHeight: canvas.height };
      });
      expect(bounds.left).toBeGreaterThanOrEqual(0);
      expect(bounds.right).toBeLessThanOrEqual(viewport.width);
      expect(bounds.pageOverflow).toBeLessThanOrEqual(1);
      expect(bounds.toggleLeftOfExport).toBe(true);
      expect(bounds.canvasWidth).toBeGreaterThan(150);
      expect(bounds.canvasHeight).toBeGreaterThan(250);
      expect(bounds.canvasHeight).toBeLessThanOrEqual(600);
      if (viewport.width > 720) expect(bounds.columns).toBe(true);
      if (viewport.width === 375 || viewport.width === 1440) await page.screenshot({ path: `artifacts/showcase-workbench-${viewport.width}.png`, fullPage: true });
      await page.getByRole('button', { name: '返回编辑', exact: true }).focus();
      await page.keyboard.press('Space');
      await expect(page.getByRole('button', { name: '动作预览', exact: true })).toBeFocused();
    }
  });
});
