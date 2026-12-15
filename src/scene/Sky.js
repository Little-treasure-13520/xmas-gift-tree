import * as THREE from 'three';
import { RNG, clamp } from '../utils/math.js';
import { makeStarFlareTexture } from '../utils/canvas.js';

/**
 * 夜空：渐变穹顶 + 星云 / 银河 + 闪烁星空 + 流星 + 愿望星
 */
export class Sky {
  constructor({ scene, quality, theme, counts }) {
    this.scene = scene;
    this.quality = quality;
    this.theme = theme;
    this.counts = counts;
    this.group = new THREE.Group();
    this.group.name = 'sky';
    scene.add(this.group);
    this._rng = new RNG(77123);
    this._time = 0;
    this._wishStars = [];
    this._wishGroup = new THREE.Group();
    this.group.add(this._wishGroup);
    this.flareTexture = makeStarFlareTexture(256);

    this._buildDome();
    this._buildStars();
    this._buildMeteors();
    this.applyTheme(theme.current, theme.currentKey, true);
  }

  _buildDome() {
    const geo = new THREE.SphereGeometry(190, 48, 32);
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uTop: { value: new THREE.Color() },
        uBottom: { value: new THREE.Color() },
        uNebulaA: { value: new THREE.Color() },
        uNebulaB: { value: new THREE.Color() },
        uMilky: { value: new THREE.Color() },
        uGlow: { value: new THREE.Color() },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vDir;
        uniform vec3 uTop, uBottom, uNebulaA, uNebulaB, uMilky, uGlow;
        uniform float uTime;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise(vec3 x) {
          vec3 p = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(p + vec3(0,0,0)), hash(p + vec3(1,0,0)), f.x),
                mix(hash(p + vec3(0,1,0)), hash(p + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(p + vec3(0,0,1)), hash(p + vec3(1,0,1)), f.x),
                mix(hash(p + vec3(0,1,1)), hash(p + vec3(1,1,1)), f.x), f.y),
            f.z);
        }
        float fbm(vec3 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.03 + vec3(1.7, 9.2, 3.1);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottom, uTop, smoothstep(0.34, 0.92, h));
          // 地平线附近一点朦胧的光
          // 暖色地平线辉光只贴近地平线，避免把整片深蓝夜空染成褐色
          float horizon = exp(-abs(d.y) * 13.0);
          col += uGlow * horizon * 0.045;
          // 给夜空打一层很淡的深蓝底，避免暖色 Bloom 把夜空染成褐色
          col += uNebulaA * 0.055 * (0.35 + 0.65 * (1.0 - h));

          // 星云
          float n = fbm(d * 2.8 + vec3(0.0, uTime * 0.004, 0.0));
          float n2 = fbm(d * 5.5 + vec3(4.0, 1.0, uTime * 0.005));
          float cloud = smoothstep(0.4, 0.84, n) * (0.35 + 0.65 * smoothstep(0.3, 0.75, n2));
          vec3 bandN = normalize(vec3(0.42, 0.72, 0.55));
          float band = exp(-pow(dot(d, bandN) * 3.1, 2.0));
          col += uNebulaA * cloud * (0.3 + 0.75 * band) * 0.95;
          col += uNebulaB * (1.0 - cloud) * band * 0.42;

          // 银河微光
          float mw = exp(-pow(dot(d, bandN) * 7.5, 2.0)) * (0.35 + 0.65 * fbm(d * 9.0 + 2.0));
          col += uMilky * mw * 0.26;

          // 地平线以下压暗
          col *= smoothstep(-0.35, 0.05, d.y) * 0.5 + 0.5;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.dome = new THREE.Mesh(geo, this.domeMat);
    this.dome.renderOrder = -100;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);
  }

  _buildStars() {
    const count = this.counts.stars;
    const rng = this._rng;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const tints = new Float32Array(count);

    // 银河带基向量
    const bandN = new THREE.Vector3(0.42, 0.72, 0.55).normalize();
    const v1 = new THREE.Vector3(1, 0, 0).cross(bandN).normalize();
    const v2 = new THREE.Vector3().crossVectors(bandN, v1).normalize();

    for (let i = 0; i < count; i++) {
      let x, y, z;
      const inBand = rng.chance(0.42);
      if (inBand) {
        const th = rng.range(0, Math.PI * 2);
        const spread = rng.gauss(0, 0.16);
        const v = new THREE.Vector3()
          .addScaledVector(v1, Math.cos(th))
          .addScaledVector(v2, Math.sin(th))
          .addScaledVector(bandN, spread)
          .normalize();
        x = v.x;
        y = v.y;
        z = v.z;
      } else {
        const v = rng.onSphere();
        x = v.x;
        y = v.y;
        z = v.z;
      }
      // 只保留地平线以上的星星（略微穿过地平线，被雪地遮挡）
      if (y < -0.12) y = Math.abs(y) * 0.6 + 0.05;
      const r = rng.range(80, 175);
      positions[i * 3] = x * r;
      positions[i * 3 + 1] = y * r;
      positions[i * 3 + 2] = z * r;
      // 越靠近树梢上方的星星 80% 较小
      const bright = rng.chance(0.06);
      sizes[i] = bright ? rng.range(2.6, 4.2) : rng.range(0.8, 2.2);
      phases[i] = rng.range(0, Math.PI * 2);
      speeds[i] = rng.range(0.5, 2.2);
      tints[i] = rng.next();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));
    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uColorA: { value: new THREE.Color() },
        uColorB: { value: new THREE.Color() },
        uColorC: { value: new THREE.Color() },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aPhase;
        attribute float aSpeed;
        attribute float aTint;
        varying float vTw;
        varying float vTint;
        uniform float uTime;
        uniform float uPixelRatio;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.62 + 0.38 * sin(uTime * aSpeed + aPhase);
          vTw = tw;
          vTint = aTint;
          gl_PointSize = aSize * uPixelRatio * (0.75 + 0.45 * tw) * 1.35;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying float vTw;
        varying float vTint;
        uniform vec3 uColorA, uColorB, uColorC;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float glow = exp(-d * d * 5.5);
          float core = smoothstep(0.42, 0.0, d);
          float alpha = (glow * 0.55 + core * 0.9) * vTw;
          vec3 col = vTint < 0.55 ? mix(uColorA, uColorB, vTint * 1.8) : mix(uColorB, uColorC, (vTint - 0.55) * 2.2);
          gl_FragColor = vec4(col * 1.35, alpha);
        }
      `,
    });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -20;
    this.group.add(this.stars);
  }

  _buildMeteors() {
    // 流星池
    this.meteorPool = [];
    this.activeMeteors = [];
    this.meteorQueue = [];
    this.nextAutoMeteor = 8 + Math.random() * 8;
    this.meteorColor = new THREE.Color('#ffe8b8');
    const TRAIL = 16;
    for (let i = 0; i < 18; i++) {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(TRAIL * 3);
      const colors = new Float32Array(TRAIL * 3);
      for (let j = 0; j < TRAIL; j++) {
        const a = Math.pow(1 - j / (TRAIL - 1), 1.6);
        colors[j * 3] = a;
        colors[j * 3 + 1] = a;
        colors[j * 3 + 2] = a;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      line.renderOrder = -15;
      const headMat = new THREE.SpriteMaterial({
        map: this.flareTexture,
        color: new THREE.Color('#fff3d6'),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const head = new THREE.Sprite(headMat);
      head.scale.set(2.6, 2.6, 1);
      head.visible = false;
      head.renderOrder = -14;
      this.group.add(line, head);
      this.meteorPool.push({
        line,
        head,
        geo,
        trail: TRAIL,
        active: false,
        t: 0,
        life: 1,
        start: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        length: 10,
      });
    }
  }

  /** 随机 / 触发流星雨 */
  triggerShower(count = 26, duration = 3.2) {
    const now = this._time;
    for (let i = 0; i < count; i++) {
      const delay = (i / count) * duration + Math.random() * 0.45;
      this.meteorQueue.push({ time: now + delay, speed: 0.7 + Math.random() * 0.7 });
    }
  }

  spawnMeteor(speedScale = 1) {
    const m = this.meteorPool.find((x) => !x.active);
    if (!m) return;
    const fromLeft = Math.random() > 0.5;
    const x = (fromLeft ? 1 : -1) * (10 + Math.random() * 22);
    const y = 15 + Math.random() * 14;
    const z = -30 + Math.random() * 16;
    m.start.set(x, y, z);
    const dirX = fromLeft ? -(18 + Math.random() * 18) : 18 + Math.random() * 18;
    const dirY = -(8 + Math.random() * 10);
    const dirZ = 2 + Math.random() * 8;
    m.vel.set(dirX, dirY, dirZ).multiplyScalar(0.9 + Math.random() * 0.5);
    m.speed = speedScale;
    m.life = 0.85 + Math.random() * 0.7;
    m.t = 0;
    m.length = 6 + Math.random() * 7;
    m.active = true;
    m.line.visible = true;
    m.head.visible = true;
    m.head.scale.setScalar(2.2 + Math.random() * 1.6);
    m.head.material.color.copy(this.meteorColor).lerp(new THREE.Color('#ffffff'), 0.4);
  }

  addWishStar(wish) {
    const seed = wish.starSeed ?? Math.random() * 1000;
    const a = (seed * 137.508) % 360;
    const rad = THREE.MathUtils.degToRad(a);
    // 放在天空上半球较显眼的位置
    const elev = 0.55 + ((Math.sin(seed * 3.1) + 1) * 0.5) * 0.55; // 31° ~ 63°
    const radius = 62 + (seed % 7);
    const x = Math.cos(elev) * Math.cos(rad) * radius * -1;
    const y = Math.sin(elev) * radius;
    const z = Math.cos(elev) * Math.sin(rad) * radius * -1;
    const mat = new THREE.SpriteMaterial({
      map: this.flareTexture,
      color: this.theme.current.primary.clone(),
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    const baseScale = 2.6 + (seed % 5) * 0.35;
    sprite.scale.setScalar(baseScale);
    sprite.userData = { baseScale, phase: seed, speed: 0.8 + (seed % 10) * 0.08 };
    this._wishGroup.add(sprite);
    this._wishStars.push(sprite);
    // 伴随一颗小小的伴星
    const s2 = sprite.clone();
    s2.material = mat.clone();
    s2.position.set(x + 1.6, y - 0.9, z + 0.8);
    s2.scale.setScalar(baseScale * 0.4);
    s2.userData = { baseScale: baseScale * 0.4, phase: seed + 2.2, speed: 1.3 };
    this._wishGroup.add(s2);
    this._wishStars.push(s2);
    return sprite;
  }

  clearWishStars() {
    this._wishStars.forEach((s) => {
      this._wishGroup.remove(s);
      s.material?.dispose();
    });
    this._wishStars = [];
  }

  applyTheme(palette, key, immediate = false) {
    this.domeMat.uniforms.uTop.value.copy(palette.bgTop);
    this.domeMat.uniforms.uBottom.value.copy(palette.bgBottom);
    this.domeMat.uniforms.uNebulaA.value.copy(palette.nebulaA);
    this.domeMat.uniforms.uNebulaB.value.copy(palette.nebulaB);
    this.domeMat.uniforms.uMilky.value.copy(palette.milky);
    this.domeMat.uniforms.uGlow.value.copy(palette.skyGlow);
    this.starMat.uniforms.uColorA.value.copy(palette.moon);
    this.starMat.uniforms.uColorB.value.copy(palette.primary);
    this.starMat.uniforms.uColorC.value.copy(palette.crystal);
    this.meteorColor.copy(palette.lightA);
    this.activeMeteors?.forEach((m) => m.line.material.color.copy(palette.lightA));
    this.meteorPool?.forEach((m) => {
      m.head.material.color.copy(palette.lightA).lerp(new THREE.Color('#ffffff'), 0.4);
    });
    this._wishStars.forEach((s) => {
      s.material.color.copy(palette.primary);
    });
  }

  update(dt, time) {
    this._time = time;
    this.domeMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uTime.value = time;
    this.starMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);

    // 自动流星
    this.nextAutoMeteor -= dt;
    if (this.nextAutoMeteor <= 0) {
      this.spawnMeteor(1);
      if (Math.random() < 0.3) this.spawnMeteor(0.8);
      this.nextAutoMeteor = 7 + Math.random() * 10;
    }
    // 排队的流星
    for (let i = this.meteorQueue.length - 1; i >= 0; i--) {
      const q = this.meteorQueue[i];
      if (time >= q.time) {
        this.spawnMeteor(q.speed);
        this.meteorQueue.splice(i, 1);
      }
    }
    // 激活的流星
    for (const m of this.meteorPool) {
      if (!m.active) continue;
      m.t += dt;
      const p = m.t / m.life;
      if (p >= 1) {
        m.active = false;
        m.line.visible = false;
        m.head.visible = false;
        continue;
      }
      const headPos = m.start.clone().addScaledVector(m.vel, m.t);
      const dir = m.vel.clone().normalize();
      const tailPos = headPos.clone().addScaledVector(dir, -m.length);
      const posAttr = m.geo.attributes.position;
      for (let j = 0; j < m.trail; j++) {
        const a = j / (m.trail - 1);
        const px = tailPos.x + (headPos.x - tailPos.x) * a;
        const py = tailPos.y + (headPos.y - tailPos.y) * a;
        const pz = tailPos.z + (headPos.z - tailPos.z) * a;
        posAttr.setXYZ(j, px, py, pz);
      }
      posAttr.needsUpdate = true;
      const fade = Math.sin(Math.PI * Math.min(1, p * 1.25)) * 0.9;
      m.line.material.opacity = fade;
      m.head.material.opacity = Math.min(1, fade * 1.4);
      m.head.position.copy(headPos);
    }
    // 愿望星呼吸
    for (const s of this._wishStars) {
      const d = s.userData;
      if (!d) continue;
      const k = 0.78 + 0.22 * Math.sin(time * d.speed + d.phase);
      s.scale.setScalar(d.baseScale * (0.92 + 0.1 * k));
      s.material.opacity = 0.6 + 0.4 * k;
    }
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.flareTexture.dispose();
  }
}
