'use strict';
/* =========================================================
   game.js — 主循环 / 场景流程 / 打击结算 / 投射物
   固定 60Hz 逻辑 + 累加器；渲染每帧一次
   ========================================================= */

/* ---------------- 投射物 ---------------- */
class Projectile {
  constructor(game, owner, move, scene) {
    const cfg = move.projectile;
    this.game = game;
    this.scene = scene;
    this.owner = owner;
    this.move = move;
    this.cfg = cfg;
    this.facing = owner.facing;
    // 出膛点对齐"前手那颗球"（见 sprites.js 的 CAST_ORB），
    // 否则弹道会从胸口正中间冒出来，和抬手位置对不上
    this.x = owner.x + owner.facing * 58;
    this.y = owner.y - 96;
    this.vx = cfg.speed * owner.facing;
    this.life = cfg.life || 100;
    this.t = 0;
    this.dead = false;
    this.elem = cfg.elem || owner.def.element;
    this.dmg = cfg.damage;
    this.color = owner.def.palette.fx;
    this.color2 = owner.def.palette.fx2;
    this.box = { x: 0, y: 0, w: 48, h: 48 };
    this.sync();
  }

  sync() {
    this.box.x = this.x - 24;
    this.box.y = this.y - 24;
    this.box.w = 48;
    this.box.h = 48;
  }

  update() {
    this.t++;
    this.x += this.vx / 60;
    this.sync();
    if (this.t > this.life || this.x < -80 || this.x > VIEW_W + 80) { this.dead = true; return; }

    this.game.fx.trail(this.x - this.facing * 10, this.y + rand(-8, 8), this.elem);

    const o = this.game.other(this.owner);
    if (o.dead) { this.dead = true; return; }
    if (aabb(this.box, o.getHurtBox())) {
      const mv = {
        damage: this.dmg, hitstun: 18, blockstun: 11, hitstop: 7,
        low: false, overhead: false, launch: 0, knockdown: false,
        fx: this.elem, color: this.color, isSuper: false,
      };
      this.scene.applyHit(this.owner, o, mv, { x: this.x, y: this.y }, true);
      this.dead = true;
    }
  }

  draw(ctx) {
    const bob = Math.sin(this.t * 0.25) * 3;
    ctx.save();
    ctx.translate(this.x, this.y + bob);
    // 光晕
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 40);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.35, hexA(this.color, 0.55));
    g.addColorStop(1, hexA(this.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 40, 0, TAU); ctx.fill();

    // 冰锥 / 火球造型
    ctx.rotate(this.t * 0.12 * this.facing);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(12, 0);
    ctx.lineTo(0, 22);
    ctx.lineTo(-12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hexA(this.color, 0.95);
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/* ---------------- 对战场景 ---------------- */
const ROUND_TIME = 99 * 60;

class FightScene {
  constructor(game, p1def, p2def, level) {
    this.game = game;
    this.p1def = p1def;
    this.p2def = p2def;
    this.fighters = [
      new Fighter(game, p1def, 0, 330, 1),
      new Fighter(game, p2def, 1, 630, -1),
    ];
    this.ctrl1 = new PlayerController(game.input);
    this.ctrl2 = new AIController(this.fighters[1], level || 'normal');
    this.round = 1;
    this.wins = [0, 0];
    this.phase = 'intro';
    this.phaseT = 0;
    this.timer = ROUND_TIME;
    this.banner = null;
    this.projectiles = [];
    this.matchWinner = -1;
    this.koDone = false;
    this.showMoves = false;
    this.pushDir = 0;

    // 战绩：fighter.maxCombo 每回合 reset() 都会清零，所以"全场最大连击"必须
    // 在对局层自己累加，不能直接读最后一回合的值。
    this.t0 = game.totalT;
    this.matchMaxCombo = 0;
    this.record = null;          // 结算后 RECORDS.add 的回执（是否破纪录等）
    this.prevBest = 0;           // 开打前的历史最佳连击，用来判断"新纪录"
    RECORDS.best().then((b) => { this.prevBest = b ? b.maxCombo : 0; });

    this.startRound(true);
  }

  other(f) { return this.fighters[f.index === 0 ? 1 : 0]; }

  startRound(first) {
    this.fighters[0].reset(330, 1);
    this.fighters[1].reset(630, -1);
    this.fighters[0].state = 'intro';
    this.fighters[1].state = 'intro';
    this.projectiles.length = 0;
    this.game.fx.clear();
    this.timer = ROUND_TIME;
    this.phase = 'intro';
    this.phaseT = 0;
    this.koDone = false;
    this.ctrl1.reset();
    this.ctrl2.reset();
    this.banner = { text: 'ROUND ' + this.round, sub: '', t: 76, dur: 76, size: 60, color: '#eaf3ff' };
    if (first) SFX.play('round');
  }

  /* ---------------- update ---------------- */
  update() {
    const g = this.game;
    this.phaseT++;
    if (this.banner) { this.banner.t--; if (this.banner.t <= 0) this.banner = null; }

    // Tab 招式表的开关也不在这里 —— 见 Game.update 的 'fight' 分支。
    // 招式表和暂停一样会冻住战斗，开关放在被冻住的函数里就是第二个自锁。

    const locked = this.phase === 'intro' || this.phase === 'ko' || this.phase === 'roundEnd' || this.phase === 'matchEnd';

    // 指令输入以"对手方向"为基准：朝对手=前(6)、背对手=后(4)。
    // 立绘朝向随玩家移动键走，但搓招语义必须稳定，否则同一套 ↓↘→ 会时灵时不灵。
    const i1 = locked ? emptyIntent() : this.ctrl1.sample(this.fighters[0].oppDir);
    const i2 = locked ? emptyIntent() : this.ctrl2.sample();

    this.fighters[0].tick(i1);
    this.fighters[1].tick(i2);

    this.separate();
    this.checkHits();
    this.updateProjectiles();

    // 打击顿帧期间冻结特效，出顿帧再继续播放 —— 这是"肉"的来源
    const frozen = this.fighters[0].hitstop > 0 || this.fighters[1].hitstop > 0;
    if (!frozen) this.game.fx.update();

    // 全场最大连击：只统计玩家（index 0）。回合重置会清掉 fighter.maxCombo，
    // 所以这里逐帧取最大值累加，跨回合不会被抹掉。
    if (this.fighters[0].maxCombo > this.matchMaxCombo) {
      this.matchMaxCombo = this.fighters[0].maxCombo;
    }

    if (this.phase === 'fight') {
      this.timer--;
      if (this.timer <= 0) { this.timer = 0; this.timeUp(); }
    }

    // 阶段推进
    if (this.phase === 'intro') {
      if (this.phaseT === 78) {
        this.banner = { text: 'FIGHT!', sub: '', t: 48, dur: 48, size: 66, color: '#ffd24d' };
        SFX.play('fight');
      }
      if (this.phaseT >= 96) {
        this.phase = 'fight';
        this.phaseT = 0;
        this.fighters[0].state = 'idle';
        this.fighters[1].state = 'idle';
      }
    } else if (this.phase === 'ko') {
      if (this.phaseT >= 132) this.afterKO();
    } else if (this.phase === 'roundEnd') {
      if (this.phaseT >= 110) this.nextRound();
    } else if (this.phase === 'matchEnd') {
      if (g.input.pressed.confirm || g.input.pressed.restart || g.input.pressed.lp) {
        g.toSelect();
      }
    }
    // 暂停的开关不在这里 —— 见 Game.update 的 'fight' 分支。
    // 写在这里的话，paused=true 之后本函数压根不会被调用，Esc 就再也没人接了。
  }

  separate() {
    const a = this.fighters[0], b = this.fighters[1];
    const pa = a.getPushBox(), pb = b.getPushBox();

    // 纵向也得有重叠才谈得上"撞在一起"。旧代码只比横向，
    // 于是跳到半空照样被推开——人根本越不过对方，只能原地撞墙。
    const vOverlap = Math.min(pa.y + pa.h, pb.y + pb.h) - Math.max(pa.y, pb.y);
    if (vOverlap <= 0) { this.pushDir = 0; return; }

    const overlap = Math.min(pa.x + pa.w, pb.x + pb.w) - Math.max(pa.x, pb.x);
    if (overlap <= 0) { this.pushDir = 0; return; }

    // 用"历史上的左右关系"定方向。两人 x 完全相等时用上一帧的方向，
    // 否则方向会在两帧之间来回翻转，角色会原地抽搐甚至互相穿过。
    let dir = b.x > a.x ? 1 : (b.x < a.x ? -1 : 0);
    if (dir === 0) dir = this.pushDir || (a.facing >= 0 ? 1 : -1);
    this.pushDir = dir;

    // 谁在主动移动谁少让路，避免"推着对方满场跑"
    const aAggr = Math.abs(a.vx) > Math.abs(b.vx) + 10;
    const bAggr = Math.abs(b.vx) > Math.abs(a.vx) + 10;
    let aShare = 0.5;
    if (aAggr && !bAggr) aShare = 0.28;
    else if (bAggr && !aAggr) aShare = 0.72;

    a.x = clamp(a.x - dir * overlap * aShare, STAGE_L, STAGE_R);
    b.x = clamp(b.x + dir * overlap * (1 - aShare), STAGE_L, STAGE_R);

    // 贴到边界时再补一次，防止两人在墙角叠一起
    const pa2 = a.getPushBox(), pb2 = b.getPushBox();
    const ov2 = Math.min(pa2.x + pa2.w, pb2.x + pb2.w) - Math.max(pa2.x, pb2.x);
    if (ov2 > 0 && (a.x <= STAGE_L || a.x >= STAGE_R || b.x <= STAGE_L || b.x >= STAGE_R)) {
      if (a.x <= STAGE_L || a.x >= STAGE_R) b.x = clamp(b.x + dir * ov2, STAGE_L, STAGE_R);
      else a.x = clamp(a.x - dir * ov2, STAGE_L, STAGE_R);
    }
  }

  updateProjectiles() {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.update();
      if (p.dead) this.projectiles.splice(i, 1);
    }
  }

  checkHits() {
    for (let i = 0; i < 2; i++) {
      const atk = this.fighters[i];
      if (atk.state !== 'attack' || !atk.move) continue;
      const m = atk.move;
      if (!m.hitboxes || m.hitboxes.length === 0) continue;
      // 判定窗口精确到 [startup, startup+active)：moveFrame 从 1 开始计
      if (atk.moveFrame < m.startup || atk.moveFrame >= m.startup + m.active) continue;

      const def = this.other(atk);
      if (def.dead || def.state === 'ko') continue;

      // 多段判定节流
      if (m.hits > 1) {
        if (atk.moveFrame - atk.lastHitFrame < Math.max(1, m.hitEvery)) continue;
      } else if (atk.hitTargets.has(def)) {
        continue;
      }

      for (const b of m.hitboxes) {
        const wb = worldBox(atk, b);
        const hurt = def.getHurtBox();
        if (aabb(wb, hurt)) {
          const hx = (Math.max(wb.x, hurt.x) + Math.min(wb.x + wb.w, hurt.x + hurt.w)) / 2;
          const hy = (Math.max(wb.y, hurt.y) + Math.min(wb.y + wb.h, hurt.y + hurt.h)) / 2;
          this.applyHit(atk, def, m, { x: hx, y: hy }, false);
          break;
        }
      }
    }
  }

  applyHit(atk, def, move, point, isProjectile) {
    if (def.isInvuln() && !isProjectile) return;

    // 防御判定：下段破站防；中段(overhead)破蹲防
    // unblockable（铁头撞）：必中技不吃防御。这招的反制轴是**距离**，不是防御 ——
    // 如果还能被挡，AI 有 60% 概率在防，玩家打满气按一发只看到 GUARD 和 24 点削血，
    // 体感就是"又没打中"。必中 + 不可防 + 300px 外完全落空，才是可读、可反制的一条线。
    let blocked = def.canBlock() && !move.unblockable;
    if (blocked && move.low && !def.crouching) blocked = false;
    if (blocked && move.overhead && def.crouching) blocked = false;

    const res = def.takeHit(move, blocked, atk);

    if (!isProjectile) {
      atk.canCancel = true;
      atk.hitTargets.add(def);
      atk.lastHitFrame = atk.moveFrame;
      atk.hitsDone++;
      atk.meter = Math.min(atk.maxMeter, atk.meter + (blocked ? move.meterGain * 0.4 : move.meterGain));
      if (move.impact === 'iron' && !blocked) {
        // 撞到人的瞬间自己被顶住：冲刺动量交给对手，自己吃一股反作用力往回弹一小步。
        // 少了这一下，115 宽的判定 + 137 的冲刺会让人从对手身上直接穿过去。
        atk.dashStopped = true;
        atk.vx = -atk.facing * 70;
      }
    }

    const dur = blocked ? 3 : (move.hitstop || 5);
    atk.hitstop = Math.max(atk.hitstop, dur);
    def.hitstop = Math.max(def.hitstop, dur);

    // 特效：受击反馈分四层 —— 火花 / 冲击环 / 伤害数字 / 震屏，缺一层就会觉得"打上去没感觉"
    const power = clamp(move.damage / 110, 0.35, 1.3);
    const elemColor = move.fx === 'ice' ? '#a8e6ff' : (move.fx === 'fire' ? '#ffb066' : '#ffe8b0');
    if (blocked) {
      this.game.fx.blockSpark(point.x, point.y, atk.facing, move.fx);
      this.game.fx.floatText(point.x, point.y - 26, 'GUARD', '#cfe6ff', 14);
      SFX.play('block');
      this.game.shake(2, 6);
    } else {
      this.game.fx.impact(point.x, point.y, atk.facing, move.fx, power);
      this.game.fx.floatText(def.x + rand(-10, 10), def.y - 178, String(res.dmg), elemColor, 18 + Math.round(power * 10));
      if (move.impact === 'iron') {
        // 铁头撞：单发命中，没有"后续几段"帮你维持打击感，所有反馈都得压在这一下。
        // 旧版只有 burst + flash(0.62, 9) + shake(15, 26)，数值不小但读起来是
        // "闪了一下、晃了一下"—— 因为缺了尺度层：震屏只表达"手上有力"，
        // 表达不了"这一下有多大"。所以补了三件：镜头推近（尺度）、
        // 三层大冲击环（占屏面积）、白剪影延长（受击者被"打白"了 11 帧）。
        this.game.fx.superImpact(point.x, point.y, atk.facing, '#ffe6a0');
        // "铛！"要挪开：它原来和伤害数字都在 point.y - 54 附近，两个数叠在一起，
        // 玩家看到的是"200 铛"一团糊字。挪到命中点上方 100px，字号 24。
        this.game.fx.floatText(point.x, point.y - 104, '铛！', '#ffeaa0', 24);
        // 白闪 0.78 会让整屏白成一片、角色都看不见 —— 那不是"打击感"，是闪光弹。
        // 0.32 / 6 帧刚好读到"这一下亮了"，还留得住画面（0.4 时天空已经被压成白色）。
        this.game.flash(0.32, 6);
        this.game.shake(24, 30);
        this.game.zoomPunch(1.1, 16, point.x, point.y);
        def.flash = Math.max(def.flash, 11);
        SFX.play('iron_hit');
      } else {
        SFX.play(power > 0.75 ? 'hit_heavy' : 'hit_light');
        this.game.shake(3 + power * 6, 10 + power * 9);
        if (move.isSuper) {
          this.game.flash(0.55, 8);
          this.game.shake(9, 20);
        }
      }
    }

    // KO
    if (def.hp <= 0 && !def.dead) this.onKO(def);
  }

  onKO(loser) {
    loser.hp = 0;
    loser.dead = true;
    loser.state = 'ko';
    loser.stateT = 0;
    loser.grounded = false;
    loser.vy = -430;
    loser.vx = (loser.x < this.other(loser).x ? -1 : 1) * 230;
    loser.move = null;
    loser.comboCount = 0;

    this.phase = 'ko';
    this.phaseT = 0;
    this.game.slowmo = 46;
    this.game.shake(10, 28);
    this.game.flash(0.8, 14);
    this.game.fx.burst(loser.x, loser.y - 70, loser.def.palette.fx, 26, 1.3);
    this.banner = { text: 'K.O.', sub: '', t: 96, dur: 96, size: 84, color: '#ffd24d' };
    SFX.play('ko');
  }

  afterKO() {
    const loserIdx = this.fighters[0].dead ? 0 : 1;
    const winnerIdx = loserIdx === 0 ? 1 : 0;
    this.finishRound(winnerIdx, 'K.O.');
  }

  timeUp() {
    const a = this.fighters[0].hp / this.fighters[0].maxHp;
    const b = this.fighters[1].hp / this.fighters[1].maxHp;
    this.phase = 'ko';
    this.phaseT = 0;
    this.banner = { text: 'TIME UP', sub: '', t: 90, dur: 90, size: 66, color: '#eaf3ff' };
    if (Math.abs(a - b) < 0.0001) {
      // 平局：双方都记一分
      this.wins[0]++; this.wins[1]++;
      this.fighters[0].state = 'win'; this.fighters[1].state = 'win';
    } else {
      const w = a > b ? 0 : 1;
      this.fighters[w].state = 'win';
      this.wins[w]++;
    }
    this.phase = 'roundEnd';
    this.phaseT = 0;
  }

  finishRound(winnerIdx, reason) {
    this.wins[winnerIdx]++;
    const w = this.fighters[winnerIdx];
    if (!w.dead) { w.state = 'win'; w.stateT = 0; }
    this.phase = 'roundEnd';
    this.phaseT = 0;
    this.banner = {
      text: this.p1def.name + '  vs  ' + this.p2def.name,
      sub: reason + ' · ' + this.fighters[winnerIdx].def.name + ' 得点',
      t: 100, dur: 100, size: 34, color: '#eaf3ff',
    };
  }

  nextRound() {
    if (this.wins[0] >= 2 || this.wins[1] >= 2) {
      const w = this.wins[0] >= 2 ? 0 : 1;
      this.matchWinner = w;
      this.phase = 'matchEnd';
      this.phaseT = 0;
      this.banner = null;
      SFX.play('round');
      this.saveRecord(w);
      return;
    }
    this.round++;
    this.startRound(false);
  }

  /* 打完一场就存档。写失败（隐私模式/配额满）不打断结算 —— 结算页照样显示，
     只是不带"已保存"字样，这一点在 drawMatchResult 里如实反映。 */
  saveRecord(winnerIdx) {
    const rec = {
      ts: Date.now(),
      charId: this.p1def.id,
      charName: this.p1def.name,
      win: winnerIdx === 0,
      score: [this.wins[0], this.wins[1]],
      maxCombo: this.matchMaxCombo,
      durSec: Math.round((this.game.totalT - this.t0) / 60),
    };
    RECORDS.add(rec).then((res) => { this.record = res; });
  }

  /* ---------------- draw ---------------- */
  draw(ctx) {
    const g = this.game;
    ctx.save();
    // 镜头推近：围绕焦点缩放。zoom 恒 ≥ 1，所以放大只会把画面边缘推出画布，
    // 不会露出空白。缩放放在抖动之外——抖动是"画面在晃"，推近是"镜头在动"，
    // 两者叠在一起会互相抵消，分开叠才有分量。
    if (g.zoom !== 1) {
      ctx.translate(g.zoomX, g.zoomY);
      ctx.scale(g.zoom, g.zoom);
      ctx.translate(-g.zoomX, -g.zoomY);
    }
    ctx.translate(g.shakeX, g.shakeY);

    drawStage(ctx, g.totalT);

    // 暗场压在舞台之上、角色之下：压的是环境，角色本身必须保持亮。
    // 如果压在整个画面之上，读起来是"屏幕变暗/掉线"，而不是"放大招"。
    if (g.dimA > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(4,8,18,' + clamp(g.dimA, 0, 0.72) + ')';
      ctx.fillRect(-160, -160, VIEW_W + 320, VIEW_H + 320);
      ctx.restore();
    }

    for (const p of this.projectiles) p.draw(ctx);

    // 靠后（x 更远）的先画
    const order = this.fighters.slice().sort((a, b) => a.index - b.index);
    for (const f of order) drawFighter(ctx, f, DEBUG_BOXES);

    g.fx.draw(ctx);
    ctx.restore();

    drawHUD(ctx, this);

    if (this.showMoves) drawMoveList(ctx, this);
    if (this.phase === 'matchEnd') drawMatchResult(ctx, this);
    if (g.paused) drawPause(ctx);
  }
}

/* ---------------- 招式表 / 结算 / 暂停 ---------------- */
function drawMoveList(ctx, scene) {
  const def = scene.p1def;
  ctx.save();
  // 不透明填充：招式表是逐行读的，背后 60px 的 ROUND 大字即使只剩 2.5% 透光也会干扰阅读
  ctx.fillStyle = '#080e1c';
  roundRect(ctx, VIEW_W / 2 - 250, 96, 500, 394, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,240,0.4)';
  ctx.lineWidth = 1.6; ctx.stroke();

  drawText(ctx, def.name + ' · 招式表', VIEW_W / 2, 128, 20, '#ffe680', 'center', '800');

  const rows = [
    ['移动 / 跳跃 / 蹲', 'A D / W / S'],
    ['轻拳 · 重拳', 'J · K'],
    ['轻脚 · 重脚', 'U · I'],
    ['防御', '按住 远离对手的方向'],
    ['必杀 A', 'L'],
    ['必杀 B', ';'],
    ['超必杀（气满）', '空格'],
  ];
  let y = 162;
  for (const r of rows) {
    drawText(ctx, r[0], 250, y, 14, 'rgba(200,222,246,0.9)', 'left', '600');
    drawText(ctx, r[1], 710, y, 14, '#ffffff', 'right', '700');
    y += 22;
  }

  y += 6;
  drawText(ctx, '必杀技', 250, y, 15, '#9fd8ff', 'left', '800');
  y += 20;
  const list = [def.moves.sp1, def.moves.sp2, def.moves.sup];
  for (const m of list) {
    drawText(ctx, m.label, 250, y, 14, '#ffffff', 'left', '700');
    drawText(ctx, m.cmd, 710, y, 13, 'rgba(190,214,240,0.85)', 'right', '500');
    y += 22;
  }

  // 底部两行操作提示（和上面的列表留 18px 间距，别叠字）
  drawText(ctx, '招式名右边是按键和判定特点（远程 / 对空 / 突进 / 超必杀）', 250, y + 14, 11, 'rgba(120,214,255,0.95)', 'left', '600');
  drawText(ctx, '朝向：按 A/D 立刻转向该侧（出招 / 格挡的瞬间自动转身面向对手）', 250, y + 34, 11, 'rgba(150,196,240,0.9)', 'left', '600');
  drawText(ctx, '双击"朝对手"方向 = 冲刺　W 起跳：4 帧无敌 + 可越过对手 / 躲站桩拳', 250, y + 54, 11, 'rgba(150,196,240,0.9)', 'left', '600');
  drawText(ctx, '游戏已暂停　·　Tab 继续　·　Esc 暂停菜单', 250, y + 74, 12, 'rgba(255,214,120,0.95)', 'left', '700');
  ctx.restore();
}

function drawMatchResult(ctx, scene) {
  const w = scene.matchWinner;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,18,0.84)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  const isP1 = w === 0;
  const name = isP1 ? scene.p1def.name : scene.p2def.name;
  const pal = isP1 ? scene.p1def.palette : scene.p2def.palette;

  ctx.globalAlpha = clamp(scene.phaseT / 24, 0, 1);
  drawTextOutline(ctx, 'WINNER', VIEW_W / 2, 150, 30, pal.fx, 'rgba(4,8,18,0.9)', 6, 'center', '900');
  drawTextOutline(ctx, name, VIEW_W / 2, 216, 66, '#ffffff', 'rgba(4,8,18,0.92)', 10, 'center', '900');
  drawText(ctx, isP1 ? '玩家胜利' : '电脑胜利', VIEW_W / 2, 268, 18, 'rgba(200,222,246,0.9)', 'center', '600');

  const score = scene.wins[0] + ' : ' + scene.wins[1];
  drawTextOutline(ctx, score, VIEW_W / 2, 330, 44, '#ffe680', 'rgba(4,8,18,0.9)', 7, 'center', '900');

  // 战绩：本场连击 vs 历史最佳。回执还没回来（异步）就先不画，避免闪一下 0。
  const rec = scene.record;
  if (rec && scene.phaseT > 30) {
    const bestNow = Math.max(rec.prevBest, rec.record.maxCombo);
    drawText(ctx, '本场最大连击 ' + rec.record.maxCombo + '　·　历史最佳 ' + bestNow,
      VIEW_W / 2, 374, 15, 'rgba(200,222,246,0.95)', 'center', '600');
    if (rec.isBest) {
      ctx.save();
      ctx.globalAlpha = 0.65 + 0.35 * Math.sin(scene.game.totalT * 0.12);
      drawTextOutline(ctx, '新 纪 录 ！', VIEW_W / 2, 404, 20, '#ffd24d', 'rgba(4,8,18,0.9)', 5, 'center', '900');
      ctx.restore();
    } else if (!rec.saved) {
      // 存不下就说明存不下。这里不能假装存好了。
      drawText(ctx, '本机没能存下这场（浏览器存储不可用）', VIEW_W / 2, 404, 12, 'rgba(255,180,180,0.8)', 'center', '500');
    }
  }

  if (scene.phaseT > 40) {
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(scene.game.totalT * 0.09);
    drawText(ctx, '按 回车 或 J 返回选人', VIEW_W / 2, 442, 15, '#ffffff', 'center', '700');
  }
  ctx.restore();
}

/* ---------------- 战绩榜（标题页按 B） ---------------- */
function drawRecords(ctx, game) {
  const data = game.records;
  const PX = VIEW_W / 2 - 300, PY = 78, PW = 600, PH = 396;
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,18,0.90)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // 面板要实心：标题页背后有大字和立绘，只描边不填底会透上来，榜就读不清了
  roundRect(ctx, PX, PY, PW, PH, 16);
  ctx.fillStyle = 'rgba(10,18,32,0.97)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,180,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawTextOutline(ctx, '战 绩 榜', VIEW_W / 2, 112, 30, '#ffffff', 'rgba(6,12,24,0.9)', 6, 'center', '900');
  drawText(ctx, '按最大连击排名，连击相同则用时短的靠前', VIEW_W / 2, 142, 12,
    'rgba(190,214,240,0.75)', 'center', '500');

  if (!data) {
    drawText(ctx, '读取中…', VIEW_W / 2, 260, 16, 'rgba(200,222,246,0.9)', 'center', '600');
  } else if (!data.list.length) {
    drawText(ctx, '还没有战绩', VIEW_W / 2, 244, 18, 'rgba(200,222,246,0.9)', 'center', '700');
    drawText(ctx, '打完一场（三局两胜）就会记下来', VIEW_W / 2, 274, 13,
      'rgba(190,214,240,0.7)', 'center', '500');
  } else {
    const COL = [PX + 44, PX + 92, PX + 322, PX + 428, PX + 520];
    // 表头
    const hc = 'rgba(150,180,215,0.8)';
    drawText(ctx, '#', COL[0], 176, 11, hc, 'left', '700');
    drawText(ctx, '角色', COL[1], 176, 11, hc, 'left', '700');
    drawText(ctx, '最大连击', COL[2], 176, 11, hc, 'center', '700');
    drawText(ctx, '用时', COL[3], 176, 11, hc, 'center', '700');
    drawText(ctx, '结果', COL[4], 176, 11, hc, 'center', '700');
    roundRect(ctx, PX + 32, 192, PW - 64, 1, 0.5);
    ctx.fillStyle = 'rgba(120,180,255,0.18)';
    ctx.fill();

    data.list.forEach(function (r, i) {
      const y = 214 + i * 32;
      const gold = i === 0;
      const c = gold ? '#ffd24d' : 'rgba(226,236,250,0.92)';
      drawText(ctx, String(i + 1), COL[0], y, 16, c, 'left', '800');
      drawText(ctx, r.charName || '-', COL[1], y, 16, c, 'left', '700');
      drawText(ctx, String(r.maxCombo), COL[2], y, 20, c, 'center', '900');
      drawText(ctx, r.durSec + 's', COL[3], y, 14, c, 'center', '600');
      drawText(ctx, r.win ? '胜' : '负', COL[4], y, 14,
        r.win ? 'rgba(140,235,170,0.95)' : 'rgba(255,150,150,0.9)', 'center', '700');
    });

    const st = data.stats;
    drawText(ctx, '共 ' + st.matches + ' 场　胜 ' + st.wins + ' 场　胜率 '
      + Math.round(st.wins / st.matches * 100) + '%',
      VIEW_W / 2, 386, 12, 'rgba(190,214,240,0.75)', 'center', '600');
  }

  drawText(ctx, 'B 或 Esc 关闭　·　战绩存在本机浏览器里，换设备看不到',
    VIEW_W / 2, 440, 11, 'rgba(150,180,215,0.65)', 'center', '500');
  ctx.restore();
}

function drawPause(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(4,8,18,0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawTextOutline(ctx, 'PAUSE', VIEW_W / 2, VIEW_H / 2 - 10, 54, '#ffffff', 'rgba(4,8,18,0.9)', 8, 'center', '900');
  drawText(ctx, 'Esc 继续　·　Tab 招式表', VIEW_W / 2, VIEW_H / 2 + 44, 15, 'rgba(200,222,246,0.85)', 'center', '600');
  ctx.restore();
}

/* =========================================================
   Game
   ========================================================= */
class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.input = new InputManager();
    this.input.onFirstGesture = () => SFX.init();

    this.fx = new EffectLayer();
    this.totalT = 0;
    this.acc = 0;
    this.last = performance.now();

    this.shakeAmt = 0;
    this.shakeDur = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.flashA = 0;
    this.flashT = 0;
    this.slowmo = 0;
    // 镜头推近（zoom punch）与暗场。
    // 顿帧 + 震屏只能表达"手上有力"，表达不了"这一下有多大"；
    // 镜头才是尺度的来源 —— 命中瞬间推近 8%，玩家的直觉是"画面被撞了一下"。
    this.zoom = 1;
    this.zoomT = 0;
    this.zoomDur = 0;
    this.zoomAmt = 1;
    this.zoomX = VIEW_W / 2;
    this.zoomY = 300;
    this.dimA = 0;       // 暗场强度（0~1）
    this.dimT = 0;
    this.dimDur = 0;
    this.dimPeak = 0;
    this.paused = false;

    this.scene = 'title';
    this.selIdx = 0;
    this.fight = null;
    this.vsT = 0;
    this.titleT = 0;
    this.selT = 0;
    this.showRecords = false;    // 标题页的战绩榜遮罩
    this.records = null;         // 读到之前是 null，绘制层据此显示"读取中"

    // 预览用假人
    this.preview = CHAR_LIST.map((def, i) => {
      const f = new Fighter(this, def, i, 0, 1);
      f.state = 'idle';
      f.noShadow = true;
      f.menuPose = true;      // 标题页 / 选角页用 3/4 视角立绘，不是战斗用的侧身图
      return f;
    });

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(VIEW_W * this.dpr);
    this.canvas.height = Math.round(VIEW_H * this.dpr);
  }

  other(f) { return this.fight ? this.fight.other(f) : this.preview[f.index === 0 ? 1 : 0]; }

  /* ---------------- 特效接口 ---------------- */
  shake(amount, dur) {
    if (amount > this.shakeAmt || this.shakeDur <= 0) {
      this.shakeAmt = Math.max(this.shakeAmt, amount);
      this.shakeDur = Math.max(this.shakeDur, dur);
      this.shakeTotal = this.shakeDur;
    }
  }

  flash(a, dur) { this.flashA = Math.max(this.flashA, a); this.flashT = Math.max(this.flashT, dur); this.flashMax = this.flashT; }

  /** 镜头推近：把画面推到 amount 倍（1.05 = 放大 5%），然后弹回 1。
   *  为什么顿帧＋震屏还不够：它们表达的是"手上有力"，表达不了"这一下有多大"。
   *  尺度感只能靠镜头 —— 画面被推近 8%，玩家读到的就是"撞实了"。
   *  注意 amount 是**目标倍数**（1.08），不是增量（0.08）；写成增量会让 1.08 变成 2 倍。 */
  zoomPunch(amount, dur, fx, fy) {
    const target = Math.max(1, amount || 1);
    // 用 >= 而不是 >：起手那一下 zoom 还没退干净时命中，如果只比较 >，
    // dur 会取两次的较大值（20），峰值就被摊薄到 1.06 —— 命中的推近反而比起手轻。
    if (target >= this.zoomAmt || this.zoomT <= 0) {
      this.zoomAmt = target;
      this.zoomDur = dur;
      this.zoomT = dur;
      this.zoomX = fx === undefined ? VIEW_W / 2 : fx;
      this.zoomY = fy === undefined ? 300 : fy;
    }
  }

  /** 暗场：把画面压暗，让角色身上的气场/火花跳出来。
   *  这是"大招"最廉价的信号 —— 视野一变暗，玩家立刻知道有事发生。 */
  dim(a, dur) {
    this.dimPeak = Math.max(this.dimPeak, a);
    this.dimDur = Math.max(this.dimDur, dur);
    this.dimT = Math.max(this.dimT, dur);
    this.dimA = this.dimPeak;
  }

  onSuperStart(f, m) {
    // 起手演出。旧版只有 flash(0.35, 8)：8 帧 = 133ms，亮度 35%，
    // 投在本来就偏亮的舞台上基本看不见 —— 这就是"不明显"。
    // 现在四层一起上：镜头推近（尺度）+ 暗场（聚焦）+ 强闪（爆发）+ 慢镜（重量）。
    this.zoomPunch(1.06, 20, f.x + f.facing * 30, GROUND_Y - 150);
    this.dim(0.62, 20);
    this.flash(0.32, 4);
    this.shake(7, 22);
    this.slowmo = Math.max(this.slowmo, 20);
    this.fx.superBurst(f.x + f.facing * 20, f.y - 96, f.def.palette.fx);
    SFX.play('super_wind');
    // 招式名字幕。这是最直白的"这是大招"信号，格斗游戏全靠它，
    // 少这一条玩家再看到特效也只会觉得"这招特效挺花"，不会觉得"我放了大招"。
    // 尺寸和时长都要克制：44 帧 + 44px 放画面中央会把角色和整个判定过程盖住 0.7 秒，
    // 玩家只看到四个大字、看不见招。现在缩到 22 帧（刚好覆盖 17 帧蓄力）、
    // 放在角色头顶上方的空档（y=170），命中的时候字幕已经退场。
    if (this.fight) {
      this.fight.banner = {
        text: m.label, sub: '超 必 杀', t: 22, dur: 22, size: 30, subSize: 13,
        y: 170, color: '#ffe680',
      };
    }
  }

  spawnProjectile(owner, move) {
    if (!this.fight) return;
    this.fight.projectiles.push(new Projectile(this, owner, move, this.fight));
  }

  /* ---------------- 场景切换 ---------------- */
  toSelect() {
    this.scene = 'select';
    this.selT = 0;
    this.fight = null;
    this.paused = false;
  }

  startVS() {
    this.scene = 'vs';
    this.vsT = 0;
    SFX.play('ui_ok');
  }

  startFight() {
    const p1 = CHAR_LIST[this.selIdx];
    const p2 = CHAR_LIST[1 - this.selIdx];
    this.fight = new FightScene(this, p1, p2, 'normal');
    this.scene = 'fight';
    this.paused = false;
    this.fx.clear();
  }

  /* ---------------- 主循环 ---------------- */
  loop(ts) {
    const dt = Math.min(64, ts - this.last);
    this.last = ts;
    this.acc += dt;

    const step = 1000 / 60;
    let guard = 0;
    while (this.acc >= step && guard < 5) {
      this.update();
      this.acc -= step;
      guard++;
    }
    if (guard >= 5) this.acc = 0;

    this.draw();
    requestAnimationFrame(this.loop);
  }

  /** 全局反馈（抖动 / 白闪 / 镜头 / 暗场 / 慢镜）的逐帧衰减。
   *  单独抽成方法而不是内联在 update 里，是为了让抓帧脚本能复用同一份公式 ——
   *  脚本要冻结 rAF 手动逐帧推进，如果它自己抄一遍衰减曲线，
   *  改参数时两边就会不同步（上次就踩了：脚本按旧公式算，抓出来 zoom 放大到 1.98 倍）。 */
  decayFeedback() {
    // 抖动：平方衰减，尾巴收得快，不会拖成"画面在晃"
    if (this.shakeDur > 0) {
      this.shakeDur--;
      const k = this.shakeDur / (this.shakeTotal || 1);
      const a = this.shakeAmt * k * k;
      this.shakeX = rand(-a, a);
      this.shakeY = rand(-a, a);
      if (this.shakeDur <= 0) { this.shakeAmt = 0; this.shakeX = 0; this.shakeY = 0; }
    } else { this.shakeX = 0; this.shakeY = 0; }

    if (this.flashT > 0) {
      this.flashT--;
      this.flashA = this.flashA * (this.flashT / (this.flashMax || 1));
      if (this.flashT <= 0) this.flashA = 0;
    }

    // 镜头推近：幂次衰减而不是线性 —— 线性回落看着像"画面慢慢缩回去"，
    // 1.5 次方是"撞完立刻弹开、尾巴拖一点"，更接近真实冲击的衰减形状。
    if (this.zoomT > 0) {
      this.zoomT--;
      const k = this.zoomT / (this.zoomDur || 1);
      this.zoom = 1 + (this.zoomAmt - 1) * Math.pow(k, 1.5);
      if (this.zoomT <= 0) { this.zoom = 1; this.zoomAmt = 1; }
    } else { this.zoom = 1; this.zoomAmt = 1; }

    // 暗场：前 30% 迅速压下，之后缓慢褪去（大招的"聚焦"不能一闪就没）
    if (this.dimT > 0) {
      this.dimT--;
      const k = this.dimT / (this.dimDur || 1);
      this.dimA = this.dimPeak * (k > 0.7 ? (1 - k) / 0.3 : Math.pow(k / 0.7, 0.8));
      if (this.dimT <= 0) { this.dimA = 0; this.dimPeak = 0; }
    } else { this.dimA = 0; }

    if (this.slowmo > 0) this.slowmo--;
  }

  update() {
    this.input.tick();
    this.totalT++;
    this.decayFeedback();
    const I = this.input;

    switch (this.scene) {
      case 'title':
        this.titleT++;
        this.preview.forEach((p) => p.animT++);
        // 战绩榜：和招式表/暂停同一个规矩 —— 开关待在场景层，永远被轮询，
        // 不塞进任何会被自己冻住的 update 里。
        if (I.pressed.records) {
          this.showRecords = !this.showRecords;
          SFX.play(this.showRecords ? 'ui_move' : 'ui_ok');
          if (this.showRecords) {
            this.records = null;                      // 先清空，下次打开必定重读
            RECORDS.board().then((d) => { this.records = d; });
          }
        }
        if (this.showRecords && I.pressed.pause) {
          this.showRecords = false;
          SFX.play('ui_ok');
        }
        // 遮罩开着时不接受"开始游戏"，否则按 Esc 关榜的同时会误进选人
        if (!this.showRecords && (I.pressed.lp || I.pressed.sup || I.pressed.confirm)) {
          SFX.play('ui_ok');
          this.toSelect();
        }
        break;

      case 'select': {
        this.selT++;
        this.preview.forEach((p) => p.animT++);
        if (I.pressed.left || I.pressed.right) {
          this.selIdx = 1 - this.selIdx;
          SFX.play('ui_move');
        }
        if (I.pressed.lp || I.pressed.confirm || I.pressed.sup) this.startVS();
        if (I.pressed.pause) this.scene = 'title';
        break;
      }

      case 'vs':
        this.vsT++;
        if (this.vsT > 108) this.startFight();
        break;

      case 'fight': {
        const fight = this.fight;

        // Tab 招式表：和 Esc 一样是"冻结战斗"，所以开关必须待在场景层。
        // 以前它写在 FightScene.update() 里，而 update 只在非暂停时调用；
        // 一旦用 showMoves 冻住战斗，这个开关就再也没人轮询 —— 招式表关不掉。
        // 和 Esc 同一类自锁，第 11 轮踩过一次，这里直接按同一个规矩来。
        if (I.pressed.help && fight.phase === 'fight') {
          fight.showMoves = !fight.showMoves;
          if (fight.showMoves) this.paused = false;   // 两个遮罩不叠加
          SFX.play(fight.showMoves ? 'ui_move' : 'ui_ok');
        }

        // 暂停的开关必须放在场景层，不能塞进 fight.update()。
        // 之前就写在 update 的最后一行：第一次按 Esc 把 paused 置 true 后，
        // `if (!this.paused) this.fight.update()` 就不再执行，第二次按 Esc 没有
        // 任何代码接收这个按键 —— 于是永久卡在暂停界面。开关和"是否暂停"必须
        // 待在不同层：开关永远被轮询，暂停只影响战斗逻辑本身。
        if (I.pressed.pause && fight.phase === 'fight') {
          this.paused = !this.paused;
          if (this.paused) fight.showMoves = false;   // 从招式表按 Esc 直接进暂停
          SFX.play(this.paused ? 'ui_move' : 'ui_ok');
        }

        // paused 和 showMoves 都是"冻住战斗"的理由，两者都成立才更新
        if (!this.paused && !fight.showMoves) fight.update();
        break;
      }
    }
  }

  /* ---------------- 绘制 ---------------- */
  draw() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);

    switch (this.scene) {
      case 'title': this.drawTitle(ctx); break;
      case 'select': this.drawSelect(ctx); break;
      case 'vs': this.drawVS(ctx); break;
      case 'fight': this.fight.draw(ctx); break;
    }

    if (this.flashA > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(this.flashA, 0, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.restore();
    }
  }

  drawTitle(ctx) {
    drawStage(ctx, this.totalT);
    const a = 0.55;
    ctx.save();
    ctx.fillStyle = 'rgba(4,10,22,' + a + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.restore();

    const bob = Math.sin(this.totalT * 0.04) * 4;

    drawTextOutline(ctx, '狐 拳', VIEW_W / 2, 176 + bob, 96, '#ffffff', 'rgba(10,20,40,0.95)', 14, 'center', '900');
    drawTextOutline(ctx, 'K I T S U N E   C L A S H', VIEW_W / 2, 240 + bob, 18, '#9fd8ff', 'rgba(10,20,40,0.9)', 4, 'center', '800');

    // 两位角色立绘
    const p1 = this.preview[0], p2 = this.preview[1];
    p1.x = 286; p1.y = 484; p1.facing = 1; p1.scaleMul = 1.28;
    p2.x = 674; p2.y = 484; p2.facing = -1; p2.scaleMul = 1.28;
    p1.state = 'idle'; p2.state = 'idle';
    drawFighter(ctx, p1, false);
    drawFighter(ctx, p2, false);
    p1.scaleMul = 1; p2.scaleMul = 1;

    ctx.save();
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.totalT * 0.08);
    drawText(ctx, '按 J / 空格 开始', VIEW_W / 2, 372, 20, '#ffe680', 'center', '800');
    ctx.restore();
    drawText(ctx, 'A/D 移动（按哪边就朝哪边）　W 跳　S 蹲　J K 拳　U I 脚　L ; 必杀　空格 超必杀', VIEW_W / 2, 512, 12, 'rgba(190,214,240,0.75)', 'center', '500');

    if (this.showRecords) drawRecords(ctx, this);   // 入口已关（见 input.js 的 KEYMAP 注释），绘制逻辑留着备用
  }

  drawSelect(ctx) {
    ctx.save();
    const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    bg.addColorStop(0, '#0b1424');
    bg.addColorStop(1, '#16243a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.restore();

    // 装饰光
    ctx.save();
    for (let i = 0; i < 2; i++) {
      const def = CHAR_LIST[i];
      const cx = i === 0 ? 268 : 692;
      const g = ctx.createRadialGradient(cx, 300, 10, cx, 300, 280);
      g.addColorStop(0, hexA(def.palette.fx, i === this.selIdx ? 0.30 : 0.10));
      g.addColorStop(1, hexA(def.palette.fx, 0));
      ctx.fillStyle = g;
      ctx.fillRect(cx - 280, 40, 560, 520);
    }
    ctx.restore();

    drawTextOutline(ctx, '选 择 角 色', VIEW_W / 2, 52, 30, '#ffffff', 'rgba(6,12,24,0.9)', 6, 'center', '900');
    drawText(ctx, 'A / D 切换　　J 或 回车 确认', VIEW_W / 2, 84, 13, 'rgba(190,214,240,0.8)', 'center', '600');

    for (let i = 0; i < 2; i++) {
      const def = CHAR_LIST[i];
      const cx = i === 0 ? 268 : 692;
      const sel = i === this.selIdx;
      const bob = Math.sin(this.totalT * 0.05 + i) * 3;

      // 卡片
      ctx.save();
      ctx.globalAlpha = sel ? 1 : 0.5;
      ctx.fillStyle = 'rgba(12,20,36,0.72)';
      roundRect(ctx, cx - 150, 108, 300, 330, 16);
      ctx.fill();
      ctx.strokeStyle = sel ? hexA(def.palette.fx, 0.95) : 'rgba(120,150,190,0.3)';
      ctx.lineWidth = sel ? 3 : 1.5;
      roundRect(ctx, cx - 150, 108, 300, 330, 16);
      ctx.stroke();
      ctx.restore();

      // 角色
      const pf = this.preview[i];
      pf.x = cx;
      pf.y = 424 + bob;
      pf.facing = i === 0 ? 1 : -1;
      pf.state = 'idle';
      drawFighter(ctx, pf, false);

      ctx.save();
      ctx.globalAlpha = sel ? 1 : 0.55;
      drawText(ctx, def.name, cx, 130, 26, sel ? '#ffffff' : 'rgba(220,232,246,0.8)', 'center', '900');
      drawText(ctx, def.title, cx, 158, 12, hexA(def.palette.fx, 0.95), 'center', '600');
      ctx.restore();
    }

    // 选中角色信息
    const cur = CHAR_LIST[this.selIdx];
    drawText(ctx, cur.statLine + '　|　HP ' + cur.stats.hp + '　移速 ' + cur.stats.walkF,
      VIEW_W / 2, 462, 13, 'rgba(200,222,246,0.9)', 'center', '600');

    // 招式简表
    const mv = cur.moves;
    drawText(ctx, '必杀A ' + mv.sp1.label + ' [L]　　必杀B ' + mv.sp2.label + ' [;]　　Tab 看完整招式表',
      VIEW_W / 2, 488, 13, 'rgba(170,200,230,0.9)', 'center', '600');
    drawText(ctx, '超必杀 ' + mv.sup.label + ' [空格] 气满时可用',
      VIEW_W / 2, 510, 12, 'rgba(255,214,120,0.88)', 'center', '600');

    // 选中标记（卡片上方的下指箭头）
    const cxSel = this.selIdx === 0 ? 268 : 692;
    const bobY = Math.sin(this.totalT * 0.1) * 4;
    ctx.save();
    ctx.globalAlpha = 0.7 + 0.3 * Math.sin(this.totalT * 0.12);
    ctx.fillStyle = '#ffe680';
    ctx.beginPath();
    ctx.moveTo(cxSel - 13, 88 + bobY);
    ctx.lineTo(cxSel + 13, 88 + bobY);
    ctx.lineTo(cxSel, 104 + bobY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  drawVS(ctx) {
    const t = this.vsT;
    const left = CHAR_LIST[this.selIdx];
    const right = CHAR_LIST[1 - this.selIdx];

    // 背景
    const bg = ctx.createLinearGradient(0, 0, VIEW_W, VIEW_H);
    bg.addColorStop(0, '#0b1526');
    bg.addColorStop(0.5, '#17253c');
    bg.addColorStop(1, '#0b1526');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // 两侧元素光
    ctx.save();
    const g1 = ctx.createRadialGradient(300, 290, 10, 300, 290, 370);
    g1.addColorStop(0, hexA(left.palette.fx, 0.36));
    g1.addColorStop(1, hexA(left.palette.fx, 0));
    ctx.fillStyle = g1; ctx.fillRect(0, 0, 570, VIEW_H);
    const g2 = ctx.createRadialGradient(660, 290, 10, 660, 290, 370);
    g2.addColorStop(0, hexA(right.palette.fx, 0.36));
    g2.addColorStop(1, hexA(right.palette.fx, 0));
    ctx.fillStyle = g2; ctx.fillRect(390, 0, 570, VIEW_H);
    ctx.restore();

    // 中央斜分割线
    ctx.save();
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2 - 26, 0); ctx.lineTo(VIEW_W / 2 + 24, 0);
    ctx.lineTo(VIEW_W / 2 + 104, VIEW_H); ctx.lineTo(VIEW_W / 2 + 46, VIEW_H);
    ctx.closePath(); ctx.fill();
    ctx.restore();

    // 底部名字条（在角色之前画，避免盖住腿）
    const band = ctx.createLinearGradient(0, 402, 0, VIEW_H);
    band.addColorStop(0, 'rgba(6,12,24,0)');
    band.addColorStop(0.5, 'rgba(6,12,24,0.84)');
    band.addColorStop(1, 'rgba(6,12,24,0.97)');
    ctx.fillStyle = band;
    ctx.fillRect(0, 402, VIEW_W, VIEW_H - 402);

    const slide = easeOutCubic(clamp(t / 26, 0, 1));
    const x1 = lerp(-360, 300, slide);
    const x2 = lerp(VIEW_W + 360, 660, slide);

    const pf1 = this.preview[0], pf2 = this.preview[1];
    pf1.def = left; pf1.scaleMul = 1.44;
    pf2.def = right; pf2.scaleMul = 1.44;
    pf1.x = x1; pf1.y = 446; pf1.facing = 1; pf1.state = 'idle'; pf1.animT++;
    pf2.x = x2; pf2.y = 446; pf2.facing = -1; pf2.state = 'idle'; pf2.animT++;
    drawFighter(ctx, pf1, false);
    drawFighter(ctx, pf2, false);
    pf1.def = CHAR_LIST[0]; pf2.def = CHAR_LIST[1];
    pf1.scaleMul = 1; pf2.scaleMul = 1;

    if (t > 26) {
      const a = clamp((t - 26) / 16, 0, 1);
      ctx.save();
      ctx.globalAlpha = a;
      drawText(ctx, left.statLine, 300, 470, 12, hexA(left.palette.fx, 0.95), 'center', '700');
      drawText(ctx, right.statLine, 660, 470, 12, hexA(right.palette.fx, 0.95), 'center', '700');
      drawTextOutline(ctx, left.name, 300, 506, 30, '#ffffff', 'rgba(6,12,24,0.92)', 6, 'center', '900');
      drawTextOutline(ctx, right.name, 660, 506, 30, '#ffffff', 'rgba(6,12,24,0.92)', 6, 'center', '900');
      ctx.restore();
    }

    // VS
    if (t > 14) {
      const k = clamp((t - 14) / 14, 0, 1);
      const e = easeOutCubic(k);
      ctx.save();
      ctx.translate(VIEW_W / 2, 240);
      const sc = lerp(2.6, 1, e);
      ctx.scale(sc, sc);
      ctx.globalAlpha = k;
      drawTextOutline(ctx, 'VS', 0, 0, 92, '#ffe680', 'rgba(8,14,26,0.95)', 14, 'center', '900');
      ctx.restore();
    }
  }
}

/* ---------------- 缓动 ---------------- */
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

/* ---------------- 启动 ---------------- */
window.addEventListener('load', function () {
  const canvas = document.getElementById('game');
  window.__GAME = new Game(canvas);
  // F1 切换判定框
  window.addEventListener('keydown', function (e) {
    if (e.code === 'F1') { e.preventDefault(); DEBUG_BOXES = !DEBUG_BOXES; }
  });
});
