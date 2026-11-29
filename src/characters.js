'use strict';
/* =========================================================
   characters.js — 角色与招式数据（纯数据驱动，改这里就能调平衡）
   帧数据单位：逻辑帧（60fps）
   判定框：{x 朝前偏移, y 脚底向上偏移(负), w, h}
   ========================================================= */

/* 招式等级：用于连段取消规则（越大越"重"） */
const RANK = { lp: 1, lk: 1, c_lp: 1, hp: 2, hk: 2, c_hk: 1, jlp: 2, jhk: 2, sp1: 3, sp2: 3, sup: 4 };

/* 立绘(192px 高) 相对矢量占位形象(150px) 的判定框缩放 */
const HITBOX_SCALE_Y = 1.20;
const HITBOX_SCALE_X = 1.20;

function mkMove(id, o) {
  const m = {
    id: id,
    label: o.label || id,
    startup: 5, active: 3, recovery: 10,
    damage: 40, hitstun: 14, blockstun: 9, hitstop: 5,
    hitboxes: [{ x: 24, y: -104, w: 44, h: 24 }],
    low: false, overhead: false, knockdown: false, launch: 0,
    vx: 0, vy: 0, vxHold: false,
    hits: 1, hitEvery: 0,
    meterGain: 6, meterCost: 0,
    pose: 'punchL', fx: 'spark', sfx: 'swing',
    rank: RANK[id] || 1,
    crouch: false,
    projectile: null,
  };
  for (const k in o) m[k] = o[k];
  return m;
}

/* ---------- 通用通常技（角色间靠 reach/dmgMul 微调） ---------- */
function buildNormals(c) {
  const r = c.reach;
  const d = c.dmgMul;
  return {
    lp: mkMove('lp', {
      label: '轻拳', startup: 4, active: 3, recovery: 7,
      damage: Math.round(38 * d), hitstun: 14, blockstun: 9, hitstop: 5,
      hitboxes: [{ x: 26, y: -108, w: Math.round(58 * r), h: 26 }],
      pose: 'punchL', meterGain: 6,
    }),
    hp: mkMove('hp', {
      label: '重拳', startup: 9, active: 4, recovery: 17,
      damage: Math.round(86 * d), hitstun: 19, blockstun: 12, hitstop: 8,
      hitboxes: [{ x: 28, y: -114, w: Math.round(76 * r), h: 32 }],
      pose: 'punchH', meterGain: 9,
    }),
    lk: mkMove('lk', {
      label: '轻脚', startup: 6, active: 3, recovery: 10,
      damage: Math.round(42 * d), hitstun: 15, blockstun: 9, hitstop: 5,
      hitboxes: [{ x: 26, y: -78, w: Math.round(68 * r), h: 28 }],
      pose: 'kickL', meterGain: 6,
    }),
    hk: mkMove('hk', {
      label: '重脚', startup: 13, active: 5, recovery: 20,
      damage: Math.round(96 * d), hitstun: 22, blockstun: 14, hitstop: 10,
      hitboxes: [{ x: 28, y: -122, w: Math.round(86 * r), h: 48 }],
      pose: 'kickH', launch: -320, meterGain: 10,
    }),
    c_lp: mkMove('c_lp', {
      label: '蹲轻拳', startup: 4, active: 3, recovery: 8,
      damage: Math.round(32 * d), hitstun: 13, blockstun: 8, hitstop: 4,
      hitboxes: [{ x: 24, y: -66, w: Math.round(54 * r), h: 26 }],
      pose: 'crouchPunch', crouch: true, meterGain: 5,
    }),
    c_hk: mkMove('c_hk', {
      label: '扫腿', startup: 8, active: 4, recovery: 21,
      damage: Math.round(70 * d), hitstun: 20, blockstun: 12, hitstop: 9,
      hitboxes: [{ x: 28, y: -46, w: Math.round(92 * r), h: 52 }],
      pose: 'sweep', crouch: true, low: true, knockdown: true, meterGain: 9,
    }),
    jlp: mkMove('jlp', {
      label: '跳轻拳', startup: 4, active: 7, recovery: 8,
      damage: Math.round(40 * d), hitstun: 15, blockstun: 10, hitstop: 5,
      hitboxes: [{ x: 20, y: -78, w: Math.round(58 * r), h: 34 }],
      pose: 'airPunch', overhead: true, meterGain: 6,
    }),
    jhk: mkMove('jhk', {
      label: '跳重脚', startup: 7, active: 9, recovery: 10,
      damage: Math.round(78 * d), hitstun: 18, blockstun: 12, hitstop: 8,
      hitboxes: [{ x: 22, y: -86, w: Math.round(80 * r), h: 50 }],
      pose: 'airKick', overhead: true, meterGain: 8,
    }),
  };
}

/* =========================================================
   小狐狐 — 雪狐 · 冰系 · 控场型（远距离压制 / 对空强）
   ========================================================= */
const CHAR_XIAOHUHU = {
  id: 'xiaohuhu',
  name: '小狐狐',
  title: '雪狐 · 霜之舞',
  element: 'ice',
  statLine: '控场型 / 长手 / 对空强',
  reach: 1.1,
  dmgMul: 1.0,
  rig: { scale: 1.0 },
  palette: {
    skin: '#ffe9dd', skinShade: '#f2c4b1',
    hair: '#fbfdff', hairShade: '#dbe7f6', hairDark: '#c0d2ea',
    robe: '#fdfeff', robeShade: '#dfeaf8', robeAccent: '#9dc4e6',
    under: '#d8e8fa', ribbon: '#c8403d',
    eye: '#c73f57', earIn: '#ffd3dd',
    tail: '#fdfeff', tailShade: '#dde9f7',
    glow: '#8fd8ff', fx: '#a8e6ff', fx2: '#5fb8e8',
  },
  style: { hair: 'long', outfit: 'kimono', hat: false, flower: 'ribbon' },
  stats: {
    hp: 1000,
    // 走路 248px/s ≈ 1.29 身高/秒；跑起来 405px/s，半屏 400px 约 1.1s
    walkF: 248, walkB: 188,
    runF: 405,
    // jumpGravity 只作用于跳跃本身（上升/下落都更快，跳得利落不飘）；
    // gravity 留给击飞抛物线，改它会把浮空连段的手感全带偏。
    jumpV: -1250, jumpX: 250, jumpGravity: 4200, gravity: 2500,   // 跳高 ≈ 186px，5 帧到 107px
  },
  moves: null, // buildChar 里填
  specials: {
    sp1: mkMove('sp1', {
      label: '霜牙', cmd: 'L　远程冰弹',
      startup: 14, active: 1, recovery: 26,
      damage: 0, hitstop: 0, meterGain: 12,
      hitboxes: [], pose: 'cast', sfx: 'cast_ice',
      projectile: { speed: 430, damage: 82, life: 110, elem: 'ice' },
    }),
    sp2: mkMove('sp2', {
      label: '冰晶升', cmd: ';　对空升龙',
      startup: 5, active: 12, recovery: 30,
      damage: 112, hitstun: 26, blockstun: 14, hitstop: 10,
      hitboxes: [{ x: 18, y: -168, w: 66, h: 104 }],
      vy: -880, launch: -520, pose: 'dp', sfx: 'cast_ice',
      meterGain: 14, fx: 'ice',
    }),
    sup: mkMove('sup', {
      label: '绝对零度', cmd: '空格　超必杀（气满）',
      startup: 16, active: 26, recovery: 30,
      damage: 42, hitstun: 24, blockstun: 16, hitstop: 6,
      hitboxes: [{ x: 16, y: -176, w: 236, h: 172 }],
      hits: 6, hitEvery: 4, pose: 'superCast', sfx: 'super',
      meterCost: 100, meterGain: 0, fx: 'ice', isSuper: true,
    }),
  },
};

/* =========================================================
   钢板 — 粉狐 · 火系 · 突进型（贴身连段 / 机动高）
   ========================================================= */
const CHAR_GANGBAN = {
  id: 'gangban',
  name: '钢板',
  title: '炎狐 · 桃花火',
  element: 'fire',
  statLine: '突进型 / 连段强 / 高速',
  // 血 / 手长 / 伤害倍率：原来 950 / 0.94 / 0.96，三条同时低于小狐狐
  // （1000 / 1.10 / 1.00），而这三条会互相放大 —— 手短要更贴脸，血少贴脸换血必亏，
  // 伤害低换血亏得更多，结果"移速快"这个唯一优势变成"更快地进入不利距离"。
  // AI 对 AI 实测胜率只有 31%（`node balance.js 400`）。这里把血量与倍率补到齐平、
  // 射程补到 1.0（略短于对手的 1.1，保留她"长手控场"的定位），实测回到 45% 附近。
  reach: 1.0,
  dmgMul: 1.0,
  rig: { scale: 0.96 },
  palette: {
    skin: '#ffe9dd', skinShade: '#f2c4b1',
    hair: '#f9bcc8', hairShade: '#e793a6', hairDark: '#d47e93',
    robe: '#b9ddf2', robeShade: '#8fc3de', robeAccent: '#fdfdff',
    under: '#fdfdff', skirt: '#3b4a6b', skirtLine: '#7f93b8', ribbon: '#2b3550',
    eye: '#c9414f', earIn: '#ffd3dd',
    tail: '#f9c6d0', tailShade: '#eaa0b1',
    hat: '#ddd0bb', hatShade: '#c3b49c',
    flower: '#c0392b', flowerLight: '#e8603f',
    glow: '#ff9a5c', fx: '#ffb066', fx2: '#ff5a24',
  },
  style: { hair: 'bob', outfit: 'cardigan', hat: true, flower: 'flower' },
  stats: {
    hp: 1000,
    walkF: 282, walkB: 212,
    runF: 445,
    jumpV: -1250, jumpX: 268, jumpGravity: 4200, gravity: 2500,   // 跳高 ≈ 186px（横向更远）
  },
  specials: {
    sp1: mkMove('sp1', {
      label: '炎尾冲', cmd: 'L　前冲突进',
      startup: 8, active: 14, recovery: 24,
      damage: 34, hitstun: 18, blockstun: 10, hitstop: 4,
      hitboxes: [{ x: 22, y: -112, w: 74, h: 82 }],
      hits: 3, hitEvery: 5, vx: 540, vxHold: true,
      pose: 'dashAttack', sfx: 'cast_fire', meterGain: 12, fx: 'fire',
    }),
    sp2: mkMove('sp2', {
      label: '升焰踢', cmd: ';　对空升龙',
      startup: 6, active: 11, recovery: 28,
      damage: 102, hitstun: 24, blockstun: 14, hitstop: 10,
      hitboxes: [{ x: 16, y: -172, w: 66, h: 106 }],
      vy: -820, launch: -500, pose: 'dpKick', sfx: 'cast_fire',
      meterGain: 14, fx: 'fire',
    }),
    /* 铁头撞：单次命中，不拆段。
       设计上和「多段突进」是两种手感，不能直接把 8 段压成 1 段：
         - 多段的爽感分散在"连打"上，单段的爽感只能压在这一下，所以顿帧 14 帧
           （233ms，接近街霸重击的 2 倍）、震屏 15px、命中加白闪。
         - 蓄力 17 帧（284ms，后坐 9 + 急停 3 + 判定前置 6）是给对手的读招窗口 ——
           单发 200 伤必须有代价，不然变成"气满即抽奖"。
         - 蓄力期不给正向初速（vxFrom 14），出招那 22 帧才把速度打到 820。
           普通 vxHold 从第 1 帧就生效，蓄力期会先冲出去，撞成空招。

       【范围 + 跑动】这是三个数字联动的结果，改之前先想清楚：
         - vxFrom 14：后坐 9 帧 + 急停 3 帧，读招窗口 233ms，够对手反应
         - startup 20：判定从第 20 帧才开 —— **比起跑晚 6 帧**。这是让"跑动看得见"的关键：
           如果判定跟着起跑一起开（startup = vxFrom），站在 160px 内按超必杀会第 1 帧
           就撞上，腿一帧都没动，等于又变回"一张图平移"。晚 6 帧 = 先跑 82px 才开判定，
           于是**任何距离都至少跑 6 帧**，跑步动作必定出现在画面上。
         - active 34 帧：覆盖跑动的后半 + 滑停段 [20, 54)
         射程 = 判定框前缘 115px + 判定期内冲刺 300px + 滑停 ~70px − 后撤 66px ≈ 420px。
         旧版 active 只有 5 帧、判定框 115px，只有贴身和卡好点能中，中距离冲过去是空招。

       【跑动】冲刺段不画那张低头静态图，改用 walk1/2/3 循环（见 sprites.js 的
       spritePoseFor）。静态图读得出"顶"、读不出"跑"；撞上（dashStopped）之后立刻
       切回 headbutt 帧，那一刻才是"头顶出去"的定格。 */
    /* 【必中区】catchRange：起跑那一帧对手若在 300px 内，这一发必定命中。
       为什么要有这个东西：铁头撞是"命令投"型超必杀 —— 一旦锁定就不可防御、
       不可靠跳躲，代价是只在 300px 内成立，超出范围冲出去 1.2 秒白给。
       格斗游戏里"必中"必须有一个明确的反制轴，这里选的是距离轴（不是防御轴、
       也不是跳跃轴），因为玩家在 960 宽的屏幕上能直观读出"离得太远"这件事。 */
    /* 【后坐蓄力】用户要"冲击感更强 + 带后撤蓄力 + 保持命中率"，这三个诉求互相打架：
         后撤会让角色离对手更远，命中率必然掉；而"更有冲击力"最有效的做法恰恰是
         让动作在爆发前反向运动一次（anticipation）—— 拳击的后手拳、拉弓、蹲跳，
         全是先反向后正向。所以不做"取消后撤"，而是把后撤做成**招式的一部分**，
         再从判定逻辑上把这段位移补掉。

       三拍节奏（总 72 帧，和原来的 24/30/18 一样长，不拖节奏）：
         拍 1 后坐 [1, 10]   9 帧：vx 反向给 700，逐帧 ×0.80 打滑衰减，实退 ≈ 66px。
                              读起来是"脚底在雪地上擦退"，不是"被推了一下"。
         拍 2 顿点 [11, 13]  3 帧：vx 硬归零。这 3 帧是整套的关键 ——
                              "急停"比"连续动作"更有力，玩家在这里读到"他要来了"。
         拍 3 爆发 [14, 36] 22 帧：820px/s 冲出去。起跑帧同时蹬地扬尘 + 震屏。
       后撤 9 帧是刻意压短的：>12 帧就不是"蓄力"而是"后跳"了，会被读成逃跑。 */
    sup: mkMove('sup', {
      label: '钢壳铁头', cmd: '空格　超必杀（气满）',
      // startup 20 = 起跑帧 14 + 6，仍然保持"判定比起跑晚 6 帧"这条铁律
      // （见下方 startup 注释）。active 30→34 是因为后撤吃掉 66px 净位移，
      // 判定窗口不加长，380px 那一档就会从"能撞到"掉成"空招"。
      startup: 20, active: 34, recovery: 18,
      // 顿帧 14 → 18（300ms）：单发重击的全部重量只能压在这一下，
      // 而 14 帧在 60fps 下只有 233ms，玩家刚反应过来画面就继续了。
      damage: 200, hitstun: 34, blockstun: 20, hitstop: 18,
      // 判定框必须"够高"：空中受击框是 AIR_TUCK(16)+HURT_H_AIR(158)=174 高，
      // 脚底离地后整块往上抬。跳高 186 时受击框占 -360~-202，
      // 这里判定框顶边 -212*1.2=-254，正好咬住 -254~-202 这 52px —— 也就是说
      // "从起跳到最高点"整个人都在判定里，跳过去躲这招不成立。
      // 宽度反而要收（96→80）：判定框前缘 = (x+w)*1.2 = 115px，冲多远就多打 115px，
      // 框画宽一点射程就虚增一大截，玩家会觉得"我明明离得挺远也中了"。
      hitboxes: [{ x: 16, y: -212, w: 80, h: 206 }],
      launch: -320, knockback: 660, knockdown: false,
      // 冲刺 14→32（18 帧 ≈ 252px）+ 滑停 ~70px + 判定框前缘 115px，
      // 扣掉后撤 57px 后物理射程 ≈ 380px。
      // 少于这个长度，"跑动帧"根本放不出来（一按就撞上）；多于这个长度，
      // 460px 站着不动也能撞到，那这招就不是"必中区"而是"全屏超杀"了。
      vx: 820, vxHold: true, vxFrom: 14, vxTo: 32,
      // 后坐蓄力三拍（见上方【后坐蓄力】）：反向初速 + 打滑衰减 + 硬急停
      backVx: 760, backFrom: 1, backTo: 10, backHold: 3,
      // 必中区 300 不变 —— 但参照点从"起跑帧的位置"改到"按下帧的位置"，
      // 也就是把那 66px 后撤从距离里扣掉。不这么做的话，原来 300 的必中区
      // 会被自己的后撤吃掉 66px，实际只剩 234（玩家会说"我明明够近却没中"）。
      unblockable: true, catchRange: 300,
      pose: 'headbutt', sfx: 'iron', impact: 'iron',
      meterCost: 100, meterGain: 0, fx: 'fire', isSuper: true,
    }),
  },
};

/* ---------- 组装 ---------- */
function buildChar(def) {
  const c = Object.assign({}, def);
  c.moves = Object.assign(buildNormals(c), c.specials);
  // 通常技继承元素特效色
  for (const k in c.moves) {
    const m = c.moves[k];
    if (m.fx === 'spark') m.fx = c.element;
    m.color = c.palette.fx;
    m.color2 = c.palette.fx2;
    // AI 立绘比矢量占位形象更高，判定框按比例同步放大，保持"看得见就打得中"
    for (const b of m.hitboxes) {
      b.x = b.x * HITBOX_SCALE_X;
      b.y = b.y * HITBOX_SCALE_Y;
      b.h = b.h * HITBOX_SCALE_Y;
      b.w = b.w * HITBOX_SCALE_X;
    }
  }
  return c;
}

const CHAR_LIST = [buildChar(CHAR_XIAOHUHU), buildChar(CHAR_GANGBAN)];
const CHAR_BY_ID = {};
CHAR_LIST.forEach((c) => { CHAR_BY_ID[c.id] = c; });
