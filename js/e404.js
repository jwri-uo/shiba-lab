/* 404 のページの隠れた仕掛け: 鋼板のき裂を、指やマウスでなぞって溶接でつなぐ。
   なぞった所の近くのき裂を「溶接した」ことにして、ビードの色を白 → 橙 → 赤 → 灰へ冷ましていく。97% つないだら完了 */
(function () {
  'use strict';
  var cv = document.getElementById('e404-cv'), out = document.getElementById('e404-out');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d'), FONT = '"Noto Sans JP","游ゴシック",YuGothic,"メイリオ",Meiryo,sans-serif';
  var calm = function () { return !!(window.shibaMotion && window.shibaMotion.calm()); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  // ビードの色（冷えた灰 → 赤 → 橙 → 白）
  var BEAD = [[0, [150, 158, 172]], [0.12, [120, 60, 45]], [0.3, [200, 45, 20]], [0.55, [255, 120, 30]], [0.8, [255, 205, 100]], [1, [255, 250, 230]]];
  function ramp(t) {
    t = clamp(t, 0, 1);
    for (var i = 1; i < BEAD.length; i++) if (t <= BEAD[i][0]) {
      var a = BEAD[i - 1], b = BEAD[i], u = (t - a[0]) / (b[0] - a[0]);
      return 'rgb(' + ((a[1][0] + (b[1][0] - a[1][0]) * u) | 0) + ',' + ((a[1][1] + (b[1][1] - a[1][1]) * u) | 0) + ',' + ((a[1][2] + (b[1][2] - a[1][2]) * u) | 0) + ')';
    }
    return 'rgb(255,250,230)';
  }
  // き裂の形は毎回同じにする（決まった乱数）
  var seed = 404;
  function rnd() { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296; }
  for (var w0 = 0; w0 < 12; w0++) rnd();
  var REL = [], yy = 0.6, i;
  for (i = 0; i <= 40; i++) { if (i) yy = clamp(yy + (rnd() - 0.5) * 0.09, 0.4, 0.8); REL.push([0.04 + 0.92 * i / 40 + (i && i < 40 ? (rnd() - 0.5) * 0.008 : 0), yy]); }

  var N = 240, P = [], wt = new Float32Array(N).fill(-1), sparks = [], W = 0, H = 0, s = 1, now = 0, down = false, last = null, tor = null, doneAt = -1, shown = '';
  // き裂の折れ線を、同じ間隔の N 点に取り直す
  function build() {
    var Q = REL.map(function (p) { return [W * p[0], H * p[1]]; }), L = [0], k = 0;
    for (i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    P = [];
    for (i = 0; i < N; i++) {
      var d = L[L.length - 1] * i / (N - 1);
      while (k < L.length - 2 && L[k + 1] < d) k++;
      var u = clamp((d - L[k]) / ((L[k + 1] - L[k]) || 1), 0, 1);
      P.push([Q[k][0] + (Q[k + 1][0] - Q[k][0]) * u, Q[k][1] + (Q[k + 1][1] - Q[k][1]) * u]);
    }
  }
  function fit() {
    var w = Math.round(cv.parentNode.clientWidth) || 320, h = Math.round(w * 0.5), d = Math.min(2, window.devicePixelRatio || 1);
    if (w === W && h === H) return;
    W = w; H = h; s = W / 360; cv.style.height = h + 'px'; cv.width = Math.round(w * d); cv.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0); build();
  }
  var pos = function (e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
  function count() { var c = 0; for (var k = 0; k < N; k++) if (wt[k] >= 0) c++; return c; }
  // a から b へなぞった所の近く（半径 R）のき裂をつなぐ
  function weld(a, b) {
    var R = 15 * s, steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4)), hit = 0, k, m;
    for (k = 0; k <= steps; k++) {
      var x = a.x + (b.x - a.x) * k / steps, y = a.y + (b.y - a.y) * k / steps;
      for (m = 0; m < N; m++) if (wt[m] < 0 && Math.abs(P[m][0] - x) < R && Math.hypot(P[m][0] - x, P[m][1] - y) < R) { wt[m] = now; hit++; }
    }
    tor = b;
    if (hit && !calm()) for (k = 0; k < 2 + Math.min(10, hit); k++) {
      var an = -Math.PI * (0.05 + 0.9 * Math.random()), v = 200 * (0.35 + 0.65 * Math.random()) * s;
      sparks.push({ x: b.x, y: b.y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: 1 });
    }
    if (doneAt < 0 && count() >= N * 0.97) { for (m = 0; m < N; m++) if (wt[m] < 0) wt[m] = now; doneAt = now; }
  }
  cv.addEventListener('pointerdown', function (e) { try { cv.setPointerCapture(e.pointerId); } catch (er) {} down = true; last = pos(e); weld(last, last); wake(); });
  cv.addEventListener('pointermove', function (e) { if (!down) return; var p = pos(e); weld(last, p); last = p; wake(); });
  function up() { down = false; tor = null; }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  function draw(dt) {
    now += dt;
    var g = ctx.createLinearGradient(0, 0, W, H), k;
    g.addColorStop(0, '#647186'); g.addColorStop(1, '#3a4456'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1; ctx.beginPath();
    for (var y = 2; y < H; y += 4) { ctx.moveTo(0, y); ctx.lineTo(W, y + 3); }
    ctx.stroke();
    ctx.textAlign = 'center'; ctx.font = (96 * s) + 'px ' + FONT; ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillText('404', W / 2, H * 0.52);
    ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1.2; ctx.strokeText('404', W / 2, H * 0.52); ctx.textAlign = 'left';
    // き裂（まだつないでいない所）。上に光る縁、下に黒い割れ目
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    [['rgba(255,255,255,.2)', 1, 1.2], ['#090d15', 2.4, 0]].forEach(function (st) {
      ctx.strokeStyle = st[0]; ctx.lineWidth = st[1] * s; ctx.beginPath();
      for (k = 0; k < N - 1; k++) if (wt[k] < 0 || wt[k + 1] < 0) { ctx.moveTo(P[k][0], P[k][1] + st[2] * s); ctx.lineTo(P[k + 1][0], P[k + 1][1] + st[2] * s); }
      ctx.stroke();
    });
    // ビード（つないだ所）。溶接してからの時間で冷ます
    ctx.fillStyle = '#2b3240';
    for (k = 0; k < N; k++) if (wt[k] >= 0) { ctx.beginPath(); ctx.arc(P[k][0], P[k][1] + 0.8 * s, 5 * s, 0, 7); ctx.fill(); }
    for (k = 0; k < N; k++) if (wt[k] >= 0) { ctx.fillStyle = ramp(1 - (now - wt[k]) / 2.4); ctx.beginPath(); ctx.arc(P[k][0], P[k][1], 4.2 * s, 0, 7); ctx.fill(); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (k = 0; k < N; k += 2) if (wt[k] >= 0) { var h = clamp(1 - (now - wt[k]) / 1.6, 0, 1); if (h > 0) { ctx.fillStyle = 'rgba(255,140,50,' + (0.22 * h).toFixed(3) + ')'; ctx.beginPath(); ctx.arc(P[k][0], P[k][1], 10 * s, 0, 7); ctx.fill(); } }
    if (tor) { var tg = ctx.createRadialGradient(tor.x, tor.y, 0, tor.x, tor.y, 22 * s); tg.addColorStop(0, 'rgba(255,255,255,1)'); tg.addColorStop(0.3, 'rgba(190,225,255,.7)'); tg.addColorStop(1, 'rgba(120,170,255,0)'); ctx.fillStyle = tg; ctx.beginPath(); ctx.arc(tor.x, tor.y, 22 * s, 0, 7); ctx.fill(); }
    // 火花
    var fr = Math.exp(-1.8 * dt);
    ctx.lineCap = 'round'; ctx.lineWidth = 1.6;
    for (k = sparks.length - 1; k >= 0; k--) {
      var p = sparks[k];
      p.vy += 700 * s * dt; p.vx *= fr; p.vy *= fr; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 1.3;
      if (p.life <= 0) { sparks[k] = sparks[sparks.length - 1]; sparks.pop(); continue; }
      ctx.strokeStyle = 'rgba(255,' + ((150 + 90 * p.life) | 0) + ',70,' + Math.min(1, p.life * 1.4).toFixed(2) + ')';
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025); ctx.stroke();
    }
    ctx.restore();
    var c = count();
    if (!c) { ctx.fillStyle = 'rgba(243,247,253,.85)'; ctx.font = (12.5 * s) + 'px ' + FONT; ctx.textAlign = 'center'; ctx.fillText('き裂を指やマウスでなぞって、溶接でつないでください', W / 2, H - 14 * s); ctx.textAlign = 'left'; }
    if (doneAt >= 0 && now - doneAt > 0.9) {
      ctx.globalAlpha = Math.min(1, (now - doneAt - 0.9) * 2);
      ctx.textAlign = 'center'; ctx.fillStyle = '#f3f7fd'; ctx.font = 'bold ' + (18 * s) + 'px ' + FONT; ctx.fillText('接合完了', W / 2, H * 0.3);
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
    var txt = doneAt >= 0 ? 'done' : 'つないだ割合 ' + Math.round(c / N * 100) + '%';
    if (out && txt !== shown) {
      shown = txt;
      if (doneAt >= 0) out.innerHTML = '接合完了。<a href="index.html">トップページへ</a>';
      else out.textContent = txt;
    }
    return c > 0 && (sparks.length || tor || now - (doneAt >= 0 ? doneAt : maxT()) < 2.6);
  }
  function maxT() { var m = -9; for (var k = 0; k < N; k++) if (wt[k] > m) m = wt[k]; return m; }

  // 冷えていく間と、なぞっている間だけ描く
  var raf = 0, lastT = 0;
  function frame(t) {
    raf = 0;
    var dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 1 / 60;
    lastT = t;
    if (draw(dt) || down) raf = requestAnimationFrame(frame); else lastT = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }
  fit(); draw(0);
  if ('ResizeObserver' in window) new ResizeObserver(function () { fit(); draw(0); }).observe(cv.parentNode); else window.addEventListener('resize', function () { fit(); draw(0); });
  window.e404 = { ratio: function () { return count() / N; }, done: function () { return doneAt >= 0; }, points: function () { return P.map(function (p) { return [p[0] / W, p[1] / H]; }); } };   // 確かめる用
})();
