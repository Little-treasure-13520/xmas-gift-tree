/** 通用数学 / 随机工具（确定性随机保证每次生成的圣诞树形态一致） */

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** 根据种子生成可重复的伪随机数 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed = 20251225) {
    this.rand = mulberry32(seed);
  }
  next() {
    return this.rand();
  }
  range(a, b) {
    return a + (b - a) * this.rand();
  }
  int(a, b) {
    return Math.floor(this.range(a, b + 1));
  }
  pick(arr) {
    return arr[Math.floor(this.rand() * arr.length)];
  }
  chance(p) {
    return this.rand() < p;
  }
  /** 近似正态分布 */
  gauss(mean = 0, dev = 1) {
    return (
      mean +
      dev *
        (Math.sqrt(-2 * Math.log(Math.max(this.rand(), 1e-9))) *
          Math.cos(2 * Math.PI * this.rand()))
    );
  }
  /** 在单位球面上均匀取点 */
  onSphere(out = { x: 0, y: 0, z: 0 }) {
    const u = this.rand() * 2 - 1;
    const th = this.rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    out.x = s * Math.cos(th);
    out.y = u;
    out.z = s * Math.sin(th);
    return out;
  }
}

/** 将文案里的 {recipient} 等占位符替换为配置项 */
export function formatText(template, vars) {
  if (typeof template !== 'string') return template;
  return template.replace(/\{(\w+)\}/g, (m, key) =>
    vars[key] !== undefined ? String(vars[key]) : m
  );
}

/** 只在浏览器支持 localStorage 时读写，隐私模式下降级为内存 */
export const storage = {
  memory: {},
  get(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return this.memory[key] ?? null;
    }
  },
  set(key, val) {
    this.memory[key] = val;
    try {
      window.localStorage.setItem(key, val);
    } catch (e) {
      // 忽略：隐私模式 / 配额不足
    }
  },
  remove(key) {
    delete this.memory[key];
    try {
      window.localStorage.removeItem(key);
    } catch (e) {
      // ignore
    }
  },
  getJSON(key, fallback) {
    try {
      const raw = this.get(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  },
  setJSON(key, value) {
    try {
      this.set(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  },
};

/** 解析颜色字符串为 {r,g,b} 0-255 */
export function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16) || 0;
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgba(hex, alpha = 1) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent))
  );
}

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 简易节流 */
export function throttle(fn, wait = 100) {
  let last = 0;
  return function throttled(...args) {
    const now = performance.now();
    if (now - last >= wait) {
      last = now;
      fn.apply(this, args);
    }
  };
}

/** 睡一会儿（Promise） */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
