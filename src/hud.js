'use strict';
/* =========================================================
   hud.js — 血条 / 气条 / 计时器 / 连击 / 回合指示
   ========================================================= */

function drawHUD(ctx, scene) {
  const g = scene.game;
  const f1 = scene.fighters[0];
  const f2 = scene.fighters[1];
  const pulse = Math.sin(g.totalT * 0.12) * 0.5 + 0.5;

  // ---- 顶部条底板 ----
  ctx.save();
  const grad = ctx.createLinearGradient(0, 0, 0, 108);
  grad.addColorStop(0, 'rgba(6,12,24,0.82)');
  grad.addColorStop(1, 'rgba(6,12,24,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, 118);
  ctx.restore();

  drawHealthBar(ctx, f1, 26, 26, 372, 22, false, 1);
  drawHealthBar(ctx, f2, VIEW_W - 26 - 372, 26, 372, 22, true, -1);

  // ---- 名字 ----
  drawText(ctx, f1.def.name, 28, 74, 20, '#eaf3ff', 'left', '800');
  drawText(ctx, f1.def.statLine, 28, 92, 11, 'rgba(190,214,240,0.72)', 'left', '500');
  drawText(ctx, f2.def.name, VIEW_W - 28, 74, 20, '#eaf3ff', 'right', '800');
  drawText(ctx, f2.def.statLine, VIEW_W - 28, 92, 11, 'rgba(190,214,240,0.72)', 'right', '500');

  // ---- 气条 ----
  drawMeter(ctx, f1, 26, 104, 260, 9, false);
  drawMeter(ctx, f2, VIEW_W - 26 - 260, 104, 260, 9, true);

  // ---- 计时器 ----
  const secs = Math.ceil(scene.timer / 60);
  ctx.save();
  ctx.globalAlpha = 0.86;
  ctx.fillStyle = '#0a1526';
  roundRect(ctx, VIEW_W / 2 - 46, 14, 92, 52, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,190,240,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  const urgent = secs <= 10;
  drawTextOutline(ctx, String(secs).padStart(2, '0'), VIEW_W / 2, 42, 34,
    urgent ? '#ff8f6a' : '#eaf3ff', 'rgba(4,10,20,0.9)', 5, 'center', '900');

  // ---- 回合胜星 ----
  drawRoundPips(ctx, scene.wins[0], 26, 122, 1, f1.def.palette.fx);
  drawRoundPips(ctx, scene.wins[1], VIEW_W - 26, 122, -1, f2.def.palette.fx);

  // ---- 连击数 ----
  drawCombo(ctx, scene, 0);
  drawCombo(ctx, scene, 1);

  // ---- 输入回显 + 提示 ----
  drawInputEcho(ctx, scene);
  if (f1.denied > 0) {
    // 气不足：旧版是屏幕最底部 20px 的"气不足"三个字，位置太偏、字太小，
    // 玩家按了空格看不到反馈会以为"键没收到"，于是反复按 —— 这就是"触发很奇怪"。
    // 现在放到画面中下、放大到 26px、用拒绝感的红橙，再加一个短促的左右抖动。
    ctx.save();
    const k = f1.denied / 48;
    const shakeX = Math.sin(f1.denied * 1.9) * 5 * Math.min(1, k * 2);
    ctx.globalAlpha = clamp(k * 1.8, 0, 1);
    drawTextOutline(ctx, '气 不 足', VIEW_W / 2 + shakeX, VIEW_H - 158, 24,
      '#ff8f72', 'rgba(24,8,10,0.92)', 5, 'center', '900');
    // 副标题要在主标题下方留够行高：24px 的字基线到下一行基线至少 28px，
    // 差 24 会直接糊在一起（第一版就是这样，"气不足"和说明文字叠成一团橙点）。
    ctx.globalAlpha = clamp(k * 1.2, 0, 0.9);
    drawText(ctx, '气条打到 MAX 才能放超必杀', VIEW_W / 2, VIEW_H - 128, 13,
      'rgba(255,206,180,0.95)', 'center', '600');
    ctx.restore();
  }

  // ---- 中央大字提示 ----
  if (scene.banner && scene.banner.t > 0) {
    const b = scene.banner;
    const k = 1 - b.t / b.dur;
    const scale = b.t > b.dur - 10 ? 1 + (b.t - (b.dur - 10)) * 0.06 : 1;
    ctx.save();
    // y 可覆盖：ROUND / FIGHT / K.O. 这类阶段提示放画面中央（挡住也没关系，
    // 那时候本来就没人在打）。但超必杀的名字是**打斗中**出现的，
    // 放 232 正好压在角色头上，读招式名的同时看不见招 —— 所以它单独往下挪。
    ctx.translate(VIEW_W / 2, b.y === undefined ? 232 : b.y);
    ctx.scale(scale, scale);
    const a = b.t < 16 ? b.t / 16 : 1;
    ctx.globalAlpha = a;
    drawTextOutline(ctx, b.text, 0, 0, b.size || 62, b.color || '#ffffff', 'rgba(6,12,24,0.92)', 10, 'center', '900');
    if (b.sub) {
      drawTextOutline(ctx, b.sub, 0, (b.size || 62) * 0.72, b.subSize || 20,
        'rgba(226,240,255,0.92)', 'rgba(6,12,24,0.85)', 5, 'center', '700');
    }
    ctx.restore();
    void k;
  }
}

function drawHealthBar(ctx, f, x, y, w, h, rightAlign, dir) {
  const pct = clamp(f.hp / f.maxHp, 0, 1);
  const trail = clamp(f.hpTrail / f.maxHp, 0, 1);

  ctx.save();
  // 外框
  ctx.fillStyle = 'rgba(8,16,30,0.85)';
  roundRect(ctx, x - 3, y - 3, w + 6, h + 6, 6);
  ctx.fill();

  // 底槽
  ctx.fillStyle = '#1b2740';
  roundRect(ctx, x, y, w, h, 4);
  ctx.fill();

  // 延迟白条
  const tw = w * trail;
  const tX = rightAlign ? x + w - tw : x;
  ctx.fillStyle = 'rgba(255,236,200,0.72)';
  roundRect(ctx, tX, y, tw, h, 4);
  ctx.fill();

  // 血量条本体
  const cw = w * pct;
  const cX = rightAlign ? x + w - cw : x;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  if (pct < 0.25) {
    g.addColorStop(0, '#ff9a6a'); g.addColorStop(0.5, '#ff5f47'); g.addColorStop(1, '#c62f2a');
  } else {
    g.addColorStop(0, '#a8f0ff');
    g.addColorStop(0.45, f.def.element === 'ice' ? '#63c8f0' : '#ff9a5c');
    g.addColorStop(1, f.def.element === 'ice' ? '#2f7fc4' : '#d9542a');
  }
  ctx.fillStyle = g;
  roundRect(ctx, cX, y, cw, h, 4);
  ctx.fill();

  // 顶部高光
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  roundRect(ctx, cX + 2, y + 2, Math.max(0, cw - 4), h * 0.32, 3);
  ctx.fill();

  // 刻度
  ctx.strokeStyle = 'rgba(10,20,36,0.35)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const px = x + (w * i) / 10;
    ctx.beginPath(); ctx.moveTo(px, y + 1); ctx.lineTo(px, y + h - 1); ctx.stroke();
  }

  // 边框描线
  ctx.strokeStyle = 'rgba(180,215,245,0.42)';
  ctx.lineWidth = 1.4;
  roundRect(ctx, x, y, w, h, 4);
  ctx.stroke();
  ctx.restore();
  void dir;
}

function drawMeter(ctx, f, x, y, w, h, rightAlign) {
  const pct = f.meter / f.maxMeter;
  ctx.save();
  ctx.fillStyle = 'rgba(8,16,30,0.8)';
  roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 4); ctx.fill();
  ctx.fillStyle = '#151f33';
  roundRect(ctx, x, y, w, h, 3); ctx.fill();

  const full = f.meter >= 100;
  const cw = w * pct;
  const cX = rightAlign ? x + w - cw : x;
  const g = ctx.createLinearGradient(x, y, x + w, y);
  if (full) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
    g.addColorStop(0, '#fff2a8');
    g.addColorStop(0.5, '#ffd34d');
    g.addColorStop(1, pulse > 0.5 ? '#fff8d0' : '#ffb324');
  } else {
    g.addColorStop(0, '#6ea8ff');
    g.addColorStop(1, '#a97cff');
  }
  ctx.fillStyle = g;
  roundRect(ctx, cX, y, cw, h, 3); ctx.fill();

  if (full) {
    ctx.globalAlpha = 0.55 + 0.35 * Math.sin(performance.now() * 0.01);
    ctx.strokeStyle = '#fff6c0';
    ctx.lineWidth = 1.6;
    roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 4); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // MAX 标签 + 按键提示。
  // 光有 MAX 不够：玩家看到 MAX 也不知道下一步该干什么（这个项目的操作提示
  // 只在招式表里，而战斗中是看不到的）。只在玩家侧（index 0）提示按键，
  // 电脑侧不写 —— 那会让画面像教程而不是对战。
  if (full) {
    ctx.save();
    const pulse = 0.7 + 0.3 * Math.sin(performance.now() * 0.01);
    ctx.globalAlpha = pulse;
    drawText(ctx, 'MAX', rightAlign ? x - 12 : x + w + 12, y + h / 2 + 1, 11, '#ffe680', 'center', '900');
    if (f.index === 0) {
      ctx.globalAlpha = pulse * 0.9;
      const kk = 0.85 + 0.15 * Math.sin(performance.now() * 0.012);
      ctx.save();
      // 50 而不是 44：MAX 居中在 298、宽约 26，"SPACE" 居中在 330 就会和它贴边。
      ctx.translate(x + w + 50, y + h / 2 + 1);
      ctx.scale(kk, kk);
      drawText(ctx, 'SPACE', 0, 0, 10, '#fff3b8', 'center', '900');
      ctx.restore();
    }
    ctx.restore();
  }
}

function drawRoundPips(ctx, wins, x, y, dir, color) {
  for (let i = 0; i < 2; i++) {
    const px = x + dir * (i * 20);
    const on = i < wins;
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, y, 6, 0, TAU);
    ctx.fillStyle = on ? color : 'rgba(255,255,255,0.14)';
    ctx.fill();
    ctx.strokeStyle = on ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }
}

function drawCombo(ctx, scene, who) {
  // 计数归属：`comboCount` 记在**受击者**身上 —— fighter.js 的 takeHit() 里 this.comboCount++，
  // 而调用方是 `def.takeHit(...)`，this 就是被打的那个；伤害递减 Math.pow(0.88, comboCount)
  // 也必须知道"这是第几下"，所以这个数只能在挨打的人身上。攻击者那边没有这个字段。
  //
  // 于是：要显示"我打出 N 连"，就得读**对手**的计数、画在自己这一侧。
  // 这和"字段记在攻击者身上、HUD 读自己"的写法**视觉上完全等价**，
  // 只是数据仍留在挨打的一方（伤害递减要继续用它）。
  const f = scene.fighters[1 - who];
  if (f.comboCount < 2 || f.comboTimer <= 0) return;
  const isP1 = who === 0;
  // 对齐基准必须和角色栏完全一致：血条 26、名字 28、气条 26、胜星 26（右侧是 VIEW_W-26）。
  // 旧版写死居中在 120 / VIEW_W-120，比角色栏往里缩了 94px，
  // 于是它悬在场景上空、跟上面那摞信息没有任何对齐关系 —— 就是"和角色栏不一样"。
  // 改成按栏的外边界对齐，几位数都从同一条线起，不会随位数左右浮动。
  const x = isP1 ? 26 : VIEW_W - 26;
  const align = isP1 ? 'left' : 'right';
  const y = 168;
  const pop = clamp(f.comboTimer / 12, 0, 1);
  ctx.save();
  ctx.globalAlpha = clamp(f.comboTimer / 24, 0, 1);
  ctx.translate(x, y);
  const s = lerp(1.25, 1, pop);
  ctx.scale(s, s);
  drawTextOutline(ctx, String(f.comboCount), 0, 0, 44, '#ffe680', 'rgba(10,16,28,0.9)', 7, align, '900');
  drawTextOutline(ctx, 'COMBO', 0, 30, 15, '#ffffff', 'rgba(10,16,28,0.85)', 4, align, '800');
  ctx.restore();
}

/* ---------------- 输入回显 ----------------
   左下角把最近按下的键画出来。它不是装饰：
   玩家一旦觉得"按键没反应"，看一眼这里就能判断是键盘没进去还是招式没出来。 */
function drawInputEcho(ctx, scene) {
  const g = scene.game;
  const list = g.input && g.input.echo;
  if (!list || !list.length) return;

  const baseY = VIEW_H - 26;
  let x = 22;
  ctx.save();
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const a = clamp(e.t / 26, 0, 1);
    const wKey = e.label.length > 1 ? 34 : 24;
    ctx.globalAlpha = a * 0.9;
    ctx.fillStyle = 'rgba(10,18,32,0.72)';
    roundRect(ctx, x, baseY - 11, wKey, 22, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,240,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    drawText(ctx, e.label, x + wKey / 2, baseY, e.label.length > 1 ? 10 : 13, '#dceaf8', 'center', '800');
    x += wKey + 5;
  }
  ctx.restore();
}
