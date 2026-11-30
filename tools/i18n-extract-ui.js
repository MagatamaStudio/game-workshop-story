'use strict';
/* ============================================================
 * tools/i18n-extract-ui.js —— 从 js/ui.js 提取界面文案
 *
 * 手写词法器扫描 ui.js（跳过注释与字符串内容），拿到：
 *   - 所有含中文的字符串字面量及其精确位置
 *   - 每条文案所在的「语句」片段，作为翻译上下文
 *
 * 上下文里用 ⟦ ⟧ 标出待翻译的那一段，译者据此判断它在句子里的位置。
 *
 * 输出（默认到仓库外，避免污染工作区）：
 *   <OUT>/ui.json       清单：key / original / translation / context
 *   <OUT>/ui-map.json   位置映射，供回填脚本使用
 * ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'js', 'ui.js');
const OUT = process.argv[2] || 'D:\\Project\\Github\\game-workshop-i18n\\_ui';

const code = fs.readFileSync(SRC, 'utf8');
const N = code.length;

/* ---------- 第一遍：记录语句边界（引号/注释外的分号） ---------- */
const semi = [];
let i = 0;
while (i < N) {
  const c = code[i];
  if (c === '/' && code[i + 1] === '/') { while (i < N && code[i] !== '\n') i++; continue; }
  if (c === '/' && code[i + 1] === '*') {
    i += 2; while (i < N && !(code[i] === '*' && code[i + 1] === '/')) i++; i += 2; continue;
  }
  if (c === "'" || c === '"') {
    const q = c; i++;
    while (i < N) {
      if (code[i] === '\\') { i += 2; continue; }
      if (code[i] === q) { i++; break; }
      i++;
    }
    continue;
  }
  if (c === '`') {
    i++; while (i < N) { if (code[i] === '\\') { i += 2; continue; } if (code[i] === '`') { i++; break; } i++; }
    continue;
  }
  if (c === ';') semi.push(i);
  i++;
}

function stmtSpan(pos) {
  let a = 0, b = N;
  for (let k = 0; k < semi.length; k++) {
    if (semi[k] < pos) a = semi[k] + 1; else { b = semi[k]; break; }
  }
  return [a, b];
}

/* ---------- 第二遍：收集字符串字面量 ---------- */
const literals = [];
let line = 1;
i = 0;
while (i < N) {
  const c = code[i];
  if (c === '\n') { line++; i++; continue; }
  if (c === '/' && code[i + 1] === '/') { while (i < N && code[i] !== '\n') { if (code[i] === '\n') line++; i++; } continue; }
  if (c === '/' && code[i + 1] === '*') {
    i += 2;
    while (i < N && !(code[i] === '*' && code[i + 1] === '/')) { if (code[i] === '\n') line++; i++; }
    i += 2; continue;
  }
  if (c === "'" || c === '"') {
    const q = c, start = i, startLine = line;
    i++;
    let value = '';
    while (i < N) {
      const ch = code[i];
      if (ch === '\\') { value += code[i + 1]; i += 2; continue; }
      if (ch === q) { i++; break; }
      if (ch === '\n') break;
      value += ch; i++;
    }
    literals.push({ start: start, end: i, value: value, line: startLine });
    continue;
  }
  if (c === '`') {
    i++;
    while (i < N) { if (code[i] === '\\') { i += 2; continue; } if (code[i] === '`') { i++; break; } if (code[i] === '\n') line++; i++; }
    continue;
  }
  i++;
}

/* ---------- 函数归属 ---------- */
const funcAt = [];
{
  const re = /function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = re.exec(code))) funcAt.push({ pos: m.index, name: m[1] });
}
function ownerOf(pos) {
  let name = '(top)';
  for (let k = 0; k < funcAt.length; k++) if (funcAt[k].pos <= pos) name = funcAt[k].name; else break;
  return name;
}

/* ---------- 组装 ---------- */
const CJK = /[\u3400-\u9fff\uff00-\uffef\u3000-\u303f]/;
const keyOf = new Map();
const uniq = [];
const hits = [];
let seq = 0;

literals.forEach(lit => {
  if (!CJK.test(lit.value)) return;

  let key = keyOf.get(lit.value);
  if (!key) {
    key = 'ui.' + String(++seq).padStart(4, '0');
    keyOf.set(lit.value, key);

    /* 上下文：所在语句，把本条用 ⟦⟧ 标出，压掉换行与多余空格 */
    const span = stmtSpan(lit.start);
    let head = code.slice(span[0], lit.start);
    let tail = code.slice(lit.end, span[1]);
    const clean = s => s.replace(/\s+/g, ' ').trim();
    head = clean(head);
    tail = clean(tail);
    if (head.length > 110) head = '…' + head.slice(-110);
    if (tail.length > 110) tail = tail.slice(0, 110) + '…';

    uniq.push({
      key: key,
      original: lit.value,
      translation: '',
      context: '界面文案 · ' + ownerOf(lit.start) + '() · ui.js:' + lit.line + ' · 句子上下文：' +
        head + '⟦本条⟧' + tail
    });
  }

  hits.push({ key: key, value: lit.value, start: lit.start, end: lit.end, line: lit.line, owner: ownerOf(lit.start) });
});

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'ui.json'), JSON.stringify(uniq, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(OUT, 'ui-map.json'), JSON.stringify(hits, null, 2) + '\n', 'utf8');

console.log('扫描完成');
console.log('  含中文的字面量 : ' + hits.length + ' 处');
console.log('  去重后文案     : ' + uniq.length + ' 条');
console.log('  输出           : ' + OUT);
