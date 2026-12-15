import * as THREE from 'three';
import { RNG } from '../utils/math.js';

/**
 * 金色萤火虫：沿自然曲线在树旁漂浮，少量靠近镜头形成柔和散景
 */
export class Fireflies {
  constructor({ scene, theme, count = 20 }) {
    this.scene = scene;
    this.theme = theme;
    this.count = count;
    this.opacity = 1;
    this.group = new THREE.Group();
    this.group.name = 'fireflies';
    scene.add(this.group);
    this._build();
    this.applyTheme(theme.current);
  }

  _build() {
    const rng = new RNG(88421);
    const n = this.count + Math.round(this.count * 0.35);
    const seeds = new Float32Array(n * 4);
    const sizes = new Float32Array(n);
    const speeds = new Float32Array(n);
    const near = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      seeds[i * 4] = rng.next();
      seeds[i * 4 + 1] = rng.next();
      seeds[i * 4 + 2] = rng.next();
      seeds[i * 4 + 3] = rng.next();
      const isNear = i >= this.count;
      near[i] = isNear ? 1 : 0;
      sizes[i] = isNear ? rng.range(3.2, 5.2) : rng.range(0.6, 1.4);
      speeds[i] = rng.range(0.5, 1.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aNear', new THREE.BufferAttribute(near, 1));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uPixelRatio: { value: 1 },
        uColorA: { value: new THREE.Color('#ffd27a') },
        uColorB: { value: new THREE.Color('#fff4d6') },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute float aSize;
        attribute float aSpeed;
        attribute float aNear;
        uniform float uTime, uOpacity, uPixelRatio;
        varying float vBlink;
        varying float vSeed;
        varying float vNear;
        void main() {
          float t = uTime;
          float seed = aSeed.x;
          vec3 p;
          if (aNear > 0.5) {
            // 靠近镜头的散景光点，缓缓漂浮
            p = vec3(
              sin(t * 0.07 + seed * 24.0) * 8.5 + (aSeed.y - 0.5) * 4.0,
              2.2 + aSeed.z * 5.5 + sin(t * 0.11 + seed * 17.0) * 1.2,
              7.0 + aSeed.w * 7.0 + cos(t * 0.05 + seed * 11.0) * 1.4
            );
          } else {
            float ang = seed * 6.2831 + t * 0.12 * (0.4 + aSpeed);
            float radius = 2.2 + aSeed.y * 3.2 + sin(t * 0.23 + seed * 9.0) * 0.65;
            p = vec3(
              cos(ang) * radius,
              0.9 + aSeed.z * 8.0 + sin(t * 0.28 + seed * 5.0) * 0.7,
              sin(ang) * radius
            );
          }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(2.0, -mv.z);
          gl_PointSize = aSize * uPixelRatio * (60.0 / dist) * (aNear > 0.5 ? 4.5 : 1.0);
          vSeed = seed;
          vNear = aNear;
          float blink = 0.5 + 0.5 * sin(t * (0.7 + aSpeed * 1.3) + seed * 30.0);
          vBlink = 0.25 + 0.75 * blink * blink;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColorA, uColorB;
        uniform float uOpacity;
        varying float vBlink;
        varying float vSeed;
        varying float vNear;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.4);
          float core = smoothstep(0.35, 0.0, d);
          float alpha = (glow * 0.6 + core * 0.7) * vBlink * uOpacity;
          alpha *= mix(1.0, 0.42, vNear);
          vec3 col = mix(uColorA, uColorB, vSeed);
          gl_FragColor = vec4(col * 1.25, alpha);
        }
      `,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.group.add(this.points);
  }

  applyTheme(palette) {
    this.mat.uniforms.uColorA.value.copy(palette.fire);
    this.mat.uniforms.uColorB.value.copy(palette.warm).lerp(new THREE.Color('#ffffff'), 0.35);
  }

  update(dt, time) {
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uOpacity.value = this.opacity;
    this.mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
