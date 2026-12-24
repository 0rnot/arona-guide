/* 生徒を選ぶ欄。**押すと顔が並び、ひらがな・通称・名字でも引ける。**（2026-12-24）

   それまでは `<datalist>` で、「ほしの」「水着ホシノ」「おじさん」がどれも
   「見つかりません」になっていた。名前を正しく打てる人しか選べない欄だった。

   使い方:
     <input id="i-student" type="search" list="students" data-stupick>
     <script src="../stu-index.js?v=1"></script>   索引（scripts/build-tool-data.py の build_stu_index）
     <script src="../stupick.js?v=2"></script>     **ツールの JS より先に読む**

   **ツール側は今までどおり。**選び終わったときだけ、欄に正しい名前が入って
   input と change が飛ぶ。打っている途中の文字はツールに渡さない（途中で別の子に
   飛んだり、選んだ子が消えたりしない）。選ばずに離れたら、元の名前に戻す。
   **開いているあいだ欄は空にして、元の名前は薄い字で残す。**名前を選択した状態にするだけだと、
   もう一度さわった拍子に選択が外れて「ホシノある」と続けて打ってしまう（2026-12-24）。
   索引が読めなければ何もしない——もとの datalist のまま動く。 */
(function () {
  'use strict';
  var X = window.STU_INDEX;
  if (!X || !X.s || !X.s.length) return;
  var IMG = ((document.currentScript && document.currentScript.src) || '').replace(/stupick\.js.*$/, 'img/');
  var RECENT = 'arona-stu-recent', RECENT_MAX = 10;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /** 全角半角・ひらがなカタカナ・大文字小文字・空白と括弧の違いを消す */
  function norm(s) {
    s = String(s || '');
    if (s.normalize) s = s.normalize('NFKC');
    return s.toLowerCase()
      .replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); })
      .replace(/[\s()\/・_\-.,、。*]/g, '');
  }

  var items = X.s.map(function (r, i) {
    var m = /^(.*?)（(.*?)）(.*)$/.exec(r[1]);
    var base = m ? m[1] : r[1], b = norm(base), c = m ? norm(m[2]) : '';
    var kana = m && X.cos && X.cos[m[2]] ? norm(X.cos[m[2]]) : '';
    // 「水着ホシノ」「ホシノ水着」のどちらの順でも引けるように、両方を持つ
    var main = [b + c, c + b];
    if (kana) main.push(b + kana, kana + b);
    if (c) main.push(c.charAt(0) + b);      // 「ドヒナ」「水ホシノ」のような詰めた呼び方
    var words = [];
    (r[3] || '').split(' ').forEach(function (w) {
      w = norm(w);
      if (w) words.push(w, w + b);          // 「小鳥遊」も「小鳥遊ホシノ」も
    });
    return { i: i, id: r[0], name: r[1], base: base, cos: m ? m[2] + m[3] : '',
             b: b, main: main, words: words, school: norm(X.sc[r[2]]) };
  });
  var byId = {};
  items.forEach(function (it) { byId[it.id] = it; });

  function some(a, f) { for (var i = 0; i < a.length; i++) if (f(a[i])) return true; return false; }
  /** 1 語がどれだけよく合うか。小さいほど上。合わなければ -1 */
  function rank(it, t) {
    function is(w) { return w === t; }
    function starts(w) { return w.indexOf(t) === 0; }
    function has(w) { return w.indexOf(t) >= 0; }
    if (it.b === t) return it.cos ? 2 : 0;
    if (some(it.main, is) || some(it.words, is)) return 1;
    if (some(it.main, starts)) return 3;
    if (some(it.words, starts)) return 4;
    if (some(it.main, has)) return 5;
    if (some(it.words, has)) return 6;
    if (it.school.indexOf(t) === 0) return 7;
    return -1;
  }
  function find(q) {
    var t = q.split(/[\s　]+/).map(norm).filter(Boolean);
    var out = [];
    items.forEach(function (it) {
      var worst = 0;
      for (var k = 0; k < t.length; k++) {
        var r = rank(it, t[k]);
        if (r < 0) return;
        worst = Math.max(worst, r);
      }
      out.push({ it: it, r: worst });
    });
    out.sort(function (a, b) {
      return a.r - b.r || (a.it.cos ? 1 : 0) - (b.it.cos ? 1 : 0) || a.it.i - b.it.i;
    });
    return out;
  }
  /** 打った文字から候補を出す。**打ちかけの子音と敬称は、合わないときだけ外す** */
  function search(q) {
    var r = find(q);
    if (r.length) return r;
    var s = q.replace(/([ぁ-ヶー])[a-zａ-ｚ]+$/i, '$1');              // 「ほs」（かな入力の途中）
    if (s === q) s = q.replace(/(ちゃん|チャン|さん|くん|たん|さま|様|先輩|せんぱい)$/, '');
    return s && s !== q ? find(s) : [];
  }

  function recent() {
    try {
      return (localStorage.getItem(RECENT) || '').split(',').map(Number)
        .filter(function (x) { return byId[x]; });
    } catch (e) { return []; }
  }
  function remember(id) {
    try {
      localStorage.setItem(RECENT, [id].concat(recent().filter(function (x) { return x !== id; }))
        .slice(0, RECENT_MAX).join(','));
    } catch (e) { /* 保存できないブラウザでは出さないだけ */ }
  }

  function attach(input, n) {
    var uid = 'sp' + n, moved = false, kept = '', shown = [], active = -1;
    var hint = input.placeholder;
    var host = input.closest('.panel') || input.parentNode;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    var pop = document.createElement('div');
    pop.className = 'sp-pop'; pop.id = uid; pop.hidden = true;
    pop.setAttribute('role', 'listbox'); pop.setAttribute('aria-label', '生徒の候補');
    host.appendChild(pop);

    input.removeAttribute('list');           // もとの datalist は、索引が読めなかったときの控え
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', uid);
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('spellcheck', 'false');

    function cells(list) {
      return '<div class="sp-g">' + list.map(function (it) {
        var i = shown.push(it) - 1;
        return '<div class="sp-i' + (it.name === kept ? ' on' : '') + '" role="option" aria-selected="false" id="' +
          uid + '-' + i + '" data-i="' + i + '"><img src="' + IMG + 'student_' + it.id +
          '.webp" alt="" width="50" height="50" loading="lazy" decoding="async"><b>' + esc(it.base) + '</b>' +
          (it.cos ? '<small>' + esc(it.cos) + '</small>' : '') + '</div>';
      }).join('') + '</div>';
    }
    function mark(i) {
      var old = pop.querySelector('[aria-selected="true"]');
      if (old) old.setAttribute('aria-selected', 'false');
      active = i;
      var o = i >= 0 && pop.querySelector('[data-i="' + i + '"]');
      if (!o) { input.removeAttribute('aria-activedescendant'); return; }
      o.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', o.id);
      if (o.offsetTop < pop.scrollTop) pop.scrollTop = o.offsetTop - 8;
      else if (o.offsetTop + o.offsetHeight > pop.scrollTop + pop.clientHeight) {
        pop.scrollTop = o.offsetTop + o.offsetHeight - pop.clientHeight + 8;
      }
    }
    function draw() {
      var q = input.value.trim(), html;
      shown = []; moved = false;
      if (q) {
        var hit = search(q).map(function (x) { return x.it; });
        html = hit.length ? cells(hit)
          : '<p class="sp-none">「' + esc(q) + '」に合う生徒はいません。</p>';
      } else {
        var r = recent().map(function (id) { return byId[id]; });
        html = (r.length ? '<p class="sp-h">最近えらんだ生徒</p>' + cells(r) : '') +
          '<p class="sp-h">新しい順</p>' + cells(items);
      }
      pop.innerHTML = html;
      pop.scrollTop = 0;
      mark(q && shown.length ? 0 : -1);      // Enter ですぐ決まるのは、打って探したときだけ
    }
    function place() {
      var a = input.getBoundingClientRect(), h = host.getBoundingClientRect();
      pop.style.top = (a.bottom - h.top - host.clientTop + 6) + 'px';
      pop.style.left = '8px'; pop.style.right = '8px';
    }
    /** 開く。text は、閉じたあと欄に残ったまま打ち始めたときの文字（kept はそのまま使う） */
    function open(text) {
      if (!pop.hidden) return;
      var typed = typeof text === 'string';
      if (!typed) kept = input.value;
      input.value = typed ? text : '';
      if (kept) input.placeholder = kept;
      pop.hidden = false; input.setAttribute('aria-expanded', 'true');
      place(); draw();
      /* **スマホはキーボードで下半分が隠れる。**欄を上のバーのすぐ下まで送って、
         一覧の場所を空ける */
      if (window.matchMedia && matchMedia('(pointer: coarse)').matches) setTimeout(function () {
        if (pop.hidden) return;
        var bar = document.querySelector('.topbar');
        var y = input.getBoundingClientRect().top - (bar ? bar.getBoundingClientRect().height : 0) - 34;
        if (y > 8) window.scrollBy({ top: y, behavior: 'smooth' });
      }, 260);
    }
    function close() {
      pop.hidden = true; pop.innerHTML = ''; shown = []; active = -1;
      kept = input.value; input.placeholder = hint;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function tell() {
      ['input', 'change'].forEach(function (t) { input.dispatchEvent(new Event(t, { bubbles: true })); });
    }
    function pick(it) {
      input.value = it.name;
      remember(it.id);
      close(); tell();
    }
    function cancel() { input.value = kept; close(); }
    /** 選ばずに離れたとき。打った文字で 1 人に決まるならその子に、あとは元の名前に戻す */
    function leave() {
      if (pop.hidden) return;
      var q = input.value.trim(), r = q ? search(q) : [];
      if (r.length === 1 || (r.length && r[0].r <= 1 && (r.length < 2 || r[1].r > r[0].r))) pick(r[0].it);
      else cancel();
    }

    input.addEventListener('focus', function () { open(); });
    input.addEventListener('click', function () { open(); });
    /* 本人が打ったぶん（isTrusted）はここで止める。ツールへ届くのは tell() のぶんだけ */
    input.addEventListener('input', function (e) {
      if (!e.isTrusted) return;
      e.stopImmediatePropagation();
      if (!pop.hidden) { draw(); return; }
      // 決めたあと、欄に居るまま打ち始めた。**前の名前の続きに付いた文字だけ**を拾う
      var v = input.value;
      open(kept && v.indexOf(kept) === 0 ? v.slice(kept.length) : v);
    });
    input.addEventListener('change', function (e) { if (e.isTrusted) e.stopImmediatePropagation(); });
    input.addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;        // 変換中の Enter と矢印は IME のもの
      if (e.key === 'Escape') {
        if (!pop.hidden) { e.preventDefault(); cancel(); }
        return;
      }
      if (e.key === 'ArrowDown' && pop.hidden) { e.preventDefault(); open(); return; }
      if (pop.hidden || !shown.length) return;
      if (e.key === 'Enter') {
        if (active >= 0) { e.preventDefault(); pick(shown[active]); }
        return;
      }
      var cols = 1, first = pop.querySelector('.sp-g');
      if (first) cols = getComputedStyle(first).gridTemplateColumns.split(' ').length || 1;
      var step = { ArrowDown: cols, ArrowUp: -cols }[e.key];
      if (!step && moved) step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      mark(active < 0 ? 0 : Math.max(0, Math.min(shown.length - 1, active + step)));
      moved = true;
    });
    pop.addEventListener('mousedown', function (e) { e.preventDefault(); });   // 欄から焦点を外さない
    pop.addEventListener('click', function (e) {
      var o = e.target.closest('[data-i]');
      if (!o) return;
      pick(shown[+o.getAttribute('data-i')]);
      if (window.matchMedia && matchMedia('(pointer: coarse)').matches) input.blur();   // キーボードを畳む
    });
    function outside(e) { if (!pop.hidden && e.target !== input && !pop.contains(e.target)) leave(); }
    document.addEventListener('click', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('resize', function () { if (!pop.hidden) place(); });
  }

  [].forEach.call(document.querySelectorAll('input[data-stupick]'), attach);
})();
