import * as THREE from 'three';
import { gsap } from 'gsap';
import config from '../config.js';
import { ThemeManager } from './ThemeManager.js';
import { Store } from './Storage.js';
import { detectQuality } from './Quality.js';
import { UIManager } from '../ui/UIManager.js';
import { SceneManager } from '../scene/SceneManager.js';
import { Sky } from '../scene/Sky.js';
import { Snow } from '../scene/Snow.js';
import { Fireflies } from '../scene/Fireflies.js';
import { Ground } from '../scene/Ground.js';
import { MagicParticles } from '../scene/MagicParticles.js';
import { Effects } from '../scene/Effects.js';
import { StarRibbon } from '../scene/StarRibbon.js';
import { StardustTrail } from '../scene/StardustTrail.js';
import { IntroDust } from '../scene/IntroDust.js';
import { ChristmasTree } from '../tree/ChristmasTree.js';
import { Gifts } from '../tree/Gifts.js';
import { createGiftBox } from '../tree/GiftBox.js';
import { PhotoManager } from '../album/PhotoManager.js';
import { AudioManager } from '../audio/AudioManager.js';
import { TREE } from '../utils/treeShape.js';
import { buildPoster, downloadCanvas } from '../finale/poster.js';
import { clamp, formatText, prefersReducedMotion } from '../utils/math.js';
import { compressImageFile } from '../utils/canvas.js';
import { resolveAsset } from '../utils/url.js';

const STATE_BODY = {
  loading: 'loading',
  intro: 'intro',
  introOpening: 'intro',
  experience: 'experience',
  disintegrating: 'experience',
  regathering: 'experience',
  album: 'album',
  albumClosing: 'album',
  letter: 'letter',
  wish: 'wish',
  panel: 'panel',
  finale: 'finale',
  finaleAwaking: 'finale',
  finaleHeart: 'finale',
  ending: 'finale',
};

/**
 * 主控制器：状态机 + 输入系统 + 叙事时间线（开场 / 相册 / 情书 / 许愿 / 最终结局）
 */
export class App {
  constructor() {
    this.config = config;
    this.themeManager = null;
    this.store = null;
    this.ui = null;
    this.audio = null;
    this.quality = null;
    this.sceneManager = null;
    this.state = 'loading';
    this._bodyUiState = 'loading';

    this.time = 0;
    this._running = false;
    this._raf = 0;
    this._lastFrame = 0;
    this._started = false;
    this._contextLost = false;

    this._pointers = new Map();
    this._press = null;
    this._pinch = null;
    this._longPressTimer = null;
    this._lastTap = null;
    this._lastHover = 0;
    this._lastInteraction = performance.now();
    this._baseSpin = 0.05;
    this._giftBusy = false;
    this._giftUnlocked = false;
    this._labelsWereShown = false;
    this._hintTimer = null;
    this._finaleReadyTimer = null;
    this._finaleRing = null;
    this._finaleReadyForStar = false;
    this._finaleTl = null;
    this._finaleShowTl = null;
    this._posterBusy = false;
    this._reloading = false;
    this._adaptive = true;
    this._perf = { frames: 0, time: 0, steps: 0 };
    this._bloomFlash = 0;
    this._energy = 0;
    this._tmpVec = new THREE.Vector3();
    this._raycaster = new THREE.Raycaster();
    this._ndc = new THREE.Vector2();
    this._lightState = { star: 0, world: 0.75, exposure: 1 };
    this._motionEnabled = false;
    this._lastMotionShake = 0;
    this._lastMotionMag = null;
    this._shuffleLocks = { shift: null };
    this._albumIndex = 0;
    this._albumAutoplay = false;
    this._albumTimer = null;
    this._albumPrevCamera = null;
    this._introTl = null;
    this._introGiftFloat = false;
    this._introDust = null;
    this._introGift = null;
    this._introLight = null;

    this._boundTick = this._tick.bind(this);
    this._boundResize = this._scheduleResize.bind(this);
    this._boundVisibility = this._onVisibility.bind(this);
    this._boundKeyDown = this._onKeyDown.bind(this);
    this._boundWindowPointerDown = this._onWindowPointerDown.bind(this);
    this._boundWindowPointerMove = this._onWindowPointerMove.bind(this);
  }

  // ═════════════════════ 初始化 ═════════════════════
  async init() {
    const params = new URLSearchParams(window.location.search);
    let qualityArg = params.get('quality');
    if (!['high', 'medium', 'low'].includes(qualityArg)) qualityArg = this.config.quality;
    this._adaptive = params.get('noadapt') !== '1' && params.get('adaptive') !== '0';
    this.reducedMotion = prefersReducedMotion() || qualityArg === 'reduced';

    this.appEl = document.getElementById('app');
    // 仅用于开发/QA：允许在 URL 上临时指定音乐路径（?music=...）
    if (params.get('music')) this.config.music.src = params.get('music');
    this.canvas = document.getElementById('scene');
    this.stardustCanvas = document.getElementById('stardust');

    // 存储 / 主题（记住上次选的主题）
    this.store = new Store(this.config.storagePrefix);
    const storedTheme = this.store.getTheme();
    const initialTheme = storedTheme || this.config.defaultTheme;
    this.themeManager = new ThemeManager(initialTheme);
    this.themeManager.applyCss(this.themeManager.currentKey, true);

    // 界面
    this.ui = new UIManager(this.config, {
      onSkipIntro: () => this._skipIntro(),
      onToggleMusic: () => this._toggleMusic(),
      onThemeNext: () => this._cycleTheme(),
      onProgressClick: () => this._openPanel(),
      onAlbumClose: () => this._closeAlbum(),
      onAlbumPrev: () => this._stepAlbum(-1),
      onAlbumNext: () => this._stepAlbum(1),
      onAlbumSwipe: (dir) => this._stepAlbum(dir),
      onAlbumAutoplayToggle: () => this._toggleAlbumAutoplay(),
      onOpenMemory: (i) => this._openAlbumFromPanel(i),
      onAddPhoto: (data) => this._addPhoto(data),
      onResetProgress: () => this._resetProgress(),
      onReplayIntro: () => this._reload(),
      onBlizzard: () => this._triggerBlizzard(),
      onClosePanel: () => this._closePanel(),
      onWishSubmit: (text) => this._submitWish(text),
      onWishClose: (skipped) => this._closeWish(skipped),
      onWishShown: (text) => this._afterWishShown(text),
      onLetterUnfold: () => this.audio?.sfxPaper(),
      onLetterPaper: () => {},
      onLetterDone: () => this.audio?.sfxChime(),
      onLetterClose: () => this._afterLetterClose(),
      onReplayAll: () => this._reload(),
      onSavePoster: () => this._savePoster(),
    });
    this.ui.updateThemePalette(this.themeManager.cssPalette());
    this.ui.setState('loading');

    // 画质
    this.quality = detectQuality({
      override: qualityArg,
      density: this.config.particleDensity,
    });
    if (this.reducedMotion) {
      this.quality.reducedMotion = true;
      this.quality.counts.magic = Math.min(this.quality.counts.magic, 9000);
      this.quality.counts.needles = Math.min(this.quality.counts.needles, 2600);
    }
    if (params.get('nobloom') === '1') this.quality.bloom = false;

    // 渲染器与场景
    this.sceneManager = new SceneManager({
      canvas: this.canvas,
      quality: this.quality,
      theme: this.themeManager,
      container: this.appEl,
    });
    const sm = this.sceneManager;

    // 音频
    this.audio = new AudioManager(this.config.music);
    this.audio.muted = this.store.getMuted();
    this.ui.setMusicState(!this.audio.muted);

    // 场景系统
    this.sky = new Sky({ scene: sm.scene, quality: this.quality, theme: this.themeManager, counts: this.quality.counts });
    this.snow = new Snow({ scene: sm.scene, quality: this.quality, theme: this.themeManager, counts: this.quality.counts });
    this.fireflies = new Fireflies({
      scene: sm.scene,
      theme: this.themeManager,
      count: this.quality.counts.fireflies,
    });
    this.ground = new Ground({
      scene: sm.scene,
      quality: this.quality,
      theme: this.themeManager,
      counts: this.quality.counts,
    });
    this.starRibbon = new StarRibbon({
      scene: sm.scene,
      theme: this.themeManager,
      quality: this.quality,
    });
    this.tree = new ChristmasTree({
      scene: sm.scene,
      quality: this.quality,
      theme: this.themeManager,
      counts: this.quality.counts,
    });
    this.magic = new MagicParticles({
      scene: sm.scene,
      quality: this.quality,
      theme: this.themeManager,
      counts: this.quality.counts,
      name: this.config.recipient,
    });
    this.effects = new Effects({
      scene: sm.scene,
      quality: this.quality,
      theme: this.themeManager,
      pointerCamera: sm.camera,
    });
    this.photos = new PhotoManager({
      scene: sm.scene,
      tree: this.tree,
      quality: this.quality,
      theme: this.themeManager,
      config: this.config,
      store: this.store,
    });
    this.gifts = new Gifts({ scene: sm.scene, theme: this.themeManager });
    this.stardust = new StardustTrail(this.stardustCanvas, this.themeManager);

    // 开场礼物盒与星尘
    this._buildIntroProps();

    // 主题同步
    this._applyTheme(this.themeManager.current, this.themeManager.currentKey);
    this._themeUnsub = this.themeManager.onChange((palette, key) => this._applyTheme(palette, key));

    // 加载照片（核心资源）
    try {
      document.getElementById('loaderText').textContent = '正在挂起这一年的回忆…';
      await Promise.race([
        (async () => {
          if (document.fonts?.ready) await document.fonts.ready;
        })(),
        new Promise((r) => setTimeout(r, 2200)),
      ]);
      await this.photos.init();
    } catch (e) {
      console.warn('[photos] 初始化失败，使用空相册', e);
      this.photos.photos = [];
    }

    // 初始状态与相机
    this._resize();
    const introFit = 2.65 / (0.766 * Math.max(0.42, sm.camera.aspect));
    this._introRadius = Math.max(5.4, introFit);
    sm.rig.jumpTo({ theta: 0.35, phi: 1.32, radius: this._introRadius, targetY: 1.0 });
    sm.rig.control.enabled = false;
    this.tree.setClipY(-1.5);
    this.tree.setTopperVisible(false);
    this.tree.setLightMode(1, 0);
    this.tree.setLightPower(1);
    this.tree.setStarPower(0);
    this.tree.rotationSpeed = 0;
    this.tree.autoRotate = true;
    this.tree.group.visible = true;
    this.magic.resetStage({ p1: 0, p2: 0, opacity: 0 });
    this.photos.setVisible(false);
    this.gifts.setVisible(false);
    this.gifts.setLockedVisual(true);
    this._giftUnlocked = false;
    this._introGift.visible = true;
    this._introGift.scale.set(1, 1, 1);
    this._introGiftFloat = true;
    this._introDust.mat.uniforms.uOpacity.value = 1;
    this._introDust.points.scale.set(1, 1, 1);

    // 已许下的愿望 → 夜空里的星星
    const wishes = this.store.getWishes();
    let changed = false;
    wishes.forEach((w) => {
      if (typeof w.starSeed !== 'number') {
        w.starSeed = Math.random() * 100000;
        changed = true;
      }
      this.sky.addWishStar(w);
    });
    if (changed) this.store.write('wishes', wishes);

    // 设备动作 / 摇一摇
    this._setupShake();

    // 输入、窗口事件
    this._bindInput();
    window.addEventListener('resize', this._boundResize, { passive: true });
    window.addEventListener('orientationchange', this._boundResize, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', this._boundResize, { passive: true });
    }
    document.addEventListener('visibilitychange', this._boundVisibility);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this._handleContextLost();
    });

    // 初始进度
    this._refreshProgress();
    this._refreshGiftLock(false);

    // 进入开场
    this._setState('intro', 'intro');
    this._introStartTime = performance.now();
    this._started = true;
    this._startedAt = performance.now();
    this._running = true;
    this._lastFrame = performance.now();
    this._raf = requestAnimationFrame(this._boundTick);

    // 首帧渲染后淡出加载层，再浮现开场文字
    requestAnimationFrame(() => {
      this.ui.hideLoader();
      setTimeout(() => {
        if (this.state === 'intro') this.ui.revealIntro();
      }, 700);
    });
  }

  _buildIntroProps() {
    const sm = this.sceneManager;
    const palette = this.themeManager.current;
    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.pine).lerp(new THREE.Color(palette.bgBottom), 0.34),
      roughness: 0.34,
      metalness: 0.32,
      envMapIntensity: 1.15,
    });
    const ribbonMat = new THREE.MeshPhysicalMaterial({
      color: palette.primary.clone(),
      roughness: 0.24,
      metalness: 0.5,
      clearcoat: 0.7,
      clearcoatRoughness: 0.28,
      sheen: 0.9,
      sheenColor: palette.warm.clone(),
    });
    const gift = createGiftBox({
      size: 1.55,
      bodyMaterial: bodyMat,
      ribbonMaterial: ribbonMat,
    });
    gift.position.set(0, 0.03, 0.35);
    gift.rotation.y = -0.32;
    gift.userData.glowMat.color.copy(palette.primary);
    gift.userData.glowMat.opacity = 0.16;
    gift.userData.glow.scale.setScalar(1.55 * 3.2);
    sm.scene.add(gift);
    this._introGift = gift;

    this._introLight = new THREE.PointLight(palette.primary, 0, 8, 1.8);
    this._introLight.position.set(0, 2.2, 1.0);
    sm.scene.add(this._introLight);

    this._introDust = new IntroDust({
      scene: sm.scene,
      theme: this.themeManager,
      count: this.quality.mobile ? 260 : 520,
      center: new THREE.Vector3(0, 1.15, 0.35),
    });
  }

  // ═════════════════════ 主题 ═════════════════════
  _applyTheme(palette, key) {
    const meta = this.themeManager.themes[key] || this.themeManager.meta;
    this.sceneManager.setThemePalette(palette, meta);
    this.sky.applyTheme(palette, key);
    this.snow.applyTheme(palette);
    this.fireflies.applyTheme(palette);
    this.starRibbon?.applyTheme(palette);
    this.ground.applyTheme(palette);
    this.tree.applyTheme(palette, key);
    this.magic.applyTheme(palette);
    this.effects.applyTheme(palette);
    this.photos.setTheme(palette);
    this.gifts.applyTheme(palette, key);
    this.stardust?.setTheme(palette);
    this._introDust?.applyTheme(palette);
    if (this._introGift) {
      const d = this._introGift.userData;
      d.bodyMat.color.copy(palette.pine).lerp(palette.bgBottom, 0.34);
      d.ribbonMat.color.copy(palette.primary);
      d.ribbonMat.sheenColor.copy(palette.warm);
      d.goldMat.color.copy(palette.primary);
      d.glowMat.color.copy(palette.primary);
    }
  }

  _cycleTheme() {
    if (!['experience', 'disintegrating', 'regathering'].includes(this.state)) return;
    const nextKey = this.themeManager.next();
    this.store.setTheme(nextKey);
    this.ui.updateThemePalette(this.themeManager.cssPalette());
    this.ui.themeToast(this.config.ui.themes[nextKey] || nextKey);
    this.audio?.sfxChime();
    const palette = this.themeManager.themes[nextKey].palette;
    this.effects.shockwave(new THREE.Vector3(0, 4.7, 0), {
      color: palette.primary,
      maxRadius: 9,
      duration: 2.0,
      rings: 2,
    });
    this.effects.starRain(70, 1.8);
    this._pulseBloom(0.25, 1.6);
    this._markInteraction();
  }

  _pulseBloom(amount = 0.3, duration = 1.5) {
    this._bloomFlash = Math.max(this._bloomFlash, amount);
    clearTimeout(this._bloomTimer);
    this._bloomTimer = setTimeout(() => {
      this._bloomFlash = 0;
    }, duration * 1000);
  }

  // ═════════════════════ 主循环 ═════════════════════
  _tick(now) {
    if (!this._running) return;
    this._raf = requestAnimationFrame(this._boundTick);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this._lastFrame) / 1000));
    this._lastFrame = now;
    const dt = rawDt * this.config.animationSpeed;
    this.time += dt;
    const time = this.time;

    // 音频分析
    this.audio.update();
    this._energy =
      this.audio.started && !this.audio.muted
        ? clamp(0.03 + (this.audio.levels.energy || 0) * 1.1, 0, 1)
        : 0.03 + 0.02 * Math.sin(time * 0.9);
    const energy = this._energy;

    // 光照
    this._updateLights(energy);

    // 旋转（停止操作一段时间后恢复）
    this._updateSpin(dt, now);

    // 系统更新
    this.sky.update(dt, time);
    this.snow.update(dt, time);
    this.fireflies.update(dt, time);
    const ribbonTarget = ['experience', 'album', 'albumClosing', 'letter', 'wish', 'panel', 'regathering'].includes(
      this.state
    )
      ? 0.72
      : 0;
    this.starRibbon.update(dt, time, ribbonTarget);
    this.ground.update(dt, time, energy);
    this.tree.update(dt, time, energy);
    this.magic.update(dt, time, energy);
    this.effects.update(dt, time);
    this.photos.update(dt, time, energy);
    this.gifts.update(dt, time, energy);
    this.stardust.update(rawDt);
    this._introDust?.update(dt, time);

    // 开场礼物盒浮动
    if (this.state === 'intro' && this._introGiftFloat && this._introGift) {
      const g = this._introGift;
      g.position.y = 0.03 + Math.sin(time * 1.2) * 0.06;
      g.rotation.y = -0.32 + Math.sin(time * 0.45) * 0.08;
      g.userData.glowMat.opacity = 0.16 + 0.06 * Math.sin(time * 2.2);
      if (this._introLight) this._introLight.intensity = 2.6 + 1.4 * Math.sin(time * 1.6);
    }

    // 结局照片环旋转
    if (this._finaleRing) {
      this._finaleRing.rotation.y += dt * 0.075;
      this._finaleRing.rotation.x = Math.sin(time * 0.22) * 0.035;
    }

    // 界面闲置透明 & 礼物标签
    const idle =
      this.state === 'experience' &&
      now - this._lastInteraction > this.config.ui.idleDimAfter * 1000;
    document.body.classList.toggle('is-idle', idle);
    if (this.state === 'experience') {
      this._updateGiftLabels();
      this._labelsWereShown = true;
    } else if (this._labelsWereShown) {
      this.ui.hideGiftLabels();
      this._labelsWereShown = false;
    }

    // Bloom 与音乐律动 / 心跳
    let bloomExtra = this._bloomFlash + energy * 0.04;
    if (
      (this.state === 'finaleHeart' || this.state === 'ending') &&
      this.magic.uniforms.uHeart.value > 0.5
    ) {
      const beat = Math.pow(0.5 + 0.5 * Math.sin(time * 3.15), 4);
      bloomExtra += beat * 0.1;
    }
    this.sceneManager.setBloomExtra(bloomExtra);
    this._bloomFlash *= Math.exp(-rawDt * 1.5);

    this._updatePerf(rawDt, now);
    this.sceneManager.render(dt, time);
  }

  _updateLights(energy) {
    const sm = this.sceneManager;
    const b = sm.lightsBase;
    const L = this._lightState;
    const topper = this.tree.getTopperWorldPosition(this._tmpVec);
    sm.starLight.position.copy(topper);
    sm.starLight.intensity = b.star * L.star * (1 + energy * 0.18);
    sm.fillA.intensity = b.fillA * L.world * (1 + energy * 0.1);
    sm.fillB.intensity = b.fillB * L.world * (1 + energy * 0.1);
    sm.groundLight.intensity = b.ground * L.world;
    sm.hemi.intensity = b.hemi * (0.35 + 0.65 * L.world) * (1 + energy * 0.08);
    sm.ambient.intensity = b.ambient * (0.3 + 0.7 * L.world);
    sm.setBrightness(L.exposure);
  }

  _updateSpin(dt, now) {
    let target = 0;
    if (
      this.state === 'experience' &&
      !this._giftBusy &&
      !this.sceneManager.rig.dragging &&
      now - this._lastInteraction > 1600
    ) {
      target = this._baseSpin;
    }
    this.tree.rotationSpeed += (target - this.tree.rotationSpeed) * Math.min(1, dt * 1.6);
  }

  _updatePerf(dt, now) {
    this._perf.frames++;
    this._perf.time += dt;
    if (this._perf.time >= 2.6) {
      const fps = this._perf.frames / this._perf.time;
      if (this._adaptive && fps < 26 && this._perf.steps < 3 && now - this._startedAt > 6000) {
        this._perf.steps++;
        const sm = this.sceneManager;
        const cur = sm.renderer.getPixelRatio();
        sm.setPixelRatio(Math.max(0.65, cur * 0.82));
        if (this._perf.steps >= 2 && this.sceneManager.bloomPass.enabled) {
          this.quality.bloom = false;
          this.sceneManager.setBloomEnabled(false);
        }
      }
      this._perf.frames = 0;
      this._perf.time = 0;
    }
  }

  // ═════════════════════ 开场 ═════════════════════
  _openIntro() {
    if (this.state !== 'intro') return;
    this._setState('introOpening', 'intro');
    this._introGiftFloat = false;
    this.audio.setIntensity('intro');
    this.audio
      .unlock()
      .then(() => this.audio.sfxOpen())
      .catch(() => {});
    this._requestMotionPermission();
    this.ui.hideIntroCopy();
    this._markInteraction();

    const rig = this.sceneManager.rig;
    if (this.reducedMotion) {
      // 减少动态效果：直接短切到完整场景
      this._introTl = gsap.delayedCall(0.35, () => {
        if (this.state !== 'introOpening') return;
        this._finishIntroInstant();
        this._enterExperience();
      });
      return;
    }

    const tree = this.tree;
    const magic = this.magic;
    const gift = this._introGift;
    const d = gift.userData;
    const cards = this.photos.cards;
    const gifts = this.gifts;

    const tl = gsap.timeline({
      defaults: { ease: 'sine.inOut' },
      onComplete: () => {
        this._introTl = null;
        if (this.state === 'introOpening') this._enterExperience();
      },
    });
    this._introTl = tl;

    // 初始整理（保证重复安全）
    tl.call(
      () => {
        magic.resetStage({ p1: 0, p2: 0, scatter: 0, heart: 0, text: 0, opacity: 1 });
        magic.setGiftCenter(new THREE.Vector3(0, 1.75, 0.35));
        tree.setClipY(-1.5);
        tree.setLightMode(1, 0);
        tree.setLightPower(1);
        tree.setTopperVisible(false);
        tree.setStarPower(0);
        tree.topper.position.set(0, 15.5, 0);
        tree.topper.scale.set(1.4, 1.4, 1.4);
        this.lightStateSet(0, 0.75, 1);
        gifts.setVisible(false);
        gifts.group.position.y = 0;
        gifts.boxes.forEach((b) => b.scale.set(1, 1, 1));
        this.photos.setVisible(false);
        cards.forEach((c) => c.anchorGroup.scale.set(0.02, 0.02, 0.02));
        this._introDust.mat.uniforms.uOpacity.value = 1;
        this._introDust.points.scale.set(1, 1, 1);
        this._introLight.intensity = 0;
      },
      null,
      0
    );

    // 礼物盒开启
    tl.to(d.lid.position, { y: d.baseLidY + 0.42 * d.size, duration: 0.95, ease: 'back.out(1.5)' }, 0)
      .to(d.lid.rotation, { x: -0.92, duration: 1.05, ease: 'power2.out' }, 0.05)
      .to(d.glowMat, { value: 0.95, duration: 0.8 }, 0.1)
      .to(gift.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 1.0, ease: 'power2.in' }, 1.55)
      .to(this._introLight, { intensity: 12, duration: 0.8 }, 0)
      .to(this._introLight, { intensity: 0, duration: 2.2 }, 1.9)
      .to(this._introDust.mat.uniforms.uOpacity, { value: 0, duration: 1.5 }, 0.3)
      .to(this._introDust.points.scale, { x: 1.6, y: 1.6, z: 1.6, duration: 1.5 }, 0.3)
      .call(
        () => {
          gift.visible = false;
          this._introDust.points.visible = false;
        },
        null,
        2.65
      );

    // 镜头：靠近 → 中景 → 全景
    tl.to(
      rig.goal,
      {
        radius: Math.max(7.6, rig.defaults.radius * 0.46),
        targetY: 2.8,
        phi: 1.33,
        theta: 0.28,
        duration: 1.6,
        ease: 'power2.out',
      },
      0.1
    )
      .to(
        rig.goal,
        {
          radius: rig.defaults.radius,
          targetY: rig.defaults.targetY,
          theta: rig.defaults.theta,
          phi: rig.defaults.phi,
          duration: 3.5,
          ease: 'power2.inOut',
        },
        1.75
      )
      .to(this._lightState, { world: 1, duration: 2.2 }, 0.4);

    // 粒子：爆发 → 星云 → 汇聚成树
    tl.to(magic.uniforms.uP1, { value: 1, duration: 2.2, ease: 'power2.out' }, 0.15)
      .to(magic.uniforms.uP2, { value: 1, duration: 3.2, ease: 'sine.inOut' }, 1.55)
      .to(tree.clipPlane, { constant: 10.5, duration: 3.2, ease: 'sine.inOut' }, 1.55);

    // 树顶星从天空落下
    tl.call(
      () => {
        tree.setTopperVisible(true);
        tree.topper.position.set(0, 15.5, 0);
        tree.topper.scale.set(1.4, 1.4, 1.4);
        tree.setStarPower(0);
      },
      null,
      1.95
    )
      .to(tree.topper.position, { y: TREE.starY, duration: 2.0, ease: 'power2.in' }, 2.0)
      .to(tree.topper.scale, { x: 1, y: 1, z: 1, duration: 2.0, ease: 'power2.in' }, 2.0)
      .to(this._lightState, { star: 0.9, duration: 0.8, ease: 'power2.out' }, 4.0)
      .call(
        () => {
          tree.setStarPower(1.3);
          tree.setLightMode(1, 0);
          this.audio.sfxStar();
          this._pulseBloom(0.22, 1.6);
          const starPos = tree.getTopperWorldPosition(new THREE.Vector3());
          this.effects.shockwave(starPos, {
            color: this.themeManager.current.warm,
            maxRadius: 11,
            duration: 2.2,
            rings: 2,
          });
          this._markInteraction();
        },
        null,
        4.0
      )
      .to(tree.lightsUniforms.uProgress, { value: 1, duration: 1.9, ease: 'sine.inOut' }, 4.08);

    // 照片依次挂上（先缩小，再弹出）
    tl.call(
      () => {
        this.photos.setVisible(true);
        cards.forEach((c) => c.anchorGroup.scale.set(0.02, 0.02, 0.02));
      },
      null,
      4.48
    )
      .to(
        cards.map((c) => c.anchorGroup.scale),
        { x: 1, y: 1, z: 1, duration: 0.72, stagger: 0.075, ease: 'back.out(1.5)' },
        4.55
      );

    // 礼物盒从雪地里出现
    tl.call(
      () => {
        gifts.setVisible(true);
        gifts.boxes.forEach((b) => b.scale.set(0.02, 0.02, 0.02));
        gifts.setLockedVisual(!this._giftUnlocked);
      },
      null,
      4.78
    ).to(
      gifts.boxes.map((b) => b.scale),
      { x: 1, y: 1, z: 1, duration: 0.65, stagger: 0.09, ease: 'back.out(1.5)' },
      4.85
    );

    // 粒子退场、灯光交还真实圣诞树
    tl.to(magic.uniforms.uOpacity, { value: 0, duration: 1.75, ease: 'sine.inOut' }, 4.65)
      .call(
        () => {
          tree.setLightMode(0, 1);
          tree.setLightPower(1);
        },
        null,
        6.02
      )
      .to({}, { duration: 0.38 }, 6.05);
  }

  lightStateSet(star, world, exposure = 1) {
    this._lightState.star = star;
    this._lightState.world = world;
    this._lightState.exposure = exposure;
  }

  _skipIntro() {
    if (this.state !== 'intro' && this.state !== 'introOpening') return;
    if (this.state === 'intro') {
      this.audio.setIntensity('normal');
      this.audio.unlock().catch(() => {});
      this._requestMotionPermission();
    }
    if (this._introTl) {
      this._introTl.kill();
      this._introTl = null;
    }
    this._introGiftFloat = false;
    this._finishIntroInstant();
    this._enterExperience();
  }

  _finishIntroInstant() {
    const tree = this.tree;
    const magic = this.magic;
    const rig = this.sceneManager.rig;
    gsap.killTweensOf(rig.goal);
    gsap.killTweensOf([magic.uniforms.uP1, magic.uniforms.uP2, magic.uniforms.uOpacity]);
    gsap.killTweensOf(tree.clipPlane);
    gsap.killTweensOf(tree.topper.position);
    gsap.killTweensOf(tree.topper.scale);
    gsap.killTweensOf(tree.topper);
    gsap.killTweensOf(this._lightState);
    magic.resetStage({ p1: 1, p2: 1, scatter: 0, heart: 0, text: 0, opacity: 0 });
    tree.setClipY(10.5);
    tree.setTopperVisible(true);
    tree.topper.position.set(0, TREE.starY, 0);
    tree.topper.scale.set(1, 1, 1);
    tree.setStarPower(1);
    tree.setLightMode(0, 1);
    tree.setLightPower(1);
    this.lightStateSet(1, 1, 1);
    this.photos.setVisible(true);
    this.photos.cards.forEach((c) => c.anchorGroup.scale.set(1, 1, 1));
    this.gifts.setVisible(true);
    this.gifts.boxes.forEach((b) => b.scale.set(1, 1, 1));
    this.gifts.group.position.y = 0;
    this.gifts.setLockedVisual(!this._giftUnlocked);
    this._introGift.visible = false;
    this._introGift.scale.set(1, 1, 1);
    this._introLight.intensity = 0;
    this._introDust.mat.uniforms.uOpacity.value = 0;
    this._introDust.points.visible = false;
    rig.jumpTo({
      theta: rig.defaults.theta,
      phi: rig.defaults.phi,
      radius: rig.defaults.radius,
      targetY: rig.defaults.targetY,
    });
    tree.rotationSpeed = 0;
  }

  _enterExperience() {
    if (this._enteredExperience && this.state === 'experience') return;
    this._enteredExperience = true;
    this._setState('experience', 'experience');
    this.ui.hideIntroCopy();
    const rig = this.sceneManager.rig;
    rig.control.enabled = true;
    rig.dragging = false;
    rig.velocity.theta = 0;
    rig.velocity.phi = 0;
    this.tree.autoRotate = true;
    this.tree.setLightMode(0, 1);
    this.tree.setLightPower(1);
    this.tree.setStarPower(1);
    this.photos.setVisible(true);
    this.gifts.setVisible(true);
    this.gifts.setLockedVisual(!this._giftUnlocked);
    this.ui.setMusicState(!this.audio.muted);
    this.ui.hideGiftLabels();
    this._labelsWereShown = false;
    this._giftBusy = false;
    this._disintegrating = false;
    this.audio.setIntensity('normal');
    this._lastInteraction = performance.now();
    document.body.classList.remove('is-idle');
    this._refreshProgress();
    this._refreshGiftLock(false);
    this._showHint();
  }

  _showHint() {
    clearTimeout(this._hintTimer);
    this.ui.setHintVisible(true);
    this._hintTimer = setTimeout(() => this.ui.setHintVisible(false), this.config.ui.hintDuration);
  }

  // ═════════════════════ 输入 ═════════════════════
  _bindInput() {
    const c = this.canvas;
    this._onDown = (e) => this._pointerDown(e);
    this._onMove = (e) => this._pointerMove(e);
    this._onUp = (e) => this._pointerUp(e);
    this._onCancel = (e) => this._pointerCancel(e);
    this._onLeave = (e) => this._pointerLeave(e);
    this._onWheel = (e) => this._wheel(e);
    c.addEventListener('pointerdown', this._onDown, { passive: false });
    c.addEventListener('pointermove', this._onMove, { passive: false });
    c.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointercancel', this._onCancel);
    c.addEventListener('pointerleave', this._onLeave);
    c.addEventListener('wheel', this._onWheel, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this._boundKeyDown);
    window.addEventListener('pointerdown', this._boundWindowPointerDown, true);
    window.addEventListener('pointermove', this._boundWindowPointerMove, { passive: true });
  }

  _onWindowPointerDown(e) {
    if (this.state === 'experience') {
      this._lastInteraction = performance.now();
      document.body.classList.remove('is-idle');
    }
  }

  _onWindowPointerMove() {
    if (this.state !== 'experience') return;
    const now = performance.now();
    if (now - this._lastInteraction > 70) {
      this._lastInteraction = now;
      if (document.body.classList.contains('is-idle')) document.body.classList.remove('is-idle');
    }
  }

  _markInteraction() {
    this._lastInteraction = performance.now();
    if (document.body.classList.contains('is-idle')) document.body.classList.remove('is-idle');
  }

  _clearLongPress() {
    if (this._longPressTimer) {
      clearTimeout(this._longPressTimer);
      this._longPressTimer = null;
    }
  }

  _pointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const st = this.state;
    if (st === 'experience' && this._giftBusy) return;
    if (!['intro', 'experience', 'finale'].includes(st)) return;
    e.preventDefault();
    const x = e.clientX;
    const y = e.clientY;
    this._pointers.set(e.pointerId, { x, y });
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
    this._markInteraction();
    if (this._pointers.size === 1) {
      const hit = this._pickAt(x, y);
      this._press = {
        id: e.pointerId,
        x,
        y,
        lastX: x,
        lastY: y,
        startTime: performance.now(),
        moved: 0,
        dragging: false,
        longPress: false,
        cancelled: false,
        hitAtDown: hit,
      };
      if (st === 'experience' && (!hit || hit.kind === 'ornament')) {
        this._clearLongPress();
        this._longPressTimer = setTimeout(() => this._maybeBeginDisintegrate(), 560);
      }
    } else if (this._pointers.size === 2) {
      this._clearLongPress();
      if (this._press) this._press.cancelled = true;
      const pts = [...this._pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this._pinch = { prev: dist };
    }
  }

  _pointerMove(e) {
    const st = this.state;
    if (!this._pointers.has(e.pointerId)) {
      // 悬停
      if (st === 'intro' || st === 'experience' || st === 'finale') {
        if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
          this.stardust.move(e.clientX, e.clientY);
          this._maybeUpdateHover(e.clientX, e.clientY);
        }
      }
      return;
    }
    const p = this._pointers.get(e.pointerId);
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (st === 'intro' || st === 'experience' || st === 'finale' || st === 'regathering') {
      this.stardust.move(e.clientX, e.clientY);
    }

    if (this._pinch && this._pointers.size >= 2) {
      if (st === 'experience') {
        const pts = [...this._pointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const prev = this._pinch.prev || dist;
        this.sceneManager.rig.zoom(((prev - dist) / Math.max(40, prev)) * 1.35);
        this._pinch.prev = dist;
        this._markInteraction();
      }
      return;
    }

    const press = this._press;
    if (!press || press.id !== e.pointerId) return;
    press.moved += Math.hypot(dx, dy);

    if (st === 'experience' && !press.longPress && !press.cancelled) {
      if (!press.dragging && press.moved > 7) {
        press.dragging = true;
        this._clearLongPress();
        this.sceneManager.rig.dragging = true;
        this.ui.setHintVisible(false);
        this.ui.hideGiftLabels();
        this._labelsWereShown = false;
        this.canvas.style.cursor = 'grabbing';
      }
      if (press.dragging) {
        this.sceneManager.rig.drag(dx, dy);
        this._markInteraction();
      }
    }
  }

  _pointerUp(e) {
    if (!this._pointers.has(e.pointerId)) return;
    const x = e.clientX;
    const y = e.clientY;
    this._pointers.delete(e.pointerId);
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* ignore */
    }
    this._clearLongPress();
    if (this._pinch) {
      if (this._pointers.size < 2) this._pinch = null;
      if (this._pointers.size === 0) this._press = null;
      return;
    }
    const press = this._press;
    if (!press || press.id !== e.pointerId) {
      if (this._pointers.size === 0) this._press = null;
      return;
    }
    this._press = null;
    this.stardust.reset();

    if (press.cancelled) return;
    if (press.longPress) {
      this._endDisintegrate();
      return;
    }
    if (press.dragging) {
      if (this.state === 'disintegrating') this._endDisintegrate();
      else {
        this.sceneManager.rig.endDrag();
        this.sceneManager.rig.dragging = false;
        this.canvas.style.cursor = 'grab';
      }
      return;
    }
    const dt = performance.now() - press.startTime;
    const moved = press.moved + Math.hypot(x - press.lastX, y - press.lastY);
    if (moved < 9 && dt < 700) {
      const hit = this._pickAt(x, y);
      this._handleTap(x, y, hit);
    }
  }

  _pointerCancel(e) {
    if (!this._pointers.has(e.pointerId)) return;
    this._pointers.delete(e.pointerId);
    this._clearLongPress();
    if (this._pinch) {
      this._pinch = null;
      this._press = null;
      return;
    }
    const press = this._press;
    if (!press || press.id !== e.pointerId) {
      if (this._pointers.size === 0) this._press = null;
      return;
    }
    this._press = null;
    this.stardust.reset();
    if (press.longPress) {
      this._endDisintegrate();
    } else if (press.dragging) {
      this.sceneManager.rig.endDrag();
      this.sceneManager.rig.dragging = false;
    }
  }

  _pointerLeave() {
    if (this._pointers.size === 0) {
      this.stardust.reset();
      this.canvas.style.cursor = this.state === 'experience' ? 'grab' : 'default';
    }
  }

  _wheel(e) {
    if (this.state !== 'experience') return;
    e.preventDefault();
    const rig = this.sceneManager.rig;
    if (!rig.control.enabled) return;
    rig.zoom(clamp(e.deltaY * 0.0011, -0.22, 0.22));
    this._markInteraction();
  }

  _maybeUpdateHover(x, y) {
    const now = performance.now();
    if (now - this._lastHover < 95) return;
    this._lastHover = now;
    const hit = this._pickAt(x, y);
    if (this.state === 'experience') {
      this.canvas.style.cursor = hit ? 'pointer' : this.sceneManager.rig.dragging ? 'grabbing' : 'grab';
    } else if (this.state === 'finale') {
      this.canvas.style.cursor = hit && hit.kind === 'topper' ? 'pointer' : 'default';
    } else if (this.state === 'intro') {
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
    }
  }

  _pickAt(x, y) {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const nx = ((x - rect.left) / rect.width) * 2 - 1;
    const ny = -((y - rect.top) / rect.height) * 2 + 1;
    this._ndc.set(nx, ny);
    const cam = this.sceneManager.camera;
    this._raycaster.setFromCamera(this._ndc, cam);

    let targets = [];
    if (this.state === 'intro') {
      targets = [this._introGift];
    } else if (this.state === 'finale') {
      targets = [this.tree.topper];
    } else if (this.state === 'experience' || this.state === 'regathering' || this.state === 'disintegrating') {
      targets = [
        ...this.tree.getInteractiveObjects(),
        ...this.photos.interactive,
        ...this.gifts.getInteractiveObjects(),
      ];
    } else {
      return null;
    }
    const hits = this._raycaster.intersectObjects(targets, true);
    for (const hit of hits) {
      const res = this._resolveHit(hit);
      if (res) return res;
    }
    return null;
  }

  _resolveHit(hit) {
    let node = hit.object;
    let kind = null;
    let photoIndex;
    let giftId;
    while (node) {
      if (node === this._introGift) {
        return { kind: 'introGift', point: hit.point.clone(), object: hit.object };
      }
      const u = node.userData;
      if (u && !kind) {
        if (u.kind === 'photo' && u.photoIndex !== undefined) {
          kind = 'photo';
          photoIndex = u.photoIndex;
        } else if (u.kind === 'topper') {
          kind = 'topper';
        } else if (u.kind === 'ornament') {
          kind = 'ornament';
        } else if (u.kind === 'gift' && u.giftId !== undefined) {
          kind = 'gift';
          giftId = u.giftId;
        }
      }
      node = node.parent;
    }
    if (!kind) return null;
    if (kind === 'photo') {
      if (!this.photos.isFacingCamera(photoIndex, this.sceneManager.camera)) return null;
      return { kind, photoIndex, point: hit.point.clone(), object: hit.object };
    }
    if (kind === 'gift') {
      return { kind, giftId, point: hit.point.clone(), object: hit.object };
    }
    return { kind, point: hit.point.clone(), object: hit.object };
  }

  _handleTap(x, y, hit) {
    if (this.state === 'intro') {
      this.stardust.burst(x, y, 4);
      if (hit && hit.kind === 'introGift') {
        this._openIntro();
      }
      return;
    }
    if (this.state === 'finale') {
      if (hit && hit.kind === 'topper' && this._finaleReadyForStar) {
        this._markInteraction();
        this._awakenStar();
      }
      return;
    }
    if (this.state !== 'experience') return;

    this._markInteraction();
    if (this.state !== 'experience') return;
    this.stardust.burst(x, y, 6);

    if (hit) {
      this._lastTap = null;
      if (hit.kind === 'ornament') {
        const palette = this.themeManager.current;
        this.effects.ornamentBurst(hit.point, palette.primary.clone());
        this.audio.sfxChime();
        this._pulseBloom(0.16, 1.0);
      } else if (hit.kind === 'topper') {
        const pos = this.tree.getTopperWorldPosition(new THREE.Vector3());
        this.effects.starCelebration(pos, {
          fireworks: 4,
          rain: this.quality.tier === 'low' ? 90 : 180,
        });
        this.audio.sfxStar();
        this._pulseBloom(0.38, 2.0);
        gsap.to(this.tree, {
          starPower: 2.2,
          duration: 0.25,
          ease: 'power2.out',
          overwrite: 'auto',
          onComplete: () => {
            gsap.to(this.tree, { starPower: 1, duration: 1.2, ease: 'sine.out' });
          },
        });
      } else if (hit.kind === 'photo') {
        this._openAlbum(hit.photoIndex, { autoplay: false });
      } else if (hit.kind === 'gift') {
        this._handleGiftTap(hit.giftId);
      }
      return;
    }

    // 双击背景：流星雨
    const now = performance.now();
    if (
      this._lastTap &&
      now - this._lastTap.t < 380 &&
      Math.hypot(x - this._lastTap.x, y - this._lastTap.y) < 52
    ) {
      this._lastTap = null;
      this.sky.triggerShower(this.quality.tier === 'low' ? 16 : 28, 3.2);
      this.audio.sfxChime();
      this._pulseBloom(0.25, 1.5);
    } else {
      this._lastTap = { t: now, x, y };
    }
  }

  // ═════════════════════ 长按分解 ═════════════════════
  _maybeBeginDisintegrate() {
    const press = this._press;
    if (!press || press.dragging || press.cancelled || press.longPress) return;
    if (this.state !== 'experience' || this._giftBusy) return;
    press.longPress = true;
    this._disintegrating = true;
    this._setState('disintegrating', 'experience');
    const rig = this.sceneManager.rig;
    rig.control.enabled = false;
    rig.dragging = false;
    rig.velocity.theta = 0;
    rig.velocity.phi = 0;
    this.ui.setHintVisible(false);
    this.ui.hideGiftLabels();
    this._labelsWereShown = false;
    const magic = this.magic;
    magic.uniforms.uOpacity.value = 0;
    gsap.to(magic.uniforms.uOpacity, { value: 1, duration: 0.35, ease: 'sine.out' });
    gsap.to(magic.uniforms.uScatter, { value: 1, duration: 1.25, ease: 'power2.out' });
    gsap.to(this.tree.clipPlane, { constant: -1.5, duration: 1.4, ease: 'power2.inOut' });
    gsap.to(this.tree.lightsUniforms.uPower, { value: 0, duration: 0.6, ease: 'sine.inOut' });
    gsap.to(this.photos, { floatAmount: 1, duration: 1.2, ease: 'sine.out' });
    gsap.to(this.tree.topper.position, { y: TREE.starY + 0.75, duration: 1.2, ease: 'sine.out' });
    this.audio.sfxChime();
    this._markInteraction();
  }

  _endDisintegrate() {
    if (this.state !== 'disintegrating') return;
    this._setState('regathering', 'experience');
    const magic = this.magic;
    const tl = gsap.timeline({
      defaults: { ease: 'power2.inOut' },
      onComplete: () => {
        magic.resetStage({ p1: 1, p2: 1, scatter: 0, heart: 0, text: 0, opacity: 0 });
        this.tree.setClipY(10.5);
        this.tree.setLightMode(0, 1);
        this.tree.setLightPower(1);
        this.tree.topper.position.set(0, TREE.starY, 0);
        this.photos.floatAmount = 0;
        this._disintegrating = false;
        if (this.state === 'regathering') {
          this._setState('experience', 'experience');
          const rig = this.sceneManager.rig;
          rig.control.enabled = true;
          rig.dragging = false;
          this._lastInteraction = performance.now();
          this._refreshProgress();
          this._refreshGiftLock(false);
        }
      },
    });
    this._endTl = tl;
    tl.to(magic.uniforms.uScatter, { value: 0, duration: 1.5, ease: 'power2.inOut' }, 0)
      .to(this.tree.clipPlane, { constant: 10.5, duration: 1.4, ease: 'power2.out' }, 0)
      .to(this.tree.lightsUniforms.uPower, { value: 1, duration: 1.0, ease: 'sine.out' }, 0.35)
      .to(magic.uniforms.uOpacity, { value: 0, duration: 0.85, ease: 'sine.inOut' }, 0.85)
      .to(this.photos, { floatAmount: 0, duration: 1.35, ease: 'sine.inOut' }, 0)
      .to(this.tree.topper.position, { y: TREE.starY, duration: 1.25, ease: 'sine.inOut' }, 0);
    this.audio.sfxChime();
  }

  // ═════════════════════ 相机 & 投影工具 ═════════════════════
  /** 结局中近景（爱心 / 名字）所需的最小距离 */
  _finaleNameRadius() {
    const aspect = this.sceneManager.camera.aspect || 1;
    return Math.max(17.5, 8.3 / (0.766 * Math.max(0.42, aspect)));
  }

  /** 结局全景所需的最小距离：竖屏手机也要完整容纳爱心、名字与回忆照片环 */
  _finaleWideRadius() {
    const aspect = this.sceneManager.camera.aspect || 1;
    return Math.max(17.5, 13.5 / (0.766 * Math.max(0.42, aspect)));
  }

  _projectToScreen(vec3) {
    const v = vec3.clone().project(this.sceneManager.camera);
    return {
      x: (v.x * 0.5 + 0.5) * window.innerWidth,
      y: (-v.y * 0.5 + 0.5) * window.innerHeight,
      behind: v.z > 1,
    };
  }

  _updateGiftLabels() {
    if (!this.gifts.group.visible) {
      this.ui.hideGiftLabels();
      return;
    }
    const cam = this.sceneManager.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const items = [];
    const labels = this.config.gifts.labels;
    const labelsUnlocked = this.config.gifts.labelsUnlocked;
    for (let i = 0; i < 4; i++) {
      this.gifts.getLabelPosition(i, this._tmpVec);
      this._tmpVec.project(cam);
      const x = (this._tmpVec.x * 0.5 + 0.5) * w;
      const y = (-this._tmpVec.y * 0.5 + 0.5) * h;
      const visible =
        this._tmpVec.z > -1 &&
        this._tmpVec.z < 1 &&
        x > -80 &&
        x < w + 80 &&
        y > 70 &&
        y < h - 90 &&
        !this.sceneManager.rig.dragging;
      const locked = i === 3 && !this._giftUnlocked;
      const label =
        i === 3 ? (this._giftUnlocked ? labelsUnlocked[3] : labels[3]) : labels[i];
      items.push({ x, y, visible, label, locked });
    }
    this.ui.updateGiftLabels(items);
  }

  _hideGiftLabels() {
    this.ui.hideGiftLabels();
    this._labelsWereShown = false;
  }

  // ═════════════════════ 进度与礼物解锁 ═════════════════════
  _refreshProgress() {
    const found = this.photos.getViewedCount();
    const total = this.photos.count;
    const all = this.photos.allViewed();
    this.ui.setProgress(found, total, all && this.config.finale.enabled);
  }

  _markViewed(index) {
    const photo = this.photos.getPhoto(index);
    if (!photo) return false;
    const isNew = this.photos.markViewed(photo.id);
    if (isNew) {
      this._refreshProgress();
      this.audio.sfxWish();
    }
    if (this.photos.allViewed()) this._handleAllViewed();
    return isNew;
  }

  _refreshGiftLock(animate = true) {
    if (this.config.finale.enabled && this.photos.allViewed()) {
      if (!this._giftUnlocked) {
        this._giftUnlocked = true;
        this.gifts.unlock(animate);
      }
    } else if (!this._giftUnlocked) {
      this.gifts.setLockedVisual(true);
    }
  }

  _handleAllViewed() {
    if (!this.config.finale.enabled) return;
    if (this._giftUnlocked) return;
    this._giftUnlocked = true;
    this.gifts.unlock(true);
    this.audio.sfxWish();
    this._pulseBloom(0.25, 2);
    this.effects.starRain(70, 1.8);
    this.ui.toast(this.config.gifts.allFoundMessage, 3200);
    if (this.state === 'panel') this._refreshPanel();
  }

  // ═════════════════════ 礼物交互 ═════════════════════
  _handleGiftTap(index) {
    if (this.state !== 'experience' || this._giftBusy) return;
    if (index === 3) {
      if (!this.config.finale.enabled) {
        this.ui.toast(this.config.gifts.lockedMessage, 2200);
        return;
      }
      if (!this._giftUnlocked) {
        this.ui.toast(this.config.gifts.lockedMessage, 2600);
        this.audio.sfxPop();
        this._nudgeGift(3);
        return;
      }
      this._giftBusy = true;
      this.gifts.open(3, { duration: 1.15 });
      this.audio.sfxStar();
      this._pulseBloom(0.5, 2.0);
      setTimeout(() => {
        if (this.state === 'experience') this._startFinale();
      }, 820);
      return;
    }
    this._giftBusy = true;
    this.gifts.open(index);
    this.audio.sfxPop();
    this._pulseBloom(0.18, 1.0);
    if (index === 0) {
      setTimeout(() => this._openLetterGift(), 520);
    } else if (index === 1) {
      setTimeout(() => this._startMemoriesSlideshow(), 560);
    } else if (index === 2) {
      setTimeout(() => this._openWishGift(), 480);
    }
  }

  _nudgeGift(index) {
    const box = this.gifts.boxes[index];
    if (!box) return;
    const baseX = this.gifts.meta[index].pos[0];
    gsap.killTweensOf(box.position);
    gsap.fromTo(
      box.position,
      { x: baseX },
      {
        x: baseX + 0.06,
        duration: 0.055,
        yoyo: true,
        repeat: 5,
        ease: 'sine.inOut',
        onComplete: () => {
          box.position.x = baseX;
        },
      }
    );
    if (box.userData.lock) {
      gsap.fromTo(
        box.userData.lock.rotation,
        { z: -0.18 },
        { z: 0.18, duration: 0.08, yoyo: true, repeat: 4, ease: 'sine.inOut' }
      );
    }
  }

  _openLetterGift() {
    if (this.state !== 'experience') {
      this._giftBusy = false;
      return;
    }
    this._setState('letter', 'letter');
    this._giftBusy = false;
    this.ui.setHintVisible(false);
    this._hideGiftLabels();
    const rig = this.sceneManager.rig;
    rig.control.enabled = false;
    rig.dragging = false;
    this.ui.openLetter();
    this._markInteraction();
  }

  _afterLetterClose() {
    if (this.state !== 'letter') return;
    this.gifts.close(0);
    this._setState('experience', 'experience');
    this.sceneManager.rig.control.enabled = true;
    this._giftBusy = false;
    this._lastInteraction = performance.now();
    this.audio.setIntensity('normal');
  }

  _openWishGift() {
    if (this.state !== 'experience') {
      this._giftBusy = false;
      return;
    }
    this._setState('wish', 'wish');
    this._giftBusy = false;
    this.ui.setHintVisible(false);
    this._hideGiftLabels();
    const rig = this.sceneManager.rig;
    rig.control.enabled = false;
    rig.dragging = false;
    this.ui.openWish();
    this._markInteraction();
  }

  _submitWish(text) {
    if (this.state !== 'wish') return;
    const clean = String(text || '').trim();
    if (!clean) return;
    const wish = {
      id: 'w-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4).toString(36),
      text: clean,
      date: new Date().toISOString(),
      starSeed: Math.random() * 100000,
    };
    this.store.addWish(wish);
    this.sky.addWishStar(wish);
    this.audio.sfxWish();
    this._pulseBloom(0.25, 1.6);
  }

  _afterWishShown() {
    /* 留作后续扩展：愿望星显示后的回调 */
  }

  _closeWish(skipped) {
    if (this.state !== 'wish') return;
    this.gifts.close(2);
    this._setState('experience', 'experience');
    this.sceneManager.rig.control.enabled = true;
    this._giftBusy = false;
    this._lastInteraction = performance.now();
    this.audio.setIntensity('normal');
  }

  _triggerBlizzard() {
    this.snow.triggerBlizzard(6);
    this.ui.toast('一场暴雪，正在落下', 1800);
    this.audio?.sfxPop();
    this._pulseBloom(0.15, 1.2);
  }

  // ═════════════════════ 回忆相册 ═════════════════════
  _startMemoriesSlideshow() {
    this._giftBusy = false;
    if (this.state !== 'experience') return;
    if (!this.photos.count) {
      this.ui.toast('还没有回忆照片，先添加一张吧', 2200);
      this.gifts.close(1);
      return;
    }
    this._openAlbum(0, { autoplay: true });
  }

  _openAlbum(index, { autoplay = false } = {}) {
    if (this.state !== 'experience' && this.state !== 'panel') return;
    if (!this.photos.count) return;
    if (this.state === 'panel') this.ui.closePanel();
    this._giftBusy = false;
    index = clamp(index, 0, this.photos.count - 1);
    const rig = this.sceneManager.rig;
    this._albumPrevCamera = {
      theta: rig.goal.theta,
      phi: rig.goal.phi,
      radius: rig.goal.radius,
      targetY: rig.goal.targetY,
    };
    this._setState('album', 'album');
    this._albumIndex = index;
    this._albumAutoplay = !!autoplay;
    rig.control.enabled = false;
    rig.dragging = false;
    rig.velocity.theta = 0;
    rig.velocity.phi = 0;
    rig.stopTween();
    this.ui.setHintVisible(false);
    this._hideGiftLabels();
    this._markInteraction();

    const cardPos = this.photos.getCardWorldPosition(index, new THREE.Vector3());
    const from = this._projectToScreen(cardPos);
    this.ui.showAlbumOverlay();
    this.ui.setAlbumAutoplayState(this._albumAutoplay);
    this.photos.setCardVisible(index, false);
    const photo = this.photos.getPhoto(index);
    this.ui.setAlbumPhoto(photo, { from, animate: !this.reducedMotion, fast: this._albumAutoplay });
    this._markViewed(index);
    this.ui.setAlbumCounter(this._albumCounterText());
    this._focusCameraOnPhoto(index, 1.6);
    if (this._albumAutoplay) this._scheduleAlbumAdvance();
  }

  _albumCounterText() {
    const total = this.photos.count;
    const found = this.photos.getViewedCount();
    return `${String(this._albumIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')} · ✦ ${found}`;
  }

  _focusCameraOnPhoto(index, duration = 1.6) {
    const rig = this.sceneManager.rig;
    const pos = this.photos.getCardWorldPosition(index, new THREE.Vector3());
    const theta = Math.atan2(pos.x, pos.z);
    rig.moveTo(
      {
        theta,
        phi: 1.36,
        radius: Math.max(9.4, rig.defaults.radius * 0.56),
        targetY: clamp(pos.y, 2.6, 6.6),
      },
      { duration, ease: 'power2.inOut' }
    );
  }

  _showAlbumIndex(index, direction = 0) {
    if (this.state !== 'album') return;
    const count = this.photos.count;
    if (!count) return;
    index = ((index % count) + count) % count;
    const prev = this._albumIndex;
    if (prev !== index) this.photos.setCardVisible(prev, true);
    this.photos.setCardVisible(index, false);
    this._albumIndex = index;
    const photo = this.photos.getPhoto(index);
    this.ui.setAlbumPhoto(photo, {
      animate: !this.reducedMotion,
      fast: this._albumAutoplay,
      direction,
    });
    this.ui.setAlbumCounter(this._albumCounterText());
    this._markViewed(index);
    this.ui.setAlbumCounter(this._albumCounterText());
    this._focusCameraOnPhoto(index, 1.5);
    if (this._albumAutoplay) this._scheduleAlbumAdvance();
    this._markInteraction();
  }

  _stepAlbum(dir) {
    if (this.state !== 'album') return;
    this._showAlbumIndex(this._albumIndex + dir, dir);
  }

  _scheduleAlbumAdvance() {
    clearTimeout(this._albumTimer);
    if (!this._albumAutoplay) return;
    this._albumTimer = setTimeout(() => {
      if (this.state !== 'album' || !this._albumAutoplay) return;
      const next = this._albumIndex + 1;
      if (next >= this.photos.count) {
        this._albumAutoplay = false;
        this.ui.setAlbumAutoplayState(false);
        return;
      }
      this._showAlbumIndex(next, 1);
    }, this.config.album.autoplayInterval);
  }

  _toggleAlbumAutoplay() {
    if (this.state !== 'album') return;
    this._albumAutoplay = !this._albumAutoplay;
    this.ui.setAlbumAutoplayState(this._albumAutoplay);
    if (this._albumAutoplay) {
      if (this._albumIndex >= this.photos.count - 1) {
        this._showAlbumIndex(0, 1);
      } else {
        this._scheduleAlbumAdvance();
      }
    } else {
      clearTimeout(this._albumTimer);
    }
    this._markInteraction();
  }

  _closeAlbum() {
    if (this.state !== 'album') return;
    clearTimeout(this._albumTimer);
    this._albumAutoplay = false;
    this.ui.setAlbumAutoplayState(false);
    const index = this._albumIndex;
    const from = this._projectToScreen(this.photos.getCardWorldPosition(index, new THREE.Vector3()));
    const photo = this.photos.getPhoto(index);
    this._setState('albumClosing', 'album');
    this._hideGiftLabels();
    this.ui.animateAlbumClose(photo, from, () => {
      this.ui.hideAlbumOverlay();
      this.photos.setCardVisible(index, true);
      this._gifts_closeQuietly(1);
      this._restoreAfterOverlay();
    });
  }

  _gifts_closeQuietly(index) {
    try {
      this.gifts.close(index);
    } catch (e) {
      /* ignore */
    }
  }

  _restoreAfterOverlay() {
    const rig = this.sceneManager.rig;
    this._setState('experience', 'experience');
    rig.control.enabled = true;
    rig.dragging = false;
    this._giftBusy = false;
    this.audio.setIntensity('normal');
    this._lastInteraction = performance.now();
    const target = this._albumPrevCamera || {
      theta: rig.defaults.theta,
      phi: rig.defaults.phi,
      radius: rig.defaults.radius,
      targetY: rig.defaults.targetY,
    };
    rig.moveTo(target, { duration: 1.6, ease: 'power2.inOut' });
    this._refreshProgress();
    this._refreshGiftLock(false);
  }

  _openAlbumFromPanel(index) {
    if (this.state !== 'panel') return;
    this.ui.closePanel();
    this._openAlbum(index, { autoplay: false });
  }

  _openPanel() {
    if (this.state !== 'experience') return;
    this._setState('panel', 'panel');
    const rig = this.sceneManager.rig;
    rig.control.enabled = false;
    rig.dragging = false;
    rig.stopTween();
    rig.velocity.theta = 0;
    rig.velocity.phi = 0;
    this.ui.setHintVisible(false);
    this._hideGiftLabels();
    this.ui.openPanel();
    this._refreshPanel();
    this._markInteraction();
  }

  _closePanel() {
    if (this.state !== 'panel') return;
    this.ui.closePanel();
    this._setState('experience', 'experience');
    this.sceneManager.rig.control.enabled = true;
    this._giftBusy = false;
    this._lastInteraction = performance.now();
  }

  _refreshPanel() {
    this.ui.renderPanel(
      this.photos.photos,
      new Set(this.store.getViewed()),
      this.photos.allViewed()
    );
  }

  async _addPhoto({ file, title, date, text }) {
    const customCount = this.store.getCustomPhotos().length;
    if (customCount >= 24) {
      throw new Error(this.config.album.quota);
    }
    let dataUrl;
    try {
      dataUrl = await compressImageFile(file, 900, 0.78);
    } catch (e) {
      throw new Error(this.config.album.addFailed);
    }
    const record = {
      id: 'c-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e4).toString(36),
      src: dataUrl,
      date,
      title,
      text,
      custom: true,
    };
    try {
      await this.photos.addCustomPhoto(record);
    } catch (e) {
      throw new Error(this.config.album.addFailed);
    }
    this._refreshProgress();
    this._refreshPanel();
    this.ui.setProgress(this.photos.getViewedCount(), this.photos.count, this.photos.allViewed() && this.config.finale.enabled);
    return true;
  }

  _resetProgress() {
    this.photos.resetViewed();
    this.gifts.resetUnlock();
    this._giftUnlocked = false;
    this._refreshProgress();
    this._refreshPanel();
    this.ui.toast('回忆进度已重置', 2000);
    this.audio.sfxPop();
  }

  // ═════════════════════ 音乐 / 全屏 / 重载 ═════════════════════
  _toggleMusic() {
    const muted = !this.audio.muted;
    this.audio.setMuted(muted);
    this.store.setMuted(muted);
    this.ui.setMusicState(!muted);
    if (!muted && !this.audio.started) {
      this.audio.unlock().catch(() => {});
    }
    this._markInteraction();
  }

  _reload() {
    if (this._reloading) return;
    this._reloading = true;
    const app = this.appEl;
    app.style.transition = 'opacity 0.85s ease';
    app.style.opacity = '0';
    setTimeout(() => {
      try {
        window.location.reload();
      } catch (e) {
        /* ignore */
      }
    }, 880);
  }

  // ═════════════════════ 最终隐藏结局 ═════════════════════
  _startFinale() {
    if (this.state !== 'experience') return;
    this._giftBusy = false;
    this._setState('finale', 'finale');
    const rig = this.sceneManager.rig;
    rig.control.enabled = false;
    rig.dragging = false;
    rig.stopTween();
    rig.velocity.theta = 0;
    rig.velocity.phi = 0;
    this.ui.setHintVisible(false);
    this._hideGiftLabels();
    this.ui.hideGiftLabels();
    this.audio.setIntensity('ending');
    this.snow.tweenSpeed(0, 3.4);
    gsap.to(this.ground, { poolOpacity: 0.08, duration: 4.0, ease: 'sine.inOut' });
    gsap.to(this.fireflies, { opacity: 0.15, duration: 3.4, ease: 'sine.inOut' });

    // 灯光一盏一盏熄灭
    this.tree.setLightMode(2, 0);
    this.tree.setLightPower(1);
    const tl = gsap.timeline();
    this._finaleTl = tl;
    tl.to(this.tree.lightsUniforms.uProgress, { value: 1, duration: 3.8, ease: 'sine.inOut' }, 0.6)
      .to(this._lightState, { star: 0.55, world: 0.05, exposure: 0.26, duration: 4.4, ease: 'sine.inOut' }, 0.5)
      .to(this.tree, { starPower: 1.9, duration: 3.6, ease: 'sine.inOut' }, 0.7)
      .to(this._lightState, { exposure: 0.2, duration: 1.6, ease: 'sine.inOut' }, 5.0);

    // 照片与礼物沉入黑暗
    if (this.photos.cards.length) {
      gsap.to(
        this.photos.cards.map((c) => c.anchorGroup.scale),
        {
          x: 0.001,
          y: 0.001,
          z: 0.001,
          duration: 2.0,
          stagger: 0.035,
          ease: 'power2.in',
          onComplete: () => this.photos.setVisible(false),
        }
      );
    } else {
      this.photos.setVisible(false);
    }
    gsap.to(this.gifts.group.position, {
      y: -2.5,
      duration: 2.8,
      ease: 'power2.inOut',
      onComplete: () => {
        this.gifts.group.visible = false;
      },
    });
    gsap.to(this.tree.topper.position, { y: TREE.starY, duration: 0.01 });
    this.tree.setTopperVisible(true);

    // 镜头缓缓靠近树顶的星
    rig.moveTo(
      {
        radius: Math.max(9.2, rig.defaults.radius * 0.72),
        targetY: 6.5,
        phi: 1.26,
        theta: 0.12,
      },
      { duration: 6.0, ease: 'sine.inOut' }
    );

    this.ui.showFinaleOverlay();
    this.ui.beginFinaleAct1(this.config.finale.act1Lines, this.config.finale.starHint, {
      interval: 2400,
      hintDelay: 1000,
    });
    this._finaleReadyForStar = false;
    clearTimeout(this._finaleReadyTimer);
    const readyDelay = this.reducedMotion ? 3200 : 6400;
    this._finaleReadyTimer = setTimeout(() => {
      if (this.state === 'finale') this._finaleReadyForStar = true;
    }, readyDelay);
    this._markInteraction();
  }

  _awakenStar() {
    if (this.state !== 'finale') return;
    this._finaleReadyForStar = false;
    clearTimeout(this._finaleReadyTimer);
    if (this._finaleTl) {
      this._finaleTl.kill();
      this._finaleTl = null;
    }
    this._setState('finaleAwaking', 'finale');
    this.ui.hideFinaleLines();
    this.ui.hideFinaleStarHint();
    this.audio.setIntensity('climax');
    this.audio.sfxStar();
    this._pulseBloom(0.5, 2.4);

    const tree = this.tree;
    tree.setLightPower(1);
    tree.setLightMode(1, 0);
    gsap.to(tree.lightsUniforms.uProgress, {
      value: 1,
      duration: 3.2,
      ease: 'sine.inOut',
      onComplete: () => {
        if (this.state === 'finaleAwaking' || this.state === 'finaleHeart' || this.state === 'ending') {
          tree.setLightMode(0, 1);
        }
      },
    });
    gsap.to(this._lightState, {
      star: 1.2,
      world: 1.05,
      exposure: 1.08,
      duration: 2.4,
      ease: 'power2.out',
    });
    const starTl = gsap.timeline();
    this._finaleStarTl = starTl;
    starTl
      .to(tree, { starPower: 2.7, duration: 0.35, ease: 'power2.out' })
      .to(tree, { starPower: 1.3, duration: 2.8, ease: 'sine.inOut' });

    this.snow.tweenSpeed(1, 2.5);
    this.snow.celebrate();
    gsap.to(this.fireflies, { opacity: 1, duration: 2 });
    gsap.to(this.ground, { poolOpacity: 1, duration: 2.5 });

    const pos = tree.getTopperWorldPosition(new THREE.Vector3());
    this.effects.shockwave(pos, {
      color: this.themeManager.current.warm,
      maxRadius: 26,
      duration: 2.9,
      rings: 3,
    });
    this.effects.starCelebration(pos, {
      fireworks: 2,
      rain: this.quality.tier === 'low' ? 120 : 240,
    });

    const showTl = gsap.timeline();
    this._finaleShowTl = showTl;
    for (let i = 0; i < 6; i++) {
      showTl.call(
        () => {
          this.effects.firework(
            new THREE.Vector3((Math.random() - 0.5) * 16, 11 + Math.random() * 5, -8 + Math.random() * 8),
            { count: this.quality.tier === 'low' ? 80 : 150, speed: 9 + Math.random() * 3 }
          );
          this.audio.sfxFirework();
          this._pulseBloom(0.3, 1.4);
        },
        null,
        0.4 + i * 0.75
      );
    }
    this.sceneManager.rig.moveTo(
      {
        radius: Math.max(
          19,
          this.sceneManager.rig.defaults.radius * 1.05,
          this._finaleWideRadius() * 0.82
        ),
        targetY: 5.25,
        phi: 1.41,
        theta: 0.02,
      },
      { duration: 5.0, ease: 'power2.inOut' }
    );
    showTl.call(() => this._finaleAct3(), null, 5.4);
  }

  _finaleAct3() {
    if (this.state !== 'finaleAwaking') return;
    this._setState('finaleHeart', 'finale');
    const tree = this.tree;
    const magic = this.magic;
    magic.resetStage({ p1: 1, p2: 1, scatter: 0, heart: 0, text: 0, opacity: 1 });
    magic.uniforms.uHeart.value = 0;
    magic.uniforms.uText.value = 0;

    // 树、礼物、树顶星一起化作星尘
    gsap.to(tree.clipPlane, { constant: -1.5, duration: 3.1, ease: 'power2.inOut' });
    gsap.to(magic.uniforms.uHeart, { value: 1, duration: 3.6, ease: 'power2.inOut' });
    gsap.to(tree.lightsUniforms.uPower, { value: 0, duration: 1.1, ease: 'sine.inOut' });
    if (tree.topper.visible) {
      gsap.to(tree.topper.scale, {
        x: 0.001,
        y: 0.001,
        z: 0.001,
        duration: 1.0,
        ease: 'power2.in',
        onComplete: () => tree.setTopperVisible(false),
      });
    }
    this.gifts.group.visible = false;
    this.photos.setVisible(false);

    this.sceneManager.rig.moveTo(
      {
        radius: this._finaleNameRadius(),
        targetY: 5.25,
        phi: 1.42,
        theta: 0.03,
      },
      { duration: 4.4, ease: 'power2.inOut' }
    );

    // 爱心 → 名字 → 回忆照片环
    const tl = gsap.timeline();
    this._finaleTl = tl;
    tl.to(magic.uniforms.uHeart, { value: 1, duration: 0.01 }, 0)
      .to({}, { duration: 5.8 }, 0.01)
      .to(magic.uniforms.uText, { value: 1, duration: 3.2, ease: 'power2.inOut' }, 5.8)
      .call(() => this._finalePullBack(), null, 7.3)
      .to({}, { duration: 2.9 }, 9.0)
      .call(() => this._showFinalePhotoRing(), null, 9.0)
      .to({}, { duration: 3.6 }, 9.05)
      .call(() => this._finaleEnding(), null, 12.65);
    this.audio.setIntensity('climax');
  }

  _finalePullBack() {
    if (this.state !== 'finaleHeart') return;
    const rig = this.sceneManager.rig;
    rig.moveTo(
      {
        radius: this._finaleWideRadius(),
        targetY: 5.25,
        phi: 1.42,
        theta: 0.05,
      },
      { duration: 3.6, ease: 'power2.inOut' }
    );
  }

  _buildFinalePhotoRing() {
    const viewed = this.photos.getViewedPhotos();
    if (!viewed.length) return null;
    const ring = new THREE.Group();
    ring.name = 'finale-photo-ring';
    const R = 5.6;
    const n = viewed.length;
    const W = 0.92;
    const H = 1.15;
    viewed.forEach((photo, i) => {
      const card = this.photos.cards.find((c) => c.photo.id === photo.id);
      const texture = card?.texture;
      const mat = new THREE.MeshBasicMaterial({
        map: texture || null,
        color: texture ? 0xffffff : this.themeManager.current.moon,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: true,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
      const a = (i / n) * Math.PI * 2 + 0.35;
      mesh.position.set(Math.sin(a) * R, Math.sin(a * 2 + i) * 0.85, Math.cos(a) * R);
      mesh.rotation.y = a;
      mesh.rotation.x = -0.06;
      ring.add(mesh);
    });
    ring.position.set(0, this.magic.textCenter.y, 0);
    this.sceneManager.scene.add(ring);
    this._finaleRing = ring;
    return ring;
  }

  _showFinalePhotoRing() {
    if (this.state !== 'finaleHeart' && this.state !== 'ending') return;
    const ring = this._finaleRing || this._buildFinalePhotoRing();
    if (!ring) return;
    ring.children.forEach((mesh, i) => {
      gsap.to(mesh.material, {
        opacity: 1,
        duration: 1.6,
        delay: i * 0.12,
        ease: 'sine.out',
      });
    });
  }

  _finaleEnding() {
    if (this.state !== 'finaleHeart') return;
    this._setState('ending', 'finale');
    this._finaleReadyForStar = false;
    this.audio.setIntensity('finale');
    const rig = this.sceneManager.rig;
    rig.moveTo(
      {
        radius: Math.max(24, rig.defaults.radius * 1.4, this._finaleWideRadius() * 1.1),
        targetY: 5.25,
        phi: 1.4,
        theta: 0.07,
      },
      { duration: 8.0, ease: 'sine.inOut' }
    );
    gsap.to(this.magic.uniforms.uOpacity, { value: 0, duration: 3.6, ease: 'sine.inOut' });
    if (this._finaleRing) {
      this._finaleRing.children.forEach((mesh) => {
        gsap.to(mesh.material, {
          opacity: 0,
          duration: 3.4,
          ease: 'sine.inOut',
          onComplete: () => {
            if (this._finaleRing) this._finaleRing.visible = false;
          },
        });
      });
    }
    gsap.to(this.fireflies, { opacity: 0.35, duration: 3 });
    this.ui.showFinaleFinal({
      poem: this.config.finale.poem,
      onActionsReady: () => {
        this._markInteraction();
      },
    });
  }

  async _savePoster() {
    if (this._posterBusy) return;
    this._posterBusy = true;
    this.ui.toast(this.config.finale.posterLoading, 1800);
    try {
      const palette = this.themeManager.cssPalette();
      const photos = this.photos.getViewedPhotos();
      const canvas = await buildPoster({
        config: this.config,
        palette,
        photos,
      });
      await downloadCanvas(canvas, `Merry-Christmas-${this.config.recipient}.png`);
      this.ui.toast(this.config.finale.posterSaved, 3200);
    } catch (e) {
      this.ui.toast(this.config.finale.posterFailed, 3200);
    } finally {
      this._posterBusy = false;
    }
  }

  // ═════════════════════ 事件 ═════════════════════
  _onKeyDown(e) {
    if (e.key === 'Escape') {
      if (this.state === 'album') this._closeAlbum();
      else if (this.state === 'letter') this.ui.closeLetter();
      else if (this.state === 'wish') this.ui.closeWish(true);
      else if (this.state === 'panel') this._closePanel();
      return;
    }
    const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (this.state === 'album') {
      if (e.key === 'ArrowLeft') this._stepAlbum(-1);
      else if (e.key === 'ArrowRight') this._stepAlbum(1);
    }
  }

  _onVisibility() {
    if (document.hidden) {
      this._running = false;
      cancelAnimationFrame(this._raf);
      this.audio.pause();
    } else {
      if (!this._started) return;
      this.audio.resume();
      this._lastFrame = performance.now();
      if (!this._running) {
        this._running = true;
        this._raf = requestAnimationFrame(this._boundTick);
      }
    }
  }

  _scheduleResize() {
    if (this._resizePending) return;
    this._resizePending = true;
    requestAnimationFrame(() => {
      this._resizePending = false;
      this._resize();
    });
  }

  _resize() {
    if (!this.sceneManager) return;
    const rect = this.appEl.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    this.sceneManager.resize(w, h);
    this.stardust?.resize();
    const rig = this.sceneManager.rig;
    if (this.state === 'experience' && !this._giftBusy) {
      rig.goal.radius = Math.max(rig.goal.radius, rig.defaults.radius);
    }
    this.ui?.updateThemePalette(this.themeManager.cssPalette());
  }

  _handleContextLost() {
    if (this._contextLost) return;
    this._contextLost = true;
    this._running = false;
    cancelAnimationFrame(this._raf);
    this.ui?.hideLoader();
    import('../fallback.js').then((m) => m.showFallback('WebGL 上下文丢失'));
  }

  // ═════════════════════ 状态 ═════════════════════
  _setState(state, bodyState) {
    this.state = state;
    const b = bodyState || STATE_BODY[state] || state;
    if (this._bodyUiState !== b) {
      this._bodyUiState = b;
      this.ui.setState(b);
    }
    if (b !== 'experience') document.body.classList.remove('is-idle');
  }

  // ═════════════════════ 摇一摇 ═════════════════════
  _setupShake() {
    if (!this.config.enableShake) return;
    const needsPermission =
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function';
    if (!needsPermission) {
      this._enableShake();
    }
  }

  _requestMotionPermission() {
    if (!this.config.enableShake || this._motionEnabled) return;
    if (
      typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function'
    ) {
      DeviceMotionEvent.requestPermission()
        .then((res) => {
          if (res === 'granted') this._enableShake();
        })
        .catch(() => {
          /* 用户拒绝或非手势环境 */
        });
    } else {
      this._enableShake();
    }
  }

  _enableShake() {
    if (this._motionEnabled) return;
    this._motionEnabled = true;
    this._motionHandler = (e) => {
      if (this.state !== 'experience' || this._giftBusy) return;
      const a = e.accelerationIncludingGravity || e.acceleration;
      if (!a) return;
      const mag = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      if (this._lastMotionMag !== null) {
        const delta = Math.abs(mag - this._lastMotionMag);
        const now = performance.now();
        if (delta > 17 && now - this._lastMotionShake > 6000) {
          this._lastMotionShake = now;
          this._triggerBlizzard();
        }
      }
      this._lastMotionMag = mag;
    };
    window.addEventListener('devicemotion', this._motionHandler, { passive: true });
  }
}

export default App;
