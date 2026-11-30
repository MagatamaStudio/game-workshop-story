'use strict';
/* ============================================================
 * tools/i18n-build.js —— 把翻译 JSON 编译成游戏能直接加载的语言包
 *
 * 用法：node tools/i18n-build.js [源目录]
 *   源目录默认 D:\Project\Github\game-workshop-i18n
 *
 * 为什么需要这一步：游戏零构建、file:// 可直接运行，
 * 不能用 fetch 读 JSON，只能生成 <script> 能引用的 JS。
 *
 * 输出：js/i18n/<lang>.js
 *   window.GD.I18N.en = { "genre.rpg.name": "RPG", ... }
 * ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = process.argv[2] || 'D:\\Project\\Github\\game-workshop-i18n';
const OUT = path.join(ROOT, 'js', 'i18n');
const LANGS = ['zh', 'en', 'ja', 'ru'];

if (!fs.existsSync(SRC)) {
  console.error('找不到翻译源目录：' + SRC);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });

const dicts = {};
let uiStats = 0;
const stats = [];

LANGS.forEach(lang => {
  const dir = path.join(SRC, lang);
  if (!fs.existsSync(dir)) { console.warn('跳过缺失语言：' + lang); return; }

  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
  const dict = {};
  const seen = new Set();
  let dup = 0, empty = 0;

  files.forEach(f => {
    let arr;
    try {
      arr = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    } catch (e) {
      console.error('  ✗ ' + lang + '/' + f + ' 解析失败：' + e.message);
      process.exitCode = 1;
      return;
    }
    arr.forEach(e => {
      if (!e || !e.key) return;
      if (seen.has(e.key)) { dup++; return; }
      seen.add(e.key);
      const v = e.translation;
      if (v == null || !String(v).trim()) { empty++; return; }
      dict[e.key] = String(v);
    });
  });

  /* 界面文案（ui.js 提取出来的）单放一个目录，一起合进语言包 */
  var uiFile = path.join(SRC, "_ui", "ui-" + lang + ".json");
  if (fs.existsSync(uiFile)) {
    try {
      JSON.parse("[]");
      var uiArr = JSON.parse(fs.readFileSync(uiFile, "utf8"));
      var uiN = 0;
      uiArr.forEach(function (e) {
        if (!e || !e.key) return;
        var v = e.translation;
        if (v == null || !String(v).length) return;
        dict[e.key] = String(v);
        uiN++;
      });
      uiStats = uiN;
    } catch (err) {
      console.error("  ✗ _ui/ui-" + lang + ".json 解析失败：" + err.message);
      process.exitCode = 1;
    }
  }

  dicts[lang] = dict;
  const src = '/* 自动生成，勿手改 —— 由 tools/i18n-build.js 从翻译 JSON 编译 */\n' +
    'window.GD = window.GD || {};\n' +
    'GD.I18N = GD.I18N || {};\n' +
    'GD.I18N[' + JSON.stringify(lang) + '] = ' + JSON.stringify(dict) + ';\n';

  fs.writeFileSync(path.join(OUT, lang + '.js'), src, 'utf8');
  stats.push({ lang, keys: Object.keys(dict).length, ui: uiStats, bytes: Buffer.byteLength(src), dup, empty });
  uiStats = 0;
});

console.log('\n语言包已生成到 js/i18n/');
console.log('  语言   条数    体积');
stats.forEach(s => {
  console.log('  ' + s.lang.padEnd(6) + String(s.keys).padEnd(7) + (s.bytes / 1024).toFixed(1) + ' KB' + (s.ui ? '（含界面 ' + s.ui + '）' : '') +
    (s.dup ? '  · 重复 key ' + s.dup : '') + (s.empty ? '  · 空译文 ' + s.empty : ''));
});

/* key 集合必须完全一致 */
const base = dicts.zh ? Object.keys(dicts.zh).sort() : null;
if (base) {
  let ok = true;
  Object.keys(dicts).filter(l => l !== 'zh').forEach(l => {
    const other = Object.keys(dicts[l]).sort();
    const diff = base.filter(k => !dicts[l][k]).concat(other.filter(k => !dicts.zh[k]));
    if (diff.length) {
      ok = false;
      console.error('\n⚠ ' + l + ' 与 zh 的 key 不一致，差异 ' + diff.length + ' 条，例如：' + diff.slice(0, 5).join(', '));
    }
  });
  console.log(ok ? '\n✓ 各语言 key 集合与 zh 完全一致（' + base.length + ' 条）' : '');
}
