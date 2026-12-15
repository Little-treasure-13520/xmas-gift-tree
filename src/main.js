import './styles/fonts-zh.css';
import './styles/main.css';
import { showFallback } from './fallback.js';

/**
 * 入口：先检测 WebGL 是否可用；不可用则进入轻量 DOM 展示模式。
 * 这样即使旧手机 / 微信内置浏览器无法创建 WebGL 上下文，也能完整看到这份礼物。
 */
function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl');
    return !!gl;
  } catch (e) {
    return false;
  }
}

async function boot() {
  const params = new URLSearchParams(window.location.search);
  const autotest = params.get('autotest') === '1';
  const reportAutotest = (payload) => {
    if (!autotest) return;
    const reportUrl =
      params.get('report') ||
      `http://${location.hostname || '127.0.0.1'}:4174/report`;
    fetch(reportUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    }).catch(() => {});
  };
  if (!supportsWebGL()) {
    reportAutotest({ kind: 'log', name: 'autotest_fallback', reason: 'WebGL 不可用' });
    await showFallback('WebGL 不可用');
    return;
  }
  try {
    const { App } = await import('./core/App.js');
    const app = new App();
    // 便于在浏览器控制台调试（非必须）
    window.__xmasApp = app;
    await app.init();
    if (autotest) {
      import('./autotest.js')
        .then((m) => m.runAutotest(app, params))
        .catch((err) => reportAutotest({ kind: 'log', name: 'autotest_import_error', message: String(err && (err.stack || err)) }));
    }
  } catch (err) {
    console.error('[xmas-tree] 初始化失败，切换轻量模式：', err);
    reportAutotest({
      kind: 'log',
      name: 'autotest_init_error',
      message: String(err && (err.stack || err)),
    });
    await showFallback(err?.message || '初始化失败');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
