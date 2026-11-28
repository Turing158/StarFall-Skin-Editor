import { BoxGeometry, DataTexture, Mesh, MeshLambertMaterial, NearestFilter, SRGBColorSpace } from 'three';

// A separate preview prop with a tiny grass/soil atlas. Skin pixels never enter this texture.
export function createDisplayBlock() {
  const width = 24;
  const sideRows = 5;
  const height = width + sideRows;
  const pixels = new Uint8Array(width * height * 4);
  const grass = [0x839852, 0x8b9f59, 0x91a660, 0x7e954f, 0x9bad65];
  const earth = [0x806447, 0x72593f, 0x8d7050, 0x785c40, 0x937858];
  let seed = 762;
  const sample = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let x = 0; x < width; x++) {
    const turfDepth = 1 + Math.floor(sample() * 2);
    for (let y = 0; y < height; y++) {
      const palette = y >= sideRows - turfDepth ? grass : earth;
      const color = palette[Math.floor(sample() * palette.length)];
      pixels.set([color >> 16, (color >> 8) & 255, color & 255, 255], (y * width + x) * 4);
    }
  }
  const texture = new DataTexture(pixels, width, height);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  const geometry = new BoxGeometry(20, 3, 16);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    const v = uv.getY(i);
    uv.setY(i, (face === 2 ? sideRows + v * width : v * sideRows) / height);
  }
  const mesh = new Mesh(geometry, new MeshLambertMaterial({ map: texture }));
  mesh.position.y = -1.8;
  return mesh;
}
