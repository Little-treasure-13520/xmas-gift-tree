/** 创建离屏 canvas（不依赖 Three.js，供 demoPhotos / fallback 使用） */
export function createCanvas(width, height) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.floor(width));
  c.height = Math.max(1, Math.floor(height));
  return c;
}
