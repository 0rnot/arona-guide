// ページを開いた回数と、ツールを操作した回数を数える（2026-12-10）。
//
// **GitHub Pages はアクセスログを出さない**ので、api.arona-bot.com（クラウドの Caddy）に
// 中身の無い POST を 1 本送り、Caddy のログに残す。数えるのはクラウドの
// arona-usage-report で、毎日の利用レポートの「サイト」欄に出る。
//
//   /p/v/<ページ名>  開いた（読み込みごとに 1 回）
//   /p/u/<ページ名>  操作した（ツールのページだけ。読み込みごとに最初の 1 回だけ）
//
// Cookie も localStorage も使わない。IP は Caddy 側でハッシュに変えてから書く
// （招待リンクの /i/ と同じ扱い。privacy/index.html に書いてある）。
// 外部サービスには何も送らない。
(function () {
  if (location.hostname !== 'arona-bot.com') return; // 手元の http.server では数えない
  var p = location.pathname.replace(/index\.html$/, '');
  var tool = p.match(/^\/tools\/([a-z0-9-]{1,32})\/$/);
  var name = p === '/' ? 'top'
    : p === '/tools/' ? 'tools'
    : tool ? tool[1]
    : (p.match(/^\/([a-z0-9-]{1,32})\/$/) || [])[1];
  if (!name) return;

  var base = 'https://api.arona-bot.com/p/';
  function send(kind) {
    var url = base + kind + '/' + name;
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(url)) return;
    } catch (e) { /* 下で送り直す */ }
    try {
      fetch(url, { method: 'POST', mode: 'no-cors', keepalive: true, credentials: 'omit' });
    } catch (e) { /* 数えられなくてもページは壊さない */ }
  }

  send('v');
  if (!tool) return;

  // 「操作した」= 入力欄を変えた、またはボタン類を押した。上のバーと footer
  // （ほかのページへのリンク）とスクロールは数えない。
  var CONTROL = 'button,[role=button],[role=tab],summary,input,select,textarea,label';
  var done = false;
  function used(e) {
    if (done || !e.isTrusted) return;
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('.topbar,footer')) return;
    if (e.type === 'click' && !t.closest(CONTROL)) return;
    done = true;
    document.removeEventListener('click', used, true);
    document.removeEventListener('input', used, true);
    document.removeEventListener('change', used, true);
    send('u');
  }
  document.addEventListener('click', used, true);
  document.addEventListener('input', used, true);
  document.addEventListener('change', used, true);
})();
