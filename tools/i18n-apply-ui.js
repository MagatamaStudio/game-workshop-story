'use strict';
/* ============================================================
 * tools/i18n-apply-ui.js —— 把界面文案的字面量换成 T('key')
 *
 * 依赖：
 *   <OUT>/ui-map.json   由 tools/i18n-extract-ui.js 生成（位置映射）
 *   js/i18n/ui-<lang>.json  → 编译进 js/i18n/<lang>.js（由 i18n-build.js 负责）
 *
 * 作用：把 js/ui.js 里每一处中文字面量替换成 GD.I18N.T('ui.xxxx')，
 *       同时保证原来的引号/转义不受影响。
 *
 * 用法：node tools/i18n-apply-ui.js [映射目录]
 * ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'js', 'ui.js');
const MAP = path.join(process.argv[2] || 'D:\\Project\\Github\\game-workshop-i18n\\_ui', 'ui-map.json');

if (!fs.existsSync(MAP)) {
  console.error('找不到 ui-map.json：' + MAP);
  process.exit(1);
}

const map = JSON.parse(fs.readFileSync(MAP, 'utf8'));
let code = fs.readFileSync(SRC, 'utf8');

/* 已经替换过就跳过，避免重复注入 */
if (code.indexOf("GD.I18N.T('ui.") >= 0) {
  console.log('ui.js 里已经有 T() 调用，跳过（如需重跑请先 git checkout js/ui.js）');
  process.exit(0);
}

/* 从后往前替换，保证前面的偏移量不受影响 */
const sorted = map.slice().sort((a, b) => b.start - a.start);
let changed = 0;

sorted.forEach(h => {
  const raw = code.slice(h.start, h.end);
  /* 必须是完整的一条 'xxx' 或 "xxx"，否则跳过（防御性） */
  const q = raw[0];
  if ((q !== "'" && q !== '"') || raw[raw.length - 1] !== q) return;
  const call = "GD.I18N.T(" + q + h.key + q + ")";
  code = code.slice(0, h.start) + call + code.slice(h.end);
  changed++;
});

fs.writeFileSync(SRC, code, 'utf8');
console.log('已替换 ' + changed + ' 处字面量为 T() 调用');
console.log('注意：替换后需重新跑 node tools/i18n-build.js 与两套测试');
