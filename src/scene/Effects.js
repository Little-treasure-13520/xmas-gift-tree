import * as THREE from 'three';
import { gsap } from 'gsap';
import { clamp } from '../utils/math.js';

/**
 * 瞬时特效：
 * - 星尘粒子池：礼花 / 星光雨 / 点击装饰球的微型星爆
 * - 波纹扩散环：点击装饰球 / 树顶星绽放的光波
 */
export class Effects {
  constructor({ scene, quality, theme, pointerCamera }) {
    this.scene = scene;
    this.quality = quality;
    this.theme = theme;
    this.camera = pointerCamera;
    this.group = new THREE.Group();
    this.group.name = 'effects';
    scene.add(this.group);
    this.palette = theme.cssPalette();
    this.poolSize = this.quality.tier === 'high' ? 5200 : this.quality.tier === 'medium' ? 3200 : 1800;
    this._rainQueue = [];
    this._burstQueue = [];
    this.enabled = true;
    this._buildParticles();
    this._buildRings();
    this.applyTheme(theme.current);
  }

  _buildParticles() {
    const N = this.poolSize;
    this.positions = new Float32Array(N * 3);
    this.colors = new Float32Array(N * 3);
    this.sizes = new Float32Array(N);
    this.alphas = new Float32Array(N);
    this.particles = new Array(N);
    for (let i = 0; i < N; i++) {
      this.particles[i] = {
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        gravity: 1.5,
        drag: 1.3,
        size: 1,
        color: new THREE.Color('#ffd700'),
        twinkle: 0.5,
        phase: 0,
        floor: false,
      };
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uPixelRatio: { value: 1 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(2.0, -mv.z);
          gl_PointSize = aSize * uPixelRatio * (48.0 / dist) * (0.6 + aAlpha * 0.7);
          vColor = aColor;
          vAlpha = aAlpha;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.2);
          float core = smoothstep(0.38, 0.0, d);
          float alpha = (glow * 0.6 + core * 0.9) * vAlpha;
          gl_FragColor = vec4(vColor * 1.5, alpha);
        }
      `,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    this.group.add(this.points);
    this._cursor = 0;
  }

  _buildRings() {
    this.ringGeo = new THREE.RingGeometry(0.94, 1.0, 94);
    this.rings = [];
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ffd700'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 10;
      this.group.add(mesh);
      this.rings.push(mesh);
    }
  }

  applyTheme(palette) {
    this.palette = { ...this.palette, ...palette };
    this.themeColors = palette;
  }

  _nextParticle() {
    // 找一个未激活的粒子；池满则覆盖最旧的（游标循环）
    for (let k = 0; k < 30; k++) {
      const p = this.particles[this._cursor];
      this._cursor = (this._cursor + 1) % this.poolSize;
      if (!p.active) return p;
    }
    return null;
  }

  _pickFireworkColor(themeColors) {
    const names = ['primary', 'warm', 'wine', 'moon', 'crystal', 'primaryDeep'];
    const weights = [0.32, 0.24, 0.12, 0.14, 0.1, 0.08];
    let r = Math.random();
    for (let i = 0; i < names.length; i++) {
      r -= weights[i];
      if (r <= 0) return themeColors[names[i]] || '#ffd700';
    }
    return themeColors.primary;
  }

  /** 礼花绽放 */
  firework(position = null, options = {}) {
    const themeColors = this.theme.cssPalette();
    const {
      count = this.quality.tier === 'low' ? 90 : 170,
      speed = 10,
      size = 1.0,
      color = null,
      gravity = 1.2,
      life = 1.9,
      ring = true,
      onBurst,
    } = options;
    const cx = position ? position.x : (Math.random() - 0.5) * 22;
    const cy = position ? position.y : 11.5 + Math.random() * 6;
    const cz = position ? position.z : -8 + Math.random() * 9;
    const mainColor = color || this._pickFireworkColor(themeColors);
    for (let i = 0; i < count; i++) {
      const p = this._nextParticle();
      if (!p) break;
      const dir = new THREE.Vector3().randomDirection();
      const sp = speed * (0.22 + 0.78 * Math.pow(Math.random(), 0.55));
      p.active = true;
      p.x = cx + dir.x * 0.1;
      p.y = cy + dir.y * 0.1;
      p.z = cz + dir.z * 0.1;
      p.vx = dir.x * sp;
      p.vy = dir.y * sp;
      p.vz = dir.z * sp;
      p.age = 0;
      p.life = life * (0.55 + Math.random() * 0.5);
      p.gravity = gravity;
      p.drag = 1.35;
      p.size = size * (0.65 + Math.random() * 1.15);
      p.phase = Math.random() * Math.PI * 2;
      p.twinkle = Math.random();
      const c = Math.random();
      const hex = c < 0.68 ? mainColor : this._pickFireworkColor(themeColors);
      p.color.set(hex);
      // 中心闪白
      if (i < 20) p.color.lerp(new THREE.Color('#ffffff'), 0.65);
      p.floor = false;
    }
    if (ring) {
      this.ripple(new THREE.Vector3(cx, cy, cz), {
        color: mainColor,
        startRadius: 0.2,
        endRadius: 3.2,
        duration: 1.1,
        opacity: 0.55,
        horizontal: false,
        billboard: true,
      });
    }
    if (onBurst) onBurst(mainColor);
  }

  /** 点击装饰球：金色波纹 + 小型星爆 */
  ornamentBurst(worldPoint, color = null) {
    const themeColors = this.theme.cssPalette();
    const mainColor = color || themeColors.primary;
    this.ripple(worldPoint, {
      color: mainColor,
      startRadius: 0.12,
      endRadius: 1.15,
      duration: 0.95,
      opacity: 0.85,
      billboard: true,
    });
    this.ripple(worldPoint, {
      color: themeColors.warm,
      startRadius: 0.05,
      endRadius: 0.7,
      duration: 0.75,
      opacity: 0.6,
      billboard: true,
      delay: 0.08,
    });
    for (let i = 0; i < 46; i++) {
      const p = this._nextParticle();
      if (!p) break;
      const dir = new THREE.Vector3().randomDirection();
      const sp = 1.4 + Math.random() * 3.2;
      p.active = true;
      p.x = worldPoint.x;
      p.y = worldPoint.y;
      p.z = worldPoint.z;
      p.vx = dir.x * sp;
      p.vy = dir.y * sp + 0.5;
      p.vz = dir.z * sp;
      p.age = 0;
      p.life = 0.65 + Math.random() * 0.8;
      p.gravity = 1.1;
      p.drag = 1.8;
      p.size = 0.5 + Math.random() * 1.2;
      p.phase = Math.random() * 6.28;
      p.twinkle = Math.random();
      p.color.set(Math.random() < 0.5 ? mainColor : themeColors.moon);
      p.floor = false;
    }
  }

  /** 点击树顶星：金色烟花 + 星光雨 */
  starCelebration(origin = new THREE.Vector3(0, 9.6, 0), { fireworks = 5, rain = 180 } = {}) {
    const themeColors = this.theme.cssPalette();
    for (let i = 0; i < fireworks; i++) {
      this._burstQueue.push({
        time: i * 0.28,
        fn: () =>
          this.firework(
            new THREE.Vector3((Math.random() - 0.5) * 16, 12 + Math.random() * 5, -6 + Math.random() * 6),
            { count: this.quality.tier === 'low' ? 80 : 150, speed: 9 + Math.random() * 3, color: i % 2 ? themeColors.primary : themeColors.warm }
          ),
      });
    }
    // 树顶星本身炸开一圈金色星尘
    for (let i = 0; i < 120; i++) {
      const p = this._nextParticle();
      if (!p) break;
      const dir = new THREE.Vector3().randomDirection();
      const sp = 3 + Math.random() * 7;
      p.active = true;
      p.x = origin.x;
      p.y = origin.y;
      p.z = origin.z;
      p.vx = dir.x * sp;
      p.vy = dir.y * sp;
      p.vz = dir.z * sp;
      p.age = 0;
      p.life = 1.0 + Math.random() * 1.2;
      p.gravity = 1.3;
      p.drag = 1.4;
      p.size = 0.8 + Math.random() * 1.6;
      p.phase = Math.random() * 6.28;
      p.twinkle = Math.random();
      p.color.set(Math.random() < 0.5 ? themeColors.primary : themeColors.moon);
      p.floor = false;
    }
    this.starRain(rain, 3.4);
  }

  /** 从天空落下的星光雨 */
  starRain(count = 160, duration = 3) {
    this._rainQueue.push({ count, duration, elapsed: 0, spawned: 0 });
  }

  /** 点击树顶星 / 结局：扩散光波 */
  shockwave(origin, { color = null, maxRadius = 22, duration = 2.4, rings = 3 } = {}) {
    const themeColors = this.theme.cssPalette();
    const c = color || themeColors.warm;
    for (let i = 0; i < rings; i++) {
      this.ripple(origin, {
        color: i === 0 ? '#ffffff' : c,
        startRadius: 0.4,
        endRadius: maxRadius * (1 - i * 0.14),
        duration: duration * (1 - i * 0.12),
        opacity: 0.75 - i * 0.16,
        horizontal: true,
        delay: i * 0.18,
      });
    }
  }

  /** 通用扩散环 */
  ripple(position, opts = {}) {
    const {
      color = '#ffd700',
      startRadius = 0.2,
      endRadius = 2,
      duration = 1,
      opacity = 0.8,
      horizontal = false,
      billboard = false,
      delay = 0,
    } = opts;
    const ring = this.rings.find((r) => !r.userData.busy);
    if (!ring) return;
    ring.userData.busy = true;
    ring.visible = true;
    ring.position.copy(position);
    ring.material.color.set(color);
    ring.material.opacity = 0;
    const state = { scale: startRadius, opacity };
    const apply = () => {
      ring.scale.setScalar(state.scale);
      ring.material.opacity = state.opacity;
    };
    if (horizontal) {
      ring.rotation.set(-Math.PI / 2, 0, 0);
    } else if (billboard) {
      ring.quaternion.copy(this.camera.quaternion);
    }
    ring.scale.setScalar(startRadius);
    const tl = gsap.timeline({
      delay,
      onComplete: () => {
        ring.visible = false;
        ring.userData.busy = false;
      },
    });
    tl.to(state, { scale: endRadius, duration, ease: 'power2.out', onUpdate: apply }, 0)
      .to(state, { opacity: 0, duration: duration * 0.92, ease: 'power1.in', onUpdate: apply }, duration * 0.08);
  }

  update(dt, time) {
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.mat.uniforms.uPixelRatio.value = pr;
    this.mat.uniforms.uTime.value = time;

    // 延迟触发的礼花队列（用真实时间）
    if (this._burstQueue.length) {
      for (let i = this._burstQueue.length - 1; i >= 0; i--) {
        const q = this._burstQueue[i];
        q.time -= dt;
        if (q.time <= 0) {
          q.fn();
          this._burstQueue.splice(i, 1);
        }
      }
    }
    // 星光雨
    for (let qi = this._rainQueue.length - 1; qi >= 0; qi--) {
      const q = this._rainQueue[qi];
      q.elapsed += dt;
      const target = Math.min(q.count, Math.floor((q.elapsed / q.duration) * q.count));
      while (q.spawned < target) {
        q.spawned++;
        const p = this._nextParticle();
        if (!p) break;
        const themeColors = this.theme.cssPalette();
        const x = (Math.random() - 0.5) * 20;
        const y = 13 + Math.random() * 9;
        const z = -7 + Math.random() * 14;
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = (Math.random() - 0.5) * 0.8;
        p.vy = -(1.6 + Math.random() * 2.4);
        p.vz = (Math.random() - 0.5) * 0.6;
        p.age = 0;
        p.life = 2.2 + Math.random() * 2.2;
        p.gravity = 0.35;
        p.drag = 0.4;
        p.size = 0.7 + Math.random() * 1.5;
        p.phase = Math.random() * 6.28;
        p.twinkle = Math.random();
        p.color.set(
          Math.random() < 0.55
            ? themeColors.primary
            : Math.random() < 0.5
              ? themeColors.warm
              : themeColors.moon
        );
        p.floor = true;
      }
      if (q.elapsed >= q.duration) this._rainQueue.splice(qi, 1);
    }

    // 更新粒子
    const pos = this.positions;
    const col = this.colors;
    const sizes = this.sizes;
    const alphas = this.alphas;
    const N = this.poolSize;
    for (let i = 0; i < N; i++) {
      const p = this.particles[i];
      if (!p.active) {
        alphas[i] = 0;
        continue;
      }
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1 || p.y < -0.05) {
        p.active = false;
        alphas[i] = 0;
        continue;
      }
      p.vy -= p.gravity * dt;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.vz *= damp;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.floor && p.y < -0.02) {
        p.y = -0.02;
        p.vy = Math.abs(p.vy) * 0.15;
        p.vx *= 0.6;
      }
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      col[i * 3] = p.color.r;
      col[i * 3 + 1] = p.color.g;
      col[i * 3 + 2] = p.color.b;
      const fade = Math.pow(1 - k, 1.4);
      const tw = 0.72 + 0.28 * Math.sin(time * (2 + p.twinkle * 6) + p.phase);
      alphas[i] = fade * tw;
      sizes[i] = p.size * (0.8 + 0.3 * tw);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }

  setEnabled(v) {
    this.enabled = !!v;
  }

  /** 清空所有粒子（重新开始时使用） */
  clear() {
    this.particles.forEach((p) => {
      p.active = false;
    });
    this.alphas.fill(0);
    this._burstQueue = [];
    this._rainQueue = [];
    this.rings.forEach((r) => {
      gsap.killTweensOf(r.scale);
      r.visible = false;
      r.userData.busy = false;
    });
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.rings.forEach((r) => {
      r.material.dispose();
    });
    this.ringGeo.dispose();
  }
}
