/**
 * 资源路径解析：
 * - 支持 GitHub Pages 子目录部署（Vite base: './'）
 * - data: / blob: / 完整 http(s) 地址原样返回
 * - 其余相对路径自动拼接 Vite 的 BASE_URL
 */
export function resolveAsset(src) {
  if (!src) return '';
  if (/^(https?:)?\/\//i.test(src) || /^(data:|blob:)/i.test(src)) return src;
  const base = import.meta.env.BASE_URL || './';
  const cleaned = String(src).replace(/^\.?\//, '');
  return base.endsWith('/') ? base + cleaned : base + '/' + cleaned;
}
