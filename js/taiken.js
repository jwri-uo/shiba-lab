/* 体験のページ（taiken-*.html）の計算と描画。ページにある体験の箱（id="d-…"）だけを動かす。
   どれも考え方を示す簡易デモで、研究室の解析コードそのものではない。数式は各体験の頭に書いた。 */
(function () {
  'use strict';
  if (!document.querySelector('.tk[id^="d-"]') || !HTMLCanvasElement.prototype.getContext) return;
  document.documentElement.classList.add('js-tk');   // 動く環境でだけ操作のボタンを出す
  const FONT = '"Noto Sans JP","游ゴシック",YuGothic,"メイリオ",Meiryo,sans-serif';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // 色の段階。BEAD = 溶けた金属（冷えた灰 → 赤 → 橙 → 白）、DIV = 圧縮（青）と引張（赤）
  const BEAD = [[0, [150, 158, 172]], [0.12, [120, 60, 45]], [0.3, [200, 45, 20]], [0.55, [255, 120, 30]], [0.8, [255, 205, 100]], [1, [255, 250, 230]]];
  const DIV = [[0, [40, 90, 200]], [0.5, [235, 240, 248]], [1, [220, 70, 50]]];
  function ramp(S, t) {
    t = clamp(t, 0, 1);
    for (let i = 1; i < S.length; i++) if (t <= S[i][0]) {
      const a = S[i - 1], b = S[i], u = (t - a[0]) / (b[0] - a[0]);
      return [a[1][0] + (b[1][0] - a[1][0]) * u, a[1][1] + (b[1][1] - a[1][1]) * u, a[1][2] + (b[1][2] - a[1][2]) * u];
    }
    return S[S.length - 1][1];
  }
  const rgb = (c, a) => a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // 決まった乱数（開くたびに同じ見た目にする）
  function rnd(seed) { let s = (seed >>> 0) || 1; const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; for (let i = 0; i < 12; i++) f(); return f; }

  // 描く面。幅に合わせ、高さは幅 × aspect。s = 幅 / 360 を、線の太さや字の大きさの物差しにする
  function stage(card, aspect) {
    const cv = card.querySelector('canvas'), ctx = cv.getContext('2d');
    const st = { cv, ctx, W: 0, H: 0, onfit: null };
    const fit = () => {
      const w = Math.round(cv.parentNode.clientWidth) || 320, h = Math.round(w * aspect), d = Math.min(2, window.devicePixelRatio || 1);
      if (w === st.W && h === st.H && cv.width === Math.round(w * d)) return;
      st.W = w; st.H = h; cv.style.height = h + 'px'; cv.width = Math.round(w * d); cv.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (st.onfit) st.onfit();
      card.dispatchEvent(new Event('tk:wake'));   // 大きさを変えると絵が消えるので、止めている間でも描き直す
    };
    fit();
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(cv.parentNode); else window.addEventListener('resize', fit);
    st.pos = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * st.W / r.width, y: (e.clientY - r.top) * st.H / r.height }; };
    return st;
  }
  // 画面に見えている間だけ動かす（裏のタブでも止める）。
  // 「動きを止める」の間は勝手には動かさず、操作している間とその後2.5秒、お手本の間だけ動かす（ほかの時は止めた絵を1枚描いて待つ）
  const calm = () => !!(window.shibaMotion && window.shibaMotion.calm());
  function loop(card, step) {
    let vis = false, raf = 0, last = 0, poke = -1e9, down = false;
    const auto = card.querySelector('.auto'), active = t => !calm() || down || t - poke < 2500 || (auto && auto.disabled);
    const tick = t => {
      raf = 0; if (!vis || document.hidden) return;
      if (!active(t)) { step(0); last = 0; return; }
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 1 / 60; last = t; step(dt); raf = requestAnimationFrame(tick);
    };
    const go = () => { if (!raf && vis && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } };
    const touch = () => { poke = performance.now(); go(); };
    card.addEventListener('pointerdown', () => { down = true; touch(); });
    card.addEventListener('pointermove', () => { if (down) touch(); });
    card.addEventListener('pointerup', () => { down = false; touch(); });
    card.addEventListener('pointercancel', () => { down = false; });
    card.addEventListener('input', touch); card.addEventListener('click', touch);
    card.addEventListener('tk:wake', go); document.addEventListener('shiba:motion', go);
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { vis = es[es.length - 1].isIntersecting; go(); }, { rootMargin: '80px' }).observe(card.querySelector('canvas'));
    else { vis = true; go(); }
    document.addEventListener('visibilitychange', go);
  }
  const buttons = (card, sel, fn) => card.querySelectorAll(sel).forEach(b => b.addEventListener('click', () => fn(b)));
  function group(card, name, fn) {
    const bs = card.querySelectorAll(`[data-g="${name}"]`);
    bs.forEach(b => b.addEventListener('click', () => { bs.forEach(x => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); fn(b.dataset.v); }));
  }
  const DEMO = window.taikenDemo = {};   // 確かめる用: お手本を外から動かす
  function autoBtn(card, fn) {
    const b = card.querySelector('.auto');
    const run = () => { if (b.disabled) return Promise.resolve(); b.disabled = true; card.dispatchEvent(new Event('tk:wake')); return Promise.resolve().then(fn).finally(() => { b.disabled = false; }); };
    b.addEventListener('click', run); DEMO[card.id] = run;
  }
  function band(ctx, W, H) {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0d2558'); g.addColorStop(1, '#061330'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(109,182,255,.07)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x < W; x += 24) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 0; y < H; y += 24) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
  }
  // 箱の左上と右下には飾りの角（26px）がある。小さい画面では、そこに掛かる字を内側へずらす
  const TLX = s => Math.max(10 * s, 16), TLY = s => Math.max(16 * s, 27);
  function label(ctx, str, x, y, px, col, al) { ctx.fillStyle = col || 'rgba(180,198,226,.9)'; ctx.font = `${px}px ${FONT}`; ctx.textAlign = al || 'left'; ctx.fillText(str, x, y); ctx.textAlign = 'left'; }
  // 下の一行に結果を出す（同じ文なら書き直さない。読み上げが繰り返さないように）
  function sayer(out) {
    let last = '';
    return (t, c) => {
      const k = t + '|' + (c || ''); if (k === last) return; last = k; out.textContent = '';
      if (c) { const sp = document.createElement('span'); sp.className = c; sp.textContent = t; out.appendChild(sp); } else out.textContent = t;
    };
  }
  // 条件がそろうまで待つ（画面の外で止まっても、待ち続けない）
  async function until(fn, ms) { const t0 = performance.now(); while (!fn() && performance.now() - t0 < ms) await sleep(30); }
  const card = id => document.getElementById(id);

  // ---- ショットピーニング ----
  // アルメン片: 跡のついた面の割合（カバレージ）c = 1 - exp(-n/60)。反りは c に比例して頭打ちになる。
  // 止端: 深さ z の残留応力 σ0(z) = 0.55 e^(-z/0.5) + 0.1（引張）に、表面の圧縮 c·(-1.4 e^(-(z/0.22)²) + 0.35 e^(-((z-0.45)/0.18)²)) を足す
  if (card('d-peen')) (function () {
    const card = document.getElementById('d-peen'), st = stage(card, 0.62), say = sayer(card.querySelector('.out'));
    const cov = n => 1 - Math.exp(-n / 60);
    const S = { almen: { n: 0, d: [] }, toe: { n: 0, d: [] } }, BL = [];
    let mode = 'almen', down = false, px = 0, acc = 0, fire = false;
    group(card, 'g', v => { mode = v; BL.length = 0; });
    buttons(card, '[data-a="reset"]', () => { S[mode].n = 0; S[mode].d = []; BL.length = 0; });
    const cv = st.cv;
    cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (er) {} down = true; px = st.pos(e).x; });
    cv.addEventListener('pointermove', e => { if (down) px = st.pos(e).x; });
    const up = () => { down = false; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    const G = () => { const W = st.W, H = st.H; return { a0: W * 0.07, a1: W * 0.6, ay: H * 0.7, wx: W * 0.25, wy: H * 0.6, wb: W * 0.085, bh: H * 0.07, gx0: W * 0.58, gx1: W * 0.96, gy0: H * 0.2, gy1: H * 0.86 }; };
    const sig0 = z => 0.55 * Math.exp(-z / 0.5) + 0.1;
    const sig1 = (z, c) => sig0(z) + c * (-1.4 * Math.exp(-((z / 0.22) ** 2)) + 0.35 * Math.exp(-(((z - 0.45) / 0.18) ** 2)));
    loop(card, dt => {
      const { ctx, W, H } = st, s = W / 360, g = G(), A = S.almen, Tt = S.toe;
      const hA = 22 * s * cov(A.n), ys = x => { const u = (x - g.a0) / (g.a1 - g.a0); return g.ay - hA * (1 - (2 * u - 1) ** 2) - 2.5 * s; };
      const surf = x => Math.abs(x - g.wx) < g.wb ? g.wy - g.bh * (1 - ((x - g.wx) / g.wb) ** 2) : g.wy;
      const tx = g.wx + g.wb, nx = mode === 'almen' ? clamp(px, g.a0, g.a1) : tx;
      if (down || fire) {
        acc += dt * 70;
        while (acc >= 1) {
          acc -= 1;
          const x = mode === 'almen' ? clamp(px + (Math.random() + Math.random() - 1) * 14 * s, g.a0 + 2, g.a1 - 2) : tx + (Math.random() + Math.random() - 1) * 7 * s;
          BL.push({ x, y: 0.07 * H, vx: (Math.random() - 0.5) * 20 * s, vy: (240 + 60 * Math.random()) * s, hit: false, life: 1 });
        }
      }
      for (let i = BL.length - 1; i >= 0; i--) {
        const b = BL[i]; b.vy += 900 * s * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (!b.hit) {
          const yy = mode === 'almen' ? (b.x >= g.a0 && b.x <= g.a1 ? ys(b.x) : H + 50) : surf(b.x);
          if (b.y >= yy) {
            b.hit = true; b.y = yy; b.vy = -Math.abs(b.vy) * 0.25; b.vx = (Math.random() - 0.5) * 80 * s;
            if (mode === 'almen') { A.n++; if (A.d.length < 400) A.d.push((b.x - g.a0) / (g.a1 - g.a0)); } else { Tt.n++; if (Tt.d.length < 160) Tt.d.push(b.x - tx); }
          }
        } else b.life -= dt * 2.5;
        if (b.life <= 0 || b.y > H + 10) BL.splice(i, 1);
      }
      band(ctx, W, H);
      if (down || fire) { ctx.fillStyle = '#3a4456'; ctx.fillRect(nx - 5 * s, 0, 10 * s, 0.07 * H); ctx.fillStyle = '#9aa6ba'; ctx.fillRect(nx - 5 * s, 0.07 * H - 2 * s, 10 * s, 2 * s); }
      if (mode === 'almen') {
        label(ctx, 'アルメン片を横から見る（反りは拡大）', TLX(s), TLY(s), 10.5 * s);
        ctx.fillStyle = '#56627a';
        for (const x of [g.a0 + 8 * s, g.a1 - 8 * s]) { ctx.beginPath(); ctx.moveTo(x, g.ay + 2.5 * s); ctx.lineTo(x - 6 * s, g.ay + 12 * s); ctx.lineTo(x + 6 * s, g.ay + 12 * s); ctx.closePath(); ctx.fill(); }
        ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#a9b4c6'; ctx.lineWidth = 5 * s; ctx.beginPath();
        for (let i = 0; i <= 40; i++) { const x = g.a0 + (g.a1 - g.a0) * i / 40; i ? ctx.lineTo(x, ys(x) + 2.5 * s) : ctx.moveTo(x, ys(x) + 2.5 * s); } ctx.stroke();
        ctx.strokeStyle = rgb(mix([200, 210, 225], [96, 106, 124], cov(A.n))); ctx.lineWidth = 1.4 * s; ctx.beginPath();
        for (let i = 0; i <= 40; i++) { const x = g.a0 + (g.a1 - g.a0) * i / 40; i ? ctx.lineTo(x, ys(x) + 0.7 * s) : ctx.moveTo(x, ys(x) + 0.7 * s); } ctx.stroke();
        ctx.fillStyle = 'rgba(40,48,62,.6)'; for (const u of A.d) { const x = g.a0 + (g.a1 - g.a0) * u; ctx.beginPath(); ctx.arc(x, ys(x) + 0.6 * s, 1.4 * s, 0, 7); ctx.fill(); }
        if (hA > 4 * s) { const xm = (g.a0 + g.a1) / 2; ctx.strokeStyle = 'rgba(255,179,107,.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(g.a0 + 8 * s, g.ay); ctx.lineTo(g.a1 - 8 * s, g.ay); ctx.moveTo(xm, g.ay); ctx.lineTo(xm, ys(xm) + 5 * s); ctx.stroke(); label(ctx, '反り', xm + 4 * s, g.ay - 3 * s, 10 * s, '#ffb36b'); }
        const ix0 = W * 0.67, ix1 = W * 0.96, iy0 = H * 0.2, iy1 = H * 0.6, cx = n => ix0 + (ix1 - ix0) * Math.min(n, 300) / 300, cy = n => iy1 - (iy1 - iy0) * 0.88 * cov(n);
        ctx.strokeStyle = 'rgba(180,198,226,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(ix0, iy0); ctx.lineTo(ix0, iy1); ctx.lineTo(ix1, iy1); ctx.stroke();
        ctx.setLineDash([3 * s, 3 * s]); ctx.strokeStyle = 'rgba(180,198,226,.45)'; ctx.beginPath(); for (let n = 0; n <= 300; n += 6) n ? ctx.lineTo(cx(n), cy(n)) : ctx.moveTo(cx(n), cy(n)); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = '#6db6ff'; ctx.lineWidth = 2 * s; ctx.beginPath(); for (let n = 0; n <= Math.min(A.n, 300); n += 3) n ? ctx.lineTo(cx(n), cy(n)) : ctx.moveTo(cx(n), cy(n)); ctx.stroke();
        ctx.fillStyle = '#f3f7fd'; ctx.beginPath(); ctx.arc(cx(A.n), cy(A.n), 3 * s, 0, 7); ctx.fill();
        label(ctx, '反り', ix0 + 3 * s, iy0 - 4 * s, 10 * s); label(ctx, '当てた量', ix1, iy1 + 13 * s, 10 * s, null, 'right');
        if (cov(A.n) > 0.9) label(ctx, '頭打ち', ix1, cy(300) - 6 * s, 10 * s, '#ffb36b', 'right');
        const c = cov(A.n);
        if (!A.n) say('アルメン片（薄い板）を押したままにすると、小さな球が当たります');
        else say(`跡のついた面 ${Math.round(c * 100)}%。` + (c > 0.95 ? 'もう当てても、反りはほとんど増えません（飽和）' : '当てた面が凸になるように反ります'), c > 0.95 ? 'ok' : '');
      } else {
        label(ctx, '溶接部の断面', TLX(s), TLY(s), 10.5 * s);
        const c = cov(Tt.n), s0 = sig1(0, c), pl = W * 0.03, pr = W * 0.5, pb = g.wy + H * 0.2;
        ctx.fillStyle = '#7b879b'; ctx.fillRect(pl, g.wy, pr - pl, pb - g.wy);
        ctx.fillStyle = '#8f9bb0'; ctx.beginPath(); ctx.moveTo(g.wx - g.wb, g.wy); for (let i = 0; i <= 20; i++) { const x = g.wx - g.wb + 2 * g.wb * i / 20; ctx.lineTo(x, surf(x)); } ctx.lineTo(g.wx + g.wb * 0.35, pb); ctx.lineTo(g.wx - g.wb * 0.35, pb); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(30,38,52,.5)'; ctx.lineWidth = 1; ctx.stroke();
        for (const [x, v] of [[g.wx - g.wb, sig0(0)], [tx, s0]]) {
          const col = ramp(DIV, 0.5 + 0.5 * clamp(v / 0.8, -1, 1)), rg = ctx.createRadialGradient(x, g.wy, 0, x, g.wy, 11 * s);
          rg.addColorStop(0, rgb(col, 0.95)); rg.addColorStop(1, rgb(col, 0)); ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, g.wy, 11 * s, 0, 7); ctx.fill();
        }
        ctx.fillStyle = 'rgba(30,36,48,.55)'; for (const dx of Tt.d) { const x = tx + dx; ctx.beginPath(); ctx.arc(x, surf(x) + 0.5 * s, 1.3 * s, 0, 7); ctx.fill(); }
        ctx.strokeStyle = 'rgba(243,247,253,.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tx + 3 * s, g.wy - 6 * s); ctx.lineTo(tx + 16 * s, g.wy - 26 * s); ctx.stroke();
        label(ctx, '止端', tx + 18 * s, g.wy - 28 * s, 10.5 * s, '#f3f7fd');
        const zx = (g.gx0 + g.gx1) / 2, hw = (g.gx1 - g.gx0) / 2 * 0.92, sx = v => zx + v * hw, sy = z => g.gy0 + (g.gy1 - g.gy0) * z / 1.2;
        label(ctx, '止端の下の残留応力', g.gx0, g.gy0 - 22 * s, 10.5 * s);
        ctx.strokeStyle = 'rgba(180,198,226,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(g.gx0, g.gy0); ctx.lineTo(g.gx1, g.gy0); ctx.moveTo(zx, g.gy0); ctx.lineTo(zx, g.gy1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(zx, g.gy0); for (let z = 0; z <= 1.2001; z += 0.03) ctx.lineTo(sx(sig1(z, c)), sy(z)); ctx.lineTo(zx, g.gy1); ctx.closePath();
        ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(220,70,50,.35)'; ctx.fillRect(zx, g.gy0, hw + 2, g.gy1 - g.gy0); ctx.fillStyle = 'rgba(60,120,230,.45)'; ctx.fillRect(zx - hw - 2, g.gy0, hw + 2, g.gy1 - g.gy0); ctx.restore();
        ctx.setLineDash([3 * s, 3 * s]); ctx.strokeStyle = 'rgba(180,198,226,.7)'; ctx.lineWidth = 1.2 * s; ctx.beginPath(); for (let z = 0; z <= 1.2001; z += 0.03) z ? ctx.lineTo(sx(sig0(z)), sy(z)) : ctx.moveTo(sx(sig0(z)), sy(z)); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = '#f3f7fd'; ctx.lineWidth = 1.8 * s; ctx.beginPath(); for (let z = 0; z <= 1.2001; z += 0.03) z ? ctx.lineTo(sx(sig1(z, c)), sy(z)) : ctx.moveTo(sx(sig1(z, c)), sy(z)); ctx.stroke();
        label(ctx, '表面', g.gx0, g.gy0 - 5 * s, 10 * s); label(ctx, '深さ', g.gx0, g.gy1, 10 * s);
        label(ctx, '圧縮', g.gx0, g.gy1 + 13 * s, 10 * s, '#7fb2ff'); label(ctx, '引張', g.gx1, g.gy1 + 13 * s, 10 * s, '#ff9a80', 'right');
        label(ctx, '点線: 当てる前', g.gx1, g.gy0 - 5 * s, 10 * s, null, 'right');
        if (s0 > 0) say(Tt.n ? '表面はまだ引張（赤）。もう少し当てよう' : '止端の表面は引張（赤）で、疲労き裂が出やすい所です。押したままにして球を当てよう');
        else say('止端の表面が圧縮（青）に変わりました。疲労き裂ができにくく、進みにくくなります', 'ok');
      }
      ctx.fillStyle = '#d9e0ea'; for (const b of BL) { ctx.globalAlpha = b.life; ctx.beginPath(); ctx.arc(b.x, b.y, 1.9 * s, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
    });
    autoBtn(card, async () => {
      card.querySelector('[data-v="almen"]').click(); S.almen.n = 0; S.almen.d = []; BL.length = 0;
      const g = G(); fire = true;
      for (let k = 0; k <= 60; k++) { px = g.a0 + (g.a1 - g.a0) * (0.5 - 0.45 * Math.cos(k / 60 * Math.PI * 3)); await sleep(50); }
      fire = false; await sleep(900);
      card.querySelector('[data-v="toe"]').click(); S.toe.n = 0; S.toe.d = [];
      fire = true; await sleep(2200); fire = false; await sleep(900);
    });
  })();

  // ---- 凝固割れ ----
  // 溶融池の後ろ半分の形 h(d) = (1-(d/a)^q)^(1/q)（a = 1.3 + 3.4v、q = 2 - 0.97v。v は速さ 0〜1）。
  // 柱状晶は溶融池の縁に垂直に育つとして、x = x0 + ∫h'² dd、y = h(d) をたどる。中心線（y = 0.15）での結晶の角度が 55°を超えたら割れを出す
  if (card('d-crack')) (function () {
    const card = document.getElementById('d-crack'), st = stage(card, 0.56), say = sayer(card.querySelector('.out')), sl = card.querySelector('input[type=range]');
    const YE = 0.04, M = 64;
    function makeShape(v) {
      const a = 1.3 + 3.4 * v, q = 2 - 0.97 * v;
      const hp = u => -Math.pow(u, q - 1) / a * Math.pow(Math.max(1e-12, 1 - Math.pow(u, q)), 1 / q - 1);
      const ue = Math.pow(1 - Math.pow(YE, q), 1 / q), d = [], h = [], G = [], P = [];
      let g = 0, pd = 0, ph = 0;
      for (let k = 0; k <= M; k++) {
        const t = k / M, u = ue * (1 - (1 - t) * (1 - t)), dd = a * u, h2 = hp(u) ** 2;
        if (k) g += 0.5 * (h2 + ph) * (dd - pd);
        d.push(dd); h.push(Math.pow(Math.max(0, 1 - Math.pow(u, q)), 1 / q)); G.push(g); P.push(dd + g); pd = dd; ph = h2;
      }
      const hl = Math.abs(hp(ue)), de = d[M] + YE / hl;
      d.push(de); h.push(0); G.push(g + hl * YE); P.push(de + g + hl * YE);
      const uc = Math.pow(1 - Math.pow(0.15, q), 1 / q), th = Math.atan(1 / Math.abs(hp(uc))) * 180 / Math.PI;
      return { a, d, h, G, P, th };
    }
    let v = sl.value / 100, SH = makeShape(v), Xc = 0, nextSeed = 0, grains = [], crack = [], cur = null;
    const R = rnd(10), sp = () => 5 * st.W / 360, Bp = () => 0.17 * st.H, Xs = () => 0.75 * st.W;
    function seed(x0) { for (const sg of [1, -1]) grains.push({ x0, sg, S: SH, c: `hsl(${(205 + 30 * R()) | 0},${(10 + 14 * R()) | 0}%,${(46 + 28 * R()) | 0}%)` }); }
    function prefill() { grains = []; crack = []; cur = null; const B = Bp(); for (let x = Xc - Xs() - (SH.G[SH.G.length - 1] + 1) * B; x <= Xc; x += sp()) seed(x); nextSeed = Xc + sp(); }
    st.onfit = prefill; prefill();
    const setV = val => { sl.value = val; v = val / 100; SH = makeShape(v); };
    sl.addEventListener('input', () => setV(+sl.value));
    loop(card, dt => {
      const { ctx, W, H } = st, s = W / 360, B = Bp(), xs = Xs(), yc = H * 0.5, f = 0.75;
      Xc += (22 + 70 * v) * s * dt;
      while (nextSeed <= Xc) { seed(nextSeed); nextSeed += sp(); }
      grains = grains.filter(gr => gr.x0 + gr.S.G[gr.S.G.length - 1] * B - Xc + xs > -8);
      if (SH.th > 55) { const xt = Xc - SH.a * B; if (!cur) { cur = []; crack.push(cur); } if (!cur.length || xt - cur[cur.length - 1][0] > 2 * s) cur.push([xt, (R() - 0.5) * 2.4 * s]); } else cur = null;
      crack = crack.filter(pl => pl.length && pl[pl.length - 1][0] - Xc + xs > -10);
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#56627a'); bg.addColorStop(1, '#3f4a60'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,.04)'; ctx.lineWidth = 1; ctx.beginPath(); for (let y = 3; y < H; y += 5) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
      ctx.fillStyle = '#8490a3'; ctx.fillRect(0, yc - B, xs, 2 * B);
      ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.lineWidth = sp() * 1.25;
      for (const gr of grains) {
        const S = gr.S, pr = (Xc - gr.x0) / B, n = S.P.length, ox = gr.x0 - Xc + xs;
        if (pr <= 0) continue;
        ctx.strokeStyle = gr.c; ctx.beginPath(); ctx.moveTo(ox, yc - gr.sg * B);
        let k = 1;
        for (; k < n && S.P[k] <= pr; k++) ctx.lineTo(ox + S.G[k] * B, yc - gr.sg * S.h[k] * B);
        if (k < n) { const fr = (pr - S.P[k - 1]) / (S.P[k] - S.P[k - 1]); ctx.lineTo(ox + (S.G[k - 1] + (S.G[k] - S.G[k - 1]) * fr) * B, yc - gr.sg * (S.h[k - 1] + (S.h[k] - S.h[k - 1]) * fr) * B); }
        ctx.stroke();
      }
      ctx.strokeStyle = '#141922'; ctx.lineWidth = 1.8 * s; ctx.lineJoin = 'miter';
      for (const pl of crack) { ctx.beginPath(); pl.forEach((p, i) => { const x = p[0] - Xc + xs; i ? ctx.lineTo(x, yc + p[1]) : ctx.moveTo(x, yc + p[1]); }); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(xs, yc - B);
      for (let k = 0; k <= M; k++) ctx.lineTo(xs - SH.d[k] * B, yc - SH.h[k] * B);
      ctx.lineTo(xs - SH.a * B, yc);
      for (let k = M; k >= 0; k--) ctx.lineTo(xs - SH.d[k] * B, yc + SH.h[k] * B);
      for (let i = 0; i <= 24; i++) { const ph = -Math.PI / 2 + Math.PI * i / 24; ctx.lineTo(xs + f * B * Math.cos(ph), yc - B * Math.sin(ph)); }
      ctx.closePath();
      const pg = ctx.createLinearGradient(xs - SH.a * B, 0, xs + f * B, 0); pg.addColorStop(0, '#ff7a2a'); pg.addColorStop(0.55, '#ffc861'); pg.addColorStop(1, '#fff3d0');
      ctx.fillStyle = pg; ctx.fill(); ctx.strokeStyle = 'rgba(255,240,200,.9)'; ctx.lineWidth = 1.2 * s; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; const ag = ctx.createRadialGradient(xs + 0.2 * B, yc, 0, xs + 0.2 * B, yc, 1.3 * B);
      ag.addColorStop(0, 'rgba(255,255,255,.95)'); ag.addColorStop(0.3, 'rgba(200,225,255,.45)'); ag.addColorStop(1, 'rgba(120,170,255,0)'); ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(xs + 0.2 * B, yc, 1.3 * B, 0, 7); ctx.fill(); ctx.restore();
      label(ctx, '溶接の向き →', W - 8 * s, 16 * s, 11 * s, '#f3f7fd', 'right');
      label(ctx, '上から見たビード', TLX(s), TLY(s), 11 * s, '#f3f7fd');
      label(ctx, '溶融池', xs - SH.a * B * 0.45, yc - B - 6 * s, 10.5 * s, '#ffd9a0', 'center');
      label(ctx, '柱状晶', 8 * s, yc + B + 14 * s, 10.5 * s, '#e0e6ef');
      const th = Math.round(SH.th);
      if (SH.th > 55) say(`中心線で結晶がぶつかる角度 ${th}°。正面からぶつかり、中心線に割れが出やすくなります`, 'ng');
      else if (SH.th < 30) say(`中心線で結晶がぶつかる角度 ${th}°。結晶が溶接の向きへ曲がって育ち、割れにくい形です`);
      else say(`中心線で結晶がぶつかる角度 ${th}°。速くすると、もっと正面からぶつかります`);
    });
    autoBtn(card, async () => { for (let k = 0; k <= 40; k++) { setV(15 + 85 * k / 40); await sleep(100); } await sleep(1800); });
  })();

  // ---- 摩擦攪拌接合（FSW）の材料の流れ ----
  // 工具から見た、回る円柱（半径 1）のまわりの理想的な流れ: u = -U + U(x²-y²)/r⁴ - Ωy/r²、v = 2Uxy/r⁴ + Ωx/r²。
  // U = 送りの速さ、Ω = 回転。回転と送りの比 K = Ω / 2U が 0.8 より小さいと、前進側の後ろに空洞（トンネル欠陥）を出す（傾向の目安）
  if (card('d-fsw')) (function () {
    const card = document.getElementById('d-fsw'), st = stage(card, 0.56), say = sayer(card.querySelector('.out'));
    const [rot, feed] = card.querySelectorAll('input[type=range]');
    const NP = 650, XR = 4.6, YR = 2.6, P = [], R = rnd(13);
    const COL = [[120, 185, 255], [70, 130, 225], [255, 190, 100], [225, 135, 60]];
    let U = 1, Om = 1, tt = 0;
    const vel = (x, y) => { const r2 = x * x + y * y, r4 = r2 * r2; return [-U + U * (x * x - y * y) / r4 - Om * y / r2, 2 * U * x * y / r4 + Om * x / r2]; };
    function spawn(p, init) {
      for (let k = 0; k < 20; k++) { p.x = init ? (R() * 2 - 1) * XR : XR + R() * 0.4; p.y = (R() * 2 - 1) * YR; if (p.x * p.x + p.y * p.y > 1.1) break; }
      p.ci = (p.y > 0 ? 0 : 2) + (Math.floor(Math.abs(p.y) / 0.45) % 2); p.vx = -U; p.vy = 0;
    }
    for (let i = 0; i < NP; i++) { const p = {}; spawn(p, true); P.push(p); }
    loop(card, dt => {
      U = 0.4 + 1.1 * feed.value / 100; Om = 0.5 + 4.5 * rot.value / 100;
      const K = Om / (2 * U), h0 = dt * 0.55; tt += dt;
      for (const p of P) {
        const n = p.x * p.x + p.y * p.y < 2.6 ? 3 : 1, h = h0 / n;
        for (let k = 0; k < n; k++) { const a = vel(p.x, p.y), b = vel(p.x + 0.5 * h * a[0], p.y + 0.5 * h * a[1]); p.x += h * b[0]; p.y += h * b[1]; p.vx = b[0]; p.vy = b[1]; }
        const rr = p.x * p.x + p.y * p.y; if (rr < 1.0404) { const f = 1.02 / Math.sqrt(rr); p.x *= f; p.y *= f; }
        if (p.x < -XR - 0.3 || p.x > XR + 1 || Math.abs(p.y) > YR + 0.4) spawn(p, false);
      }
      const { ctx, W, H } = st, s = W / 360, sc = W / (2 * XR), cx = W / 2, cy = H / 2, SX = x => cx + x * sc, SY = y => cy - y * sc;
      ctx.fillStyle = '#0a1733'; ctx.fillRect(0, 0, W, H);
      ctx.setLineDash([4 * s, 4 * s]); ctx.strokeStyle = 'rgba(243,247,253,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(SX(2.1), cy); ctx.lineTo(W, cy); ctx.stroke();
      ctx.strokeStyle = 'rgba(243,247,253,.3)'; ctx.beginPath(); ctx.arc(cx, cy, 2 * sc, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.lineCap = 'round'; ctx.lineWidth = 1.7 * s; const mm = 12 * s;
      for (let ci = 0; ci < 4; ci++) {
        ctx.strokeStyle = rgb(COL[ci], 0.9); ctx.beginPath();
        for (const p of P) {
          if (p.ci !== ci) continue;
          const x = SX(p.x), y = SY(p.y); let dx = p.vx * sc * 0.09, dy = -p.vy * sc * 0.09; const m = Math.hypot(dx, dy);
          if (m > mm) { dx *= mm / m; dy *= mm / m; }
          ctx.moveTo(x, y); ctx.lineTo(x - dx, y - dy);
        }
        ctx.stroke();
      }
      const pg = ctx.createRadialGradient(cx - 0.3 * sc, cy - 0.3 * sc, 0, cx, cy, sc); pg.addColorStop(0, '#e6ebf3'); pg.addColorStop(1, '#6d7a90');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(cx, cy, sc, 0, 7); ctx.fill();
      const a0 = -tt * Om * 0.55; ctx.strokeStyle = 'rgba(40,52,72,.7)'; ctx.lineWidth = 1.4 * s; ctx.beginPath();
      for (let k = 0; k < 3; k++) { const a = a0 + k * 2.094; ctx.moveTo(cx + Math.cos(a) * 0.25 * sc, cy + Math.sin(a) * 0.25 * sc); ctx.lineTo(cx + Math.cos(a) * 0.85 * sc, cy + Math.sin(a) * 0.85 * sc); }
      ctx.stroke();
      const ea = -2.0, ex = cx + Math.cos(ea) * 1.3 * sc, ey = cy + Math.sin(ea) * 1.3 * sc, tx = Math.sin(ea), ty = -Math.cos(ea);
      ctx.strokeStyle = 'rgba(243,247,253,.8)'; ctx.lineWidth = 1.5 * s; ctx.beginPath(); ctx.arc(cx, cy, 1.3 * sc, -0.4, ea, true); ctx.stroke();
      ctx.fillStyle = 'rgba(243,247,253,.8)'; ctx.beginPath(); ctx.moveTo(ex + tx * 6 * s, ey + ty * 6 * s); ctx.lineTo(ex - ty * 4 * s, ey + tx * 4 * s); ctx.lineTo(ex + ty * 4 * s, ey - tx * 4 * s); ctx.closePath(); ctx.fill();
      if (K < 0.8) {
        const z = clamp((0.8 - K) / 0.5, 0.3, 1), vx = SX(-1.3), vy = SY(-0.78);
        ctx.fillStyle = 'rgba(0,0,0,.88)'; ctx.beginPath(); ctx.ellipse(vx, vy, 0.62 * sc * z, 0.26 * sc * z, -0.3, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(255,179,107,.9)'; ctx.lineWidth = 1; ctx.stroke();
        label(ctx, '空洞', vx - 0.95 * sc, vy + 0.7 * sc, 11 * s, '#ffb36b', 'center');
      }
      label(ctx, '後退側', TLX(s), TLY(s), 11 * s, '#9fd0ff'); label(ctx, '前進側', 8 * s, H - 8 * s, 11 * s, '#ffc98a');
      label(ctx, '工具の進む向き →', W - 8 * s, 16 * s, 11 * s, '#f3f7fd', 'right');
      label(ctx, '上から見る。点線の円は工具の肩', W - Math.max(8 * s, 40), H - 8 * s, 10 * s, 'rgba(180,198,226,.8)', 'right');
      const kt = K.toFixed(1);
      if (K < 0.8) say(`回転と送りの比（目安） ${kt}。材料が回り込みきれず、前進側の後ろに空洞が出やすくなります`, 'ng');
      else say(`回転と送りの比（目安） ${kt}。材料が工具のまわりを回り込み、すき間が埋まります`);
    });
    autoBtn(card, async () => {
      rot.value = 70; feed.value = 35; await sleep(1800);
      for (let k = 0; k <= 30; k++) { rot.value = 70 - 50 * k / 30; feed.value = 35 + 60 * k / 30; await sleep(60); }
      await sleep(2000);
    });
  })();

  // ---- デジタルツイン ----
  // 板の形 = 一様 + 皿形 (x²+y²-0.667) + 鞍形 (x²-y²) + ねじれ (xy) の重ね合わせ。
  // センサーで測った数点に合う係数を、最小二乗 (AᵀA + λI) c = Aᵀb（λ = 0.001）で求め、板全体の形を推定する
  if (card('d-twin')) (function () {
    const card = document.getElementById('d-twin'), st = stage(card, 0.56), say = sayer(card.querySelector('.out'));
    const PHI = [() => 1, (x, y) => x * x + y * y - 0.667, (x, y) => x * x - y * y, (x, y) => x * y];
    const wv = (c, x, y) => c[0] + c[1] * (x * x + y * y - 0.667) + c[2] * (x * x - y * y) + c[3] * x * y;
    const NG = 40, offT = document.createElement('canvas'), offE = document.createElement('canvas');
    offT.width = offT.height = offE.width = offE.height = NG;
    let C, mx = 1, est = null, sens = [], show = false, msg = '', ver = 0, drawn = -1, errV = 0;
    function newPlate(rf) {
      const pm = () => rf() < 0.5 ? -1 : 1;
      // 最初の板は、センサーを一列に並べたときに、ねじれを見落とすのが分かる形にしておく
      C = rf ? [(rf() - 0.5) * 0.6, pm() * (0.3 + 0.5 * rf()), pm() * (0.2 + 0.5 * rf()), pm() * (0.5 + 0.5 * rf())] : [-0.4, 0.45, -0.25, 0.85];
      mx = 0; for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) mx = Math.max(mx, Math.abs(wv(C, (i + 0.5) / NG * 2 - 1, 1 - (j + 0.5) / NG * 2)));
      est = null; sens = []; show = false; msg = ''; ver++;
    }
    newPlate(null);
    function paint(cv, c) {
      const x = cv.getContext('2d'), im = x.createImageData(NG, NG), D = im.data;
      for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
        const w = wv(c, (i + 0.5) / NG * 2 - 1, 1 - (j + 0.5) / NG * 2), t = Math.round(clamp(w / mx, -1, 1) * 5) / 5, col = ramp(DIV, 0.5 + 0.5 * t), k = 4 * (j * NG + i);
        D[k] = col[0]; D[k + 1] = col[1]; D[k + 2] = col[2]; D[k + 3] = 255;
      }
      x.putImageData(im, 0, 0);
    }
    function solve(A, b) {
      const n = b.length;
      for (let i = 0; i < n; i++) {
        let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
        [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
        for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
      }
      const x = new Array(n).fill(0);
      for (let i = n - 1; i >= 0; i--) { let t = b[i]; for (let c = i + 1; c < n; c++) t -= A[i][c] * x[c]; x[i] = t / A[i][i]; }
      return x;
    }
    function estimate() {
      if (sens.length < 4) { msg = 'センサーを4つ以上置いてください'; return; }
      const A = [0, 1, 2, 3].map(i => [0, 1, 2, 3].map(j => i === j ? 1e-3 : 0)), b = [0, 0, 0, 0];
      for (const q of sens) { const f = PHI.map(p => p(q.x, q.y)), m = wv(C, q.x, q.y); for (let i = 0; i < 4; i++) { b[i] += f[i] * m; for (let j = 0; j < 4; j++) A[i][j] += f[i] * f[j]; } }
      est = solve(A, b); msg = '';
      let e = 0, t = 0;
      for (let j = 0; j <= 20; j++) for (let i = 0; i <= 20; i++) { const x = i / 10 - 1, y = j / 10 - 1, a = wv(C, x, y), d = a - wv(est, x, y); e += d * d; t += a * a; }
      errV = Math.sqrt(e / t);
    }
    const geo = () => { const W = st.W, H = st.H, P = Math.min(0.42 * W, 0.74 * H); return { P, py: (H - P) / 2 + 4, lx: 0.05 * W, rx: 0.95 * W - P }; };
    st.cv.addEventListener('pointerdown', e => {
      const p = st.pos(e), g = geo();
      if (p.x < g.lx || p.x > g.lx + g.P || p.y < g.py || p.y > g.py + g.P) return;
      const x = (p.x - g.lx) / g.P * 2 - 1, y = 1 - (p.y - g.py) / g.P * 2, i = sens.findIndex(q => Math.hypot(q.x - x, q.y - y) < 0.13);
      if (i >= 0) sens.splice(i, 1); else if (sens.length < 5) sens.push({ x, y }); else { msg = 'センサーは5つまでです。押すと外せます'; return; }
      msg = ''; est = null; show = false; ver++;
    });
    buttons(card, '[data-a="est"]', () => { estimate(); ver++; });
    buttons(card, '[data-a="show"]', () => { show = true; ver++; });
    buttons(card, '[data-a="clear"]', () => { sens = []; est = null; show = false; msg = ''; ver++; });
    buttons(card, '[data-a="new"]', () => newPlate(Math.random));
    loop(card, () => {
      const { ctx, W, H } = st, s = W / 360, g = geo();
      if (drawn !== ver) { paint(offT, C); if (est) paint(offE, est); drawn = ver; }
      band(ctx, W, H);
      label(ctx, '本物の板（形は見えない）', g.lx, g.py - 7 * s, 11 * s);
      label(ctx, '計算で推定した形', g.rx, g.py - 7 * s, 11 * s);
      ctx.imageSmoothingEnabled = true;
      if (show) ctx.drawImage(offT, g.lx, g.py, g.P, g.P);
      else { ctx.fillStyle = '#5b677d'; ctx.fillRect(g.lx, g.py, g.P, g.P); label(ctx, '?', g.lx + g.P / 2, g.py + g.P / 2 + 14 * s, 40 * s, 'rgba(255,255,255,.18)', 'center'); }
      if (est) ctx.drawImage(offE, g.rx, g.py, g.P, g.P);
      else { ctx.fillStyle = 'rgba(4,11,29,.6)'; ctx.fillRect(g.rx, g.py, g.P, g.P); label(ctx, '推定した形が', g.rx + g.P / 2, g.py + g.P / 2 - 4 * s, 11 * s, 'rgba(180,198,226,.7)', 'center'); label(ctx, 'ここに出ます', g.rx + g.P / 2, g.py + g.P / 2 + 12 * s, 11 * s, 'rgba(180,198,226,.7)', 'center'); }
      ctx.strokeStyle = 'rgba(109,182,255,.5)'; ctx.lineWidth = 1; ctx.strokeRect(g.lx + 0.5, g.py + 0.5, g.P, g.P); ctx.strokeRect(g.rx + 0.5, g.py + 0.5, g.P, g.P);
      for (const q of sens) for (const [ox, a] of [[g.lx, 1], [g.rx, 0.45]]) {
        const x = ox + (q.x + 1) / 2 * g.P, y = g.py + (1 - q.y) / 2 * g.P;
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(x, y, 4.2 * s, 0, 7); ctx.fill(); ctx.strokeStyle = `rgba(6,19,48,${a})`; ctx.lineWidth = 1.6 * s; ctx.stroke();
      }
      label(ctx, '色: 青は低い、赤は高い。白い点がセンサー', W / 2, H - 5 * s, 10 * s, 'rgba(180,198,226,.75)', 'center');
      if (msg) say(msg, 'ng');
      else if (est && show) say(`推定の外れ ${Math.round(errV * 100)}%。` + (errV > 0.25 ? '置き場所が悪く、形を当てきれません' : 'よく当たっています'), errV > 0.25 ? 'ng' : 'ok');
      else if (est) say('推定しました。「答え合わせ」で、本当の形と比べられます');
      else say(`センサー ${sens.length}/5。左の板を押して置き、4つ以上で「推定する」`);
    });
    autoBtn(card, async () => {
      const place = async L => { sens = []; est = null; show = false; msg = ''; ver++; await sleep(300); for (const p of L) { sens.push({ x: p[0], y: p[1] }); ver++; await sleep(260); } estimate(); ver++; await sleep(700); show = true; ver++; };
      await place([[-0.8, 0], [-0.3, 0], [0.3, 0], [0.8, 0]]); await sleep(2000);
      await place([[-0.8, -0.6], [0.7, -0.8], [0.8, 0.5], [-0.5, 0.8], [0.1, 0.1]]); await sleep(1600);
    });
  })();

  // ---- 金属AM（壁を積む） ----
  // 壁にたまった熱 T（0〜1）が高いほど、積んだ層は低く（高さ 1 - 0.45T）広く（幅 1 + 0.7T）なり、端がだれる。
  // 1層ごとに T += 0.3、冷める速さは e^(-dt/4)（「待つ」の間は12倍）。台の板の反りは、積んだ高さの 0.12 倍で描く
  if (card('d-am')) (function () {
    const card = document.getElementById('d-am'), st = stage(card, 0.62), say = sayer(card.querySelector('.out'));
    const MAXL = 12, NS = 48;
    let layers = [], T = 0, now = 0, dep = null, waitT = 0, msg = '';
    function add(fast) {
      if (dep) return;
      if (layers.length >= MAXL) { msg = 'これ以上は積めません。「最初から」で戻せます'; return; }
      const Tn = clamp(T, 0, 1); dep = { h: 1 - 0.45 * Tn, w: 1 + 0.7 * Tn, sl: Tn, p: 0, dur: fast ? 0.55 : 0.9, t: now }; msg = '';
    }
    buttons(card, '[data-a="add"]', () => add(false));
    buttons(card, '[data-a="wait"]', () => { waitT = 0.7; });
    buttons(card, '[data-a="reset"]', () => { layers = []; T = 0; dep = null; msg = ''; });
    // 新しい層ほど熱い。壁にたまった熱は、上の層ほど強く光らせる
    const colOf = (L, i, n) => { const heat = Math.max(clamp(1 - (now - L.t - L.dur) / 1.6, 0, 1), 0.6 * clamp(T, 0, 1) * Math.exp(-(n - 1 - i) / 3)); return heat > 0.02 ? rgb(mix([125, 136, 156], ramp(BEAD, 0.3 + 0.7 * heat), Math.min(1, heat * 1.6))) : '#7d889c'; };
    loop(card, dt => {
      now += dt; const k = waitT > 0 ? 12 : 1; if (waitT > 0) waitT -= dt; T *= Math.exp(-dt * k / 4);
      if (dep) { dep.p += dt / dep.dur; if (dep.p >= 1) { dep.p = 1; layers.push(dep); T += 0.3; dep = null; } }
      const { ctx, W, H } = st, s = W / 360;
      const p0 = 0.04 * W, p1 = 0.68 * W, pc = (p0 + p1) / 2, ph = p1 - p0, yp = 0.84 * H, w0 = 0.12 * W, w1 = 0.6 * W, Lw = w1 - w0, h0 = 10 * s;
      const all = dep ? layers.concat([dep]) : layers;
      let Ht = 0; for (const L of layers) Ht += L.h * h0;
      const de = 0.12 * Ht, ypl = x => yp - de * ((x - pc) / (ph / 2)) ** 2;
      const prof = (L, x) => { const d = Math.min(x - w0, w1 - x) / (0.16 * Lw); return 1 - 0.75 * L.sl * (d < 1 ? (1 - d) * (1 - d) : 0); };
      band(ctx, W, H);
      label(ctx, '横から見た壁（台の板の反りは拡大）', TLX(s), TLY(s) + 2 * s, 11 * s);
      ctx.fillStyle = '#7b879b'; ctx.beginPath();
      for (let i = 0; i <= 40; i++) { const x = p0 + ph * i / 40; i ? ctx.lineTo(x, ypl(x)) : ctx.moveTo(x, ypl(x)); }
      for (let i = 40; i >= 0; i--) { const x = p0 + ph * i / 40; ctx.lineTo(x, ypl(x) + 8 * s); }
      ctx.closePath(); ctx.fill();
      label(ctx, '台の板', p0, yp + 22 * s, 10 * s);
      const base = new Float64Array(NS + 1); for (let i = 0; i <= NS; i++) base[i] = ypl(w0 + Lw * i / NS);
      const top = new Float64Array(NS + 1);
      for (let li = 0; li < all.length; li++) {
        const L = all[li];
        for (let i = 0; i <= NS; i++) top[i] = base[i] - L.h * h0 * prof(L, w0 + Lw * i / NS);
        const im = L === dep ? Math.max(1, Math.floor(NS * L.p)) : NS;
        ctx.fillStyle = colOf(L, li, all.length); ctx.beginPath();
        for (let i = 0; i <= im; i++) { const x = w0 + Lw * i / NS; i ? ctx.lineTo(x, top[i]) : ctx.moveTo(x, top[i]); }
        for (let i = im; i >= 0; i--) ctx.lineTo(w0 + Lw * i / NS, base[i]);
        ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(20,28,42,.45)'; ctx.lineWidth = 0.8; ctx.stroke();
        if (L === dep) {
          const tx = w0 + Lw * L.p, ty = top[Math.min(NS, im)] - 2 * s;
          ctx.fillStyle = '#3a4456'; ctx.fillRect(tx - 5 * s, ty - 40 * s, 10 * s, 28 * s);
          ctx.beginPath(); ctx.moveTo(tx - 5 * s, ty - 12 * s); ctx.lineTo(tx - 2 * s, ty - 4 * s); ctx.lineTo(tx + 2 * s, ty - 4 * s); ctx.lineTo(tx + 5 * s, ty - 12 * s); ctx.closePath(); ctx.fill();
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; const r = ctx.createRadialGradient(tx, ty, 0, tx, ty, 18 * s); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(0.3, 'rgba(255,200,120,.6)'); r.addColorStop(1, 'rgba(255,120,40,0)'); ctx.fillStyle = r; ctx.beginPath(); ctx.arc(tx, ty, 18 * s, 0, 7); ctx.fill(); ctx.restore();
        } else base.set(top);
      }
      const ix0 = 0.73 * W, ix1 = 0.97 * W, iy0 = 0.1 * H, iy1 = 0.84 * H, icx = (ix0 + ix1) / 2;
      ctx.fillStyle = 'rgba(4,11,29,.55)'; ctx.fillRect(ix0, iy0, ix1 - ix0, iy1 - iy0); ctx.strokeStyle = 'rgba(109,182,255,.45)'; ctx.lineWidth = 1; ctx.strokeRect(ix0 + 0.5, iy0 + 0.5, ix1 - ix0, iy1 - iy0);
      label(ctx, '断面', ix0 + 6 * s, iy0 + 15 * s, 10.5 * s);
      ctx.fillStyle = '#7b879b'; ctx.fillRect(ix0 + 8 * s, iy1 - 12 * s, ix1 - ix0 - 16 * s, 6 * s);
      let yb = iy1 - 12 * s; const iw = 12 * s, ih = 9 * s;
      for (let li = 0; li < all.length; li++) { const L = all[li], hh = L.h * ih * (L === dep ? L.p : 1), ww = L.w * iw; ctx.fillStyle = colOf(L, li, all.length); ctx.beginPath(); ctx.ellipse(icx, yb - hh / 2, ww, hh * 0.62, 0, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(20,28,42,.45)'; ctx.lineWidth = 0.8; ctx.stroke(); yb -= hh; }
      const Tn = clamp(T, 0, 1), last = layers[layers.length - 1], stt = Tn > 0.6 ? '壁はとても熱い' : Tn > 0.3 ? '壁は熱い' : '壁は冷めている';
      if (msg) say(msg, 'ng');
      else if (!last && !dep) say('「1層積む」で、台の板の上に1層ずつ積みます');
      else say(`層 ${layers.length}。${stt}。` + (last ? `最後の層は、高さ ${last.h.toFixed(2)} 倍、幅 ${last.w.toFixed(2)} 倍（冷めた壁に積んだときを1）` : ''), Tn > 0.6 ? 'ng' : '');
    });
    autoBtn(card, async () => {
      layers = []; T = 0; dep = null; msg = '';
      for (let k = 0; k < 3; k++) { add(true); await until(() => !dep, 3000); waitT = 0.7; await sleep(750); }
      for (let k = 0; k < 6; k++) { add(true); await until(() => !dep, 3000); }
      await sleep(1200);
    });
  })();
})();
