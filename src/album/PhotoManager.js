import * as THREE from 'three';
import { RNG } from '../utils/math.js';
import { treeRadiusAt } from '../utils/treeShape.js';
import { loadImage, makePolaroidTexture, makeGlowTexture, makeStarFlareTexture } from '../utils/canvas.js';
import { makeDemoPhoto } from '../utils/demoPhotos.js';
import { resolveAsset } from '../utils/url.js';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const CARD_W = 0.96;
const CARD_H = 1.2;

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * 3D 回忆照片挂件管理器
 * - 把配置照片 + 用户上传照片加载并制作成拍立得
 * - 挂在不同高度 / 方向，带悬挂绳、金色夹子、微风摆动
 * - 维护“已查看”小星星与 localStorage 进度
 */
export class PhotoManager {
  constructor({ scene, tree, quality, theme, config, store }) {
    this.scene = scene;
    this.tree = tree;
    this.quality = quality;
    this.theme = theme;
    this.config = config;
    this.store = store;
    this.group = new THREE.Group();
    this.group.name = 'photos';
    // 挂到会旋转的树体上
    this.tree.tree.add(this.group);
    this.cards = [];
    this.photos = [];
    this.interactive = [];
    this.visible = true;
    this.floatAmount = 0;
    this.glowTexture = makeGlowTexture(128);
    this.starTexture = makeStarFlareTexture(128);
    this.creamMat = new THREE.MeshStandardMaterial({
      color: 0xf4ecdb,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.creamBackMat = new THREE.MeshStandardMaterial({
      color: 0xdcd1bb,
      roughness: 0.85,
      metalness: 0.0,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      metalness: 1.0,
      roughness: 0.25,
      envMapIntensity: 1.2,
    });
    this.stringMat = new THREE.MeshStandardMaterial({
      color: 0xd8c6a2,
      roughness: 0.7,
      metalness: 0.2,
    });
    this.group.visible = false;
    this._rng = new RNG(77231);
    this._rebuilding = Promise.resolve();
  }

  /** 读取配置照片 + 本地自定义照片，加载所有图片并生成拍立得 */
  async init() {
    this.photos = this._collectPhotos();
    await this.rebuild();
  }

  _collectPhotos() {
    const list = [];
    const seen = new Set();
    (this.config.photos || []).forEach((p, i) => {
      const base = {
        src: p.src || '',
        date: p.date || '',
        title: p.title || '一段回忆',
        text: p.text || '',
        custom: false,
        index: i,
      };
      const id =
        p.id ||
        'p-' +
          hashString(
            `${base.date}|${base.title}|${base.text.slice(0, 24)}|${base.src || i}`
          );
      if (seen.has(id)) base.id = id + '-' + i;
      else base.id = id;
      seen.add(base.id);
      list.push(base);
    });
    const custom = this.store.getCustomPhotos();
    custom.forEach((p, i) => {
      if (!p || !p.src) return;
      const id = p.id || 'c-' + hashString(p.src.slice(0, 64) + i);
      list.push({
        src: p.src,
        date: p.date || '',
        title: p.title || this.config.album.addDefaultTitle,
        text: p.text || '',
        custom: true,
        index: 1000 + i,
        id,
      });
    });
    return list;
  }

  _loadPhotoImage(photo) {
    // 返回 { img, displaySrc, isDemo }
    const tryLoad = (src) =>
      loadImage(src, 12000).then((img) => ({ img, displaySrc: src, isDemo: false }));
    if (photo.custom || /^(data:|blob:)/.test(photo.src)) {
      // 自定义上传的照片（dataURL）；失败时也回退示例图
      return tryLoad(photo.src).catch(() => this._fallbackDemo(photo));
    }
    if (photo.src) {
      const url = resolveAsset(photo.src);
      return tryLoad(url)
        .catch(() => this._fallbackDemo(photo))
        .catch(() => this._fallbackDemo(photo));
    }
    return Promise.resolve(this._fallbackDemo(photo));
  }

  _fallbackDemo(photo) {
    const idx = ((photo.index % 8) + 8) % 8;
    const dataUrl = makeDemoPhoto(idx);
    return loadImage(dataUrl).then((img) => ({ img, displaySrc: dataUrl, isDemo: true }));
  }

  async rebuild() {
    // 防止并发 rebuild 互相覆盖
    const run = async () => {
      this._disposeCards();
      this.cards = [];
      this.interactive = [];
      const rng = new RNG(31011);
      const total = this.photos.length;
      const viewedIds = new Set(this.store.getViewed());
      // 并行加载
      const loaded = await Promise.all(this.photos.map((p) => this._loadPhotoImage(p)));
      if (total === 0) return;
      this.photos.forEach((photo, i) => {
        photo.image = loaded[i].img;
        photo.displaySrc = loaded[i].displaySrc;
        photo.viewed = viewedIds.has(photo.id);
      });
      this.photos.forEach((photo, i) => {
        // 高度与方位：黄金角保证不同高度 / 方向自然错落
        const t = ((i + 0.6) * 0.61803398875) % 1;
        const y = 1.55 + t * 5.25 + rng.range(-0.12, 0.12);
        const angle = i * GOLDEN_ANGLE + 0.55 + rng.range(-0.18, 0.18);
        const outer = treeRadiusAt(y, angle) * 0.94 + 0.22;
        const hang = 0.42 + ((i * 0.37) % 1) * 0.3;
        const anchor = new THREE.Vector3(Math.sin(angle) * outer, y, Math.cos(angle) * outer);

        const anchorGroup = new THREE.Group();
        anchorGroup.position.copy(anchor);
        anchorGroup.rotation.y = angle; // 本地 +Z 朝外
        this.group.add(anchorGroup);

        // 悬挂细绳
        const stringLen = hang - CARD_H * 0.45;
        const string = new THREE.Mesh(
          new THREE.CylinderGeometry(0.006, 0.006, Math.max(0.05, stringLen), 4),
          this.stringMat
        );
        string.position.y = -stringLen / 2 + 0.02;
        string.raycast = () => {};
        anchorGroup.add(string);

        // 摆动的相纸组
        const sway = new THREE.Group();
        anchorGroup.add(sway);
        const card = new THREE.Group();
        card.position.y = -hang;
        sway.add(card);

        const texture = makePolaroidTexture(photo.image, {
          date: photo.date,
          title: photo.title,
        });

        const faceMat = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.72,
          metalness: 0.02,
          emissive: 0xffffff,
          emissiveMap: texture,
          emissiveIntensity: 0.5,
        });
        const boxGeo = new THREE.BoxGeometry(CARD_W, CARD_H, 0.035);
        const cardMesh = new THREE.Mesh(boxGeo, [
          this.creamMat,
          this.creamMat,
          this.creamMat,
          this.creamMat,
          faceMat,
          this.creamBackMat,
        ]);
        cardMesh.userData = { kind: 'photo', photoIndex: i, photoId: photo.id };
        card.add(cardMesh);

        // 背后的柔光，提示可点击
        const glowMat = new THREE.SpriteMaterial({
          map: this.glowTexture,
          color: this.theme.current.primary.clone(),
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        const glow = new THREE.Sprite(glowMat);
        glow.position.z = -0.04;
        glow.scale.set(CARD_W * 1.85, CARD_H * 1.65, 1);
        glow.raycast = () => {};
        card.add(glow);

        // 金色夹子
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.07), this.goldMat);
        clip.position.set(0, CARD_H / 2 + 0.02, 0.02);
        clip.raycast = () => {};
        card.add(clip);
        const clip2 = clip.clone();
        clip2.position.z = -0.02;
        clip2.raycast = () => {};
        card.add(clip2);

        // 已查看小星星（未查看时微弱）
        const starMat = new THREE.SpriteMaterial({
          map: this.starTexture,
          color: this.theme.current.primary.clone(),
          transparent: true,
          opacity: 0.1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        });
        const star = new THREE.Sprite(starMat);
        star.position.set(CARD_W * 0.38, CARD_H * 0.38, 0.08);
        star.scale.setScalar(0.16);
        star.raycast = () => {};
        card.add(star);

        // 相纸背面的小支点，避免穿模
      const cardData = {
          photo,
          index: i,
          anchor,
          anchorGroup,
          sway,
          card,
          cardMesh,
          faceMat,
          texture,
          glowMat,
          glow,
          starMat,
          star,
          phase: rng.range(0, Math.PI * 2),
          swaySpeed: rng.range(0.55, 0.85),
          swayAmp: rng.range(0.035, 0.065),
          baseWorld: new THREE.Vector3(),
        };
        this.cards.push(cardData);
        this.interactive.push(cardMesh);

        // 应用已查看状态
        this._applyViewedVisual(cardData);
      });
    };
    // 串行化
    const next = this._rebuilding.then(run, run);
    this._rebuilding = next.catch(() => {});
    return next;
  }

  _disposeCards() {
    // 注意：creamMat / goldMat / stringMat 是多张卡片共享的，不能在这里销毁
    this.cards.forEach((card) => {
      this.group.remove(card.anchorGroup);
      card.anchorGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        o.raycast = () => {};
      });
      // 每张卡片独有的材质与贴图
      card.faceMat.map?.dispose();
      card.faceMat.dispose();
      card.glowMat.dispose();
      card.starMat.dispose();
    });
    // 兜底：清掉 group 里可能残留的子对象
    this.group.children.slice().forEach((child) => this.group.remove(child));
  }

  _applyViewedVisual(card) {
    const viewed = card.photo.viewed;
    card.starMat.opacity = viewed ? 0.95 : 0.1;
    card.star.scale.setScalar(viewed ? 0.27 : 0.16);
  }

  setVisible(v) {
    this.visible = v;
    this.group.visible = v;
  }

  get count() {
    return this.photos.length;
  }

  getViewedCount() {
    const ids = new Set(this.store.getViewed());
    return this.photos.reduce((n, p) => n + (ids.has(p.id) ? 1 : 0), 0);
  }

  allViewed() {
    return this.count > 0 && this.getViewedCount() === this.count;
  }

  isViewed(id) {
    return this.store.getViewed().includes(id);
  }

  /** 标记一张照片已查看，返回是否是新点亮 */
  markViewed(id) {
    const photo = this.photos.find((p) => p.id === id);
    if (!photo) return false;
    const isNew = this.store.addViewed(id);
    if (isNew) {
      photo.viewed = true;
      const card = this.cards.find((c) => c.photo.id === id);
      if (card) this._applyViewedVisual(card);
    }
    return isNew;
  }

  resetViewed() {
    this.store.resetViewed();
    this.photos.forEach((p) => (p.viewed = false));
    this.cards.forEach((c) => this._applyViewedVisual(c));
  }

  getPhoto(index) {
    return this.photos[index];
  }

  getCard(index) {
    return this.cards[index];
  }

  getViewedPhotos() {
    const ids = new Set(this.store.getViewed());
    return this.photos.filter((p) => ids.has(p.id) || p.viewed);
  }

  /** 获取照片卡片的世界坐标（用于 FLIP 飞入屏幕中心） */
  getCardWorldPosition(index, target = new THREE.Vector3()) {
    const card = this.cards[index];
    if (!card) return target.set(0, 4.5, 0);
    card.card.getWorldPosition(target);
    return target;
  }

  /** 卡片是否朝向镜头（避免点击到背面照片） */
  isFacingCamera(index, camera) {
    const card = this.cards[index];
    if (!card) return false;
    const worldPos = new THREE.Vector3();
    card.card.getWorldPosition(worldPos);
    const outward = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(card.anchorGroup.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();
    const toCam = camera.position.clone().sub(worldPos).normalize();
    return outward.dot(toCam) > 0.08;
  }

  setCardVisible(index, visible) {
    const card = this.cards[index];
    if (card) card.card.visible = visible;
  }

  hideAllCards(hide) {
    this.cards.forEach((c) => (c.card.visible = !hide));
  }

  setTheme(palette) {
    this.creamMat.color.copy(palette.moon).lerp(new THREE.Color('#d8c9ac'), 0.35);
    this.creamBackMat.color.copy(palette.moon).lerp(new THREE.Color('#b9a98c'), 0.5);
    this.goldMat.color.copy(palette.primary);
    this.stringMat.color.copy(palette.primaryDeep).lerp(new THREE.Color('#d8c6a2'), 0.5);
    this.photoThemeColor = palette.primary.clone();
    this.cards.forEach((card) => {
      card.glowMat.color.copy(palette.primary);
      card.starMat.color.copy(palette.primary);
    });
  }

  /** 新增一张自定义照片并重建 */
  async addCustomPhoto(photoData) {
    const list = this.store.getCustomPhotos();
    list.push(photoData);
    const ok = this.store.setCustomPhotos(list);
    if (!ok) throw new Error('存储空间不足');
    this.photos = this._collectPhotos();
    await this.rebuild();
  }

  /** 更新查看进度后调用（UI 与礼物解锁） */
  update(dt, time, energy = 0) {
    if (!this.group.visible) return;
    for (const card of this.cards) {
      // 长按分解时照片轻轻漂浮起来
      card.anchorGroup.position.y = card.anchor.y + this.floatAmount * 0.6;
      // 微风摆动
      const amp = card.swayAmp * (1 + energy * 0.35) * (1 + this.floatAmount * 1.4);
      card.sway.rotation.x = Math.sin(time * card.swaySpeed + card.phase) * amp;
      card.sway.rotation.z = Math.cos(time * card.swaySpeed * 0.8 + card.phase * 1.7) * amp * 0.65;
      // 相纸边缘偶尔闪过的金色光芒
      const glint = 0.07 + 0.07 * Math.sin(time * 1.2 + card.phase) + 0.04 * Math.sin(time * 2.7 + card.phase * 2.0);
      card.glowMat.opacity = Math.max(0, glint + energy * 0.05);
      // 已查看的星星保持明亮并轻轻呼吸
      if (card.photo.viewed) {
        card.starMat.opacity = 0.75 + 0.25 * Math.sin(time * 2.1 + card.phase);
      }
    }
  }

  dispose() {
    this._disposeCards();
    this.creamMat.dispose();
    this.creamBackMat.dispose();
    this.goldMat.dispose();
    this.stringMat.dispose();
    this.glowTexture.dispose();
    this.starTexture.dispose();
  }
}
