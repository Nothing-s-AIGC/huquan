'use strict';
/* =========================================================
   sprites.js — AI 生成立绘的加载与绘制
   资源：assets/sprites/{charId}/{pose}.png（由 slice_sprites.py 切出）
   数据：src/sprite-data.js（自动生成，含每个动作的尺寸与脚底锚点）
   ========================================================= */

const SPRITE_BASE = 'assets/sprites/';

class SpriteBank {
  constructor(id, data) {
    this.id = id;
    this.scale = data.scale;
    this.poses = {};
    this.total = 0;
    this.loaded = 0;
    this.failed = false;

    for (const name in data.poses) {
      const p = data.poses[name];
      const img = new Image();
      this.total++;
      img.onload = () => {
        if (!img.naturalWidth) this.failed = true;
        this.loaded++;
      };
      img.onerror = () => { this.failed = true; this.loaded++; };
      img.src = SPRITE_BASE + id + '/' + p.file;
      this.poses[name] = { img: img, w: p.w, h: p.h, ax: p.ax };
    }
  }

  get ready() { return !this.failed && this.loaded >= this.total && this.total > 0; }
  get(name) { return this.poses[name] || this.poses.idle || null; }
}

const SpriteBankMap = {};
(function initBanks() {
  if (typeof SPRITE_MANIFEST === 'undefined') return;
  for (const id in SPRITE_MANIFEST) {
    SpriteBankMap[id] = new SpriteBank(id, SPRITE_MANIFEST[id]);
  }
})();

function bankFor(def) {
  return SpriteBankMap[def.id] || null;
}

/* ---------- 状态 -> 动作图 ---------- */
function spritePoseFor(f) {
  // 菜单姿势：标题页 / 选角页用 3/4 视角的立绘，比战斗用的严格侧身好看得多。
  // bank 里没有 menu 图时 get() 会退回 idle，所以钢板（还只有正面素材）不用另配。
  if (f.menuPose) return 'menu';

  const st = f.state;

  if (st === 'attack' && f.move) {
    switch (f.move.pose) {
      case 'punchL': case 'punchH': case 'crouchPunch': return 'punch';
      case 'airPunch': return 'punch';
      case 'kickL': case 'kickH': case 'sweep': case 'airKick': return 'kick';
      case 'dp': case 'dpKick': return 'kick';
      case 'cast': case 'superCast': return 'cast';
      case 'dashAttack': case 'superDash': return 'punch';
      default: return 'punch';
    }
  }

  switch (st) {
    case 'blockstun': return 'block';
    case 'crouch': return f.holdBack ? 'block' : 'idle';
    case 'walk': return 'idle';   // 走路统一用 idle 图 + 程序化弹跳步
    case 'air': return 'jump';
    case 'hitstun': case 'knockdown': case 'getup': case 'ko': return 'hurt';
    case 'win': return 'win';
    default: return 'idle';
  }
}

/* ---------- 素材基准朝向（重要，改动前先读这段） ----------
   代码里 facing = +1 表示"朝右"。而 AI 出图**没有保证左右一致**，逐张量过（见
   README「素材基准朝向」），结果很反直觉：
     钢板：8 张全部朝右（尾巴在画面左侧）
     小狐狐：8 张里 7 张朝左（尾巴在画面右侧），只有 kick 朝右
   之前只把小狐狐的 punch / cast 标成 -1，其余按 +1 处理，结果她站着、走路、
   格挡、受击时立绘全被画反了 —— 玩家按 D 往右走，人却朝左，读起来就是
   "移动方向和面部不对"。而攻击反而是唯一方向正确的一批，于是出招前后立绘
   还会左右跳变（头发/尾巴换边），看起来像"一攻击就转身"。

   结构说明：CHAR_BASE 是整张图集的默认朝向，POSE_BASE 只登记例外。
   这样新加姿势忘了填，最多是"和同角色其它姿势一致"（只是镜像了一下），
   不会出现"一半朝左一半朝右"的割裂。
   重新跑 slice_sprites.py 生成新图之后，务必对着图核一遍这两张表。
   判断单张图朝向的可靠办法：**看尾巴在画面哪一侧** —— 尾巴长在背后，
   "尾巴在左" = 角色朝右。别靠脸/重心判断，正面 chibi 上它们几乎对称。 */
const CHAR_BASE = {
  // 小狐狐已整套换成侧身绿幕素材（shots/side/xiaohuhu -> _sheet_split.py 切出），
  // 同一张 sprite sheet 里 8 个姿势朝向天然一致，全部朝右，没有例外。
  xiaohuhu: 1,
  gangban: 1,      // 整套朝右（仍是旧的正面素材）
};
const POSE_BASE = {
  xiaohuhu: {},
  gangban: {},
};
function poseBase(charId, poseName) {
  const t = POSE_BASE[charId];
  if (t && t[poseName]) return t[poseName];
  return CHAR_BASE[charId] || 1;
}

/* ---------- 施法光球的原图坐标（左上角为原点） ----------
   数值是逐张量出来的：取图上"高亮 + 高饱和"那团区域的像素质心。
   小狐狐这颗在画面右侧（前手），钢板是右前方那团火。
   作用：手部蓄力光效、投射物出膛位置都对准"前手那颗球"，
   而不是写死 f.x + 42 —— 抬手位置对不上时，光效看起来就像"从肚子上飞出去"。 */
const CAST_ORB = {
  // 侧身施法图只有一颗冰球（前手推出），坐标按「b-r>110 的高饱和蓝色区域质心」实测。
  // 画布 285×438（本体 420 高），冰球质心 (251, 208)。换素材后必须重量，否则
  // 光效会从肚子或者空地上飞出去。
  xiaohuhu: { x: 251, y: 208 },
  gangban: { x: 294, y: 203 },                             // 单球前推，没有"背手球"
};

/* ---------- 程序化走路 / 跑步 ----------
   立绘只有静态姿势，根本没法逐帧摆腿。这里用"弹跳步"(hop-walk) 补出运动感：
   速度驱动步频 → 过渡态抬高、落地态压低（squash/stretch）、身体前倾、
   重心随支撑腿左右偏移。再配上脚步扬尘和跑步残影，读起来就是"在走/在跑"。
   所有量都按步幅归一，所以走得快步子自然就密，脚不会打滑。 */
// 步幅不是按"脚不打滑"定的——静态立绘没有独立的脚，打滑看不出来。
// 按视觉节奏定：走路 248px/s ÷ 100px ≈ 2.5 步/秒（真人快走），跑 445 ÷ 132 ≈ 3.4 步/秒。
// 之前取 34px，算出来 7 步/秒，播起来像高频抖动而不是走路。
const WALK_STRIDE = 100;
const RUN_STRIDE = 132;

function walkCycle(f) {
  if (f.state !== 'walk') return null;
  const spd = Math.abs(f.vx);
  if (spd < 24) return null;
  const running = !!f.running;
  const stride = running ? RUN_STRIDE : WALK_STRIDE;
  const steps = (f.walkPhase || 0) / stride;
  const s = Math.sin(steps * Math.PI);       // 每步一个正负循环
  const a = Math.abs(s);                     // 0=落地(两腿分开), 1=过渡(腿并拢最高)
  const stretch = running ? 0.085 : 0.055;   // 过渡态拔高多少
  const squash = running ? 0.060 : 0.042;    // 落地态压扁多少
  return {
    steps: steps, s: s, a: a, stride: stride, running: running,
    // 竖向缩放以"脚"为支点：过渡态(a=1)拔高、落地态(a=0)压扁。
    // 早先反过来写成了"过渡态压扁 + 整体抬升"，结果是角色在走路时悬空。
    sy: 1 - squash + (squash + stretch) * a,
    sx: 1 + squash * 0.85 - (squash + stretch) * 0.55 * a,
    bob: -(running ? 4.2 : 2.0) * a,     // 过渡态只带一点点腾空感
    lean: (running ? 0.135 : 0.062) + (running ? 0.030 : 0.016) * s,
    side: s * (running ? 3.2 : 1.8),
  };
}

/* ---------- 白色剪影缓存 ----------
   用 ctx.filter='brightness(x)' 做受击白闪在 Safari 上完全不生效，
   改为把立绘预渲染成纯白剪影缓存起来，叠加绘制，全浏览器一致。 */
function whiteSilhouette(p) {
  if (p._sil) return p._sil;
  const img = p.img;
  if (!img.naturalWidth) return null;
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  p._sil = c;
  return c;
}

/* ---------- 用立绘绘制角色 ---------- */
function drawSpriteFighter(ctx, f, bank, showBoxes) {
  const P = f.def.palette;
  const S = ((f.def.rig && f.def.rig.scale) || 1) * (f.scaleMul || 1);
  const poseName = spritePoseFor(f);
  const p = bank.get(poseName);
  if (!p || !p.img.naturalWidth) return false;

  const t = f.animT;

  // 重心偏移：正面 chibi 左右镜像后几乎看不出朝向，这是素材的硬限制。
  // 不改图的前提下，最有效的补充是"身体和影子错开"——人往前站、影子留在后面，
  // 读起来就是"重心压在面朝的那一侧"。朝左朝右各有 10px 的差异，比镜像本身明显得多。
  //
  // 施法（cast / superCast）单独加重：小狐狐那张图是正面双手托球，左右几乎对称，
  // 镜像之后玩家根本分不清朝哪边。这里用「蓄力后压 → 出手前压」的整身位移
  // 把发力方向补出来：起手 5px，出手时推到 13px，脚底不动、上半身压出去，
  // 读起来就是"往对侧推球"。位移是屏幕空间量，所以用 f.facing 而不是 F。
  const casting = !!(f.state === 'attack' && f.move
    && (f.move.pose === 'cast' || f.move.pose === 'superCast'));
  const castT = casting ? clamp(f.moveFrame / Math.max(1, f.move.startup || 1), 0, 1) : 0;
  let leanX = f.facing * (5 + (casting ? 8 * castT : 0));

  // 影子
  if (!f.noShadow) {
    ctx.save();
    const sh = clamp(1 - (GROUND_Y - f.y) / 260, 0.3, 1);
    ctx.globalAlpha = 0.26 * sh;
    ctx.fillStyle = '#0b1526';
    ctx.beginPath();
    ctx.ellipse(f.x - f.facing * 6, GROUND_Y + 4, 32 * sh * S, 8 * sh * S, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 超必杀气场
  if (f.superFlashT > 0) {
    ctx.save();
    const a = f.superFlashT / 34;
    const g = ctx.createRadialGradient(f.x, f.y - 70 * S, 8, f.x, f.y - 70 * S, 150 * S);
    g.addColorStop(0, 'rgba(255,255,255,' + (0.5 * a) + ')');
    g.addColorStop(0.35, hexA(P.fx, 0.4 * a));
    g.addColorStop(1, hexA(P.fx, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.x, f.y - 70 * S, 150 * S, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const k = bank.scale * S;
  const w = p.w * k;
  const h = p.h * k;
  const ax = p.ax * k;

  // 挤压拉伸 / 倒地旋转 / 受击后仰
  let sx = 1, sy = 1, rot = 0, pivotY = f.y;
  const crouching = f.state === 'crouch' || (f.state === 'attack' && f.move && f.move.crouch);
  if (crouching) { sy = 0.80; sx = 1.08; }
  if (f.state === 'air') {
    // 上升时略微拉长，下落时略微压扁
    const kk = clamp(-f.vy / 900, -1, 1);
    sy = 1 + kk * 0.05;
    sx = 1 - kk * 0.04;
  }
  if (f.state === 'knockdown' || f.state === 'ko') {
    if (f.grounded) { rot = -1.30; pivotY = f.y - h * 0.22; }
    else { rot = -0.75; pivotY = f.y - h * 0.30; }
  } else if (f.state === 'hitstun') {
    // 头部向受击方向甩出去
    rot = -0.16 * Math.min(1, f.stateT / 2);
  } else if (f.state === 'blockstun') {
    rot = 0.08 * Math.min(1, f.stateT / 2);
  }

  // 施法：往发力侧压身 + 出手时拉伸。正面图靠这两条才有"推出去"的方向感。
  // rot 会被 ctx.rotate(rot * f.facing) 乘一次朝向，所以这里只给无方向的正值。
  if (casting) {
    rot += 0.02 + 0.055 * castT;
    sy *= 1 - 0.045 * (1 - castT) + 0.02 * castT;   // 蓄力略蹲、出手略长
    sx *= 1 + 0.03 * Math.sin(castT * Math.PI);
  }

  // 走路 / 跑步：弹跳步叠加到已有变形上
  const wk = walkCycle(f);
  if (wk) {
    rot += wk.lean;
    sx *= wk.sx;
    sy *= wk.sy;
  }

  // 转身：翻面必须当帧生效。旧版前半段还画旧朝向、中点把宽度压到 0.34，
  // 结果是"按了键要等 4 帧才转"，而且转的瞬间人被压成一条——就是用户说的
  // "切换很奇怪、不跟手"。现在只留 3 帧极轻微横向挤压（sx 0.88）做甩劲。
  // F 只用于"内容镜像"（scale 的横向符号）。残影位置、重心前移、旋转一律用 f.facing。
  // F 只负责"内容镜像"：素材固有朝向 × 朝向。
  // 位移类偏移（残影位置、重心前移、手部光效）一律用 f.facing，
  // 旋转类（rotate）也用 f.facing —— 它们发生在屏幕空间，和素材怎么画的无关。
  const F = f.facing * poseBase(bank.id, poseName);
  if (f.turnT > 0) {
    const tp = 1 - f.turnT / TURN_ANIM;
    sx *= 1 - 0.12 * Math.sin(tp * Math.PI);
  }

  // 呼吸 (idle)
  let bob = 0;
  if (wk) bob = wk.bob;
  else if (f.state === 'idle' || f.state === 'intro') {
    bob = Math.sin(t * 0.09) * 1.6;
  }

  // 受击抖动
  const jit = f.jitter > 0 ? rand(-2.6, 2.6) : 0;

  // 跑步残影：只有跑起来才有，走的时候不出，避免糊
  if (wk && f.running) {
    for (let gi = 3; gi >= 1; gi--) {
      ctx.save();
      ctx.globalAlpha = 0.07 * gi;
      ctx.translate(f.x - f.facing * gi * 11 + jit, pivotY + bob);
      ctx.rotate(rot * f.facing);   // 旋转是屏幕空间量，不能用 F
      ctx.scale(F * sx, sy);
      ctx.scale(k, k);
      ctx.drawImage(p.img, -p.ax, -p.h, p.w, p.h);
      ctx.restore();
    }
  }

  // 出招残影：只有 8 张静态立绘，用拖影补出挥击的动势
  if (f.state === 'attack' && f.move) {
    const m = f.move;
    const inSwing = f.moveFrame >= m.startup - 1 && f.moveFrame <= m.startup + m.active + 3;
    if (inSwing) {
      for (let gi = 2; gi >= 1; gi--) {
        ctx.save();
        ctx.globalAlpha = 0.09 + gi * 0.05;
        ctx.translate(f.x - f.facing * gi * 13 + jit, pivotY + bob);
        ctx.rotate(rot * f.facing);   // 旋转是屏幕空间量，不能用 F
        ctx.scale(F * sx, sy);
        ctx.scale(k, k);
        ctx.drawImage(p.img, -p.ax, -p.h, p.w, p.h);
        ctx.restore();
      }
    }
  }

  ctx.save();
  ctx.translate(f.x + leanX + jit + (wk ? wk.side : 0), pivotY + bob);
  if (rot) ctx.rotate(rot * f.facing);   // 旋转是屏幕空间量，不能用 F
  ctx.scale(F * sx, sy);
  ctx.scale(k, k);

  ctx.drawImage(p.img, -p.ax, -p.h, p.w, p.h);

  // 施法：把"背手那颗球"压暗。
  // 两颗球一样亮的时候，玩家根本判断不出哪只手在发力 —— 这是这张对称立绘
  // 读不出朝向的根本原因。只压背侧、不动前侧，视线自然落到前手，对称感就断了。
  // multiply 混合让它像"背光"而不是糊一块黑；圆只比球大一圈，不会糊到脸。
  const orbCfg = casting ? CAST_ORB[bank.id] : null;
  if (orbCfg && orbCfg.back) {
    const bk = orbCfg.back;
    const bx0 = bk.x - p.ax, by0 = bk.y - p.h;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const dg = ctx.createRadialGradient(bx0, by0, 2, bx0, by0, 46);
    dg.addColorStop(0, 'rgba(92,108,134,1)');
    dg.addColorStop(0.62, 'rgba(158,172,196,1)');
    dg.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(bx0, by0, 46, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // 白闪（预渲染剪影叠加，替代 ctx.filter）
  if (f.flash > 0) {
    const sil = whiteSilhouette(p);
    if (sil) {
      ctx.globalAlpha = clamp(f.flash / 5, 0, 1) * 0.72;
      ctx.drawImage(sil, -p.ax, -p.h, p.w, p.h);
      ctx.globalAlpha = 1;
    }
  }

  ctx.restore();

  // 手部技能光效（贴在图前方）
  // 锚点不再是写死的 f.x + 42，而是从 CAST_ORB 反算"前手那颗球"的屏幕位置：
  // 依次带上镜像 F、挤压 sx/sy、缩放 k、以及整身倾角 rot。少乘一项，
  // 翻转之后光效就会跟球错开（左右朝向下错开的方向还不一样），看起来像"球在原地不动"。
  if (casting && f.moveFrame > f.move.startup * 0.5 && f.flash <= 0) {
    const orb = CAST_ORB[bank.id] || { x: p.w * 0.8, y: p.h * 0.5 };
    const ang = rot * f.facing;
    const cs = Math.cos(ang), sn = Math.sin(ang);
    const lx0 = F * sx * k * (orb.x - p.ax);
    const ly0 = sy * k * (orb.y - p.h);
    const hx = f.x + leanX + jit + lx0 * cs - ly0 * sn;
    const hy = pivotY + bob + lx0 * sn + ly0 * cs;
    // 出膛那 4 帧加一把爆亮，让"球从这只手飞出去"这件事有起跳点
    const burst = clamp((f.moveFrame - f.move.startup) / 4, 0, 1);
    const rr = h * 0.16 + 12 * burst;
    const g = ctx.createRadialGradient(hx, hy, 2, hx, hy, rr);
    g.addColorStop(0, 'rgba(255,255,255,' + (0.92 + 0.08 * burst) + ')');
    g.addColorStop(0.32, hexA(P.fx, 0.7 + 0.25 * burst));
    g.addColorStop(1, hexA(P.fx, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(hx, hy, rr, 0, TAU); ctx.fill();

    // 出膛气流：三条朝向侧的短横线往外抽。正面立绘左右对称，镜像本身读不出方向，
    // 但一组"往外走"的速度线是天然带方向的 —— 这是最省的一笔方向提示。
    if (f.moveFrame >= f.move.startup - 1) {
      const tt = clamp((f.moveFrame - f.move.startup + 1) / 9, 0, 1);
      const a2 = 0.5 * (1 - tt);
      if (a2 > 0.02) {
        ctx.save();
        ctx.strokeStyle = hexA(P.fx2, a2);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        for (let li = 0; li < 3; li++) {
          const y0 = hy + (li - 1) * 15;
          const x0 = hx + f.facing * (8 + Math.abs(li - 1) * 5 + 28 * tt);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 + f.facing * (28 - 10 * tt), y0);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  // 近身必杀的元素拖尾：让"带着火/冰冲出去"这件事看得见
  if (f.state === 'attack' && f.move && f.move.rank >= 3 && f.move.pose !== 'cast' && f.move.pose !== 'superCast') {
    const m = f.move;
    if (f.moveFrame >= m.startup && f.moveFrame <= m.startup + m.active + 4) {
      ctx.save();
      const cy = f.y - h * 0.5;
      const g = ctx.createRadialGradient(f.x, cy, 4, f.x, cy, h * 0.72);
      g.addColorStop(0, hexA(P.fx, 0.34));
      g.addColorStop(1, hexA(P.fx, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(f.x, cy, h * 0.72, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  if (showBoxes) drawDebug(ctx, f, null);
  return true;
}
