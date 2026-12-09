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

export function textRegion(lines: Region[], width: number, height: number) {
  if (lines.length < 3) return;
  const box = paddedRegion({
    x0: Math.min(...lines.map(line => line.x0)), y0: Math.min(...lines.map(line => line.y0)),
    x1: Math.max(...lines.map(line => line.x1)), y1: Math.max(...lines.map(line => line.y1)),
  }, width, height, Math.max(12, Math.min(width, height) * 0.07));
  const fraction = area(box) / (width * height);
  if (fraction >= 0.08 && fraction <= 0.85) return box;
}

export function paperRegion(gray: Uint8Array, width: number, height: number): { box: Region; quad?: Quad } | undefined {
  const border: number[] = [];
  const histogram = new Uint32Array(256);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = gray[y * width + x];
      histogram[value]++;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) border.push(value);
    }
  }
  border.sort((a, b) => a - b);
  const background = border[Math.floor(border.length * 0.65)];
  let bright = 255, total = 0;
  for (; bright > 0; bright--) {
    total += histogram[bright];
    if (total >= gray.length * 0.12) break;
  }
  if (bright - background < 30) return;
  const threshold = background + Math.max(17, (bright - background) * 0.36);

  const visited = new Uint8Array(gray.length);
  const queue = new Int32Array(gray.length);
  const components: { size: number; box: Region; corners: Quad }[] = [];
  for (let start = 0; start < gray.length; start++) {
    if (visited[start] || gray[start] < threshold) continue;
    let size = 0, tail = 1;
    queue[0] = start;
    visited[start] = 1;
    const box = { x0: width, y0: height, x1: 0, y1: 0 };
    const corners: Quad = [{ x: width, y: height }, { x: 0, y: height }, { x: 0, y: 0 }, { x: width, y: 0 }];
    function enqueue(index: number) {
      if (visited[index] || gray[index] < threshold) return;
      visited[index] = 1;
      queue[tail++] = index;
    }
    for (; size < tail; size++) {
      const index = queue[size], x = index % width, y = Math.floor(index / width);
      box.x0 = Math.min(box.x0, x);
      box.y0 = Math.min(box.y0, y);
      box.x1 = Math.max(box.x1, x + 1);
      box.y1 = Math.max(box.y1, y + 1);
      if (x + y < corners[0].x + corners[0].y) corners[0] = { x, y };
      if (x - y > corners[1].x - corners[1].y) corners[1] = { x, y };
      if (x + y > corners[2].x + corners[2].y) corners[2] = { x, y };
      if (y - x > corners[3].y - corners[3].x) corners[3] = { x, y };
      if (x > 0) enqueue(index - 1);
      if (x < width - 1) enqueue(index + 1);
      if (y > 0) enqueue(index - width);
      if (y < height - 1) enqueue(index + width);
    }
    if (size >= gray.length * 0.025) components.push({ size, box, corners });
  }
  components.sort((a, b) => b.size - a.size);
  const paper = components[0];
  if (!paper || components[1]?.size >= paper.size * 0.18) return;
  const { size, box, corners } = paper;
  if (size < gray.length * 0.09 || area(box) > gray.length * 0.90 || size < area(box) * 0.72 ||
      box.x1 - box.x0 < width * 0.16 || box.y1 - box.y0 < height * 0.16 ||
      box.x0 < 2 || box.y0 < 2 || box.x1 > width - 2 || box.y1 > height - 2) return;

  const pad = Math.max(3, Math.min(box.x1 - box.x0, box.y1 - box.y0) * 0.04);
  const result: { box: Region; quad?: Quad } = { box: paddedRegion(box, width, height, pad) };
  const lengths = corners.map((point, i) => Math.hypot(point.x - corners[(i + 1) % 4].x, point.y - corners[(i + 1) % 4].y));
  const quadArea = corners.reduce((sum, p, i) => {
    const q = corners[(i + 1) % 4];
    return sum + p.x * q.y - p.y * q.x;
  }, 0) / 2;
  const skew = Math.max(Math.abs(corners[0].y - corners[1].y), Math.abs(corners[3].y - corners[2].y),
    Math.abs(corners[0].x - corners[3].x), Math.abs(corners[1].x - corners[2].x));
  if (skew >= 3 && quadArea >= size * 0.92 && quadArea <= size * 1.18 &&
      Math.min(lengths[0], lengths[2]) >= Math.max(lengths[0], lengths[2]) * 0.6 &&
      Math.min(lengths[1], lengths[3]) >= Math.max(lengths[1], lengths[3]) * 0.6) {
    const center = corners.reduce((p, q) => ({ x: p.x + q.x / 4, y: p.y + q.y / 4 }), { x: 0, y: 0 });
    const expanded = corners.map(p => ({ x: p.x + (p.x - center.x) * 0.06, y: p.y + (p.y - center.y) * 0.06 })) as Quad;
    if (expanded.every(p => p.x >= 0 && p.x <= width - 1 && p.y >= 0 && p.y <= height - 1)) {
      result.quad = expanded;
      result.box = paddedRegion({
        x0: Math.min(...expanded.map(p => p.x)), y0: Math.min(...expanded.map(p => p.y)),
        x1: Math.max(...expanded.map(p => p.x)), y1: Math.max(...expanded.map(p => p.y)),
      }, width, height, 1);
    }
  }
  return result;
}
