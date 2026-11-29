'use strict';
/* =========================================================
   ai.js — 电脑对手
   设计要点：
   1) 决策节流（每 N 帧才重新决策一次），模拟人的反应延迟
   2) 分层距离策略：远/中/近 各自有明确动作池
   3) 会防（hold back）、会跳、会防空、会放超必杀
   4) 不使用指令输入，直接按简易键，避免 AI 搓招失败导致看起来"卡住"
   ========================================================= */

const AI_LEVELS = {
  easy:   { react: 16, block: 0.35, aggr: 0.65, jump: 0.10, aa: 0.30, superChance: 0.35 },
  normal: { react: 10, block: 0.60, aggr: 0.85, jump: 0.16, aa: 0.58, superChance: 0.65 },
  hard:   { react: 6,  block: 0.82, aggr: 1.0,  jump: 0.22, aa: 0.85, superChance: 0.9 },
};

class AIController {
  constructor(me, level) {
    this.me = me;
    this.cfg = AI_LEVELS[level || 'normal'];
    this.timer = 0;
    this.intent = emptyIntent();
    this.holdBlocks = 0;
    this.holdMove = 0;
    this.moveDir = 0;
    this.jumpCd = 0;
    this.dashCd = 0;
  }

  reset() {
    this.timer = 0;
    this.holdBlocks = 0;
    this.holdMove = 0;
    this.moveDir = 0;
    this.jumpCd = 0;
    this.dashCd = 0;
    this.intent = emptyIntent();
  }

  /** 返回"原始方向输入"（屏幕左右），不经过 facing 换算：
   *  角色的朝向现在由方向输入决定，AI 再拿 facing 反推方向会自我循环。 */
  sample() {
    const me = this.me;
    const opp = me.opponent;
    const out = emptyIntent();
    // 对手在屏幕哪一侧。raw x = toward 就是"朝对手走"，-toward = "拉开距离"
    const toward = opp.x >= me.x ? 1 : -1;

    // 硬控状态（受创/出招中）→ 只保持方向，不输入
    const busy = me.state === 'attack' || me.state === 'hitstun' || me.state === 'blockstun'
      || me.state === 'knockdown' || me.state === 'getup' || me.state === 'ko' || me.state === 'win';

    if (this.holdBlocks > 0) { this.holdBlocks--; out.x = -toward; return out; }
    if (this.jumpCd > 0) this.jumpCd--;
    if (this.dashCd > 0) this.dashCd--;

    if (busy) {
      // 出招中：允许在可取消时接续（这里简单处理为不接，交给链式取消=不启用）
      return out;
    }

    if (this.timer > 0) {
      this.timer--;
      // 保持上一决策的方向指令
      out.x = this.moveDir;
      return out;
    }

    // ---- 重新决策 ----
    this.timer = Math.max(3, Math.round(this.cfg.react * rand(0.7, 1.3)));

    const dist = Math.abs(opp.x - me.x);
    const P = out.pressed;
    const r = Math.random();

    // 1) 防御：对手正在出招且距离近
    if (opp.state === 'attack' && dist < 165 && r < this.cfg.block) {
      this.holdBlocks = randInt(8, 20);
      this.moveDir = 0;
      out.x = -toward;
      return out;
    }

    // 2) 防空：对手在空中且逼近
    if (!opp.grounded && opp.y < me.y - 60 && dist < 150 && r < this.cfg.aa) {
      P.sp2 = true;
      this.moveDir = 0;
      return out;
    }

    // 3) 超必杀：气满 + 中近距离。
    //    有 catchRange 的（铁头撞 = 命令投型）按必中区取距离，且不再要求对手站在地上
    //    —— 判定框已经高过跳跃。没 catchRange 的（小狐狐 6 段冻结）沿用原来的 170px + 地面。
    //    留 40px 余量：锁定是在"起跑那一帧"才判的，AI 从决定到起跑还会走 1~3 帧。
    const supMv = me.def.moves.sup;
    const catchR = supMv && supMv.catchRange;
    const supRange = catchR ? catchR - 40 : 170;
    if (me.meter >= 100 && dist < supRange && (catchR ? true : opp.grounded) && r < this.cfg.superChance) {
      P.sup = true;
      this.moveDir = toward;
      return out;
    }

    // 4) 远距离：压制/接近
    if (dist > 300) {
      // 偶尔双击前冲过来。玩家现在能跑，AI 只会走的话距离一旦拉开就再也追不上。
      if (this.dashCd <= 0 && dist > 340 && r < 0.26) {
        this.me.startRun(toward);
        this.dashCd = 80;
        this.moveDir = toward;
        out.x = toward;
        this.timer = 18;
        return out;
      }
      if (r < 0.42 && me.def.element === 'ice') {
        P.sp1 = true;                       // 冰系远距离放飞行道具
        this.moveDir = 0;
        return out;
      }
      if (r < 0.55) {
        P.sp1 = true;                       // 火系突进
        this.moveDir = toward;
        return out;
      }
      this.moveDir = toward;
      out.x = toward;                      // 朝对手走
      return out;
    }

    // 5) 中距离：择机突进 / 跳入 / 长手牵制
    if (dist > 150) {
      if (r < this.cfg.jump * 0.5 && this.jumpCd <= 0) {
        out.y = -1;                         // 跳入
        out.x = toward;
        this.jumpCd = 40;
        this.moveDir = out.x;
        return out;
      }
      if (r < 0.34) {
        P.sp1 = true;
        this.moveDir = toward;
        return out;
      }
      if (r < 0.55) {
        P.hk = true;                        // 远距离重脚
        this.moveDir = 0;
        return out;
      }
      out.x = toward;
      this.moveDir = out.x;
      return out;
    }

    // 6) 近距离：压制
    if (r < 0.24 * this.cfg.aggr) {
      P.lk = true;
      this.moveDir = 0;
    } else if (r < 0.44 * this.cfg.aggr) {
      P.lp = true;
      this.moveDir = 0;
    } else if (r < 0.60) {
      P.hp = true;
      this.moveDir = 0;
    } else if (r < 0.70) {
      // 扫腿：必须先蹲下（y=1）再按脚，否则打出来的是站重脚
      out.y = 1;
      P.hk = true;
      this.moveDir = 0;
      this.timer = 10;
    } else if (r < 0.80) {
      P.sp2 = true;                          // 起身/贴身必杀
      this.moveDir = 0;
    } else if (r < 0.90) {
      out.x = -toward;                       // 后退拉开
      this.moveDir = out.x;
    } else {
      out.x = toward;
      this.moveDir = out.x;
    }
    return out;
  }
}
