import { resolveAsset } from '../utils/url.js';

/**
 * 音频管理器
 * - 首次用户手势后创建 AudioContext 并渐入音乐
 * - 支持 config.music.src 指定的外部音乐；加载失败自动回退到内置八音盒
 * - 内置一段原创的八音盒圣诞摇篮曲（WebAudio 实时合成，不依赖音频文件）
 * - AnalyserNode 输出低/中/高频能量，驱动灯光与粒子轻微呼吸
 */
export class AudioManager {
  constructor(musicConfig = {}) {
    this.cfg = {
      src: '',
      volume: 0.62,
      synth: true,
      tempo: 1,
      fadeIn: 3.2,
      ...musicConfig,
    };
    this.ctx = null;
    this.started = false;
    this._graphReady = false;
    this.muted = false;
    this.mode = 'none'; // 'synth' | 'external'
    this.intensity = 'silent';
    this.levels = { bass: 0, mid: 0, high: 0, energy: 0 };
    this._freq = null;
    this._timer = null;
    this._nextTime = 0;
    this._step = 0;
    this._nodes = [];
    this._externalSource = null;
    this._noiseBuffer = null;
    this._gainNodes = {};
    this._musicFilter = null;
    this._mainGain = null;
    this._musicInput = null;
    this._sfxBus = null;
    this._schedTimer = null;
    // 八音盒乐句：D 大调，8 小节，每小节 6 个八分音符（3/4 拍）
    // 和弦进行 D - Bm - G - A - D - G - A - D
    const D = [293.66, 369.99, 440.0];
    const Bm = [246.94, 293.66, 369.99];
    const G = [196.0, 246.94, 293.66];
    const A = [220.0, 277.18, 329.63];
    this._chords = [D, Bm, G, A, D, G, A, D];
    // 每小节主旋律音（简化的摇篮曲旋律，原创）
    this._melody = [
      587.33, 440.0, 587.33,
      493.88, 369.99, 493.88,
      392.0, 493.88, 587.33,
      440.0, 554.37, 440.0,
      587.33, 739.99, 587.33,
      493.88, 392.0, 493.88,
      440.0, 523.25, 440.0,
      587.33, 440.0, 293.66,
    ];
  }

  get enabled() {
    return this.started && !this.muted;
  }

  async unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        try {
          await this.ctx.resume();
        } catch (e) {
          /* ignore */
        }
      }
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC({ latencyHint: 'playback' });
    } catch (e) {
      try {
        this.ctx = new AC();
      } catch (err) {
        this.ctx = null;
        return;
      }
    }
    const ctx = this.ctx;
    // 不等待 resume：某些浏览器在非可信手势中会长期挂起，
    // 但仍然可以先把音频图建好、调度好，等真正的手势时恢复播放。
    if (ctx.state === 'suspended') {
      try {
        ctx.resume().catch(() => {});
      } catch (e) {
        /* ignore */
      }
    }
    this._buildGraph();
    this._graphReady = true;
    this.started = true;

    // 外部音乐优先
    if (this.cfg.src) {
      const ok = await this._tryExternal(this.cfg.src);
      if (!ok) this._startSynth();
    } else {
      this._startSynth();
    }

    // 渐入
    const target = this.muted ? 0 : this.cfg.volume;
    this._mainGain.gain.cancelScheduledValues(ctx.currentTime);
    this._mainGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    this._mainGain.gain.exponentialRampToValueAtTime(Math.max(0.0002, target), ctx.currentTime + this.cfg.fadeIn);
    this.setIntensity(this.intensity === 'silent' ? 'intro' : this.intensity);
  }

  _buildGraph() {
    const ctx = this.ctx;
    this._mainGain = ctx.createGain();
    this._mainGain.gain.value = 0.0001;
    this._mainGain.connect(ctx.destination);

    this._analyser = ctx.createAnalyser();
    this._analyser.fftSize = 256;
    this._analyser.smoothingTimeConstant = 0.82;
    this._freq = new Uint8Array(this._analyser.frequencyBinCount);

    // 两个输入总线：音乐与音效
    this._musicInput = ctx.createGain();
    this._musicInput.gain.value = 1;
    this._musicInput.connect(this._analyser);
    this._analyser.connect(this._mainGain);

    this._sfxBus = ctx.createGain();
    this._sfxBus.gain.value = 0.9;
    this._sfxBus.connect(this._mainGain);

    this._musicFilter = ctx.createBiquadFilter();
    this._musicFilter.type = 'lowpass';
    this._musicFilter.frequency.value = 18000;
    this._musicFilter.Q.value = 0.4;
    this._musicFilter.connect(this._musicInput);

    // 合成器各声部
    this._gainNodes.pad = ctx.createGain();
    this._gainNodes.lead = ctx.createGain();
    this._gainNodes.bass = ctx.createGain();
    this._gainNodes.bells = ctx.createGain();
    for (const g of Object.values(this._gainNodes)) {
      g.gain.value = 0.0001;
      g.connect(this._musicFilter);
    }

    // 外部音乐增益
    this._gainNodes.external = ctx.createGain();
    this._gainNodes.external.gain.value = 1;
    this._gainNodes.external.connect(this._musicInput);

    // 噪声 buffer（纸张声、礼花声、铃铛）
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // 稍稍柔化的粉噪声
      last = 0.97 * last + 0.03 * white;
      data[i] = white * 0.7 + last * 2.2;
    }
    this._noiseBuffer = buf;
  }

  async _tryExternal(src) {
    const ctx = this.ctx;
    try {
      const url = resolveAsset(src);
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('audio fetch failed');
      const buf = await resp.arrayBuffer();
      const decoded = await new Promise((resolve, reject) => {
        // 同时兼容回调式与 Promise 式的 decodeAudioData：
        // 某些浏览器在解码失败时会从返回的 Promise 再抛一次拒绝，
        // 这里补一个 catch 防止出现 unhandledrejection（由外层 catch 统一回退）。
        let settled = false;
        const ok = (d) => {
          if (!settled) {
            settled = true;
            resolve(d);
          }
        };
        const fail = (e) => {
          if (!settled) {
            settled = true;
            reject(e);
          }
        };
        try {
          const maybePromise = ctx.decodeAudioData(buf, ok, fail);
          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        } catch (e) {
          fail(e);
        }
      });
      const source = ctx.createBufferSource();
      source.buffer = decoded;
      source.loop = true;
      source.connect(this._gainNodes.external);
      source.start();
      this._externalSource = source;
      this.mode = 'external';
      // 外部音乐不经过合成声部
      Object.values(this._gainNodes).forEach((g) => {
        if (g !== this._gainNodes.external) g.gain.value = 0.0001;
      });
      return true;
    } catch (e) {
      console.warn('[audio] 外部音乐加载失败，已切换到内置八音盒', e?.message || e);
      this.mode = 'synth';
      return false;
    }
  }

  _startSynth() {
    if (this.mode === 'external') return;
    this.mode = 'synth';
    const ctx = this.ctx;
    const beat = 60 / (66 * (this.cfg.tempo || 1));
    this._eighth = beat / 2;
    this._nextTime = ctx.currentTime + 0.15;
    this._step = 0;
    this.setIntensity(this.intensity === 'silent' ? 'intro' : this.intensity);
    // 预调度循环
    if (this._schedTimer) clearInterval(this._schedTimer);
    this._schedTimer = setInterval(() => this._schedule(), 90);
    this._schedule();
  }

  _schedule() {
    if (!this.ctx || this.mode !== 'synth') return;
    const ctx = this.ctx;
    const ahead = ctx.currentTime + 0.45;
    let guard = 0;
    while (this._nextTime < ahead && guard++ < 48) {
      this._scheduleStep(this._step, this._nextTime);
      this._step = (this._step + 1) % (this._chords.length * 6);
      this._nextTime += this._eighth;
    }
  }

  _scheduleStep(step, time) {
    const ctx = this.ctx;
    const bar = Math.floor(step / 6);
    const idx = step % 6;
    const chord = this._chords[bar % this._chords.length];
    const intensity = this.intensity;

    // 每个八分音符：分解和弦（八音盒音色）
    const arpNotes = [chord[0], chord[1], chord[2], chord[0] * 2, chord[2] * 2, chord[1] * 2];
    const freq = arpNotes[idx] * 2; // 高八度，清脆
    const vel = (idx === 0 ? 0.5 : idx === 3 ? 0.42 : 0.3) * (intensity === 'climax' ? 1.25 : 1);
    this._bell(freq, time, 1.5, vel * 0.42, 'lead');

    // 旋律：每两拍一个音
    if (idx === 0 || idx === 3) {
      const mi = (bar * 3 + (idx === 0 ? 0 : 1)) % this._melody.length;
      this._bell(this._melody[mi], time, 2.4, 0.42, 'lead');
      if (intensity === 'climax') {
        this._bell(this._melody[mi] * 2, time + 0.02, 1.8, 0.15, 'lead');
      }
    }
    // 高潮时增加细碎的星光高音
    if (intensity === 'climax' && idx % 2 === 1) {
      const scale = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];
      this._bell(scale[Math.floor(Math.random() * scale.length)], time + this._eighth * 0.5, 1.2, 0.11, 'lead');
    }

    // 每小节开始：铺底 pad + 低音
    if (idx === 0) {
      this._pad(chord, time, this._eighth * 6);
      this._bass(chord[0] / 2, time, this._eighth * 6);
    }
    // 铃铛（雪橇声）点缀
    if ((bar % 2 === 1 && idx === 4) || (bar % 4 === 3 && idx === 2)) {
      this._sleigh(time, 0.5);
    }
  }

  /** 八音盒 / 钟琴音色 */
  _bell(freq, time, dur, gain, bus = 'lead') {
    const ctx = this.ctx;
    if (!ctx || !this._graphReady || !Number.isFinite(time)) return;
    const out = bus === 'sfx' ? this._sfxBus : this._gainNodes[bus];
    if (!out || !freq) return;
    const partials = [
      [1, 1],
      [2.01, 0.32],
      [3.02, 0.13],
      [4.1, 0.05],
    ];
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gain, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    g.connect(out);
    partials.forEach(([mult, amp]) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * mult;
      const pg = ctx.createGain();
      pg.gain.value = amp;
      osc.connect(pg);
      pg.connect(g);
      osc.start(time);
      osc.stop(time + dur + 0.05);
    });
  }

  /** 温柔铺底和弦 */
  _pad(chord, time, dur) {
    const ctx = this.ctx;
    const out = this._gainNodes.pad;
    if (!out) return;
    chord.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f / 2;
      osc.detune.value = (i - 1) * 4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.034, time + dur * 0.5);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur * 1.35);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 720;
      osc.connect(filter);
      filter.connect(g);
      g.connect(out);
      osc.start(time);
      osc.stop(time + dur * 1.4 + 0.1);
    });
  }

  _bass(freq, time, dur) {
    const ctx = this.ctx;
    const out = this._gainNodes.bass;
    if (!out) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.08, time + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(g);
    g.connect(out);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }

  _sleigh(time, gain = 0.5) {
    const ctx = this.ctx;
    const out = this._gainNodes.bells;
    if (!out || !this._noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 5200;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 7200;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.05 * gain, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
    src.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(time);
    src.stop(time + 0.4);
  }

  /** 切换音乐情绪，调整各声部音量与滤波 */
  setIntensity(name) {
    this.intensity = name || 'normal';
    if (!this.ctx || !this._graphReady) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const presets = {
      silent: { pad: 0.0001, lead: 0.0001, bass: 0.0001, bells: 0.0001, vol: 0.7, filter: 18000 },
      intro: { pad: 0.5, lead: 0.55, bass: 0.5, bells: 0.3, vol: 0.7, filter: 6000 },
      normal: { pad: 1, lead: 1, bass: 0.9, bells: 0.7, vol: 1, filter: 18000 },
      ending: { pad: 0.45, lead: 0.12, bass: 0.4, bells: 0.05, vol: 0.55, filter: 650 },
      finale: { pad: 1.25, lead: 1.15, bass: 1, bells: 1, vol: 1.12, filter: 18000 },
      climax: { pad: 1.5, lead: 1.3, bass: 1.15, bells: 1.2, vol: 1.25, filter: 18000 },
    };
    const p = presets[this.intensity] || presets.normal;
    Object.entries(this._gainNodes).forEach(([key, g]) => {
      if (key === 'external') return;
      const target = p[key] ?? 0.0001;
      g.gain.cancelScheduledValues(t);
      g.gain.setTargetAtTime(target, t, 0.7);
    });
    this._musicFilter.frequency.cancelScheduledValues(t);
    this._musicFilter.frequency.setTargetAtTime(p.filter, t, 0.4);
    this._intensityVolume = p.vol;
    if (this._mainGain) {
      const target = this.muted ? 0.0001 : this.cfg.volume * p.vol;
      this._mainGain.gain.cancelScheduledValues(t);
      this._mainGain.gain.setTargetAtTime(Math.max(0.0001, target), t, 0.8);
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (!this.ctx || !this._graphReady || !this._mainGain) return;
    const t = this.ctx.currentTime;
    const p = this._intensityVolume || 1;
    const target = this.muted ? 0.0001 : this.cfg.volume * p;
    this._mainGain.gain.cancelScheduledValues(t);
    this._mainGain.gain.setTargetAtTime(Math.max(0.0001, target), t, 0.25);
  }

  pause() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /** 每帧读取频谱能量（0~1），供场景做克制律动 */
  update() {
    if (!this.ctx || !this._analyser || this.ctx.state !== 'running') return this.levels;
    try {
      this._analyser.getByteFrequencyData(this._freq);
    } catch (e) {
      return this.levels;
    }
    const sr = this.ctx.sampleRate;
    const binHz = sr / this._analyser.fftSize;
    const range = (f0, f1) => {
      const i0 = Math.max(1, Math.floor(f0 / binHz));
      const i1 = Math.min(this._freq.length - 1, Math.ceil(f1 / binHz));
      let sum = 0;
      for (let i = i0; i <= i1; i++) sum += this._freq[i];
      return sum / Math.max(1, i1 - i0 + 1) / 255;
    };
    const bass = range(30, 220);
    const mid = range(220, 2000);
    const high = range(2000, 9000);
    const smooth = (prev, next, attack = 0.22, release = 0.07) => {
      const k = next > prev ? attack : release;
      return prev + (next - prev) * k;
    };
    this.levels.bass = smooth(this.levels.bass, bass);
    this.levels.mid = smooth(this.levels.mid, mid);
    this.levels.high = smooth(this.levels.high, high, 0.16, 0.06);
    // 高潮时频谱也许较小，用最小底噪保证灯光呼吸
    this.levels.energy = 0.55 * this.levels.bass + 0.3 * this.levels.mid + 0.15 * this.levels.high;
    return this.levels;
  }

  // ───────────────────── 音效 ─────────────────────
  _noiseBurst({ duration = 0.3, gain = 0.15, filterType = 'bandpass', freq = 1200, Q = 0.8, sweepTo = null }) {
    if (!this.ctx || !this._graphReady || !this._noiseBuffer || !this._sfxBus) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + duration);
    f.Q.value = Q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(f);
    f.connect(g);
    g.connect(this._sfxBus);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  _sfxBell(freq, gain = 0.12, delay = 0, dur = 1.4) {
    if (!this.ctx || !this._graphReady) return;
    this._bell(freq, this.ctx.currentTime + delay, dur, gain, 'sfx');
  }

  /** 礼物盒打开的闪光音 */
  sfxOpen() {
    if (!this.ctx || !this._graphReady) return;
    this._noiseBurst({ duration: 1.1, gain: 0.12, filterType: 'bandpass', freq: 600, sweepTo: 4200, Q: 0.7 });
    [587.33, 739.99, 880.0, 1174.66, 1479.98].forEach((f, i) => this._sfxBell(f * 2, 0.11, i * 0.09, 2.2));
  }

  /** 轻触装饰球的清脆一声 */
  sfxChime() {
    if (!this.ctx || !this._graphReady) return;
    const notes = [1174.66, 1479.98, 1760];
    this._bell(notes[Math.floor(Math.random() * notes.length)], this.ctx.currentTime, 1.2, 0.14, 'lead');
  }

  /** 点击树顶星星 */
  sfxStar() {
    if (!this.ctx || !this._graphReady) return;
    const notes = [739.99, 880.0, 1108.73, 1479.98, 1760.0];
    notes.forEach((f, i) => this._sfxBell(f, 0.13, i * 0.06, 2.6));
    this._noiseBurst({ duration: 1.2, gain: 0.09, filterType: 'bandpass', freq: 900, sweepTo: 6500, Q: 0.6 });
  }

  /** 纸张展开的沙沙声 */
  sfxPaper() {
    if (!this.ctx || !this._graphReady) return;
    this._noiseBurst({ duration: 0.45, gain: 0.12, filterType: 'highpass', freq: 1800, Q: 0.5 });
    setTimeout(() => {
      if (this.ctx) this._noiseBurst({ duration: 0.35, gain: 0.07, filterType: 'bandpass', freq: 3200, Q: 1 });
    }, 160);
  }

  /** 点击礼物盒 / 照片的轻响 */
  sfxPop() {
    if (!this.ctx || !this._graphReady) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.1, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g);
    g.connect(this._sfxBus);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  /** 烟花绽放 */
  sfxFirework() {
    if (!this.ctx || !this._graphReady) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.35);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    osc.connect(g);
    g.connect(this._sfxBus);
    osc.start(t);
    osc.stop(t + 0.55);
    this._noiseBurst({ duration: 0.8, gain: 0.1, filterType: 'highpass', freq: 1400, Q: 0.6 });
  }

  /** 许愿星 / 回忆点亮 */
  sfxWish() {
    if (!this.ctx || !this._graphReady) return;
    [880, 1108.73, 1318.51, 1760].forEach((f, i) => this._sfxBell(f, 0.1, i * 0.12, 2.4));
  }

  dispose() {
    if (this._schedTimer) clearInterval(this._schedTimer);
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch (e) {
        /* ignore */
      }
    }
    this.ctx = null;
  }
}
