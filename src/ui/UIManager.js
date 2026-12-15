import { gsap } from 'gsap';
import { formatText, prefersReducedMotion, clamp } from '../utils/math.js';
import { sampleTextPoints } from '../utils/canvas.js';

const $ = (id) => document.getElementById(id);

/**
 * DOM 界面与叙事覆盖层管理：
 * 开场文案、顶部/底部 UI、回忆相册、情书、许愿星、回忆收藏面板、最终结局文字。
 * 3D 场景与业务状态由 App 控制，UI 只负责展示与把用户操作转成回调。
 */
export class UIManager {
  constructor(config, callbacks = {}) {
    this.config = config;
    this.cb = callbacks;
    this.reduced = prefersReducedMotion();
    this._timers = new Set();
    this._typeTimer = null;
    this._typingEl = null;
    this._letterState = 'closed';
    this._pendingFile = null;
    this._pendingFileUrl = null;
    this._wishActive = false;
    this._wishAnim = null;
    this._wishCancel = false;
    this._resetConfirm = false;
    this._resetTimer = null;
    this._giftLabelEls = [];
    this._swipe = null;
    this._lastSwipeTime = 0;
    this._finaleTimers = new Set();
    this._albumAutoplay = false;
    this._lastWishText = '';
    this._initElements();
    this._initStaticContent();
    this._bindEvents();
  }

  _initElements() {
    const ids = [
      'app', 'loader', 'loaderText', 'intro', 'btnSkipIntro', 'introLine', 'introHint',
      'topbar', 'brand', 'titleMain', 'titleSub', 'btnMusic', 'btnTheme', 'btnFullscreen',
      'giftLabels', 'bottombar', 'btnProgress', 'progressText', 'hint', 'toast', 'themeToast',
      'albumOverlay', 'albumBackdrop', 'albumStage', 'albumCard', 'albumPhoto', 'albumImg',
      'albumDate', 'albumTitle', 'albumText', 'albumStarHint', 'albumPrev', 'albumNext',
      'albumCounter', 'albumAutoplay', 'albumClose',
      'letterOverlay', 'envelope', 'sealText', 'envelopeTo', 'envelopeHint', 'letterPaper',
      'letterTitle', 'letterBody', 'letterSign', 'letterClose', 'letterDismiss',
      'wishOverlay', 'wishCanvas', 'wishForm', 'wishKicker', 'wishQuestion', 'wishInput',
      'wishSubmit', 'wishSkip', 'wishThanks', 'wishThanksTitle', 'wishThanksSub', 'wishClose',
      'panelOverlay', 'panelBackdrop', 'panelClose', 'panelTitle', 'panelMemories', 'addTitle',
      'photoFile', 'photoFileLabel', 'addPhotoDate', 'addPhotoTitle', 'addPhotoStory',
      'addPreview', 'addPhotoSubmit', 'btnResetProgress', 'btnReplayIntro', 'btnBlizzard', 'panelNote',
      'finaleOverlay', 'finaleLines', 'finaleStarHint', 'finaleFinal', 'finaleGreeting', 'finalePoem', 'finaleMerry',
      'finaleClosing', 'finaleSignoff', 'btnReplayFinale', 'btnSavePoster', 'fallback',
    ];
    this.el = {};
    ids.forEach((id) => {
      this.el[id] = $(id);
    });
    this.el.introHintWrap = this.el.introHint?.parentElement;
  }

  _v() {
    const c = this.config;
    return {
      recipient: c.recipient,
      sender: c.sender,
      year: c.year,
      found: 0,
      total: (c.photos || []).length,
    };
  }

  _initStaticContent() {
    const c = this.config;
    const vars = this._v();
    document.title = `${c.title} · For ${c.recipient}`;
    this.el.loaderText.textContent = c.opening.loading;
    this.el.btnSkipIntro.textContent = c.opening.skip;
    this.el.introLine.textContent = c.opening.line;
    this.el.introHint.textContent = c.opening.hint;
    this.el.titleMain.textContent = c.title;
    this.el.titleSub.textContent = formatText(c.subtitle, vars);
    this.el.hint.textContent = c.ui.hint;
    this.el.btnMusic.setAttribute('aria-label', c.ui.musicOn);
    this.el.btnMusic.title = c.ui.musicOn;
    this.el.btnTheme.setAttribute('aria-label', c.ui.themeNext);
    this.el.btnFullscreen.setAttribute('aria-label', c.ui.fullscreen);
    this.setProgress(0, (c.photos || []).length);

    // 礼物盒投影标签
    this.el.giftLabels.innerHTML = '';
    c.gifts.labels.forEach((text, i) => {
      const d = document.createElement('div');
      d.className = 'gift-label';
      d.dataset.index = String(i);
      d.textContent = text;
      this.el.giftLabels.appendChild(d);
      this._giftLabelEls.push(d);
    });

    // 相册
    this.el.albumClose.textContent = c.album.close;
    this.el.albumPrev.setAttribute('aria-label', c.album.prev);
    this.el.albumNext.setAttribute('aria-label', c.album.next);
    this.el.albumAutoplay.textContent = c.album.autoplay;
    this.el.albumStarHint.textContent = c.album.starHint;

    // 信
    this.el.letterTitle.textContent = c.letter.title;
    this.el.sealText.textContent = c.letter.sealText;
    this.el.envelopeTo.textContent = formatText(c.letter.envelopeTo, vars);
    this.el.envelopeHint.textContent = c.letter.tapHint;
    this.el.letterSign.textContent = formatText(c.letter.signature, vars);
    this.el.letterClose.textContent = c.letter.close;
    this._letterFullText = [formatText(c.letter.greeting, vars)]
      .concat(c.letter.paragraphs.map((p) => formatText(p, vars)))
      .join('\n\n');

    // 许愿星
    this.el.wishKicker.textContent = c.wish.title;
    this.el.wishQuestion.textContent = c.wish.prompt;
    this.el.wishInput.placeholder = c.wish.placeholder;
    this.el.wishSubmit.textContent = c.wish.submit;
    this.el.wishSkip.textContent = c.wish.skip;
    this.el.wishThanksTitle.textContent = c.wish.thanks;
    this.el.wishThanksSub.textContent = c.wish.thanksSub;
    this.el.wishClose.textContent = c.wish.close;

    // 面板
    this.el.panelTitle.textContent = c.album.panelTitle;
    this.el.panelClose.setAttribute('aria-label', c.album.panelClose);
    this.el.addTitle.textContent = c.album.addTitle;
    this.el.photoFileLabel.textContent = c.album.addPhoto;
    this.el.addPhotoDate.placeholder = this._todayString();
    this.el.addPhotoDate.value = this._todayString();
    this.el.addPhotoTitle.placeholder = c.album.addStoryTitle;
    this.el.addPhotoStory.placeholder = c.album.addStory;
    this.el.addPhotoSubmit.textContent = c.album.addSubmit;
    this.el.btnResetProgress.textContent = c.album.resetProgress;
    this.el.btnReplayIntro.textContent = c.album.replayIntro;
    this.el.btnBlizzard.textContent = c.album.blizzard;
    this.el.panelNote.textContent = c.album.panelNote;

    // 结局
    this.el.finaleMerry.textContent = c.finale.greetingEn;
    this.el.finaleClosing.textContent = formatText(c.finale.closing, vars);
    this.el.finaleSignoff.textContent = formatText(c.finale.signoff, vars);
    this.el.btnReplayFinale.textContent = c.finale.replay;
    this.el.btnSavePoster.textContent = c.finale.savePoster;
  }

  _todayString() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
  }

  _later(fn, ms, bucket = this._timers) {
    const id = setTimeout(() => {
      bucket.delete(id);
      fn();
    }, ms);
    bucket.add(id);
    return id;
  }

  _clearTimers(bucket = this._timers) {
    bucket.forEach((id) => clearTimeout(id));
    bucket.clear();
  }

  _bindEvents() {
    const el = this.el;
    el.btnSkipIntro.addEventListener('click', () => this.cb.onSkipIntro?.());
    el.btnMusic.addEventListener('click', () => this.cb.onToggleMusic?.());
    el.btnTheme.addEventListener('click', () => this.cb.onThemeNext?.());
    el.btnFullscreen.addEventListener('click', () => this.toggleFullscreen());
    el.btnProgress.addEventListener('click', () => this.cb.onProgressClick?.());

    // 相册
    el.albumClose.addEventListener('click', () => this.cb.onAlbumClose?.());
    el.albumBackdrop.addEventListener('click', () => this.cb.onAlbumClose?.());
    el.albumPrev.addEventListener('click', () => this.cb.onAlbumPrev?.());
    el.albumNext.addEventListener('click', () => this.cb.onAlbumNext?.());
    el.albumAutoplay.addEventListener('click', () => this.cb.onAlbumAutoplayToggle?.());
    el.albumStage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this._swipe = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    el.albumStage.addEventListener('pointerup', (e) => {
      if (!this._swipe) return;
      const dx = e.clientX - this._swipe.x;
      const dy = e.clientY - this._swipe.y;
      const dt = performance.now() - this._swipe.t;
      this._swipe = null;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.25 && dt < 900) {
        this._lastSwipeTime = performance.now();
        this.cb.onAlbumSwipe?.(dx < 0 ? 1 : -1);
      }
    });
    el.albumStage.addEventListener('pointercancel', () => (this._swipe = null));
    // 点击卡片之外的背景区域 → 照片飞回树上
    el.albumStage.addEventListener('click', (e) => {
      if (performance.now() - this._lastSwipeTime < 400) return;
      if (e.target === el.albumStage || e.target === el.albumBackdrop) {
        this.cb.onAlbumClose?.();
      }
    });

    // 信
    el.envelope.addEventListener('click', () => this._onEnvelopeClick());
    el.letterClose.addEventListener('click', () => this.closeLetter());
    el.letterDismiss.addEventListener('click', () => this.closeLetter());

    // 许愿星
    el.wishSubmit.addEventListener('click', () => this._onWishSubmit());
    el.wishSkip.addEventListener('click', () => this.closeWish(true));
    el.wishClose.addEventListener('click', () => this.closeWish(true));
    el.wishInput.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        this._onWishSubmit();
      }
    });

    // 面板
    el.panelClose.addEventListener('click', () => this.cb.onClosePanel?.());
    el.panelBackdrop.addEventListener('click', () => this.cb.onClosePanel?.());
    el.panelMemories.addEventListener('click', (e) => {
      const row = e.target.closest('.memory-row');
      if (!row) return;
      this.cb.onOpenMemory?.(Number(row.dataset.index));
    });
    el.photoFile.addEventListener('change', () => this._onFilePicked());
    el.addPhotoSubmit.addEventListener('click', () => this._submitAddPhoto());
    el.btnResetProgress.addEventListener('click', () => this._resetProgressClick());
    el.btnReplayIntro.addEventListener('click', () => this.cb.onReplayIntro?.());
    el.btnBlizzard.addEventListener('click', () => this.cb.onBlizzard?.());

    // 结局
    el.btnReplayFinale.addEventListener('click', () => this.cb.onReplayAll?.());
    el.btnSavePoster.addEventListener('click', () => this.cb.onSavePoster?.());

    // 全屏状态
    document.addEventListener('fullscreenchange', () => this._syncFullscreen());
    document.addEventListener('webkitfullscreenchange', () => this._syncFullscreen());
    window.addEventListener('resize', () => {
      if (this._wishActive) this._resizeWishCanvas();
    });
  }

  // ───────────────────── 全局状态与提示 ─────────────────────
  setState(state) {
    document.body.classList.remove(
      'state-loading', 'state-intro', 'state-experience', 'state-album', 'state-letter',
      'state-wish', 'state-panel', 'state-finale'
    );
    document.body.classList.add('state-' + state);
  }

  hideLoader() {
    this.el.loader.classList.add('gone');
  }

  setProgress(found, total, allViewed = false) {
    const c = this.config;
    const text = formatText(c.ui.progressLabel, { ...this._v(), found, total });
    this.el.progressText.textContent = text;
    this.el.btnProgress.classList.toggle('done', allViewed);
    this.el.btnProgress.setAttribute('aria-label', allViewed ? `${text} · ${c.ui.progressDone}` : text);
  }

  setMusicState(on) {
    this.el.btnMusic.classList.toggle('muted', !on);
    const label = on ? this.config.ui.musicOn : this.config.ui.musicOff;
    this.el.btnMusic.setAttribute('aria-label', label);
    this.el.btnMusic.title = label;
  }

  setHintVisible(visible) {
    this.el.hint.classList.toggle('visible', visible);
  }

  toast(text, duration = 2200) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove('show'), duration);
  }

  themeToast(name) {
    const t = this.el.themeToast;
    t.textContent = `主题 · ${name}`;
    t.classList.add('show');
    clearTimeout(this._themeToastTimer);
    this._themeToastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ───────────────────── 开场 ─────────────────────
  revealIntro() {
    this._clearTimers();
    const line = this.el.introLine;
    const hintWrap = this.el.introHintWrap;
    line.classList.remove('show');
    hintWrap.classList.remove('show');
    this._later(() => line.classList.add('show'), 300);
    this._later(() => hintWrap.classList.add('show'), 1500);
  }

  hideIntroCopy() {
    this.el.introLine.classList.remove('show');
    this.el.introHintWrap.classList.remove('show');
  }

  // ───────────────────── 礼物标签 ─────────────────────
  updateGiftLabels(items) {
    for (let i = 0; i < this._giftLabelEls.length; i++) {
      const el = this._giftLabelEls[i];
      const item = items[i];
      if (!item || !item.visible) {
        el.classList.remove('show');
        continue;
      }
      el.textContent = item.label || '';
      el.classList.toggle('locked', !!item.locked);
      el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.classList.add('show');
    }
  }

  hideGiftLabels() {
    this._giftLabelEls.forEach((el) => el.classList.remove('show'));
  }

  // ───────────────────── 回忆相册 ─────────────────────
  showAlbumOverlay() {
    this.el.albumOverlay.classList.remove('hidden');
  }

  hideAlbumOverlay() {
    this.el.albumOverlay.classList.add('hidden');
  }

  setAlbumAutoplayState(on) {
    this._albumAutoplay = on;
    this.el.albumAutoplay.textContent = on
      ? this.config.album.stopAutoplay
      : this.config.album.autoplay;
  }

  setAlbumCounter(text) {
    this.el.albumCounter.textContent = text;
  }

  /**
   * 设置相册内容
   * @param {object} photo  {displaySrc,date,title,text}
   * @param {{from?:{x:number,y:number}, animate?:boolean, fast?:boolean, direction?:number}} opts
   */
  setAlbumPhoto(photo, opts = {}) {
    const el = this.el;
    const { from = null, animate = true, fast = false, direction = 0 } = opts;
    el.albumImg.src = photo.displaySrc || '';
    el.albumImg.alt = photo.title || '回忆照片';
    el.albumPhoto.style.setProperty('--photo-bg', `url("${photo.displaySrc || ''}")`);
    el.albumDate.textContent = photo.date || '';
    el.albumTitle.textContent = photo.title || '';
    el.albumText.textContent = '';
    this.el.albumStarHint.textContent = this.config.album.starHint;

    const card = el.albumCard;
    gsap.killTweensOf(card);
    gsap.killTweensOf([el.albumDate, el.albumTitle, el.albumText]);
    if (this.reduced) {
      gsap.set(card, { clearProps: 'transform,opacity,rotation' });
    } else if (from && animate) {
      gsap.set(card, { clearProps: 'transform,opacity,rotation' });
      // 先重置后测量卡片最终位置
      const rect = card.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = from.x - cx;
      const dy = from.y - cy;
      gsap.fromTo(
        card,
        { x: dx, y: dy, scale: 0.16, rotation: -9, opacity: 0 },
        { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, duration: 1.05, ease: 'power3.out' }
      );
    } else if (animate) {
      gsap.fromTo(
        card,
        { opacity: 0, x: direction * 26, scale: 0.965 },
        { opacity: 1, x: 0, scale: 1, duration: 0.55, ease: 'power2.out' }
      );
    } else {
      gsap.set(card, { clearProps: 'transform,opacity,rotation' });
    }
    gsap.fromTo(
      [el.albumDate, el.albumTitle],
      { opacity: 0, y: 7 },
      { opacity: 1, y: 0, duration: 0.7, delay: from ? 0.85 : 0.15, stagger: 0.08, ease: 'power2.out' }
    );
    // 逐字浮现回忆文案
    const delay = this.reduced ? 0 : from ? 900 : 260;
    clearTimeout(this._albumTypeDelay);
    this._albumTypeDelay = setTimeout(() => {
      this._typeText(el.albumText, photo.text || '', {
        speed: fast ? 12 : 26,
        onDone: () => {},
      });
    }, delay);
  }

  /** 关闭相册时的飞回动画；完成回调 */
  animateAlbumClose(photo, from, onComplete) {
    const card = this.el.albumCard;
    clearTimeout(this._albumTypeDelay);
    this._cancelTyping();
    if (!from || this.reduced) {
      onComplete?.();
      return;
    }
    gsap.killTweensOf(card);
    const rect = card.getBoundingClientRect();
    // 如果卡片当前有 transform，getBoundingClientRect 已包含；用当前中心作为起点
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = from.x - cx;
    const dy = from.y - cy;
    const scale = clamp(0.16 * (rect.width / 360), 0.08, 0.3);
    gsap.to(card, {
      x: `+=${dx}`,
      y: `+=${dy}`,
      scale,
      rotation: 6,
      opacity: 0,
      duration: 0.62,
      ease: 'power2.in',
      onComplete: () => {
        gsap.set(card, { clearProps: 'transform,opacity,rotation' });
        onComplete?.();
      },
    });
  }

  // ───────────────────── 逐字打字机 ─────────────────────
  _cancelTyping() {
    if (this._typeTimer) {
      clearTimeout(this._typeTimer);
      this._typeTimer = null;
    }
    this._typingEl = null;
  }

  _typeText(el, text, { speed = 24, onDone, scrollEl = null, delay = 0, charsPerTick = 1 } = {}) {
    this._cancelTyping();
    el.textContent = '';
    if (this.reduced) {
      el.textContent = text;
      onDone?.();
      return;
    }
    this._typingEl = el;
    const chars = Array.from(text);
    let i = 0;
    const caret = document.createElement('span');
    caret.className = 'caret';
    const tick = () => {
      if (this._typingEl !== el) return;
      i = Math.min(chars.length, i + charsPerTick);
      el.textContent = chars.slice(0, i).join('');
      if (i < chars.length) {
        el.appendChild(caret);
        if (scrollEl && i % 6 === 0) scrollEl.scrollTop = scrollEl.scrollHeight;
        this._typeTimer = setTimeout(tick, speed);
      } else {
        this._typeTimer = null;
        this._typingEl = null;
        if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
        onDone?.();
      }
    };
    this._typeTimer = setTimeout(tick, Math.max(0, delay));
  }

  _onEnvelopeClick() {
    if (this._letterState !== 'closed') return;
    this._letterState = 'opening';
    this._letterUnfoldAt = performance.now();
    this.cb.onLetterUnfold?.();
    const el = this.el;
    el.envelope.classList.add('open');
    this._later(() => {
      el.envelope.classList.add('opened');
    }, 520);
    this._later(() => {
      el.letterPaper.classList.add('shown');
      el.letterPaper.setAttribute('aria-hidden', 'false');
      el.letterSign.classList.remove('shown');
      el.letterBody.textContent = '';
      this.cb.onLetterPaper?.();
      this._typeText(el.letterBody, this._letterFullText, {
        speed: 18,
        charsPerTick: 2,
        scrollEl: el.letterPaper,
        delay: 480,
        onDone: () => {
          el.letterSign.classList.add('shown');
          this.cb.onLetterDone?.();
        },
      });
    }, 720);
  }

  openLetter() {
    this._clearTimers();
    this._cancelTyping();
    const el = this.el;
    el.letterOverlay.classList.remove('hidden');
    el.envelope.classList.remove('open', 'opened');
    el.letterPaper.classList.remove('shown');
    el.letterPaper.setAttribute('aria-hidden', 'true');
    el.letterSign.classList.remove('shown');
    el.letterBody.textContent = '';
    this._letterState = 'closed';
  }

  closeLetter() {
    this._clearTimers();
    this._cancelTyping();
    const el = this.el;
    el.letterOverlay.classList.add('hidden');
    el.envelope.classList.remove('open', 'opened');
    el.letterPaper.classList.remove('shown');
    el.letterPaper.setAttribute('aria-hidden', 'true');
    this._letterState = 'closed';
    this.cb.onLetterClose?.();
  }

  // ───────────────────── 许愿星 ─────────────────────
  openWish() {
    this._wishCancel = true;
    const el = this.el;
    el.wishOverlay.classList.remove('hidden');
    el.wishForm.classList.remove('hidden');
    el.wishThanks.classList.add('hidden');
    el.wishInput.value = '';
    el.wishForm.style.opacity = '1';
    el.wishForm.style.transform = '';
    this._wishActive = true;
    this._resizeWishCanvas();
    const clearCtx = () => {
      if (!this._wishActive) return;
      const ctx = el.wishCanvas.getContext('2d');
      ctx.clearRect(0, 0, el.wishCanvas.width, el.wishCanvas.height);
    };
    setTimeout(clearCtx, 30);
    setTimeout(() => {
      try {
        el.wishInput.focus({ preventScroll: true });
      } catch (e) {
        /* ignore */
      }
    }, 420);
  }

  closeWish(skipped = false) {
    this._wishActive = false;
    this._wishCancel = true;
    if (this._wishAnim) {
      cancelAnimationFrame(this._wishAnim);
      this._wishAnim = null;
    }
    this._clearTimers();
    this.el.wishOverlay.classList.add('hidden');
    this.el.wishForm.classList.remove('hidden');
    this.el.wishForm.style.opacity = '1';
    this.el.wishThanks.classList.add('hidden');
    this.cb.onWishClose?.(skipped);
  }

  _resizeWishCanvas() {
    const c = this.el.wishCanvas;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    c.width = Math.floor(w * dpr);
    c.height = Math.floor(h * dpr);
    c.style.width = w + 'px';
    c.style.height = h + 'px';
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._wishSize = { w, h, dpr };
  }

  _onWishSubmit() {
    const text = this.el.wishInput.value.trim();
    if (!text) {
      this.toast(this.config.wish.emptyToast);
      return;
    }
    if (this._wishActive === false) return;
    this._wishActive = false; // 防止重复提交
    this._lastWishText = text;
    this.cb.onWishSubmit?.(text);
    // 表单淡出
    const form = this.el.wishForm;
    if (this.reduced) {
      form.classList.add('hidden');
      this._finishWishAnimation(text);
    } else {
      gsap.to(form, {
        opacity: 0,
        y: -12,
        duration: 0.45,
        ease: 'power2.in',
        onComplete: () => {
          form.classList.add('hidden');
          gsap.set(form, { clearProps: 'opacity,transform' });
          this._finishWishAnimation(text);
        },
      });
    }
  }

  _finishWishAnimation(text) {
    this._resizeWishCanvas();
    this._playWishParticles(text, () => {
      const el = this.el;
      el.wishThanks.classList.remove('hidden');
      el.wishThanks.style.opacity = '0';
      gsap.to(el.wishThanks, {
        opacity: 1,
        duration: 1.2,
        ease: 'power2.out',
        onComplete: () => gsap.set(el.wishThanks, { clearProps: 'opacity' }),
      });
      this.cb.onWishShown?.(text);
      this._wishActive = true;
    });
  }

  _playWishParticles(text, done) {
    const canvas = this.el.wishCanvas;
    const ctx = canvas.getContext('2d');
    const { w, h } = this._wishSize;
    const palette = this.config._themePalette || {};
    const colors = [
      palette.primary || '#ffd700',
      palette.warm || '#ffca80',
      palette.moon || '#fff8e7',
      '#ffffff',
    ];
    let pts = [];
    try {
      const sampled = sampleTextPoints(text, {
        width: 640,
        height: 220,
        fontSize: 96,
        fontWeight: 400,
        step: 3,
        letterSpacing: 4,
        fontFamily: '"Noto Serif SC", "Songti SC", "STSong", "SimSun", serif',
      });
      pts = sampled.points;
    } catch (e) {
      pts = [];
    }
    if (!pts.length) {
      // 没有采样到点时，用文字中心的一小团星尘
      for (let i = 0; i < 160; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 0.4;
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
      }
    }
    const maxParticles = 1100;
    if (pts.length > maxParticles) {
      const shuffled = pts.slice().sort(() => Math.random() - 0.5);
      pts = shuffled.slice(0, maxParticles);
    }
    const halfW = Math.min(w * 0.36, 300);
    const originCx = w / 2;
    const originCy = h * 0.44;
    const target = { x: w * 0.72, y: Math.max(h * 0.14, 96) };
    const particles = pts.map((p, i) => {
      const sx = originCx + p.x * halfW + (Math.random() - 0.5) * 3;
      const sy = originCy + p.y * halfW + (Math.random() - 0.5) * 3;
      return {
        sx,
        sy,
        tx: target.x + (Math.random() - 0.5) * 26,
        ty: target.y + (Math.random() - 0.5) * 26,
        delay: 0.5 + Math.random() * 0.5,
        dur: 1.1 + Math.random() * 0.6,
        color: colors[i % colors.length],
        size: 0.8 + Math.random() * 1.5,
        swirl: (Math.random() - 0.5) * 90,
        phase: Math.random() * 6.28,
      };
    });
    const start = performance.now();
    const duration = 2900;
    this._wishCancel = false;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const frame = (now) => {
      if (this._wishCancel) return;
      const elapsed = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      let doneCount = 0;
      for (const p of particles) {
        const t = clamp((elapsed - p.delay) / p.dur, 0, 1);
        if (t >= 1) doneCount++;
        const e = ease(t);
        // 贝塞尔弧线：向上并左右摆动着飞向星星
        const cx = (p.sx + p.tx) / 2 + p.swirl;
        const cy = Math.min(p.sy, p.ty) - 90;
        const x = (1 - e) * (1 - e) * p.sx + 2 * (1 - e) * e * cx + e * e * p.tx;
        const y = (1 - e) * (1 - e) * p.sy + 2 * (1 - e) * e * cy + e * e * p.ty;
        const remain = 1 - clamp((elapsed - (p.delay + p.dur * 0.75)) / (p.dur * 0.25), 0, 1);
        const alpha = Math.min(1, t * 4) * (0.55 + 0.45 * remain);
        const tw = 0.65 + 0.35 * Math.sin(elapsed * 5 + p.phase);
        const r = p.size * (2.6 + 2.2 * tw);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
        grad.addColorStop(0, this._rgba(p.color, alpha * 0.85));
        grad.addColorStop(0.35, this._rgba(p.color, alpha * 0.25));
        grad.addColorStop(1, this._rgba(p.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = this._rgba('#ffffff', Math.min(1, alpha * 1.1));
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.4, p.size * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }
      // 汇聚成的星星
      const starT = clamp((elapsed - 1.8) / 0.8, 0, 1);
      if (starT > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
        const R = 26 + starT * 24 + pulse * 5;
        const grad = ctx.createRadialGradient(target.x, target.y, 0, target.x, target.y, R * 3.2);
        grad.addColorStop(0, this._rgba('#ffffff', 0.95 * starT));
        grad.addColorStop(0.18, this._rgba(palette.primary || '#ffd700', 0.7 * starT));
        grad.addColorStop(0.45, this._rgba(palette.warm || '#ffca80', 0.18 * starT));
        grad.addColorStop(1, this._rgba(palette.primary || '#ffd700', 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(target.x, target.y, R * 3.2, 0, Math.PI * 2);
        ctx.fill();
        // 十字星芒
        ctx.strokeStyle = this._rgba(palette.moon || '#fff8e7', 0.8 * starT);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(target.x - R * 1.8, target.y);
        ctx.lineTo(target.x + R * 1.8, target.y);
        ctx.moveTo(target.x, target.y - R * 1.8);
        ctx.lineTo(target.x, target.y + R * 1.8);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      if (elapsed * 1000 < duration && !this._wishCancel) {
        this._wishAnim = requestAnimationFrame(frame);
      } else {
        this._wishAnim = null;
        if (!this._wishCancel) {
          ctx.clearRect(0, 0, w, h);
          done();
        }
      }
    };
    this._wishAnim = requestAnimationFrame(frame);
  }

  _rgba(hex, a) {
    const h = String(hex).replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r},${g},${b},${a})`;
  }

  // ───────────────────── 回忆收藏面板 ─────────────────────
  openPanel() {
    this.el.panelOverlay.classList.remove('hidden');
  }

  closePanel() {
    this.el.panelOverlay.classList.add('hidden');
  }

  renderPanel(photos, viewedIds, allViewed) {
    const box = this.el.panelMemories;
    box.innerHTML = '';
    photos.forEach((p, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'memory-row' + (viewedIds.has(p.id) ? ' viewed' : '');
      btn.dataset.index = String(i);
      btn.innerHTML =
        `<span class="m-star">✦</span>` +
        `<span class="m-title"></span>` +
        `<span class="m-date"></span>`;
      btn.querySelector('.m-title').textContent = p.title || '回忆';
      btn.querySelector('.m-date').textContent = p.date || '';
      box.appendChild(btn);
    });
    this._resetConfirm = false;
    clearTimeout(this._resetTimer);
    this.el.btnResetProgress.classList.remove('confirming');
    this.el.btnResetProgress.textContent = this.config.album.resetProgress;
    if (allViewed) {
      // 保留按钮文本，仅用于刷新列表
    }
  }

  _onFilePicked() {
    const file = this.el.photoFile.files && this.el.photoFile.files[0];
    if (!file) {
      this._pendingFile = null;
      this.el.photoFileLabel.textContent = this.config.album.addPhoto;
      this.el.addPreview.classList.remove('has-image');
      this.el.addPreview.innerHTML = '';
      return;
    }
    this._pendingFile = file;
    this.el.photoFileLabel.textContent = file.name.length > 18 ? file.name.slice(0, 16) + '…' : file.name;
    if (this._pendingFileUrl) URL.revokeObjectURL(this._pendingFileUrl);
    this._pendingFileUrl = URL.createObjectURL(file);
    this.el.addPreview.innerHTML = '';
    const img = document.createElement('img');
    img.src = this._pendingFileUrl;
    img.alt = '';
    this.el.addPreview.appendChild(img);
    this.el.addPreview.classList.add('has-image');
  }

  async _submitAddPhoto() {
    if (this._addingPhoto) return;
    const file = this._pendingFile;
    if (!file) {
      this.toast(this.config.album.addPhoto);
      return;
    }
    const title = this.el.addPhotoTitle.value.trim() || this.config.album.addDefaultTitle;
    const date = this.el.addPhotoDate.value.trim() || this._todayString();
    const text = this.el.addPhotoStory.value.trim() || this.config.album.addDefaultStory;
    this._addingPhoto = true;
    this.el.addPhotoSubmit.disabled = true;
    const oldLabel = this.el.addPhotoSubmit.textContent;
    this.el.addPhotoSubmit.textContent = '…';
    try {
      const res = await this.cb.onAddPhoto?.({ file, title, date, text });
      if (res !== false) {
        this.toast(this.config.album.addSuccess);
        this._resetAddForm();
      }
    } catch (e) {
      this.toast(e?.message || this.config.album.addFailed, 3200);
    } finally {
      this._addingPhoto = false;
      this.el.addPhotoSubmit.disabled = false;
      this.el.addPhotoSubmit.textContent = oldLabel;
    }
  }

  _resetAddForm() {
    this._pendingFile = null;
    this.el.photoFile.value = '';
    this.el.photoFileLabel.textContent = this.config.album.addPhoto;
    this.el.addPhotoTitle.value = '';
    this.el.addPhotoStory.value = '';
    this.el.addPhotoDate.value = this._todayString();
    this.el.addPreview.innerHTML = '';
    this.el.addPreview.classList.remove('has-image');
    if (this._pendingFileUrl) {
      URL.revokeObjectURL(this._pendingFileUrl);
      this._pendingFileUrl = null;
    }
  }

  _resetProgressClick() {
    if (!this._resetConfirm) {
      this._resetConfirm = true;
      this.el.btnResetProgress.classList.add('confirming');
      this.el.btnResetProgress.textContent = this.config.album.resetConfirm;
      clearTimeout(this._resetTimer);
      this._resetTimer = setTimeout(() => {
        this._resetConfirm = false;
        this.el.btnResetProgress.classList.remove('confirming');
        this.el.btnResetProgress.textContent = this.config.album.resetProgress;
      }, 3200);
      return;
    }
    this._resetConfirm = false;
    clearTimeout(this._resetTimer);
    this.el.btnResetProgress.classList.remove('confirming');
    this.el.btnResetProgress.textContent = this.config.album.resetProgress;
    this.cb.onResetProgress?.();
  }

  // ───────────────────── 结局 ─────────────────────
  _laterFinale(fn, ms) {
    this._later(fn, ms, this._finaleTimers);
  }

  showFinaleOverlay() {
    this.el.finaleOverlay.classList.remove('hidden');
    this.el.finaleOverlay.classList.add('dim');
    this.el.finaleLines.style.opacity = '1';
    this.el.finaleLines.innerHTML = '';
    this.el.finaleStarHint.textContent = '';
    this.el.finaleStarHint.classList.remove('show');
    this.el.finaleFinal.classList.remove('show');
    this.el.finaleFinal.classList.remove('ready');
  }

  beginFinaleAct1(lines, starHint, { interval = 2600, hintDelay = 1600 } = {}) {
    this._clearTimers(this._finaleTimers);
    this.el.finaleLines.innerHTML = '';
    const lineEls = lines.map((text) => {
      const d = document.createElement('div');
      d.className = 'finale-line';
      d.textContent = text;
      this.el.finaleLines.appendChild(d);
      return d;
    });
    this._laterFinale(() => lineEls[0]?.classList.add('show'), this.reduced ? 200 : 900);
    for (let i = 1; i < lineEls.length; i++) {
      this._laterFinale(
        () => lineEls[i].classList.add('show'),
        (this.reduced ? 600 : 900) + i * (this.reduced ? 1200 : interval)
      );
    }
    if (starHint) {
      const delay = (this.reduced ? 1200 : 900) + lines.length * (this.reduced ? 1200 : interval) + (this.reduced ? 800 : hintDelay);
      this._laterFinale(() => {
        this.el.finaleStarHint.textContent = starHint;
        this.el.finaleStarHint.classList.add('show');
      }, delay);
    }
  }

  hideFinaleStarHint() {
    this.el.finaleStarHint.classList.remove('show');
  }

  hideFinaleLines() {
    this._clearTimers(this._finaleTimers);
    const lines = this.el.finaleLines;
    lines.style.transition = 'opacity 1.2s ease';
    lines.style.opacity = '0';
    this.el.finaleStarHint.classList.remove('show');
  }

  showFinaleFinal({ poem = [], onActionsReady } = {}) {
    this._clearTimers(this._finaleTimers);
    const el = this.el;
    el.finaleLines.style.opacity = '0';
    el.finaleStarHint.classList.remove('show');
    el.finalePoem.innerHTML = '';
    el.finaleFinal.classList.remove('ready');
    el.finaleGreeting.classList.remove('show');
    const poemEls = poem.map((text) => {
      const d = document.createElement('div');
      d.className = 'poem-line';
      d.textContent = text;
      el.finalePoem.appendChild(d);
      return d;
    });
    // 让 final 容器先出现，再逐行浮现诗句
    requestAnimationFrame(() => {
      el.finaleFinal.classList.add('show');
      const base = this.reduced ? 100 : 900;
      poemEls.forEach((node, i) => {
        this._laterFinale(() => node.classList.add('show'), base + i * (this.reduced ? 180 : 900));
      });
      const afterPoem = base + poemEls.length * (this.reduced ? 180 : 900) + (this.reduced ? 400 : 800);
      this._laterFinale(() => {
        el.finaleGreeting.classList.add('show');
      }, afterPoem);
      this._laterFinale(() => {
        el.finaleFinal.classList.add('ready');
        onActionsReady?.();
      }, afterPoem + (this.reduced ? 300 : 1300));
    });
  }

  resetFinale() {
    this._clearTimers(this._finaleTimers);
    const el = this.el;
    el.finaleOverlay.classList.add('hidden');
    el.finaleOverlay.classList.remove('dim');
    el.finaleLines.innerHTML = '';
    el.finaleLines.style.opacity = '1';
    el.finaleStarHint.classList.remove('show');
    el.finaleFinal.classList.remove('show', 'ready');
    el.finaleGreeting.classList.remove('show');
    el.finalePoem.innerHTML = '';
  }

  // ───────────────────── 全屏 ─────────────────────
  _syncFullscreen() {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    this.el.btnFullscreen.classList.toggle('is-fullscreen', isFs);
    const label = isFs ? '退出全屏' : this.config.ui.fullscreen;
    this.el.btnFullscreen.setAttribute('aria-label', label);
    this.el.btnFullscreen.title = label;
  }

  async toggleFullscreen() {
    const doc = document;
    const el = doc.documentElement;
    try {
      const isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
      if (isFs) {
        if (doc.exitFullscreen) await doc.exitFullscreen();
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      } else {
        this.toast('当前浏览器不支持全屏');
      }
    } catch (e) {
      this.toast('无法进入全屏，请尝试在浏览器菜单中开启');
    }
  }

  // ───────────────────── 工具 ─────────────────────
  isOverlayOpen(id) {
    return !this.el[id].classList.contains('hidden');
  }

  updateThemePalette(palette) {
    this.config._themePalette = palette;
  }
}

export default UIManager;
