import * as THREE from 'three';
import { mulberry32 } from './math.js';
import { createCanvas } from './dom.js';
export { createCanvas };

/** 柔和径向光晕纹理（白色，应用时用材质颜色染色） */
export function makeGlowTexture(size = 256) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.82)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 四角星芒纹理（用于星星光晕 / 流星头部） */
export function makeStarFlareTexture(size = 256) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;
  // 圆形光晕
  let g = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // 十字星芒
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((Math.PI / 4) * i + Math.PI / 4);
    const len = i % 2 === 0 ? size * 0.48 : size * 0.3;
    const lg = ctx.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.quadraticCurveTo(0, -size * 0.016, len, 0);
    ctx.quadraticCurveTo(0, size * 0.016, -len, 0);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 圆形柔边点纹理（粒子 / 雪花用） */
export function makeSoftDotTexture(size = 128) {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 雪地噪声贴图（作为 bumpMap 使用，产生细腻的积雪质感） */
export function makeNoiseTexture(size = 256, seed = 7) {
  const rand = mulberry32(seed);
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  // 多尺度随机网格插值
  const layers = [
    { cell: 4, amp: 0.5 },
    { cell: 9, amp: 0.28 },
    { cell: 23, amp: 0.16 },
    { cell: 55, amp: 0.06 },
  ];
  const grids = layers.map((l) => {
    const cols = Math.ceil(size / l.cell) + 2;
    const arr = new Float32Array(cols * cols);
    for (let i = 0; i < arr.length; i++) arr[i] = rand();
    return { ...l, cols, arr };
  });
  const sample = (g, x, y) => {
    const fx = x / g.cell;
    const fy = y / g.cell;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = g.arr[y0 * g.cols + x0];
    const b = g.arr[y0 * g.cols + x0 + 1];
    const cc = g.arr[(y0 + 1) * g.cols + x0];
    const d = g.arr[(y0 + 1) * g.cols + x0 + 1];
    return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + d) * sx * sy;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let v = 0;
      for (const g of grids) v += sample(g, x, y) * g.amp;
      v = Math.max(0, Math.min(1, v));
      const idx = (y * size + x) * 4;
      const n = 150 + v * 105;
      img.data[idx] = n;
      img.data[idx + 1] = n;
      img.data[idx + 2] = n;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** 加载图片（支持失败回退与超时） */
export function loadImage(src, timeout = 15000) {
  return new Promise((resolve, reject) => {
    if (!src) {
      reject(new Error('empty src'));
      return;
    }
    const img = new Image();
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        reject(new Error('image timeout'));
      }
    }, timeout);
    img.onload = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(new Error('image load error'));
    };
    // 允许跨域图片（本地/同源资源不受影响）
    img.crossOrigin = 'anonymous';
    img.src = src;
  });
}

/** 用 cover 方式把图片画进矩形（不拉伸，裁切填满） */
export function drawCover(ctx, img, x, y, w, h) {
  const iw = img.width || img.videoWidth || 1;
  const ih = img.height || img.videoHeight || 1;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/** 用 contain 方式画进矩形（保持完整原图比例） */
export function drawContain(ctx, img, x, y, w, h) {
  const iw = img.width || img.videoWidth || 1;
  const ih = img.height || img.videoHeight || 1;
  const scale = Math.min(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** 圆角矩形路径 */
export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/**
 * 生成拍立得相纸纹理（用于 3D 树上挂件）。
 * 照片保持原始比例（contain + 模糊背景填充），不拉伸。
 */
export function makePolaroidTexture(img, meta = {}) {
  const W = 640;
  const H = 800;
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');

  // 相纸底色与轻微暖光渐变
  const paper = ctx.createLinearGradient(0, 0, W, H);
  paper.addColorStop(0, '#fbf5e8');
  paper.addColorStop(0.55, '#f4ecdb');
  paper.addColorStop(1, '#e9dfc9');
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, W, H);

  // 相纸边缘细纹
  ctx.strokeStyle = 'rgba(128, 105, 72, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, W - 20, H - 20);

  // 照片区域
  const px = 36;
  const py = 36;
  const pw = W - px * 2;
  const ph = 566;

  ctx.save();
  ctx.beginPath();
  ctx.rect(px, py, pw, ph);
  ctx.clip();
  ctx.fillStyle = '#1a1c22';
  ctx.fillRect(px, py, pw, ph);

  if (img) {
    // 背景：模糊铺满，避免出现生硬的留白
    try {
      ctx.save();
      ctx.filter = 'blur(16px) brightness(0.72)';
      drawCover(ctx, img, px - 20, py - 20, pw + 40, ph + 40);
      ctx.restore();
    } catch (e) {
      drawCover(ctx, img, px, py, pw, ph);
    }
    // 前景：保持原始比例完整展示
    drawContain(ctx, img, px, py, pw, ph);
  } else {
    const grad = ctx.createLinearGradient(px, py, px + pw, py + ph);
    grad.addColorStop(0, '#1f2b4d');
    grad.addColorStop(1, '#4a2a55');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, pw, ph);
  }
  ctx.restore();

  // 照片内部细边
  ctx.strokeStyle = 'rgba(255, 248, 231, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(px + 1.5, py + 1.5, pw - 3, ph - 3);

  // 底部文字：日期 + 标题
  const date = meta.date || '';
  const title = meta.title || '';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8b6a3f';
  ctx.font = '600 26px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(date.toUpperCase(), W / 2, py + ph + 56);

  ctx.fillStyle = '#332a22';
  ctx.font = '600 44px "Cormorant Garamond", "Noto Serif SC", Georgia, serif';
  // 标题过长时自动缩小
  let titleSize = 44;
  while (titleSize > 26 && ctx.measureText(title).width > W - 110) {
    titleSize -= 2;
    ctx.font = `600 ${titleSize}px "Cormorant Garamond", "Noto Serif SC", Georgia, serif`;
  }
  ctx.fillText(title, W / 2, py + ph + 112, W - 90);

  // 装饰线
  ctx.strokeStyle = 'rgba(166, 128, 64, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 70, H - 42);
  ctx.lineTo(W / 2 + 70, H - 42);
  ctx.stroke();
  ctx.fillStyle = '#b08a45';
  ctx.font = '22px Georgia, serif';
  ctx.fillText('✦', W / 2, H - 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 把一段文字画到离屏 canvas 上并提取像素点（用于结局粒子名字）。
 * 返回的坐标以画布中心为原点，x 约 [-1,1]，y 约 [-0.5,0.5]。
 */
export function sampleTextPoints(text, opts = {}) {
  const {
    width = 1024,
    height = 340,
    fontSize = 230,
    fontFamily = '"Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif',
    fontWeight = 600,
    step = 2,
    letterSpacing = 10,
  } = opts;
  const c = createCanvas(width, height);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  // 支持手动字距
  const chars = Array.from(String(text || 'Merry Christmas'));
  const spacing = letterSpacing;
  let total = 0;
  const widths = chars.map((ch) => {
    const w = ctx.measureText(ch).width;
    total += w + spacing;
    return w;
  });
  total -= spacing;
  // 如果文字太长就自动缩小
  let scale = 1;
  if (total > width - 80) {
    scale = (width - 80) / total;
    ctx.font = `${fontWeight} ${Math.floor(fontSize * scale)}px ${fontFamily}`;
  }
  let x = width / 2 - total / 2;
  ctx.textAlign = 'left';
  chars.forEach((ch, i) => {
    const w = ctx.measureText(ch).width + spacing;
    ctx.fillText(ch, x, height / 2);
    x += w;
  });

  const data = ctx.getImageData(0, 0, width, height).data;
  const pts = [];
  for (let y = 0; y < height; y += step) {
    for (let xx = 0; xx < width; xx += step) {
      const a = data[(y * width + xx) * 4 + 3];
      if (a > 140) {
        pts.push({
          x: (xx - width / 2) / (width / 2),
          y: -(y - height / 2) / (width / 2),
        });
      }
    }
  }
  return { points: pts, aspect: width / height };
}

/** 生成 3D 爱心粒子坐标（参数方程 + 厚度），范围约 x±1，y[-1.05,0.78]，z±0.35 */
export function makeHeartPositions(count, rng) {
  const arr = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = rng.next() * Math.PI * 2;
    const bx = (16 * Math.pow(Math.sin(t), 3)) / 16;
    const by = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
    // 大部分粒子贴着表面，少部分填充内部，让爱心更立体饱满
    const shell = rng.chance(0.72);
    const s = shell ? rng.range(0.86, 1.0) : Math.sqrt(rng.next()) * 0.92;
    const x = bx * s;
    const y = by * s;
    const thick = Math.sqrt(Math.max(0, 1 - s * s)) * 0.42 + 0.02;
    const z = (rng.next() * 2 - 1) * thick;
    arr[i * 3] = x;
    arr[i * 3 + 1] = y;
    arr[i * 3 + 2] = z;
  }
  return arr;
}

/**
 * 把上传的图片压缩为适合本地存储的 JPEG DataURL（保持比例）。
 */
export function compressImageFile(file, maxSize = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale);
      const h = Math.round(img.height * scale);
      const c = createCanvas(w, h);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0b1220';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      try {
        resolve(c.toDataURL('image/jpeg', quality));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image decode failed'));
    };
    img.src = url;
  });
}
