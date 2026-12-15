import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

async function storedPixels(page: Page) {
  return page.evaluate(() => new Promise<number[]>((resolve, reject) => {
    const open = indexedDB.open('skin-studio', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const read = db.transaction('projects').objectStore('projects').get('current');
      read.onsuccess = () => { db.close(); resolve(Array.from(read.result.pixels)); };
      read.onerror = () => { db.close(); reject(read.error); };
    };
  }));
}

async function chooseBrush(page: Page, name: string) {
  await page.getByRole('combobox', { name: '笔刷类型', exact: true }).click();
  await page.getByRole('option', { name, exact: true }).click();
}

async function point(page: Page, mode: '2d' | '3d') {
  const bounds = (await page.getByTestId(`canvas-${mode}`).boundingBox())!;
  if (mode === '2d') return { x: bounds.x + 11.5 / 64 * bounds.width, y: bounds.y + 11.5 / 64 * bounds.height };
  const scale = bounds.height / (2 * Math.tan(34 * Math.PI / 360) * 74);
  return { x: bounds.x + bounds.width / 2 - .5 * scale, y: bounds.y + bounds.height / 2 - 12.5 * scale };
}

async function shownPixels(page: Page) {
  return page.getByTestId('canvas-2d').evaluate((canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d')!, scale = canvas.width / 64;
    const result: number[][] = [];
    for (let y = 9; y <= 13; y++) for (let x = 9; x <= 13; x++) {
      result.push(Array.from(ctx.getImageData(Math.floor((x + .5) * scale), Math.floor((y + .5) * scale), 1, 1).data));
    }
    return result;
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.save-state')).toHaveText('已保存到本地', { timeout: 20_000 });
  await page.keyboard.press('Shift+b');
});

for (const mode of ['2d', '3d'] as const) {
  test(`${mode}: brush types preview, commit, undo and export exact pixels`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.getByRole('button', { name: mode === '2d' ? '2D 纹理' : '同屏', exact: true }).click();
    if (mode === '3d') {
      await page.getByRole('combobox', { name: '模型视角', exact: true }).click();
      await page.getByRole('option', { name: '正面', exact: true }).click();
    }
    const hex = page.getByRole('textbox', { name: '十六进制颜色' });
    await hex.fill('#8090A0'); await hex.press('Enter');
    const opacity = page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true });
    await opacity.fill('50'); await opacity.press('Enter');
    await page.getByRole('slider', { name: '笔刷大小', exact: true }).fill('5');
    const original = await storedPixels(page);
    const region = (pixels: number[]) => Array.from({ length: 25 }, (_, i) => {
      const x = 9 + i % 5, y = 9 + Math.floor(i / 5);
      return pixels.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4);
    });
    for (const [name, count] of [['方形笔刷', 25], ['圆形笔刷', 21], ['噪点笔刷', 25], ['抖动笔刷', 13]] as const) {
      await chooseBrush(page, name);
      if (name === '噪点笔刷') await page.getByRole('slider', { name: '噪点强度', exact: true }).fill('45');
      const position = await point(page, mode);
      await page.mouse.move(position.x, position.y);
      await expect.poll(async () => (await shownPixels(page)).filter(pixel => pixel[3] === 128).length).toBe(count);
      const preview = await shownPixels(page);
      expect(await storedPixels(page)).toEqual(original);
      await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
      await page.mouse.click(position.x, position.y);
      await page.mouse.move(1, 1);
      await expect.poll(async () => region(await storedPixels(page)).filter(pixel => pixel[3] === 128).length).toBe(count);
      await expect.poll(() => shownPixels(page)).toEqual(preview);
      const painted = await storedPixels(page);
      if (name === '噪点笔刷') expect(new Set(preview.map(pixel => pixel.join(','))).size).toBeGreaterThan(10);

      if (name === '抖动笔刷') {
        const pending = page.waitForEvent('download');
        await page.getByRole('button', { name: '导出当前皮肤', exact: true }).click();
        const stream = await (await pending).createReadStream();
        const chunks: Buffer[] = [];
        for await (const chunk of stream!) chunks.push(chunk);
        const exported = await page.evaluate(async base64 => {
          const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
          const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
          const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0); image.close();
          return { width: canvas.width, height: canvas.height, pixels: Array.from(context.getImageData(0, 0, 64, 64).data) };
        }, Buffer.concat(chunks).toString('base64'));
        const normalized = await page.evaluate(pixels => {
          // Canvas stores partial alpha in premultiplied form; compare the same browser conversion.
          const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
          const context = canvas.getContext('2d')!;
          context.putImageData(new ImageData(new Uint8ClampedArray(pixels), 64, 64), 0, 0);
          return Array.from(context.getImageData(0, 0, 64, 64).data);
        }, painted);
        expect(exported).toEqual({ width: 64, height: 64, pixels: normalized });
      }
      await page.getByRole('button', { name: '撤销', exact: true }).click();
      await expect.poll(() => storedPixels(page)).toEqual(original);
      await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
      await page.getByRole('button', { name: '重做', exact: true }).click();
      await expect.poll(() => storedPixels(page)).toEqual(painted);
      await page.getByRole('button', { name: '撤销', exact: true }).click();
      await expect.poll(() => storedPixels(page)).toEqual(original);
    }
  });
}

test('brush selector replaces the hint, retains settings and leaves other tools unchanged', async ({ page }) => {
  const type = page.getByRole('combobox', { name: '笔刷类型', exact: true });
  await expect(type).toHaveText('方形笔刷');
  await expect(page.getByText('方形笔刷，仅绘制当前面内的像素。', { exact: true })).toHaveCount(0);
  await type.click(); await type.press('End'); await type.press('Enter');
  await expect(type).toHaveText('抖动笔刷');
  await expect(type).toBeFocused();
  await type.click(); await type.press('ArrowUp'); await type.press('Enter');
  await expect(type).toHaveText('噪点笔刷');
  const strength = page.getByRole('slider', { name: '噪点强度', exact: true });
  await strength.fill('63');
  await page.locator('.mode-tabs button[aria-pressed="true"]').focus();
  await page.keyboard.press('l');
  await expect(type).toHaveCount(0);
  await expect(page.getByRole('slider', { name: '直线宽度', exact: true })).toBeVisible();
  await page.keyboard.press('e');
  await expect(type).toHaveCount(0);
  await expect(page.getByText('方形橡皮，仅擦除当前面内的像素。', { exact: true })).toBeVisible();
  await page.keyboard.press('Shift+b');
  await expect(type).toHaveText('噪点笔刷'); await expect(strength).toHaveValue('63');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByRole('button', { name: '同屏', exact: true }).click();
  await expect(type).toHaveText('噪点笔刷'); await expect(strength).toHaveValue('63');
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
});

test('brush picker fits small screens and supports touch and keyboard without shifting the canvas', async ({ page }) => {
  for (const [width, height] of [[1440, 1080], [1024, 900], [768, 1024], [812, 375], [375, 812], [320, 740]]) {
    await page.setViewportSize({ width, height });
    const type = page.getByRole('combobox', { name: '笔刷类型', exact: true });
    await type.scrollIntoViewIfNeeded();
    const before = await page.locator('.viewport').evaluate(element => { const bounds = element.getBoundingClientRect(); return [bounds.x + scrollX, bounds.y + scrollY, bounds.width, bounds.height]; });
    await type.tap();
    await page.getByRole('option', { name: '圆形笔刷', exact: true }).tap();
    await expect(type).toHaveText('圆形笔刷');
    expect(await page.locator('.viewport').evaluate(element => { const bounds = element.getBoundingClientRect(); return [bounds.x + scrollX, bounds.y + scrollY, bounds.width, bounds.height]; })).toEqual(before);
    await type.tap();
    const list = page.getByRole('listbox', { name: '笔刷类型', exact: true });
    const bounds = (await list.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0); expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await type.press('End'); await type.press('Enter');
    await expect(type).toHaveText('抖动笔刷');
    await type.tap(); await type.press('Escape');
    await expect(list).toBeHidden(); await expect(type).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 375 || width === 1440) await page.locator('.brush-controls').screenshot({ path: `artifacts/brush-picker-${width}.png` });
  }
});
