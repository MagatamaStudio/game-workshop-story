'use strict';
/* ============================================================
 * tools/i18n-build.js —— 语言包检查工具
 *
 * 用法：node tools/i18n-build.js
 *
 * 翻译现在直接写在 js/i18n/<lang>.js 里（不再有外部翻译源目录），
 * 所以这个脚本从「编译」改成「校验」：
 *   1. 四语言 key 集合必须完全一致
 *   2. 英 / 俄 里不能有漏翻的中文（日文有汉字，不查）
 *   3. 报一下各语言条数与体积
 *
 * 有问题时以非 0 退出，方便挂到提交前检查。
 * ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'js', 'i18n');
const LANGS = ['zh', 'en', 'ja', 'ru'];

function loadPack(lang) {
  const p = path.join(DIR, lang + '.js');
  if (!fs.existsSync(p)) throw new Error('缺少语言包：' + p);
  const raw = fs.readFileSync(p, 'utf8');
  const marker = 'GD.I18N[' + JSON.stringify(lang) + '] = ';
  const at = raw.indexOf(marker);
  if (at < 0) throw new Error(lang + '.js 结构不符（找不到 ' + marker.trim() + '）');
  let body = raw.slice(at + marker.length).trim();
  if (body.endsWith(';')) body = body.slice(0, -1);
  return { dict: JSON.parse(body), bytes: Buffer.byteLength(raw) };
}

const packs = {};
let failed = false;

LANGS.forEach(function (lang) {
  try {
    packs[lang] = loadPack(lang);
  } catch (e) {
    console.error('✗ ' + e.message);
    failed = true;
  }
});

if (failed) process.exit(1);

const CJK = /[\u4e00-\u9fff]/;
const base = Object.keys(packs.zh.dict).sort();

console.log('\n语言包检查（js/i18n/）');
console.log('  语言   条数    体积');
LANGS.forEach(function (lang) {
  const p = packs[lang];
  console.log('  ' + lang.padEnd(6) + String(Object.keys(p.dict).length).padEnd(7) +
    (p.bytes / 1024).toFixed(1) + ' KB');
});

/* 1. key 集合一致 */
LANGS.filter(function (l) { return l !== 'zh'; }).forEach(function (lang) {
  const keys = Object.keys(packs[lang].dict).sort();
  const missing = base.filter(function (k) { return keys.indexOf(k) < 0; });
  const extra = keys.filter(function (k) { return base.indexOf(k) < 0; });
  if (missing.length || extra.length) {
    failed = true;
    console.error('\n✗ ' + lang + ' 与 zh 不一致：缺 ' + missing.length + ' 条，多 ' + extra.length + ' 条');
    if (missing.length) console.error('   缺：' + missing.slice(0, 8).join(', '));
    if (extra.length) console.error('   多：' + extra.slice(0, 8).join(', '));
  }
});

/* 2. 漏翻的中文 */
['en', 'ru'].forEach(function (lang) {
  const leaks = Object.keys(packs[lang].dict).filter(function (k) {
    return CJK.test(packs[lang].dict[k]);
  });
  if (leaks.length) {
    failed = true;
    console.error('\n✗ ' + lang + ' 里有 ' + leaks.length + ' 条中文没翻：' + leaks.slice(0, 8).join(', '));
  }
});

/* 3. 空值（纯空格是有意的连接符，比如英文里「1995 年」只留年份，不算空） */
LANGS.forEach(function (lang) {
  const empty = Object.keys(packs[lang].dict).filter(function (k) {
    return String(packs[lang].dict[k] == null ? '' : packs[lang].dict[k]).length === 0;
  });
  if (empty.length) {
    failed = true;
    console.error('\n✗ ' + lang + ' 里有 ' + empty.length + ' 条空译文：' + empty.slice(0, 8).join(', '));
  }
});

if (failed) {
  console.error('\n✗ 语言包检查未通过');
  process.exit(1);
}
console.log('\n✓ 四语言 ' + base.length + ' 条 key 完全一致，没有漏翻、没有空值');

/* ============================================================
 * 底部 tips（js/tips.js）也要四语言齐全
 * ============================================================ */
(function checkTips() {
  const tipsPath = path.join(ROOT, 'js', 'tips.js');
  if (!fs.existsSync(tipsPath)) return;

  const prevWindow = global.window;
  global.window = global;
  global.GD = global.GD || {};
  let tips = [];
  try {
    delete require.cache[require.resolve(tipsPath)];
    require(tipsPath);
    tips = (global.GD && global.GD.TIPS) || [];
  } catch (e) {
    console.error('\n✗ js/tips.js 载入失败：' + e.message);
    process.exitCode = 1;
    return;
  } finally {
    global.window = prevWindow;
  }

  const CJK = /[\u4e00-\u9fff]/;
  const LANGS = ['zh', 'en', 'ja', 'ru'];
  const problems = [];

  tips.forEach(function (t, i) {
    const tag = '#' + (i + 1) + '「' + String((typeof t === 'string' ? t : t.zh) || '').slice(0, 16) + '」';
    if (typeof t === 'string') {
      if (!t.trim()) problems.push(tag + ' 是空字符串');
      return;
    }
    LANGS.forEach(function (l) {
      if (!t[l] || !String(t[l]).trim()) problems.push(tag + ' 缺 ' + l);
    });
    ['en', 'ru'].forEach(function (l) {
      if (t[l] && CJK.test(t[l])) problems.push(tag + ' ' + l + ' 里还有中文');
    });
    if (t.ja && t.ja === t.zh) problems.push(tag + ' ja 和 zh 一模一样');
  });

  if (problems.length) {
    console.error('\n✗ js/tips.js 有 ' + problems.length + ' 处问题：');
    problems.slice(0, 12).forEach(function (p) { console.error('   ' + p); });
    if (problems.length > 12) console.error('   …还有 ' + (problems.length - 12) + ' 处');
    process.exitCode = 1;
    return;
  }
  console.log('✓ tips ' + tips.length + ' 条，四语言齐全');
})();
