// Visual effects layer: bioluminescent particles, rings, and floating score popups

class Particle {
  constructor(x, y, vx, vy, life, color, size, gravity = 0) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.color = color;
    this.size = size;
    this.gravity = gravity;
  }

  update(dt) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vy += this.gravity * dt;
    const damp = Math.pow(0.96, dt * 60);
    this.vx *= damp;
    this.vy *= damp;
    this.life -= dt;
    return this.life > 0;
  }

  draw(ctx) {
    const k = Math.max(0, this.life / this.maxLife);
    const [r, g, b] = this.color;
    const rad = Math.max(0.8, this.size * (0.35 + 0.65 * k));
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(k * 0.92).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(this.x, this.y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

class ShockRing {
  constructor(x, y, maxR, color, life = 0.42) {
    this.x = x;
    this.y = y;
    this.maxR = maxR;
    this.color = color;
    this.life = life;
    this.maxLife = life;
  }

  update(dt) {
    this.life -= dt;
    return this.life > 0;
  }

  draw(ctx) {
    const p = 1 - Math.max(0, this.life / this.maxLife);
    const ease = 1 - (1 - p) * (1 - p);
    const r = 4 + this.maxR * ease;
    const alpha = (1 - p) * 0.65;
    const [cr, cg, cb] = this.color;
    ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(1, 3 * (1 - p));
    ctx.beginPath();
    ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

class FloatingText {
  constructor(x, y, text, color, life = 1.05) {
    this.x = x;
    this.y = y;
    this.text = text;
    this.color = color;
    this.life = life;
    this.maxLife = life;
  }

  update(dt) {
    this.y -= 30 * dt;
    this.life -= dt;
    return this.life > 0;
  }

  draw(ctx) {
    const k = Math.max(0, this.life / this.maxLife);
    const alpha = Math.min(1, k * 1.6);
    const pop = k > 0.85 ? 1 + ((k - 0.85) / 0.15) * 0.22 : 1;
    const [r, g, b] = this.color;
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.scale(pop, pop);
    ctx.font = '700 16px "Microsoft YaHei UI", "PingFang SC", "Noto Sans SC", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = `rgba(4, 8, 18, ${(alpha * 0.85).toFixed(3)})`;
    ctx.fillText(this.text, 1.5, 1.8);
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    ctx.fillText(this.text, 0, 0);
    ctx.restore();
  }
}

export class EffectLayer {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.texts = [];
  }

  clear() {
    this.particles.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
  }

  burst(x, y, color, count = 16, speed = 150, life = 0.72, size = 3.2, gravity = 0) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (0.28 + Math.random() * 0.72) * speed;
      this.particles.push(
        new Particle(
          x,
          y,
          Math.cos(a) * v,
          Math.sin(a) * v,
          (0.5 + Math.random() * 0.5) * life,
          color,
          size * (0.7 + Math.random() * 0.5),
          gravity
        )
      );
    }
  }

  ring(x, y, maxR, color, life = 0.42) {
    this.rings.push(new ShockRing(x, y, maxR, color, life));
  }

  sparkle(x, y, color) {
    this.burst(x, y, color, 4, 65, 0.36, 2.2);
  }

  trail(x, y, color) {
    this.particles.push(
      new Particle(
        x + (Math.random() - 0.5) * 8,
        y + (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        0.34,
        color,
        2.3
      )
    );
  }

  text(x, y, text, color) {
    this.texts.push(new FloatingText(x, y, text, color));
  }

  update(dt) {
    this.particles = this.particles.filter((p) => p.update(dt));
    this.rings = this.rings.filter((r) => r.update(dt));
    this.texts = this.texts.filter((t) => t.update(dt));
  }

  draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const r of this.rings) r.draw(ctx);
    for (const p of this.particles) p.draw(ctx);
    ctx.restore();
    for (const t of this.texts) t.draw(ctx);
  }
}
