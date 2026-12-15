import * as THREE from 'three';
import { RNG, clamp } from '../utils/math.js';
import { treeRadiusAt, TREE } from '../utils/treeShape.js';
import { makeHeartPositions, sampleTextPoints } from '../utils/canvas.js';

/**
 * 魔法粒子系统（一个 GPU 粒子池承载全部叙事）：
 *   开场：礼物盒爆开 → 金色星云 → 螺旋汇聚成树
 *   长按：树分解成漫天星尘 → 松手沿原轨迹聚合
 *   结局：树 → 立体爱心（心跳）→ 对方的名字（离屏 Canvas 采样）
 *
 * 位置在顶点着色器里按多个 stage uniform 连续混合，全程零 CPU 粒子计算。
 */
export class MagicParticles {
  constructor({ scene, quality, theme, counts, name = '', rngSeed = 1234 }) {
    this.scene = scene;
    this.quality = quality;
    this.theme = theme;
    this.name = name;
    this.count = counts.magic;
    this.heartCenter = new THREE.Vector3(0, 5.25, 0);
    this.textCenter = new THREE.Vector3(0, 5.25, 0);
    this.group = new THREE.Group();
    this.group.name = 'magic-particles';
    scene.add(this.group);
    this._build();
    this.applyTheme(theme.current);
  }

  _build() {
    const N = this.count;
    const rng = new RNG(917531);
    const positions = new Float32Array(N * 3);
    const burst = new Float32Array(N * 3);
    const nebula = new Float32Array(N * 3);
    const scatter = new Float32Array(N * 3);
    const heart = new Float32Array(N * 3);
    const text = new Float32Array(N * 3);
    const rand = new Float32Array(N * 4);

    // 爱心参数坐标
    const heartUnit = makeHeartPositions(N, rng);
    const heartScale = 3.35;

    // 名字文字像素采样
    const textPts = this._makeTextTargets(rng);

    const trees = [];
    for (let i = 0; i < N; i++) {
      const i3 = i * 3;
      // ── 1. 树体目标点（贴着树冠轮廓，底部略密）
      const y = 0.45 + (1 - Math.sqrt(1 - rng.next())) * 8.25;
      const ang = rng.range(0, Math.PI * 2);
      const rf = rng.range(0.55, 1.0);
      const r = treeRadiusAt(y, ang) * rf;
      positions[i3] = Math.sin(ang) * r + rng.gauss(0, 0.08);
      positions[i3 + 1] = y + rng.gauss(0, 0.09);
      positions[i3 + 2] = Math.cos(ang) * r + rng.gauss(0, 0.08);
      trees.push(y);

      // ── 2. 礼物盒爆开方向
      const d = rng.onSphere();
      burst[i3] = d.x;
      burst[i3 + 1] = d.y;
      burst[i3 + 2] = d.z;

      // ── 3. 金色星云（三条旋臂 + 扁平厚度）
      const rr = 0.35 + Math.pow(rng.next(), 0.68) * 5.4;
      const arm = Math.floor(rng.next() * 3) * ((Math.PI * 2) / 3);
      const theta = arm + rr * 1.55 + rng.gauss(0, 0.24);
      nebula[i3] = Math.cos(theta) * rr;
      nebula[i3 + 1] = 4.9 + rng.gauss(0, 0.5) - rr * 0.12;
      nebula[i3 + 2] = Math.sin(theta) * rr;

      // ── 4. 分解后的漫天星尘
      const sd = rng.onSphere();
      const sr = 2.8 + Math.pow(rng.next(), 0.6) * 5.8;
      scatter[i3] = sd.x * sr;
      scatter[i3 + 1] = clamp(4.7 + sd.y * sr + 0.6, 0.7, 12.5);
      scatter[i3 + 2] = sd.z * sr;

      // ── 5. 立体爱心
      heart[i3] = heartUnit[i3] * heartScale + this.heartCenter.x;
      heart[i3 + 1] = heartUnit[i3 + 1] * heartScale + this.heartCenter.y + 0.15;
      heart[i3 + 2] = heartUnit[i3 + 2] * heartScale;

      // ── 6. 名字
      text[i3] = textPts[i3];
      text[i3 + 1] = textPts[i3 + 1];
      text[i3 + 2] = textPts[i3 + 2];

      rand[i * 4] = rng.next();
      rand[i * 4 + 1] = rng.range(0, Math.PI * 2);
      rand[i * 4 + 2] = rng.range(0.6, 2.2);
      rand[i * 4 + 3] = rng.next();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aBurst', new THREE.BufferAttribute(burst, 3));
    geo.setAttribute('aNebula', new THREE.BufferAttribute(nebula, 3));
    geo.setAttribute('aScatter', new THREE.BufferAttribute(scatter, 3));
    geo.setAttribute('aHeart', new THREE.BufferAttribute(heart, 3));
    geo.setAttribute('aText', new THREE.BufferAttribute(text, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 5, 0), 40);
    this.geo = geo;

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uOpacity: { value: 0 },
        uSize: { value: 1.55 },
        uP1: { value: 0 }, // 礼物 → 星云
        uP2: { value: 0 }, // 星云 → 树
        uScatter: { value: 0 }, // 树 → 漫天星尘
        uHeart: { value: 0 }, // 树 → 爱心
        uText: { value: 0 }, // 爱心 → 名字
        uGiftCenter: { value: new THREE.Vector3(0, 1.9, 0.3) },
        uHeartCenter: { value: this.heartCenter.clone() },
        uEnergy: { value: 0 },
        uColorGold: { value: new THREE.Color('#ffd700') },
        uColorWarm: { value: new THREE.Color('#ffca80') },
        uColorMoon: { value: new THREE.Color('#fff8e7') },
        uColorGreen: { value: new THREE.Color('#1e7f5b') },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aBurst;
        attribute vec3 aNebula;
        attribute vec3 aScatter;
        attribute vec3 aHeart;
        attribute vec3 aText;
        attribute vec4 aRand;

        uniform float uTime, uPixelRatio, uSize, uP1, uP2, uScatter, uHeart, uText, uEnergy;
        uniform vec3 uGiftCenter, uHeartCenter;

        varying float vTint;
        varying float vTwinkle;
        varying float vGold;

        vec3 rotY(vec3 p, float a) {
          float s = sin(a), c = cos(a);
          return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
        }

        void main() {
          // 1. 礼物盒中心
          vec3 pGift = uGiftCenter + aBurst * (0.04 + aRand.x * 0.72);

          // 2. 旋转星云
          vec3 pNeb = rotY(aNebula, uTime * 0.22);
          pNeb.y += sin(uTime * 0.5 + aRand.y) * 0.12;

          // 3. 树体（基础位置 position）

          // 4. 树 → 星云 → 树
          float e1 = smoothstep(0.0, 1.0, uP1);
          float e2 = smoothstep(0.0, 1.0, uP2);
          vec3 p = mix(pGift, pNeb, e1);
          p = mix(p, position, e2);

          // 5. 分解
          vec3 pScatter = aScatter + vec3(
            sin(uTime * 0.35 + aRand.y) * 0.35,
            cos(uTime * 0.3 + aRand.y * 1.7) * 0.35,
            sin(uTime * 0.27 + aRand.z * 3.0) * 0.35
          );
          p = mix(p, pScatter, uScatter);

          // 6. 爱心：绕 Y 轴缓慢旋转 + 心跳
          vec3 h = aHeart - uHeartCenter;
          h = rotY(h, uTime * 0.28);
          float beat = 1.0 + (0.035 + uEnergy * 0.055) * sin(uTime * 3.15);
          h *= beat;
          vec3 pHeart = h + uHeartCenter;

          // 7. 名字：保留一点星尘的呼吸起伏
          vec3 pText = aText;
          pText.z += sin(uTime * 0.9 + aRand.y * 2.0) * 0.035;
          // 粒子轻微向外扩散再回收，形成星尘质感
          pText += normalize(vec3(aRand.z - 1.1, aRand.w - 0.5, 0.0001)) * 0.015;

          p = mix(p, pHeart, uHeart);
          p = mix(p, pText, uText);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;

          float dist = max(2.0, -mv.z);
          float sizeBoost = 1.0 + uScatter * 0.25 + uHeart * 0.35 + uText * 0.18;
          float baseSize = 0.55 + aRand.x * 0.95;
          // 名字粒子稍大一点，让字形更清晰
          baseSize *= 1.0 + uText * 0.25;
          gl_PointSize = uSize * baseSize * sizeBoost * uPixelRatio * (26.0 / dist);

          vTint = aRand.w;
          vTwinkle = 0.65 + 0.35 * sin(uTime * aRand.z + aRand.y * 5.0);
          float goldness = max(uP1 * (1.0 - e2), max(uScatter, max(uHeart, uText)));
          vGold = clamp(goldness, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColorGold, uColorWarm, uColorMoon, uColorGreen;
        uniform float uOpacity, uText;
        varying float vTint;
        varying float vTwinkle;
        varying float vGold;

        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.2);
          float core = smoothstep(0.45, 0.0, d);
          float alpha = (glow * 0.55 + core * 0.75) * vTwinkle * uOpacity;

          // 树体颜色：金色与暖白为主，少数松针绿点缀
          vec3 treeCol = vTint > 0.9
            ? uColorGreen
            : mix(uColorGold, uColorWarm, smoothstep(0.15, 0.8, vTint));
          vec3 goldCol = mix(uColorGold, uColorWarm, vTint * 0.85);
          vec3 col = mix(treeCol, goldCol, vGold);
          // 名字更像月光，便于辨认
          col = mix(col, mix(uColorGold, uColorMoon, 0.55 + 0.35 * vTint), uText * 0.8);

          gl_FragColor = vec4(col * 1.35, alpha);
        }
      `,
    });

    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
    this.group.add(this.points);
    this.uniforms = this.mat.uniforms;
    this.uniforms.uText.value = 0;
  }

  /** 采样名字的像素点，映射到 3D 平面上的目标坐标 */
  _makeTextTargets(rng) {
    const N = this.count;
    const out = new Float32Array(N * 3);
    const rawName = (this.name || 'Merry Christmas').trim();
    let sampled = null;
    try {
      sampled = sampleTextPoints(rawName, {
        width: 1024,
        height: 360,
        fontSize: 230,
        fontWeight: 600,
        step: this.count > 20000 ? 2 : 3,
        letterSpacing: 12,
      });
    } catch (e) {
      sampled = null;
    }
    const pts = sampled?.points || [];
    if (pts.length === 0) {
      // 极少数情况（字体未加载/空名字）：用星形装饰代替
      const R = 2.2;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const rr = R * (0.4 + 0.6 * Math.abs(Math.cos(a * 2.5)));
        out[i * 3] = Math.cos(a) * rr;
        out[i * 3 + 1] = this.textCenter.y + Math.sin(a) * rr;
        out[i * 3 + 2] = 0;
      }
      return out;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const bw = Math.max(1e-4, maxX - minX);
    const bh = Math.max(1e-4, maxY - minY);
    const maxW = 6.9;
    const maxH = 3.1;
    const scale = Math.min(maxW / bw, maxH / bh);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    // 依据文字实际点数量，决定每个目标点复用几次
    for (let i = 0; i < N; i++) {
      const p = pts[Math.floor(rng.next() * pts.length)];
      const jitter = 0.018;
      out[i * 3] = (p.x - cx) * scale + rng.gauss(0, jitter) + this.textCenter.x;
      out[i * 3 + 1] = (p.y - cy) * scale + rng.gauss(0, jitter) + this.textCenter.y;
      out[i * 3 + 2] = rng.gauss(0, 0.055);
    }
    return out;
  }

  applyTheme(palette) {
    this.uniforms.uColorGold.value.copy(palette.primary);
    this.uniforms.uColorWarm.value.copy(palette.warm);
    this.uniforms.uColorMoon.value.copy(palette.moon);
    this.uniforms.uColorGreen.value.copy(palette.pineLight);
  }

  /** 重置所有 stage 到给定状态（不带动画） */
  resetStage(values = {}) {
    const u = this.uniforms;
    u.uP1.value = values.p1 ?? 0;
    u.uP2.value = values.p2 ?? 0;
    u.uScatter.value = values.scatter ?? 0;
    u.uHeart.value = values.heart ?? 0;
    u.uText.value = values.text ?? 0;
    u.uOpacity.value = values.opacity ?? 0;
    this.points.visible = u.uOpacity.value > 0.001;
  }

  setGiftCenter(v) {
    this.uniforms.uGiftCenter.value.copy(v);
  }

  setOpacity(v) {
    this.uniforms.uOpacity.value = v;
  }

  update(dt, time, energy = 0) {
    this.uniforms.uTime.value = time;
    this.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    this.uniforms.uEnergy.value = energy;
    this.points.visible = this.uniforms.uOpacity.value > 0.001;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
