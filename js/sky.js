// Full-viewport ambient summer night sky backdrop (stars, fireflies, grass silhouettes)
import * as C from "./config.js";
import { drawGlow, mix, rgb } from "./render.js";

export class AmbientSky {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.w = 0;
    this.h = 0;
    this.stars = [];
    this.flies = [];
    this.grass = [];
    this.themeKey = "forest";
    this.resize();
  }

  setTheme(themeKey) {
    if (C.THEMES[themeKey]) {
      this.themeKey = themeKey;
    }
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const starCount = Math.min(130, Math.floor((this.w * this.h) / 11000));
    this.stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h * 0.78,
      r: 0.7 + Math.random() * 1.4,
      p: Math.random() * Math.PI * 2,
      sp: 0.8 + Math.random() * 1.6,
    }));

    const flyCount = Math.min(34, Math.max(16, Math.floor(this.w / 48)));
    this.flies = Array.from({ length: flyCount }, () => ({
      x: Math.random() * this.w,
      y: this.h * 0.16 + Math.random() * this.h * 0.8,
      a: Math.random() * Math.PI * 2,
      s: 12 + Math.random() * 24,
      p: Math.random() * Math.PI * 2,
      r: 1.5 + Math.random() * 1.6,
    }));

    const bladeCount = Math.ceil(this.w / 10);
    this.grass = Array.from({ length: bladeCount }, (_, i) => ({
      x: i * 10 + (Math.random() - 0.5) * 8,
      h: 24 + Math.random() * 78,
      lean: (Math.random() - 0.5) * 26,
      alt: i % 2 === 0,
    }));
  }

  update(dt) {
    for (const f of this.flies) {
      f.a += (Math.random() - 0.5) * 3.4 * dt;
      f.x = (f.x + Math.cos(f.a) * f.s * dt + this.w) % this.w;
      f.y += Math.sin(f.a) * f.s * dt;
      if (f.y < this.h * 0.12) f.a = Math.abs(f.a);
      if (f.y > this.h - 14) f.a = -Math.abs(f.a);
    }
  }

  draw(t) {
    const ctx = this.ctx;
    const { w, h } = this;
    const th = C.THEMES[this.themeKey] || C.THEMES.forest;

    // Deep atmospheric vertical sky gradient harmonized with theme
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#040716");
    grad.addColorStop(0.55, th.cssBgA);
    grad.addColorStop(1, th.cssBgB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle moonlit mist glow behind center
    const mist = ctx.createRadialGradient(w * 0.5, h * 0.42, 40, w * 0.5, h * 0.48, Math.max(w, h) * 0.58);
    mist.addColorStop(0, rgb(th.edge, 0.08));
    mist.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, w, h);

    // Twinkling stars
    for (const s of this.stars) {
      const b = 0.32 + 0.58 * (0.5 + 0.5 * Math.sin(t * s.sp + s.p));
      ctx.fillStyle = `rgba(218, 232, 255, ${b.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Grass silhouettes along bottom
    for (const g of this.grass) {
      const sway = Math.sin(t * 1.1 + g.x * 0.02) * 5;
      ctx.fillStyle = g.alt ? "rgba(3, 12, 12, 0.78)" : "rgba(5, 19, 17, 0.78)";
      ctx.beginPath();
      ctx.moveTo(g.x - 5, h);
      ctx.lineTo(g.x + g.lean + sway, h - g.h);
      ctx.lineTo(g.x + 5, h);
      ctx.closePath();
      ctx.fill();
    }

    // Wandering summer-night fireflies
    for (const f of this.flies) {
      const k = 0.5 + 0.5 * Math.sin(t * 2.1 + f.p);
      if (k > 0.14) {
        drawGlow(ctx, f.x, f.y, 16 * k + 4, C.FIREFLY_GLOW, 0.65 * k);
        ctx.fillStyle = rgb(mix([70, 72, 26], [255, 252, 192], k));
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
