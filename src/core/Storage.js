import { storage } from '../utils/math.js';

/**
 * 本地存储封装：回忆查看进度、已上传照片、愿望、主题与音乐偏好。
 * 所有写入都包裹在 try/catch 中，隐私模式或无 localStorage 时降级为内存。
 */
export class Store {
  constructor(prefix = 'xmas-gift-tree-v1') {
    this.prefix = prefix;
  }

  key(name) {
    return `${this.prefix}:${name}`;
  }

  read(name, fallback) {
    return storage.getJSON(this.key(name), fallback);
  }

  write(name, value) {
    return storage.setJSON(this.key(name), value);
  }

  remove(name) {
    storage.remove(this.key(name));
  }

  // ── 回忆查看进度 ──
  getViewed() {
    const list = this.read('viewed', []);
    return Array.isArray(list) ? list : [];
  }

  setViewed(ids) {
    return this.write('viewed', Array.from(new Set(ids)));
  }

  addViewed(id) {
    const list = this.getViewed();
    if (!list.includes(id)) {
      list.push(id);
      this.setViewed(list);
      return true;
    }
    return false;
  }

  resetViewed() {
    this.write('viewed', []);
  }

  // ── 自定义上传照片 ──
  getCustomPhotos() {
    const list = this.read('customPhotos', []);
    return Array.isArray(list) ? list : [];
  }

  setCustomPhotos(list) {
    return this.write('customPhotos', list);
  }

  // ── 愿望 ──
  getWishes() {
    const list = this.read('wishes', []);
    return Array.isArray(list) ? list : [];
  }

  addWish(wish) {
    const list = this.getWishes();
    list.push(wish);
    this.write('wishes', list);
    return list;
  }

  // ── 偏好 ──
  getTheme() {
    return this.read('theme', null);
  }

  setTheme(key) {
    this.write('theme', key);
  }

  getMuted() {
    return this.read('muted', false);
  }

  setMuted(v) {
    this.write('muted', !!v);
  }
}
