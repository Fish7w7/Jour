export type Region = { x0: number; y0: number; x1: number; y1: number };
type Point = { x: number; y: number };
export type Quad = [Point, Point, Point, Point];
export type QuarterTurn = 0 | 90 | 180 | 270;

export function paddedRegion(box: Region, width: number, height: number, pad: number): Region {
  return {
    x0: Math.max(0, Math.floor(box.x0 - pad)), y0: Math.max(0, Math.floor(box.y0 - pad)),
    x1: Math.min(width, Math.ceil(box.x1 + pad)), y1: Math.min(height, Math.ceil(box.y1 + pad)),
  };
}

function area(box: Region) {
  return (box.x1 - box.x0) * (box.y1 - box.y0);
}

export function photoRegion(box: Region, width: number, height: number, rotation: QuarterTurn): Region {
  const { x0, x1, y0, y1 } = box;
  switch (rotation) {
    case 90: return { x0: y0, y0: height - x1, x1: y1, y1: height - x0 };
    case 180: return { x0: width - x1, y0: height - y1, x1: width - x0, y1: height - y0 };
    case 270: return { x0: width - y1, y0: x0, x1: width - y0, y1: x1 };
    default: return box;
  }
}

// Whether the printed lines run across the image or down it, so the likelier orientation is read first.
// Lines of print leave blank gaps between them: counting ink per row gives a jagged profile when they are
// horizontal, and per column when they are vertical. A wrong guess only costs an extra attempt.
export function textAxis(gray: Uint8Array, width: number, height: number): "horizontal" | "vertical" {
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  // The border usually holds background and the paper edge, which are not text.
  const left = Math.round(width * 0.12), right = width - left;
  const top = Math.round(height * 0.12), bottom = height - top;
  const rows = new Float64Array(Math.max(0, bottom - top)), columns = new Float64Array(Math.max(0, right - left));
  const radius = 6;
  for (let y = top; y < bottom; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(height, y + radius + 1);
    for (let x = left; x < right; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(width, x + radius + 1);
      const mean = (integral[y1 * stride + x1] - integral[y0 * stride + x1] - integral[y1 * stride + x0] +
        integral[y0 * stride + x0]) / ((y1 - y0) * (x1 - x0));
      // Ink is clearly darker than bright surroundings; textured dark backgrounds are ignored.
      if (mean > 90 && gray[y * width + x] < mean * 0.86) {
        rows[y - top]++;
        columns[x - left]++;
      }
    }
  }
  // Variation of the profile relative to its average, over a window wide enough to span a line of print.
  const jagged = (profile: Float64Array) => {
    const average = profile.reduce((sum, v) => sum + v, 0) / (profile.length || 1);
    if (!average) return 0;
    return profile.reduce((sum, v) => sum + (v - average) ** 2, 0) / profile.length / average ** 2;
  };
  return jagged(columns) > jagged(rows) * 1.25 ? "vertical" : "horizontal";
}

export function textRegion(lines: Region[], width: number, height: number) {
  if (lines.length < 3) return;
  const box = paddedRegion({
    x0: Math.min(...lines.map(line => line.x0)), y0: Math.min(...lines.map(line => line.y0)),
    x1: Math.max(...lines.map(line => line.x1)), y1: Math.max(...lines.map(line => line.y1)),
  }, width, height, Math.max(12, Math.min(width, height) * 0.07));
  const fraction = area(box) / (width * height);
  if (fraction >= 0.08 && fraction <= 0.85) return box;
}

// Where the print is, judged by the many short dark strokes of small text. Unlike the outline of the paper, it
// does not depend on how the light falls across the sheet. Returns a generous box, or nothing when the print is
// too little, fills the photo or is split between two comparable blocks.
export function printBlock(gray: Uint8Array, width: number, height: number): Region | undefined {
  return printArea(gray, width, height)?.around;
}

// `tight` encloses the print itself; `around` adds the margin of paper that surrounds it.
function printArea(gray: Uint8Array, width: number, height: number) {
  const stride = width + 1;
  const integral = new Uint32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const ink = new Uint8Array(width * height), radius = 6;
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius), y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(width, x + radius + 1);
      const mean = (integral[y1 * stride + x1] - integral[y0 * stride + x1] - integral[y1 * stride + x0] +
        integral[y0 * stride + x0]) / ((y1 - y0) * (x1 - x0));
      ink[y * width + x] = mean > 60 && gray[y * width + x] < mean * 0.75 ? 1 : 0;
    }
  }
  // A cell holds print when ink starts and stops several times across it, which a single line or edge does not.
  const size = 8, columns = Math.floor(width / size), rows = Math.floor(height / size);
  const printed = new Uint8Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let across = 0, down = 0, dark = 0;
      for (let y = row * size; y < (row + 1) * size; y++) {
        for (let x = column * size; x < (column + 1) * size; x++) {
          const i = y * width + x;
          dark += ink[i];
          if (x > column * size && ink[i] !== ink[i - 1]) across++;
          if (y > row * size && ink[i] !== ink[i - width]) down++;
        }
      }
      printed[row * columns + column] = Math.max(across, down) >= 12 && dark >= 8 && dark <= 44 ? 1 : 0;
    }
  }
  const seen = new Uint8Array(printed.length);
  const blocks: (Region & { cells: number })[] = [];
  for (let start = 0; start < printed.length; start++) {
    if (!printed[start] || seen[start]) continue;
    const block = { x0: columns, y0: rows, x1: 0, y1: 0, cells: 0 };
    const queue = [start];
    seen[start] = 1;
    while (queue.length) {
      const index = queue.pop()!, x = index % columns, y = (index - x) / columns;
      block.cells++;
      block.x0 = Math.min(block.x0, x); block.x1 = Math.max(block.x1, x + 1);
      block.y0 = Math.min(block.y0, y); block.y1 = Math.max(block.y1, y + 1);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy, next = ny * columns + nx;
          if (nx < 0 || ny < 0 || nx >= columns || ny >= rows || !printed[next] || seen[next]) continue;
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    blocks.push(block);
  }
  blocks.sort((a, b) => b.cells - a.cells);
  const [main, second] = blocks;
  if (!main || main.cells < 20 || second && second.cells > main.cells * 0.4) return;
  const box = { x0: main.x0 * size, y0: main.y0 * size, x1: main.x1 * size, y1: main.y1 * size };
  const padded = paddedRegion(box, width, height, Math.max(box.x1 - box.x0, box.y1 - box.y0) * 0.12);
  const fraction = area(padded) / (width * height);
  if (fraction >= 0.04 && fraction <= 0.7) return { tight: box, around: padded };
}

export type Paper = {
  // Crop to apply, with a safety margin around the sheet.
  box: Region;
  // Corners (with the same margin) when the sheet is tilted or in perspective and can be straightened.
  quad?: Quad;
  // False when the outline is only good enough to suggest in the manual adjustment.
  sure: boolean;
  // True when it took the second opinion to tell the sheet apart from a patterned background.
  patterned?: boolean;
};

type Sheet = {
  corners: Quad; bounds: Region; size: number; touching: number;
  edges: number; weakest: number; text: number; solid: number; fit: number; score: number;
};

function polygonArea(points: Point[]) {
  return Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.x * q.y - p.y * q.x;
  }, 0)) / 2;
}

function convexHull(points: Point[]) {
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: Point[]) => {
    const out: Point[] = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(points), ...half([...points].reverse())];
}

// The four hull points nearest to the corners of the smallest rectangle around the hull, clockwise from the top left.
function hullCorners(hull: Point[]) {
  let best: { area: number; corners: Point[] } | undefined;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    const cos = (b.x - a.x) / length, sin = (b.y - a.y) / length;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const p of hull) {
      const u = p.x * cos + p.y * sin, v = p.y * cos - p.x * sin;
      left = Math.min(left, u); right = Math.max(right, u);
      top = Math.min(top, v); bottom = Math.max(bottom, v);
    }
    const area = (right - left) * (bottom - top);
    if (best && area >= best.area) continue;
    best = { area, corners: [[left, top], [right, top], [right, bottom], [left, bottom]]
      .map(([u, v]) => ({ x: u * cos - v * sin, y: u * sin + v * cos })) };
  }
  if (!best) return;
  const picked = best.corners.map(corner => hull.reduce((near, p) =>
    Math.hypot(p.x - corner.x, p.y - corner.y) < Math.hypot(near.x - corner.x, near.y - corner.y) ? p : near));
  const cx = picked.reduce((sum, p) => sum + p.x, 0) / 4, cy = picked.reduce((sum, p) => sum + p.y, 0) / 4;
  picked.sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const first = picked.reduce((found, p, i) => p.x + p.y < picked[found].x + picked[found].y ? i : found, 0);
  return [0, 1, 2, 3].map(i => picked[(first + i) % 4]) as Quad;
}

// How much of each side shows paper just inside and something darker just outside.
function sideSupport(channel: Uint8Array, width: number, height: number, corners: Quad, step: number) {
  const sides: number[] = [];
  const at = (x: number, y: number) => channel[Math.round(y) * width + Math.round(x)];
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x <= width - 1 && y <= height - 1;
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Outward normal of a clockwise polygon in image coordinates.
    const nx = (b.y - a.y) / length, ny = -(b.x - a.x) / length;
    let checked = 0, found = 0;
    for (let k = 0; k < 24; k++) {
      const t = 0.08 + k * 0.84 / 23;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const outX = x + nx * 4, outY = y + ny * 4, inX = x - nx * 4, inY = y - ny * 4;
      if (!inside(outX, outY) || !inside(inX, inY)) continue;
      checked++;
      if (at(inX, inY) - at(outX, outY) >= step) found++;
    }
    if (checked >= 8) sides.push(found / checked);
  }
  return {
    edges: sides.length ? sides.reduce((sum, v) => sum + v, 0) / sides.length : 0,
    weakest: sides.length ? Math.min(...sides) : 0,
  };
}

// Share of sharp transitions away from the outline: printed paper has many, a glare or a blank object has few.
function printed(channel: Uint8Array, width: number, corners: Quad, bounds: Region) {
  const center = corners.reduce((p, q) => ({ x: p.x + q.x / 4, y: p.y + q.y / 4 }), { x: 0, y: 0 });
  const core = corners.map(p => ({ x: center.x + (p.x - center.x) * 0.84, y: center.y + (p.y - center.y) * 0.84 }));
  let total = 0, strokes = 0;
  for (let y = Math.max(2, bounds.y0); y < bounds.y1; y++) {
    for (let x = Math.max(2, bounds.x0); x < bounds.x1; x++) {
      if (!core.every((a, i) => {
        const b = core[(i + 1) % 4];
        return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
      })) continue;
      total++;
      const i = y * width + x;
      if (Math.abs(channel[i] - channel[i - 2]) > 24 || Math.abs(channel[i] - channel[i - 2 * width]) > 24) strokes++;
    }
  }
  return total ? Math.min(1, strokes / total / 0.07) : 0;
}

function thresholds(channel: Uint8Array, width: number, height: number) {
  const histogram = new Uint32Array(256), border: number[] = [];
  for (let i = 0; i < channel.length; i++) {
    histogram[channel[i]]++;
    const x = i % width, y = (i - x) / width;
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) border.push(channel[i]);
  }
  border.sort((a, b) => a - b);
  const background = border[Math.floor(border.length / 2)];
  // The brightest 0.8% stays meaningful even when the sheet is a small part of the photo.
  let peak = 255, seen = 0;
  for (; peak > 0; peak--) {
    seen += histogram[peak];
    if (seen >= channel.length * 0.008) break;
  }
  // Otsu's split of the whole photo.
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * histogram[v];
  let count = 0, partial = 0, split = 0, spread = 0;
  for (let v = 0; v < 256; v++) {
    count += histogram[v];
    partial += v * histogram[v];
    if (!count || count === channel.length) continue;
    const between = count * (channel.length - count) *
      (partial / count - (sum - partial) / (channel.length - count)) ** 2;
    if (between > spread) { spread = between; split = v; }
  }
  const range = peak - background;
  if (range < 28) return { range, levels: [] };
  const levels: number[] = [];
  for (const level of [split, ...[0.25, 0.42, 0.6, 0.76].map(k => background + range * k)]) {
    const value = Math.round(level);
    if (value > background + 12 && value < peak && !levels.some(other => Math.abs(other - value) < 7)) levels.push(value);
  }
  return { range, levels };
}

function sheetsAt(channel: Uint8Array, width: number, height: number, level: number, range: number) {
  const visited = new Uint8Array(channel.length);
  const queue = new Int32Array(channel.length);
  const first = new Int32Array(height), last = new Int32Array(height);
  const sheets: Sheet[] = [];
  const short = Math.min(width, height);
  for (let start = 0; start < channel.length; start++) {
    if (visited[start] || channel[start] < level) continue;
    let size = 0, tail = 1;
    queue[0] = start;
    visited[start] = 1;
    first.fill(width);
    last.fill(-1);
    const bounds = { x0: width, y0: height, x1: 0, y1: 0 };
    const enqueue = (index: number) => {
      if (visited[index] || channel[index] < level) return;
      visited[index] = 1;
      queue[tail++] = index;
    };
    for (; size < tail; size++) {
      const index = queue[size], x = index % width, y = (index - x) / width;
      first[y] = Math.min(first[y], x);
      last[y] = Math.max(last[y], x);
      bounds.x0 = Math.min(bounds.x0, x); bounds.x1 = Math.max(bounds.x1, x + 1);
      bounds.y0 = Math.min(bounds.y0, y); bounds.y1 = Math.max(bounds.y1, y + 1);
      if (x > 0) enqueue(index - 1);
      if (x < width - 1) enqueue(index + 1);
      if (y > 0) enqueue(index - width);
      if (y < height - 1) enqueue(index + width);
    }
    if (size < channel.length * 0.018) continue;
    const touching = +(bounds.x0 < 2) + +(bounds.y0 < 2) + +(bounds.x1 > width - 2) + +(bounds.y1 > height - 2);
    if (touching > 2) continue;
    const outline: Point[] = [];
    let spans = 0;
    for (let y = bounds.y0; y < bounds.y1; y++) {
      if (last[y] < 0) continue;
      spans += last[y] - first[y] + 1;
      outline.push({ x: first[y], y }, { x: first[y], y: y + 1 }, { x: last[y] + 1, y }, { x: last[y] + 1, y: y + 1 });
    }
    const hull = convexHull(outline);
    const hullArea = polygonArea(hull);
    const corners = hull.length >= 4 ? hullCorners(hull) : undefined;
    if (!corners || !hullArea) continue;
    const quadArea = polygonArea(corners);
    const fraction = quadArea / channel.length;
    const lengths = corners.map((p, i) => Math.hypot(p.x - corners[(i + 1) % 4].x, p.y - corners[(i + 1) % 4].y));
    const across = (lengths[0] + lengths[2]) / 2, down = (lengths[1] + lengths[3]) / 2;
    const narrow = Math.min(across, down);
    const solid = spans / hullArea, fit = quadArea / hullArea;
    if (fraction < 0.022 || fraction > 0.9 || narrow < Math.max(20, short * 0.09) || Math.max(across, down) > narrow * 7 ||
        Math.min(lengths[0], lengths[2]) < Math.max(lengths[0], lengths[2]) * 0.5 ||
        Math.min(lengths[1], lengths[3]) < Math.max(lengths[1], lengths[3]) * 0.5 ||
        solid < 0.84 || fit < 0.84 || fit > 1.12 || size < spans * 0.55) continue;
    const { edges, weakest } = sideSupport(channel, width, height, corners, Math.max(12, range * 0.14));
    if (edges < 0.55) continue;
    const text = printed(channel, width, corners, bounds);
    const score = edges * 0.4 + Math.max(0, 1 - Math.abs(1 - fit) * 4) * 0.2 + text * 0.28 + Math.min(1, fraction / 0.12) * 0.12;
    sheets.push({ corners, bounds, size: quadArea, touching, edges, weakest, text, solid, fit, score });
  }
  return sheets;
}

// Share of the smaller sheet's bounds that lies inside the other.
function overlap(a: Region, b: Region) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w <= 0 || h <= 0 ? 0 : w * h / Math.min(area(a), area(b));
}

function search(channel: Uint8Array, width: number, height: number) {
  const { range, levels } = thresholds(channel, width, height);
  return levels.flatMap(level => sheetsAt(channel, width, height, level, range));
}

// Largest angle, in degrees, between opposite sides.
function divergence([a, b, c, d]: Quad) {
  const between = (p: Point, q: Point, r: Point, t: Point) => {
    const angle = Math.abs(Math.atan2(q.y - p.y, q.x - p.x) - Math.atan2(t.y - r.y, t.x - r.x)) * 180 / Math.PI;
    return Math.min(angle, 360 - angle);
  };
  return Math.max(between(a, b, d, c), between(a, d, b, c));
}

// A sheet photographed with moderate perspective keeps opposite sides nearly parallel. A slanted side is
// usually a shadow or a fold cutting across the paper, so the outline is only suggested.
const reliable = (sheet: Sheet) => sheet.edges >= 0.74 && sheet.weakest >= 0.4 && sheet.text >= 0.3 &&
  sheet.solid >= 0.88 && sheet.fit >= 0.9 && sheet.fit <= 1.09 && divergence(sheet.corners) <= 16;

// `channels` are greyscale views of the same photo. The first is luminance; others help with coloured backgrounds.
// `neutral` is a second opinion, asked for only when those find no reliable sheet: on patterned fabric, light
// squares merge with the paper in brightness, but not in a view where anything coloured turns dark. It is judged
// on its own and by the same criteria, and replaces the first answer only when it is sure.
export function paperRegion(
  channels: Uint8Array | Uint8Array[], width: number, height: number, neutral?: () => Uint8Array,
): Paper | undefined {
  const first = outlined(Array.isArray(channels) ? channels : [channels], width, height);
  if (first?.sure || !neutral) return first;
  // The pattern left around a sheet disturbs the reading, so here it is straightened even when a corner reaches
  // the edge of the photo.
  const second = outlined([neutral()], width, height, 1);
  return second?.sure ? { ...second, patterned: true } : first;
}

function outlined(list: Uint8Array[], width: number, height: number, touchable = 0): Paper | undefined {
  let found: Sheet[] = [];
  for (const channel of list) {
    found = found.concat(search(channel, width, height));
    if (found.some(reliable)) break;
  }
  found.sort((a, b) => b.score - a.score);
  // The same sheet shows up at several thresholds. Group those and keep the most complete good outline,
  // so a shadow or fold never trims part of the paper.
  const groups: Sheet[][] = [];
  for (const sheet of found) {
    const group = groups.find(items => overlap(items[0].bounds, sheet.bounds) > 0.7);
    if (group) group.push(sheet);
    else groups.push([sheet]);
  }
  const outlines = groups.map(items => ({
    sheet: items.filter(item => item.score >= items[0].score - 0.1 && reliable(item) === reliable(items[0]))
      .reduce((largest, item) => item.size > largest.size ? item : largest),
    widest: items.reduce((largest, item) => item.size > largest.size ? item : largest),
  }));
  outlines.sort((a, b) => b.sheet.score - a.sheet.score);
  if (!outlines[0]) return;
  const { sheet: chosen, widest } = outlines[0];
  // Two comparable sheets: choosing one could discard the right receipt.
  if (outlines.slice(1).some(({ sheet: other }) => other.size >= chosen.size * 0.4 && overlap(other.bounds, chosen.bounds) < 0.3 &&
      (other.text >= 0.3 || other.text >= chosen.text - 0.2))) return;
  // A real paper edge stays put between thresholds; an edge that moves is a shadow crossing the sheet.
  // Then only the widest outline is suggested, so nothing is cut off.
  const stable = widest.size <= chosen.size * 1.18;
  const sheet = stable ? chosen : widest;
  return framed(sheet, width, height, stable && reliable(sheet), touchable);
}

// The corners pushed outwards, so the crop keeps a safety margin around the sheet.
function grown(corners: Quad, width: number, height: number) {
  const narrow = Math.min(
    Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y),
    Math.hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y));
  const pad = Math.max(4, narrow * 0.05);
  const center = corners.reduce((p, q) => ({ x: p.x + q.x / 4, y: p.y + q.y / 4 }), { x: 0, y: 0 });
  return corners.map(p => {
    const dx = p.x - center.x, dy = p.y - center.y, distance = Math.hypot(dx, dy) || 1;
    const grow = (distance + pad * Math.SQRT2) / distance;
    return {
      x: Math.max(0, Math.min(width - 1, center.x + dx * grow)),
      y: Math.max(0, Math.min(height - 1, center.y + dy * grow)),
    };
  }) as Quad;
}

// The crop for one outline.
function framed(sheet: Sheet, width: number, height: number, sure: boolean, touchable: number): Paper {
  const { corners } = sheet;
  const expanded = grown(corners, width, height);
  const box = paddedRegion({
    x0: Math.min(...expanded.map(p => p.x)), y0: Math.min(...expanded.map(p => p.y)),
    x1: Math.max(...expanded.map(p => p.x)), y1: Math.max(...expanded.map(p => p.y)),
  }, width, height, 1);
  const skew = Math.max(Math.abs(corners[0].y - corners[1].y), Math.abs(corners[3].y - corners[2].y),
    Math.abs(corners[0].x - corners[3].x), Math.abs(corners[1].x - corners[2].x));
  return { box, quad: sure && sheet.touching <= touchable && skew >= 4 ? expanded : undefined, sure };
}

// Red and green as shares of the total: this stays the same when only the amount of light changes.
function tint(pixels: ArrayLike<number>, index: number) {
  const r = pixels[index * 4], g = pixels[index * 4 + 1], sum = r + g + pixels[index * 4 + 2] || 1;
  return [r / sum, g / sum];
}

// How much each pixel looks like the paper that surrounds the print. The paper is sampled in a grid across
// the print, because light from one side gives the two ends of a sheet different colours.
function paperLikeness(pixels: ArrayLike<number>, gray: Uint8Array, width: number, height: number, around: Region) {
  const columns = 4, rows = 3;
  const insetX = (around.x1 - around.x0) * 0.18, insetY = (around.y1 - around.y0) * 0.18;
  const left = around.x0 + insetX, top = around.y0 + insetY;
  const wide = around.x1 - insetX - left, tall = around.y1 - insetY - top;
  const samples: number[][] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const cell: number[] = [];
      for (let y = Math.round(top + tall * row / rows); y < top + tall * (row + 1) / rows; y++)
        for (let x = Math.round(left + wide * column / columns); x < left + wide * (column + 1) / columns; x++)
          cell.push(y * width + x);
      if (!cell.length) return;
      cell.sort((a, b) => gray[a] - gray[b]);
      // The darker part of a cell is the ink.
      const paper = cell.slice(Math.floor(cell.length * 0.6));
      const median = (value: (index: number) => number) => paper.map(value).sort((a, b) => a - b)[paper.length >> 1];
      samples.push([median(i => tint(pixels, i)[0]), median(i => tint(pixels, i)[1]), median(i => gray[i])]);
    }
  }
  const likeness = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const v = Math.max(0, Math.min(rows - 1, (y - top) / tall * rows - 0.5));
    const row = Math.min(rows - 2, Math.floor(v)), fy = v - row;
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, Math.min(columns - 1, (x - left) / wide * columns - 0.5));
      const column = Math.min(columns - 2, Math.floor(u)), fx = u - column;
      const a = samples[row * columns + column], b = samples[row * columns + column + 1];
      const c = samples[(row + 1) * columns + column], d = samples[(row + 1) * columns + column + 1];
      const local = (k: number) => (a[k] * (1 - fx) + b[k] * fx) * (1 - fy) + (c[k] * (1 - fx) + d[k] * fx) * fy;
      const i = y * width + x, [red, green] = tint(pixels, i);
      const colour = 1 - Math.hypot(red - local(0), green - local(1)) / 0.045;
      // Much darker or much lighter than the paper nearby is something else, whatever its colour.
      const ratio = gray[i] / (local(2) || 1);
      const light = Math.max(0, Math.min(1, (ratio - 0.75) / 0.15, (1.3 - ratio) / 0.15));
      likeness[i] = Math.max(0, colour) * light * 255;
    }
  }
  // Averaging each pixel with its neighbours removes the grain that would otherwise break up the outline,
  // and that differs from one browser to another when it shrinks the photo.
  const smooth = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0, count = 0;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          sum += likeness[ny * width + nx];
          count++;
        }
      }
      smooth[y * width + x] = sum / count;
    }
  }
  return smooth;
}

function contains(corners: Quad, x: number, y: number) {
  return corners.every((a, i) => {
    const b = corners[(i + 1) % 4];
    return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0;
  });
}

// Finds the sheet starting from its print: the paper is whatever has the colour found around the letters.
// This does not assume the sheet is the lightest thing in the photo; under a warm lamp a patterned cloth is
// often lighter. `pixels` are RGBA. The outline is judged by the same criteria as any other, and must also
// hold the whole block of print, so that a part of the sheet is never taken for all of it.
export function sheetAroundPrint(pixels: ArrayLike<number>, width: number, height: number): Paper | undefined {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++)
    gray[i] = Math.round(0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]);
  const print = printArea(gray, width, height);
  if (!print) return;
  const likeness = paperLikeness(pixels, gray, width, height, print.around);
  if (!likeness) return;
  const { x0, y0, x1, y1 } = print.tight;
  const dx = (x1 - x0) * 0.05, dy = (y1 - y0) * 0.05;
  const sheets = [90, 120, 150, 175].flatMap(level => sheetsAt(likeness, width, height, level, 200)).filter(reliable);
  const whole = sheets.filter(sheet => {
    const outline = grown(sheet.corners, width, height);
    return [[x0 + dx, y0 + dy], [x1 - dx, y0 + dy], [x1 - dx, y1 - dy], [x0 + dx, y1 - dy]]
      .every(([x, y]) => contains(outline, x, y));
  });
  if (!whole.length) return;
  const top = Math.max(...whole.map(sheet => sheet.score));
  // Among equally good outlines the largest one is the least likely to trim the paper.
  const best = whole.filter(sheet => sheet.score >= top - 0.1).reduce((a, b) => b.size > a.size ? b : a);
  // Always straightened: the reading then gets the sheet alone, at a size of its own.
  return { ...framed(best, width, height, true, 1), quad: grown(best.corners, width, height) };
}
