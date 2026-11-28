// Sample one quadrant of a circle at cell centres and mirror its exposed edges.
type Point = readonly [number, number];

function rowInset(radius: number, row: number) {
  const dy = radius - row - 0.5;
  return Math.round(radius - Math.sqrt(radius * radius - dy * dy));
}

function corner(radius: number, unit: number): Point[] {
  const points: Point[] = [];
  let previous = -1;
  for (let row = 0; row < radius; row++) {
    const inset = rowInset(radius, row);
    if (inset === previous) continue;
    if (row) points.push([previous * unit, row * unit]);
    points.push([inset * unit, row * unit]);
    previous = inset;
    if (inset === 0) break;
  }
  return points;
}

function contour(radius: number, unit: number, offset: number) {
  const arc = corner(radius, unit);
  const reversed = [...arc].reverse();
  const near = (n: number) => `${offset + n}px`;
  const far = (n: number) => offset + n ? `calc(100% - ${offset + n}px)` : '100%';
  return [
    ...reversed.map(([x, y]) => `${near(x)} ${near(y)}`),
    ...arc.map(([x, y]) => `${far(x)} ${near(y)}`),
    ...reversed.map(([x, y]) => `${far(x)} ${far(y)}`),
    ...arc.map(([x, y]) => `${near(x)} ${far(y)}`),
  ];
}

// Nine-slice the three resizing workspace panels so their contents (including
// the WebGL canvas) can be composited independently of the pixel frame.
function panelImage(radius: number, unit: number, colors: CSSStyleDeclaration) {
  const size = 2 * radius + 1;
  const rows = (r: number, offset: number) => {
    const height = 2 * r + 1;
    return Array.from({ length: height }, (_, y) => {
      const row = Math.min(y, height - 1 - y);
      const inset = row === r ? 0 : rowInset(r, row);
      return `M${offset + inset} ${offset + y}h${height - 2 * inset}v1H${offset + inset}z`;
    }).join('');
  };
  const edge = colors.getPropertyValue('--edge').trim();
  const surface = colors.getPropertyValue('--surface').trim();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size * unit}" height="${size * unit}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="${edge}" d="${rows(radius, 0)}"/><path fill="${surface}" d="${rows(radius - 1, 1)}"/></svg>`;
  const slice = radius * unit;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${slice} fill / ${slice}px`;
}

export function installPixelFrames(root: HTMLElement) {
  for (const [name, radius, unit] of [
    ['panel', 5, 4], ['control', 4, 3], ['small', 2, 3],
  ] as const) {
    const outer = contour(radius, unit, 0);
    const inner = contour(radius - 1, unit, unit);
    root.style.setProperty(`--${name}-shape`, `polygon(${outer.join(', ')})`);
    const ring = [...outer, outer[0], ...inner, inner[0]];
    root.style.setProperty(`--${name}-rim`, `polygon(evenodd, ${ring.join(', ')})`);
    if (name === 'panel') {
      root.style.setProperty('--workspace-frame', panelImage(radius, unit, getComputedStyle(root)));
    }
  }
}
