import * as THREE from 'three';
import { gsap } from 'gsap';
import { THEMES, THEME_ORDER, cssVarName } from '../themes.js';

/**
 * 主题管理器
 * - 保存当前 THREE.Color 调色板
 * - 切换主题时使用 GSAP 对每个颜色做平滑过渡
 * - 通知所有订阅者（天空、树、粒子、雪花、UI…）
 */
export class ThemeManager {
  constructor(initialKey = 'gold') {
    this.themes = THEMES;
    this.order = THEME_ORDER;
    this.currentKey = this.themes[initialKey] ? initialKey : 'gold';
    this.listeners = new Set();
    this.current = {};
    this.target = {};
    const palette = this.themes[this.currentKey].palette;
    Object.keys(palette).forEach((key) => {
      this.current[key] = new THREE.Color(palette[key]);
      this.target[key] = new THREE.Color(palette[key]);
    });
    this._timeline = null;
    this.applyCss(this.currentKey, true);
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    this.listeners.forEach((fn) => {
      try {
        fn(this.current, this.currentKey);
      } catch (e) {
        console.warn('[theme] listener error', e);
      }
    });
  }

  get meta() {
    return this.themes[this.currentKey];
  }

  /** 应用 CSS 变量（给 DOM 界面使用） */
  applyCss(key, immediate = false) {
    const root = document.documentElement;
    const palette = this.themes[key].palette;
    Object.keys(palette).forEach((k) => {
      root.style.setProperty(cssVarName(k), palette[k]);
    });
    root.style.setProperty('--theme-name', `"${this.themes[key].name}"`);
    if (!immediate) {
      // 触发一次 UI 过渡刷新
      root.setAttribute('data-theme', key);
    }
  }

  /** 直接设置主题（无动画） */
  setImmediate(key) {
    if (!this.themes[key]) return;
    this.currentKey = key;
    const palette = this.themes[key].palette;
    Object.keys(palette).forEach((k) => {
      this.current[k].set(palette[k]);
      this.target[k].set(palette[k]);
    });
    this.applyCss(key);
    this.emit();
  }

  /** 平滑切换主题 */
  setTheme(key, { animate = true, duration = 1.5 } = {}) {
    if (!this.themes[key] || key === this.currentKey) return;
    const palette = this.themes[key].palette;
    this.currentKey = key;
    this.applyCss(key);
    if (this._timeline) this._timeline.kill();

    if (!animate) {
      this.setImmediate(key);
      return;
    }
    Object.keys(palette).forEach((k) => this.target[k].set(palette[k]));

    const tl = gsap.timeline({
      defaults: { duration, ease: 'sine.inOut' },
      onUpdate: () => this.emit(),
      onComplete: () => {
        this._timeline = null;
        this.emit();
      },
    });
    Object.keys(palette).forEach((k) => {
      const c = this.current[k];
      const t = this.target[k];
      tl.to(c, { r: t.r, g: t.g, b: t.b }, 0);
    });
    this._timeline = tl;
  }

  /** 轮换到下一个主题 */
  next() {
    const idx = this.order.indexOf(this.currentKey);
    const nextKey = this.order[(idx + 1) % this.order.length];
    this.setTheme(nextKey);
    return nextKey;
  }

  /** 当前主题的 CSS 色值（用于 Canvas 2D 绘制，如海报、星尘） */
  cssPalette() {
    return { ...this.themes[this.currentKey].palette };
  }
}
