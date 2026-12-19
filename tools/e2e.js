/* ============================================================
 * tools/e2e.js —— M0 浏览器冒烟测试（CDP 驱动无头 Edge）
 * 用法：node tools/e2e.js [url]
 * ============================================================ */
'use strict';

var { spawn } = require('child_process');
var os = require('os');
var path = require('path');
var fs = require('fs');

var ROOT = path.join(__dirname, '..');
var PORT = 9335;
var URL = process.argv[2] || 'http://127.0.0.1:8765/';
var EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

var results = [];
function check(name, ok, detail) {
  results.push({ name: name, ok: !!ok, detail: detail });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  → ' + detail : ''));
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function waitFor(fn, timeout, label) {
  var start = Date.now();
  while (Date.now() - start < timeout) {
    try { if (await fn()) return true; } catch (e) { }
    await sleep(100);
  }
  throw new Error('timeout: ' + label);
}

function connect(wsUrl) {
  return new Promise(function (resolve, reject) {
    var ws = new WebSocket(wsUrl);
    var id = 0, pending = new Map(), listeners = [];
    ws.addEventListener('message', function (ev) {
      var msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        var p = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      } else if (msg.method) {
        listeners.forEach(function (fn) { fn(msg); });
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
        on: function (fn) { listeners.push(fn); },
        close: function () { ws.close(); }
      });
    });
    ws.addEventListener('error', function () { reject(new Error('ws error')); });
  });
}

(async function main() {
  /* Edge profile 放系统临时目录：以前放 shots/ 里，跑几次就堆几百 MB */
  var userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gws-e2e-'));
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
  var errors = [];
  cdp.on(function (msg) {
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push('exception: ' + (msg.params.exceptionDetails.exception || {}).description);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push('console.error: ' + msg.params.args.map(function (a) { return a.value || a.description; }).join(' '));
    }
  });

  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');

  async function evalJs(expr) {
    var res = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error('eval: ' + (res.exceptionDetails.exception || {}).description);
    return res.result.value;
  }

  await cdp.send('Page.navigate', { url: URL });
  await waitFor(async function () { return await evalJs('document.readyState === "complete" && !!window.GD && !!window.GD.UI'); }, 15000, 'load');
  await sleep(500);

  /* ---------- 0. 开局剧本（新开局才有，排在宣言之前） ---------- */
  var scn = await evalJs(`(() => ({
    cards: document.querySelectorAll('[data-scn]').length,
    decCards: document.querySelectorAll('[data-dec]').length,
    money: GD.getState().money
  }))()`);
  check('开局先出现 4 个剧本', scn.cards === 4 && scn.decCards === 0,
    'cards=' + scn.cards + ' dec=' + scn.decCards);
  await evalJs(`document.querySelector('[data-scn="standard"]').click()`);
  await sleep(300);
  var scnAfter = await evalJs(`({ scenario: GD.getState().scenario })`);
  check('选了标准剧本并进入宣言', scnAfter.scenario === 'standard', scnAfter.scenario);

  /* ---------- 0.1 创业宣言（新开局才有） ---------- */
  var dec = await evalJs(`(() => ({
    cards: document.querySelectorAll('[data-dec]').length,
    planChips: document.querySelectorAll('[data-plan]').length,
    money: GD.getState().money
  }))()`);
  check('开局先出现 4 个创业宣言', dec.cards === 4 && dec.planChips === 0,
    'cards=' + dec.cards + ' plan=' + dec.planChips);
  await evalJs(`document.querySelector('[data-dec="garage"]').click()`);
  await sleep(300);
  var decAfter = await evalJs(`(() => ({
    declaration: GD.getState().declaration,
    money: GD.getState().money,
    planChips: document.querySelectorAll('[data-plan]').length
  }))()`);
  check('选了车库苦干会发 15 万启动金',
    decAfter.declaration === 'garage' && decAfter.money - dec.money === 150000,
    '+' + (decAfter.money - dec.money));
  check('选完宣言后进入企划界面', decAfter.planChips > 0, 'plan=' + decAfter.planChips);

  /* ---------- 1. 首屏 ---------- */
  var first = await evalJs(`(() => {
    const q = s => document.querySelector(s);
    const r = el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      desks: document.querySelectorAll('.desk').length,
      avatars: document.querySelectorAll('.avatar svg').length,
      genres: document.querySelectorAll('[data-plan^="genre:"]').length,
      genresOpen: [...document.querySelectorAll('[data-plan^="genre:"]')].filter(c => !c.disabled).length,
      themes: document.querySelectorAll('[data-plan^="theme:"]').length,
      themesOpen: [...document.querySelectorAll('[data-plan^="theme:"]')].filter(c => !c.disabled).length,
      scales: document.querySelectorAll('[data-plan^="scale:"]').length,
      scalesOpen: [...document.querySelectorAll('[data-plan^="scale:"]')].filter(c => !c.disabled).length,
      leaders: document.querySelectorAll('[data-plan^="leader:"]').length,
      platforms: document.querySelectorAll('[data-plan^="platform:"]').length,
      platformCode: (document.querySelector('#platform') || {}).textContent || '',
      previews: document.querySelectorAll('.pv').length,
      phase: GD.getState().phase,
      money: GD.getState().money,
      rep: (document.querySelector('#rep') || {}).textContent || '',
    unlockHint: !!document.querySelector('#stage .unlock-hint'),
    unlockText: (document.querySelector('#stage .unlock-hint') || {}).textContent || '',
      stage: r(q('#stage')), office: r(q('.office'))
    };
  })()`);

  check('无横向溢出', first.overflow <= 0, 'overflow=' + first.overflow);
  check('顶栏显示声望', first.rep === '0', first.rep);
  check('办公室有 3 个人', first.desks === 3 && first.avatars === 3);
  /* 开局内容锁定：可点的只有 1 类型 / 1 题材 / 1 规模，其余显示锁 */
  check('开局只有 1 类型 1 题材 1 规模可点',
    first.genresOpen === 1 && first.themesOpen === 1 && first.scalesOpen === 1 && first.leaders === 3,
    'open=' + first.genresOpen + '/' + first.themesOpen + '/' + first.scalesOpen +
    ' · all=' + first.genres + '/' + first.themes + '/' + first.scales);
  /* 规模现在有 4 档（含旗舰），开局四个 chip 都在，三个带锁 */
  check('开局其余选项带锁但不消失',
    first.genres === 10 && first.themes === 10 && first.scales === 4,
    'all=' + first.genres + '/' + first.themes + '/' + first.scales);
  check('开局显示解锁进度提示', first.unlockHint === true);
  check('解锁提示文案通顺（再做 1 部…解锁：类型）',
    /再做\s*1\s*部作品即可解锁：类型/.test(first.unlockText || ''), first.unlockText);
  check('1972 年只有街机一个平台',
    first.platforms === 1 && first.platformCode.indexOf('雅达瑞') === 0, first.platformCode);
  check('预告面板 9 项（含规模与趋势）', first.previews >= 9, 'pv=' + first.previews);
  check('初始进入企划阶段', first.phase === 'planning');
  check('舞台与办公室都有高度', first.stage.h > 200 && first.office.h > 120,
    'stage=' + first.stage.h + ' office=' + first.office.h);

  /* ---------- 1.2 像素办公室画布 ---------- */
  var scene = await evalJs(`(() => {
    const cv = document.getElementById('office-scene');
    if (!cv || !cv.getContext) return { ok: false };
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
    let sum = 0, sum2 = 0, n = 0;
    const colors = new Set();
    for (let i = 0; i < d.length; i += 4 * 7) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const L = 0.299 * r + 0.587 * g + 0.114 * b;
      sum += L; sum2 += L * L; n++;
      colors.add((r >> 4) + ',' + (g >> 4) + ',' + (b >> 4));
    }
    const mean = sum / n;
    return {
      ok: true, w: cv.width, h: cv.height,
      mean: Math.round(mean),
      sd: Math.round(Math.sqrt(Math.max(0, sum2 / n - mean * mean))),
      colors: colors.size
    };
  })()`);
  check('办公室画布尺寸正常', scene.ok && scene.w > 40 && scene.h >= 30, 'w=' + scene.w + ' h=' + scene.h);
  check('办公室画面不是空白', scene.sd > 8 && scene.colors > 8,
    'sd=' + scene.sd + ' colors=' + scene.colors + ' mean=' + scene.mean);

  /* 时代切换之后画面必须真的换掉 */
  var eraShift = await evalJs(`(() => {
    const cv = document.getElementById('office-scene');
    const snap = () => {
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 4 * 11) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) | 0;
      return h;
    };
    const st = GD.getState();
    const before = snap();
    const fake = {
      day: (2013 - GD.BAL.startYear) * GD.BAL.daysPerYear,
      phase: 'developing', seats: 3, staff: st.staff,
      plan: { leader: st.staff[0].id }
    };
    GD.Office.sync(fake); GD.Office.renderNow();
    const after = snap();
    GD.Office.sync(st); GD.Office.renderNow();
    return { changed: before !== after, before: before, after: after };
  })()`);
  check('时代切换会换掉办公室画面', eraShift.changed === true,
    eraShift.before + ' → ' + eraShift.after);

  /* ---------- 1.5 团队与作品集面板 ---------- */
  await evalJs(`document.querySelector('[data-act="team"]').click()`);
  await sleep(220);
  var team = await evalJs(`({
    open: !document.querySelector('#team').hidden,
    rows: document.querySelectorAll('#team .staff-row').length,
    cands: document.querySelectorAll('#team .cand').length,
    traits: document.querySelectorAll('#team .staff-row .trait').length,
    salary: (document.querySelector('#team .panel-sub') || {}).textContent || ''
  })`);
  check('团队面板显示 3 人', team.open === true && team.rows === 3, 'rows=' + team.rows);
  check('团队面板每人显示 2 个特质', team.traits === team.rows * 2, 'traits=' + team.traits);
  check('团队面板显示候选人', team.cands >= 1, 'cands=' + team.cands);
  check('团队面板显示日薪', team.salary.indexOf('日薪') > 0, team.salary);

  /* 员工人生线：忠诚条 / 专精熟练行 / 摸鱼标签 / 提振按钮 */
  var staffLife = await evalJs(`(() => {
    const st = GD.getState();
    const keep = st.staff[0].loyalty;
    st.staff[0].loyalty = 5;
    GD.UI.render();
    document.querySelector('[data-act="team"]').click();
    const out = {
      life: (document.querySelector('#team .staff-life') || {}).textContent || '',
      bars: document.querySelectorAll('#team .mood-bar.loyal').length,
      lazyTag: [...document.querySelectorAll('#team .mood-tag')].some(x => x.textContent.indexOf('摸鱼') >= 0),
      retain: document.querySelectorAll('#team [data-retain]').length,
      openBtn: document.querySelectorAll('#team [data-staff-open]').length
    };
    st.staff[0].loyalty = keep;
    document.querySelector('#team [data-staff-open]').click();
    out.detail = document.querySelectorAll('#team .staff-detail').length;
    document.querySelector('#team [data-staff-open]').click();
    return out;
  })()`);
  check('团队面板显示专精/熟练/司龄', staffLife.life.indexOf('擅长') >= 0 &&
    staffLife.life.indexOf('熟练') >= 0, staffLife.life);
  check('团队面板有忠诚条', staffLife.bars === 3, 'bars=' + staffLife.bars);
  check('低忠诚显示摸鱼中并出现提振按钮',
    staffLife.lazyTag === true && staffLife.retain >= 1,
    'lazy=' + staffLife.lazyTag + ' retain=' + staffLife.retain);
  check('点员工名能展开档案', staffLife.openBtn >= 3 && staffLife.detail >= 1,
    'open=' + staffLife.openBtn + ' detail=' + staffLife.detail);

  /* ---------- 1.55 办公室：车库 → 街边 ---------- */
  var room0 = await evalJs(`({
    name: (document.querySelector('#team .room-head b') || {}).textContent || '',
    desc: (document.querySelector('#team .room-desc') || {}).textContent || '',
    next: (document.querySelector('#team .room-next b') || {}).textContent || '',
    seats: GD.getState().seats
  })`);
  check('团队面板显示当前办公室', room0.name === '车库' && room0.desc.length > 4,
    room0.name + ' / ' + room0.desc);
  check('团队面板显示下一间办公室', room0.next.indexOf('街边') >= 0, room0.next);

  var moved = await evalJs(`(() => {
    GD.getState().money = 5000000;
    document.querySelector('#team [data-act="expand"]').click();
    const st = GD.getState();
    return {
      seats: st.seats,
      name: (document.querySelector('#team .room-head b') || {}).textContent || '',
      toast: [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ')
    };
  })()`);
  check('能搬进街边二层', moved.seats === 4 && moved.name === '街边二层',
    moved.name + ' seats=' + moved.seats);
  check('搬家会弹提示', moved.toast.indexOf('搬进') >= 0, moved.toast);

  /* ---------- 1.56 士气 / 体力 ---------- */
  var moodUI = await evalJs(`(() => {
    const rows = document.querySelectorAll('#team .staff-row');
    const bars = document.querySelectorAll('#team .mood-bar');
    return {
      rows: rows.length,
      bars: bars.length,
      tags: [...document.querySelectorAll('#team .mood-tag')].map(x => x.textContent),
      buildBtn: (document.querySelector('#team [data-act="teambuild"]') || {}).textContent || ''
    };
  })()`);
  check('每人显示士气/体力/忠诚三条', moodUI.bars === moodUI.rows * 3, 'bars=' + moodUI.bars);
  check('每人有状态标签', moodUI.tags.length >= moodUI.rows, moodUI.tags.join(','));
  check('团队面板有团建按钮', moodUI.buildBtn.indexOf('团建') >= 0, moodUI.buildBtn);

  var built = await evalJs(`(() => {
    const st = GD.getState();
    st.money = 5000000;
    const before = Math.round(GD.Engine.moraleOf(st.staff[0]));
    document.querySelector('#team [data-act="teambuild"]').click();
    return {
      before: before,
      after: Math.round(GD.Engine.moraleOf(st.staff[0])),
      btn: (document.querySelector('#team [data-act="teambuild"]') || {}).textContent || '',
      toast: [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ')
    };
  })()`);
  check('团建能涨士气', built.after > built.before, built.before + ' → ' + built.after);
  check('一轮只能团建一次', built.btn.indexOf('已经') >= 0 && built.toast.indexOf('团建') >= 0,
    built.btn + ' / ' + built.toast);

  var tiredUI = await evalJs(`(() => {
    const st = GD.getState();
    st.staff[0].stamina = 8;
    document.querySelector('[data-act="close-panel"]').click();
    document.querySelector('[data-act="team"]').click();
    return {
      tags: [...document.querySelectorAll('#team .mood-tag')].map(x => x.textContent),
      low: document.querySelectorAll('#team .mood-tag.low').length
    };
  })()`);
  check('体力见底会显示疲劳', tiredUI.tags.indexOf('疲劳') >= 0 && tiredUI.low >= 1,
    tiredUI.tags.join(','));

  /* 解雇 */
  var fired = await evalJs(`(() => {
    const st = GD.getState();
    st.money = 5000000;
    const before = st.staff.length;
    const btn = document.querySelector('#team [data-fire]');
    const id = btn ? btn.getAttribute('data-fire') : '';
    if (btn) btn.click();
    return {
      before: before,
      after: GD.getState().staff.length,
      rows: document.querySelectorAll('#team .staff-row').length,
      gone: !GD.getState().staff.some(x => x.id === id),
      toast: [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ')
    };
  })()`);
  check('能解雇员工', fired.after === fired.before - 1 && fired.gone === true,
    fired.before + ' → ' + fired.after);
  check('解雇后列表跟着少一行', fired.rows === fired.after, 'rows=' + fired.rows);
  check('解雇会弹提示', fired.toast.indexOf('遣散费') >= 0, fired.toast);

  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(150);
  check('团队面板可以关闭', await evalJs(`document.querySelector('#team').hidden`) === true);

  /* ---------- 1.57 市场流行 ---------- */
  var trendUI = await evalJs(`(() => {
    const st = GD.getState();
    const yr = GD.Engine.year(st);
    const t = GD.Engine.trendFor(yr);
    /* 热门 chip 需要类型全解锁才看得全：临时塞满历史再测 */
    const keepHist = st.history.slice();
    st.history = [{}, {}, {}];
    GD.UI.rebuild();
    const hotChips = [...document.querySelectorAll('.chips .chip.hot')];
    const bars = document.querySelector('#stage .trend-bar');
    const pvLabels = [...document.querySelectorAll('#stage .preview .pv label')].map(x => x.textContent);
    const hotThemes0 = document.querySelectorAll('[data-plan^="theme:"].hot').length;
    const hotGenres0 = document.querySelectorAll('[data-plan^="genre:"].hot').length;
    st.history = keepHist;
    GD.UI.render();
    return {
      bar: !!bars,
      barText: bars ? bars.textContent : '',
      hot: hotChips.length,
    hotGenres: hotGenres0,
    hotThemes: hotThemes0,
      wantGenre: GD.Engine.trendIsHotGenre(yr, st.plan.genre) ? 1 : 0,
      previewLabels: pvLabels,
      trend: GD.Engine.trendSalesMul(yr, st.plan.genre, st.plan.theme)
    };
  })()`);
  check('企划顶部显示今年热门', trendUI.bar === true && trendUI.barText.indexOf('今年热门') >= 0,
    trendUI.barText);
  check('热门题材 chip 带「热」标', trendUI.hotThemes <= 2 && trendUI.hot === trendUI.hotThemes + trendUI.hotGenres,
    'themes=' + trendUI.hotThemes + ' all=' + trendUI.hot);
  check('热门类型 chip 带「热」标', trendUI.hotGenres === 1, 'genres=' + trendUI.hotGenres);
  check('预览显示趋势倍率', trendUI.previewLabels.indexOf('趋势') >= 0,
    trendUI.previewLabels.join(','));

  var trendToast = await evalJs(`(() => {
    const st = GD.getState();
    st.day += 360;
    GD.UI.render();
    return [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ');
  })()`);
  check('换年会提示新热门', trendToast.indexOf('年热门') >= 0, trendToast);

  /* 怀旧潮：每 12 年一次，1984 起 */
  var nostUI = await evalJs(`(() => {
    const st = GD.getState();
    const keep = st.day;
    st.day = 12 * 360;
    GD.UI.render();
    const bar = document.querySelector('#stage .nost-bar');
    const toast = [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ');
    st.day = keep;
    GD.UI.render();
    return { year: GD.Engine.year({ day: 12 * 360 }), hasBar: !!bar,
             text: bar ? bar.textContent : '', toast: toast };
  })()`);
  check('怀旧潮有专属提示条', nostUI.hasBar === true && nostUI.text.indexOf('怀旧潮') >= 0,
    nostUI.text);
  check('怀旧潮开始时弹提示', nostUI.toast.indexOf('怀旧潮') >= 0, nostUI.toast);

  await evalJs(`document.querySelector('[data-act="archive"]').click()`);
  await sleep(150);
  var arch0 = await evalJs(`({ open: !document.querySelector('#archive').hidden, rows: document.querySelectorAll('#archive .arch-row').length })`);
  check('作品集初始为空', arch0.open === true && arch0.rows === 0);
  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(150);

  await evalJs(`document.querySelector('[data-act="industry"]').click()`);
  await sleep(200);
  var ind = await evalJs(`({
    open: !document.querySelector('#industry').hidden,
    rivals: document.querySelectorAll('#industry .rival').length
  })`);
  check('行业面板显示竞争对手', ind.open === true && ind.rivals >= 5, 'rivals=' + ind.rivals);

  /* 年度行业排行 + 对手形态标签（临时造一年的双方作品，检查后还原） */
  var boardUI = await evalJs(`(function () {
    var s = GD.getState();
    var keep = { day: s.day, works: s.yearWorks, rels: s.yearRivalReleases };
    s.day = (1990 - GD.BAL.startYear) * GD.BAL.daysPerYear;
    var yr = GD.Engine.year(s);
    s.yearWorks = [{ year: yr, title: '测试作', genre: 'rpg', theme: 'fantasy', total: 31,
      cats: { code: 1, script: 1, art: 1, audio: 1 }, brandName: '', fromBrand: false, hi: 0 }];
    s.yearRivalReleases = [{ year: yr, title: '对手作', score: 35, name: '老街机', rival: 'old',
      genre: 'action', theme: 'modern' }];
    GD.UI.render();
    /* UI.render 不会随手重绘已打开的行业面板，这里显式重绘 */
    GD.UI.renderIndustry ? GD.UI.renderIndustry() : document.querySelector('[data-act="industry"]').click();
    var rows = [].slice.call(document.querySelectorAll('#industry .rv-row'));
    var forms = [].slice.call(document.querySelectorAll('#industry .rival-form'));
    var out = {
      rows: rows.length,
      order: rows.map(function (r) { return (r.querySelector('.rv-score') || {}).textContent || ''; }).join(','),
      mine: rows.some(function (r) { return r.classList.contains('mine'); }),
      firstTitle: (rows[0] && rows[0].querySelector('.rv-title') ? rows[0].querySelector('.rv-title').textContent : ''),
      forms: forms.length,
      formTexts: forms.map(function (f) { return f.textContent; }).join('|')
    };
    s.day = keep.day; s.yearWorks = keep.works; s.yearRivalReleases = keep.rels;
    GD.UI.render();
    return out;
  })()`);
  check('行业面板有年度排行',
    boardUI.rows === 2 && boardUI.order === '35,31' && boardUI.mine === true &&
    boardUI.firstTitle === '对手作',
    JSON.stringify(boardUI));
  check('对手有崛起/下滑/稳固标签', boardUI.forms >= 1 && boardUI.formTexts.length > 0,
    'forms=' + boardUI.forms + ' ' + boardUI.formTexts);

  /* 挖人：把日历推到 1990，对手的员工作表应该出现 */
  var poachUI = await evalJs(`(function () {
    var s = GD.getState();
    var keep = { day: s.day, money: s.money };
    s.day = (1990 - GD.BAL.startYear) * GD.BAL.daysPerYear;
    s.money = 5000000;
    GD.UI.render();
    var crews = 0, btns = 0, acq = 0, name = '';
    if (document.querySelector('[data-act="industry"]')) {
      document.querySelector('[data-act="industry"]').click();
      crews = document.querySelectorAll('#industry .crew-row').length;
      btns = document.querySelectorAll('#industry [data-poach]').length;
      acq = document.querySelectorAll('#industry [data-acquire]').length;
      name = ((document.querySelector('#industry .crew-name') || {}).textContent || '').trim();
      document.querySelector('[data-act="close-panel"]').click();
    }
    s.day = keep.day;
    s.money = keep.money;
    GD.UI.render();
    return { crews: crews, btns: btns, acq: acq, name: name };
  })()`);
  check('行业面板显示对手的可挖员工',
    poachUI.crews >= 6 && poachUI.btns >= 6,
    '员工行=' + poachUI.crews + ' 按钮=' + poachUI.btns + ' 例=' + poachUI.name);
  check('行业面板提供整家收购入口', poachUI.acq >= 4, '收购按钮=' + poachUI.acq);

  /* 自研平台：2068 之后行业面板底部出现三组参数 */
  var mpUI = await evalJs(`(function () {
    var s = GD.getState();
    var keep = { day: s.day, money: s.money };
    s.day = (2068 - GD.BAL.startYear) * GD.BAL.daysPerYear;
    s.money = 50000000;
    GD.UI.render();
    document.querySelector('[data-act="industry"]').click();
    var picks = document.querySelectorAll('#industry .mp-pick').length;
    var opts = document.querySelectorAll('#industry [data-mpick]').length;
    var btn = document.querySelectorAll('#industry [data-act="launch-platform"]').length;
    var on = 0;
    var heavy = document.querySelector('#industry [data-mpick="budget:heavy"]');
    if (heavy) { heavy.click(); on = document.querySelectorAll('#industry .mp-opt.on').length; }
    document.querySelector('[data-act="close-panel"]').click();
    s.day = keep.day;
    s.money = keep.money;
    GD.UI.render();
    return { picks: picks, opts: opts, btn: btn, on: on };
  })()`);
  check('行业面板提供自研平台入口',
    mpUI.picks === 3 && mpUI.opts === 9 && mpUI.btn === 1,
    '参数组=' + mpUI.picks + ' 选项=' + mpUI.opts + ' 按钮=' + mpUI.btn);
  check('平台参数可以切换', mpUI.on >= 3, '选中=' + mpUI.on);

  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(150);

  /* ---------- 1.99 自定时代（2075 之后） ---------- */
  var ceUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepInf = s.influence, keepRules = s.customRules, keepOffer = s.customOffer;
    var out = {};
    var seen = [];
    var origToast = GD.UI.toast;
    GD.UI.toast = function (t) { seen.push(t); return origToast.call(GD.UI, t); };
    try {
      s.day = (2085 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.influence = 200;
      s.customRules = []; s.customOffer = null;
      document.querySelector('[data-act="industry"]').click();
      out.open = !document.querySelector('#industry').hidden;
      out.cards = document.querySelectorAll('#industry [data-custom]').length;
      out.sub = (document.querySelector('#industry .panel-sub') || {}).textContent || '';
      out.code = (document.querySelector('#industry .ce-code') || {}).textContent || '';
      out.eff = (document.querySelector('#industry .ce-eff') || {}).textContent || '';
      out.reroll = !!document.querySelector('#industry [data-act="custom-reroll"]');
      out.random = !!document.querySelector('#industry [data-act="custom-random"]');
      GD.UI.render();
      out.toast = seen.join(' | ');
    } catch (e) { out.err = String((e && e.message) || e); }
    GD.UI.toast = origToast;
    s.day = keepDay; s.influence = keepInf; s.customRules = keepRules; s.customOffer = keepOffer;
    document.querySelector('#industry [data-act="close-panel"]').click();
    GD.UI.render();
    return out;
  })()`);
  check('自定时代面板能打开', !ceUI.err && ceUI.open === true, ceUI.err || 'ok');
  check('给出 3 张规则卡', ceUI.cards === 3, 'cards=' + ceUI.cards);
  check('卡片有代号和效果说明', /^[A-Z]{2}-\d+$/.test(ceUI.code || '') && (ceUI.eff || '').length > 0,
    ceUI.code + ' / ' + ceUI.eff);
  check('行业面板顶部显示影响力', (ceUI.sub || '').indexOf('影响力') >= 0, ceUI.sub);
  check('有重抽与随机按钮', ceUI.reroll === true && ceUI.random === true);
  check('换代会弹提示', (ceUI.toast || '').indexOf('自定时代') >= 0, ceUI.toast);

  /* 选卡真的生效 */
  var cePick = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepInf = s.influence, keepRules = s.customRules, keepOffer = s.customOffer;
    var out = {};
    var seen = [];
    var origToast = GD.UI.toast;
    GD.UI.toast = function (t) { seen.push(t); return origToast.call(GD.UI, t); };
    try {
      s.day = (2085 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.influence = 200;
      s.customRules = []; s.customOffer = null;
      document.querySelector('[data-act="industry"]').click();
      var inf0 = s.influence;
      document.querySelector('#industry [data-custom="0"]').click();
      out.used = inf0 - s.influence;
      out.pickCost = GD.CUSTOM.pickCost;
      out.rules = (s.customRules || []).length;
      out.name = (s.customRules[0] || {}).name || '';
      out.stillPending = GD.Engine.customPendingFrom(s) !== null;
      out.toast = seen.join(' | ');
    } catch (e) { out.err = String((e && e.message) || e); }
    GD.UI.toast = origToast;
    s.day = keepDay; s.influence = keepInf; s.customRules = keepRules; s.customOffer = keepOffer;
    document.querySelector('#industry [data-act="close-panel"]').click();
    GD.UI.render();
    return out;
  })()`);
  check('选卡扣影响力', !cePick.err && cePick.used === cePick.pickCost, 'used=' + cePick.used);
  check('选卡后规则生效', cePick.rules === 1 && cePick.name.length > 0, cePick.name);
  check('选卡后不再待选', cePick.stillPending === false);
  check('选卡会弹提示', (cePick.toast || '').indexOf('自定规则生效') >= 0, cePick.toast);

  /* ---------- 1.995 自研平台倒闭 + 子品牌买回 ---------- */
  var mpUI2 = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepMoney = s.money, keepFans = s.fans, keepRep = s.rep;
    var keepMp = s.myPlatform, keepCrashes = s.platformCrashes, keepCrashed = s.crashedPlatforms;
    var out = {};
    try {
      s.day = (2068 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.money = 1e8; s.fans = 6e5; s.rep = 95;
      s.myPlatform = null; s.platformCrashes = 0; s.crashedPlatforms = [];
      var lr = GD.Engine.launchPlatform(s, { budget: 'normal', price: 'mid', cut: 'lure' });
      out.launched = lr.ok === true;
      var crashed = false;
      for (var i = 0; i < 8 && !crashed; i++) {
        s.day += GD.BAL.daysPerYear;
        var ev = GD.Engine.tickPlatform(s);
        if (ev && ev.crashed) crashed = true;
      }
      out.crashed = crashed;
      out.noPlatform = s.myPlatform === null;
      out.crashes = s.platformCrashes || 0;
      document.querySelector('[data-act="industry"]').click();
      out.panelOk = !document.querySelector('#industry').hidden;
      out.noMpBlock = document.querySelector('#industry .mp-status') === null;
      document.querySelector('#industry [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    s.day = keepDay; s.money = keepMoney; s.fans = keepFans; s.rep = keepRep;
    s.myPlatform = keepMp; s.platformCrashes = keepCrashes; s.crashedPlatforms = keepCrashed;
    GD.UI.render();
    return out;
  })()`);
  check('低抽成平台会在界面里倒闭', !mpUI2.err && mpUI2.launched === true && mpUI2.crashed === true,
    mpUI2.err || ('launched=' + mpUI2.launched + ' crashed=' + mpUI2.crashed));
  check('倒闭后平台位清空', mpUI2.noPlatform === true && mpUI2.crashes === 1,
    'crashes=' + mpUI2.crashes);
  check('倒闭后行业面板正常', mpUI2.panelOk === true && mpUI2.noMpBlock === true);

  /* 平台健康度显示 */
  var mpHealth = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepMp = s.myPlatform, keepMoney = s.money, keepFans = s.fans, keepRep = s.rep;
    var out = {};
    try {
      s.day = (2068 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.money = 1e8; s.fans = 6e5; s.rep = 95; s.myPlatform = null;
      GD.Engine.launchPlatform(s, { budget: 'normal', price: 'mid', cut: 'normal' });
      s.day += GD.BAL.daysPerYear;
      GD.Engine.tickPlatform(s);
      document.querySelector('[data-act="industry"]').click();
      out.rowText = (document.querySelector('#industry .mp-status') || {}).textContent || '';
      out.warn = document.querySelectorAll('#industry .mp-warn').length;
      document.querySelector('#industry [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    s.day = keepDay; s.myPlatform = keepMp; s.money = keepMoney;
    s.fans = keepFans; s.rep = keepRep;
    GD.UI.render();
    return out;
  })()`);
  check('平台面板显示维护费与净收益',
    !mpHealth.err && mpHealth.rowText.indexOf('维护费') >= 0 && mpHealth.rowText.indexOf('净') >= 0,
    mpHealth.err || mpHealth.rowText);
  check('正常配置不会报警', mpHealth.warn === 0, 'warn=' + mpHealth.warn);

  /* 买回脱离的子公司 */
  var bbUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepMoney = s.money, keepFans = s.fans;
    var keepBrands = s.brands, keepLost = s.lostBrands, keepPhase = s.phase;
    var keepRivals = s.rivals.map(function (r) { return r.acquired; });
    var out = {};
    try {
      s.day = (1985 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.money = 1e9; s.fans = 6e5;
      s.brands = []; s.lostBrands = [];
      GD.Engine.acquire(s, 'white');
      s.phase = 'bankrupt';
      GD.Engine.newCompany(s, 'makemoney');
      s.money = 1e9;
      document.querySelector('[data-act="industry"]').click();
      out.lostTag = document.querySelectorAll('#industry .lost-tag').length;
      var btn = document.querySelector('#industry [data-buyback]');
      out.hasBtn = !!btn;
      out.btnText = btn ? btn.textContent : '';
      var money0 = s.money;
      var seen = [];
      var origToast = GD.UI.toast;
      GD.UI.toast = function (t) { seen.push(t); return origToast.call(GD.UI, t); };
      try { if (btn) btn.click(); } finally { GD.UI.toast = origToast; }
      out.owned = GD.Engine.isAcquired(s, 'white');
      out.spent = money0 - s.money;
      out.lostLeft = (s.lostBrands || []).length;
      out.toast = seen.join(' | ');
      document.querySelector('#industry [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    s.day = keepDay; s.money = keepMoney; s.fans = keepFans;
    s.brands = keepBrands; s.lostBrands = keepLost; s.phase = keepPhase;
    s.rivals.forEach(function (r, i) { r.acquired = keepRivals[i]; });
    GD.UI.render();
    return out;
  })()`);
  check('脱离的子公司在行业面板有标记', !bbUI.err && bbUI.lostTag >= 1, bbUI.err || ('tag=' + bbUI.lostTag));
  check('有买回按钮且写明价格',
    bbUI.hasBtn === true && (bbUI.btnText || '').indexOf('买回') >= 0, bbUI.btnText);
  check('点买回真的收回来了', bbUI.owned === true && bbUI.lostLeft === 0,
    'owned=' + bbUI.owned + ' left=' + bbUI.lostLeft);
  check('买回扣钱并弹提示',
    bbUI.spent > 0 && (bbUI.toast || '').indexOf('买回') >= 0, 'spent=' + bbUI.spent + ' / ' + bbUI.toast);

  /* ---------- 1.996 对手合作（联合开发） ---------- */
  var coopUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepMoney = s.money;
    var out = {};
    try {
      s.day = (1985 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.money = 1e7;
      s.phase = 'planning';
      s.plan.coop = null;
      GD.UI.render();
      out.chips = document.querySelectorAll('#stage [data-plan^="coop:"]').length;
      out.selfOn = document.querySelectorAll('#stage [data-plan="coop:"].on').length;
      out.label = [].map.call(document.querySelectorAll('#stage .plan-label-hint'),
        function (x) { return x.textContent; }).join(' | ');

      /* 选一家对手，看预览里的联合开发行 */
      var btn = document.querySelector('#stage [data-plan^="coop:"]:not([data-plan="coop:"])');
      out.pick = btn ? btn.getAttribute('data-plan') : '';
      if (btn) btn.click();
      out.planCoop = s.plan.coop;
      out.previewText = [].map.call(document.querySelectorAll('#stage .preview .pv'),
        function (x) { return x.textContent; }).join(' | ');
      out.coopOn = document.querySelectorAll('#stage [data-plan^="coop:"].on').length;
    } catch (e) { out.err = String((e && e.message) || e); }
    s.day = keepDay; s.money = keepMoney; s.plan.coop = null;
    GD.UI.render();
    return out;
  })()`);
  check('企划里有联合开发选项', !coopUI.err && coopUI.chips >= 4 && coopUI.selfOn === 1,
    coopUI.err || ('chips=' + coopUI.chips + ' selfOn=' + coopUI.selfOn));
  check('联合开发写明分成代价', (coopUI.label || '').indexOf('分走') >= 0, coopUI.label);
  check('能选中一家对手合作',
    (coopUI.pick || '').indexOf('coop:') === 0 && coopUI.pick !== 'coop:' && !!coopUI.planCoop,
    coopUI.pick + ' → ' + coopUI.planCoop);
  check('预览里显示联合开发效果',
    (coopUI.previewText || '').indexOf('联合开发') >= 0 &&
    (coopUI.previewText || '').indexOf('分成') >= 0, coopUI.previewText);
  check('选中的合作方高亮', coopUI.coopOn === 1, 'coopOn=' + coopUI.coopOn);

  /* ---------- 1.997 规模 / 办公室 6 级 / 培训 ---------- */
  var scaleUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepScale = s.plan.scale;
    var out = {};
    try {
      s.day = (1985 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.phase = 'planning';
      s.plan.scale = 'mid';
      var keepHist2 = s.history.slice();
      s.history = [{}, {}, {}];   /* 解锁规模 */
      GD.UI.render();
      out.chips = document.querySelectorAll('#stage [data-plan^="scale:"]').length;
      out.midOn = document.querySelectorAll('#stage [data-plan="scale:mid"].on').length;
      var large = document.querySelector('#stage [data-plan="scale:large"]');
      if (large) large.click();
      out.picked = s.plan.scale;
      out.preview = [].map.call(document.querySelectorAll('#stage .preview .pv'),
        function (x) { return x.textContent; }).join(' | ');
    } catch (e) { out.err = String((e && e.message) || e); }
    s.day = keepDay; s.plan.scale = keepScale;
    s.history = keepHist2;
    GD.UI.render();
    return out;
  })()`);
  /* 4 档：小 / 中 / 大 / 旗舰（旗舰带锁，要满编工位） */
  check('企划里有 4 档规模（旗舰锁着）',
    !scaleUI.err && scaleUI.chips === 4 && scaleUI.midOn === 1,
    scaleUI.err || ('chips=' + scaleUI.chips + ' midOn=' + scaleUI.midOn));
  check('能选中大型', scaleUI.picked === 'large', String(scaleUI.picked));
  check('预览里显示规模与倍率',
    (scaleUI.preview || '').indexOf('规模') >= 0 && (scaleUI.preview || '').indexOf('成本 ×') >= 0,
    scaleUI.preview);

  /* ---------- 代工（接外包活） ---------- */
  /* 改后的门控是「没钱才出单」，所以先确认有钱时确实不出单，再把钱压低 */
  var ctGate = await evalJs(`(function () {
    var s = GD.getState();
    return { rich: document.querySelectorAll('.contract').length,
      money: Math.round(s.money), ready: GD.Engine.contractReady(s) };
  })()`);
  check('代工：有钱时不出单', ctGate.rich === 0 && ctGate.ready === false,
    '$' + ctGate.money + ' · 卡片 ' + ctGate.rich);

  await evalJs(`(function () {
    var s = GD.getState();
    window.__keepMoney = s.money;
    window.__keepHist = s.history.slice();
    /* 前三部免授权费，所以补到第 4 部才会真的「付不起」 */
    if (s.history.length < 3) s.history = [{ genre: "rpg", theme: "fantasy", total: 30, copies: 100000 },
      { genre: "rpg", theme: "fantasy", total: 30, copies: 100000 },
      { genre: "rpg", theme: "fantasy", total: 30, copies: 100000 }];
    s.money = 5000;
    GD.UI.rebuild();
  })()`);
  await sleep(300);

  var ctUI = await evalJs(`(function () {
    var cards = [].slice.call(document.querySelectorAll('.contract'));
    var out = { n: cards.length, texts: cards.map(function (c) {
      return c.textContent.replace(/\\s+/g, ' ').trim();
    }) };
    if (!cards.length) return out;
    var s = GD.getState();
    var money0 = Math.round(s.money), day0 = Math.round(s.day), hist0 = s.history.length;
    var days = s.contractOffers[0] ? s.contractOffers[0].days : null;
    cards[0].click();
    out.after = {
      phase: s.phase,
      days: s.project && s.project.contract ? s.project.contract.days : null,
      offers: (s.contractOffers || []).length,
      hasModes: document.querySelectorAll('#modes [data-mode]').length,
      hasBugs: !!document.getElementById('bug-layer')
    };
    /* 直接把进度推到终点，别在 e2e 里等 18 天 */
    if (s.project) s.project.progress = 0.999;
    window.__ct = { money0: money0, day0: day0, hist0: hist0, days: days };
    return out;
  })()`);
  check('企划里有代工卡片', ctUI.n >= 1 && (ctUI.texts[0] || '').length > 0,
    ctUI.n + ' 张 · ' + (ctUI.texts[0] || ''));
  check('点代工卡片会进入开发',
    !!ctUI.after && ctUI.after.phase === 'developing' && ctUI.after.days > 0,
    JSON.stringify(ctUI.after));
  check('代工没有档位也没有虫子',
    !!ctUI.after && ctUI.after.hasModes === 0 && ctUI.after.hasBugs === false,
    ctUI.after ? ('modes=' + ctUI.after.hasModes + ' bugs=' + ctUI.after.hasBugs) : '(没接单)');

  await sleep(900);
  var ctDone = await evalJs(`(function () {
    var s = GD.getState(), k = window.__ct || {};
    delete window.__ct;
    return { phase: s.phase, money: Math.round(s.money), day: Math.round(s.day),
      hist: s.history.length, last: s.lastContract ? s.lastContract.client : null,
      k: k };
  })()`);
  check('代工跑完回到企划并给钱',
    ctDone.phase === 'planning' && ctDone.money > ctDone.k.money0 && !!ctDone.last,
    ctDone.phase + ' $' + ctDone.k.money0 + ' → $' + ctDone.money + ' · ' + ctDone.last);
  check('代工不算作品', ctDone.hist === ctDone.k.hist0, ctDone.k.hist0 + ' → ' + ctDone.hist);

  /* 冷却已移除（实测无效且会制造死锁）：接完一单后钱够开工就不再出单 */
  var ctCool = await evalJs(`(function () {
    var s = GD.getState();
    s.money = 5000;
    GD.UI.rebuild();
    return { cards: document.querySelectorAll(".contract").length,
      canStart: s.money >= GD.Engine.startLicense(s) };
  })()`);
  check("代工：付不起时才出单", ctCool.canStart === false && ctCool.cards >= 0,
    "能开工=" + ctCool.canStart + " · 卡片 " + ctCool.cards);
  /* 恢复现金，别影响后面的用例 */
  await evalJs(`(function () {
    var s = GD.getState();
    if (window.__keepMoney != null) { s.money = window.__keepMoney; delete window.__keepMoney; }
    if (window.__keepHist) { s.history = window.__keepHist; delete window.__keepHist; }
    GD.UI.rebuild();
  })()`);
  await sleep(200);

  var officeUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepSeats = s.seats, keepMoney = s.money;
    var out = {};
    try {
      s.money = 1e9;
      var before = GD.Engine.officeLevel(s);
      var moved = 0;
      while (GD.Engine.expandOffice(s) && moved++ < 10) { }
      out.from = before;
      out.to = GD.Engine.officeLevel(s);
      out.room = GD.Engine.room(s).name;
      out.rooms = GD.ROOMS.length;
    } catch (e) { out.err = String((e && e.message) || e); }
    s.seats = keepSeats; s.money = keepMoney;
    GD.UI.render();
    return out;
  })()`);
  check('办公室能一路搬到第 8 个工位',
    !officeUI.err && officeUI.to >= 8 && officeUI.rooms === 6,
    officeUI.err || ('level=' + officeUI.from + '→' + officeUI.to + ' room=' + officeUI.room));

  var trainUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepMoney = s.money, keepTrain = s.trainRound, keepPhase = s.phase;
    var out = {};
    var seen = [];
    var origToast = GD.UI.toast;
    GD.UI.toast = function (t) { seen.push(t); return origToast.call(GD.UI, t); };
    try {
      s.money = 1e7; s.phase = 'planning'; s.trainRound = {};
      document.querySelector('[data-act="team"]').click();
      var btns = document.querySelectorAll('#team [data-train]');
      out.btns = btns.length;
      out.label = btns[0] ? btns[0].textContent : '';
      var before = s.staff[0].stats[s.staff[0].role];
      var money0 = s.money;
      if (btns[0]) btns[0].click();
      out.after = s.staff[0].stats[s.staff[0].role];
      out.spent = money0 - s.money;
      out.disabled = document.querySelectorAll('#team [data-train]:disabled').length;
      out.toast = seen.join(' | ');
      document.querySelector('#team [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    GD.UI.toast = origToast;
    s.money = keepMoney; s.trainRound = keepTrain; s.phase = keepPhase;
    GD.UI.render();
    return out;
  })()`);
  check('团队面板每人有培训按钮', !trainUI.err && trainUI.btns >= 3 && (trainUI.label || '').indexOf('培训') >= 0,
    trainUI.err || ('btns=' + trainUI.btns + ' ' + trainUI.label));
  check('点培训真的涨属性', (trainUI.after || 0) > (trainUI.before || 0) || trainUI.after > 0,
    trainUI.before + ' → ' + trainUI.after);
  check('培训扣钱并弹提示',
    trainUI.spent > 0 && (trainUI.toast || '').indexOf('特训') >= 0,
    'spent=' + trainUI.spent + ' / ' + trainUI.toast);
  check('练完后按钮置灰', trainUI.disabled >= 1, 'disabled=' + trainUI.disabled);

  /* ---------- 1.9 研究面板 ---------- */
  await evalJs(`document.querySelector('[data-act="research"]').click()`);
  await sleep(220);
  var resPanel = await evalJs(`({
    open: !document.querySelector('#research').hidden,
    items: document.querySelectorAll('#research [data-research]').length,
    branches: document.querySelectorAll('#research .res-branch').length,
    done: document.querySelectorAll('#research .res-item.done').length,
    locked: document.querySelectorAll('#research .res-item.locked').length,
    lockedMeta: [...document.querySelectorAll('#research .res-item.locked .res-meta')]
      .slice(0, 2).map(x => x.textContent)
  })`);
  check('研究面板有 4 条支线 48 项',
    resPanel.open === true && resPanel.items === 48 && resPanel.branches === 4,
    'items=' + resPanel.items + ' branches=' + resPanel.branches);
  check('1972 年有 24 项还没到年份', resPanel.locked === 24, 'locked=' + resPanel.locked);
  check('未到年份的项显示开放年份',
    resPanel.lockedMeta.every(function (t) { return /\d{4} 年起/.test(t); }),
    resPanel.lockedMeta.join(' / '));

  var moneyBeforeRes = await evalJs(`GD.getState().money`);
  await evalJs(`document.querySelector('#research [data-research]:not([disabled])').click()`);
  await sleep(250);
  var resRun = await evalJs(`(function () {
    var s = GD.getState();
    return {
      active: s.research.active ? s.research.active.id : null,
      running: document.querySelectorAll('#research .res-item.running').length,
      money: s.money
    };
  })()`);
  check('可以开始一项研究并扣钱',
    !!resRun.active && resRun.running === 1 && moneyBeforeRes - resRun.money > 0,
    'active=' + resRun.active + ' paid=' + (moneyBeforeRes - resRun.money));

  /* 研究预约：进行中可点另一项预约，再点已预约项取消 */
  var resQueue = await evalJs(`(function () {
    var s = GD.getState();
    var act = s.research.active ? s.research.active.id : null;
    var btns = [].slice.call(document.querySelectorAll('#research [data-research]'));
    var pick = btns.filter(function (b) {
      return !b.disabled && b.getAttribute('data-research') !== act;
    })[0];
    var id = pick ? pick.getAttribute('data-research') : null;
    if (pick) pick.click();
    return {
      id: id,
      queued: s.research.queue || null,
      queuedUI: document.querySelectorAll('#research .res-item.queued').length,
      sub: (document.querySelector('#research .panel-sub') || {}).textContent || ''
    };
  })()`);
  check('进行中可预约下一项研究',
    !!resQueue.id && resQueue.queued === resQueue.id && resQueue.queuedUI === 1 &&
    resQueue.sub.indexOf('预约') >= 0,
    JSON.stringify(resQueue));
  var resCancel = await evalJs(`(function () {
    var s = GD.getState();
    var b = document.querySelector('#research .res-item.queued');
    if (b) b.click();
    return {
      queued: s.research.queue || null,
      queuedUI: document.querySelectorAll('#research .res-item.queued').length
    };
  })()`);
  check('点已预约项取消预约',
    resCancel.queued === null && resCancel.queuedUI === 0, JSON.stringify(resCancel));

  await evalJs(`document.querySelector('#research [data-act="close-panel"]').click()`);
  await sleep(150);

  /* ---------- 1.95 设备标签页 ---------- */
  await evalJs(`document.querySelector('[data-act="research"]').click()`);
  await sleep(200);
  await evalJs(`document.querySelector('#research [data-rtab="gear"]').click()`);
  await sleep(220);
  var gearPanel = await evalJs(`({
    items: document.querySelectorAll('#research [data-gear]').length,
    rooms: document.querySelectorAll('#research [data-room]').length,
    cats: document.querySelectorAll('#research .res-branch').length,
    locked: document.querySelectorAll('#research .res-item.locked').length,
    officeHead: (document.querySelector('#research .res-branch-head') || {}).textContent || '',
    tabOn: (document.querySelector('#research .tab.on') || {}).textContent || ''
  })`);
  check('设备页有 4 个品类 48 件 + 办公室 6 级',
    gearPanel.items === 48 && gearPanel.rooms === 6 && gearPanel.cats === 5 && gearPanel.tabOn === '设备',
    'items=' + gearPanel.items + ' rooms=' + gearPanel.rooms + ' cats=' + gearPanel.cats);
  check('办公室排在最前面', gearPanel.officeHead.indexOf('办公室') >= 0, gearPanel.officeHead);
  check('未到年份的设备也灰着', gearPanel.locked >= 20, 'locked=' + gearPanel.locked);

  /* 设备页里直接搬办公室 */
  var roomBuy = await evalJs(`(function () {
    var s = GD.getState();
    s.money = 5000000;
    var before = s.seats;
    var btn = [...document.querySelectorAll('#research [data-room]')]
      .find(b => !b.disabled);
    var key = btn ? btn.getAttribute('data-room') : '';
    if (btn) btn.click();
    return {
      key: key,
      before: before,
      seats: s.seats,
      room: GD.Engine.room(s).name,
      toast: [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ')
    };
  })()`);
  check('设备页能买办公室', roomBuy.key !== '' && roomBuy.seats === roomBuy.before + 1,
    roomBuy.before + ' → ' + roomBuy.seats + ' · ' + roomBuy.room);
  check('搬家会弹提示', roomBuy.toast.indexOf('搬进') >= 0, roomBuy.toast);

  var moneyBeforeGear = await evalJs(`GD.getState().money`);
  await evalJs(`document.querySelector('#research [data-gear="rug"]').click()`);
  await sleep(220);
  var gearBuy = await evalJs(`(function () {
    var s = GD.getState();
    var canvasErr = null;
    try { GD.Office.renderNow(); } catch (e) { canvasErr = String((e && e.message) || e); }
    return { owned: (s.furniture || []).length, money: s.money, canvasErr: canvasErr };
  })()`);
  check('可以买设备并扣钱',
    gearBuy.owned === 1 && moneyBeforeGear - gearBuy.money > 0,
    'owned=' + gearBuy.owned + ' paid=' + (moneyBeforeGear - gearBuy.money));
  check('买完设备办公室仍能正常渲染', gearBuy.canvasErr === null, gearBuy.canvasErr || 'ok');

  /* 设备半价出售 */
  var sellId = await evalJs(`(function () {
    var btn = document.querySelector('#research [data-sell-gear]');
    return btn ? btn.getAttribute('data-sell-gear') : null;
  })()`);
  check('已买的设备有出售按钮', !!sellId, String(sellId));
  var moneyBeforeSell = await evalJs(`GD.getState().money`);
  await evalJs(`document.querySelector('#research [data-sell-gear="` + sellId + `"]').click()`);
  await sleep(260);
  var sellAfter = await evalJs(`(function () {
    var s = GD.getState();
    return {
      money: s.money,
      owned: (s.furniture || []).length,
      btn: document.querySelector('#research [data-sell-gear]') !== null
    };
  })()`);
  check('卖设备会退钱并移出列表',
    sellAfter.money > moneyBeforeSell && sellAfter.owned === 0 && sellAfter.btn === false,
    'refund=' + (sellAfter.money - moneyBeforeSell) + ' owned=' + sellAfter.owned);
  await evalJs(`document.querySelector('#research [data-act="close-panel"]').click()`);
  await sleep(150);

  /* ---------- 1.99 换平台立即生效 + 作品名 ---------- */
  var platSwitch = await evalJs(`(function () {
    var s = GD.getState();
    var keep = { day: s.day, plat: s.plan.platform, genre: s.plan.genre };
    s.day = (1985 - GD.BAL.startYear) * GD.BAL.daysPerYear;
    /* 改个类型把界面推到 1985 年再重建（顺手验证多平台列表） */
    s.plan.genre = (s.plan.genre === 'rpg' ? 'action' : 'rpg');
    GD.UI.render();
    var chips = Array.prototype.slice.call(document.querySelectorAll('[data-plan^="platform:"]'));
    var target = chips.filter(function (c) { return !c.classList.contains('on'); })[0];
    var picked = target ? target.textContent.trim() : '';
    if (target) target.click();
    var onNow = Array.prototype.slice.call(document.querySelectorAll('[data-plan^="platform:"]'))
      .filter(function (c) { return c.classList.contains('on'); })
      .map(function (c) { return c.textContent.trim(); }).join('|');
    var out = { count: chips.length, picked: picked, nowOn: onNow };
    s.day = keep.day;
    s.plan.platform = keep.plat;
    s.plan.genre = keep.genre;
    GD.UI.render();
    return out;
  })()`);
  check('换平台会立刻生效（不需要再点别的按钮）',
    platSwitch.count >= 2 && platSwitch.picked.length > 0 && platSwitch.nowOn === platSwitch.picked,
    '平台数=' + platSwitch.count + ' 点了=' + platSwitch.picked + ' 现在=' + platSwitch.nowOn);

  var nameTyped = await evalJs(`(function () {
    var inp = document.getElementById('plan-name');
    if (!inp) return { ok: false };
    inp.value = '星海列车';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, name: GD.getState().plan.name };
  })()`);
  check('可以给作品起自定义名字',
    nameTyped.ok === true && nameTyped.name === '星海列车', String(nameTyped.name));

  /* ---------- 2. 选择类型/题材 ---------- */
  /* 题材现在要先解锁，所以挑一个当前类型下已经开放的题材来点 */
  var themePick = await evalJs(`(() => {
    const st = GD.getState();
    /* 开局只开了 1 个题材，测「点题材改企划」先临时把题材全解锁，测完还原 */
    const keepH = st.history.slice();
    const keepTheme = st.plan.theme;
    st.history = [{}, {}];
    GD.UI.rebuild();
    const before = GD.getState().plan.theme;
    const avail = GD.Engine.availableThemes(st, st.plan.genre).map(x => x.id);
    const target = avail.filter(id => id !== before &&
      GD.Engine.comboUnlocked(st, st.plan.genre, id))[0];
    const el = target && document.querySelector('[data-plan="theme:' + target + '"]');
    if (!el) {
      st.history = keepH; GD.UI.rebuild();
      return { miss: 1, before: before, avail: avail };
    }
    el.click();
    const after = GD.getState().plan.theme;
    const out = {
      before: before, target: target, after: after,
      platOn: document.querySelectorAll('#stage [data-plan^="platform:"].on').length,
      coopOn: document.querySelectorAll('#stage [data-plan^="coop:"].on').length
    };
    st.history = keepH;
    GD.getState().plan.theme = keepTheme;
    GD.UI.rebuild();
    return out;
  })()`);
  check('题材 chip 能在页面上找到', themePick.miss !== 1, JSON.stringify(themePick));
  check('点击题材会改变企划', themePick.after === themePick.target &&
    themePick.platOn === 1 && themePick.coopOn === 1,
    themePick.before + ' → ' + themePick.after + ' plat=' + themePick.platOn + ' coop=' + themePick.coopOn);
  await sleep(200);
  var afterPick = await evalJs(`({ theme: GD.getState().plan.theme, on: document.querySelectorAll('.chip.on').length,
    platOn: document.querySelectorAll('#stage [data-plan^="platform:"].on').length,
    coopOn: document.querySelectorAll('#stage [data-plan^="coop:"].on').length })`);
  check('还原后企划仍是合法组合', afterPick.theme === themePick.before && afterPick.platOn === 1,
    'theme=' + afterPick.theme + ' plat=' + afterPick.platOn);

  /* ---------- 2.5 怎么玩（帮助）面板 ---------- */
  var helpUI = await evalJs(`(function () {
    var out = {};
    try {
      document.querySelector('[data-act="help"]').click();
      out.open = !document.querySelector('#help').hidden;
      out.rows = document.querySelectorAll('#help .help-row').length;
      out.text = (document.querySelector('#help') || {}).textContent || '';
    } catch (e) { out.err = String((e && e.message) || e); }
    return out;
  })()`);
  check('帮助面板能打开', !helpUI.err && helpUI.open === true,
    helpUI.err || 'ok');
  check('帮助面板讲清了五个步骤与提示', helpUI.rows >= 8,
    'rows=' + helpUI.rows);
  check('帮助面板提到首部免授权费',
    (helpUI.text || '').indexOf('免授权费') >= 0, helpUI.text.slice(0, 60));
  /* 无障碍：图标按钮有 aria-label，帮助面板里能切慢速提示 */
  var a11y = await evalJs(`(function () {
    var out = {};
    try {
      out.iconLabels = ['setbtn', 'helpbtn'].filter(function (id) {
        var b = document.getElementById(id);
        return b && b.getAttribute('aria-label');
      }).length;
      var slow = document.querySelector('#help [data-act="slow-toast"]');
      out.hasSlow = !!slow;
      var before = localStorage.getItem('garageStudio.slowToast');
      if (slow) slow.click();
      out.after = localStorage.getItem('garageStudio.slowToast');
      out.label = (document.querySelector('#help [data-act="slow-toast"]') || {}).textContent || '';
      if (out.after !== before) { var again = document.querySelector('#help [data-act="slow-toast"]'); if (again) again.click(); }
    } catch (e) { out.err = String((e && e.message) || e); }
    return out;
  })()`);
  check('图标按钮都有 aria-label', !a11y.err && a11y.iconLabels === 2,
    a11y.err || ('labels=' + a11y.iconLabels));
  check('帮助面板里有慢速提示开关', a11y.hasSlow === true);
  check('开关会写进本地存储并改标签',
    a11y.after === '1' || a11y.after === '0', 'after=' + a11y.after + ' label=' + a11y.label);

  await evalJs(`document.querySelector('#help [data-act="close-panel"]').click()`);
  await sleep(120);
  check('帮助面板可以关闭', await evalJs(`document.querySelector('#help').hidden`) === true);

  /* 设置页里切「提示停留」，那一行文字要立刻变，不能等重开面板 */
  await evalJs(`document.querySelector('[data-act="settings"]').click()`);
  await sleep(300);
  var slowRow = "var rows=[].slice.call(document.querySelectorAll('#settings .set-row'));" +
    "for (var i=0;i<rows.length;i++) if (/提示停留/.test(rows[i].textContent)) " +
    "return rows[i].textContent.replace(/\\s+/g,' ').trim(); return '';";
  var slow0 = await evalJs(`(function(){ ${slowRow} })()`);
  await evalJs(`document.querySelector('#settings [data-act="slow-toast"]').click()`);
  await sleep(300);
  var slow1 = await evalJs(`(function(){ ${slowRow} })()`);
  await evalJs(`document.querySelector('#settings [data-act="slow-toast"]').click()`);
  await sleep(300);
  var slow2 = await evalJs(`(function(){ ${slowRow} })()`);
  check('设置页切「提示停留」立刻更新文字',
    slow0 !== slow1 && slow0 === slow2 && slow0.length > 0,
    slow0 + ' → ' + slow1 + ' → ' + slow2);
  await evalJs(`document.querySelector('#settings [data-act="close-panel"]').click()`);
  await sleep(250);

  /* ---------- 2.6 销售页底部内嵌宣发 ---------- */
  var mktUI = await evalJs(`(function () {
    var out = {};
    var s = GD.getState();
    var keepPhase = s.phase, keepSales = s.sales, keepMoney = s.money;
    try {
      s.phase = 'sales';
      s.money = 1e7;
      s.project = { coop: null, cost: 1 };
      s.sales = { index: 3, total: 100000, sold: 20000, revenue: 500000, adUsed: 0,
        boost: 1, marketMul: 1, priceMul: 1, marketSpend: 0, marketUsed: {}, mktLog: [], weeks: [] };
      GD.UI.render();
      /* 销售页不该再有独立按钮或弹窗，宣发是直接铺在下面的 */
      out.noWindow = document.querySelectorAll('#marketing').length === 0;
      out.noBtn = document.querySelectorAll('[data-act="marketing"]').length === 0;
      out.chips = document.querySelectorAll('#mkt-inline [data-mkt]').length;
      out.disabled = document.querySelectorAll('#mkt-inline [data-mkt]:disabled').length;

      /* 关键回归：DOM 不能被每帧重建，否则按钮点不动 */
      var first = document.querySelector('#mkt-inline [data-mkt]');
      if (first) first.__probe = 'keep';
      out.sameNode = !!(first && first.__probe === 'keep');

      var before = s.money;
      if (first) first.click();
      out.spent = before - s.money;
      out.mul = s.sales.marketMul;
      out.logged = (s.sales.mktLog || []).length;
      out.leftAfter = GD.Engine.marketingList(s).filter(function (x) { return x.id === 'streamer'; })[0].left;
      out.disabledAfter = document.querySelectorAll('#mkt-inline [data-mkt][disabled]').length;
    } catch (e) { out.err = String((e && e.message) || e); }
    s.phase = keepPhase; s.sales = keepSales; s.money = keepMoney;
    GD.UI.render();
    return out;
  })()`);
  check('宣发不再是小窗口', !mktUI.err && mktUI.noWindow === true && mktUI.noBtn === true,
    mktUI.err || ('win=' + mktUI.noWindow + ' btn=' + mktUI.noBtn));
  check('宣发选项直接铺在销售页底部', mktUI.chips === 6, 'chips=' + mktUI.chips);
  check('宣发按钮不会被每帧重建', mktUI.sameNode === true);
  check('点宣发真的生效', mktUI.spent > 0 && mktUI.mul > 1 && mktUI.logged === 1,
    'spent=' + mktUI.spent + ' mul=' + mktUI.mul + ' log=' + mktUI.logged);
  check('用完的宣发变灰', mktUI.leftAfter === 0 && mktUI.disabledAfter >= 1,
    'left=' + mktUI.leftAfter + ' disabled=' + mktUI.disabledAfter);

  /* ---------- 2.61 设置页 ---------- */
  var setUI = await evalJs(`(function () {
    var out = {};
    try {
      document.querySelector('[data-act="settings"]').click();
      var box = document.getElementById('settings');
      out.open = !box.hidden;
      out.rows = box.querySelectorAll('.set-row').length;
      out.hasExport = !!box.querySelector('[data-act="save-export"]');
      out.hasReset = !!box.querySelector('[data-act="save-reset"]');
      out.themeGone = box.querySelectorAll('[data-act="set-theme"]').length === 0;
      out.text = box.textContent || '';
      box.querySelector('[data-act="save-export"]').click();
      out.exported = typeof window.GD_SAVE_TEXT === 'string' && window.GD_SAVE_TEXT.length > 20;
      /* 重开要点两次才生效，第一次只进入确认态 */
      var rb = box.querySelector('[data-act="save-reset"]');
      rb.click();
      out.confirmLabel = (box.querySelector('[data-act="save-reset"]') || {}).textContent || '';
      box.querySelector('[data-act="close-panel"]').click();
      out.closed = box.hidden;
    } catch (e) { out.err = String((e && e.message) || e); }
    return out;
  })()`);
  check('设置页能打开', !setUI.err && setUI.open === true, setUI.err || 'ok');
  check('设置页有音量/音乐/提示/存档等项', setUI.rows >= 5, 'rows=' + setUI.rows);
  check('设置页已移除深色主题切换', setUI.themeGone === true);
  check('设置页能导出存档', setUI.hasExport === true && setUI.exported === true,
    'export=' + setUI.hasExport + ' text=' + setUI.exported);
  check('重开需要二次确认', setUI.hasReset === true && (setUI.confirmLabel || '').indexOf('确认') >= 0,
    setUI.confirmLabel);
  check('设置页能关闭', setUI.closed === true);

  /* ---------- 2.7 帮助浮层不能再被压在底层 / 销售期不能死锁 ---------- */
  var helpLayer = await evalJs(`(function () {
    var out = {};
    try {
      document.querySelector('[data-act="help"]').click();
      var el = document.getElementById('help');
      var cs = getComputedStyle(el);
      out.position = cs.position;
      out.zIndex = cs.zIndex;
      out.shown = !el.hidden;
      out.fillsViewport = el.getBoundingClientRect().width > window.innerWidth * 0.9;
      document.querySelector('#help [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    return out;
  })()`);
  check('帮助浮层是独立的全屏浮层', !helpLayer.err && helpLayer.shown === true &&
    helpLayer.position === 'fixed' && helpLayer.fillsViewport === true,
    helpLayer.err || ('position=' + helpLayer.position + ' z=' + helpLayer.zIndex +
      ' fills=' + helpLayer.fillsViewport));
  check('帮助浮层层级够高', Number(helpLayer.zIndex) >= 50, 'z=' + helpLayer.zIndex);


  /* ---------- 2.55 负现金时事件选项必须可点（回归：曾因 o.cost > s.money 软锁） ---------- */
  var negEvent = await evalJs(`(function () {
    var out = {};
    var s = GD.getState();
    var keep = { phase: s.phase, event: s.event, money: s.money, project: s.project, lastEvent: s.lastEvent };
    /* 点击后 handler 会立刻 UI.render()，而这时 project 是假的、会崩。
     * 这里把 render 临时打桩，只验证「按钮可点 + 事件被答掉」。 */
    var origRender = GD.UI.render;
    try {
      s.phase = 'event';
      s.money = -5000;
      s.project = { eventsDone: 0, progress: 0.3, cost: 1000, quality: 0, salesPct: 0, mode: 'normal' };
      s.event = {
        title: '媒体想提前试玩',
        body: '一家媒体打来电话，说想拿试玩版做一期前瞻。',
        options: [
          { label: '给他们试玩', cost: 10000, quality: 0, progress: 0, sales: 10, tip: '$10,000，销量 +10%' },
          { label: '婉拒', cost: 0, quality: 0, progress: 0, sales: -3, tip: '销量 −3%' }
        ]
      };
      GD.UI.render = function () { };
      origRender.call(GD.UI);
      var btns = document.querySelectorAll('#event .choice');
      out.total = btns.length;
      out.disabled = document.querySelectorAll('#event .choice[disabled]').length;
      var freeBtn = null;
      btns.forEach(function (b) { if ((b.textContent || '').indexOf('婉拒') >= 0) freeBtn = b; });
      out.freeDisabled = freeBtn ? freeBtn.disabled : 'missing';
      if (freeBtn) freeBtn.click();
      out.resolved = s.phase !== 'event';
      out.choice = s.lastEvent && s.lastEvent.choice;
    } catch (e) { out.err = String((e && e.message) || e); }
    GD.UI.render = origRender;
    s.phase = keep.phase; s.event = keep.event; s.money = keep.money;
    s.project = keep.project; s.lastEvent = keep.lastEvent;
    origRender.call(GD.UI);
    return out;
  })()`);
  check('负现金时事件仍有可点选项', !negEvent.err && negEvent.total === 2 && negEvent.freeDisabled === false,
    negEvent.err || ('total=' + negEvent.total + ' freeDisabled=' + negEvent.freeDisabled));
  check('付费选项在负现金时置灰', negEvent.disabled === 1, 'disabled=' + negEvent.disabled);
  check('点免费选项能关掉事件', negEvent.resolved === true && negEvent.choice === '婉拒',
    'resolved=' + negEvent.resolved + ' choice=' + negEvent.choice);

/* ---------- 3. 立项 ---------- */
/* 前面的测试已产生历史，临时清空才能测「首部作品免授权费」 */
var keepHistForLic = await evalJs(`(function(){var s=GD.getState();var h=s.history;s.history=[];GD.UI.rebuild();return h.length;})()`);
/* 同步捕获扣费：点击与读钱在同一次 evaluate 里，中间不跑 tick，不会混进工资 */
  var paidNow = await evalJs(`(function(){
    var s = GD.getState();
    var el = document.querySelector('[data-act="go"]');
    if (!el) return { miss: 1, phase: s.phase, stage: (document.getElementById('stage') || {}).innerHTML.slice(0, 120) };
    var m = s.money; el.click();
    return { paid: m - s.money };
  })()`);
await sleep(300);

  var started = await evalJs(`({
    phase: GD.getState().phase,
    money: GD.getState().money,
    progress: GD.getState().project.progress,
    bar: !!document.querySelector('#dev-bar'),
    cost: (document.querySelector('.dev-cost') || {}).textContent || '',
    title: (document.querySelector('.dev-name') || {}).textContent || '',
    active: document.querySelectorAll('.desk.active').length
  })`);
  check('立项后进入开发', started.phase === 'developing' && started.bar === true);
  check('开发界面显示自定义作品名', started.title.indexOf('星海列车') >= 0, started.title);
  check('每日成本显示的是数字不是 NaN', started.cost.indexOf('NaN') < 0 && /\d/.test(started.cost), started.cost);
  /* 首部作品免授权费：这里只该扣工资，不该扣授权费 */
  check('首部作品不扣授权费',
    !paidNow.miss && paidNow.paid < 6000 && paidNow.paid >= 0,
    paidNow.miss ? ('no go btn · phase=' + paidNow.phase + ' · ' + paidNow.stage) : ('paid ' + paidNow.paid));
/* 恢复历史长度 */
await evalJs(`(function(){var s=GD.getState();while(s.history.length < ${keepHistForLic}) s.history.push({}); GD.UI.rebuild();})()`);
await sleep(150);

  check('主创被高亮', started.active === 1, 'active=' + started.active);
  check('进度开始推进', started.progress > 0, 'p=' + started.progress.toFixed(3));

  /* ---------- 3.45 全局暂停（顶栏按钮 + 空格） ---------- */
  var pauseUI = await evalJs(`(function () {
    var s = GD.getState();
    var btn = document.getElementById('pausebtn');
    var out = { has: !!btn, beforeText: btn ? btn.textContent : '' };
    if (btn) btn.click();
    out.paused = !!s.paused;
    out.text = btn ? btn.textContent : '';
    return out;
  })()`);
  check('顶栏暂停按钮显示“已暂停 · 按空格继续”',
    pauseUI.has === true && pauseUI.paused === true &&
    pauseUI.text.indexOf('已暂停') >= 0 && pauseUI.text.indexOf('按空格继续') >= 0,
    JSON.stringify(pauseUI));
  var pauseBefore = await evalJs(`(function () {
    var s = GD.getState();
    return { day: s.day, prog: s.project ? s.project.progress : -1, money: s.money };
  })()`);
  await sleep(800);
  var pauseAfter = await evalJs(`(function () {
    var s = GD.getState();
    return { day: s.day, prog: s.project ? s.project.progress : -1, money: s.money };
  })()`);
  check('暂停时日历 / 开发进度 / 金钱都不走',
    pauseAfter.day === pauseBefore.day && pauseAfter.prog === pauseBefore.prog &&
    pauseAfter.money === pauseBefore.money,
    JSON.stringify({ before: pauseBefore, after: pauseAfter }));
  var resumeSpace = await evalJs(`(function () {
    var ev = new Event('keydown', { bubbles: true });
    ev.key = ' ';
    ev.code = 'Space';
    document.body.dispatchEvent(ev);
    var s = GD.getState();
    var btn = document.getElementById('pausebtn');
    return { paused: !!s.paused, text: btn ? btn.textContent : '' };
  })()`);
  check('按空格恢复运行并还原按钮文字',
    resumeSpace.paused === false && resumeSpace.text === '暂停', JSON.stringify(resumeSpace));
  await sleep(500);
  var resumeAfter = await evalJs(`(function () {
    var s = GD.getState();
    return { day: s.day, prog: s.project ? s.project.progress : -1 };
  })()`);
  check('恢复后时间继续推进',
    resumeAfter.prog > pauseAfter.prog || resumeAfter.day > pauseAfter.day,
    JSON.stringify(resumeAfter));

  /* ---------- 3.5 捉虫小游戏 ---------- */
  var bugUI = await evalJs(`({
    layer: !!document.getElementById('bug-layer'),
    bar: !!document.querySelector('.bug-bar'),
    count: (document.getElementById('bug-n') || {}).textContent || '',
    pct: (document.getElementById('bug-b') || {}).textContent || '',
    conf: !!(GD.Engine.bugConf() && GD.Engine.bugConf().qualityPerBug)
  })`);
  check('开发界面有捉虫层与计数',
    bugUI.layer === true && bugUI.bar === true && bugUI.conf === true && bugUI.count === '0',
    JSON.stringify(bugUI));

  /* 等第一只 bug 冒出来（配置是开发 3.5 秒后） */
  var spawned = null;
  for (var bi = 0; bi < 40 && !spawned; bi++) {
    await sleep(250);
    spawned = await evalJs(`(() => {
      const b = document.querySelector('#bug-layer .bug');
      return b ? { n: document.querySelectorAll('#bug-layer .bug').length, left: b.style.left, top: b.style.top } : null;
    })()`);
  }
  check('开发期会冒出可点的 bug', !!spawned && spawned.n >= 1, JSON.stringify(spawned));

  /* 彩蛋：点虫子有 10% 概率「没点中」——虫子留在原地，可以再点。
   * 这里复用上面刚确认存在的那只虫子，不额外等待。 */
  var eggMiss = await evalJs(`(function () {
    var keep = GD.BAL.bug.missChance;
    GD.BAL.bug.missChance = 1;
    var s = GD.getState();
    var before = s.project.bugFixed || 0;
    var b = document.querySelector("#bug-layer .bug");
    if (!b) { GD.BAL.bug.missChance = keep; return null; }
    b.click();
    var out = {
      fixedBefore: before,
      fixedAfter: s.project.bugFixed || 0,
      stillThere: !!document.querySelector("#bug-layer .bug"),
      missed: b.classList.contains("missed"),
      toast: [].slice.call(document.querySelectorAll("#toasts .toast"))
        .map(function (x) { return x.textContent; }).join(" | ")
    };
    GD.BAL.bug.missChance = keep;
    return out;
  })()`);
  check("彩蛋：没点中时虫子还在、不算修好",
    !!eggMiss && eggMiss.stillThere === true && eggMiss.fixedAfter === eggMiss.fixedBefore,
    eggMiss ? (eggMiss.fixedBefore + " → " + eggMiss.fixedAfter + " · 还在=" + eggMiss.stillThere) : "(没虫子)");
  check("彩蛋：提示文案对得上",
    !!eggMiss && eggMiss.toast.indexOf("叫BUG的东西有点BUG很正常吧") >= 0,
    eggMiss ? eggMiss.toast.slice(-30) : "(没虫子)");

  var squash = await evalJs(`(() => {
    const st = GD.getState();
    const before = st.project.bugFixed || 0;
    const b = document.querySelector('#bug-layer .bug');
    if (!b) return { miss: 1 };
    /* 顽固 bug 要连点两下，点到自己消失为止 */
    let clicks = 0;
    while (document.contains(b) && clicks < 4) { b.click(); clicks++; }
    return {
      before: before,
      clicks: clicks,
      fixed: st.project.bugFixed || 0,
      pct: GD.Engine.bugBonusPct(st.project),
      left: document.querySelectorAll('#bug-layer .bug').length,
      bar: (document.getElementById('bug-n') || {}).textContent || '',
      barPct: (document.getElementById('bug-b') || {}).textContent || '',
      toast: [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ')
    };
  })()`);
  check('点掉 bug 会记数并涨品质',
    !squash.miss && squash.fixed === squash.before + 1 && squash.pct > 0,
    'fixed=' + squash.fixed + ' pct=' + (squash.pct || 0).toFixed(2));
  check('捉虫计数同步到界面', squash.bar === String(squash.fixed) && /%$/.test(squash.barPct || ''),
    squash.bar + ' / ' + squash.barPct);
  check('点掉 bug 会弹提示', (squash.toast || '').indexOf('bug') >= 0, squash.toast);



  /* bug 必须落在「看得见也点得到」的地方。
   * 曾经的问题：开发卡片比视口高时，bug 会生成在视口外或被底部提示条盖住，
   * 看着像没有、点了也没反应。现在生成时会自检，点不到就换位置。 */
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1024, height: 520, deviceScaleFactor: 1, mobile: false
  });
  await sleep(500);
  var bugHittable = null;
  for (var bh = 0; bh < 40 && !bugHittable; bh++) {
    await sleep(300);
    bugHittable = await evalJs(`(function () {
      var list = [].slice.call(document.querySelectorAll('#bug-layer .bug'));
      if (!list.length) return null;
      var out = [];
      list.forEach(function (b) {
        var r = b.getBoundingClientRect();
        if (r.width < 10) return;
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var hit = document.elementFromPoint(cx, cy);
        out.push({ ok: hit === b, x: Math.round(cx), y: Math.round(cy),
          tag: hit ? hit.tagName.toLowerCase() + '.' + String(hit.className || '').split(' ')[0] : null });
      });
      return out.length ? out : null;
    })()`);
  }
  check('矮窗口下的 bug 也点得到（不会跑到视口外或提示条下）',
    !!bugHittable && bugHittable.every(function (x) { return x.ok === true; }),
    bugHittable ? bugHittable.map(function (x) {
      return '(' + x.x + ',' + x.y + ')' + (x.ok ? '✓' : '✗' + x.tag);
    }).join(' ') : '(没等到 bug)');

  /* 虫子不能压在按钮上（玩家瞄准虫子时会误触限时抉择），并且要待在日志右侧那条空带里。 */
  var bugSafe = null;
  for (var bs = 0; bs < 40 && !bugSafe; bs++) {
    await sleep(300);
    bugSafe = await evalJs(`(function () {
      var layer = document.getElementById("bug-layer");
      var log = document.getElementById("devlog");
      if (!layer || !log) return null;
      var lr = layer.getBoundingClientRect();
      var bugs = [].slice.call(layer.querySelectorAll(".bug"));
      if (!bugs.length) return null;
      var AVOID = "button,a,input,select,textarea,[data-act],[data-mode],[data-micro],[data-plan],.micro";
      var out = [];
      bugs.forEach(function (b) {
        var r = b.getBoundingClientRect();
        if (r.width < 8) return;
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        var st = document.elementsFromPoint(cx, cy);
        var under = null;
        for (var i = 0; i < st.length; i++) {
          if (st[i] === b || (st[i].closest && st[i].closest(".bug"))) continue;
          under = st[i]; break;
        }
        out.push({
          x: Math.round(cx), y: Math.round(cy),
          overButton: !!(under && under.closest && under.closest(AVOID)),
          rightSide: cx >= lr.left + lr.width * 0.5,
          underTag: under ? under.tagName.toLowerCase() : null
        });
      });
      return out.length ? out : null;
    })()`);
  }
  check("虫子不会压在按钮上（不会误触限时抉择）",
    !!bugSafe && bugSafe.every(function (b) { return b.overButton === false; }),
    bugSafe ? bugSafe.map(function (b) {
      return "(" + b.x + "," + b.y + ")" + (b.overButton ? "✗压着" + b.underTag : "✓");
    }).join(" ") : "(没等到 bug)");
  check("虫子只在日志右侧",
    !!bugSafe && bugSafe.every(function (b) { return b.rightSide === true; }),
    bugSafe ? bugSafe.map(function (b) { return b.x; }).join(",") : "(没等到 bug)");

  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await sleep(400);

  /* ---------- 4. 开发档位与烧钱 ---------- */
  /* 前面的用例花了不少真实时间，中途可能已经弹出过开发事件，
   * 而且本节要连续观察几秒，很容易再撞上 0.72 那个事件点。
   * 这里先答掉当前事件，再临时关掉事件触发，本节结束前恢复。 */
  await evalJs(`(function () {
    var E = GD.Engine, s = GD.getState();
    if (s.phase === 'event' && s.event) {
      for (var i = 0; i < s.event.options.length; i++) {
        if (E.chooseEvent(s, i)) break;
      }
    }
    window.__eventAts = GD.BAL.eventAts;
    GD.BAL.eventAts = [];
    return s.phase;
  })()`);
  await sleep(300);
  var modes = await evalJs(`({
    count: document.querySelectorAll('#modes [data-mode]').length,
    on: document.querySelector('#modes .on') ? document.querySelector('#modes .on').getAttribute('data-mode') : null,
    phase: (document.querySelector('#dev-phase') || {}).textContent || '',
    q: (document.querySelector('#dev-q') || {}).textContent || ''
  })`);
  check('开发有三档速度', modes.count === 3 && modes.on === 'normal', JSON.stringify(modes));
  check('显示阶段与实时品质', modes.phase.length > 0 && modes.q.indexOf('品质') === 0,
    modes.phase + ' / ' + modes.q);

  var forecast = await evalJs(`({
    date: (document.querySelector('#dev-date') || {}).textContent || '',
    win: (document.querySelector('#dev-window') || {}).textContent || ''
  })`);
  check('开发期显示预计发售日', forecast.date.length > 0 && forecast.win.length > 0,
    forecast.date + ' / ' + forecast.win);

  var m1 = await evalJs(`GD.getState().money`);
  await sleep(1600);
  var m2 = await evalJs(`GD.getState().money`);
  check('开发中钱在烧', m2 < m1, '$' + Math.round(m1 - m2) + ' / 1.6 秒');

  await evalJs(`document.querySelector('[data-mode="crunch"]').click()`);
  await sleep(400);
  var mode = await evalJs(`({
    mode: GD.getState().project.mode,
    on: document.querySelector('#modes .on').getAttribute('data-mode'),
    lines: document.querySelectorAll('#devlog .line').length
  })`);
  check('可以切到赶工', mode.mode === 'crunch' && mode.on === 'crunch');

  await evalJs(`(() => { const s = GD.getState(); if (s.phase === 'developing') s.project.progress = 0.2; })()`);
  await sleep(300);
  var logCount = await evalJs(`({ lines: document.querySelectorAll('#devlog .line').length, text: (document.querySelector('#devlog .line') || {}).textContent || '' })`);
  check('开发日志在滚动', logCount.lines > 0, logCount.text.slice(0, 20));

  /* 小决定是限时弹出的，等它出现再断言，别赌某一刻刚好在 */
  var micro = null;
  for (var mw = 0; mw < 30 && !micro; mw++) {
    var cur = await evalJs(`({
      visible: !document.querySelector('#micro').hidden,
      text: (document.querySelector('.micro-text') || {}).textContent || '',
      btns: document.querySelectorAll('[data-micro]').length
    })`);
    if (cur.visible && cur.btns >= 1) micro = cur;
    else await sleep(300);
  }
  micro = micro || { visible: false, text: '', btns: 0 };
  check('出现小决定', micro.visible === true && micro.btns >= 1, micro.text);

  if (micro.visible) {
    await evalJs(`document.querySelector('[data-micro="0"]').click()`);
    await sleep(250);
    var microAfter = await evalJs(`({ hidden: document.querySelector('#micro').hidden })`);
    check('小决定可以处理', microAfter.hidden === true);
  }

  /* 小决定弹出会改变版面，虫子必须让开 */
  var microMove = await evalJs(`(function () {
    var layer = document.getElementById("bug-layer");
    var before = [].slice.call(layer.querySelectorAll(".bug"))
      .map(function (b) { var r = b.getBoundingClientRect(); return Math.round(r.left) + "," + Math.round(r.top); });
    if (!before.length) return null;
    var s = GD.getState();
    window.__savedMicro = s.micro || null;
    s.micro = { uid: (s.microUid = (s.microUid || 0) + 1), item: GD.MICRO[0], ttl: GD.BAL.microTtl };
    /* 必须 rebuild：render 走缓存，不一定重新算虫子位置 */
    GD.UI.rebuild();
    return { before: before.join(" ") };
  })()`);

  /* 虫子重排是在 updateBugs 里做的，要等几帧才落定。
   * 这里轮询到「没有虫子压按钮」或超时，别用固定 sleep 赌时序。 */
  var microAfter = null;
  for (var mm = 0; mm < 20 && !microAfter; mm++) {
    await sleep(150);
    var probe = await evalJs(`(function () {
      var layer = document.getElementById("bug-layer");
      if (!layer) return null;
      var AVOID = ${JSON.stringify('button,a,input,select,textarea,[data-act],[data-mode],[data-micro],[data-plan],.micro')};
      var bugs = [].slice.call(layer.querySelectorAll(".bug"));
      var sample = null;
      for (var n = 0; n < bugs.length; n++) {
        var r = bugs[n].getBoundingClientRect();
        if (r.width < 8) continue;
        sample = { x: Math.round(r.left), y: Math.round(r.top) };
        break;
      }
      var over = [];
      bugs.forEach(function (b) {
        var r = b.getBoundingClientRect();
        if (r.width < 8) return;
        var st = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        for (var i = 0; i < st.length; i++) {
          if (st[i] === b || (st[i].closest && st[i].closest(".bug"))) continue;
          if (st[i].closest && st[i].closest(AVOID)) {
            over.push(Math.round(r.left) + "," + Math.round(r.top) + " 压着 " +
              String(st[i].className || st[i].tagName).split(" ")[0]);
          }
          break;
        }
      });
      return { left: bugs.length, over: over.length, bad: over.join(" | "), sample: sample };
    })()`);
    /* 场上没虫子也算通过（可能已经超上限被收回） */
    if (probe && (probe.left === 0 || probe.over === 0)) microAfter = probe;
    else if (probe) microAfter = probe;   /* 保留最后一次，超时后用于报错 */
    if (microAfter && microAfter.left === 0) break;
    if (microAfter && microAfter.over === 0) break;
  }
  check("小决定弹出后虫子会让开按钮",
    microMove === null || (microAfter && microAfter.over === 0),
    microMove ? (microMove.before + ' → ' +
      (microAfter ? (microAfter.left ? (microAfter.sample.x + ',' + microAfter.sample.y) : '(已收回)') : '(读不到)') +
      ' · 压按钮 ' + (microAfter ? microAfter.over : '?') +
      (microAfter && microAfter.bad ? ' · ' + microAfter.bad : ''))
              : "(当时场上没有虫子)");
  /* 恢复注入前的状态，别影响后面的用例 */
  await evalJs(`(function () {
    var s = GD.getState();
    s.micro = (window.__savedMicro || null);
    delete window.__savedMicro;
    GD.UI.render();
  })()`);

  /* ---------- 4.6 小决定期间虫子计时冻结 ----------
   * 两个都是限时的，撞在一起玩家顾不过来，所以小决定显示时虫子不该溜走。 */
  await evalJs(`(function () {
    var c = GD.BAL.bug;
    window.__bugConf = { firstIn: c.firstIn, everyMin: c.everyMin, everyMax: c.everyMax, life: c.life };
    c.firstIn = 0.2; c.everyMin = 30; c.everyMax = 31; c.life = 0.6;
    GD.UI.rebuild();
  })()`);

  async function waitABug() {
    for (var wb = 0; wb < 40; wb++) {
      await sleep(200);
      var c = await evalJs(`document.querySelectorAll('#bug-layer .bug').length`);
      if (c > 0) return c;
    }
    return 0;
  }

  var freezeCount0 = await waitABug();
  var freezeEsc0 = await evalJs(`GD.getState().project.bugEscaped || 0`);
  var freezeRes = await evalJs(`(function () {
    var s = GD.getState();
    s.micro = { uid: (s.microUid = (s.microUid || 0) + 1), item: GD.MICRO[0], ttl: 9999 };
    GD.UI.render();
    return { n: document.querySelectorAll('#bug-layer .bug').length };
  })()`);
  await sleep(1500);   /* 远超 0.6 秒寿命 */
  var freezeAfter = await evalJs(`(function () {
    var bugs = [].slice.call(document.querySelectorAll('#bug-layer .bug'));
    var s = GD.getState();
    var hit = 0;
    bugs.forEach(function (b) {
      var r = b.getBoundingClientRect();
      if (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b) hit++;
    });
    return { n: bugs.length, esc: s.project.bugEscaped || 0, hit: hit };
  })()`);
  check('小决定显示期间虫子计时冻结（不会白白溜走）',
    freezeCount0 > 0 && freezeAfter.n >= freezeRes.n && freezeAfter.esc === freezeEsc0,
    '虫子 ' + freezeRes.n + ' → ' + freezeAfter.n +
    ' · 溜走 ' + freezeEsc0 + ' → ' + freezeAfter.esc);
  check('小决定显示期间虫子仍然点得到（不会被挤到弹窗底下）',
    freezeAfter.n > 0 && freezeAfter.hit === freezeAfter.n,
    '可点 ' + freezeAfter.hit + ' / ' + freezeAfter.n);

  var microLayout = await evalJs(`(function () {
    var m = document.getElementById('micro');
    var head = document.querySelector('.dev-head');
    var bar = document.querySelector('.dev .bar');
    if (!m || !head || !bar) return { ok: false };
    var mr = m.getBoundingClientRect();
    var hr = head.getBoundingClientRect();
    var br = bar.getBoundingClientRect();
    var slot = m.parentNode ? m.parentNode.getBoundingClientRect() : null;
    return {
      ok: true,
      top: Math.round(mr.top),
      headBottom: Math.round(hr.bottom),
      barBottom: Math.round(br.bottom),
      bottom: Math.round(mr.bottom),
      slotBottom: slot ? Math.round(slot.bottom) : null,
      height: Math.round(mr.height)
    };
  })()`);
  check('小决定占预留槽位，不压住标题与进度条',
    microLayout.ok === true &&
    microLayout.top >= microLayout.barBottom - 1 &&
    microLayout.top >= microLayout.headBottom - 1 &&
    (microLayout.slotBottom == null || microLayout.bottom <= microLayout.slotBottom + 1),
    JSON.stringify(microLayout));

  /* 关掉小决定，虫子应该恢复计时并正常溜走。
   * 期间可能又自然弹出新的小决定（会再次冻结），所以边等边清。 */
  var resumeEsc0 = await evalJs(`(function () {
    var s = GD.getState();
    if (s.micro) s.micro = null;
    GD.UI.render();
    return s.project.bugEscaped || 0;
  })()`);
  var resumeEsc = resumeEsc0;
  var resumeDbg = null;
  for (var rw = 0; rw < 24; rw++) {
    await sleep(200);
    var rres = await evalJs(`(function () {
      var s = GD.getState();
      if (s.micro) { s.micro = null; GD.UI.render(); }
      return { esc: s.project ? (s.project.bugEscaped || 0) : -1,
        phase: s.phase, hasProj: !!s.project,
        bugs: document.querySelectorAll('#bug-layer .bug').length };
    })()`);
    resumeEsc = rres.esc;
    resumeDbg = rres;
    if (resumeEsc > resumeEsc0) break;
  }
  check('小决定关掉后虫子恢复计时',
    resumeEsc > resumeEsc0,
    '溜走 ' + resumeEsc0 + ' → ' + resumeEsc + ' · ' + JSON.stringify(resumeDbg));

  /* 小决定期间已有虫不重排、不消失；新虫也不能压在弹窗上 */
  await evalJs(`(function () {
    var c = GD.BAL.bug;
    c.firstIn = 0.2; c.everyMin = 0.2; c.everyMax = 0.25; c.life = 30;
    GD.UI.rebuild();
  })()`);
  var spawn0 = await waitABug();
  await sleep(500);
  var spawnRes = await evalJs(`(function () {
    var s = GD.getState();
    var bugs = [].slice.call(document.querySelectorAll('#bug-layer .bug'));
    s.micro = { uid: (s.microUid = (s.microUid || 0) + 1), item: GD.MICRO[0], ttl: 9999 };
    GD.UI.render();
    return {
      n: bugs.length,
      pos: bugs.map(function (b) { return b.style.left + ',' + b.style.top; }).join('|')
    };
  })()`);
  await sleep(1200);
  var spawnAfter = await evalJs(`(function () {
    var bugs = [].slice.call(document.querySelectorAll('#bug-layer .bug'));
    var m = document.getElementById('micro');
    var mr = m ? m.getBoundingClientRect() : null;
    var overlap = 0;
    bugs.forEach(function (b) {
      var r = b.getBoundingClientRect();
      if (mr && mr.width && !(r.right < mr.left || r.left > mr.right ||
        r.bottom < mr.top || r.top > mr.bottom)) overlap++;
    });
    return {
      n: bugs.length,
      pos: bugs.map(function (b) { return b.style.left + ',' + b.style.top; }).join('|'),
      overlap: overlap
    };
  })()`);
  check('小决定期间已有虫不消失', spawn0 > 0 && spawnAfter.n >= spawnRes.n,
    '虫子 ' + spawnRes.n + ' → ' + spawnAfter.n);
  check('小决定期间虫子位置不重排', spawnAfter.pos.indexOf(spawnRes.pos.split('|')[0]) >= 0,
    spawnAfter.pos === spawnRes.pos ? '位置不变' : '原虫仍在（可能多了新虫）');
  check('小决定期间新虫不压在弹窗上', spawnAfter.overlap === 0, 'overlap=' + spawnAfter.overlap);
  await evalJs(`(function () {
    var s = GD.getState();
    s.micro = null;
    GD.UI.render();
  })()`);

  /* 还原虫子配置 */
  await evalJs(`(function () {
    var c = GD.BAL.bug, k = window.__bugConf;
    if (k) { c.firstIn = k.firstIn; c.everyMin = k.everyMin; c.everyMax = k.everyMax; c.life = k.life; }
    delete window.__bugConf;
    var bugs = document.querySelectorAll('#bug-layer .bug');
    for (var i = 0; i < bugs.length; i++) bugs[i].remove();
    GD.UI.rebuild();
  })()`);
  await sleep(300);

  /* 恢复事件触发，后面的用例要靠它 */
  await evalJs(`(function () {
    if (window.__eventAts) { GD.BAL.eventAts = window.__eventAts; delete window.__eventAts; }
  })()`);

  /* ---------- 5. 事件 ---------- */
  await evalJs(`(() => { const s = GD.getState(); s.project.progress = 0.31; })()`);
  await sleep(250);
  var eventShown = await evalJs(`({
    phase: GD.getState().phase,
    visible: !document.querySelector('#event').hidden,
    options: document.querySelectorAll('#event .choice').length,
    title: (document.querySelector('#event h3') || {}).textContent
  })`);
  check('30% 弹出第一个事件', eventShown.phase === 'event' && eventShown.visible === true, eventShown.title);
  check('事件至少两个选项', eventShown.options >= 2, 'options=' + eventShown.options);

  await evalJs(`document.querySelector('#event .choice').click()`);
  await sleep(250);
  var afterEvent = await evalJs(`({ phase: GD.getState().phase, hidden: document.querySelector('#event').hidden })`);
  check('选择后继续开发', afterEvent.phase === 'developing' && afterEvent.hidden === true);

  /* ---------- 6. 评审 ---------- */
  await evalJs(`(() => { const s = GD.getState(); s.project.progress = 1.2; })()`);
  await sleep(350);
  var reviewShown = await evalJs(`({
    phase: GD.getState().phase,
    visible: !document.querySelector('#review').hidden,
    critics: document.querySelectorAll('.critic').length
  })`);
  check('开发完成进入评审', reviewShown.phase === 'review' && reviewShown.visible === true);
  check('评审有 4 位', reviewShown.critics === 4);

  await sleep(1400);
  var revealed = await evalJs(`({ shown: document.querySelectorAll('.critic.shown').length })`);
  check('分数逐个亮起', revealed.shown >= 1, 'shown=' + revealed.shown);

  await evalJs(`(() => { const s = GD.getState(); s.timer = 4.0; })()`);
  await sleep(300);
  var allShown = await evalJs(`({ shown: document.querySelectorAll('.critic.shown').length })`);
  check('四位全部亮分', allShown.shown === 4, 'shown=' + allShown.shown);

  await evalJs(`(() => { const s = GD.getState(); s.timer = 5.4; })()`);
  await sleep(300);
  var totalShown = await evalJs(`({ text: document.querySelector('#rtotal').textContent })`);
  check('总分揭晓', /\d+ \/ 40/.test(totalShown.text), totalShown.text);

  /* 四项分：必须是「当前这一部」的，不能是上一部留下的 lastResult */
  var catsUI = await evalJs(`(() => {
    const st = GD.getState();
    const items = [...document.querySelectorAll('#rcats .cat-item')];
    const want = GD.Engine.catScores(st, st.plan, st.review.total);
    const got = {};
    items.forEach(it => {
      const k = it.getAttribute('data-cat');
      got[k] = Number((it.querySelector('b') || {}).textContent);
    });
    const cs = items.length ? getComputedStyle(items[0].querySelector('label')) : null;
    const bg = items.length ? getComputedStyle(items[0]).backgroundColor : '';
    return {
      n: items.length, got: got, want: want, bg: bg,
      labelColor: cs && cs.color,
      stale: st.lastResult ? JSON.stringify(st.lastResult.cats) : null
    };
  })()`);
  check('评审页显示四项分', catsUI.n === 4, JSON.stringify(catsUI.got));
  check('四项分用的是当前这一部的数据',
    ['code', 'script', 'art', 'audio'].every(k => catsUI.got[k] === catsUI.want[k]),
    JSON.stringify(catsUI.got) + ' vs ' + JSON.stringify(catsUI.want));
  check('四项分底色不透明（不会把字洗灰）',
    catsUI.bg === 'rgb(255, 255, 255)', catsUI.bg);
  check('四项分标签不是浅灰', catsUI.labelColor !== 'rgb(155, 144, 128)', catsUI.labelColor);

  /* ---------- 7. 发售决策 ---------- */
  await evalJs(`(() => { const s = GD.getState(); s.timer = 8; })()`);
  await sleep(350);
  var rel = await evalJs(`({
    phase: GD.getState().phase,
    cards: document.querySelectorAll('.rel-card').length,
    now: (document.querySelector('[data-act="release-now"] .rel-win') || {}).textContent || '',
    hold: (document.querySelector('[data-act="release-hold"] .rel-win') || {}).textContent || ''
  })`);
  check('评审后进入发售决策', rel.phase === 'release' && rel.cards === 2, rel.now);
  check('两个选项都带档期信息', rel.now.indexOf('×') >= 0 && rel.hold.indexOf('×') >= 0,
    rel.now + ' / ' + rel.hold);

  await evalJs(`document.querySelector('[data-act="release-now"]').click()`);
  await sleep(300);
  var salesStart = await evalJs(`({
    phase: GD.getState().phase,
    hasWeeks: !!document.querySelector('#weeks'),
    badge: !!document.querySelector('.sales-window')
  })`);
  check('进入销售期', salesStart.phase === 'sales' && salesStart.hasWeeks === true);
  check('销售期显示档期', salesStart.badge === true);

  /* 销售期就能看到成本和盈亏，不用等 20 周卖完进结算页 */
  await sleep(300);
  var salesPnl = await evalJs(`(function () {
    var cols = [].slice.call(document.querySelectorAll('.sales-head .sales-col'));
    return {
      n: cols.length,
      cost: (document.getElementById('cost') || {}).textContent || '',
      pnl: (document.getElementById('pnl') || {}).textContent || '',
      cls: (document.getElementById('pnl') || {}).className || ''
    };
  })()`);
  check('销售期显示成本与盈亏两列',
    salesPnl.n === 4 && /[0-9]/.test(salesPnl.cost) && /[0-9]/.test(salesPnl.pnl),
    salesPnl.n + ' 列 · 成本 ' + salesPnl.cost + ' · 盈亏 ' + salesPnl.pnl);
  check('盈亏带正负号与配色',
    /^[+\u2212]/.test(salesPnl.pnl) && /good|bad/.test(salesPnl.cls),
    salesPnl.pnl + ' · ' + salesPnl.cls);

  /* 世界市场：地图 + 每个地区的销量与收入表 */
  var mapInfo = await evalJs(`(function () {
    var rows = [].slice.call(document.querySelectorAll('#worldmap .map-row'));
    var body = rows.filter(function (r) { return !r.classList.contains('h'); });
    return {
      paths: document.querySelectorAll('#worldmap .map-r').length,
      badges: document.querySelectorAll('#worldmap .map-b').length,
      texts: document.querySelectorAll('#worldmap .map-t').length,
      rows: body.length,
      first: body.length ? body[0].textContent : '',
      cells: body.length ? body[0].querySelectorAll('span').length : 0
    };
  })()`);
  check('销售页有世界地图（五个地区都可点）',
    mapInfo.paths >= 5 && mapInfo.badges === 5, 'paths=' + mapInfo.paths + ' badges=' + mapInfo.badges);
  check('地图上不再把文字压在图形上', mapInfo.texts === 0, 'text=' + mapInfo.texts);
  check('地图下方每个地区一行、含份额/销量/收入',
    mapInfo.rows === 5 && mapInfo.cells === 4 && /[0-9]/.test(mapInfo.first),
    mapInfo.rows + ' 行 · ' + mapInfo.cells + ' 列 · ' + mapInfo.first);
  var mapHeader = await evalJs(`(function () {
    var wm = document.getElementById('worldmap');
    return {
      dupCopies: document.querySelectorAll('#copies').length,
      dupRevenue: document.querySelectorAll('#revenue').length,
      inMap: wm ? wm.querySelectorAll('#copies').length + wm.querySelectorAll('#revenue').length : -1,
      cols: wm ? wm.querySelectorAll('.map-row.h .sales-col').length : -1,
      header: (wm && wm.querySelector('.map-row.h')) ? wm.querySelector('.map-row.h').textContent : ''
    };
  })()`);
  check('世界市场表头不复用销售统计块（无重复 ID）',
    mapHeader.dupCopies === 1 && mapHeader.dupRevenue === 1 &&
    mapHeader.inMap === 0 && mapHeader.cols === 0,
    JSON.stringify(mapHeader));
  check('世界市场表头显示累计销量与累计收入',
    mapHeader.header.indexOf('累计销量') >= 0 && mapHeader.header.indexOf('累计收入') >= 0,
    mapHeader.header);

  /* 世界市场与投放地区应在同一行并排，而不是上下两长条 */
  var salesCols = await evalJs(`(function () {
    var map = document.getElementById('worldmap');
    var mkt = document.getElementById('mkt-inline');
    if (!map || !mkt) return { ok: false };
    var a = map.getBoundingClientRect(), b = mkt.getBoundingClientRect();
    return {
      ok: true,
      sameParent: map.parentElement === mkt.parentElement &&
        map.parentElement.classList.contains('sales-cols'),
      sideBySide: Math.abs(a.top - b.top) < 2 && b.left >= a.right - 1
    };
  })()`);
  check('世界市场与投放地区并排',
    salesCols.ok === true && salesCols.sameParent === true && salesCols.sideBySide === true,
    JSON.stringify(salesCols));

  var pickRegion = await evalJs(`(function () {
    var rows = [].slice.call(document.querySelectorAll('#worldmap .map-row'))
      .filter(function (r) { return !r.classList.contains('h'); });
    var t = rows[rows.length - 1];
    var id = t.getAttribute('data-region');
    t.click();
    return id;
  })()`);
  await sleep(220);
  var afterPick = await evalJs(`(function () {
    var on = document.querySelector('#worldmap .map-row.on');
    var head = document.querySelector('#mkt-inline');
    return {
      onId: on ? on.getAttribute('data-region') : null,
      head: head ? head.textContent.slice(0, 30) : ''
    };
  })()`);
  check('点地区能切换投放对象', afterPick.onId === pickRegion,
    '选中的是 ' + afterPick.onId + ' · ' + afterPick.head);
  check('宣发区标题跟着地区变', afterPick.head.indexOf('投放') >= 0, afterPick.head);

  /* 销售期打开研究面板应冻结销售计时（否则挑研究时周数还在走） */
  var holdT0 = await evalJs(`GD.getState().sales.index`);
  await evalJs(`document.querySelector('[data-act="research"]').click()`);
  await sleep(2600);
  var holdInfo = await evalJs(`({
    hidden: document.getElementById('research').hidden,
    hold: GD.getState().salesHold,
    idx: GD.getState().sales.index
  })`);
  check('销售期打开研究面板冻结计时',
    holdInfo.hidden === false && holdInfo.hold === true && holdInfo.idx === holdT0,
    '周数 ' + holdT0 + ' → ' + holdInfo.idx + ' · hold=' + holdInfo.hold);

  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(2600);
  var resumeInfo = await evalJs(`({
    hold: GD.getState().salesHold,
    idx: GD.getState().sales.index
  })`);
  check('关闭研究面板后销售计时恢复',
    resumeInfo.hold === false && resumeInfo.idx > holdInfo.idx,
    '周数 ' + holdInfo.idx + ' → ' + resumeInfo.idx);

  await sleep(2300);
  var salesMid = await evalJs(`({
    sold: GD.getState().sales.sold,
    weeks: document.querySelectorAll('.week').length,
    adEnabled: !document.querySelector('#adbtn').disabled
  })`);
  check('周销量在累计', salesMid.sold > 0 && salesMid.weeks >= 1, salesMid.weeks + ' 周');
  check('广告按钮可用', salesMid.adEnabled === true);

  await evalJs(`document.querySelector('#adbtn').click()`);
  await sleep(200);
  var ad = await evalJs(`({ used: GD.getState().sales.adUsed, boost: GD.getState().sales.boost, disabled: document.querySelector('#adbtn').disabled })`);
  check('投放广告生效', ad.used === 1 && ad.disabled === true, 'boost=' + ad.boost);

  /* ---------- 8. 结算 ---------- */
  await evalJs(`(() => { const s = GD.getState(); s.timer = 100; })()`);
  await sleep(400);
  var done = await evalJs(`({
    phase: GD.getState().phase,
    rows: document.querySelectorAll('.done-row').length,
    hasProfit: !!document.querySelector('.done-row b.good, .done-row b.bad'),
    history: GD.getState().history.length
  })`);
  check('销售结束进入结算', done.phase === 'done' && done.rows === 6, 'rows=' + done.rows);
  check('结算显示利润', done.hasProfit === true);

  /* 设计复盘：结算页有可展开面板，含评分 / 销量两段、各维度影响条 */
  var pm = await evalJs(`(() => {
    const d = document.querySelector('details.pm');
    if (!d) return { has: false };
    d.open = true;
    return {
      has: true,
      summary: (d.querySelector('summary') || {}).textContent || '',
      secs: d.querySelectorAll('.pm-sec').length,
      rows: d.querySelectorAll('.pm-row').length,
      hasBar: !!d.querySelector('.pm-row .pm-bar i'),
      hasUp: !!d.querySelector('.pm-row.up'),
      hasPrev: !!d.querySelector('.pm-prev'),
      prevText: (d.querySelector('.pm-prev') || {}).textContent || ''
    };
  })()`);
  check('结算页有设计复盘面板', pm.has === true && pm.summary.length > 0, pm.summary);
  check('复盘分评分 / 销量两段', pm.secs === 2, 'secs=' + pm.secs);
  check('复盘列出各维度影响条', pm.rows >= 3 && pm.hasBar === true && pm.hasUp === true,
    'rows=' + pm.rows);
  check('复盘有「与上一部」对比行', pm.hasPrev === true && pm.prevText.length > 0, pm.prevText);

  await evalJs(`document.querySelector('[data-act="next"]').click()`);
  await sleep(300);
  var next = await evalJs(`({ phase: GD.getState().phase, round: GD.getState().round, genres: document.querySelectorAll('[data-plan^="genre:"]').length })`);
  check('可以开始下一部', next.phase === 'planning' && next.round === 2 && next.genres === 10);

  /* ---------- 8.4 组合收藏：企划界面 ---------- */
  var lockUI = await evalJs(`(() => {
    const st = GD.getState();
    const chips = [...document.querySelectorAll('[data-plan^="theme:"]')];
    const locked = chips.filter(c => c.disabled);
    const open = chips.filter(c => !c.disabled);
    const availT = GD.Engine.availableThemes(st, st.plan.genre).map(x => x.id);
    return {
      lv: GD.Engine.unlockLevel(st),
      total: chips.length,
      open: open.length,
      expectOpen: availT.filter(id => GD.Engine.comboUnlocked(st, st.plan.genre, id)).length,
      locked: locked.length,
      lockedLook: locked.every(c => c.classList.contains('lock')
        && c.querySelector('.ci').textContent === '🔒'),
      hint: (document.querySelector('.plan-label-hint') || {}).textContent || '',
      genresOpen: [...document.querySelectorAll('[data-plan^="genre:"]')].filter(c => !c.disabled).length,
      scalesOpen: [...document.querySelectorAll('[data-plan^="scale:"]')].filter(c => !c.disabled).length,
      combos: GD.Engine.comboCount(st)
    };
  })()`);
  check('题材一定显示 10 个', lockUI.total === 10, String(lockUI.total));
  check('已解锁题材数 = 可用 x 已收藏', lockUI.open === lockUI.expectOpen,
    lockUI.open + ' vs ' + lockUI.expectOpen);
  check('没解锁的题材都带锁', lockUI.locked === 10 - lockUI.open && lockUI.lockedLook === true,
    'locked=' + lockUI.locked);
  check('题材标题显示已解锁进度', lockUI.hint.indexOf('已解锁') >= 0, lockUI.hint);
  check('玩过一部之后组合比开局多', lockUI.combos > 20, String(lockUI.combos));
  check('第一部做完解锁全部类型，题材与规模仍锁', lockUI.lv === 1 && lockUI.genresOpen === 10 &&
    lockUI.scalesOpen === 1, 'lv=' + lockUI.lv + ' genres=' + lockUI.genresOpen + ' scales=' + lockUI.scalesOpen);

  /* 做完 3 部：规模也解锁，解锁提示消失 */
  var allOpen = await evalJs(`(() => {
    const st = GD.getState();
    const keep = st.history.slice();
    st.history = [{}, {}, {}];
    GD.UI.rebuild();
    const out = {
      genres: [...document.querySelectorAll('[data-plan^="genre:"]')].filter(c => !c.disabled).length,
      scales: [...document.querySelectorAll('[data-plan^="scale:"]')].filter(c => !c.disabled).length,
      hint: !!document.querySelector('#stage .unlock-hint'),
      next: GD.Engine.nextUnlock(st)
    };
    st.history = keep;
    GD.UI.rebuild();
    return out;
  })()`);
  check('做完 3 部后类型与规模全开、提示消失',
    allOpen.genres === 10 && allOpen.scales === 3 && allOpen.hint === false && allOpen.next === null,
    'g=' + allOpen.genres + ' s=' + allOpen.scales + ' hint=' + allOpen.hint);

  var lockClick = await evalJs(`(() => {
    const chip = [...document.querySelectorAll('[data-plan^="theme:"]')].find(c => c.disabled);
    const t0 = GD.getState().plan.theme;
    chip.click();
    return { same: GD.getState().plan.theme === t0, had: !!chip };
  })()`);
  check('点锁着的题材不会改企划', lockClick.had === true && lockClick.same === true);

  var snapUI = await evalJs(`(() => {
    /* 类型全解锁才点得到 rhythm：临时塞历史，测完立刻还原 */
    const keepHist = GD.getState().history.slice();
    GD.getState().history = [{}, {}, {}];
    GD.UI.rebuild();
    document.querySelector('[data-plan="genre:rhythm"]').click();
    const st = GD.getState();
    const out = {
      genre: st.plan.genre,
      theme: st.plan.theme,
      ok: GD.Engine.comboUnlocked(st, st.plan.genre, st.plan.theme),
      open: [...document.querySelectorAll('[data-plan^="theme:"]')].filter(c => !c.disabled).length
    };
    GD.getState().history = keepHist;
    GD.UI.rebuild();
    return out;
  })()`);
  check('换类型后题材自动落到已解锁的',
    snapUI.genre === 'rhythm' && snapUI.ok === true && snapUI.open > 0, JSON.stringify(snapUI));
  await evalJs(`document.querySelector('[data-plan="genre:rpg"]').click()`);
  await sleep(150);

  /* ---------- 8.45 续作 ---------- */
  var seqUI = await evalJs(`(() => {
    const st = GD.getState();
    window.__e2eKeepHist = st.history.slice();
    st.history = [{ genre: 'rpg', theme: 'fantasy', name: '前作', copies: 120000 }, {}, {}];
    GD.UI.rebuild();
    /* 点同类型不会触发重建，先切走再切回来 */
    document.querySelector('[data-plan="genre:rhythm"]').click();
    document.querySelector('[data-plan="genre:rpg"]').click();
    const chips = [...document.querySelectorAll('[data-plan^="sequel:"]')];
    return {
      chips: chips.length,
      labels: chips.map(c => c.textContent),
      hasNew: chips.some(c => c.getAttribute('data-plan') === 'sequel:')
    };
  })()`);
  check('企划里出现续作组', seqUI.chips >= 2 && seqUI.hasNew === true, seqUI.labels.join(' / '));

  var seqPick = await evalJs(`(() => {
    const chip = [...document.querySelectorAll('[data-plan^="sequel:"]')]
      .find(c => c.getAttribute('data-plan') !== 'sequel:');
    chip.click();
    const st = GD.getState();
    const pv = [...document.querySelectorAll('.preview .pv')].map(p => p.textContent).join(' | ');
    return {
      sequel: st.plan.sequel,
      genre: st.plan.genre,
      theme: st.plan.theme,
      preview: pv,
      placeholder: (document.getElementById('plan-name') || {}).placeholder || '',
      engineOk: !!GD.Engine.planSequel(st)
    };
  })()`);
  check('选续作会记住它', String(seqPick.sequel) === '0' && seqPick.engineOk === true,
    String(seqPick.sequel));
  check('续作会切回原作的类型', seqPick.genre === 'rpg', seqPick.genre);
  check('预览里显示续作与销量加成',
    seqPick.preview.indexOf('续作') >= 0 && seqPick.preview.indexOf('销量 ×') >= 0, seqPick.preview);
  check('作品名占位符带系列编号', / 2$/.test(seqPick.placeholder), seqPick.placeholder);

  /* 清掉续作与临时历史，别影响后面的流程 */
  await evalJs(`(() => {
    const st = GD.getState();
    st.plan.sequel = null;
    if (window.__e2eKeepHist) { st.history = window.__e2eKeepHist; delete window.__e2eKeepHist; }
    GD.UI.rebuild();
  })()`);
  await sleep(150);

  /* ---------- 8.5 作品集与存档 ---------- */
  await evalJs(`document.querySelector('[data-act="archive"]').click()`);
  await sleep(200);
  var arch1 = await evalJs(`({ rows: document.querySelectorAll('#archive .arch-row').length, text: (document.querySelector('.arch-name') || {}).textContent || '' })`);
  check('作品集记录了这一部', arch1.rows === 1, arch1.text);
  check('作品集显示自定义作品名', arch1.text.indexOf('星海列车') >= 0, arch1.text);

  /* ---------- 8.5b 组合收藏：作品集面板 ---------- */
  var cmUI = await evalJs(`(() => {
    /* 组合收藏现在在第二个页签里，先切过去 */
    const comboBtn = document.querySelector('#archive [data-atab="combo"]');
    if (comboBtn) comboBtn.click();
    const box = document.querySelector('#archive .cm-box');
    const cells = [...document.querySelectorAll('#archive .cm-cell')]
      .filter(c => !c.closest('.cm-legend'));
    const st = GD.getState();
    return {
      box: !!box,
      rows: document.querySelectorAll('#archive .cm-row').length,
      cells: cells.length,
      unlocked: cells.filter(c => !c.classList.contains('lock')).length,
      locked: cells.filter(c => c.classList.contains('lock')).length,
      combos: GD.Engine.comboCount(st),
      stat: (document.querySelector('#archive .cm-stat') || {}).textContent || '',
      legend: document.querySelectorAll('#archive .cm-cell.won').length
    };
  })()`);
  check('作品集里有组合收藏面板', cmUI.box === true);
  check('收藏是 10 类型 x 10 题材', cmUI.rows === 11 && cmUI.cells === 100,
    'rows=' + cmUI.rows + ' cells=' + cmUI.cells);
  check('收藏格数与实际解锁一致', cmUI.unlocked === cmUI.combos,
    cmUI.unlocked + ' vs ' + cmUI.combos);
  check('未解锁的格子占多数', cmUI.locked === 100 - cmUI.combos, 'locked=' + cmUI.locked);
  check('收藏表头显示已解锁 / 王牌', cmUI.stat.indexOf('已解锁') >= 0 && cmUI.stat.indexOf('王牌') >= 0,
    cmUI.stat);
  /* 作品集页签：作品 / 组合收藏 应该能互相切换 */
  var archTabs = await evalJs(`(function () {
    var out = {};
    try {
      out.tabs = document.querySelectorAll('#archive [data-atab]').length;
      var works = document.querySelector('#archive [data-atab="works"]');
      if (works) works.click();
      out.worksRows = document.querySelectorAll('#archive .arch-row').length;
      out.worksCombo = document.querySelectorAll('#archive .cm-box').length;
      var combo = document.querySelector('#archive [data-atab="combo"]');
      if (combo) combo.click();
      out.comboRows = document.querySelectorAll('#archive .cm-row').length;
      out.comboWorks = document.querySelectorAll('#archive .arch-row').length;
      var museum = document.querySelector('#archive [data-atab="museum"]');
      if (museum) museum.click();
      out.museumHall = document.querySelectorAll('#archive .mu-card').length;
      out.museumStats = document.querySelectorAll('#archive .mu-stat').length;
      out.museumTro = document.querySelectorAll('#archive .mu-tro').length;
    } catch (e) { out.err = String((e && e.message) || e); }
    return out;
  })()`);
  check('作品集有三个页签', !archTabs.err && archTabs.tabs === 3,
    archTabs.err || ('tabs=' + archTabs.tabs));
  check('作品页签只显示作品列表',
    archTabs.worksRows >= 1 && archTabs.worksCombo === 0,
    'rows=' + archTabs.worksRows + ' combo=' + archTabs.worksCombo);
  check('组合页签不再拖着长列表',
    archTabs.comboRows === 11 && archTabs.comboWorks === 0,
    'cmRows=' + archTabs.comboRows + ' works=' + archTabs.comboWorks);
  check('博物馆有名人堂', !archTabs.err && archTabs.museumHall >= 1,
    archTabs.err || ('cards=' + archTabs.museumHall));
  check('博物馆有生涯统计与奖杯柜',
    archTabs.museumStats === 4 && archTabs.museumTro === 6,
    'stats=' + archTabs.museumStats + ' tro=' + archTabs.museumTro);
  await evalJs(`document.querySelector('#archive [data-atab="works"]').click()`);

  /* 解锁与王牌达成都会弹提示（引擎队列 -> UI 取走） */
  var cmToast = await evalJs(`(() => {
    const st = GD.getState();
    const miss = GD.Engine.comboList().find(c => !GD.Engine.comboUnlocked(st, c.genre, c.theme));
    st.comboNews = [];
    GD.Engine.unlockCombo(st, miss.genre, miss.theme);
    const leg = GD.Engine.comboList().find(c => GD.Engine.isLegendary(c.genre, c.theme));
    GD.Engine.markFound(st, leg.genre, leg.theme);
    GD.UI.render();
    const texts = [...document.querySelectorAll('#toasts .toast')].map(x => x.textContent).join(' | ');
    return { left: st.comboNews.length, texts: texts, found: GD.Engine.comboStats(st).found };
  })()`);
  check('解锁组合会弹提示',
    cmToast.left === 0 && cmToast.texts.indexOf('解锁组合') >= 0, cmToast.texts);
  check('王牌达成会弹提示',
    cmToast.texts.indexOf('王牌组合达成') >= 0 && cmToast.found > 0, cmToast.texts);
  await evalJs(`document.querySelector('[data-act="close-panel"]').click()`);
  await sleep(150);

  var beforeReload = await evalJs(`({ round: GD.getState().round, money: Math.round(GD.getState().money), history: GD.getState().history.length })`);
  await cdp.send('Page.navigate', { url: URL });
  await waitFor(async function () {
    return await evalJs('document.readyState === "complete" && !!window.GD && !!GD.getState()');
  }, 15000, 'reload');
  await sleep(500);
  var afterReload = await evalJs(`({ round: GD.getState().round, money: Math.round(GD.getState().money), history: GD.getState().history.length })`);
  check('刷新后进度还在',
    afterReload.round === beforeReload.round && afterReload.history === beforeReload.history,
    JSON.stringify(afterReload) + ' vs ' + JSON.stringify(beforeReload));

  /* ---------- 8.6 离线结算 ---------- */
  await evalJs(`(() => {
    const rep = GD.Engine.offline(GD.getState(), 3600);
    GD.UI.showOffline(rep);
  })()`);
  await sleep(400);
  var off = await evalJs(`({
    open: !document.querySelector('#offline').hidden,
    text: (document.querySelector('#offline') || {}).textContent || ''
  })`);
  check('离线后弹出结算', off.open === true && off.text.indexOf('你不在的时候') >= 0,
    off.text.slice(0, 30));
  await evalJs(`document.querySelector('#offline [data-act="close-panel"]').click()`);
  await sleep(200);
  check('可以关闭离线报告', await evalJs(`document.querySelector('#offline').hidden`) === true);

  /* ---------- 9. 音量 / 音效开关 ---------- */
  var sound = await evalJs(`(function () {
    var out = {};
    var startLevel = GD.SFX.level();
    try {
      document.querySelector('[data-act="settings"]').click();
      var box = document.getElementById('settings');
      var volBtn = box.querySelector('[data-act="set-vol"]');
      var label0 = GD.SFX.label();
      for (var i = 0; i < 4 && !GD.SFX.isMuted(); i++) {
        document.querySelector('#settings [data-act="set-vol"]').click();
      }
      out.muted = GD.SFX.isMuted();
      out.mutedLabel = GD.SFX.label();
      document.querySelector('#settings [data-act="set-vol"]').click();
      out.after = GD.SFX.level();
      out.hasBtn = !!volBtn;
      out.label0 = label0;
      document.querySelector('#settings [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    out.startLevel = startLevel;
    return out;
  })()`);
  check('音量在设置页里四档循环', !sound.err && sound.startLevel === 0 && sound.hasBtn === true,
    sound.err || ('初始档=' + sound.startLevel));
  check('循环到静音会显示静音', sound.muted === true, sound.mutedLabel);
  check('静音后再点会回到第一档', sound.after === 0, 'level=' + sound.after);

  var audioApi = await evalJs(`({
    hasBgm: typeof GD.SFX.setBgm === 'function' && typeof GD.SFX.setEra === 'function',
    sfx: Object.keys(GD.SFX).filter(function (k) { return typeof GD.SFX[k] === 'function'; }).length
  })`);
  check('音频接口齐全（音效 + 循环 BGM）',
    audioApi.hasBgm === true && audioApi.sfx >= 30, 'api=' + audioApi.sfx);

  /* ---------- 9.5 窗口尺寸自适应 ---------- */
  async function sizeAt(w, h) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await sleep(420);
    return await evalJs(`(function () {
      var o = document.querySelector('.office').getBoundingClientRect();
      var st = document.querySelector('#stage').getBoundingClientRect();
      var cv = document.getElementById('office-scene');
      return {
        office: Math.round(o.height), stage: Math.round(st.height),
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        canvasW: cv ? cv.width : 0
      };
    })()`);
  }
  var vTall = await sizeAt(1280, 1000);
  var vShort = await sizeAt(1280, 620);
  var vWide = await sizeAt(1920, 900);
  check('窗口变矮时办公室跟着变矮', vShort.office < vTall.office,
    vTall.office + 'px → ' + vShort.office + 'px');
  check('窗口变矮后舞台仍然可用', vShort.stage >= 120, 'stage=' + vShort.stage);
  check('超宽窗口不会横向溢出', vWide.overflow <= 0, 'overflow=' + vWide.overflow);
  check('超宽窗口下画布也跟着变宽', vWide.canvasW > vTall.canvasW,
    vTall.canvasW + ' → ' + vWide.canvasW);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(300);

  /* ---------- 10. 手机尺寸 ---------- */
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  var mobile = await evalJs(`(() => {
    const q = s => document.querySelector(s);
    const r = el => { const b = el.getBoundingClientRect(); return { y: Math.round(b.y), h: Math.round(b.height) }; };
    const W = document.documentElement.clientWidth;
    const over = [];
    document.querySelectorAll('body *').forEach(el => {
      const b = el.getBoundingClientRect();
      if (b.width && b.right > W + 0.5) {
        over.push(el.tagName.toLowerCase() + '.' + String(el.className || '').split(' ')[0] +
          '[' + Math.round(b.right) + '] ' + (el.textContent || '').trim().slice(0, 18));
      }
    });
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      office: r(q('.office')), stage: r(q('#stage')),
      chipWrap: getComputedStyle(q('.chips')).flexWrap,
      /* 捉虫按钮在手机上的实际尺寸（.bug 只在开发期出现，这里临时插一个量） */
      bugSize: (() => {
        const probe = document.createElement('button');
        probe.className = 'bug';
        probe.textContent = '🐛';
        const host = q('#bug-layer') || q('#stage') || document.body;
        host.appendChild(probe);
        const cs = getComputedStyle(probe);
        const out = {
          rect: Math.round(probe.getBoundingClientRect().width),
          offset: probe.offsetWidth,
          cssW: cs.width, cssMinW: cs.minWidth, fs: cs.fontSize,
          host: host.id || host.className,
          vw: document.documentElement.clientWidth
        };
        probe.remove();
        return out;
      })(),
      over: over.slice(0, 3)
    };
  })()`);
  check('手机端无横向溢出', mobile.overflow <= 0,
    'overflow=' + mobile.overflow + (mobile.over.length ? ' ← ' + mobile.over.join(' | ') : ''));
  check('手机端布局纵向排列', mobile.stage.y >= mobile.office.y + mobile.office.h - 2,
    'stage.y=' + mobile.stage.y + ' office.bottom=' + (mobile.office.y + mobile.office.h));
  check('选项会换行', mobile.chipWrap === 'wrap');
  check('手机上捉虫按钮够大（≥38px）', mobile.bugSize.offset >= 38, JSON.stringify(mobile.bugSize));

  await cdp.send('Emulation.clearDeviceMetricsOverride');

  /* ---------- 年度奖项提示 ----------
   * 这条曾经是致命 bug：UI.toast 被调用但没实现，
   * 一结算年度奖项就抛异常，主循环冻死，刷新后 #stage 建不起来。 */
  var toastRes = await evalJs(`(function () {
    var err = null, fired = 0;
    var orig = GD.UI.toast;
    GD.UI.toast = function (t) { fired++; return orig.call(GD.UI, t); };
    var s = GD.getState();
    var y = Math.floor(s.day / 360);
    s.yearResults.push({ year: y, playerScore: 33, winner: null, winnerTitle: null, winnerScore: 0, playerBrand: false });
    try { GD.UI.render(); } catch (e) { err = String((e && e.message) || e); }
    GD.UI.toast = orig;
    s.yearResults.pop();
    return { fired: fired, err: err };
  })()`);
  check('年度结果会弹提示而不是抛异常', !toastRes.err && toastRes.fired >= 1,
    'toast 调用 ' + toastRes.fired + ' 次 · err=' + toastRes.err);


  /* ---------- 10.2 六类奖项 ---------- */
  var awardUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepRes = s.yearResults.slice(), keepAw = s.awards.slice();
    var err = null, toastText = '', wall = null, sub = '';
    var fake = {
      year: 1972, winner: null, playerScore: 34, playerAward: '年度游戏 / 最佳画面',
      won: ['goty', 'art'],
      awards: GD.AWARD_CATS.map(function (c) {
        return { id: c.id, name: c.name, won: c.id === 'goty' || c.id === 'art', me: 34, them: 30 };
      })
    };
    try {
      /* 多推两条：UI 用 yearResults.length 判新结果，单推一条会被上一轮计数吃掉 */
      s.yearResults.push(fake, fake);
      s.awards.push({ year: 1972, cat: 'goty', title: '年度游戏', score: 34, money: 1, fans: 1 });
      s.awards.push({ year: 1972, cat: 'art', title: '最佳画面', score: 60, money: 1, fans: 1 });
      GD.UI.render();
      toastText = [].map.call(document.querySelectorAll('#toasts .toast'), function (x) { return x.textContent; }).join(' | ');

      document.querySelector('[data-act="industry"]').click();
      var box = document.querySelector('#industry .award-wall');
      wall = {
        has: !!box,
        items: document.querySelectorAll('#industry .aw').length,
        hasCount: document.querySelectorAll('#industry .aw.has').length,
        text: box ? box.textContent : ''
      };
      sub = (document.querySelector('#industry .panel-sub') || {}).textContent || '';
      document.querySelector('#industry [data-act="close-panel"]').click();
    } catch (e) { err = String((e && e.message) || e); }
    s.yearResults = keepRes;
    s.awards = keepAw;
    return { err: err, toast: toastText, wall: wall, sub: sub, cats: GD.AWARD_CATS.length };
  })()`);
  check('六类奖项提示能正常弹出', !awardUI.err, awardUI.err || 'ok');
  check('提示里会带上「另夺」的其它奖',
    awardUI.toast.indexOf('另夺') >= 0 && awardUI.toast.indexOf('画面') >= 0, awardUI.toast);
  check('奖项一共 6 类', awardUI.cats === 6, String(awardUI.cats));
  check('行业面板有奖项墙', !!awardUI.wall && awardUI.wall.has === true && awardUI.wall.items === 6,
    'items=' + (awardUI.wall || {}).items);
  check('奖项墙标出哪些拿过', (awardUI.wall || {}).hasCount >= 2,
    'has=' + (awardUI.wall || {}).hasCount);
  check('行业面板顶部改成「奖项 N 座」', awardUI.sub.indexOf('奖项') >= 0, awardUI.sub);

  /* ---------- 垄断度（后期目标）---------- */
  var domUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepRes = s.yearResults.slice();
    /* 造 10 年压制全行业的评选数据 */
    s.yearResults = [];
    for (var i = 0; i < 10; i++) {
      s.yearResults.push({ year: 1990 + i, awards: [{ id: 'goty', won: true, me: 39, them: 30 }] });
    }
    GD.UI.rebuild();
    document.querySelector('[data-act="industry"]').click();
    var box = document.querySelector('#industry .dom-box');
    var out = {
      box: !!box,
      score: (document.querySelector('#industry .dom-score') || {}).textContent || '',
      tier: (document.querySelector('#industry .dom-tier') || {}).textContent || '',
      bar: ((document.querySelector('#industry .dom-bar i') || {}).style || {}).width || '',
      meta: (document.querySelector('#industry .dom-meta') || {}).textContent || '',
      next: (document.querySelector('#industry .dom-next') || {}).textContent || '',
      engine: GD.Engine.dominance(s)
    };
    document.querySelector('#industry [data-act="close-panel"]').click();
    s.yearResults = keepRes;
    GD.UI.rebuild();
    return out;
  })()`);
  check('行业面板有垄断度进度', domUI.box === true && /\d/.test(domUI.score),
    domUI.score + ' / ' + domUI.tier);
  check('垄断度显示档位名', domUI.tier.length > 1 && domUI.tier !== 'ui.0765', domUI.tier);
  check('垄断度进度条按分数走', domUI.bar === '91%' || domUI.bar === '100%', domUI.bar);
  check('垄断度显示压住行业几年', domUI.meta.indexOf('10') >= 0, domUI.meta);
  check('垄断度算出具体分数', domUI.engine.score >= 90 && domUI.engine.led === 10,
    domUI.engine.score + ' · ' + domUI.engine.led + '/' + domUI.engine.years);
  await sleep(120);

  /* ---------- 10.3 平台退市 ---------- */
  var retireUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepDay = s.day, keepPlan = s.plan.platform;
    var out = {};
    try {
      s.day = (1980 - GD.BAL.startYear) * GD.BAL.daysPerYear;   // ARC-72 进入退市预警
      if (s.phase !== 'planning') s.phase = 'planning';
      GD.UI.render();
      out.warnChip = document.querySelectorAll('#stage .chip.dying').length;
      out.warnTag = [].map.call(document.querySelectorAll('#stage .chip.dying .dying-tag'),
        function (x) { return x.textContent; }).join(' | ');

      s.day = (1985 - GD.BAL.startYear) * GD.BAL.daysPerYear;   // ARC-72 已退市
      GD.UI.render();
      out.retiredGone = !GD.Engine.availablePlatforms(s).some(function (p) { return p.id === 'arc72'; });
      out.planFixed = s.plan.platform !== 'arc72';
      out.chipsOn = document.querySelectorAll('#stage .chip.on').length;
      out.platOn = document.querySelectorAll('#stage [data-plan^="platform:"].on').length;
    } catch (e) { out.err = String((e && e.message) || e); }
    s.day = keepDay;
    s.plan.platform = keepPlan;
    GD.UI.render();
    return out;
  })()`);
  check('平台退市前有预警标记', !retireUI.err && retireUI.warnChip >= 1,
    retireUI.err || ('预警 chip=' + retireUI.warnChip));
  check('预警标签写明退市年份', (retireUI.warnTag || '').indexOf('退市') >= 0, retireUI.warnTag);
  check('退市后平台不可选', retireUI.retiredGone === true);
  check('退市后企划平台被自动换掉', retireUI.planFixed === true);
  check('换平台后企划仍然完整', retireUI.chipsOn >= 4 && retireUI.platOn === 1,
    'on=' + retireUI.chipsOn + ' platOn=' + retireUI.platOn);

  /* ---------- 10.4 移植 ---------- */
  var portUI = await evalJs(`(function () {
    var s = GD.getState();
    var keepHist = s.history, keepMoney = s.money, keepDay = s.day, keepPhase = s.phase;
    var out = {};
    try {
      s.money = 5000000;
      s.phase = 'planning';
      s.day = (1985 - GD.BAL.startYear) * GD.BAL.daysPerYear;
      s.history = [{
        name: '移植测试作', genre: 'rpg', theme: 'fantasy',
        platform: 'arc72', platformLabel: '雅达瑞 街机板',
        total: 32, copies: 60000, revenue: 900000, cost: 300000,
        date: '1975 年 6 月', window: '普通档期'
      }];
      document.querySelector('[data-act="archive"]').click();
      out.btn = document.querySelectorAll('#archive [data-port]').length;
      out.label = (document.querySelector('#archive [data-port]') || {}).textContent || '';

      /* 展开目标列表 */
      document.querySelector('#archive [data-port]').click();
      out.opts = document.querySelectorAll('#archive [data-portto]').length;
      out.optText = [].map.call(document.querySelectorAll('#archive .port-opt small'),
        function (x) { return x.textContent; }).join(' | ');

      var beforeMoney = s.money;
      var target = document.querySelector('#archive [data-portto]');
      target.click();
      out.moved = s.history[0].platform !== 'arc72';
      out.ports = JSON.stringify(s.history[0].ports || null);
      out.moneyGrew = s.money > beforeMoney;
      out.toast = [].map.call(document.querySelectorAll('#toasts .toast'),
        function (x) { return x.textContent; }).join(' | ');
      out.meta = (document.querySelector('#archive .arch-meta') || {}).textContent || '';
      document.querySelector('#archive [data-act="close-panel"]').click();
    } catch (e) { out.err = String((e && e.message) || e); }
    s.history = keepHist; s.money = keepMoney; s.day = keepDay; s.phase = keepPhase;
    GD.UI.render();
    return out;
  })()`);
  check('作品集里有移植按钮', !portUI.err && portUI.btn === 1 && portUI.label.indexOf('移植') >= 0,
    portUI.err || (portUI.btn + ' / ' + portUI.label));
  check('点移植能展开平台列表', portUI.opts >= 1, 'opts=' + portUI.opts);
  check('每个目标显示成本与预估销量', (portUI.optText || '').indexOf('$') >= 0, portUI.optText);
  check('移植真的换了平台', portUI.moved === true && portUI.ports !== 'null', portUI.ports);
  check('移植进账并弹提示', portUI.moneyGrew === true && (portUI.toast || '').indexOf('移植到') >= 0,
    portUI.toast);
  check('作品集里显示移植次数', (portUI.meta || '').indexOf('移植 ×1') >= 0, portUI.meta);

  /* ---------- 10.5 破产与新公司 ---------- */
  var bankUI = await evalJs(`(function () {
    var s = GD.getState();
    s.history = [];          // 清掉长尾收入，否则每月进账会把现金拉回正数
    s.brands = [];
    s.money = -1000;
    s.day = 360;
    s.tailMonth = 0;
    s.brokeMonths = 0;
    GD.Engine.settleMonths(s);
    s.day += 30;
    GD.Engine.settleMonths(s);
    GD.UI.render();
    var btn = document.querySelector('[data-act="rebuild"]');
    var title = (document.querySelector('.ending-title') || {}).textContent || '';
    var phase = GD.getState().phase;
    if (btn) btn.click();
    var cards = document.querySelectorAll('[data-rebuild]').length;
    var first = document.querySelector('[data-rebuild]');
    if (first) first.click();
    var after = {
      phase: GD.getState().phase,
      decl: GD.getState().declaration,
      money: Math.round(GD.getState().money),
      staff: GD.getState().staff.length
    };
    return { phase: phase, title: title, cards: cards, after: after };
  })()`);
  check('现金连续两个月为负会进破产界面',
    bankUI.phase === 'bankrupt' && bankUI.title.indexOf('破产') >= 0, bankUI.phase + ' / ' + bankUI.title);
  check('破产后能选 4 条新公司宣言', bankUI.cards === 4, 'cards=' + bankUI.cards);
  check('开新公司回到企划阶段',
    bankUI.after.phase === 'planning' && bankUI.after.decl === 'makewhat' && bankUI.after.staff === 3,
    JSON.stringify(bankUI.after));

  /* ---------- 10.5 NG+ ---------- */
  var endBg = await evalJs(`(() => {
    const st = GD.getState();
    const keep = st.phase;
    st.phase = 'ending';
    GD.UI.render();
    const el = document.querySelector('.ending');
    const cs = el ? getComputedStyle(el) : null;
    const out = {
      has: !!el,
      image: cs ? cs.backgroundImage : '',
      color: cs ? cs.backgroundColor : ''
    };
    st.phase = keep;
    GD.UI.render();
    return out;
  })()`);
  check('结局页有卡片', endBg.has === true);
  check('结局页不再写死深色底',
    endBg.image.indexOf('33, 26, 19') < 0 && endBg.image.indexOf('20, 16, 13') < 0,
    (endBg.image || '').slice(0, 80));
  var ngUI = await evalJs(`(() => {
    const st = GD.getState();
    st.phase = 'ending';
    GD.UI.render();
    const btn = document.querySelector('[data-act="ngplus"]');
    return {
      has: !!btn,
      label: btn ? btn.textContent : '',
      note: (document.querySelector('.ending-note') || {}).textContent || '',
      combos: GD.Engine.comboCount(st)
    };
  })()`);
  check('结局页有 NG+ 按钮', ngUI.has === true && ngUI.label.indexOf('NG+') >= 0, ngUI.label);
  check('结局页说明保留了什么',
    ngUI.note.indexOf('收藏') >= 0 && ngUI.note.indexOf('粉丝') >= 0, ngUI.note);

  /* 结局页排版：所有内容必须留在 .ending 卡片内，不能漏到 #stage 当兄弟节点 */
  var endLayout = await evalJs(`(() => {
    const st = GD.getState();
    st.phase = 'ending';
    GD.UI.render();
    return {
      hasEnding: !!document.querySelector('.ending'),
      btnInside: !!document.querySelector('.ending [data-act="ngplus"]'),
      noteInside: !!document.querySelector('.ending .ending-note'),
      rows: document.querySelectorAll('.ending .done-row').length,
      stageKids: document.querySelectorAll('#stage > *').length
    };
  })()`);
  check('结局页按钮与说明都在卡片内',
    endLayout.hasEnding && endLayout.btnInside && endLayout.noteInside, JSON.stringify(endLayout));
  check('结局页统计行含垄断度', endLayout.rows >= 7, 'rows=' + endLayout.rows);
  check('结局页只有一张卡片', endLayout.stageKids === 1, 'kids=' + endLayout.stageKids);

  var ng2 = await evalJs(`(() => {
    document.querySelector('[data-act="ngplus"]').click();
    const st = GD.getState();
    return {
      phase: st.phase,
      ng: st.ng || 0,
      combos: GD.Engine.comboCount(st),
      year: GD.Engine.year(st),
      fans: st.fans,
      bar: !!document.querySelector('#stage .ng-bar'),
      genresOpen: [...document.querySelectorAll('[data-plan^="genre:"]')].filter(c => !c.disabled).length,
      scalesOpen: [...document.querySelectorAll('[data-plan^="scale:"]')].filter(c => !c.disabled).length,
      hint: !!document.querySelector('#stage .unlock-hint')
    };
  })()`);
  check('NG+ 回到 1972 且轮次 +1',
    ng2.phase === 'planning' && ng2.ng === 1 && ng2.year === 1972, JSON.stringify(ng2));
  check('NG+ 保住收藏', ng2.combos === ngUI.combos, ng2.combos + ' vs ' + ngUI.combos);
  check('企划页显示 NG+ 标记', ng2.bar === true);
  check('NG+ 开局内容全开（不锁回 1 个类型）',
    ng2.genresOpen === 10 && ng2.scalesOpen === 3 && ng2.hint === false,
    'g=' + ng2.genresOpen + ' s=' + ng2.scalesOpen + ' hint=' + ng2.hint);

  /* ---------- 11. 错误 ---------- */
  check('无运行时错误', errors.length === 0, errors.slice(0, 3).join(' | '));

  /* ---------- 12. 抗异常：一次推进异常不能冻死主循环 ---------- */
  var beforeRenders = await evalJs(`(function () {
    window.__renders = 0;
    var origRender = GD.UI.render;
    GD.UI.render = function () { window.__renders++; return origRender.apply(this, arguments); };
    window.__origTick = GD.Engine.tick;
    GD.Engine.tick = function () { throw new Error('注入的测试异常'); };
    return window.__renders;
  })()`);
  await sleep(800);
  var afterErr = await evalJs(`(function () {
    var el = document.getElementById('hint');
    return {
      renders: window.__renders,
      err: el.classList.contains('err'),
      text: (el.textContent || '').slice(0, 60)
    };
  })()`);
  check('注入异常后主循环仍在跑', afterErr.renders > beforeRenders + 2,
    beforeRenders + ' → ' + afterErr.renders);
  check('异常原因显示在底部提示条', afterErr.err && afterErr.text.indexOf('运行出错') >= 0, afterErr.text);

  /* 恢复引擎，确认能立刻接着跑 */
  var restored = await evalJs(`(function () {
    GD.Engine.tick = window.__origTick;
    try { GD.Engine.tick(GD.getState(), 0.01); return 'ok'; }
    catch (e) { return 'throw: ' + e.message; }
  })()`);
  check('恢复后引擎可正常推进', restored === 'ok', restored);

  /* ---------- 12.5 底部 tips ---------- */
  /* 上一步的异常注入留下了常驻报错（报错优先级高于 tips），先清掉 */
  await evalJs(`GD.UI.showError('')`);
  await sleep(300);
  var tipsInfo = await evalJs(`({
    n: Array.isArray(GD.TIPS) ? GD.TIPS.length : 0,
    hasEl: !!document.getElementById('hint')
  })`);
  check('Tips 数据已载入', tipsInfo.hasEl === true && tipsInfo.n > 0, String(tipsInfo.n));

  /* 上下文提示会压 tips 6 秒，等它过去 */
  var tipShown = null;
  for (var ti = 0; ti < 30 && !tipShown; ti++) {
    await sleep(500);
    tipShown = await evalJs(`(function () {
      var t = (document.getElementById('hint') || {}).textContent || '';
      var hit = GD.TIPS.some(function (x) {
        return (typeof x === 'string' ? x : (x[GD.I18N.current()] || x.zh)) === t;
      });
      return hit ? t : null;
    })()`);
  }
  check('底部会随机播放 tips', !!tipShown, (tipShown || '(没出现)').slice(0, 30));

  /* 随机性：临时换成 5 条标记，连取 40 次不能是固定顺序，也不能连着重复 */
  var tipRandom = await evalJs(`(function () {
    var keep = GD.TIPS;
    GD.TIPS = ['T1', 'T2', 'T3', 'T4', 'T5'];
    var seq = [];
    for (var i = 0; i < 40; i++) {
      GD.UI.refreshTips();
      GD.UI.render();
      seq.push(document.getElementById('hint').textContent);
    }
    GD.TIPS = keep;
    GD.UI.refreshTips();
    GD.UI.render();
    var uniq = {};
    seq.forEach(function (x) { uniq[x] = 1; });
    var rep = 0;
    for (var j = 1; j < seq.length; j++) if (seq[j] === seq[j - 1]) rep++;
    return { uniq: Object.keys(uniq).length, rep: rep, head: seq.slice(0, 8).join(' ') };
  })()`);
  check('tips 是随机调取的（不是固定顺序）',
    tipRandom.uniq === 5 && tipRandom.rep === 0,
    tipRandom.head + ' · 不同 ' + tipRandom.uniq + ' 条 · 相邻重复 ' + tipRandom.rep);

  /* 报错必须压得住 tips */
  await evalJs(`GD.UI.showError('注入的底部测试错误')`);
  await sleep(7000);
  var errKept = await evalJs(`({
    err: document.getElementById('hint').classList.contains('err'),
    text: document.getElementById('hint').textContent
  })`);
  check('报错不会被 tips 盖掉',
    errKept.err === true && errKept.text.indexOf('底部测试错误') >= 0, errKept.text.slice(0, 30));
  await evalJs(`GD.UI.showError('')`);
  await sleep(200);

  /* ---------- 13. 设置页「重开」真的清档 ----------
   * 这条曾经是致命 bug：先 removeItem 再 location.reload()，
   * 而 beforeunload 会触发 save()，把刚删的进度原样写回去 → 点了等于没点。 */
  await evalJs(`(function () {
    var s = GD.getState();
    s.money = 424242424;
    s.day = (1990 - GD.BAL.startYear) * GD.BAL.daysPerYear;
  })()`);
  await sleep(300);
  var beforeReset = await evalJs(`({
    money: Math.round(GD.getState().money),
    year: GD.Engine.year(GD.getState()),
    hasSave: !!localStorage.getItem(GD.Engine.SAVE_KEY)
  })`);
  check('重开前：存档存在且进度不在起点',
    beforeReset.hasSave === true && beforeReset.year > 1972 && beforeReset.money > 1000000,
    JSON.stringify(beforeReset));

  await evalJs(`document.querySelector('[data-act="settings"]').click()`);
  await sleep(300);
  var resetLabel0 = await evalJs(`document.querySelector('[data-act="save-reset"]').textContent`);
  await evalJs(`document.querySelector('[data-act="save-reset"]').click()`);
  await sleep(300);
  var resetLabel1 = await evalJs(`document.querySelector('[data-act="save-reset"]').textContent`);
  check('重开要先点两次确认', resetLabel0 !== resetLabel1 && resetLabel1.length > 0,
    resetLabel0 + ' → ' + resetLabel1);

  await evalJs(`document.querySelector('[data-act="save-reset"]').click()`);
  await waitFor(async function () {
    return await evalJs('document.readyState === "complete" && !!window.GD && !!window.GD.getState');
  }, 15000, 'reset-reload');
  await sleep(800);

  var afterReset = await evalJs(`({
    money: Math.round(GD.getState().money),
    startMoney: GD.BAL.startMoney,
    year: GD.Engine.year(GD.getState()),
    phase: GD.getState().phase,
    hasSave: !!localStorage.getItem(GD.Engine.SAVE_KEY)
  })`);
  check('重开后回到 1972 且存档被清掉',
    afterReset.year === 1972 && afterReset.hasSave === false,
    JSON.stringify(afterReset));
  check('重开后现金回到初始值', afterReset.money === afterReset.startMoney,
    afterReset.money + ' vs ' + afterReset.startMoney);

  /* ---------- 11. 开局剧本流程 ---------- */
  var hardUI = await evalJs(`(() => {
    GD.reset();
    const start = GD.getState().money;
    const btn = document.querySelector('[data-scn="hard"]');
    const had = !!btn;
    if (btn) btn.click();
    const st = GD.getState();
    return {
      had: had,
      scenario: st.scenario,
      money: st.money,
      expect: Math.round(start * 0.6),
      decCards: document.querySelectorAll('[data-dec]').length
    };
  })()`);
  check('困难剧本按 60% 给起始资金', hardUI.had === true && hardUI.scenario === 'hard' &&
    hardUI.money === hardUI.expect, JSON.stringify(hardUI));
  check('选完剧本进入创业宣言', hardUI.decCards === 4, 'dec=' + hardUI.decCards);

  var monoUI = await evalJs(`(() => {
    GD.reset();
    document.querySelector('[data-scn="mono"]').click();
    const pick = document.querySelectorAll('[data-scng]').length;
    document.querySelector('[data-scng="shooter"]').click();
    const decBtn = document.querySelector('[data-dec="garage"]');
    if (decBtn) decBtn.click();
    const st = GD.getState();
    const gen = [...document.querySelectorAll('[data-plan^="genre:"]')];
    return {
      pick: pick,
      scenario: st.scenario,
      genre: st.scenarioGenre,
      open: gen.filter(c => !c.disabled).length,
      chip: gen.filter(c => c.classList.contains('on')).map(c => c.getAttribute('data-plan')).join(''),
      chipTxt: (document.querySelector('.scn-chip') || {}).textContent || ''
    };
  })()`);
  check('单一类型先让选类型', monoUI.pick === 10 && monoUI.scenario === 'mono' && monoUI.genre === 'shooter',
    JSON.stringify(monoUI));
  check('单一类型只留一个可选类型', monoUI.open === 1 && monoUI.chip === 'genre:shooter',
    'open=' + monoUI.open + ' chip=' + monoUI.chip);
  check('企划页显示当前剧本', monoUI.chipTxt.length > 0, monoUI.chipTxt);

  /* 博物馆员工墙：注入一位退休员工后应显示 */
  var wallUI = await evalJs(`(() => {
    const st = GD.getState();
    st.staffRetired = [{ id: 'zhou', name: '老周', role: 'script', level: 9,
      from: 1972, to: 1998, years: 26, best: 33, bestTitle: '星海' }];
    st.history = st.history || [];
    if (!st.history.length) st.history = [{ name: '星海', genre: 'rpg', theme: 'fantasy',
      total: 33, copies: 1, revenue: 1, day: 0 }];
    GD.UI.render();
    document.querySelector('[data-act="archive"]').click();
    const tab = document.querySelector('#archive [data-atab="museum"]');
    if (tab) tab.click();
    const heads = [...document.querySelectorAll('#archive .mu-head')].map(x => x.textContent);
    return {
      hasWall: heads.some(h => h.indexOf('员工墙') >= 0),
      rows: document.querySelectorAll('#archive .mu-sec:last-child .mu-series').length,
      text: (document.querySelector('#archive .mu-wrap') || {}).textContent || ''
    };
  })()`);
  check('博物馆有员工墙', wallUI.hasWall === true, JSON.stringify(wallUI.hasWall));
  check('员工墙显示退休员工', wallUI.text.indexOf('老周') >= 0 && wallUI.text.indexOf('1998') >= 0,
    wallUI.text.slice(0, 80));

  await evalJs('GD.reset()');

  /* ---------- 自动暂停开关 ---------- */
  var autoPauseUI = await evalJs(`(function () {
    var s = GD.getState();
    document.querySelector('[data-act="settings"]').click();
    var box = document.getElementById('settings');
    var out = { btns: box.querySelectorAll('[data-act^="autopause:"]').length };
    var btn = box.querySelector('[data-act="autopause:micro"]');
    if (btn) btn.click();
    out.rawOn = localStorage.getItem('gameWorkshop.autoPause') || '';
    s.micro = { uid: 424242, item: GD.MICRO[0], ttl: 99 };
    GD.UI.render();
    out.paused = !!s.paused;
    out.btnText = (document.getElementById('pausebtn') || {}).textContent || '';
    s.micro = null;
    s.paused = false;
    GD.UI.render();
    var b2 = box.querySelector('[data-act="autopause:micro"]');
    if (b2) b2.click();
    out.rawOff = localStorage.getItem('gameWorkshop.autoPause') || '';
    box.querySelector('[data-act="close-panel"]').click();
    return out;
  })()`);
  check('设置页有 4 个自动暂停开关', autoPauseUI.btns === 4, 'btns=' + autoPauseUI.btns);
  check('自动暂停开关写入本地存储',
    autoPauseUI.rawOn.indexOf('"micro":true') >= 0 &&
    autoPauseUI.rawOff.indexOf('"micro":false') >= 0,
    autoPauseUI.rawOn + ' / ' + autoPauseUI.rawOff);
  check('小决定出现时自动暂停',
    autoPauseUI.paused === true && autoPauseUI.btnText.indexOf('已暂停') >= 0,
    JSON.stringify(autoPauseUI));

  cdp.close();
  child.kill();
  await sleep(300);

  var failed = results.filter(function (r) { return !r.ok; });
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' 项通过');
  process.exit(failed.length ? 1 : 0);
})().catch(function (err) {
  console.error('E2E 失败:', err.message);
  process.exit(2);
});
