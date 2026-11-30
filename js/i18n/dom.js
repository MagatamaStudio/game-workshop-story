/* ============================================================
 * js/i18n/dom.js —— 把 index.html 里带 data-i18n 的静态文案换成译文
 *
 * 标记：
 *   data-i18n="ui.xxx"        替换 textContent
 *   data-i18n-title="ui.xxx"  替换 title 属性
 *   data-i18n-aria="ui.xxx"   替换 aria-label 属性
 *
 * 由 GD.I18N.applyDom() 调用；切语言后需要再调一次。
 * ============================================================ */
(function () {
  'use strict';

  var GD = window.GD = window.GD || {};
  GD.I18N = GD.I18N || {};

  function fill() {
    if (!GD.I18N || typeof GD.I18N.T !== 'function') return;
    var T = GD.I18N.T;

    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute('data-i18n');
      if (!k) continue;
      var v = T(k);
      if (v !== k) nodes[i].textContent = v;
    }

    var titles = document.querySelectorAll('[data-i18n-title]');
    for (var j = 0; j < titles.length; j++) {
      var tk = titles[j].getAttribute('data-i18n-title');
      if (!tk) continue;
      var tv = T(tk);
      if (tv !== tk) {
        titles[j].setAttribute('title', tv);
        titles[j].setAttribute('aria-label', tv);
      }
    }

    var arias = document.querySelectorAll('[data-i18n-aria]');
    for (var m = 0; m < arias.length; m++) {
      var ak = arias[m].getAttribute('data-i18n-aria');
      if (!ak) continue;
      var av = T(ak);
      if (av !== ak) arias[m].setAttribute('aria-label', av);
    }
  }

  GD.I18N.applyDom = fill;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fill);
  } else {
    fill();
  }
})();
