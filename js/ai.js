// Shade AI target strategies and direction selectors (pure functions)
import { parseTileKey } from "./maze.js";

export function dist2(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

export function chaserTarget(ctx) {
  return ctx.playerTile;
}

export function ambusherTarget(ctx) {
  const [pc, pr] = ctx.playerTile;
  const [dx, dy] = ctx.playerDir;
  return [pc + 4 * dx, pr + 4 * dy];
}

export function flankerTarget(ctx) {
  const [pc, pr] = ctx.playerTile;
  const [dx, dy] = ctx.playerDir;
  const pivotX = pc + 2 * dx;
  const pivotY = pr + 2 * dy;
  const [ex, ey] = ctx.partnerTile;
  return [2 * pivotX - ex, 2 * pivotY - ey];
}

export function guardianTarget(ctx) {
  const player = ctx.playerTile;
  if (ctx.berries.size > 0) {
    let best = null;
    let bestD = Infinity;
    for (const key of ctx.berries) {
      const pos = parseTileKey(key);
      const d = dist2(pos, player);
      if (d < bestD) {
        bestD = d;
        best = pos;
      }
    }
    return best;
  }
  if (ctx.dews.size > 0) {
    let sc = 0;
    let sr = 0;
    for (const key of ctx.dews) {
      const [c, r] = parseTileKey(key);
      sc += c;
      sr += r;
    }
    const n = ctx.dews.size;
    return [Math.round(sc / n), Math.round(sr / n)];
  }
  return player;
}

export const STRATEGIES = {
  ember: chaserTarget,
  mist: ambusherTarget,
  frost: flankerTarget,
  moss: guardianTarget,
};

export function chooseGreedy(options, tile, target) {
  const [c, r] = tile;
  let best = options[0];
  let bestD = Infinity;
  for (const d of options) {
    const val = dist2([c + d[0], r + d[1]], target);
    if (val < bestD) {
      bestD = val;
      best = d;
    }
  }
  return best;
}

export function chooseByField(options, tile, field, cols) {
  const [c, r] = tile;
  const rows = field.length;
  let best = options[0];
  let bestCost = Infinity;
  for (const d of options) {
    const nc = (((c + d[0]) % cols) + cols) % cols;
    const nr = r + d[1];
    const v = nr >= 0 && nr < rows ? field[nr][nc] : -1;
    const cost = v >= 0 ? v : 1e9;
    if (cost < bestCost) {
      bestCost = cost;
      best = d;
    }
  }
  return best;
}

export function chooseRandom(options, rng = Math.random) {
  return options[Math.floor(rng() * options.length)];
}
