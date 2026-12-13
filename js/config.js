// Global configuration constants ported 1:1 from Python config.py

export const TITLE = "萤火迷宫 Firefly Maze";
export const FPS = 60;
export const TILE = 24;
export const COLS = 28;
export const ROWS = 31;
export const MAZE_W = COLS * TILE; // 672
export const MAZE_H = ROWS * TILE; // 744

// Directions as [dx, dy]
export const UP = Object.freeze([0, -1]);
export const DOWN = Object.freeze([0, 1]);
export const LEFT = Object.freeze([-1, 0]);
export const RIGHT = Object.freeze([1, 0]);
export const STOP = Object.freeze([0, 0]);

// Tie-break priority order identical to original
export const DIRECTIONS = [UP, LEFT, DOWN, RIGHT];

export function sameDir(a, b) {
  return a[0] === b[0] && a[1] === b[1];
}

export function oppositeDir(d) {
  if (d[0] === 0 && d[1] === -1) return DOWN;
  if (d[0] === 0 && d[1] === 1) return UP;
  if (d[0] === -1 && d[1] === 0) return RIGHT;
  if (d[0] === 1 && d[1] === 0) return LEFT;
  return STOP;
}

export const TURN_ASSIST = 6; // pixels

// Speeds (tiles / second)
export const PLAYER_SPEED = 7.2;
export const PLAYER_SPEED_STEP = 0.25;
export const PLAYER_SPEED_MAX = 8.6;
export const SHADE_SPEED = 6.6;
export const SHADE_SPEED_STEP = 0.3;
export const SHADE_SPEED_MAX = 8.4;
export const FRIGHT_SPEED = 4.2;
export const TUNNEL_SPEED = 3.6;
export const EATEN_SPEED = 15.0;
export const HOUSE_SPEED = 3.2;
export const WIND_FACTOR = 1.35;
export const POWER_FACTOR = 1.1;
export const RAGE_FACTOR = 1.12;

// Scoring & Lives
export const SCORE_DEW = 10;
export const SCORE_BERRY = 50;
export const SCORE_SHADES = [200, 400, 800, 1600];
export const SCORE_ITEM = 200;
export const NECTAR_SCORES = [100, 300, 500, 700, 1000, 2000, 3000, 5000];
export const EXTRA_LIFE_EVERY = 10000;
export const MAX_LIVES = 5;

// Timings (seconds)
export const FIRST_READY_TIME = 3.2;
export const READY_TIME = 2.0;
export const DEATH_TIME = 2.0;
export const LEVEL_CLEAR_TIME = 2.6;
export const HIT_PAUSE = 0.45;
export const FRIGHT_FLASH_TIME = 2.0;
export const IDLE_RELEASE_TIME = 4.0;
export const ITEM_LIFETIME = 10.0;
export const FREEZE_TIME = 4.0;
export const WIND_TIME = 6.0;
export const SHIELD_INVULN_TIME = 1.5;

// Modes & Difficulties
export const SCATTER = "scatter";
export const CHASE = "chase";

export function modeSchedule(level) {
  if (level === 1) {
    return [
      [SCATTER, 7], [CHASE, 20], [SCATTER, 7], [CHASE, 20],
      [SCATTER, 5], [CHASE, 20], [SCATTER, 5], [CHASE, null],
    ];
  }
  if (level <= 4) {
    return [
      [SCATTER, 6], [CHASE, 25], [SCATTER, 5], [CHASE, 25],
      [SCATTER, 4], [CHASE, null],
    ];
  }
  return [[SCATTER, 5], [CHASE, 30], [SCATTER, 3], [CHASE, null]];
}

export const RELEASE_DOTS = [
  [0, 0, 30, 60],
  [0, 0, 0, 40],
  [0, 0, 0, 0],
];

export const DIFFICULTIES = {
  easy: {
    label: "简单",
    lives: 5,
    shadeSpeed: 0.86,
    frightTime: 10.0,
    frightMin: 4.0,
    smartChaser: false,
  },
  normal: {
    label: "普通",
    lives: 3,
    shadeSpeed: 1.0,
    frightTime: 8.0,
    frightMin: 3.0,
    smartChaser: false,
  },
  hard: {
    label: "困难",
    lives: 3,
    shadeSpeed: 1.08,
    frightTime: 6.0,
    frightMin: 2.0,
    smartChaser: true,
  },
};

export const DIFFICULTY_ORDER = ["easy", "normal", "hard"];

export function levelParams(level, difficulty) {
  const d = DIFFICULTIES[difficulty] || DIFFICULTIES.normal;
  const n = level - 1;
  return {
    playerSpeed: Math.min(PLAYER_SPEED + n * PLAYER_SPEED_STEP, PLAYER_SPEED_MAX),
    shadeSpeed: Math.min(SHADE_SPEED + n * SHADE_SPEED_STEP, SHADE_SPEED_MAX) * d.shadeSpeed,
    frightTime: Math.max(d.frightTime - n * 1.0, d.frightMin),
    releaseDots: RELEASE_DOTS[Math.min(n, RELEASE_DOTS.length - 1)],
    rageDots: 20 + 10 * Math.min(n, 4),
    schedule: modeSchedule(level),
    nectarScore: NECTAR_SCORES[Math.min(n, NECTAR_SCORES.length - 1)],
    smartChaser: d.smartChaser,
  };
}

export const SHADE_INFO = [
  {
    key: "ember",
    name: "赤焰",
    color: [255, 98, 66],
    hex: "#ff6242",
    role: "追击型",
    corner: [25, -3],
    desc: "始终以萤萤所在格为目标紧追不舍；残局光露稀少时会进入「暴怒」加速状态。",
  },
  {
    key: "mist",
    name: "紫雾",
    color: [214, 120, 255],
    hex: "#d678ff",
    role: "伏击型",
    corner: [2, -3],
    desc: "瞄准萤萤前方 4 格的位置，擅长提前埋伏在你必经的转角路口。",
  },
  {
    key: "frost",
    name: "冰蓝",
    color: [86, 200, 255],
    hex: "#56c8ff",
    role: "包抄型",
    corner: [27, 33],
    desc: "结合萤萤前方 2 格与赤焰的坐标做向量倍增，与赤焰左右夹击。",
  },
  {
    key: "moss",
    name: "青苔",
    color: [118, 230, 112],
    hex: "#76e670",
    role: "守卫型",
    corner: [0, 33],
    desc: "优先守在离萤萤最近的萤光果旁；萤光果吃完后守护剩余光露的重心。",
  },
];

export const ITEM_INFO = {
  nectar: {
    name: "花蜜",
    color: [255, 168, 72],
    hex: "#ffa848",
    desc: "额外加分，关卡越高分值越高（100~5000 分）",
  },
  frost: {
    name: "冰晶花",
    color: [150, 228, 255],
    hex: "#96e4ff",
    desc: "冻结所有在外活动的夜影 4 秒（+200 分）",
  },
  wind: {
    name: "疾风叶",
    color: [130, 255, 160],
    hex: "#82ffa0",
    desc: "萤萤移动速度大幅提升 6 秒（+200 分）",
  },
  shield: {
    name: "守护光环",
    color: [255, 232, 140],
    hex: "#ffe88c",
    desc: "抵挡一次夜影的致命触碰（+200 分）",
  },
};

export const ITEM_WEIGHTS = {
  nectar: 40,
  frost: 20,
  wind: 20,
  shield: 20,
};

export const ITEM_SPAWN_RATIOS = [0.3, 0.7];

// Night Mode (fog of war)
export const NIGHT_ALPHA = 0.93;
export const NIGHT_RADIUS = 4.4;
export const NIGHT_RADIUS_POWER = 7.0;

// Colors
export const ACCENT = [255, 216, 96];
export const FIREFLY_GLOW = [255, 232, 120];
export const FRIGHT_COLOR = [212, 224, 255];
export const FROZEN_COLOR = [184, 238, 255];

export const THEMES = {
  forest: {
    label: "森林",
    bg: [6, 14, 16],
    wall: [20, 68, 46],
    edge: [94, 206, 132],
    deco: [40, 108, 70],
    door: [246, 208, 150],
    dew: [255, 236, 140],
    house: [13, 25, 25],
    cssAccent: "#5ece84",
    cssBgA: "#051014",
    cssBgB: "#0a2220",
  },
  lake: {
    label: "湖畔",
    bg: [5, 10, 24],
    wall: [19, 50, 94],
    edge: [104, 184, 248],
    deco: [34, 82, 134],
    door: [222, 234, 255],
    dew: [214, 242, 255],
    house: [11, 20, 40],
    cssAccent: "#68b8f8",
    cssBgA: "#040a18",
    cssBgB: "#0c1d38",
  },
  cave: {
    label: "洞穴",
    bg: [12, 8, 20],
    wall: [60, 34, 86],
    edge: [192, 126, 244],
    deco: [90, 56, 122],
    door: [255, 194, 234],
    dew: [255, 216, 250],
    house: [24, 14, 34],
    cssAccent: "#c07ef4",
    cssBgA: "#0b0714",
    cssBgB: "#1e1130",
  },
};
