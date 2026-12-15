import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RNG, clamp } from '../utils/math.js';
import { treeRadiusAt, TREE } from '../utils/treeShape.js';
import { makeStarFlareTexture } from '../utils/canvas.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const UP = new THREE.Vector3(0, 1, 0);

/** 生成五角星几何体（挤出 + 倒角） */
function makeStarGeometry(outer = 1, inner = 0.44, depth = 0.34) {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: depth * 0.22,
    bevelThickness: depth * 0.25,
    curveSegments: 1,
  });
  geo.center();
  return geo;
}

/** 针叶小枝：一根主茎 + 若干斜向松针，合并成一个几何体用于 InstancedMesh */
function makeNeedleSprigGeometry() {
  const parts = [];
  const rng = new RNG(4421);
  const stem = new THREE.ConeGeometry(0.012, 0.36, 3, 1, true);
  stem.translate(0, 0.18, 0);
  parts.push(stem);
  const count = 9;
  for (let i = 0; i < count; i++) {
    const len = rng.range(0.16, 0.26);
    const rad = 0.0085;
    const needle = new THREE.ConeGeometry(rad, len, 3, 1, true);
    const a = rng.range(0, Math.PI * 2);
    const tilt = rng.range(0.55, 1.05);
    const dir = new THREE.Vector3(
      Math.sin(a) * Math.sin(tilt),
      Math.cos(tilt),
      Math.cos(a) * Math.sin(tilt)
    ).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir);
    needle.applyQuaternion(q);
    const baseY = rng.range(0.06, 0.32);
    needle.translate(dir.x * len * 0.5, baseY + dir.y * len * 0.5, dir.z * len * 0.5);
    parts.push(needle);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** 雪花挂件几何体：六根冰晶主枝 + 小分叉 */
function makeSnowflakeGeometry() {
  const parts = [];
  const arm = new THREE.BoxGeometry(0.026, 0.34, 0.02);
  arm.translate(0, 0.17, 0);
  const branch = new THREE.BoxGeometry(0.02, 0.13, 0.018);
  branch.translate(0, 0.065, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const main = arm.clone();
    main.rotateZ(a);
    parts.push(main);
    for (const side of [-1, 1]) {
      const b = branch.clone();
      b.rotateZ(side * 0.9);
      b.translate(-Math.sin(a) * 0.19 * side * 0, 0, 0);
      // 把小分叉移到主枝上并旋转到对应主枝方向
      const m = new THREE.Matrix4().makeRotationZ(a);
      b.applyMatrix4(m);
      b.translate(Math.cos(a + Math.PI / 2) * -0.0 + Math.sin(a) * 0.2, Math.cos(a) * 0.2, 0);
      parts.push(b);
    }
  }
  const ring = new THREE.TorusGeometry(0.075, 0.012, 4, 14);
  parts.push(ring);
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** 铃铛几何体（旋转体） */
function makeBellGeometry() {
  const pts = [];
  const profile = [
    [0.015, 0.2],
    [0.085, 0.18],
    [0.1, 0.12],
    [0.13, 0.06],
    [0.168, 0.0],
    [0.2, -0.07],
    [0.205, -0.13],
    [0.185, -0.16],
  ];
  profile.forEach(([r, y]) => pts.push(new THREE.Vector2(r, y)));
  return new THREE.LatheGeometry(pts, 16);
}

/** 蝴蝶结（两个缎带环 + 中心结 + 垂带） */
function makeBow(material, scale = 1) {
  const g = new THREE.Group();
  const loopGeo = new THREE.TorusGeometry(0.17, 0.055, 7, 20, Math.PI * 1.5);
  for (const side of [-1, 1]) {
    const loop = new THREE.Mesh(loopGeo, material);
    loop.position.set(side * 0.14, 0.05, 0);
    loop.rotation.z = side > 0 ? -0.35 : Math.PI + 0.35;
    loop.rotation.y = side * 0.35;
    loop.scale.set(1, 0.78, 0.45);
    g.add(loop);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), material);
  knot.scale.set(1, 1.05, 0.9);
  g.add(knot);
  // 两条垂下的缎带
  for (const side of [-1, 1]) {
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.4, 0.02), material);
    tail.position.set(side * 0.1, -0.22, 0.02);
    tail.rotation.z = side * 0.32;
    tail.rotation.x = -0.25;
    g.add(tail);
  }
  g.scale.setScalar(scale);
  return g;
}

/**
 * 3D 圣诞树：树干、层叠树枝、松针、灯串、装饰球、小星星、
 * 丝带蝴蝶结、雪花、铃铛、树顶星
 */
export class ChristmasTree {
  constructor({ scene, quality, theme, counts, rngSeed = 55221 }) {
    this.scene = scene;
    this.quality = quality;
    this.theme = theme;
    this.counts = counts;
    this.rng = new RNG(rngSeed);
    this.time = 0;
    this.autoRotate = true;
    this.rotationSpeed = 0.055;
    this.starPower = 1;
    this.lightsOn = true;
    this.foliageSway = 1;
    this.clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.0001);

    this.group = new THREE.Group();
    this.group.name = 'christmas-tree';
    scene.add(this.group);
    this.tree = new THREE.Group();
    this.group.add(this.tree);
    this.foliage = new THREE.Group();
    this.foliage.name = 'foliage';
    this.tree.add(this.foliage);

    this.interactive = [];
    this._clipMaterials = [];
    this._themeJobs = [];
    this._initMaterials();
    this._buildTrunk();
    this._buildBranchesAndNeedles();
    this._buildLights();
    this._buildOrnaments();
    this._buildSmallStars();
    this._buildRibbonsAndBows();
    this._buildSnowflakesAndBells();
    this._buildTopper();
    this.applyTheme(theme.current, theme.currentKey);
    this._buildThemeJobsDone = true;
  }

  _clip(mat) {
    mat.clippingPlanes = [this.clipPlane];
    mat.clipShadows = false;
    this._clipMaterials.push(mat);
    return mat;
  }

  _initMaterials() {
    const std = (opts) => this._clip(new THREE.MeshStandardMaterial(opts));
    this.mats = {
      trunk: std({ color: 0x3b261a, roughness: 0.92, metalness: 0.05 }),
      branch: std({ color: 0x0a4f3c, roughness: 0.88, metalness: 0.02, flatShading: true }),
      needleDark: std({ color: 0x042b22, roughness: 0.85, metalness: 0.0, flatShading: true }),
      needleMid: std({ color: 0x0a4f3c, roughness: 0.82, metalness: 0.0, flatShading: true }),
      needleLight: std({ color: 0x1e7f5b, roughness: 0.8, metalness: 0.0, flatShading: true }),
      ballRed: std({ color: 0xa61b32, roughness: 0.2, metalness: 0.82, envMapIntensity: 1.55, emissive: 0x000000 }),
      ballGold: std({ color: 0xffd700, roughness: 0.17, metalness: 0.9, envMapIntensity: 1.5, emissive: 0x000000 }),
      ballChampagne: std({ color: 0xffca80, roughness: 0.24, metalness: 0.85, envMapIntensity: 1.3, emissive: 0x000000 }),
      ballCap: std({ color: 0xffd700, roughness: 0.3, metalness: 1.0, envMapIntensity: 1.1 }),
      crystal: this._clip(
        new THREE.MeshPhysicalMaterial({
          color: 0xcfefff,
          roughness: 0.03,
          metalness: 0.0,
          transparent: true,
          opacity: 0.5,
          envMapIntensity: 1.9,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          ior: 1.55,
          specularIntensity: 1,
          emissive: 0x000000,
          emissiveIntensity: 0.12,
          depthWrite: false,
        })
      ),
      smallStar: std({
        color: 0xfff8e7,
        emissive: 0xffd700,
        emissiveIntensity: 2.4,
        metalness: 0.4,
        roughness: 0.3,
      }),
      ribbon: this._clip(
        new THREE.MeshPhysicalMaterial({
          color: 0xa61b32,
          roughness: 0.32,
          metalness: 0.12,
          clearcoat: 0.55,
          clearcoatRoughness: 0.35,
          sheen: 0.9,
          sheenRoughness: 0.45,
          sheenColor: new THREE.Color(0xffca80),
          side: THREE.DoubleSide,
        })
      ),
      snowflake: std({
        color: 0xf4fbff,
        roughness: 0.18,
        metalness: 0.55,
        emissive: 0xbfe9ff,
        emissiveIntensity: 0.35,
      }),
      bell: std({ color: 0xffca80, roughness: 0.18, metalness: 1.0, envMapIntensity: 1.35 }),
      string: std({ color: 0xd9c7a3, roughness: 0.7, metalness: 0.3 }),
      // 树顶星不用裁剪面：切换器会单独控制可见性
      topper: new THREE.MeshStandardMaterial({
        color: 0xfff0c4,
        emissive: 0xffd700,
        emissiveIntensity: 2.6,
        metalness: 0.55,
        roughness: 0.22,
      }),
    };
  }

  _buildTrunk() {
    const geo = new THREE.CylinderGeometry(0.11, 0.28, 2.2, 10, 1, false);
    const trunk = new THREE.Mesh(geo, this.mats.trunk);
    trunk.position.y = 1.0;
    this.tree.add(trunk);
    // 底部外露的一小截树干
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.34, 0.45, 10), this.mats.trunk);
    base.position.y = 0.22;
    this.tree.add(base);
  }

  _buildBranchesAndNeedles() {
    const rng = this.rng;
    const tierCount = this.quality.tier === 'high' ? 17 : this.quality.tier === 'medium' ? 14 : 12;
    const totalBranches = this.counts.branches;
    const totalNeedles = this.counts.needles;
    const yStart = 0.58;
    const yEnd = 8.55;
    const tiers = [];
    for (let k = 0; k < tierCount; k++) {
      const y = yStart + ((yEnd - yStart) * k) / (tierCount - 1);
      const refR = treeRadiusAt(y, 0);
      tiers.push({ y, refR, weight: Math.pow(Math.max(0.26, refR / TREE.baseRadius), 0.85) });
    }
    const weightSum = tiers.reduce((s, t) => s + t.weight, 0);

    // ── 生成树枝
    const branchGeo = new THREE.CylinderGeometry(0.02, 0.058, 1, 5, 1, true);
    const arms = [];
    let branchIndex = 0;
    const armStart = new THREE.Vector3();
    const armEnd = new THREE.Vector3();
    const branchMesh = new THREE.InstancedMesh(branchGeo, this.mats.branch, totalBranches);
    branchMesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    const dir = new THREE.Vector3();
    const quat = new THREE.Quaternion();

    tiers.forEach((tier, k) => {
      const count = Math.max(3, Math.round((totalBranches * tier.weight) / weightSum));
      for (let i = 0; i < count && branchIndex < totalBranches; i++, branchIndex++) {
        const angle = i * GOLDEN_ANGLE + k * 0.83 + rng.range(-0.16, 0.16);
        const startY = tier.y + 0.14 + rng.range(-0.04, 0.04);
        const rStart = 0.06 + rng.range(0, 0.12);
        const rEnd = Math.max(0.25, treeRadiusAt(tier.y, angle) * rng.range(0.84, 1.04));
        const endY = Math.max(0.22, tier.y - rEnd * 0.17 - rng.range(0.02, 0.16));
        armStart.set(Math.sin(angle) * rStart, startY, Math.cos(angle) * rStart);
        armEnd.set(Math.sin(angle) * rEnd, endY, Math.cos(angle) * rEnd);
        const length = armStart.distanceTo(armEnd);
        arms.push({ start: armStart.clone(), end: armEnd.clone(), angle, length });

        dir.copy(armEnd).sub(armStart).normalize();
        quat.setFromUnitVectors(UP, dir);
        dummy.position.copy(armStart).addScaledVector(dir, length * 0.5);
        dummy.quaternion.copy(quat);
        const thickness = 0.85 + rng.range(0, 0.4) + (tier.y / 9) * 0.25;
        dummy.scale.set(thickness, length, thickness);
        dummy.updateMatrix();
        branchMesh.setMatrixAt(branchIndex, dummy.matrix);
      }
    });
    branchMesh.count = branchIndex;
    branchMesh.instanceMatrix.needsUpdate = true;
    this.foliage.add(branchMesh);
    this.branchMesh = branchMesh;

    // ── 松针小枝
    const sprigGeo = makeNeedleSprigGeometry();
    const shadeCounts = [
      Math.ceil(totalNeedles * 0.34),
      Math.ceil(totalNeedles * 0.4),
      0,
    ];
    shadeCounts[2] = totalNeedles - shadeCounts[0] - shadeCounts[1];
    const meshes = [
      new THREE.InstancedMesh(sprigGeo, this.mats.needleDark, shadeCounts[0]),
      new THREE.InstancedMesh(sprigGeo, this.mats.needleMid, shadeCounts[1]),
      new THREE.InstancedMesh(sprigGeo, this.mats.needleLight, shadeCounts[2]),
    ];
    meshes.forEach((m) => {
      m.frustumCulled = false;
      this.foliage.add(m);
    });
    const used = [0, 0, 0];
    const pickShade = () => {
      const r = rng.next();
      return r < 0.34 ? 0 : r < 0.74 ? 1 : 2;
    };
    const placeSprig = (px, py, pz, angle, scaleFactor = 1, bias = 0.12) => {
      const shade = pickShade();
      if (used[shade] >= shadeCounts[shade]) return;
      const mesh = meshes[shade];
      // 朝向：向外 + 略微下垂 + 一点切向随机
      const radial = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
      const tangent = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
      const d = new THREE.Vector3()
        .addScaledVector(radial, rng.range(0.5, 1.0))
        .addScaledVector(tangent, rng.range(-0.55, 0.55))
        .addScaledVector(UP, rng.range(-0.55, 0.3) + bias)
        .normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(UP, d);
      const roll = new THREE.Quaternion().setFromAxisAngle(UP, rng.range(0, Math.PI * 2));
      q.multiply(roll);
      dummy.position.set(px, py, pz);
      dummy.quaternion.copy(q);
      const s = rng.range(0.72, 1.22) * scaleFactor;
      dummy.scale.set(s, s * rng.range(0.9, 1.25), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(used[shade], dummy.matrix);
      used[shade]++;
    };

    // 78% 松针沿树枝分布，22% 填充树冠内部
    const armNeedles = Math.round(totalNeedles * 0.78);
    // 用 length^0.75 让较短的顶层树枝也能分到更多松针，树梢更饱满
    const armWeights = arms.map((a) => Math.pow(a.length, 0.75) * rng.range(0.65, 1.35));
    const armWeightSum = armWeights.reduce((s, w) => s + w, 0) || 1;
    let placed = 0;
    let armCursor = 0;
    const temp = new THREE.Vector3();
    for (let ai = 0; ai < arms.length; ai++) {
      const arm = arms[ai];
      let n = Math.floor((armNeedles * armWeights[ai]) / armWeightSum);
      if (ai === arms.length - 1) n = armNeedles - placed;
      n = Math.max(0, n);
      const aDir = temp.copy(arm.end).sub(arm.start);
      for (let j = 0; j < n && placed < armNeedles; j++, placed++) {
        const t = Math.pow(rng.next(), 0.85);
        const pos = arm.start.clone().addScaledVector(aDir, clamp(0.05 + t * 0.98, 0, 1));
        const radial = new THREE.Vector3(Math.sin(arm.angle), 0, Math.cos(arm.angle));
        const tangent = new THREE.Vector3(Math.cos(arm.angle), 0, -Math.sin(arm.angle));
        const spread = rng.range(0.02, 0.16) * (1.05 - t * 0.35);
        pos.addScaledVector(radial, rng.range(-0.04, spread));
        pos.addScaledVector(tangent, rng.range(-spread, spread));
        pos.y += rng.range(-0.12, 0.1);
        placeSprig(pos.x, pos.y, pos.z, arm.angle);
      }
      armCursor++;
    }
    // 余下的填充松针
    const fillCount = totalNeedles - placed;
    for (let i = 0; i < fillCount; i++) {
      const y = 0.55 + Math.pow(rng.next(), 0.72) * 8.17;
      const angle = rng.range(0, Math.PI * 2);
      const rr = treeRadiusAt(y, angle) * rng.range(0.42, 0.98);
      const r = Math.max(0.12, rr);
      placeSprig(
        Math.sin(angle) * r + rng.gauss(0, 0.05),
        y + rng.range(-0.15, 0.15),
        Math.cos(angle) * r + rng.gauss(0, 0.05),
        angle,
        1.05,
        0.02
      );
    }
    meshes.forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
    });
    // 记录实际使用数量
    meshes.forEach((m, i) => (m.count = used[i]));
    this.needleMeshes = meshes;

    // 备用数据供装饰物 / 粒子使用
    this._branches = arms;
  }

  _buildLights() {
    const rng = new RNG(66129);
    const N = this.counts.bulbs;
    const strands = 3;
    const positions = new Float32Array(N * 3);
    const order = new Float32Array(N);
    const normY = new Float32Array(N);
    const colorMix = new Float32Array(N);
    const sizes = new Float32Array(N);
    const phases = new Float32Array(N);
    const speeds = new Float32Array(N);

    const wireMaterial = this._clip(
      new THREE.LineBasicMaterial({
        color: 0xc9a76a,
        transparent: true,
        opacity: 0.22,
      })
    );
    this.wireMat = wireMaterial;

    let idx = 0;
    for (let s = 0; s < strands; s++) {
      const count = Math.floor(N / strands) + (s === 0 ? N % strands : 0);
      const phase = (s / strands) * Math.PI * 2;
      const turns = 4.1 + s * 0.35;
      const ys = 0.6;
      const ye = 8.55;
      // 灯线
      const wirePts = [];
      const wireSegs = 220;
      for (let i = 0; i <= wireSegs; i++) {
        const t = i / wireSegs;
        const y = ys + (ye - ys) * t;
        const angle = phase + t * turns * Math.PI * 2;
        const r = treeRadiusAt(y, angle) * 1.035 + 0.03;
        wirePts.push(new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r));
      }
      const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePts);
      const wire = new THREE.Line(wireGeo, wireMaterial);
      wire.frustumCulled = false;
      this.tree.add(wire);
      // 灯泡
      for (let j = 0; j < count && idx < N; j++, idx++) {
        const t = clamp((j + rng.range(0.15, 0.85)) / count, 0, 1);
        const y = ys + (ye - ys) * t;
        const angle = phase + t * turns * Math.PI * 2 + rng.range(-0.05, 0.05);
        const r = treeRadiusAt(y, angle) * rng.range(1.02, 1.07) + 0.04;
        positions[idx * 3] = Math.sin(angle) * r;
        positions[idx * 3 + 1] = y + rng.range(-0.05, 0.03);
        positions[idx * 3 + 2] = Math.cos(angle) * r;
        order[idx] = rng.next();
        normY[idx] = clamp(y / 9.0, 0, 1);
        colorMix[idx] = (idx % 3 === 0 ? 0.15 : 0.75) + rng.range(-0.1, 0.1);
        sizes[idx] = rng.range(0.6, 1.45);
        phases[idx] = rng.range(0, Math.PI * 2);
        speeds[idx] = rng.range(0.55, 1.7);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aOrder', new THREE.BufferAttribute(order, 1));
    geo.setAttribute('aY', new THREE.BufferAttribute(normY, 1));
    geo.setAttribute('aColorMix', new THREE.BufferAttribute(colorMix, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    this.lightsMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uMode: { value: 1 },
        uProgress: { value: 0 },
        uPower: { value: 1 },
        uEnergy: { value: 0 },
        uLightA: { value: new THREE.Color('#ffe9c2') },
        uLightB: { value: new THREE.Color('#ffc24d') },
      },
      vertexShader: /* glsl */ `
        attribute float aOrder;
        attribute float aY;
        attribute float aColorMix;
        attribute float aSize;
        attribute float aPhase;
        attribute float aSpeed;
        uniform float uTime, uPixelRatio, uMode, uProgress, uPower, uEnergy;
        varying float vMix;
        varying float vBright;
        void main() {
          float visible = 1.0;
          if (uMode > 0.5 && uMode < 1.5) {
            // 顶部开始依次亮起
            visible = step(1.0 - uProgress, aY);
          } else if (uMode > 1.5 && uMode < 2.5) {
            // 随机一盏一盏熄灭
            visible = step(uProgress, aOrder);
          } else if (uMode > 2.5) {
            // 自下而上依次亮起
            visible = step(aY, uProgress);
          }
          visible *= uPower;

          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(2.0, -mv.z);
          if (visible < 0.01) {
            gl_PointSize = 0.0;
          } else {
            float tw = 0.58 + 0.3 * sin(uTime * aSpeed + aPhase * 5.0) + 0.12 * sin(uTime * 0.7 + aOrder * 40.0);
            float pulse = 1.0 + uEnergy * 0.35;
            gl_PointSize = aSize * uPixelRatio * (92.0 / dist) * (0.82 + 0.3 * tw) * pulse;
            vBright = visible * (0.65 + 0.35 * tw) * (1.0 + uEnergy * 0.25);
            vMix = aColorMix;
          }
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uLightA, uLightB;
        varying float vMix;
        varying float vBright;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.3);
          float core = smoothstep(0.32, 0.0, d);
          float alpha = (glow * 0.55 + core * 0.95) * vBright;
          vec3 col = mix(uLightA, uLightB, clamp(vMix, 0.0, 1.0));
          col = mix(col, vec3(1.0, 0.95, 0.85), core * 0.35);
          gl_FragColor = vec4(col * 1.5, alpha);
        }
      `,
    });
    this.lightsPoints = new THREE.Points(geo, this.lightsMat);
    this.lightsPoints.frustumCulled = false;
    this.lightsPoints.renderOrder = 4;
    this.tree.add(this.lightsPoints);
    this.lightsUniforms = this.lightsMat.uniforms;
    this._buildThemeJobsDone = false;
  }

  _buildOrnaments() {
    const rng = new RNG(77661);
    const density = this.quality.tier === 'high' ? 1 : this.quality.tier === 'medium' ? 0.82 : 0.62;
    const sets = [
      { key: 'ballRed', mat: 'ballRed', count: Math.round(52 * density), size: [0.14, 0.23] },
      { key: 'ballGold', mat: 'ballGold', count: Math.round(60 * density), size: [0.13, 0.22] },
      { key: 'ballChampagne', mat: 'ballChampagne', count: Math.round(34 * density), size: [0.11, 0.18] },
      { key: 'crystal', mat: 'crystal', count: Math.round(26 * density), size: [0.13, 0.19] },
    ];
    const total = sets.reduce((s, x) => s + x.count, 0);
    const ballGeo = new THREE.SphereGeometry(1, 20, 16);
    const capGeo = new THREE.CylinderGeometry(0.26, 0.3, 0.2, 8);
    const caps = new THREE.InstancedMesh(capGeo, this.mats.ballCap, total);
    caps.frustumCulled = false;
    const dummy = new THREE.Object3D();
    let capIndex = 0;
    let globalIndex = 0;
    this.ballMeshes = [];
    this.ornamentAnchors = [];
    sets.forEach((set) => {
      const mesh = new THREE.InstancedMesh(ballGeo, this.mats[set.mat], set.count);
      mesh.frustumCulled = false;
      mesh.userData = { kind: 'ornament' };
      const mat = this.mats[set.mat];
      if (set.mat === 'crystal') mesh.renderOrder = 3;
      for (let i = 0; i < set.count; i++, globalIndex++) {
        const y = 1.05 + Math.pow(rng.next(), 0.9) * 7.2;
        const angle = globalIndex * GOLDEN_ANGLE + rng.range(-0.35, 0.35);
        // 尽量挂在树冠偏外层
        const r = treeRadiusAt(y, angle) * rng.range(0.82, 1.01);
        const size = rng.range(set.size[0], set.size[1]);
        const px = Math.sin(angle) * r + rng.range(-0.04, 0.04);
        const py = y - rng.range(0.04, 0.2);
        const pz = Math.cos(angle) * r + rng.range(-0.04, 0.04);
        dummy.position.set(px, py, pz);
        dummy.rotation.set(rng.range(-0.6, 0.6), rng.range(0, Math.PI * 2), rng.range(-0.4, 0.4));
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        if (rng.chance(0.65)) {
          dummy.position.set(px, py + size * 0.96, pz);
          dummy.scale.setScalar(size * 0.9);
          dummy.updateMatrix();
          caps.setMatrixAt(capIndex++, dummy.matrix);
        }
        this.ornamentAnchors.push({ x: px, y: py, z: pz, size });
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.foliage.add(mesh);
      this.ballMeshes.push(mesh);
      this.interactive.push(mesh);
    });
    caps.count = capIndex;
    caps.instanceMatrix.needsUpdate = true;
    this.foliage.add(caps);
    this.ballCaps = caps;
  }

  _buildSmallStars() {
    const rng = new RNG(33917);
    const count = this.quality.tier === 'high' ? 42 : this.quality.tier === 'medium' ? 32 : 22;
    const geo = makeStarGeometry(0.16, 0.07, 0.05);
    const mesh = new THREE.InstancedMesh(geo, this.mats.smallStar, count);
    mesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const y = 1.1 + rng.next() * 7.15;
      const angle = i * GOLDEN_ANGLE * 1.7 + rng.range(-0.28, 0.28);
      const r = treeRadiusAt(y, angle) * rng.range(0.9, 1.08) + 0.07;
      dummy.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r);
      dummy.rotation.set(rng.range(-0.4, 0.4), angle + rng.range(-0.25, 0.25), rng.range(-0.35, 0.35));
      dummy.scale.setScalar(rng.range(0.65, 1.25));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.userData = { kind: 'ornament' };
    this.foliage.add(mesh);
    this.smallStars = mesh;
    this.interactive.push(mesh);
  }

  _ribbonPoint(y, phase, turns, offset = 0) {
    const t = (y - 0.85) / (8.55 - 0.85);
    const angle = phase + t * turns * Math.PI * 2;
    const r = treeRadiusAt(y, angle) * (1.03 + offset) + 0.05;
    return { x: Math.sin(angle) * r, y, z: Math.cos(angle) * r, angle };
  }

  _buildRibbonsAndBows() {
    const bowMat = this.mats.ribbon;
    const ribbonConfigs = [
      { phase: 0.9, turns: 2.15 },
      { phase: 3.8, turns: 1.75 },
    ];
    if (this.quality.tier === 'low') ribbonConfigs.pop();
    this.bowAnchors = [];
    ribbonConfigs.forEach((cfg) => {
      const pts = [];
      const steps = 48;
      for (let i = 0; i <= steps; i++) {
        const y = 0.9 + ((8.5 - 0.9) * i) / steps;
        const p = this._ribbonPoint(y, cfg.phase, cfg.turns);
        pts.push(new THREE.Vector3(p.x, p.y, p.z));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tube = new THREE.TubeGeometry(curve, 240, 0.05, 5, false);
      const mesh = new THREE.Mesh(tube, bowMat);
      mesh.frustumCulled = false;
      this.tree.add(mesh);
    });
    // 蝴蝶结
    const bowYs = [1.45, 2.55, 3.65, 4.7, 5.75, 6.75, 7.65];
    bowYs.forEach((y, i) => {
      const cfg = ribbonConfigs[i % ribbonConfigs.length];
      const p = this._ribbonPoint(y, cfg.phase, cfg.turns, 0.035);
      const bow = makeBow(bowMat, 0.82 + (i % 3) * 0.12);
      bow.position.set(p.x, p.y, p.z);
      bow.rotation.y = p.angle;
      bow.rotation.z = (i % 2 ? 1 : -1) * 0.15;
      bow.frustumCulled = false;
      this.tree.add(bow);
      this.bowAnchors.push(bow);
    });
  }

  _buildSnowflakesAndBells() {
    const rng = new RNG(51203);
    // 雪花
    const snowCount = 14;
    const snowGeo = makeSnowflakeGeometry();
    const snowMesh = new THREE.InstancedMesh(snowGeo, this.mats.snowflake, snowCount);
    snowMesh.frustumCulled = false;
    snowMesh.userData = { kind: 'ornament' };
    // 铃铛
    const bellCount = 10;
    const bellGeo = makeBellGeometry();
    const bellMesh = new THREE.InstancedMesh(bellGeo, this.mats.bell, bellCount);
    bellMesh.frustumCulled = false;
    bellMesh.userData = { kind: 'ornament' };
    // 细悬挂绳
    const stringGeo = new THREE.CylinderGeometry(0.007, 0.007, 1, 4, 1, true);
    const stringMesh = new THREE.InstancedMesh(stringGeo, this.mats.string, snowCount + bellCount);
    stringMesh.frustumCulled = false;
    const dummy = new THREE.Object3D();
    let si = 0;
    const placeHanging = (mesh, index, count, yMin, yMax, metaScale) => {
      const y = yMin + rng.next() * (yMax - yMin);
      const angle = rng.range(0, Math.PI * 2);
      const r = treeRadiusAt(y, angle) * rng.range(0.95, 1.08) + 0.1;
      const x = Math.sin(angle) * r;
      const z = Math.cos(angle) * r;
      const hang = rng.range(0.22, 0.45);
      dummy.position.set(x, y - hang, z);
      dummy.rotation.set(rng.range(-0.25, 0.25), angle + Math.PI, rng.range(-0.25, 0.25));
      dummy.scale.setScalar(rng.range(0.8, 1.15) * metaScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      // 绳子
      dummy.position.set(x, y - hang * 0.5, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, hang, 1);
      dummy.updateMatrix();
      if (si < snowCount + bellCount) stringMesh.setMatrixAt(si++, dummy.matrix);
    };
    for (let i = 0; i < snowCount; i++) placeHanging(snowMesh, i, snowCount, 1.4, 8.1, 1.15);
    for (let i = 0; i < bellCount; i++) placeHanging(bellMesh, i, bellCount, 1.3, 7.9, 1.0);
    snowMesh.instanceMatrix.needsUpdate = true;
    bellMesh.instanceMatrix.needsUpdate = true;
    stringMesh.instanceMatrix.needsUpdate = true;
    stringMesh.count = si;
    this.tree.add(stringMesh, snowMesh, bellMesh);
    this.interactive.push(snowMesh, bellMesh);
    this.snowflakeMesh = snowMesh;
    this.bellMesh = bellMesh;
  }

  _buildTopper() {
    const g = new THREE.Group();
    g.name = 'topper';
    g.position.set(0, TREE.starY, 0);
    g.visible = false;
    this.tree.add(g);
    this.topper = g;

    const starGeo = makeStarGeometry(0.62, 0.28, 0.26);
    const star = new THREE.Mesh(starGeo, this.mats.topper);
    star.userData = { kind: 'topper' };
    star.name = 'topperStar';
    g.add(star);
    this.topperStar = star;

    // 更亮的星核（小一号）
    const coreGeo = makeStarGeometry(0.44, 0.19, 0.22);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff6de'),
      transparent: true,
      opacity: 0.9,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.z = 0.035;
    g.add(core);
    this.topperCore = core;
    this.topperCoreMat = coreMat;

    this.flareTexture = makeStarFlareTexture(256);
    const glowMat = new THREE.SpriteMaterial({
      map: this.flareTexture,
      color: new THREE.Color('#ffd700'),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.scale.set(5.0, 5.0, 1);
    g.add(glow);
    this.topperGlow = glow;
    this.topperGlowMat = glowMat;

    const haloMat = new THREE.SpriteMaterial({
      map: this.flareTexture,
      color: new THREE.Color('#ffca80'),
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(11, 11, 1);
    g.add(halo);
    this.topperHalo = halo;
    this.topperHaloMat = haloMat;

    // 放大点击范围
    const hitGeo = new THREE.SphereGeometry(1.05, 12, 8);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData = { kind: 'topper' };
    g.add(hit);
    this.topperHit = hit;

    this.interactive.push(star, hit);
  }

  applyTheme(palette, key) {
    const m = this.mats;
    m.trunk.color.copy(palette.trunk);
    m.branch.color.copy(palette.pine);
    m.needleDark.color.copy(palette.pineDark);
    m.needleMid.color.copy(palette.pine);
    m.needleLight.color.copy(palette.pineLight);
    m.ballRed.color.copy(palette.wine);
    m.ballRed.emissive.copy(palette.wine);
    m.ballRed.emissiveIntensity = 0.22;
    m.ballGold.color.copy(palette.primary);
    m.ballGold.emissive.copy(palette.primary);
    m.ballGold.emissiveIntensity = 0.12;
    m.ballChampagne.color.copy(palette.warm);
    m.ballChampagne.emissive.copy(palette.warm);
    m.ballChampagne.emissiveIntensity = 0.1;
    m.ballCap.color.copy(palette.primary);
    m.crystal.color.copy(palette.crystal);
    m.crystal.emissive.copy(palette.crystal);
    m.crystal.opacity = key === 'ice' ? 0.62 : 0.5;
    m.smallStar.color.copy(palette.moon);
    m.smallStar.emissive.copy(palette.primary);
    m.ribbon.color.copy(palette.ribbon);
    m.ribbon.sheenColor.copy(palette.warm);
    m.snowflake.color.copy(palette.moon);
    m.snowflake.emissive.copy(palette.primary);
    m.bell.color.copy(palette.warm);
    m.topper.color.copy(palette.moon);
    m.topper.emissive.copy(palette.primary);
    this.lightsUniforms.uLightA.value.copy(palette.lightA);
    this.lightsUniforms.uLightB.value.copy(palette.lightB);
    this.wireMat.color.copy(palette.primaryDeep);
    this.topperCoreMat.color.copy(palette.moon);
    this.topperGlowMat.color.copy(palette.primary);
    this.topperHaloMat.color.copy(palette.warm);
  }

  // ───────── 由 App / 时间线驱动的状态 ─────────
  setClipY(y) {
    this.clipPlane.constant = y;
  }

  /** mode: 0 全亮, 1 自上而下点亮, 2 随机熄灭, 3 自下而上点亮 */
  setLightMode(mode, progress) {
    this.lightsUniforms.uMode.value = mode;
    if (progress !== undefined) this.lightsUniforms.uProgress.value = progress;
  }

  setLightPower(p) {
    this.lightsUniforms.uPower.value = p;
  }

  setTopperVisible(v) {
    this.topper.visible = v;
  }

  /** 点亮结局的最后一颗星：0~1 控制星光强弱 */
  setStarPower(p) {
    this.starPower = p;
  }

  /** 获取树顶星世界坐标 */
  getTopperWorldPosition(target = new THREE.Vector3()) {
    return this.topper.getWorldPosition(target);
  }

  /** 某个球/装饰是否可交互（找到被点击的 instanced mesh） */
  getInteractiveObjects() {
    return this.interactive;
  }

  update(dt, time, energy = 0) {
    this.time = time;
    if (this.autoRotate) {
      this.group.rotation.y += dt * this.rotationSpeed;
    }
    // 树枝极其轻微的自然摆动
    const sway = this.foliageSway;
    this.foliage.rotation.z = Math.sin(time * 0.46) * 0.0045 * sway;
    this.foliage.rotation.x = Math.cos(time * 0.33) * 0.0035 * sway;

    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.lightsUniforms.uTime.value = time;
    this.lightsUniforms.uPixelRatio.value = pr;
    this.lightsUniforms.uEnergy.value = energy;

    // 小星星柔和闪烁
    if (this.smallStars) {
      const pulse = 1.75 + Math.sin(time * 1.4) * 0.35 + energy * 0.6;
      this.mats.smallStar.emissiveIntensity = pulse;
    }

    // 树顶星
    if (this.topper.visible) {
      const power = clamp(this.starPower, 0, 3);
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.2);
      this.topperStar.rotation.y = Math.sin(time * 0.6) * 0.35;
      this.topperStar.rotation.z = Math.sin(time * 0.45 + 1.2) * 0.12;
      const starScale = 1 + 0.03 * Math.sin(time * 1.9) + energy * 0.05 + Math.max(0, power - 1) * 0.05;
      this.topperStar.scale.setScalar(starScale);
      this.topperCore.scale.setScalar(starScale * 0.94);
      this.mats.topper.emissiveIntensity =
        (1.35 + pulse * 0.45 + energy * 0.7) *
        (0.35 + 0.65 * Math.min(1, power)) *
        (1 + Math.max(0, power - 1) * 0.55);
      this.topperGlowMat.opacity =
        clamp(0.26 + 0.14 * pulse + energy * 0.14, 0, 1) * Math.min(1, 0.3 + power * 0.7);
      const glowScale = 2.05 + pulse * 0.25 + energy * 0.25 + Math.min(2, power) * 0.3;
      this.topperGlow.scale.set(glowScale, glowScale, 1);
      this.topperHaloMat.opacity =
        (0.028 + 0.018 * pulse + energy * 0.025) * Math.min(1.2, 0.5 + power * 0.5);
      this.topperHalo.scale.setScalar(glowScale * 1.55);
      this.topperCoreMat.opacity = 0.55 + 0.3 * pulse;
    }
  }

  dispose() {
    this.group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m.dispose());
      }
    });
    this.flareTexture?.dispose();
  }
}
