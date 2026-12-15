import { clamp } from './math.js';

/**
 * 圣诞树外形数学描述（树枝、松针、装饰物、粒子、照片挂件共用）
 * 通过分层锯齿 + 角度扰动得到自然不规则的树冠轮廓。
 */
export const TREE = {
  height: 8.95, // 树冠高度（不含树顶星）
  baseRadius: 3.15,
  bottomY: 0.32,
  tiers: 15,
  centerY: 4.72,
  starY: 9.62,
  radiusAt: null,
};

/** 给定高度 y 与方位角 angle，返回树冠半径（含不规则起伏） */
export function treeRadiusAt(y, angle = 0) {
  const t = clamp(y / TREE.height, 0, 1);
  const base = TREE.baseRadius * Math.pow(1 - t, 0.92);
  const phase = (t * TREE.tiers) % 1;
  // 每一层：层底向外舒展，层顶收拢，形成自然的层叠轮廓
  const layer = 0.84 + 0.17 * Math.pow(1 - phase, 0.8);
  const angleFactor =
    1 +
    0.075 * Math.sin(angle * 3 + y * 1.35) +
    0.038 * Math.sin(angle * 7 - y * 2.2 + 0.6);
  return Math.max(0.06, base * layer * angleFactor);
}

/** 树冠表面一点（返回 {x, y, z}） */
export function treeSurfacePoint(y, angle, radiusFactor = 1) {
  const r = treeRadiusAt(y, angle) * radiusFactor;
  return { x: Math.sin(angle) * r, y, z: Math.cos(angle) * r };
}

TREE.radiusAt = treeRadiusAt;
