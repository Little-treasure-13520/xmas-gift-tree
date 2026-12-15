/**
 * QA 自动化脚本（仅在 URL 带 ?autotest=1 时懒加载，不进入正常体验流程）
 * 在真实手机浏览器中跑一遍完整旅程，把截图与状态上报到本地报告服务，
 * 便于在无法使用无头浏览器的环境中检查真实渲染效果。
 */
import { formatText } from './utils/math.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function runAutotest(app, params) {
  const reportUrl =
    params.get('report') ||
    `http://${location.hostname || '127.0.0.1'}:4174/report`;
  const post = async (payload) => {
    try {
      await fetch(reportUrl, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });
    } catch (e) {
      /* ignore */
    }
  };
  const log = (name, data = {}) => post({ kind: 'log', name, ...data });
  const errors = [];
  window.addEventListener('error', (e) => errors.push('error: ' + e.message));
  window.addEventListener('unhandledrejection', (e) =>
    errors.push('rejection: ' + String(e.reason && (e.reason.stack || e.reason)))
  );
  const origConsoleError = console.error.bind(console);
  console.error = (...args) => {
    errors.push('console.error: ' + args.map((a) => String(a)).join(' ').slice(0, 600));
    origConsoleError(...args);
  };

  const waitFor = async (fn, timeout = 15000) => {
    const t0 = performance.now();
    while (performance.now() - t0 < timeout) {
      try {
        if (fn()) return true;
      } catch (e) {
        /* ignore */
      }
      await sleep(120);
    }
    return false;
  };

  const shotScene = async (name) => {
    try {
      const src = app.sceneManager.renderer.domElement;
      const maxSide = 1000;
      const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
      const c = document.createElement('canvas');
      c.width = Math.round(src.width * scale);
      c.height = Math.round(src.height * scale);
      const ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0, c.width, c.height);
      await post({
        kind: 'image',
        name,
        dataUrl: c.toDataURL('image/jpeg', 0.78),
        state: app.state,
        size: [src.width, src.height],
      });
    } catch (e) {
      await log(name + '_scene_error', { message: String(e?.message || e) });
    }
  };

  const shotDom = async (name, scale = 1.5) => {
    try {
      const { domToJpeg } = await import('modern-screenshot');
      const dataUrl = await domToJpeg(app.appEl, {
        width: window.innerWidth,
        height: window.innerHeight,
        scale,
        quality: 0.75,
        backgroundColor: '#030712',
      });
      await post({ kind: 'image', name, dataUrl, state: app.state, dom: true });
    } catch (e) {
      await log(name + '_dom_error', { message: String(e?.message || e) });
    }
  };

  const fps = async (ms = 2000) => {
    let frames = 0;
    const t0 = performance.now();
    await new Promise((resolve) => {
      const loop = (t) => {
        frames++;
        if (t - t0 < ms) requestAnimationFrame(loop);
        else resolve();
      };
      requestAnimationFrame(loop);
    });
    return +((frames * 1000) / (performance.now() - t0)).toFixed(1);
  };

  const dispatch = (type, x, y, id = 1, pointerType = 'touch') => {
    const ev = new PointerEvent(type, {
      pointerId: id,
      pointerType,
      isPrimary: true,
      clientX: x,
      clientY: y,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      bubbles: true,
      cancelable: true,
    });
    app.canvas.dispatchEvent(ev);
  };
  const tapAt = async (x, y) => {
    dispatch('pointerdown', x, y);
    await sleep(60);
    dispatch('pointerup', x, y);
  };
  const screenOfWorld = (x, y, z, localObj = null) => {
    app._tmpVec.set(x, y, z);
    if (localObj) localObj.localToWorld(app._tmpVec);
    const s = app._projectToScreen(app._tmpVec);
    return s;
  };

  try {
    if (navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request('screen').catch(() => {});
    }
  } catch (e) {
    /* ignore */
  }
  await log('autotest_start', {
    viewport: [window.innerWidth, window.innerHeight],
    dpr: window.devicePixelRatio,
    ua: navigator.userAgent,
    theme: app.themeManager.currentKey,
    quality: app.quality.tier,
    counts: app.quality.counts,
  });

  // 只允许一个 QA 实例运行（浏览器有时会预加载/打开多个页面）
  const lockKey = '__xmas_qa_lock_v2';
  const token = String(Date.now()) + ':' + Math.random().toString(36).slice(2);
  try {
    const prev = JSON.parse(localStorage.getItem(lockKey) || 'null');
    if (prev && Date.now() - prev.t < 240000) {
      await log('autotest_skipped_locked', { viewport: [window.innerWidth, window.innerHeight] });
      return;
    }
    localStorage.setItem(lockKey, JSON.stringify({ t: Date.now(), token }));
    await sleep(450);
    const now = JSON.parse(localStorage.getItem(lockKey) || 'null');
    if (!now || now.token !== token) {
      await log('autotest_skipped_race', { viewport: [window.innerWidth, window.innerHeight] });
      return;
    }
  } catch (e) {
    /* localStorage 不可用时继续 */
  }
  const quick = params.get('quick') === '1';
  const releaseLock = () => {
    try {
      const now = JSON.parse(localStorage.getItem(lockKey) || 'null');
      if (now && now.token === token) localStorage.removeItem(lockKey);
    } catch (e) {
      /* ignore */
    }
  };
  if (params.get('clean') === '1') {
    try {
      app.store.resetViewed();
      app.store.remove('wishes');
      app.photos.resetViewed();
      app._giftUnlocked = false;
      app.gifts.resetUnlock();
      app.gifts.setLockedVisual(true);
      app._refreshProgress();
    } catch (e) {
      await log('clean_error', { message: String(e?.message || e) });
    }
  }

  try {
    // ── 1. 开场
    await waitFor(() => app.state === 'intro' && document.getElementById('loader')?.classList.contains('gone'), 20000);
    await sleep(2200);
    await shotDom('01_intro_dom');
    await shotScene('01_intro_scene');
    await log('intro_state', { state: app.state, bodyClass: document.body.className });

    const mode = params.get('mode') || '';
    if (mode === 'skip') {
      await sleep(300);
      document.getElementById('btnSkipIntro').click();
      const skipEntered = await waitFor(() => app.state === 'experience', 6000);
      await sleep(2600);
      await shotScene('skip_experience_scene');
      await shotDom('skip_experience_dom');
      // 触屏暴雪替代入口
      let blizzardState = null;
      try {
        document.getElementById('btnProgress').click();
        await sleep(500);
        document.getElementById('btnBlizzard').click();
        await sleep(300);
        blizzardState = {
          blizzard: app.snow.params.blizzard,
          panelOpen: app.ui.isOverlayOpen('panelOverlay'),
          state: app.state,
        };
        document.getElementById('panelClose').click();
        await sleep(400);
      } catch (e) {
        blizzardState = { error: String(e?.message || e) };
      }
      await log('skip_intro', {
        entered: skipEntered,
        state: app.state,
        musicStarted: app.audio.started,
        audioMode: app.audio.mode,
        ctxState: app.audio.ctx ? app.audio.ctx.state : null,
        externalSource: !!app.audio._externalSource,
        intensity: app.audio.intensity,
        blizzard: blizzardState,
        treeVisible: app.tree.group.visible,
        clip: app.tree.clipPlane.constant,
      });
      await log('autotest_done', {
        mode: 'skip',
        errors,
        state: app.state,
        theme: app.themeManager.currentKey,
        audioMode: app.audio.mode,
      });
      releaseLock();
      return;
    }


    // 用真实指针事件轻触 3D 礼物盒（测试射线拾取与手势区分）
    const giftPos = screenOfWorld(0, 0.85, 0, app._introGift);
    await log('tap_gift_at', { x: giftPos.x, y: giftPos.y, behind: giftPos.behind });
    await tapAt(giftPos.x, giftPos.y);
    await sleep(700);
    await log('after_tap_gift', { state: app.state });
    if (app.state === 'intro') {
      // 射线没拾取到时兜底
      await log('tap_gift_fallback', {});
      app._openIntro();
    }
    await sleep(2300);
    await shotScene('02_opening_scene');
    await shotDom('02_opening_dom');
    const entered = await waitFor(() => app.state === 'experience', 16000);
    await log('entered_experience', { entered, state: app.state });
    await sleep(1800);
    await shotScene('03_experience_scene');
    await shotDom('03_experience_dom');
    await log('experience_stats', {
      fps: await fps(2000),
      renderer: Array.from(
        (() => {
          const gl = app.sceneManager.renderer.getContext();
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          return ext ? [gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)] : ['unknown'];
        })()
      ) || [],
      musicStarted: app.audio.started,
      audioMode: app.audio.mode,
      ctxState: app.audio.ctx ? app.audio.ctx.state : null,
      audioIntensity: app.audio.intensity,
      quality: app.quality.tier,
      photoCount: app.photos.count,
      viewed: app.photos.getViewedCount(),
      memory: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    });

    // ── 2. 主题切换（通过点击真实 UI 按钮）
    document.getElementById('btnTheme').click();
    await sleep(2400);
    await log('theme_after_click', { key: app.themeManager.currentKey });
    await shotScene('04_theme_ice_scene');
    await shotDom('04_theme_ice_dom');
    document.getElementById('btnTheme').click();
    await sleep(2400);
    await shotScene('05_theme_pink_scene');
    document.getElementById('btnTheme').click();
    await sleep(2000);
    await log('theme_back', { key: app.themeManager.currentKey });

    // 音乐按钮
    const beforeMuted = app.audio.muted;
    document.getElementById('btnMusic').click();
    await sleep(500);
    await log('music_toggle', { beforeMuted, afterMuted: app.audio.muted });
    document.getElementById('btnMusic').click();

    if (quick) {
      // 真实射线拾取：找到一张朝向镜头的照片挂件并点击
      try {
        app.tree.rotationSpeed = 0;
        app.tree.autoRotate = false;
        let idx = -1;
        for (let i = 0; i < app.photos.cards.length; i++) {
          if (app.photos.isFacingCamera(i, app.sceneManager.camera)) {
            idx = i;
            break;
          }
        }
        let photoTapOk = false;
        if (idx >= 0) {
          app.photos.getCardWorldPosition(idx, app._tmpVec);
          const sp = app._projectToScreen(app._tmpVec);
          await tapAt(sp.x, sp.y);
          await sleep(900);
          photoTapOk = app.state === 'album';
          await log('photo_raycast_tap', { idx, x: sp.x, y: sp.y, state: app.state, ok: photoTapOk });
          if (photoTapOk) {
            await sleep(1600);
            await shotScene('24_photo_album_scene');
            document.getElementById('albumClose').click();
            await sleep(2200);
          }
        } else {
          await log('photo_raycast_tap', { idx, ok: false, reason: 'no facing photo' });
        }
        app.tree.autoRotate = true;
        await log('after_photo_tap', { state: app.state });

        // 长按分解 / 聚合（驱动同一套内部状态机）
        app._markInteraction();
        app._press = {
          id: 99,
          x: 0,
          y: 0,
          lastX: 0,
          lastY: 0,
          startTime: performance.now(),
          moved: 0,
          dragging: false,
          longPress: false,
          cancelled: false,
          hitAtDown: null,
        };
        app._maybeBeginDisintegrate();
        await sleep(1700);
        await shotScene('25_disintegrate_scene');
        await shotDom('25_disintegrate_dom');
        await log('disintegrate', {
          state: app.state,
          clip: app.tree.clipPlane.constant,
          scatter: app.magic.uniforms.uScatter.value,
        });
        app._press = null;
        app._endDisintegrate();
        await sleep(2400);
        await shotScene('26_regather_scene');
        await log('regather', {
          state: app.state,
          clip: app.tree.clipPlane.constant,
          scatter: app.magic.uniforms.uScatter.value,
        });

        // 双击背景：流星雨
        const bx = 24;
        const by = Math.round(window.innerHeight * 0.22);
        await tapAt(bx, by);
        await sleep(110);
        await tapAt(bx, by);
        await sleep(500);
        await log('double_tap_background', {
          meteorQueue: app.sky.meteorQueue.length,
          state: app.state,
        });
        await shotScene('27_meteor_scene');
      } catch (e) {
        await log('quick_interaction_error', { message: String(e && (e.stack || e)) });
      }
      await log('autotest_done', {
        quick: true,
        errors,
        state: app.state,
        theme: app.themeManager.currentKey,
        viewed: app.photos.getViewedCount(),
        fps: await fps(1200),
      });
      releaseLock();
      return;
    }

    // ── 3. 回忆相册
    app._openAlbum(0, { autoplay: false });
    await sleep(2600);
    await log('album_open', {
      state: app.state,
      overlayOpen: app.ui.isOverlayOpen('albumOverlay'),
      title: document.getElementById('albumTitle').textContent,
      imgSrcLen: document.getElementById('albumImg').src.length,
      imgNatural: [
        document.getElementById('albumImg').naturalWidth,
        document.getElementById('albumImg').naturalHeight,
      ],
      cardRect: (() => {
        const r = document.getElementById('albumCard').getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      })(),
      viewed: app.photos.getViewedCount(),
    });
    await shotDom('06_album_dom');
    await shotScene('06_album_scene');
    app._stepAlbum(1);
    await sleep(2200);
    await log('album_step', {
      index: app._albumIndex,
      title: document.getElementById('albumTitle').textContent,
      viewed: app.photos.getViewedCount(),
    });
    await shotDom('07_album_next_dom');
    document.getElementById('albumClose').click();
    await sleep(2400);
    await log('album_closed', { state: app.state, overlayOpen: app.ui.isOverlayOpen('albumOverlay') });
    await shotScene('08_back_to_tree_scene');

    // ── 4. 情书
    app._handleGiftTap(0);
    await sleep(1300);
    await log('letter_open', {
      state: app.state,
      overlayOpen: app.ui.isOverlayOpen('letterOverlay'),
      envelopeRect: (() => {
        const r = document.getElementById('envelope').getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      })(),
    });
    await shotDom('09_letter_envelope_dom');
    document.getElementById('envelope').click();
    await sleep(2600);
    await shotDom('10_letter_paper_dom');
    await log('letter_paper', {
      shown: document.getElementById('letterPaper').classList.contains('shown'),
      paperTextLen: document.getElementById('letterBody').textContent.length,
      paperRect: (() => {
        const r = document.getElementById('letterPaper').getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      })(),
    });
    await sleep(2500);
    document.getElementById('letterClose').click();
    await sleep(900);
    await log('letter_closed', { state: app.state });
    await shotScene('11_after_letter_scene');

    // ── 5. 许愿星
    app._handleGiftTap(2);
    await sleep(1300);
    await shotDom('12_wish_form_dom');
    document.getElementById('wishInput').value = '愿这一年的温暖，都留在你身边。';
    document.getElementById('wishSubmit').click();
    await sleep(1500);
    await shotDom('13_wish_particles_dom');
    await sleep(3000);
    await log('wish_done', {
      thanksVisible: !document.getElementById('wishThanks').classList.contains('hidden'),
      wishes: app.store.getWishes().length,
    });
    await shotDom('14_wish_thanks_dom');
    document.getElementById('wishClose').click();
    await sleep(800);
    await log('wish_closed', { state: app.state });

    // ── 6. 回忆收藏面板
    document.getElementById('btnProgress').click();
    await sleep(700);
    await log('panel_open', {
      state: app.state,
      overlayOpen: app.ui.isOverlayOpen('panelOverlay'),
      rows: document.querySelectorAll('#panelMemories .memory-row').length,
      panelRect: (() => {
        const r = document.querySelector('.panel').getBoundingClientRect();
        return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
      })(),
    });
    await shotDom('15_panel_dom');
    document.getElementById('panelClose').click();
    await sleep(500);
    await log('panel_closed', { state: app.state });


    // ── 6.5 第二份礼物：自动播放相册
    try {
      app._handleGiftTap(1);
      const slideOpen = await waitFor(() => app.state === 'album', 6000);
      await sleep(1600);
      const idx0 = app._albumIndex;
      await sleep(app.config.album.autoplayInterval + 2200);
      await log('gift2_autoplay', {
        open: slideOpen,
        state: app.state,
        startIndex: idx0,
        endIndex: app._albumIndex,
        autoplay: app._albumAutoplay,
        viewed: app.photos.getViewedCount(),
      });
      await shotDom('15b_autoplay_album_dom');
      if (app.state === 'album') {
        document.getElementById('albumClose').click();
        await sleep(2300);
      }
      await log('after_autoplay_close', { state: app.state });
    } catch (e) {
      await log('gift2_autoplay_error', { message: String(e && (e.stack || e)) });
    }

    // ── 6.6 上传自定义照片
    try {
      const countBefore = app.photos.count;
      document.getElementById('btnProgress').click();
      await sleep(600);
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 480;
      const cx = c.getContext('2d');
      const g = cx.createLinearGradient(0, 0, 640, 480);
      g.addColorStop(0, '#19324f');
      g.addColorStop(1, '#c58d5a');
      cx.fillStyle = g;
      cx.fillRect(0, 0, 640, 480);
      cx.fillStyle = 'rgba(255,240,200,0.9)';
      cx.beginPath();
      cx.arc(470, 130, 58, 0, Math.PI * 2);
      cx.fill();
      cx.fillStyle = 'rgba(10,20,30,0.75)';
      cx.beginPath();
      cx.moveTo(0, 480);
      cx.lineTo(170, 280);
      cx.lineTo(320, 400);
      cx.lineTo(450, 250);
      cx.lineTo(640, 480);
      cx.closePath();
      cx.fill();
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.86));
      const file = new File([blob], 'qa-memory.jpg', { type: 'image/jpeg' });
      const dt = new DataTransfer();
      dt.items.add(file);
      const input = document.getElementById('photoFile');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('addPhotoDate').value = '2026.12.25';
      document.getElementById('addPhotoTitle').value = '测试回忆';
      document.getElementById('addPhotoStory').value = '这是 QA 自动化添加的一张回忆照片。';
      await sleep(300);
      document.getElementById('addPhotoSubmit').click();
      const added = await waitFor(() => app.photos.count === countBefore + 1, 15000);
      await sleep(600);
      await log('upload_photo', {
        added,
        countBefore,
        countAfter: app.photos.count,
        rows: document.querySelectorAll('#panelMemories .memory-row').length,
        customStored: app.store.getCustomPhotos().length,
        progress: document.getElementById('progressText').textContent,
      });
      await shotDom('15c_uploaded_panel_dom');
      if (added) {
        const lastRow = document.querySelector('#panelMemories .memory-row:last-child');
        lastRow?.click();
        await waitFor(() => app.state === 'album', 4000);
        await sleep(2200);
        await log('uploaded_photo_album', {
          state: app.state,
          title: document.getElementById('albumTitle').textContent,
          imgNatural: [
            document.getElementById('albumImg').naturalWidth,
            document.getElementById('albumImg').naturalHeight,
          ],
        });
        await shotDom('15d_uploaded_album_dom');
        if (app.state === 'album') {
          document.getElementById('albumClose').click();
          await sleep(2300);
        }
      }
      await log('after_upload_flow', { state: app.state, count: app.photos.count });
      if (app.state === 'panel') {
        document.getElementById('panelClose').click();
        await sleep(500);
      }
    } catch (e) {
      await log('upload_photo_error', { message: String(e && (e.stack || e)) });
      try {
        if (app.state === 'panel') document.getElementById('panelClose').click();
      } catch (err) {
        /* ignore */
      }
    }

    // ── 6.7 重置回忆进度（面板内双击确认）
    try {
      document.getElementById('btnProgress').click();
      await sleep(500);
      document.getElementById('btnResetProgress').click();
      await sleep(180);
      const confirming = document.getElementById('btnResetProgress').classList.contains('confirming');
      document.getElementById('btnResetProgress').click();
      await sleep(900);
      await log('reset_progress', {
        confirming,
        state: app.state,
        viewed: app.photos.getViewedCount(),
        count: app.photos.count,
        progress: document.getElementById('progressText').textContent,
        giftUnlocked: app._giftUnlocked,
        rows: document.querySelectorAll('#panelMemories .memory-row').length,
        viewedRows: document.querySelectorAll('#panelMemories .memory-row.viewed').length,
      });
      await shotDom('15e_reset_progress_panel_dom');
      if (app.state === 'panel') {
        document.getElementById('panelClose').click();
        await sleep(500);
      }
      await log('after_reset_panel_close', { state: app.state });
    } catch (e) {
      await log('reset_progress_error', { message: String(e && (e.stack || e)) });
    }

    // ── 7. 隐藏结局
    for (let i = 0; i < app.photos.count; i++) app._markViewed(i);
    await sleep(1000);
    await log('all_viewed', {
      unlocked: app._giftUnlocked,
      viewed: app.photos.getViewedCount(),
      total: app.photos.count,
      progressText: document.getElementById('progressText').textContent,
    });
    app._handleGiftTap(3);
    await waitFor(() => app.state === 'finale', 4000);
    await log('finale_started', { state: app.state });
    await sleep(3500);
    await shotDom('16_finale_act1_dom');
    await shotScene('16_finale_act1_scene');
    await sleep(3600);
    await log('before_star_click', { ready: app._finaleReadyForStar, state: app.state });
    app._awakenStar();
    await sleep(2600);
    await shotScene('17_finale_awake_scene');
    await shotDom('17_finale_awake_dom');
    await sleep(5000);
    await shotScene('18_finale_heart_scene');
    await shotDom('18_finale_heart_dom');
    await sleep(4500);
    await shotScene('19_finale_name_scene');
    await sleep(4000);
    await shotDom('19_finale_name_dom');
    await sleep(2500);
    await shotScene('20_finale_photos_scene');
    await waitFor(() => app.state === 'ending', 6000);
    await sleep(3000);
    await shotDom('21_finale_final_dom');
    await shotScene('21_finale_final_scene');
    await log('ending_state', {
      state: app.state,
      finaleFinalShown: document.getElementById('finaleFinal').classList.contains('show'),
      actionsReady: document.getElementById('finaleFinal').classList.contains('ready'),
    });
    await sleep(4000);
    await shotDom('22_ending_final_dom');

    // 海报：拦截下载并抓取海报画面
    try {
      const origToBlob = HTMLCanvasElement.prototype.toBlob;
      const origClick = HTMLAnchorElement.prototype.click;
      let posterCaptured = false;
      HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
        if (this.width === 1240 && this.height === 1754) {
          const scale = 640 / this.width;
          const c = document.createElement('canvas');
          c.width = 640;
          c.height = Math.round(this.height * scale);
          c.getContext('2d').drawImage(this, 0, 0, c.width, c.height);
          post({ kind: 'image', name: '23_poster', dataUrl: c.toDataURL('image/jpeg', 0.82) });
          posterCaptured = true;
        }
        return origToBlob.call(this, cb, ...args);
      };
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) return;
        return origClick.call(this);
      };
      if (document.getElementById('finaleFinal').classList.contains('ready')) {
        document.getElementById('btnSavePoster').click();
        await sleep(2500);
      }
      HTMLCanvasElement.prototype.toBlob = origToBlob;
      HTMLAnchorElement.prototype.click = origClick;
      await log('poster_test', { posterCaptured });
    } catch (e) {
      await log('poster_error', { message: String(e?.message || e) });
    }

    releaseLock();
    await log('autotest_done', {
      errors,
      state: app.state,
      theme: app.themeManager.currentKey,
      viewed: app.photos.getViewedCount(),
      wishes: app.store.getWishes().length,
    });
  } catch (e) {
    releaseLock();
    await post({
      kind: 'log',
      name: 'autotest_error',
      message: String(e && (e.stack || e.message || e)),
      state: app.state,
      errors,
    });
  }
}
