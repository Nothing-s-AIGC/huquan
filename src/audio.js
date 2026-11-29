'use strict';
/* =========================================================
   audio.js — 全程序化合成音效（零素材，无需版权资源）
   必须在用户首次手势后初始化（浏览器自动播放策略）
   ========================================================= */

const SFX = {
  ctx: null,
  master: null,
  muted: false,

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  },

  tone(f, f2, dur, type, vol, delay) {
    if (!this.ctx || this.muted) return;
    const ac = this.ctx;
    const t0 = ac.currentTime + (delay || 0);
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  },

  noise(dur, vol, freq, q, delay, type) {
    if (!this.ctx || this.muted) return;
    const ac = this.ctx;
    const t0 = ac.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = type || 'bandpass';
    flt.frequency.value = freq;
    flt.Q.value = q || 1;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  },

  play(name, variant) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'swing':
        this.noise(0.09, 0.10, 900, 1.2, 0, 'highpass');
        break;
      case 'hit_light':
        this.noise(0.07, 0.30, 1700, 0.9);
        this.tone(210, 90, 0.08, 'square', 0.16);
        break;
      case 'hit_heavy':
        this.noise(0.13, 0.42, 900, 0.7);
        this.tone(150, 48, 0.16, 'sawtooth', 0.22);
        break;
      case 'block':
        this.noise(0.08, 0.20, 3200, 2.2);
        this.tone(680, 520, 0.05, 'square', 0.08);
        break;
      case 'jump':
        this.tone(300, 620, 0.10, 'sine', 0.10);
        break;
      case 'land':
        this.noise(0.09, 0.16, 260, 0.8, 0, 'lowpass');
        break;
      case 'cast_ice':
        this.tone(880, 340, 0.22, 'triangle', 0.13);
        this.noise(0.18, 0.12, 4200, 2.0);
        break;
      case 'cast_fire':
        this.noise(0.24, 0.22, 700, 0.6, 0, 'lowpass');
        this.tone(180, 60, 0.22, 'sawtooth', 0.10);
        break;
      case 'super':
        this.tone(140, 900, 0.45, 'sawtooth', 0.16);
        this.noise(0.55, 0.26, 500, 0.5, 0, 'lowpass');
        this.tone(70, 40, 0.7, 'sine', 0.20, 0.05);
        break;
      case 'iron':
        // 铁头撞起手/冲刺：金属被推着走的摩擦声，低频跟着顶起来
        this.noise(0.28, 0.20, 2400, 1.1);
        this.tone(90, 270, 0.26, 'sawtooth', 0.12);
        break;
      case 'super_wind':
        // 超必杀起手：上升的充能音。低频托底 + 一条上滑的方波，
        // 上升音在听觉上等于"要来了"，比任何视觉提示都快被玩家接收。
        this.tone(180, 720, 0.30, 'sawtooth', 0.10);
        this.tone(90, 180, 0.34, 'sine', 0.16);
        this.noise(0.22, 0.10, 1800, 0.8, 0, 'highpass');
        break;
      case 'deny':
        // 按键被拒绝：短促下坠 + 闷响。必须难听 —— 好听会被当成"出招成功"。
        this.tone(320, 150, 0.09, 'square', 0.09);
        this.tone(120, 70, 0.10, 'sine', 0.10, 0.02);
        break;
      case 'iron_hit':
        // 命中：三层高频错开 6~12ms，耳朵听到的是"铛"，不是"咚"。
        // 低频那一层负责体重，没有它金属声会飘成敲钉子。
        this.noise(0.06, 0.34, 5600, 2.6, 0, 'highpass');
        this.tone(1240, 620, 0.20, 'square', 0.15);
        this.tone(1860, 980, 0.16, 'triangle', 0.10, 0.006);
        this.tone(86, 40, 0.24, 'sine', 0.26);
        break;
      case 'ko':
        this.tone(420, 60, 0.75, 'sawtooth', 0.24);
        this.noise(0.5, 0.28, 300, 0.5, 0, 'lowpass');
        break;
      case 'ui_move':
        this.tone(660, null, 0.05, 'square', 0.09);
        break;
      case 'ui_ok':
        this.tone(520, 880, 0.12, 'square', 0.12);
        this.tone(880, 1320, 0.10, 'square', 0.08, 0.08);
        break;
      case 'round':
        this.tone(330, null, 0.16, 'square', 0.13);
        this.tone(440, null, 0.20, 'square', 0.12, 0.14);
        break;
      case 'fight':
        this.tone(520, 1040, 0.28, 'square', 0.16);
        break;
    }
  },
};
