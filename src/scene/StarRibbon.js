import * as THREE from 'three';
import { RNG } from '../utils/math.js';

/**
 * 环绕圣诞树缓缓上升的金色星光丝带
 * 三条螺旋粒子带，粒子大小 / 速度 / 闪烁各不相同。
 */
export class StarRibbon {
  constructor({ scene, theme, quality }) {
    this.scene = scene;
    this.theme = theme;
    this.group = new THREE.Group();
    this.group.name = 'star-ribbon';
    scene.add(this.group);
    this.opacity = 0;
    const count =
      quality.tier === 'high' ? 1100 : quality.tier === 'medium' ? 680 : 360;
    const rng = new RNG(77321);
    const seeds = new Float32Array(count * 4);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      seeds[i * 4] = rng.next();
      seeds[i * 4 + 1] = rng.next();
      seeds[i * 4 + 2] = rng.next();
      seeds[i * 4 + 3] = rng.next();
      sizes[i] = rng.range(0.45, 1.65);
      speeds[i] = rng.range(0.45, 1.35);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    this.geo = geo;
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uPixelRatio: { value: 1 },
        uSize: { value: 1.35 },
        uColorA: { value: new THREE.Color('#ffd700') },
        uColorB: { value: new THREE.Color('#ffca80') },
        uColorC: { value: new THREE.Color('#fff8e7') },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute float aSize;
        attribute float aSpeed;
        uniform float uTime, uOpacity, uPixelRatio, uSize;
        varying float vTw;
        varying float vTint;
        void main() {
          // 每条丝带沿树向上的同时在水平方向缓慢旋转
          float arm = floor(aSeed.z * 3.0);
          float t = fract(aSeed.x + uTime * (0.018 + aSpeed * 0.022));
          float angle = arm * 2.0943951 + t * 9.8 + (aSeed.y - 0.5) * 1.25
            + sin(t * 6.2831 + aSeed.w * 6.2831) * 0.22;
          float radius = 0.6 + 2.85 * pow(1.0 - t, 0.9) + aSeed.w * 0.6
            + sin(t * 14.0 + aSeed.y * 23.0) * 0.12;
          vec3 p = vec3(cos(angle) * radius, 0.3 + t * 9.0, sin(angle) * radius);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(2.0, -mv.z);
          float tw = 0.55 + 0.45 * sin(uTime * (1.2 + aSpeed * 1.6) + aSeed.w * 30.0);
          gl_PointSize = uSize * aSize * uPixelRatio * (27.0 / dist) * (0.72 + 0.36 * tw);
          vTw = tw;
          vTint = aSeed.y;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColorA, uColorB, uColorC;
        uniform float uOpacity;
        varying float vTw;
        varying float vTint;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.2);
          float core = smoothstep(0.35, 0.0, d);
          float alpha = (glow * 0.55 + core * 0.8) * vTw * uOpacity;
          vec3 col = vTint < 0.5
            ? mix(uColorA, uColorB, vTint * 2.0)
            : mix(uColorB, uColorC, (vTint - 0.5) * 2.0);
          gl_FragColor = vec4(col * 1.25, alpha);
        }
      `,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    this.points.visible = false;
    this.group.add(this.points);
    this.applyTheme(theme.current);
  }

  applyTheme(palette) {
    this.mat.uniforms.uColorA.value.copy(palette.primary);
    this.mat.uniforms.uColorB.value.copy(palette.warm);
    this.mat.uniforms.uColorC.value.copy(palette.moon);
  }

  update(dt, time, targetOpacity, speed = 1) {
    this.opacity += (targetOpacity - this.opacity) * Math.min(1, dt * 2.2);
    this.mat.uniforms.uOpacity.value = Math.max(0, this.opacity);
    this.mat.uniforms.uTime.value = time;
    this.mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    this.points.visible = this.opacity > 0.004;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
