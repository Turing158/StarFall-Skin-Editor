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

test('recent colors keep separate tool histories, exact alpha and refresh recovery', async ({ page }) => {
  const recent = page.getByRole('group', { name: '最近颜色', exact: true });
  const opacity = page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true });
  await expect(recent).toHaveCount(0);
  await color(page, '#123456');
  await opacity.fill('50');
  await opacity.press('Enter');
  await expect(recent.getByRole('button').first()).toHaveAccessibleName('选择颜色 #12345680 · 不透明度 50%');
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();

  await page.getByRole('button', { name: '填充 (G)', exact: true }).click();
  await expect(recent).toHaveCount(0);
  await color(page, '#ABCDEF');
  await expect(recent.getByRole('button')).toHaveAccessibleName('选择颜色 #ABCDEF · 不透明度 100%');
  await page.keyboard.press('Shift+b');
  await expect(recent).toHaveCount(0);
  await color(page, '#FEDCBA');
  await expect(recent.getByRole('button')).toHaveAccessibleName('选择颜色 #FEDCBA80 · 不透明度 50%');
  await page.keyboard.press('l');
  await expect(recent).toHaveCount(0);
  await color(page, '#456789');
  await expect(recent.getByRole('button')).toHaveAccessibleName('选择颜色 #45678980 · 不透明度 50%');
  await page.keyboard.press('b');
  await expect(recent.getByRole('button')).toHaveCount(2);
  await recent.getByRole('button').first().press('Enter');
  await expect(opacity).toHaveValue('50');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([18, 52, 86, 128]);
  await page.reload();
  await waitForSaved(page);
  await expect(recent.getByRole('button')).toHaveCount(2);
  await expect(recent.getByRole('button').first()).toHaveAccessibleName('选择颜色 #12345680 · 不透明度 50%');
  for (const [key, label] of [
    ['g', '选择颜色 #ABCDEF · 不透明度 100%'],
    ['Shift+b', '选择颜色 #FEDCBA80 · 不透明度 50%'],
    ['l', '选择颜色 #45678980 · 不透明度 50%'],
  ]) {
    await page.keyboard.press(key);
    await expect(recent.getByRole('button')).toHaveAccessibleName(label);
  }
});

test('recent colors commit once per adjustment and include exact 2D and 3D eyedrops', async ({ page }) => {
  const recent = page.getByRole('group', { name: '最近颜色', exact: true });
  const field = page.getByRole('slider', { name: '颜色饱和度与明度，左右调整饱和度，上下调整明度' });
  const bounds = (await field.boundingBox())!;
  await page.mouse.move(bounds.x + 20, bounds.y + 20);
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width - 20, bounds.y + 50, { steps: 12 });
  await expect(recent).toHaveCount(0);
  await page.mouse.up();
  await expect(recent.getByRole('button')).toHaveCount(1);
  await field.focus();
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await expect(recent.getByRole('button')).toHaveCount(1);
  await page.keyboard.up('ArrowRight');
  await expect(recent.getByRole('button')).toHaveCount(2);
  await color(page, '#123456');
  await page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true }).fill('50');
  await page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true }).press('Enter');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await click2D(page, 11, 11);
  await color(page, '#ABCDEF');
  await page.getByRole('button', { name: '取色 (I)', exact: true }).click();
  await click2D(page, 11, 11);
  await expect(recent.getByRole('button').first()).toHaveAccessibleName('选择颜色 #12345680 · 不透明度 50%');
  await color(page, '#ABCDEF');
  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  const point = await frontHeadPixel(page, 3, 3);
  await page.mouse.click(point.x, point.y);
  await expect(recent.getByRole('button').first()).toHaveAccessibleName('选择颜色 #12345680 · 不透明度 50%');
  await expect(recent.getByRole('button', { name: '选择颜色 #12345680 · 不透明度 50%', exact: true })).toHaveCount(1);
});

test('recent colors exclude skin and hair presets, adjustments, drawing and eyedrops', async ({ page }) => {
  const recent = page.getByRole('group', { name: '最近颜色', exact: true });
  await color(page, '#123456');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await click2D(page, 10, 10);
  const before = await page.evaluate(() => localStorage.getItem('sfse:color-library:v2'));
  for (const [label, preset] of [['肤色', '肤色 自然 #D5A080'], ['发色', '发色 自然棕 #5C3A2A']]) {
    await page.getByRole('button', { name: label, exact: true }).click();
    await page.getByRole('dialog', { name: label, exact: true }).getByRole('button', { name: preset, exact: true }).click();
    await expect(recent).toHaveCount(0);
    await click2D(page, 11, 11);
    await color(page, '#C7A294');
    await click2D(page, 12, 11);
    await page.getByRole('button', { name: '取色 (I)', exact: true }).click();
    await click2D(page, 10, 10);
    await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toHaveValue('#123456');
    await expect(recent).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('sfse:color-library:v2'))).toBe(before);
  }
  await page.keyboard.press('b');
  await expect(recent.getByRole('button')).toHaveCount(1);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  await page.getByRole('button', { name: '添加皮肤', exact: true }).click();
  await page.getByRole('button', { name: '创建皮肤', exact: true }).click();
  await page.getByRole('button', { name: '收起皮肤列表', exact: true }).click();
  await expect(recent.getByRole('button')).toHaveAccessibleName('选择颜色 #123456 · 不透明度 100%');
});

test('recent colors stay bounded and usable when saving fails', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem('sfse:color-library:v2', JSON.stringify({ version: 2, recent: {
      pencil: Array.from({ length: 12 }, (_, index) => `#${index.toString(16).padStart(6, '0')}`),
      brush: [], line: [], fill: ['#ABCDEF'],
    } }));
  });
  await page.reload();
  await waitForSaved(page);
  const recent = page.getByRole('group', { name: '最近颜色', exact: true });
  await expect(recent.getByRole('button')).toHaveCount(12);
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('Unavailable', 'QuotaExceededError'); }; });
  await color(page, '#123456');
  await expect(page.getByText('最近颜色暂时无法保存，刷新后可能丢失。', { exact: true })).toBeVisible();
  await expect(recent.getByRole('button')).toHaveCount(12);
  await expect(recent.getByRole('button').first()).toHaveAccessibleName('选择颜色 #123456 · 不透明度 100%');
  await recent.getByRole('button').last().click();
  await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toHaveValue('#00000A');
  await page.keyboard.press('g');
  await expect(recent.getByRole('button')).toHaveAccessibleName('选择颜色 #ABCDEF · 不透明度 100%');
});

test('symmetric drawing stays enabled across views and undoes both sides as one stroke', async ({ page }) => {
  const original = [await storedPixel(page, 8, 8), await storedPixel(page, 15, 8)];
  const toggle = page.getByRole('switch', { name: '对称绘制', exact: true });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#FA1267');
  await click2D(page, 8, 8);
  for (const x of [8, 15]) await expect.poll(() => storedPixel(page, x, 8)).toEqual([250, 18, 103, 255]);
  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  for (const [i, x] of [8, 15].entries()) await expect.poll(() => storedPixel(page, x, 8)).toEqual(original[i]);
  await expect(toggle).toBeChecked();
  const point = await frontHeadPixel(page, 1, 3);
  await page.mouse.click(point.x, point.y);
  for (const x of [9, 14]) await expect.poll(() => storedPixel(page, x, 11)).toEqual([250, 18, 103, 255]);
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  const leftArm = await storedPixel(page, 39, 52);
  await page.getByRole('button', { name: '隐藏左臂', exact: true }).click();
  await click2D(page, 44, 20);
  await expect.poll(() => storedPixel(page, 44, 20)).toEqual([250, 18, 103, 255]);
  expect(await storedPixel(page, 39, 52)).toEqual(leftArm);
  await page.reload();
  await waitForSaved(page);
  for (const x of [9, 14]) expect(await storedPixel(page, x, 11)).toEqual([250, 18, 103, 255]);
});

test('part mirror dialog copies both slim arm layers and restores them in one undo', async ({ page }) => {
  await page.getByRole('switch', { name: '手臂模型：标准 / 纤细' }).click();
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#FA1267');
  await click2D(page, 44, 20);
  await page.getByRole('button', { name: '外层', exact: true }).click();
  await color(page, '#1234EF');
  await click2D(page, 44, 36);
  await waitForSaved(page);
  const base = await storedPixel(page, 38, 52);
  const outer = await storedPixel(page, 54, 52);
  const opener = page.getByRole('button', { name: '部位镜像…', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: '部位镜像', exact: true });
  await dialog.getByRole('combobox', { name: '来源部位' }).click();
  await dialog.getByRole('option', { name: '右臂', exact: true }).click();
  await dialog.getByRole('combobox', { name: '镜像范围' }).click();
  await dialog.getByRole('option', { name: '内层与外层', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  expect(await storedPixel(page, 38, 52)).toEqual(base);
  await opener.click();
  await dialog.getByRole('combobox', { name: '镜像范围' }).click();
  await dialog.getByRole('option', { name: '内层与外层', exact: true }).click();
  await dialog.getByRole('button', { name: '镜像复制', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => storedPixel(page, 38, 52)).toEqual([250, 18, 103, 255]);
  await expect.poll(() => storedPixel(page, 54, 52)).toEqual([18, 52, 239, 255]);
  expect(await storedPixel(page, 44, 20)).toEqual([250, 18, 103, 255]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 38, 52)).toEqual(base);
  await expect.poll(() => storedPixel(page, 54, 52)).toEqual(outer);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(() => storedPixel(page, 54, 52)).toEqual([18, 52, 239, 255]);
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
  await expect(page.getByText('头部 · 内层 · 正面 · 11, 11', { exact: true })).toBeVisible();
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([224, 16, 112, 255]);
  await page.getByRole('button', { name: '外层', exact: true }).click();
  await color(page, '#1234FF');
  const outerPoint = await frontHeadPixel(page, 3, 3, true);
  await page.mouse.click(outerPoint.x, outerPoint.y);
  await expect.poll(() => storedPixel(page, 43, 11)).toEqual([18, 52, 255, 255]);
  expect(await storedPixel(page, 11, 11)).toEqual([224, 16, 112, 255]);
  await page.getByRole('button', { name: '橡皮 (E)', exact: true }).click();
  await page.mouse.click(outerPoint.x, outerPoint.y);
  await expect.poll(() => storedPixel(page, 43, 11)).toEqual([0, 0, 0, 0]);
});

test('shading shortcuts follow the picker and respect text fields, dialogs and export', async ({ page }) => {
  const shadow = page.getByRole('button', { name: '阴影 (S)', exact: true });
  const highlight = page.getByRole('button', { name: '高光 (D)', exact: true });
  const picker = page.getByRole('button', { name: '取色 (I)', exact: true });
  await picker.focus();
  await page.keyboard.press('Tab');
  await expect(shadow).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(highlight).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '肤色', exact: true })).toBeFocused();

  for (const mode of ['1', '2']) {
    await page.keyboard.press(mode);
    await page.keyboard.press('s');
    await expect(shadow).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('slider', { name: '阴影不透明度', exact: true })).toBeVisible();
    await page.keyboard.press('d');
    await expect(highlight).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('slider', { name: '高光不透明度', exact: true })).toBeVisible();
  }
  await page.keyboard.press('Shift+S');
  await expect(shadow).toHaveAttribute('aria-pressed', 'true');
  const name = page.getByRole('textbox', { name: '作品名称', exact: true });
  await name.fill('');
  await name.pressSequentially('sd');
  await expect(name).toHaveValue('sd');
  await expect(shadow).toHaveAttribute('aria-pressed', 'true');
  await name.press('Enter');

  await page.getByRole('button', { name: '快捷键', exact: true }).click();
  const help = page.getByRole('dialog', { name: '快捷键', exact: true });
  await expect(help.locator('.shortcut-grid > div').filter({ hasText: '阴影' }).locator('kbd')).toHaveText('S');
  await expect(help.locator('.shortcut-grid > div').filter({ hasText: '高光' }).locator('kbd')).toHaveText('D');
  await page.keyboard.press('d');
  await expect(shadow).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('d');
  await expect(highlight).toHaveAttribute('aria-pressed', 'true');
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  expect((await download).suggestedFilename()).toBe('sd.png');
  await expect(highlight).toHaveAttribute('aria-pressed', 'true');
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

  const shadow = page.getByRole('button', { name: '阴影 (S)', exact: true });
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
  const highlight = page.getByRole('button', { name: '高光 (D)', exact: true });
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
  await page.getByRole('button', { name: '外层', exact: true }).click();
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

test('hair presets keep independent RGBA colors through painting, picking, history and refresh', async ({ page }) => {
  const hair = page.getByRole('button', { name: '发色', exact: true });
  const skin = page.getByRole('button', { name: '肤色', exact: true });
  const palette = page.getByRole('dialog', { name: '发色', exact: true });
  const skinPalette = page.getByRole('dialog', { name: '肤色', exact: true });
  const hex = page.getByRole('textbox', { name: '十六进制颜色' });
  const opacity = page.getByRole('slider', { name: '颜色不透明度', exact: true });
  await color(page, '#CC2244');
  await opacity.fill('40');
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await click2D(page, 12, 11);
  await expect.poll(() => storedPixel(page, 12, 11)).toEqual([204, 34, 68, 102]);

  await hair.click();
  await expect(palette.getByRole('group', { name: '发色预设' }).getByRole('button')).toHaveCount(12);
  await expect(palette.getByRole('button', { name: '发色 自然棕 #5C3A2A', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(hair).toBeFocused();
  await expect(hex).toHaveValue('#CC2244');
  await hair.click();
  await skin.click();
  await expect(palette).toBeHidden();
  await skinPalette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true }).click();
  await opacity.fill('60');
  await hair.click();
  await palette.getByRole('button', { name: '发色 自然棕 #5C3A2A', exact: true }).click();
  await expect(page.locator('.color-tool-label')).toHaveText('发色');
  await expect(opacity).toHaveValue('100');
  await opacity.fill('50');
  await hair.click();
  await expect(palette.getByRole('button', { name: '发色 自然棕 #5C3A2A', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await palette.getByRole('button', { name: '发色 铜红 #9E4B30', exact: true }).click();
  await expect(opacity).toHaveValue('50');
  await expect(hair.locator('.tool-color-fill')).toHaveAttribute('fill', '#9E4B3080');
  await click2D(page, 11, 11);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([158, 75, 48, 128]);

  await page.getByRole('button', { name: '取色 (I)', exact: true }).click();
  await click2D(page, 12, 11);
  await expect(hex).toHaveValue('#CC2244');
  await expect(opacity).toHaveValue('40');
  await expect(hair.locator('.tool-color-fill')).toHaveAttribute('fill', '#CC224466');
  await skin.click();
  await skinPalette.getByRole('button', { name: '肤色 自然 #D5A080', exact: true }).click();
  await expect(opacity).toHaveValue('60');
  await page.getByRole('button', { name: '填充 (G)', exact: true }).click();
  await expect(hex).toHaveValue('#8CC8B5');
  await expect(opacity).toHaveValue('100');
  await hair.click();
  await palette.getByRole('button', { name: '发色 墨黑 #211C1A', exact: true }).click();
  await expect(opacity).toHaveValue('40');
  await color(page, '#123456');
  await page.getByRole('button', { name: '3D 模型', exact: true }).click();
  const point = await frontHeadPixel(page, 3, 3);
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([18, 52, 86, 102]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([158, 75, 48, 128]);
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([18, 52, 86, 102]);
  await page.getByRole('button', { name: '铅笔 (B)', exact: true }).click();
  await expect(hex).toHaveValue('#CC2244');
  await expect(opacity).toHaveValue('40');
  await expect(hair.locator('.tool-color-fill')).toHaveAttribute('fill', '#12345666');
  await page.reload();
  await waitForSaved(page);
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([18, 52, 86, 102]);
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
  await page.getByRole('switch', { name: '手臂模型：标准 / 纤细', exact: true }).click();
  await expect(page.getByRole('switch', { name: '手臂模型：标准 / 纤细', exact: true })).toBeChecked();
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
  const percentage = page.getByRole('group', { name: '2D 视图控制', exact: true }).locator('.view-reset');
  await expect(percentage).toHaveText('100%');
  const initialZoom = await zoom();
  const bounds = (await canvas.boundingBox())!;
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  await page.mouse.move(center.x, center.y);
  const pageScroll = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, -200);
  await expect.poll(zoom).toBeCloseTo(initialZoom / Math.pow(0.95, 2), 2);
  await expect(percentage).toHaveText('111%');
  expect(await page.evaluate(() => window.scrollY)).toBe(pageScroll);
  const wheelZoom = await zoom();
  await page.getByRole('button', { name: '放大', exact: true }).click();
  await expect.poll(zoom).toBeCloseTo(wheelZoom * 1.15, 2);
  await expect(percentage).toHaveText('127%');
  await page.getByRole('button', { name: '缩小', exact: true }).click();
  await expect.poll(zoom).toBeCloseTo(wheelZoom, 2);
  await expect(percentage).toHaveText('111%');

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
  await expect(percentage).toHaveText('100%');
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

  await page.getByRole('switch', { name: '手臂模型：标准 / 纤细', exact: true }).click();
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
  const listOrder = () => list.locator('.skin-choice').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  const originalOrder = await listOrder();
  await original.click();
  await expect.poll(listOrder).toEqual(originalOrder);
  await expect(page.getByLabel('作品名称', { exact: true })).toHaveValue('保留的作品');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([171, 18, 205, 255]);
  await expect.poll(() => avatarPixel(page)).toEqual([171, 18, 205, 255]);
  await menu.click();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await menu.click();
  await imported.click();
  await expect.poll(listOrder).toEqual(originalOrder);
  await original.click();
  await imported.click();
  await expect.poll(listOrder).toEqual(originalOrder);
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
  await expect(page.getByRole('switch', { name: '手臂模型：标准 / 纤细', exact: true })).toBeChecked();
  await menu.click();
  await expect(list.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(2);
  await expect.poll(listOrder).toEqual(originalOrder);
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
          const project = {
            ...original, id: `context-${index}`, name, pixels, savedAt: Date.now() - index,
            model: index === 1 ? 'slim' : 'classic', outerLayerMode: index === 1 ? 'head-only' : 'full',
          };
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

test('selecting a skin preserves library order through autosave and reload', async ({ page }) => {
  await seedContextMenuSkins(page);
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  const order = () => list.locator('.skin-choice').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label')));
  const originalOrder = await order();
  const selected = list.getByRole('button', { name: '选择皮肤：白色皮肤', exact: true });
  await selected.click();
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(order).toEqual(originalOrder);
  await expect(page.locator('.save-state')).toHaveText('正在保存…');
  await waitForSaved(page);
  await page.reload();
  await waitForSaved(page);
  await page.getByRole('button', { name: '皮肤列表', exact: true }).click();
  await expect.poll(order).toEqual(originalOrder);
  await expect(list.getByRole('button', { name: '选择皮肤：白色皮肤', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('skin context menu supports keyboard navigation and exports or edits its target', async ({ page }) => {
  await seedContextMenuSkins(page);
  const current = page.getByRole('button', { name: '选择皮肤：当前作品', exact: true });
  const other = page.getByRole('button', { name: '选择皮肤：蓝色皮肤', exact: true });
  const menu = page.getByRole('menu', { name: '蓝色皮肤的操作', exact: true });
  await other.click({ button: 'right' });
  await expect(menu.getByRole('menuitem')).toHaveText(['编辑', '复制', '导出', '删除']);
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

test('skin context menu copies independent skins with numbered names and current edits', async ({ page }) => {
  test.setTimeout(90_000);
  await seedContextMenuSkins(page);
  const choice = (name: string) => page.getByRole('button', { name: `选择皮肤：${name}`, exact: true });
  const library = page.getByRole('button', { name: /^(收起)?皮肤列表$/ });
  const readSkins = () => page.evaluate(() => new Promise<Array<{
    id: string; name: string; model: string; outerLayerMode: string; pixels: number[];
  }>>((resolve, reject) => {
    const request = indexedDB.open('skin-studio', 1);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('projects').objectStore('projects').getAll(IDBKeyRange.bound('skin:', 'skin:\uffff'));
      read.onsuccess = () => {
        db.close();
        resolve(read.result.map(project => ({ ...project, pixels: Array.from(project.pixels) })));
      };
      read.onerror = () => { db.close(); reject(read.error); };
    };
    request.onerror = () => reject(request.error);
  }));
  const copy = async (name: string, result: string) => {
    await choice(name).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '复制', exact: true }).click();
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(choice(result)).toHaveAttribute('aria-pressed', 'true');
  };

  // Copy a different skin entirely by keyboard, including its model and alpha.
  await choice('蓝色皮肤').press('Shift+F10');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: '复制', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(choice('蓝色皮肤-1')).toHaveAttribute('aria-pressed', 'true');
  await waitForSaved(page);
  const first = await readSkins();
  const source = first.find(project => project.name === '蓝色皮肤')!;
  const duplicate = first.find(project => project.name === '蓝色皮肤-1')!;
  expect(duplicate.id).not.toBe(source.id);
  expect(duplicate).toMatchObject({ model: 'slim', outerLayerMode: 'head-only', pixels: source.pixels });
  await copy('蓝色皮肤', '蓝色皮肤-2');
  await waitForSaved(page);

  // Hold the debounced save so copying must capture the live document.
  await page.evaluate(() => {
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) =>
      schedule(handler, delay === 600 ? 60_000 : delay, ...args)) as typeof window.setTimeout;
  });
  await library.click();
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#FF0066');
  await click2D(page, 11, 11);
  await page.getByLabel('作品名称', { exact: true }).fill('新修改');
  await page.getByLabel('作品名称', { exact: true }).press('Enter');
  await library.click();
  await copy('新修改', '新修改-1');
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual([255, 0, 102, 255]);
  await library.click();
  await color(page, '#00FF00');
  await click2D(page, 11, 11);
  await library.click();
  await choice('蓝色皮肤').click();
  await expect.poll(async () => (await readSkins()).find(project => project.name === '新修改-1')?.pixels.slice((11 * 64 + 11) * 4, (11 * 64 + 11) * 4 + 4))
    .toEqual([0, 255, 0, 255]);

  await page.reload();
  await waitForSaved(page);
  await library.click();
  await expect(choice('蓝色皮肤')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^选择皮肤：/ })).toHaveCount(6);
  const restored = await readSkins();
  expect(new Set(restored.map(project => project.id)).size).toBe(6);
  expect(restored.find(project => project.name === '蓝色皮肤')).toMatchObject({ id: source.id, pixels: source.pixels });
  expect(restored.find(project => project.name === '蓝色皮肤-1')).toMatchObject({ id: duplicate.id, pixels: source.pixels });
  expect(restored.find(project => project.name === '新修改')?.pixels.slice((11 * 64 + 11) * 4, (11 * 64 + 11) * 4 + 4))
    .toEqual([255, 0, 102, 255]);
  expect(restored.find(project => project.name === '新修改-1')?.pixels.slice((11 * 64 + 11) * 4, (11 * 64 + 11) * 4 + 4))
    .toEqual([0, 255, 0, 255]);

  // Keep the suffix within the editor's name limit, including on input blur.
  const longName = '长'.repeat(48);
  const longCopyName = `${'长'.repeat(46)}-1`;
  const nameInput = page.getByLabel('作品名称', { exact: true });
  await nameInput.fill(longName);
  await nameInput.press('Enter');
  await copy(longName, longCopyName);
  await nameInput.focus();
  await nameInput.press('Tab');
  await expect(nameInput).toHaveValue(longCopyName);
  await copy(longName, `${'长'.repeat(46)}-2`);
  await waitForSaved(page);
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
  const list = page.getByRole('region', { name: '已保存和导入的皮肤', exact: true });
  const names = () => list.locator('.skin-choice strong').evaluateAll(labels => labels.map(label => label.textContent));
  const beforeCurrentDelete = await names();
  await confirm.getByRole('button', { name: '删除', exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(choice('白色皮肤')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(names).toEqual(beforeCurrentDelete.filter(name => name !== '刚修改的作品'));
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
  await page.getByRole('button', { name: '外层', exact: true }).click();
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

test('pencil menu selects square brushes and previews straight lines without saving draft endpoints', async ({ page }) => {
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByRole('button', { name: '铅笔 (B)', exact: true }).click();
  const menu = page.getByRole('dialog', { name: '铅笔工具切换' });
  await expect(menu.getByRole('button', { name: '铅笔', exact: true })).toBeFocused();
  await menu.getByRole('button', { name: '笔刷', exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(page.getByRole('button', { name: '笔刷 (Shift + B)' })).toBeFocused();
  await color(page, '#FF0066');
  const size = page.getByRole('slider', { name: '笔刷大小', exact: true });
  await size.fill('3');
  const original = await storedPixel(page, 10, 10);
  await click2D(page, 11, 11);
  await waitForSaved(page);
  for (const [x, y] of [[10, 10], [12, 10], [10, 12], [12, 12]]) {
    expect(await storedPixel(page, x, y)).toEqual([255, 0, 102, 255]);
  }
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => storedPixel(page, 10, 10)).toEqual(original);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();

  await page.getByRole('button', { name: '笔刷 (Shift + B)' }).click();
  await menu.getByRole('button', { name: '直线', exact: true }).click();
  const width = page.getByRole('slider', { name: '直线宽度', exact: true });
  await expect(width).toHaveValue('3');
  await width.fill('1');
  const canvas = page.getByTestId('canvas-2d');
  const bounds = (await canvas.boundingBox())!;
  const point = (x: number, y: number) => ({ x: bounds.x + (x + .5) / 64 * bounds.width, y: bounds.y + (y + .5) / 64 * bounds.height });
  const start = point(9, 9), discarded = point(14, 9), end = point(9, 14);
  const before = await storedPixel(page, 12, 9);
  const shownPixel = (x: number, y: number) => canvas.evaluate((element: HTMLCanvasElement, p) => {
    const scale = element.width / 64;
    return Array.from(element.getContext('2d')!.getImageData(Math.floor((p.x + .5) * scale), Math.floor((p.y + .5) * scale), 1, 1).data);
  }, { x, y });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(discarded.x, discarded.y);
  await expect.poll(() => shownPixel(12, 9)).toEqual([255, 0, 102, 255]);
  expect(await storedPixel(page, 12, 9)).toEqual(before);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await page.mouse.move(end.x, end.y);
  await expect.poll(() => shownPixel(12, 9)).toEqual(before);
  await page.mouse.up();
  await expect.poll(() => storedPixel(page, 9, 12)).toEqual([255, 0, 102, 255]);
  expect(await storedPixel(page, 12, 9)).toEqual(before);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();

  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(discarded.x, discarded.y);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await canvas.focus();
  await canvas.press('Space');
  await canvas.press('ArrowDown');
  await canvas.press('ArrowDown');
  await canvas.press('Enter');
  await expect.poll(() => storedPixel(page, 14, 10)).toEqual([255, 0, 102, 255]);
  await page.reload();
  await waitForSaved(page);
  expect(await storedPixel(page, 14, 10)).toEqual([255, 0, 102, 255]);
});

test('3D brush footprints and wide lines sync with 2D, history and PNG export', async ({ page }) => {
  await color(page, '#1234FF');
  await page.keyboard.press('Shift+B');
  await expect(page.getByRole('slider', { name: '笔刷大小', exact: true })).toHaveValue('3');
  const center = await frontHeadPixel(page, 3, 3);
  await page.mouse.click(center.x, center.y);
  await expect.poll(() => storedPixel(page, 10, 10)).toEqual([18, 52, 255, 255]);
  expect(await storedPixel(page, 12, 12)).toEqual([18, 52, 255, 255]);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await page.getByRole('button', { name: '外层', exact: true }).click();
  await page.keyboard.press('l');
  await expect(page.getByRole('slider', { name: '直线宽度', exact: true })).toHaveValue('3');
  const start = await frontHeadPixel(page, 1, 1, true), end = await frontHeadPixel(page, 6, 6, true);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await page.mouse.up();
  await expect.poll(() => storedPixel(page, 43, 12)).toEqual([18, 52, 255, 255]);
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await expect.poll(() => storedPixel(page, 43, 12)).toEqual([18, 52, 255, 255]);
  await page.keyboard.press('b');
  await expect(page.getByRole('button', { name: '铅笔 (B)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前皮肤', exact: true }).click();
  const download = await downloadPromise;
  const bytes = Array.from(await readFile((await download.path())!));
  const exported = await page.evaluate(async png => {
    const image = await createImageBitmap(new Blob([new Uint8Array(png)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return { width: image.width, height: image.height, pixel: Array.from(ctx.getImageData(43, 12, 1, 1).data) };
  }, bytes);
  expect(exported).toEqual({ width: 64, height: 64, pixel: [18, 52, 255, 255] });
});

test('2D hover previews tool results without saving and refreshes when shortcuts change the tool', async ({ page }) => {
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await color(page, '#FF0080');
  const canvas = page.getByTestId('canvas-2d');
  const shown = (x = 11, y = 11) => canvas.evaluate((element: HTMLCanvasElement, point) => {
    const scale = element.width / 64;
    return Array.from(element.getContext('2d')!.getImageData(Math.floor((point.x + .5) * scale), Math.floor((point.y + .5) * scale), 1, 1).data);
  }, { x, y });
  const move = async (x: number, y: number) => {
    const bounds = (await canvas.boundingBox())!;
    await page.mouse.move(bounds.x + (x + .5) / 64 * bounds.width, bounds.y + (y + .5) / 64 * bounds.height);
  };
  const original = await storedPixel(page, 11, 11);
  const neighbor = await storedPixel(page, 10, 10);
  await move(11, 11);
  await expect.poll(() => shown()).toEqual([255, 0, 128, 255]);
  await expect(page.locator('.save-state')).toHaveText('已保存到本地');
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  for (const [key, expected] of [
    ['e', [0, 0, 0, 0]],
    ['s', original.map((value, index) => index === 3 ? value : Math.round(value * .8))],
    ['d', original.map((value, index) => index === 3 ? value : Math.round(value + (255 - value) * .2))],
    ['b', [255, 0, 128, 255]],
  ] as const) {
    await page.keyboard.press(key);
    await expect.poll(() => shown()).toEqual(expected);
    expect(await storedPixel(page, 11, 11)).toEqual(original);
    await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  }
  const downloadPromise = page.waitForEvent('download');
  await page.keyboard.press('Control+s');
  const bytes = Array.from(await readFile((await (await downloadPromise).path())!));
  const exported = await page.evaluate(async bytes => {
    const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    return Array.from(context.getImageData(11, 11, 1, 1).data);
  }, bytes);
  expect(exported).toEqual(original);
  await page.keyboard.press('Shift+B');
  await expect.poll(() => shown(10, 10)).toEqual([255, 0, 128, 255]);
  await move(15, 15);
  await expect.poll(() => shown(10, 10)).toEqual(neighbor);
  await expect.poll(() => shown()).toEqual(original);
  await page.mouse.move(0, 0);
  await expect.poll(() => shown(15, 15)).toEqual(await storedPixel(page, 15, 15));

  await page.keyboard.press('s');
  await move(11, 11);
  const shaded = original.map((value, index) => index === 3 ? value : Math.round(value * .8));
  await expect.poll(() => shown()).toEqual(shaded);
  await page.mouse.down();
  const bounds = (await canvas.boundingBox())!;
  await page.mouse.move(bounds.x + 11.6 / 64 * bounds.width, bounds.y + 11.5 / 64 * bounds.height);
  await page.mouse.up();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual(shaded);
  await expect.poll(() => shown()).toEqual(shaded);
  await page.getByRole('button', { name: '撤销', exact: true }).click();
  await expect.poll(() => shown()).toEqual(original);
  await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
  await expect.poll(() => storedPixel(page, 11, 11)).toEqual(original);
  await page.reload();
  await waitForSaved(page);
  expect(await storedPixel(page, 11, 11)).toEqual(original);
});

for (const mode of ['2d', '3d'] as const) {
  test(`${mode}: eraser inspector retains its own size and previews the exact erased area`, async ({ page }) => {
    await color(page, '#123456');
    const opacity = page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true });
    await opacity.fill('50');
    await opacity.press('Enter');
    await page.keyboard.press('Shift+B');
    await page.getByRole('slider', { name: '笔刷大小', exact: true }).fill('5');
    await page.getByRole('button', { name: '橡皮 (E)', exact: true }).click();
    const size = page.getByRole('slider', { name: '橡皮大小', exact: true });
    await expect(page.locator('.color-section').getByRole('heading', { name: '橡皮', exact: true })).toBeVisible();
    await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toHaveCount(0);
    await expect(size).toHaveValue('1');
    await size.press('End');
    await expect(size).toHaveValue('16');
    await size.press('Home');
    await expect(size).toHaveValue('1');
    await size.fill('3');
    await expect(size).toHaveAttribute('aria-valuetext', '3 像素');
    await page.getByRole('button', { name: mode === '2d' ? '2D 纹理' : '3D 模型', exact: true }).click();
    const texture = page.getByTestId('canvas-2d');
    const shown = (x: number, y: number) => texture.evaluate((element: HTMLCanvasElement, point) => {
      const scale = element.width / 64;
      return Array.from(element.getContext('2d')!.getImageData(Math.floor((point.x + .5) * scale), Math.floor((point.y + .5) * scale), 1, 1).data);
    }, { x, y });
    const original = await storedPixel(page, 10, 10);
    const outside = await storedPixel(page, 13, 11);
    let point: { x: number; y: number };
    if (mode === '3d') point = await frontHeadPixel(page, 3, 3);
    else {
      // The texture moves until the outgoing 3D pane finishes collapsing.
      await expect(page.getByTestId('canvas-3d')).toBeHidden();
      const bounds = (await texture.boundingBox())!;
      point = { x: bounds.x + 11.5 / 64 * bounds.width, y: bounds.y + 11.5 / 64 * bounds.height };
    }
    await page.mouse.move(point.x, point.y);
    for (const [x, y] of [[10, 10], [12, 10], [10, 12], [12, 12]]) {
      await expect.poll(() => shown(x, y)).toEqual([0, 0, 0, 0]);
    }
    expect(await storedPixel(page, 10, 10)).toEqual(original);
    expect(await shown(13, 11)).toEqual(outside);
    await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
    await page.mouse.click(point.x, point.y);
    await expect.poll(() => storedPixel(page, 10, 10)).toEqual([0, 0, 0, 0]);
    expect(await storedPixel(page, 12, 12)).toEqual([0, 0, 0, 0]);
    expect(await storedPixel(page, 13, 11)).toEqual(outside);
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    await expect.poll(() => storedPixel(page, 10, 10)).toEqual(original);
    await expect(page.getByRole('button', { name: '撤销', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: '笔刷 (Shift + B)', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('slider', { name: '笔刷大小', exact: true })).toHaveValue('5');
    await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toHaveValue('#123456');
    await expect(opacity).toHaveValue('50');
    await page.keyboard.press('e');
    await expect(size).toHaveValue('3');
    await page.locator('.color-section').screenshot({ path: `artifacts/eraser-size-${mode}.png` });
  });
}

test('edit locks protect the visible head across views and block painting empty overlay pixels', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await color(page, '#FA1267');
  await button('锁定头部').click();
  const point = await frontHeadPixel(page, 1, 3);
  await page.mouse.move(point.x, point.y);
  await expect(page.locator('.cursor-status')).toContainText('头部（已锁定）');
  await page.mouse.click(point.x, point.y);
  await button('2D 纹理').click();
  await click2D(page, 9, 11);
  await expect(button('撤销')).toBeDisabled();
  await button('锁定头部').click();
  await button('锁定透明区域').click();
  await button('外层').click();
  await click2D(page, 41, 11);
  await expect(button('撤销')).toBeDisabled();
  await button('锁定透明区域').click();
  await click2D(page, 41, 11);
  await expect.poll(() => storedPixel(page, 41, 11)).toEqual([250, 18, 103, 255]);
});
