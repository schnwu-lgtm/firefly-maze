// Player (Firefly) and Shade (Enemy) grid-centered movement & state machines
import * as ai from "./ai.js";
import * as C from "./config.js";

const T = C.TILE;

function posMod(n, m) {
  return ((n % m) + m) % m;
}

export function gridToPixel(gx, gy) {
  return [(gx + 0.5) * T, (gy + 0.5) * T];
}

export class Entity {
  constructor(maze, gridPos) {
    this.maze = maze;
    const [x, y] = gridToPixel(gridPos[0], gridPos[1]);
    this.x = x;
    this.y = y;
    this.direction = C.STOP;
    this.decidedHere = false;
  }

  get tile() {
    return [posMod(Math.floor(this.x / T), this.maze.cols), Math.floor(this.y / T)];
  }

  distanceToCenter() {
    const [dx, dy] = this.direction;
    const pos = dx !== 0 ? this.x : this.y;
    const d = dx !== 0 ? dx : dy;
    const offset = posMod(pos - T / 2, T);
    if (offset < 1e-6 || T - offset < 1e-6) {
      return 0;
    }
    return d > 0 ? T - offset : offset;
  }

  snapToCenter() {
    const [c, r] = this.tile;
    this.x = (c + 0.5) * T;
    this.y = (r + 0.5) * T;
  }

  _step(dist) {
    const [dx, dy] = this.direction;
    this.x += dx * dist;
    this.y += dy * dist;
    const width = this.maze.cols * T;
    if (this.x < 0) this.x += width;
    else if (this.x >= width) this.x -= width;
    if (dist > 0) this.decidedHere = false;
  }

  advance(distance) {
    for (let iter = 0; iter < 8; iter++) {
      if (C.sameDir(this.direction, C.STOP)) {
        this.decideAtCenter();
        this.decidedHere = true;
        if (C.sameDir(this.direction, C.STOP)) return;
      }
      let toCenter = this.distanceToCenter();
      if (toCenter === 0) {
        if (!this.decidedHere) {
          this.snapToCenter();
          this.decideAtCenter();
          this.decidedHere = true;
          continue;
        }
        toCenter = T;
      }
      if (distance < toCenter) {
        this._step(distance);
        return;
      }
      this._step(toCenter);
      distance -= toCenter;
      this.snapToCenter();
      this.decideAtCenter();
      this.decidedHere = true;
      if (distance <= 1e-9) return;
    }
  }

  decideAtCenter() {
    throw new Error("decideAtCenter not implemented");
  }
}

export class Player extends Entity {
  constructor(maze) {
    super(maze, maze.playerStart);
    this.direction = C.LEFT;
    this.desired = C.LEFT;
    this.facing = C.LEFT;
    this.anim = 0;
    this.dying = false;
    this.deathT = 0;
    this.shield = false;
    this.invuln = 0;
    this.windT = 0;
  }

  canMove(d) {
    const [c, r] = this.tile;
    return this.maze.playerCanEnter(c + d[0], r + d[1]);
  }

  setDesired(d) {
    this.desired = d;
    if (!C.sameDir(this.direction, C.STOP) && C.sameDir(d, C.oppositeDir(this.direction))) {
      if (this.distanceToCenter() === 0 && !this.canMove(d)) return;
      this.direction = d;
    }
  }

  _turnAssist() {
    const d = this.desired;
    if (C.sameDir(this.direction, C.STOP) || C.sameDir(d, C.STOP)) return;
    if (C.sameDir(d, this.direction) || C.sameDir(d, C.oppositeDir(this.direction))) return;
    const [c, r] = this.tile;
    const cx = (c + 0.5) * T;
    const cy = (r + 0.5) * T;
    if (Math.abs(this.x - cx) + Math.abs(this.y - cy) <= C.TURN_ASSIST && this.canMove(d)) {
      this.x = cx;
      this.y = cy;
      this.direction = d;
      this.decidedHere = true;
    }
  }

  decideAtCenter() {
    if (!C.sameDir(this.desired, C.STOP) && this.canMove(this.desired)) {
      this.direction = this.desired;
    } else if (!C.sameDir(this.direction, C.STOP) && !this.canMove(this.direction)) {
      this.direction = C.STOP;
    }
  }

  update(dt, speedPx) {
    this.anim += dt;
    if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt);
    if (this.windT > 0) this.windT = Math.max(0, this.windT - dt);
    this._turnAssist();
    this.advance(speedPx * dt);
    if (!C.sameDir(this.direction, C.STOP)) {
      this.facing = this.direction;
    }
  }
}

export const HOUSE = "house";
export const LEAVING = "leaving";
export const ACTIVE = "active";
export const EATEN = "eaten";
export const ENTERING = "entering";

export class Shade extends Entity {
  constructor(maze, index, startPos, state) {
    super(maze, startPos);
    const info = C.SHADE_INFO[index];
    this.index = index;
    this.key = info.key;
    this.name = info.name;
    this.color = info.color;
    this.hex = info.hex;
    this.role = info.role;
    this.corner = info.corner;
    this.strategy = ai.STRATEGIES[this.key];
    this.state = state;
    this.direction = state === ACTIVE ? C.LEFT : C.UP;
    this.frightened = false;
    this.frozen = 0;
    this.anim = Math.random() * 10;
    this.phase = index * 1.7;
    this.homeY = this.y;
    this.target = null;
    this.ctx = null;
  }

  speed(base, rage) {
    if (this.state === EATEN) return C.EATEN_SPEED;
    if (this.state !== ACTIVE) return C.HOUSE_SPEED;
    const [c, r] = this.tile;
    if (this.maze.isTunnel(c, r)) return C.TUNNEL_SPEED;
    if (this.frightened) return C.FRIGHT_SPEED;
    if (rage && this.key === "ember") return base * C.RAGE_FACTOR;
    return base;
  }

  reverse() {
    if (this.state === ACTIVE && this.frozen <= 0) {
      this.direction = C.oppositeDir(this.direction);
      if (this.distanceToCenter() === 0) {
        this.decidedHere = false;
      }
    }
  }

  dispel() {
    this.state = EATEN;
    this.frightened = false;
    this.frozen = 0;
    if (this.distanceToCenter() === 0) {
      this.decidedHere = false;
    }
  }

  update(dt, speedPx, ctx) {
    this.anim += dt;
    this.ctx = ctx;
    if (this.frozen > 0) {
      this.frozen = Math.max(0, this.frozen - dt);
      return;
    }
    const step = speedPx * dt;
    if (this.state === HOUSE) this._bob(step);
    else if (this.state === LEAVING) this._leave(step);
    else if (this.state === ENTERING) this._enter(step);
    else this.advance(step);
  }

  _moveTowards(tx, ty, dist) {
    const dx = tx - this.x;
    const dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d > 1e-6) {
      if (Math.abs(dx) > Math.abs(dy)) {
        this.direction = dx > 0 ? C.RIGHT : C.LEFT;
      } else {
        this.direction = dy > 0 ? C.DOWN : C.UP;
      }
    }
    if (d <= dist) {
      this.x = tx;
      this.y = ty;
      return true;
    }
    this.x += (dx / d) * dist;
    this.y += (dy / d) * dist;
    return false;
  }

  _bob(step) {
    if (!C.sameDir(this.direction, C.UP) && !C.sameDir(this.direction, C.DOWN)) {
      this.direction = C.UP;
    }
    const top = this.homeY - T * 0.35;
    const bottom = this.homeY + T * 0.35;
    this.y += this.direction[1] * step;
    if (this.y <= top) {
      this.y = top;
      this.direction = C.DOWN;
    } else if (this.y >= bottom) {
      this.y = bottom;
      this.direction = C.UP;
    }
  }

  _leave(step) {
    const [doorX, exitY] = gridToPixel(this.maze.houseExit[0], this.maze.houseExit[1]);
    if (Math.abs(this.x - doorX) > 0.5) {
      this._moveTowards(doorX, this.y, step);
    } else if (this._moveTowards(doorX, exitY, step)) {
      this.state = ACTIVE;
      this.direction = C.LEFT;
      this.decidedHere = false;
    }
  }

  _enter(step) {
    const [doorX] = gridToPixel(this.maze.houseExit[0], this.maze.houseExit[1]);
    const [, centerY] = gridToPixel(this.maze.houseCenter[0], this.maze.houseCenter[1]);
    if (Math.abs(this.x - doorX) > 0.5) {
      this._moveTowards(doorX, this.y, step);
    } else if (this._moveTowards(doorX, centerY, step)) {
      this.state = LEAVING;
      this.frightened = false;
    }
  }

  computeTarget() {
    const ctx = this.ctx;
    let mode = ctx.mode;
    if (this.key === "ember" && ctx.rage) {
      mode = C.CHASE;
    }
    if (mode === C.SCATTER) return this.corner;
    return this.strategy(ctx);
  }

  decideAtCenter() {
    const maze = this.maze;
    const [c, r] = this.tile;
    if (this.state === EATEN) {
      if (maze.exitTiles.some(([ec, er]) => ec === c && er === r)) {
        this.state = ENTERING;
        this.direction = C.STOP;
        return;
      }
      const options = C.DIRECTIONS.filter((d) => maze.shadeCanEnter(c + d[0], r + d[1]));
      const field = maze.distanceField(maze.exitTiles);
      this.direction = ai.chooseByField(options, [c, r], field, maze.cols);
      return;
    }
    if (this.state !== ACTIVE || !this.ctx) return;

    const back = C.oppositeDir(this.direction);
    let options = C.DIRECTIONS.filter(
      (d) => !C.sameDir(d, back) && maze.shadeCanEnter(c + d[0], r + d[1])
    );
    if (!options.length) options = [back];

    if (this.frightened) {
      this.direction = ai.chooseRandom(options);
      this.target = null;
      return;
    }

    this.target = this.computeTarget();
    if (
      this.key === "ember" &&
      this.ctx.smart &&
      this.target[0] === this.ctx.playerTile[0] &&
      this.target[1] === this.ctx.playerTile[1]
    ) {
      const field = maze.distanceField([this.target]);
      this.direction = ai.chooseByField(options, [c, r], field, maze.cols);
    } else {
      this.direction = ai.chooseGreedy(options, [c, r], this.target);
    }
  }
}
