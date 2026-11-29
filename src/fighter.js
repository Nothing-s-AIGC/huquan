'use strict';
/* =========================================================
   fighter.js — 角色实例 / 状态机 / 物理
   状态: idle walk crouch air attack hitstun blockstun knockdown getup ko win intro
   ========================================================= */

class Fighter {
  constructor(game, def, index, x, facing) {
    this.game = game;
    this.def = def;
    this.index = index;

    this.maxHp = def.stats.hp;
    this.hp = this.maxHp;
    this.hpTrail = this.maxHp;   // 血条延迟白条
    this.meter = 0;
    this.maxMeter = 100;

    this.x = x;
    this.y = GROUND_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = facing;
    this.grounded = true;

    this.state = 'intro';
    this.stateT = 0;

    this.move = null;
    this.moveFrame = 0;
    this.hitTargets = new Set();
    this.lastHitFrame = -99;
    this.hitsDone = 0;
    this.canCancel = false;
    this.chainCount = 0;

    this.hitstun = 0;
    this.blockstun = 0;
    this.hitstop = 0;
    this.flash = 0;
    this.invuln = 0;
    this.holdBack = false;
    this.crouching = false;
    this.blocking = false;

    this.comboCount = 0;
    this.comboTimer = 0;
    this.maxCombo = 0;

    this.scaleMul = 1;
    this.animT = Math.random() * 200;
    this.dead = false;
    this.airAtkUsed = false;
    this.superFlashT = 0;
    // 冲刺类招（铁头撞）撞到人之后要立刻被"顶住"。不然判定框宽 115 + 冲刺 137，
    // 人会从对手身上穿过去，画面读起来不是"撞飞"而是"穿模"。
    this.dashStopped = false;
    // 必中锁定：带 catchRange 的招（铁头撞）在起跑那一帧把对手记下来，
    // 之后冲刺不再"冲过头"，而是追到对手身前刹车 —— 这是"100% 命中"的实现方式。
    // 用锁定而不是"每帧重新判距离"，是因为中途改主意会让刹车点抖动，人会一顿一顿地蹭。
    this.lockTarget = null;
    // 出招那一帧的位置。带后撤蓄力（backVx）的招要用它当必中距离的参照点：
    // 后撤是自己造成的位移，不该算进"够不够近"里，否则必中区会被自己的后坐吃掉。
    this.moveStartX = 0;
    this.moveStartOppX = 0;
    this.winT = 0;

    // 跑步：双击前触发，按住方向维持
    this.running = false;
    this.runT = 0;
    this.tapT = 0;          // 双击窗口倒计时
    this.tapDir = 0;        // 上一次单击的方向（双击跑要同方向）
    this.runDir = 0;        // 本次冲刺的方向
    this.lastDirX = 0;      // 上一帧的横向输入（用于识别"按下"边沿）
    this.walkPhase = 0;     // 走过的距离，驱动走路动画帧

    // 朝向：输入驱动 + 战斗锁定
    this.faceLockT = 0;     // 锁定剩余帧，期间方向输入改不了朝向
    this.turnT = 0;         // 转身"甩劲"剩余帧（纯渲染，翻面当帧生效）
    this.jumpG = 0;         // 跳跃专用重力；>0 表示这次腾空是主动跳的

    // 输入缓冲：顿帧/硬直/收招期间按下的键不丢，恢复后立刻兑现
    this.buf = { lp: 0, hp: 0, lk: 0, hk: 0, sp1: 0, sp2: 0, sup: 0 };
    this.hitDir = 1;        // 最近一次受击方向（用于后仰姿态）
    this.jitter = 0;        // 受击抖动帧数
    this.denied = 0;        // 气不足提示帧数
  }

  reset(x, facing) {
    this.hp = this.maxHp;
    this.hpTrail = this.maxHp;
    this.x = x; this.y = GROUND_Y;
    this.vx = 0; this.vy = 0;
    this.facing = facing;
    this.grounded = true;
    this.state = 'intro'; this.stateT = 0;
    this.move = null; this.moveFrame = 0;
    this.hitTargets.clear();
    this.hitstun = this.blockstun = this.hitstop = this.flash = this.invuln = 0;
    this.comboCount = 0; this.comboTimer = 0; this.maxCombo = 0;
    this.dead = false;
    this.canCancel = false;
    this.chainCount = 0;
    this.clearBuf();
    this.jitter = 0;
    this.denied = 0;
    this.running = false; this.runT = 0; this.tapT = 0;
    this.tapDir = 0; this.runDir = 0;
    this.lastDirX = 0; this.walkPhase = 0;
    this.faceLockT = 0; this.turnT = 0; this.jumpG = 0;
    this.lockTarget = null;
    this.dashStopped = false;
  }

  get opponent() { return this.game.other(this); }

  /** 对手在我哪一侧：+1 在右，-1 在左。
   *  指令输入（搓招的"前"）和防御判定（按住"后"）都以它为基准，
   *  这样无论立绘朝哪边，玩家的操作语义都稳定。 */
  get oppDir() {
    const o = this.opponent;
    if (!o) return this.facing;
    return o.x >= this.x ? 1 : -1;
  }

  /** 改朝向：翻面当帧生效，只留 3 帧"甩劲"做视觉过渡（渲染层） */
  setFacing(dir, lock) {
    if (!dir || dir === this.facing) return false;
    this.facing = dir;
    this.turnT = TURN_ANIM;
    // 脚下一点尘：翻面瞬间给个可见的落点，不然正面 chibi 镜像几乎看不出转
    if (this.grounded && this.game && this.game.fx) {
      this.game.fx.dust(this.x - dir * 12, this.y, 2, '#cfdcf0');
    }
    if (lock) this.faceLockT = lock;
    return true;
  }

  /** 自动瞄准：出招 / 格挡 / 受击的瞬间转身面向对手 */
  faceOpponent(lock) {
    if (!AUTO_FACE_OPPONENT) return;
    this.setFacing(this.oppDir, 0);
    this.faceLockT = Math.max(this.faceLockT, lock || TURN_LOCK);
  }

  /** 这些状态下方向输入可以改朝向。
   *  出招的**判定帧**期间必须锁住（否则判定框会甩到另一侧），
   *  但判定结束后的收招期要放开——出完拳按反方向人不理你，就是玩家说的"朝向不灵"。 */
  canSteerFacing() {
    if (this.state === 'attack') {
      const m = this.move;
      return !!m && this.moveFrame >= m.startup + m.active;
    }
    return this.state === 'idle' || this.state === 'walk'
      || this.state === 'crouch' || this.state === 'air';
  }

  /* ---------------- 判定体 ---------------- */
  getHurtBox() {
    if (this.dead) return { x: -9999, y: -9999, w: 0, h: 0 };
    if (!this.grounded) {
      // 空中收腿：底边抬离脚底 AIR_TUCK。不然蹲在半空时受击框还贴着地面，
      // 对手站在原地出拳照样能把你打下来——"跳了个寂寞"。
      return {
        x: this.x - HURT_W / 2, y: this.y - AIR_TUCK - HURT_H_AIR,
        w: HURT_W, h: HURT_H_AIR,
      };
    }
    const h = (this.state === 'crouch' || this.crouching) ? HURT_H_CROUCH : HURT_H_STAND;
    return { x: this.x - HURT_W / 2, y: this.y - h, w: HURT_W, h: h };
  }

  getPushBox() {
    return { x: this.x - PUSH_W / 2, y: this.y - PUSH_H, w: PUSH_W, h: PUSH_H };
  }

  canBlock() {
    if (this.dead) return false;
    if (!this.grounded) return false;
    if (this.state === 'attack' || this.state === 'hitstun' || this.state === 'knockdown'
      || this.state === 'getup' || this.state === 'ko' || this.state === 'win') return false;
    return this.holdBack;
  }

  isInvuln() {
    return this.invuln > 0 || this.state === 'ko' || this.state === 'knockdown' && this.stateT < 6;
  }

  /* ---------------- 输入缓冲 ---------------- */
  pushBuffer(inp) {
    const p = inp && inp.pressed;
    // 硬控状态下缓冲不衰减：玩家在被硬直期间按的键，一恢复就该兑现。
    // 收招(attack)阶段照常衰减，这样连段取消仍然只有短暂窗口。
    const hardLocked = this.hitstop > 0 || this.state === 'hitstun' || this.state === 'blockstun'
      || this.state === 'knockdown' || this.state === 'getup' || this.state === 'ko';
    // 超必杀不吃长缓冲：别的键留 10 帧（167ms）保证连段手感，但空格只留 3 帧。
    // 原因是它烧 100 气、一回合最多两三次，属于重决策。如果按 10 帧缓冲，
    // 玩家在硬直里随手按一下空格，半秒后硬直结束会自动冲出大招 —— 那时他早就忘了
    // 自己按过，画面上是"我没按啊怎么放了"，又是一个"触发很奇怪"。
    for (const k in this.buf) {
      if (p && p[k]) this.buf[k] = k === 'sup' ? SUP_BUFFER : PRESS_BUFFER;
      else if (this.buf[k] > 0 && !hardLocked) this.buf[k]--;
    }
    // 气不足时按键不算白按：给一次明确的否认反馈（HUD 抖动 + 音效），
    // 否则玩家分不清"键没收到"和"条件不够"。
    if (p && p.sup && this.meter < this.maxMeter && this.denied <= 0) {
      this.denied = 48;
      SFX.play('deny');
    }
    if (this.denied > 0) this.denied--;
  }

  /** 把"本帧按下"与"缓冲区里还热着的按下"合并成一个有效按键表 */
  effectivePressed(inp) {
    const raw = (inp && inp.pressed) || {};
    const out = {};
    for (const k in this.buf) out[k] = !!raw[k] || this.buf[k] > 0;
    return out;
  }

  clearBuf() { for (const k in this.buf) this.buf[k] = 0; }

  /* ---------------- 主循环 ---------------- */
  tick(inp) {
    this.animT++;

    // 先收输入：顿帧/硬直期间按下的键必须留住，否则玩家会觉得"按键没反应"
    this.pushBuffer(inp);
    // 防御方向也要在顿帧里持续采样，否则被压制的瞬间松开/按下"后"会判定错
    // "后" = 远离对手的方向，和立绘朝哪边无关（否则改成输入朝向后就永远防不住了）
    if (inp) this.holdBack = inp.x !== 0 && inp.x === -this.oppDir;

    // ---- 朝向：玩家按左就朝左，按右就朝右，按下当帧生效 ----
    if (this.turnT > 0) this.turnT--;
    if (this.faceLockT > 0) this.faceLockT--;
    else if (inp && inp.x !== 0 && this.canSteerFacing()) this.setFacing(inp.x, 0);

    // 血条延迟条
    if (this.hpTrail > this.hp) this.hpTrail = Math.max(this.hp, this.hpTrail - this.maxHp * 0.006);

    // 白闪要在顿帧里照样衰减，否则角色会在整个顿帧期间糊成一片白
    if (this.flash > 0) this.flash--;
    if (this.hitstop > 0) { this.hitstop--; return; }
    if (this.invuln > 0) this.invuln--;
    if (this.jitter > 0) this.jitter--;
    if (this.comboTimer > 0) {
      this.comboTimer--;
      if (this.comboTimer === 0) this.comboCount = 0;
    }
    if (this.superFlashT > 0) this.superFlashT--;
    this.stateT++;


    switch (this.state) {
      case 'attack': this.updateAttack(inp); break;
      case 'hitstun': this.updateHitstun(); break;
      case 'blockstun': this.updateBlockstun(); break;
      case 'knockdown': this.updateKnockdown(); break;
      case 'getup': if (this.stateT > 14) { this.state = 'idle'; this.stateT = 0; } break;
      case 'ko': this.vx *= 0.9; break;
      case 'win': this.vx = 0; break;
      case 'intro': this.vx = 0; break;
      default: this.updateFree(inp); break;
    }

    this.physics();

    // 注意：这里原本有一段"按住后 + 对手出招 → 转身面向对手"的反射。
    // 它会在对手整个出招过程里每帧刷新朝向锁定，玩家按着后退键却转不了身，
    // 体感就是"朝向被抢走了 / 不跟手"。格挡瞬间的转身已经由 takeHit() 负责，
    // 空挥不该动我的朝向，所以整段删掉。

    // 记录本帧方向输入，供下一帧识别"按下"边沿（双击跑）
    if (inp) this.lastDirX = inp.x;
  }

  /* ---------------- 自由态（可以行动） ---------------- */
  updateFree(inp) {
    this.crouching = this.grounded && inp.y > 0 && this.vy >= 0;

    if (this.grounded) {
      // 出招优先级最高
      const m = this.pickMove(inp);
      if (m && this.startMove(m)) return;

      if (inp.y < 0) { this.jump(inp.x); return; }

      if (this.crouching) {
        this.state = 'crouch';
        this.vx *= 0.28;
        return;
      }

      // ---- 双击"前" = 起跑 ----
      // 第一次按下开 14 帧窗口（约 230ms），窗口内同方向再点一次就起跑。
      // 用 lastDirX 判边沿，所以按住不放不会误触发；后退方向不给冲刺，
      // 否则玩家可以一路跑着逃，近战角色永远追不上。
      if (inp.x !== 0 && this.lastDirX !== inp.x) {
        if (this.tapT > 0 && this.tapDir === inp.x && inp.x === this.oppDir) this.startRun(inp.x);
        this.tapT = 14;
        this.tapDir = inp.x;
      }
      if (this.tapT > 0) this.tapT--;
      if (inp.x === 0 || inp.x !== this.runDir) this.running = false;   // 松手/改向就收步

      if (inp.x !== 0) {
        // 朝对手走=前进速，背对对手走=后退速（后退天然更慢）
        const towardOpp = inp.x === this.oppDir;
        this.state = 'walk';
        this.blocking = !towardOpp;
        if (this.running && inp.x === this.runDir) {
          // 4 帧内把速度提到跑速，之后一直维持
          this.runT++;
          const target = this.def.stats.runF * inp.x;
          this.vx += (target - this.vx) * 0.5;
        } else {
          this.vx = (towardOpp ? this.def.stats.walkF : this.def.stats.walkB) * inp.x;
        }
      } else {
        this.state = 'idle';
        this.blocking = false;
        // 松键立刻刹车：0.28 每帧，3 帧内基本停住（旧值 0.55 要蹭 9 帧，手感"飘"）
        this.vx *= 0.28;
      }
    } else {
      this.state = 'air';
      this.crouching = false;
      // 空中出招
      const m = this.pickMove(inp);
      if (m && this.startMove(m)) return;
      // 极轻微空中控制
      if (inp.x !== 0) this.vx += inp.x * 22;
      this.vx = clamp(this.vx, -this.def.stats.jumpX * 1.25, this.def.stats.jumpX * 1.25);
    }
  }

  startRun(dir) {
    this.running = true;
    this.runT = 0;
    this.runDir = dir || this.facing;
    this.game.fx.dust(this.x - this.runDir * 14, this.y, 4, '#dfe8f5');
    SFX.play('swing');
  }

  jump(x) {
    const groundY = this.y;
    this.grounded = false;
    this.vy = this.def.stats.jumpV;
    this.vx = x * this.def.stats.jumpX;
    this.state = 'air';
    this.stateT = 0;
    this.airAtkUsed = false;
    // 起跳当帧就抬离地面：否则按 W 之后人物还在地上待一整帧，
    // 读起来是"按了跳但没动"，而且低空挨招的窗口白白多一帧。
    this.y += this.vy / 60;
    // 起跳无敌：看到对手出拳再按跳也来得及脱身（格斗游戏的 prejump 帧）。
    // 只对普通招/必杀有效，投射物照样会打中（isInvuln 在 checkHits 里的用法）。
    this.invuln = Math.max(this.invuln, JUMP_INVULN);
    // 上升段用跳跃专用重力：跳得利落（35 帧落地 vs 原来 46 帧），且不牵动击飞弧线
    this.jumpG = this.def.stats.jumpGravity || this.def.stats.gravity;
    this.game.fx.dust(this.x, groundY, 5, '#dfe8f5');
    SFX.play('jump');
  }

  /* ---------------- 出招 ---------------- */
  pickMove(inp) {
    const P = this.effectivePressed(inp);   // 含输入缓冲，硬直结束后能立刻兑现
    const M = inp.motion;
    const anyAtk = P.lp || P.hp || P.lk || P.hk;
    const mv = this.def.moves;

    // 超必杀只认空格这一个显式按键，**不接受搓招触发**。
    // 以前的写法是 `P.sup || (M.qcf2 && anyAtk)`，问题在于：玩家想搓 ↓↘→ 放普通必杀，
    // 手速或节奏稍慢就会匹配成 ↓↘→↓↘→，于是一发普通必杀的输入直接把 100 气烧光 ——
    // 这就是"触发很奇怪"的来源，玩家根本不知道自己什么时候按了超必杀。
    // 现在搓多了只降级成普通必杀（见 MotionBuffer.poll），想放超必杀必须明确按空格。
    if (P.sup && this.meter >= this.maxMeter) return mv.sup;
    if (P.sp2 || (M.dp && anyAtk)) return mv.sp2;
    if (P.sp1 || (M.qcf && anyAtk)) return mv.sp1;

    if (!this.grounded) {
      if (P.lp || P.lk) return mv.jlp;
      if (P.hp || P.hk) return mv.jhk;
      return null;
    }
    if (this.crouching || inp.y > 0) {
      if (P.lp || P.hp) return mv.c_lp;
      if (P.lk || P.hk) return mv.c_hk;
      return null;
    }
    if (P.lp) return mv.lp;
    if (P.hp) return mv.hp;
    if (P.lk) return mv.lk;
    if (P.hk) return mv.hk;
    return null;
  }

  startMove(m, keepChain) {
    if (!m) return false;
    if (m.meterCost && this.meter < m.meterCost) return false;
    if (m.meterCost) this.meter -= m.meterCost;

    // 出招锁定转身：拳头/腿必须朝向对手，否则判定框全落在空气里。
    // 锁定时长精确到"判定窗口结束"，不多锁一帧——多锁的部分就是手感上的迟钝。
    this.faceOpponent(Math.max(2, m.startup + m.active - 1));

    const prevChain = this.chainCount;
    this.state = 'attack';
    this.stateT = 0;
    this.move = m;
    this.moveFrame = 0;
    this.hitTargets.clear();
    this.lastHitFrame = -99;
    this.hitsDone = 0;
    this.canCancel = false;
    this.chainCount = keepChain ? prevChain + 1 : 0;
    this.crouching = !!m.crouch;
    this.dashStopped = false;   // 新一招重新允许冲刺（命中刹停只对当次有效）
    this.lockTarget = null;     // 必中锁定只对当次有效，不能带到下一招
    this.moveStartX = this.x;   // 后撤蓄力的距离参照点（见 updateAttack 的 catchRange）
    this.moveStartOppX = this.opponent ? this.opponent.x : this.x;
    this.clearBuf();     // 缓冲区的按键已被这次出招消费掉

    // 起手初速。带 vxFrom 的招（蓄力后爆发，如铁头撞）起手要站住不动，
    // 速度由 updateAttack 在 vxFrom 那一帧才给 —— 否则 22 帧蓄力会先冲出去撞空。
    if (this.grounded) this.vx = (m.vx && m.vxFrom === undefined) ? m.vx * this.facing : 0;
    else if (m.vx) this.vx = m.vx * this.facing;
    if (m.vy) { this.vy = m.vy; this.grounded = false; this.jumpG = 0; }
    if (m.isSuper) {
      this.superFlashT = 34;
      this.game.onSuperStart(this, m);
    }
    SFX.play(m.sfx || 'swing');
    return true;
  }

  updateAttack(inp) {
    const m = this.move;
    if (!m) { this.state = 'idle'; return; }
    this.moveFrame++;

    // 冲刺窗口：vxFrom / vxTo 都在的招只在 [vxFrom, vxTo] 这段里维持冲刺速度，
    // 其余帧按摩擦减速。给"蓄力 → 爆发 → 滑停"这种节奏用，普通招没这两个字段，
    // dashOn 恒为 true，行为和原来一模一样。
    // 锁定了对手就无视 vxTo 一直冲：对手在 300px 内全力后撤时，
    // 只按固定 16 帧冲到底会被他跑出判定（820 vs 282，算下来差 20~30px），
    // 那样"必中区"里就有一条缝 —— 必中技最忌讳的就是"大部分时候中"。
    const chasing = !!this.lockTarget;
    const dashOn = (m.vxFrom === undefined
      || (this.moveFrame >= m.vxFrom
        && (chasing || this.moveFrame <= (m.vxTo === undefined ? 1e9 : m.vxTo))))
      && !this.dashStopped;   // 撞到人就被顶住，不再往前穿
    if (m.vxHold && dashOn) this.vx = m.vx * this.facing;
    else if (this.grounded) this.vx *= 0.84;

    /* ---- 后坐蓄力（backVx）：爆发前的反向一拍 ----
       为什么爆发前要先往后动：这是"预备动作"（anticipation），动画十二原则里最影响
       力量感的一条。正向速度直接拉到 820，画面上只是"这个人突然变快了"；先退后冲，
       才有"把力量攒起来再甩出去"的读法。
       衰减用 0.80 而不是恒定速度：恒定速度读起来是"被什么东西拖走"，打滑衰减才是
       "脚底扒不住雪地"——这正是钢板这种重装角色该有的样子。 */
    const backing = m.backVx !== undefined
      && this.moveFrame >= m.backFrom && this.moveFrame <= m.backTo;
    if (backing) {
      // 速度按帧号**算出来**而不是逐帧乘衰减：上面那行 `vx *= 0.84`（地面摩擦）
      // 已经先跑了一次，再叠一道 0.80 就变成每帧 0.672 —— 后退距离会从 57px 掉到 35px，
      // 肉眼几乎看不出来。用 pow 直接定值，物理参数怎么改都不会串。
      this.vx = -m.backVx * this.facing * Math.pow(0.80, this.moveFrame - m.backFrom);
      if (this.moveFrame === m.backFrom) {
        if (this.game && this.game.fx) {
          this.game.fx.dust(this.x + this.facing * 12, this.y, 6, '#dfe8f5');
        }
      } else if (this.moveFrame % 3 === 0 && this.game && this.game.fx) {
        // 后撤全程脚底在蹭：每 3 帧一小撮。只在起点撒一次的话，
        // 中间 8 帧是"人自己飘着退"，一眼假。
        this.game.fx.dust(this.x - this.facing * 6, this.y, 2, '#dfe8f5');
      }
    } else if (m.backVx !== undefined && this.moveFrame === m.backTo + 1) {
      // 急停：vx 硬归零，不留惯性。顿点这几帧的"静止"是整套动作的支点 ——
      // 一直顺着滑下去就变成后跳了，会被读成逃跑而不是蓄力。
      // 刹车那一帧在脚下炸一撮雪：光"停住"还不够，得让人看出是被自己踩住的。
      this.vx = 0;
      if (this.game && this.game.fx) this.game.fx.dust(this.x - this.facing * 10, this.y, 7, '#e8f1ff');
    }

    // 爆发帧：后坐 → 急停 → 冲，最后一拍必须有反馈。
    // 少了这一下，三个动作会连成一坨"后退然后滑走"，读不出"蹬地弹出去"。
    // 镜头在这一帧再推一次（1.09 > 起手的 1.06）：起手推近是"这事大了"，
    // 蹬地推近是"他来了"—— 两次推近落在同一段动画的两端，尺度感是叠出来的。
    if (m.backVx !== undefined && this.moveFrame === m.vxFrom && this.game) {
      this.game.shake(8, 14);
      if (this.game.zoomPunch) {
        this.game.zoomPunch(m.burstZoom || 1.09, 12, this.x + this.facing * 48, GROUND_Y - 130);
      }
      if (this.game.fx) this.game.fx.dust(this.x - this.facing * 16, this.y, 9, '#eaf2ff');
      SFX.play('swing');
    }

    /* ---- 必中区（catchRange）：100% 命中是这么来的，不是靠把判定框画大 ----
       1) 起跑那一帧判一次距离，在范围内就锁定对手 —— 注意判的时机仍是起跑帧，
          不是按下的那一帧：这 14 帧里对手还能打断你，读招窗口没被吃掉。
          但**距离用"按下那一刻"的双方位置算**（moveStartX / moveStartOppX）。
          为什么不能用当前位置：后撤蓄力会自己退开 57px，用当前位置判，必中区就被
          自己的后坐悄悄缩成 243px —— 玩家会说"我明明够近却没中"，这正是要避免的。
          对手在蓄力期后退的距离同理不计，代价是这 14 帧从"跑掉窗口"变成"惩罚窗口"：
          想破解只能在起手时打中他（正面收益），靠走出去躲不掉（负面收益没有了）。
          对一个 200 伤、不可防御、冷却 100 气的超必杀，这样定反而更好读 ——
          玩家学得会"够近就按"，学不会"他退了 40px 所以我空了"。
       2) 锁定之后，冲到他身前 58px 就刹车，不再往前冲过头。
          只刹不回拉：已经贴过头的距离把角色往回拽，画面会"跳"一下。
          58 这个数字不是随手写的：判定框前缘从 x+19 到 x+113，
          停在对手前 58px 时判定框横跨对面中心两侧，怎么都不会漏。 */
    if (m.catchRange && this.moveFrame === m.vxFrom) {
      const opp = this.opponent;
      if (opp && !opp.dead) {
        const refX = m.backVx !== undefined ? this.moveStartX : this.x;
        const refOppX = m.backVx !== undefined ? this.moveStartOppX : opp.x;
        const gap = (refOppX - refX) * this.facing;
        if (gap > -20 && gap <= m.catchRange) this.lockTarget = opp;
      }
    }
    if (this.lockTarget && !this.dashStopped && this.moveFrame >= m.startup) {
      const stop = this.lockTarget.x - this.facing * 58;
      if ((this.facing > 0 && this.x >= stop) || (this.facing < 0 && this.x <= stop)) {
        this.dashStopped = true;
        this.vx = 0;
      }
    }

    // 投射物生成
    if (m.projectile && this.moveFrame === m.startup) {
      this.game.spawnProjectile(this, m);
    }

    // 蓄力段持续聚气：每 3 帧一点，从身体四周往中心收。
    // 铁头撞的蓄力有 17 帧（283ms），这段时间如果画面上只有一个蹲着的静态图，
    // 玩家读到的不是"在憋大招"，而是"卡住了 / 掉帧了"。
    if (m.pose === 'headbutt' && this.moveFrame < m.startup
      && this.moveFrame % 3 === 0 && this.game && this.game.fx) {
      this.game.fx.chargeWisp(this.x + this.facing * 8, this.y - 96, this.def.palette.fx);
    }

    // 连段取消判定（命中后可接更重的招 / 必杀）
    if (this.canCancel && this.moveFrame > m.startup - 1) {
      const nxt = this.pickMove(inp);
      if (nxt && nxt !== m) {
        const cur = m.rank, nn = nxt.rank;
        const legal = nn >= 3 || (nn > cur && this.chainCount < 2);
        if (legal) {
          if (this.startMove(nxt, true)) return;
        }
      }
    }

    const total = m.startup + m.active + m.recovery;
    if (this.moveFrame >= total) this.endMove();
  }

  endMove() {
    this.move = null;
    this.moveFrame = 0;
    this.lockTarget = null;      // 锁定只服务于当次必中技，收招必须解掉
    this.crouching = false;
    this.state = this.grounded ? 'idle' : 'air';
    this.stateT = 0;
  }

  /* ---------------- 受创 ---------------- */
  updateHitstun() {
    this.vx *= 0.88;
    if (this.hitstun > 0) this.hitstun--;
    if (this.hitstun <= 0) {
      this.state = this.grounded ? 'idle' : 'air';
      this.stateT = 0;
      if (!this.grounded) this.vx *= 0.7;
    }
  }

  updateBlockstun() {
    this.vx *= 0.82;
    if (this.blockstun > 0) this.blockstun--;
    if (this.blockstun <= 0) {
      this.state = this.grounded ? 'idle' : 'air';
      this.stateT = 0;
    }
  }

  updateKnockdown() {
    this.vx *= 0.86;
    if (this.grounded && this.stateT > 34) {
      this.state = 'getup';
      this.stateT = 0;
      this.invuln = 16;
    }
  }

  /* ---------------- 物理 ---------------- */
  physics() {
    this.x += this.vx / 60;
    // 累积走过的距离，弹跳步按距离算步频（走得快步子自然就密，脚不打滑）
    const prevPhase = this.walkPhase;
    this.walkPhase += Math.abs(this.vx) / 60;

    // 每次跨过一步的边界 = 落地瞬间 → 脚下扬尘
    if (this.grounded && Math.abs(this.vx) > 90) {
      // 冲刺窗口类的招（铁头撞）速度是走路的 3 倍多，套 WALK_STRIDE 会变成
      // 每秒 8 步的高频抖动；换长步幅才是"低头小跑撞过去"的步点。
      const dashMv = this.state === 'attack' && this.move && this.move.vxFrom !== undefined;
      const stride = dashMv ? DASH_STRIDE : (this.running ? RUN_STRIDE : WALK_STRIDE);
      if (Math.floor(this.walkPhase / stride) !== Math.floor(prevPhase / stride)) {
        this.game.fx.dust(this.x - sgn(this.vx) * 15, this.y, this.running || dashMv ? 4 : 2,
          this.running || dashMv ? '#e8eff8' : '#d6e2f0');
      }
    }
    if (!this.grounded) {
      // 跳跃用专用重力（上升/下落都更利落）；被击飞仍用 gravity，浮空连段的弧线不变。
      const gv = this.jumpG > 0 ? this.jumpG : this.def.stats.gravity;
      this.vy += gv / 60;
      this.y += this.vy / 60;

      // 击飞拖尾：横向速度大的浮空受击才留残影。
      // 阈值 380 卡在"重击击飞"和"普攻顶退"之间 —— 普通击退不该拖尾，
      // 拖了会让画面变脏；但撞飞（660）必须拖，不拖的话对手就是"瞬移过去"，
      // 玩家读不到"飞出去了多远"，那一下的分量就散了。
      if (this.state === 'hitstun' && Math.abs(this.vx) > 380 && this.animT % 2 === 0
        && this.game && this.game.fx) {
        this.game.fx.trail(this.x, this.y - 90, null, this.def.palette.fx);
      }

      if (this.y >= GROUND_Y) {
        this.y = GROUND_Y;
        const impact = this.vy;
        this.vy = 0;
        this.jumpG = 0;
        // 必须先置回 grounded 再进 onLand —— 旧代码漏了这一步，
        // 导致跳一次之后永远算"在空中"：走不动、不能防、地面招全失效。
        this.grounded = true;
        this.onLand(impact);
      }
    } else {
      this.y = GROUND_Y;
    }
    this.x = clamp(this.x, STAGE_L, STAGE_R);
  }

  onLand(impact) {
    if (!this.grounded) return;
    if (impact > 420) this.game.fx.dust(this.x, this.y, 6, '#e6eef8');
    if (impact > 420) SFX.play('land');

    if (this.state === 'attack') {
      this.endMove();
    } else if (this.state === 'hitstun') {
      // 空中受创落地 → 小幅度弹地后进入倒地
      if (this.hitstun > 0 && impact > 600) {
        this.state = 'knockdown';
        this.stateT = 0;
        this.vx *= 0.4;
      }
    } else if (this.state === 'knockdown') {
      this.vx = 0;
    } else if (this.state === 'ko') {
      this.vx *= 0.5;
    } else if (this.state === 'air') {
      this.state = 'idle';
    }
  }

  /* ---------------- 结算接口（由 Game 调用） ---------------- */
  takeHit(move, blocked, from) {
    const dmgRaw = move.damage;
    this.hitDir = from.facing;
    this.jumpG = 0;          // 被打之后回归普通受击框（不再收腿）
    // 挨打/格挡时转身面向攻击者：受击后仰和格挡姿势才不会朝向反方向
    this.faceOpponent(14);
    if (blocked) {
      const chip = Math.max(1, Math.round(dmgRaw * 0.12));
      this.hp -= chip;
      this.meter = Math.min(this.maxMeter, this.meter + 4);
      this.blockstun = move.blockstun;
      this.state = 'blockstun';
      this.stateT = 0;
      this.hitstop = Math.max(this.hitstop, Math.round(move.hitstop * 0.6));
      this.vx = from.facing * 160;
      this.jitter = 3;
      return { dmg: chip, blocked: true };
    }

    const scale = Math.max(0.34, Math.pow(0.88, this.comboCount));
    const dmg = Math.max(1, Math.round(dmgRaw * scale));
    this.hp -= dmg;
    this.meter = Math.min(this.maxMeter, this.meter + 5);
    this.comboCount++;
    this.maxCombo = Math.max(this.maxCombo, this.comboCount);
    this.comboTimer = 96;
    this.hitstun = move.hitstun;
    this.flash = 6;
    this.jitter = 5;
    // 击退：默认按"是否浮空"给 90 / 230。单发重击（铁头撞）自带 knockback，
    // 数值直接覆盖 —— 单次命中的全部推力都要在这一下给足，不然"撞飞"读不出来。
    this.vx = from.facing * (move.knockback || (move.launch ? 90 : 230));
    if (move.launch) {
      this.vy = move.launch;
      this.grounded = false;
      this.state = 'hitstun';
    } else if (move.knockdown) {
      this.vy = -340;
      this.grounded = false;
      this.state = 'knockdown';
    } else {
      this.state = 'hitstun';
    }
    this.stateT = 0;
    this.move = null;
    this.hitstop = Math.max(this.hitstop, move.hitstop);
    return { dmg: dmg, blocked: false };
  }
}
