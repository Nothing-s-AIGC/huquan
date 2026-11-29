// test-config.js — 工具脚本共用的路径配置
// 目的：换机器、换目录、别人 clone 之后都能直接跑，不用改代码。
// 用法：const { CHROME, PAGE, SHOT_PAGE } = require('./test-config');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
const toFileURL = (p) => 'file:///' + p.replace(/\\/g, '/');
const PAGE = toFileURL(path.join(ROOT, 'index.html'));
const SHOT_PAGE = toFileURL(path.join(ROOT, '_shot.html'));

/**
 * 找 Chrome：优先用环境变量 CHROME_PATH，否则依次试各平台默认安装位置。
 * 找不到就把第一个候选返回，让 spawn 报错时能看出试的是哪个路径。
 */
function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);

  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch (e) { /* 路径非法就跳过 */ }
  }
  return candidates[1];   // 兜底：Windows 默认装法，报错信息里能看到它
}

/* 源码装配顺序（vm 测试用）。必须和 index.html 的 <script> 顺序一致 ——
   以前这份清单被抄在 8 个测试里，加一个 src 文件就崩 8 次，所以收到这里一处。
   顺序有讲究：util 先（提供 VIEW_W 等常量），records 紧跟其后（game.js 构造时就要用），
   game 必须最后（它依赖前面所有类）。 */
const SRC_FILES = [
  'util', 'records', 'audio', 'input', 'characters', 'sprite-data', 'sprites',
  'effects', 'render', 'fighter', 'ai', 'hud', 'game',
];

module.exports = { ROOT, PAGE, SHOT_PAGE, SRC_FILES, CHROME: findChrome() };
