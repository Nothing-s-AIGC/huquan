'use strict';
/* =========================================================
   render.js — 舞台 + 角色绘制（程序化矢量，占位美术）
   坐标：以"骨盆"为原点的局部空间，x 朝前为正，y 向下为正
   角度：0° = 正前(+x)，90° = 正下(+y)
   TODO: 替换为正式美术（sprite sheet），保留同一套 pose 参数即可对接
   ========================================================= */

/* ---------------- 舞台 ---------------- */
const SnowField = (function () {
  const rnd = seeded(20261128);
  const flakes = [];
  for (let i = 0; i < 90; i++) {
    flakes.push({
      x: rnd() * VIEW_W,
      y: rnd() * VIEW_H,
      r: 0.8 + rnd() * 2.4,
      sp: 14 + rnd() * 42,
      drift: (rnd() - 0.5) * 26,
      ph: rnd() * TAU,
      a: 0.25 + rnd() * 0.5,
    });
  }
  return flakes;
})();

function drawStage(ctx, t) {
  // 天空
  const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, '#101a2e');
  sky.addColorStop(0.40, '#2c4468');
  sky.addColorStop(0.68, '#6d8fb4');
  sky.addColorStop(1, '#c3d7e8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, GROUND_Y);

  // 月亮
  ctx.save();
  const mg = ctx.createRadialGradient(768, 88, 6, 768, 88, 104);
  mg.addColorStop(0, 'rgba(226,240,255,0.85)');
  mg.addColorStop(0.22, 'rgba(190,216,245,0.28)');
  mg.addColorStop(1, 'rgba(190,216,245,0)');
  ctx.fillStyle = mg;
  ctx.fillRect(650, -20, 240, 240);
  ctx.fillStyle = '#f2f8ff';
  ctx.beginPath(); ctx.arc(768, 88, 25, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(206,226,247,0.5)';
  ctx.beginPath(); ctx.arc(760, 82, 5, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(776, 96, 3.4, 0, TAU); ctx.fill();
  ctx.restore();

  // 远山
  ctx.fillStyle = 'rgba(30,48,72,0.55)';
  ctx.beginPath();
  ctx.moveTo(-20, 336);
  ctx.lineTo(90, 262); ctx.lineTo(184, 310); ctx.lineTo(272, 244);
  ctx.lineTo(362, 316); ctx.lineTo(472, 266); ctx.lineTo(584, 322);
  ctx.lineTo(702, 272); ctx.lineTo(822, 318); ctx.lineTo(980, 278);
  ctx.lineTo(980, 402); ctx.lineTo(-20, 402);
  ctx.closePath(); ctx.fill();

  // 湖面
  const lake = ctx.createLinearGradient(0, 332, 0, 392);
  lake.addColorStop(0, 'rgba(146,182,215,0.9)');
  lake.addColorStop(1, 'rgba(186,212,234,0.95)');
  ctx.fillStyle = lake;
  ctx.fillRect(0, 332, VIEW_W, 60);
  ctx.save();
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 9; i++) {
    const y = 338 + i * 6;
    const w = 44 - i * 3 + Math.sin(t * 0.05 + i) * 8;
    ctx.fillStyle = 'rgba(232,246,255,0.65)';
    ctx.fillRect(768 - w / 2 + Math.sin(t * 0.03 + i * 1.7) * 5, y, w, 1.4);
  }
  ctx.restore();

  // 雪岸
  ctx.fillStyle = '#dfeaf3';
  ctx.beginPath();
  ctx.moveTo(0, 392);
  ctx.bezierCurveTo(220, 380, 420, 400, 620, 388);
  ctx.bezierCurveTo(780, 379, 880, 392, 960, 386);
  ctx.lineTo(960, 412); ctx.lineTo(0, 412);
  ctx.closePath(); ctx.fill();

  // 松树（上尖下宽 + 雪帽）
  function pine(x, baseY, h, dark, snow) {
    ctx.fillStyle = '#222c3c';
    ctx.fillRect(x - 2.5, baseY - h * 0.16, 5, h * 0.16);
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.moveTo(x, baseY - h);
    ctx.lineTo(x + h * 0.33, baseY - h * 0.10);
    ctx.quadraticCurveTo(x, baseY - h * 0.02, x - h * 0.33, baseY - h * 0.10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(x, baseY - h);
    ctx.lineTo(x + h * 0.155, baseY - h * 0.52);
    ctx.quadraticCurveTo(x, baseY - h * 0.46, x - h * 0.155, baseY - h * 0.52);
    ctx.closePath(); ctx.fill();
  }
  const rnd = seeded(77);
  for (let i = 0; i < 16; i++) {
    const x = -8 + i * 66 + (rnd() - 0.5) * 46;
    const h = 58 + rnd() * 62;
    const base = 396 + (rnd() - 0.5) * 12;
    const al = 0.50 + rnd() * 0.38;
    pine(x, base, h, 'rgba(26,40,58,' + al.toFixed(2) + ')', 'rgba(202,222,240,' + (al * 0.82).toFixed(2) + ')');
  }

  // 雾气：把树线推远，避免"栅栏感"
  const haze = ctx.createLinearGradient(0, 296, 0, 424);
  haze.addColorStop(0, 'rgba(158,188,220,0)');
  haze.addColorStop(0.55, 'rgba(166,196,226,0.38)');
  haze.addColorStop(1, 'rgba(176,204,230,0.62)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 296, VIEW_W, 128);

  // 路灯
  function lamp(x, baseY) {
    ctx.strokeStyle = '#26313f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x, baseY); ctx.lineTo(x, baseY - 96); ctx.stroke();
    ctx.fillStyle = '#1e2833';
    ctx.beginPath(); ctx.moveTo(x, baseY - 96); ctx.lineTo(x + 15, baseY - 92); ctx.lineTo(x + 15, baseY - 106); ctx.closePath(); ctx.fill();
    const g = ctx.createRadialGradient(x + 14, baseY - 100, 2, x + 14, baseY - 100, 66);
    g.addColorStop(0, 'rgba(255,208,130,0.95)');
    g.addColorStop(0.35, 'rgba(255,176,92,0.28)');
    g.addColorStop(1, 'rgba(255,176,92,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 52, baseY - 170, 134, 134);
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(x + 14, baseY - 100, 5, 0, TAU); ctx.fill();
  }
  lamp(92, 400); lamp(868, 400);

  // 地面
  const gd = ctx.createLinearGradient(0, GROUND_Y - 12, 0, VIEW_H);
  gd.addColorStop(0, '#f2f8fd');
  gd.addColorStop(0.10, '#e2ecf6');
  gd.addColorStop(1, '#b3c6da');
  ctx.fillStyle = gd;
  ctx.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
  ctx.fillStyle = 'rgba(120,150,180,0.22)';
  ctx.fillRect(0, GROUND_Y, VIEW_W, 3);

  ctx.save();
  ctx.globalAlpha = 0.4;
  const rg = seeded(303);
  for (let i = 0; i < 70; i++) {
    const x = rg() * VIEW_W;
    const y = GROUND_Y + 6 + rg() * (VIEW_H - GROUND_Y - 10);
    const w = 6 + rg() * 26;
    ctx.fillStyle = rg() > 0.5 ? 'rgba(255,255,255,0.85)' : 'rgba(158,182,206,0.55)';
    ctx.fillRect(x, y, w, 1.4);
  }
  ctx.restore();

  // 飘雪
  for (const f of SnowField) {
    f.y += f.sp / 60;
    f.x += (Math.sin(t * 0.02 + f.ph) * f.drift) / 60;
    if (f.y > VIEW_H + 4) { f.y = -6; f.x = (f.x + 200) % VIEW_W; }
    if (f.x < -8) f.x = VIEW_W + 6;
    if (f.x > VIEW_W + 8) f.x = -6;
    ctx.globalAlpha = f.a;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 暗角
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.44, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.98);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(4,10,22,0.55)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

/* ---------------- 姿势 ---------------- */
function getPose(f) {
  const t = f.animT;
  const p = {
    px: 0, py: 0, bodyRot: 0, lean: 0, headTilt: 0,
    armF1: 78, armF2: 20, armB1: 102, armB2: 24,
    legF1: 87, legF2: 7, legB1: 93, legB2: 9,
    tail: Math.sin(t * 0.05) * 0.4,
    expr: 'normal', handFX: null,
  };

  const st = f.state;

  if (st === 'idle' || st === 'intro') {
    const b = Math.sin(t * 0.07);
    p.py = b * 1.7;
    p.lean = 1.5 + b * 1.6;
    p.armF1 = 78 + b * 3; p.armF2 = 20 + b * 4;
    p.armB1 = 102 - b * 3; p.armB2 = 24 + b * 4;
    p.headTilt = b * 1.6;
    if (st === 'intro') { p.armF1 = 62; p.armB1 = 112; }
  } else if (st === 'walk') {
    const s = Math.sin(t * 0.24);
    p.legF1 = 87 - s * 26; p.legF2 = 7 + Math.max(0, -s) * 18;
    p.legB1 = 93 + s * 26; p.legB2 = 9 + Math.max(0, s) * 18;
    p.armF1 = 78 + s * 12; p.armF2 = 20;
    p.armB1 = 102 - s * 12; p.armB2 = 24;
    p.py = -Math.abs(s) * 2.2;
    p.lean = 4;
    p.headTilt = s * 2;
  } else if (st === 'crouch') {
    p.py = 17; p.legF1 = 42; p.legF2 = 98; p.legB1 = 46; p.legB2 = 96;
    p.lean = 16; p.armF1 = 58; p.armF2 = 44; p.armB1 = 72; p.armB2 = 42;
    p.headTilt = -6;
  } else if (st === 'air') {
    const rising = f.vy < 0;
    p.py = -3;
    p.legF1 = rising ? 128 : 104; p.legF2 = rising ? 66 : 34;
    p.legB1 = rising ? 116 : 96; p.legB2 = rising ? 74 : 40;
    p.armF1 = rising ? 22 : 58; p.armF2 = rising ? -26 : 22;
    p.armB1 = rising ? 42 : 112; p.armB2 = rising ? -18 : 30;
    p.lean = rising ? -6 : 8;
    p.tail = 0.9;
  } else if (st === 'attack') {
    poseAttack(f, p);
  } else if (st === 'hitstun') {
    p.lean = -24; p.headTilt = -14; p.py = 2;
    p.armF1 = 36; p.armF2 = 60; p.armB1 = 46; p.armB2 = 68;
    p.legF1 = 100; p.legB1 = 80;
    p.expr = 'hurt';
  } else if (st === 'blockstun') {
    p.lean = -7; p.py = 4; p.headTilt = 4;
    p.armF1 = 26; p.armF2 = 74; p.armB1 = 32; p.armB2 = 68;
    p.legF1 = 84; p.legB1 = 100; p.expr = 'hurt';
  } else if (st === 'knockdown') {
    if (f.grounded) {
      p.bodyRot = -1.42; p.px = -10; p.py = 30;
      p.armF1 = 30; p.armF2 = 20; p.armB1 = 60; p.armB2 = 30;
      p.legF1 = 70; p.legF2 = 30; p.legB1 = 84; p.legB2 = 20;
      p.expr = 'hurt';
    } else {
      p.bodyRot = -0.9; p.py = 4;
      p.armF1 = 20; p.armF2 = 40; p.armB1 = 50; p.armB2 = 50;
      p.legF1 = 120; p.legF2 = 50; p.legB1 = 100; p.legB2 = 60;
      p.expr = 'hurt';
    }
  } else if (st === 'getup') {
    p.py = 14; p.legF1 = 50; p.legF2 = 90; p.legB1 = 54; p.legB2 = 88;
    p.lean = 22; p.armF1 = 52; p.armF2 = 48; p.armB1 = 68; p.armB2 = 44;
    p.expr = 'hurt';
  } else if (st === 'ko') {
    p.bodyRot = -1.46; p.px = -12; p.py = 30;
    p.armF1 = 24; p.armF2 = 16; p.armB1 = 52; p.armB2 = 24;
    p.legF1 = 66; p.legF2 = 26; p.legB1 = 88; p.legB2 = 16;
    p.expr = 'hurt';
  } else if (st === 'win') {
    const b = Math.sin(t * 0.12);
    p.armF1 = -62 + b * 10; p.armF2 = -26;
    p.armB1 = -42 - b * 10; p.armB2 = 26;
    p.py = -Math.abs(b) * 3;
    p.lean = -6; p.headTilt = b * 5;
    p.expr = 'happy';
  }
  return p;
}

function poseAttack(f, p) {
  const m = f.move;
  if (!m) return;
  const ext = (function () {
    if (f.moveFrame <= m.startup) return 0.85 * (f.moveFrame / Math.max(1, m.startup));
    if (f.moveFrame <= m.startup + m.active) return 1;
    const r = (f.moveFrame - m.startup - m.active) / Math.max(1, m.recovery);
    return Math.max(0, 1 - r * 1.1);
  })();
  const L = lerp;

  switch (m.pose) {
    case 'punchL':
      p.armF1 = L(78, 2, ext); p.armF2 = L(20, -6, ext);
      p.armB1 = L(102, 124, ext); p.armB2 = L(24, 40, ext);
      p.lean = L(1, 10, ext); p.py = L(0, 1, ext);
      p.legF1 = 82; p.legB1 = 98; p.expr = 'shout';
      p.handFX = ext > 0.55 ? m.fx : null;
      break;
    case 'punchH':
      p.armF1 = L(78, -4, ext); p.armF2 = L(20, -2, ext);
      p.armB1 = L(102, 134, ext); p.armB2 = L(24, 50, ext);
      p.lean = L(1, 18, ext); p.py = L(0, 2, ext);
      p.legF1 = 78; p.legF2 = 14; p.legB1 = 104; p.legB2 = 16;
      p.headTilt = L(0, -6, ext); p.expr = 'shout';
      p.handFX = ext > 0.5 ? m.fx : null;
      break;
    case 'kickL':
      p.legF1 = L(87, 22, ext); p.legF2 = L(7, 2, ext);
      p.legB1 = 88; p.legB2 = 10;
      p.lean = L(1, -12, ext); p.py = L(0, -2, ext);
      p.armF1 = L(78, 112, ext); p.armF2 = L(20, 34, ext);
      p.armB1 = L(102, 42, ext); p.armB2 = L(24, 20, ext);
      p.expr = 'shout'; p.handFX = ext > 0.5 ? m.fx : null;
      break;
    case 'kickH':
      p.legF1 = L(87, -22, ext); p.legF2 = L(7, 6, ext);
      p.legB1 = 92; p.legB2 = 8;
      p.lean = L(1, -26, ext); p.py = L(0, -4, ext);
      p.armF1 = L(78, 122, ext); p.armF2 = L(20, 30, ext);
      p.armB1 = L(102, 132, ext); p.armB2 = L(24, 20, ext);
      p.headTilt = L(0, 14, ext); p.expr = 'shout';
      p.handFX = ext > 0.5 ? m.fx : null;
      break;
    case 'crouchPunch':
      p.py = 17; p.legF1 = 42; p.legF2 = 98; p.legB1 = 46; p.legB2 = 96;
      p.lean = L(16, 22, ext);
      p.armF1 = L(58, 12, ext); p.armF2 = L(44, 0, ext);
      p.armB1 = 72; p.armB2 = 42;
      p.expr = 'shout'; p.handFX = ext > 0.5 ? m.fx : null;
      break;
    case 'sweep':
      p.py = 24; p.legF1 = L(46, 6, ext); p.legF2 = L(96, 2, ext);
      p.legB1 = 50; p.legB2 = 92;
      p.lean = L(16, 26, ext);
      p.armF1 = 46; p.armF2 = 58; p.armB1 = 98; p.armB2 = 20;
      p.headTilt = -8; p.expr = 'shout';
      p.handFX = ext > 0.6 ? m.fx : null;
      break;
    case 'airPunch':
      p.py = -3; p.legF1 = 118; p.legF2 = 62; p.legB1 = 104; p.legB2 = 70;
      p.armF1 = L(30, 64, ext); p.armF2 = L(10, 10, ext);
      p.armB1 = 62; p.armB2 = 30; p.lean = 10;
      p.expr = 'shout'; p.handFX = ext > 0.5 ? m.fx : null;
      break;
    case 'airKick':
      p.py = -3; p.legF1 = L(104, 42, ext); p.legF2 = L(34, -12, ext);
      p.legB1 = 118; p.legB2 = 64;
      p.armF1 = 22; p.armF2 = -20; p.armB1 = 52; p.armB2 = 20;
      p.lean = 12; p.expr = 'shout'; p.handFX = ext > 0.5 ? m.fx : null;
      break;
    case 'cast':
      p.armF1 = L(78, 16, ext); p.armF2 = L(20, -22, ext);
      p.armB1 = L(102, 12, ext); p.armB2 = L(24, -30, ext);
      p.lean = L(1, 12, ext); p.py = L(0, 1, ext);
      p.legF1 = 80; p.legB1 = 100;
      p.expr = 'shout';
      p.handFX = ext > 0.3 ? m.fx : null;
      break;
    case 'dp':
      p.py = L(8, -14, ext);
      p.armF1 = L(78, -68, ext); p.armF2 = L(20, -14, ext);
      p.armB1 = L(102, 118, ext); p.armB2 = L(24, 40, ext);
      p.legF1 = L(87, 130, ext); p.legF2 = L(7, 54, ext);
      p.legB1 = L(93, 110, ext); p.legB2 = L(9, 66, ext);
      p.lean = L(1, -8, ext); p.headTilt = L(0, -10, ext);
      p.expr = 'shout'; p.handFX = m.fx;
      break;
    case 'dpKick':
      p.py = L(8, -14, ext);
      p.legF1 = L(87, -46, ext); p.legF2 = L(7, 10, ext);
      p.legB1 = L(93, 120, ext); p.legB2 = L(9, 60, ext);
      p.armF1 = L(78, 106, ext); p.armF2 = L(20, 44, ext);
      p.armB1 = L(102, 42, ext); p.armB2 = L(24, 24, ext);
      p.lean = L(1, -16, ext); p.headTilt = L(0, 12, ext);
      p.expr = 'shout'; p.handFX = m.fx;
      break;
    case 'dashAttack':
      p.lean = 34; p.py = 3;
      p.armF1 = L(78, 8, ext); p.armF2 = L(20, -4, ext);
      p.armB1 = L(102, 150, ext); p.armB2 = L(24, 26, ext);
      p.legF1 = L(87, 104, ext); p.legF2 = L(7, 30, ext);
      p.legB1 = L(93, 46, ext); p.legB2 = L(9, 46, ext);
      p.headTilt = -10; p.expr = 'shout';
      p.handFX = m.fx;
      break;
    case 'superCast':
      p.py = L(6, -6, ext);
      p.armF1 = L(78, -46, ext); p.armF2 = L(20, -20, ext);
      p.armB1 = L(102, -34, ext); p.armB2 = L(24, -20, ext);
      p.lean = L(1, -14, ext);
      p.legF1 = 78; p.legB1 = 102;
      p.headTilt = L(0, -12, ext); p.expr = 'shout';
      p.handFX = m.fx;
      break;
    case 'superDash':
      p.lean = 30; p.py = -2;
      p.armF1 = L(78, 4, ext); p.armF2 = L(20, -8, ext);
      p.armB1 = L(102, 152, ext); p.armB2 = L(24, 20, ext);
      p.legF1 = L(87, 110, ext); p.legF2 = L(7, 26, ext);
      p.legB1 = L(93, 40, ext); p.legB2 = L(48, 48, ext);
      p.headTilt = -12; p.expr = 'shout';
      p.handFX = m.fx;
      break;
    default:
      break;
  }
}

/* ---------------- 骨架参数 ---------------- */
const RIG = {
  torso: 32, neck: 8, headOff: 24, headR: 29,
  upperArm: 17, foreArm: 17, thigh: 22, shin: 22,
  hipY: -44,
};

const INK = '#3b4761'; // 统一描边墨色

function limbSeg(ctx, x1, y1, x2, y2, w, color, ink) {
  const lc = ink || INK;
  ctx.lineCap = 'round';
  ctx.strokeStyle = lc;
  ctx.lineWidth = w + 3;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}

/* ---------------- 角色绘制 ---------------- */
function drawFighter(ctx, f, showBoxes) {
  // 优先使用 AI 生成立绘；未就绪时回退到程序化矢量形象
  const bank = (typeof bankFor === 'function') ? bankFor(f.def) : null;
  if (bank && bank.ready && typeof drawSpriteFighter === 'function') {
    if (drawSpriteFighter(ctx, f, bank, showBoxes)) return;
  }
  drawVectorFighter(ctx, f, showBoxes);
}

function drawVectorFighter(ctx, f, showBoxes) {
  const P = f.def.palette;
  const S = ((f.def.rig && f.def.rig.scale) || 1) * (f.scaleMul || 1);
  const pose = getPose(f);
  const t = f.animT;
  const flash = f.flash > 0;
  const C = (c) => (flash ? '#ffe8ee' : c);
  const INKF = flash ? '#ffffff' : INK;

  // 影子
  if (!f.noShadow) {
    ctx.save();
    const sh = clamp(1 - (GROUND_Y - f.y) / 260, 0.3, 1);
    ctx.globalAlpha = 0.26 * sh;
    ctx.fillStyle = '#0b1526';
    ctx.beginPath();
    ctx.ellipse(f.x, GROUND_Y + 4, 32 * sh * S, 8 * sh * S, 0, 0, TAU);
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

  ctx.save();
  ctx.translate(f.x + pose.px * f.facing * S, f.y + RIG.hipY * S + pose.py * S);
  if (pose.bodyRot) ctx.rotate(pose.bodyRot * f.facing);
  ctx.scale(f.facing * S, S);
  ctx.lineJoin = 'round';

  const leanR = pose.lean * DEG;
  const spineA = -Math.PI / 2 + leanR;

  const pelvis = [0, 0];
  const chest = [Math.cos(spineA) * RIG.torso, Math.sin(spineA) * RIG.torso];
  const neck = [chest[0] + Math.cos(spineA) * RIG.neck, chest[1] + Math.sin(spineA) * RIG.neck];
  const headA = spineA + pose.headTilt * DEG;
  const head = [neck[0] + Math.cos(headA) * RIG.headOff, neck[1] + Math.sin(headA) * RIG.headOff];

  const shF = [chest[0] + 4, chest[1] + 3];
  const shB = [chest[0] - 4, chest[1] + 3];

  function arm(sh, a1, a2) {
    const r1 = a1 * DEG;
    const el = [sh[0] + Math.cos(r1) * RIG.upperArm, sh[1] + Math.sin(r1) * RIG.upperArm];
    const r2 = (a1 + a2) * DEG;
    const hd = [el[0] + Math.cos(r2) * RIG.foreArm, el[1] + Math.sin(r2) * RIG.foreArm];
    return { el: el, hd: hd };
  }
  function leg(hip, a1, a2) {
    const r1 = a1 * DEG;
    const kn = [hip[0] + Math.cos(r1) * RIG.thigh, hip[1] + Math.sin(r1) * RIG.thigh];
    const r2 = (a1 + a2) * DEG;
    const ft = [kn[0] + Math.cos(r2) * RIG.shin, kn[1] + Math.sin(r2) * RIG.shin];
    return { kn: kn, ft: ft };
  }

  const armF = arm(shF, pose.armF1, pose.armF2);
  const armB = arm(shB, pose.armB1, pose.armB2);
  const legF = leg(pelvis, pose.legF1, pose.legF2);
  const legB = leg(pelvis, pose.legB1, pose.legB2);

  /* 1. 尾巴（最底层，偏后） */
  drawTail(ctx, pelvis[0] - 10, pelvis[1] - 3, pose.tail, P, C, INKF);

  /* 2. 后臂 */
  limbSeg(ctx, shB[0], shB[1], armB.el[0], armB.el[1], 8, C(P.robeShade), INKF);
  limbSeg(ctx, armB.el[0], armB.el[1], armB.hd[0], armB.hd[1], 7, C(P.skinShade), INKF);
  ctx.fillStyle = C(P.skinShade);
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(armB.hd[0], armB.hd[1], 4.2, 0, TAU); ctx.fill(); ctx.stroke();

  /* 3. 后腿 */
  limbSeg(ctx, pelvis[0] - 4, pelvis[1], legB.kn[0] - 4, legB.kn[1], 11, C(P.skinShade), INKF);
  limbSeg(ctx, legB.kn[0] - 1, legB.kn[1], legB.ft[0] - 1, legB.ft[1], 8, C(P.skinShade), INKF);
  drawShoe(ctx, legB.ft[0] - 1, legB.ft[1], P, C, INKF, true);

  /* 4. 躯干 + 裙 */
  drawTorso(ctx, pelvis, chest, neck, pose, P, C, INKF, f.def.style);

  /* 5. 前腿 */
  limbSeg(ctx, pelvis[0] + 3, pelvis[1], legF.kn[0], legF.kn[1], 11, C(P.skin), INKF);
  limbSeg(ctx, legF.kn[0], legF.kn[1], legF.ft[0], legF.ft[1], 8, C(P.skin), INKF);
  drawShoe(ctx, legF.ft[0], legF.ft[1], P, C, INKF, false);

  /* 6. 前臂 */
  limbSeg(ctx, shF[0], shF[1], armF.el[0], armF.el[1], 9, C(P.robe), INKF);
  limbSeg(ctx, armF.el[0], armF.el[1], armF.hd[0], armF.hd[1], 7.5, C(P.skin), INKF);
  ctx.fillStyle = C(P.skin);
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(armF.hd[0], armF.hd[1], 4.6, 0, TAU); ctx.fill(); ctx.stroke();

  /* 6.5 手部技能光效 */
  if (pose.handFX && !flash) {
    const col = P.fx;
    const g = ctx.createRadialGradient(armF.hd[0], armF.hd[1], 1, armF.hd[0], armF.hd[1], 22);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.3, hexA(col, 0.75));
    g.addColorStop(1, hexA(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(armF.hd[0], armF.hd[1], 22, 0, TAU); ctx.fill();
  }

  /* 7. 头 */
  drawHead(ctx, head, P, f, C, INKF, t);

  ctx.restore();

  if (showBoxes) drawDebug(ctx, f, pose);
}

/* ---------- 鞋 ---------- */
function drawShoe(ctx, x, y, P, C, INKF, back) {
  ctx.save();
  ctx.fillStyle = back ? '#5c4a3f' : '#6b5546';
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  roundRect(ctx, x - 5, y - 4, 15, 8, 3.5);
  ctx.fill(); ctx.stroke();
  // 白袜
  ctx.fillStyle = back ? '#dbe6f2' : '#f8fcff';
  roundRect(ctx, x - 4, y - 9, 13, 6, 3);
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

/* ---------- 尾巴 ---------- */
function drawTail(ctx, x, y, sway, P, C, INKF) {
  const n = 16;
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const px = x - u * 50 + Math.sin(sway + u * 2.2) * 7;
    const py = y + 6 - Math.sin(u * Math.PI * 0.62) * 22 - u * u * 28;
    const r = lerp(16, 9.5, u) * (1 + Math.sin(u * 7 + sway) * 0.045);
    pts.push([px, py, r]);
  }
  const norm = (i) => {
    const a = pts[Math.min(n, i + 1)];
    const b = pts[Math.max(0, i - 1)];
    let nx = a[0] - b[0], ny = a[1] - b[1];
    const len = Math.hypot(nx, ny) || 1;
    return [-ny / len, nx / len];
  };
  function band(i0, i1, grow) {
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const p = pts[i], o = norm(i);
      const X = p[0] + o[0] * (p[2] + grow), Y = p[1] + o[1] * (p[2] + grow);
      if (i === i0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
    }
    for (let i = i1; i >= i0; i--) {
      const p = pts[i], o = norm(i);
      ctx.lineTo(p[0] - o[0] * (p[2] + grow), p[1] - o[1] * (p[2] + grow));
    }
    ctx.closePath();
  }

  band(0, n, 0);
  ctx.fillStyle = C(P.tailShade);
  ctx.fill();

  band(Math.round(n * 0.55), n, 0);
  ctx.fillStyle = C(P.tail);
  ctx.fill();

  band(0, n, 0);
  ctx.strokeStyle = INKF;
  ctx.lineWidth = 2;
  ctx.stroke();

  // 绒毛分缕
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = C('#ffffff');
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 2; i < n - 1; i += 3) {
    const p = pts[i], o = norm(i);
    ctx.beginPath();
    ctx.moveTo(p[0] + o[0] * p[2] * 0.45, p[1] + o[1] * p[2] * 0.45);
    ctx.lineTo(p[0] + o[0] * p[2] * 0.92, p[1] + o[1] * p[2] * 0.92);
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------- 躯干 ---------- */
function drawTorso(ctx, pelvis, chest, neck, pose, P, C, INKF, style) {
  const kimono = style.outfit === 'kimono';
  const p = pelvis, c = chest;
  const waistY = p[1] - 4;
  const hemY = p[1] + 19;

  ctx.lineJoin = 'round';
  ctx.strokeStyle = INKF;
  ctx.lineWidth = 2;

  // 裙摆
  ctx.beginPath();
  ctx.moveTo(p[0] - 12, waistY);
  ctx.quadraticCurveTo(p[0] - 22, p[1] + 12, p[0] - 20, hemY);
  ctx.quadraticCurveTo(p[0], hemY + 5, p[0] + 20, hemY);
  ctx.quadraticCurveTo(p[0] + 22, p[1] + 12, p[0] + 12, waistY);
  ctx.closePath();
  ctx.fillStyle = C(kimono ? P.robeShade : P.skirt);
  ctx.fill();
  ctx.stroke();

  if (!kimono) {
    // 格纹
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p[0] - 12, waistY);
    ctx.quadraticCurveTo(p[0] - 22, p[1] + 12, p[0] - 20, hemY);
    ctx.quadraticCurveTo(p[0], hemY + 5, p[0] + 20, hemY);
    ctx.quadraticCurveTo(p[0] + 22, p[1] + 12, p[0] + 12, waistY);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = hexA(P.skirtLine, 0.6);
    ctx.lineWidth = 1.4;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath(); ctx.moveTo(p[0] + i * 7, waistY); ctx.lineTo(p[0] + i * 7 + 5, hemY + 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p[0] - 24, p[1] + 2 + i * 5); ctx.lineTo(p[0] + 24, p[1] + 2 + i * 5); ctx.stroke();
    }
    ctx.restore();
  }

  // 上身
  ctx.beginPath();
  ctx.moveTo(c[0] - 11, c[1] + 3);
  ctx.quadraticCurveTo(c[0] - 14, (c[1] + waistY) / 2, p[0] - 12, waistY);
  ctx.lineTo(p[0] + 12, waistY);
  ctx.quadraticCurveTo(c[0] + 14, (c[1] + waistY) / 2, c[0] + 11, c[1] + 3);
  ctx.closePath();
  ctx.fillStyle = C(kimono ? P.robe : P.under);
  ctx.fill();
  ctx.stroke();

  if (kimono) {
    // 和服前襟 V 字
    ctx.strokeStyle = C(P.robeAccent);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(c[0] - 8, c[1] + 5); ctx.lineTo(p[0] + 2, waistY - 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c[0] + 8, c[1] + 5); ctx.lineTo(p[0] + 2, waistY - 2);
    ctx.stroke();
    // 红色腰带
    ctx.fillStyle = C(P.ribbon);
    ctx.strokeStyle = INKF; ctx.lineWidth = 2;
    roundRect(ctx, p[0] - 14, waistY - 6, 28, 10, 3);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = C('#f6d98a');
    roundRect(ctx, p[0] - 3, waistY - 5, 6, 8, 2);
    ctx.fill();
    // 毛领
    ctx.fillStyle = C('#ffffff');
    ctx.strokeStyle = INKF; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(c[0], c[1] + 1, 13, 5.5, 0, 0, TAU);
    ctx.fill(); ctx.stroke();
  } else {
    // 白衬衣 + 领结
    ctx.fillStyle = C('#fdfdff');
    ctx.strokeStyle = INKF; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(c[0] - 9, c[1] + 4);
    ctx.quadraticCurveTo(c[0], c[1] + 12, c[0] + 9, c[1] + 4);
    ctx.quadraticCurveTo(c[0], c[1] + 1, c[0] - 9, c[1] + 4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = C(P.ribbon);
    ctx.beginPath();
    ctx.moveTo(c[0] - 6, c[1] + 9);
    ctx.lineTo(c[0], c[1] + 13);
    ctx.lineTo(c[0] + 6, c[1] + 9);
    ctx.lineTo(c[0] + 6, c[1] + 16);
    ctx.lineTo(c[0], c[1] + 13);
    ctx.lineTo(c[0] - 6, c[1] + 16);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(c[0], c[1] + 12, 2, 0, TAU); ctx.fill();
    // 开衫门襟
    ctx.strokeStyle = C(P.robeAccent);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(c[0] - 10, c[1] + 8); ctx.lineTo(p[0] - 9, waistY - 2);
    ctx.moveTo(c[0] + 10, c[1] + 8); ctx.lineTo(p[0] + 9, waistY - 2);
    ctx.stroke();
  }

  // 袖子（在肩前线之后画，形成层次）
  ctx.fillStyle = C(kimono ? P.robe : P.robe);
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  // 前袖
  ctx.beginPath();
  ctx.moveTo(c[0] + 8, c[1] + 1);
  ctx.quadraticCurveTo(c[0] + 22, c[1] + 12, c[0] + 17, c[1] + 26);
  ctx.quadraticCurveTo(c[0] + 8, c[1] + 22, c[0] + 6, c[1] + 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  // 后袖
  ctx.beginPath();
  ctx.moveTo(c[0] - 8, c[1] + 1);
  ctx.quadraticCurveTo(c[0] - 22, c[1] + 12, c[0] - 17, c[1] + 26);
  ctx.quadraticCurveTo(c[0] - 8, c[1] + 22, c[0] - 6, c[1] + 8);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  if (!kimono) {
    // 袖口蝴蝶结
    ctx.strokeStyle = C(P.robeAccent);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(c[0] + 17, c[1] + 22); ctx.lineTo(c[0] + 20, c[1] + 27); ctx.stroke();
  }
}

/* ---------- 头 ---------- */
function drawHead(ctx, head, P, f, C, INKF, t) {
  const hx = head[0], hy = head[1], R = RIG.headR;
  const style = f.def.style;
  const expr = getPose(f).expr;

  // 后发
  ctx.fillStyle = C(P.hairShade);
  ctx.strokeStyle = INKF;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (style.hair === 'long') {
    ctx.moveTo(hx - R * 1.02, hy - R * 0.15);
    ctx.bezierCurveTo(hx - R * 1.16, hy + R * 0.7, hx - R * 0.98, hy + R * 1.18, hx - R * 0.62, hy + R * 1.30);
    ctx.lineTo(hx + R * 0.62, hy + R * 1.30);
    ctx.bezierCurveTo(hx + R * 0.98, hy + R * 1.18, hx + R * 1.16, hy + R * 0.7, hx + R * 1.02, hy - R * 0.15);
    ctx.bezierCurveTo(hx + R * 1.18, hy - R * 1.22, hx - R * 1.18, hy - R * 1.22, hx - R * 1.02, hy - R * 0.15);
  } else {
    ctx.moveTo(hx - R * 1.05, hy - R * 0.1);
    ctx.bezierCurveTo(hx - R * 1.18, hy + R * 0.62, hx - R * 1.0, hy + R * 0.96, hx - R * 0.66, hy + R * 1.0);
    ctx.lineTo(hx + R * 0.66, hy + R * 1.0);
    ctx.bezierCurveTo(hx + R * 1.0, hy + R * 0.96, hx + R * 1.18, hy + R * 0.62, hx + R * 1.05, hy - R * 0.1);
    ctx.bezierCurveTo(hx + R * 1.2, hy - R * 1.24, hx - R * 1.2, hy - R * 1.24, hx - R * 1.05, hy - R * 0.1);
  }
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // 贝雷帽（先画，让耳朵从帽子后面探出来）
  if (style.hat) {
    ctx.save();
    ctx.translate(hx + 2, hy - R * 0.80);
    ctx.rotate(-0.14);
    ctx.fillStyle = C(P.hat);
    ctx.strokeStyle = INKF; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.92, R * 0.52, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.99, R * 0.24, 0, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = C(P.hatShade);
    ctx.beginPath(); ctx.arc(R * 0.08, -R * 0.60, 3.0, 0, TAU);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // 耳朵（在脸之前，从头后伸出）
  drawEar(ctx, hx - R * 0.66, hy - R * 0.62, -0.42, 1.02, P, C, INKF);
  drawEar(ctx, hx + R * 0.62, hy - R * 0.68, -0.14, 1.14, P, C, INKF);

  // 脸
  ctx.fillStyle = C(P.skin);
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(hx, hy + 2, R * 0.93, R * 0.96, 0, 0, TAU);
  ctx.fill(); ctx.stroke();

  // 下巴阴影
  ctx.save();
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = C(P.skinShade);
  ctx.beginPath();
  ctx.ellipse(hx, hy + R * 0.72, R * 0.66, R * 0.26, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // 侧发（脸两侧垂下的发绺）
  ctx.fillStyle = C(P.hair);
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  const lockLen = style.hair === 'long' ? 1.18 : 0.92;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(hx + s * R * 0.94, hy - R * 0.42);
    ctx.quadraticCurveTo(hx + s * R * 1.12, hy + R * 0.5, hx + s * R * 0.86, hy + R * lockLen);
    ctx.quadraticCurveTo(hx + s * R * 0.72, hy + R * 0.5, hx + s * R * 0.70, hy - R * 0.34);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }

  // 腮红
  ctx.fillStyle = hexA(P.eye, 0.20);
  ctx.beginPath(); ctx.ellipse(hx - R * 0.5, hy + R * 0.4, 4.6, 2.9, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(hx + R * 0.5, hy + R * 0.4, 4.6, 2.9, 0, 0, TAU); ctx.fill();

  // 眼睛
  const ex1 = hx - R * 0.40, ex2 = hx + R * 0.42, ey = hy + 4;
  if (expr === 'happy') {
    ctx.strokeStyle = '#3b2b34'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(ex1, ey + 2, 5.4, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
    ctx.beginPath(); ctx.arc(ex2, ey + 2, 5.4, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();
  } else if (expr === 'hurt') {
    ctx.strokeStyle = '#3b2b34'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ex1 - 5, ey - 3); ctx.lineTo(ex1 + 5, ey + 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex1 + 5, ey - 3); ctx.lineTo(ex1 - 5, ey + 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex2 - 5, ey - 3); ctx.lineTo(ex2 + 5, ey + 5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex2 + 5, ey - 3); ctx.lineTo(ex2 - 5, ey + 5); ctx.stroke();
  } else {
    const wide = expr === 'shout' ? 1.1 : 1;
    const rx = 6.4, ry = 8.6 * wide;
    // 眼白
    ctx.fillStyle = C('#ffffff');
    ctx.strokeStyle = '#5a4450'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.ellipse(ex1, ey, rx, ry, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(ex2, ey, rx, ry, 0, 0, TAU); ctx.fill(); ctx.stroke();
    // 虹膜
    ctx.fillStyle = C(P.eye);
    ctx.beginPath(); ctx.ellipse(ex1, ey + 1, rx * 0.74, ry * 0.78, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(ex2, ey + 1, rx * 0.74, ry * 0.78, 0, 0, TAU); ctx.fill();
    // 高光
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex1 - 2, ey - 2.6, 2.2, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(ex2 - 2, ey - 2.6, 2.2, 0, TAU); ctx.fill();
    ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.arc(ex1 + 2, ey + 4, 1.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(ex2 + 2, ey + 4, 1.3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 嘴
  ctx.strokeStyle = '#8a4a52'; ctx.lineWidth = 1.7; ctx.lineCap = 'round';
  if (expr === 'shout') {
    ctx.fillStyle = '#8a3a44';
    ctx.beginPath(); ctx.ellipse(hx + 1, hy + R * 0.66, 4.2, 5.0, 0, 0, TAU); ctx.fill();
  } else if (expr === 'hurt') {
    ctx.beginPath(); ctx.moveTo(hx - 3, hy + R * 0.66); ctx.quadraticCurveTo(hx + 1, hy + R * 0.56, hx + 4, hy + R * 0.7); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(hx + 1, hy + R * 0.5, 3.6, 0.3, Math.PI - 0.3); ctx.stroke();
  }

  // 刘海（覆盖额头，带尖锐发梢）
  ctx.fillStyle = C(P.hair);
  ctx.strokeStyle = INKF; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(hx - R * 1.0, hy - R * 0.14);
  ctx.quadraticCurveTo(hx - R * 0.92, hy - R * 1.10, hx, hy - R * 1.10);
  ctx.quadraticCurveTo(hx + R * 0.92, hy - R * 1.10, hx + R * 1.0, hy - R * 0.14);
  ctx.lineTo(hx + R * 0.78, hy - R * 0.30);
  ctx.lineTo(hx + R * 0.60, hy + R * 0.06);
  ctx.lineTo(hx + R * 0.36, hy - R * 0.34);
  ctx.lineTo(hx + R * 0.10, hy + R * 0.10);
  ctx.lineTo(hx - R * 0.16, hy - R * 0.32);
  ctx.lineTo(hx - R * 0.42, hy + R * 0.02);
  ctx.lineTo(hx - R * 0.68, hy - R * 0.34);
  ctx.closePath();
  ctx.fill(); ctx.stroke();

  // 发丝高光
  ctx.strokeStyle = hexA('#ffffff', 0.55);
  ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx - R * 0.55, hy - R * 0.74);
  ctx.quadraticCurveTo(hx - R * 0.1, hy - R * 0.98, hx + R * 0.42, hy - R * 0.76);
  ctx.stroke();

  // 贝雷帽
  if (style.hat) {
    ctx.fillStyle = C(P.hat);
    ctx.strokeStyle = INKF; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(hx + 3, hy - R * 0.86, R * 1.04, R * 0.56, -0.10, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(hx + 3, hy - R * 0.86, R * 1.10, R * 0.30, -0.10, Math.PI, Math.PI * 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = C(P.hatShade);
    ctx.beginPath();
    ctx.ellipse(hx + R * 1.0, hy - R * 0.92, R * 0.26, R * 0.14, 0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(hx + 3, hy - R * 1.42, 2.6, 0, TAU); ctx.fill();
  }

  // 发饰
  if (style.flower === 'flower') {
    const fx = hx - R * 0.86, fy = hy - R * 0.34;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU - 0.4;
      ctx.fillStyle = C(i % 2 ? P.flower : P.flowerLight);
      ctx.strokeStyle = INKF; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(fx + Math.cos(a) * 5.6, fy + Math.sin(a) * 5.6, 4.4, 3.1, a, 0, TAU);
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = C('#f4d06a');
    ctx.beginPath(); ctx.arc(fx, fy, 2.8, 0, TAU); ctx.fill();
  } else if (style.flower === 'ribbon') {
    const bx = hx - R * 0.88, by = hy - R * 0.40;
    ctx.fillStyle = C(P.ribbon);
    ctx.strokeStyle = INKF; ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx - 11, by - 9, bx - 9, by + 5);
    ctx.quadraticCurveTo(bx - 4, by + 2, bx, by);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + 10, by - 9, bx + 8, by + 4);
    ctx.quadraticCurveTo(bx + 4, by + 2, bx, by);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(bx, by, 2.6, 0, TAU); ctx.fill(); ctx.stroke();
  }
}

function drawEar(ctx, x, y, tilt, scale, P, C, INKF) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);

  ctx.fillStyle = C(P.hair);
  ctx.strokeStyle = INKF;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12, 12);
  ctx.quadraticCurveTo(-14, -12, 0, -23);
  ctx.quadraticCurveTo(13, -12, 11, 11);
  ctx.quadraticCurveTo(0, 17, -12, 12);
  ctx.closePath(); ctx.fill(); ctx.stroke();

  ctx.fillStyle = C(P.earIn);
  ctx.beginPath();
  ctx.moveTo(-6, 8);
  ctx.quadraticCurveTo(-7, -7, 0, -14);
  ctx.quadraticCurveTo(7, -6, 5, 8);
  ctx.quadraticCurveTo(0, 11, -6, 8);
  ctx.closePath(); ctx.fill();

  ctx.fillStyle = C('#ffffff');
  ctx.beginPath();
  ctx.moveTo(-3, -16);
  ctx.quadraticCurveTo(0, -25, 4, -17);
  ctx.quadraticCurveTo(1, -13, -3, -16);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/* ---------------- 调试 ---------------- */
let DEBUG_BOXES = false;

function drawDebug(ctx, f, pose) {
  ctx.save();
  const hb = f.getHurtBox();
  ctx.strokeStyle = 'rgba(80,200,255,0.85)';
  ctx.lineWidth = 1;
  ctx.strokeRect(hb.x, hb.y, hb.w, hb.h);
  const pb = f.getPushBox();
  ctx.strokeStyle = 'rgba(255,220,80,0.6)';
  ctx.strokeRect(pb.x, pb.y, pb.w, pb.h);
  if (f.state === 'attack' && f.move) {
    const m = f.move;
    if (f.moveFrame > m.startup && f.moveFrame <= m.startup + m.active) {
      ctx.strokeStyle = 'rgba(255,60,90,0.95)';
      ctx.lineWidth = 2;
      for (const b of m.hitboxes) {
        const wb = worldBox(f, b);
        ctx.strokeRect(wb.x, wb.y, wb.w, wb.h);
      }
    }
  }
  ctx.fillStyle = '#fff';
  ctx.fillRect(f.x - 2, f.y - 2, 4, 4);
  ctx.restore();
  void pose;
}

/* ---------------- 工具 ---------------- */
function hexA(hex, a) {
  if (!hex) return 'rgba(0,0,0,0)';
  if (hex[0] !== '#') return hex;
  const h = hex.slice(1);
  const n = h.length === 3
    ? [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)]
    : [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  return 'rgba(' + n[0] + ',' + n[1] + ',' + n[2] + ',' + a + ')';
}
