import * as THREE from 'three';
import { RNG, smoothstep, clamp } from '../utils/math.js';
import { makeGlowTexture, makeNoiseTexture } from '../utils/canvas.js';

/**
 * 雪地：起伏雪面 + 细小闪光 + 树下暖光散射 / 微弱倒影光斑 + 雪堆
 */
export class Ground {
  constructor({ scene, quality, theme, counts }) {
    this.scene = scene;
    this.quality = quality;
    this.theme = theme;
    this.counts = counts;
    this.group = new THREE.Group();
    this.group.name = 'ground';
    scene.add(this.group);
    this.time = 0;
    this.poolOpacity = 1;
    this._buildGround();
    this._buildSparkles();
    this._buildPools();
    this._buildMounds();
    this.applyTheme(theme.current);
  }

  _height(x, z) {
    const r = Math.hypot(x, z);
    const k = smoothstep(2.6, 9.5, r);
    const far = smoothstep(10, 32, r);
    // 远处一圈起伏的雪丘，打破笔直的地平线，让空间更有纵深
    const rim = smoothstep(27, 50, r);
    const hills =
      rim *
      (2.4 +
        1.9 * Math.sin(x * 0.045 + z * 0.06 + 0.8) +
        1.25 * Math.sin(x * 0.09 - z * 0.07) +
        0.7 * Math.sin(x * 0.15 + z * 0.11));
    return (
      -0.12 +
      k * (0.34 * Math.sin(x * 0.23 + 1.2) * Math.cos(z * 0.19 - 0.6) + 0.16 * Math.sin(x * 0.11 - z * 0.17)) +
      far * (0.7 * Math.sin(x * 0.05 + z * 0.06) + 0.4) +
      Math.max(0, hills)
    );
  }

  _buildGround() {
    const geo = new THREE.PlaneGeometry(110, 110, 110, 110);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this._height(x, z));
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    const noiseTex = makeNoiseTexture(256, 91);
    noiseTex.repeat.set(24, 24);
    this.noiseTex = noiseTex;
    this.groundMat = new THREE.MeshStandardMaterial({
      color: 0xdfe9f7,
      roughness: 0.58,
      metalness: 0.14,
      envMapIntensity: 0.34,
      bumpMap: noiseTex,
      bumpScale: 0.12,
      emissive: 0x050b14,
      emissiveIntensity: 0.08,
    });
    const mesh = new THREE.Mesh(geo, this.groundMat);
    mesh.receiveShadow = false;
    mesh.position.y = 0.0;
    this.group.add(mesh);
    this.mesh = mesh;
  }

  _buildSparkles() {
    const count = this.counts.groundSparkles;
    const rng = new RNG(33179);
    const positions = new Float32Array(count * 3);
    const rand = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      // 树周围更密
      const r = 1.0 + Math.pow(rng.next(), 0.65) * 20;
      const a = rng.range(0, Math.PI * 2);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      positions[i * 3] = x;
      positions[i * 3 + 1] = this._height(x, z) + 0.02;
      positions[i * 3 + 2] = z;
      rand[i * 3] = rng.next();
      rand[i * 3 + 1] = rng.range(0.5, 2.2);
      rand[i * 3 + 2] = rng.range(0, Math.PI * 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    this.sparkleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uColorA: { value: new THREE.Color() },
        uColorB: { value: new THREE.Color() },
        uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aRand;
        uniform float uTime, uPixelRatio;
        varying float vTw;
        varying float vRand;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.5 + 0.5 * sin(uTime * aRand.y + aRand.z);
          tw = pow(tw, 3.0);
          vTw = tw;
          vRand = aRand.x;
          float dist = max(2.0, -mv.z);
          gl_PointSize = (1.2 + aRand.x * 2.2) * uPixelRatio * (26.0 / dist) * (0.6 + tw * 0.9);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColorA, uColorB;
        uniform float uOpacity;
        varying float vTw;
        varying float vRand;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.4);
          float core = smoothstep(0.35, 0.0, d);
          float alpha = (glow * 0.5 + core) * (0.15 + vTw) * uOpacity;
          vec3 col = mix(uColorA, uColorB, vRand);
          gl_FragColor = vec4(col * 1.2, alpha);
        }
      `,
    });
    this.sparkles = new THREE.Points(geo, this.sparkleMat);
    this.sparkles.frustumCulled = false;
    this.sparkles.renderOrder = 2;
    this.group.add(this.sparkles);
  }

  _buildPools() {
    this.glowTex = makeGlowTexture(256);
    this.pools = [];
    const mk = (x, z, sx, sz, role, opacity) => {
      const mat = new THREE.MeshBasicMaterial({
        map: this.glowTex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        color: new THREE.Color('#ffca80'),
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, this._height(x, z) + 0.04, z);
      mesh.scale.set(sx, sz, 1);
      mesh.renderOrder = 1;
      mesh.userData = { role, baseOpacity: opacity };
      this.group.add(mesh);
      this.pools.push(mesh);
    };
    // 树下主光池
    mk(0, 0.3, 19, 16, 'primary', 0.19);
    // 树下暖色散射
    mk(0, 2.2, 13, 9, 'warm', 0.1);
    // 星顶落在地面的柔和反射光
    mk(0, 1.0, 3.2, 11, 'warm', 0.055);
  }

  _buildMounds() {
    this.mounds = [];
    const rand = new RNG(1177);
    const moundGeo = new THREE.SphereGeometry(1, 20, 12);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xdfe9f7,
      roughness: 0.85,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });
    this.moundMat = mat;
    const spots = [
      [-3.2, -0.6, 1.3, 0.4, 1.1, 'giftA'],
      [2.9, -1.2, 1.5, 0.36, 1.2, 'giftB'],
      [-2.0, 2.4, 1.1, 0.3, 0.9, 'giftC'],
      [2.3, 2.5, 1.2, 0.32, 1.0, 'giftD'],
      [4.4, 0.8, 1.4, 0.32, 1.2, 'mound'],
      [-4.6, 1.0, 1.2, 0.3, 1.1, 'mound'],
      [0, 4.0, 2.1, 0.24, 1.3, 'mound'],
      [0, -4.0, 2.2, 0.3, 1.2, 'mound'],
    ];
    spots.forEach(([x, z, sx, sy, sz, tag]) => {
      const m = new THREE.Mesh(moundGeo, mat);
      m.position.set(x, this._height(x, z) - 0.12, z);
      m.scale.set(sx, sy, sz);
      m.rotation.y = rand.range(0, Math.PI);
      // 雪堆会在夜光下形成深色椭圆并遮挡光斑，这里只保留数据，不渲染
      this.mounds.push(m);
    });
  }

  applyTheme(palette) {
    this.groundMat.color.copy(palette.bgBottom).lerp(palette.snow, 0.27);
    this.groundMat.emissive.copy(palette.bgTop).lerp(palette.nebulaA, 0.35);
    this.moundMat.color.copy(palette.bgBottom).lerp(palette.snow, 0.42);
    this.sparkleMat.uniforms.uColorA.value.copy(palette.moon);
    this.sparkleMat.uniforms.uColorB.value.copy(palette.primary);
    this.pools.forEach((p) => {
      p.material.color.copy(p.userData.role === 'primary' ? palette.primary : palette.warm);
    });
  }

  /** 结局第一幕时调暗地面光斑 */
  setPoolOpacity(k) {
    this.poolOpacity = k;
  }

  update(dt, time, energy = 0) {
    this.time = time;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.sparkleMat.uniforms.uTime.value = time;
    this.sparkleMat.uniforms.uPixelRatio.value = pr;
    this.sparkleMat.uniforms.uOpacity.value = clamp(0.55 + this.poolOpacity * 0.5 + energy * 0.25, 0, 1.3);
    this.pools.forEach((p, i) => {
      const pulse = 0.9 + 0.1 * Math.sin(time * (0.7 + i * 0.17) + i * 1.3) + energy * 0.18;
      p.material.opacity = p.userData.baseOpacity * this.poolOpacity * pulse;
    });
  }

  dispose() {
    this.noiseTex?.dispose();
    this.glowTex?.dispose();
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}
