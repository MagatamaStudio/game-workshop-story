/* ============================================================
 * js/i18n/index.js —— 多语言运行时
 *
 * 设计：中文是唯一真源（js/config.js）。
 * 启动时给所有文本字段拍一份中文快照；切换语言时按 key 覆盖，
 * 切回中文就从快照还原。数据表对象本身不变（引擎照常按 id 查），
 * 所以不需要改任何系统代码。
 *
 * 语言包是 js/i18n/<lang>.js（由 tools/i18n-build.js 生成），
 * 按需用 <script> 注入，file:// 下也能用。
 * ============================================================ */
(function () {
  'use strict';

  var GD = window.GD = window.GD || {};
  GD.I18N = GD.I18N || {};

  var STORE_KEY = 'gameWorkshop.lang';
  var FALLBACK = 'zh';

  var LANGS = [
    { id: 'zh', label: '中文', native: '简体中文' },
    { id: 'en', label: 'EN', native: 'English' },
    { id: 'ja', label: 'JA', native: '日本語' },
    { id: 'ru', label: 'RU', native: 'Русский' }
  ];

  /* refs: [{ key, obj, prop }] —— 每个可翻译字段一条 */
  var refs = [];
  var snapshot = {};      /* key → 中文原文 */
  var dict = {};          /* 当前语言包 */
  var current = FALLBACK;
  var loading = {};

  /* ---------------- 建立字段索引 ---------------- */
  function push(key, obj, prop) {
    if (!obj || typeof obj !== 'object') return;
    refs.push({ key: key, obj: obj, prop: prop });
  }

  function byId(list) {
    var map = {};
    (list || []).forEach(function (x) { if (x && x.id) map[x.id] = x; });
    return map;
  }

  function buildIndex() {
    refs = [];

    (GD.WINDOWS || []).forEach(function (w) {
      push('window.' + w.id + '.name', w, 'name');
      push('window.' + w.id + '.tip', w, 'tip');
    });

    (GD.ROSTER || []).forEach(function (st) { push('staff.' + st.id + '.name', st, 'name'); });

    (GD.GENRES || []).forEach(function (g) { push('genre.' + g.id + '.name', g, 'name'); });
    (GD.THEMES || []).forEach(function (t) { push('theme.' + t.id + '.name', t, 'name'); });

    var statNames = GD.STAT_NAMES || {};
    Object.keys(statNames).forEach(function (k) { push('stat.' + k, statNames, k); });

    (GD.EVENTS || []).forEach(function (ev) {
      push('event.' + ev.id + '.title', ev, 'title');
      push('event.' + ev.id + '.body', ev, 'body');
      (ev.options || []).forEach(function (o, i) {
        push('event.' + ev.id + '.opt.' + i + '.label', o, 'label');
        push('event.' + ev.id + '.opt.' + i + '.tip', o, 'tip');
      });
    });

    (GD.MICRO || []).forEach(function (m) {
      push('micro.' + m.id + '.text', m, 'text');
      (m.options || []).forEach(function (o, i) {
        push('micro.' + m.id + '.opt.' + i + '.label', o, 'label');
        push('micro.' + m.id + '.opt.' + i + '.tip', o, 'tip');
        push('micro.' + m.id + '.opt.' + i + '.result', o, 'result');
      });
    });

    (GD.RESEARCH || []).forEach(function (r) {
      push('research.' + r.id + '.name', r, 'name');
      push('research.' + r.id + '.desc', r, 'desc');
    });

    (GD.GEAR || []).forEach(function (g) {
      push('gear.' + g.id + '.name', g, 'name');
      push('gear.' + g.id + '.desc', g, 'desc');
    });

    (GD.TRAITS || []).forEach(function (t) {
      push('trait.' + t.id + '.name', t, 'name');
      push('trait.' + t.id + '.desc', t, 'desc');
    });

    (GD.CRITICS || []).forEach(function (c) {
      push('critic.' + c.id + '.name', c, 'name');
      push('critic.' + c.id + '.tag', c, 'tag');
      var lines = c.lines || {};
      Object.keys(lines).forEach(function (band) {
        (lines[band] || []).forEach(function (line, i) {
          push('critic.' + c.id + '.line.' + band + '.' + i, lines[band], i);
        });
      });
    });

    (GD.PLATFORMS || []).forEach(function (p) {
      push('platform.' + p.id + '.brand', p, 'brand');
      push('platform.' + p.id + '.name', p, 'name');
    });

    (GD.RIVALS || []).forEach(function (r) {
      push('rival.' + r.id + '.name', r, 'name');
      (r.titles || []).forEach(function (t, i) {
        push('rival.' + r.id + '.title.' + i, r.titles, i);
      });
    });

    function decl(prefix, list) {
      (list || []).forEach(function (d) {
        push(prefix + d.id + '.name', d, 'name');
        push(prefix + d.id + '.desc', d, 'desc');
        push(prefix + d.id + '.tip', d, 'tip');
      });
    }
    decl('decl.', GD.DECLARATIONS);
    decl('decl.retry.', GD.DECLARATIONS_RETRY);

    (GD.AWARD_CATS || []).forEach(function (a) {
      push('award.' + a.id + '.name', a, 'name');
      push('award.' + a.id + '.short', a, 'short');
    });

    (GD.MARKETING || []).forEach(function (m) {
      push('marketing.' + m.id + '.name', m, 'name');
      push('marketing.' + m.id + '.desc', m, 'desc');
    });

    (GD.REGIONS || []).forEach(function (r) {
      push('region.' + r.id + '.name', r, 'name');
    });

    (GD.CUSTOM_TEMPLATES || []).forEach(function (t) {
      (t.names || []).forEach(function (nm, i) {
        push('custom.' + t.id + '.name.' + i, t.names, i);
      });
      push('custom.' + t.id + '.desc', t, 'desc');
      push('custom.' + t.id + '.learn', t, 'learn');
    });

    /* 快照中文原文，之后切回去靠它 */
    snapshot = {};
    refs.forEach(function (r) {
      var v = r.obj[r.prop];
      if (typeof v === 'string') snapshot[r.key] = v;
    });
  }

  /* ---------------- 应用语言包 ---------------- */
  function applyPack(pack) {
    dict = pack || {};
    refs.forEach(function (r) {
      var v = dict[r.key];
      r.obj[r.prop] = (typeof v === 'string' && v) ? v : snapshot[r.key];
    });
  }

  /* ---------------- 按需加载语言包 ---------------- */
  /* Node 里没有 DOM / localStorage：统一走这两个守卫，方便测试 */
  function saveLang(lang) {
    try { if (typeof localStorage !== "undefined") localStorage.setItem(STORE_KEY, lang); } catch (e) { }
  }

  function setHtmlLang(tag) {
    try { if (typeof document !== "undefined" && document.documentElement) document.documentElement.setAttribute("lang", tag); } catch (e) { }
  }

  function ensurePack(lang, cb) {
    if (GD.I18N[lang]) { cb(true); return; }
    if (loading[lang]) { loading[lang].push(cb); return; }
    loading[lang] = [cb];

    if (typeof document === 'undefined') { cb(false); return; }
    var s = document.createElement('script');
    s.src = 'js/i18n/' + lang + '.js';
    s.onload = function () {
      var q = loading[lang] || [];
      delete loading[lang];
      q.forEach(function (fn) { fn(!!GD.I18N[lang]); });
    };
    s.onerror = function () {
      console.warn('[i18n] 语言包加载失败：' + lang + '，回退中文');
      var q = loading[lang] || [];
      delete loading[lang];
      q.forEach(function (fn) { fn(false); });
    };
    document.head.appendChild(s);
  }

  /* ---------------- 对外接口 ---------------- */
  GD.I18N.langs = LANGS;

  GD.I18N.current = function () { return current; };

  GD.I18N.label = function (lang) {
    for (var i = 0; i < LANGS.length; i++) if (LANGS[i].id === lang) return LANGS[i].native;
    return lang;
  };

  /* 初始化：建索引、拍快照。必须在 config 加载之后调用一次。 */
  GD.I18N.init = function () {
    buildIndex();
    /* 关键：立刻应用默认语言包，否则 T() 查不到任何 key（dict 是空的） */
    applyPack(GD.I18N[FALLBACK] || {});
    var saved = null;
    try { saved = localStorage.getItem(STORE_KEY); } catch (e) { }
    return saved || FALLBACK;
  };

  /* 切换语言。注意：已经写进存档的历史文本（作品名、平台标签等）不会追溯翻译。 */
  GD.I18N.setLocale = function (lang, done) {
    if (!lang) lang = FALLBACK;
    if (lang === FALLBACK) {
      current = FALLBACK;
      applyPack(GD.I18N.zh || {});
      saveLang(FALLBACK);
      setHtmlLang('zh-CN');
      if (GD.I18N.applyDom) GD.I18N.applyDom();
      if (done) done(true);
      return;
    }
    ensurePack(lang, function (ok) {
      if (!ok) {
        current = FALLBACK;
        applyPack(GD.I18N.zh || {});
        if (done) done(false);
        return;
      }
      current = lang;
      applyPack(GD.I18N[lang]);
      saveLang(lang);
      setHtmlLang(lang);
      if (GD.I18N.applyDom) GD.I18N.applyDom();
      if (done) done(true);
    });
  };

  /* 日期格式化：中文「1972 年 1 月 1 日」/ 英文「Jan 1, 1972」/ 日文「1972年1月1日」/ 俄文「1 янв 1972」 */
  GD.I18N.dateString = function (year, month, date) {
    var monKey = "ui.month." + month;
    var mon = GD.I18N.T(monKey);
    if (mon === monKey) mon = month + " 月";
    switch (current) {
      case "en": return mon + " " + date + ", " + year;
      case "ru": return date + " " + mon + " " + year;
      case "ja": return year + "年" + mon + date + "日";
      default: return year + " 年 " + month + " 月 " + date + " 日";
    }
  };

  /* T(key, vars) —— 界面文案用；没翻译就原样返回 key */
  GD.I18N.T = function (key, vars) {
    var s = (dict && dict[key]);
    if (s == null) s = snapshot[key];
    if (s == null) return key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  };
})();
