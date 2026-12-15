import * as THREE from 'three';
import { RNG } from '../utils/math.js';

/**
 * 开场礼物盒周围环绕的金色星尘（轻量 GPU 粒子）
 */
export class IntroDust {
  constructor({ scene, theme, count = 500, center = new THREE.Vector3(0, 1.0, 0.4) }) {
    this.scene = scene;
    this.theme = theme;
    this.center = center;
    this.group = new THREE.Group();
    this.group.name = 'intro-dust';
    scene.add(this.group);
    const rng = new RNG(8842);
    const N = count;
    const seeds = new Float32Array(N * 4);
    const sizes = new Float32Array(N);
    const rgba = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      seeds[i * 4] = rng.next();
      seeds[i * 4 + 1] = rng.next();
      seeds[i * 4 + 2] = rng.next();
      seeds[i * 4 + 3] = rng.next();
      sizes[i] = rng.range(0.5, 1.8);
      rgba[i * 4] = rng.next();
      rgba[i * 4 + 1] = rng.next();
      rgba[i * 4 + 2] = rng.next();
      rgba[i * 4 + 3] = rng.next();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aSizes', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aExtra', new THREE.BufferAttribute(rgba, 4));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uPixelRatio: { value: 1 },
        uColorA: { value: new THREE.Color('#ffd700') },
        uColorB: { value: new THREE.Color('#fff8e7') },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute float aSizes;
        attribute vec4 aExtra;
        uniform float uTime, uPixelRatio;
        varying float vTw;
        varying float vTint;
        void main() {
          float t = uTime;
          float ang = aSeed.x * 6.2831 + t * (0.35 + aSeed.y * 0.9);
          float radius = 1.25 + aSeed.z * 1.1 + sin(t * 0.7 + aSeed.w * 8.0) * 0.12;
          float height = 0.15 + aSeed.w * 2.3 + sin(t * 0.6 + aSeed.x * 20.0) * 0.16;
          // 螺旋上升的星尘带
          float y = mod(height + t * 0.12 * (0.4 + aSeed.y), 2.5);
          vec3 p = vec3(cos(ang) * radius, y, sin(ang) * radius) + vec3(0.0, 0.0, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(2.0, -mv.z);
          gl_PointSize = aSizes * uPixelRatio * (46.0 / dist) * (0.8 + 0.4 * sin(t * 2.0 + aExtra.x * 20.0));
          vTw = 0.55 + 0.45 * sin(t * (1.0 + aSeed.y * 2.0) + aSeed.z * 30.0);
          vTint = aExtra.y;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColorA, uColorB;
        uniform float uOpacity;
        varying float vTw;
        varying float vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.2);
          float core = smoothstep(0.35, 0.0, d);
          float alpha = (glow * 0.6 + core) * vTw * uOpacity;
          vec3 col = mix(uColorA, uColorB, vTint);
          gl_FragColor = vec4(col * 1.4, alpha);
        }
      `,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.position.copy(center).add(new THREE.Vector3(0, -0.15, 0));
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.group.add(this.points);
    this.applyTheme(theme.current);
  }

  applyTheme(palette) {
    this.mat.uniforms.uColorA.value.copy(palette.primary);
    this.mat.uniforms.uColorB.value.copy(palette.moon);
  }

  update(dt, time) {
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uOpacity.value = this.mat.uniforms.uOpacity.value;
    this.mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
