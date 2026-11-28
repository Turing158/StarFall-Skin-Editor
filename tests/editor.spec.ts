import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function storedPixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.evaluate(({ x, y }) => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open('skin-studio', 1);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('projects').objectStore('projects').get('current');
      read.onsuccess = () => { const pixels = read.result?.pixels; db.close(); resolve(pixels ? Array.from(pixels.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)) : []); };
      read.onerror = () => reject(read.error);
    };
    open.onerror = () => reject(open.error);
  }), { x, y });
}

async function color(page: Page, hex: string) {
  const field = page.getByRole('textbox', { name: '十六进制颜色' });
  await field.fill(hex);
  await field.press('Enter');
}

async function click2D(page: Page, x: number, y: number) {
  const canvas = page.getByTestId('canvas-2d');
  await canvas.scrollIntoViewIfNeeded();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.click(bounds.x + (x + 0.5) / 64 * bounds.width, bounds.y + (y + 0.5) / 64 * bounds.height);
}

async function waitForSaved(page: Page) {
  await expect(page.locator('.save-state')).toHaveText('已保存到本地', { timeout: 20_000 });
}

// Avatar pixel (3, 3) combines the base face at (11, 11) and the hat at (43, 11).
function avatarPixel(page: Page) {
  return page.locator('.project-icon canvas').evaluate((canvas: HTMLCanvasElement) =>
    Array.from(canvas.getContext('2d')!.getImageData(3, 3, 1, 1).data));
}

async function frontHeadPixel(page: Page, x: number, y: number, outer = false) {
  await page.getByRole('combobox', { name: '模型视角' }).click();
  await page.getByRole('option', { name: '正面', exact: true }).click();
  const canvas = page.getByTestId('canvas-3d');
  const bounds = (await canvas.boundingBox())!;
  const size = outer ? 9 : 8;
  const depth = outer ? 4.5 : 4;
  const scale = bounds.height / (2 * Math.tan(34 * Math.PI / 360) * (78 - depth));
  const localX = (x + 0.5) / 8 * size - size / 2;
  const localY = 28 + size / 2 - (y + 0.5) / 8 * size;
  return { x: bounds.x + bounds.width / 2 + localX * scale, y: bounds.y + bounds.height / 2 - (localY - 16) * scale };
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForSaved(page);
});

test('model view selection keeps full opening and closing motion and supports keyboard navigation', async ({ page }) => {
  const selector = page.getByRole('combobox', { name: '模型视角' });
  const list = page.getByRole('listbox', { name: '模型视角' });
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    for (const expanded of [true, false]) {
      const midpoint = await selector.evaluate(async (trigger: HTMLButtonElement) => {
        const popup = trigger.nextElementSibling as HTMLUListElement;
        trigger.click();
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const transitions = popup.getAnimations().filter((animation): animation is CSSTransition => animation instanceof CSSTransition);
        transitions.forEach(animation => {
          animation.pause();
          animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) / 2;
        });
        const { opacity, visibility, transform } = getComputedStyle(popup);
        const sample = {
          durations: Object.fromEntries(transitions.map(animation => [animation.transitionProperty, animation.effect!.getTiming().duration])),
          opacity: Number(opacity),
          offset: new DOMMatrix(transform).f,
          visibility,
          inert: popup.inert,
        };
        transitions.forEach(animation => animation.finish());
        return sample;
      });
      const duration = expanded ? 220 : 180;
      expect(midpoint.durations).toMatchObject({ opacity: duration, transform: duration });
      expect(midpoint.opacity).toBeGreaterThan(0);
      expect(midpoint.opacity).toBeLessThan(1);
      expect(midpoint.offset).toBeGreaterThan(0);
      expect(midpoint.offset).toBeLessThan(8);
      expect(midpoint.visibility).toBe('visible');
      expect(midpoint.inert).toBe(!expanded);
      await expect(selector).toHaveAttribute('aria-expanded', String(expanded));
    }
  }

  await selector.press('ArrowDown');
  await expect(list.getByRole('option', { selected: true })).toHaveText('透视视角');
  await selector.press('End');
  await expect(selector).toHaveAttribute('aria-activedescendant', /-right$/);
  await selector.press('Escape');
  await expect(selector).toBeFocused();
  await expect(selector).toHaveText('透视视角');
  await expect(list).toBeHidden();
  await selector.press('Space');
  await selector.press('ArrowDown');
  await selector.press('Enter');
  await expect(selector).toHaveText('正面');
  await expect(list).toBeHidden();
  await selector.press('Enter');
  await expect(list.getByRole('option', { selected: true })).toHaveText('正面');
  await selector.press('Tab');
  await expect(list).toBeHidden();
  await page.getByRole('button', { name: '重置视角', exact: true }).click();
  await expect(selector).toHaveText('透视视角');
});

test('2D stroke, cross-mode undo, redo, persistence and PNG export', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const original = await storedPixel(page, 11, 11);
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#FF0066');
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 102, 255]);
  await expect.poll(() => avatarPixel(page)).toEqual([255, 0, 102, 255]);
  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual(original);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 102, 255]);
  await page.reload();
  await waitForSaved(page);
  expect(await storedPixel(page, 11, 11)).toEqual([255, 0, 102, 255]);
  await page.getByRole('button', { name: '显示像素网格', exact: true }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前皮肤', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  const filePath = (await download.path())!;
  const png = Array.from(await readFile(filePath));
  const exported = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const pixels = Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
    bitmap.close();
    const saved = await new Promise<number[]>(resolve => {
      const open = indexedDB.open('skin-studio', 1);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction('projects').objectStore('projects').get('current');
        read.onsuccess = () => { resolve(Array.from(read.result.pixels)); db.close(); };
      };
    });
    return { width: canvas.width, height: canvas.height, matches: pixels.every((value, i) => value === saved[i]), hasTransparency: pixels.some((value, i) => i % 4 === 3 && value === 0) };
  }, png);
  expect(exported).toEqual({ width: 64, height: 64, matches: true, hasTransparency: true });
  await page.getByLabel('导入 PNG 皮肤文件').setInputFiles(filePath);
  await expect(page.getByText('皮肤已导入。请在模型设置中确认标准或纤细手臂。')).toBeVisible();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 102, 255]);
  expect(errors).toEqual([]);
});

test('3D picking paints the expected atlas pixel; transparent outer layer is independently editable', async ({ page }) => {
  await color(page, '#E01070');
  const point = await frontHeadPixel(page, 3, 3);
  await page.mouse.move(point.x, point.y);
  await expect(page.getByText('头部 · 基础层 · 正面 · 11, 11', { exact: true })).toBeVisible();
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([224, 16, 112, 255]);
  await page.getByRole('button', { name: '外层 帽子、外套与细节', exact: true }).click();
  await color(page, '#1234FF');
  const outerPoint = await frontHeadPixel(page, 3, 3, true);
  await page.mouse.click(outerPoint.x, outerPoint.y);
  await expect.poll(() => storedPixel(page, 43, 11)).toEqual([18, 52, 255, 255]);
  expect(await storedPixel(page, 11, 11)).toEqual([224, 16, 112, 255]);
  await page.getByRole('button', { name: '橡皮 (E)', exact: true }).click();
  await page.mouse.click(outerPoint.x, outerPoint.y);
  await expect.poll(() => storedPixel(page, 43, 11)).toEqual([0, 0, 0, 0]);
});

test('skin tones and translucent shading work across 2D, 3D, history and refresh', async ({ page }) => {
  await page.getByRole('button', { name: '橡皮 (E)', exact: true }).click();
  await page.getByRole('button', { name: '肤色', exact: true }).click();
  const palette = page.getByRole('dialog', { name: '肤色', exact: true });
  await expect(palette.getByRole('group', { name: '肤色预设' }).getByRole('button')).toHaveCount(12);
  await palette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true }).click();
  await expect(palette).toBeHidden();
  await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toHaveValue('#D5A080');
  await expect(page.getByRole('button', { name: '肤色', exact: true })).not.toHaveAttribute('aria-pressed');
  await expect(page.getByRole('button', { name: '铅笔 (B)' })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([213, 160, 128, 255]);

  const shadow = page.getByRole('button', { name: '阴影', exact: true });
  await shadow.click();
  const inspector = page.getByLabel('颜色与模型设置', { exact: true });
  const hex = page.getByRole('textbox', { name: '十六进制颜色' });
  const shadowSlider = inspector.getByRole('slider', { name: '阴影不透明度', exact: true });
  await expect(shadow).toBeFocused();
  await expect(shadow).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(hex).toBeHidden();
  await expect(inspector.getByRole('heading', { name: '阴影', exact: true })).toBeVisible();
  await expect(shadowSlider).toHaveValue('20');
  await shadowSlider.press('End');
  await expect(shadowSlider).toHaveValue('99');
  await shadowSlider.press('ArrowRight');
  await expect(shadowSlider).toHaveValue('99');
  await shadowSlider.fill('25');
  await shadow.click();
  await expect(shadowSlider).toHaveValue('25');
  await click2D(page, 11, 11);
  await expect(shadowSlider).toBeVisible();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([160, 120, 96, 255]);

  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  const point = await frontHeadPixel(page, 3, 3);
  const highlight = page.getByRole('button', { name: '高光', exact: true });
  await highlight.click();
  const highlightSlider = inspector.getByRole('slider', { name: '高光不透明度', exact: true });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(inspector.getByRole('heading', { name: '高光', exact: true })).toBeVisible();
  await expect(highlightSlider).toHaveValue('20');
  await highlightSlider.press('End');
  await highlightSlider.press('ArrowRight');
  await expect(highlightSlider).toHaveValue('99');
  await highlightSlider.fill('50');
  await page.mouse.click(point.x, point.y);
  await expect(highlightSlider).toBeVisible();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([208, 188, 176, 255]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([160, 120, 96, 255]);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([208, 188, 176, 255]);

  await shadow.click();
  await expect(shadowSlider).toHaveValue('25');
  await highlight.click();
  await expect(shadowSlider).toBeHidden();
  await expect(highlightSlider).toHaveValue('50');
  await page.getByRole('button', { name: '外层 帽子、外套与细节', exact: true }).click();
  const outerPoint = await frontHeadPixel(page, 3, 3, true);
  await page.mouse.click(outerPoint.x, outerPoint.y);
  expect(await storedPixel(page, 43, 11)).toEqual([0, 0, 0, 0]);
  await page.getByRole('button', { name: '铅笔 (B)', exact: true }).click();
  await expect(hex).toHaveValue('#8CC8B5');
  await expect(highlightSlider).toBeHidden();
  await page.getByRole('button', { name: '肤色', exact: true }).click();
  await expect(palette).toBeVisible();
  await expect(hex).toHaveValue('#8CC8B5');
  await shadow.click();
  await expect(palette).toBeHidden();
  await expect(shadowSlider).toHaveValue('25');
  await page.reload();
  await waitForSaved(page);
  expect(await storedPixel(page, 11, 11)).toEqual([208, 188, 176, 255]);
});

test('pencil, fill and skin brushes retain separate colors and display them inside their icons', async ({ page }) => {
  test.setTimeout(90_000);
  const pencil = page.getByRole('button', { name: '铅笔 (B)', exact: true });
  const fill = page.getByRole('button', { name: '填充 (G)', exact: true });
  const skin = page.getByRole('button', { name: '肤色', exact: true });
  const hex = page.getByRole('textbox', { name: '十六进制颜色' });
  const palette = page.getByRole('dialog', { name: '肤色', exact: true });
  await color(page, '#CC2244');
  await fill.click();
  await expect(hex).toHaveValue('#8CC8B5');
  await color(page, '#2266CC');
  await skin.click();
  await palette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true }).click();
  await expect(skin).not.toHaveAttribute('aria-pressed');
  await expect(pencil.locator('.tool-color-fill')).toHaveAttribute('fill', '#CC2244');
  await expect(fill.locator('.tool-color-fill')).toHaveAttribute('fill', '#2266CC');
  await expect(skin.locator('.tool-color-fill')).toHaveAttribute('fill', '#D5A080');

  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([213, 160, 128, 255]);
  await page.getByTestId('canvas-2d').press('b');
  await expect(hex).toHaveValue('#CC2244');
  await click2D(page, 12, 11);
  await expect.poll(() => storedPixel(page, 12, 11)).toEqual([204, 34, 68, 255]);
  await page.getByTestId('canvas-2d').press('g');
  await expect(hex).toHaveValue('#2266CC');
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([34, 102, 204, 255]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([213, 160, 128, 255]);

  // Sampling edits the last color tool (fill), preserving the other two colors.
  await page.getByRole('button', { name: '取色 (I)', exact: true }).click();
  await click2D(page, 12, 11);
  await expect(fill.locator('.tool-color-fill')).toHaveAttribute('fill', '#CC2244');
  await fill.click();
  await expect(hex).toHaveValue('#CC2244');
  await color(page, '#2266CC');

  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  const point = await frontHeadPixel(page, 3, 3);
  await skin.click();
  await expect(palette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(hex).toHaveValue('#2266CC');
  await skin.click();
  await palette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true }).click();
  await expect(hex).toHaveValue('#D5A080');
  await color(page, '#EAC3A3');
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([234, 195, 163, 255]);
  await pencil.click();
  await expect(hex).toHaveValue('#CC2244');
  await fill.click();
  await expect(hex).toHaveValue('#2266CC');
  await expect(skin.locator('.tool-color-fill')).toHaveAttribute('fill', '#EAC3A3');
  await page.screenshot({ path: 'artifacts/independent-tool-colors-desktop.png', fullPage: true });
});

test('color opacity follows each tool through drawing, picking, history and PNG export', async ({ page }) => {
  test.setTimeout(90_000);
  const pencil = page.getByRole('button', { name: '铅笔 (B)', exact: true });
  const fill = page.getByRole('button', { name: '填充 (G)', exact: true });
  const skin = page.getByRole('button', { name: '肤色', exact: true });
  const opacity = page.getByRole('slider', { name: '颜色不透明度', exact: true });
  const percent = page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true });
  const hex = page.getByRole('textbox', { name: '十六进制颜色' });
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#FF0000');
  await percent.fill('50');
  await percent.press('Enter');
  await expect(opacity).toHaveValue('50');
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 0, 128]);

  await fill.click();
  await expect(opacity).toHaveValue('100');
  await opacity.fill('25');
  await color(page, '#00FF00');
  await expect(opacity).toHaveValue('25');
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([0, 255, 0, 64]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 0, 128]);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([0, 255, 0, 64]);

  await pencil.click();
  await expect(opacity).toHaveValue('50');
  await page.getByRole('button', { name: '取色 (I)', exact: true }).click();
  await click2D(page, 11, 11);
  await expect(opacity).toHaveValue('25');
  await expect(hex).toHaveValue('#00FF00');
  await pencil.click();
  await click2D(page, 12, 11);
  await expect.poll(() => storedPixel(page, 12, 11)).toEqual([0, 255, 0, 64]);
  await opacity.press('Home');
  await expect(percent).toHaveValue('0');
  await click2D(page, 13, 11);
  await expect.poll(() => storedPixel(page, 13, 11)).toEqual([0, 0, 0, 0]);
  await opacity.press('End');
  await expect(percent).toHaveValue('100');

  await skin.click();
  const palette = page.getByRole('dialog', { name: '肤色', exact: true });
  await palette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true }).click();
  await expect(opacity).toHaveValue('100');
  await percent.fill('60');
  await percent.press('Enter');
  await skin.click();
  await expect(palette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await palette.getByRole('button', { name: '肤色 暖米 #EAC3A3', exact: true }).click();
  await expect(opacity).toHaveValue('60');
  await click2D(page, 14, 11);
  await expect.poll(() => storedPixel(page, 14, 11)).toEqual([234, 195, 163, 153]);
  await fill.click();
  await expect(opacity).toHaveValue('25');

  await pencil.click();
  await percent.fill('150');
  await percent.press('Enter');
  await expect(percent).toHaveValue('100');
  await percent.fill('');
  await percent.press('Enter');
  await expect(percent).toHaveValue('100');
  await color(page, '#FF0000');
  await opacity.fill('50');
  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  const point = await frontHeadPixel(page, 3, 3);
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 0, 128]);
  await page.getByRole('button', { name: '取色 (I)', exact: true }).click();
  await page.mouse.click(point.x, point.y);
  await expect(opacity).toHaveValue('50');
  await expect(hex).toHaveValue('#FF0000');

  await page.reload();
  await waitForSaved(page);
  expect(await storedPixel(page, 11, 11)).toEqual([255, 0, 0, 128]);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前皮肤', exact: true }).click();
  const filePath = (await (await downloadPromise).path())!;
  const png = Array.from(await readFile(filePath));
  const exported = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { width: canvas.width, height: canvas.height, pixels: [11, 12, 13, 14].map(x => Array.from(context.getImageData(x, 11, 1, 1).data)) };
  }, png);
  expect([exported.width, exported.height]).toEqual([64, 64]);
  expect(exported.pixels.slice(0, 3)).toEqual([[255, 0, 0, 128], [0, 255, 0, 64], [0, 0, 0, 0]]);
  expect(exported.pixels[3][3]).toBe(153);
  await page.getByLabel('导入 PNG 皮肤文件').setInputFiles(filePath);
  await expect(page.getByText('皮肤已导入。请在模型设置中确认标准或纤细手臂。')).toBeVisible();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 0, 128]);
});

test('rotation and zoom do not edit pixels; hidden body parts cannot be painted', async ({ page }) => {
  const point = await frontHeadPixel(page, 3, 3);
  const original = await storedPixel(page, 11, 11);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(point.x + 45, point.y + 15, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  await page.mouse.wheel(0, 100);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '隐藏头部', exact: true }).click();
  await color(page, '#FF0066');
  const hidden = await frontHeadPixel(page, 3, 3);
  await page.mouse.click(hidden.x, hidden.y);
  expect(await storedPixel(page, 11, 11)).toEqual(original);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
});

test('model changes, invalid imports and keyboard help show usable feedback', async ({ page }) => {
  await page.getByRole('button', { name: '纤细 3 px', exact: true }).click();
  await expect(page.getByRole('button', { name: '纤细 3 px', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('导入 PNG 皮肤文件').setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('not a PNG') });
  await expect(page.getByRole('alert').filter({ hasText: '请选择 PNG 格式' })).toBeVisible();
  await page.getByRole('button', { name: '快捷键', exact: true }).click();
  const help = page.getByRole('dialog', { name: '快捷键', exact: true });
  await expect(help).toBeVisible();
  await expect(help.getByText('方向键', { exact: true })).toBeVisible();
  await expect(help.getByText('空格 / Enter', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
});

test('2D zoom and pan preserve pixels and keep translated painting accurate', async ({ page }) => {
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  const canvas = page.getByTestId('canvas-2d');
  const zoom = () => canvas.evaluate(element => parseFloat(getComputedStyle(element).width) / 64);
  const offset = () => canvas.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const viewport = element.closest('.viewer-2d')!.getBoundingClientRect();
    return { x: rect.x + rect.width / 2 - viewport.x - viewport.width / 2, y: rect.y + rect.height / 2 - viewport.y - viewport.height / 2 };
  });
  const original = await storedPixel(page, 11, 11);
  const initialZoom = await zoom();
  const bounds = (await canvas.boundingBox())!;
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  await page.mouse.move(center.x, center.y);
  const pageScroll = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -200);
  await expect.poll(zoom).toBeCloseTo(initialZoom / Math.pow(0.95, 2), 2);
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
  const wheelZoom = await zoom();
  await page.getByRole('button', { name: '放大', exact: true }).click();
  await expect.poll(zoom).toBeCloseTo(wheelZoom * 1.15, 2);
  await page.getByRole('button', { name: '缩小', exact: true }).click();
  await expect.poll(zoom).toBeCloseTo(wheelZoom, 2);

  await page.mouse.move(center.x, center.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(center.x + 80, center.y + 45, { steps: 10 });
  await page.mouse.up({ button: 'right' });
  await expect.poll(offset).toEqual({ x: 80, y: 45 });
  expect(await canvas.evaluate(element => {
    const matrix = new DOMMatrix(getComputedStyle(element.parentElement!).transform);
    return [matrix.a, matrix.b, matrix.c, matrix.d];
  })).toEqual([1, 0, 0, 1]);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  expect(await storedPixel(page, 11, 11)).toEqual(original);

  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  await expect(page.getByRole('button', { name: '旋转视角 (H)', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await expect.poll(offset).toEqual({ x: 80, y: 45 });
  await expect.poll(zoom).toBeCloseTo(wheelZoom, 2);
  await color(page, '#FF0066');
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 102, 255]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual(original);

  await page.getByRole('button', { name: '重置视角', exact: true }).click();
  await expect.poll(offset).toEqual({ x: 0, y: 0 });
  await expect.poll(zoom).toBeCloseTo(initialZoom);
  await page.getByRole('button', { name: '平移视图 (H)', exact: true }).click();
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x - 40, center.y + 60, { steps: 10 });
  await page.mouse.up();
  await expect.poll(offset).toEqual({ x: -40, y: 60 });
  await canvas.press('ArrowRight');
  await canvas.press('ArrowUp');
  await expect.poll(offset).toEqual({ x: -16, y: 36 });
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
});

test('skin list expands the rail and switches saved/imported skins without losing pending edits', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const menu = page.getByRole('button', { name: /^(皮肤列表|收起皮肤列表)$/ });
  const inspector = page.getByLabel('颜色与模型设置', { exact: true });
  const rail = page.getByLabel('绘图工具', { exact: true });
  const originalRail = (await rail.boundingBox())!;
  const originalInspector = (await inspector.boundingBox())!;
  const keyboard = (await page.getByRole('button', { name: '快捷键', exact: true }).boundingBox())!;
  const menuBounds = (await menu.boundingBox())!;
  expect(menuBounds.y).toBeGreaterThanOrEqual(keyboard.y + keyboard.height);

  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(inspector).toBeHidden();
  await expect(page.getByRole('button', { name: '铅笔 (B)', exact: true })).toBeHidden();
  const expanded = (await page.getByLabel('皮肤库', { exact: true }).boundingBox())!;
  expect(expanded.width - originalRail.width).toBeCloseTo(originalInspector.width, 0);
  await expect(page.getByRole('button', { name: '选择皮肤：薄荷旅人', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '旋转视角 (H)', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: '重做', exact: true })).toBeHidden();
  await menu.click();
  await expect(inspector).toBeVisible();
  await expect(page.getByRole('button', { name: '旋转视角 (H)', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '重做', exact: true })).toBeVisible();

  await page.getByRole('button', { name: '纤细 3 px', exact: true }).click();
  await page.getByLabel('作品名称', { exact: true }).fill('保留的作品');
  await page.getByLabel('作品名称', { exact: true }).press('Enter');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#AB12CD');
  await click2D(page, 11, 11);

  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#235AD2'; context.fillRect(0, 0, 64, 64);
    context.clearRect(63, 63, 1, 1);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('导入 PNG 皮肤文件').setInputFiles({ name: '蓝色皮肤.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('蓝色皮肤');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([35, 90, 210, 255]);
  await expect.poll(() => avatarPixel(page)).toEqual([35, 90, 210, 255]);
  await menu.click();
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  const original = list.getByRole('button', { name: '选择皮肤：保留的作品', exact: true });
  const imported = list.getByRole('button', { name: '选择皮肤：蓝色皮肤', exact: true });
  await original.click();
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('保留的作品');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([171, 18, 205, 255]);
  await expect.poll(() => avatarPixel(page)).toEqual([171, 18, 205, 255]);
  await menu.click();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await menu.click();
  await imported.click();
  await original.click();
  await imported.click();
  await expect(imported).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([35, 90, 210, 255]);
  await expect.poll(() => storedPixel(page, 63, 63)).toEqual([0, 0, 0, 0]);

  // Edits made with the library open must update this skin rather than create entries.
  await click2D(page, 11, 11);
  await original.click();
  await imported.click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([171, 18, 205, 255]);
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  await page.reload();
  await waitForSaved(page);
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('蓝色皮肤');
  // The imported hat is still blue over the newly painted purple base.
  await expect.poll(() => avatarPixel(page)).toEqual([35, 90, 210, 255]);
  await expect(page.getByRole('button', { name: '纤细 3 px', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await menu.click();
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  await page.screenshot({ path: 'artifacts/skin-library-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

async function seedContextMenuSkins(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('skin-studio', 1);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      const current = store.get('current');
      current.onsuccess = () => {
        const original = current.result;
        store.clear();
        for (const [index, name] of ['当前作品', '蓝色皮肤', '白色皮肤'].entries()) {
          const pixels = new Uint8ClampedArray(16384);
          pixels.set(index === 1 ? [35, 90, 210, 128] : [255, 255, 255, 255], (11 * 64 + 11) * 4);
          const project = { ...original, id: `context-${index}`, name, pixels, savedAt: Date.now() - index };
          store.put(project, `skin:${project.id}`);
          if (index === 0) store.put(project, 'current');
        }
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
    request.onerror = () => reject(request.error);
  }));
  await page.reload();
  await waitForSaved(page);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
}

test('skin context menu supports keyboard navigation and exports or edits its target', async ({ page }) => {
  await seedContextMenuSkins(page);
  const current = page.getByRole('button', { name: '选择皮肤：当前作品', exact: true });
  const other = page.getByRole('button', { name: '选择皮肤：蓝色皮肤', exact: true });
  const menu = page.getByRole('menu', { name: '蓝色皮肤的操作', exact: true });
  await other.click({ button: 'right' });
  await expect(menu.getByRole('menuitem')).toHaveText(['编辑', '导出', '删除']);
  await expect(current).toHaveAttribute('aria-pressed', 'true');
  await expect(menu.getByRole('menuitem', { name: '编辑', exact: true })).toBeFocused();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: '删除', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: '编辑', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(other).toBeFocused();
  await other.press('Shift+F10');
  await expect(menu).toBeVisible();
  await page.screenshot({ path: 'artifacts/skin-context-menu-desktop.png', fullPage: true });
  const downloadPromise = page.waitForEvent('download');
  await menu.getByRole('menuitem', { name: '导出', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('蓝色皮肤.png');
  const png = Array.from(await readFile((await download.path())!));
  const result = await page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { width: canvas.width, height: canvas.height, pixel: Array.from(ctx.getImageData(11, 11, 1, 1).data), transparent: Array.from(ctx.getImageData(63, 63, 1, 1).data) };
  }, png);
  expect(result.width).toBe(64);
  expect(result.height).toBe(64);
  expect(result.pixel[3]).toBe(128);
  // Canvas PNG encoding can round RGB by one when unpremultiplying alpha.
  result.pixel.slice(0, 3).forEach((value, index) => expect(Math.abs(value - [35, 90, 210][index])).toBeLessThanOrEqual(1));
  expect(result.transparent).toEqual([0, 0, 0, 0]);
  await expect(current).toHaveAttribute('aria-pressed', 'true');
  await other.click({ button: 'right' });
  await menu.getByRole('menuitem', { name: '编辑', exact: true }).click();
  await expect(page.getByRole('button', { name: '皮肤列表', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('蓝色皮肤');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([35, 90, 210, 128]);
});

test('skin deletion handles cancellation, failed storage, current and last entries without revival', async ({ page }) => {
  test.setTimeout(90_000);
  await seedContextMenuSkins(page);
  const choice = (name: string) => page.getByRole('button', { name: `选择皮肤：${name}`, exact: true });
  const confirm = page.getByRole('dialog', { name: '删除皮肤', exact: true });
  const openDelete = async (name: string) => {
    await choice(name).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '删除', exact: true }).click();
    await expect(confirm).toContainText(name);
  };

  await openDelete('蓝色皮肤');
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  await expect(choice('蓝色皮肤')).toBeFocused();
  await expect(choice('当前作品')).toHaveAttribute('aria-pressed', 'true');
  await openDelete('蓝色皮肤');
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (key) {
      IDBObjectStore.prototype.delete = original;
      const request = original.call(this, key);
      this.transaction.abort();
      return request;
    };
  });
  await confirm.getByRole('button', { name: '删除', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('删除失败');
  await expect(confirm).toBeVisible();
  await expect(choice('蓝色皮肤')).toBeAttached();
  await confirm.getByRole('button', { name: '删除', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(choice('蓝色皮肤')).toHaveCount(0);
  await expect(choice('当前作品')).toHaveAttribute('aria-pressed', 'true');

  // Delete the active entry while its debounced rename save is still pending.
  await page.getByLabel('作品名称', { exact: true }).fill('刚修改的作品');
  await page.getByLabel('作品名称', { exact: true }).press('Enter');
  await openDelete('刚修改的作品');
  await confirm.getByRole('button', { name: '删除', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(choice('白色皮肤')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await waitForSaved(page);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  await expect(page.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(1);
  await expect(choice('白色皮肤')).toHaveAttribute('aria-pressed', 'true');

  await openDelete('白色皮肤');
  await expect(confirm).toContainText('空白皮肤');
  await confirm.getByRole('button', { name: '删除', exact: true }).click();
  await expect(choice('未命名皮肤')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 255, 255, 255]);
  await page.reload();
  await waitForSaved(page);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  await expect(page.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(1);
  await expect(choice('未命名皮肤')).toHaveAttribute('aria-pressed', 'true');
});

test('creates named skins from all three presets and restores them after reload', async ({ page }) => {
  test.setTimeout(90_000);
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  const add = list.getByRole('button', { name: '添加皮肤', exact: true });
  const dialog = page.getByRole('dialog', { name: '添加皮肤', exact: true });
  const name = dialog.getByRole('textbox', { name: '皮肤名称', exact: true });
  const create = dialog.getByRole('button', { name: '创建皮肤', exact: true });
  const skinChoice = (skinName: string) => list.getByRole('button', { name: `选择皮肤：${skinName}`, exact: true });

  await add.click();
  await expect(dialog.getByRole('radio', { name: '全白' })).toBeChecked();
  await expect(dialog.getByRole('radio')).toHaveCount(5);
  await expect(dialog.getByRole('radio', { name: /双层皮肤/ })).toBeChecked();
  await expect(dialog.getByRole('radio', { name: /单层皮肤/ })).not.toBeChecked();
  await name.fill('  White draft  ');
  await name.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(skinChoice('White draft')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 255, 255, 255]);
  await expect.poll(() => storedPixel(page, 43, 11)).toEqual([0, 0, 0, 0]);

  await add.click();
  await dialog.getByText('Steve', { exact: true }).click();
  await dialog.getByText('单层皮肤', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: /单层皮肤/ })).toBeChecked();
  await create.click();
  await expect(skinChoice('Steve')).toHaveAttribute('aria-pressed', 'true');
  await expect(skinChoice('Steve').getByText('标准 · 4 px', { exact: false })).toBeVisible();
  await expect(skinChoice('Steve').getByText('单层', { exact: true })).toBeVisible();

  await add.click();
  await dialog.getByText('Alex', { exact: true }).click();
  await name.fill('Alex draft');
  await create.click();
  await expect(skinChoice('Alex draft')).toHaveAttribute('aria-pressed', 'true');
  await expect(skinChoice('Alex draft').getByText('纤细 · 3 px', { exact: false })).toBeVisible();
  await waitForSaved(page);

  await add.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(add).toBeFocused();
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(4);
  await page.reload();
  await waitForSaved(page);
  await expect(page.getByRole('textbox', { name: '作品名称', exact: true })).toHaveValue('Alex draft');
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(4);
  await expect(skinChoice('Steve').getByText('单层', { exact: true })).toBeVisible();
  await expect(skinChoice('薄荷旅人')).toBeVisible();
});

test('single-layer skins only expose the head outer layer for editing', async ({ page }) => {
  test.setTimeout(70_000);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  await list.getByRole('button', { name: '添加皮肤', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '添加皮肤', exact: true });
  await dialog.getByText('单层皮肤', { exact: true }).click();
  await expect(dialog.getByRole('radio', { name: /单层皮肤/ })).toBeChecked();
  await dialog.getByRole('button', { name: '创建皮肤', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '作品名称', exact: true })).toHaveValue('全白');
  await page.getByRole('button', { name: '收起皮肤列表', exact: true }).click();
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByRole('button', { name: '外层 帽子、外套与细节', exact: true }).click();
  await color(page, '#1234FF');
  await click2D(page, 19, 35);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  const bodyOuter = await storedPixel(page, 19, 35);
  await click2D(page, 43, 11);
  await expect.poll(() => storedPixel(page, 43, 11)).toEqual([18, 52, 255, 255]);
  expect(await storedPixel(page, 19, 35)).toEqual(bodyOuter);
  await waitForSaved(page);
  await page.reload();
  await waitForSaved(page);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  const library = page.getByRole('region', { name: '已保存和导入的皮肤' });
  await expect(library.getByRole('button', { name: '选择皮肤：全白', exact: true }).getByText('单层', { exact: true })).toBeVisible();
});

test('legacy autosave and saved template works remain selectable after an invalid import', async ({ page }) => {
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('skin-studio', 1);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      const current = store.get('current');
      current.onsuccess = () => {
        const legacy = { ...current.result, name: '旧版作品', model: 'slim' };
        delete legacy.id;
        store.clear(); store.put(legacy, 'current');
        store.put({ ...current.result, id: 'saved-template', name: '落日漫游' }, 'skin:saved-template');
        store.put({ name: '损坏的记录' }, 'skin:invalid');
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
    open.onerror = () => reject(open.error);
  }));
  await page.reload();
  await waitForSaved(page);
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('旧版作品');
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  const legacy = list.getByRole('button', { name: '选择皮肤：旧版作品', exact: true });
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  await expect(legacy).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('导入 PNG 皮肤文件').setInputFiles({ name: 'invalid.png', mimeType: 'image/png', buffer: Buffer.from('not a PNG') });
  await expect(page.getByRole('alert').filter({ hasText: '请选择 PNG 格式' })).toBeVisible();
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  await list.getByRole('button', { name: '选择皮肤：落日漫游', exact: true }).click();
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('落日漫游');
  await legacy.click();
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('旧版作品');
});

test('without crypto.randomUUID, startup, legacy recovery and imports still work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true });
  });
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('skin-studio', 1);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      const current = store.get('current');
      current.onsuccess = () => {
        const legacy = { ...current.result, name: 'HTTP 旧作品' };
        delete legacy.id;
        store.clear(); store.put(legacy, 'current');
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
    open.onerror = () => reject(open.error);
  }));

  await page.reload();
  await waitForSaved(page);
  expect(await page.evaluate(() => typeof crypto.randomUUID)).toBe('undefined');
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('HTTP 旧作品');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前皮肤', exact: true }).click();
  const download = await downloadPromise;
  await page.getByLabel('导入 PNG 皮肤文件').setInputFiles({ name: 'HTTP 导入.png', mimeType: 'image/png', buffer: await readFile((await download.path())!) });
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('HTTP 导入');
  await waitForSaved(page);

  await page.reload();
  await waitForSaved(page);
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('HTTP 导入');
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  await list.getByRole('button', { name: '选择皮肤：HTTP 旧作品', exact: true }).click();
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('HTTP 旧作品');
  expect(errors).toEqual([]);
});
