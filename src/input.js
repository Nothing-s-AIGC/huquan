'use strict';
/* =========================================================
   input.js — 输入抽象层
   P1: A/D 移动  W 跳  S 蹲
       J 轻拳  K 重拳  U 轻脚  I 重脚
       L 必杀A  ; 必杀B  Space 超必杀
   指令输入（Motion）：↓↘→ / →↓↘ / ↓↘→↓↘→
   数字键位记法（小键盘）：5中立 6前 4后 2下 8上 3下前 1下后 9上前 7上后
   ========================================================= */

const KEYMAP = {
  KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down',
  KeyJ: 'lp', KeyK: 'hp', KeyU: 'lk', KeyI: 'hk',
  KeyL: 'sp1', Semicolon: 'sp2', Space: 'sup',
  Enter: 'confirm', Escape: 'pause', Tab: 'help', KeyR: 'restart',
  // KeyB: 'records',   // 战绩榜入口暂时关闭（标题页提示也一起去掉了）。要恢复：取消本行注释、把标题页那行提示加回来即可。
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
};

/* 屏幕上回显用的短标签：让玩家一眼看出"按键到底有没有被游戏收到" */
const KEY_LABEL = {
  left: '←', right: '→', up: '↑', down: '↓',
  lp: 'J', hp: 'K', lk: 'U', hk: 'I',
  sp1: 'L', sp2: ';', sup: 'SP',
  confirm: '⏎', pause: 'Esc', help: 'Tab', restart: 'R', records: 'B',
};

class InputManager {
  constructor() {
    this.down = Object.create(null);
    this.pressed = Object.create(null);
    this._pending = Object.create(null);
    this._firstGesture = false;
    this.onFirstGesture = null;
    this.echo = [];          // 最近按下的键，HUD 回显用
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', (e) => {
      // 中文输入法激活时 keydown 会被 IME 吃掉（key=Process），此时不处理
      if (e.isComposing || e.keyCode === 229) return;
      if (!this._firstGesture) { this._firstGesture = true; if (this.onFirstGesture) this.onFirstGesture(); }
      const a = KEYMAP[e.code];
      if (!a) return;
      if (['Space', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.code) >= 0) e.preventDefault();
      if (!this.down[a]) {
        this._pending[a] = true;
        this.echo.push({ label: KEY_LABEL[a] || a, t: 40, max: 40 });
        if (this.echo.length > 6) this.echo.shift();
      }
      this.down[a] = true;
    });
    window.addEventListener('keyup', (e) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      this.down[a] = false;
    });
    window.addEventListener('blur', () => {
      for (const k in this.down) this.down[k] = false;
    });
  }

  /** 每个逻辑帧调用一次，把边沿事件翻上来 */
  tick() {
    this.pressed = this._pending;
    this._pending = Object.create(null);
    for (let i = this.echo.length - 1; i >= 0; i--) {
      this.echo[i].t--;
      if (this.echo[i].t <= 0) this.echo.splice(i, 1);
    }
  }
}

/* ---------------- 指令输入缓冲 ---------------- */

class MotionBuffer {
  constructor() {
    this.hist = [];        // 方向历史（去重连续值）
    // 指令搓完之后的"有效帧"倒计时。用倒计时窗口而不是上升沿判定 ——
    // 上升沿要求按键必须卡在最后一个方向的那一帧，玩家慢一帧就全白搓，
    // 这是"必杀技时灵时不灵"最常见的原因。
    this.qcfT = 0;
    this.dpT = 0;
    this.qcf2T = 0;
    this.WINDOW = 7;       // 约 120ms
  }

  push(num) {
    if (this.hist.length === 0 || this.hist[this.hist.length - 1] !== num) {
      this.hist.push(num);
      if (this.hist.length > 40) this.hist.shift();
    }
  }

  /** 在最近 window 帧内，按下标顺序匹配 pattern（允许中间插入无关方向） */
  _match(pattern, window, recency) {
    const h = this.hist, n = h.length;
    if (n === 0) return false;
    const last = pattern[pattern.length - 1];
    let end = -1;
    const from = Math.max(0, n - (recency || 8));
    for (let i = n - 1; i >= from; i--) {
      if (h[i] === last) { end = i; break; }
    }
    if (end < 0) return false;
    let pi = pattern.length - 2;
    const lo = Math.max(0, end - window);
    for (let i = end - 1; i >= lo && pi >= 0; i--) {
      if (h[i] === pattern[pi]) pi--;
    }
    return pi < 0;
  }

  /** 返回当前仍有效的指令（倒计时内都算"搓出来了"） */
  poll() {
    const W = this.WINDOW;
    if (this._match([2, 3, 6, 2, 3, 6], 34, 7)) this.qcf2T = W + 2;
    else if (this.qcf2T > 0) this.qcf2T--;
    if (this._match([2, 3, 6], 14, 7)) this.qcfT = W;
    else if (this.qcfT > 0) this.qcfT--;
    if (this._match([6, 2, 3], 16, 7)) this.dpT = W;
    else if (this.dpT > 0) this.dpT--;
    // 超必杀指令已经覆盖了普通必杀：qcf2 有效期间不再同时报 qcf，
    // 否则 pickMove 的优先级判断会被两个同时为真的指令搅乱。
    //
    // 但超必杀本身不再吃搓招（见 fighter.pickMove）—— 只认空格。
    // 所以这里把 qcf2 也当成 qcf 报出去：玩家想搓 ↓↘→ 结果手快了搓成 ↓↘→↓↘→，
    // 降级成普通必杀，而不是把 100 气烧光。指令本身仍然被识别（qcf2 标记保留），
    // 只是不再有"越级"的效果。
    const qcf2 = this.qcf2T > 0;
    return { qcf: this.qcfT > 0 || qcf2, dp: this.dpT > 0, qcf2: qcf2 };
  }

  reset() { this.hist.length = 0; this.qcfT = this.dpT = this.qcf2T = 0; }
}

/* ---------------- 玩家控制器 ---------------- */

class PlayerController {
  constructor(input) {
    this.im = input;
    this.mb = new MotionBuffer();
    this.empty = { lp: false, hp: false, lk: false, hk: false, sp1: false, sp2: false, sup: false };
  }

  /** fwdDir = "前"的基准方向。
   *  这里传的是【对手所在方向】，不是立绘朝向——立绘朝向由方向键决定、
   *  原地就能翻面，用立绘朝向当基准会让同一套 ↓↘→ 时灵时不灵。 */
  sample(fwdDir) {
    const im = this.im;
    const x = (im.down.right ? 1 : 0) - (im.down.left ? 1 : 0);
    const y = (im.down.down ? 1 : 0) - (im.down.up ? 1 : 0);
    const fwd = x * fwdDir;
    const h = fwd > 0 ? 6 : fwd < 0 ? 4 : 5;
    let num;
    if (y === 0) num = h;
    else if (y > 0) num = h === 5 ? 2 : h === 6 ? 3 : 1;
    else num = h === 5 ? 8 : h === 6 ? 9 : 7;
    this.mb.push(num);

    const p = im.pressed;
    return {
      x: x, y: y,
      pressed: {
        lp: !!p.lp, hp: !!p.hp, lk: !!p.lk, hk: !!p.hk,
        sp1: !!p.sp1, sp2: !!p.sp2, sup: !!p.sup,
      },
      motion: this.mb.poll(),
    };
  }

  reset() { this.mb.reset(); }
}

function emptyIntent() {
  return {
    x: 0, y: 0,
    pressed: { lp: false, hp: false, lk: false, hk: false, sp1: false, sp2: false, sup: false },
    motion: { qcf: false, dp: false, qcf2: false },
  };
}
