import { createCanvas } from './dom.js';
import { mulberry32 } from './math.js';

/**
 * 程序生成 8 张精美的示例回忆照片（当 config.photos[].src 为空时使用）。
 * 全部用 Canvas 2D 绘制，不依赖任何外部图片，离线也可用。
 */

const W = 900;
const H = 900;

function glowCircle(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStars(ctx, rand, count, maxY = 560) {
  for (let i = 0; i < count; i++) {
    const x = rand() * W;
    const y = rand() * maxY;
    const r = rand() * 1.5 + 0.3;
    ctx.globalAlpha = rand() * 0.75 + 0.15;
    ctx.fillStyle = rand() > 0.82 ? '#ffe6b0' : '#dbe9ff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function vignette(ctx, strength = 0.42) {
  const g = ctx.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, W * 0.78);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

function grain(ctx, rand, count = 1200) {
  for (let i = 0; i < count; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 1.2, 1.2);
  }
}

function drawPine(ctx, x, baseY, height, color) {
  ctx.fillStyle = color;
  for (let i = 0; i < 4; i++) {
    const top = baseY - height + (height / 4) * i * 0.82;
    const w = (height * 0.34) * (0.55 + i * 0.32);
    const y = baseY - height + height * 0.42 * (i + 1) * 0.72;
    ctx.beginPath();
    ctx.moveTo(x, baseY - height * 0.15 - (height * 0.85 * (i + 1)) / 4 + height * 0.2);
    ctx.lineTo(x - w, baseY - height * 0.12 - (height * 0.72 * (4 - i)) / 4 + height * 0.3);
    ctx.lineTo(x + w, baseY - height * 0.12 - (height * 0.72 * (4 - i)) / 4 + height * 0.3);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(x - height * 0.025, baseY - height * 0.22, height * 0.05, height * 0.22);
}

function figure(ctx, x, y, scale, color = '#0a1320', umbrella = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  // 身体
  ctx.beginPath();
  ctx.moveTo(-20, 0);
  ctx.quadraticCurveTo(-48, 95, -34, 190);
  ctx.lineTo(34, 190);
  ctx.quadraticCurveTo(48, 95, 20, 0);
  ctx.closePath();
  ctx.fill();
  // 头
  ctx.beginPath();
  ctx.arc(0, -42, 30, 0, Math.PI * 2);
  ctx.fill();
  // 腿
  ctx.fillRect(-24, 180, 18, 70);
  ctx.fillRect(8, 180, 18, 70);
  if (umbrella) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(28, 40);
    ctx.lineTo(28, -95);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(28, -95, 95, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// ───────────────────────── 场景 0：初雪与路灯 ─────────────────────────
function sceneSnowStreet(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#050d1c');
  sky.addColorStop(0.45, '#12283f');
  sky.addColorStop(0.78, '#314a66');
  sky.addColorStop(1, '#5f7694');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, rand, 130, 430);

  // 月亮与光晕
  const mx = 690;
  const my = 178;
  glowCircle(ctx, mx, my, 190, 'rgba(210,230,255,0.45)', 0.8);
  ctx.fillStyle = '#eef5ff';
  ctx.beginPath();
  ctx.arc(mx, my, 58, 0, Math.PI * 2);
  ctx.fill();

  // 远处建筑剪影
  const buildings = [
    [60, 520, 120, 260],
    [190, 470, 90, 310],
    [300, 550, 130, 230],
    [450, 500, 100, 280],
    [570, 560, 150, 220],
    [735, 490, 110, 290],
  ];
  buildings.forEach(([x, y, w, h], bi) => {
    ctx.fillStyle = bi % 2 ? '#0a1525' : '#0c1a2c';
    ctx.fillRect(x, y, w, h);
    // 暖色窗户
    for (let i = 0; i < 10; i++) {
      if (rand() > 0.45) {
        ctx.fillStyle = rand() > 0.3 ? 'rgba(255,203,122,0.85)' : 'rgba(255,170,100,0.5)';
        ctx.fillRect(x + 14 + Math.floor(rand() * 3) * 26, y + 20 + Math.floor(rand() * 7) * 32, 12, 17);
      }
    }
  });

  // 雪地
  const ground = ctx.createLinearGradient(0, 700, 0, H);
  ground.addColorStop(0, '#7086a5');
  ground.addColorStop(0.4, '#8ea2bd');
  ground.addColorStop(1, '#3a4d69');
  ctx.fillStyle = ground;
  ctx.beginPath();
  ctx.moveTo(0, 742);
  ctx.quadraticCurveTo(260, 700, 480, 744);
  ctx.quadraticCurveTo(700, 780, W, 730);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  // 路灯
  const lx = 235;
  ctx.fillStyle = '#060d16';
  ctx.fillRect(lx - 8, 380, 16, 400);
  ctx.beginPath();
  ctx.moveTo(lx - 8, 380);
  ctx.quadraticCurveTo(lx + 10, 320, lx + 100, 330);
  ctx.lineTo(lx + 100, 342);
  ctx.quadraticCurveTo(lx + 28, 340, lx + 8, 395);
  ctx.closePath();
  ctx.fill();
  // 灯罩
  ctx.fillStyle = '#0a1420';
  ctx.beginPath();
  ctx.moveTo(lx + 78, 334);
  ctx.lineTo(lx + 122, 334);
  ctx.lineTo(lx + 134, 366);
  ctx.lineTo(lx + 66, 366);
  ctx.closePath();
  ctx.fill();
  const lamp = ctx.createRadialGradient(lx + 100, 372, 0, lx + 100, 372, 190);
  lamp.addColorStop(0, 'rgba(255,224,170,0.98)');
  lamp.addColorStop(0.12, 'rgba(255,196,112,0.75)');
  lamp.addColorStop(0.45, 'rgba(255,170,80,0.18)');
  lamp.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = lamp;
  ctx.beginPath();
  ctx.arc(lx + 100, 372, 190, 0, Math.PI * 2);
  ctx.fill();

  // 雪地光斑
  glowCircle(ctx, lx + 100, 770, 180, 'rgba(255,196,120,0.28)', 1);

  // 两个人的剪影
  figure(ctx, 520, 610, 0.9, '#061019', true);
  figure(ctx, 610, 625, 0.82, '#08131e', false);

  // 地上的光斑倒影
  glowCircle(ctx, 545, 838, 120, 'rgba(255,196,120,0.14)', 1);

  // 飘雪
  for (let i = 0; i < 230; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = rand() * 4 + 0.8;
    ctx.globalAlpha = rand() * 0.8 + 0.12;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 前景雪堆
  ctx.fillStyle = 'rgba(228,240,255,0.28)';
  ctx.beginPath();
  ctx.moveTo(0, 880);
  ctx.quadraticCurveTo(200, 810, 420, 892);
  ctx.lineTo(0, 900);
  ctx.closePath();
  ctx.fill();

  vignette(ctx, 0.5);
  grain(ctx, rand);
}

// ───────────────────────── 场景 1：玫瑰与晚风 ─────────────────────────
function sceneRoses(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#24102e');
  sky.addColorStop(0.4, '#6a2c50');
  sky.addColorStop(0.68, '#c45e65');
  sky.addColorStop(0.88, '#f0a078');
  sky.addColorStop(1, '#f8c796');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, rand, 60, 260);

  // 远处落日
  glowCircle(ctx, 640, 610, 260, 'rgba(255,190,140,0.55)', 0.9);
  ctx.fillStyle = 'rgba(255,226,190,0.9)';
  ctx.beginPath();
  ctx.arc(640, 610, 58, 0, Math.PI * 2);
  ctx.fill();

  // 远处屋顶剪影
  ctx.fillStyle = '#2b1727';
  for (let i = 0; i < 9; i++) {
    const x = i * 110 - 20;
    const h = 60 + rand() * 90;
    ctx.fillRect(x, 720 - h, 100, h + 60);
    ctx.beginPath();
    ctx.moveTo(x, 720 - h);
    ctx.lineTo(x + 50, 720 - h - 40);
    ctx.lineTo(x + 100, 720 - h);
    ctx.closePath();
    ctx.fill();
  }

  // 暖色散景
  for (let i = 0; i < 34; i++) {
    const x = rand() * W;
    const y = 300 + rand() * 420;
    const r = 12 + rand() * 42;
    const colors = ['255,205,150', '255,170,160', '255,230,190'];
    glowCircle(ctx, x, y, r, `rgba(${colors[i % 3]},0.5)`, 0.35 + rand() * 0.45);
  }

  // 花束包纸
  ctx.save();
  ctx.translate(450, 760);
  ctx.rotate(-0.04);
  const wrap = ctx.createLinearGradient(-200, -200, 240, 180);
  wrap.addColorStop(0, '#f4e3d4');
  wrap.addColorStop(0.5, '#e7c3b5');
  wrap.addColorStop(1, '#c9978f');
  ctx.fillStyle = wrap;
  ctx.beginPath();
  ctx.moveTo(-170, -180);
  ctx.quadraticCurveTo(-260, 10, -120, 180);
  ctx.lineTo(110, 180);
  ctx.quadraticCurveTo(250, 20, 165, -190);
  ctx.closePath();
  ctx.fill();
  // 包纸折痕
  ctx.strokeStyle = 'rgba(120,70,70,0.25)';
  ctx.lineWidth = 2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 55, -170);
    ctx.quadraticCurveTo(i * 70, 20, i * 42, 170);
    ctx.stroke();
  }
  ctx.restore();

  // 花茎/叶子
  for (let i = 0; i < 12; i++) {
    const a = -1.2 + (i / 11) * 2.4;
    const x = 450 + Math.sin(a) * 120 + rand() * 30;
    const y = 560 + Math.cos(a) * 100;
    ctx.strokeStyle = `rgba(${45 + rand() * 20},${86 + rand() * 20},56,0.9)`;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(450 + (rand() - 0.5) * 80, 760);
    ctx.quadraticCurveTo(x, y + 120, x, y + 20);
    ctx.stroke();
    // 叶片
    ctx.save();
    ctx.translate(x - 20, y + 80);
    ctx.rotate(a + rand());
    ctx.fillStyle = '#3d6a48';
    ctx.beginPath();
    ctx.ellipse(0, 0, 48, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 玫瑰花
  const roses = [
    [330, 500, 74],
    [450, 440, 86],
    [575, 495, 78],
    [400, 575, 64],
    [520, 580, 68],
    [455, 520, 56],
  ];
  roses.forEach(([x, y, r], ri) => {
    ctx.save();
    ctx.translate(x, y);
    const base = ri % 2 ? '#b3203f' : '#c72a4e';
    glowCircle(ctx, 0, 0, r * 1.8, 'rgba(255,130,160,0.35)', 0.8);
    // 外圈花瓣
    for (let ring = 4; ring >= 0; ring--) {
      const rr = r * (0.32 + ring * 0.17);
      const grad = ctx.createRadialGradient(-rr * 0.3, -rr * 0.35, rr * 0.1, 0, 0, rr);
      const lighten = 1 - ring * 0.11;
      grad.addColorStop(0, `rgba(255,${180 - ring * 18},${200 - ring * 14},1)`);
      grad.addColorStop(0.55, `rgba(${200 - ring * 12},${44 + ring * 8},${80 + ring * 6},1)`);
      grad.addColorStop(1, `rgba(${104 + ring * 5},${16 + ring * 3},${42 + ring * 3},1)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      const petals = 5;
      for (let p = 0; p < petals; p++) {
        const a0 = (p / petals) * Math.PI * 2 + ring * 0.5;
        const a1 = a0 + (Math.PI * 2) / petals;
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          Math.cos(a0 + 0.3) * rr * 1.3,
          Math.sin(a0 + 0.3) * rr * 1.3,
          Math.cos(a1) * rr,
          Math.sin(a1) * rr
        );
        ctx.quadraticCurveTo(
          Math.cos(a1 + 0.25) * rr * 0.45,
          Math.sin(a1 + 0.25) * rr * 0.45,
          0,
          0
        );
      }
      ctx.fill();
    }
    // 花心螺旋
    ctx.strokeStyle = 'rgba(90,10,30,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 4; a += 0.15) {
      const rad = (a / (Math.PI * 4)) * r * 0.34;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  });

  // 飘落的花瓣
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate(rand() * W, 200 + rand() * 500);
    ctx.rotate(rand() * Math.PI);
    ctx.fillStyle = `rgba(255,${140 + rand() * 60},${170 + rand() * 40},${0.35 + rand() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  vignette(ctx, 0.45);
  grain(ctx, rand);
}

// ───────────────────────── 场景 2：春天来看海 ─────────────────────────
function sceneSea(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, 560);
  sky.addColorStop(0, '#b9dfee');
  sky.addColorStop(0.55, '#dcefee');
  sky.addColorStop(1, '#fbe9d3');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 560);

  // 柔和的云
  const clouds = [
    [180, 170, 150, 42],
    [640, 120, 200, 34],
    [430, 250, 180, 30],
    [760, 300, 120, 24],
  ];
  clouds.forEach(([x, y, rx, ry]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, 'rgba(255,255,255,0.75)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // 太阳
  glowCircle(ctx, 670, 235, 170, 'rgba(255,240,200,0.7)', 0.9);
  ctx.fillStyle = 'rgba(255,250,235,0.95)';
  ctx.beginPath();
  ctx.arc(670, 235, 46, 0, Math.PI * 2);
  ctx.fill();

  // 海
  const sea = ctx.createLinearGradient(0, 540, 0, H);
  sea.addColorStop(0, '#7fb4c5');
  sea.addColorStop(0.35, '#4b8ea6');
  sea.addColorStop(1, '#1c4c66');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 540, W, H - 540);

  // 海平线反光
  for (let i = 0; i < 26; i++) {
    const y = 552 + i * 11 + rand() * 5;
    const w = 30 + rand() * 130;
    const x = 670 - w / 2 + (rand() - 0.5) * 90;
    ctx.fillStyle = `rgba(255,240,205,${0.55 - i * 0.017})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w / 2, 3 + rand() * 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 海浪
  for (let i = 0; i < 16; i++) {
    const y = 600 + i * 20 + rand() * 8;
    ctx.strokeStyle = `rgba(235,250,255,${0.12 + rand() * 0.2})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = -20; x < W + 20; x += 12) {
      const yy = y + Math.sin(x * 0.03 + i) * (4 + i * 0.3);
      if (x === -20) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }

  // 远山/岛
  ctx.fillStyle = 'rgba(80,110,130,0.75)';
  ctx.beginPath();
  ctx.moveTo(50, 545);
  ctx.quadraticCurveTo(170, 470, 300, 545);
  ctx.closePath();
  ctx.fill();

  // 海鸟
  ctx.strokeStyle = 'rgba(50,70,90,0.75)';
  ctx.lineWidth = 3;
  [[300, 250], [350, 210], [420, 280], [720, 360]].forEach(([x, y], i) => {
    const s = 14 + (i % 2) * 5;
    ctx.beginPath();
    ctx.moveTo(x - s, y);
    ctx.quadraticCurveTo(x - s / 2, y - s * 0.6, x, y);
    ctx.quadraticCurveTo(x + s / 2, y - s * 0.6, x + s, y);
    ctx.stroke();
  });

  // 前景沙滩
  const sand = ctx.createLinearGradient(0, 720, 0, H);
  sand.addColorStop(0, '#e8cda6');
  sand.addColorStop(1, '#c29a6d');
  ctx.fillStyle = sand;
  ctx.beginPath();
  ctx.moveTo(0, 760);
  ctx.quadraticCurveTo(250, 700, 520, 780);
  ctx.quadraticCurveTo(720, 840, W, 800);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  // 草与小白花
  for (let i = 0; i < 34; i++) {
    const x = rand() * 380;
    const y = 760 + rand() * 160;
    ctx.strokeStyle = `rgba(${70 + rand() * 40},${110 + rand() * 40},60,0.9)`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rand() - 0.5) * 40, y - 40, x + (rand() - 0.5) * 60, y - 80);
    ctx.stroke();
  }
  for (let i = 0; i < 22; i++) {
    const x = rand() * W;
    const y = 780 + rand() * 110;
    glowCircle(ctx, x, y, 20, 'rgba(255,255,255,0.75)', 0.8);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(x, y, 4 + rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 海面闪光
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(255,255,255,${rand() * 0.5})`;
    ctx.beginPath();
    ctx.arc(rand() * W, 550 + rand() * 330, rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  vignette(ctx, 0.28);
  grain(ctx, rand);
}

// ───────────────────────── 场景 3：夏夜的萤火 ─────────────────────────
function sceneFireflies(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#040b1a');
  sky.addColorStop(0.5, '#0a2134');
  sky.addColorStop(1, '#0e2a26');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, rand, 190, 520);

  // 远山
  for (let layer = 0; layer < 3; layer++) {
    ctx.fillStyle = ['#0d2233', '#0a1c2a', '#071521'][layer];
    ctx.beginPath();
    ctx.moveTo(0, 540 + layer * 60);
    for (let x = 0; x <= W; x += 60) {
      ctx.lineTo(x, 520 + layer * 55 + Math.sin(x * 0.01 + layer * 2) * 80 + rand() * 20);
    }
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    ctx.fill();
  }

  // 草地
  const grass = ctx.createLinearGradient(0, 660, 0, H);
  grass.addColorStop(0, '#0a1f17');
  grass.addColorStop(1, '#030b0a');
  ctx.fillStyle = grass;
  ctx.fillRect(0, 700, W, 200);
  for (let i = 0; i < 220; i++) {
    const x = rand() * W;
    const y = 720 + rand() * 170;
    ctx.strokeStyle = `rgba(${20 + rand() * 30},${60 + rand() * 50},${35 + rand() * 25},0.85)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (rand() - 0.5) * 30, y - 40, x + (rand() - 0.5) * 45, y - 70);
    ctx.stroke();
  }

  // 两侧松树剪影
  drawPine(ctx, 80, 820, 520, '#03100e');
  drawPine(ctx, 180, 850, 360, '#040f0d');
  drawPine(ctx, 800, 830, 560, '#03100e');
  drawPine(ctx, 700, 850, 320, '#040f0d');

  // 帐篷
  ctx.save();
  ctx.translate(430, 780);
  glowCircle(ctx, 0, -20, 280, 'rgba(255,185,95,0.35)', 1);
  ctx.fillStyle = '#c98245';
  ctx.beginPath();
  ctx.moveTo(-170, 10);
  ctx.lineTo(0, -200);
  ctx.lineTo(170, 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8f552b';
  ctx.beginPath();
  ctx.moveTo(0, -200);
  ctx.lineTo(170, 10);
  ctx.lineTo(40, 10);
  ctx.closePath();
  ctx.fill();
  const tentGlow = ctx.createLinearGradient(0, -160, 0, 10);
  tentGlow.addColorStop(0, 'rgba(255,224,160,0.85)');
  tentGlow.addColorStop(1, 'rgba(255,160,70,0.15)');
  ctx.fillStyle = tentGlow;
  ctx.beginPath();
  ctx.moveTo(-18, -150);
  ctx.lineTo(-70, 10);
  ctx.lineTo(30, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 篝火
  glowCircle(ctx, 610, 780, 140, 'rgba(255,150,70,0.75)', 0.9);
  ctx.fillStyle = '#ffd28a';
  ctx.beginPath();
  ctx.moveTo(590, 790);
  ctx.quadraticCurveTo(580, 740, 610, 705);
  ctx.quadraticCurveTo(630, 745, 630, 790);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff1cc';
  ctx.beginPath();
  ctx.moveTo(600, 790);
  ctx.quadraticCurveTo(600, 760, 612, 738);
  ctx.quadraticCurveTo(620, 765, 620, 790);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2a160c';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(575, 800);
  ctx.lineTo(645, 790);
  ctx.moveTo(580, 790);
  ctx.lineTo(642, 804);
  ctx.stroke();

  // 玻璃罐
  ctx.save();
  ctx.translate(690, 720);
  glowCircle(ctx, 0, 0, 120, 'rgba(255,214,130,0.45)', 0.85);
  ctx.fillStyle = 'rgba(210,235,240,0.16)';
  ctx.strokeStyle = 'rgba(230,245,250,0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-42, -50, 84, 112, 16);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(190,220,230,0.35)';
  ctx.fillRect(-30, -62, 60, 14);
  for (let i = 0; i < 9; i++) {
    glowCircle(ctx, -24 + rand() * 48, -30 + rand() * 78, 14, 'rgba(255,225,130,0.9)', 1);
  }
  ctx.restore();

  // 萤火虫
  for (let i = 0; i < 110; i++) {
    const x = rand() * W;
    const y = 320 + rand() * 500;
    const r = 3 + rand() * 6;
    glowCircle(ctx, x, y, r * 4.5, 'rgba(255,220,110,0.55)', 0.8);
    ctx.fillStyle = 'rgba(255,244,180,0.95)';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
    ctx.fill();
  }

  vignette(ctx, 0.55);
  grain(ctx, rand);
}

// ───────────────────────── 场景 4：日落之前 ─────────────────────────
function sceneSunsetMountain(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#241538');
  sky.addColorStop(0.32, '#6e3257');
  sky.addColorStop(0.55, '#d76d4b');
  sky.addColorStop(0.7, '#f5ae5c');
  sky.addColorStop(0.85, '#f8d28d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, rand, 60, 300);

  // 落日
  glowCircle(ctx, 565, 560, 330, 'rgba(255,205,130,0.75)', 0.95);
  ctx.fillStyle = 'rgba(255,236,190,0.96)';
  ctx.beginPath();
  ctx.arc(565, 560, 72, 0, Math.PI * 2);
  ctx.fill();

  // 云带
  for (let i = 0; i < 7; i++) {
    const y = 380 + i * 38;
    ctx.fillStyle = `rgba(255,${170 + i * 8},${140 + i * 5},${0.12 + rand() * 0.1})`;
    ctx.beginPath();
    ctx.ellipse(rand() * W, y, 180 + rand() * 160, 12 + rand() * 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 层叠山脉
  const layers = [
    { y: 600, amp: 90, color: '#7a3f5e' },
    { y: 660, amp: 120, color: '#562c4e' },
    { y: 730, amp: 140, color: '#361b3a' },
    { y: 800, amp: 120, color: '#1f1026' },
  ];
  layers.forEach((l, li) => {
    ctx.fillStyle = l.color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 18) {
      const y =
        l.y +
        Math.sin(x * 0.008 + li * 1.7) * l.amp * 0.45 +
        Math.sin(x * 0.021 + li) * l.amp * 0.25 +
        Math.sin(x * 0.05 + li * 2) * 8;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    // 山间薄雾
    ctx.fillStyle = `rgba(255,190,150,${0.1 - li * 0.018})`;
    ctx.fillRect(0, l.y + l.amp * 0.3, W, 22);
  });

  // 飞鸟
  ctx.strokeStyle = 'rgba(30,14,26,0.8)';
  ctx.lineWidth = 3;
  [[250, 360], [300, 330], [350, 380], [420, 320]].forEach(([x, y], i) => {
    const s = 10 + (i % 2) * 4;
    ctx.beginPath();
    ctx.moveTo(x - s, y);
    ctx.quadraticCurveTo(x - s / 2, y - s * 0.6, x, y);
    ctx.quadraticCurveTo(x + s / 2, y - s * 0.6, x + s, y);
    ctx.stroke();
  });

  // 前景山脊和两个人
  ctx.fillStyle = '#130a18';
  ctx.beginPath();
  ctx.moveTo(0, 900);
  ctx.lineTo(0, 830);
  ctx.quadraticCurveTo(280, 760, 520, 820);
  ctx.quadraticCurveTo(720, 868, W, 820);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
  figure(ctx, 470, 742, 0.42, '#0c0610', false);
  figure(ctx, 520, 748, 0.38, '#0c0610', false);
  // 两个人坐着的剪影
  ctx.fillStyle = '#0c0610';
  ctx.beginPath();
  ctx.ellipse(470, 820, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  vignette(ctx, 0.4);
  grain(ctx, rand);
}

// ───────────────────────── 场景 5：一地银杏 ─────────────────────────
function ginkgoLeaf(ctx, x, y, size, rot, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  // 扇形叶片
  ctx.arc(0, 0, size, -1.0, 1.0);
  ctx.closePath();
  ctx.fill();
  // 中间缺口
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, size * 0.5, -0.08, 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  // 叶脉
  ctx.strokeStyle = 'rgba(120,75,20,0.35)';
  ctx.lineWidth = 1.2;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(i * 0.32) * size * 0.88, Math.sin(i * 0.32) * size * 0.88);
    ctx.stroke();
  }
  ctx.restore();
}

function sceneGinkgo(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#f7dc95');
  sky.addColorStop(0.45, '#edb34f');
  sky.addColorStop(1, '#8a5727');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // 逆光光斑
  glowCircle(ctx, 690, 190, 320, 'rgba(255,245,205,0.85)', 0.9);
  for (let i = 0; i < 26; i++) {
    const x = rand() * W;
    const y = rand() * 620;
    glowCircle(ctx, x, y, 20 + rand() * 60, 'rgba(255,235,170,0.5)', 0.25 + rand() * 0.35);
  }
  // 光线
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.translate(690, 190);
    ctx.rotate(0.55 + i * 0.14);
    const lg = ctx.createLinearGradient(0, 0, 700, 0);
    lg.addColorStop(0, 'rgba(255,235,180,0.22)');
    lg.addColorStop(1, 'rgba(255,235,180,0)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(700, -50 - i * 20);
    ctx.lineTo(700, 50 + i * 20);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // 树干与树枝
  ctx.strokeStyle = '#4a2c15';
  ctx.lineCap = 'round';
  ctx.lineWidth = 34;
  ctx.beginPath();
  ctx.moveTo(60, 900);
  ctx.quadraticCurveTo(150, 520, 330, 200);
  ctx.stroke();
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(260, 320);
  ctx.quadraticCurveTo(450, 200, 650, 240);
  ctx.stroke();
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(180, 470);
  ctx.quadraticCurveTo(360, 460, 520, 560);
  ctx.stroke();
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(420, 240);
  ctx.quadraticCurveTo(560, 140, 760, 150);
  ctx.stroke();

  // 银杏叶
  const colors = ['#ffd45c', '#f7b733', '#ffe083', '#e99a20', '#f5c542'];
  for (let i = 0; i < 90; i++) {
    const cluster = i % 4;
    let x, y;
    if (cluster === 0) {
      x = 200 + rand() * 260;
      y = 180 + rand() * 180;
    } else if (cluster === 1) {
      x = 400 + rand() * 330;
      y = 130 + rand() * 180;
    } else if (cluster === 2) {
      x = 260 + rand() * 300;
      y = 400 + rand() * 200;
    } else {
      x = 520 + rand() * 330;
      y = 420 + rand() * 220;
    }
    ginkgoLeaf(ctx, x, y, 26 + rand() * 30, rand() * Math.PI * 2, colors[i % colors.length]);
  }

  // 飘落的叶子
  for (let i = 0; i < 30; i++) {
    ginkgoLeaf(
      ctx,
      rand() * W,
      500 + rand() * 380,
      14 + rand() * 20,
      rand() * Math.PI * 2,
      `rgba(255,${190 + rand() * 45},${80 + rand() * 70},0.9)`
    );
  }

  // 底部光晕与落叶堆
  const bottom = ctx.createLinearGradient(0, 720, 0, H);
  bottom.addColorStop(0, 'rgba(110,65,25,0)');
  bottom.addColorStop(1, 'rgba(90,50,18,0.85)');
  ctx.fillStyle = bottom;
  ctx.fillRect(0, 700, W, 200);

  vignette(ctx, 0.38);
  grain(ctx, rand);
}

// ───────────────────────── 场景 6：一起挂灯 ─────────────────────────
function sceneLights(ctx, rand) {
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#06110f');
  bg.addColorStop(0.6, '#0b1d19');
  bg.addColorStop(1, '#030a09');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 大光圈散景
  const bokehColors = [
    '255,196,110',
    '255,140,120',
    '255,230,180',
    '180,230,255',
    '255,210,130',
  ];
  for (let i = 0; i < 46; i++) {
    const x = rand() * W;
    const y = rand() * 640;
    const r = 18 + rand() * 70;
    glowCircle(ctx, x, y, r, `rgba(${bokehColors[i % bokehColors.length]},0.5)`, 0.16 + rand() * 0.28);
    // 圆环边缘
    ctx.strokeStyle = `rgba(${bokehColors[i % bokehColors.length]},0.2)`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.75, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 圣诞树剪影
  const tx = 620;
  const baseY = 860;
  ctx.fillStyle = '#04120f';
  for (let i = 0; i < 5; i++) {
    const topY = 220 + i * 110;
    const bottomY = topY + 190;
    const half = 50 + i * 48;
    ctx.beginPath();
    ctx.moveTo(tx, topY);
    ctx.lineTo(tx - half, bottomY);
    ctx.lineTo(tx + half, bottomY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(tx - 16, 760, 32, 120);

  // 树上的灯串
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const y = 250 + t * 560;
    const radius = 40 + t * 230;
    const x = tx + Math.sin(t * 13.5) * radius * 0.8;
    const color = i % 3 === 0 ? '255,220,150' : i % 3 === 1 ? '255,150,130' : '255,200,100';
    glowCircle(ctx, x, y, 38, `rgba(${color},0.75)`, 0.8);
    ctx.fillStyle = `rgba(${color},1)`;
    ctx.beginPath();
    ctx.arc(x, y, 5 + rand() * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 树下礼物盒
  const gifts = [
    [250, 770, 150, 120, '#a61b32', '#ffd36b'],
    [400, 800, 130, 100, '#0e5a43', '#ffd36b'],
    [160, 820, 110, 90, '#b58a2e', '#f5e7c8'],
  ];
  gifts.forEach(([x, y, w, h, body, ribbon]) => {
    ctx.fillStyle = body;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = ribbon;
    ctx.fillRect(x + w / 2 - 8, y, 16, h);
    ctx.fillRect(x, y + h / 2 - 8, w, 16);
    ctx.beginPath();
    ctx.ellipse(x + w / 2 - 20, y - 2, 22, 16, -0.5, 0, Math.PI * 2);
    ctx.ellipse(x + w / 2 + 20, y - 2, 22, 16, 0.5, 0, Math.PI * 2);
    ctx.fill();
    // 高光
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.15)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  });

  // 地面光晕
  glowCircle(ctx, 550, 860, 420, 'rgba(255,180,90,0.22)', 0.9);

  // 飘雪
  for (let i = 0; i < 130; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = `rgba(255,255,255,${rand() * 0.6 + 0.1})`;
    ctx.beginPath();
    ctx.arc(x, y, rand() * 3 + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  vignette(ctx, 0.6);
  grain(ctx, rand);
}

// ───────────────────────── 场景 7：这一年的我们（极光小屋） ─────────────────────────
function sceneAurora(ctx, rand) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#020713');
  sky.addColorStop(0.45, '#071a2e');
  sky.addColorStop(0.75, '#0b2438');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  drawStars(ctx, rand, 200, 560);

  // 极光
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const auroraColors = [
    ['rgba(90,255,190,0.55)', 'rgba(60,160,255,0.05)'],
    ['rgba(120,255,160,0.45)', 'rgba(80,80,255,0.05)'],
    ['rgba(180,120,255,0.4)', 'rgba(255,80,180,0.04)'],
  ];
  for (let band = 0; band < 3; band++) {
    const [c1, c2] = auroraColors[band];
    for (let line = 0; line < 26; line++) {
      ctx.beginPath();
      const alpha = 0.03 + (line / 26) * 0.09;
      const grad = ctx.createLinearGradient(0, 100, W, 520);
      grad.addColorStop(0, c2);
      grad.addColorStop(0.35, c1.replace(/0\.\d+\)/, `${alpha * 2})`));
      grad.addColorStop(1, c2);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 16 + line * 4;
      const baseY = 170 + band * 90 + line * 5;
      ctx.moveTo(-50, baseY);
      for (let x = 0; x <= W + 50; x += 30) {
        const y =
          baseY +
          Math.sin(x * 0.006 + band * 1.8 + line * 0.05) * 90 +
          Math.sin(x * 0.015 + band) * 36;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();

  // 雪丘
  const hill1 = ctx.createLinearGradient(0, 600, 0, H);
  hill1.addColorStop(0, '#17334b');
  hill1.addColorStop(1, '#0a1a2b');
  ctx.fillStyle = hill1;
  ctx.beginPath();
  ctx.moveTo(0, 700);
  ctx.quadraticCurveTo(180, 610, 420, 690);
  ctx.quadraticCurveTo(660, 760, W, 650);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#0c1c2c';
  ctx.beginPath();
  ctx.moveTo(0, 810);
  ctx.quadraticCurveTo(250, 740, 520, 810);
  ctx.quadraticCurveTo(760, 870, W, 790);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.fill();

  // 极光映在雪上的光
  glowCircle(ctx, 500, 720, 420, 'rgba(90,230,190,0.18)', 1);

  // 小屋
  ctx.save();
  ctx.translate(310, 650);
  // 烟囱烟雾
  for (let i = 0; i < 7; i++) {
    glowCircle(ctx, 95 + i * 16, -150 - i * 30, 34, 'rgba(190,210,225,0.14)', 0.8);
  }
  ctx.fillStyle = '#0a141f';
  ctx.fillRect(-110, -70, 220, 130);
  // 屋顶
  ctx.fillStyle = '#e6eef5';
  ctx.beginPath();
  ctx.moveTo(-140, -70);
  ctx.lineTo(0, -170);
  ctx.lineTo(140, -70);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#b9c8d6';
  ctx.beginPath();
  ctx.moveTo(-140, -70);
  ctx.lineTo(0, -170);
  ctx.lineTo(30, -70);
  ctx.closePath();
  ctx.fill();
  // 烟囱
  ctx.fillStyle = '#0c1622';
  ctx.fillRect(66, -150, 26, 60);
  // 发光窗户
  glowCircle(ctx, -30, -10, 110, 'rgba(255,190,110,0.45)', 1);
  ctx.fillStyle = '#ffcd7e';
  ctx.fillRect(-58, -34, 56, 54);
  ctx.fillStyle = '#ffb45c';
  ctx.fillRect(20, -34, 56, 54);
  // 窗格
  ctx.strokeStyle = 'rgba(70,40,20,0.7)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-30, -34);
  ctx.lineTo(-30, 20);
  ctx.moveTo(-58, -7);
  ctx.lineTo(-2, -7);
  ctx.moveTo(48, -34);
  ctx.lineTo(48, 20);
  ctx.moveTo(20, -7);
  ctx.lineTo(76, -7);
  ctx.stroke();
  ctx.restore();

  // 两个人站在屋前看极光
  figure(ctx, 520, 640, 0.34, '#050b12', false);
  figure(ctx, 562, 646, 0.31, '#050b12', false);

  // 松树
  drawPine(ctx, 90, 800, 280, '#04101a');
  drawPine(ctx, 810, 780, 340, '#04101a');

  // 飘雪
  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = `rgba(240,250,255,${rand() * 0.55 + 0.08})`;
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H, rand() * 3 + 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  vignette(ctx, 0.45);
  grain(ctx, rand);
}

const SCENES = [
  sceneSnowStreet,
  sceneRoses,
  sceneSea,
  sceneFireflies,
  sceneSunsetMountain,
  sceneGinkgo,
  sceneLights,
  sceneAurora,
];

const cache = new Map();

/** 生成第 index 张示例照片（返回 dataURL，带缓存） */
export function makeDemoPhoto(index, width = 900) {
  const i = ((index % SCENES.length) + SCENES.length) % SCENES.length;
  if (cache.has(i)) return cache.get(i);
  const c = createCanvas(width, width);
  const ctx = c.getContext('2d');
  const rand = mulberry32(1000 + i * 97);
  const draw = SCENES[i];
  draw(ctx, rand);
  const url = c.toDataURL('image/jpeg', 0.88);
  cache.set(i, url);
  return url;
}

/** 把 dataURL 加载成 Image（用于后续绘制到相纸） */
export function loadDemoImage(index) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = typeof index === 'string' ? index : makeDemoPhoto(index);
  });
}

export const DEMO_PHOTO_COUNT = SCENES.length;
