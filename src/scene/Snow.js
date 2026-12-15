import * as THREE from 'three';
import { gsap } from 'gsap';
import { RNG, clamp } from '../utils/math.js';

/**
 * 三层动态雪花（近景虚化 / 中景 / 远景）
 * - 着色器内随机风场、飘动、循环下落
 * - 支持暴雪（摇一摇 / 触屏触发）与结局时缓缓停止
 */
export class Snow {
  constructor({ scene, quality, theme, counts }) {
    this.scene = scene;
    this.quality = quality;
    this.theme = theme;
    this.group = new THREE.Group();
    this.group.name = 'snow';
    scene.add(this.group);
    this.rng = new RNG(20251225);
    this.time = 0;
    this.params = {
      speed: 1,
      opacity: 1,
      blizzard: 0,
    };
    this.layers = [];
    this._blizzardTimeline = null;
    this._buildLayer(counts.snowFar, { size: 1.15, opacity: 0.5, softness: 0.25, speed: [0.55, 0.95] });
    this._buildLayer(counts.snowMid, { size: 2.3, opacity: 0.72, softness: 0.55, speed: [0.8, 1.35] });
    this._buildLayer(counts.snowNear, { size: 4.6, opacity: 0.34, softness: 0.95, speed: [1.1, 1.9] });
    this.applyTheme(theme.current, theme.currentKey);
  }

  _buildLayer(count, { size, opacity, softness, speed }) {
    const rng = this.rng;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const BOX = { w: 38, h: 24, d: 38 };
    for (let i = 0; i < count; i++) {
      // 用极坐标分布：树周围密一些，外圈疏一些
      const r = Math.pow(rng.next(), 0.7) * 18.5;
      const th = rng.range(0, Math.PI * 2);
      positions[i * 3] = Math.cos(th) * r;
      positions[i * 3 + 1] = rng.range(-0.5, 22.5);
      positions[i * 3 + 2] = Math.sin(th) * r;
      sizes[i] = rng.range(0.55, 1.45);
      phases[i] = rng.range(0, Math.PI * 2);
      speeds[i] = rng.range(speed[0], speed[1]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: 1 },
        uBlizzard: { value: 0 },
        uOpacity: { value: opacity },
        uSize: { value: size },
        uSoftness: { value: softness },
        uPixelRatio: { value: 1 },
        uColor: { value: new THREE.Color('#eef5ff') },
        uWarm: { value: new THREE.Color('#ffca80') },
        uBoxW: { value: BOX.w },
        uBoxH: { value: BOX.h },
        uBoxD: { value: BOX.d },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime, uSpeed, uBlizzard, uPixelRatio, uSize;
        uniform float uBoxW, uBoxH, uBoxD;
        varying float vPhase;
        varying float vNear;
        void main() {
          float t = uTime * uSpeed;
          float gust = uBlizzard;
          vec3 p = position;
          float fall = mod(p.y + 0.5 - t * aSpeed * (2.0 + gust * 10.0), uBoxH);
          p.y = -0.5 + fall;
          float sway = sin(t * 0.35 + aPhase) * 1.1 + sin(t * 0.13 + aPhase * 2.1) * 0.55;
          p.x = mod(p.x + sway + t * (0.55 + gust * 7.5) * (0.5 + aSpeed * 0.4) + 200.0, uBoxW) - uBoxW * 0.5;
          p.z = mod(p.z + cos(t * 0.21 + aPhase) * 0.9 + 200.0, uBoxD) - uBoxD * 0.5;

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(2.0, -mv.z);
          gl_PointSize = uSize * aSize * uPixelRatio * (26.0 / dist) * (1.0 + gust * 0.25);
          vPhase = aPhase;
          vNear = smoothstep(14.0, 3.0, dist);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uOpacity, uSoftness;
        uniform vec3 uColor, uWarm;
        varying float vPhase;
        varying float vNear;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float soft = smoothstep(1.0, 0.0, d);
          float core = smoothstep(0.55, 0.0, d);
          float alpha = mix(core, soft * soft, uSoftness) * uOpacity;
          // 靠近镜头的雪花带一点暖光
          vec3 col = mix(uColor, mix(uColor, uWarm, 0.35), vNear * 0.5);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 5;
    this.group.add(points);
    this.layers.push({ points, mat, baseOpacity: opacity });
  }

  applyTheme(palette) {
    this.layers.forEach((l) => {
      l.mat.uniforms.uColor.value.copy(palette.snow);
      l.mat.uniforms.uWarm.value.copy(palette.warm);
    });
  }

  setPixelRatio(pr) {
    this.layers.forEach((l) => (l.mat.uniforms.uPixelRatio.value = pr));
  }

  /** 任意时刻设置雪花下落速度（0=冻结） */
  setSpeed(k) {
    this.params.speed = k;
  }

  /** 平滑地停下 / 恢复雪花 */
  tweenSpeed(target, duration = 3) {
    gsap.to(this.params, { speed: target, duration, ease: 'sine.inOut', overwrite: 'auto' });
  }

  /** 下起一阵暴雪 */
  triggerBlizzard(duration = 5.5) {
    if (this._blizzardTimeline) this._blizzardTimeline.kill();
    const tl = gsap.timeline();
    tl.to(this.params, { blizzard: 1, duration: 0.8, ease: 'power2.out' })
      .to(this.params, { blizzard: 0, duration: 2.6, ease: 'sine.inOut' }, duration - 1.0);
    this._blizzardTimeline = tl;
    return tl;
  }

  /** 结局高潮：短暂增加雪花数量感与亮度 */
  celebrate() {
    if (this._blizzardTimeline) this._blizzardTimeline.kill();
    const tl = gsap.timeline();
    tl.to(this.params, { blizzard: 0.55, duration: 1.4, ease: 'sine.inOut' })
      .to(this.params, { blizzard: 0.15, duration: 8, ease: 'sine.inOut' });
    this._blizzardTimeline = tl;
  }

  update(dt, time) {
    this.time = time;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.layers.forEach((l) => {
      const u = l.mat.uniforms;
      u.uTime.value = time;
      u.uSpeed.value = this.params.speed;
      u.uBlizzard.value = this.params.blizzard;
      u.uOpacity.value = l.baseOpacity * this.params.opacity;
      u.uPixelRatio.value = pr;
    });
  }

  dispose() {
    this.layers.forEach((l) => {
      l.points.geometry.dispose();
      l.mat.dispose();
    });
  }
}
