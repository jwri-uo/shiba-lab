/* 全ページ共通の動き。
   0) トップの写真を6秒ごとに替え、何枚目かを示す。印を押すと（スマホは横に払っても）その写真に替わる
   1) タイルやカードを、画面に入ったときに順に表示する
   2) ヘッダー右上の溶接の画像から火花を飛ばす（その近くを続けて押すか、端末を振ると、火花が増えて画面に広がる）
   3) スクロールに合わせて、画面の上端を溶接線が走る
   4) カードをカーソルの側へ少し傾ける
   7) お知らせの記事の写真を押すと、大きく出す
   動きを減らす設定の端末では、写真を手で替えることだけができる。JavaScript が動かなくてもページは普通に読める。 */
(function () {
  'use strict';
  // 動きを止めるかどうかは1か所で決める: 端末の「動きを減らす」設定か、ヘッダーの「動きを止める」ボタン（全ページで覚える）。
  // plate.js・sim.js・lineheat.js も window.shibaMotion.calm() を見て、合図 shiba:motion で止める／再開する
  var reduceMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var userOff = false;
  try { userOff = localStorage.getItem('shiba-motion') === 'off'; } catch (e) { /* 覚えられない環境では毎回動く */ }
  var motion = window.shibaMotion = { calm: function () { return userOff || !!(reduceMq && reduceMq.matches); } };
  var motionChanged = function () {
    document.documentElement.classList.toggle('is-still', motion.calm());
    document.dispatchEvent(new Event('shiba:motion'));
  };
  document.documentElement.classList.toggle('is-still', motion.calm());
  if (reduceMq && reduceMq.addEventListener) reduceMq.addEventListener('change', motionChanged);
  var hd = document.querySelector('.hd');
  if (hd && !(reduceMq && reduceMq.matches)) {
    var mb = document.createElement('button');
    mb.type = 'button';
    mb.className = 'motion-btn';
    var label = function () { mb.textContent = userOff ? '動きを再開' : '動きを止める'; };
    label();
    mb.addEventListener('click', function () {
      userOff = !userOff;
      try { if (userOff) localStorage.setItem('shiba-motion', 'off'); else localStorage.removeItem('shiba-motion'); } catch (e) { /* 覚えられなくても、このページでは止まる */ }
      label();
      motionChanged();
    });
    hd.appendChild(mb);
    // 置き場所は、英語の所属名（… The University of Osaka）の行の真下、行の左端にそろえる（右上の溶接の画像と火花を隠さない）。
    // 字の読み込みや幅の変化で行の位置が変わるので、そのたびに測り直す
    var labEn = document.querySelector('.hd__lab small'), lab = document.querySelector('.hd__lab');
    var placeMb = function () {
      if (!labEn) return;
      var rg = document.createRange(); rg.selectNodeContents(labEn);
      var rs = rg.getClientRects(), line = rs[rs.length - 1];
      if (!line) return;
      var h = hd.getBoundingClientRect();
      mb.style.right = 'auto';
      mb.style.left = Math.round(line.left - h.left) + 'px';
      mb.style.top = Math.round(line.bottom - h.top + 2) + 'px';
    };
    placeMb();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeMb);
    if ('ResizeObserver' in window && lab) new ResizeObserver(placeMb).observe(lab);
    else window.addEventListener('resize', placeMb);
  }
  // 幅の狭い画面では、左のメニューは分類の名前だけにして、本文をすぐ読めるようにする（押せば開く）
  if (window.matchMedia && window.matchMedia('(max-width: 960px)').matches) {
    Array.prototype.forEach.call(document.querySelectorAll('.side__grp[open]'), function (d) { d.removeAttribute('open'); });
  }
  // 狭い画面では上の帯が横に動くので、今のページの項目が見える所まで送る。Tab で選んだ項目も見える所へ送る
  var gnUl = document.querySelector('.gn ul'), gnCur = document.querySelector('.gn .is-current');
  if (gnUl && gnCur && gnCur.offsetLeft + gnCur.offsetWidth > gnUl.clientWidth - 32) gnUl.scrollLeft = gnCur.offsetLeft - 24;
  if (gnUl) gnUl.addEventListener('focusin', function (e) { if (gnUl.scrollWidth > gnUl.clientWidth) e.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  // 横に動かせる表には、右の端の影と「表は横に動かせます」を出し、キーボードでも動かせるようにする
  var markWide = function () {
    Array.prototype.forEach.call(document.querySelectorAll('.doc__scroll'), function (d) {
      var wide = d.scrollWidth > d.clientWidth + 2, hint = d.previousElementSibling;
      d.classList.toggle('is-wide', wide);
      if (!hint || !hint.classList.contains('doc__hint')) {
        if (!wide) return;
        hint = document.createElement('p');
        hint.className = 'doc__hint';
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = '表は横に動かせます →';
        d.parentNode.insertBefore(hint, d);
      }
      hint.hidden = !wide;
      if (wide) { d.tabIndex = 0; d.setAttribute('role', 'region'); d.setAttribute('aria-label', '表（横に動かせます）'); }
      else { d.removeAttribute('tabindex'); d.removeAttribute('role'); d.removeAttribute('aria-label'); }
    });
  };
  if (document.querySelector('.doc__scroll')) {
    markWide();
    var wideFrame = 0;
    window.addEventListener('resize', function () { cancelAnimationFrame(wideFrame); wideFrame = requestAnimationFrame(markWide); });
    document.addEventListener('toggle', markWide, true);   // たたんだ表を開いたとき
  }
  // 見出しに「区分」の列がある表（学生全員の発表実績）は、区分を読んで行ごとに色を付ける（受賞・特許・留学・海外発表を目立たせる）。
  // 区分のセルは何行にもまたがる（rowspan）ので、表の格子を組み立てて各行の区分を決める。先生が行を足しても、区分の文字を書けば色が付く
  var KINDS = [['留学', 'abroad', '留学'], ['特許', 'patent', '特許'], ['受賞', 'award', '受賞'], ['海外', 'intl', '海外発表'], ['論文', 'paper', '']];
  var kindOf = function (t) {
    t = t.replace(/\s+/g, '');
    for (var i = 0; i < KINDS.length; i++) if (t.indexOf(KINDS[i][0]) >= 0) return KINDS[i][1];
    return '';
  };
  var seenKinds = {}, firstKindTable = null;
  Array.prototype.forEach.call(document.querySelectorAll('.doc table'), function (tb) {
    var head = tb.tHead && tb.tHead.rows[0], kc = -1;
    if (!head) return;
    for (var i = 0; i < head.cells.length; i++) if (head.cells[i].textContent.replace(/\s+/g, '') === '区分') kc = i;
    if (kc < 0) return;
    firstKindTable = firstKindTable || tb;
    Array.prototype.forEach.call(tb.tBodies, function (body) {
      var occ = [];   // occ[行][列] = その場所を占めるセル
      Array.prototype.forEach.call(body.rows, function (tr, r) {
        occ[r] = occ[r] || [];
        var col = 0, starts = [];
        Array.prototype.forEach.call(tr.cells, function (td) {
          while (occ[r][col]) col++;
          var rs = Math.max(1, td.rowSpan || 1), cs = Math.max(1, td.colSpan || 1);
          for (var dr = 0; dr < rs; dr++) { occ[r + dr] = occ[r + dr] || []; for (var dc = 0; dc < cs; dc++) occ[r + dr][col + dc] = td; }
          starts.push([col, td]);
          col += cs;
        });
        var kcell = occ[r][kc];
        if (!kcell) return;
        if (!kcell.hasAttribute('data-kind')) {
          kcell.setAttribute('data-kind', kindOf(kcell.textContent));
          kcell.classList.add('is-kind');
        }
        var k = kcell.getAttribute('data-kind');
        if (!k) return;
        seenKinds[k] = true;
        starts.forEach(function (s) { if (s[0] > kc) s[1].setAttribute('data-kind', k); });
      });
    });
  });
  if (firstKindTable) {   // 色の見方（このページにある区分だけ）を、目次の下に出す
    var lg = document.createElement('p');
    lg.className = 'kind-legend';
    lg.setAttribute('aria-hidden', 'true');   // 区分は表の中に文字であるので、読み上げには要らない
    lg.appendChild(document.createTextNode('色の見方'));
    [2, 1, 0, 3].forEach(function (i) {   // 受賞・特許・留学・海外発表の順に（読み取りの順とは違う）
      var k = KINDS[i];
      if (!seenKinds[k[1]]) return;
      var sp = document.createElement('span');
      sp.setAttribute('data-kind', k[1]);
      sp.textContent = k[2];
      lg.appendChild(sp);
    });
    var toc = document.querySelector('.doc__toc'), anchor = firstKindTable.closest('details') || firstKindTable.closest('.doc__scroll') || firstKindTable;
    if (toc) toc.parentNode.insertBefore(lg, toc.nextSibling);
    else anchor.parentNode.insertBefore(lg, anchor);
  }
  /* ---- 0) トップの写真: 6秒ごとに次へ（figure に data-sec があればその秒数）。動画（video）も置ける。2枚目以降の写真はページを読み終えてから読み、動画は1つ前の写真を出したときに読む。
     動画が届かないとき（4秒待っても）は、自動の切り替えではその1枚を飛ばす。
     自動の切り替えは、印の左の ⏸ ボタンで止める（押した状態は覚える）。ヘッダーの「動きを止める」では止めない（先生の希望）。
     端末が「動きを減らす」設定のときは初めから止めておき、▶ で動かせる。止めている間は、押した写真だけをその場で読む。
     PC（幅 961px 以上）では写真を一列に並べ、見せている写真を真ん中の枠に、前後の写真を左右に暗く見せて、替えるときは列ごと横に流す（style.css の .hero.is-strip） ---- */
  var reduced = function () { return !!(reduceMq && reduceMq.matches); };
  var heroBox = document.querySelector('.hero__slides');
  var heroSlides = heroBox ? heroBox.querySelectorAll('.hero__slide') : [];
  if (heroSlides.length > 1) (function () {
    var n = heroSlides.length, cur = 0, want = 0, timer = 0, i;
    var wasReduced = reduced(), stopped = wasReduced;
    try { if (localStorage.getItem('shiba-slides') === 'off') stopped = true; } catch (e) { /* 覚えられない環境では、開くたびに動く */ }
    for (i = 0; i < n; i++) if (heroSlides[i].classList.contains('is-on')) cur = want = i;
    var two = function (k) { return (k < 10 ? '0' : '') + k; };
    var nav = document.createElement('div');
    nav.className = 'hero__nav';
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'トップの写真の切り替え');
    var h = '<button type="button" class="hero__play"><i class="fa" aria-hidden="true"></i></button><span class="hero__count" aria-hidden="true"><b></b> / ' + two(n) + '</span><span class="hero__dots">';
    for (i = 0; i < n; i++) h += '<button type="button" class="hero__dot" aria-label="' + (i + 1) + '枚目の写真"></button>';
    nav.innerHTML = h + '</span>';
    heroBox.parentNode.insertBefore(nav, heroBox.nextSibling);   // 写真のすぐ後ろ（スマホでは写真の下、コピーの上）
    var dots = nav.querySelectorAll('.hero__dot'), num = nav.querySelector('.hero__count b'), play = nav.querySelector('.hero__play');
    var playLabel = function () {
      var t = stopped ? '写真の自動の切り替えを再開する' : '写真の自動の切り替えを止める';
      play.setAttribute('aria-label', t); play.title = t;
      play.firstChild.className = 'fa ' + (stopped ? 'fa-play' : 'fa-pause');
    };
    var pc = window.matchMedia ? window.matchMedia('(min-width: 961px)') : { matches: true };   // PC の幅（写真を一列に並べて横に流す）
    var img = function (k) {   // k 枚目の写真（動画）を、まだ読んでいなければ読み始める
      var im = heroSlides[k].querySelector('img, video');
      if (im && im.hasAttribute('data-src') && !im.getAttribute('src')) {
        if (im.tagName === 'VIDEO') im.preload = 'auto';
        im.src = im.getAttribute('data-src');
      }
      return im;
    };
    var peek = function (k) {   // PC で左右に暗く見える写真を読む。動画は重いので読まずに、最初のコマの静止画（data-poster）を出す
      var im = heroSlides[k].querySelector('img, video');
      if (!im || im.tagName !== 'VIDEO') img(k);
      else if (im.hasAttribute('data-poster') && !im.getAttribute('poster')) im.poster = im.getAttribute('data-poster');
    };
    var isVideo = function (k) { var m = heroSlides[k].querySelector('img, video'); return !!m && m.tagName === 'VIDEO'; };
    var ready = function (m) { return !m || (m.tagName === 'VIDEO' ? m.readyState >= 2 : m.complete && !!m.getAttribute('src')); };
    var preloadAll = function () { for (var j = 0; j < n; j++) if (!isVideo(j)) img(j); };   // 動画は重いので、先には読まない
    var placeStrip = function () { };   // PC で写真を並べ直す（下の「PC:」で作る）
    var mark = function () {
      for (var j = 0; j < n; j++) {
        heroSlides[j].classList.toggle('is-on', j === cur);
        if (j === cur) { heroSlides[j].removeAttribute('aria-hidden'); dots[j].setAttribute('aria-current', 'true'); }
        else { heroSlides[j].setAttribute('aria-hidden', 'true'); dots[j].removeAttribute('aria-current'); }
        var v = heroSlides[j].querySelector('video');   // 見せている動画だけ、頭から流す（動きを減らす設定では流さず、最初のコマを見せる）
        if (v) { if (j === cur && !reduced()) { try { v.currentTime = 0; } catch (e) { /* まだ読めていない */ } var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } else v.pause(); }
      }
      num.textContent = two(cur + 1);
      placeStrip();
    };
    var schedule = function () {
      clearTimeout(timer); timer = 0;
      if (!stopped && !document.hidden) timer = setTimeout(function () { go(cur + 1, true); }, (parseFloat(heroSlides[cur].getAttribute('data-sec')) || 6) * 1000);
    };
    // 届くのを待つのは、動画は4秒・写真は10秒まで。回線が途中で止まったときや、iPhone の省電力モードなどで動画を読まないときも、切り替えを止めない
    var WAIT_VIDEO = 4000, WAIT_IMG = 10000, seq = 0;
    var go = function (k, auto, hops) {   // 写真が届いてから替える（届く前に替えると、一瞬なにも写らない）。auto = 自動で進むとき
      k = (k % n + n) % n; want = k; hops = hops || 0;
      clearTimeout(timer); timer = 0;   // 待っている間に、自動の切り替えが割り込まないように（替えたあとで schedule が数え直す）
      var my = ++seq, im = img(k), left = 1, limit = 0;
      var video = !!im && im.tagName === 'VIDEO', loadEv = video ? 'loadeddata' : 'load';
      var finish = function () {
        clearTimeout(limit);   // 届かなかったものの待ちを残さない（開いたままのページで、回るたびに増えないように）
        if (im) { im.removeEventListener(loadEv, done); im.removeEventListener('error', done); }
        if (my !== seq) return;   // 待っている間に別の写真が選ばれた（または、もう替えた）
        seq++;
        // 自動のときは、届かなかった動画を飛ばして次へ。印で選んだときは、そのまま出す（PC では最初のコマの静止画が見える）
        if (auto && video && !ready(im) && hops < n - 1) { go(k + 1, true, hops + 1); return; }
        cur = k; mark(); img((k + 1) % n); schedule();
      };
      var done = function () { if (--left === 0) finish(); };
      if (!ready(im) && !(video && im.error)) {   // 読めなかった動画（error）は待たない
        left++; im.addEventListener(loadEv, done, { once: true }); im.addEventListener('error', done, { once: true });
        // iPhone の Safari などは、再生を始めるまで動画を読まない。音を消した動画なので、見せる前から流して読ませる（見せるときに mark が頭へ戻す）
        if (video && !reduced()) { var pr = im.play(); if (pr && pr.catch) pr.catch(function () {}); }
      }
      if (left > 1) limit = setTimeout(finish, video && !ready(im) ? WAIT_VIDEO : WAIT_IMG);
      done();
    };
    Array.prototype.forEach.call(dots, function (d, k) { d.addEventListener('click', function () { go(k); }); });
    play.addEventListener('click', function () {   // ⏸ ですぐ止め、▶ ですぐ次の写真へ進めて、そこから6秒ごとに替える
      stopped = !stopped;
      try { if (stopped) localStorage.setItem('shiba-slides', 'off'); else localStorage.removeItem('shiba-slides'); } catch (e) { /* 覚えられなくても、このページでは止まる */ }
      playLabel();
      if (stopped) { schedule(); return; }
      preloadAll();
      go(cur + 1, true);
    });
    nav.addEventListener('keydown', function (e) {   // 印を選んでいるときは ← → で前後へ
      var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      var k = ((want + d) % n + n) % n;
      go(k); dots[k].focus();
    });
    // スマホ: 写真を横に払うと前後へ（メニューと印の上は除く）
    var hero = heroBox.parentNode, sx = 0, sy = 0;
    hero.addEventListener('touchstart', function (e) { sx = e.changedTouches[0].clientX; sy = e.changedTouches[0].clientY; }, { passive: true });
    hero.addEventListener('touchend', function (e) {
      if (e.target.closest && e.target.closest('.hero__menu, .hero__nav')) return;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(want + (dx < 0 ? 1 : -1));
    }, { passive: true });
    // PC: 写真を一列に並べ、見せている写真を真ん中の枠に置き、前後の写真を左右に見せる。替えるときは、近い向きへ列ごと流す。
    // 枠の大きさと位置は style.css が決める（写真の CSS の left が真ん中の枠の左の端、幅が枠の幅）。ここでは、そこから横にずらす量だけを決める
    var GAP = 14, pos = null, last = -1;   // GAP = 写真と写真のすき間。pos[k] = 写真 k を、真ん中から数えて何枚目の所に置いたか（右が +）
    var lo = -Math.floor((n - 1) / 2);
    var wrap = function (o) { return ((o - lo) % n + n) % n + lo; };   // 真ん中の左に (n-1)/2 枚、右に残りを並べる
    var ring = function (o) { o = (o % n + n) % n; return o > n / 2 ? o - n : o; };   // 近い向きに何枚か（ちょうど半周なら右から来る）
    var fitStrip = function () {   // 帯を画面の幅いっぱいにする（スクロールバーの幅を除く）。CSS は、これが入るまでは 100vw と、帯が画面の真ん中にある前提で置く
      hero.style.setProperty('--vw', document.documentElement.clientWidth + 'px');
      hero.style.setProperty('--x0', (-hero.getBoundingClientRect().left) + 'px');
    };
    placeStrip = function () {
      if (!hero.classList.contains('is-strip')) return;
      var f0 = heroSlides[0], fl = f0.offsetLeft, step = f0.offsetWidth + GAP, cw = heroBox.clientWidth, start = [], k;
      if (pos === null) { pos = []; for (k = 0; k < n; k++) pos[k] = wrap(k - cur); }
      if (cur !== last && last >= 0) {
        // 列は今、前の行き先から dx だけずれた所に見えている（流れている途中なら 0 でない）
        var dx = heroSlides[last].getBoundingClientRect().left - heroBox.getBoundingClientRect().left - fl;
        var mid = cw / 2 - fl - dx, o = 0;   // 画面の真ん中に見えているのは、前の行き先から数えて o 枚目の所（座標は真ん中の枠の左の端から）
        while (o < n && (o + 1) * step - GAP / 2 <= mid) o++;
        while (o > -n && o * step - GAP / 2 > mid) o--;
        var D = o + ring(cur - last - o);   // 新しく真ん中に来る写真を、前の行き先から数えて D 枚目の所から流してくる
        var s0 = Math.min(-fl - dx, D * step - fl), s1 = Math.max(cw - fl - dx, D * step - fl + cw);   // 流れる間に画面を通る範囲（前の行き先の座標で）
        for (k = 0; k < n; k++) {
          var q = k === cur ? D : null, best = Infinity, j, c;
          if (q === null) for (j = -2; j <= 2; j++) {   // 写真 k を置ける所（n 枚おき）のうち、画面を通る範囲にかかる所
            c = pos[k] + j * n;
            if (c * step < s1 && c * step + step - GAP > s0 && Math.abs(c - D) < best) { best = Math.abs(c - D); q = c; }
          }
          if (q === null) q = wrap(k - cur) + D;   // 画面を通らない写真は、流れ終わったときに列の端（画面の外）に来る所へ
          start[k] = q * step + dx;
          pos[k] = q - D;
        }
        // 全部の写真をいったん今の位置で止めてから、同時に流し始める（流れている途中の写真の行き先だけを変えると、列がずれる）
        for (k = 0; k < n; k++) { heroSlides[k].style.transition = 'none'; heroSlides[k].style.transform = 'translateX(' + start[k].toFixed(2) + 'px)'; }
        void heroBox.offsetWidth;
      }
      for (k = 0; k < n; k++) {
        var f = heroSlides[k], x = pos[k] * step, x1 = start.length ? start[k] : x;
        f.style.transition = '';
        f.style.transform = 'translateX(' + x.toFixed(2) + 'px)';
        f.classList.toggle('is-side', k !== cur);
        if (fl + Math.min(x, x1) < cw && fl + Math.max(x, x1) + step - GAP > 0) peek(k);   // 流れる間か、流れたあとに画面にかかる写真は読んでおく
      }
      last = cur;
    };
    var still = function () { heroBox.classList.add('no-anim'); requestAnimationFrame(function () { requestAnimationFrame(function () { heroBox.classList.remove('no-anim'); }); }); };
    var layout = function () {   // 開いたとき・窓の大きさを変えたとき（流さずに置き直す）
      if (pc.matches) {
        hero.classList.add('is-strip'); fitStrip();
        pos = null; last = -1; still(); placeStrip();
      } else if (hero.classList.contains('is-strip')) {   // スマホの幅になったら、並べた位置を消して重ねる（CSS の切り替え）
        hero.classList.remove('is-strip'); hero.style.removeProperty('--vw'); hero.style.removeProperty('--x0');
        for (var k = 0; k < n; k++) { heroSlides[k].style.transform = ''; heroSlides[k].style.transition = ''; heroSlides[k].classList.remove('is-side'); }
      }
    };
    Array.prototype.forEach.call(heroSlides, function (f, k) {   // 前後の写真を押すと、その写真へ
      f.addEventListener('click', function () { if (f.classList.contains('is-side')) go(k); });
    });
    var rsz = 0;
    window.addEventListener('resize', function () { cancelAnimationFrame(rsz); rsz = requestAnimationFrame(layout); });
    layout();
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('shiba:motion', function () {   // 端末の「動きを減らす」設定に変わったら止める（ヘッダーのボタンでは何もしない）
      var r = reduced();
      if (r !== wasReduced) { wasReduced = r; if (r) { stopped = true; playLabel(); } }
      schedule();
    });
    playLabel();
    mark();
    var start = function () {
      if (!stopped) preloadAll();   // 自動で替えるときは、写真を全部先に読んでおく
      img((cur + 1) % n);
      schedule();
    };
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
  })();

  if (reduceMq && reduceMq.matches) return;

  /* ---- 1) 画面に入ったら順に表示 ---- */
  var targets = document.querySelectorAll('.tiles li, .cards li, .theme, .news__head');
  if (targets.length && 'IntersectionObserver' in window) {
    document.documentElement.classList.add('js-reveal');
    var seen = false;
    var io = new IntersectionObserver(function (entries) {
      seen = true;
      var k = 0;
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.style.transitionDelay = (k++ * 70) + 'ms';
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    Array.prototype.forEach.call(targets, function (t) { t.classList.add('reveal'); io.observe(t); });
    // 監視が一度も働かない環境では、隠したままにしない
    setTimeout(function () {
      if (!seen) Array.prototype.forEach.call(targets, function (t) { t.classList.add('is-in'); });
    }, 1500);
  }

  /* ---- 3) スクロールに合わせて、画面の上端を溶接線が走る ---- */
  var bar = document.createElement('div'), waiting = false, offT = 0;
  bar.className = 'weldbar';
  bar.setAttribute('aria-hidden', 'true');
  bar.innerHTML = '<b></b><i></i><em></em>';   // em = 読み終わって冷えたビードの色
  document.body.appendChild(bar);
  function progress() {
    waiting = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    bar.style.setProperty('--p', p.toFixed(4));
    clearTimeout(offT);   // 先端の光はスクロールしている間と、止まって0.3秒だけ出す（いちばん上では出さない）
    // 一番下まで読んだら、アークが止まって端にクレーターが残り、ビードが冷えていく（短いページでは出さない。少し戻したら消す）
    if (max > 160 && p >= 0.998) bar.classList.add('is-done'); else if (p < 0.98) bar.classList.remove('is-done');
    if (bar.classList.contains('is-done')) { bar.classList.remove('is-on'); return; }
    bar.classList.toggle('is-on', p > 0.002);
    if (p > 0.002) offT = setTimeout(function () { bar.classList.remove('is-on'); }, 300);
  }
  window.addEventListener('scroll', function () { if (!waiting) { waiting = true; requestAnimationFrame(progress); } }, { passive: true });
  progress();

  /* ---- 4) カードをカーソルの側へ少し傾ける（マウスのときだけ） ---- */
  Array.prototype.forEach.call(document.querySelectorAll('.cards a, .theme a'), function (el) {
    el.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = el.getBoundingClientRect();
      el.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 9).toFixed(2) + 'deg');
      el.style.setProperty('--rx', ((0.5 - (e.clientY - r.top) / r.height) * 7).toFixed(2) + 'deg');
    });
    el.addEventListener('pointerleave', function () { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); });
  });

  /* ---- 6) 開発者の画面（F12）を開いた人への一言。文面は仮（先生と決める） ---- */
  try {
    console.log('%c柴原研究室%c\nこのページの火花や計算の画面は、見ている人の端末の中で式を解いて描いています（中身は js/ のフォルダにあります）。\n計算で溶接を研究してみませんか → 研究室の紹介 about.html\nほかにも、隠れた仕掛けがいくつかあります。',
      'font:700 20px/1.8 sans-serif;color:#4ea0ff', 'font:13px/1.8 sans-serif;color:inherit');
  } catch (e) { /* 出せなくても困らない */ }

  /* ---- 7) お知らせの記事の写真を押すと、大きく出す ----
     左右の矢印（ボタン・キー、スマホは横に払う）で記事の中の前後の写真へ。Esc か、写真の外を押すと閉じる。
     古い記事の写真は、元の大きな写真のファイルへのリンクが付いている。それも別の画面で開かずにここで出す（先に本文の写真を出し、大きな方が読めたら差し替える）。
     写真のファイル以外へのリンクが付いた写真は、リンクの方を開く。火花より前に置く（火花はヘッダーの無いページで先に終わるため） */
  (function () {
    var art = document.querySelector('.doc');
    if (!art || !art.querySelector(':scope > .news__title') || typeof HTMLDialogElement !== 'function') return;
    var pics = [];
    [].forEach.call(art.querySelectorAll('img'), function (im) {
      var a = im.closest('a');
      if (a) { if (/\.(jpe?g|png|gif|webp)$/i.test(a.getAttribute('href') || '')) pics.push({ img: im, el: a, full: a.href }); }
      else if (+(im.getAttribute('width') || 999) >= 160) pics.push({ img: im, el: im, full: '' });
    });
    if (!pics.length) return;
    var dlg = document.createElement('dialog');
    dlg.className = 'zoom' + (pics.length < 2 ? ' is-single' : '');
    dlg.setAttribute('aria-label', '写真を大きく表示');
    dlg.innerHTML = '<figure class="zoom__fig"><img class="zoom__img" alt=""><figcaption class="zoom__cap"></figcaption></figure>' +
      '<button type="button" class="zoom__btn zoom__close" aria-label="閉じる"><i class="fa fa-times" aria-hidden="true"></i></button>' +
      '<button type="button" class="zoom__btn zoom__prev" aria-label="前の写真"><i class="fa fa-chevron-left" aria-hidden="true"></i></button>' +
      '<button type="button" class="zoom__btn zoom__next" aria-label="次の写真"><i class="fa fa-chevron-right" aria-hidden="true"></i></button>';
    document.body.appendChild(dlg);
    var big = dlg.querySelector('.zoom__img'), cap = dlg.querySelector('.zoom__cap'), cur = 0, swiped = 0;
    function show(i) {
      cur = (i + pics.length) % pics.length;
      var p = pics[cur], im = p.img;
      big.src = im.currentSrc || im.src;
      if (p.full && p.full !== big.src) {
        var pre = new Image();
        pre.onload = function () { if (pics[cur] === p && dlg.open) big.src = p.full; };
        pre.src = p.full;
      }
      big.alt = im.alt || '';
      cap.textContent = (pics.length > 1 ? (cur + 1) + ' / ' + pics.length + (im.alt ? '　' : '') : '') + (im.alt || '');
    }
    function open(i) {
      show(i);
      dlg.showModal();
      document.documentElement.classList.add('is-zoom');
    }
    dlg.addEventListener('close', function () {
      document.documentElement.classList.remove('is-zoom');
      big.removeAttribute('src');
      pics[cur].el.focus();   // 最後に見ていた写真の所へ戻る
    });
    pics.forEach(function (p, i) {
      p.img.classList.add('is-zoom');
      if (p.el === p.img) {
        p.img.tabIndex = 0;
        p.img.setAttribute('role', 'button');
        p.img.setAttribute('aria-label', '写真を大きく表示' + (p.img.alt ? '（' + p.img.alt + '）' : ''));
        p.img.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i); } });
      } else p.el.setAttribute('aria-haspopup', 'dialog');
      p.el.addEventListener('click', function (e) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); open(i); });   // Ctrl などを押しながらなら、今までどおり別の画面で開く
    });
    dlg.querySelector('.zoom__close').addEventListener('click', function () { dlg.close(); });
    dlg.querySelector('.zoom__prev').addEventListener('click', function () { show(cur - 1); });
    dlg.querySelector('.zoom__next').addEventListener('click', function () { show(cur + 1); });
    dlg.addEventListener('click', function (e) {
      if (Date.now() - swiped < 400) return;   // 払った指を離したときの click では閉じない
      if (e.target === dlg || e.target.classList.contains('zoom__fig')) dlg.close();
    });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(cur - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(cur + 1); }
    });
    var sx = null, sy = 0;
    dlg.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') { sx = e.clientX; sy = e.clientY; } });
    dlg.addEventListener('pointerup', function (e) {
      if (sx === null) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      sx = null;
      if (pics.length > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped = Date.now(); show(cur + (dx < 0 ? 1 : -1)); }
    });
  })();

  /* ---- 2) 火花 ---- */
  // 計算の画面があるページ（研究内容・線状加熱の体験）でも火花は出す
  var torch = document.querySelector('.hd__torch'), page = document.querySelector('.page');
  if (!torch || !page) return;
  var cv = document.createElement('canvas');
  cv.className = 'fx-sparks';
  cv.setAttribute('aria-hidden', 'true');
  page.appendChild(cv);
  var ctx = cv.getContext('2d'), parts = [], W = 0, H = 0, dpr = 1, on = true, raf = 0, last = 0;
  // おまけ: 火花の近くを続けて押すか、端末を振ると「熱」がたまり、火花が増えて速く長く飛ぶ（熱は約1秒で半分に冷める）。
  // 熱い火花（hot）は普段の描く面の外まで飛ぶので、その間は canvas をページの幅・画面の高さまで広げ（狭いままだと火花が四角く切れて見える）、
  // 冷めて熱い火花が消えたら戻す
  var heat = 0, HEAT_MAX = 30, combo = 0, lastTap = 0, burst = 0, big = false, hotLeft = 0;
  var MAX_PARTS = window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 900 : 1600, NB = 8, NC = 7, buckets = [];
  for (var bk = 0; bk < NB * 2 * NC; bk++) buckets.push([]);   // 明るさ × 太さ × 色（普段の色と、日付で変わる色 6 つまで）

  /* ---- 5) 日付で火花が変わる（季節・祝日・先生の誕生日）と、1) 月の重力で飛ぶ火花 ----
     DAYS は上の行ほど優先する。from と to は「月-日」で、その日を含む（年をまたぐ期間は from を to より後にする）。
     kind: confetti 紙ふぶき、hanabi 花火、sakura 桜、momo 桃の花、snow 雪、leaf 紅葉、star 星、bean 豆、moon 月の重力、tint 色だけ。
     tint: 火花の色（halloween 橙と紫、xmas 赤と緑と金、ajisai 紫陽花、koi こいのぼり）。
     say: その日に初めてページを開いたとき、一度だけ出す一言（無ければ出さない）。スマホでも1行に収まるよう、16字までにする。
     確かめるときは、アドレスの後ろに ?fx=1208 のように月日を付けると、その日として開く（?fx=moon は満月の夜） */
  var DAYS = [
    { from: '12-08', to: '12-08', kind: 'confetti', say: '柴原先生の誕生日。火花が紙ふぶきに' },
    { from: '01-01', to: '01-03', kind: 'hanabi', say: 'あけましておめでとうございます' },
    { from: '02-03', to: '02-03', kind: 'bean', say: '節分。火花に豆がまじる' },
    { from: '03-03', to: '03-03', kind: 'momo' },
    { from: '05-05', to: '05-05', kind: 'tint', tint: 'koi' },
    { from: '07-07', to: '07-07', kind: 'star', say: '七夕。冷えた火花が星になる' },
    { from: '07-20', to: '07-20', kind: 'moon', say: '月面着陸の日。火花は月の重力で飛ぶ' },
    { from: '10-31', to: '10-31', kind: 'tint', tint: 'halloween' },
    { from: '12-24', to: '12-25', kind: 'snow', tint: 'xmas' },
    { from: '03-25', to: '04-10', kind: 'sakura' },
    { from: '06-01', to: '06-30', kind: 'tint', tint: 'ajisai' },
    { from: '07-21', to: '08-31', kind: 'hanabi' },
    { from: '11-10', to: '11-30', kind: 'leaf' },
    { from: '12-01', to: '02-28', kind: 'snow' }
  ];
  var TINTS = {
    halloween: [[255, 150, 40], [176, 96, 255]], xmas: [[255, 90, 90], [90, 220, 120], [255, 214, 110]],
    ajisai: [[120, 160, 255], [184, 132, 255], [255, 150, 210]], koi: [[255, 90, 80], [90, 150, 255], [255, 214, 110]],
    hanabi: [[255, 90, 90], [255, 210, 90], [120, 230, 140], [120, 180, 255], [255, 255, 255], [255, 140, 220]]
  };
  // 火花が冷えたとき、飾りに変わる割合・落ちる速さ・ゆれ
  var DECO = { snow: [0.10, 0.03, 0.5], sakura: [0.08, 0.025, 0.7], momo: [0.08, 0.025, 0.7], leaf: [0.06, 0.04, 0.6], star: [0.08, 0, 0.15], confetti: [0.25, 0.05, 0.5], bean: [0.05, 0.2, 0] };
  var two = function (k) { return (k < 10 ? '0' : '') + k; };
  var fxq = /[?&]fx=(\d{4}|moon)\b/.exec(location.search), today = new Date();
  var md = fxq && fxq[1] !== 'moon' ? fxq[1].slice(0, 2) + '-' + fxq[1].slice(2) : two(today.getMonth() + 1) + '-' + two(today.getDate());
  var day = null;
  for (var di = 0; di < DAYS.length && !day; di++) {
    var dd = DAYS[di];
    if (dd.from <= dd.to ? md >= dd.from && md <= dd.to : md >= dd.from || md <= dd.to) day = dd;
  }
  // 月齢は 2000-01-06 18:14（世界時）の新月から、朔望月 29.530589 日で数える。満月（月齢 14.8）の前後1日の夜（18時〜翌5時）を満月の夜とする
  var age = ((today.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 % 29.530588853 + 29.530588853) % 29.530588853, hr = today.getHours();
  var fullMoon = (fxq && fxq[1] === 'moon') || (!fxq && Math.abs(age - 14.77) < 1 && (hr >= 18 || hr < 5));
  var moonPage = document.title.indexOf('月面') >= 0;   // 研究テーマ「月面都市開発」のページでは、いつも月の重力
  var moonMode = moonPage || fullMoon || !!(day && day.kind === 'moon');
  var kind = day ? day.kind : '', cols = day ? TINTS[day.tint || (kind === 'hanabi' ? 'hanabi' : '')] || null : null;
  var GRAV = moonMode ? 0.02 : 0.12, DRAG = moonMode ? 1 : 0.985, LIFE = moonMode ? 0.6 : 1;   // 月: 重力は地球の約1/6、空気の抵抗なし
  var deco = [], DECO_MAX = 120, nextFw = 0;
  // 明るい地（style.css の --fx-ground: light）では、白や淡い黄の火花・飾りが地に溶けて見えないので、同じ色合いの濃い色にし、重なりも足し合わせない
  var LIGHT = getComputedStyle(document.documentElement).getPropertyValue('--fx-ground').trim() === 'light';
  if (LIGHT) { TINTS.xmas[2] = TINTS.koi[2] = [222, 160, 30]; TINTS.hanabi[1] = [230, 160, 20]; TINTS.hanabi[2] = [60, 180, 90]; TINTS.hanabi[4] = [150, 110, 240]; }
  // その日に初めて開いたときだけ、一言を出す（同じ日に別のページを開いても、もう出さない）
  function sayOnce() {
    var text = day && day.say, key = day ? day.from : '';
    if (!text && moonMode) { text = moonPage ? 'このページの火花は、月の重力で飛ぶ' : '今夜は満月。火花は月の重力で飛ぶ'; key = moonPage ? 'moonpage' : 'moon'; }
    if (!text || motion.calm()) return;
    var said = '', stamp = md + '|' + key;
    try { said = localStorage.getItem('shiba-fx-said') || ''; } catch (e) { /* 覚えられない環境では、毎回出す */ }
    if (said === stamp) return;
    try { localStorage.setItem('shiba-fx-said', stamp); } catch (e) { /* 同上 */ }
    var el = document.createElement('p');
    el.className = 'fx-note'; el.setAttribute('role', 'status'); el.textContent = text;
    page.appendChild(el);   // 火花の canvas と同じ所に置き、火花より手前に出す
    // 置き場所は「動きを止める」ボタンの右（名前と帯の間のすき間）。箱の右端は火花の出どころより左に収め、火花を隠さない
    var place = function () {
      var p = page.getBoundingClientRect(), t = torch.getBoundingClientRect(), b = document.querySelector('.motion-btn'), r = b && b.getBoundingClientRect();
      var x = r && r.width ? r.right + 10 : p.left + 20, y = r && r.width ? r.top : p.top + 100, lim = Math.min(t.left + t.width * 0.49 - 8, p.right - 12);
      el.style.left = Math.round(x - p.left) + 'px'; el.style.top = Math.round(y - p.top) + 'px'; el.style.maxWidth = Math.max(120, Math.round(lim - x)) + 'px';
    };
    place(); window.addEventListener('resize', place);
    setTimeout(function () { place(); el.classList.add('is-on'); }, 700);
    setTimeout(function () { el.classList.remove('is-on'); setTimeout(function () { window.removeEventListener('resize', place); if (el.parentNode) el.parentNode.removeChild(el); }, 900); }, 7000);
  }
  // 画面の外、裏のタブ、動きを止めている間は、次のコマを予約しない
  function wake() { if (!raf && on && !document.hidden && !motion.calm()) { last = 0; raf = requestAnimationFrame(tick); } }

  function fit() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    var r = cv.getBoundingClientRect();
    W = cv.width = Math.round(r.width * dpr);
    H = cv.height = Math.round(r.height * dpr);
  }

  // 広げる・戻すとき、canvas の左端が動いた分だけ火花をずらして、見た目の位置を保つ
  function setBig(v) {
    var before = cv.getBoundingClientRect().left;
    big = v;
    cv.style.width = v ? '100%' : '';
    cv.style.maxWidth = v ? 'none' : '';
    cv.style.height = v ? Math.round(Math.min(Math.max(window.innerHeight, 480), 1200)) + 'px' : '';
    fit();
    var dx = (before - cv.getBoundingClientRect().left) * dpr;
    for (var i = parts.length - 1; i >= 0; i--) {
      parts[i].x += dx;
      if (!v && (parts[i].x < 0 || parts[i].x > W || parts[i].y > H)) parts.splice(i, 1);
    }
  }

  // 火花の色（life が 1→0 で黄白→赤。熱 h が高いほど白に寄せる）。c があれば、その色を明るいほど白に寄せる
  function color(L, h, c) {
    if (LIGHT) {
      var al = Math.pow(L, 0.7).toFixed(2);
      if (c) return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + al + ')';
      return 'rgba(' + ((200 + 55 * L) | 0) + ',' + Math.min(200, (70 + 100 * L + 2 * h) | 0) + ',' + Math.min(120, (10 + 40 * L * L + 2 * h) | 0) + ',' + al + ')';
    }
    if (c) { var wt = 0.35 * L * L; return 'rgba(' + ((c[0] + (255 - c[0]) * wt) | 0) + ',' + ((c[1] + (255 - c[1]) * wt) | 0) + ',' + ((c[2] + (255 - c[2]) * wt) | 0) + ',' + L.toFixed(2) + ')'; }
    return 'rgba(255,' + Math.min(255, (140 + 100 * L + 2 * h) | 0) + ',' + Math.min(255, (40 + 120 * L * L + 3 * h) | 0) + ',' + L.toFixed(2) + ')';
  }

  // n 粒を出す。h = 0 が普段の火花で、熱いほど速く、太く、長く飛ぶ
  function emit(ox, oy, n, h) {
    var boost = 1 + h / 12, ws = 1 + h / 60, fade = 1 / (1 + h / 25);
    for (var m = 0; m < n && parts.length < MAX_PARTS; m++) {
      var a = Math.random() * 6.283, sp = (2 + Math.random() * 6) * dpr * boost;
      parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.2 * dpr * boost, life: 1, w: (0.6 + Math.random() * 1.2) * ws, s: ws, fade: fade, hot: h >= 1, g: 1,
                   ci: cols && kind !== 'hanabi' && Math.random() < 0.6 ? (Math.random() * cols.length) | 0 : -1 });
    }
  }
  // 花火: 火花の出どころから玉を打ち出し、左の少し上で開く
  function rocket(ox, oy) {
    var T = 20 + Math.random() * 8, tx = ox - (90 + Math.random() * 220) * dpr, ty = oy - (Math.random() * 50 - 15) * dpr;
    parts.push({ x: ox, y: oy, vx: (tx - ox) / T, vy: (ty - oy) / T - 0.5 * GRAV * dpr * T, life: 1, w: 1.6, s: 1, fade: 0.2, hot: true, g: 1, ci: -1, rk: T });
  }
  function bloom(x, y) {
    var ci = (Math.random() * cols.length) | 0;
    for (var m = 0; m < 46 && parts.length < MAX_PARTS; m++) {
      var a = 6.283 * m / 46, v = (0.9 + Math.random() * 0.3) * dpr;
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, w: 1.1, s: 1, fade: 0.7, hot: true, g: 0.25, ci: ci });
    }
  }
  // 冷えた火花を飾りに変える
  function toDeco(p) {
    var cf = DECO[kind];
    if (!cf || deco.length >= DECO_MAX || Math.random() >= cf[0]) return;
    deco.push({ x: p.x, y: p.y, vx: p.vx * 0.3, vy: p.vy * 0.3, a: Math.random() * 6.283, va: (Math.random() - 0.5) * 0.12, t: 0, ph: Math.random() * 6.283, life: 1, sz: 0.7 + Math.random() * 0.6, c: (Math.random() * 6) | 0 });
  }
  var LEAF = ['226,72,40', '240,130,40', '214,160,40'], PAPER = ['255,107,107', '255,217,61', '107,203,119', '77,150,255', '243,247,253', '255,159,243'];
  if (LIGHT) { PAPER[1] = '230,170,20'; PAPER[4] = '150,110,240'; }
  function drawDeco(f) {
    var cf = DECO[kind], k, d;
    if (!cf || !deco.length) return;
    ctx.globalCompositeOperation = 'source-over';
    var dr = Math.pow(0.96, f);
    for (k = deco.length - 1; k >= 0; k--) {
      d = deco[k];
      d.vx *= dr; d.vy = d.vy * dr + cf[1] * dpr * f; d.t += f; d.a += d.va * f; d.life -= 0.004 * f;
      d.x += (d.vx + Math.sin(d.ph + d.t * 0.05) * cf[2] * dpr) * f; d.y += d.vy * f;
      if (d.life <= 0 || d.y > H) { deco[k] = deco[deco.length - 1]; deco.pop(); continue; }
      var al = Math.min(1, d.life * 2).toFixed(2), r = d.sz * dpr;
      ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.a);
      if (kind === 'snow') { ctx.fillStyle = 'rgba(240,248,255,' + al + ')'; ctx.beginPath(); ctx.arc(0, 0, 1.7 * r, 0, 6.283); ctx.fill(); if (LIGHT) { ctx.strokeStyle = 'rgba(110,150,205,' + al + ')'; ctx.lineWidth = 0.8 * dpr; ctx.stroke(); } }
      else if (kind === 'sakura' || kind === 'momo') { ctx.fillStyle = (kind === 'sakura' ? (LIGHT ? 'rgba(245,150,185,' : 'rgba(255,196,214,') : 'rgba(255,140,180,') + al + ')'; ctx.beginPath(); ctx.ellipse(0, 0, 3.4 * r, 1.9 * r, 0, 0, 6.283); ctx.fill(); }
      else if (kind === 'leaf') {
        ctx.fillStyle = 'rgba(' + LEAF[d.c % 3] + ',' + al + ')'; ctx.beginPath();
        for (var q = 0; q < 10; q++) { var rr = (q % 2 ? 1.5 : 3.8) * r, an = q * 0.6283; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
        ctx.closePath(); ctx.fill();
      } else if (kind === 'star') {
        var tw = 0.55 + 0.45 * Math.sin(d.t * 0.25 + d.ph);
        ctx.fillStyle = 'rgba(' + (LIGHT ? '230,170,30,' : '255,236,150,') + (al * tw).toFixed(2) + ')'; ctx.beginPath();
        ctx.moveTo(0, -4 * r); ctx.lineTo(0.9 * r, 0); ctx.lineTo(0, 4 * r); ctx.lineTo(-0.9 * r, 0); ctx.closePath();
        ctx.moveTo(-4 * r, 0); ctx.lineTo(0, 0.9 * r); ctx.lineTo(4 * r, 0); ctx.lineTo(0, -0.9 * r); ctx.closePath(); ctx.fill();
      } else if (kind === 'confetti') { ctx.scale(1, Math.cos(d.t * 0.12 + d.ph)); ctx.fillStyle = 'rgba(' + PAPER[d.c] + ',' + al + ')'; ctx.fillRect(-2.4 * r, -1.3 * r, 4.8 * r, 2.6 * r); }
      else if (kind === 'bean') { ctx.fillStyle = 'rgba(214,176,110,' + al + ')'; ctx.beginPath(); ctx.ellipse(0, 0, 2.6 * r, 2.2 * r, 0, 0, 6.283); ctx.fill(); }
      ctx.restore();
    }
  }

  function tick(now) {
    raf = 0;
    if (!on || document.hidden || motion.calm()) { ctx.clearRect(0, 0, W, H); parts.length = 0; deco.length = 0; heat = burst = hotLeft = 0; if (big) setBig(false); return; }
    var f = last ? Math.min(now - last, 50) / 16.7 : 1, damp = Math.pow(DRAG, f);   // 60コマ/秒のときを1として、経過時間で進める
    last = now;
    if (heat) { heat *= Math.pow(0.988, f); if (heat < 0.05) heat = 0; }
    if (!big && (heat >= 1 || burst || hotLeft || moonMode)) setBig(true);   // 月の重力の火花は遠くまで飛ぶので、いつも広げる
    else if (big && heat < 0.3 && !burst && !hotLeft && !moonMode) setBig(false);
    {
      var c = cv.getBoundingClientRect(), t = torch.getBoundingClientRect();
      // 火花の出どころ = 溶接の画像の中の光っている点（画像の左から49%、上から58%）
      var ox = (t.left + t.width * 0.49 - c.left) * dpr, oy = (t.top + t.height * 0.58 - c.top) * dpr;
      ctx.clearRect(0, 0, W, H);
      if (t.height > 0) {
        emit(ox, oy, (2 + 1.6 * heat) * f, heat);
        if (burst) { emit(ox, oy, burst, heat + 8); burst = 0; }
        if (kind === 'hanabi' && now >= nextFw) { if (nextFw) rocket(ox, oy); nextFw = now + 1600 + Math.random() * 1600; }
      }
      ctx.globalCompositeOperation = LIGHT ? 'source-over' : 'lighter';
      // 粒が多いときは、明るさと太さの近いものを束ねて描く（1粒ずつだとスマホでコマが落ちる）。線の端の丸めも省く
      var many = parts.length > 300, hot = 0;
      ctx.lineCap = many ? 'butt' : 'round';
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.vy += GRAV * p.g * dpr * f; p.vx *= damp; p.vy *= damp; p.x += p.vx * f; p.y += p.vy * f; p.life -= 0.016 * f * p.fade * LIFE;
        if (p.rk !== undefined && (p.rk -= f) <= 0) { bloom(p.x, p.y); p.life = 0; }   // 花火の玉が開く
        if (p.life <= 0 || p.y > H) { if (p.life <= 0 && p.rk === undefined) toDeco(p); parts[i] = parts[parts.length - 1]; parts.pop(); continue; }   // 後ろから見ているので、空いた所へは動かし終えた末尾の粒を移す
        if (p.hot) hot++;
        if (many) { buckets[(p.ci + 1) * NB * 2 + Math.min(NB - 1, (p.life * NB) | 0) + (p.w > 1.2 * p.s ? NB : 0)].push(p); continue; }
        ctx.strokeStyle = color(p.life, heat, p.ci >= 0 ? cols[p.ci] : null);
        ctx.lineWidth = p.w * dpr;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.5, p.y - p.vy * 2.5); ctx.stroke();
      }
      if (many) for (var b = 0; b < NB * 2 * NC; b++) {
        var q = buckets[b];
        if (!q.length) continue;
        var bc = ((b / (NB * 2)) | 0) - 1, br = b % (NB * 2);
        ctx.strokeStyle = color(((br % NB) + 0.5) / NB, heat, bc >= 0 ? cols[bc] : null);
        ctx.lineWidth = (br < NB ? 0.9 : 1.5) * q[0].s * dpr;
        for (var j = 0; j < q.length; j += 40) {   // 40本ずつ描くと、束どうしが重なった所は明るく足し合わされる
          ctx.beginPath();
          for (var k = j; k < Math.min(j + 40, q.length); k++) { ctx.moveTo(q[k].x, q[k].y); ctx.lineTo(q[k].x - q[k].vx * 2.5, q[k].y - q[k].vy * 2.5); }
          ctx.stroke();
        }
        q.length = 0;
      }
      hotLeft = hot;
      drawDeco(f);
    }
    raf = requestAnimationFrame(tick);
  }

  // 押す: 火花の出どころから半径 70〜130px の中（リンクやボタンの上は除く）。0.7秒以内に続けて押すほど熱が多くたまる。
  // 押した所は文書全体で受ける（要素に click を付けると、iPhone ではその要素全体が灰色に光る）
  function nearSparks(x, y) {
    var t = torch.getBoundingClientRect(), dx = x - (t.left + t.width * 0.49), dy = y - (t.top + t.height * 0.58), r = Math.max(70, Math.min(130, t.width * 0.3));
    return t.height > 0 && dx * dx + dy * dy <= r * r;
  }
  // スマホの幅では、ヘッダーの名前のリンク（.hd__name）の箱が横いっぱいに広がって、火花の上にかかる。
  // トップページではこのリンクは同じページを開き直すだけなので、火花の近くで字の無い所を押したら火花の方に使い、開き直さない（字の上は今まで通り開く）
  var home = document.querySelector('.hd__name'), stolen = null;
  var bare = function (u) { return u.split('#')[0].split('?')[0].replace(/index\.html?$/, ''); };
  var homeHere = !!home && bare(home.href) === bare(location.href);
  if (homeHere) home.style.webkitTapHighlightColor = 'transparent';   // iPhone で、押すたびにヘッダー全体が灰色に光らないように
  // (x, y) が el の中の字か画像の上か（字は行ごとの四角で調べ、まわり 6px までは字の上とみなす）
  function onText(el, x, y) {
    var tw = document.createTreeWalker(el, 4, null, false), rg = document.createRange(), n, rs, i;
    var hit = function (b) { return x >= b.left - 6 && x <= b.right + 6 && y >= b.top - 6 && y <= b.bottom + 6; };
    while ((n = tw.nextNode())) {
      if (!/\S/.test(n.nodeValue)) continue;
      rg.selectNodeContents(n); rs = rg.getClientRects();
      for (i = 0; i < rs.length; i++) if (hit(rs[i])) return true;
    }
    rs = el.querySelectorAll('img, svg');
    for (i = 0; i < rs.length; i++) if (hit(rs[i].getBoundingClientRect())) return true;
    return false;
  }
  var DM = window.DeviceMotionEvent;
  document.addEventListener('pointerup', function (e) {
    if ((e.pointerType === 'mouse' && e.button !== 0) || !on || motion.calm() || !nearSparks(e.clientX, e.clientY)) return;
    var ctl = e.target && e.target.closest && e.target.closest('a, button, input, select, textarea, summary, label, video, canvas, [role="button"]');   // canvas = 計算の画面を触った分は数えない
    if (ctl && !(ctl === home && homeHere && !onText(home, e.clientX, e.clientY))) return;
    stolen = ctl ? { t: performance.now(), x: e.clientX, y: e.clientY } : null;
    var now = performance.now();
    combo = now - lastTap < 700 ? combo + 1 : 1;
    lastTap = now;
    heat = Math.min(HEAT_MAX, heat + 1 + 0.6 * combo);
    burst += Math.min(160, 20 + 10 * combo);
    wake();
  }, { passive: true });
  // 火花に使った押し方では、リンクを開かない（押した所の近くで1秒以内に来た click だけを止める。キーボードの Enter では開く）
  document.addEventListener('click', function (e) {
    var s = stolen;
    stolen = null;
    if (s && performance.now() - s.t < 1000 && Math.abs(e.clientX - s.x) < 24 && Math.abs(e.clientY - s.y) < 24 && e.target.closest && e.target.closest('.hd__name')) e.preventDefault();
  }, true);

  // 振る: 重力を除いた加速度が 12 m/s² を超えた分だけ熱を足す（歩く程度では足さない）。
  // 許可の要らない端末（Android など）だけで効く。iPhone は端末の動きを読むのに許可が要るが、許可を聞く画面は出さない決まりなので、iPhone では振っても増えない
  var listening = false, gx = 0, gy = 0, gz = 0, hasG = false;
  function onShake(e) {
    if (!on || document.hidden || motion.calm()) return;
    var a = e.acceleration, g = e.accelerationIncludingGravity, x, y, z;
    if (a && a.x != null && a.y != null && a.z != null) { x = a.x; y = a.y; z = a.z; }
    else if (g && g.x != null && g.y != null && g.z != null) {
      if (!hasG) { gx = g.x; gy = g.y; gz = g.z; hasG = true; }
      gx += (g.x - gx) * 0.1; gy += (g.y - gy) * 0.1; gz += (g.z - gz) * 0.1;
      x = g.x - gx; y = g.y - gy; z = g.z - gz;
    } else return;
    var m = Math.sqrt(x * x + y * y + z * z);
    if (m > 12) { heat = Math.min(HEAT_MAX, heat + (m - 12) * 0.06); wake(); }
  }
  // 端末の動きは、火花が画面に見えている間だけ読む（電池の節約）
  function syncShake() {
    var want = !!DM && on && !document.hidden && !motion.calm();
    if (want === listening) return;
    listening = want;
    if (want) window.addEventListener('devicemotion', onShake); else window.removeEventListener('devicemotion', onShake);
  }

  fit();
  window.addEventListener('resize', fit);
  // 画面の外にあるときは描かない（電池の節約）
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { on = es[0].isIntersecting; wake(); syncShake(); }).observe(cv);
  document.addEventListener('visibilitychange', function () { wake(); syncShake(); });
  document.addEventListener('shiba:motion', function () { wake(); syncShake(); });
  wake();
  syncShake();
  sayOnce();
})();
