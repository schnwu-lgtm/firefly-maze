// Maze parser, validator, dot state, and cached multi-source BFS distance field
import * as C from "./config.js";

export const WALL = "#";
export const DOOR = "-";
export const HOUSE = "H";
export const DEW = ".";
export const BERRY = "o";
export const EMPTY = "_";
export const TUNNEL = "=";
export const PLAYER_MARK = "P";
export const BONUS_MARK = "B";

const VALID_CHARS = new Set(["#", "-", "H", ".", "o", "_", "=", "P", "B"]);
const BLOCK_PLAYER = new Set([WALL, DOOR, HOUSE]);

export class LevelFormatError extends Error {
  constructor(msg) {
    super(msg);
    this.name = "LevelFormatError";
  }
}

export function tileKey(c, r) {
  return `${c},${r}`;
}

export function parseTileKey(key) {
  const idx = key.indexOf(",");
  return [Number(key.slice(0, idx)), Number(key.slice(idx + 1))];
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

function average(points) {
  const n = points.length;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of points) {
    sx += x;
    sy += y;
  }
  return [sx / n, sy / n];
}

export class Maze {
  constructor(rows, name = "未命名关卡", theme = "forest") {
    Maze.validate(rows);
    this.name = name;
    this.theme = C.THEMES[theme] ? theme : "forest";
    this.grid = rows.map((row) => row.split(""));
    this.rows = rows.length;
    this.cols = rows[0].length;

    this.dews = new Set();
    this.berries = new Set();
    const players = [];
    const bonus = [];
    const doors = [];

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const ch = this.grid[r][c];
        if (ch === DEW) this.dews.add(tileKey(c, r));
        else if (ch === BERRY) this.berries.add(tileKey(c, r));
        else if (ch === PLAYER_MARK) players.push([c, r]);
        else if (ch === BONUS_MARK) bonus.push([c, r]);
        else if (ch === DOOR) doors.push([c, r]);
      }
    }

    this.totalDots = this.dews.size + this.berries.size;
    this.playerStart = average(players);
    const doorC = average(doors)[0];
    const doorR = doors[0][1];
    this.doorTiles = doors;
    this.houseExit = [doorC, doorR - 1];
    this.houseCenter = [doorC, doorR + 2];
    this.exitTiles = doors.map(([c]) => [c, doorR - 1]);
    this.bonusPos = bonus.length ? average(bonus) : [doorC, doorR + 5];
    this._fieldCache = new Map();
  }

  static fromText(text, fallbackName = "自定义关卡") {
    let name = fallbackName;
    let theme = "forest";
    const rows = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trimEnd();
      if (!line.trim()) continue;
      if (line.startsWith(";")) {
        const eq = line.indexOf("=");
        if (eq > 0) {
          const key = line.slice(1, eq).trim();
          const val = line.slice(eq + 1).trim();
          if (key === "name" && val) name = val;
          else if (key === "theme" && val) theme = val;
        }
        continue;
      }
      rows.push(line);
    }
    return new Maze(rows, name, theme);
  }

  static validate(rows) {
    if (!rows.length) {
      throw new LevelFormatError("关卡文件中没有地图数据");
    }
    const width = rows[0].length;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (row.length !== width) {
        throw new LevelFormatError(`地图第 ${r + 1} 行长度为 ${row.length}，应为 ${width}`);
      }
      for (let c = 0; c < width; c++) {
        if (!VALID_CHARS.has(row[c])) {
          throw new LevelFormatError(`地图第 ${r + 1} 行第 ${c + 1} 列出现非法字符 '${row[c]}'`);
        }
      }
    }
    if (width !== C.COLS || rows.length !== C.ROWS) {
      throw new LevelFormatError(`地图尺寸应为 ${C.COLS}×${C.ROWS}，实际为 ${width}×${rows.length}`);
    }
    const joined = rows.join("");
    for (const [mark, desc] of [
      [PLAYER_MARK, "萤火虫出生点 P"],
      [DOOR, "影巢大门 -"],
      [HOUSE, "影巢内部 H"],
    ]) {
      if (!joined.includes(mark)) {
        throw new LevelFormatError(`地图缺少${desc}`);
      }
    }
    if (!joined.includes(DEW) && !joined.includes(BERRY)) {
      throw new LevelFormatError("地图中没有任何光露或萤光果");
    }
  }

  tile(c, r) {
    if (r < 0 || r >= this.rows) return WALL;
    return this.grid[r][mod(c, this.cols)];
  }

  isWall(c, r) {
    return this.tile(c, r) === WALL;
  }

  isTunnel(c, r) {
    return this.tile(c, r) === TUNNEL;
  }

  playerCanEnter(c, r) {
    return !BLOCK_PLAYER.has(this.tile(c, r));
  }

  shadeCanEnter(c, r, throughDoor = false) {
    const ch = this.tile(c, r);
    if (ch === WALL) return false;
    if (ch === DOOR || ch === HOUSE) return throughDoor;
    return true;
  }

  eat(c, r) {
    const key = tileKey(mod(c, this.cols), r);
    if (this.dews.has(key)) {
      this.dews.delete(key);
      return DEW;
    }
    if (this.berries.has(key)) {
      this.berries.delete(key);
      return BERRY;
    }
    return null;
  }

  get dotsLeft() {
    return this.dews.size + this.berries.size;
  }

  distanceField(targets, throughDoor = false) {
    const sorted = targets
      .map(([c, r]) => `${mod(c, this.cols)},${r}`)
      .sort()
      .join("|");
    const cacheKey = `${sorted}#${throughDoor ? 1 : 0}`;
    const cached = this._fieldCache.get(cacheKey);
    if (cached) return cached;

    const dist = Array.from({ length: this.rows }, () => new Int16Array(this.cols).fill(-1));
    const queue = [];
    let head = 0;

    for (const [tc, tr] of targets) {
      const c = mod(tc, this.cols);
      if (tr >= 0 && tr < this.rows && dist[tr][c] === -1) {
        dist[tr][c] = 0;
        queue.push(c, tr);
      }
    }

    while (head < queue.length) {
      const c = queue[head++];
      const r = queue[head++];
      const nextDist = dist[r][c] + 1;
      for (const [dc, dr] of C.DIRECTIONS) {
        const nc = mod(c + dc, this.cols);
        const nr = r + dr;
        if (
          nr >= 0 &&
          nr < this.rows &&
          dist[nr][nc] === -1 &&
          this.shadeCanEnter(nc, nr, throughDoor)
        ) {
          dist[nr][nc] = nextDist;
          queue.push(nc, nr);
        }
      }
    }

    if (this._fieldCache.size > 96) {
      this._fieldCache.clear();
    }
    this._fieldCache.set(cacheKey, dist);
    return dist;
  }
}
