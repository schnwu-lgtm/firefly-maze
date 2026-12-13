// High-DPI Canvas 2D procedural renderer for Maze, Firefly, Shades, Items, and Night Mode
import * as C from "./config.js";
import { parseTileKey } from "./maze.js";

const T = C.TILE;

// Deterministic PRNG (Mulberry32) so wall decorations stay consistent per level
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mix(c1, c2, k) {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
  ];
}

export function rgb(c, a = 1) {
  return a === 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

export function drawGlow(ctx, x, y, radius, color, strength = 1.0) {
  if (radius <= 1 || strength <= 0.01) return;
  const [r, g, b] = color;
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, `rgba(${r},${g},${b},${Math.min(1, strength).toFixed(3)})`);
  grad.addColorStop(0.42, `rgba(${r},${g},${b},${(strength * 0.34).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function bezier(p0, p1, p2, s) {
  const a = (1 - s) * (1 - s);
  const b = 2 * (1 - s) * s;
  const c = s * s;
  return [a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]];
}

// =====================================================================
// Maze Renderer (Pre-rendered high-DPI wall & dew layers)
// =====================================================================
export class MazeRenderer {
  constructor(maze, dpr = 2) {
    this.maze = maze;
    this.theme = C.THEMES[maze.theme] || C.THEMES.forest;
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.base = this._renderWalls(false);
    this.flash = this._renderWalls(true);
    this.dots = this._createOffscreen();
    this.dotsCtx = this.dots.getContext("2d");
    this.dotsCtx.scale(this.dpr, this.dpr);
    for (const key of maze.dews) {
      const [c, r] = parseTileKey(key);
      this._drawDew(c, r);
    }
  }

  _createOffscreen() {
    const c = document.createElement("canvas");
    c.width = C.MAZE_W * this.dpr;
    c.height = C.MAZE_H * this.dpr;
    return c;
  }

  _renderWalls(flash) {
    const canvas = this._createOffscreen();
    const ctx = canvas.getContext("2d");
    ctx.scale(this.dpr, this.dpr);
    const { maze, theme: th } = this;

    // Rich subtle radial floor ambiance
    const floorGrad = ctx.createRadialGradient(
      C.MAZE_W / 2,
      C.MAZE_H * 0.46,
      40,
      C.MAZE_W / 2,
      C.MAZE_H * 0.5,
      C.MAZE_H * 0.72
    );
    floorGrad.addColorStop(0, rgb(mix(th.bg, th.edge, 0.08)));
    floorGrad.addColorStop(1, rgb(th.bg));
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 0, C.MAZE_W, C.MAZE_H);

    // Subtle ambient firefly dust speckles on forest floor
    const rng = mulberry32(7);
    for (let i = 0; i < 240; i++) {
      const x = Math.floor(rng() * C.MAZE_W);
      const y = Math.floor(rng() * C.MAZE_H);
      const c = mix(th.bg, th.edge, 0.08 + rng() * 0.22);
      ctx.fillStyle = rgb(c, 0.7);
      ctx.fillRect(x, y, 1.5, 1.5);
    }

    // Shade house floor
    ctx.fillStyle = rgb(th.house);
    for (let r = 0; r < maze.rows; r++) {
      for (let c = 0; c < maze.cols; c++) {
        if (maze.grid[r][c] === "H") {
          ctx.fillRect(c * T, r * T, T, T);
        }
      }
    }

    // Collect wall cells
    const wallSet = new Set();
    const wallList = [];
    for (let r = 0; r < maze.rows; r++) {
      for (let c = 0; c < maze.cols; c++) {
        if (maze.grid[r][c] === "#") {
          wallSet.add(`${c},${r}`);
          wallList.push([c, r]);
        }
      }
    }

    const edgeCol = flash ? [255, 255, 255] : th.edge;
    const fillCol = flash ? mix(th.wall, [255, 255, 255], 0.35) : th.wall;

    // Pass 0: Soft outer neon bloom around walls
    if (!flash) {
      ctx.save();
      ctx.fillStyle = rgb(edgeCol, 0.14);
      const bloomRad = T / 2 - 1.5;
      for (const [c, r] of wallList) {
        const cx = c * T + T / 2;
        const cy = r * T + T / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, bloomRad, 0, Math.PI * 2);
        ctx.fill();
        if (wallSet.has(`${c + 1},${r}`)) ctx.fillRect(cx, cy - bloomRad, T, bloomRad * 2);
        if (wallSet.has(`${c},${r + 1}`)) ctx.fillRect(cx - bloomRad, cy, bloomRad * 2, T);
      }
      ctx.restore();
    }

    // Pass 1 & 2: Connected organic rounded wall silhouette (outer glowing edge, inner fill)
    for (const [col, inset] of [
      [edgeCol, 3],
      [fillCol, 5.6],
    ]) {
      const rad = T / 2 - inset;
      ctx.fillStyle = rgb(col);
      for (const [c, r] of wallList) {
        const cx = c * T + T / 2;
        const cy = r * T + T / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.fill();
        const right = wallSet.has(`${c + 1},${r}`);
        const down = wallSet.has(`${c},${r + 1}`);
        if (right) ctx.fillRect(cx, cy - rad, T, rad * 2);
        if (down) ctx.fillRect(cx - rad, cy, rad * 2, T);
        if (right && down && wallSet.has(`${c + 1},${r + 1}`)) {
          ctx.fillRect(cx, cy, T, T);
        }
      }
    }

    // Theme interior wall decorations
    if (!flash) {
      this._decorate(ctx, wallSet, wallList, rng);
    }

    // Tunnel side markers (subtle glowing directional chevrons at tunnel mouths)
    if (!flash) {
      ctx.save();
      ctx.strokeStyle = rgb(th.edge, 0.35);
      ctx.lineWidth = 1.4;
      for (let r = 0; r < maze.rows; r++) {
        if (maze.grid[r][0] === "=") {
          const y = r * T + T / 2;
          ctx.beginPath();
          ctx.moveTo(8, y - 4);
          ctx.lineTo(3, y);
          ctx.lineTo(8, y + 4);
          ctx.moveTo(C.MAZE_W - 8, y - 4);
          ctx.lineTo(C.MAZE_W - 3, y);
          ctx.lineTo(C.MAZE_W - 8, y + 4);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Shade house glowing vine/crystal door
    ctx.save();
    ctx.shadowColor = rgb(th.door, 0.85);
    ctx.shadowBlur = 8;
    ctx.fillStyle = rgb(th.door);
    for (const [c, r] of maze.doorTiles) {
      ctx.fillRect(c * T, r * T + T / 2 - 2, T, 4);
    }
    ctx.restore();

    return canvas;
  }

  _decorate(ctx, wallSet, wallList, rng) {
    const th = this.theme;
    const theme = this.maze.theme;
    ctx.fillStyle = rgb(th.deco, 0.85);
    ctx.strokeStyle = rgb(th.deco, 0.9);
    ctx.lineWidth = 1.8;

    for (const [c, r] of wallList) {
      let inner = true;
      for (let dc = -1; dc <= 1 && inner; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (!wallSet.has(`${c + dc},${r + dr}`)) {
            inner = false;
            break;
          }
        }
      }
      if (!inner || rng() > 0.45) continue;

      const cx = c * T + T / 2 + (rng() - 0.5) * 8;
      const cy = r * T + T / 2 + (rng() - 0.5) * 8;
      if (theme === "forest") {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(cx + (rng() - 0.5) * 10, cy + (rng() - 0.5) * 10, 2 + rng() * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (theme === "lake") {
        ctx.beginPath();
        ctx.arc(cx - 3, cy, 4, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx + 5, cy, 4, 0, Math.PI);
        ctx.stroke();
      } else {
        const h = 4 + rng() * 3.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy - h);
        ctx.lineTo(cx + 3.2, cy);
        ctx.lineTo(cx, cy + h);
        ctx.lineTo(cx - 3.2, cy);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  _drawDew(c, r) {
    const ctx = this.dotsCtx;
    const cx = c * T + T / 2;
    const cy = r * T + T / 2;
    const col = this.theme.dew;

    ctx.fillStyle = rgb(col, 0.16);
    ctx.beginPath();
    ctx.arc(cx, cy, 6.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgb(col, 0.42);
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgb(mix(col, [255, 255, 255], 0.45));
    ctx.beginPath();
    ctx.arc(cx, cy, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  removeDot(c, r) {
    this.dotsCtx.clearRect(c * T, r * T, T, T);
  }

  draw(ctx, t, flash = false, showDots = true) {
    ctx.drawImage(flash ? this.flash : this.base, 0, 0, C.MAZE_W, C.MAZE_H);
    if (showDots) {
      ctx.drawImage(this.dots, 0, 0, C.MAZE_W, C.MAZE_H);
      this.drawBerries(ctx, t, 1.0);
    }
  }

  drawBerries(ctx, t, strength = 1.0) {
    for (const key of this.maze.berries) {
      const [c, r] = parseTileKey(key);
      const cx = c * T + T / 2;
      const cy = r * T + T / 2;
      const pulse = 0.5 + 0.5 * Math.sin(t * 5 + c * 0.7);
      drawGlow(ctx, cx, cy, 20 + 5 * pulse, [120, 255, 195], (0.58 + 0.3 * pulse) * strength);

      ctx.fillStyle = rgb(mix([40, 80, 60], [186, 255, 222], strength));
      ctx.beginPath();
      ctx.arc(cx, cy, 5.8 + pulse * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = rgb(mix([40, 80, 60], [255, 255, 255], strength));
      ctx.beginPath();
      ctx.arc(cx - 2, cy - 2, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// =====================================================================
// Night Mode Fog-of-War Overlay
// =====================================================================
export class NightOverlay {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = C.MAZE_W;
    this.canvas.height = C.MAZE_H;
    this.ctx = this.canvas.getContext("2d");
  }

  draw(targetCtx, lights) {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, C.MAZE_W, C.MAZE_H);
    ctx.fillStyle = `rgba(1, 3, 10, ${C.NIGHT_ALPHA})`;
    ctx.fillRect(0, 0, C.MAZE_W, C.MAZE_H);

    ctx.globalCompositeOperation = "destination-out";
    for (const [x, y, radius] of lights) {
      const grad = ctx.createRadialGradient(x, y, radius * 0.14, x, y, radius);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(0.58, "rgba(0,0,0,0.72)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    targetCtx.drawImage(this.canvas, 0, 0);
  }
}

// =====================================================================
// Firefly (Player) Renderer
// =====================================================================
export function drawFirefly(
  ctx,
  x,
  y,
  facing,
  anim,
  { scale = 1.0, angleDeg = 0, glowStrength = 0.55, glowRadius = 46, shield = false, wind = false } = {}
) {
  if (glowStrength > 0) {
    const pulse = 0.88 + 0.12 * Math.sin(anim * 6.5);
    drawGlow(
      ctx,
      x,
      y,
      glowRadius * Math.max(scale, 0.3),
      C.FIREFLY_GLOW,
      glowStrength * pulse
    );
  }

  let baseAngle = 0;
  if (facing[0] === -1) baseAngle = Math.PI;
  else if (facing[1] === -1) baseAngle = -Math.PI / 2;
  else if (facing[1] === 1) baseAngle = Math.PI / 2;

  const wing = 0.5 + 0.5 * Math.sin(anim * 34);
  const span = 8.5 + 6.5 * wing;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(baseAngle + (angleDeg * Math.PI) / 180);
  ctx.scale(scale, scale);

  // Translucent iridescent wings
  for (const sgn of [-1, 1]) {
    ctx.save();
    ctx.translate(-1, sgn * (span / 2 + 2.8));
    ctx.fillStyle = "rgba(205, 236, 255, 0.56)";
    ctx.strokeStyle = "rgba(244, 252, 255, 0.86)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.6, span / 2, sgn * -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Glowing bioluminescent abdomen
  const tailGrad = ctx.createRadialGradient(-7, 0, 1, -7, 0, 11);
  tailGrad.addColorStop(0, "#fbffd4");
  tailGrad.addColorStop(0.55, "#baff56");
  tailGrad.addColorStop(1, "#72d83a");
  ctx.fillStyle = tailGrad;
  ctx.beginPath();
  ctx.ellipse(-6.5, 0, 9.5, 6.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(250, 255, 214, 0.92)";
  ctx.beginPath();
  ctx.ellipse(-7.5, 0, 5.2, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Thorax & Head
  ctx.fillStyle = "#624a36";
  ctx.beginPath();
  ctx.arc(4, 0, 5.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#483628";
  ctx.beginPath();
  ctx.arc(9.8, 0, 4.8, 0, Math.PI * 2);
  ctx.fill();

  // Eyes & glowing antennae
  for (const sgn of [-1, 1]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(11.6, sgn * 2.8, 2.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#14141e";
    ctx.beginPath();
    ctx.arc(12.4, sgn * 2.8, 1.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#8a6b4d";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(12.5, sgn * 2);
    ctx.quadraticCurveTo(16, sgn * 4.5, 18.5, sgn * 7.5);
    ctx.stroke();

    ctx.fillStyle = "#ffe87c";
    ctx.beginPath();
    ctx.arc(18.5, sgn * 7.5, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // Active Wind Aura
  if (wind && scale > 0.5) {
    ctx.save();
    ctx.strokeStyle = "rgba(130, 255, 160, 0.5)";
    ctx.lineWidth = 1.5;
    const r = 15 + Math.sin(anim * 10) * 1.5;
    ctx.beginPath();
    ctx.arc(x, y, r, anim * 4, anim * 4 + Math.PI * 1.2);
    ctx.stroke();
    ctx.restore();
  }

  // Active Shield Halo
  if (shield && scale > 0.5) {
    const rad = 17.5 + Math.sin(anim * 6) * 1.6;
    ctx.save();
    ctx.strokeStyle = "rgba(255, 232, 140, 0.92)";
    ctx.shadowColor = "rgba(255, 224, 110, 0.8)";
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = anim * 2.6 + (i * Math.PI * 2) / 3;
      ctx.fillStyle = "#fff9dc";
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * rad, y + Math.sin(a) * rad, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// =====================================================================
// Shade (Enemy) Renderer
// =====================================================================
function wispPoints(cx, cy, r, t, phase, steps = 10) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * i) / steps;
    pts.push([cx + r * Math.cos(a), cy + r * 0.92 * Math.sin(a)]);
  }
  const sway = Math.sin(t * 6.0 + phase) * r * 0.3;
  const tip = [cx + sway, cy - r * 2.0];
  const left = [cx - r, cy];
  const right = [cx + r, cy];
  const ctrlL = [cx - r * 1.05 + sway * 0.3, cy - r * 1.2];
  const ctrlR = [cx + r * 1.05 + sway * 0.3, cy - r * 1.2];

  for (let i = 1; i <= steps; i++) {
    const [px, py] = bezier(left, ctrlL, tip, i / steps);
    pts.push([px + Math.sin(t * 9 + i) * 0.7, py]);
  }
  for (let i = 1; i < steps; i++) {
    const [px, py] = bezier(tip, ctrlR, right, i / steps);
    pts.push([px + Math.sin(t * 9 + i + 3) * 0.7, py]);
  }
  return pts;
}

function drawPolygon(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fill();
}

function drawEyes(ctx, cx, cy, dx, dy, scale) {
  for (const sgn of [-1, 1]) {
    const ex = cx + sgn * 4.6 * scale;
    ctx.fillStyle = "#fafaff";
    ctx.beginPath();
    ctx.ellipse(ex, cy, 3.4 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#18142e";
    ctx.beginPath();
    ctx.arc(ex + dx * 1.8 * scale, cy + dy * 2.2 * scale, Math.max(1.2, 2.0 * scale), 0, Math.PI * 2);
    ctx.fill();
  }
}

export function drawShade(
  ctx,
  x,
  y,
  color,
  t,
  phase,
  direction,
  mode = "normal",
  scale = 1.0
) {
  const dx = direction ? direction[0] : 0;
  const dy = direction ? direction[1] : 0;
  const r = 10.5 * scale;

  if (mode === "eyes") {
    ctx.save();
    ctx.fillStyle = rgb(mix(color, [255, 255, 255], 0.5), 0.25);
    ctx.beginPath();
    ctx.arc(x, y - 2 * scale, 7.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    drawEyes(ctx, x, y - 3 * scale, dx, dy, scale);
    ctx.restore();
    return;
  }

  let sx = x;
  if (mode === "fright") {
    sx += Math.sin(t * 40) * 1.2;
  }
  const still = mode === "frozen";

  drawGlow(ctx, sx, y - 4 * scale, 30 * scale, color, mode === "fright" ? 0.26 : 0.42);

  const alpha = mode === "fright" ? 0.72 : 0.94;
  const outer = wispPoints(sx, y, r, still ? 0 : t, phase);
  const inner = wispPoints(sx, y + 1.5 * scale, r - 3 * scale, still ? 0 : t + 0.3, phase);

  ctx.save();
  ctx.fillStyle = rgb(color, alpha);
  drawPolygon(ctx, outer);

  const core =
    mode === "normal"
      ? mix(color, [10, 10, 26], 0.58)
      : mix(color, [255, 255, 255], 0.28);
  ctx.fillStyle = rgb(core, alpha);
  drawPolygon(ctx, inner);

  if (mode === "fright") {
    ctx.fillStyle = "#424688";
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sx + sgn * 4 * scale, y - 4 * scale, Math.max(1.2, 2 * scale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#424688";
    ctx.lineWidth = Math.max(1.2, 1.4 * scale);
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const px = sx - 6 * scale + i * 2 * scale;
      const py = y + 3 * scale + (i % 2 ? 1.6 * scale : -1.1 * scale);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else {
    drawEyes(ctx, sx, y - 3 * scale, dx, dy, scale);
    if (mode === "frozen") {
      ctx.fillStyle = "rgba(235, 250, 255, 0.9)";
      for (const k of [-1, 0, 1]) {
        const bx = sx + k * 6 * scale;
        ctx.beginPath();
        ctx.moveTo(bx - 2 * scale, y - r * 1.15);
        ctx.lineTo(bx, y - r * 1.9 + Math.abs(k) * 4 * scale);
        ctx.lineTo(bx + 2 * scale, y - r * 1.15);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

// =====================================================================
// Bonus Item Renderer
// =====================================================================
export function drawItem(ctx, kind, x, y, t, scale = 1.0, withGlow = true) {
  const info = C.ITEM_INFO[kind];
  if (!info) return;
  const color = info.color;
  const s = scale;

  if (withGlow) {
    drawGlow(ctx, x, y, 22 * s, color, 0.46 + 0.16 * Math.sin(t * 4));
  }

  ctx.save();
  if (kind === "nectar") {
    for (let i = 0; i < 5; i++) {
      const a = t * 0.8 + (i * Math.PI * 2) / 5;
      ctx.fillStyle = "#ff96aa";
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 6 * s, y + Math.sin(a) * 6 * s, 4.8 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffce48";
    ctx.beginPath();
    ctx.arc(x, y, 5 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff6be";
    ctx.beginPath();
    ctx.arc(x - 1 * s, y - 1 * s, 2 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "frost") {
    ctx.strokeStyle = rgb(color);
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a = t * 0.6 + (i * Math.PI) / 3;
      const ex = Math.cos(a) * 10 * s;
      const ey = Math.sin(a) * 10 * s;
      ctx.lineWidth = Math.max(1.2, 2 * s);
      ctx.beginPath();
      ctx.moveTo(x - ex, y - ey);
      ctx.lineTo(x + ex, y + ey);
      ctx.stroke();

      ctx.strokeStyle = "#e6faff";
      ctx.lineWidth = Math.max(1, 1.2 * s);
      for (const sgn of [-1, 1]) {
        const bx = x + sgn * ex * 0.6;
        const by = y + sgn * ey * 0.6;
        for (const k of [-1, 1]) {
          const b = a + k * 0.7;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + sgn * Math.cos(b) * 4 * s, by + sgn * Math.sin(b) * 4 * s);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = rgb(color);
    }
    ctx.fillStyle = "#f0fcff";
    ctx.beginPath();
    ctx.arc(x, y, 3 * s, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "wind") {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(((-30 + Math.sin(t * 5) * 15) * Math.PI) / 180);
    ctx.fillStyle = "#78e682";
    ctx.beginPath();
    ctx.ellipse(0, 0, 12 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#dcffdc";
    ctx.lineWidth = Math.max(1, 1.2 * s);
    ctx.beginPath();
    ctx.moveTo(-10 * s, 0);
    ctx.lineTo(10 * s, 0);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = "rgba(200, 255, 210, 0.85)";
    ctx.lineWidth = Math.max(1, 1.3 * s);
    for (const k of [0, 1]) {
      ctx.beginPath();
      ctx.ellipse(x - 10 * s, y + (k * 6.5 - 1.5) * s, 5 * s, 3 * s, 0, Math.PI + 0.5, Math.PI + 2.6);
      ctx.stroke();
    }
  } else if (kind === "shield") {
    const rad = (10 + Math.sin(t * 5) * 1.2) * s;
    ctx.strokeStyle = "#ffec96";
    ctx.lineWidth = Math.max(1.5, 2.8 * s);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#fffadc";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, rad - 4.5 * s), 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 4; i++) {
      const a = t * 2.5 + (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * rad, y + Math.sin(a) * rad, Math.max(1.2, 2 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
