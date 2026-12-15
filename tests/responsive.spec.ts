import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

async function libraryBounds(page: Page) {
  return page.evaluate(() => {
    const bounds = (selector: string) => {
      const rect = document.querySelector(selector)!.getBoundingClientRect();
      return { width: rect.width, height: rect.height, x: rect.x, y: rect.y };
    };
    const inspector = document.querySelector<HTMLElement>('.inspector-slot')!;
    return {
      rail: bounds('.tool-rail'), inspector: bounds('.inspector-slot'), workspace: bounds('.workspace-card'),
      opacity: Number(getComputedStyle(inspector).opacity), inert: inspector.inert,
      iconOpacities: Array.from(document.querySelectorAll('.library-toggle-icon > svg'), icon => Number(getComputedStyle(icon).opacity)),
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
}

// Sample the actual rendered layout mid-transition without relying on wall-clock timing.
async function toggleAndPause(page: Page) {
  return page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('.library-toggle')!.click();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const transitions = document.getElementById('workspace')!.getAnimations({ subtree: true })
      .filter((animation): animation is CSSTransition => animation instanceof CSSTransition);
    transitions.forEach(animation => {
      animation.pause();
      animation.currentTime = Number(animation.effect!.getComputedTiming().endTime) / 2;
    });
    return transitions.filter(animation => animation.transitionProperty.startsWith('grid-template'))
      .map(animation => Number(animation.effect!.getTiming().duration));
  });
}

async function finishTransitions(page: Page) {
  await page.evaluate(() => {
    document.getElementById('workspace')!.getAnimations({ subtree: true })
      .filter(animation => animation instanceof CSSTransition).forEach(animation => animation.finish());
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
});

test('recent colors wrap and remain reachable by touch and keyboard at all widths', async ({ page }) => {
  for (let index = 0; index < 12; index++) {
    const hex = page.getByRole('textbox', { name: '十六进制颜色' });
    await hex.fill(`#${(0x123456 + index * 0x10203).toString(16)}`); await hex.press('Enter');
  }
  for (const [width, height] of [[320, 740], [375, 812], [600, 900], [768, 1024], [812, 375], [1024, 900], [1440, 1080]]) {
    await page.setViewportSize({ width, height });
    const recent = page.getByRole('group', { name: '最近颜色', exact: true });
    const swatch = recent.getByRole('button').last();
    await swatch.scrollIntoViewIfNeeded();
    const bounds = (await swatch.boundingBox())!;
    expect(bounds.width).toBe(32);
    expect(bounds.height).toBe(32);
    await swatch.tap();
    await recent.getByRole('button').last().press('Enter');
    await expect(recent.getByRole('button').first()).toBeFocused();
    await expect(recent.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(recent.getByRole('button')).toHaveCount(12);
    const layout = await recent.evaluate(element => ({ display: getComputedStyle(element).display, wrap: getComputedStyle(element).flexWrap, gap: getComputedStyle(element).gap, fits: element.scrollWidth <= element.clientWidth }));
    expect(layout).toEqual({ display: 'flex', wrap: 'wrap', gap: '6px', fits: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width === 375 || width === 1440) await page.locator('.color-section').screenshot({ path: `artifacts/recent-colors-${width}.png` });
  }
});

test('symmetry controls and mirror dialog fit mobile, landscape and desktop', async ({ page }) => {
  for (const [width, height] of [[375, 812], [812, 375], [1440, 1080]]) {
    await page.setViewportSize({ width, height });
    const toggle = page.locator('.model-section').getByRole('switch', { name: '对称绘制', exact: true });
    await toggle.scrollIntoViewIfNeeded();
    const bounds = (await toggle.boundingBox())!;
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await toggle.tap();
    await expect(toggle).toBeChecked();
    await toggle.press('Space');
    await expect(toggle).not.toBeChecked();
    await page.locator('.model-section').screenshot({ path: `artifacts/model-symmetry-${width}x${height}.png` });
    await page.getByRole('button', { name: '部位镜像…', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '部位镜像', exact: true });
    const part = dialog.getByRole('combobox', { name: '来源部位' });
    await part.tap();
    await expect(dialog.getByRole('listbox', { name: '来源部位' })).toBeInViewport();
    await part.press('End');
    await part.press('Enter');
    await expect(part).toHaveText('左腿');
    await part.tap();
    await part.press('Escape');
    await expect(dialog).toBeVisible();
    await expect(part).toBeFocused();
    await expect(dialog.getByRole('listbox', { name: '来源部位' })).toBeHidden();
    await part.tap();
    await dialog.getByRole('option', { name: '头部', exact: true }).click();
    const scope = dialog.getByRole('combobox', { name: '镜像范围' });
    await scope.tap();
    await dialog.getByRole('option', { name: '内层与外层', exact: true }).tap();
    await expect(scope).toHaveText('内层与外层');
    const apply = dialog.getByRole('button', { name: '翻转部位', exact: true });
    await apply.scrollIntoViewIfNeeded();
    await expect(apply).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `artifacts/mirror-dialog-${width}x${height}.png` });
    await page.keyboard.press('Escape');
  }
});

test('small screens preserve controls and do not overflow horizontally', async ({ page }) => {
  const header = page.getByRole('banner');
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await header.boundingBox())!.height).toBe(56);
    const github = header.getByRole('link', { name: 'GitHub', exact: true });
    await expect(github).toBeVisible();
    await expect(github).toHaveAttribute('href', 'https://github.com/Turing158/StarFall-Skin-Editor');
    await expect(github).toHaveAttribute('target', '_blank');
    await expect(page.getByRole('button', { name: '导出当前皮肤', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '3D 模型', exact: true })).toBeVisible();
    const menu = page.getByRole('button', { name: /^(皮肤列表|收起皮肤列表)$/ });
    await expect(menu).toBeVisible();
    await menu.click();
    await expect(page.getByLabel('颜色与模型设置', { exact: true })).toBeHidden();
    await expect(page.getByRole('button', { name: '选择皮肤：薄荷旅人', exact: true })).toBeVisible();
    const shortcut = page.getByRole('button', { name: '快捷键', exact: true });
    await expect(shortcut.getByText('快捷键', { exact: true })).toBeVisible();
    await expect(menu.getByText('收起', { exact: true })).toBeVisible();
    await expect(menu).toHaveAccessibleName('收起皮肤列表');
    await expect(shortcut.locator('svg')).toBeVisible();
    await finishTransitions(page);
    await expect(menu.locator('.lucide-chevron-left')).toHaveCSS('opacity', '1');
    const row = (await page.locator('.rail-bottom').boundingBox())!;
    const shortcutBox = (await shortcut.boundingBox())!;
    const menuBox = (await menu.boundingBox())!;
    expect(shortcutBox.width).toBeCloseTo(menuBox.width, 1);
    expect(shortcutBox.y).toBeCloseTo(menuBox.y, 1);
    expect(shortcutBox.x).toBeCloseTo(row.x, 1);
    expect(menuBox.x + menuBox.width).toBeCloseTo(row.x + row.width, 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width === 375) {
      await shortcut.click();
      const help = page.getByRole('dialog', { name: '快捷键', exact: true });
      await expect(help).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(help).toBeHidden();
      await page.screenshot({ path: 'artifacts/skin-library-mobile.png', fullPage: true });
    }
    await menu.click();
    await expect(page.getByLabel('颜色与模型设置', { exact: true })).toBeVisible();
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByRole('button', { name: '放大', exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('skin and hair palettes and shading inspector remain reachable at mobile and desktop widths', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  const inspector = page.getByLabel('颜色与模型设置', { exact: true });
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width === 375 ? 844 : 1080 });
    for (const label of ['肤色', '发色', '阴影', '高光']) {
      const name = label === '阴影' ? '阴影 (S)' : label === '高光' ? '高光 (D)' : label;
      const trigger = page.getByRole('button', { name, exact: true });
      await trigger.scrollIntoViewIfNeeded();
      await expect(trigger).toBeInViewport();
      await trigger.tap();
      if (label === '肤色' || label === '发色') {
        const popup = page.getByRole('dialog', { name: label, exact: true });
        await expect(popup).toBeVisible();
        const bounds = (await popup.boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        expect(bounds.y).toBeGreaterThanOrEqual(0);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(width === 375 ? 844 : 1080);
        if (width === 1440 && label === '肤色') await page.screenshot({ path: 'artifacts/tone-tools-desktop.png', fullPage: true });
        if (label === '发色' && (width === 375 || width === 1440)) await page.screenshot({ path: `artifacts/hair-palette-${width === 375 ? 'mobile' : 'desktop'}.png`, fullPage: true });
        await popup.getByRole('button', { name: label === '肤色' ? '肤色 乌木 #4B2F25' : '发色 墨黑 #211C1A', exact: true }).tap();
        await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toHaveValue(label === '肤色' ? '#4B2F25' : '#211C1A');
        await expect(popup).toBeHidden();
      } else {
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('textbox', { name: '十六进制颜色' })).toBeHidden();
        await expect(inspector.getByRole('heading', { name: label, exact: true })).toBeVisible();
        const slider = inspector.getByRole('slider', { name: `${label}不透明度` });
        await slider.scrollIntoViewIfNeeded();
        await expect(slider).toBeInViewport();
        await slider.press('Home');
        await expect(slider).toHaveValue('1');
        await slider.press('End');
        await expect(slider).toHaveValue('99');
        await slider.fill('20');
        if (label === '阴影' && width === 375) await page.screenshot({ path: 'artifacts/tone-tools-mobile.png', fullPage: true });
        if (width === 1440) await page.screenshot({ path: `artifacts/${label === '阴影' ? 'shadow' : 'highlight'}-inspector-desktop.png`, fullPage: true });
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    }
  }
});

test('color opacity slider and percentage stay usable across responsive layouts', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  const slider = page.getByRole('slider', { name: '颜色不透明度', exact: true });
  const percent = page.getByRole('spinbutton', { name: '颜色不透明度百分比', exact: true });
  for (const width of [375, 600, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await slider.scrollIntoViewIfNeeded();
    await expect(slider).toBeInViewport();
    const bounds = (await slider.boundingBox())!;
    const field = (await page.locator('.saturation-field').boundingBox())!;
    await expect(slider).toHaveAttribute('aria-orientation', 'vertical');
    expect(bounds.x).toBeGreaterThan(field.x + field.width);
    expect(bounds.y).toBeCloseTo(field.y, 1);
    expect(bounds.height).toBeCloseTo(field.height, 1);
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + 1);
    await expect(slider).toHaveValue('100');
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height - 1);
    await expect(slider).toHaveValue('0');
    await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    // Native range hit testing includes its track border and rounds touch coordinates.
    expect(Number(await slider.inputValue())).toBeGreaterThanOrEqual(47);
    expect(Number(await slider.inputValue())).toBeLessThanOrEqual(53);
    await expect(percent).toBeVisible();
    await percent.fill('50');
    await percent.press('Enter');
    await expect(slider).toHaveValue('50');
    await slider.press('ArrowUp');
    await expect(slider).toHaveValue('51');
    await slider.press('ArrowDown');
    await expect(slider).toHaveValue('50');
    expect(await percent.evaluate(input => input.scrollWidth <= input.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
    if (width === 375 || width === 1440) await page.locator('.color-section').screenshot({ path: `artifacts/color-opacity-${width === 375 ? 'mobile' : 'desktop'}.png` });
  }
});

test('library widths and inspector visibility animate in both directions with full motion', async ({ page }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({ reducedMotion });
    const closed = await libraryBounds(page);
    expect(closed.iconOpacities).toEqual([1, 0]);
    const openingDurations = await toggleAndPause(page);
    expect(openingDurations.length).toBeGreaterThan(0);
    expect(openingDurations.every(duration => duration >= 300)).toBe(true);
    const opening = await libraryBounds(page);
    expect(opening.rail.width).toBeGreaterThan(closed.rail.width);
    expect(opening.rail.width).toBeLessThan(closed.rail.width + closed.inspector.width);
    expect(opening.inspector.width).toBeGreaterThan(0);
    expect(opening.inspector.width).toBeLessThan(closed.inspector.width);
    expect(opening.opacity).toBeGreaterThan(0);
    expect(opening.opacity).toBeLessThan(1);
    expect(opening.iconOpacities.every(opacity => opacity > 0 && opacity < 1)).toBe(true);
    expect(opening.inert).toBe(true);
    expect(opening.overflow).toBe(false);
    await finishTransitions(page);
    await expect(page.getByLabel('颜色与模型设置', { exact: true })).toBeHidden();
    const open = await libraryBounds(page);
    expect(open.rail.width).toBeCloseTo(closed.rail.width + closed.inspector.width, 0);
    expect(open.inspector.width).toBe(0);
    expect(open.iconOpacities).toEqual([0, 1]);

    expect(await toggleAndPause(page)).toEqual(openingDurations);
    const closing = await libraryBounds(page);
    expect(closing.rail.width).toBeGreaterThan(closed.rail.width);
    expect(closing.rail.width).toBeLessThan(open.rail.width);
    expect(closing.inspector.width).toBeGreaterThan(0);
    expect(closing.inspector.width).toBeLessThan(closed.inspector.width);
    expect(closing.opacity).toBeGreaterThan(0);
    expect(closing.opacity).toBeLessThan(1);
    expect(closing.iconOpacities.every(opacity => opacity > 0 && opacity < 1)).toBe(true);
    expect(closing.inert).toBe(false);
    expect(closing.overflow).toBe(false);
    await finishTransitions(page);
    await expect(page.getByRole('button', { name: '铅笔 (B)', exact: true })).toBeVisible();
    const restored = await libraryBounds(page);
    expect(restored.rail).toEqual(closed.rail);
    expect(restored.inspector).toEqual(closed.inspector);
    expect(restored.workspace).toEqual(closed.workspace);
    expect(restored.iconOpacities).toEqual(closed.iconOpacities);
  }
});

test('mobile panels animate height and rapid reversals restore usable controls', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await finishTransitions(page);
  const closed = await libraryBounds(page);
  expect((await toggleAndPause(page)).length).toBeGreaterThan(0);
  const opening = await libraryBounds(page);
  expect(opening.rail.height).toBeGreaterThan(closed.rail.height);
  expect(opening.inspector.height).toBeGreaterThan(0);
  expect(opening.inspector.height).toBeLessThan(closed.inspector.height);
  expect(opening.overflow).toBe(false);
  await finishTransitions(page);
  const open = await libraryBounds(page);
  expect(open.rail.height).toBeGreaterThan(opening.rail.height);
  expect(open.inspector.height).toBe(0);
  expect(open.workspace.y).toBeGreaterThan(opening.workspace.y);
  await toggleAndPause(page);
  const closing = await libraryBounds(page);
  expect(closing.rail.height).toBeGreaterThan(closed.rail.height);
  expect(closing.rail.height).toBeLessThan(open.rail.height);
  expect(closing.inspector.height).toBeGreaterThan(0);
  expect(closing.inspector.height).toBeLessThan(closed.inspector.height);
  await finishTransitions(page);

  await page.evaluate(async () => {
    const menu = document.querySelector<HTMLButtonElement>('.library-toggle')!;
    for (let i = 0; i < 6; i++) {
      menu.click();
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }
  });
  await finishTransitions(page);
  await expect(page.getByRole('button', { name: '皮肤列表', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByLabel('颜色与模型设置', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '选择皮肤：薄荷旅人', exact: true })).toBeHidden();
  const restored = await libraryBounds(page);
  expect(restored.rail).toEqual(closed.rail);
  expect(restored.inspector).toEqual(closed.inspector);
  expect(restored.workspace).toEqual(closed.workspace);
  expect(restored.overflow).toBe(false);
  await page.getByRole('button', { name: '铅笔 (B)', exact: true }).click();
  await page.getByRole('textbox', { name: '十六进制颜色', exact: true }).fill('#123456');
});

test('3D canvas redraws before resized buffers can appear blank during panel transitions', async ({ page }) => {
  const audit = await page.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="canvas-3d"]')!;
    const gl = canvas.getContext('webgl2')!;
    const drawElements = gl.drawElements.bind(gl);
    const drawArrays = gl.drawArrays.bind(gl);
    let awaitingDraw = false;
    let resizedFrames = 0;
    let blankFrames = 0;
    let bufferResets = 0;
    // Native width/height writes clear WebGL, even if assigned the same value.
    for (const property of ['width', 'height'] as const) {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, property)!;
      Object.defineProperty(canvas, property, {
        configurable: true,
        get: () => descriptor.get!.call(canvas),
        set: (value: number) => {
          descriptor.set!.call(canvas, value);
          awaitingDraw = true;
          bufferResets++;
        },
      });
    }
    gl.drawElements = (...args) => { drawElements(...args); awaitingDraw = false; };
    gl.drawArrays = (...args) => { drawArrays(...args); awaitingDraw = false; };
    const observer = new MutationObserver(() => {
      // Microtasks run after resize/render callbacks and before the browser paints.
      resizedFrames++;
      if (awaitingDraw) blankFrames++;
    });
    observer.observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] });
    const nextFrame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    const settle = async () => {
      await nextFrame();
      await Promise.all(document.getElementById('workspace')!.getAnimations({ subtree: true })
        .filter(animation => animation instanceof CSSTransition).map(animation => animation.finished.catch(() => {})));
      await nextFrame();
      await nextFrame();
    };
    try {
      const menu = document.querySelector<HTMLButtonElement>('.library-toggle')!;
      for (let i = 0; i < 4; i++) {
        menu.click();
        await settle();
      }
      for (let i = 0; i < 6; i++) {
        menu.click();
        await nextFrame();
        await nextFrame();
      }
      await settle();
      // Changing tools needs a new render, but must not clear an unchanged buffer.
      const resetsBeforeToolChange = bufferResets;
      document.querySelector<HTMLButtonElement>('[aria-label="橡皮 (E)"]')!.click();
      await settle();
      return { resizedFrames, blankFrames, unchangedSizeResets: bufferResets - resetsBeforeToolChange };
    } finally {
      observer.disconnect();
      Reflect.deleteProperty(canvas, 'width');
      Reflect.deleteProperty(canvas, 'height');
      gl.drawElements = drawElements;
      gl.drawArrays = drawArrays;
    }
  });
  expect(audit.resizedFrames).toBeGreaterThan(4);
  expect(audit.blankFrames).toBe(0);
  expect(audit.unchangedSizeResets).toBe(0);
  await expect(page.getByRole('button', { name: '皮肤列表', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('canvas-3d')).toBeVisible();
});

test('pencil variants and brush size remain accessible at narrow widths', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1080 });
    await page.keyboard.press('b');
    const trigger = page.getByRole('button', { name: '铅笔 (B)', exact: true });
    await trigger.click();
    const menu = page.getByRole('dialog', { name: '铅笔工具切换' });
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    await expect(menu.getByRole('button', { name: '铅笔', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await menu.getByRole('button', { name: '笔刷', exact: true }).click();
    const size = page.getByRole('slider', { name: '笔刷大小', exact: true });
    await size.focus();
    await size.press('End');
    await expect(size).toHaveValue('16');
    await size.press('Home');
    await expect(size).toHaveValue('1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: '笔刷 (Shift + B)', exact: true }).click();
    await expect(menu).toBeVisible();
    await page.screenshot({ path: `artifacts/brush-menu-${width}.png`, fullPage: true });
    await page.keyboard.press('Escape');
    await page.keyboard.press('l');
    await expect(page.getByRole('slider', { name: '直线宽度', exact: true })).toHaveValue('1');
    await page.getByRole('button', { name: '直线 (L)', exact: true }).click();
    await page.getByRole('button', { name: '填充 (G)', exact: true }).click();
    await expect(menu).toBeHidden();
    await expect(page.getByRole('button', { name: '填充 (G)', exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
});
