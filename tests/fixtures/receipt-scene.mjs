// Synthetic photographs of thermal receipts: a background, one or more tilted sheets and optional shadows.
// Nothing here comes from a real photo.

function noise(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

// Corners in order: top-left, top-right, bottom-right, bottom-left. `taper` narrows the top edge.
export function sheet({ x, y, w, h, angle = 0, taper = 0, color = [236, 235, 230], text = true }) {
  const turn = angle * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const corners = [
    [-w / 2 + w * taper / 2, -h / 2], [w / 2 - w * taper / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2],
  ].map(([px, py]) => ({ x: x + px * cos - py * sin, y: y + px * sin + py * cos }));
  return { corners, color, text };
}

function edge(a, b, x, y) {
  return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x);
}

export function scene({ width = 315, height = 420, background = [38, 36, 34], grain = 7, sheets = [], shadow, blur = 0, seed = 7 }) {
  const random = noise(seed);
  const rgb = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let color = typeof background === "function" ? background(x, y) : background;
      for (const paper of sheets) {
        const [a, b, c, d] = paper.corners;
        if (edge(a, b, x, y) < 0 || edge(b, c, x, y) < 0 || edge(c, d, x, y) < 0 || edge(d, a, x, y) < 0) continue;
        color = paper.color;
        if (!paper.text) continue;
        // Position across (u) and down (v) the sheet, from its distances to the side edges.
        const left = edge(d, a, x, y) / Math.hypot(a.x - d.x, a.y - d.y);
        const right = edge(b, c, x, y) / Math.hypot(c.x - b.x, c.y - b.y);
        const top = edge(a, b, x, y) / Math.hypot(b.x - a.x, b.y - a.y);
        const bottom = edge(c, d, x, y) / Math.hypot(d.x - c.x, d.y - c.y);
        const u = left / (left + right), v = top / (top + bottom);
        const row = v * 22;
        const line = Math.floor(row);
        if (line >= 2 && line <= 19 && row - line < 0.42 && u > 0.09 && u < 0.62 + ((line * 7) % 5) * 0.06 &&
            Math.floor(u * 34 + line) % 5 !== 0) color = [62, 62, 60];
      }
      let light = 1;
      if (shadow) {
        const along = ((x / width) * shadow.dx + (y / height) * shadow.dy);
        light = along < shadow.at ? 1 : Math.max(shadow.depth, 1 - (along - shadow.at) * shadow.slope);
      }
      const jitter = (random() - 0.5) * grain * 2;
      for (let k = 0; k < 3; k++) rgb[(y * width + x) * 3 + k] = Math.max(0, Math.min(255, color[k] * light + jitter));
    }
  }
  let pixels = rgb;
  for (let pass = 0; pass < blur; pass++) {
    const soft = new Float32Array(pixels.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        for (let k = 0; k < 3; k++) {
          let sum = 0, count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const px = x + dx, py = y + dy;
              if (px < 0 || py < 0 || px >= width || py >= height) continue;
              sum += pixels[(py * width + px) * 3 + k];
              count++;
            }
          }
          soft[(y * width + x) * 3 + k] = sum / count;
        }
      }
    }
    pixels = soft;
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = pixels[i * 3 + k];
    rgba[i * 4 + 3] = 255;
  }
  return { width, height, rgba, sheets };
}

// A tablecloth of pale squares with strong red lines: in brightness the squares merge with the paper.
export function tablecloth(angle = 3) {
  const tints = [[250, 244, 192], [196, 230, 250], [250, 212, 200]], order = [0, 1, 2, 0];
  const background = (x, y) => x % 90 < 4 || y % 90 < 4 ? [168, 60, 56]
    : tints[order[(Math.floor(x / 90) + 2 * Math.floor(y / 90)) % 4]];
  return scene({ background, sheets: [sheet({ x: 105, y: 215, w: 175, h: 180, angle })] });
}

// A receipt on a checked cloth under a warm lamp: parts of the cloth are lighter than the paper, which is
// itself yellowish, so brightness cannot tell them apart. With `sideLight`, one side of the paper is lit by
// a whiter light than the other. The print is narrow strokes, like a point-clock receipt.
export function lamplit({ angle = 2, sideLight = false } = {}) {
  const width = 360, height = 480;
  const paper = sheet({ x: 185, y: 305, w: 210, h: 200, angle });
  const [a, b, c, d] = paper.corners;
  const turn = angle * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const squares = [[222, 190, 124], [150, 128, 86], [232, 208, 152], [128, 104, 54]];
  const background = (x, y) => {
    if ([[a, b], [b, c], [c, d], [d, a]].every(([p, q]) => edge(p, q, x, y) >= 0)) {
      const u = (x - a.x) * cos + (y - a.y) * sin, v = (y - a.y) * cos - (x - a.x) * sin;
      if (u > 14 && u < 196 && v > 14 && v < 186 && v % 12 < 8 && u % 5 < 2) return [44, 42, 32];
      if (!sideLight) return [150, 148, 108];
      const white = Math.max(0, Math.min(1, 1.5 - u / 80));
      return [150 + 60 * white, 148 + 58 * white, 108 + 92 * white];
    }
    const across = x + y * 0.2, down = y - x * 0.2 + 110;
    return across % 110 < 5 || down % 110 < 5 ? [160, 70, 50]
      : squares[(Math.floor(across / 110) + 2 * Math.floor(down / 110)) % 4];
  };
  return { ...scene({ width, height, background, grain: 4 }), sheets: [paper] };
}

export const scenes = {
  "pequeno-fundo-escuro": () => scene({ sheets: [sheet({ x: 158, y: 215, w: 66, h: 150 })] }),
  centralizado: () => scene({ sheets: [sheet({ x: 157, y: 210, w: 150, h: 300 })] }),
  deslocado: () => scene({ sheets: [sheet({ x: 78, y: 130, w: 92, h: 200 })] }),
  "girado-14": () => scene({ sheets: [sheet({ x: 160, y: 210, w: 96, h: 250, angle: 14 })] }),
  "girado-35": () => scene({ sheets: [sheet({ x: 155, y: 210, w: 90, h: 230, angle: -35 })] }),
  deitado: () => scene({ sheets: [sheet({ x: 157, y: 205, w: 96, h: 250, angle: 90 })] }),
  perspectiva: () => scene({ sheets: [sheet({ x: 160, y: 212, w: 160, h: 270, taper: 0.3, angle: 4 })] }),
  sombra: () => scene({
    sheets: [sheet({ x: 158, y: 210, w: 120, h: 270, angle: 3 })], shadow: { dx: 0.2, dy: 1, at: 0.48, slope: 1.3, depth: 0.55 },
  }),
  "fundo-colorido": () => scene({ background: [74, 118, 176], sheets: [sheet({ x: 160, y: 210, w: 100, h: 230, angle: -7 })] }),
  "papel-amarelado": () => scene({ background: [58, 44, 36], sheets: [sheet({ x: 155, y: 215, w: 100, h: 230, angle: 6, color: [228, 214, 164] })] }),
  "bordas-suaves": () => scene({ background: [96, 94, 92], blur: 3, sheets: [sheet({ x: 158, y: 210, w: 105, h: 240, angle: 5, color: [206, 205, 200] })] }),
  "reflexo-ao-lado": () => scene({ sheets: [
    sheet({ x: 120, y: 215, w: 96, h: 230, angle: -4 }), sheet({ x: 268, y: 70, w: 52, h: 60, color: [244, 244, 244], text: false }),
  ] }),
  "fundo-parecido": () => scene({ background: [222, 221, 217], grain: 5, sheets: [sheet({ x: 158, y: 210, w: 110, h: 240, color: [234, 233, 229] })] }),
  "duas-folhas": () => scene({ sheets: [
    sheet({ x: 84, y: 210, w: 90, h: 230, angle: -3 }), sheet({ x: 227, y: 214, w: 88, h: 220, angle: 4 }),
  ] }),
  "sem-comprovante": () => scene({ background: [70, 66, 60], grain: 24 }),
};

// Expected behaviour: true = the sheet must be framed; false = the photo must be left whole.
export const frameable = {
  "pequeno-fundo-escuro": true, centralizado: true, deslocado: true, "girado-14": true, "girado-35": true, deitado: true,
  perspectiva: true, sombra: true, "fundo-colorido": true, "papel-amarelado": true, "bordas-suaves": true,
  "reflexo-ao-lado": true, "fundo-parecido": false, "duas-folhas": false, "sem-comprovante": false,
};
