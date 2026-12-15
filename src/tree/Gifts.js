import * as THREE from 'three';
import { gsap } from 'gsap';
import { createGiftBox } from './GiftBox.js';
import { clamp } from '../utils/math.js';

/**
 * 树下的四份隐藏礼物：
 *   0 一封写给你的信 / 1 我们的回忆 / 2 许愿星 / 3 神秘礼物（全部回忆点亮后解锁）
 */
export class Gifts {
  constructor({ scene, theme }) {
    this.scene = scene;
    this.theme = theme;
    this.group = new THREE.Group();
    this.group.name = 'gifts';
    scene.add(this.group);
    this.boxes = [];
    this.meta = [
      { size: 0.86, pos: [-3.35, 0.38], rotY: 0.55, body: 'wine', ribbon: 'primary' },
      { size: 0.72, pos: [3.05, 0.12], rotY: -0.45, body: 'pine', ribbon: 'warm' },
      { size: 0.62, pos: [-1.95, 2.2], rotY: 0.28, body: 'primaryDeep', ribbon: 'moon' },
      { size: 0.94, pos: [2.25, 2.35], rotY: -0.35, body: 'locked', ribbon: 'primary', lock: true },
    ];
    this.unlocked = false;
    this.labels = [];
    this._build();
    this.applyTheme(theme.current, theme.currentKey);
  }

  _build() {
    const groundY = -0.1;
    this.meta.forEach((m, i) => {
      const bodyMat = new THREE.MeshStandardMaterial({
        color: '#222222',
        roughness: 0.4,
        metalness: 0.2,
        envMapIntensity: 1.0,
      });
      const ribbonMat = new THREE.MeshPhysicalMaterial({
        color: '#ffd700',
        roughness: 0.3,
        metalness: 0.35,
        clearcoat: 0.5,
        clearcoatRoughness: 0.3,
        sheen: 0.7,
        sheenColor: new THREE.Color('#ffe9b0'),
      });
      const box = createGiftBox({
        size: m.size,
        withLock: !!m.lock,
        bodyMaterial: bodyMat,
        ribbonMaterial: ribbonMat,
      });
      box.position.set(m.pos[0], groundY, m.pos[1]);
      box.rotation.y = m.rotY;
      box.userData.giftId = i;
      box.userData.size = m.size;
      box.userData.meta = m;
      box.traverse((o) => {
        o.userData.giftId = i;
        if (o.userData.kind === 'gift') o.userData.kind = 'gift';
      });
      // 光晕与接触阴影不参与射线拾取
      box.userData.glow.raycast = () => {};
      box.userData.shadow.raycast = () => {};
      this.group.add(box);
      this.boxes.push(box);
      this.labels.push(new THREE.Vector3(m.pos[0], groundY + m.size * 1.18, m.pos[1]));
    });
    this.group.visible = false;
  }

  setVisible(v) {
    this.group.visible = v;
  }

  getInteractiveObjects() {
    return this.boxes;
  }

  /** 世界坐标下的礼物标签锚点 */
  getLabelPosition(i, target = new THREE.Vector3()) {
    const box = this.boxes[i];
    target.copy(this.labels[i]);
    box.parent?.localToWorld(target);
    return target;
  }

  applyTheme(palette, key) {
    const roleColor = (role) => {
      if (role === 'locked') {
        return palette.bgBottom.clone().lerp(palette.primaryDeep, 0.28).lerp(palette.pineDark, 0.25);
      }
      return palette[role] || palette.primary;
    };
    this.boxes.forEach((box, i) => {
      const meta = this.meta[i];
      box.userData.bodyMat.color.copy(roleColor(meta.body));
      box.userData.ribbonMat.color.copy(roleColor(meta.ribbon));
      box.userData.ribbonMat.sheenColor.copy(palette.warm);
      box.userData.goldMat.color.copy(palette.primary);
      box.userData.glowMat.color.copy(palette.primary);
    });
  }

  setLockedVisual(locked) {
    const box = this.boxes[3];
    if (box.userData.lock) box.userData.lock.visible = locked;
  }

  /** 重置神秘礼物的锁（重置回忆进度时使用） */
  resetUnlock() {
    this.unlocked = false;
    const box = this.boxes[3];
    const d = box.userData;
    const lock = d.lock;
    if (lock) {
      gsap.killTweensOf(lock);
      if (d.lockHome) lock.position.copy(d.lockHome);
      lock.scale.set(1, 1, 1);
      lock.rotation.set(0, 0, 0);
      lock.visible = true;
    }
    d.glowMat.opacity = 0;
    box.scale.set(1, 1, 1);
  }

  /** 解开神秘礼物的锁 */
  unlock(animate = true) {
    if (this.unlocked) return null;
    this.unlocked = true;
    const box = this.boxes[3];
    const d = box.userData;
    const lock = d.lock;
    const glow = d.glowMat;
    if (!animate) {
      this.setLockedVisual(false);
      glow.opacity = 0.35;
      return null;
    }
    const tl = gsap.timeline();
    if (lock) {
      const home = d.lockHome || lock.position;
      gsap.killTweensOf([lock.position, lock.rotation, lock.scale]);
      lock.visible = true;
      lock.rotation.set(0, 0, 0);
      lock.scale.set(1, 1, 1);
      tl.to(lock.position, { y: home.y + 0.38, duration: 0.55, ease: 'back.in(2)' }, 0)
        .to(lock.rotation, { z: 0.75, duration: 0.55, ease: 'power2.out' }, 0)
        .to(lock.scale, { x: 0.05, y: 0.05, z: 0.05, duration: 0.35, ease: 'power2.in' }, 0.3)
        .call(
          () => {
            lock.visible = false;
          },
          null,
          0.66
        );
    } else {
      this.setLockedVisual(false);
    }
    tl.to(box.scale, { x: 1.07, y: 1.07, z: 1.07, duration: 0.25, ease: 'back.out(2)' }, 0.15)
      .to(box.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'sine.out' }, 0.4)
      .to(bxGlow(glow), { value: 0.55, duration: 0.6, ease: 'sine.out' }, 0.1);
    return tl;
  }

  /** 打开第 i 个礼物盒的盒盖 */
  open(i, { lift = 0.34, tilt = -0.9, glowOpacity = 0.85, duration = 0.9 } = {}) {
    const box = this.boxes[i];
    const d = box.userData;
    const size = d.size;
    gsap.killTweensOf([d.lid.position, d.lid.rotation, box.scale]);
    const tl = gsap.timeline();
    tl.to(
      d.lid.position,
      { y: d.baseLidY + lift * size, duration: duration * 0.8, ease: 'back.out(1.6)' },
      0
    )
      .to(d.lid.rotation, { x: tilt, duration: duration * 0.9, ease: 'power2.out' }, 0.06)
      .to(d.lid.rotation, { z: 0.12, duration: duration, ease: 'sine.out' }, 0.06)
      .to(bxGlow(d.glowMat), { value: glowOpacity, duration: duration * 0.9, ease: 'sine.out' }, 0.2)
      .to(box.scale, { x: 1.04, y: 1.04, z: 1.04, duration: 0.25, ease: 'sine.out' }, 0)
      .to(box.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'sine.inOut' }, 0.3);
    return tl;
  }

  /** 把某个盒盖恢复原样（重新体验礼物时用） */
  close(i) {
    const box = this.boxes[i];
    const d = box.userData;
    gsap.killTweensOf([d.lid.position, d.lid.rotation]);
    gsap.to(d.lid.position, { y: d.baseLidY, duration: 0.5, ease: 'sine.inOut' });
    gsap.to(d.lid.rotation, { x: 0, z: 0, duration: 0.5, ease: 'sine.inOut' });
    gsap.to(d.glowMat, { value: 0, duration: 0.4 });
  }

  update(dt, time, energy = 0) {
    // 神秘礼物解锁后轻微呼吸发光
    const box = this.boxes[3];
    if (this.unlocked) {
      const base = 0.32 + 0.12 * Math.sin(time * 1.6) + energy * 0.2;
      if (box.userData.glowMat.opacity < 0.7) box.userData.glowMat.opacity = base;
    }
    // 锁微微晃动，邀请点击
    if (box.userData.lock && box.userData.lock.visible) {
      box.userData.lock.rotation.z = Math.sin(time * 1.2) * 0.06;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => m.dispose());
      }
    });
  }
}

/** GSAP 数值动画辅助：给材质 opacity 包装成可 tween 的数值属性 */
function bxGlow(mat) {
  return {
    get value() {
      return mat.opacity;
    },
    set value(v) {
      mat.opacity = v;
    },
  };
}
