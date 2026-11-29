/* =========================================================
   balance.js —— 游戏平衡性实测工具（AI 对 AI 全自动对局）
   跑法：
     node balance.js              # 当前版本，每个对位 20 场
     node balance.js 40           # 每个对位 40 场
     node balance.js 20 legacy    # 用改版前的铁头撞参数跑同一套对局，做 A/B 对比

   为什么要 AI 对 AI 而不是手算表格：
     帧数据只能算出"这一招多快多疼"，算不出"打起来谁占便宜"。
     真正决定胜负的是气条节奏、AI 会不会被骗、回合里放得出几次超必杀。
     这些只能在完整对局里量。两边用同一套 AI（normal），变量只有角色和招式参数。

   指标口径：
     胜率      = 三局两胜的整场胜负，不是单回合
     超必杀命中率 = 命中次数 / 使用次数（空招也是使用）
     气→伤害   = 每 100 点气换回多少伤害，衡量"超必杀值不值得攒"
   ========================================================= */
const fs = require('fs'), path = require('path'), vm = require('vm');
const files = require('./test-config').SRC_FILES;

function makeCtx() {
  const grad = { addColorStop() {} };
  const noop = () => {};
  return new Proxy({ canvas: { width: 960, height: 540 },
    createLinearGradient: () => grad, createRadialGradient: () => grad,
    measureText: () => ({ width: 40 }) },
    { get(t, k) { return k in t ? t[k] : noop; }, set(t, k, v) { t[k] = v; return true; } });
}

const sandbox = {
  console, Math, Date, JSON, Object, Array, Set, Map, String, Number, Boolean,
  isNaN, parseInt, parseFloat,
  Image: class { constructor() { this.naturalWidth = 0; } set src(v) { if (this.onerror) this.onerror(); } get src() { return ''; } },
  performance: { now: () => Date.now() }, requestAnimationFrame: () => 0, devicePixelRatio: 1,
  document: { getElementById: () => ({ width: 960, height: 540, getContext: makeCtx }), addEventListener() {} },
  addEventListener() {},
};
sandbox.window = sandbox; sandbox.globalThis = sandbox;
const c = vm.createContext(sandbox);
for (const f of files) vm.runInContext(fs.readFileSync(path.join('src', f + '.js'), 'utf8'), c, { filename: f });

const Game = vm.runInContext('Game', c);
const FightScene = vm.runInContext('FightScene', c);
const AIController = vm.runInContext('AIController', c);
const CHAR = vm.runInContext('CHAR_BY_ID', c);
const canvas = vm.runInContext('document.getElementById("game")', c);

const ARGS = process.argv.slice(2);
const N = parseInt(ARGS[0] || '20', 10);
const LEGACY = ARGS.includes('legacy');

/* ---- 改版前的铁头撞：用来做 A/B。数据照抄 git 历史里的那一版 ---- */
if (LEGACY) {
  const sup = CHAR.gangban.moves.sup;
  sup.startup = 24; sup.active = 15; sup.recovery = 18;
  sup.hitboxes = [{ x: 16, y: -180, w: 78, h: 162 }];
  sup.vxTo = 36;
  delete sup.catchRange;
  delete sup.unblockable;
}

/* ---- 调参开关：node balance.js 200 gb_walk=265 xh_bolt=68 ----
   用来做"改这个数值会怎样"的实验。只改内存里的数据，不动源文件。 */
const APPLIED = [];
for (const a of ARGS) {
  const m = /^(\w+)=(\d+)$/.exec(a);
  if (!m) continue;
  const k = m[1], v = parseInt(m[2], 10);
  if (k === 'xh_bolt') { CHAR.xiaohuhu.moves.sp1.projectile.damage = v; APPLIED.push('小狐狐冰弹伤害=' + v); }
  else if (k === 'gb_walk') {
    CHAR.gangban.stats.walkF = v;
    CHAR.gangban.stats.walkB = Math.round(v * 0.76);
    CHAR.gangban.stats.runF = Math.round(v * 1.63);
    APPLIED.push('钢板移速=' + v);
  } else if (k === 'gb_sup') { CHAR.gangban.moves.sup.startup = v; APPLIED.push('铁头蓄力=' + v + '帧'); }
  else if (k === 'gb_hp') { CHAR.gangban.stats.hp = v; APPLIED.push('钢板血量=' + v); }
  else if (k === 'xh_hp') { CHAR.xiaohuhu.stats.hp = v; APPLIED.push('小狐狐血量=' + v); }
  else if (k === 'gb_norm') {
    // 通常技整体 +N%：伤害和判定框宽度一起放大（reach 和 dmgMul 是建角色时算进招式的，
    // 运行期改 stats 已经晚了，只能直接改招式）
    const k2 = v / 100;
    for (const id in CHAR.gangban.moves) {
      const mv = CHAR.gangban.moves[id];
      if (!mv || mv.rank >= 3) continue;       // 只动通常技
      mv.damage = Math.round(mv.damage * k2);
      for (const b of mv.hitboxes) b.w = Math.round(b.w * k2);
    }
    APPLIED.push('钢板通常技 ×' + k2.toFixed(2));
  }
}

const MAX_FRAMES = 60 * 60 * 6;      // 单场最多 6 分钟（三回合，正常 1~2 分钟）

function runMatch(defA, defB) {
  const g = new Game(canvas);
  g.scene = 'fight';
  const sc = new FightScene(g, defA, defB, 'normal');
  g.fight = sc;
  // 两边都用同一套 AI：变量只剩角色/招式，才是可比的
  sc.ctrl1 = new AIController(sc.fighters[0], 'normal');
  sc.ctrl2 = new AIController(sc.fighters[1], 'normal');

  const stat = {
    supUse: [0, 0], supHit: [0, 0], supDmg: [0, 0],
    // 空招要分两种：被抢打断（蓄力期挨打） vs 纯距离不够（自己冲空）
    supWhiff: [0, 0], supCut: [0, 0],
    // 伤害来源：通常技 / 必杀技 / 投射物 / 超必杀。用来回答"输是输在哪儿"
    cat: [{ normal: 0, special: 0, proj: 0, sup: 0 }, { normal: 0, special: 0, proj: 0, sup: 0 }],
    dmgDealt: [0, 0], dmgTaken: [0, 0],
    rounds: 0, frames: 0, maxCombo: 0,
    timeOver: 0, koRounds: 0, draws: 0,
    prevPhase: 'fight', prevWins: [0, 0],
  };

  // 使用次数：招式真正开始的那一帧。每一发给一个自增编号，
  // 命中率按"这一发有没有打中"算 —— 小狐狐是 6 段，按段数算会得到 500%+
  const hitIds = [new Set(), new Set()];
  for (const f of sc.fighters) {
    const origStart = f.startMove.bind(f);
    f.startMove = (m, k) => {
      const ok = origStart(m, k);
      if (ok && m && m.isSuper) {
        stat.supUse[f.index]++;
        f.__supId = (f.__supId || 0) + 1;
        f.__supPending = true;    // 这一发还没结算，用来区分"打空"和"被抢"
      }
      return ok;
    };
  }
  // 伤害归属：按招式类型分账
  const origHit = sc.applyHit.bind(sc);
  sc.applyHit = (atk, def, mv, pt, proj) => {
    const before = def.hp;
    const r = origHit(atk, def, mv, pt, proj);
    const d = before - def.hp;
    if (d > 0) {
      const i = atk.index;
      stat.dmgDealt[i] += d;
      const cat = proj ? 'proj' : (mv && mv.isSuper ? 'sup' : (mv && mv.rank >= 3 ? 'special' : 'normal'));
      stat.cat[i][cat] += d;
      if (mv && mv.isSuper) {
        stat.supDmg[i] += d;
        const id = i + '#' + (atk.__supId || 0);
        if (!hitIds[i].has(id)) { hitIds[i].add(id); stat.supHit[i]++; }
        atk.__supPending = false;
      }
    }
    return r;
  };

  let guard = 0;
  while (sc.phase !== 'matchEnd' && guard++ < MAX_FRAMES) {
    g.update();
    // 回合结算方式：KO 还是时间到。两者胜负含义完全不同 ——
    // 时间到比的是血量百分比，会远程骚扰的角色靠"耗"就能赢，近战角色必须有别的补偿。
    if (sc.phase !== stat.prevPhase) {
      if (sc.phase === 'roundEnd') {
        if (sc.timer <= 0) stat.timeOver++; else stat.koRounds++;
        if (sc.wins[0] === stat.prevWins[0] && sc.wins[1] === stat.prevWins[1]) stat.draws++;
        stat.prevWins = sc.wins.slice();
      }
      stat.prevPhase = sc.phase;
    }
    // 招结束还没打中 → 记一次空招。挨打导致收招中断的单独记，因为
    // "被抢"是玩家操作/时机问题，"冲空"是距离判断问题，两者的平衡含义完全不同。
    for (const f of sc.fighters) {
      if (f.__supPending && f.state !== 'attack') {
        f.__supPending = false;
        const cut = f.state === 'hitstun' || f.state === 'blockstun' || f.state === 'knockdown';
        if (cut) stat.supCut[f.index]++; else stat.supWhiff[f.index]++;
      }
    }
    if (sc.fighters[0].maxCombo > stat.maxCombo) stat.maxCombo = sc.fighters[0].maxCombo;
  }
  stat.frames = guard;
  stat.rounds = sc.wins[0] + sc.wins[1];
  stat.winner = sc.matchWinner >= 0 ? sc.matchWinner : (sc.fighters[0].hpPercent > sc.fighters[1].hpPercent ? 0 : 1);
  stat.hpLeft = [sc.fighters[0].hp / sc.fighters[0].maxHp, sc.fighters[1].hp / sc.fighters[1].maxHp];
  stat.wins = sc.wins.slice();
  if (process.env.BAL_DEBUG) console.log('   [match]', defA.id, 'vs', defB.id, 'winner=' + stat.winner, 'dmg=' + stat.dmgDealt, 'sup=' + stat.supUse + '/' + stat.supHit, 'frames=' + stat.frames, 'wins=' + stat.wins);
  return stat;
}

function summarize(label, defA, defB, n) {
  const acc = {
    win: [0, 0], supUse: [0, 0], supHit: [0, 0], supDmg: [0, 0],
    supWhiff: [0, 0], supCut: [0, 0],
    cat: [{ normal: 0, special: 0, proj: 0, sup: 0 }, { normal: 0, special: 0, proj: 0, sup: 0 }],
    dmgDealt: [0, 0], rounds: 0, frames: 0, timeout: 0,
    timeOver: 0, koRounds: 0, draws: 0,
  };
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    // 每场交换先后手，抵消"P1 先手"这种位置偏差（起始站位/朝向对称，但 AI 随机种子不同）
    const swap = i % 2 === 1;
    const s = swap ? runMatch(defB, defA) : runMatch(defA, defB);
    const w = swap ? 1 - s.winner : s.winner;
    acc.win[w]++;
    for (let k = 0; k < 2; k++) {
      const src = swap ? 1 - k : k;
      acc.supUse[k] += s.supUse[src];
      acc.supHit[k] += s.supHit[src];
      acc.supDmg[k] += s.supDmg[src];
      acc.supWhiff[k] += s.supWhiff[src];
      acc.supCut[k] += s.supCut[src];
      for (const cat in acc.cat[k]) acc.cat[k][cat] += s.cat[src][cat];
      acc.dmgDealt[k] += (src === 0 ? s.dmgDealt[0] : s.dmgDealt[1]);
    }
    acc.rounds += s.rounds;
    acc.frames += s.frames;
    acc.timeOver += s.timeOver;
    acc.koRounds += s.koRounds;
    acc.draws += s.draws;
    if (s.phase !== 'matchEnd') acc.timeout++;
  }
  const pct = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '—');
  console.log('\n== ' + label + '  (' + n + ' 场，用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + 's) ==');
  console.log('  胜率        ' + defA.name + ' ' + pct(acc.win[0], n) + '  /  ' + defB.name + ' ' + pct(acc.win[1], n));
  console.log('  场均超必杀  ' + defA.name + ' ' + (acc.supUse[0] / n).toFixed(2) + ' 次  /  ' + defB.name + ' ' + (acc.supUse[1] / n).toFixed(2) + ' 次');
  console.log('  超必杀命中率 ' + defA.name + ' ' + pct(acc.supHit[0], acc.supUse[0]) + '  /  ' + defB.name + ' ' + pct(acc.supHit[1], acc.supUse[1]));
  console.log('  超必杀伤害占比 ' + defA.name + ' ' + pct(acc.supDmg[0], acc.dmgDealt[0]) + '  /  ' + defB.name + ' ' + pct(acc.supDmg[1], acc.dmgDealt[1]));
  console.log('  场均总输出  ' + defA.name + ' ' + Math.round(acc.dmgDealt[0] / n) + '  /  ' + defB.name + ' ' + Math.round(acc.dmgDealt[1] / n));
  console.log('  场均回合 ' + (acc.rounds / n).toFixed(2) + '   场均时长 ' + (acc.frames / n / 60).toFixed(1) + 's'
    + '   KO ' + (acc.koRounds / n).toFixed(2) + ' 回合 / 时间到 ' + (acc.timeOver / n).toFixed(2) + ' 回合');
  // 每次超必杀换回多少伤害 / 空招率 —— 这两条是"气攒得值不值"的直接答案
  const perUse = (d, u) => (u ? Math.round(d / u) : 0);
  const miss = (h, u) => (u ? ((1 - h / u) * 100).toFixed(1) + '%' : '—');
  console.log('  每次超必杀伤害 ' + defA.name + ' ' + perUse(acc.supDmg[0], acc.supUse[0]) + '  /  ' + defB.name + ' ' + perUse(acc.supDmg[1], acc.supUse[1])
    + '   空招率 ' + defA.name + ' ' + miss(acc.supHit[0], acc.supUse[0]) + '  /  ' + defB.name + ' ' + miss(acc.supHit[1], acc.supUse[1]));
  const pr = (x) => (acc.supUse[0] ? (acc[x][0] / acc.supUse[0] * 100).toFixed(1) + '%' : '—');
  const pr2 = (x) => (acc.supUse[1] ? (acc[x][1] / acc.supUse[1] * 100).toFixed(1) + '%' : '—');
  console.log('  空招拆解     ' + defA.name + ' 冲空 ' + pr('supWhiff') + ' / 被抢 ' + pr('supCut')
    + '    ' + defB.name + ' 冲空 ' + pr2('supWhiff') + ' / 被抢 ' + pr2('supCut'));
  console.log('  平均打一发超必杀需要 ' + (acc.frames / n / 60 / (acc.supUse[0] / n || 1)).toFixed(1) + 's（' + defA.name + '）');
  const share = (k) => {
    const t = acc.dmgDealt[k] || 1;
    return '通常 ' + (acc.cat[k].normal / t * 100).toFixed(0) + '% / 必杀 ' + (acc.cat[k].special / t * 100).toFixed(0)
      + '% / 投射 ' + (acc.cat[k].proj / t * 100).toFixed(0) + '% / 超必 ' + (acc.cat[k].sup / t * 100).toFixed(0) + '%';
  };
  console.log('  伤害来源     ' + defA.name + ' ' + share(0));
  console.log('               ' + defB.name + ' ' + share(1));
  return acc;
}

console.log('参数版本：' + (LEGACY ? 'legacy（改版前：可防御 / 无必中锁定 / 短判定）' : 'current（不可防御 + 必中区 300 + 判定高过跳跃）'));
console.log('AI 等级：normal × normal，三局两胜，每场交换先后手');
if (APPLIED.length) console.log('本次改动：' + APPLIED.join('，'));

if (ARGS.includes('mirror')) {
  // 自查：同角色打同角色必须是 50%。不是 50% 就说明工具有"一号位优势"之类的偏差，
  // 那么任何角色间的胜率都不能信。
  const M = summarize('钢板 vs 钢板（镜像自查）', CHAR.gangban, CHAR.gangban, N);
  console.log('\n镜像胜率：' + ((M.win[0] / N) * 100).toFixed(1) + '% / ' + ((M.win[1] / N) * 100).toFixed(1) + '%');
} else {
  const A = summarize('钢板 vs 小狐狐', CHAR.gangban, CHAR.xiaohuhu, N);
  const B = summarize('小狐狐 vs 钢板', CHAR.xiaohuhu, CHAR.gangban, N);
  console.log('\n合计胜率（钢板）：' + (((A.win[0] + B.win[1]) / (N * 2)) * 100).toFixed(1) + '%');
}
