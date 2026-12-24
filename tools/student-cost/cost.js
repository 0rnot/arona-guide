/* 生徒の育成計算機の「総額」の区画（元の「生徒 1 人の育成費用」）。data.js（window.COST）を読んで、
   今 → 目標の差ぶんを足し合わせる。

   **2026-09-26 に星上げ（eleph）・潜在解放（potential）と 1 本にまとめた。**生徒は区画の外の
   欄で 1 回だけ選び、index.html の `window.SCHUB` がこの区画へ `pick()` で渡す。
   カード（顔と名前）も SCHUB が描く。この区画は自分の入力と結果だけを持つ。

   段の数え方は全部これ。**「今」の段は済んでいて、「目標」の段はまだ。**
   たとえば EX を 1 → 3 にするなら、レシピの段 0（Lv1→2）と段 1（Lv2→3）を足す。
   配列の添字と「今の値」がそのままずれるので、from-1 から to-2 まで、で統一する。 */
(function () {
  'use strict';
  var C = window.COST;
  var HUB = window.SCHUB;
  var el = function (id) { return document.getElementById(id); };
  var NONE = null;                 // 生徒を選ぶ前
  var student = NONE;
  /* レベルの上限。**need の行数がそのまま上限**（いまは 90。最終行は 0 で、
     「Lv90 から先は無い」の意味）。90 と手で書いていると、上限が上がった日に
     選択肢だけ古いまま残る——固有武器が★3 で取り残されていたのと同じ壊れ方
     （2026-08-31 の先生の指摘。teacher-level・bond と同じ作法に揃えた） */
  var LVMAX = C.need.length;

  function fmt(n) { return Math.round(n).toLocaleString('ja-JP'); }

  /* ------------------------------------------------------------ 育てるところ

     min / max は「その項目が取りうる値」。step は段の配列で、
     値 v から v+1 へ上がるのに使うのが step[v - min]。`h` は表の見出し。 */
  var ROWS = [
    { k: 'lv',  nm: 'レベル',         h: 'Lv',       min: 1, max: LVMAX },
    { k: 'ex',  nm: 'EX スキル',      h: 'EX',       min: 1, slot: 'ex' },
    { k: 'sk1', nm: 'ノーマルスキル', h: 'ノーマル', min: 1, slot: 'sk' },
    { k: 'sk2', nm: 'パッシブスキル', h: 'パッシブ', min: 1, slot: 'sk' },
    { k: 'sk3', nm: 'サブスキル',     h: 'サブ',     min: 1, slot: 'sk' },
    { k: 'tr',  nm: '星（神秘開放）', h: '星',       min: 1, slot: 'tr', star: true },
    { k: 'wp',  nm: '固有武器',       h: '固有武器', min: 1, slot: 'wp', weapon: true },
    { k: 'gr',  nm: '愛用品',         h: '愛用品',   min: 1, slot: 'gr', gear: true }
  ];
  var ROW = {};
  ROWS.forEach(function (r) { ROW[r.k] = r; });

  var state = {};                  // state[k] = { f: 今, t: 目標 }
  ROWS.forEach(function (r) { state[r.k] = { f: r.min, t: r.min }; });
  state.lv = { f: 1, t: LVMAX };

  /* ------------------------------------------------------------ 装備 3 部位

     **2026-09-26 に足した**（先生の判断 Q2-1）。部位は生徒ごとに決まっていて
     （`stu[].eq`、ゲームの装備欄の順）、1 行に「今の Tier/Lv → 目標の Tier/Lv」を持つ。

     **数え方は深掘り側の 2 本と同じ。**別の数え方を作ると、リンクで飛んだ先と合わない。
       Tier 上げ  装備設計図の周回計算機と同じレシピ（`eq.rec[部位][T]` が T-1 → T の 1 段）
       レベル     装備の強化珠計算機の rowExp() をそのまま写した。**Tier が上がると
                  Lv1 に戻る**ので、途中の Tier は上限まで上げきった経験値を足す */
  var EQ = C.eq;
  var EQMAX = EQ.maxLv.length;       // 10
  function eqMaxLv(t) { return EQ.maxLv[t - 1]; }
  function eqCum(t, l) { var a = EQ.cum[String(t)]; return a[Math.max(1, Math.min(l, eqMaxLv(t)))]; }
  function eqExp(e) {
    if (e.t1 < e.t0 || (e.t1 === e.t0 && e.l1 <= e.l0)) return 0;
    if (e.t1 === e.t0) return eqCum(e.t0, e.l1) - eqCum(e.t0, e.l0);
    var x = eqCum(e.t0, eqMaxLv(e.t0)) - eqCum(e.t0, e.l0);
    for (var t = e.t0 + 1; t < e.t1; t++) x += eqCum(t, eqMaxLv(t));
    return x + eqCum(e.t1, e.l1);
  }
  /** Tier を t0 → t1 に上げる設計図とクレジット。 */
  function eqTier(cat, t0, t1) {
    var out = { credit: 0, mats: {} };
    for (var t = t0 + 1; t <= t1; t++) {
      var r = (EQ.rec[cat] || {})[String(t)];
      if (!r) continue;
      out.credit += r[0];
      r[1].forEach(function (m) { out.mats[m[0]] = (out.mats[m[0]] || 0) + m[1]; });
    }
    return out;
  }
  /** 範囲に収める。**目標は今より下げない**（同じ Tier なら Lv も） */
  function eqNorm(e) {
    var c = function (v, a, b) { v = Math.floor(+v || 0); return Math.min(Math.max(v, a), b); };
    e.t0 = c(e.t0, 1, EQMAX); e.l0 = c(e.l0, 1, eqMaxLv(e.t0));
    e.t1 = c(e.t1, e.t0, EQMAX); e.l1 = c(e.l1, e.t1 === e.t0 ? e.l0 : 1, eqMaxLv(e.t1));
    return e;
  }
  function eqBlank() { return { t0: 1, l0: 1, t1: 1, l1: 1 }; }
  var eqs = [eqBlank(), eqBlank(), eqBlank()];

  /* ------------------------------------------------------------ 固有武器の Lv

     **2026-09-26 に固有武器の強化計算機（tools/weapon/）から移した**（先生の判断 Q5-1。
     weapon は廃止）。数え方は weapon と同じ:
       経験値   WX.cum[L] が Lv1 から Lv L まで。a → b は cum[b] - cum[a]
       上限     武器の★で決まる（WX.maxLv[★-1]。★1 Lv30 … ★4 Lv60）。日本の上限 WX.jpLv で頭を押さえる
       クレジット  **数えない。**weapon も出していなかった（WeaponLvUpCoefficient はあるが
                実機で突き合わせていない）
     ★は上の「固有武器」行（state.wp）がそのまま使う。**Lv は ROWS に入れない。**
     入れるとハッシュの並びがずれて、古い URL が開けなくなる */
  var WX = C.wx;
  function wcap(s) { return Math.min(WX.maxLv[Math.max(1, s) - 1] || WX.jpLv, WX.jpLv); }
  function wexp(a, b) { return Math.max(0, (WX.cum[b] || 0) - (WX.cum[a] || 0)); }
  var wl = { f: 1, t: 1 };
  /** 範囲に収める。今は今の★の上限まで、目標は目標の★の上限までで、今より下げない */
  function wlNorm() {
    var c = function (v, a, b) { v = Math.floor(+v || 1); return Math.min(Math.max(v, a), b); };
    wl.f = c(wl.f, 1, wcap(state.wp.f));
    wl.t = c(wl.t, wl.f, wcap(state.wp.t));
  }
  /** その生徒の武器で 1.5 倍になる系統（撃針はどの武器種でも入る） */
  function wHot() {
    return (student && student.wt && WX.bonus[student.wt]) || [];
  }

  /* 手持ちのレポート。**初級・中級・上級・最上級の順**（C.rep は経験値の小さい順） */
  var own = [0, 0, 0, 0];

  /* 潜在解放も足すか。**既定は足さない**（まとめる前の数字と変えないため）。
     足すのは「潜在」の区画の今 → 目標のぶんで、pot.js の `SCHUB.secs.pot.total()` から読む。
     星上げ（神名文字）はもともと「星」と「固有武器」の行で数えているので、足す口は作らない */
  var incPot = false;

  /** その項目が今の生徒で使えるか。使えない行は畳んで選べなくする。 */
  function avail(r) {
    if (!r.slot) return true;
    // **生徒を選ぶまでは、レベル以外は数えない。**素材もクレジットも生徒ごとに違う
    if (!student) return false;
    return (student[r.slot] || []).length > 0;
  }

  /* 段の配列の起点。**どの項目も 1 段目が「1 → 2」**なので 1 で揃っている
     （星は★1→★2、固有武器は★1→★2、愛用品は T1→T2）。
     星だけは「選べる下限」が初期★でこことずれるので、lo() を別に持っている。 */
  var BASE = 1;

  /** 選べる下限。星は初期★より下げられない。 */
  function lo(r) {
    if (r.star && student) return student.r;
    return r.min;
  }

  /** 選べる上限。段の数で決まるので、固有武器と愛用品は生徒によって変わる。 */
  function hi(r) {
    if (!r.slot) return r.max;
    var n = student ? (student[r.slot] || []).length : 0;
    return BASE + n;
  }

  /** 表示用の値 */
  function opt(v, r) { return (r.star || r.weapon ? '★' : r.gear ? 'T' : 'Lv') + v; }

  /* ------------------------------------------------------------ 目標の表

     **列が項目、上の段が今、下の段が目標。**2026-12-24 まで 1 項目 1 行の 14 行で、
     スマホでは答えまで画面 2 枚ぶん降りていた。

     組み立て（build）は生徒が変わったときだけで、値の書き換えは paint()。
     **触るたびに組み直すと、次に押そうとしたマスが消える**（数字の欄は、別のマスを
     押した瞬間に change が来る） */

  /** 1 マス。key は「項目.f（今）/ 項目.t（目標）」。Lv だけは打ち込める欄にする（90 段もある） */
  function ctl(key, label, num) {
    return num
      ? '<input type="number" inputmode="numeric" step="1" data-c="' + key + '" aria-label="' + label + '">'
      : '<select data-c="' + key + '" aria-label="' + label + '"></select>';
  }
  /** そのマスが取れる範囲と、今の値。`up` は「ここを上げる」の色 */
  function spec(key) {
    var q = key.split('.'), a = q[0], w = q[1];
    if (a === 'wl') {
      return { a: 1, b: wcap(w === 'f' ? state.wp.f : state.wp.t), v: wl[w], pre: '', up: w === 't' && wl.t > wl.f };
    }
    if (a === 'e0' || a === 'e1' || a === 'e2') {
      var e = eqs[+a.charAt(1)], tier = w.charAt(0) === 't', tgt = w.charAt(1) === '1';
      var more = e.t1 > e.t0 || (e.t1 === e.t0 && e.l1 > e.l0);
      return { a: 1, b: tier ? EQMAX : eqMaxLv(tgt ? e.t1 : e.t0), v: e[w], pre: tier ? 'T' : '', up: tgt && more };
    }
    var r = ROW[a], st = state[a];
    return { a: lo(r), b: hi(r), v: st[w], pre: r.star || r.weapon ? '★' : r.gear ? 'T' : '',
             up: w === 't' && st.t > st.f };
  }
  /** 今と目標が取れる範囲を外れていたら収める */
  function clamp() {
    ROWS.forEach(function (r) {
      var a = lo(r), b = hi(r), st = state[r.k];
      st.f = Math.min(Math.max(st.f, a), b);
      st.t = Math.min(Math.max(st.t, st.f), b);
    });
    wlNorm();
    eqs.forEach(eqNorm);
  }
  function options(x) {
    var o = '';
    for (var v = x.a; v <= x.b; v++) o += '<option value="' + v + '">' + x.pre + v + '</option>';
    return o;
  }
  function paint() {
    clamp();
    [].forEach.call(el('goals').querySelectorAll('[data-c]'), function (x) {
      var c = spec(x.dataset.c), sig = c.pre + c.a + '-' + c.b;
      if (x.dataset.sig !== sig) {
        if (x.tagName === 'SELECT') x.innerHTML = options(c); else { x.min = c.a; x.max = c.b; }
        x.dataset.sig = sig;
      }
      if (x !== typing) x.value = c.v;
      x.classList.toggle('up', !!c.up);
    });
    // 装備の絵は**目標の Tier**のもの
    eqs.forEach(function (e, i) {
      var g = el('eq-img-' + i);
      if (g && student) g.src = '../img/equipment_icon_' + student.eq[i].toLowerCase() + '_tier' + e.t1 + '.webp';
    });
    var P = potRange(), pn = el('pot-now');
    if (pn) pn.textContent = P || '';
    var st = el('lk-star');
    if (st) st.setAttribute('data-star', starSteps().join('.'));
  }
  /** 星上げの区画の段（1〜5 が★、6〜が固有 2〜）で言うと、今と目標はどこか */
  function starSteps() {
    var f = function (w) { return state.wp[w] > 1 ? 4 + state.wp[w] : state.tr[w]; };
    return [f('f'), f('t')];
  }

  /** 表 1 枚。cols は [見出し, 今のマス, 目標のマス] */
  function table(cls, cols) {
    return '<div class="gm ' + cls + '" style="--n:' + cols.length + '">' +
      '<span></span>' + cols.map(function (c) { return '<span class="h">' + c[0] + '</span>'; }).join('') +
      '<span class="l">今</span>' + cols.map(function (c) { return c[1]; }).join('') +
      '<span class="l">目標</span>' + cols.map(function (c) { return c[2]; }).join('') + '</div>';
  }
  function build() {
    var col = function (r) {
      if (!avail(r)) return [r.h, '<span class="no">—</span>', '<span class="no">—</span>'];
      var num = r.k === 'lv';
      return [r.h, ctl(r.k + '.f', r.nm + 'の今', num), ctl(r.k + '.t', r.nm + 'の目標', num)];
    };
    if (!student) {
      el('goals').innerHTML = table('one', [col(ROW.lv)]) +
        '<p class="gwait">生徒を選ぶと、スキル・星・固有武器・装備も決められます。</p>';
      paint();
      return;
    }
    var wc = avail(ROW.wp)
      ? ['固有 Lv', ctl('wl.f', '固有武器の今の Lv', true), ctl('wl.t', '固有武器の目標の Lv', true)]
      : ['固有 Lv', '<span class="no">—</span>', '<span class="no">—</span>'];
    var two = function (i, w, nm) {
      return '<span class="two">' + ctl('e' + i + '.t' + w, nm + ' Tier') + ctl('e' + i + '.l' + w, nm + ' Lv', true) + '</span>';
    };
    el('goals').innerHTML =
      table('', ['lv', 'ex', 'sk1', 'sk2', 'sk3'].map(function (k) { return col(ROW[k]); })) +
      '<div class="gsec"><h3>星・固有武器・愛用品</h3><a href="#pane=star" data-star="" id="lk-star">星上げの区画</a></div>' +
      table('', [col(ROW.tr), col(ROW.wp), wc, col(ROW.gr)]) +
      '<div class="gsec"><h3>装備<small>Tier と Lv</small></h3><a href="../equipment/#pane=farm">設計図の周回</a></div>' +
      table('eq', student.eq.map(function (cat, i) {
        var nm = EQ.catJa[cat];
        return ['<img id="eq-img-' + i + '" alt="" width="28" height="28">' + nm,
                two(i, 0, nm + 'の今の'), two(i, 1, nm + 'の目標の')];
      })) +
      /* 潜在解放。**「潜在」の区画の今 → 目標をそのまま足す**（ここでは段を選ばない） */
      '<div class="gsec inc"><label class="incbox"><input type="checkbox" id="i-incpot"' + (incPot ? ' checked' : '') +
      '> 潜在解放も足す<small id="pot-now"></small></label><a href="#pane=pot" data-go="pot">段を決める</a></div>';
    paint();
  }

  /* ------------------------------------------------------------ 集計 */

  /** 段の配列 steps の from → to ぶんを足す。戻りは { credit, mats } */
  function sum(steps, from, to, base, times) {
    var out = { credit: 0, mats: {} };
    if (!steps) return out;
    times = times || 1;
    for (var v = from; v < to; v++) {
      var s = steps[v - base];
      if (!s) continue;
      out.credit += s[0] * times;
      s[1].forEach(function (m) { out.mats[m[0]] = (out.mats[m[0]] || 0) + m[1] * times; });
    }
    return out;
  }

  /** 「潜在」の区画の段（表示用）。区画がまだ無ければ空 */
  function potRange() {
    var pt = HUB.secs.pot;
    if (!pt || !student) return null;
    var t = pt.total();
    return t.label;
  }

  function merge(dst, src) {
    Object.keys(src).forEach(function (k) { dst[k] = (dst[k] || 0) + src[k]; });
  }

  /* 要る素材の並べ方。**オーパーツ・ノート・BD は 1 系統 1 段で、左から下の段 → 上の段。**
     列を揃えるので、どの段が足りないかが縦にも読める（2026-12-24 まで 1 品 1 枚の札で、
     14 種類で画面 1 枚ぶんあった）。設計図は部位ごと。残りは名前つきの札 */
  var SERIES = ['oopart', 'note', 'bd'];
  function fam(k) { return String((C.mat[k] || {}).i || '').replace(/_\d+$/, ''); }
  function common(a, b) {
    for (var n = a.length; n > 0; n--) {
      for (var i = 0; i + n <= a.length; i++) if (b.indexOf(a.substr(i, n)) >= 0) return a.substr(i, n);
    }
    return '';
  }
  /* 系統の呼び名は、4 段の名前に共通するところ（「ネブラディスク」「技術ノート（アビドス）」） */
  var famName = {};
  (function () {
    var g = {};
    Object.keys(C.mat).forEach(function (k) {
      var m = C.mat[k];
      if (SERIES.indexOf(m.k) < 0) return;
      (g[fam(k)] = g[fam(k)] || [])[m.t] = m.n;
    });
    Object.keys(g).forEach(function (f) {
      var a = g[f].filter(Boolean), n = a.reduce(common).replace(/^級/, '').replace(/の$/, '');
      famName[f] = n.length > 2 ? n : a[a.length - 1];     // 「黄金の糸／黄金の布」は共通が短すぎる
    });
  })();
  /** 押した先。**オーパーツ・ノート・BD は掘り場、文字は星上げの区画、設計図は周回計算機** */
  function matHref(k, n) {
    var m = C.mat[k] || {};
    if (SERIES.indexOf(m.k) >= 0) return '../farm/#m=I' + k + '&f=' + n + '|0|1&pane=farm';
    if (m.k === 'eqp') return '../equipment/#pane=farm';
    return '';
  }
  function matSmall(k, n) {
    var m = C.mat[k], h = matHref(k, n), t = m.k === 'eqp' ? '<i>T' + m.t + '</i>' : '';
    return '<a class="mt rar-' + m.r + '"' + (m.k === 'eqp' ? '' : ' style="grid-column:' + (m.t + 1) + '"') +
      ' href="' + h + '" title="' + m.n + '" aria-label="' + m.n + ' ' + fmt(n) + ' 個">' +
      '<span class="im"><img src="../img/' + m.i + '.webp" alt="" width="34" height="34" loading="lazy">' + t + '</span>' +
      '<b>' + fmt(n) + '</b></a>';
  }
  function matBig(k, n) {
    var m = C.mat[k] || { n: '？', i: 'item_icon_expitem_0' };
    var tag = m.k === 'stone' ? ['<a href="#pane=star" data-star="' + starSteps().join('.') + '" class="mat stone">', '</a>']
                              : ['<div class="mat">', '</div>'];
    return tag[0] + '<img src="../img/' + m.i + '.webp" alt="" width="36" height="36" loading="lazy">' +
      '<span class="tx"><span class="nm">' + m.n + '</span><span class="ct">' + fmt(n) + '</span></span>' + tag[1];
  }
  function drawMats(mats, ids) {
    var big = [], rows = {}, order = [];
    ids.forEach(function (k) {
      var m = C.mat[k] || {}, i = SERIES.indexOf(m.k);
      if (i < 0 && m.k !== 'eqp') { big.push(k); return; }
      var f = m.k === 'eqp' ? m.c : fam(k);
      if (!rows[f]) {
        rows[f] = [];
        order.push({ f: f, n: m.k === 'eqp' ? EQ.catJa[m.c] + 'の設計図' : famName[f],
                     s: m.k === 'eqp' ? [9, student ? student.eq.indexOf(m.c) : 0] : [i, +k - m.t] });
      }
      rows[f].push(k);
    });
    // 神名文字を頭に。あとは Id の順
    big.sort(function (a, b) {
      var s = function (k) { return (C.mat[k] || {}).k === 'stone' ? 0 : 1; };
      return s(a) - s(b) || a - b;
    });
    order.sort(function (a, b) { return a.s[0] - b.s[0] || a.s[1] - b.s[1]; });
    el('mats').innerHTML =
      (big.length ? '<div class="mats">' + big.map(function (k) { return matBig(k, mats[k]); }).join('') + '</div>' : '') +
      order.map(function (o) {
        rows[o.f].sort(function (a, b) { return C.mat[a].t - C.mat[b].t; });
        return '<div class="mrow"><span class="ml">' + o.n + '</span><div class="m4' + (o.s[0] === 9 ? ' eq' : '') + '">' +
          rows[o.f].map(function (k) { return matSmall(k, mats[k]); }).join('') + '</div></div>';
      }).join('');
    el('mat-lead').textContent = !student ? '生徒を選ぶと、要る素材がここに並びます。'
      : !ids.length ? '上げるところが無いので、素材は要りません。'
      : order.length ? '押すと、手に入る場所が出ます。' : '';
  }

  /* ---- レポートの手持ち。**欄は 1 度だけ組む。**打つたびに組み直すと焦点が飛ぶ */
  var lastExp = 0;
  (function buildRep() {
    el('reps').innerHTML = C.rep.map(function (r, i) {
      return '<label class="rep">' +
        '<img src="../img/' + r.i + '.webp" alt="" width="36" height="36" loading="lazy">' +
        '<span class="k">' + r.n + '<small>1 枚 ' + fmt(r.e) + '</small></span>' +
        '<input id="own-' + i + '" type="number" inputmode="numeric" min="0" step="1" placeholder="0"' +
        ' aria-label="' + r.n + 'の手持ち"></label>';
    }).join('');
    C.rep.forEach(function (r, i) {
      el('own-' + i).addEventListener('input', function () {
        own[i] = Math.max(0, Math.floor(+this.value || 0));
        drawRep();
      });
    });
  })();
  function drawRep() {
    var have = 0;
    C.rep.forEach(function (r, i) { have += own[i] * r.e; });
    var top = C.rep[C.rep.length - 1], say = el('rep-say');
    say.classList.remove('ok', 'short');
    if (lastExp <= 0) { say.textContent = 'レベルは上げないので、レポートは要りません。'; return; }
    if (have >= lastExp) {
      say.classList.add('ok');
      say.innerHTML = '<b>足ります。</b>' + fmt(have - lastExp) + ' 経験値あまります。';
    } else {
      say.classList.add('short');
      say.innerHTML = 'あと<b>' + top.n + ' ' + fmt(Math.ceil((lastExp - have) / top.e)) +
        ' 枚ぶん</b>足りません（' + fmt(lastExp - have) + ' 経験値）。';
    }
  }

  function calc() {
    var mats = {}, lines = [], credit = 0;

    // レベル。need[L-1] が Lv L → L+1
    var f = state.lv.f, t = state.lv.t, exp = 0;
    for (var L = f; L < t; L++) exp += C.need[L - 1] || 0;
    var lvCredit = exp * C.creditPerExp;
    credit += lvCredit;
    if (exp > 0) lines.push(['レベル Lv' + f + ' → Lv' + t, lvCredit]);

    ROWS.forEach(function (r) {
      if (!r.slot || !avail(r)) return;
      var st = state[r.k];
      var got = sum(student ? student[r.slot] : null, st.f, st.t, BASE);
      if (st.t <= st.f) return;
      credit += got.credit;
      merge(mats, got.mats);
      lines.push([r.nm + ' ' + opt(st.f, r) + ' → ' + opt(st.t, r), got.credit]);
    });

    // 装備。**強化珠の経験値はレベルの経験値と混ぜない**（食べさせるものが違う）
    var eqx = 0;
    if (student) {
      eqs.forEach(function (e, i) {
        var cat = student.eq[i];
        var x = eqExp(e), tu = eqTier(cat, e.t0, e.t1);
        if (x <= 0 && tu.credit <= 0) return;
        eqx += x;
        merge(mats, tu.mats);
        var lc = x * EQ.coef;
        credit += lc + tu.credit;
        var note = [];
        if (tu.credit > 0) note.push('Tier ' + fmt(tu.credit));
        if (lc > 0) note.push('強化 ' + fmt(lc));
        lines.push([EQ.catJa[cat] + ' T' + e.t0 + ' Lv' + e.l0 + ' → T' + e.t1 + ' Lv' + e.l1 +
                    '<span class="subnote">' + note.join('・') + '</span>', lc + tu.credit]);
      });
    }

    // 固有武器の Lv。**経験値は別に出す**（食べさせるのは武器パーツ）。クレジットは数えない
    var wx = 0;
    if (avail(ROWS.filter(function (r) { return r.weapon; })[0])) { wlNorm(); wx = wexp(wl.f, wl.t); }

    /* 潜在解放（足すと決めたときだけ）。オーパーツは data.js の素材の Id と同じ番号
       （欠片が student.a、壊れたほうが +1）。応用 WB は data.js に無いので、pot.js が
       `C.mat` に足した行（Id 2000〜2002、k: 'wb'）で並べる */
    var pt = HUB.secs.pot;
    if (incPot && student && pt) {
      var pv = pt.total();
      if (pv.cr > 0 || pv.a0 || pv.a1) {
        credit += pv.cr;
        var pm = {};
        if (pv.a0) pm[pv.art] = pv.a0;
        if (pv.a1) pm[pv.art + 1] = pv.a1;
        pv.bk.forEach(function (n, i) { if (n) pm[pv.bkId[i]] = n; });
        merge(mats, pm);
        lines.push(['潜在解放<span class="subnote">' + pv.label + '</span>', pv.cr]);
      }
    }

    // ---- 表示
    el('o-credit').textContent = fmt(credit);
    el('o-credit-sub').textContent = credit > 0
      ? '合計。レベル上げのぶんが ' + fmt(lvCredit) + '（' + Math.round(lvCredit / credit * 100) + '%）'
      : '今と目標が同じです';

    /* **答えは「何個食べさせるか」で出す。**経験値のままだと、手持ちと比べられない */
    var top = C.rep[C.rep.length - 1], gTop = EQ.gems[EQ.gems.length - 1], wTop = WX.top.Z;
    var n = 0;
    [['exp', exp, top.e, '枚', '最上級で'],
     ['eqexp', eqx, gTop.e, '個', '最上級で'],
     ['wpexp', wx, wTop.e * 1.5, '個', '最上級・1.5 倍']].forEach(function (x) {   // 撃針はどの武器種でも 1.5 倍
      var c = el('c-' + x[0]);
      c.hidden = !(x[1] > 0);
      if (x[1] > 0) n++;
      el('o-' + x[0]).innerHTML = fmt(Math.ceil(x[1] / x[2])) + '<small>' + x[3] + '</small>';
      el('o-' + x[0] + '-sub').innerHTML = x[4] + '<span class="xp">経験値 ' + fmt(x[1]) + '</span>';
    });
    if (wx > 0 && wHot().length) {
      el('o-wpexp-sub').innerHTML += '<span class="hot">' + wHot().map(function (k) {
        return '<img src="../img/' + WX.top[k].i + '.webp" alt="" width="18" height="18">';
      }).join('') + wHot().map(function (k) { return WX.ja[k]; }).join('・') + '</span>';
    }
    el('ans').setAttribute('data-n', n);

    var ids = Object.keys(mats).filter(function (k) { return mats[k] > 0; });
    drawMats(mats, ids);

    // 内訳
    el('ledger').innerHTML = lines.length === 0
      ? '<div class="row"><span>上げるところがありません</span><span>—</span></div>'
      : lines.map(function (x) {
          return '<div class="row"><span>' + x[0] + '</span><span>' + fmt(x[1]) + '</span></div>';
        }).join('') +
        '<div class="row total"><span>合計</span><span>' + fmt(credit) + '</span></div>';

    // レポート。**手持ちと比べて 1 行**（Q2-2。1 種類だけで埋めた枚数の 4 枚札はやめた）
    lastExp = exp;
    drawRep();
  }

  /* ------------------------------------------------------------ 入力 */

  var byId = {};
  C.stu.forEach(function (s) { byId[s.id] = s; });

  /* 目標に手を付けたか。**付けないまま生徒を選んだら「スキル 5777」を入れる。**
     2026-12-24 まで Lv1 → 90 だけの状態で始まり、生徒を選んでも「要る素材」が空だった */
  var touched = false;

  /** 生徒を選ぶ。**名前の欄は区画の外（index.html の SCHUB）**で、ここには Id で来る */
  function pickStudent(id) {
    var found = byId[id] || NONE;
    if (found === student) return;
    student = found;
    // 星の下限は生徒で変わる。**選び直したら今の値も持ち上げる**
    if (student && state.tr.f < student.r) state.tr = { f: student.r, t: Math.max(student.r, state.tr.t) };
    if (!student) touched = false;               // 選び直しなので、次の子にはまた目標を入れる
    else if (!touched) preset('mid');
    build();
    calc();
  }
  /** カードの一言（この区画を開いているとき） */
  function note() {
    if (!student) return '選ぶまではレベルのぶんだけ数えています。';
    var has = [];
    if ((student.wp || []).length) has.push('固有武器あり');
    if ((student.gr || []).length) has.push('愛用品あり');
    return '初期★' + student.r +
      (has.length ? '。' + has.join('・') : '。固有武器も愛用品もありません') + '。';
  }

  var PRESET = {
    all:  function (r) { return { f: lo(r), t: hi(r) }; },
    mid:  function (r) {
      // 「スキル 5777」。**根拠はブルアカ Wiki「スキル」**の
      // 「最大まで育成する余裕がない場合は数値が大きく上がるキリのいいLvを目指すと効率がいい」。
      // EX は最後の伸びが Lv5 なので上限まで、ほかは Lv7 で止める
      // （Lv10 はその 1 段だけで秘伝ノート 1 冊と 400 万クレジットが要る）
      if (r.k === 'lv') return { f: 1, t: LVMAX };
      if (r.slot === 'ex') return { f: 1, t: hi(r) };
      if (r.slot === 'sk') return { f: 1, t: Math.min(7, hi(r)) };
      return { f: lo(r), t: lo(r) };
    },
    none: function (r) { return { f: lo(r), t: lo(r) }; }
  };
  function pressed(name) {
    [].forEach.call(el('preset').querySelectorAll('button'), function (x) {
      x.setAttribute('aria-pressed', String(x.dataset.p === name));
    });
  }
  function preset(name) {
    ROWS.forEach(function (r) { if (avail(r)) state[r.k] = PRESET[name](r); });
    /* 固有武器の Lv と装備は「ぜんぶ最大」だけ上げる。「スキル 5777」の根拠（Wiki のスキルの話）は
       装備に言っていないので、星・固有武器・愛用品と同じく上げない */
    wl = name === 'all' ? { f: 1, t: wcap(state.wp.t) } : { f: 1, t: 1 };
    if (student) {
      eqs = eqs.map(function () {
        return name === 'all' ? { t0: 1, l0: 1, t1: EQMAX, l1: eqMaxLv(EQMAX) } : eqBlank();
      });
    }
    pressed(name);
  }

  el('preset').addEventListener('click', function (ev) {
    var b = ev.target.closest('button'); if (!b) return;
    preset(b.dataset.p);
    touched = true;
    paint();
    calc();
    HUB.changed('total');
  });

  el('goals').addEventListener('click', function (ev) {
    // 潜在の欄のチェック。**change ではなくここで拾う**と、表の change と混ざらない
    var c = ev.target.closest('#i-incpot'); if (!c) return;
    incPot = c.checked;
    calc();
    HUB.changed('total');
  });

  /** マスの値を入れる。**今と目標が逆転したら、触っていないほうを引っぱる** */
  function put(key, v) {
    var q = key.split('.'), a = q[0], w = q[1];
    if (a === 'wl') {
      wl[w] = v;
      if (wl.t < wl.f) wl[w === 'f' ? 't' : 'f'] = v;
    } else if (/^e\d$/.test(a)) {
      var e = eqs[+a.charAt(1)];
      e[w] = v;
      // **目標の Tier を上げたら Lv もその上限へ。**T を上げて Lv1 のままだと数え損ねる
      if (w === 't1') e.l1 = eqMaxLv(v);
      if (w === 't0') e.l0 = Math.min(e.l0, eqMaxLv(v));
      if (e.t0 > e.t1 || (e.t0 === e.t1 && e.l0 > e.l1)) {
        if (w === 't0' || w === 'l0') { e.t1 = e.t0; e.l1 = e.l0; } else { e.t0 = e.t1; e.l0 = Math.min(e.l0, e.l1); }
      }
    } else {
      var st = state[a];
      st[w] = v;
      if (st.t < st.f) st[w === 'f' ? 't' : 'f'] = v;
      // **固有武器の目標★を変えたら、目標 Lv もその上限へ**（weapon と同じ作法）。
      // ★を上げて Lv が 30 のままだと、何のために★を上げたのか分からなくなる
      if (a === 'wp' && w === 't') wl.t = v > state.wp.f ? wcap(v) : wl.f;
    }
    // **固有武器は★5 で手に入る。**固有武器を上げるなら星も★5 に、星を下げたら固有武器は戻す
    var full = hi(ROW.tr);
    if (a === 'wp' || a === 'wl') {
      if (state.wp.f > 1 || wl.f > 1) state.tr.f = full;
      if (state.wp.t > 1 || wl.t > 1) state.tr.t = full;
    } else if (a === 'tr' && state.tr.t < full) {
      state.wp = { f: 1, t: 1 };
      wl = { f: 1, t: 1 };
    }
  }
  function moved() {
    touched = true;
    pressed('');                         // 手で変えたら、もうプリセットの組み合わせではない
    paint();
    calc();
    HUB.changed('total');
  }
  var typing = null;                     // 打っている途中の数字の欄。**値を書き戻さない**
  el('goals').addEventListener('focusin', function (ev) {
    if (ev.target.type === 'number') ev.target.select();
  });
  el('goals').addEventListener('input', function (ev) {
    var x = ev.target; if (x.type !== 'number' || !x.dataset.c) return;
    var c = spec(x.dataset.c), v = Math.floor(+x.value);
    if (!(v >= c.a && v <= c.b)) return;
    // 「90」と打つ途中の「9」で今の側を引っぱらないよう、逆転する値は確定するまで待つ
    var q = x.dataset.c.split('.'), w = q[1], up = w === 't' || w === 'l1', o;
    o = q[0] === 'wl' ? wl[up ? 'f' : 't'] : q[0] === 'lv' ? state.lv[up ? 'f' : 't'] : null;
    if (o === null) {
      var e = eqs[+q[0].charAt(1)];
      if (e.t0 === e.t1) o = up ? e.l0 : e.l1;
    }
    if (o !== null && (up ? v < o : v > o)) return;
    typing = x;
    put(x.dataset.c, v);
    moved();
    typing = null;
  });
  el('goals').addEventListener('change', function (ev) {
    var x = ev.target; if (!x.dataset.c) return;
    var c = spec(x.dataset.c), v = Math.floor(+x.value);
    if (!(v >= 1)) v = c.v;                       // 空にして離れたら元の値
    put(x.dataset.c, Math.min(Math.max(v, c.a), c.b));
    moved();
  });

  /* ---- 状態を URL に残す。**区画の中身は `t=` の 1 区画**で、生徒は区画の外の `s=`。
     `t=` の中身は、まとめる前の student-cost のハッシュから先頭の生徒 id を外したもの:

       `f.t|f.t|…（ROWS の 8 行）|T.Lv.T.Lv|…（装備 3 行）|初.中.上.最（手持ちのレポート）|今Lv.目標Lv（固有武器）|1（潜在も足す）`

     **後ろに足しただけ**なので、2026-09-26 より前の `#生徒id|f.t|…` 8 行ぶんの
     URL も、固有武器の Lv を足す前の 13 区切りの URL も、潜在を足す前の 14 区切りも
     そのまま開ける（装備は今＝目標、手持ちは 0、固有武器は Lv1、潜在は足さない）。
     古い `#生徒id|…` は index.html の頭の script が `s=` と `t=` に組み替えてから、ここへ来る。
     廃止した tools/weapon/ の転送ページもこの古い形を組んで渡してくる */
  function seg() {
    var p = [];
    ROWS.forEach(function (r) { p.push(state[r.k].f + '.' + state[r.k].t); });
    eqs.forEach(function (e) { p.push([e.t0, e.l0, e.t1, e.l1].join('.')); });
    p.push(own.join('.'));
    p.push(wl.f + '.' + wl.t);
    if (incPot) p.push('1');
    return p.join('|');
  }
  /** 今の目標が、そのプリセットと同じか（開き直したときにボタンを光らせるため） */
  function same(name) {
    if (!student) return false;
    var all = name === 'all';
    return ROWS.every(function (r) {
      if (!avail(r)) return true;
      var x = PRESET[name](r), st = state[r.k];
      return st.f === x.f && st.t === x.t;
    }) && wl.f === 1 && wl.t === (all && avail(ROW.wp) ? wcap(state.wp.t) : 1) && eqs.every(function (e) {
      return e.t0 === 1 && e.l0 === 1 && e.t1 === (all ? EQMAX : 1) && e.l1 === (all ? eqMaxLv(EQMAX) : 1);
    });
  }
  (function fromHash() {
    // 生徒は区画の外（`s=`）。`t=` が無くても、生徒だけは選んでおく
    // **古い形のまま読む。**先頭に生徒 id の欄を戻して、添字をまとめる前と揃える
    var p = HUB.seg.t ? ['0'].concat(HUB.seg.t.split('|')) : [];
    var has = p.length >= 1 + ROWS.length;
    touched = has;                               // 目標は下で URL から入れるので、ここでは決めない
    var sid = HUB.sid;
    if (sid > 0 && byId[sid]) {
      el('i-student').value = byId[sid].n;
      pickStudent(sid);
    }
    if (!has) return;
    ROWS.forEach(function (r, i) {
      var q = String(p[i + 1]).split('.');
      if (+q[0] >= 1) state[r.k].f = Math.floor(+q[0]);
      if (+q[1] >= 1) state[r.k].t = Math.floor(+q[1]);
    });
    // 範囲を超えたぶんは clamp() が収める（装備は eqNorm()）
    var at = 1 + ROWS.length;
    eqs.forEach(function (e, i) {
      var q = String(p[at + i] || '').split('.').map(Number);
      if (q.length !== 4 || q.some(isNaN)) return;
      eqs[i] = eqNorm({ t0: q[0], l0: q[1], t1: q[2], l1: q[3] });
    });
    String(p[at + 3] || '').split('.').forEach(function (v, i) {
      v = Math.floor(+v || 0);
      if (i < own.length && v > 0) { own[i] = v; el('own-' + i).value = v; }
    });
    var q = String(p[at + 4] || '').split('.').map(Number);
    if (q.length === 2 && q[0] >= 1 && q[1] >= 1) wl = { f: q[0], t: q[1] };   // 範囲は wlNorm() が収める
    incPot = p[at + 5] === '1';
    // Lv のほかに上げるところがあれば「手を付けた」。**無ければ、次に生徒を選んだときに目標を入れる**
    touched = ROWS.some(function (r) { return r.k !== 'lv' && state[r.k].t > state[r.k].f; }) ||
      wl.t > wl.f || state.lv.f > 1 || state.lv.t < LVMAX ||
      eqs.some(function (e) { return e.t1 > e.t0 || e.l1 > e.l0; });
    pressed(Object.keys(PRESET).filter(same)[0] || '');
  })();

  var lvTotal = 0;
  for (var i = 0; i < C.need.length; i++) lvTotal += C.need[i];
  el('src-total').textContent = fmt(lvTotal);
  el('src-lvcost').textContent = fmt(lvTotal * C.creditPerExp);
  el('src-gear').textContent = C.stu.filter(function (s) { return (s.gr || []).length; }).length;
  el('ver').textContent = C.fetched;

  /* ---- 区画の外（index.html の SCHUB）へ渡す口 */
  HUB.add('total', {
    pick: pickStudent,
    note: note,
    seg: seg,
    /** 潜在解放を足しているか（共有 URL に `p=` も載せるかどうか） */
    inc: function () { return incPot && !!student; },
    /** 潜在の区画が変わったとき。**足しているときだけ**数え直す（欄の一言は常に直す） */
    refresh: function () { paint(); calc(); },
    /** 生徒が選べなかったことにする（名前の欄を空にしたとき） */
    none: function () { pickStudent(0); }
  });

  build();
  calc();
})();
