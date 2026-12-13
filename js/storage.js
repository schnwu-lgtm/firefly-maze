// Browser localStorage persistence for Settings & Top-10 Leaderboard
import * as C from "./config.js";
import { LEVEL_META } from "./levels.js";

const SETTINGS_KEY = "firefly_maze_settings_v1";
const SCORES_KEY = "firefly_maze_highscores_v1";
const LAST_NAME_KEY = "firefly_maze_last_name_v1";

export const MAX_SCORES = 10;

export const DEFAULT_SETTINGS = {
  difficulty: "normal",
  night_mode: false,
  sound: true,
  ambient: true,
  start_level: 1,
};

export function loadSettings() {
  const settings = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return settings;
    const data = JSON.parse(raw);
    if (data && typeof data === "object") {
      if (C.DIFFICULTIES[data.difficulty]) settings.difficulty = data.difficulty;
      for (const k of ["night_mode", "sound", "ambient"]) {
        if (typeof data[k] === "boolean") settings[k] = data[k];
      }
      if (
        Number.isInteger(data.start_level) &&
        data.start_level >= 1 &&
        data.start_level <= LEVEL_META.length
      ) {
        settings.start_level = data.start_level;
      }
    }
  } catch {}
  return settings;
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

export function loadLastName() {
  try {
    return (localStorage.getItem(LAST_NAME_KEY) || "").slice(0, 10);
  } catch {
    return "";
  }
}

export function saveLastName(name) {
  try {
    localStorage.setItem(LAST_NAME_KEY, String(name || "").slice(0, 10));
  } catch {}
}

function formatDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function loadHighscores() {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (e) =>
          e &&
          typeof e === "object" &&
          typeof e.name === "string" &&
          typeof e.score === "number" &&
          Number.isFinite(e.score) &&
          e.score >= 0
      )
      .map((e) => ({
        name: e.name.slice(0, 12) || "无名萤火",
        score: Math.floor(e.score),
        level: Number.isInteger(e.level) && e.level > 0 ? e.level : 1,
        difficulty: C.DIFFICULTIES[e.difficulty] ? e.difficulty : "normal",
        night: Boolean(e.night),
        date: String(e.date || ""),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_SCORES);
  } catch {
    return [];
  }
}

export function saveHighscores(scores) {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(scores.slice(0, MAX_SCORES)));
  } catch {}
}

export function clearHighscores() {
  try {
    localStorage.removeItem(SCORES_KEY);
  } catch {}
}

export function qualifies(scores, score) {
  if (score <= 0) return false;
  return scores.length < MAX_SCORES || score > scores[scores.length - 1].score;
}

export function insertScore(scores, name, score, level, difficulty, night) {
  const entry = {
    name: (String(name || "").trim() || "无名萤火").slice(0, 12),
    score: Math.floor(score),
    level,
    difficulty,
    night: Boolean(night),
    date: formatDate(),
  };
  let index = scores.length;
  for (let i = 0; i < scores.length; i++) {
    if (entry.score > scores[i].score) {
      index = i;
      break;
    }
  }
  scores.splice(index, 0, entry);
  if (scores.length > MAX_SCORES) scores.length = MAX_SCORES;
  return index < MAX_SCORES ? index : -1;
}

export function bestScore(scores) {
  return scores.length ? scores[0].score : 0;
}
