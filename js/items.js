// Bonus items (Nectar, Frost Flower, Wind Leaf, Shield Halo)
import * as C from "./config.js";
import { gridToPixel } from "./entities.js";

export function randomItemKind(rng = Math.random) {
  const entries = Object.entries(C.ITEM_WEIGHTS);
  let total = 0;
  for (const [, w] of entries) total += w;
  let r = rng() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[0][0];
}

export class Item {
  constructor(kind, gridPos, nectarScore) {
    this.kind = kind;
    const [x, y] = gridToPixel(gridPos[0], gridPos[1]);
    this.x = x;
    this.y = y;
    this.timer = C.ITEM_LIFETIME;
    this.anim = 0;
    this.value = kind === "nectar" ? nectarScore : C.SCORE_ITEM;
  }

  get name() {
    return C.ITEM_INFO[this.kind].name;
  }

  update(dt) {
    this.anim += dt;
    this.timer -= dt;
    return this.timer > 0;
  }

  touches(entity) {
    const dx = this.x - entity.x;
    const dy = this.y - entity.y;
    const r = C.TILE * 0.7;
    return dx * dx + dy * dy < r * r;
  }
}
