import { test, expect } from '@playwright/test';
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { SceneSettings } from '../src/preview/scene';

for (const model of ['classic', 'slim'] as const) {
  test(`${model}: opaque arm layers occlude intersecting faces while translucent pixels still blend`, async ({ page }) => {
    await page.goto('/');
    const result = await page.evaluate(async model => {
      // Vite serves the production scene modules so this exercises real WebGL materials.
      const scenePath = '/src/preview/scene.ts';
      const documentPath = '/src/editor/document.ts';
      const skinPath = '/src/editor/skin.ts';
      const threePath = '/node_modules/three/build/three.module.js';
      const { SkinScene } = await import(scenePath) as typeof import('../src/preview/scene');
      const { SkinDocument } = await import(documentPath) as typeof import('../src/editor/document');
      const { allFaces, faceFor, uvToPixel } = await import(skinPath) as typeof import('../src/editor/skin');
      const { Raycaster, Vector2, WebGLRenderTarget, SRGBColorSpace } = await import(threePath) as typeof import('three');
      const pixels = new Uint8ClampedArray(64 * 64 * 4);
      for (const face of allFaces(model)) {
        const channel = face.layer === 'base' ? 2 : face.part === 'body' ? 1 : 0;
        for (let y = face.y; y < face.y + face.height; y++) {
          for (let x = face.x; x < face.x + face.width; x++) {
            pixels[(y * 64 + x) * 4 + channel] = 180;
            pixels[(y * 64 + x) * 4 + 3] = 255;
          }
        }
      }
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;inset:0;width:320px;height:320px;z-index:9999';
      document.body.append(host);
      const skin = new SkinDocument(pixels);
      const settings: SceneSettings = {
        model, outerLayerMode: 'full', layer: 'outer', showLayers: { base: true, outer: true },
        visibleParts: { head: false, body: true, rightArm: true, leftArm: true, rightLeg: false, leftLeg: false },
        tool: 'pencil', color: '#000000', shadingOpacity: 20, brushSize: 3, grid: false, interaction: 'orbit', active: true,
      };
      const preview = new SkinScene(host, skin, settings, {
        onPick() {}, onHover() {}, onOrbit() {}, onError(message) { throw new Error(message); },
      });
      // Control the camera deterministically without changing the editor's public API.
      const { camera, renderer, scene } = preview as unknown as { camera: PerspectiveCamera; renderer: WebGLRenderer; scene: Scene };
      const canvas = host.querySelector('canvas')!;
      // Sample without MSAA so edge coverage cannot mix two otherwise opaque colors.
      const target = new WebGLRenderTarget(canvas.width, canvas.height);
      target.texture.colorSpace = SRGBColorSpace;
      const capture = async () => {
        preview.update({ ...settings });
        return new Promise<Uint8Array>(resolve => requestAnimationFrame(() => {
          const rgba = new Uint8Array(canvas.width * canvas.height * 4);
          renderer.setRenderTarget(target);
          renderer.render(scene, camera);
          renderer.readRenderTargetPixels(target, 0, 0, canvas.width, canvas.height, rgba);
          renderer.setRenderTarget(null);
          resolve(rgba);
        }));
      };
      const surfaces = (preview as unknown as { surfaces: { mesh: import('three').Mesh }[] }).surfaces;
      const raycaster = new Raycaster();
      const nearest = (px: number, py: number) => {
        raycaster.setFromCamera(new Vector2((px + 0.5) / canvas.width * 2 - 1, (py + 0.5) / canvas.height * 2 - 1), camera);
        const hits = raycaster.intersectObjects(surfaces.filter(({ mesh }) => mesh.visible).map(({ mesh }) => mesh), false);
        const hit = hits[0];
        if (!hit?.uv || (hits[1] && hits[1].distance - hit.distance < 0.01)) return null;
        const face = hit.object.userData.face;
        const localX = hit.uv.x * 64 - face.x, localY = (1 - hit.uv.y) * 64 - face.y;
        // CPU ray intersections and GPU rasterization can round exact edges differently.
        if (Math.min(localX, localY, face.width - localX, face.height - localY) < 0.01) return null;
        const pixel = uvToPixel(hit.uv.x, hit.uv.y, face);
        const source = (pixel.y * 64 + pixel.x) * 4;
        return { key: face.key, channel: pixels.slice(source, source + 3).findIndex(value => value > 0) };
      };
      const mismatches: string[] = [];
      let checked = 0;
      try {
        for (const [x, y, z] of [[18, 30, 38], [-18, 30, 38], [18, 5, 38], [-18, 5, 38], [18, 5, -38], [-18, 5, -38]]) {
          camera.position.set(x, y, z);
          camera.lookAt(0, 18, 0);
          const rgba = await capture();
          for (let py = 8; py < canvas.height; py += 7) {
            for (let px = 8; px < canvas.width; px += 7) {
              const hit = nearest(px, py);
              if (!hit) continue;
              const expected = hit.channel;
              const offset = (py * canvas.width + px) * 4;
              const actual = rgba.slice(offset, offset + 3);
              checked++;
              if (rgba[offset + 3] !== 255 || actual[expected] < 100 || actual.some((value, channel) => channel !== expected && value > 5)) {
                if (mismatches.length < 8) mismatches.push(`${hit.key} from ${x},${y},${z}: ${Array.from(actual)}`);
              }
            }
          }
        }

        // Change the same sleeve pixel through transparent, almost clear, half, almost opaque and opaque.
        preview.view('front');
        const face = faceFor('leftArm', 'outer', 'front', model)!;
        const px = face.x + 1, py = face.y + 5;
        const width = model === 'slim' ? 3 : 4;
        const worldX = 4 + width / 2 + (1.5 / width - 0.5) * (width + 0.5);
        const worldY = 18 + (0.5 - 5.5 / 12) * 12.5;
        const scale = canvas.height / (2 * Math.tan(34 * Math.PI / 360) * (78 - 2.25));
        const sx = Math.floor(canvas.width / 2 + worldX * scale);
        const sy = Math.floor(canvas.height / 2 + (worldY - 16) * scale);
        const alphaSamples: number[][] = [];
        for (const alpha of [0, 1, 128, 254, 255]) {
          skin.paint({ face, x: px, y: py }, 'pencil', `#B40000${alpha.toString(16).padStart(2, '0')}`);
          skin.endStroke();
          const rgba = await capture();
          const offset = (sy * canvas.width + sx) * 4;
          alphaSamples.push(Array.from(rgba.slice(offset, offset + 4)));
        }
        settings.showLayers.base = false;
        skin.paint({ face, x: px, y: py }, 'eraser', '#000000');
        skin.endStroke();
        const clear = await capture();
        const holeAlpha = clear[(sy * canvas.width + sx) * 4 + 3];
        return { checked, mismatches, alphaSamples, holeAlpha };
      } finally {
        target.dispose();
        preview.dispose();
        host.remove();
      }
    }, model);
    expect(result.checked).toBeGreaterThan(500);
    expect(result.mismatches).toEqual([]);
    const [clear, faint, half, almostOpaque, opaque] = result.alphaSamples;
    expect(clear[0]).toBe(0);
    expect(clear[2]).toBeGreaterThan(100);
    expect(faint[0]).toBeGreaterThan(clear[0]);
    expect(half[0]).toBeGreaterThan(faint[0]);
    expect(half[2]).toBeGreaterThan(50);
    expect(almostOpaque[2]).toBeGreaterThan(opaque[2]);
    expect(opaque[0]).toBeGreaterThan(half[0]);
    expect(opaque[2]).toBe(0);
    expect(result.holeAlpha).toBe(0);
  });
}

for (const model of ['classic', 'slim'] as const) {
  test(`${model}: 3D hover texture matches committed tool results without changing skin pixels`, async ({ page }) => {
    await page.goto('/');
    const results = await page.evaluate(async model => {
      const scenePath = '/src/preview/scene.ts';
      const documentPath = '/src/editor/document.ts';
      const skinPath = '/src/editor/skin.ts';
      const threePath = '/node_modules/three/build/three.module.js';
      const { SkinScene } = await import(scenePath) as typeof import('../src/preview/scene');
      const { SkinDocument } = await import(documentPath) as typeof import('../src/editor/document');
      const { allFaces, faceFor } = await import(skinPath) as typeof import('../src/editor/skin');
      const { WebGLRenderTarget, SRGBColorSpace } = await import(threePath) as typeof import('three');
      const pixels = new Uint8ClampedArray(64 * 64 * 4);
      for (const face of allFaces(model).filter(face => face.layer === 'base')) {
        for (let y = face.y; y < face.y + face.height; y++) {
          for (let x = face.x; x < face.x + face.width; x++) pixels.set([80, 100, 120, 255], (y * 64 + x) * 4);
        }
      }
      pixels.set([120, 80, 40, 128], (11 * 64 + 43) * 4);
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;inset:0;width:480px;height:480px;z-index:9999';
      document.body.append(host);
      const skin = new SkinDocument(pixels);
      const settings: SceneSettings = {
        model, outerLayerMode: 'full', layer: 'base', showLayers: { base: true, outer: false },
        visibleParts: { head: true, body: false, rightArm: false, leftArm: false, rightLeg: false, leftLeg: false },
        tool: 'pencil', color: '#E0208080', shadingOpacity: 25, brushSize: 3, grid: false, interaction: 'draw', active: true,
      };
      const preview = new SkinScene(host, skin, settings, { onPick() {}, onHover() {}, onOrbit() {}, onError(message) { throw new Error(message); } });
      const { camera, renderer, scene } = preview as unknown as { camera: PerspectiveCamera; renderer: WebGLRenderer; scene: Scene };
      const canvas = host.querySelector('canvas')!;
      preview.view('front');
      const target = new WebGLRenderTarget(canvas.width, canvas.height);
      target.texture.colorSpace = SRGBColorSpace;
      const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      const capture = () => {
        const data = new Uint8Array(canvas.width * canvas.height * 4);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, canvas.width, canvas.height, data);
        renderer.setRenderTarget(null);
        return data;
      };
      const results: { layer: string; tool: string; preview: number[]; committed: number[]; rawUnchanged: boolean; exportUnchanged: boolean; restored: boolean; renderChanged: boolean; renderMatches: boolean; snapshotUnchanged: boolean; clearedWhenInactive: boolean }[] = [];
      try {
        for (const layer of ['base', 'outer'] as const) {
          const face = faceFor('head', layer, 'front', model)!;
          const hit = { face, x: face.x + 3, y: face.y + 3 };
          const offset = (hit.y * 64 + hit.x) * 4;
          const size = layer === 'outer' ? 9 : 8;
          const depth = layer === 'outer' ? 4.5 : 4;
          const scale = canvas.height / (2 * Math.tan(34 * Math.PI / 360) * (78 - depth));
          const x = canvas.width / 2 + ((3.5 / 8 - .5) * size) * scale;
          const y = canvas.height / 2 - (28 + (.5 - 3.5 / 8) * size - 16) * scale;
          const screen = (Math.floor(canvas.height - y) * canvas.width + Math.floor(x)) * 4;
          for (const tool of ['pencil', 'brush', 'eraser', 'shadow', 'highlight'] as const) {
            canvas.dispatchEvent(new PointerEvent('pointerleave'));
            skin.replaceInitial(pixels, 'Hover', model);
            preview.update({ ...settings, layer, tool, showLayers: { base: true, outer: layer === 'outer' } });
            await frame();
            const before = capture().slice(screen, screen + 4);
            const snapshot = skin.getSnapshot();
            canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse' }));
            await frame();
            const hovered = Array.from(skin.getDisplayPixels().slice(offset, offset + 4));
            const shown = capture().slice(screen, screen + 4);
            const rawUnchanged = skin.pixels.every((value, i) => value === pixels[i]);
            const exported = skin.getCanvas().getContext('2d')!.getImageData(hit.x, hit.y, 1, 1).data;
            const exportUnchanged = Array.from(exported).every((value, i) => Math.abs(value - pixels[offset + i]) <= 1);
            const snapshotUnchanged = skin.getSnapshot() === snapshot;
            canvas.dispatchEvent(new PointerEvent('pointerleave'));
            await frame();
            const restored = skin.getDisplayPixels().every((value, i) => value === pixels[i]) && capture().slice(screen, screen + 4).every((value, i) => value === before[i]);
            canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse' }));
            await frame();
            preview.update({ ...settings, layer, tool, active: false });
            const clearedWhenInactive = skin.getDisplayPixels().every((value, i) => value === pixels[i]);
            preview.update({ ...settings, layer, tool, showLayers: { base: true, outer: layer === 'outer' } });
            skin.paint(hit, tool, settings.color, settings.shadingOpacity, settings.brushSize);
            skin.endStroke();
            await frame();
            results.push({ layer, tool, preview: hovered, committed: Array.from(skin.pixels.slice(offset, offset + 4)), rawUnchanged, exportUnchanged, restored, renderChanged: shown.some((value, i) => value !== before[i]), renderMatches: capture().slice(screen, screen + 4).every((value, i) => value === shown[i]), snapshotUnchanged, clearedWhenInactive });
          }
        }
        return results;
      } finally { target.dispose(); preview.dispose(); host.remove(); }
    }, model);
    expect(results).toHaveLength(10);
    for (const result of results) {
      expect(result, `${result.layer}: ${result.tool}`).toMatchObject({ rawUnchanged: true, exportUnchanged: true, snapshotUnchanged: true, restored: true, renderChanged: true, renderMatches: true, clearedWhenInactive: true });
      expect(result.preview).toEqual(result.committed);
    }
  });
}
