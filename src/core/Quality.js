import { isMobileDevice, prefersReducedMotion, clamp } from '../utils/math.js';

/**
 * 画质分级与设备自适应。
 * 优先保证手机端流畅：低端设备自动减少粒子、降低像素比、关闭 Bloom。
 */
export function detectQuality({ override = 'auto', density = 1 } = {}) {
  const mobile = isMobileDevice();
  const reducedMotion = prefersReducedMotion();
  const memory = navigator.deviceMemory || (mobile ? 4 : 8);
  const cores = navigator.hardwareConcurrency || (mobile ? 4 : 8);

  let tier = override;
  if (!['high', 'medium', 'low'].includes(tier)) {
    if (mobile) {
      tier = memory <= 3 || cores <= 4 ? 'low' : 'medium';
    } else {
      tier = memory >= 8 && cores >= 8 ? 'high' : 'medium';
    }
    // 触屏安卓 / iOS 降低一档，保证稳定的 30~60fps
    if (tier === 'high' && mobile) tier = 'medium';
  }
  // 尊重系统“减少动态效果”偏好：降低粒子密度（仍可手动选 high）
  const densityFactor = clamp(Number(density) || 1, 0.3, 1.6) * (reducedMotion ? 0.65 : 1);

  const raw = {
    high: {
      magic: 36000,
      needles: 7600,
      branches: 700,
      snowNear: 180,
      snowMid: 720,
      snowFar: 1600,
      stars: 6000,
      fireflies: 26,
      bulbs: 720,
      groundSparkles: 520,
      bloom: true,
      bloomScale: 1,
      dpr: mobile ? 1.5 : 1.75,
      antialias: true,
    },
    medium: {
      magic: 18000,
      needles: 4400,
      branches: 540,
      snowNear: 110,
      snowMid: 400,
      snowFar: 880,
      stars: 3600,
      fireflies: 20,
      bulbs: 460,
      groundSparkles: 300,
      bloom: true,
      bloomScale: 0.75,
      dpr: mobile ? 1.35 : 1.5,
      antialias: true,
    },
    low: {
      magic: 9000,
      needles: 2300,
      branches: 360,
      snowNear: 64,
      snowMid: 230,
      snowFar: 460,
      stars: 2000,
      fireflies: 14,
      bulbs: 280,
      groundSparkles: 160,
      bloom: false,
      bloomScale: 0.5,
      dpr: 1,
      antialias: false,
    },
  }[tier];

  const scale = (n) => Math.max(1, Math.round(n * densityFactor));
  const counts = {
    magic: Math.min(48000, scale(raw.magic)),
    needles: Math.min(10000, scale(raw.needles)),
    branches: Math.max(120, scale(raw.branches)),
    snowNear: Math.max(24, scale(raw.snowNear)),
    snowMid: Math.max(80, scale(raw.snowMid)),
    snowFar: Math.max(160, scale(raw.snowFar)),
    stars: Math.max(800, scale(raw.stars)),
    fireflies: Math.max(8, scale(raw.fireflies)),
    bulbs: Math.max(120, scale(raw.bulbs)),
    groundSparkles: Math.max(60, scale(raw.groundSparkles)),
  };

  const dpr = Math.min(window.devicePixelRatio || 1, raw.dpr);

  return {
    tier,
    mobile,
    reducedMotion,
    counts,
    bloom: raw.bloom,
    bloomScale: raw.bloomScale,
    dpr,
    antialias: raw.antialias,
    memory,
    cores,
    label: { high: '高清', medium: '均衡', low: '轻量' }[tier],
  };
}
