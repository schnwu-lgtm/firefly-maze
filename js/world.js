// Core headless World simulation (1:1 parity with Python world.py)
import * as C from "./config.js";
import { ACTIVE, EATEN, ENTERING, HOUSE, LEAVING, Player, Shade } from "./entities.js";
import { Item, randomItemKind } from "./items.js";
import { LEVEL_TEXTS } from "./levels.js";
import { BERRY, DEW, Maze } from "./maze.js";

const RELEASE_DELAY = [0.0, 0.6, 2.5, 4.5];

export class World {
  constructor(difficulty = "normal", night = false, startLevel = 1, rng = Math.random) {
    this.difficulty = C.DIFFICULTIES[difficulty] ? difficulty : "normal";
    this.night = Boolean(night);
    this.rng = rng;
    this.score = 0;
    this.lives = C.DIFFICULTIES[this.difficulty].lives;
    this.nextExtra = C.EXTRA_LIFE_EVERY;
    this.stats = { dews: 0, berries: 0, shades: 0, items: 0, time: 0, cleared: 0 };
    this.events = [];
    this.loadLevel(startLevel);
  }

  loadLevel(level) {
    this.level = level;
    this.params = C.levelParams(level, this.difficulty);
    const idx = (level - 1) % LEVEL_TEXTS.length;
    this.maze = Maze.fromText(LEVEL_TEXTS[idx], `第 ${level} 关`);
    this.dotsEaten = 0;
    this.itemsSpawned = 0;
    this.levelTime = 0;
    this.resetActors();
  }

  nextLevel() {
    this.stats.cleared += 1;
    this.loadLevel(this.level + 1);
  }

  resetActors() {
    const m = this.maze;
    this.player = new Player(m);
    const [ex, ey] = m.houseExit;
    const [hx, hy] = m.houseCenter;
    const starts = [
      [[ex, ey], ACTIVE],
      [[hx, hy], HOUSE],
      [[hx - 2, hy], HOUSE],
      [[hx + 2, hy], HOUSE],
    ];
    this.shades = starts.map(([pos, state], i) => new Shade(m, i, pos, state));
    this.item = null;
    this.modeIndex = 0;
    [this.mode, this.modeTimer] = this.params.schedule[0];
    this.frightTimer = 0;
    this.combo = 0;
    this.idleTimer = 0;
    this.releaseClock = 0;
    this.hitPause = 0;
  }

  loseLife() {
    this.lives -= 1;
    if (this.lives <= 0) return true;
    this.resetActors();
    return false;
  }

  get rage() {
    return this.maze.dotsLeft <= this.params.rageDots;
  }

  update(dt) {
    this.events = [];
    if (this.hitPause > 0) {
      this.hitPause = Math.max(0, this.hitPause - dt);
      return this.events;
    }

    this.levelTime += dt;
    this.stats.time += dt;
    this.releaseClock += dt;
    this.idleTimer += dt;

    this._updateModes(dt);

    // 1. Player movement & eating
    const p = this.player;
    let speed = this.params.playerSpeed;
    if (p.windT > 0) speed *= C.WIND_FACTOR;
    if (this.frightTimer > 0) speed *= C.POWER_FACTOR;
    p.update(dt, speed * C.TILE);

    this._eat();
    if (this.maze.dotsLeft === 0) {
      this.events.push({ type: "clear" });
      return this.events;
    }

    // 2. Bonus item
    this._updateItem(dt);

    // 3. Shade release & movement
    this._releaseShades();
    const rage = this.rage;
    const ctx = {
      mode: this.mode,
      playerTile: p.tile,
      playerDir: p.facing,
      partnerTile: this.shades[0].tile,
      berries: this.maze.berries,
      dews: this.maze.dews,
      rage,
      smart: this.params.smartChaser,
    };
    for (const s of this.shades) {
      s.update(dt, s.speed(this.params.shadeSpeed, rage) * C.TILE, ctx);
    }

    // 4. Collisions
    this._collide();
    return this.events;
  }

  _updateModes(dt) {
    if (this.frightTimer > 0) {
      this.frightTimer -= dt;
      if (this.frightTimer <= 0) {
        this.frightTimer = 0;
        for (const s of this.shades) s.frightened = false;
        this.events.push({ type: "fright_end" });
      }
      return;
    }
    if (this.modeTimer !== null) {
      this.modeTimer -= dt;
      if (this.modeTimer <= 0) {
        const schedule = this.params.schedule;
        this.modeIndex = Math.min(this.modeIndex + 1, schedule.length - 1);
        [this.mode, this.modeTimer] = schedule[this.modeIndex];
        for (const s of this.shades) s.reverse();
        this.events.push({ type: "mode", mode: this.mode });
      }
    }
  }

  _eat() {
    const [c, r] = this.player.tile;
    const what = this.maze.eat(c, r);
    if (what === null) return;

    this.dotsEaten += 1;
    this.idleTimer = 0;
    if (what === DEW) {
      this.stats.dews += 1;
      this.addScore(C.SCORE_DEW);
      this.events.push({ type: "dew", c, r });
    } else if (what === BERRY) {
      this.stats.berries += 1;
      this.addScore(C.SCORE_BERRY);
      this.startFright();
      this.events.push({ type: "berry", c, r });
    }

    const ratios = C.ITEM_SPAWN_RATIOS;
    if (
      this.itemsSpawned < ratios.length &&
      this.dotsEaten >= ratios[this.itemsSpawned] * this.maze.totalDots
    ) {
      this.itemsSpawned += 1;
      const kind = randomItemKind(this.rng);
      this.item = new Item(kind, this.maze.bonusPos, this.params.nectarScore);
      this.events.push({ type: "item_spawn", kind: this.item.kind });
    }
  }

  startFright() {
    this.frightTimer = this.params.frightTime;
    this.combo = 0;
    for (const s of this.shades) {
      if (s.state === EATEN || s.state === ENTERING) continue;
      s.frightened = true;
      s.reverse();
    }
  }

  _updateItem(dt) {
    const item = this.item;
    if (!item) return;
    if (!item.update(dt)) {
      this.item = null;
      this.events.push({ type: "item_expire" });
    } else if (item.touches(this.player)) {
      this.item = null;
      this._applyItem(item);
    }
  }

  _applyItem(item) {
    this.stats.items += 1;
    this.addScore(item.value);
    if (item.kind === "frost") {
      for (const s of this.shades) {
        if (s.state === ACTIVE) s.frozen = C.FREEZE_TIME;
      }
    } else if (item.kind === "wind") {
      this.player.windT = C.WIND_TIME;
    } else if (item.kind === "shield") {
      this.player.shield = true;
    }
    this.events.push({
      type: "item",
      kind: item.kind,
      value: item.value,
      x: item.x,
      y: item.y,
    });
  }

  _releaseShades() {
    const forced = this.idleTimer >= C.IDLE_RELEASE_TIME;
    for (const s of this.shades) {
      if (s.state !== HOUSE || this.releaseClock < RELEASE_DELAY[s.index]) continue;
      if (this.dotsEaten >= this.params.releaseDots[s.index] || forced) {
        s.state = LEAVING;
        if (forced) {
          this.idleTimer = 0;
          break;
        }
      }
    }
  }

  _collide() {
    const p = this.player;
    const hitR2 = (C.TILE * 0.6) ** 2;
    for (const s of this.shades) {
      if (s.state !== ACTIVE || s.frozen > 0) continue;
      let dx = Math.abs(s.x - p.x);
      dx = Math.min(dx, C.MAZE_W - dx);
      const dy = s.y - p.y;
      if (dx * dx + dy * dy > hitR2) continue;

      if (s.frightened) {
        const points = C.SCORE_SHADES[Math.min(this.combo, C.SCORE_SHADES.length - 1)];
        this.combo += 1;
        this.stats.shades += 1;
        this.addScore(points);
        s.dispel();
        this.hitPause = C.HIT_PAUSE;
        this.events.push({ type: "dispel", x: s.x, y: s.y, points, color: s.color });
      } else if (p.invuln > 0) {
        continue;
      } else if (p.shield) {
        p.shield = false;
        p.invuln = C.SHIELD_INVULN_TIME;
        s.dispel();
        this.events.push({ type: "shield_break", x: s.x, y: s.y });
      } else {
        this.events.push({ type: "died" });
        return;
      }
    }
  }

  addScore(points) {
    this.score += points;
    while (this.score >= this.nextExtra) {
      this.nextExtra += C.EXTRA_LIFE_EVERY;
      if (this.lives < C.MAX_LIVES) {
        this.lives += 1;
        this.events.push({ type: "extra_life" });
      }
    }
  }
}
