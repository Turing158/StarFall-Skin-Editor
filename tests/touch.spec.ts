import { test, expect } from '@playwright/test';

test('touch pinch and cancellation leave no dots; taps, strokes and orbit stay separate', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
  await page.getByLabel('十六进制颜色').fill('#FF0066');
  await page.getByLabel('十六进制颜色').press('Enter');
  const canvas = page.getByTestId('canvas-3d');
  const undo = page.getByRole('button', { name: '撤销', exact: true });
  const client = await context.newCDPSession(page);
  const point = async () => {
    await page.getByRole('combobox', { name: '模型视角' }).tap();
    await page.getByRole('option', { name: '正面', exact: true }).tap();
    await canvas.scrollIntoViewIfNeeded();
    const bounds = (await canvas.boundingBox())!;
    const scale = bounds.height / (2 * Math.tan(34 * Math.PI / 360) * 74);
    return { x: bounds.x + bounds.width / 2 - 0.5 * scale, y: bounds.y + bounds.height / 2 - 12.5 * scale };
  };
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { x: number; y: number; id: number }[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const p = await point();
  // A real pinch begins with one finger, then the second arrives.
  await touch('touchStart', [{ ...p, id: 1 }]);
  await touch('touchStart', [{ ...p, id: 1 }, { x: p.x + 55, y: p.y, id: 2 }]);
  await touch('touchMove', [{ x: p.x - 20, y: p.y, id: 1 }, { x: p.x + 75, y: p.y, id: 2 }]);
  await touch('touchEnd', []);
  await expect(undo).toBeDisabled();

  const tap = await point();
  await touch('touchStart', [{ ...tap, id: 1 }]);
  await touch('touchCancel', []);
  await expect(undo).toBeDisabled();
  await touch('touchStart', [{ ...tap, id: 1 }]);
  await touch('touchEnd', []);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();

  await touch('touchStart', [{ ...tap, id: 1 }]);
  await touch('touchMove', [{ x: tap.x + 25, y: tap.y, id: 1 }]);
  await touch('touchCancel', []);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();

  await page.getByRole('button', { name: '旋转视角 (H)', exact: true }).click();
  await touch('touchStart', [{ ...tap, id: 1 }]);
  await touch('touchMove', [{ x: tap.x + 45, y: tap.y + 20, id: 1 }]);
  await touch('touchEnd', []);
  await expect(undo).toBeDisabled();
});

test('2D two-finger pan and pinch keep the texture upright without stray strokes', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText('已保存到本地', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '2D 纹理', exact: true }).click();
  await page.getByLabel('十六进制颜色').fill('#FF0066');
  await page.getByLabel('十六进制颜色').press('Enter');
  const canvas = page.getByTestId('canvas-2d');
  const undo = page.getByRole('button', { name: '撤销', exact: true });
  const bounds = (await canvas.boundingBox())!;
  const x = bounds.x + bounds.width * 11.5 / 64;
  const y = bounds.y + bounds.height * 11.5 / 64;
  const client = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: { x: number; y: number; id: number }[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const zoom = () => canvas.evaluate(element => parseFloat(getComputedStyle(element).width) / 64);
  const initialZoom = await zoom();
  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchStart', [{ x, y, id: 1 }, { x: x + 60, y, id: 2 }]);
  await touch('touchMove', [{ x: x + 25, y: y + 30, id: 1 }, { x: x + 85, y: y + 30, id: 2 }]);
  await expect.poll(async () => (await canvas.boundingBox())!.x).toBeCloseTo(bounds.x + 25, 2);
  await expect.poll(async () => (await canvas.boundingBox())!.y).toBeCloseTo(bounds.y + 30, 2);
  await expect.poll(zoom).toBeCloseTo(initialZoom, 2);
  await touch('touchMove', [{ x: x + 10, y: y + 30, id: 1 }, { x: x + 100, y: y + 30, id: 2 }]);
  await expect.poll(zoom).toBeCloseTo(initialZoom * 1.5, 2);
  const pinched = (await canvas.boundingBox())!;
  expect((x + 55 - pinched.x) / pinched.width).toBeCloseTo((x + 30 - bounds.x) / bounds.width, 3);
  expect((y + 30 - pinched.y) / pinched.height).toBeCloseTo((y - bounds.y) / bounds.height, 3);
  await touch('touchMove', [{ x: x + 55, y: y - 15, id: 1 }, { x: x + 55, y: y + 75, id: 2 }]);
  await expect.poll(zoom).toBeCloseTo(initialZoom * 1.5, 2);
  expect(await canvas.evaluate(element => {
    const matrix = new DOMMatrix(getComputedStyle(element.parentElement!).transform);
    return [matrix.a, matrix.b, matrix.c, matrix.d];
  })).toEqual([1, 0, 0, 1]);
  await touch('touchEnd', [{ x: x + 55, y: y - 15, id: 1 }]);
  await touch('touchMove', [{ x: x + 80, y: y - 15, id: 1 }]);
  await touch('touchEnd', []);
  await expect(undo).toBeDisabled();

  await page.getByRole('button', { name: '重置视角', exact: true }).click();
  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchCancel', []);
  await expect(undo).toBeDisabled();
  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchEnd', []);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();

  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchMove', [{ x: x + 18, y, id: 1 }]);
  await touch('touchCancel', []);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();

  await page.getByRole('button', { name: '平移视图 (H)', exact: true }).click();
  await touch('touchStart', [{ x, y, id: 1 }]);
  await touch('touchMove', [{ x: x + 40, y: y + 20, id: 1 }]);
  await touch('touchEnd', []);
  await expect.poll(async () => (await canvas.boundingBox())!.x).toBeCloseTo(bounds.x + 40, 2);
  await expect.poll(async () => (await canvas.boundingBox())!.y).toBeCloseTo(bounds.y + 20, 2);
  await expect(undo).toBeDisabled();
});
