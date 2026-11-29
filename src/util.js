'use strict';
/* =========================================================
   狐拳 Kitsune Clash — util.js
   基准分辨率 960x540 (16:9)，地面 y=452，逻辑固定 60Hz
   ========================================================= */

const VIEW_W = 960;
const VIEW_H = 540;
const GROUND_Y = 452;
const STAGE_L = 70;
const STAGE_R = 890;

/* ---------------- 判定体尺寸基线 ----------------
   关键原则：推挤宽度 ≈ 受击宽度，否则两者之间会出现"看得见打不中"的死区。
   旧值 推挤 70 / 受击 52 → 死区 18px/边，轻拳有效窗口只有 35px。
   现在 64 / 64，且判定框向前延伸，轻拳窗口提升到约 65px。          */
const HURT_W = 72;          // 受击框宽度（与推挤框对齐，避免判定死区）
const HURT_H_STAND = 178;   // 站立受击框高度
const HURT_H_CROUCH = 108;  // 蹲下受击框高度
const HURT_H_AIR = 158;     // 空中受击框高度
const PUSH_W = 72;          // 推挤框宽度
const PUSH_H = 96;          // 推挤框高度
const PRESS_BUFFER = 10;    // 输入缓冲帧数（60fps 下约 167ms）
// 超必杀单独用极短缓冲：它烧 100 气、一回合最多两三次，属于重决策。
// 留 10 帧的话，玩家在硬直里随手按一下空格，半秒后硬直结束就自动放出来 ——
// 那时他早就忘了自己按过，只看到"我没按啊怎么放了"。3 帧只保"刚按下"的手感。
const SUP_BUFFER = 3;

/* ---------------- 朝向（facing）规则 ----------------
   立绘朝向 = 玩家最近一次的方向输入，按下当帧就转，松开保持。
   但"人朝向哪儿"和"拳头打哪儿"必须是同一件事，否则判定框会打到空气里。
   所以出招 / 格挡 / 受击的瞬间会做一次"锁定转身"面向对手（自动瞄准）。
   想改成纯自由朝向（背身也能出招）：把 AUTO_FACE_OPPONENT 设 false。 */
const AUTO_FACE_OPPONENT = true;   // 战斗动作自动转向对手
const TURN_ANIM = 3;               // 转身"甩劲"帧数：只做极短横向挤压，翻面当帧生效
const TURN_LOCK = 6;               // 锁定转身后，多少帧内方向输入不能改朝向

/* ---------------- 跳跃（空对地闪避） ----------------
   地面招的判定框顶边（含 1.2 倍缩放）：轻拳 327 / 重拳 315 / 重脚 306。
   想让"跳起来躲原地拳"成立，脚底必须爬到 306~327 以上，原始参数要 8 帧——太慢，
   看到出拳再按跳根本来不及。所以三件事一起做：
   1) 起跳当帧就把人抬离地面（不然按 W 之后还在地上待一帧，读起来是"跳了没动"）；
   2) 起跳头 4 帧无敌（prejump invincibility）；
   3) 上升段用更大的 jumpGravity + 空中收腿（受击框底边抬离脚底 AIR_TUCK），
      第 5 帧就能到 107px，高出所有站立招的顶边。
   三者首尾相接，从按下 W 到落地全程没有可被打中的空档。 */
const JUMP_INVULN = 4;             // 起跳无敌帧数
const AIR_TUCK = 40;               // 空中受击框底边抬离脚底的距离（收腿）
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const FONT = "'Noto Sans SC','Microsoft YaHei','PingFang SC','Hiragino Sans GB',sans-serif";

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const sgn = (v) => (v < 0 ? -1 : v > 0 ? 1 : 0);

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** 把招式判定框（局部坐标：x=朝前偏移, y=脚底向上偏移(负值), w/h=宽高）
 *  转成世界坐标 AABB（标准屏幕坐标，y 向下为增） */
function worldBox(f, b) {
  const x = f.facing === 1 ? f.x + b.x : f.x - b.x - b.w;
  return { x: x, y: f.y + b.y, w: b.w, h: b.h };
}

function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function ellipse(ctx, x, y, rx, ry, rot) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot || 0, 0, TAU);
}

function drawText(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || '700') + ' ' + size + 'px ' + FONT;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawTextOutline(ctx, str, x, y, size, color, lineColor, lineW, align, weight) {
  ctx.font = (weight || '800') + ' ' + size + 'px ' + FONT;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = lineW;
  ctx.strokeStyle = lineColor;
  ctx.lineJoin = 'round';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

/** 简易线性同余随机，用于环境粒子的确定性分布 */
function seeded(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}
