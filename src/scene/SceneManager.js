import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CameraRig } from './CameraRig.js';
import { createCanvas } from '../utils/canvas.js';

/**
 * 场景总管：渲染器、相机、Bloom 后期、灯光、环境贴图
 */
export class SceneManager {
  constructor({ canvas, quality, theme, container }) {
    this.canvas = canvas;
    this.container = container;
    this.quality = quality;
    this.theme = theme;
    this.width = 1;
    this.height = 1;
    this.clock = 0;
    this.fps = 60;
    this.bloomBase = theme.meta.bloomStrength;
    this.bloomExtra = 0; // 由 App 注入的短暂闪光 / 音乐律动

    // 渲染器（不支持 WebGL 的情况由 main.js 提前兜底）
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: quality.antialias,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = theme.meta.exposure;
    this.renderer.localClippingEnabled = true;
    this.renderer.setClearColor(0x030712, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(theme.cssPalette().bgBottom, 0.0145);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    this.rig = new CameraRig(this.camera);

    // 后期处理：Bloom
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.34, 1.05);
    this.bloomPass.enabled = quality.bloom;
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.composer.setPixelRatio(this.renderer.getPixelRatio());

    this._buildEnvironment();
    this._buildLights();
    this.resize();
  }

  /** 程序生成夜空灯光环境贴图，供金属球反射 */
  _buildEnvironment() {
    const w = 1024;
    const h = 512;
    const c = createCanvas(w, h);
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#01030a');
    g.addColorStop(0.42, '#071528');
    g.addColorStop(0.58, '#14293f');
    g.addColorStop(1, '#3a2a22');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 远处暖色灯火
    const lights = [
      [120, 300, 90, '255,180,90'],
      [400, 280, 60, '255,210,150'],
      [640, 320, 110, '255,160,80'],
      [850, 290, 80, '255,200,130'],
      [520, 370, 50, '255,220,180'],
      [260, 360, 45, '255,170,110'],
    ];
    ctx.globalCompositeOperation = 'lighter';
    lights.forEach(([x, y, r, col]) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(${col},0.9)`);
      rg.addColorStop(0.4, `rgba(${col},0.3)`);
      rg.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    });
    // 星点
    for (let i = 0; i < 220; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h * 0.55;
      ctx.fillStyle = `rgba(210,230,255,${Math.random() * 0.7})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }
    ctx.globalCompositeOperation = 'source-over';
    // 地面微光
    const gg = ctx.createLinearGradient(0, h * 0.7, 0, h);
    gg.addColorStop(0, 'rgba(120,160,210,0)');
    gg.addColorStop(1, 'rgba(170,200,240,0.35)');
    ctx.fillStyle = gg;
    ctx.fillRect(0, h * 0.7, w, h * 0.3);

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envMap = pmrem.fromEquirectangular(tex).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.34;
    pmrem.dispose();
    tex.dispose();
  }

  _buildLights() {
    this.lightsBase = {
      hemi: 0.2,
      ambient: 0.045,
      star: 16,
      fillA: 5.2,
      fillB: 3.4,
      ground: 4.0,
    };
    const B = this.lightsBase;
    this.hemi = new THREE.HemisphereLight(0x7fa7d8, 0x1a1420, B.hemi);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xfff1dc, B.ambient);
    this.scene.add(this.ambient);

    // 树顶星星主光
    this.starLight = new THREE.PointLight(0xffe2b0, B.star, 26, 1.8);
    this.starLight.position.set(0, 9.6, 0.4);
    this.scene.add(this.starLight);

    // 树周围两盏暖色补光，让金属装饰球有层次
    this.fillA = new THREE.PointLight(0xffb45c, B.fillA, 20, 1.7);
    this.fillA.position.set(5.5, 5.5, 4.5);
    this.scene.add(this.fillA);
    this.fillB = new THREE.PointLight(0xff8a6a, B.fillB, 18, 1.7);
    this.fillB.position.set(-5, 3.2, -4.5);
    this.scene.add(this.fillB);

    // 地面反射暖光（从树下向上打）
    this.groundLight = new THREE.PointLight(0xffc27a, B.ground, 14, 1.7);
    this.groundLight.position.set(0, 1.4, 2.6);
    this.scene.add(this.groundLight);
  }

  setThemePalette(palette, meta) {
    this.scene.fog.color.copy(palette.bgBottom);
    this.hemi.color.copy(palette.nebulaA).lerp(new THREE.Color('#ffffff'), 0.35);
    this.hemi.groundColor.copy(palette.bgBottom).lerp(palette.pineDark, 0.4);
    this.ambient.color.copy(palette.moon);
    this.starLight.color.copy(palette.lightA);
    this.fillA.color.copy(palette.warm);
    this.fillB.color.copy(palette.primary);
    this.groundLight.color.copy(palette.warm);
    this.bloomBase = meta.bloomStrength;
    this.bloomPass.radius = meta.bloomRadius || 0.38;
    this.renderer.toneMappingExposure = meta.exposure;
  }

  /** 设置额外 Bloom 强度（烟花、星光绽放、音乐律动） */
  setBloomExtra(v) {
    this.bloomExtra = v;
  }

  setBrightness(k) {
    // 结局第一幕：用曝光让世界暗下来
    const base = this.theme.meta.exposure;
    this.renderer.toneMappingExposure = base * k;
  }

  resize(width, height) {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.quality.dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.quality.dpr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.rig.updateDefaults(w / h);
    this.bloomPass.setSize(
      Math.max(64, Math.round(w * this.quality.bloomScale * (this.quality.mobile ? 0.6 : 1))),
      Math.max(64, Math.round(h * this.quality.bloomScale * (this.quality.mobile ? 0.6 : 1)))
    );
  }

  /** 动态分辨率调整（运行中自适应帧率） */
  setPixelRatio(dpr) {
    const min = 0.65;
    const value = Math.max(min, Math.min(dpr, this.quality.dpr));
    this.renderer.setPixelRatio(value);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(value);
    this.composer.setSize(this.width, this.height);
  }

  setBloomEnabled(enabled) {
    this.bloomPass.enabled = !!enabled;
  }

  render(dt, time) {
    this.clock = time;
    this.rig.update(dt);
    // Bloom 随主题 + 额外脉冲变化
    if (this.bloomPass.enabled) {
      this.bloomPass.strength = Math.max(0.05, this.bloomBase * this.quality.bloomScale + this.bloomExtra);
    }
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.envMap?.dispose();
    this.renderer.dispose();
  }
}
