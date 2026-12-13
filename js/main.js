// Main entry point: scene controller, animation loop, HUD, menus, and input handling
import { AudioEngine } from "./audio.js";
import * as C from "./config.js";
import { EffectLayer } from "./effects.js";
import { ACTIVE, EATEN, ENTERING, HOUSE, LEAVING } from "./entities.js";
import { LEVEL_META } from "./levels.js";
import {
  drawFirefly,
  drawItem,
  drawShade,
  MazeRenderer,
  NightOverlay,
} from "./render.js";
import { AmbientSky } from "./sky.js";
import * as storage from "./storage.js";
import { World } from "./world.js";

const T = C.TILE;

const KEY_DIRS = {
  ArrowUp: C.UP,
  KeyW: C.UP,
  w: C.UP,
  W: C.UP,
  ArrowDown: C.DOWN,
  KeyS: C.DOWN,
  s: C.DOWN,
  S: C.DOWN,
  ArrowLeft: C.LEFT,
  KeyA: C.LEFT,
  a: C.LEFT,
  A: C.LEFT,
  ArrowRight: C.RIGHT,
  KeyD: C.RIGHT,
  d: C.RIGHT,
  D: C.RIGHT,
};

const DIR_MAP = {
  up: C.UP,
  down: C.DOWN,
  left: C.LEFT,
  right: C.RIGHT,
};

class FireflyApp {
  constructor() {
    this.settings = storage.loadSettings();
    this.scores = storage.loadHighscores();
    this.lastName = storage.loadLastName();
    this.audio = new AudioEngine(this.settings.sound, this.settings.ambient);

    // Screens & modals
    this.activeScreen = "menu"; // menu | game
    this.activeModal = null; // null | settings | scores | help
    this.highlightRank = -1;
    this.clearConfirmTimer = 0;

    // Animation time
    this.t = 0;
    this.lastFrameTs = performance.now();

    // Game runtime state
    this.world = null;
    this.renderer = null;
    this.nightOverlay = new NightOverlay();
    this.effects = new EffectLayer();
    this.gameState = "idle"; // ready | playing | paused | dying | clear | entry | over
    this.stateTimer = 0;
    this.resumeSnapshot = null;
    this.lightRadius = C.NIGHT_RADIUS * T;
    this.screenFlash = 0;
    this.extraLifeFlash = 0;
    this.bannerTimer = 0;
    this.lastRank = -1;
    this.lastLivesDrawn = -1;
    this.uiTickAccum = 0;

    // Live mini-canvases for menu & help animations
    this.miniCanvases = [];

    this._cacheDom();
    this._setupSky();
    this._setupGameCanvas();
    this._buildMenuShades();
    this._buildHelpGraphics();
    this._buildSideShades();
    this._buildSideItems();
    this._syncSettingsUI();
    this._syncMenuStatus();
    this._bindEvents();

    // Start unified 60fps requestAnimationFrame loop
    requestAnimationFrame((ts) => this._loop(ts));
  }

  _cacheDom() {
    const $ = (id) => document.getElementById(id);
    this.dom = {
      skyCanvas: $("sky-canvas"),
      heroCanvas: $("hero-canvas"),
      gameCanvas: $("game-canvas"),
      livesCanvas: $("lives-canvas"),
      mazeFrame: $("maze-frame"),

      screenMenu: $("screen-menu"),
      screenGame: $("screen-game"),
      screenSettings: $("screen-settings"),
      screenScores: $("screen-scores"),
      screenHelp: $("screen-help"),

      menuShadeRoster: $("menu-shade-roster"),
      menuCurrentConfig: $("menu-current-config"),
      menuBestScore: $("menu-best-score"),

      btnStart: $("btn-start"),
      btnSettings: $("btn-settings"),
      btnScores: $("btn-scores"),
      btnHelp: $("btn-help"),

      hudScore: $("hud-score"),
      hudBest: $("hud-best"),
      hudProgressFill: $("hud-progress-fill"),
      hudDotsLeft: $("hud-dots-left"),
      hudLevelName: $("hud-level-name"),
      hudLevelNum: $("hud-level-num"),
      hudModeTag: $("hud-mode-tag"),
      buffsBar: $("buffs-bar"),
      sideShadesList: $("side-shades-list"),
      sideItemsList: $("side-items-list"),

      btnHudSound: $("btn-hud-sound"),
      btnHudPause: $("btn-hud-pause"),
      btnHudFullscreen: $("btn-hud-fullscreen"),

      levelBanner: $("level-banner"),
      bannerLevel: $("banner-level"),
      bannerName: $("banner-name"),
      readyBadge: $("ready-badge"),
      extraLifeToast: $("extra-life-toast"),

      overlayPause: $("overlay-pause"),
      overlayEntry: $("overlay-entry"),
      overlayOver: $("overlay-over"),

      btnResume: $("btn-resume"),
      btnRestart: $("btn-restart"),
      btnPauseMenu: $("btn-pause-menu"),

      entryForm: $("entry-form"),
      entryRankText: $("entry-rank-text"),
      entryNameInput: $("entry-name-input"),
      btnEntrySkip: $("btn-entry-skip"),

      overRankBanner: $("over-rank-banner"),
      overStatsGrid: $("over-stats-grid"),
      btnOverAgain: $("btn-over-again"),
      btnOverShare: $("btn-over-share"),
      btnOverScores: $("btn-over-scores"),
      btnOverMenu: $("btn-over-menu"),
      shareFeedback: $("share-feedback"),

      descDifficulty: $("desc-difficulty"),
      descNight: $("desc-night"),
      toggleSound: $("toggle-sound"),
      toggleAmbient: $("toggle-ambient"),

      scoresContainer: $("scores-container"),
      btnClearScores: $("btn-clear-scores"),

      helpCharacters: $("help-characters"),
      helpItems: $("help-items"),
      touchControls: $("touch-controls"),
    };
  }

  _setupSky() {
    this.sky = new AmbientSky(this.dom.skyCanvas);
    window.addEventListener("resize", () => this.sky.resize());

    // Configure high-DPI hero canvas
    const hc = this.dom.heroCanvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    hc.width = 540 * dpr;
    hc.height = 156 * dpr;
    this.heroCtx = hc.getContext("2d");
    this.heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _setupGameCanvas() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const gc = this.dom.gameCanvas;
    gc.width = C.MAZE_W * this.dpr;
    gc.height = C.MAZE_H * this.dpr;
    this.gameCtx = gc.getContext("2d");
    this.gameCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    const lc = this.dom.livesCanvas;
    lc.width = 160 * this.dpr;
    lc.height = 32 * this.dpr;
    lc.style.width = "160px";
    lc.style.height = "32px";
    this.livesCtx = lc.getContext("2d");
    this.livesCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _createMiniCanvas(w, h, drawFn) {
    const canvas = document.createElement("canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.miniCanvases.push({ canvas, ctx, w, h, drawFn });
    return canvas;
  }

  _buildMenuShades() {
    this.dom.menuShadeRoster.innerHTML = "";
    C.SHADE_INFO.forEach((info, i) => {
      const card = document.createElement("div");
      card.className = "shade-card";
      card.style.setProperty("--shade-color", info.hex);

      const cv = this._createMiniCanvas(56, 58, (ctx, t) => {
        ctx.clearRect(0, 0, 56, 58);
        drawShade(ctx, 28, 36, info.color, t, i * 1.7, C.DOWN, "normal", 1.15);
      });

      const nameEl = document.createElement("div");
      nameEl.className = "shade-card__name";
      nameEl.textContent = info.name;

      const roleEl = document.createElement("div");
      roleEl.className = "shade-card__role";
      roleEl.textContent = info.role;

      card.append(cv, nameEl, roleEl);
      this.dom.menuShadeRoster.appendChild(card);
    });
  }

  _buildHelpGraphics() {
    // Page 1: Firefly + 4 Shades
    this.dom.helpCharacters.innerHTML = "";
    const addCharCard = (title, colorHex, desc, drawFn) => {
      const card = document.createElement("div");
      card.className = "help-entity-card";
      const cv = this._createMiniCanvas(52, 52, drawFn);
      const textWrap = document.createElement("div");
      const h5 = document.createElement("h5");
      h5.textContent = title;
      h5.style.color = colorHex;
      const p = document.createElement("p");
      p.textContent = desc;
      textWrap.append(h5, p);
      card.append(cv, textWrap);
      this.dom.helpCharacters.appendChild(card);
    };

    addCharCard(
      "萤萤 · 萤火虫（玩家）",
      "#ffd860",
      "会发光的小萤火虫，灵活穿梭林间收集光露；吃下萤光果后光芒暴涨，可反击驱散惊慌的夜影。",
      (ctx, t) => {
        ctx.clearRect(0, 0, 52, 52);
        drawFirefly(ctx, 26, 26, C.RIGHT, t, { scale: 0.95, glowStrength: 0.55, glowRadius: 24 });
      }
    );

    C.SHADE_INFO.forEach((info, i) => {
      addCharCard(`${info.name} · ${info.role}`, info.hex, info.desc, (ctx, t) => {
        ctx.clearRect(0, 0, 52, 52);
        drawShade(ctx, 26, 33, info.color, t, i * 1.7, C.RIGHT, "normal", 1.02);
      });
    });

    // Page 2: 4 Bonus Items
    this.dom.helpItems.innerHTML = "";
    for (const kind of ["nectar", "frost", "wind", "shield"]) {
      const info = C.ITEM_INFO[kind];
      const card = document.createElement("div");
      card.className = "help-entity-card";
      const cv = this._createMiniCanvas(52, 52, (ctx, t) => {
        ctx.clearRect(0, 0, 52, 52);
        drawItem(ctx, kind, 26, 26, t, 1.15, true);
      });
      const textWrap = document.createElement("div");
      const h5 = document.createElement("h5");
      h5.textContent = info.name;
      h5.style.color = info.hex;
      const p = document.createElement("p");
      p.textContent = info.desc;
      textWrap.append(h5, p);
      card.append(cv, textWrap);
      this.dom.helpItems.appendChild(card);
    }
  }

  _buildSideShades() {
    this.sideShadeBadges = {};
    this.dom.sideShadesList.innerHTML = "";
    C.SHADE_INFO.forEach((info, i) => {
      const row = document.createElement("div");
      row.className = "side-shade-row";

      const left = document.createElement("div");
      left.className = "side-shade-left";

      const cv = this._createMiniCanvas(28, 28, (ctx, t) => {
        ctx.clearRect(0, 0, 28, 28);
        const w = this.world;
        const s = w ? w.shades[i] : null;
        let mode = "normal";
        let color = info.color;
        let dir = C.RIGHT;
        let phase = i * 1.7;
        let animT = t;
        if (s) {
          dir = s.direction;
          phase = s.phase;
          animT = s.anim;
          if (s.state === EATEN || s.state === ENTERING) {
            mode = "eyes";
          } else if (s.frozen > 0) {
            mode = "frozen";
            color = C.FROZEN_COLOR;
          } else if (s.frightened) {
            const flashing =
              w.frightTimer < C.FRIGHT_FLASH_TIME && Math.floor(w.frightTimer * 5) % 2 === 0;
            mode = "fright";
            color = flashing ? s.color : C.FRIGHT_COLOR;
          }
        }
        drawShade(ctx, 14, 18, color, animT, phase, dir, mode, 0.68);
      });
      cv.className = "side-shade-icon";
      cv.setAttribute("aria-hidden", "true");

      const nameEl = document.createElement("strong");
      nameEl.textContent = info.name;

      left.append(cv, nameEl);

      const badge = document.createElement("span");
      badge.className = "side-shade-state";
      badge.textContent = "影巢待命";

      row.append(left, badge);
      this.dom.sideShadesList.appendChild(row);
      this.sideShadeBadges[info.key] = badge;
    });
  }

  _buildSideItems() {
    this.sideItemRows = {};
    this.dom.sideItemsList.innerHTML = "";
    const specs = [
      ["nectar", "高额加分"],
      ["frost", "冻结 4 秒"],
      ["wind", "加速 6 秒"],
      ["shield", "抵挡一次"],
    ];
    for (const [kind, effect] of specs) {
      const info = C.ITEM_INFO[kind];
      const row = document.createElement("div");
      row.className = "side-item";
      row.style.setProperty("--c", info.hex);

      const cv = this._createMiniCanvas(28, 28, (ctx, t) => {
        ctx.clearRect(0, 0, 28, 28);
        drawItem(ctx, kind, 14, 14, t, 0.72, true);
      });
      cv.className = "side-item-icon";
      cv.setAttribute("aria-hidden", "true");

      const nameEl = document.createElement("strong");
      nameEl.textContent = info.name;

      const effectEl = document.createElement("span");
      effectEl.textContent = effect;

      row.append(cv, nameEl, effectEl);
      this.dom.sideItemsList.appendChild(row);
      this.sideItemRows[kind] = row;
    }
  }

  // ===================================================================
  // Screen & Modal Navigation
  // ===================================================================
  showScreen(name) {
    this.activeScreen = name;
    this.dom.screenMenu.classList.toggle("screen--active", name === "menu");
    this.dom.screenGame.classList.toggle("screen--active", name === "game");
    if (name === "menu") {
      this._syncMenuStatus();
      this._applyTheme(LEVEL_META[this.settings.start_level - 1]?.theme || "forest");
    }
  }

  openModal(name, highlight = -1) {
    this.activeModal = name;
    this.highlightRank = highlight;
    this.dom.screenSettings.classList.toggle("screen--active", name === "settings");
    this.dom.screenScores.classList.toggle("screen--active", name === "scores");
    this.dom.screenHelp.classList.toggle("screen--active", name === "help");
    if (name === "settings") this._syncSettingsUI();
    if (name === "scores") this._renderScoresTable();
  }

  closeModal() {
    if (!this.activeModal) return;
    if (this.activeModal === "settings") {
      storage.saveSettings(this.settings);
      this._syncMenuStatus();
    }
    this.activeModal = null;
    this.dom.screenSettings.classList.remove("screen--active");
    this.dom.screenScores.classList.remove("screen--active");
    this.dom.screenHelp.classList.remove("screen--active");
    this.dom.btnClearScores.textContent = "清空记录";
    this.clearConfirmTimer = 0;
  }

  _applyTheme(themeKey) {
    document.body.dataset.theme = themeKey;
    this.sky.setTheme(themeKey);
  }

  _syncMenuStatus() {
    const s = this.settings;
    const diffLabel = C.DIFFICULTIES[s.difficulty].label;
    const modeLabel = s.night_mode ? "夜行模式" : "经典模式";
    const lvlMeta = LEVEL_META[s.start_level - 1] || LEVEL_META[0];
    this.dom.menuCurrentConfig.textContent = `${diffLabel}难度 · ${modeLabel} · 第 ${s.start_level} 关 ${lvlMeta.name}`;
    this.dom.menuBestScore.textContent = String(storage.bestScore(this.scores));
  }

  _syncSettingsUI() {
    const s = this.settings;
    document.querySelectorAll(".segmented").forEach((group) => {
      const key = group.dataset.setting;
      const currentVal = String(s[key]);
      group.querySelectorAll("button").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.val === currentVal);
      });
    });

    const diffDescs = {
      easy: "简单：5 条生命，夜影移动较慢，萤光果能量时间更长（适合新手）",
      normal: "普通：3 条生命，经典平衡的迷宫追逐节奏",
      hard: "困难：3 条生命，夜影更快，赤焰改用 BFS 最短路径紧追不舍",
    };
    this.dom.descDifficulty.textContent = diffDescs[s.difficulty];
    this.dom.descNight.textContent = s.night_mode
      ? "夜行模式：迷宫漆黑，仅照亮萤萤身边光圈，黑暗中只能看见夜影发光的双眼"
      : "经典模式：全图明亮视野，尽览森林、湖畔与洞穴迷宫全貌";

    this.dom.toggleSound.checked = s.sound;
    this.dom.toggleAmbient.checked = s.ambient;
  }

  _renderScoresTable() {
    const container = this.dom.scoresContainer;
    if (!this.scores.length) {
      container.innerHTML = `<div class="scores-empty">✨ 还没有上榜记录，快去点亮夏夜森林创造第一个纪录吧！</div>`;
      return;
    }

    const medals = ["🥇", "🥈", "🥉"];
    const rows = this.scores
      .map((e, i) => {
        const cls = [
          i < 3 ? `rank-${i + 1}` : "",
          i === this.highlightRank ? "is-highlight" : "",
        ]
          .filter(Boolean)
          .join(" ");
        const rankLabel = i < 3 ? `${medals[i]} ${i + 1}` : `${i + 1}`;
        const diffLabel = C.DIFFICULTIES[e.difficulty]?.label || "普通";
        const modeLabel = e.night ? "夜行" : "经典";
        return `
          <tr class="${cls}">
            <td class="mono">${rankLabel}</td>
            <td>${this._escapeHtml(e.name)}</td>
            <td class="mono">${e.score}</td>
            <td class="mono">第 ${e.level} 关</td>
            <td>${diffLabel} · ${modeLabel}</td>
            <td class="mono">${this._escapeHtml(e.date.slice(0, 10))}</td>
          </tr>
        `;
      })
      .join("");

    container.innerHTML = `
      <table class="scores-table">
        <thead>
          <tr>
            <th>名次</th>
            <th>名字</th>
            <th>分数</th>
            <th>关卡</th>
            <th>难度 · 模式</th>
            <th>日期</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  _escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ===================================================================
  // Game Lifecycle
  // ===================================================================
  startGame() {
    this.audio.unlock();
    this.audio.stopAll();
    this.audio.resume();

    const s = this.settings;
    this.world = new World(s.difficulty, s.night_mode, s.start_level);
    this.renderer = new MazeRenderer(this.world.maze, this.dpr);
    this.effects.clear();
    this.lightRadius = C.NIGHT_RADIUS * T;
    this.screenFlash = 0;
    this.extraLifeFlash = 0;
    this.bannerTimer = 2.0;
    this.lastRank = -1;
    this.lastLivesDrawn = -1;

    this._applyTheme(this.world.maze.theme);
    this._hideAllStageOverlays();
    this._setGameState("ready", C.FIRST_READY_TIME);
    this._showLevelBanner();
    this._updateSoundButton();
    this._updateHud(true);
    this.showScreen("game");

    this.audio.play("start", 0.78);
    this.audio.startLoop("ambient", 0.25);
  }

  leaveGameToMenu() {
    this.audio.resume();
    this.audio.stopAll();
    this.gameState = "idle";
    this._hideAllStageOverlays();
    this.showScreen("menu");
  }

  _setGameState(state, timer = 0) {
    this.gameState = state;
    this.stateTimer = timer;
    this.dom.readyBadge.classList.toggle("hidden", state !== "ready");
    if (state !== "ready") {
      this.dom.levelBanner.classList.add("hidden");
    }
  }

  _showLevelBanner() {
    if (!this.world) return;
    this.dom.bannerLevel.textContent = `第 ${this.world.level} 关`;
    this.dom.bannerName.textContent = this.world.maze.name;
    this.dom.levelBanner.classList.remove("hidden");
  }

  _hideAllStageOverlays() {
    this.dom.overlayPause.classList.add("hidden");
    this.dom.overlayEntry.classList.add("hidden");
    this.dom.overlayOver.classList.add("hidden");
    this.dom.extraLifeToast.classList.add("hidden");
    this.dom.shareFeedback.textContent = "";
  }

  pauseGame() {
    if (this.activeScreen !== "game") return;
    if (this.gameState !== "ready" && this.gameState !== "playing") return;
    this.resumeSnapshot = { state: this.gameState, timer: this.stateTimer };
    this.gameState = "paused";
    this.dom.overlayPause.classList.remove("hidden");
    this.audio.pause();
  }

  resumeGame() {
    if (this.gameState !== "paused" || !this.resumeSnapshot) return;
    this.gameState = this.resumeSnapshot.state;
    this.stateTimer = this.resumeSnapshot.timer;
    this.resumeSnapshot = null;
    this.dom.overlayPause.classList.add("hidden");
    this.audio.resume();
  }

  _triggerGameOver() {
    this.audio.stopLoop("power_loop");
    this.audio.play("gameover", 0.85);
    this.dom.readyBadge.classList.add("hidden");

    if (storage.qualifies(this.scores, this.world.score)) {
      this.gameState = "entry";
      const pendingRank = this.scores.findIndex((e) => this.world.score > e.score);
      const displayRank = pendingRank === -1 ? this.scores.length + 1 : pendingRank + 1;
      this.dom.entryRankText.textContent = `得分 ${this.world.score}，进入排行榜第 ${displayRank} 名`;
      this.dom.entryNameInput.value = this.lastName;
      this.dom.overlayEntry.classList.remove("hidden");
      setTimeout(() => {
        this.dom.entryNameInput.focus();
        this.dom.entryNameInput.select();
      }, 60);
    } else {
      this._showGameOverCard();
    }
  }

  _confirmHighscoreEntry(skip = false) {
    const rawName = skip ? "" : this.dom.entryNameInput.value.trim();
    const w = this.world;
    this.lastRank = storage.insertScore(
      this.scores,
      rawName,
      w.score,
      w.level,
      w.difficulty,
      w.night
    );
    storage.saveHighscores(this.scores);
    if (rawName) {
      this.lastName = rawName;
      storage.saveLastName(rawName);
    }
    this.audio.play("menu_select", 0.8);
    this.dom.overlayEntry.classList.add("hidden");
    this._showGameOverCard();
  }

  _showGameOverCard() {
    this.gameState = "over";
    const w = this.world;
    const st = w.stats;
    const mins = Math.floor(st.time / 60);
    const secs = String(Math.floor(st.time % 60)).padStart(2, "0");

    if (this.lastRank >= 0) {
      this.dom.overRankBanner.textContent = `🏆 恭喜！你的成绩位列排行榜第 ${this.lastRank + 1} 名`;
      this.dom.overRankBanner.classList.remove("hidden");
    } else {
      this.dom.overRankBanner.classList.add("hidden");
    }

    const cells = [
      { label: "最终得分", val: String(w.score), wide: true },
      { label: "到达关卡", val: `第 ${w.level} 关` },
      { label: "收集光露", val: `${st.dews} 颗` },
      { label: "萤光果", val: `${st.berries} 颗` },
      { label: "驱散夜影", val: `${st.shades} 次` },
      { label: "拾取道具", val: `${st.items} 个` },
      { label: "游戏时长", val: `${mins} 分 ${secs} 秒` },
    ];

    this.dom.overStatsGrid.innerHTML = cells
      .map(
        (c) => `
        <div class="stat-cell ${c.wide ? "stat-cell--wide" : ""}">
          <span class="stat-cell__label">${c.label}</span>
          <span class="stat-cell__val mono">${c.val}</span>
        </div>
      `
      )
      .join("");

    this.dom.shareFeedback.textContent = "";
    this.dom.overlayOver.classList.remove("hidden");
  }

  async _copyShareText() {
    if (!this.world) return;
    const w = this.world;
    const diff = C.DIFFICULTIES[w.difficulty].label;
    const mode = w.night ? "夜行模式" : "经典模式";
    const text = `✨ 我在《萤火迷宫 Firefly Maze》(${diff}·${mode}) 中闯到了第 ${w.level} 关，得分 ${w.score} 分！收集 ${w.stats.dews} 颗光露，驱散 ${w.stats.shades} 只夜影！快来挑战我的纪录吧~`;
    try {
      await navigator.clipboard.writeText(text);
      this.dom.shareFeedback.textContent = "✅ 战绩已复制，可直接粘贴到微信/QQ群分享！";
    } catch {
      this.dom.shareFeedback.textContent = text;
    }
  }

  // ===================================================================
  // Game Update & Events
  // ===================================================================
  _updateGame(dt) {
    if (this.gameState === "paused" || this.gameState === "idle") return;

    this.effects.update(dt);
    this.screenFlash = Math.max(0, this.screenFlash - dt);

    if (this.extraLifeFlash > 0) {
      this.extraLifeFlash = Math.max(0, this.extraLifeFlash - dt);
      if (this.extraLifeFlash <= 0) {
        this.dom.extraLifeToast.classList.add("hidden");
      }
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer <= 0) {
        this.dom.levelBanner.classList.add("hidden");
      }
    }

    const w = this.world;
    if (!w) return;

    if (this.gameState === "ready") {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this._setGameState("playing");
      }
    } else if (this.gameState === "playing") {
      const events = w.update(dt);
      for (const ev of events) {
        this._onWorldEvent(ev);
      }
      if (this.gameState === "playing") {
        if (w.player.windT > 0 && w.hitPause <= 0 && Math.random() < 0.65) {
          this.effects.trail(w.player.x, w.player.y, [145, 255, 170]);
        }
        if (w.frightTimer > 0) {
          this.audio.startLoop("power_loop", 0.28);
        } else {
          this.audio.stopLoop("power_loop");
        }
      }
    } else if (this.gameState === "dying") {
      w.player.deathT += dt;
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (w.loseLife()) {
          this._triggerGameOver();
        } else {
          this._setGameState("ready", C.READY_TIME);
        }
      }
    } else if (this.gameState === "clear") {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        w.nextLevel();
        this.renderer = new MazeRenderer(w.maze, this.dpr);
        this.effects.clear();
        this._applyTheme(w.maze.theme);
        this.bannerTimer = 2.0;
        this._showLevelBanner();
        this._setGameState("ready", C.READY_TIME);
        this._updateHud(true);
      }
    }

    // Smooth night-mode spotlight radius transition
    const targetLight = (w.frightTimer > 0 ? C.NIGHT_RADIUS_POWER : C.NIGHT_RADIUS) * T;
    this.lightRadius += (targetLight - this.lightRadius) * Math.min(1, dt * 4);

    // Throttled DOM HUD updates (~15Hz) for silky 60fps canvas rendering
    this.uiTickAccum += dt;
    if (this.uiTickAccum >= 0.065) {
      this.uiTickAccum = 0;
      this._updateHud(false);
    }
  }

  _onWorldEvent(ev) {
    const w = this.world;
    const fx = this.effects;
    switch (ev.type) {
      case "dew":
        this.renderer.removeDot(ev.c, ev.r);
        this.audio.playDew();
        fx.sparkle((ev.c + 0.5) * T, (ev.r + 0.5) * T, this.renderer.theme.dew);
        this._updateHud(false);
        break;
      case "berry":
        this.audio.play("berry", 0.9);
        fx.burst((ev.c + 0.5) * T, (ev.r + 0.5) * T, [140, 255, 200], 28, 220);
        fx.ring((ev.c + 0.5) * T, (ev.r + 0.5) * T, 46, [140, 255, 200], 0.48);
        this.screenFlash = 0.25;
        break;
      case "dispel":
        this.audio.play("dispel", 0.95);
        fx.burst(ev.x, ev.y, ev.color, 28, 230);
        fx.ring(ev.x, ev.y, 40, C.ACCENT, 0.42);
        fx.text(ev.x, ev.y - 10, `+${ev.points}`, C.ACCENT);
        break;
      case "item_spawn":
        this.audio.play("item_spawn", 0.72);
        break;
      case "item": {
        const info = C.ITEM_INFO[ev.kind];
        const soundMap = {
          nectar: "nectar",
          frost: "freeze",
          wind: "wind",
          shield: "shield_get",
        };
        this.audio.play(soundMap[ev.kind], 0.9);
        fx.burst(ev.x, ev.y, info.color, 24, 180);
        fx.ring(ev.x, ev.y, 38, info.color, 0.45);
        fx.text(ev.x, ev.y - 14, `${info.name} +${ev.value}`, info.color);
        break;
      }
      case "shield_break":
        this.audio.play("shield_break", 0.95);
        fx.burst(ev.x, ev.y, [255, 232, 140], 32, 240);
        fx.ring(ev.x, ev.y, 50, [255, 232, 140], 0.5);
        fx.text(ev.x, ev.y - 14, "护盾抵挡！", [255, 232, 140]);
        break;
      case "extra_life":
        this.audio.play("extra_life", 0.95);
        this.extraLifeFlash = 2.6;
        this.dom.extraLifeToast.classList.remove("hidden");
        break;
      case "fright_end":
        this.audio.stopLoop("power_loop");
        break;
      case "died":
        this.audio.stopLoop("power_loop");
        this.audio.play("death", 0.9);
        w.player.dying = true;
        w.player.deathT = 0;
        fx.burst(w.player.x, w.player.y, C.FIREFLY_GLOW, 34, 175, 1.2);
        this._setGameState("dying", C.DEATH_TIME);
        break;
      case "clear":
        this.audio.stopLoop("power_loop");
        this.audio.play("clear", 0.95);
        this._setGameState("clear", C.LEVEL_CLEAR_TIME);
        break;
    }
  }

  // ===================================================================
  // Rendering
  // ===================================================================
  _loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastFrameTs) / 1000));
    this.lastFrameTs = ts;
    this.t += dt;

    // Background sky
    this.sky.update(dt);
    this.sky.draw(this.t);

    if (this.clearConfirmTimer > 0) {
      this.clearConfirmTimer = Math.max(0, this.clearConfirmTimer - dt);
      if (this.clearConfirmTimer === 0) {
        this.dom.btnClearScores.textContent = "清空记录";
      }
    }

    if (this.activeScreen === "menu") {
      this._drawHeroFirefly();
      this._drawVisibleMiniCanvases();
    } else if (this.activeScreen === "game") {
      this._updateGame(dt);
      this._drawGame();
      this._drawVisibleMiniCanvases();
    }

    requestAnimationFrame((nextTs) => this._loop(nextTs));
  }

  _drawHeroFirefly() {
    const ctx = this.heroCtx;
    ctx.clearRect(0, 0, 540, 156);
    const a = this.t * 1.1;
    const fx = 270 + Math.sin(a) * 208;
    const fy = 46 + Math.sin(2 * a) * 20;
    const facing = Math.cos(a) > 0 ? C.RIGHT : C.LEFT;
    drawFirefly(ctx, fx, fy, facing, this.t, {
      scale: 0.9,
      glowStrength: 0.62,
      glowRadius: 38,
    });
  }

  _drawVisibleMiniCanvases() {
    for (const item of this.miniCanvases) {
      if (item.canvas.offsetParent !== null) {
        item.drawFn(item.ctx, this.t);
      }
    }
  }

  _drawWrapped(x, fn) {
    fn(0);
    if (x < T) fn(C.MAZE_W);
    else if (x > C.MAZE_W - T) fn(-C.MAZE_W);
  }

  _drawGame() {
    const w = this.world;
    if (!w || !this.renderer) return;
    const ctx = this.gameCtx;

    ctx.save();
    const isFlash = this.gameState === "clear" && Math.floor(this.stateTimer * 5) % 2 === 0;
    this.renderer.draw(ctx, this.t, isFlash, true);

    // Bonus Item
    if (w.item) {
      const blinking = w.item.timer < 3 && Math.floor(w.item.timer * 8) % 2 === 0;
      if (!blinking) {
        const bob = 2.2 * Math.sin(w.item.anim * 4);
        drawItem(ctx, w.item.kind, w.item.x, w.item.y + bob, w.item.anim, 1.0, true);
      }
    }

    // Shades
    const showShades =
      this.gameState !== "clear" &&
      this.gameState !== "over" &&
      this.gameState !== "entry" &&
      !(this.gameState === "dying" && this.stateTimer < C.DEATH_TIME - 0.5);

    if (showShades) {
      for (const s of w.shades) {
        let mode = "normal";
        let color = s.color;
        if (s.state === EATEN || s.state === ENTERING) {
          mode = "eyes";
        } else if (s.frozen > 0) {
          mode = "frozen";
          color = C.FROZEN_COLOR;
        } else if (s.frightened) {
          const flashing =
            w.frightTimer < C.FRIGHT_FLASH_TIME && Math.floor(w.frightTimer * 5) % 2 === 0;
          mode = "fright";
          color = flashing ? s.color : C.FRIGHT_COLOR;
        }
        this._drawWrapped(s.x, (dx) => {
          drawShade(ctx, s.x + dx, s.y, color, s.anim, s.phase, s.direction, mode, 1.0);
        });
      }
    }

    // Player (Firefly)
    if (this.gameState !== "over" && this.gameState !== "entry") {
      const p = w.player;
      this._drawWrapped(p.x, (dx) => {
        if (p.dying) {
          const prog = Math.min(1, p.deathT / C.DEATH_TIME);
          drawFirefly(ctx, p.x + dx, p.y, p.facing, p.anim, {
            scale: Math.max(0.05, 1 - prog),
            angleDeg: prog * 900,
            glowStrength: 0.8 * (1 - prog),
          });
        } else if (!(p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0)) {
          const power = w.frightTimer > 0;
          drawFirefly(ctx, p.x + dx, p.y, p.facing, p.anim, {
            glowStrength: power ? 0.78 : 0.54,
            glowRadius: power ? 62 : 46,
            shield: p.shield,
            wind: p.windT > 0,
          });
        }
      });
    }

    // Particles & Floating Popups
    this.effects.draw(ctx);

    // Night Mode Fog-of-War Overlay
    if (w.night) {
      const lights = [[w.player.x, w.player.y, this.lightRadius]];
      if (w.item) lights.push([w.item.x, w.item.y, T * 1.8]);
      this.nightOverlay.draw(ctx, lights);
      this.renderer.drawBerries(ctx, this.t, 0.46);
      if (showShades) {
        const thresh2 = (this.lightRadius * 0.6) ** 2;
        for (const s of w.shades) {
          const rawDx = Math.abs(s.x - w.player.x);
          const dx = Math.min(rawDx, C.MAZE_W - rawDx);
          const dy = s.y - w.player.y;
          if (dx * dx + dy * dy > thresh2) {
            drawShade(ctx, s.x, s.y, s.color, s.anim, s.phase, s.direction, "eyes", 1.0);
          }
        }
      }
    }

    // Power Berry screen flash
    if (this.screenFlash > 0) {
      const alpha = (this.screenFlash / 0.25) * 0.36;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(180, 255, 220, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, 0, C.MAZE_W, C.MAZE_H);
      ctx.restore();
    }

    ctx.restore();
  }

  _updateHud(force) {
    const w = this.world;
    if (!w) return;

    const best = Math.max(storage.bestScore(this.scores), w.score);
    this.dom.hudScore.textContent = String(w.score);
    this.dom.hudBest.textContent = String(best);
    this.dom.hudLevelName.textContent = w.maze.name;
    this.dom.hudLevelNum.textContent = `第 ${w.level} 关`;

    const pct = w.maze.totalDots > 0 ? Math.round((w.dotsEaten / w.maze.totalDots) * 100) : 100;
    this.dom.hudProgressFill.style.width = `${pct}%`;
    this.dom.hudDotsLeft.textContent = `${w.dotsEaten}/${w.maze.totalDots}`;

    const diffLabel = C.DIFFICULTIES[w.difficulty].label;
    const modeLabel = w.night ? "夜行模式" : "经典模式";
    this.dom.hudModeTag.textContent = `${diffLabel} · ${modeLabel}`;

    // Reactive frame aura
    const frozenMax = Math.max(...w.shades.map((s) => s.frozen), 0);
    this.dom.mazeFrame.classList.toggle("state-power", w.frightTimer > 0);
    this.dom.mazeFrame.classList.toggle("state-frozen", w.frightTimer <= 0 && frozenMax > 0);
    this.dom.mazeFrame.classList.toggle(
      "state-shield",
      w.frightTimer <= 0 && frozenMax <= 0 && w.player.shield
    );

    // Lives mini-canvas (redraw only when count changes or forced)
    if (force || this.lastLivesDrawn !== w.lives) {
      this.lastLivesDrawn = w.lives;
      const ctx = this.livesCtx;
      ctx.clearRect(0, 0, 160, 32);
      const count = Math.min(w.lives, C.MAX_LIVES);
      for (let i = 0; i < count; i++) {
        drawFirefly(ctx, 18 + i * 30, 16, C.RIGHT, 0.4, {
          scale: 0.62,
          glowStrength: 0.25,
          glowRadius: 16,
        });
      }
    }

    // Active buffs chips
    const buffs = [];
    if (w.frightTimer > 0) {
      const r = Math.min(1, w.frightTimer / Math.max(0.1, w.params.frightTime));
      buffs.push({ label: "强光", color: "#82ffbe", pct: r * 100 });
    }
    if (w.player.windT > 0) {
      buffs.push({ label: "疾风", color: "#82ffa0", pct: (w.player.windT / C.WIND_TIME) * 100 });
    }
    if (frozenMax > 0) {
      buffs.push({ label: "冰冻", color: "#96e4ff", pct: (frozenMax / C.FREEZE_TIME) * 100 });
    }
    if (w.player.shield) {
      buffs.push({ label: "护盾生效", color: "#ffe88c", pct: 100 });
    }
    this.dom.buffsBar.innerHTML = buffs
      .map(
        (b) => `
        <span class="buff-chip" style="--buff-color:${b.color}">
          <span>${b.label}</span>
          <span class="buff-meter"><span class="buff-meter__fill" style="width:${Math.round(b.pct)}%"></span></span>
        </span>
      `
      )
      .join("");

    // Side telemetry shades state
    if (this.dom.sideShadesList.offsetParent !== null) {
      for (const s of w.shades) {
        const badge = this.sideShadeBadges?.[s.key];
        if (!badge) continue;
        let label = w.mode === C.CHASE ? "追击中" : "巡逻中";
        let cls = "";
        if (s.state === HOUSE || s.state === LEAVING) label = "影巢待命";
        else if (s.state === EATEN || s.state === ENTERING) label = "归巢重生";
        else if (s.frozen > 0) {
          label = "已冻结";
          cls = "side-shade-state--frozen";
        } else if (s.frightened) {
          label = "惊慌逃逸";
          cls = "side-shade-state--fright";
        } else if (s.key === "ember" && w.rage) {
          label = "暴怒追击";
          cls = "side-shade-state--rage";
        }
        badge.textContent = label;
        badge.className = cls ? `side-shade-state ${cls}` : "side-shade-state";
      }

      const activeKind = w.item ? w.item.kind : null;
      for (const [kind, row] of Object.entries(this.sideItemRows || {})) {
        row.classList.toggle("is-active", kind === activeKind);
      }
    }
  }

  _updateSoundButton() {
    const on = this.settings.sound;
    this.dom.btnHudSound.innerHTML = on
      ? '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>'
      : '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
    this.dom.btnHudSound.classList.toggle("is-muted", !on);
  }

  _toggleSound() {
    this.settings.sound = !this.settings.sound;
    this.audio.setSound(this.settings.sound);
    storage.saveSettings(this.settings);
    this._updateSoundButton();
  }

  _toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  // ===================================================================
  // Event Binding (Keyboard, Mouse, Touch Swipe & D-Pad)
  // ===================================================================
  _bindEvents() {
    // Menu buttons
    this.dom.btnStart.addEventListener("click", () => {
      this.audio.play("menu_select", 0.75);
      this.startGame();
    });
    this.dom.btnSettings.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.openModal("settings");
    });
    this.dom.btnScores.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.openModal("scores");
    });
    this.dom.btnHelp.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.openModal("help");
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.audio.play("menu_select", 0.6);
        this.closeModal();
      });
    });
    for (const modal of [this.dom.screenSettings, this.dom.screenScores, this.dom.screenHelp]) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) {
          this.audio.play("menu_select", 0.5);
          this.closeModal();
        }
      });
    }

    // Settings controls
    document.querySelectorAll(".segmented").forEach((group) => {
      group.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-val]");
        if (!btn) return;
        const key = group.dataset.setting;
        const raw = btn.dataset.val;
        if (key === "night_mode") this.settings.night_mode = raw === "true";
        else if (key === "start_level") this.settings.start_level = Number(raw);
        else this.settings[key] = raw;

        this.audio.play("menu_move", 0.6);
        storage.saveSettings(this.settings);
        this._syncSettingsUI();
        this._syncMenuStatus();
        if (key === "start_level") {
          this._applyTheme(LEVEL_META[this.settings.start_level - 1]?.theme || "forest");
        }
      });
    });

    this.dom.toggleSound.addEventListener("change", (e) => {
      this.settings.sound = e.target.checked;
      this.audio.setSound(this.settings.sound);
      storage.saveSettings(this.settings);
      if (this.settings.sound) this.audio.play("menu_move", 0.6);
    });

    this.dom.toggleAmbient.addEventListener("change", (e) => {
      this.settings.ambient = e.target.checked;
      this.audio.setAmbient(this.settings.ambient);
      storage.saveSettings(this.settings);
      this.audio.play("menu_move", 0.55);
    });

    // Help tabs
    document.querySelectorAll(".help-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        const idx = tab.dataset.helpTab;
        document.querySelectorAll(".help-tab").forEach((t) => t.classList.toggle("active", t === tab));
        document.querySelectorAll(".help-page").forEach((p) => {
          p.classList.toggle("active", p.dataset.helpPage === idx);
        });
        this.audio.play("menu_move", 0.5);
      });
    });

    // Clear leaderboard (safe 2-click confirmation)
    this.dom.btnClearScores.addEventListener("click", () => {
      if (!this.scores.length) return;
      if (this.clearConfirmTimer <= 0) {
        this.clearConfirmTimer = 4.0;
        this.dom.btnClearScores.textContent = "再次点击确认清空";
        return;
      }
      this.scores = [];
      storage.clearHighscores();
      this.clearConfirmTimer = 0;
      this.dom.btnClearScores.textContent = "清空记录";
      this._renderScoresTable();
      this._syncMenuStatus();
    });

    // HUD tools
    this.dom.btnHudSound.addEventListener("click", () => this._toggleSound());
    this.dom.btnHudPause.addEventListener("click", () => {
      if (this.gameState === "paused") this.resumeGame();
      else this.pauseGame();
    });
    this.dom.btnHudFullscreen.addEventListener("click", () => this._toggleFullscreen());

    // Pause overlay buttons
    this.dom.btnResume.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.resumeGame();
    });
    this.dom.btnRestart.addEventListener("click", () => {
      this.audio.play("menu_select", 0.7);
      this.startGame();
    });
    this.dom.btnPauseMenu.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.leaveGameToMenu();
    });

    // Entry overlay
    this.dom.entryForm.addEventListener("submit", (e) => {
      e.preventDefault();
      this._confirmHighscoreEntry(false);
    });
    this.dom.btnEntrySkip.addEventListener("click", () => this._confirmHighscoreEntry(true));

    // Game over buttons
    this.dom.btnOverAgain.addEventListener("click", () => {
      this.audio.play("menu_select", 0.75);
      this.startGame();
    });
    this.dom.btnOverShare.addEventListener("click", () => this._copyShareText());
    this.dom.btnOverScores.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.leaveGameToMenu();
      this.openModal("scores", this.lastRank);
    });
    this.dom.btnOverMenu.addEventListener("click", () => {
      this.audio.play("menu_select", 0.65);
      this.leaveGameToMenu();
    });

    // Touch D-Pad
    this.dom.touchControls.querySelectorAll(".dpad-btn").forEach((btn) => {
      const handleDir = (e) => {
        e.preventDefault();
        const d = DIR_MAP[btn.dataset.dir];
        if (d && this.world && (this.gameState === "ready" || this.gameState === "playing")) {
          this.world.player.setDesired(d);
        }
      };
      btn.addEventListener("pointerdown", handleDir);
    });

    // Touch swipe on canvas
    let touchStartX = 0;
    let touchStartY = 0;
    this.dom.gameCanvas.addEventListener(
      "touchstart",
      (e) => {
        if (!e.touches.length) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    this.dom.gameCanvas.addEventListener(
      "touchmove",
      (e) => {
        if (!e.touches.length || !this.world) return;
        const dx = e.touches[0].clientX - touchStartX;
        const dy = e.touches[0].clientY - touchStartY;
        if (Math.hypot(dx, dy) < 22) return;
        const dir =
          Math.abs(dx) > Math.abs(dy)
            ? dx > 0
              ? C.RIGHT
              : C.LEFT
            : dy > 0
              ? C.DOWN
              : C.UP;
        if (this.gameState === "ready" || this.gameState === "playing") {
          this.world.player.setDesired(dir);
        }
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );

    // Keyboard controls
    window.addEventListener("keydown", (e) => this._onKeyDown(e));

    // Auto-pause when tab loses visibility or window blurs
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.activeScreen === "game") {
        this.pauseGame();
      }
    });
    window.addEventListener("blur", () => {
      if (this.activeScreen === "game") {
        this.pauseGame();
      }
    });
  }

  _onKeyDown(e) {
    // Allow normal typing when entering high score name
    if (this.gameState === "entry") {
      if (e.key === "Escape") {
        e.preventDefault();
        this._confirmHighscoreEntry(true);
      }
      return;
    }

    if (this.activeModal) {
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeModal();
      }
      return;
    }

    if (this.activeScreen === "menu") {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.audio.play("menu_select", 0.75);
        this.startGame();
      }
      return;
    }

    if (this.activeScreen === "game") {
      if (this.gameState === "paused") {
        if (e.key === "p" || e.key === "P" || e.key === "Escape") {
          e.preventDefault();
          this.resumeGame();
        } else if (e.key === "q" || e.key === "Q") {
          e.preventDefault();
          this.leaveGameToMenu();
        }
        return;
      }

      if (this.gameState === "over") {
        if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          this.startGame();
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.leaveGameToMenu();
        }
        return;
      }

      const dir = KEY_DIRS[e.code] || KEY_DIRS[e.key];
      if (dir && (this.gameState === "ready" || this.gameState === "playing")) {
        e.preventDefault();
        this.world.player.setDesired(dir);
        return;
      }

      if ((e.key === "p" || e.key === "P" || e.key === "Escape") && (this.gameState === "ready" || this.gameState === "playing")) {
        e.preventDefault();
        this.pauseGame();
        return;
      }

      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        this._toggleSound();
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        this._toggleFullscreen();
      }
    }
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.__fireflyApp = new FireflyApp();
});
