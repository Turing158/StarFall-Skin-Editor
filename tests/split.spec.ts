import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

async function storedPixels(page: Page) {
  return page.evaluate(() => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open('skin-studio', 1);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('projects').objectStore('projects').get('current');
      read.onsuccess = () => { db.close(); resolve(Array.from(read.result.pixels)); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
    open.onerror = () => reject(open.error);
  }));
}

async function texturePoint(page: Page, x: number, y: number) {
  const bounds = (await page.getByTestId('canvas-2d').boundingBox())!;
  return { x: bounds.x + (x + 0.5) / 64 * bounds.width, y: bounds.y + (y + 0.5) / 64 * bounds.height };
}

async function headPoint(page: Page, x: number, y: number, outer = false) {
  const bounds = (await page.getByTestId('canvas-3d').boundingBox())!;
  const size = outer ? 9 : 8;
  const scale = bounds.height / (2 * Math.tan(34 * Math.PI / 360) * (78 - size / 2));
  return { x: bounds.x + bounds.width / 2 + ((x + 0.5) / 8 * size - size / 2) * scale,
    y: bounds.y + bounds.height / 2 - (12 + size / 2 - (y + 0.5) / 8 * size) * scale };
}

async function frontView(page: Page) {
  await page.getByRole('combobox', { name: '模型视角', exact: true }).click();
  await page.getByRole('option', { name: '正面', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.save-state')).toHaveText('已保存到本地', { timeout: 20_000 });
  await page.getByRole('button', { name: '同屏', exact: true }).click();
  await frontView(page);
});

test('linked hover marks both canvases without saving pixels, history or PNG overlays', async ({ page }) => {
  const initial = await storedPixels(page);
  const point2D = await texturePoint(page, 11, 11);
  await page.mouse.move(point2D.x, point2D.y);
  await expect(page.getByTestId('canvas-3d')).toHaveAttribute('aria-description', '关联像素：11, 11');
  await expect(page.locator('.cursor-status')).toContainText('头部 · 内层 · 正面 · 11, 11');
  const linked = await page.getByTestId('canvas-3d').screenshot();
  await page.mouse.move(1, 1);
  await expect(page.getByTestId('canvas-3d')).not.toHaveAttribute('aria-description');
  expect(await page.getByTestId('canvas-3d').screenshot()).not.toEqual(linked);

  const point3D = await headPoint(page, 3, 3);
  await page.getByTestId('canvas-3d').focus();
  await page.mouse.move(point3D.x, point3D.y);
  await expect(page.getByTestId('canvas-2d')).toHaveAttribute('aria-description', '关联像素：11, 11');
  await expect.poll(() => page.getByTestId('canvas-2d').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let gold = 0;
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] === 255 && pixels[i + 1] === 225 && pixels[i + 2] === 157) gold++;
    return gold;
  })).toBeGreaterThan(0);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  expect(await storedPixels(page)).toEqual(initial);

  // Export from the keyboard while a linked hover remains visible.
  const pending = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const stream = await (await pending).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const exported = await page.evaluate(async data => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close();
    return { width: canvas.width, height: canvas.height, pixels: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data) };
  }, Buffer.concat(chunks).toString('base64'));
  expect(exported).toEqual({ width: 64, height: 64, pixels: initial });
  await page.mouse.move(1, 1);
  await expect(page.getByTestId('canvas-2d')).not.toHaveAttribute('aria-description');
});

test('both panes edit one document, share undo and keep independent zoom through mode changes', async ({ page }) => {
  const hex = page.getByRole('textbox', { name: '十六进制颜色' });
  await hex.fill('#123456'); await hex.press('Enter');
  const a = await texturePoint(page, 11, 11); await page.mouse.click(a.x, a.y);
  await expect.poll(async () => (await storedPixels(page)).slice((11 * 64 + 11) * 4, (11 * 64 + 11) * 4 + 4)).toEqual([18, 52, 86, 255]);
  await hex.fill('#ABCDEF'); await hex.press('Enter');
  const b = await headPoint(page, 4, 3); await page.mouse.click(b.x, b.y);
  await expect.poll(async () => (await storedPixels(page)).slice((11 * 64 + 12) * 4, (11 * 64 + 12) * 4 + 4)).toEqual([171, 205, 239, 255]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(async () => (await storedPixels(page)).slice((11 * 64 + 12) * 4, (11 * 64 + 12) * 4 + 4)).not.toEqual([171, 205, 239, 255]);
  await expect.poll(async () => (await storedPixels(page)).slice((11 * 64 + 11) * 4, (11 * 64 + 11) * 4 + 4)).toEqual([18, 52, 86, 255]);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(async () => (await storedPixels(page)).slice((11 * 64 + 12) * 4, (11 * 64 + 12) * 4 + 4)).toEqual([171, 205, 239, 255]);

  const controls2D = page.getByRole('group', { name: '2D 视图控制', exact: true });
  await controls2D.getByRole('button', { name: '放大', exact: true }).click();
  const zoom = await controls2D.locator('.view-reset').innerText();
  const width = (await page.getByTestId('canvas-2d').boundingBox())!.width;
  await page.getByRole('group', { name: '3D 视图控制', exact: true }).getByRole('button', { name: '放大', exact: true }).click();
  expect((await page.getByTestId('canvas-2d').boundingBox())!.width).toBe(width);
  await page.keyboard.press('1'); await expect(page.getByTestId('canvas-3d')).toBeHidden();
  await page.keyboard.press('3'); await expect(controls2D.locator('.view-reset')).toHaveText(zoom);
  await page.getByRole('button', { name: '动作预览', exact: true }).click();
  await page.getByRole('button', { name: '返回编辑', exact: true }).click();
  await expect(page.getByRole('button', { name: '同屏', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(controls2D.locator('.view-reset')).toHaveText(zoom);
  await expect(page.getByTestId('canvas-3d')).toBeVisible();
});

test('linked hover follows slim arms and outer layers, then clears on hide, orbit and dialogs', async ({ page }) => {
  await page.getByRole('switch', { name: '手臂模型：标准 / 纤细', exact: true }).click();
  await page.getByRole('button', { name: '外层', exact: true }).click();
  const arm = await texturePoint(page, 53, 54);
  await page.mouse.move(arm.x, arm.y);
  await expect(page.getByTestId('canvas-3d')).toHaveAttribute('aria-description', '关联像素：53, 54');
  await expect(page.locator('.cursor-status')).toContainText('左臂 · 外层 · 正面');
  const a = await headPoint(page, 3, 3, true); await page.mouse.move(a.x, a.y);
  await expect(page.getByTestId('canvas-2d')).toHaveAttribute('aria-description', '关联像素：43, 11');
  await page.getByRole('button', { name: '隐藏头部', exact: true }).click();
  await expect(page.getByTestId('canvas-2d')).not.toHaveAttribute('aria-description');
  await page.getByRole('button', { name: '显示头部', exact: true }).click();
  await page.mouse.move(a.x, a.y);
  await expect(page.getByTestId('canvas-2d')).toHaveAttribute('aria-description');
  await page.keyboard.press('h');
  await expect(page.getByTestId('canvas-2d')).not.toHaveAttribute('aria-description');
  await page.keyboard.press('h');
  await page.mouse.move(a.x + 1, a.y);
  await page.keyboard.press('?');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByTestId('canvas-2d')).not.toHaveAttribute('aria-description');
  await page.keyboard.press('Escape');
  await page.keyboard.press('2');
  await expect(page.getByTestId('canvas-2d')).toBeHidden();
  await expect(page.getByTestId('canvas-3d')).not.toHaveAttribute('aria-description');
});

test('split layout fits desktop, mobile and landscape, with touch editing and keyboard linking', async ({ page }) => {
  for (const [width, height] of [[1440, 1080], [1024, 900], [768, 1024], [812, 375], [375, 812], [320, 740]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => {
      const a = (await page.locator('.view-2d').boundingBox())!;
      const b = (await page.locator('.view-3d').boundingBox())!;
      return width === 1440 ? Math.abs(a.y - b.y) < 1 && b.x >= a.x + a.width - 1 : Math.abs(a.x - b.x) < 1 && b.y >= a.y + a.height - 1;
    }).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const canvas = page.getByTestId('canvas-2d');
    const bounds = (await canvas.boundingBox())!;
    const panel = (await page.locator('.view-2d').boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(panel.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(panel.x + panel.width);
    await expect(page.getByRole('group', { name: '2D 视图控制', exact: true }).locator('.view-reset')).toHaveText('100%');
    if (width === 375 || width === 1440) await page.locator('.workspace-card').screenshot({ path: `artifacts/split-editor-${width}.png` });
  }
  const model = (await page.getByTestId('canvas-3d').boundingBox())!;
  await page.mouse.move(model.x + model.width / 2, model.y + model.height / 3);
  await page.getByTestId('canvas-2d').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('canvas-3d')).toHaveAttribute('aria-description', '关联像素：9, 8');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeEnabled();
  await page.getByTestId('canvas-2d').tap({ position: { x: 11.5 / 64 * (await page.getByTestId('canvas-2d').boundingBox())!.width, y: 11.5 / 64 * (await page.getByTestId('canvas-2d').boundingBox())!.height } });
  await expect.poll(async () => (await storedPixels(page)).slice((11 * 64 + 11) * 4, (11 * 64 + 11) * 4 + 4)).toEqual([140, 200, 181, 255]);
});

test('editor panes animate all six mode changes and remain editable after rapid reversals', async ({ page }) => {
  test.setTimeout(90_000);
  await page.evaluate(() => document.fonts.ready);
  const initialPixels = await storedPixels(page);
  await page.locator('.view-layer canvas').evaluateAll(canvases => canvases.forEach(canvas => { (canvas as HTMLElement).dataset.retained = 'original'; }));
  const finish = () => page.locator('.viewport').evaluate(async viewport => {
    viewport.getAnimations({ subtree: true }).forEach(animation => animation.finish());
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  const selectAndPause = (mode: string) => page.evaluate(async mode => {
    const viewport = document.querySelector<HTMLElement>('.viewport')!;
    const sample = () => Array.from(viewport.querySelectorAll<HTMLElement>('.view-layer'), pane => {
      const style = getComputedStyle(pane);
      return { width: pane.clientWidth, height: pane.clientHeight, opacity: Number(style.opacity), inert: pane.inert, visible: style.visibility };
    });
    const before = sample();
    const labels = { '2d': '2D 纹理', '3d': '3D 模型', split: '同屏' };
    Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-tabs button')).find(button => button.textContent === labels[mode as keyof typeof labels])!.click();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const animations = viewport.getAnimations({ subtree: true });
    animations.forEach(animation => { animation.pause(); animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) / 4; });
    return {
      before, during: sample(), mode: viewport.dataset.editorMode,
      transitions: animations.filter((animation): animation is CSSTransition => animation instanceof CSSTransition)
        .map(animation => ({ property: animation.transitionProperty, duration: Number(animation.effect!.getTiming().duration) })),
    };
  }, mode);

  for (const [width, height] of [[1440, 1080], [375, 812], [812, 375]]) {
    await page.setViewportSize({ width, height });
    await finish();
    await page.getByRole('button', { name: '3D 模型', exact: true }).click();
    await finish();
    for (const mode of ['2d', '3d', 'split', '2d', 'split', '3d']) {
      const result = await selectAndPause(mode);
      expect(result.mode).toBe(mode);
      expect(result.transitions).toContainEqual({ property: width === 1440 ? 'grid-template-columns' : 'grid-template-rows', duration: 320 });
      expect(result.during.some(pane => pane.opacity > 0 && pane.opacity < 1)).toBe(true);
      expect(result.during.map(pane => pane.inert)).toEqual([mode === '3d', mode === '2d']);
      for (const pane of result.during) {
        expect(pane.width).toBeGreaterThan(0);
        expect(pane.height).toBeGreaterThan(0);
        expect(pane.visible).toBe('visible');
      }
      if (mode === 'split' && width !== 812) await page.locator('.workspace-card').screenshot({ path: `artifacts/editor-mode-transition-${width}.png` });
      await finish();
      await expect(page.getByTestId('canvas-2d')).toHaveAttribute('data-retained', 'original');
      await expect(page.getByTestId('canvas-3d')).toHaveAttribute('data-retained', 'original');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await selectAndPause('2d');
    await page.evaluate(() => {
      for (const label of ['同屏', '3D 模型', '2D 纹理', '同屏']) {
        Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-tabs button')).find(button => button.textContent === label)!.click();
      }
    });
    await finish();
    await expect(page.getByRole('button', { name: '同屏', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('canvas-2d')).toBeVisible();
    await expect(page.getByTestId('canvas-3d')).toBeVisible();
  }
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  expect(await storedPixels(page)).toEqual(initialPixels);
  const point = await texturePoint(page, 11, 11);
  await page.mouse.click(point.x, point.y);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixels(page)).toEqual(initialPixels);
});
