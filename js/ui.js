/* ============================================================
 * ui.js —— M0 界面
 * ============================================================ */
(function (GD) {
  'use strict';

  var E = GD.Engine;
  var UI = {};
  GD.UI = UI;

  var s = null, hooks = {}, el = {};
  var ui = {
    phase: null, planSig: '', revealed: -1, totalShown: false,
    weekCount: 0, lines: {}, logCount: -1, staffCount: -1, microUid: null, awardCount: 0, yearCount: 0,
    researchCount: 0, bound: false, lastError: '', mpPick: null, bankStep: 1,
  portIdx: null, aTab: 'works',
  autoPause: { micro: false, event: false, sales: false, year: false },
  autoInit: false, autoLastPhase: null, autoLastYear: null, autoLastMicro: null
  };

  function byId(id) { return document.getElementById(id); }

  /* 员工名随语言变；没有对应语言包 key 时回退原名 */
  function staffName(st) {
    if (!st) return '';
    var k = 'staff.' + st.id + '.name';
    var v = (GD.I18N && GD.I18N.T) ? GD.I18N.T(k) : k;
    return v === k ? (st.name || '') : v;
  }
  function esc(v) { return String(v).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function num(n) { return Math.round(n).toLocaleString('en-US'); }

  /* ---------------- 像素小人 ---------------- */

  var SKINS = ['#f2c9a0', '#e0ac7e', '#c68a5f', '#8d5a3b'];
  var HAIRS = ['#2b2118', '#4a3222', '#7a4a2a', '#1c1c22', '#8a8a92', '#b06a3a'];
  var SHIRTS = ['#4fc3a1', '#e8b04b', '#d98bd8', '#7fb2ff', '#ff8f6b', '#9b8bff'];

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function avatarSvg(seed) {
    if (GD.Office && GD.Office.avatarSvg) return GD.Office.avatarSvg(seed);
    /* 极端降级：office.js 没加载时也不能白板 */
    var h = hash(String(seed));
    var rows = ['..hhhh..', '.hhhhhh.', '.hffffh.', '.ffffff.', '.fEffEf.', '..ssss..', '.ssssss.', '.ss..ss.'];
    var rects = '';
    var cols = { h: HAIRS[h % 6], f: SKINS[h % 4], s: SHIRTS[(h >>> 6) % 6], E: '#20202a' };
    for (var y = 0; y < rows.length; y++) {
      for (var x = 0; x < 8; x++) {
        var c = cols[rows[y][x]];
        if (c) rects += '<rect x="' + x + '" y="' + y + '" width="1" height="1" fill="' + c + '"/>';
      }
    }
    return '<svg viewBox="0 0 8 8" width="100%" height="100%" shape-rendering="crispEdges" aria-hidden="true">' + rects + '</svg>';
  }

  function topStats(st) {
    var arr = ['code', 'script', 'art', 'audio'].map(function (k) {
      return { k: k, v: st.stats[k] };
    });
    arr.sort(function (a, b) { return b.v - a.v; });
    return GD.STAT_NAMES[arr[0].k] + ' ' + arr[0].v + ' · ' + GD.STAT_NAMES[arr[1].k] + ' ' + arr[1].v;
  }

  /* ---------------- 挂载 ---------------- */

  UI.mount = function (state, h) {
    s = state; hooks = h || {};
    /* 读档进来时已经有年度结果，别在首屏补弹一堆过期提示 */
    ui.yearCount = (s.yearResults || []).length;
    ui.researchCount = (s.research && s.research.done) ? s.research.done.length : 0;
    ui.ruleFrom = (E.ruleFor(E.year(s)) || {}).from || 0;
    ui.rulesPaidN = (s.rulesPaid || []).length;
    /* 垄断度：读档进来先对齐当前档位，别一上线就弹「升档」 */
    ui.domYearCount = (s.yearResults || []).length;
    ui.domTier = E.dominance(s).tier;
    ui.lastContract = s.lastContract || null;
  ui.platSeen = {};
  ui.slowToast = readSlowToast();
  ui.autoPause = readAutoPause();
  ui.autoInit = true;
  ui.autoLastPhase = s.phase;
  ui.autoLastYear = E.year(s);
  ui.autoLastMicro = s.micro ? s.micro.uid : null;
  s.salesHold = false;
  ui.platSeenInit = 0;
    el.money = byId('money');
    el.fans = byId('fans');
    el.rep = byId('rep');
    el.platform = byId('platform');
    el.date = byId('date');
    el.pause = byId('pausebtn');
    el.desks = byId('desks');
    el.scene = byId('office-scene');
    el.stage = byId('stage');
    el.hint = byId('hint');
    el.review = byId('review');
    el.event = byId('event');
    el.team = byId('team');
    el.archive = byId('archive');
    el.offline = byId('offline');
    el.industry = byId('industry');
    el.research = byId('research');
    el.help = byId('help');
    el.settings = byId('settings');
      applyTheme();

    buildOffice();
    if (GD.Office && el.scene) GD.Office.mount(el.scene);
    bind();
    UI.render();
  };

  /* 只保留浅色主题：不再提供深色切换 */
  function applyTheme() {
    document.body.setAttribute('data-theme', 'light');
    if (GD.Office) GD.Office.invalidate();
  }

  function buildOffice() {
    el.desks.innerHTML = '';
    s.staff.forEach(function (st) {
      var d = document.createElement('div');
      d.className = 'desk';
      d.setAttribute('data-staff', st.id);
      d.innerHTML =
        '<div class="bubble" hidden></div>' +
        '<div class="desk-body">' +
          '<div class="avatar">' + avatarSvg(st.seed) + '</div>' +
          '<div class="desk-info">' +
            '<div class="desk-name">' + esc(staffName(st)) + ' <span class="lv">Lv ' + st.level + '</span></div>' +
            '<div class="desk-role">' + esc(GD.STAT_NAMES[st.role]) + '</div>' +
            '<div class="desk-stats">' + esc(topStats(st)) + '</div>' +
          '</div>' +
        '</div>';
      el.desks.appendChild(d);
    });
  }

  /* ---------------- 事件绑定 ---------------- */

  function bind() {
    if (ui.bound) return;      /* 只绑一次：界面初始化失败后重挂载不会重复响应 */
    ui.bound = true;
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-bug],[data-lang],[data-slot-rename],[data-slot-save],[data-slot-load],[data-slot-del],[data-act],[data-plan],[data-choice],[data-mode],[data-micro],[data-hire],[data-fire],[data-room],[data-port],[data-portto],[data-custom],[data-dec],[data-scn],[data-scng],[data-scn-back],[data-research],[data-rtab],[data-gear],[data-poach],[data-acquire],[data-mpick],[data-rebuild],[data-buyback],[data-train],[data-retain],[data-staff-open],[data-atab],[data-mkt],[data-region],[data-sell-gear]');
      if (!t) return;

      /* 捉虫：点掉一只 bug，立刻换成品质 */
      var bugId = t.getAttribute('data-bug');
      if (bugId != null) {
        squashBugEl(t);
        return;
      }
      GD.SFX.unlock();

      var rebuildId = t.getAttribute('data-rebuild');
      if (rebuildId) {
        var nb = E.newCompany(s, rebuildId);
        if (nb && nb.ok) {
          GD.SFX.award();
          UI.toast(GD.I18N.T('ui.0001') + nb.declaration.name + GD.I18N.T('ui.0002') + money(nb.money) +
            GD.I18N.T('ui.0003') + num(nb.fans));
          ui.bankStep = 1;
          ui.phase = null;
          ui.planSig = '';
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }

      var mpick = t.getAttribute('data-mpick');
      if (mpick) {
        var mparts = String(mpick).split(':');
        ui.mpPick = ui.mpPick || { budget: 'normal', price: 'mid', cut: 'normal' };
        ui.mpPick[mparts[0]] = mparts[1];
        GD.SFX.click();
        renderIndustry();
        return;
      }

      var panelAct = t.getAttribute('data-act');
      var hireId = t.getAttribute('data-hire');
      var fireId = t.getAttribute('data-fire');
      var decId = t.getAttribute('data-dec');
      var scnId = t.getAttribute('data-scn');
      if (scnId) {
        GD.SFX.click();
        if (scnId === 'mono') {
          /* 单一类型先选类型 */
          ui.scnMonoPick = true;
          ui.phase = null;
          UI.render();
        } else if (E.chooseScenario(s, scnId)) {
          ui.scnMonoPick = false;
          if (hooks.onSave) hooks.onSave();
          ui.phase = null;
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }
      var scnG = t.getAttribute('data-scng');
      if (scnG) {
        if (E.chooseScenario(s, 'mono', scnG)) {
          GD.SFX.unlock();
          ui.scnMonoPick = false;
          if (hooks.onSave) hooks.onSave();
          ui.phase = null;
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }
      var scnBack = t.getAttribute('data-scn-back');
      if (scnBack) {
        ui.scnMonoPick = false;
        GD.SFX.click();
        ui.phase = null;
        UI.render();
        return;
      }
      var researchId = t.getAttribute('data-research');
      var rtab = t.getAttribute('data-rtab');
      var sellGearId = t.getAttribute('data-sell-gear');
      if (sellGearId) {
        var sg = E.sellGear(s, sellGearId);
        if (sg.ok) {
          GD.SFX.coin();
          UI.toast(GD.I18N.T('ui.0821') + money(sg.refund));
          if (hooks.onSave) hooks.onSave();
          /* 设备面板是独立浮层，rebuild 只重画舞台，不会重画它 */
          renderResearch();
          UI.rebuild();
        } else {
          GD.SFX.bad();
        }
        return;
      }
      var gearId = t.getAttribute('data-gear');
      var poachId = t.getAttribute('data-poach');
      var acqId = t.getAttribute('data-acquire');

      var buybackId = t.getAttribute('data-buyback');
      if (buybackId) {
        var bb = E.buyback(s, buybackId);
        if (bb.ok) {
          GD.SFX.award();
          UI.toast(GD.I18N.T('ui.0004') + bb.brand.name + GD.I18N.T('ui.0005') + money(bb.cost) + GD.I18N.T('ui.0006'));
          if (hooks.onSave) hooks.onSave();
          renderIndustry();
          UI.render();
        } else {
          GD.SFX.bad();
          setHint(bb.reason === 'poor' ? GD.I18N.T('ui.0007') + money(bb.cost) + GD.I18N.T('ui.0008')
            : bb.reason === 'not-lost' ? GD.I18N.T('ui.0009')
              : GD.I18N.T('ui.0010'));
        }
        return;
      }

      if (acqId) {
        var ar = E.acquire(s, acqId);
        if (ar.ok) {
          GD.SFX.award();
          UI.toast(GD.I18N.T('ui.0011') + ar.brand.name + GD.I18N.T('ui.0012') + num(ar.fans) + GD.I18N.T('ui.0013'));
          if (hooks.onSave) hooks.onSave();
          renderIndustry();
          UI.render();
        } else {
          GD.SFX.bad();
          UI.toast(ar.reason === 'fans' ? GD.I18N.T('ui.0014') + num(GD.BAL.acquireFansMin)
            : ar.reason === 'poor' ? GD.I18N.T('ui.0015') + money(ar.cost)
              : GD.I18N.T('ui.0016'));
        }
        return;
      }

      if (poachId) {
        var parts = String(poachId).split(':');
        var pr = E.poach(s, parts[0], Number(parts[1]));
        if (pr.ok) {
          GD.SFX.poach();
          UI.toast(GD.I18N.T('ui.0017') + pr.member.name + GD.I18N.T('ui.0018') + GD.STAT_NAMES[pr.member.role] + ' ' +
            pr.member.stats[pr.member.role] + GD.I18N.T('ui.0019') + money(pr.cost));
        } else if (pr.reason === 'refused') {
          GD.SFX.poachFail();
          UI.toast(GD.I18N.T('ui.0020') + pr.member.name + GD.I18N.T('ui.0021') +
            money(Math.round(pr.cost * GD.POACH.failKeep)));
        } else if (pr.reason === 'no-seat') {
          GD.SFX.bad();
          UI.toast(GD.I18N.T('ui.0022'));
          return;
        } else if (pr.reason === 'poor') {
          GD.SFX.bad();
          UI.toast(GD.I18N.T('ui.0023') + money(pr.cost));
          return;
        } else {
          GD.SFX.bad();
          return;
        }
        if (hooks.onSave) hooks.onSave();
        renderIndustry();
        UI.render();
        return;
      }

      if (rtab) {
        GD.SFX.click();
        ui.rTab = rtab;
        ui.researchSig = '';
        renderResearch();
        return;
      }
      if (gearId) {
        if (E.buyGear(s, gearId)) {
          GD.SFX.gear();
          renderResearch();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }

      var roomKey = t.getAttribute('data-room');
      if (roomKey) {
        var beforeIdx = E.roomIndex(s);
        if (E.expandOffice(s)) {
          GD.SFX.expand();
          if (E.roomIndex(s) > beforeIdx) {
            var newRoom = E.room(s);
            UI.toast(GD.I18N.T('ui.0024') + newRoom.name + GD.I18N.T('ui.0025') + newRoom.desc);
          }
          if (!el.research.hidden) renderResearch();
          if (!el.team.hidden) renderTeam();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }

      /* 移植：先点「移植」展开平台列表，再选目标平台 */
      /* 作品集页签：作品 / 组合收藏 */
      var aTabAttr = t.getAttribute('data-atab');
      if (aTabAttr) {
        ui.aTab = aTabAttr;
        GD.SFX.click();
        renderArchive();
        return;
      }

      var portIdxAttr = t.getAttribute('data-port');
      if (portIdxAttr != null) {
        var pi = Number(portIdxAttr);
        ui.portIdx = (ui.portIdx === pi) ? null : pi;
        GD.SFX.click();
        renderArchive();
        return;
      }
      var portToAttr = t.getAttribute('data-portto');
      if (portToAttr) {
        var parts2 = portToAttr.split(':');
        var pr = E.port(s, Number(parts2[0]), parts2[1]);
        if (pr.ok) {
          GD.SFX.coin();
          ui.portIdx = null;
          UI.toast(GD.I18N.T('ui.0026') + pr.title + GD.I18N.T('ui.0027') + E.platformLabel(pr.to) +
            GD.I18N.T('ui.0028') + num(pr.copies) + GD.I18N.T('ui.0029') + money(pr.revenue) +
            GD.I18N.T('ui.0030') + money(pr.cost) + GD.I18N.T('ui.0031'));
          renderArchive();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else {
          GD.SFX.bad();
          ui.portIdx = null;
          renderArchive();
          var msg = pr.reason === 'money' ? GD.I18N.T('ui.0032') + money(pr.cost) + GD.I18N.T('ui.0033')
            : pr.reason === 'too-new' ? GD.I18N.T('ui.0034')
              : pr.reason === 'phase' ? GD.I18N.T('ui.0035')
                : GD.I18N.T('ui.0036');
          setHint(msg);
        }
        return;
      }

      if (researchId) {
        var didResearch = false;
        if (E.researchQueued(s) === researchId) didResearch = E.cancelResearchQueue(s);
        else if (E.researchActive(s)) didResearch = E.queueResearch(s, researchId);
        else didResearch = E.startResearch(s, researchId);
        if (didResearch) {
          GD.SFX.research();
          renderResearch();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }

      if (decId) {
        if (E.chooseDeclaration(s, decId)) {
          GD.SFX.win();
          if (hooks.onSave) hooks.onSave();
          ui.planSig = '';
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }

      if (hireId) {
        if (E.hire(s, hireId)) { GD.SFX.hire(); renderTeam(); if (hooks.onSave) hooks.onSave(); UI.render(); }
        else { GD.SFX.bad(); }
        return;
      }
      var retainId = t.getAttribute('data-retain');
      if (retainId) {
        var rt = E.retainStaff(s, retainId);
        if (rt.ok) {
          GD.SFX.hire();
          UI.toast('🤝 ' + rt.name + GD.I18N.T('ui.stf.retained') + money(rt.cost) + GD.I18N.T('ui.0031'));
          renderTeam();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }
      var staffOpenId = t.getAttribute('data-staff-open');
      if (staffOpenId) {
        ui.staffOpen = (ui.staffOpen === staffOpenId) ? null : staffOpenId;
        GD.SFX.click();
        renderTeam();
        return;
      }
      var trainId = t.getAttribute('data-train');
      if (trainId) {
        var tr = E.trainStaff(s, trainId);
        if (tr.ok) {
          GD.SFX.hire();
          UI.toast('🎓 ' + tr.name + GD.I18N.T('ui.0037') + tr.gained.join(GD.I18N.T('ui.0038')) + GD.I18N.T('ui.0039') + money(tr.cost) + GD.I18N.T('ui.0031'));
          renderTeam();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else {
          GD.SFX.bad();
          setHint(tr.reason === 'poor' ? GD.I18N.T('ui.0007') + money(tr.cost) + GD.I18N.T('ui.0008')
            : tr.reason === 'done' ? GD.I18N.T('ui.0040')
              : tr.reason === 'max' ? GD.I18N.T('ui.0041')
                : GD.I18N.T('ui.0042'));
        }
        return;
      }

      if (fireId) {
        var fr = E.fireStaff(s, fireId);
        if (fr.ok) {
          GD.SFX.bad();
          UI.toast('👋 ' + fr.name + GD.I18N.T('ui.0043') + money(fr.cost));
          renderTeam();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else {
          GD.SFX.bad();
          if (fr.reason === 'money') setHint(GD.I18N.T('ui.0044') + money(fr.cost) + GD.I18N.T('ui.0033'));
          else if (fr.reason === 'last') setHint(GD.I18N.T('ui.0045'));
        }
        return;
      }
      if (panelAct === 'pause') {
        UI.togglePause();
        return;
      }
      if (String(panelAct || '').indexOf('autopause:') === 0) {
        var apKey = String(panelAct).split(':')[1];
        if (ui.autoPause && ui.autoPause[apKey] != null) {
          ui.autoPause[apKey] = !ui.autoPause[apKey];
          writeAutoPause();
          GD.SFX.click();
          renderSettings();
        }
        return;
      }
      if (panelAct === 'slow-toast') {
        ui.slowToast = !ui.slowToast;
        writeSlowToast(ui.slowToast);
        GD.SFX.click();
        /* 设置页和帮助面板各有一处显示这个状态，两个都得重画，
         * 否则在设置页点了「切换」，那一行文字要等下次开面板才变。 */
        renderHelp();
        renderSettings();
        UI.toast(ui.slowToast ? GD.I18N.T('ui.0046') : GD.I18N.T('ui.0047'));
        return;
      }
      var regId = t.getAttribute('data-region');
      if (regId) {
        ui.mktRegion = regId;
        ui.mktSig = null;
        ui.mapSig = null;
        GD.SFX.click();
        renderWorldMap();
        renderInlineMarketing();
        return;
      }
      var mktId = t.getAttribute('data-mkt');
      if (mktId) {
        var mr = E.doMarketing(s, mktId, ui.mktRegion);
        if (mr.ok) {
          GD.SFX.coin();
          UI.toast(GD.I18N.T('ui.0048') + mr.act.name + GD.I18N.T('ui.0039') + money(mr.act.cost) +
            GD.I18N.T('ui.0049') + E.regionMul(s, mr.region).toFixed(2) + GD.I18N.T('ui.0031'));
          renderWorldMap();
          renderInlineMarketing();
          if (hooks.onSave) hooks.onSave();
        } else {
          GD.SFX.bad();
          setHint(mr.reason === 'poor' ? GD.I18N.T('ui.0007') + money(mr.cost) + GD.I18N.T('ui.0008')
            : mr.reason === 'used' ? GD.I18N.T('ui.0050')
              : mr.reason === 'capped' ? GD.I18N.T('ui.0819')
                : GD.I18N.T('ui.0051'));
        }
        return;
      }
      var langAttr = t.getAttribute('data-lang');
      if (langAttr) {
        GD.SFX.click();
        GD.I18N.setLocale(langAttr, function (ok) {
          if (!ok) UI.toast(GD.I18N.T("ui.0052"));
          if (GD.I18N.applyDom) GD.I18N.applyDom();
          renderSettings();
          UI.rebuild();
          if (UI.refreshTips) UI.refreshTips();   /* 底部 tip 立刻换成新语言 */
          if (hooks.onSave) hooks.onSave();
        });
        return;
      }
      if (panelAct === 'settings') {
        GD.SFX.click();
        renderSettings();
        el.settings.hidden = false;
        return;
      }
      if (panelAct === 'set-vol') {
        var st = GD.SFX.cycle();
        GD.SFX.click();
        renderSettings();
        UI.toast(GD.I18N.T('ui.0053') + st.label);
        return;
      }
      if (panelAct === 'set-bgm') {
        GD.SFX.setBgm(!GD.SFX.bgmEnabled());
        GD.SFX.click();
        renderSettings();
        UI.toast(GD.SFX.bgmEnabled() ? GD.I18N.T('ui.0054') : GD.I18N.T('ui.0055'));
        return;
      }
      /* ---- 多存档槽 ---- */
      var slotRenameIdx = t.getAttribute('data-slot-rename');
      if (slotRenameIdx != null) {
        if (slotRename(Number(slotRenameIdx))) renderSettings();
        return;
      }
      var slotSaveIdx = t.getAttribute('data-slot-save');
      if (slotSaveIdx != null) {
        if (slotSave(Number(slotSaveIdx))) {
          GD.SFX.coin();
          UI.toast(GD.I18N.T('ui.0056') + (Number(slotSaveIdx) + 1));
          renderSettings();
          if (hooks.onSave) hooks.onSave();
        } else { GD.SFX.bad(); }
        return;
      }
      var slotLoadIdx = t.getAttribute('data-slot-load');
      if (slotLoadIdx != null) {
        if (slotLoad(Number(slotLoadIdx))) {
          GD.SFX.coin();
          UI.toast(GD.I18N.T('ui.0057') + (Number(slotLoadIdx) + 1));
        } else { GD.SFX.bad(); UI.toast(GD.I18N.T('ui.0058')); }
        return;
      }
      var slotDelIdx = t.getAttribute('data-slot-del');
      if (slotDelIdx != null) {
        slotDelete(Number(slotDelIdx));
        GD.SFX.back();
        renderSettings();
        return;
      }
      if (panelAct === 'slot-import') {
        var impText = null;
        try { impText = window.prompt(GD.I18N.T('ui.0059')); } catch (e) { impText = null; }
        if (impText) {
          var impRes = slotImport(impText.trim());
          if (impRes.ok) {
            GD.SFX.coin();
            UI.toast(GD.I18N.T('ui.0060'));
            renderSettings();
          } else {
            GD.SFX.bad();
            UI.toast(impRes.reason === 'full' ? GD.I18N.T('ui.0061') : GD.I18N.T('ui.0062'));
          }
        }
        return;
      }
      if (panelAct === 'save-export') {
        var text = E.serialize(s);
        /* 优先写剪贴板，失败就把存档挂到全局方便手动复制 */
        var copied = false;
        /* writeText 在无焦点/无权限时会抛 NotAllowedError，必须当成失败而不是崩 */
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            var pr = navigator.clipboard.writeText(text);
            if (pr && pr.then) pr.then(null, function () { });
            copied = true;
          }
        } catch (e) { copied = false; }
        if (!copied) {
          try {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            copied = document.execCommand('copy');
            document.body.removeChild(ta);
          } catch (e) { }
        }
        window.GD_SAVE_TEXT = text;   // 兜底：控制台 GD_SAVE_TEXT 可取
        GD.SFX.coin();
        UI.toast(copied ? GD.I18N.T('ui.0063')
          : GD.I18N.T('ui.0064'));
        renderSettings();
        return;
      }
      if (panelAct === 'save-reset') {
        if (!ui.confirmReset) {
          ui.confirmReset = true;
          GD.SFX.bad();
          renderSettings();
          UI.toast(GD.I18N.T('ui.0065'));
          return;
        }
        ui.confirmReset = false;
        /* 置位给 main.js 的 save() 看：reload 时的 beforeunload 不能再存档，
         * 否则刚删掉的进度会被原样写回去。万一 reload 被拦下来，再放开存档。 */
        GD.resetting = true;
        window.setTimeout(function () { GD.resetting = false; }, 2000);
        try {
          localStorage.removeItem(E.SAVE_KEY);
          localStorage.removeItem(E.SAVE_KEY_LEGACY);
        } catch (e) { }
        location.reload();
        return;
      }
      if (panelAct === 'help') { GD.SFX.click(); renderHelp(); el.help.hidden = false; return; }
      if (panelAct === 'endless') {
        if (E.continueEndless(s)) { GD.SFX.win(); if (hooks.onSave) hooks.onSave(); }
        return;
      }
      if (panelAct === 'ngplus') {
        if (E.newGamePlus(s)) {
          GD.SFX.win();
          ui.phase = null; ui.planSig = ''; ui.trendYear = null; ui.nostKey = null;
          UI.render();
          if (hooks.onSave) hooks.onSave();
        } else { GD.SFX.bad(); }
        return;
      }
      if (panelAct === 'team') { GD.SFX.click(); openTeam(); return; }
      if (panelAct === 'archive') { GD.SFX.click(); openArchive(); return; }
      if (panelAct === 'industry') { GD.SFX.click(); renderIndustry(); el.industry.hidden = false; return; }
      if (panelAct === 'rebuild') { GD.SFX.click(); ui.bankStep = 2; buildBankrupt(); return; }
      if (panelAct === 'research') {
        GD.SFX.click(); renderResearch(); el.research.hidden = false;
        /* 销售期打开研究面板时冻结销售计时（s.salesHold 由引擎读取）：
         * 那 30 秒里周数一直走，想认真挑个研究项目根本来不及，只能随便点一个。
         * 只在销售期生效——开发期不冻结，否则进度条/小决定/捉虫全停，
         * 等于给了玩家一个无限思考的时间冻结键。 */
        s.salesHold = (s.phase === 'sales') ? true : false;
        return;
      }
      if (panelAct === 'launch-platform') {
        var lp = E.launchPlatform(s, ui.mpPick || { budget: 'normal', price: 'mid', cut: 'normal' });
        if (lp.ok) {
          GD.SFX.researchDone();
          UI.toast(GD.I18N.T('ui.0066') + lp.mp.name + GD.I18N.T('ui.0067') + lp.mp.install + GD.I18N.T('ui.0068') + money(lp.cost));
          ui.planSig = '';
          if (hooks.onSave) hooks.onSave();
          renderIndustry();
          UI.render();
        } else {
          GD.SFX.bad();
          UI.toast(lp.reason === 'early' ? GD.I18N.T('ui.0069')
            : lp.reason === 'poor' ? GD.I18N.T('ui.0015') + money(lp.cost)
              : GD.I18N.T('ui.0070'));
        }
        return;
      }
      if (panelAct === 'close-panel') {
        GD.SFX.click();
        el.team.hidden = true;
        el.archive.hidden = true;
        el.offline.hidden = true;
        el.industry.hidden = true;
        el.research.hidden = true;
        el.help.hidden = true;
        el.settings.hidden = true;
        ui.confirmReset = false;
        s.salesHold = false;        /* 关掉研究面板，销售计时继续 */
        return;
      }
      if (panelAct === 'expand') {
        var roomBefore = E.roomIndex(s);
        if (E.expandOffice(s)) {
          GD.SFX.expand(); renderTeam();
          var roomNow = E.room(s);
          if (E.roomIndex(s) > roomBefore) UI.toast(GD.I18N.T('ui.0024') + roomNow.name + GD.I18N.T('ui.0025') + roomNow.desc);
          if (hooks.onSave) hooks.onSave();
        } else { GD.SFX.bad(); }
        return;
      }
      /* 自定时代：选卡 / 重抽 / 随机 */
      var customIdx = t.getAttribute('data-custom');
      if (customIdx != null) {
        var cr = E.pickCustomCard(s, Number(customIdx));
        if (cr.ok) {
          GD.SFX.award();
          UI.toast(GD.I18N.T('ui.0071') + cr.rule.code + ' ' + cr.rule.name +
            GD.I18N.T('ui.0018') + effText(cr.rule.eff) + GD.I18N.T('ui.0072') + cr.cost + GD.I18N.T('ui.0073'));
          renderIndustry();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else {
          GD.SFX.bad();
          setHint(GD.I18N.T('ui.0074') + GD.CUSTOM.pickCost + GD.I18N.T('ui.0075'));
        }
        return;
      }
      if (panelAct === 'custom-reroll') {
        var rr = E.rerollCustomCards(s);
        if (rr.ok) {
          GD.SFX.click();
          renderIndustry();
          if (hooks.onSave) hooks.onSave();
        } else { GD.SFX.bad(); }
        return;
      }
      if (panelAct === 'custom-random') {
        var rnd = E.randomCustomCard(s);
        if (rnd.ok) {
          if (rnd.paradigm) {
            GD.SFX.award();
            UI.toast(GD.I18N.T('ui.0076') +
              rnd.rules.map(function (x) { return x.code + ' ' + x.name; }).join(' + '));
          } else {
            GD.SFX.click();
            UI.toast(GD.I18N.T('ui.0077') + rnd.rules[0].code + ' ' + rnd.rules[0].name +
              GD.I18N.T('ui.0018') + effText(rnd.rules[0].eff) + GD.I18N.T('ui.0031'));
          }
          renderIndustry();
          if (hooks.onSave) hooks.onSave();
          UI.render();
        } else { GD.SFX.bad(); }
        return;
      }
      if (panelAct === 'teambuild') {
        if (E.teamBuild(s)) {
          GD.SFX.coin();
          UI.toast(GD.I18N.T('ui.0078') + GD.BAL.teamBuildMorale + GD.I18N.T('ui.0079'));
          renderTeam();
          if (hooks.onSave) hooks.onSave();
        } else { GD.SFX.bad(); }
        return;
      }
      if (panelAct === 'refresh') {
        if (E.refreshCandidates(s)) { GD.SFX.click(); renderTeam(); if (hooks.onSave) hooks.onSave(); }
        else { GD.SFX.bad(); }
        return;
      }

      var microAttr = t.getAttribute('data-micro');
      if (microAttr != null) {
        if (E.microChoice(s, Number(microAttr))) { GD.SFX.microPick(); }
        else { GD.SFX.click(); }
        UI.render();
        return;
      }

      var modeAttr = t.getAttribute('data-mode');
      if (modeAttr) {
        if (E.setMode(s, modeAttr)) { GD.SFX.mode(); }
        UI.render();
        return;
      }

      var planAttr = t.getAttribute('data-plan');
      if (planAttr) {
        var parts = planAttr.split(':');
        s.plan[parts[0]] = parts[1];
        /* 选续作：自动切回原作的类型与题材 */
        if (parts[0] === 'sequel' && parts[1] !== '') {
          var origH = s.history[Number(parts[1])];
          if (origH) { s.plan.genre = origH.genre; s.plan.theme = origH.theme; }
        }
        /* 换类型/题材就不再是那部续作了 */
        if (parts[0] === 'genre' || parts[0] === 'theme') s.plan.sequel = null;
        /* 换类型后原来选的题材可能没解锁，落到该类型里相性最高的已解锁题材 */
        if (parts[0] === 'genre') E.ensurePlanCombo(s);
        GD.SFX.click();
        UI.render();
        return;
      }

      var choice = t.getAttribute('data-choice');
      if (choice != null) {
        if (E.chooseEvent(s, Number(choice))) {
          GD.SFX.eventPick();
          el.event.hidden = true;
          ui.phase = null;
          UI.render();
        }
        return;
      }

      var act = t.getAttribute('data-act');
      if (act === 'go') {
        if (E.startProject(s, s.plan)) { GD.SFX.startProject(); }
        else { GD.SFX.bad(); setHint(GD.I18N.T('ui.0080')); }
      } else if (act && act.indexOf('contract:') === 0) {
        var ci = Number(act.slice(9));
        if (E.acceptContract(s, ci)) { GD.SFX.startProject(); }
        else { GD.SFX.bad(); }
      } else if (act === 'next') {
        if (E.nextRound(s)) { GD.SFX.click(); }
      } else if (act === 'ad') {
        if (E.buyAd(s)) { GD.SFX.coin(); }
        else { GD.SFX.bad(); }
      } else if (act === 'skip') {
        if (s.phase === 'review') {
          s.review.revealed = 4;
          s.review.totalShown = true;
          s.phase = 'release';
          GD.SFX.click();
        }
      } else if (act === 'release-now') {
        if (E.confirmRelease(s, 'now')) { GD.SFX.click(); }
      } else if (act === 'release-hold') {
        if (E.confirmRelease(s, 'hold')) { GD.SFX.coin(); }
        else { GD.SFX.bad(); }
      } else if (act === 'random-name') {
        if (s.phase === 'planning') {
          s.plan.name = E.randomGameName();
          var nameInput = byId('plan-name');
          if (nameInput) { nameInput.value = s.plan.name; nameInput.focus(); }
          GD.SFX.click();
        }
      } else if (act === 'theme') {
        GD.SFX.click();
      } else if (act === 'sound') {
        var st = GD.SFX.cycle();
        el.sound.textContent = st.icon;
        el.sound.title = GD.I18N.T('ui.0053') + st.label + GD.I18N.T('ui.0082');
        if (!st.muted) GD.SFX.click();
      }
      UI.render();
    });

    /* 空格：全局暂停 / 继续（输入框里不抢空格） */
    document.addEventListener('keydown', function (ev) {
      if (!s) return;
      var tg = ev.target || {};
      var tag = String(tg.tagName || tg.tag || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      var k = String(ev.key || '');
      var c = String(ev.code || '');
      if (k === ' ' || k === 'Spacebar' || k === 'Space' || c === 'Space') {
        if (ev.preventDefault) ev.preventDefault();
        if (UI.togglePause) UI.togglePause();
      }
    });

    /* 作品名输入：不重建界面，避免打字时输入框失焦 */
    document.addEventListener('input', function (ev) {
      if (!ev.target || ev.target.id !== 'plan-name') return;
      if (!s || !s.plan) return;
      s.plan.name = String(ev.target.value || '').slice(0, 18);
    });
  }

  /* ---------------- 渲染 ---------------- */

  /* 切换语言后需要整页重绘：render 平时靠缓存跳过重建，这里把缓存全清掉 */
UI.rebuild = function () {
  if (!s) return;
  ui.phase = null;
  ui.staffCount = -1;
  ui.logCount = -1;
  ui.microUid = null;
  ui.mktSig = null;
  ui.weekCount = -1;
  ui.revealed = -1;
  ui.totalShown = false;
  UI.render();
};

  function syncPauseBtn() {
    var btn = el.pause || byId('pausebtn');
    if (!btn) return;
    var paused = E.isPaused(s);
    var txt = GD.I18N.T(paused ? 'ui.pause.paused' : 'ui.pause.run');
    if (btn.textContent !== txt) btn.textContent = txt;
    var tip = GD.I18N.T('ui.pause.title');
    btn.setAttribute('title', tip);
    btn.setAttribute('aria-label', tip);
    btn.classList.toggle('paused', paused);
  }

  UI.togglePause = function () {
    if (!s) return false;
    var next = !E.isPaused(s);
    E.setPaused(s, next);
    if (GD.SFX) GD.SFX.click();
    syncPauseBtn();
    return next;
  };

  function tryAutoPause() {
    if (!s || E.isPaused(s)) return false;
    E.setPaused(s, true);
    if (GD.SFX) GD.SFX.click();
    syncPauseBtn();
    return true;
  }

  /* 自动暂停：只在「新出现」的瞬间触发，恢复后同一状态不会再停一次 */
  function checkAutoPause() {
    if (!s || !ui.autoPause) return;
    if (!ui.autoInit) {
      ui.autoInit = true;
      ui.autoLastPhase = s.phase;
      ui.autoLastYear = E.year(s);
      ui.autoLastMicro = s.micro ? s.micro.uid : null;
      return;
    }
    var phase = s.phase;
    if (phase !== ui.autoLastPhase) {
      ui.autoLastPhase = phase;
      if (phase === 'event' && ui.autoPause.event) tryAutoPause();
      if (phase === 'sales' && ui.autoPause.sales) tryAutoPause();
    }
    var mUid = s.micro ? s.micro.uid : null;
    if (mUid != null && mUid !== ui.autoLastMicro) {
      ui.autoLastMicro = mUid;
      if (ui.autoPause.micro) tryAutoPause();
    }
    var yr = E.year(s);
    if (yr !== ui.autoLastYear) {
      ui.autoLastYear = yr;
      if (ui.autoPause.year) tryAutoPause();
    }
  }

UI.render = function () {
    if (!s) return;

    el.money.textContent = money(s.money);
    el.money.classList.toggle('negative', s.money < 0);
    el.fans.textContent = num(s.fans);
    el.rep.textContent = String(Math.round(s.rep || 0));
    el.platform.textContent = E.platformLabel(E.platform(s));
    el.date.textContent = E.dateString(s.day);
    checkAutoPause();
    syncPauseBtn();

    if ((s.yearResults || []).length > (ui.yearCount || 0)) {
      var y = s.yearResults[s.yearResults.length - 1];
      ui.yearCount = s.yearResults.length;
      /* 一年可能拿好几个奖：年度游戏之外还有类型奖和单项奖 */
      var wonIds = Array.isArray(y.won) ? y.won : (y.playerAward ? [] : []);
      var shortOf = function (id) {
        for (var ci = 0; ci < GD.AWARD_CATS.length; ci++) {
          if (GD.AWARD_CATS[ci].id === id) return GD.AWARD_CATS[ci].short;
        }
        return id;
      };
      var gotyWon = wonIds.indexOf('goty') >= 0;
      var others = wonIds.filter(function (id) { return id !== 'goty'; }).map(shortOf);
      var tail = others.length ? GD.I18N.T('ui.0083') + others.join(' / ') : '';
      if (!y.winner) {
        UI.toast('🏆 ' + y.year + GD.I18N.T('ui.0084') +
          (y.playerBrand ? GD.I18N.T('ui.0085') + esc(y.playerBrand) + GD.I18N.T('ui.0086') + esc(y.playerBrandTitle) + GD.I18N.T('ui.0087') : GD.I18N.T('ui.0088')) +
          GD.I18N.T('ui.0018') + y.playerScore + GD.I18N.T('ui.0089') + tail);
        GD.SFX.award();
      } else {
        UI.toast(y.year + GD.I18N.T('ui.0090') + esc(y.winner) + GD.I18N.T('ui.0086') + esc(y.winnerTitle) + GD.I18N.T('ui.0087') + y.winnerScore +
          GD.I18N.T('ui.0091') + y.playerScore + GD.I18N.T('ui.0089') +
          (others.length ? GD.I18N.T('ui.0092') + others.join(' / ') : (gotyWon ? '' : '')));
        GD.SFX.awardLose();
      }
    }

    if (ui.staffCount !== s.staff.length) { ui.staffCount = s.staff.length; buildOffice(); }

    /* 代工完成：只有在真正换了一单的时候才弹（读档进来不补弹） */
    if (s.lastContract && ui.lastContract !== s.lastContract) {
      var lc = s.lastContract;
      ui.lastContract = lc;
      /* 定金接单时已经付过，这里只说尾款，别说成整笔收入 */
      UI.toast(GD.I18N.T('ui.0808') + esc(lc.client) + ' · ' +
        GD.I18N.T('ui.0811') + money(lc.rest == null ? lc.pay : lc.rest));
      GD.SFX.coin();
    }

    if (ui.phase !== s.phase) {
      ui.phase = s.phase;
      buildStage();
    }
    updateStage();
    updateOffice();

    /* 研发完成提示 + 面板进度自刷新 */
    var rdone = (s.research && s.research.done) ? s.research.done.length : 0;
    if (rdone > (ui.researchCount || 0)) {
      ui.researchCount = rdone;
      var lastIt = E.researchById(s.research.done[rdone - 1]);
      if (lastIt) {
        UI.toast(GD.I18N.T('ui.0093') + lastIt.name + ' · ' + lastIt.desc);
        GD.SFX.researchDone();
      }
    } else if (rdone < (ui.researchCount || 0)) {
      ui.researchCount = rdone;
    }
    if (el.research && !el.research.hidden) {
      var act = E.researchActive(s);
      var sig = (act ? act.id : '') + '|' + Math.floor(E.researchProgress(s) * 20);
      if (ui.researchSig !== sig) { ui.researchSig = sig; renderResearch(); }
    }

    if (GD.SFX && GD.SFX.setEra) GD.SFX.setEra(E.year(s));

    /* 垄断度升档：后期唯一的「新目标」，所以值得单独弹一次 */
    if ((s.yearResults || []).length !== ui.domYearCount) {
      ui.domYearCount = (s.yearResults || []).length;
      var dom = E.dominance(s);
      if (ui.domTier != null && dom.tier > ui.domTier && dom.years > 0) {
        UI.toast(GD.I18N.T('ui.0782') + GD.I18N.T('ui.076' + (dom.tier + 1)) +
          GD.I18N.T('ui.0783') + dom.score);
        GD.SFX.award();
        if (el.industry && !el.industry.hidden) renderIndustry();
      }
      ui.domTier = dom.tier;
    }

    /* 世代规则：进入新世代弹提示；带一次性投入的付完也弹一次 */
    var era = E.ruleFor(E.year(s));
    if (era && ui.ruleFrom !== era.from) {
      ui.ruleFrom = era.from;
      UI.toast('🌐 ' + era.from + GD.I18N.T('ui.0094') + era.name + GD.I18N.T('ui.0095') + era.desc + GD.I18N.T('ui.0096') + era.learn + GD.I18N.T('ui.0031'));
      GD.SFX.award();
    }
    var paidN = (s.rulesPaid || []).length;
    if (paidN > (ui.rulesPaidN || 0)) {
      ui.rulesPaidN = paidN;
      UI.toast(GD.I18N.T('ui.0097') + (era ? era.name : GD.I18N.T('ui.0098')) + GD.I18N.T('ui.0099'));
    } else if (paidN < (ui.rulesPaidN || 0)) {
      ui.rulesPaidN = paidN;
    }

    /* 自定时代：新一代开始时提示一次（选卡在行业面板里） */
    var ceFrom = E.customPendingFrom(s);
    if (ceFrom != null && ui.customFrom !== ceFrom) {
      ui.customFrom = ceFrom;
      UI.toast('📜 ' + ceFrom + GD.I18N.T('ui.0100'));
      GD.SFX.award();
    } else if (ceFrom == null) {
      ui.customFrom = null;
    }

    /* 组合收藏：新解锁 / 王牌达成 */
    var news = E.drainComboNews(s);
    for (var ni = 0; ni < news.length; ni++) {
      var it = news[ni];
      var gn = E.genre(it.genre).name, tn = E.theme(it.theme).name;
      if (it.type === 'found') {
        UI.toast(GD.I18N.T('ui.0101') + gn + ' × ' + tn + GD.I18N.T('ui.0102') + it.aff.toFixed(2) + GD.I18N.T('ui.0031'));
        GD.SFX.award();
      } else {
        UI.toast(GD.I18N.T('ui.0103') + gn + ' × ' + tn + GD.I18N.T('ui.0102') + it.aff.toFixed(2) + ' · ' +
          E.comboCount(s) + GD.I18N.T('ui.0104'));
        GD.SFX.click();
      }
    }
    if (news.length && el.archive && !el.archive.hidden) renderArchive();

    /* 员工退休：进员工墙，弹一条提示 */
    var stfNews = E.drainStaffNews(s);
    for (var sti = 0; sti < stfNews.length; sti++) {
      var sn = stfNews[sti];
      UI.toast(GD.I18N.T('ui.stf.newsRetire', { name: sn.name, years: sn.years }));
      if (el.team && !el.team.hidden) renderTeam();
      if (el.archive && !el.archive.hidden) renderArchive();
    }

    /* 对手动向：崛起 / 下滑 */
    var rvNews = E.drainRivalNews(s);
    for (var rvi = 0; rvi < rvNews.length; rvi++) {
      var rvn = rvNews[rvi];
      UI.toast(GD.I18N.T(rvn.type === 'up' ? 'ui.rv.newsUp' : 'ui.rv.newsDown', { name: rvn.name }));
    }

    /* 市场流行：换年时提示一次 */
    var tYear = E.trendFor(E.year(s)).year;
    if (ui.trendYear !== tYear) {
      if (ui.trendYear != null) {
        var tr = E.trendFor(tYear);
        UI.toast('📈 ' + tYear + GD.I18N.T('ui.0105') + E.trendText(tYear) + GD.I18N.T('ui.0106') +
          GD.BAL.trendThemeSales.toFixed(2) + GD.I18N.T('ui.0107') + E.genre(tr.genre).name +
          GD.I18N.T('ui.0102') + GD.BAL.trendGenreSales.toFixed(2) + GD.I18N.T('ui.0031'));
      }
      ui.trendYear = tYear;
    }

    /* 怀旧潮开始时提示一次 */
    var nost = E.nostalgiaFor(E.year(s));
    var nostKey = nost ? nost.from : null;
    if (ui.nostKey !== undefined && ui.nostKey !== nostKey && nost) {
      UI.toast(GD.I18N.T('ui.0108') + E.genre(nost.genre).name + GD.I18N.T('ui.0109') +
        nost.mult.toFixed(2) + GD.I18N.T('ui.0110') + nost.to + GD.I18N.T('ui.0111'));
      GD.SFX.award();
    }
    ui.nostKey = nostKey;

    /* 平台退市 / 快退市提示（每条只弹一次；读档进来不补弹历史） */
    if (!ui.platSeen) ui.platSeen = {};
    var curYear = E.year(s);
    GD.PLATFORMS.forEach(function (p) {
      if (!p.retire) return;
      var goneKey = 'g:' + p.id, warnKey = 'w:' + p.id;
      if (curYear > p.retire) {
        if (!ui.platSeen[goneKey]) {
          ui.platSeen[goneKey] = 1;
          if (ui.platSeenInit) {
            UI.toast('📉 ' + E.platformLabel(p) + GD.I18N.T('ui.0112') +
              GD.I18N.T('ui.0113'));
            GD.SFX.bad();
            if (el.archive && !el.archive.hidden) renderArchive();
          }
        }
      } else if (curYear >= p.retire - (GD.BAL.platformWarnYears || 2)) {
        if (!ui.platSeen[warnKey]) {
          ui.platSeen[warnKey] = 1;
          if (ui.platSeenInit) {
            UI.toast('⚠ ' + E.platformLabel(p) + GD.I18N.T('ui.0114') + p.retire + GD.I18N.T('ui.0115'));
          }
        }
      }
    });
    ui.platSeenInit = 1;

    applyError();
    updateTip();
    if (GD.Office) GD.Office.sync(s);
  };

  /* ---------------- 错误显示 ----------------
   * 主循环出异常时把原因固定显示在底部提示条上，
   * 否则下一次 buildStage 会把它覆盖掉，用户什么也看不到。 */

  /* ---------------- 多存档槽 ----------------
   * 槽位存在 localStorage 的 gameWorkshop.slots（数组，最多 6 个）。
   * 每个槽是快照文本 + 时间 + 概要，不影响主存档。
   */
  var SLOT_KEY = 'gameWorkshop.slots';
  var SLOT_MAX = 6;

  function readSlots() {
    try {
      var raw = localStorage.getItem(SLOT_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function writeSlots(list) {
    try { localStorage.setItem(SLOT_KEY, JSON.stringify(list)); } catch (e) { }
  }

  function slotSummary(st) {
    if (!st) return '';
    var yr = 1972 + Math.floor((st.day || 0) / 360);
    var works = (st.history || []).length;
    return yr + GD.I18N.T('ui.0116') + works + ' · $' + Math.round(st.money || 0).toLocaleString('en-US');
  }
  function readSlowToast() {
    try { return localStorage.getItem('garageStudio.slowToast') === '1'; } catch (e) { return false; }
  }
  function writeSlowToast(v) {
    try { localStorage.setItem('garageStudio.slowToast', v ? '1' : '0'); } catch (e) { }
  }

  var AUTO_PAUSE_KEY = 'gameWorkshop.autoPause';
  function readAutoPause() {
    try {
      var raw = localStorage.getItem(AUTO_PAUSE_KEY);
      var o = raw ? JSON.parse(raw) : null;
      if (!o || typeof o !== 'object') o = {};
      return { micro: !!o.micro, event: !!o.event, sales: !!o.sales, year: !!o.year };
    } catch (e) {
      return { micro: false, event: false, sales: false, year: false };
    }
  }
  function writeAutoPause() {
    try { localStorage.setItem(AUTO_PAUSE_KEY, JSON.stringify(ui.autoPause)); } catch (e) { }
  }

  function applyError() {
    if (!el.hint) return;
    if (ui.lastError) {
      el.hint.classList.add('err');
      el.hint.textContent = '⚠ ' + ui.lastError;
    } else if (el.hint.classList.contains('err')) {
      el.hint.classList.remove('err');
    }
  }

  /* ---------------- 底部 tips ----------------
   * 内容在 js/tips.js（GD.TIPS），这里只负责随机播放。
   * 优先级：报错 > 上下文提示（刚设的几秒内）> tips。 */

  var HINT_HOLD = 6000;    // 上下文提示压住 tips 的时长
  var TIP_EVERY = 12000;   // 多久换下一条

  function setHint(text) {
    if (!el.hint) return;
    el.hint.textContent = text || '';
    el.hint.classList.remove('err');
    ui.hintAt = Date.now();
  }

  /* 随机挑一条，别和上一条重复（只有 1 条时就一直是它） */
  function pickTipIndex(n, last) {
    if (n <= 1) return 0;
    var i = Math.floor(Math.random() * n);
    if (i === last) i = (i + 1) % n;
    return i;
  }

  function tipText(t) {
    if (typeof t === 'string') return t;
    if (!t) return '';
    var cur = (GD.I18N && GD.I18N.current) ? GD.I18N.current() : 'zh';
    return t[cur] || t.zh || '';
  }

  function updateTip() {
    if (!el.hint || !GD.TIPS || !GD.TIPS.length) return;
    if (el.hint.classList.contains('err')) return;                     // 报错优先
    if (Date.now() - (ui.hintAt || 0) < HINT_HOLD) return;             // 刚给过提示
    var now = Date.now();
    /* 第一次显示：随机挑一条；之后每 TIP_EVERY 再随机换 */
    if (ui.tipIdx == null) {
      ui.tipIdx = pickTipIndex(GD.TIPS.length, -1);
      ui.tipAt = now;
    } else if (now - (ui.tipAt || 0) > TIP_EVERY) {
      ui.tipAt = now;
      ui.tipIdx = pickTipIndex(GD.TIPS.length, ui.tipIdx);
    }
    var txt = tipText(GD.TIPS[ui.tipIdx]);
    /* 这里必须直接写 textContent：走 setHint 会把「刚给过提示」的时间戳一直刷新，
     * tips 就永远换不下去了。 */
    if (el.hint.textContent !== txt) el.hint.textContent = txt;
  }

  /* 切语言后要立刻换掉当前这条 tip */
  UI.refreshTips = function () {
    ui.tipAt = 0;
    updateTip();
  };

  UI.showError = function (text) {
    ui.lastError = text || '';
    applyError();
  };

  /* ---------------- 浮层提示 ----------------
   * 年度奖项、研发完成这类「不需要打断操作」的消息走这里。
   * 之前 UI.toast 被调用但根本没实现，一结算年度奖项就抛异常把主循环打死。 */

  UI.toast = function (text) {
    var box = byId('toasts');
    if (!box || !text) return;
    var node = document.createElement('div');
    node.className = 'toast';
    node.textContent = String(text);
    box.appendChild(node);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    window.setTimeout(function () {
      node.classList.add('out');
      window.setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 400);
    }, ui.slowToast ? 8000 : 4200);
  };

  function buildStage() {
    el.review.hidden = true;
    el.event.hidden = true;

    if (s.phase === 'planning') { ui.planSig = ''; buildPlanning(); }
    else if (s.phase === 'developing') buildDeveloping();
    else if (s.phase === 'event') buildEvent();
    else if (s.phase === 'review') buildReview();
    else if (s.phase === 'release') buildRelease();
    else if (s.phase === 'sales') buildSales();
    else if (s.phase === 'done') buildDone();
    else if (s.phase === 'ending') { GD.SFX.ending(); buildEnding(); }
    else if (s.phase === 'bankrupt') { ui.bankStep = 1; buildBankrupt(); }
  }

  function updateStage() {
    if (s.phase === 'planning') {
      /* 老存档 / 换类型后题材可能还锁着，先纠正再算签名，避免多重建一帧 */
      E.ensurePlanContent(s);
      E.ensurePlanCombo(s);
      /* 选中的平台可能已经退市了，换到最新可用平台 */
      E.ensurePlanPlatform(s);
      /* 平台必须进签名：否则换平台不会重建企划界面，要再点别的按钮才生效 */
      var sig = s.plan.genre + '|' + s.plan.theme + '|' + s.plan.leader + '|' + s.plan.platform +
        '|' + (s.plan.sequel == null ? '' : s.plan.sequel) + '|' + (s.plan.coop || '') +
        '|' + (s.plan.scale || 'mid') + '|' + E.year(s);
      if (sig !== ui.planSig) { ui.planSig = sig; buildPlanning(); }
    } else if (s.phase === 'developing') {
      var bar = byId('dev-bar');
      /* 代工：只更新进度条和剩余天数，别的不碰 */
      if (s.project && s.project.contract) {
        if (bar) {
          bar.style.width = (s.project.progress * 100).toFixed(1) + '%';
          var pctC = byId('dev-pct');
          if (pctC) pctC.textContent = Math.round(s.project.progress * 100) + '%';
          var daysC = byId('dev-days');
          if (daysC) {
            daysC.textContent = Math.max(0, Math.ceil(s.project.contract.days * (1 - s.project.progress)));
          }
        }
        return;
      }
      if (bar) {
        bar.style.width = (s.project.progress * 100).toFixed(1) + '%';
        byId('dev-pct').textContent = Math.round(s.project.progress * 100) + '%';
        byId('dev-phase').textContent = E.devPhase(s);
        byId('dev-q').textContent = GD.I18N.T('ui.0117') + E.liveQuality(s).toFixed(1);

        var pd = E.projectedReleaseDay(s);
        var w = E.windowAt(pd);
        var nx = E.nextWindow(pd);
        var dateEl = byId('dev-date');
        var winEl = byId('dev-window');
        if (dateEl && winEl) {
          dateEl.textContent = E.dateString(pd).replace(/^\d+ 年 /, '');
          if (w) {
            winEl.textContent = w.name + ' ×' + w.mult.toFixed(2);
            winEl.className = 'tag good';
          } else {
            winEl.textContent = GD.I18N.T('ui.0118') + nx.win.name + GD.I18N.T('ui.0119') + Math.round(nx.days) + GD.I18N.T('ui.0120');
            winEl.className = 'tag';
          }
        }

        var btns = document.querySelectorAll('#modes [data-mode]');
        for (var i = 0; i < btns.length; i++) {
          btns[i].classList.toggle('on', btns[i].getAttribute('data-mode') === s.project.mode);
        }

        if (s.project.log.length !== ui.logCount) {
          ui.logCount = s.project.log.length;
          var logEl = byId('devlog');
          if (logEl) {
        logEl.innerHTML = s.project.log.slice(-4).map(function (line, i) {
          var at = s.project.log.length - Math.min(4, s.project.log.length) + i;
          return '<div class="line">' + esc(E.logLine(s, at)) + '</div>';
          }).join('');
        }
          }

        if (s.micro) {
          if (ui.microUid !== s.micro.uid) { ui.microUid = s.micro.uid; renderMicro(); }
          var fill = byId('micro-fill');
          if (fill) fill.style.width = Math.max(0, (s.micro.ttl / GD.BAL.microTtl) * 100) + '%';
        } else if (ui.microUid) {
          ui.microUid = null;
          var mEl = byId('micro');
          if (mEl) mEl.hidden = true;
        }
        updateBugs();
      }
    } else if (s.phase === 'review') {
      updateReview();
    } else if (s.phase === 'sales') {
      updateSales();
    }
  }

  /* ---------------- 企划 ---------------- */

  /* 创业宣言：只在全新一局的最开始出现一次 */
  function buildDeclaration() {
    var html = '<div class="declare">' +
      GD.I18N.T('ui.0121') +
      GD.I18N.T('ui.0122') +
      '<div class="declare-list">';
    GD.DECLARATIONS.forEach(function (d) {
      html += '<button class="dec" data-dec="' + d.id + '">' +
        '<b>' + esc(d.name) + '</b>' +
        '<span class="dec-desc">' + esc(d.desc) + '</span>' +
        '<span class="dec-tip">' + esc(d.tip) + '</span>' +
        '</button>';
    });
    html += '</div></div>';
    el.stage.innerHTML = html;
    setHint(GD.I18N.T('ui.0123'));
  }

  /* 开局剧本：比创业宣言更早出现一次 */
  function buildScenario() {
    if (ui.scnMonoPick) {
      var mh = '<div class="declare">' +
        GD.I18N.T('ui.scn.pickGenre') +
        GD.I18N.T('ui.scn.pickGenreSub') +
        '<div class="scn-genres">';
      GD.GENRES.forEach(function (g) {
        mh += '<button class="dec scn-gen" data-scng="' + g.id + '">' +
          '<b>' + g.icon + ' ' + esc(g.name) + '</b></button>';
      });
      mh += '</div><div class="scn-back-wrap"><button class="ghost tiny" data-scn-back="1">' +
        GD.I18N.T('ui.scn.back') + '</button></div></div>';
      el.stage.innerHTML = mh;
      setHint(GD.I18N.T('ui.scn.pickGenreSub'));
      return;
    }
    var html = '<div class="declare">' +
      GD.I18N.T('ui.scn.title') +
      GD.I18N.T('ui.scn.sub') +
      '<div class="declare-list">';
    (GD.SCENARIOS || []).forEach(function (d) {
      html += '<button class="dec" data-scn="' + d.id + '">' +
        '<b>' + esc(d.name) + '</b>' +
        '<span class="dec-desc">' + esc(d.desc) + '</span>' +
        '<span class="dec-tip">' + esc(d.tip) + '</span>' +
        '</button>';
    });
    html += '</div></div>';
    el.stage.innerHTML = html;
    setHint(GD.I18N.T('ui.scn.hint'));
  }

  function buildPlanning() {
    if (E.needScenario(s)) { buildScenario(); return; }
    if (E.needDeclaration(s)) { buildDeclaration(); return; }
    var p = E.preview(s, s.plan);
    var g = E.genre(s.plan.genre), t = E.theme(s.plan.theme);
    var leader = E.staffById(s, s.plan.leader);

    var html = '<div class="plan">';

    /* 今年什么卖得动 */
    var trend = E.trendFor(E.year(s));
    var trNames = trend.themes.map(function (id) { return E.theme(id).name; }).join(' / ');
    html += '<div class="trend-bar">' +
      GD.I18N.T('ui.0124') +
      '<b>' + esc(trNames) + '</b>' +
      GD.I18N.T('ui.0125') + GD.BAL.trendThemeSales.toFixed(2) + '</span>' +
      '<span class="trend-dot">·</span>' +
      '<b>' + esc(E.genre(trend.genre).name) + '</b>' +
      GD.I18N.T('ui.0126') + GD.BAL.trendGenreSales.toFixed(2) + '</span>' +
      '</div>';

    /* 怀旧潮 */
    var nost = E.nostalgiaFor(E.year(s));
    if (nost) {
      html += GD.I18N.T('ui.0127') + esc(E.genre(nost.genre).name) +
        ' <b>×' + nost.mult.toFixed(2) + '</b>' +
        '<span class="dim">' + nost.from + '–' + nost.to + GD.I18N.T('ui.0128');
    }

    /* NG+ 标记 */
    if ((s.ng || 0) > 0) {
      html += GD.I18N.T('ui.0129') + s.ng + GD.I18N.T('ui.0130') + GD.BAL.ngTimeSpeed +
        GD.I18N.T('ui.0131') + (2 + GD.BAL.ngComboBonus) + GD.I18N.T('ui.0132') + E.comboCount(s) + ' / 100</div>';
    }
    /* 当前剧本 */
    if (s.scenario && s.scenario !== 'standard') {
      var scnDef = E.scenarioDef(s.scenario);
      html += '<div class="scn-chip">' + GD.I18N.T('ui.scn.active') +
        esc(scnDef ? scnDef.name : s.scenario) +
        (s.scenarioGenre ? ' · ' + esc(E.genre(s.scenarioGenre).name) : '') + '</div>';
    }

  /* 开局内容解锁进度：再做 N 部作品即可解锁：类型 / 题材 / 规模 */
  var nu = E.nextUnlock(s);
  if (nu) {
    var UNLOCK_KEY = { genres: 'ui.0730', themes: 'ui.0731', scales: 'ui.0732' };
    var nuKey = UNLOCK_KEY[nu.key];
    var nuLabel = nuKey ? GD.I18N.T(nuKey) : '';
    if (!nuLabel || nuLabel === nuKey) nuLabel = nu.label || '';
    html += '<div class="unlock-hint"><b>' + GD.I18N.T('ui.0710') + nu.left +
      GD.I18N.T('ui.0711') + nuLabel + '</b></div>';
  }

    html += GD.I18N.T('ui.0133');
    var availG = E.availableGenres(s).map(function (x) { return x.id; });
    GD.GENRES.forEach(function (x) {
      var open = availG.indexOf(x.id) >= 0;
      var hot = E.trendIsHotGenre(E.year(s), x.id);
      var cls = 'chip' + (x.id === s.plan.genre ? ' on' : '') + (open ? '' : ' lock') + (hot ? ' hot' : '');
      html += '<button class="' + cls + '"' + (open ? '' : ' disabled title="' + esc(GD.I18N.T('ui.0138')) + '"') +
        ' data-plan="genre:' + x.id + '">' +
        '<span class="ci">' + (open ? x.icon : '🔒') + '</span>' + esc(x.name) +
        (hot && open ? GD.I18N.T('ui.0134') : '') + '</button>';
    });
    html += '</div></div>';

    var availT = E.availableThemes(s, s.plan.genre).map(function (x) { return x.id; });
    var themesOpen = 0;
    GD.THEMES.forEach(function (x) {
      if (availT.indexOf(x.id) >= 0 && E.comboUnlocked(s, s.plan.genre, x.id)) themesOpen++;
    });
    html += GD.I18N.T('ui.0135') +
      GD.I18N.T('ui.0136') + themesOpen + ' / ' + GD.THEMES.length + '</span>' +
      '</div><div class="chips">';
    GD.THEMES.forEach(function (x) {
      var avail = availT.indexOf(x.id) >= 0;
      var open = avail && E.comboUnlocked(s, s.plan.genre, x.id);
      var hot = E.trendIsHotTheme(E.year(s), x.id);
      var cls = 'chip' + (x.id === s.plan.theme ? ' on' : '') + (open ? '' : ' lock') + (hot ? ' hot' : '');
      var tip = open ? (hot ? GD.I18N.T('ui.0137') + GD.BAL.trendThemeSales.toFixed(2) : '') : GD.I18N.T('ui.0138');
      html += '<button class="' + cls + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + (open ? '' : ' disabled') +
        ' data-plan="theme:' + x.id + '">' +
        '<span class="ci">' + (open ? x.icon : '🔒') + '</span>' + esc(x.name) +
        (hot && open ? GD.I18N.T('ui.0134') : '') + '</button>';
    });
    html += '</div></div>';

    /* 续作：销量够高的旧作可以接着做（会自动切回原作的类型与题材） */
    var seqs = E.sequelCandidates(s);
    if (seqs.length) {
      html += GD.I18N.T('ui.0139') +
        GD.I18N.T('ui.0140') + num(GD.BAL.sequelMinCopies) + GD.I18N.T('ui.0141') +
        '<div class="chips">';
      html += '<button class="chip' + (s.plan.sequel == null || s.plan.sequel === '' ? ' on' : '') +
        GD.I18N.T('ui.0142');
      seqs.forEach(function (q) {
        html += '<button class="chip' + (String(s.plan.sequel) === String(q.index) ? ' on' : '') +
          '" data-plan="sequel:' + q.index + '">' + esc(q.seriesTitle) + ' ' + q.seq +
          '<span class="ci">' + num(q.copies) + '</span></button>';
      });
      html += '</div></div>';
    }

    var seqPlan = E.planSequel(s);
    var placeholder = seqPlan
      ? seqPlan.seriesTitle + ' ' + seqPlan.seq
      : g.name + '·' + t.name;

    html += GD.I18N.T('ui.0143') +
      '<div class="name-row">' +
      '<input class="plan-name" id="plan-name" maxlength="18" autocomplete="off" spellcheck="false" ' +
      'placeholder="' + esc(placeholder) + '" value="' + esc(s.plan.name || '') + '">' +
      GD.I18N.T('ui.0144') +
      '</div></div>';

    html += GD.I18N.T('ui.0145');
    E.availablePlatforms(s).forEach(function (x) {
      var pop = E.popMult(x, E.year(s));
      var mark = pop >= 1.1 ? '▲' : pop >= 0.8 ? '●' : '▼';
      var dying = E.retiringSoon(s, x);
      html += '<button class="chip' + (x.id === s.plan.platform ? ' on' : '') + (dying ? ' dying' : '') +
        '" data-plan="platform:' + x.id + '"' +
        (dying ? ' title="' + esc(x.retire + GD.I18N.T('ui.0146')) + '"' : '') + '>' +
        esc(E.platformLabel(x)) +
        '<span class="ci">' + mark + '</span>' +
        (dying ? '<span class="hot-tag dying-tag">' + x.retire + GD.I18N.T('ui.0147') : '') + '</button>';
    });
    html += '</div></div>';

    html += GD.I18N.T('ui.0148');
    s.staff.forEach(function (x) {
      html += '<button class="chip' + (x.id === s.plan.leader ? ' on' : '') + '" data-plan="leader:' + x.id + '">' +
        '<span class="ci">' + esc(x.name.charAt(0)) + '</span>' + esc(x.name) + '</button>';
    });
    html += '</div></div>';

    html += GD.I18N.T('ui.0149');
    var availS = E.availableScales(s).map(function (x) { return x.id; });
    GD.SCALES.forEach(function (x) {
      var open = availS.indexOf(x.id) >= 0;
      var on = (s.plan.scale || 'mid') === x.id;
      html += '<button class="chip' + (on ? ' on' : '') + (open ? '' : ' lock') + '"' +
        (open ? '' : ' disabled') + ' data-plan="scale:' + x.id + '" title="' +
        esc(open ? x.desc : GD.I18N.T('ui.0138')) + '">' +
        (open ? '' : '<span class="ci">🔒</span>') + esc(x.name) +
        GD.I18N.T('ui.0150') + x.cost.toFixed(2) + '</span></button>';
    });
    html += '</div></div>';
    /* 联合开发：找一家对手一起做 */
    var coopList = E.coopOptions(s);
    if (coopList.length) {
      html += GD.I18N.T('ui.0151') +
        GD.I18N.T('ui.0152') +
        Math.round(GD.BAL.coopRevenueShare * 100) + GD.I18N.T('ui.0153');
      html += '<button class="chip' + (!s.plan.coop ? ' on' : '') + GD.I18N.T('ui.0154');
      coopList.forEach(function (r) {
        var ci = E.coopInfo(s, r, s.plan.genre);
        html += '<button class="chip' + (s.plan.coop === r.id ? ' on' : '') +
          (ci.match ? ' hot' : '') + '" data-plan="coop:' + r.id + '">' + esc(r.name) +
          '<span class="ci">' + esc(E.genre(r.genre).name) + (ci.match ? GD.I18N.T('ui.0155') : '') + '</span></button>';
      });
      html += '</div></div>';
    }

    html += '<div class="preview">' +
      GD.I18N.T('ui.0156') + esc(g.name) + ' · ' + esc(t.name) + '</b></div>' +
      (p.sequel
        ? GD.I18N.T('ui.0157') + esc(p.sequel.title) + GD.I18N.T('ui.0158') + p.sequel.seq + GD.I18N.T('ui.0159') +
          GD.BAL.sequelSales.toFixed(2) + '</b></div>'
        : '') +
      GD.I18N.T('ui.0160') + (p.affinity >= 1.2 ? 'good' : p.affinity < 0.95 ? 'bad' : '') + '">×' + p.affinity.toFixed(2) + '</b></div>' +
      GD.I18N.T('ui.0161') + (p.trend > 1 ? 'good' : '') + '">×' + p.trend.toFixed(2) + '</b></div>' +
      GD.I18N.T('ui.0162') + p.scoreLow + ' – ' + p.scoreHigh + ' / 40</b></div>' +
      GD.I18N.T('ui.0163') + p.duration.toFixed(0) + GD.I18N.T('ui.0164') +
      GD.I18N.T('ui.0165') + money(p.cost) + '</b></div>' +
      GD.I18N.T('ui.0166') + E.effInstall(s, E.platform(s)).toFixed(1) + '</b></div>' +
      GD.I18N.T('ui.0167') + esc(staffName(leader)) + '</b></div>' +
      GD.I18N.T('ui.0168') + esc(p.scale.name) + GD.I18N.T('ui.0169') +
        p.scale.cost.toFixed(2) + GD.I18N.T('ui.0170') + p.scale.sales.toFixed(2) + GD.I18N.T('ui.0171') +
      (p.coop
        ? GD.I18N.T('ui.0172') + esc(p.coop.name) +
          GD.I18N.T('ui.0173') + p.coop.qualityMul.toFixed(2) + GD.I18N.T('ui.0170') + p.coop.salesMul.toFixed(2) +
          GD.I18N.T('ui.0174') + Math.round(p.coop.share * 100) + GD.I18N.T('ui.0175')
        : '') +
      '</div>';

    /* 代工：企划期可以接一单外包换现金。
     * 报价只报销一部分工资，所以人越多越可能亏 —— 界面上直接标出来。 */
    var cl = E.contractList(s);
    if (cl.length) {
      html += '<div class="plan-group"><div class="plan-label">' + GD.I18N.T('ui.0800') +
        '<span class="plan-label-hint">' + GD.I18N.T('ui.0810') + '</span></div>' +
        '<div class="contracts">';
      cl.forEach(function (o) {
        html += '<button class="contract' + (o.worth ? '' : ' bad') + '" data-act="contract:' + o.index + '"' +
          (o.worth ? '' : ' title="' + esc(GD.I18N.T('ui.0807')) + '"') + '>' +
          '<b>' + esc(o.client) + '</b>' +
          '<span class="c-desc">' + esc(E.genre(o.genre).name) + ' × ' + esc(E.theme(o.theme).name) + '</span>' +
          '<span class="c-days">' + o.days + GD.I18N.T('ui.0801') + '</span>' +
          '<span class="c-pay">' + money(o.pay) + '</span>' +
          '<em class="' + (o.net >= 0 ? 'good' : 'bad') + '">' +
          (o.net >= 0 ? '+' : '−') + money(Math.abs(o.net)) + '</em>' +
          '</button>';
      });
      html += '</div></div>';
    }

    /* 用真实授权费判定，不要用 BAL.license：两者不是一回事，
     * 而且第一部作品免授权费。判定不一致会导致按钮可点但立项失败。 */
    var enough = s.money >= E.startLicense(s);
    html += '<div class="plan-actions">';
    html += '<button class="primary big" data-act="go"' + (enough ? '' : ' disabled') + GD.I18N.T('ui.0176');
    if (!enough) html += GD.I18N.T('ui.0813') + '</button>';
    html += '</div>';

    html += '</div>';
    el.stage.innerHTML = html;
    setHint(GD.I18N.T('ui.0178'));
  }

  /* ---------------- 开发 ---------------- */

  function buildDeveloping() {
    if (s.project && s.project.contract) return buildContractDev();
    var g = E.genre(s.plan.genre), t = E.theme(s.plan.theme);
    /* 每秒烧掉的钱 = 日薪总和 × 每秒天数 × 制作倍率
     * （老代码用的是 GD.BAL.salaryPerDay，这个字段根本不存在，所以一直显示 -$NaN） */
    var burn = E.teamSalary(s) * GD.BAL.daysPerSecond * E.prodMult(s);
    if (!isFinite(burn)) burn = 0;
    el.stage.innerHTML =
      '<div class="dev">' +
      '<div class="dev-head">' +
      GD.I18N.T('ui.0179') + esc(E.gameName(s)) + GD.I18N.T('ui.0180') +
      '<span class="dev-cost">-$' + Math.round(burn).toLocaleString('en-US') + GD.I18N.T('ui.0181') +
      '</div>' +
      '<div class="bar"><i id="dev-bar" style="width:0%"></i></div>' +
      '<div class="dev-meta">' +
      GD.I18N.T('ui.0182') +
      '<span id="dev-pct">0%</span>' +
      GD.I18N.T('ui.0183') +
      '</div>' +
      '<div class="dev-forecast">' +
      GD.I18N.T('ui.0184') +
      '<span class="tag" id="dev-window">—</span>' +
      '</div>' +
      '<div class="modes" id="modes">' +
      GD.I18N.T('ui.0185') +
      GD.I18N.T('ui.0186') +
      GD.I18N.T('ui.0187') +
      '</div>' +
      '<div class="micro-slot"><div class="micro" id="micro" hidden></div></div>' +
      '<div class="bug-bar">' + GD.I18N.T('ui.0720') +
      '<b id="bug-n">' + ((s.project && s.project.bugFixed) || 0) + '</b>' +
      GD.I18N.T('ui.0721') +
      '<b id="bug-b">' + E.bugBonusPct(s.project).toFixed(1) + '%</b>' +
      '</div>' +
      '<div class="bug-layer" id="bug-layer"></div>' +
      '<div class="devlog" id="devlog"></div>' +
      '</div>';
    setHint(GD.I18N.T('ui.0188'));
    ui.logCount = -1;
    ui.microUid = null;
    ui.bugs = null;
    ui.bugPausedAt = 0;
  }

  /* 代工中的开发面板：没有档位、没有小决定、没有虫子，就是一个工期条 */
  function buildContractDev() {
    var c = s.project.contract;
    var burn = E.teamSalary(s) * GD.BAL.daysPerSecond * E.prodMult(s);
    if (!isFinite(burn)) burn = 0;
    el.stage.innerHTML =
      '<div class="dev">' +
      '<div class="dev-head">' +
      GD.I18N.T('ui.0802') + esc(c.client) + ' · ' +
      esc(E.genre(c.genre).name) + ' × ' + esc(E.theme(c.theme).name) +
      '<span class="dev-cost">-$' + Math.round(burn).toLocaleString('en-US') + GD.I18N.T('ui.0181') +
      '</div>' +
      '<div class="bar"><i id="dev-bar" style="width:0%"></i></div>' +
      /* 代工只有两项，用 space-between 会被顶到两端，所以单独用 .contract 修饰成靠左紧排 */
      '<div class="dev-meta contract">' +
      '<span>' + GD.I18N.T('ui.0803') + '<b id="dev-days">' + c.days + '</b>' + GD.I18N.T('ui.0801') + '</span>' +
      '<span class="sep">·</span>' +
      '<span id="dev-pct">0%</span>' +
      '</div>' +
      '<div class="dev-forecast">' +
      GD.I18N.T('ui.0804') + '<span class="tag good">' + money(c.pay) + '</span>' +
      '</div>' +
      '<div class="bug-bar">' + GD.I18N.T('ui.0805') +
      '<b>' + (s.contractDone || 0) + '</b></div>' +
      '</div>';
    setHint(GD.I18N.T('ui.0806'));
  }

  /* ---------------- 捉虫小游戏 ---------------- */

  function syncBugBar() {
    var n = byId('bug-n'), p = byId('bug-b');
    if (n && s.project) n.textContent = String(s.project.bugFixed || 0);
    if (p && s.project) p.textContent = E.bugBonusPct(s.project).toFixed(1) + '%';
  }

  function squashBugEl(el) {
    var b = ui.bugs;
    if (!b) return;
    var uid = Number(el.getAttribute('data-bug'));
    var idx = -1;
    for (var i = 0; i < b.list.length; i++) if (b.list[i].uid === uid) { idx = i; break; }
    if (idx < 0) return;
    var it = b.list[idx];

    /* 彩蛋：叫 BUG 的东西，自己有点 BUG 也很合理。
     * 点了没修掉，虫子还在原地，可以再点。 */
    if (E.rollBugMiss()) {
      el.classList.remove('missed');
      /* 强制重排，让抖动动画能重复触发 */
      void el.offsetWidth;
      el.classList.add('missed');
      GD.SFX.bad();
      UI.toast(GD.I18N.T('ui.0795'));
      return;
    }

    /* 顽固 bug 要连点两下：第一下只是裂开 */
    if (it.hp > 1) {
      it.hp--;
      el.classList.add('hit');
      GD.SFX.click();
      UI.toast(GD.I18N.T('ui.0725'));
      return;
    }

    b.list.splice(idx, 1);
    el.classList.add('squash');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);

    var n = E.squashBug(s, it.worth);
    if (n) {
      GD.SFX.coin();
      UI.toast(GD.I18N.T('ui.0722') + E.bugBonusPct(s.project).toFixed(1) + '%');
    } else {
      GD.SFX.click();
      UI.toast(GD.I18N.T('ui.0724'));
    }
    syncBugBar();
  }

  /* 可交互的东西：虫子绝不能压在这些上面，否则玩家瞄准虫子时
   * 会误触限时抉择、档位按钮这类一点就生效的控件。 */
  var BUG_AVOID = 'button,a,input,select,textarea,' +
    '[data-act],[data-mode],[data-micro],[data-plan],.micro,.modes .chip';

  /* 虫子正下方压着的是不是可交互元素。
   * 虫子本身 z-index 最高，所以 elementsFromPoint 里跳过自己看下一个。 */
  function bugUnderUnsafe(node, x, y) {
    var stack = document.elementsFromPoint(x, y);
    for (var i = 0; i < stack.length; i++) {
      var el = stack[i];
      if (!el || el === node || (el.closest && el.closest('.bug'))) continue;
      if (!el.closest) return false;
      return !!el.closest(BUG_AVOID);
    }
    return true;   /* 底下什么都没有（跑到卡片外了），按不安全处理 */
  }

  /* 小决定是普通流内元素、在虫层下面，elementsFromPoint 看不到它，
   * 所以单独按矩形判断新虫会不会压到弹窗。 */
  function bugOverMicro(r) {
    var m = byId('micro');
    if (!m || m.hidden) return false;
    var mr = m.getBoundingClientRect();
    if (!mr.width || !mr.height) return false;
    return !(r.right < mr.left || r.left > mr.right || r.bottom < mr.top || r.top > mr.bottom);
  }

  /* 虫子的中心 + 四个内缩角都要落在安全位置才算数 */
  function bugSpotSafe(node, r) {
    var w = r.width, h = r.height;
    var pts = [
      [r.left + w / 2, r.top + h / 2],
      [r.left + w * 0.22, r.top + h * 0.22],
      [r.left + w * 0.78, r.top + h * 0.22],
      [r.left + w * 0.22, r.top + h * 0.78],
      [r.left + w * 0.78, r.top + h * 0.78]
    ];
    for (var i = 0; i < pts.length; i++) {
      if (bugUnderUnsafe(node, pts[i][0], pts[i][1])) return false;
    }
    return true;
  }

  /* 虫子的活动范围：卡片 ∩ 视口 ∩ 底部提示条上方，
   * 并且优先收在「开发日志右侧」——那块基本是空白，
   * 左半边留给日志文字，虫子在那儿不挡阅读、也不挨着按钮。 */
  function bugSpawnBox(layer, size) {
    var lr = layer.getBoundingClientRect();
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var foot = document.querySelector('footer.hint');
    var fr = foot ? foot.getBoundingClientRect() : null;

    var topLimit = Math.max(lr.top, 0);
    var bottomLimit = Math.min(lr.bottom, vh, fr ? fr.top : vh);
    var leftLimit = Math.max(lr.left, 0);
    var rightLimit = Math.min(lr.right, vw);
    if (rightLimit - leftLimit < size + 10 || bottomLimit - topLimit < size + 10) return null;

    /* 竖向：优先日志那一带；日志还没渲染出来就退回下半个卡片 */
    var top = topLimit, bottom = bottomLimit;
    var log = byId('devlog');
    if (log) {
      var lg = log.getBoundingClientRect();
      var t = Math.max(lg.top, topLimit);
      var b = Math.min(lg.bottom, bottomLimit);
      if (b - t >= size + 10) { top = t; bottom = b; }
    }
    if (bottom - top < size + 10) {
      top = topLimit + (bottomLimit - topLimit) * 0.55;
      bottom = bottomLimit;
    }
    if (bottom - top < size + 10) return null;

    /* 横向：只占右边一条，宽度不超过卡片的三分之一（手机上也够放） */
    var span = rightLimit - leftLimit;
    var bandW = Math.min(Math.max(size + 14, span * 0.34), span);
    var left = rightLimit - bandW;

    return { x: left - lr.left, y: top - lr.top, w: bandW, h: bottom - top };
  }

  /* 在安全区里放一只：放好就自检，压到按钮或文字外就换位置。
   * 试满还不行就这轮不冒（宁可没有，也不给一个点了会误触的虫子）。 */
  function placeBug(node, layer) {
    /* 尺寸自己量：手机上普通虫是 38px、顽固虫 40px，别写死。
     * offsetWidth 是布局尺寸，不受进场动画的 scale 影响。 */
    var size = Math.max(node.offsetWidth || 0, node.offsetHeight || 0) || 34;
    var box = bugSpawnBox(layer, size);
    if (!box) return false;
    var pad = 4;
    var maxX = box.w - size - pad * 2;
    var maxY = box.h - size - pad * 2;
    if (maxX < 0 || maxY < 0) return false;

    for (var attempt = 0; attempt < 20; attempt++) {
      var x = box.x + pad + Math.random() * maxX;
      var y = box.y + pad + Math.random() * maxY;
      node.style.left = x.toFixed(1) + 'px';
      node.style.top = y.toFixed(1) + 'px';
      var r = node.getBoundingClientRect();
      var hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit === node && bugSpotSafe(node, r) && !bugOverMicro(r)) return true;
    }
    return false;
  }

  /* 每帧调用：冒 bug、爬动、到点溜走（溜走不扣任何东西） */
  function updateBugs() {
    var layer = byId('bug-layer');
    if (!layer || !s.project) return;
    var c = E.bugConf();
    if (!c.everyMin) return;

    var now = Date.now() / 1000;
    var b = ui.bugs;
    if (!b) {
      b = ui.bugs = { next: now + (c.firstIn || 4), list: [], uid: 0 };
      layer.innerHTML = '';
    }

    var pr = s.project.progress;

    /* 小决定和虫子都是限时的，撞在一起玩家顾不过来：选小决定那几秒，
     * 虫子白白溜走。所以小决定显示期间把虫子计时冻住，
     * 关掉之后把冻住的时长补回给每只虫子（和下一次出虫）。 */
    var pausedGame = !!s.paused;
    var frozen = !!s.micro || pausedGame;
    if (frozen && !ui.bugPausedAt) {
      ui.bugPausedAt = now;
    } else if (!frozen && ui.bugPausedAt) {
      var held = now - ui.bugPausedAt;
      ui.bugPausedAt = 0;
      if (held > 0) {
        b.next += held;
        for (var pi = 0; pi < b.list.length; pi++) b.list[pi].die += held;
      }
    }

    /* 版面变了（日志行数变化）会让绝对定位的虫子落到按钮上面去，所以变了就重新验一遍位置。
     * 但小决定弹出时卡片会变高、日志整体下移：这时候重排会把虫子挤到小决定底下，
     * 放不下就被当成「溜走」收掉 —— 玩家看到的就是「小决定一来虫子全没了」。
     * 这段时间计时本来就是冻住的，位置也一并冻住，等小决定关掉再重排。 */
    var logEl = byId('devlog');
    /* 注意：sig 里不要放 s.micro —— 小决定弹出/收起会让 sig 变一次，进而
     * 触发整轮重排；而虫子此时位置本来就是冻结的，重排反而可能把它们判成
     * 不安全收掉。版面是否真的变了，只看日志/虫层/视口尺寸。 */
    var sig = (logEl ? Math.round(logEl.getBoundingClientRect().height) : 0) +
      '|' + Math.round(layer.getBoundingClientRect().height) +
      '|' + Math.round(window.innerHeight) + '|' + Math.round(window.innerWidth);
    if (!frozen && b.sig !== sig) {
      b.sig = sig;
      for (var vi = b.list.length - 1; vi >= 0; vi--) {
        var vb = b.list[vi];
        if (!vb.el || !vb.el.parentNode) { b.list.splice(vi, 1); continue; }
        if (bugSpotSafe(vb.el, vb.el.getBoundingClientRect())) continue;
        /* 挪到安全位置；挪不动就收回，绝不留一个会误触的虫子 */
        if (!placeBug(vb.el, layer)) {
          vb.el.remove();
          b.list.splice(vi, 1);
          E.escapeBug(s);
        }
      }
    }

    /* 小决定期间照常出新虫，但新虫会避开弹窗（见 bugOverMicro）；
     * 已存在的虫子位置不动、不判过期。 */
    if (!pausedGame && pr > 0.03 && pr < 0.97 && b.list.length < (c.maxAlive || 3) && now >= b.next) {
      b.next = now + c.everyMin + Math.random() * Math.max(0, (c.everyMax || c.everyMin) - c.everyMin);
      b.uid++;
      var roll = E.rollBug();
      var node = document.createElement('button');
      node.className = 'bug' + (roll.tough ? ' tough' : '');
      node.setAttribute('data-bug', String(b.uid));
      node.setAttribute('title', GD.I18N.T(roll.tough ? 'ui.0725' : 'ui.0723'));
      node.setAttribute('aria-label', GD.I18N.T(roll.tough ? 'ui.0725' : 'ui.0723'));
      /* 虫身由 CSS 画（见 .bug::before），不依赖 emoji 字体 */
      layer.appendChild(node);
      if (placeBug(node, layer)) {
        b.list.push({ uid: b.uid, el: node, hp: roll.hp, worth: roll.worth,
          die: now + (c.life || 5) });
      } else {
        /* 这轮没地方放（弹窗挡着 / 卡片滚出屏幕），悄悄收回，不占名额 */
        node.remove();
      }
    }

    for (var i = b.list.length - 1; i >= 0; i--) {
      var it = b.list[i];
      /* 小决定期间不判过期：时间会在关闭时补回去 */
      if (!frozen && now >= it.die) {
        if (it.el.parentNode) it.el.parentNode.removeChild(it.el);
        b.list.splice(i, 1);
        E.escapeBug(s);
      } else {
        it.el.style.transform = 'translate(' + (Math.sin(now * 1.7 + it.uid) * 5).toFixed(1) +
          'px,' + (Math.cos(now * 1.2 + it.uid) * 3).toFixed(1) + 'px)';
      }
    }
    syncBugBar();
  }

  function renderMicro() {
    var box = byId('micro');
    if (!box || !s.micro) return;
    GD.SFX.microAppear();
    var it = s.micro.item;
    var html = '<div class="micro-text">' + esc(it.text) + '</div><div class="micro-acts">';
    it.options.forEach(function (o, i) {
      html += '<button data-micro="' + i + '"><b>' + esc(o.label) + '</b>' +
        (o.tip ? '<small>' + esc(o.tip) + '</small>' : '') + '</button>';
    });
    html += '</div><div class="micro-timer"><i id="micro-fill"></i></div>';
    box.innerHTML = html;
    box.hidden = false;
  }

  /* ---------------- 团队面板 ---------------- */

  function traitChips(st) {
    var list = E.traitList(st);
    if (!list || !list.length) return '';
    return '<div class="traits">' + list.map(function (t) {
      return '<span class="trait" title="' + esc(t.desc) + '">' + esc(t.name) + '</span>';
    }).join('') + '</div>';
  }

  function statLine(stats) {
    return ['code', 'script', 'art', 'audio', 'speed'].map(function (k) {
      return GD.STAT_NAMES[k] + ' ' + stats[k];
    }).join(' · ');
  }

  function xpBar(st) {
    var need = E.xpNeeded(st.level);
    var pct = Math.min(100, (st.xp / need) * 100);
    return '<div class="xp"><i style="width:' + pct.toFixed(1) + '%"></i></div>';
  }

  function openTeam() { renderTeam(); el.team.hidden = false; }

  function renderTeam() {
    var cost = E.expandCost(s);
    var room = E.room(s);
    var next = E.nextRoom(s);
    var html = '<div class="panel-card">' +
      GD.I18N.T('ui.0189') +
      '<div class="panel-sub">' + esc(room.name) + ' · ' + s.staff.length + ' / ' + s.seats +
      GD.I18N.T('ui.0190') + money(E.teamSalary(s)) + GD.I18N.T('ui.0191') + Math.round(s.rep || 0) +
      (function () {
        var n = 0;
        s.staff.forEach(function (x) { if (E.loyaltyState(x) !== 'ok') n++; });
        return n ? ' · ' + GD.I18N.T('ui.stf.slackCount', { n: n }) : '';
      })() + '</div></div>' +
      GD.I18N.T('ui.0192') +
      '<div class="panel-scroll">';

    /* 当前办公室 */
    html += '<div class="room-card">' +
      '<div class="room-head"><b>' + esc(room.name) + '</b>' +
      '<span class="dim">' + esc(room.sub) + ' · ' + s.seats + GD.I18N.T('ui.0193') +
      '<div class="room-desc">' + esc(room.desc) + '</div>' +
      '</div>';

    html += '<div class="staff-list">';
    s.staff.forEach(function (st) {
      var mo = Math.round(E.moraleOf(st)), stm = Math.round(E.staminaOf(st));
      var loy = Math.round(E.loyaltyOf(st));
      var lstate = E.loyaltyState(st);
      var mood = E.moodLabel(st);
      var hireYr = st.hiredYear != null ? st.hiredYear : GD.BAL.startYear;
      var lifeTxt = GD.I18N.T('ui.stf.life', {
        genre: E.genre(E.staffFavoriteGenre(st)).name,
        lv: E.masteryLevel(st),
        pct: E.masteryLevel(st),
        years: Math.max(0, E.year(s) - hireYr),
        retire: E.staffRetireYear(st)
      });
      html += '<div class="staff-row">' +
        '<div class="avatar sm">' + avatarSvg(st.seed) + '</div>' +
        '<div class="staff-main">' +
        '<div class="staff-name"><button class="staff-open" data-staff-open="' + st.id + '">' + esc(staffName(st)) + '</button>' +
        ' <span class="lv">Lv ' + st.level + '</span>' +
        ' <span class="role">' + esc(GD.STAT_NAMES[st.role]) + '</span>' +
        ' <span class="mood-tag' + (mood === GD.I18N.T('ui.0194') ? '' : ' low') + '">' + mood + '</span>' +
        (lstate !== 'ok' ? ' <span class="mood-tag slacking">' + GD.I18N.T('ui.stf.' + lstate) + '</span>' : '') +
        '</div>' +
        '<div class="staff-stats">' + esc(statLine(st.stats)) + '</div>' +
        '<div class="staff-life">' + esc(lifeTxt) + '</div>' +
        '<div class="moods">' +
        GD.I18N.T('ui.0195') + mo + '%"></b></i><em>' + mo + '</em></span>' +
        GD.I18N.T('ui.0196') + stm + '%"></b></i><em>' + stm + '</em></span>' +
        GD.I18N.T('ui.stf.barLoyalty') + loy + '%"></b></i><em>' + loy + '</em></span>' +
        '</div>' +
        traitChips(st) +
        xpBar(st) +
        (ui.staffOpen === st.id ? '<div class="staff-detail">' +
          (st.quote ? '<div>“' + esc(st.quote) + '”</div>' : '') +
          '<div>' + GD.I18N.T('ui.stf.detailYear') + hireYr + ' · ' +
          GD.I18N.T('ui.stf.detailMastery') + (st.mastery || 0) + '</div>' +
          '<div>' + (function () {
            var bw = E.staffBestWork(s, st.id);
            return bw ? GD.I18N.T('ui.stf.detailBest') + esc(bw.name || '') + ' · ' + bw.total + ' / 40'
              : GD.I18N.T('ui.stf.detailNone');
          })() + '</div>' +
          '</div>' : '') +
        '</div>' +
        '<div class="staff-side">' +
        '<div class="staff-salary">' + money(E.effSalary(s, st)) + GD.I18N.T('ui.0197') +
        (E.loyaltyOf(st) < 30 ? (function () {
          var rb = E.retainBlock(s, st.id);
          return '<button class="ghost tiny retain" data-retain="' + st.id + '"' + (rb ? ' disabled' : '') + '>' +
            GD.I18N.T('ui.stf.retain') + money(E.retainCost(s, st)) + '</button>';
        })() : '') +
        (function () {
          var tb = E.trainBlock(s, st.id);
          var label = tb === 'done' ? GD.I18N.T('ui.0198') : tb === 'max' ? GD.I18N.T('ui.0199') : money(E.trainCost(s, st));
          return '<button class="ghost tiny train" data-train="' + st.id + '"' +
            (tb ? ' disabled' : '') + GD.I18N.T('ui.0200') + label + '</button>';
        })() +
        (s.staff.length > 1
          ? '<button class="ghost tiny fire" data-fire="' + st.id + GD.I18N.T('ui.0201') +
            money(E.fireCost(s, st)) + GD.I18N.T('ui.0202')
          : '') +
        '</div>' +
        '</div>';
    });
    html += '</div>';

    /* 团建 */
    var tbCost = E.teamBuildCost(s);
    var canTB = s.builtRound !== s.round && s.money >= tbCost;
    html += GD.I18N.T('ui.0203') +
      GD.I18N.T('ui.0204') +
      GD.I18N.T('ui.0205') + GD.BAL.teamBuildMorale +
      GD.I18N.T('ui.0206') +
      '<button class="wide" data-act="teambuild"' + (canTB ? '' : ' disabled') + '>' +
      (s.builtRound === s.round ? GD.I18N.T('ui.0207') : GD.I18N.T('ui.0208') + money(tbCost)) + '</button></div>';

    if (cost != null && next) {
      html += GD.I18N.T('ui.0209') +
        GD.I18N.T('ui.0210') + esc(next.name) + GD.I18N.T('ui.0211') +
        '<span class="dim">' + next.seats + GD.I18N.T('ui.0212') + esc(next.desc) + '</span></div>' +
        '<button class="wide" data-act="expand"' + (s.money < cost ? ' disabled' : '') + '>' +
        GD.I18N.T('ui.0213') + money(cost) + '</button></div>';
    } else if (E.roomIndex(s) < (GD.ROOMS || []).length - 1) {
      html += GD.I18N.T('ui.0214') +
        s.seats + GD.I18N.T('ui.0215');
    } else {
      html += GD.I18N.T('ui.0216');
    }

    html += GD.I18N.T('ui.0217');

    if (s.staff.length >= s.seats) {
      html += GD.I18N.T('ui.0218');
    }
    if (!s.candidates.length) {
      html += GD.I18N.T('ui.0219');
    } else {
      s.candidates.forEach(function (id) {
        var r = E.rosterById(id);
        var fee = E.hireFee(s, r);
        var can = s.money >= fee && s.staff.length < s.seats;
        html += '<div class="cand">' +
          '<div class="avatar sm">' + avatarSvg(r.seed) + '</div>' +
          '<div class="staff-main">' +
          '<div class="staff-name">' + esc(r.name) + ' <span class="role">' + esc(GD.STAT_NAMES[r.role]) + '</span></div>' +
          '<div class="staff-stats">' + esc(statLine(r.stats)) + '</div>' +
          traitChips(r) +
          '<div class="cand-quote">' + esc(r.quote) + '</div>' +
          '</div>' +
          '<button class="hire" data-hire="' + r.id + '"' + (can ? '' : ' disabled') + GD.I18N.T('ui.0220') + money(fee) + '</small></button>' +
          '</div>';
      });
      html += '<button class="ghost" data-act="refresh"' + (s.money < GD.BAL.refreshCost ? ' disabled' : '') + '>' +
        GD.I18N.T('ui.0221') + money(GD.BAL.refreshCost * E.inflation(s)) + '</button>';
    }
    html += '</div>';

    html += '</div></div>';
    el.team.innerHTML = html;
  }

  /* ---------------- 作品集 ---------------- */

  function openArchive() { renderArchive(); el.archive.hidden = false; }

  /* 作品集里一行的「移植」格子：能搬就给按钮，展开后选平台 */
  function portCell(idx) {
    var h = s.history[idx];
    if (!h) return '<div class="arch-port"></div>';
    if (ui.portIdx === idx) {
      var targets = E.portTargets(s, idx);
      var body = '';
      targets.forEach(function (p) {
        var pv = E.portPreview(s, idx, p.id);
        body += '<button class="port-opt" data-portto="' + idx + ':' + p.id + '"' +
          (s.money < pv.cost ? ' disabled' : '') + '>' +
          esc(E.platformLabel(p)) +
          '<small>' + money(pv.cost) + ' → ' + num(pv.copies) + GD.I18N.T('ui.0222') + money(pv.revenue) + '</small></button>';
      });
      return '<div class="arch-port open">' +
        GD.I18N.T('ui.0223') + idx + GD.I18N.T('ui.0224') +
        body + '</div>';
    }
    var block = E.portBlock(s, idx);
    if (block === 'missing' || block === 'no-target' || block === 'no-platform') {
      return '<div class="arch-port"></div>';
    }
    var label = block === 'too-new' ? GD.I18N.T('ui.0225') : block === 'money' ? GD.I18N.T('ui.0226') : GD.I18N.T('ui.0227');
    return '<div class="arch-port">' +
      '<button class="ghost tiny' + (block ? ' dimbtn' : '') + '" data-port="' + idx + '"' +
      (block ? ' disabled' : '') + '>' + label + '</button></div>';
  }

  /* 怎么玩：一页说清整个循环 */
  /* 设置页：主页面单独一个 ⚙ 入口 */
  /* 槽位列表：每行显示概要 + 保存/读取/删除 */
  function slotRowsHtml() {
    var list = readSlots();
    var html = GD.I18N.T('ui.0228') +
      '<span class="dim"> · ' + list.length + ' / ' + SLOT_MAX + '</span></div>';
    for (var i = 0; i < SLOT_MAX; i++) {
      var it = list[i];
      html += GD.I18N.T('ui.0229') + (i + 1) + '</b><span>' +
        (it ? (it.name ? '<b>' + esc(it.name) + '</b> · ' : '') + esc(it.label) : GD.I18N.T('ui.0230')) +
        '</span>';
      html += '<button class="ghost tiny" data-slot-save="' + i + GD.I18N.T('ui.0231');
      if (it) {
        html += '<button class="ghost tiny" data-slot-rename="' + i + GD.I18N.T('ui.0232') +
          '<button class="ghost tiny" data-slot-load="' + i + GD.I18N.T('ui.0233') +
          '<button class="ghost tiny danger" data-slot-del="' + i + GD.I18N.T('ui.0234');
      }
      html += '</div>';
    }
    html += '</div>';
    return html;
  }

  /* 语言选择：切换后立刻重绘全部面板 */
  function langPickerHtml() {
    if (!GD.I18N) return '';
    var cur = GD.I18N.current();
    var html = GD.I18N.T('ui.0235') +
      '<span class="dim"> · Language</span></div><div class="lang-row">';
    GD.I18N.langs.forEach(function (L) {
      html += '<button class="lang-btn' + (L.id === cur ? ' on' : '') +
        '" data-lang="' + L.id + '">' + esc(L.native) + '</button>';
    });
    html += GD.I18N.T('ui.0236');
    return html;
  }

  function autoPauseSettingsHtml() {
    var rows = [
      ['micro', 'ui.ap.micro'],
      ['event', 'ui.ap.event'],
      ['sales', 'ui.ap.sales'],
      ['year', 'ui.ap.year']
    ];
    var html = '<div class="panel-block"><div class="block-title">' + GD.I18N.T('ui.ap.title') + '</div>';
    rows.forEach(function (r) {
      var on = !!(ui.autoPause && ui.autoPause[r[0]]);
      html += '<div class="set-row"><b>' + esc(GD.I18N.T(r[1])) + '</b><span>' +
        esc(GD.I18N.T(on ? 'ui.ap.on' : 'ui.ap.off')) + '</span>' +
        '<button class="ghost tiny" data-act="autopause:' + r[0] + '">' +
        esc(GD.I18N.T('ui.ap.toggle')) + '</button></div>';
    });
    html += '</div>';
    return html;
  }

  function renderSettings() {
    var vol = (GD.SFX && GD.SFX.label) ? GD.SFX.label() : '—';
    var bgm = GD.SFX && GD.SFX.bgmEnabled && GD.SFX.bgmEnabled();
    var html = GD.I18N.T('ui.0237') +
      GD.I18N.T('ui.0238') +
      GD.I18N.T('ui.0192') +
      '<div class="panel-scroll">' +

      langPickerHtml() +
      GD.I18N.T('ui.0239') +
      GD.I18N.T('ui.0240') + esc(vol) + '</span>' +
      GD.I18N.T('ui.0241') +
      GD.I18N.T('ui.0242') + (bgm ? GD.I18N.T('ui.0243') : GD.I18N.T('ui.0244')) + '</span>' +
      GD.I18N.T('ui.0245') +
      GD.I18N.T('ui.0246') + (ui.slowToast ? GD.I18N.T('ui.0247') : GD.I18N.T('ui.0248')) + '</span>' +
      GD.I18N.T('ui.0249') +
      '</div>' +

      autoPauseSettingsHtml() +

      GD.I18N.T('ui.0250') +
      GD.I18N.T('ui.0251') +
      GD.I18N.T('ui.0252') +
      GD.I18N.T('ui.0253') +
      GD.I18N.T('ui.0254') +
      GD.I18N.T('ui.0255') +
      '<button class="ghost tiny danger" data-act="save-reset">' + (ui.confirmReset ? GD.I18N.T('ui.0256') : GD.I18N.T('ui.0257')) + '</button></div>' +
      '</div>' +
      slotRowsHtml() +

      GD.I18N.T('ui.0258') +
      GD.I18N.T('ui.0259') + GD.BAL.salesWeeks + GD.I18N.T('ui.0260') +
      GD.I18N.T('ui.0261') +
      GD.I18N.T('ui.0262') +
      (GD.BAL.marketMulCap || 1.35).toFixed(2) + GD.I18N.T('ui.0263');
    var pool = GD.MARKETING || [];
    pool.forEach(function (a) {
      var eff = GD.I18N.T('ui.0264') + a.mul.toFixed(2) +
        (a.priceMul && a.priceMul !== 1 ? GD.I18N.T('ui.0265') + a.priceMul.toFixed(2) : '') +
        (a.fans ? GD.I18N.T('ui.0266') + num(a.fans) : '') +
        (a.rep ? GD.I18N.T('ui.0267') + a.rep : '') +
        GD.I18N.T('ui.0268') + a.max + GD.I18N.T('ui.0269') + (a.cost ? money(a.cost) : GD.I18N.T('ui.0270'));
      html += '<div class="help-row"><b>' + esc(a.name) + '</b><span>' + esc(a.desc) +
        '<br><i class="dim">' + esc(eff) + '</i></span></div>';
    });
    html += '</div>';

      html += '</div></div>';
    el.settings.innerHTML = html;
  }

  function renderHelp() {
    var rows = [
      [GD.I18N.T('ui.0271'), GD.I18N.T('ui.0272')],
      [GD.I18N.T('ui.0273'), GD.I18N.T('ui.0274')],
      [GD.I18N.T('ui.0275'), GD.I18N.T('ui.0276')],
      [GD.I18N.T('ui.0277'), GD.I18N.T('ui.0278')],
      [GD.I18N.T('ui.0279'), GD.I18N.T('ui.0280')]
    ];
    var html = '<div class="panel-card">' +
      GD.I18N.T('ui.0281') +
      GD.I18N.T('ui.0282') +
      GD.I18N.T('ui.0192') +
      '<div class="panel-scroll">';
    rows.forEach(function (r) {
      html += '<div class="help-row"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div>';
    });
    html += GD.I18N.T('ui.0283') +
      GD.I18N.T('ui.0284') +
      GD.I18N.T('ui.0285') +
      GD.I18N.T('ui.0286') +
      GD.I18N.T('ui.0287') +
      '<button class="ghost tiny" data-act="slow-toast">' + (ui.slowToast ? GD.I18N.T('ui.0288') : GD.I18N.T('ui.0289')) + '</button></div>' +
      '</div>';
    html += '</div></div>';
    el.help.innerHTML = html;
  }

  function renderArchive() {
    var tab = ui.aTab || 'works';
    var cst = E.comboStats(s);
    var html = '<div class="panel-card">' +
      GD.I18N.T('ui.0290') +
      GD.I18N.T('ui.0291') + s.history.length + GD.I18N.T('ui.0292') +
      cst.have + ' / ' + cst.total + '</div></div>' +
      GD.I18N.T('ui.0192') +
      '<div class="tabs">' +
      '<button class="tab' + (tab === 'works' ? ' on' : '') + GD.I18N.T('ui.0293') +
      s.history.length + '</button>' +
      '<button class="tab' + (tab === 'combo' ? ' on' : '') + GD.I18N.T('ui.0294') +
      cst.have + ' / ' + cst.total + '</button>' +
      '<button class="tab' + (tab === 'museum' ? ' on' : '') + '" data-atab="museum">' +
      GD.I18N.T('ui.mu.tab') + '</button>' +
      '</div>' +
      '<div class="panel-scroll">' +
      (tab === 'combo' ? archiveComboBody(cst) : tab === 'museum' ? archiveMuseumBody() : archiveWorksBody()) +
      '</div></div>';
    el.archive.innerHTML = html;
  }

  /* 作品列表（只在「作品」页签里渲染，不再被下面的收藏格挤长） */
  function archiveWorksBody() {
    if (!s.history.length) return GD.I18N.T('ui.0295');
    var html = '<div class="arch-list">';
    s.history.slice().reverse().forEach(function (h, ri) {
      var idx = s.history.length - 1 - ri;   // 真实下标（列表是倒序的）
      var cls = h.total >= 26 ? 'good' : h.total >= 20 ? '' : 'bad';
      /* 名字/平台/日期/档期/奖项都按 id 现算，切换语言后能追溯 */
      var autoName = E.genre(h.genre).name + '·' + E.theme(h.theme).name;
      var title = E.histName(h);
      var isCustom = !h.nameCustom && title !== autoName;
      html += '<div class="arch-row">' +
        '<div class="arch-name">' + esc(title) +
        (isCustom ? '<span class="arch-genre">' + esc(autoName) + '</span>' : '') +
        (h.seq > 1 ? GD.I18N.T('ui.0296') + h.seq + GD.I18N.T('ui.0297') : '') +
      (E.histAwards(h).length
        ? '<span class="arch-awards">🏆 ' + E.histAwards(h).map(function (a) { return esc(a); }).join(' · ') + '</span>'
          : '') +
        '</div>' +
        '<div class="arch-meta">' +
        (E.histPlatform(h, s) ? esc(E.histPlatform(h, s)) + ' · ' : '') +
        esc(E.histDate(h)) + ' · ' + esc(E.histWindow(h) || GD.I18N.T('ui.0298')) +
        (h.ported ? GD.I18N.T('ui.0299') + h.ported : '') +
        '</div>' +
        '<div class="arch-score ' + cls + '">' + h.total + '</div>' +
        '<div class="arch-sales">' + num(h.copies) + GD.I18N.T('ui.0300') + money(h.revenue) + '</div>' +
        portCell(idx) +
        '</div>';
    });
    html += '</div>';
    return html;
  }

  /* 组合收藏：类型 × 题材 100 格 */
  function archiveComboBody(cst) {
    cst = cst || E.comboStats(s);
    var html = '<div class="cm-box">' +
      '<div class="cm-head">' +
      GD.I18N.T('ui.0301') +
      GD.I18N.T('ui.0302') + cst.have + '</b> / ' + cst.total +
      GD.I18N.T('ui.0303') + cst.found + '</b> / ' + cst.legend + '</div>' +
      '</div>' +
      '<div class="cm-grid">' +
      '<div class="cm-row cm-top"><span class="cm-lbl"></span>';
    GD.THEMES.forEach(function (t) {
      html += '<span class="cm-th" title="' + esc(t.name) + '">' + t.icon + '</span>';
    });
    html += '</div>';
    GD.GENRES.forEach(function (g) {
      html += '<div class="cm-row"><span class="cm-lbl" title="' + esc(g.name) + '">' +
        g.icon + '</span>';
      GD.THEMES.forEach(function (t) {
        var open = E.comboUnlocked(s, g.id, t.id);
        var won = E.comboFound(s, g.id, t.id);
        var aff = E.affinity(g.id, t.id);
        var cls = !open ? 'lock' : won ? 'won' : aff >= 1.3 ? 'top' : aff >= 1.1 ? 'good' : '';
        var txt = !open ? '·' : won ? '★' : t.icon;
        var tip = g.name + ' × ' + t.name + (open ? GD.I18N.T('ui.0304') + aff.toFixed(2) + GD.I18N.T('ui.0031') : GD.I18N.T('ui.0305'));
        html += '<span class="cm-cell ' + cls + '" title="' + esc(tip) + '">' + txt + '</span>';
      });
      html += '</div>';
    });
    html += '</div>' +
      GD.I18N.T('ui.0306') +
      '<span class="cm-cell">' + GD.THEMES[0].icon + GD.I18N.T('ui.0307') +
      '<span class="cm-cell top">' + GD.THEMES[2].icon + GD.I18N.T('ui.0308') +
      GD.I18N.T('ui.0309') +
      '</div>';
    return html;
  }

  /* 博物馆：生涯统计 + 名人堂 + 系列族谱 + 奖杯柜 */
  function muHue(id) {
    var h = 0;
    id = String(id || '');
    for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
    return h;
  }

  function archiveMuseumBody() {
    var md = E.museumData(s);
    if (!s.history.length) return GD.I18N.T('ui.mu.empty');
    var html = '<div class="mu-wrap">' +
      '<div class="mu-stats">' +
      '<div class="mu-stat"><b>' + num(md.totals.works) + '</b><span>' + GD.I18N.T('ui.mu.works') + '</span></div>' +
      '<div class="mu-stat"><b>' + num(md.totals.copies) + '</b><span>' + GD.I18N.T('ui.mu.copies') + '</span></div>' +
      '<div class="mu-stat"><b>' + money(md.totals.revenue) + '</b><span>' + GD.I18N.T('ui.mu.revenue') + '</span></div>' +
      '<div class="mu-stat"><b>' + md.totals.best + '</b><span>' + GD.I18N.T('ui.mu.best') + '</span></div>' +
      '</div>';

    /* 名人堂 Top 5 */
    html += '<div class="mu-sec"><div class="mu-head">' + GD.I18N.T('ui.mu.hall') + '</div><div class="mu-hall">';
    md.top.forEach(function (it, i) {
      var h = it.h;
      var g = E.genre(h.genre), th = E.theme(h.theme);
      var cls = h.total >= 26 ? 'good' : h.total >= 20 ? '' : 'bad';
      html += '<div class="mu-card' + (i === 0 ? ' first' : '') + '">' +
        '<div class="mu-rank">' + (i + 1) + '</div>' +
        '<div class="mu-cover" style="--mu-h:' + muHue(h.genre) + '">' + (g ? g.icon : '?') + '</div>' +
        '<div class="mu-info"><div class="mu-title">' + esc(E.histName(h)) + '</div>' +
        '<div class="mu-meta">' + esc(g ? g.name : '') + ' · ' + esc(th ? th.name : '') + ' · ' + esc(E.histDate(h)) + '</div>' +
        '<div class="mu-meta">' + num(h.copies || 0) + GD.I18N.T('ui.pm.unitC') + ' · ' + money(h.revenue || 0) + '</div></div>' +
        '<div class="mu-score ' + cls + '">' + h.total + '<span>/40</span></div></div>';
    });
    html += '</div></div>';

    /* 系列族谱 */
    if (md.series.length) {
      html += '<div class="mu-sec"><div class="mu-head">' + GD.I18N.T('ui.mu.series') + '</div>';
      md.series.forEach(function (se) {
        html += '<div class="mu-series"><span class="mu-series-name">' + esc(se.title || '—') + '</span>' +
          '<span class="mu-series-n">' + se.count + GD.I18N.T('ui.mu.worksUnit') + '</span>' +
          '<span class="mu-series-best">' + GD.I18N.T('ui.mu.best') + ' ' + se.best + '</span></div>';
      });
      html += '</div>';
    }

    /* 奖杯柜 */
    html += '<div class="mu-sec"><div class="mu-head">' + GD.I18N.T('ui.mu.trophy') + '</div><div class="mu-trophies">';
    GD.AWARD_CATS.forEach(function (c) {
      var n = md.byCat[c.id] || 0;
      html += '<div class="mu-tro' + (n ? ' has' : '') + '"><span class="mu-tro-icon">' + c.icon + '</span>' +
        '<span class="mu-tro-name">' + esc(GD.I18N.T('award.' + c.id + '.name')) + '</span><b>' + n + '</b></div>';
    });
    html += '</div>';
    if (md.gotyYears.length) {
      html += '<div class="mu-years">' + GD.I18N.T('ui.mu.goty') + ': ' + md.gotyYears.join(' · ') + '</div>';
    }
    html += '</div>';

    /* 员工墙：只记退休的人 */
    if (Array.isArray(s.staffRetired) && s.staffRetired.length) {
      html += '<div class="mu-sec"><div class="mu-head">' + GD.I18N.T('ui.stf.wall') + '</div>';
      s.staffRetired.slice().reverse().forEach(function (st) {
        html += '<div class="mu-series"><span class="mu-series-name">' + esc(st.name) + '</span>' +
          '<span class="mu-series-n">' + esc(GD.STAT_NAMES[st.role] || '') + ' · ' + st.from + '–' + st.to + '</span>' +
          '<span class="mu-series-best">' + st.years + GD.I18N.T('ui.stf.years') +
          (st.best ? ' · ' + GD.I18N.T('ui.stf.best') + esc(st.bestTitle || '') + ' ' + st.best : '') +
          '</span></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    return html;
  }

  /* ---------------- 行业 ---------------- */

  /* ---------------- 研究 ---------------- */

  function renderResearch() {
    var tab = ui.rTab || 'research';
    var active = E.researchActive(s);
    var prog = E.researchProgress(s);
    var doneN = (s.research && s.research.done) ? s.research.done.length : 0;
    var gearN = (s.furniture || []).length;
    var queuedId = E.researchQueued(s);
    var queuedItem = queuedId ? E.researchById(queuedId) : null;

    var sub = tab === 'research'
      ? GD.I18N.T('ui.0310') + doneN + ' / ' + GD.RESEARCH.length + ' · ' +
        (active ? GD.I18N.T('ui.0311') + esc(E.researchById(active.id).name) + ' ' + Math.round(prog * 100) + '%' : GD.I18N.T('ui.0312')) +
        (queuedItem ? GD.I18N.T('ui.res.queueSub') + esc(queuedItem.name) : '')
      : GD.I18N.T('ui.0313') + gearN + ' / ' + GD.GEAR.length;

    var html = '<div class="panel-card">' +
      GD.I18N.T('ui.0314') + sub + '</div></div>' +
      GD.I18N.T('ui.0192') +
      '<div class="tabs">' +
      '<button class="tab' + (tab === 'research' ? ' on' : '') + GD.I18N.T('ui.0315') +
      '<button class="tab' + (tab === 'gear' ? ' on' : '') + GD.I18N.T('ui.0316') +
      '</div>' +
      '<div class="panel-scroll">' +
      (tab === 'research' ? researchBody(active, prog) : gearBody()) +
      '</div></div>';
    el.research.innerHTML = html;
  }

  function researchBody(active, prog) {
    var queuedId = E.researchQueued(s);
    var html = '';
    GD.RESEARCH_BRANCHES.forEach(function (b) {
      html += '<div class="res-branch">' +
        '<div class="res-branch-head"><span class="res-icon" style="color:' + b.color + '">' + b.icon + '</span>' +
        esc(b.name) + '</div><div class="res-list">';
      GD.RESEARCH.forEach(function (it) {
        if (it.branch !== b.id) return;
        var done = E.researchDone(s, it.id);
        var running = !!active && active.id === it.id;
        var isQueued = queuedId === it.id;
        var cost = E.researchCost(s, it);
        var from = E.researchFrom(it);
        var locked = from > E.year(s);
        var busy = done || running || locked || (!active && s.money < cost);
        var canQueue = !!active && !done && !running && !locked;
        var meta = (locked ? from + GD.I18N.T('ui.0317') : money(cost) + ' · ' + it.days + GD.I18N.T('ui.0318')) +
          (running ? ' · ' + Math.round(prog * 100) + '%'
            : isQueued ? ' · ' + GD.I18N.T('ui.res.queued')
              : canQueue ? ' · ' + GD.I18N.T('ui.res.queue') : '');
        var qTip = canQueue ? (isQueued ? GD.I18N.T('ui.res.cancelTitle') : GD.I18N.T('ui.res.queueTitle')) : '';
        html += '<button class="res-item' + (done ? ' done' : '') + (running ? ' running' : '') +
          (isQueued ? ' queued' : '') + (locked ? ' locked' : '') + '"' +
          ' data-research="' + it.id + '"' + (busy ? ' disabled' : '') +
          (qTip ? ' title="' + esc(qTip) + '"' : '') + '>' +
          '<span class="res-name">' + esc(it.name) + (done ? ' ✓' : '') + '</span>' +
          '<span class="res-desc">' + esc(it.desc) + '</span>' +
          '<span class="res-meta">' + meta + '</span>' +
          '</button>';
      });
      html += '</div></div>';
    });
    html += GD.I18N.T('ui.0319');
    return html;
  }

  function gearBody() {
    var html = '';

    /* 办公室也在这里买：买工位 = 搬家 */
    var roomIdx = E.roomIndex(s);
    var next = E.nextRoom(s);
    var rcost = E.expandCost(s);
    html += '<div class="res-branch">' +
      GD.I18N.T('ui.0320') +
      '<span class="res-count">' + (roomIdx + 1) + '/' + GD.ROOMS.length + '</span></div>' +
      '<div class="res-list">';
    GD.ROOMS.forEach(function (r, i) {
      var cur = i === roomIdx;
      var upnext = !!next && r.key === next.key;
      var locked = i > roomIdx + 1;
      var can = upnext && s.money >= rcost;
      var meta = cur ? GD.I18N.T('ui.0321') : upnext ? money(rcost) : locked ? GD.I18N.T('ui.0322') : GD.I18N.T('ui.0323');
      html += '<button class="res-item room' + (cur ? ' done' : '') + (locked ? ' locked' : '') + '"' +
        (can ? '' : ' disabled') + ' data-room="' + r.key + '">' +
        '<span class="res-name">' + esc(r.name) + (cur ? ' ✓' : '') + '</span>' +
        '<span class="res-desc">' + r.seats + GD.I18N.T('ui.0212') + esc(r.desc) + '</span>' +
        '<span class="res-meta">' + meta + '</span>' +
        '</button>';
    });
    html += '</div></div>';

    GD.GEAR_CATS.forEach(function (c) {
      var all = GD.GEAR.filter(function (g) { return g.cat === c.id; });
      var own = all.filter(function (g) { return E.hasGear(s, g.id); }).length;
      html += '<div class="res-branch">' +
        '<div class="res-branch-head"><span class="res-icon">' + c.icon + '</span>' + esc(c.name) +
        '<span class="res-count">' + own + '/' + all.length + '</span></div><div class="res-list">';
      all.forEach(function (g) {
        var has = E.hasGear(s, g.id);
        var cost = E.gearCost(s, g);
        var from = E.gearFrom(g);
        var locked = from > E.year(s);
        var busy = has || locked || s.money < cost;
        /* 已买的设备不能是按钮（里面还要放出售按钮），换成 div 同款样式 */
        if (has) {
          html += '<div class="res-item gear done">' +
            '<span class="res-name">' + esc(g.name) + ' ✓</span>' +
            '<span class="res-desc">' + esc(g.desc) + '</span>' +
            '<span class="res-meta">' + GD.I18N.T('ui.0324') +
            '<button class="ghost tiny sell-gear" data-sell-gear="' + g.id + '">' +
            GD.I18N.T('ui.0821') + money(E.gearSellValue(s, g.id)) + '</button></span>' +
            '</div>';
          return;
        }
        html += '<button class="res-item gear' + (locked ? ' locked' : '') +
          '" data-gear="' + g.id + '"' + (busy ? ' disabled' : '') + '>' +
          '<span class="res-name">' + esc(g.name) + '</span>' +
          '<span class="res-desc">' + esc(g.desc) + '</span>' +
          '<span class="res-meta">' + (locked ? from + GD.I18N.T('ui.0317') : money(cost)) + '</span>' +
          '</button>';
      });
      html += '</div></div>';
    });
    html += GD.I18N.T('ui.0325');
    return html;
  }

  function mpPickRow(kind, label, list, pick) {
    var html = '<div class="mp-pick"><div class="mp-pick-label">' + label + '</div><div class="mp-opts">';
    list.forEach(function (t) {
      html += '<button class="mp-opt' + (pick[kind] === t.id ? ' on' : '') +
        '" data-mpick="' + kind + ':' + t.id + '">' +
        '<b>' + esc(t.name) + '</b><span>' + esc(t.tip) + '</span></button>';
    });
    return html + '</div></div>';
  }

  /* 自定时代：2075 之后每 8 年开一代，用影响力换规则卡 */
  function customEraBody() {
    var idx = E.customEraIndex(E.year(s));
    if (idx < 0) return '';
    var chosen = E.customRuleOf(s);
    var pendingFrom = E.customPendingFrom(s);
    var inf = Math.round(s.influence || 0);

    var html = GD.I18N.T('ui.0326') +
      GD.I18N.T('ui.0327') + inf + '</span></div>';

    /* 已经生效的自定规则 */
    if (chosen) {
      html += '<div class="ce-active"><b>' + esc(chosen.code) + ' ' + esc(chosen.name) + '</b>' +
        '<span class="dim">' + esc(chosen.desc) + GD.I18N.T('ui.0018') + esc(chosen.learn) + GD.I18N.T('ui.0328');
    }

    if (!pendingFrom) {
      if (!chosen) html += GD.I18N.T('ui.0329');
      else {
        html += GD.I18N.T('ui.0330') + esc(String(E.customEraFrom(idx + 1))) + GD.I18N.T('ui.0331');
      }
      html += '</div>';
      return html;
    }

    /* 待选：发一批卡 */
    var offer = E.rollCustomCards(s);
    html += GD.I18N.T('ui.0332') + pendingFrom + GD.I18N.T('ui.0333') +
      GD.CUSTOM.pickCost + GD.I18N.T('ui.0334');
    html += '<div class="ce-cards">';
    (offer ? offer.cards : []).forEach(function (c, i) {
      html += '<button class="ce-card" data-custom="' + i + '"' +
        (inf < GD.CUSTOM.pickCost ? ' disabled' : '') + '>' +
        '<span class="ce-code">' + esc(c.code) + '</span>' +
        '<span class="ce-name">' + esc(c.name) + '</span>' +
        '<span class="ce-desc">' + esc(c.desc) + '</span>' +
        '<span class="ce-eff">' + esc(effText(c.eff)) + '</span>' +
        '<span class="ce-learn">' + esc(c.learn) + '</span>' +
        '<span class="ce-tier">' + esc(c.tier) + '</span>' +
        '</button>';
    });
    html += '</div>';
    html += '<div class="ce-actions">' +
      '<button class="ghost" data-act="custom-reroll"' +
      (inf < GD.CUSTOM.rerollCost ? ' disabled' : '') + GD.I18N.T('ui.0335') +
      GD.CUSTOM.rerollCost + '</button>' +
      GD.I18N.T('ui.0336') +
      '</div>';
    html += '</div>';
    return html;
  }

  /* 把 eff 翻成人话 */
  function effText(eff) {
    var names = {
      speed: GD.I18N.T('ui.0337'), quality: GD.I18N.T('ui.0338'), salary: GD.I18N.T('ui.0339'), sales: GD.I18N.T('ui.0340'),
      tail: GD.I18N.T('ui.0341'), cut: GD.I18N.T('ui.0342'), fanSales: GD.I18N.T('ui.0343'), repSales: GD.I18N.T('ui.0344'),
      reviewNoise: GD.I18N.T('ui.0345'), noBias: GD.I18N.T('ui.0346'), cost: GD.I18N.T('ui.0347')
    };
    var out = [];
    for (var k in eff) {
      if (!Object.prototype.hasOwnProperty.call(eff, k)) continue;
      var v = eff[k];
      var label = names[k] || k;
      if (v === true) { out.push(label); continue; }
      if (typeof v !== 'number') continue;
      if (k === 'cost') { out.push(label + ' ' + money(v)); continue; }
      if (k === 'cut') { out.push(label + (v < 0 ? GD.I18N.T('ui.0348') + Math.round(-v * 100) + '%' : GD.I18N.T('ui.0349') + Math.round(v * 100) + '%')); continue; }
      if (k === 'reviewNoise' || k === 'fanSales' || k === 'repSales') {
        out.push(label + ' ×' + v.toFixed(4)); continue;
      }
      out.push(label + ' ' + (v >= 1 ? '+' : '−') + Math.round(Math.abs(v - 1) * 100) + '%');
    }
    return out.join(' · ');
  }

  /* 垄断度：看最近几年全行业最强的是不是你的。
   * 钱多不等于统治行业，所以单独做一条进度，把「后期该追什么」摆出来。 */
  function domTierName(tier) {
    var k = 'ui.076' + (tier + 1);
    var v = GD.I18N.T(k);
    /* 翻译缺失时别把 key 显示给玩家 */
    return (v && v !== k) ? v : (['无名工作室', '有名字了', '一线工作室', '行业统治者', '全行业垄断'][tier] || '');
  }

  function dominanceBlockHtml() {
    var d = E.dominance(s);
    var pct = Math.max(0, Math.min(100, d.score));
    var html = '<div class="dom-box">' +
      '<div class="dom-head"><b>' + GD.I18N.T('ui.0770') + '</b>' +
      '<span class="dom-score">' + d.score + '</span>' +
      '<span class="dom-tier">' + esc(domTierName(d.tier)) + '</span></div>' +
      '<div class="dom-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
      '<div class="dom-meta">';
    if (d.years) {
      html += GD.I18N.T('ui.0771') + d.years + GD.I18N.T('ui.0772') + d.led + GD.I18N.T('ui.0773') +
        GD.I18N.T('ui.0774') + d.myBest + GD.I18N.T('ui.0785') + d.theirBest;
    } else {
      html += GD.I18N.T('ui.0775');
    }
    html += '</div>';
    if (d.nextAt != null) {
      html += '<div class="dom-next">' + GD.I18N.T('ui.0776') + esc(domTierName(d.tier + 1)) +
        GD.I18N.T('ui.0777') + d.left + GD.I18N.T('ui.0778') + '</div>';
    } else {
      html += '<div class="dom-next done">' + GD.I18N.T('ui.0779') + '</div>';
    }
    html += '</div>';
    return html;
  }

  /* 行业排行：今年对手新作 + 自己的作品，按评分排前六 */
  function industryBoardHtml() {
    var yr = E.year(s);
    var rows = E.industryBoard(s, yr);
    if (!rows.length) return '';
    var html = '<div class="rv-board"><div class="rv-head">' + GD.I18N.T('ui.rv.board') + ' · ' + yr + '</div>';
    rows.forEach(function (row, i) {
      var nm = row.brand || (row.mine ? GD.I18N.T('ui.rv.you') : row.name);
      html += '<div class="rv-row' + (row.mine ? ' mine' : '') + '">' +
        '<span class="rv-rank">' + (i + 1) + '</span>' +
        '<span class="rv-name">' + esc(nm) + '</span>' +
        '<span class="rv-title">' + esc(row.title) + '</span>' +
        '<span class="rv-score">' + row.score + '</span></div>';
    });
    html += '</div>';
    return html;
  }

  function renderIndustry() {
    var html = '<div class="panel-card">' +
      GD.I18N.T('ui.0350') +
      '<div class="panel-sub">' + E.year(s) + GD.I18N.T('ui.0351') +
      (function () {
        var r = E.ruleFor(E.year(s));
        if (!r) return GD.I18N.T('ui.0352');
        var on = E.ruleOf(s) ? '' : GD.I18N.T('ui.0353');
        return r.name + GD.I18N.T('ui.0095') + r.desc + on;
      })() +
      GD.I18N.T('ui.0354') + s.awards.length + GD.I18N.T('ui.0355') + Math.round(s.influence || 0) +
      '</div></div>' +
      GD.I18N.T('ui.0192') +
      '<div class="panel-scroll">';

    html += dominanceBlockHtml();
    html += customEraBody();
    html += industryBoardHtml();

    s.rivals.forEach(function (r) {
      var active = E.year(s) >= r.debut;
      var owned = E.isAcquired(s, r.id);

      if (owned) {
        var brand = null;
        E.brands(s).forEach(function (b) { if (b.id === r.id) brand = b; });
        var lastOut = null;
        (Array.isArray(s.yearBrand) ? s.yearBrand : []).forEach(function (g) {
          if (g.brand === r.id) lastOut = g;
        });
        var totalWorks = brand ? (brand.titles || 0) + (brand.output || 0) : 0;
        html += '<div class="rival owned">' +
          '<div class="rival-main">' +
          '<div class="rival-name">' + esc(r.name) + GD.I18N.T('ui.0356') +
          '<div class="rival-sub">' + (brand ? brand.since + GD.I18N.T('ui.0357') : GD.I18N.T('ui.0358')) +
          GD.I18N.T('ui.0359') + totalWorks + GD.I18N.T('ui.0360') +
          money((brand ? brand.power : r.power) * GD.BAL.brandPerMonth * E.inflation(s)) + '</div>' +
          '</div>' +
          '<div class="rival-latest">' +
          (lastOut
            ? '<b>' + lastOut.year + GD.I18N.T('ui.0361') + esc(lastOut.title) + GD.I18N.T('ui.0362') + lastOut.score + '</span>'
            : GD.I18N.T('ui.0363')) +
          '</div>' +
          '</div>';
        return;
      }

      var last = r.games[r.games.length - 1];
      var form = active ? E.rivalForm(r) : 'flat';
      var wins = 0;
      for (var i = 0; i < s.yearResults.length; i++) {
        if (s.yearResults[i].winner === r.name) wins++;
      }
      html += '<div class="rival' + (active ? '' : ' off') + (E.isLostBrand(s, r.id) ? ' lost' : '') + '">' +
        '<div class="rival-main">' +
        '<div class="rival-name">' + esc(r.name) +
        '<span class="role">' + esc(E.genre(r.genre).name) + '</span>' +
        (active ? '<span class="rival-form ' + form + '">' + GD.I18N.T('ui.rv.' + form) + '</span>' : '') +
        (E.isLostBrand(s, r.id) ? GD.I18N.T('ui.0364') : '') +
        '</div>' +
        GD.I18N.T('ui.0365') + r.debut + GD.I18N.T('ui.0366') + wins + GD.I18N.T('ui.0367') +
        '</div>' +
        '<div class="rival-latest">' +
        (last
          ? '<b>' + (active ? last.year + GD.I18N.T('ui.0368') : '') + GD.I18N.T('ui.0369') + esc(last.title) + GD.I18N.T('ui.0362') + last.score + '</span>'
          : GD.I18N.T('ui.0370')) +
        '</div>';

      /* 破产时脱离的子公司：可以按 0.8 折买回来 */
      if (E.isLostBrand(s, r.id) && !E.isAcquired(s, r.id)) {
        var bbBlock = E.buybackBlock(s, r);
        html += '<div class="buyback">' +
          '<button class="ghost tiny" data-buyback="' + r.id + '"' + (bbBlock ? ' disabled' : '') + '>' +
          GD.I18N.T('ui.0371') + money(E.buybackCost(s, r)) + '</button>' +
          (bbBlock === 'poor' ? GD.I18N.T('ui.0372') : '') +
          '</div>';
      }

      if (active) {
        html += '<div class="crew">';
        E.rivalCrew(r).forEach(function (m, idx) {
          var gone = (r.poached || []).indexOf(idx) >= 0;
          var info = E.poachInfo(s, r, idx);
          var poor = s.money < info.cost;
          html += '<div class="crew-row' + (gone ? ' gone' : '') + '">' +
            '<div class="avatar sm">' + avatarSvg(m.seed) + '</div>' +
            '<div class="crew-main">' +
            '<div class="crew-name">' + esc(m.name) +
            ' <span class="role">' + esc(GD.STAT_NAMES[m.role]) + ' ' + m.stats[m.role] + '</span></div>' +
            '<div class="crew-stats">' + esc(statLine(m.stats)) + '</div>' +
            '</div>' +
            '<button class="poach" data-poach="' + r.id + ':' + idx + '"' + (gone || poor ? ' disabled' : '') + '>' +
            (gone ? GD.I18N.T('ui.0373') : GD.I18N.T('ui.0374') + money(info.cost) + ' · ' + Math.round(info.chance * 100) + '%</small>') +
            '</button></div>';
        });
        html += '</div>';

        /* 收购整家 */
        var blocked = E.acquireBlock(s, r);
        html += '<div class="buyout">' +
          GD.I18N.T('ui.0375') + money(E.acquireCost(s, r)) +
          (blocked === 'fans' ? GD.I18N.T('ui.0376') + num(GD.BAL.acquireFansMin) + GD.I18N.T('ui.0377') : '') +
          '</span>' +
          '<button class="poach wide" data-acquire="' + r.id + '"' +
          (blocked ? ' disabled' : '') + GD.I18N.T('ui.0378') +
          '</div>';
      }

      html += '</div>';
    });

    /* 奖项墙：6 类各拿过几次 */
    var awCount = {};
    (s.awards || []).forEach(function (a) { if (a && a.cat) awCount[a.cat] = (awCount[a.cat] || 0) + 1; });
    html += GD.I18N.T('ui.0379');
    GD.AWARD_CATS.forEach(function (c) {
      var n = awCount[c.id] || 0;
      html += '<div class="aw' + (n ? ' has' : '') + '">' +
        '<span class="aw-ico">' + c.icon + '</span>' +
        '<span class="aw-name">' + esc(c.name) + '</span>' +
        '<b>' + n + '</b></div>';
    });
    html += '</div></div>';

    html += GD.I18N.T('ui.0380');
    if (!s.yearResults.length) {
      html += GD.I18N.T('ui.0381');
    } else {
      s.yearResults.slice().reverse().slice(0, 8).forEach(function (y) {
        var wl = (Array.isArray(y.won) ? y.won : []).map(function (id) {
          var nm = id;
          GD.AWARD_CATS.forEach(function (c) { if (c.id === id) nm = c.short; });
          return nm;
        });
        var mine = wl.length ? '<b class="good">' + wl.join(' / ') + '</b>'
          : (y.playerAward ? '<b class="dim">' + esc(y.playerAward) + '</b>' : '<span class="dim">—</span>');
        html += '<div class="year-row"><span>' + y.year + '</span>' +
          (y.winner ? '<b class="dim">' + esc(y.winner) + GD.I18N.T('ui.0086') + esc(y.winnerTitle) + GD.I18N.T('ui.0382') : GD.I18N.T('ui.0383')) +
          '<span class="year-mine">' + mine + '</span>' +
          '<span class="mono">' + y.winnerScore + '</span></div>';
      });
    }
    html += '</div>';

    /* 平台方 */
    html += GD.I18N.T('ui.0384');
    if (s.myPlatform) {
      var mp = s.myPlatform;
      var hp = E.platformHealth(s);
      html += '<div class="mp-status">' +
        GD.I18N.T('ui.0385') + esc(mp.name) + '</b>' +
        '<span class="mono">' + mp.launched + GD.I18N.T('ui.0386') + esc(mp.budgetName) + ' / ' +
        esc(mp.priceName) + ' / ' + esc(mp.cutName) + '</span></div>' +
        GD.I18N.T('ui.0387') + Number(mp.install).toFixed(1) + GD.I18N.T('ui.0388') +
        GD.I18N.T('ui.0389') + mp.price + '</b>' +
        GD.I18N.T('ui.0390') + Math.round(mp.cut * 100) + '%</b></div>' +
        GD.I18N.T('ui.0391') + money(mp.lastRevenue) + '</b>' +
        GD.I18N.T('ui.0392') + mp.lastTitles + GD.I18N.T('ui.0393') + mp.thirdParty + GD.I18N.T('ui.0394') +
        (hp ? GD.I18N.T('ui.0395') + money(hp.upkeep) + '</b>' +
          GD.I18N.T('ui.0396') + (hp.net >= 0 ? 'good' : 'bad') + '">' +
          (hp.net >= 0 ? '+' : '') + money(hp.net) + '</b></div>' : '') +
        (hp && hp.danger ? GD.I18N.T('ui.0397') + hp.left +
          GD.I18N.T('ui.0398') : '') +
        '</div>';
    } else if (E.year(s) < GD.MYPLATFORM.minYear) {
      html += GD.I18N.T('ui.0399') + GD.MYPLATFORM.minYear + GD.I18N.T('ui.0400') + E.year(s) + GD.I18N.T('ui.0401');
    } else {
      var pick = ui.mpPick || { budget: 'normal', price: 'mid', cut: 'normal' };
      var pv = E.launchPreview(s, pick);
      var mpBlocked = E.launchBlock(s, pick);
      html += GD.I18N.T('ui.0402') +
        GD.I18N.T('ui.0403');
      html += mpPickRow('budget', GD.I18N.T('ui.0404'), GD.MYPLATFORM.tierBudget, pick);
      html += mpPickRow('price', GD.I18N.T('ui.0405'), GD.MYPLATFORM.tierPrice, pick);
      html += mpPickRow('cut', GD.I18N.T('ui.0406'), GD.MYPLATFORM.tierCut, pick);
      html += GD.I18N.T('ui.0407') + pv.install + GD.I18N.T('ui.0408') + pv.price +
        GD.I18N.T('ui.0409') + Math.round(pv.cut * 100) + GD.I18N.T('ui.0410') + money(pv.cost) + '</b>' +
        (mpBlocked === 'poor' ? GD.I18N.T('ui.0411') : '') + '</div>';
      html += '<button class="wide" data-act="launch-platform"' +
        (mpBlocked ? ' disabled' : '') + GD.I18N.T('ui.0412');
    }
    html += '</div>';

    html += '</div></div>';
    el.industry.innerHTML = html;
  }

  /* ---------------- 离线报告 ---------------- */

  function fmtAway(sec) {
    sec = Math.round(sec);
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    if (h > 0) return h + GD.I18N.T('ui.0413') + m + GD.I18N.T('ui.0414');
    if (m > 0) return m + GD.I18N.T('ui.0415');
    return sec + GD.I18N.T('ui.0416');
  }

  UI.showOffline = function (rep) {
    var sign = rep.total >= 0 ? '+' : '−';
    var html = '<div class="panel-card" style="width:min(460px,92vw)">' +
      GD.I18N.T('ui.0417') +
      GD.I18N.T('ui.0418') +
      '<div class="offline-rows">' +
      GD.I18N.T('ui.0419') + fmtAway(rep.seconds) + '</b></div>' +
      GD.I18N.T('ui.0420') + rep.days + GD.I18N.T('ui.0421') +
      (rep.copies > 0
        ? GD.I18N.T('ui.0422') + num(rep.copies) + GD.I18N.T('ui.0222') + money(rep.revenue) + '</b></div>'
        : '') +
      GD.I18N.T('ui.0423') + money(rep.tail) + '</b></div>' +
      GD.I18N.T('ui.0424') + (rep.total >= 0 ? 'good' : 'bad') + '">' + sign + money(Math.abs(rep.total)) + '</b></div>' +
      '</div>' +
      GD.I18N.T('ui.0425') +
      '</div>';
    el.offline.innerHTML = html;
    el.offline.hidden = false;
  };

  /* ---------------- 事件 ---------------- */

  function buildEvent() {
    if (!s.event) return;
    GD.SFX.eventAppear();
    var ev = s.event;
    var html = '<div class="modal-card">' +
      GD.I18N.T('ui.0426') + s.project.eventsDone + ' / ' + GD.BAL.eventAts.length + '</div>' +
      '<h3>' + esc(ev.title) + '</h3>' +
      '<p>' + esc(ev.body) + '</p>' +
      '<div class="choices">';
    ev.options.forEach(function (o, i) {
      /* 只有「要花钱且钱不够」才禁用。写成 o.cost > s.money 的话，
       * 现金为负时连 0 成本选项都会被禁掉，事件永远答不了 —— 软锁。 */
      var disabled = (o.cost || 0) > 0 && s.money < (o.cost || 0);
      html += '<button class="choice" data-choice="' + i + '"' + (disabled ? ' disabled' : '') + '>' +
        '<b>' + esc(o.label) + '</b><small>' + esc(o.tip) +
        (disabled ? GD.I18N.T('ui.0427') : '') + '</small></button>';
    });
    html += '</div></div>';
    el.event.innerHTML = html;
    el.event.hidden = false;
  }

  /* ---------------- 评审 ---------------- */

  function buildReview() {
    ui.revealed = 0;
    ui.totalShown = false;
    ui.lines = {};

    var html = '<div class="review-card">' +
      GD.I18N.T('ui.0428') +
      '<div class="critics">';
    GD.CRITICS.forEach(function (c, i) {
      html += '<div class="critic" data-i="' + i + '">' +
        '<div class="critic-score">—</div>' +
        '<div class="critic-name">' + esc(c.name) + '</div>' +
        '<div class="critic-tag">' + esc(c.tag) + '</div>' +
        '<div class="critic-line"></div>' +
        '</div>';
    });
    html += '</div>' +
      '<div class="review-total" id="rtotal">—</div>' +
      '<div id="rcats"></div>' +
      GD.I18N.T('ui.0429') +
      '</div>';
    el.review.innerHTML = html;
    el.review.hidden = false;
  }

  function updateReview() {
    if (!s.review) return;

    if (s.review.revealed > ui.revealed) {
      for (var i = ui.revealed; i < s.review.revealed; i++) {
        var card = el.review.querySelector('.critic[data-i="' + i + '"]');
        if (!card) continue;
        var score = s.review.scores[i];
        card.querySelector('.critic-score').textContent = String(score);
        card.classList.add('shown');
        if (score >= 8) card.classList.add('great');
        else if (score <= 4) card.classList.add('poor');

        var band = score >= 8 ? 'high' : score >= 6 ? 'mid' : 'low';
        var pool = GD.CRITICS[i].lines[band];
        var line = pool[(Math.random() * pool.length) | 0];
        card.querySelector('.critic-line').textContent = line;
        GD.SFX.reveal(i);
      }
      ui.revealed = s.review.revealed;
    }

    if (s.review.totalShown && !ui.totalShown) {
      ui.totalShown = true;
      var tEl = byId('rtotal');
      if (tEl) {
        tEl.textContent = s.review.total + ' / 40';
        /* 四项分要算「当前这一部」的：s.lastResult 是上一部发售时才写的，
         * 直接拿来用会把上一部的分挂在这一次的总分下面。破纪录只在结算页标。 */
        var box = byId('rcats');
        if (box) box.innerHTML = catsRowHtml({ cats: E.catScores(s, s.plan, s.review.total) });
        tEl.classList.add('shown');
        if (s.review.total >= 32) tEl.classList.add('great');
        else if (s.review.total < 20) tEl.classList.add('poor');
      }
      GD.SFX.total(s.review.total);
    }
  }

  /* ---------------- 破产 ---------------- */

  function buildBankrupt() {
    if (ui.bankStep === 2) {
      var html = '<div class="declare">' +
        GD.I18N.T('ui.0430') +
        GD.I18N.T('ui.0431');
      GD.DECLARATIONS_RETRY.forEach(function (d) {
        html += '<button class="dec" data-rebuild="' + d.id + '">' +
          '<b>' + esc(d.name) + '</b>' +
          '<span class="dec-desc">' + esc(d.desc) + '</span>' +
          '<span class="dec-tip">' + esc(d.tip) + '</span>' +
          '</button>';
      });
      html += '</div></div>';
      el.stage.innerHTML = html;
      setHint(GD.I18N.T('ui.0432'));
      return;
    }

    var rel = E.brands(s).map(function (b) { return b.name; });
    el.stage.innerHTML = '<div class="ending bankrupt">' +
      GD.I18N.T('ui.0433') +
      GD.I18N.T('ui.0434') +
      GD.I18N.T('ui.0435') +
      '<div class="ending-stats">' +
      GD.I18N.T('ui.0436') + s.history.length + GD.I18N.T('ui.0437') +
      GD.I18N.T('ui.0438') + num(Math.round((s.fans || 0) * GD.BAL.newCompanyFansKeep)) + '</b></div>' +
      GD.I18N.T('ui.0439') + ((s.research && s.research.done) || []).length + GD.I18N.T('ui.0440') +
      GD.I18N.T('ui.0441') + money(E.newCompanyMoney(s)) + '</b></div>' +
      (rel.length ? GD.I18N.T('ui.0442') + esc(rel.join(GD.I18N.T('ui.0038'))) + '</b></div>' : '') +
      '</div>' +
      GD.I18N.T('ui.0443') +
      '</div>';
    setHint(GD.I18N.T('ui.0444'));
  }

  /* ---------------- 结局 ---------------- */

  function buildEnding() {
    var r = E.ending(s);
    el.stage.innerHTML =
      '<div class="ending">' +
      '<div class="ending-tag">' + GD.BAL.startYear + ' — ' + GD.BAL.endYear + ' · ' + r.years + GD.I18N.T('ui.0445') +
      '<div class="ending-title">' + esc(r.title) + '</div>' +
      '<div class="ending-tone">' + esc(r.tone) + '</div>' +
      '<div class="ending-stats">' +
      GD.I18N.T('ui.0446') + r.releases + GD.I18N.T('ui.0437') +
      GD.I18N.T('ui.0447') + r.best + ' / 40</b></div>' +
      GD.I18N.T('ui.0448') + r.awards + GD.I18N.T('ui.0449') +
      GD.I18N.T('ui.0450') + (r.rep || 0) + ' / 100</b></div>' +
      GD.I18N.T('ui.0451') + num(r.fans) + '</b></div>' +
      GD.I18N.T('ui.0452') + money(r.earned) + '</b></div>' +
      '<div class="done-row"><span>' + esc(String(GD.I18N.T('ui.0780')).trim()) + '</span><b>' +
      (r.dominance || 0) + GD.I18N.T('ui.0781') + esc(domTierName(r.dominanceTier || 0)) +
      GD.I18N.T('ui.0786') + '</b></div>' +
      '</div>' +
      GD.I18N.T('ui.0453') +
      GD.I18N.T('ui.0454') + ((s.ng || 0) + 1) + GD.I18N.T('ui.0455') +
      GD.I18N.T('ui.0456') + E.comboCount(s) + GD.I18N.T('ui.0457') +
      E.brands(s).length + GD.I18N.T('ui.0458') + num(Math.floor((s.fans || 0) * GD.BAL.ngFansKeep)) +
      GD.I18N.T('ui.0459') + GD.BAL.startYear + GD.I18N.T('ui.0460') + GD.BAL.ngTimeSpeed +
      GD.I18N.T('ui.0461') + GD.BAL.ngComboBonus + GD.I18N.T('ui.0462') +
      '</div>';
    setHint(GD.I18N.T('ui.0463'));
  }

  /* ---------------- 发售决策 ---------------- */

  function buildRelease() {
    var o = E.releaseOptions(s);
    var canHold = s.money >= o.hold.cost && o.hold.days > 0;

    var nowCol = E.collisionAt(s, s.day);
    var holdCol = E.collisionAt(s, s.day + Math.round(o.hold.days));
    var nowEst = E.estimateSales(s, o.now.mult * nowCol.mult);
    /* 压货到手的是打了热度折扣的倍率 */
    var holdEst = E.estimateSales(s, o.hold.effMult * holdCol.mult);

    function clashLine(c) {
      if (!c.rival) return GD.I18N.T('ui.0464');
      var better = c.mult > 1;
      return '<div class="rel-clash ' + (better ? 'good' : 'bad') + '">' +
        (better ? GD.I18N.T('ui.0465') : GD.I18N.T('ui.0466')) + esc(c.rival.name) + GD.I18N.T('ui.0086') + esc(c.rival.title) + GD.I18N.T('ui.0087') +
        c.rival.score + GD.I18N.T('ui.0467') + c.mult.toFixed(2) + '</div>';
    }

    el.stage.innerHTML =
      '<div class="release">' +
      '<div class="rel-head">' +
      GD.I18N.T('ui.0468') +
      GD.I18N.T('ui.0469') + esc(o.date) + '</div>' +
      '</div>' +
      '<div class="rel-options">' +
      '<button class="rel-card" data-act="release-now">' +
      GD.I18N.T('ui.0470') +
      '<div class="rel-win' + (o.now.inWindow ? ' good' : '') + '">' + esc(o.now.name) + ' · ×' + o.now.mult.toFixed(2) + '</div>' +
      GD.I18N.T('ui.0471') + num(nowEst.low) + ' – ' + num(nowEst.high) + GD.I18N.T('ui.0472') +
      clashLine(nowCol) +
      '</button>' +
      '<button class="rel-card" data-act="release-hold"' + (canHold ? '' : ' disabled') + '>' +
      GD.I18N.T('ui.0473') + esc(o.hold.name) + '</div>' +
      '<div class="rel-win good">×' + o.hold.effMult.toFixed(2) + GD.I18N.T('ui.0474') + Math.round(o.hold.days) + GD.I18N.T('ui.0475') +
      GD.I18N.T('ui.0476') + money(o.hold.cost) + '</div>' +
      (o.hold.heat < 0.999
        ? '<div class="rel-heat">' + GD.I18N.T('ui.0790') + Math.round(o.hold.heat * 100) +
          GD.I18N.T('ui.0791') + o.hold.mult.toFixed(2) + '</div>'
        : '') +
      GD.I18N.T('ui.0471') + num(holdEst.low) + ' – ' + num(holdEst.high) + GD.I18N.T('ui.0472') +
      clashLine(holdCol) +
      '</button>' +
      '</div>' +
      GD.I18N.T('ui.0477') +
      '</div>';
    setHint(GD.I18N.T('ui.0478'));
  }

  /* ---------------- 销售 ---------------- */

  /* 世界地图：点地区切换投放对象。
   * 轮廓是手写的简化大陆，够认出是哪一块；地区名和数字都放在下面的表里，
   * 不压在地形上 —— 之前直接画在色块里，配色一变就看不清。 */
  var MAP_SHAPE = {
    na: ['M12,24 L52,16 L92,24 L102,40 L92,50 L84,62 L74,58 L70,68 L60,60 L50,56 L36,46 L20,40 Z'],
    eu: ['M150,30 L166,24 L182,26 L190,36 L184,44 L172,48 L160,44 L152,38 Z'],
    home: ['M288,36 L294,34 L298,44 L294,54 L288,52 Z'],
    asia: ['M196,22 L230,16 L264,22 L280,32 L284,48 L274,60 L262,56 L252,70 L240,66 L230,54 L214,48 L202,40 Z'],
    other: [
      'M78,80 L94,74 L104,86 L100,104 L92,120 L84,128 L78,116 L74,98 Z',
      'M150,56 L172,50 L190,56 L194,72 L186,92 L176,106 L164,100 L156,82 L148,68 Z',
      'M262,92 L282,88 L292,96 L288,108 L272,112 L262,104 Z'
    ]
  };
  var MAP_BADGE = { na: [56, 40], eu: [170, 36], home: [293, 44], asia: [240, 42], other: [88, 100] };

  function renderWorldMap() {
    var box = byId('worldmap');
    if (!box || !s.sales) return;
    var regs = E.regions(s);
    var ok = false;
    regs.forEach(function (r) { if (r.id === ui.mktRegion) ok = true; });
    if (!ok) ui.mktRegion = E.topRegion(s);
    var sig = regs.map(function (r) {
      return r.id + r.share.toFixed(3) + r.m.toFixed(3);
    }).join(',') + '|' + ui.mktRegion;
    if (sig !== ui.mapSig) {
      ui.mapSig = sig;
      var html = '<div class="map-head">' + GD.I18N.T('ui.0816') +
        '<span class="map-hint">' + GD.I18N.T('ui.0818') + '</span></div>' +
        '<svg class="map-svg" viewBox="0 0 320 160">';
      regs.forEach(function (r) {
        var on = r.id === ui.mktRegion ? ' on' : '';
        (MAP_SHAPE[r.id] || []).forEach(function (d) {
          html += '<path class="map-r' + on + '" d="' + d + '" data-region="' + r.id + '"></path>';
        });
      });
      regs.forEach(function (r, i) {
        var on = r.id === ui.mktRegion ? ' on' : '';
        var b = MAP_BADGE[r.id] || [0, 0];
        html += '<g class="map-g" data-region="' + r.id + '">' +
          '<circle class="map-b' + on + '" cx="' + b[0] + '" cy="' + b[1] + '" r="7.5"></circle>' +
          '<text class="map-n" x="' + b[0] + '" y="' + (b[1] + 3.2) + '">' + (i + 1) + '</text></g>';
      });
      html += '</svg>';
      html += '<div class="map-table">' +
        '<div class="map-row h"><span>' + GD.I18N.T('ui.0817') + '</span><span>' +
        GD.I18N.T('ui.0820') + '</span><span>' + GD.I18N.T('ui.map.copies') + '</span><span>' +
        GD.I18N.T('ui.map.revenue') + '</span></div>';
      regs.forEach(function (r, i) {
        var on = r.id === ui.mktRegion ? ' on' : '';
        html += '<button class="map-row' + on + '" data-region="' + r.id + '">' +
          '<span class="map-name"><i>' + (i + 1) + '</i>' + esc(r.name) +
          (r.m > 1.001 ? '<em>×' + r.m.toFixed(2) + '</em>' : '') + '</span>' +
          '<span>' + Math.round(r.share * 100) + '%</span>' +
          '<span id="rq-' + r.id + '">' + num(r.sold) + '</span>' +
          '<span id="rr-' + r.id + '">' + money(r.revenue) + '</span></button>';
      });
      html += '</div>';
      box.innerHTML = html;
    }
    /* 销量和收入每周都在变，只改文本不重建 DOM —— 一重建，正在按的按钮就被换掉了 */
    regs.forEach(function (r) {
      var a = byId('rq-' + r.id), b = byId('rr-' + r.id);
      if (a) a.textContent = num(r.sold);
      if (b) b.textContent = money(r.revenue);
    });
  }

  /* 销售页底部内嵌的宣发策略：只列当前所选地区的动作 */
  function renderInlineMarketing() {
    var box = byId('mkt-inline');
    if (!box || !s.sales) return;
    var rid = ui.mktRegion || E.topRegion(s);
    var list = E.marketingList(s, rid);
    /* 状态没变就别重建 DOM，否则按钮会在点击途中被换掉 */
    var sig = s.sales.index + "|" + rid + "|" + E.regionMul(s, rid).toFixed(3) + "|" +
      list.map(function (a) { return a.id + a.left + (a.can ? 1 : 0); }).join(",");
    if (sig === ui.mktSig) return;
    ui.mktSig = sig;
    var reg = null;
    E.regions(s).forEach(function (r) { if (r.id === rid) reg = r; });
    var html = GD.I18N.T('ui.0817') + (reg ? esc(reg.name) : '') +
      (reg ? ' ×' + reg.m.toFixed(2) : '') + ' · ' + GD.I18N.T('ui.0479') +
      '<div class="mkt-row">';
    list.forEach(function (a) {
      html += '<button class="mkt-chip" data-mkt="' + a.id + '"' +
        (a.can ? '' : ' disabled') +
        ' title="' + esc(a.desc + GD.I18N.T('ui.0480') + a.mul.toFixed(2)) + '">' +
        '<b>' + esc(a.name) + '</b>' +
        '<span class="mkt-chip-eff">×' + a.mul.toFixed(2) + '</span>' +
        '<span class="mkt-chip-cost">' + (a.cost ? money(a.cost) : GD.I18N.T('ui.0270')) + '</span>' +
        '<em>' + a.left + '/' + a.max + '</em></button>';
    });
    html += '</div>';
    box.innerHTML = html;
  }

  function buildSales() {
    ui.weekCount = 0;
    ui.mktSig = null;
    ui.mapSig = null;
    ui.mktRegion = E.topRegion(s);
    el.stage.innerHTML =
      '<div class="sales">' +
      '<div class="sales-window">' + esc(s.release ? (s.release.id ? GD.I18N.T('window.' + s.release.id + '.name') : s.release.name) : GD.I18N.T('ui.0298')) +
      ' · ×' + (s.release ? s.release.mult : 1).toFixed(2) +
      (s.release && s.release.collision ? GD.I18N.T('ui.0481') + s.release.collision.mult.toFixed(2) : '') + '</div>' +
      '<div class="sales-head">' +
      GD.I18N.T('ui.0482') +
      GD.I18N.T('ui.0483') +
      GD.I18N.T('ui.0814') +		/* 累计成本 */
      GD.I18N.T('ui.0815') +		/* 盈亏 */
      '</div>' +
      '<div class="weeks" id="weeks"></div>' +
      '<div class="sales-acts">' +
      GD.I18N.T('ui.0484') + money(GD.BAL.adCost) +
      GD.I18N.T('ui.0485') + Math.round((GD.BAL.adBoost - 1) * 100) + '%</button></div>' +
      '<div class="sales-cols">' +
      '<div class="worldmap" id="worldmap"></div>' +
      '<div class="mkt-inline" id="mkt-inline"></div>' +
      '</div>' +
      '</div>';
    setHint(GD.I18N.T('ui.0486'));
  }

  function updateSales() {
    if (!s.sales) return;
    /* 宣发按钮不能每帧重绘：innerHTML 一换，按下的按钮就被替换，click 永远不触发 */
    renderWorldMap();
    renderInlineMarketing();

    var copiesEl = byId('copies');
    if (copiesEl) copiesEl.textContent = num(s.sales.sold);
    var revEl = byId('revenue');
    if (revEl) revEl.textContent = money(s.sales.revenue);

    /* 盈亏：销售期就能看到回本了没有，不用等到 20 周结束的结算页。
     * 成本是项目累计投入（授权费 + 工资 + 事件/小决定花的钱）。 */
    var pnlEl = byId('pnl');
    if (pnlEl) {
      var cost = (s.project && s.project.cost) || 0;
      var net = s.sales.revenue - cost;
      pnlEl.textContent = (net >= 0 ? '+' : '−') + money(Math.abs(net));
      pnlEl.className = 'sales-big ' + (net >= 0 ? 'good' : 'bad');
    }
    var costEl = byId('cost');
    if (costEl) costEl.textContent = money((s.project && s.project.cost) || 0);

    if (s.sales.index !== ui.weekCount) {
      ui.weekCount = s.sales.index;
      var max = 1;
      s.sales.weeks.forEach(function (w) { if (w.copies > max) max = w.copies; });
      var html = '';
      s.sales.weeks.forEach(function (w) {
        var h = Math.max(6, Math.round(w.copies / max * 100));
        html += '<div class="week"><i style="height:' + h + '%"></i><span>' + w.week + '</span></div>';
      });
      var weeks = byId('weeks');
      if (weeks) weeks.innerHTML = html;
      if (s.sales.index > 0) GD.SFX.week();
    }

    var ad = byId('adbtn');
    if (ad) {
      if (s.sales.adUsed > 0) { ad.textContent = GD.I18N.T('ui.0487'); ad.disabled = true; }
      else if (s.sales.index >= 6) { ad.textContent = GD.I18N.T('ui.0488'); ad.disabled = true; }
      else if (s.money < GD.BAL.adCost) { ad.textContent = GD.I18N.T('ui.0489'); ad.disabled = true; }
    }
  }

  /* ---------------- 收尾 ---------------- */

  /* 四项分（程序 / 剧本 / 美术 / 音效）：玩家反馈要看到「具体强在哪」 */
  var CAT_KEY = {
    code: 'ui.0702', script: 'ui.0703', art: 'ui.0704', audio: 'ui.0705'
  };
  function catsRowHtml(r) {
    if (!r || !r.cats) return '';
    var rec = r.catRecords || {};
    var html = '<div class="cats-row">';
    ['code', 'script', 'art', 'audio'].forEach(function (k) {
      var v = r.cats[k];
      if (v == null) return;
      var up = rec[k] ? '<i class="cat-up">+' + rec[k] + '</i>' : '';
      html += '<span class="cat-item' + (rec[k] ? ' rec' : '') + '" data-cat="' + k + '">' +
        '<label>' + GD.I18N.T(CAT_KEY[k]) + '</label><b>' + v + '</b>' + up + '</span>';
    });
    html += '</div>';
    return html;
  }

  /* ---- 设计复盘（结算页折叠面板） ---- */
  function pmFmt(val, isScore) {
    var a = Math.abs(val);
    return isScore ? a.toFixed(1) : num(Math.round(a));
  }
  function pmRowsHtml(rows, isScore) {
    if (!rows.length) return '';
    var maxAbs = 0;
    for (var i = 0; i < rows.length; i++) maxAbs = Math.max(maxAbs, Math.abs(rows[i].val));
    var unit = isScore ? GD.I18N.T('ui.pm.pt') : GD.I18N.T('ui.pm.unitC');
    var out = '';
    for (var j = 0; j < rows.length; j++) {
      var x = rows[j];
      var up = x.val >= 0;
      var pct = maxAbs > 0 ? Math.round(Math.abs(x.val) / maxAbs * 100) : 0;
      var mulTxt = x.mul == null ? GD.I18N.T('ui.pm.plus') : '×' + x.mul.toFixed(2);
      out += '<div class="pm-row ' + (up ? 'up' : 'down') + '">' +
        '<span class="pm-name">' + esc(GD.I18N.T('ui.pm.f.' + x.key)) + '</span>' +
        '<span class="pm-mul">' + mulTxt + '</span>' +
        '<span class="pm-bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="pm-val">' + (up ? '+' : '−') + pmFmt(x.val, isScore) + unit + '</span>' +
        '</div>';
    }
    return out;
  }
  function postmortemHtml(r, prev) {
    if (!r || !r.report) return '';
    var pm = E.postmortem(r.report, r.total);
    if (!pm) return '';
    var html = '<details class="pm"><summary>' + GD.I18N.T('ui.pm.title') + '</summary>';
    html += '<div class="pm-sec"><div class="pm-head">' + GD.I18N.T('ui.pm.score') +
      '<em>' + GD.I18N.T('ui.pm.est') + '</em></div>';
    html += '<div class="pm-row base"><span class="pm-name">' + GD.I18N.T('ui.pm.base') +
      '</span><span class="pm-mul"></span><span class="pm-bar"></span><span class="pm-val">' +
      pm.score.base.toFixed(1) + GD.I18N.T('ui.pm.pt') + '</span></div>';
    html += pmRowsHtml(pm.score.rows, true);
    if (Math.abs(pm.score.other) >= 0.1) {
      html += '<div class="pm-row other ' + (pm.score.other >= 0 ? 'up' : 'down') + '">' +
        '<span class="pm-name">' + GD.I18N.T('ui.pm.other') + '</span>' +
        '<span class="pm-mul"></span><span class="pm-bar"></span>' +
        '<span class="pm-val">' + (pm.score.other >= 0 ? '+' : '−') +
        Math.abs(pm.score.other).toFixed(1) + GD.I18N.T('ui.pm.pt') + '</span></div>';
    }
    html += '</div>';
    html += '<div class="pm-sec"><div class="pm-head">' + GD.I18N.T('ui.pm.sales') +
      '<em>' + num(pm.sales.total) + GD.I18N.T('ui.pm.unitC') + '</em></div>';
    html += pmRowsHtml(pm.sales.rows, false);
    html += '</div>';
    /* 与上一部对比：评分差 + 销量变化百分比 */
    if (prev && prev.total != null) {
      var dScore = r.total - prev.total;
      var pct = prev.copies > 0 ? (r.copies - prev.copies) / prev.copies * 100 : 0;
      html += '<div class="pm-prev">' + GD.I18N.T('ui.pm.prev') + ': ' +
        GD.I18N.T('ui.pm.prevScore') + ' ' + (dScore >= 0 ? '+' : '−') + Math.abs(dScore) + GD.I18N.T('ui.pm.pt') +
        ' · ' + GD.I18N.T('ui.pm.prevSales') + ' ' + (pct >= 0 ? '+' : '−') + Math.abs(pct).toFixed(0) + '%</div>';
    } else {
      html += '<div class="pm-prev none">' + GD.I18N.T('ui.pm.firstWork') + '</div>';
    }
    html += '</details>';
    return html;
  }

  function buildDone() {
    var r = s.lastResult;
    if (!r) return;
    var g = E.genre(r.genre), t = E.theme(r.theme);
    var verdict = r.total >= 32 ? GD.I18N.T('ui.0490') : r.total >= 26 ? GD.I18N.T('ui.0491') : r.total >= 20 ? GD.I18N.T('ui.0492') : GD.I18N.T('ui.0493');
    var cls = r.total >= 26 ? 'good' : r.total >= 20 ? '' : 'bad';

    el.stage.innerHTML =
      '<div class="done">' +
      GD.I18N.T('ui.0494') + esc(E.histName(r)) + GD.I18N.T('ui.0495') +
      '<div class="done-score ' + cls + '">' + r.total + '<span>/40</span></div>' +
      (r.isRecord ? '<div class="rec-badge">' + GD.I18N.T('ui.0700') + ' +' + r.beatBy +
        GD.I18N.T('ui.0701') + '</div>' : '') +
      catsRowHtml(r) +
      GD.I18N.T('ui.0496') + num(r.copies) + GD.I18N.T('ui.0497') +
      GD.I18N.T('ui.0498') + money(r.revenue) + '</b></div>' +
      GD.I18N.T('ui.0499') + money(r.cost || 0) + '</b></div>' +
      GD.I18N.T('ui.0500') + ((r.profit || 0) >= 0 ? 'good' : 'bad') + '">' +
        ((r.profit || 0) >= 0 ? '+' : '−') + money(Math.abs(r.profit || 0)) + '</b></div>' +
      GD.I18N.T('ui.0501') + esc(r.window || GD.I18N.T('ui.0298')) + ' ×' + (r.windowMult || 1).toFixed(2) + '</b></div>' +
      GD.I18N.T('ui.0502') + cls + '">' + verdict + '</b></div>' +
      (s.lastXp ? GD.I18N.T('ui.0503') + s.lastXp.gain + GD.I18N.T('ui.0504') +
        (s.lastXp.ups.length ? ' · ' + s.lastXp.ups.map(function (x) { return E.staffById(s, x.id).name + GD.I18N.T('ui.0505') + x.level; }).join(GD.I18N.T('ui.0506')) : '') +
        '</div>' : '') +
      GD.I18N.T('ui.0507') +
      postmortemHtml(r, (s.history && s.history.length >= 2) ? s.history[s.history.length - 2] : null) +
      '</div>';
    setHint(GD.I18N.T('ui.0508'));
  }

  /* ---------------- 办公室 ---------------- */

  function updateOffice() {
    var leaders = document.querySelectorAll('.desk');
    var active = (s.phase === 'developing' || s.phase === 'event') ? s.plan.leader : null;

    for (var i = 0; i < leaders.length; i++) {
      var d = leaders[i];
      var id = d.getAttribute('data-staff');
      var isActive = id === active;
      d.classList.toggle('active', isActive);
      var b = d.querySelector('.bubble');
      if (!b) continue;
      if (isActive) {
        b.hidden = false;
        b.textContent = s.phase === 'event' ? '……' : Math.round(s.project.progress * 100) + '%';
      } else {
        b.hidden = true;
      }
    }
  }

  UI.phaseReset = function () { ui.phase = null; };


  /* 给槽位起个名字，便于区分（存在 slot.name） */
  function slotRename(idx) {
    var list = readSlots();
    var slot = list[idx];
    if (!slot) return false;
    var name = null;
    try { name = window.prompt(GD.I18N.T('ui.0509'), slot.name || ''); } catch (e) { return false; }
    if (name === null) return false;
    name = String(name).trim().slice(0, 24);
    if (name) slot.name = name; else delete slot.name;
    writeSlots(list);
    return true;
  }

  function slotSave(idx) {
    var list = readSlots();
    if (idx < 0 || idx >= SLOT_MAX) return false;
    list[idx] = {
      at: Date.now(),
      label: slotSummary(s),
      text: E.serialize(s)
    };
    writeSlots(list);
    return true;
  }
  function slotLoad(idx) {
    var list = readSlots();
    var slot = list[idx];
    if (!slot || !slot.text) return false;
    try {
      var st = E.deserialize(slot.text);
      if (!st) return false;
      hooks.onLoad ? hooks.onLoad(st) : location.reload();
      return true;
    } catch (e) { return false; }
  }
  function slotDelete(idx) {
    var list = readSlots();
    if (!list[idx]) return false;
    list.splice(idx, 1);
    writeSlots(list);
    return true;
  }
  function slotImport(text) {
    var st = null;
    try { st = E.deserialize(text); } catch (e) { return { ok: false, reason: 'bad' }; }
    if (!st) return { ok: false, reason: 'bad' };
    var list = readSlots();
    if (list.length >= SLOT_MAX) return { ok: false, reason: 'full' };
    list.push({ at: Date.now(), label: slotSummary(st), text: text });
    writeSlots(list);
    return { ok: true };
  }

})(window.GD = window.GD || {});