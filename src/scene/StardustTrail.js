import { rgba } from '../utils/math.js';

/**
 * 指尖星尘：2D 叠加 canvas，跟随光标 / 手指留下逐渐消散的金色星尘。
 * 使用独立 2D 层，避免昂贵的 3D 粒子回读，也方便在手机上获得细腻的拖尾。
 */
export class StardustTrail {
  constructor(canvas, theme) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.theme = theme;
    this.colors = this._colors(theme.current);
    this.particles = [];
    this.max = 260;
    this.last = null;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  _colors(palette) {
    return [palette.primary, palette.warm, palette.moon, palette.primaryDeep];
  }

  setTheme(palette) {
    this.colors = this._colors(palette);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = this.width + 'px';
    this.canvas.style.height = this.height + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** 指针移动时调用（x,y 为 CSS 像素） */
  move(x, y) {
    if (this.last) {
      const dx = x - this.last.x;
      const dy = y - this.last.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 3) return;
      const n = Math.min(5, Math.max(1, Math.round(dist / 10)));
      for (let i = 0; i < n; i++) {
        const t = i / n;
        this._spawn(x - dx * t, y - dy * t, -dx * 0.06 + (Math.random() - 0.5), -dy * 0.06 + (Math.random() - 0.5));
      }
    } else {
      this._spawn(x, y, 0, 0);
    }
    this.last = { x, y };
  }

  /** 点击时的小爆发 */
  burst(x, y, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.4 + Math.random() * 1.2;
      this._spawn(x, y, Math.cos(a) * s, Math.sin(a) * s);
    }
  }

  _spawn(x, y, vx, vy) {
    if (this.particles.length >= this.max) this.particles.shift();
    this.particles.push({
      x,
      y,
      vx,
      vy,
      age: 0,
      life: 0.7 + Math.random() * 0.9,
      size: 0.7 + Math.random() * 1.7,
      color: this.colors[Math.floor(Math.random() * this.colors.length)],
      star: Math.random() < 0.28,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 2,
    });
  }

  /** 指针离开 / 抬起 */
  reset() {
    this.last = null;
  }

  update(dt) {
    const ctx = this.ctx;
    if (!this.particles.length && this._cleared) return;
    ctx.clearRect(0, 0, this.width, this.height);
    if (!this.particles.length) {
      this._cleared = true;
      return;
    }
    this._cleared = false;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt * 24;
      p.y += p.vy * dt * 24 - 0.12 * dt * 24;
      p.vx *= Math.exp(-dt * 3);
      p.vy *= Math.exp(-dt * 3);
      p.vy -= dt * 0.35; // 星尘轻轻上浮
      p.rot += p.spin * dt;
      const k = p.age / p.life;
      const fade = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
      const alpha = Math.max(0, fade) * 0.85;
      const s = p.size * (0.6 + 0.6 * Math.sin(Math.min(1, k * 1.5) * Math.PI * 0.5));
      // 外圈柔光
      const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 5.5);
      grad.addColorStop(0, rgba(p.color, alpha * 0.8));
      grad.addColorStop(0.35, rgba(p.color, alpha * 0.25));
      grad.addColorStop(1, rgba(p.color, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s * 5.5, 0, Math.PI * 2);
      ctx.fill();
      // 核心亮点
      ctx.fillStyle = rgba('#ffffff', Math.min(1, alpha * 1.15));
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.35, s * 0.55), 0, Math.PI * 2);
      ctx.fill();
      if (p.star) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.strokeStyle = rgba(p.color, alpha * 0.9);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-s * 3.2, 0);
        ctx.lineTo(s * 3.2, 0);
        ctx.moveTo(0, -s * 3.2);
        ctx.lineTo(0, s * 3.2);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
  }
}
