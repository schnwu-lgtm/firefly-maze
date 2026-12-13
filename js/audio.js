// Web Audio manager loading original 22 .wav assets with graceful Web Audio synth fallback

const DEW_SEQUENCE = [0, 1, 2, 3, 4, 3, 2, 1];
const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0];

const SOUND_NAMES = [
  "ambient",
  "berry",
  "clear",
  "death",
  "dew_0",
  "dew_1",
  "dew_2",
  "dew_3",
  "dew_4",
  "dispel",
  "extra_life",
  "freeze",
  "gameover",
  "item_spawn",
  "menu_move",
  "menu_select",
  "nectar",
  "power_loop",
  "shield_break",
  "shield_get",
  "start",
  "wind",
];

export class AudioEngine {
  constructor(soundOn = true, ambientOn = true) {
    this.soundOn = soundOn;
    this.ambientOn = ambientOn;
    this.ctx = null;
    this.buffers = new Map();
    this.loops = new Map(); // name -> { source, gain }
    this.pendingLoops = new Map(); // name -> volume (queued before unlock/load)
    this.dewIndex = 0;
    this.loadingStarted = false;
    this.paused = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    }
    if (this.ctx.state === "suspended" && !this.paused) {
      this.ctx.resume().catch(() => {});
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      this._preloadAll();
    }
  }

  async _preloadAll() {
    if (!this.ctx) return;
    await Promise.all(
      SOUND_NAMES.map(async (name) => {
        try {
          const res = await fetch(`assets/sounds/${name}.wav`);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          const buf = await this.ctx.decodeAudioData(arr);
          this.buffers.set(name, buf);
          if (this.pendingLoops.has(name)) {
            const vol = this.pendingLoops.get(name);
            this.pendingLoops.delete(name);
            this.startLoop(name, vol);
          }
        } catch {
          // Silently fall back to procedural synth for missing/CORS-blocked wavs
        }
      })
    );
  }

  play(name, volume = 1.0) {
    if (!this.soundOn) return;
    this.unlock();
    if (!this.ctx || this.paused) return;

    const buf = this.buffers.get(name);
    if (buf) {
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buf;
      gain.gain.value = volume;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);
      return;
    }
    this._synthFallback(name, volume);
  }

  playDew() {
    const note = DEW_SEQUENCE[this.dewIndex % DEW_SEQUENCE.length];
    this.dewIndex += 1;
    this.play(`dew_${note}`, 0.52);
  }

  startLoop(name, volume = 0.4) {
    if (name === "ambient" && !this.ambientOn) return;
    if (name !== "ambient" && !this.soundOn) return;
    if (this.loops.has(name)) return;

    this.unlock();
    if (!this.ctx) return;

    const buf = this.buffers.get(name);
    if (!buf) {
      this.pendingLoops.set(name, volume);
      return;
    }

    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buf;
    src.loop = true;
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(0);
    this.loops.set(name, { source: src, gain });
  }

  stopLoop(name) {
    this.pendingLoops.delete(name);
    const entry = this.loops.get(name);
    if (entry) {
      try {
        entry.source.stop();
      } catch {}
      this.loops.delete(name);
    }
  }

  stopAll() {
    this.pendingLoops.clear();
    for (const name of [...this.loops.keys()]) {
      this.stopLoop(name);
    }
  }

  pause() {
    this.paused = true;
    if (this.ctx && this.ctx.state === "running") {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    this.paused = false;
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  setSound(on) {
    this.soundOn = Boolean(on);
    if (!this.soundOn) {
      for (const name of [...this.loops.keys()]) {
        if (name !== "ambient") this.stopLoop(name);
      }
      for (const name of [...this.pendingLoops.keys()]) {
        if (name !== "ambient") this.pendingLoops.delete(name);
      }
    }
  }

  setAmbient(on) {
    this.ambientOn = Boolean(on);
    if (!this.ambientOn) {
      this.stopLoop("ambient");
    }
  }

  _synthFallback(name, volume) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.connect(gain);
    gain.connect(this.ctx.destination);

    let freq = 620;
    let dur = 0.09;
    let type = "sine";

    if (name.startsWith("dew_")) {
      const idx = Number(name.slice(4)) || 0;
      freq = PENTATONIC_HZ[idx % PENTATONIC_HZ.length];
      dur = 0.08;
    } else if (name === "berry") {
      freq = 540;
      dur = 0.25;
      type = "triangle";
      osc.frequency.exponentialRampToValueAtTime(980, now + dur);
    } else if (name === "dispel") {
      freq = 440;
      dur = 0.22;
      type = "triangle";
      osc.frequency.exponentialRampToValueAtTime(1120, now + dur);
    } else if (name === "death" || name === "gameover") {
      freq = 360;
      dur = 0.4;
      type = "sawtooth";
      osc.frequency.exponentialRampToValueAtTime(110, now + dur);
    } else if (name === "menu_move") {
      freq = 660;
      dur = 0.05;
    } else if (name === "menu_select") {
      freq = 820;
      dur = 0.1;
    } else if (name === "clear" || name === "extra_life" || name === "start") {
      freq = 660;
      dur = 0.28;
      osc.frequency.exponentialRampToValueAtTime(990, now + dur);
    }

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(Math.max(0.001, volume * 0.2), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }
}
