/* 全ページ共通の動き。
   0) トップの写真を6秒ごとに替え、何枚目かを示す。印を押すと（スマホは横に払っても）その写真に替わる
   1) タイルやカードを、画面に入ったときに順に表示する
   2) ヘッダー右上の溶接の画像から火花を飛ばす（その近くを続けて押すか、端末を振ると、火花が増えて画面に広がる）
   3) スクロールに合わせて、画面の上端を溶接線が走る
   4) カードをカーソルの側へ少し傾ける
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
  bar.innerHTML = '<b></b><i></i>';
  document.body.appendChild(bar);
  function progress() {
    waiting = false;
    var max = document.documentElement.scrollHeight - window.innerHeight;
    var p = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    bar.style.setProperty('--p', p.toFixed(4));
    clearTimeout(offT);   // 先端の光はスクロールしている間と、止まって0.3秒だけ出す（いちばん上では出さない）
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
  var MAX_PARTS = window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 900 : 1600, NB = 8, buckets = [];
  for (var bk = 0; bk < NB * 2; bk++) buckets.push([]);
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

  // 火花の色（life が 1→0 で黄白→赤。熱 h が高いほど白に寄せる）
  function color(L, h) {
    return 'rgba(255,' + Math.min(255, (140 + 100 * L + 2 * h) | 0) + ',' + Math.min(255, (40 + 120 * L * L + 3 * h) | 0) + ',' + L.toFixed(2) + ')';
  }

  // n 粒を出す。h = 0 が普段の火花で、熱いほど速く、太く、長く飛ぶ
  function emit(ox, oy, n, h) {
    var boost = 1 + h / 12, ws = 1 + h / 60, fade = 1 / (1 + h / 25);
    for (var m = 0; m < n && parts.length < MAX_PARTS; m++) {
      var a = Math.random() * 6.283, sp = (2 + Math.random() * 6) * dpr * boost;
      parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1.2 * dpr * boost, life: 1, w: (0.6 + Math.random() * 1.2) * ws, s: ws, fade: fade, hot: h >= 1 });
    }
  }

  function tick(now) {
    raf = 0;
    if (!on || document.hidden || motion.calm()) { ctx.clearRect(0, 0, W, H); parts.length = 0; heat = burst = hotLeft = 0; if (big) setBig(false); return; }
    var f = last ? Math.min(now - last, 50) / 16.7 : 1, damp = Math.pow(0.985, f);   // 60コマ/秒のときを1として、経過時間で進める
    last = now;
    if (heat) { heat *= Math.pow(0.988, f); if (heat < 0.05) heat = 0; }
    if (!big && (heat >= 1 || burst || hotLeft)) setBig(true);
    else if (big && heat < 0.3 && !burst && !hotLeft) setBig(false);
    {
      var c = cv.getBoundingClientRect(), t = torch.getBoundingClientRect();
      // 火花の出どころ = 溶接の画像の中の光っている点（画像の左から49%、上から58%）
      var ox = (t.left + t.width * 0.49 - c.left) * dpr, oy = (t.top + t.height * 0.58 - c.top) * dpr;
      ctx.clearRect(0, 0, W, H);
      if (t.height > 0) {
        emit(ox, oy, (2 + 1.6 * heat) * f, heat);
        if (burst) { emit(ox, oy, burst, heat + 8); burst = 0; }
      }
      ctx.globalCompositeOperation = 'lighter';
      // 粒が多いときは、明るさと太さの近いものを束ねて描く（1粒ずつだとスマホでコマが落ちる）。線の端の丸めも省く
      var many = parts.length > 300, hot = 0;
      ctx.lineCap = many ? 'butt' : 'round';
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.vy += 0.12 * dpr * f; p.vx *= damp; p.vy *= damp; p.x += p.vx * f; p.y += p.vy * f; p.life -= 0.016 * f * p.fade;
        if (p.life <= 0 || p.y > H) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }   // 後ろから見ているので、空いた所へは動かし終えた末尾の粒を移す
        if (p.hot) hot++;
        if (many) { buckets[Math.min(NB - 1, (p.life * NB) | 0) + (p.w > 1.2 * p.s ? NB : 0)].push(p); continue; }
        ctx.strokeStyle = color(p.life, heat);
        ctx.lineWidth = p.w * dpr;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 2.5, p.y - p.vy * 2.5); ctx.stroke();
      }
      if (many) for (var b = 0; b < NB * 2; b++) {
        var q = buckets[b];
        if (!q.length) continue;
        ctx.strokeStyle = color(((b % NB) + 0.5) / NB, heat);
        ctx.lineWidth = (b < NB ? 0.9 : 1.5) * q[0].s * dpr;
        for (var j = 0; j < q.length; j += 40) {   // 40本ずつ描くと、束どうしが重なった所は明るく足し合わされる
          ctx.beginPath();
          for (var k = j; k < Math.min(j + 40, q.length); k++) { ctx.moveTo(q[k].x, q[k].y); ctx.lineTo(q[k].x - q[k].vx * 2.5, q[k].y - q[k].vy * 2.5); }
          ctx.stroke();
        }
        q.length = 0;
      }
      hotLeft = hot;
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
  var DM = window.DeviceMotionEvent, needAsk = !!(DM && typeof DM.requestPermission === 'function'), askNow = false, asked = false;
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
    if (needAsk && !asked && combo >= 3 && e.pointerType === 'touch') askNow = true;
    wake();
  }, { passive: true });
  // 火花に使った押し方では、リンクを開かない（押した所の近くで1秒以内に来た click だけを止める。キーボードの Enter では開く）
  document.addEventListener('click', function (e) {
    var s = stolen;
    stolen = null;
    if (s && performance.now() - s.t < 1000 && Math.abs(e.clientX - s.x) < 24 && Math.abs(e.clientY - s.y) < 24 && e.target.closest && e.target.closest('.hd__name')) e.preventDefault();
  }, true);

  // 振る: 重力を除いた加速度が 12 m/s² を超えた分だけ熱を足す（歩く程度では足さない）。
  // iPhone は端末の動きを読むのに許可が要り、指を離したときの処理（touchend）の中でしか聞けないので、火花の近くを続けて3回押したときに1回だけ聞く。
  // 許可の要らない端末（Android など）では、聞かなくても届く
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
  if (needAsk) document.addEventListener('touchend', function () {
    if (!askNow) return;
    askNow = false;
    asked = true;
    try { var pr = DM.requestPermission(); if (pr && pr.catch) pr.catch(function () { /* 断られたら振る方は届かないだけ */ }); } catch (er) { /* 同上 */ }
  }, { passive: true });

  fit();
  window.addEventListener('resize', fit);
  // 画面の外にあるときは描かない（電池の節約）
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { on = es[0].isIntersecting; wake(); syncShake(); }).observe(cv);
  document.addEventListener('visibilitychange', function () { wake(); syncShake(); });
  document.addEventListener('shiba:motion', function () { wake(); syncShake(); });
  wake();
  syncShake();
})();
