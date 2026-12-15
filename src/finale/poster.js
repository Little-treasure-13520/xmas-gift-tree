import { createCanvas, makeHeartPositions, roundRectPath } from '../utils/canvas.js';
import { mulberry32, RNG, formatText, rgba } from '../utils/math.js';

const W = 1240;
const H = 1754;

function spacedText(ctx, text, cx, y, spacing = 0) {
  const chars = Array.from(String(text));
  if (!spacing) {
    ctx.fillText(text, cx, y);
    return;
  }
  let total = 0;
  const widths = chars.map((ch) => {
    const w = ctx.measureText(ch).width;
    total += w + spacing;
    return w;
  });
  total -= spacing;
  let x = cx - total / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + spacing;
  }
  ctx.textAlign = 'center';
}

function drawGlow(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.35, rgba(color, alpha * 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 生成 1240 × 1754 的高清纪念海报（不依赖 WebGL 截图，保证文字清晰与稳定输出）。
 * @param {object} opts
 * @param {object} opts.config
 * @param {object} opts.palette 主题色 hex
 * @param {Array} opts.photos 已查看的照片列表（含 image、date、title）
 */
export async function buildPoster({ config, palette, photos = [] }) {
  // 等待字体就绪，避免海报里的字体回退
  try {
    if (document.fonts?.ready) await document.fonts.ready;
    await Promise.all([
      document.fonts?.load?.('400 120px "Great Vibes"'),
      document.fonts?.load?.('italic 400 40px "Cormorant Garamond"'),
      document.fonts?.load?.('400 44px "Noto Serif SC"'),
      document.fonts?.load?.('600 52px "Noto Serif SC"'),
      document.fonts?.load?.('400 38px "Ma Shan Zheng"'),
    ]);
  } catch (e) {
    /* ignore */
  }
  const c = createCanvas(W, H);
  const ctx = c.getContext('2d');
  const rand = mulberry32(20261225);
  const vars = {
    recipient: config.recipient,
    sender: config.sender,
    year: config.year,
  };

  // ── 背景
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(0.42, palette.bgBottom);
  bg.addColorStop(1, palette.bgTop);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 星云氛围
  ctx.globalCompositeOperation = 'screen';
  drawGlow(ctx, W * 0.24, H * 0.15, 520, palette.nebulaA, 0.5);
  drawGlow(ctx, W * 0.82, H * 0.3, 560, palette.nebulaB, 0.36);
  drawGlow(ctx, W * 0.5, H * 0.32, 460, palette.primary, 0.16);
  drawGlow(ctx, W * 0.5, H * 0.95, 620, palette.warm, 0.1);
  ctx.globalCompositeOperation = 'source-over';

  // 银河星带
  ctx.save();
  ctx.translate(W * 0.5, H * 0.24);
  ctx.rotate(-0.5);
  const mw = ctx.createLinearGradient(-700, 0, 700, 0);
  mw.addColorStop(0, rgba(palette.milky, 0));
  mw.addColorStop(0.5, rgba(palette.milky, 0.16));
  mw.addColorStop(1, rgba(palette.milky, 0));
  ctx.fillStyle = mw;
  ctx.fillRect(-700, -110, 1400, 220);
  ctx.restore();

  // 星星
  for (let i = 0; i < 420; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = Math.pow(rand(), 2.4) * 2.6 + 0.35;
    const alpha = rand() * 0.75 + 0.12;
    ctx.fillStyle = rand() > 0.8 ? rgba(palette.primary, alpha) : rgba(palette.moon, alpha);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (r > 1.8 && rand() > 0.5) {
      ctx.strokeStyle = rgba(palette.moon, alpha * 0.5);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - r * 5, y);
      ctx.lineTo(x + r * 5, y);
      ctx.moveTo(x, y - r * 5);
      ctx.lineTo(x, y + r * 5);
      ctx.stroke();
    }
  }

  // ── 粒子爱心
  const heartCx = W / 2;
  const heartCy = 410;
  const scale = 205;
  const pts = makeHeartPositions(900, new RNG(20261225));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < pts.length; i += 3) {
    const x = heartCx + pts[i] * scale;
    const y = heartCy - pts[i + 1] * scale * 0.95;
    const r = 1.4 + rand() * 2.2;
    const col = i % 11 === 0 ? palette.moon : i % 5 === 0 ? palette.warm : palette.primary;
    const alpha = 0.3 + rand() * 0.65;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 5);
    g.addColorStop(0, rgba(col, alpha));
    g.addColorStop(0.35, rgba(col, alpha * 0.3));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r * 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba('#ffffff', alpha * 0.85);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  // ── 标题 Merry Christmas
  const titleGrad = ctx.createLinearGradient(0, 590, 0, 750);
  titleGrad.addColorStop(0, '#fffdf7');
  titleGrad.addColorStop(0.55, palette.primary);
  titleGrad.addColorStop(1, palette.warm);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.shadowColor = rgba(palette.primary, 0.45);
  ctx.shadowBlur = 34;
  ctx.fillStyle = titleGrad;
  ctx.font = '400 124px "Great Vibes", "Snell Roundhand", cursive';
  ctx.fillText(config.title || 'Merry Christmas', W / 2, 690);
  ctx.restore();

  // 副标题 For recipient
  ctx.fillStyle = rgba(palette.moon, 0.82);
  ctx.font = '500 30px "Cormorant Garamond", "Noto Serif SC", serif';
  spacedText(ctx, formatText(config.subtitle, vars), W / 2, 752, 7);

  // 装饰线
  ctx.strokeStyle = rgba(palette.primary, 0.4);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 180, 786);
  ctx.lineTo(W / 2 - 24, 786);
  ctx.moveTo(W / 2 + 24, 786);
  ctx.lineTo(W / 2 + 180, 786);
  ctx.stroke();
  ctx.fillStyle = palette.primary;
  ctx.font = '18px Georgia, serif';
  ctx.fillText('✦', W / 2, 792);

  // ── 诗句
  ctx.fillStyle = rgba(palette.moon, 0.78);
  ctx.font = '400 36px "Noto Serif SC", "Songti SC", "STSong", serif';
  const poem = (config.finale.poem || []).map((l) => formatText(l, vars));
  let py = 860;
  poem.forEach((line) => {
    spacedText(ctx, line, W / 2, py, 6);
    py += 62 + (line.length <= 3 ? 10 : 0);
  });

  // 结尾祝福
  const closingY = Math.max(py + 40, 1180);
  ctx.save();
  ctx.shadowColor = rgba(palette.primary, 0.28);
  ctx.shadowBlur = 24;
  ctx.fillStyle = palette.moon;
  ctx.font = '600 48px "Noto Serif SC", "Songti SC", "STSong", serif';
  spacedText(ctx, formatText(config.finale.closing, vars), W / 2, closingY, 5);
  ctx.restore();
  ctx.fillStyle = rgba(palette.warm, 0.82);
  ctx.font = '400 38px "Ma Shan Zheng", "KaiTi", "STKaiti", "Noto Serif SC", serif';
  ctx.fillText(formatText(config.finale.signoff, vars), W / 2, closingY + 64);

  // ── 回忆照片条
  const shown = photos.slice(0, 4);
  if (shown.length) {
    const thumbW = 200;
    const thumbH = 250;
    const gap = 34;
    const totalW = shown.length * thumbW + (shown.length - 1) * gap;
    let x = W / 2 - totalW / 2;
    const y = 1320;
    shown.forEach((photo) => {
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = '#f4ecdb';
      ctx.fillRect(x, y, thumbW, thumbH);
      ctx.restore();
      // 照片区域（保持比例、不拉伸）
      const px = x + 12;
      const py2 = y + 12;
      const pw = thumbW - 24;
      const ph = 184;
      ctx.save();
      roundRectPath(ctx, px, py2, pw, ph, 2);
      ctx.clip();
      ctx.fillStyle = '#11151d';
      ctx.fillRect(px, py2, pw, ph);
      const img = photo.image;
      if (img) {
        const iw = img.width || 1;
        const ih = img.height || 1;
        const k = Math.min(pw / iw, ph / ih);
        const dw = iw * k;
        const dh = ih * k;
        ctx.drawImage(img, px + (pw - dw) / 2, py2 + (ph - dh) / 2, dw, dh);
      }
      ctx.restore();
      const w = ctx.createLinearGradient(x, y, x + thumbW, y + thumbH);
      w.addColorStop(0, 'rgba(255,255,255,0.15)');
      w.addColorStop(0.5, 'rgba(255,255,255,0)');
      ctx.fillStyle = w;
      ctx.fillRect(x, y, thumbW, thumbH);
      // 日期与标题
      ctx.fillStyle = '#9a7a4a';
      ctx.font = '600 13px "Cormorant Garamond", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(photo.date || '').toUpperCase(), x + thumbW / 2, y + 226);
      ctx.fillStyle = '#3b2b1d';
      ctx.font = '600 17px "Noto Serif SC", serif';
      ctx.fillText(String(photo.title || '').slice(0, 10), x + thumbW / 2, y + 246, thumbW - 22);
      x += thumbW + gap;
    });
  }

  // ── 页脚
  ctx.strokeStyle = rgba(palette.moon, 0.12);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(90, H - 92);
  ctx.lineTo(W - 90, H - 92);
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = rgba(palette.moon, 0.42);
  ctx.font = '400 17px "Noto Serif SC", serif';
  ctx.fillText(config.poster?.footer || '', 90, H - 56);
  ctx.textAlign = 'right';
  ctx.font = '500 19px "Cormorant Garamond", Georgia, serif';
  ctx.fillStyle = rgba(palette.primary, 0.6);
  ctx.fillText(formatText(config.poster?.dateLabel || '', vars), W - 90, H - 56);

  // 暗角
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  return c;
}

/** 触发浏览器下载（返回下载是否成功发起） */
export function downloadCanvas(canvas, filename) {
  return new Promise((resolve, reject) => {
    try {
      const trigger = (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          URL.revokeObjectURL(url);
          a.remove();
        }, 2500);
        resolve(true);
      };
      if (canvas.toBlob) {
        canvas.toBlob((blob) => {
          if (blob) trigger(blob);
          else reject(new Error('toBlob failed'));
        }, 'image/png');
      } else {
        reject(new Error('toBlob unavailable'));
      }
    } catch (e) {
      reject(e);
    }
  });
}
