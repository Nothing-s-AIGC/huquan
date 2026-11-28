'use strict';
/* =========================================================
   effects.js — 粒子与打击特效（打击感的"肉"来自这里）
   ========================================================= */

class Particle {
  constructor(o) {
    this.x = o.x; this.y = o.y;
    this.vx = o.vx || 0; this.vy = o.vy || 0;
    this.g = o.g === undefined ? 900 : o.g;
    this.life = o.life || 20;
    this.max = this.life;
    this.size = o.size || 4;
    this.color = o.color || '#fff';
    this.shape = o.shape || 'circle'; // circle | shard | streak | ring
    this.rot = o.rot || 0;
    this.vr = o.vr || 0;
    this.drag = o.drag === undefined ? 0.96 : o.drag;
    this.dead = false;
  }
  update() {
    this.life--;
    if (this.life <= 0) { this.dead = true; return; }
    this.vy += this.g / 60;
    this.vx *= this.drag;
    this.vy *= this.drag;
    this.x += this.vx / 60;
    this.y += this.vy / 60;
    this.rot += this.vr / 60;
  }
  draw(ctx) {
    const a = this.life / this.max;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    ctx.fillStyle = this.color;
    if (this.shape === 'circle') {
      ctx.beginPath(); ctx.arc(0, 0, this.size * (0.4 + a * 0.6), 0, TAU); ctx.fill();
    } else if (this.shape === 'shard') {
      ctx.beginPath();
      ctx.moveTo(0, -this.size * 1.8);
      ctx.lineTo(this.size * 0.8, 0);
      ctx.lineTo(0, this.size * 1.8);
      ctx.lineTo(-this.size * 0.8, 0);
      ctx.closePath(); ctx.fill();
    } else if (this.shape === 'streak') {
      ctx.fillRect(-this.size * 2.4, -this.size * 0.35, this.size * 4.8, this.size * 0.7);
    } else if (this.shape === 'ring') {
      ctx.strokeStyle = this.color;
      ctx.lineWidth = Math.max(1, this.size * 0.35 * a);
      ctx.beginPath(); ctx.arc(0, 0, this.size * (1.6 - a * 1.2) * 3, 0, TAU); ctx.stroke();
    }
    ctx.restore();
  }
}

class EffectLayer {
  constructor() {
    this.parts = [];
    this.rings = [];   // 冲击波
    this.texts = [];   // 飘字（伤害数字 / GUARD）
  }

  clear() { this.parts.length = 0; this.rings.length = 0; this.texts.length = 0; }

  add(p) { this.parts.push(p); }

  /** 飘字 */
  floatText(x, y, text, color, size) {
    this.texts.push({
      x: x, y: y, text: String(text), color: color || '#ffffff',
      size: size || 20, life: 32, max: 32, vy: -2.1, vx: rand(-0.5, 0.5),
    });
  }

  /** 主打击特效：速度线 + 方向碎片 + 双冲击环 + 白闪核心 */
  impact(x, y, dir, elem, power) {
    const cold = elem === 'ice';
    const c1 = cold ? '#eafaff' : '#fff3d0';
    const c2 = cold ? '#7fd4ff' : '#ff6a2b';

    // 1) 放射速度线（漫画式打击线）
    const n = Math.round(9 + power * 9);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.18, 0.18);
      const sp = rand(260, 700) * (0.55 + power);
      this.add(new Particle({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        g: 260, life: randInt(8, 16), size: rand(2.6, 5.5) * (0.75 + power),
        color: i % 3 === 0 ? '#ffffff' : (i % 2 ? c1 : c2),
        shape: 'streak', rot: a, drag: 0.84,
      }));
    }

    // 2) 沿攻击方向喷出的碎片（数量与尺寸都克制，别糊住受击者的脸）
    const m = Math.round(4 + power * 4);
    for (let i = 0; i < m; i++) {
      const a = rand(-0.95, 0.95) + (dir > 0 ? 0 : Math.PI);
      const sp = rand(200, 560);
      this.add(new Particle({
        x: x + dir * 6, y: y + rand(-10, 10),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70,
        g: 780, life: randInt(12, 22), size: rand(1.6, 3.2) * (0.8 + power * 0.3),
        color: cold ? '#b8e8ff' : '#ff9a4d',
        shape: cold ? 'shard' : 'circle',
        rot: rand(0, TAU), vr: rand(-16, 16), drag: 0.93,
      }));
    }

    // 3) 白闪核心（小而短，只负责"一下亮"，不遮挡伤害数字）
    this.add(new Particle({
      x, y, vx: 0, vy: 0, g: 0, life: 4,
      size: 8.5 * (0.6 + power), color: '#f4fdff', shape: 'circle', drag: 1,
    }));

    // 4) 双重冲击环（尺寸要小于角色躯干，否则会变成一个"包围圈"）
    this.rings.push({ x, y, r: 5, max: 44 * (0.7 + power), life: 11, maxLife: 11, color: cold ? '#d6f4ff' : '#ffcb8f' });
    this.rings.push({ x, y, r: 3, max: 24 * (0.7 + power), life: 8, maxLife: 8, color: '#ffffff' });
  }

  /** 命中火花（保留旧接口，内部走 impact） */
  hitSpark(x, y, dir, elem, power) {
    this.impact(x, y, dir, elem, power);
  }

  blockSpark(x, y, dir, elem) {
    const c = elem === 'ice' ? '#bfe8ff' : '#ffd9a8';
    for (let i = 0; i < 8; i++) {
      const a = rand(-1.4, 1.4) + (dir > 0 ? Math.PI : 0);
      this.add(new Particle({
        x: x, y: y, vx: Math.cos(a) * rand(80, 260), vy: Math.sin(a) * rand(60, 200),
        g: 600, life: randInt(8, 16), size: rand(2, 4), color: i % 2 ? c : '#ffffff',
        shape: 'circle', drag: 0.9,
      }));
    }
    this.rings.push({ x: x, y: y, r: 6, max: 34, life: 10, maxLife: 10, color: c });
  }

  dust(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      this.add(new Particle({
        x: x + rand(-12, 12), y: y - rand(0, 6),
        vx: rand(-90, 90), vy: rand(-140, -30),
        g: 500, life: randInt(12, 24), size: rand(2, 5),
        color: color || '#cfd8e8', shape: 'circle', drag: 0.92,
      }));
    }
  }

  trail(x, y, elem) {
    this.add(new Particle({
      x: x, y: y, vx: rand(-30, 30), vy: rand(-40, 10), g: 0,
      life: randInt(8, 16), size: rand(3, 7),
      color: elem === 'ice' ? '#9fe4ff' : '#ff8a4d',
      shape: 'circle', drag: 0.9,
    }));
  }

  burst(x, y, color, count, power) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const sp = rand(100, 380) * (power || 1);
      this.add(new Particle({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
        g: 620, life: randInt(14, 30), size: rand(2, 6),
        color: color, shape: 'circle', vr: rand(-8, 8), drag: 0.94,
      }));
    }
  }

  update() {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.update();
      if (p.dead) this.parts.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life--;
      r.r += (r.max - r.r) * 0.28;
      if (r.life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life--;
      t.x += t.vx;
      t.y += t.vy;
      t.vy *= 0.94;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }

  draw(ctx) {
    for (const r of this.rings) {
      const a = r.life / r.maxLife;
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1 + a * 5;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.62, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (const p of this.parts) p.draw(ctx);

    for (const t of this.texts) {
      const k = t.life / t.max;
      const pop = 1 + clamp((1 - k) * 3, 0, 0.35);      // 冒出来的一点弹跳
      ctx.save();
      ctx.globalAlpha = clamp(k * 1.6, 0, 1);
      ctx.translate(t.x, t.y);
      ctx.scale(pop, pop);
      drawTextOutline(ctx, t.text, 0, 0, t.size, t.color, 'rgba(8,14,26,0.85)', Math.max(2, t.size * 0.22), 'center', '900');
      ctx.restore();
    }
  }
}
