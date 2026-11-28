'use strict';
/* =========================================================
   records.js — 战绩存档
   ---------------------------------------------------------
   记什么：一场打完整（三局两胜）的对局 —— 玩家用谁打的、赢没赢、比分、
   本场最大连击、总用时。榜单按「最大连击」排，连击相同则用时短的靠前。

   存哪里：目前是 localStorage。**接口刻意做成异步的**，因为这套数据最终
   应该落在云上，好让所有打开链接的人看到同一张榜。换云端时只需要替换
   下面 _read / _write 两个后门函数，调用方（game.js）一行都不用动。
   现状是：云端未开通，榜只在本机有效 —— 这一点不要在任何文案里含糊。

   设计约束：
   - 读失败（存档损坏、JSON 解析炸了）一律当"空榜"，绝不能因为战绩读不出来
     让游戏起不来。
   - 写失败（隐私模式、配额满）静默降级为"没存上"，不打断对局、不弹报错。
   - 最多留 KEEP 场，超出按"结束时间"淘汰最旧的，避免 localStorage 无限长。
   ========================================================= */

const RECORDS = (function () {
  const KEY = 'kitsune-clash/records/v1';
  const KEEP = 60;
  const TOP_N = 5;

  let cache = null;

  function blank() { return { v: 1, list: [] }; }

  /* ---------- 存取后门：换成云服务时只动这两个函数 ---------- */
  function _read() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return blank();
      const d = JSON.parse(raw);
      if (!d || !Array.isArray(d.list)) return blank();
      return d;
    } catch (e) {
      return blank();
    }
  }

  function _write(d) {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch (e) {
      return false;
    }
  }
  /* ---------------------------------------------------------- */

  function load() {
    if (!cache) cache = _read();
    return cache;
  }

  /* 榜单排序：连击多者在前 → 连击相同用时短者在前 → 再相同则新的在前 */
  function byRank(a, b) {
    if (b.maxCombo !== a.maxCombo) return b.maxCombo - a.maxCombo;
    if (a.durSec !== b.durSec) return a.durSec - b.durSec;
    return b.ts - a.ts;
  }

  function bestOf(list) {
    let best = null;
    for (const r of list) if (!best || byRank(r, best) < 0) best = r;
    return best;
  }

  /* 存一场战绩。返回 { record, isBest, prevBest } —— 结算页要据此显示"新纪录" */
  function add(rec) {
    return Promise.resolve().then(function () {
      const d = load();
      const prev = bestOf(d.list);
      const prevBest = prev ? prev.maxCombo : 0;

      const record = {
        ts: rec.ts || Date.now(),
        charId: rec.charId || '',
        charName: rec.charName || '',
        win: !!rec.win,
        score: rec.score || [0, 0],
        maxCombo: Math.max(0, rec.maxCombo | 0),
        durSec: Math.max(1, rec.durSec | 0),
      };

      d.list.push(record);
      // 只按结束时间淘汰，不按名次 —— 否则打得差的那场连"被打败过"的痕迹都不留
      if (d.list.length > KEEP) {
        d.list.sort(function (a, b) { return a.ts - b.ts; });
        d.list.splice(0, d.list.length - KEEP);
      }

      const ok = _write(d);
      return {
        record: record,
        isBest: ok && record.maxCombo > prevBest,
        prevBest: prevBest,
        saved: ok,
      };
    });
  }

  /* 榜单（默认前 5）：返回 { list, best, stats } */
  function board(n) {
    return Promise.resolve().then(function () {
      const list = load().list.slice().sort(byRank).slice(0, n || TOP_N);
      const all = load().list;
      let wins = 0;
      for (const r of all) if (r.win) wins++;
      return {
        list: list,
        best: bestOf(all),
        stats: { matches: all.length, wins: wins },
      };
    });
  }

  /* 历史最佳连击数（开打前读一次，用来判断"本场是否破纪录"） */
  function best() {
    return Promise.resolve().then(function () { return bestOf(load().list); });
  }

  function clear() {
    return Promise.resolve().then(function () {
      cache = blank();
      _write(cache);
      return true;
    });
  }

  return { add: add, board: board, best: best, clear: clear, KEY: KEY, TOP_N: TOP_N };
})();
