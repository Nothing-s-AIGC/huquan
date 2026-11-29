'use strict';
/* =========================================================
   sprites.js — AI 生成立绘的加载与绘制
   资源：assets/sprites/{charId}/{pose}.png（由 slice_sprites.py 切出）
   数据：src/sprite-data.js（自动生成，含每个动作的尺寸与脚底锚点）
   ========================================================= */

const SPRITE_BASE = 'assets/sprites/';

// 素材重做之后，浏览器会拿着缓存里的旧 PNG 继续画 —— 图上明明换了、页面里还是老样子，
// 而且看不出任何报错，最容易误判成"没替换进去"。给图片 URL 挂一个版本号破缓存。
// 只在 http/https 下挂：file:// 协议下带 query 会被当成文件名的一部分直接 404，
// 而双击 index.html 离线玩是这个项目的正门，不能为了缓存把它搞坏。
// 用 typeof 兜一层：单元测试在 node 的 vm 沙箱里跑这个文件，那里没有 location。
const SPRITE_VER = '20261129b';
const SPRITE_URL_VER = (typeof location !== 'undefined' && /^https?:$/.test(location.protocol))
  ? '?v=' + SPRITE_VER : '';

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
      img.src = SPRITE_BASE + id + '/' + p.file + SPRITE_URL_VER;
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
      case 'headbutt': return dashRunFrameFor(f) || 'headbutt';
      default: return 'punch';
    }
  }

  switch (st) {
    case 'blockstun': return 'block';
    case 'crouch': return f.holdBack ? 'block' : 'idle';
    case 'walk': {
      // 有走路帧就用走路帧，没有（新角色还没做、或者速度还不够）就退回 idle。
      // 退回是安全的：bank.get() 找不到 walk1 也会自己落到 idle，这里只是提前一点。
      const wf = walkFrameFor(f);
      return wf || 'idle';
    }
    case 'air': return 'jump';
    case 'hitstun': case 'knockdown': case 'getup': case 'ko': return 'hurt';
    case 'win': return 'win';
    default: return 'idle';
  }
}

/* ---------- 素材基准朝向（重要，改动前先读这段） ----------
   代码里 facing = +1 表示"朝右"，素材原图的固有朝向必须登记在这里，填错的后果
   是"按 D 往右走、人却朝左"，比任何手感问题都致命。

   现状：两个角色的战斗位都已换成「侧身 + 绿幕」素材（shots/side/<角色>_side），
   每套 8 张都用同一组参考图逐张生成，朝向天然一致，**全部朝右**，没有例外。

   历史包袱（别当成当前状态）：最早那套小狐狐正面图是 8 张里 7 张朝左、只有
   kick/cast 朝右，于是 POSE_BASE 里逐条登记过例外。那套图留档在
   shots/sprites_backup_front/，不参与构建。这也是为什么下面还留着 POSE_BASE
   这个结构 —— 换新素材时如果又出现"个别张反了"，往这里填就行，不用改调用点。

   结构说明：CHAR_BASE 是整张图集的默认朝向，POSE_BASE 只登记例外。新加姿势
   忘了填，最多是"和同角色其它姿势一致"（只是镜像了一下），不会出现"一半朝左
   一半朝右"的割裂。
   判断单张图朝向的可靠办法：**看尾巴在画面哪一侧** —— 尾巴长在背后，
   "尾巴在左" = 角色朝右。别靠脸/重心判断，正面 chibi 上它们几乎对称。 */
const CHAR_BASE = {
  xiaohuhu: 1,     // 侧身绿幕素材，8 张全部朝右
  gangban: 1,      // 同上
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
   只对 pose:'cast' / 'superCast' 的招生效 —— 目前只有小狐狐的霜牙用得上。
   作用：手部蓄力光效、投射物出膛位置都对准"前手那颗球"，
   而不是写死 f.x + 42 —— 抬手位置对不上时，光效看起来就像"从肚子上飞出去"。 */
const CAST_ORB = {
  // 侧身施法图只有一颗冰球（前手推出），坐标按「b-r>110 的高饱和蓝色区域质心」实测。
  // 画布 285×438（本体 420 高），冰球质心 (251, 208)。换素材后必须重量，否则
  // 光效会从肚子或者空地上飞出去。
  xiaohuhu: { x: 251, y: 208 },
  // 钢板现在没有 pose:'cast' 的招（sp1 突进、sp2 升龙、超必杀突进），这条暂时用不到，
  // 留着是为了以后给她加远程技时不用再现量：火焰球质心，画布 306×438。
  gangban: { x: 259, y: 212 },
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
// 冲刺类招（铁头撞 vx=820）专用的步幅。套 WALK_STRIDE 会算出 8 步/秒的高频抖动，
// 170 对应约 4.8 步/秒 —— 读起来是"低头小跑撞过去"，不是"站在冰面上滑"。
const DASH_STRIDE = 170;

/* ---------- 走路三帧的切换 ----------
   三帧一个 stride（一步）：
     walk1 接触 —— 前脚跨到最前、后脚尖点地
     walk2 过渡 —— 双腿收拢、一腿抬起、身体最高
     walk3 蹬地 —— 前腿在身下承重、后腿后伸
   三张图在 _walk_batch.py 里已经对齐到同一个画布坐标（头顶同高、脚底同线、
   躯干重心同 x），所以这里只负责切帧，不做任何补偿位移 —— 一旦开始补偿，
   就等于承认素材没对齐，越补越飘。

   帧率：走 248px/s ÷ 100px ≈ 2.5 步/秒 × 3 帧 ≈ 7.4 帧/秒；跑 445 ÷ 132 ≈ 3.4 步/秒
   × 3 ≈ 10 帧/秒。都是常规视觉节奏，硬切不会有"顿"的感觉。 */
const WALK_FRAMES = ['walk1', 'walk2', 'walk3'];

function walkFrameFor(f) {
  if (f.state !== 'walk') return null;
  const spd = Math.abs(f.vx);
  if (spd < 24) return null;                 // 还没真动，保持 idle，别一碰方向键就抽帧
  const stride = f.running ? RUN_STRIDE : WALK_STRIDE;
  const p = (f.walkPhase || 0) / stride;     // 0~1 = 走完一步
  const frac = ((p % 1) + 1) % 1;
  const i = Math.min(2, Math.floor(frac * 3));
  return WALK_FRAMES[i];
}

/* ---------- 冲刺招的跑动帧 ----------
   为什么需要这个：铁头撞的素材是一张"低头顶出去"的静态图，它读得出"顶"，读不出"跑"。
   玩家按了超必杀，看到的是一个人**定格着平移**过去，像被传送带推着走 —— 这是 2D 格斗里
   最廉价的那种突进感。三帧走路素材躺在那儿不用，纯属浪费。

   所以冲刺窗口 [vxFrom, vxTo] 里切到 walk1/2/3 循环，撞上（dashStopped）或冲完立刻
   切回 headbutt 定格 —— 于是整段读起来是"跑过去 → 顶住"，而不是"顶着一张图滑过去"。

   换帧节奏 3 帧/张：820px/s 走 170px 一步 ≈ 12.4 帧/步，一步三张图 → 每张约 4.1 帧。
   按 4 帧换的话 15 帧冲刺只够换 3 次（刚过一个循环），腿看着是"抖了一下"；
   按 3 帧换能换 5 次，才是连续的跑步感。 */
const DASH_RUN_FRAME_TICKS = 3;

function dashRunFrameFor(f) {
  const m = f.move;
  if (!m || m.vxFrom === undefined) return null;
  if (f.dashStopped) return null;            // 已经顶住对手了，定格的低头帧才对
  if (f.moveFrame < m.vxFrom) return null;   // 还没起跑
  const end = m.vxTo === undefined ? m.vxFrom + 12 : m.vxTo;
  if (f.moveFrame > end) return null;        // 冲完了，回到 headbutt 收招
  const t = Math.floor((f.moveFrame - m.vxFrom) / DASH_RUN_FRAME_TICKS);
  return WALK_FRAMES[t % WALK_FRAMES.length];
}

function walkCycle(f) {
  // 冲刺招的跑动帧也要吃这套起伏，否则腿在动、身体却像一块板 —— 那比不动还怪。
  // 冲刺段没有 walkPhase（那是走路物理累加的），用 moveFrame 换算成同样的"步"单位。
  const dashRun = !!dashRunFrameFor(f);
  if (f.state !== 'walk' && !dashRun) return null;
  const spd = Math.abs(f.vx);
  if (!dashRun && spd < 24) return null;
  const running = dashRun ? true : !!f.running;   // 冲刺按跑步档，起伏更大
  const stride = running ? RUN_STRIDE : WALK_STRIDE;
  const steps = dashRun
    ? (f.moveFrame - f.move.vxFrom) / (DASH_RUN_FRAME_TICKS * WALK_FRAMES.length)
    : (f.walkPhase || 0) / stride;
  const s = Math.sin(steps * Math.PI);       // 每步一个正负循环
  const a = Math.abs(s);                     // 0=落地(两腿分开), 1=过渡(腿并拢最高)
  // 有了真帧之后 squash/stretch 砍到原来的大约一半。三帧本身已经带着腿部屈伸，
  // 再叠一道 5.5% 的挤压会有"压弹簧"的味道 —— 看着不像腿在动，像整个人被踩了一脚。
  // 保留一半是为了：真帧只是三个离散姿势，帧与帧之间那点起伏还得靠变形补。
  const stretch = running ? 0.045 : 0.026;   // 过渡态拔高多少
  const squash = running ? 0.032 : 0.020;    // 落地态压扁多少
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

/* 素材底部留白补偿 —— 这是"脚显示不完整"的真正原因。
   处理脚本（_apply_side.py / _apply_walk.py / _pose_batch.py）输出时，
   内容底边（alpha 最低行）统一停在画布底边往上 6px（走/跑帧 7px），
   而这里是拿**画布底边**对齐脚底的：drawImage 的 -p.h 意味着图底贴在 pivotY。
   于是整个角色离地 6 * k ≈ 2.6px。

   单看不明显，但走路/跑步时 walkCycle 还会叠 2.0~4.2px 的腾空 bob，
   合计最多 6.8px —— 脚和影子之间空出一条缝，读起来就是"脚没画完 / 人在飘"。

   所以绘制时把图整体往下挪 6px，让**内容底边**精确落在 pivotY：
     dy = -p.h + FOOT_PAD  →  图坐标 432 映射到 canvas 的 0，正是脚底。
   这个偏移在 scale(sy) 之内，压扁/拔高时脚底依然不跑（内容底恒在 0）。
   数值取 6 而不是逐 pose 精确值：走/跑帧是 7，差 1 素材像素 = 0.44 屏幕像素，
   肉眼无差；真要精确就得让生成脚本把 footBottom 写进 sprite-data。 */
const FOOT_PAD = 6;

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

  // 铁头撞：素材本身只是"弯腰低头"，静态图里读不出"正在往前顶"—— 那个势头得靠
  // 位移和角度补。
  // 后坐蓄力版把这一段的读法拆成三拍（和 fighter.js 的 backVx 一一对应）：
  //   后坐 hbBack：整个人往后仰 + 蹲低，重心越压越低（"把力量攒起来"）
  //   急停 hbHold：从后仰**翻转**到前压 —— 这一次折刀是全套最有劲的一帧，
  //               因为它把"攒"直接变成了"要放"
  //   爆发 hbGo  ：冲刺段继续前压，跑动中还额外压 5°
  // 三个系数都靠 moveFrame 算，不新增状态，抓帧脚本能逐帧复现。
  const headbutt = !!(f.state === 'attack' && f.move && f.move.pose === 'headbutt');
  const hbm = headbutt ? f.move : null;
  const backSpan = hbm && hbm.backVx !== undefined ? Math.max(1, hbm.backTo - hbm.backFrom) : 1;
  const holdSpan = hbm && hbm.backVx !== undefined ? Math.max(1, hbm.vxFrom - hbm.backTo) : 1;
  const hbBack = hbm && hbm.backVx !== undefined
    ? clamp((f.moveFrame - hbm.backFrom) / backSpan, 0, 1) : 0;
  const hbHold = hbm && hbm.backVx !== undefined
    ? clamp((f.moveFrame - hbm.backTo) / holdSpan, 0, 1) : 0;
  const hbWind = headbutt ? clamp(f.moveFrame / Math.max(1, f.move.startup || 1), 0, 1) : 0;
  const hbGo = headbutt ? clamp((f.moveFrame - f.move.startup) / 4, 0, 1) : 0;
  // 冲刺跑动段：这一段换成了 walk 帧（真跑动），但跑姿素材是"直立跑"，
  // 不额外压身的话读起来只是"跑过去撞"，不是"低着头冲撞"。
  // 角度给小 —— 跑动帧的脚是画在图里的，整张图转多了会像要扑倒。
  const hbRunOn = headbutt && !f.dashStopped && f.move.vxFrom !== undefined
    && f.moveFrame >= f.move.vxFrom
    && f.moveFrame <= (f.move.vxTo === undefined ? 1e9 : f.move.vxTo);
  if (headbutt) {
    if (hbm.backVx !== undefined) {
      // 后坐往后、急停往前，两个相位之间是硬切换（不做平滑）——
      // 平滑会把"折刀"糊成"慢慢转身"，那股劲就没了。
      leanX += f.facing * (-11 * hbBack + 13 * hbHold + (hbRunOn ? 9 : 0));
    } else {
      leanX += f.facing * (-14 * hbWind + 22 * hbGo + (hbRunOn ? 9 : 0));
    }
  }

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

  // 铁头撞：绕脚底旋转。素材的弯腰角在 Q 版大头上只到"半低头"，再压 9° 才是
  // "头顶朝前"的读法。
  // 后坐段反向仰 6°（越攒越仰），急停段翻回前压 4°，冲刺跑动段再压 5°。
  // 仰 → 折 → 压 这条曲线比单一方向的"渐压"更能读出"憋了一下"。
  if (headbutt) {
    if (hbm.backVx !== undefined) {
      // 蹬地瞬间的拉伸：起跑后第 1 帧到顶，3 帧内收回。三角形而不是平台，
      // 因为"被压扁 → 弹长 → 回正"这三帧本身就是打击感的一部分。
      // 方向是**横向**拉长（冲刺方向），不是纵向拔高 —— 数值抄了纵的就变成"跳了一下"。
      const hbStretch = Math.max(0, 1 - Math.abs(f.moveFrame - hbm.vxFrom - 1) / 3);
      // 蹬地那 3 帧额外前压 7°：跑姿素材是直立的，不加这一道，起跑瞬间只是"变快了"，
      // 不是"被自己蹬出去的"。和 hbGo（判定前的前压）分开，是因为 hbGo 要等到
      // startup 才生效，而"冲出去"的观感必须落在起跑那一帧。
      rot += -0.105 * hbBack + 0.075 * hbHold + 0.20 * hbGo
        + (hbRunOn ? 0.085 : 0) + 0.12 * hbStretch;
      sy *= 1 - 0.045 * hbBack - 0.075 * hbHold + 0.05 * hbGo - 0.055 * hbStretch;
      sx *= 1 + 0.035 * hbBack - 0.05 * hbHold + 0.065 * hbStretch;
    } else {
      rot += -0.06 * hbWind + 0.20 * hbGo + (hbRunOn ? 0.085 : 0);
      sy *= 1 + 0.05 * hbGo - 0.02 * hbWind;
    }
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
      ctx.drawImage(p.img, -p.ax, -p.h + FOOT_PAD, p.w, p.h);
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
        ctx.drawImage(p.img, -p.ax, -p.h + FOOT_PAD, p.w, p.h);
        ctx.restore();
      }
    }
  }

  ctx.save();
  ctx.translate(f.x + leanX + jit + (wk ? wk.side : 0), pivotY + bob);
  if (rot) ctx.rotate(rot * f.facing);   // 旋转是屏幕空间量，不能用 F
  ctx.scale(F * sx, sy);
  ctx.scale(k, k);

  ctx.drawImage(p.img, -p.ax, -p.h + FOOT_PAD, p.w, p.h);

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
      ctx.drawImage(sil, -p.ax, -p.h + FOOT_PAD, p.w, p.h);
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
