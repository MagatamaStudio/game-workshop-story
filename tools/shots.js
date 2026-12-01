/* ============================================================
 * tools/shots.js —— 生成 M0 展示截图
 * 用法：node tools/shots.js
 * ============================================================ */
'use strict';

var { spawn } = require('child_process');
var os = require('os');
var path = require('path');
var fs = require('fs');

var ROOT = path.join(__dirname, '..');
var PORT = 9336;
var URL = process.argv[2] || 'http://127.0.0.1:8765/';
var EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
var OUT = path.join(ROOT, 'shots');

function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function waitFor(fn, timeout, label) {
  var start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch (e) { }
    await sleep(120);
  }
  throw new Error('timeout: ' + label);
}

function connect(wsUrl) {
  return new Promise(function (resolve, reject) {
    var ws = new WebSocket(wsUrl);
    var id = 0, pending = new Map();
    ws.addEventListener('message', function (ev) {
      var msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        var p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      }
    });
    ws.addEventListener('open', function () {
      resolve({
        send: function (method, params) {
          return new Promise(function (res, rej) {
            var mid = ++id;
            pending.set(mid, { resolve: res, reject: rej });
            ws.send(JSON.stringify({ id: mid, method: method, params: params || {} }));
          });
        },
        close: function () { ws.close(); }
      });
    });
    ws.addEventListener('error', function () { reject(new Error('ws error')); });
  });
}

(async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  /* Edge profile 放系统临时目录，别污染仓库 */
  var userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gws-shot-'));
  fs.rmSync(userDir, { recursive: true, force: true });

  var child = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=' + PORT,
    '--remote-allow-origins=*', '--user-data-dir=' + userDir,
    '--window-size=1440,900', 'about:blank'
  ], { stdio: 'ignore' });

  var target = null;
  await waitFor(async function () {
    var res = await fetch('http://127.0.0.1:' + PORT + '/json/list');
    var list = await res.json();
    target = list.find(function (t) { return t.type === 'page'; });
    return !!target;
  }, 20000, 'devtools');

  var cdp = await connect(target.webSocketDebuggerUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  async function evalJs(expr) {
    var res = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error((res.exceptionDetails.exception || {}).description);
    return res.result.value;
  }

  async function shot(name) {
    var res = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(res.data, 'base64'));
    console.log('saved', name + '.png');
  }

  await cdp.send('Page.navigate', { url: URL });
  await waitFor(async function () { return await evalJs('document.readyState === "complete" && !!window.GD'); }, 15000, 'load');
  await sleep(600);

  /* 0. 创业宣言（全新一局才有；有存档时会直接跳过） */
  await evalJs(`(function () { var d = document.querySelector('[data-dec]'); if (d) d.click(); return !!d; })()`);
  await sleep(400);

  /* 1. 企划 */
  await evalJs(`document.querySelector('[data-plan="theme:fantasy"]').click()`);
  await sleep(300);
  await shot('m0-01-planning');

  /* 1.5 团队面板 */
  await evalJs(`document.querySelector('[data-act="team"]').click()`);
  await sleep(400);
  await shot('m0-08-team');
  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(200);

  /* 2. 开发中（档位 + 日志 + 捉虫小游戏） */
  await evalJs(`document.querySelector('[data-act="go"]').click()`);
  await sleep(700);
  await evalJs(`(() => { const s = GD.getState(); if (s.phase === 'developing') s.project.progress = 0.16; })()`);
  await sleep(600);
  await evalJs(`document.querySelector('[data-mode="crunch"]').click()`);
  await sleep(400);
  /* 等第一只 bug 冒出来，截图里才看得到捉虫玩法 */
  try {
    await waitFor(async function () {
      return await evalJs(`!!document.querySelector('#bug-layer .bug')`);
    }, 9000, 'bug');
  } catch (e) { console.log('（这次没等到 bug，继续）'); }
  await shot('m0-02-developing');

  /* 2.5 开发事件 */
  await evalJs(`(() => { const s = GD.getState(); if (s.phase === 'developing') s.project.progress = 0.31; })()`);
  await sleep(700);
  await shot('m0-03-event');
  await evalJs(`document.querySelector('#event .choice').click()`);
  await sleep(400);

  /* 3. 评审（全部亮分） */
  await evalJs(`(() => {
    const s = GD.getState();
    s.project.progress = 1.01;
  })()`);
  await sleep(400);
  await evalJs(`(() => { const s = GD.getState(); if (s.phase === 'review') s.timer = 5.2; })()`);
  await sleep(500);
  await shot('m0-04-review');

  /* 4. 发售决策 */
  await evalJs(`(() => { const s = GD.getState(); if (s.phase === 'review') s.timer = 8; })()`);
  await sleep(600);
  await shot('m0-05-release');

  /* 5. 销售 */
  await evalJs(`document.querySelector('[data-act="release-now"]').click()`);
  await sleep(800);
  await shot('m0-06-sales');

  /* 5.5 作品集 */
  await evalJs(`(() => { const s = GD.getState(); s.timer = 100; })()`);
  await sleep(500);
  await evalJs(`document.querySelector('[data-act="archive"]').click()`);
  await sleep(400);
  await shot('m0-09-archive');
  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(200);

  /* 5.8 离线报告 */
  await evalJs(`GD.UI.showOffline({ seconds: 6 * 3600, days: 18, copies: 0, revenue: 0, tail: 5400, total: 5400 })`);
  await sleep(300);
  await shot('m0-10-offline');
  await evalJs(`document.querySelector('#offline [data-act="close-panel"]').click()`);
  await sleep(200);

  /* 5.7 行业面板 */
  await evalJs(`(() => { const s = GD.getState(); s.day = (1995 - 1972) * 360 + 10; })()`);
  await sleep(500);
  await evalJs(`document.querySelector('[data-act="industry"]').click()`);
  await sleep(400);
  await shot('m0-12-industry');
  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(200);

  /* 研发面板（研究 / 设备两页） */
  await evalJs(`document.querySelector('[data-act="research"]').click()`);
  await sleep(400);
  await shot('m0-13-research');
  await evalJs(`document.querySelector('#research [data-rtab="gear"]').click()`);
  await sleep(400);
  await shot('m0-14-gear');
  await evalJs(`document.querySelector('#research [data-act="close-panel"]').click()`);
  await sleep(200);

  /* 5.9 结局 */
  await evalJs(`(() => { const s = GD.getState(); s.day = (2002 - 1972) * 360; s.phase = 'planning'; s.history = s.history || []; })()`);
  await sleep(700);
  await shot('m0-11-ending');

  /* 6. 手机端企划 */
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evalJs(`GD.reset()`);
  await sleep(500);
  await shot('m0-07-mobile');

  cdp.close();
  child.kill();
  await sleep(300);
  console.log('done');
})().catch(function (e) {
  console.error('失败:', e.message);
  process.exit(1);
});
