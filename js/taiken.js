/* 体験のページ（taiken-*.html）の計算と描画。ページにある体験の箱（id="d-…"）だけを動かす。
   どれも考え方を示す簡易デモで、研究室の解析コードそのものではない。数式は各体験の頭に書いた。
   線状加熱と同じく、どの体験も描く面の好きな所を押して（押したまま動かして）操作する。お題の出来は、左上に 100 点満点で大きく出す。 */
(function () {
  'use strict';
  if (!document.querySelector('.tk[id^="d-"]') || !HTMLCanvasElement.prototype.getContext) return;
  document.documentElement.classList.add('js-tk');   // 動く環境でだけ操作のボタンを出す
  const FONT = '"Noto Sans JP","游ゴシック",YuGothic,"メイリオ",Meiryo,sans-serif';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pct = v => Math.round(v * 100);
  // 点数（0〜100）。四捨五入するが、合格（pass）に届かない間は、合格の点に見せない
  const pts = (v, pass) => { const p = Math.round(v * 100), q = Math.round(pass * 100); return v < pass - 1e-9 && p >= q ? q - 1 : p; };
  // 色の段階。BEAD = 溶けた金属（冷えた灰 → 赤 → 橙 → 白）、DIV = 圧縮（青）と引張（赤）、SEQ = たわみ（暗い青 → 明るい水色）
  const BEAD = [[0, [150, 158, 172]], [0.12, [120, 60, 45]], [0.3, [200, 45, 20]], [0.55, [255, 120, 30]], [0.8, [255, 205, 100]], [1, [255, 250, 230]]];
  const DIV = [[0, [40, 90, 200]], [0.5, [235, 240, 248]], [1, [220, 70, 50]]];
  const SEQ = [[0, [22, 38, 72]], [0.45, [44, 104, 196]], [0.8, [118, 186, 248]], [1, [222, 244, 255]]];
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
  // 向き a を b へ、近い回り方で k の割合だけ近づける
  const turn = (a, b, k) => a + ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * k;

  // 描く面。幅に合わせ、高さは幅 × aspect + room。s = 幅 / 360 を、線の太さや字の大きさの物差しにする
  function stage(card, aspect, room = 0) {
    const cv = card.querySelector('canvas'), ctx = cv.getContext('2d');
    const st = { cv, ctx, W: 0, H: 0, onfit: null };
    const fit = () => {
      const w = Math.round(cv.parentNode.clientWidth) || 320, h = Math.round(w * aspect) + room, d = Math.min(2, window.devicePixelRatio || 1);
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
  // 左上の点数。p が null の間は、点数の出し方（hint）を小さく書く。ok = 合格
  function scorer(st, hint = 'お題を選ぶと点数が出ます') {
    const el = document.createElement('p'); let last = ''; st.cv.parentNode.appendChild(el);
    const mark = (p, ok) => {
      const k = p === null ? hint : `<b>${p}</b>点` + (ok ? '<span>合格</span>' : ''); if (k === last) return; last = k;
      el.className = 'tk__score' + (p === null ? ' is-hint' : ok ? ' is-ok' : ''); el.innerHTML = k;
    };
    mark(null); return mark;
  }
  // 画面に見えている間だけ動かす（裏のタブでも止める）。
  // 「動きを止める」の間は勝手には動かさず、操作している間とその後2.5秒、お手本と試験（busy）の間だけ動かす（ほかの時は止めた絵を1枚描いて待つ）
  const calm = () => !!(window.shibaMotion && window.shibaMotion.calm());
  function loop(card, step, busy) {
    let vis = false, raf = 0, last = 0, poke = -1e9, down = false;
    const auto = card.querySelector('.auto'), active = t => !calm() || down || t - poke < 2500 || (auto && auto.disabled) || (busy && busy());
    const tick = t => {
      raf = 0; if (!vis || document.hidden) return;
      if (!active(t)) { step(0, 0); last = 0; return; }
      // dt = 計算を進める時間（0.05 秒で打ち切る）、raw = 本当にたった時間（押した所の速さと時計に使う。描画が詰まっても速さを読み違えない）
      const raw = last ? Math.min(0.5, (t - last) / 1000) : 1 / 60, dt = Math.min(0.05, raw); last = t; step(dt, raw); raf = requestAnimationFrame(tick);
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
  // 確かめる用: お手本を外から動かす（taikenDemo）、いまの状態を読む（taikenState）
  const DEMO = window.taikenDemo = {}, STATE = window.taikenState = {};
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
  // 何の絵かの一言。左上は点数の場所なので、左下に書く（right なら右下。右下の飾りの角 26px は避ける）
  function caption(ctx, st, str, right) { const s = st.W / 360, m = Math.max(10 * s, 16); label(ctx, str, right ? st.W - 40 : m, st.H - Math.max(8 * s, 7), 10.5 * s, 'rgba(230,238,250,.9)', right ? 'right' : 'left'); }
  function label(ctx, str, x, y, px, col, al) { ctx.fillStyle = col || 'rgba(180,198,226,.9)'; ctx.font = `${Math.max(px, 10)}px ${FONT}`; ctx.textAlign = al || 'left'; ctx.fillText(str, x, y); ctx.textAlign = 'left'; }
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
  // 描く面で押す・動かす・離す（指でもマウスでも）。押している間は面の外へ出ても追う。マウスは押していなくても move を呼ぶ（2つ目が true）
  function drag(st, h) {
    const cv = st.cv; let id = null;
    cv.addEventListener('pointerdown', e => {
      if (id !== null) return;
      id = e.pointerId; try { cv.setPointerCapture(id); } catch (er) { /* 取れなくても、面の中では追える */ }
      e.preventDefault(); if (h.down) h.down(st.pos(e));
    });
    cv.addEventListener('pointermove', e => {
      if (e.pointerId === id) { if (h.move) h.move(st.pos(e), false); }
      else if (id === null && e.pointerType === 'mouse' && h.move) h.move(st.pos(e), true);
    });
    const end = e => { if (e.pointerId !== id) return; id = null; if (h.up) h.up(st.pos(e), e.pointerType); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('pointerleave', e => { if (id === null && e.pointerType === 'mouse' && h.leave) h.leave(); });
  }
  // 点 p を (gx, gy) へ、1秒に vmax まで近づける。動いた長さを返す
  function follow(p, gx, gy, vmax, dt) { const dx = gx - p.x, dy = gy - p.y, d = Math.hypot(dx, dy), m = Math.min(d, vmax * dt); if (d > 1e-9) { p.x += dx / d * m; p.y += dy / d * m; } return m; }
  // 決まった道を、決まった時間で動かす（お手本用）。f(割合) が押している所を返す
  async function glide(sec, f) { const t0 = performance.now(); for (;;) { const u = Math.min(1, (performance.now() - t0) / (sec * 1000)); f(u); if (u >= 1) break; await sleep(16); } }

  // ---- ショットピーニング ----
  // 板を曲げる: 板を長さの方向に 96 に区切り、上と下の面それぞれに当たった量 n から、跡のついた割合 c = 1 - exp(-n/30)。
  // 当てた面は伸びるので、曲率 κ = κ0 - (c上 - c下)（上の面に当てると山形。κ0 は「まっすぐに直す」の最初の曲がり）。
  // 両端を支えた板として κ を2回積分して形 w を出す（長さを1とする）。一致 = 1 - |w - お題| / |お題|（「まっすぐに直す」は 1 - |w| / |最初の w|）。
  // 溶接の止端: 表面の応力 σ = σ0 - 1.5c。σ0 は、どこでも 0.2 の引張に、4つの止端で 0.8 の引張の山を足したもの。
  // 疲労試験では、σ が正の止端から 10^(7 - 3σ) 回でき裂が出るとする。球は 640 個まで
  if (card('d-peen')) (function () {
    const card = document.getElementById('d-peen'), UP = 24, st = stage(card, 0.62, UP), mark = scorer(st), say = sayer(card.querySelector('.out')), testBtn = card.querySelector('[data-a="test"]');
    const N = 96, NT = 120, BUD = 640;
    const top = new Float64Array(N), bot = new Float64Array(N), toe = new Float64Array(NT), k0 = new Float64Array(N), w = new Float64Array(N + 1);
    const TGT = { arc: u => 0.0812 * 4 * u * (1 - u), s: u => 0.02 * Math.sin(2 * Math.PI * u), flat: () => 0 };
    const HINT = { arc: '上の面に、端から端までむらなく当てよう', s: '左半分と右半分で、当てる面を変えよう', flat: 'へこんでいる側の面に当てると、そこがふくらんで平らに戻ります' };
    const cov = n => 1 - Math.exp(-n / 30);
    const fmt = n => n >= 1e4 ? Math.round(n / 1e4).toLocaleString('ja-JP') + '万' : String(Math.round(n));
    let goal = 'free', dents = [], balls = [], acc = 0, ptr = null, down = false, fire = false, left = BUD, test = null, wmax = 0.1, w0 = 1, score = 0, lastA = null, shots = 0, gold = 0.5;
    function shape() {
      let th = 0; w[0] = 0;
      for (let i = 0; i < N; i++) { const th1 = th + (k0[i] - cov(top[i]) + cov(bot[i])) / N; w[i + 1] = w[i] + (th + th1) / 2 / N; th = th1; }
      const e = w[N]; for (let i = 0; i <= N; i++) w[i] -= e * i / N;
      if (TGT[goal]) { let a = 0, b = 0; for (let i = 0; i <= N; i++) { const t = TGT[goal](i / N); a += (w[i] - t) ** 2; b += t * t; } score = clamp(1 - Math.sqrt(a / (goal === 'flat' ? w0 : b)), 0, 1); }
    }
    function reset() {
      top.fill(0); bot.fill(0); toe.fill(0); k0.fill(0); dents = []; balls = []; left = BUD; test = null; w0 = 1;
      if (goal === 'flat') for (let i = 0; i < N; i++) { const u = (i + 0.5) / N; k0[i] = u > 0.1 && u < 0.45 ? 0.45 : u > 0.6 && u < 0.9 ? -0.35 : 0; }
      shape();
      if (goal === 'flat') { let a = 0, m = 0; for (let i = 0; i <= N; i++) { a += w[i] * w[i]; m = Math.max(m, Math.abs(w[i])); } w0 = a; wmax = m; shape(); }
      else wmax = goal === 'arc' ? 0.0812 : goal === 's' ? 0.02 : 0.1;
      testBtn.hidden = goal !== 'toe';
    }
    // UP = 絵の上に空ける点数の場所（スマホで、山形やS字の線が点数に掛からないように）。h = その下の高さ
    const G = () => { const W = st.W, H = st.H, h = H - UP; return { W, H, h, s: W / 360, x0: 0.07 * W, x1: 0.93 * W, yc: UP + 0.5 * h, th: 5 * W / 360, kd: 0.22 * h / wmax }; };
    const lift = (g, v) => clamp(v * g.kd, -0.42 * g.h, 0.42 * g.h);   // 曲げすぎても、板が面の外へ出ないように
    const yAt = (g, x) => { const f = clamp((x - g.x0) / (g.x1 - g.x0), 0, 1) * N, i = Math.min(N - 1, Math.floor(f)); return g.yc - lift(g, w[i] + (w[i + 1] - w[i]) * (f - i)); };
    const J = () => { const W = st.W, H = st.H, h = H - UP, yp = UP + 0.6 * h; return { W, H, s: W / 360, yp, yb: yp + 0.2 * h, xb: 0.26 * W, bw: 0.065 * W, bh: 0.045 * h, xr: 0.7 * W, rt: 0.02 * W, fl: 0.05 * W, yr: UP + 0.24 * h }; };
    const toes = () => { const j = J(); return [j.xb - j.bw, j.xb + j.bw, j.xr - j.rt - j.fl, j.xr + j.rt + j.fl]; };
    const surf = (j, x) => { const db = Math.abs(x - j.xb), dr = Math.abs(x - j.xr); if (db < j.bw) return j.yp - j.bh * (1 - (db / j.bw) ** 2); if (dr <= j.rt) return j.yr; if (dr < j.rt + j.fl) return j.yp - (j.rt + j.fl - dr); return j.yp; };
    function sigAt(x) { const W = st.W; let v = 0.2; for (const t of toes()) v += 0.8 * Math.exp(-(((x - t) / (0.014 * W)) ** 2)); return v - 1.5 * cov(toe[clamp(Math.floor(x / W * NT), 0, NT - 1)]); }
    const add = (arr, n, f) => { for (let i = Math.max(0, Math.floor(f - 4)); i <= Math.min(n - 1, Math.ceil(f + 4)); i++) arr[i] += Math.exp(-((i - f) ** 2) / 4.5); };
    // 点数: 曲げるお題は形の一致。止端のお題は、4つの止端を守れた度合い（応力 σ を 1 から 0 まで下げると、1つ 25 点）
    const grade = () => goal === 'free' ? null : goal === 'toe' ? pts(toes().reduce((a, x) => a + clamp(1 - sigAt(x), 0, 1), 0) / 4, 1) : pts(score, 0.85);
    const passed = () => goal === 'toe' ? !!(test && test.done && test.sig.every(v => v <= 0)) : goal !== 'free' && score >= 0.85;
    const dent = d => { if (dents.length < 900) dents.push(d); else dents[(Math.random() * 900) | 0] = d; };
    reset();
    group(card, 'goal', v => { goal = v; reset(); });
    buttons(card, '[data-a="reset"]', () => reset());
    buttons(card, '[data-a="test"]', () => { if (goal === 'toe' && !(test && !test.done)) test = { t: 0, sig: toes().map(sigAt), done: false }; });
    drag(st, {
      down: p => { ptr = { x: p.x, y: p.y, hover: false }; down = true; },
      move: (p, hov) => { ptr = { x: p.x, y: p.y, hover: hov }; },
      up: (p, type) => { down = false; if (type === 'mouse' && ptr) ptr.hover = true; else ptr = null; },   // 指を離したら、ノズルの絵は消す
      leave: () => { if (!down) ptr = null; }
    });
    // 球の出口の位置と向き（dir 1 = 下へ飛ばす）。押した所が板の上なら上の面へ、下なら下の面へ
    function aim(g, j) {
      if (!ptr) return null;
      const x = clamp(ptr.x, 4, g.W - 4);
      if (goal === 'toe') return { x, y: clamp(Math.min(ptr.y, j.yr - 18 * j.s), 4, g.H), dir: 1 };
      const yc = yAt(g, x);
      return ptr.y < yc ? { x, y: clamp(Math.min(ptr.y, yc - 18 * g.s), 4, g.H), dir: 1 } : { x, y: clamp(Math.max(ptr.y, yc + 18 * g.s), 0, g.H - 4), dir: -1 };
    }
    function nozzle(ctx, a, s, on) {
      ctx.save(); ctx.translate(a.x, a.y); if (a.dir < 0) ctx.scale(1, -1);
      if (on) { const gr = ctx.createLinearGradient(0, -2 * s, 0, 20 * s); gr.addColorStop(0, 'rgba(220,230,245,.38)'); gr.addColorStop(1, 'rgba(220,230,245,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-3 * s, -2 * s); ctx.lineTo(3 * s, -2 * s); ctx.lineTo(10 * s, 20 * s); ctx.lineTo(-10 * s, 20 * s); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = '#3a4456'; ctx.fillRect(-5 * s, -26 * s, 10 * s, 22 * s); ctx.fillStyle = '#9aa6ba'; ctx.fillRect(-5 * s, -6 * s, 10 * s, 2.5 * s);
      ctx.restore();
    }
    loop(card, (dt, raw) => {
      const { ctx, W, H } = st, g = G(), j = J(), s = g.s, a = aim(g, j), busy = !!(test && !test.done);
      if (a && (down || fire) && dt > 0 && !busy) {
        if (test) test = null;   // 試験の後で当て直したら、結果は消す
        // 球の数は本当にたった時間で決め、前の画面のノズルの位置からいまの位置までに並べて出す（描画が詰まっても、当たる量と場所が変わらない）
        const b0 = lastA && lastA.dir === a.dir ? lastA : a;
        acc += raw * (goal === 'toe' ? 160 : 240);
        const nb = Math.floor(acc); acc -= nb;
        for (let k = 1; k <= nb; k++) {
          if (goal === 'toe') { if (left <= 0) { acc = 0; break; } left--; }
          const x = b0.x + (a.x - b0.x) * k / nb; gold = (gold + 0.6180339887) % 1;   // 広がりは黄金比で順にずらす（でたらめにすると、当たる量にむらが出る）
          balls.push({ x: x + (gold - 0.5) * 14 * s, y: a.y, py: a.y, vx: (Math.random() - 0.5) * 20 * s, vy: a.dir * (520 + 80 * Math.random()) * s, dir: a.dir, hit: false, life: 1 }); shots++;
        }
      }
      lastA = a && (down || fire) ? a : null;
      let hitPlate = false;
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i]; b.py = b.y; b.x += b.vx * dt; b.y += b.vy * dt;
        if (!b.hit) {
          let ys = null;
          if (goal === 'toe') ys = surf(j, b.x);
          else if (b.x > g.x0 && b.x < g.x1) ys = yAt(g, b.x) - b.dir * g.th / 2;
          if (ys !== null && (b.dir > 0 ? b.y >= ys : b.y <= ys)) {   // 球はいつも当てる面の側から出るので、面に届いたら当たり（前の位置と比べると、板が球の方へ動いた画面ですり抜ける）
            b.hit = true; b.y = ys; b.vy = -b.dir * (80 + 60 * Math.random()) * s; b.vx = (Math.random() - 0.5) * 90 * s;
            if (goal === 'toe') { add(toe, NT, b.x / W * NT - 0.5); dent([b.x / W, 1]); }
            else { const u = (b.x - g.x0) / (g.x1 - g.x0); add(b.dir > 0 ? top : bot, N, u * N - 0.5); dent([u, b.dir]); hitPlate = true; }
          }
        } else { b.vy += 900 * s * dt; b.life -= dt * 3; }
        if (b.life <= 0 || b.y < -30 || b.y > H + 30 || b.x < -30 || b.x > W + 30) balls.splice(i, 1);
      }
      if (hitPlate) shape();
      if (busy && dt > 0) { test.t = Math.min(2.6, test.t + dt); if (test.t >= 2.6) test.done = true; }

      band(ctx, W, H);
      if (goal !== 'toe') {
        caption(ctx, st, '横から見た板（曲がりは拡大）');
        const X = i => g.x0 + (g.x1 - g.x0) * i / N, Y = i => g.yc - lift(g, w[i]);
        ctx.fillStyle = '#56627a';
        for (const x of [g.x0, g.x1]) { const y = g.yc + g.th / 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 6 * s, y + 11 * s); ctx.lineTo(x + 6 * s, y + 11 * s); ctx.closePath(); ctx.fill(); }
        if (TGT[goal]) {
          ctx.setLineDash([5 * s, 4 * s]); ctx.strokeStyle = 'rgba(255,214,120,.85)'; ctx.lineWidth = 1.5 * s; ctx.beginPath();
          for (let i = 0; i <= 48; i++) { const u = i / 48, x = g.x0 + (g.x1 - g.x0) * u, y = g.yc - TGT[goal](u) * g.kd; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
          ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.lineCap = 'butt'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#a9b4c6'; ctx.lineWidth = g.th; ctx.beginPath();
        for (let i = 0; i <= N; i += 2) i ? ctx.lineTo(X(i), Y(i)) : ctx.moveTo(X(i), Y(i));
        ctx.stroke();
        // 跡のついた面ほど、つやが消えて暗くなる
        ctx.lineWidth = 1.6 * s;
        for (const [arr, sd] of [[top, -1], [bot, 1]]) for (let i = 0; i < N; i++) {
          const c = cov(arr[i]); if (c < 0.03) continue;
          const o = sd * (g.th / 2 - 0.8 * s); ctx.strokeStyle = rgb(mix([214, 222, 234], [64, 74, 92], c)); ctx.beginPath(); ctx.moveTo(X(i), Y(i) + o); ctx.lineTo(X(i + 1), Y(i + 1) + o); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(36,44,58,.6)'; ctx.beginPath();
        for (const [u, sd] of dents) { const x = g.x0 + (g.x1 - g.x0) * u, y = yAt(g, x) - sd * (g.th / 2 - 0.7 * s); ctx.moveTo(x + 1.2 * s, y); ctx.arc(x, y, 1.2 * s, 0, 7); }
        ctx.fill();
      } else {
        caption(ctx, st, '溶接部の断面（右は、溶接した補強の板）');
        const x0 = 0.03 * W, x1 = 0.97 * W, T4 = toes();
        ctx.fillStyle = '#7b879b'; ctx.fillRect(x0, j.yp, x1 - x0, j.yb - j.yp);
        ctx.fillStyle = '#8f9bb0'; ctx.beginPath(); ctx.moveTo(j.xb - j.bw, j.yp);
        for (let i = 0; i <= 20; i++) { const x = j.xb - j.bw + 2 * j.bw * i / 20; ctx.lineTo(x, surf(j, x)); }
        ctx.lineTo(j.xb + 0.35 * j.bw, j.yb); ctx.lineTo(j.xb - 0.35 * j.bw, j.yb); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#7b879b'; ctx.fillRect(j.xr - j.rt, j.yr, 2 * j.rt, j.yp - j.yr);
        ctx.fillStyle = '#8f9bb0';
        for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(j.xr + sg * j.rt, j.yp - j.fl); ctx.lineTo(j.xr + sg * (j.rt + j.fl), j.yp); ctx.lineTo(j.xr + sg * j.rt, j.yp); ctx.closePath(); ctx.fill(); }
        // 表面の応力（青 = 圧縮、赤 = 引張）
        for (let x = x0; x < x1; x += 2) { if (Math.abs(x - j.xr) < j.rt + j.fl - 1) continue; ctx.fillStyle = rgb(ramp(DIV, 0.5 + 0.5 * clamp(sigAt(x) / 0.8, -1, 1))); ctx.fillRect(x, surf(j, x), 2.4, 3.5 * s); }
        ctx.fillStyle = 'rgba(30,36,48,.6)'; ctx.beginPath();
        for (const [u] of dents) { const x = u * W, y = surf(j, x) + 0.6 * s; ctx.moveTo(x + 1.1 * s, y); ctx.arc(x, y, 1.1 * s, 0, 7); }
        ctx.fill();
        for (const x of T4) { ctx.strokeStyle = rgb(ramp(DIV, 0.5 + 0.5 * clamp(sigAt(x) / 0.8, -1, 1))); ctx.lineWidth = 1.6 * s; ctx.beginPath(); ctx.arc(x, j.yp, 7 * s, 0, 7); ctx.stroke(); }
        label(ctx, '止端', T4[0] - 9 * s, j.yp - 9 * s, 10.5 * s, '#f3f7fd', 'right');
        const bw = 0.2 * W, bx = W - Math.max(8 * s, 10) - bw, by = Math.max(8 * s, 12);
        label(ctx, '球の残り', bx - 5 * s, by + 8.5 * s, 10 * s, null, 'right');
        ctx.fillStyle = 'rgba(4,11,29,.6)'; ctx.fillRect(bx, by, bw, 9 * s); ctx.fillStyle = left > BUD * 0.1 ? '#9fd0ff' : '#ffb36b'; ctx.fillRect(bx, by, bw * left / BUD, 9 * s);
        if (test) {   // 疲労試験: 引張の残る止端から、き裂が板の厚さの方へ伸びる
          const n = Math.pow(10, 3 + 4 * test.t / 2.6);
          ctx.strokeStyle = '#260b0b'; ctx.lineWidth = 1.8 * s; ctx.lineJoin = 'miter';
          T4.forEach((x, i) => {
            const v = test.sig[i]; if (v <= 0) return;
            const ni = Math.pow(10, 7 - 3 * v); if (n <= ni) return;
            const d = clamp(Math.log10(n / ni) / 1.2, 0, 1) * (j.yb - j.yp) * 0.85, R2 = rnd(31 + i);
            ctx.beginPath(); ctx.moveTo(x, j.yp); for (let k = 1; k <= 8; k++) ctx.lineTo(x + (R2() - 0.5) * 4 * s, j.yp + d * k / 8); ctx.stroke();
          });
          label(ctx, `くり返し ${fmt(n)} 回`, W / 2, j.yb + 18 * s, 11 * s, '#f3f7fd', 'center');
        }
      }
      ctx.fillStyle = '#dde3ec'; ctx.beginPath(); for (const b of balls) if (!b.hit) { ctx.moveTo(b.x + 1.8 * s, b.y); ctx.arc(b.x, b.y, 1.8 * s, 0, 7); } ctx.fill();
      ctx.fillStyle = 'rgba(221,227,236,.45)'; ctx.beginPath(); for (const b of balls) if (b.hit) { ctx.moveTo(b.x + 1.5 * s, b.y); ctx.arc(b.x, b.y, 1.5 * s, 0, 7); } ctx.fill();
      if (a && (down || fire || ptr.hover)) nozzle(ctx, a, s, (down || fire) && !busy && !(goal === 'toe' && left <= 0));

      mark(grade(), passed());
      if (goal === 'toe') {
        const safe = toes().filter(x => sigAt(x) < 0).length;
        if (test && test.done) { const bad = test.sig.filter(v => v > 0); if (bad.length) say(`${fmt(Math.pow(10, 7 - 3 * Math.max(...bad)))}回で、止端から疲労き裂が出ました。赤い止端に、もっと球を当てよう`, 'ng'); else say('1000万回くり返しても、き裂は出ませんでした。合格です', 'ok'); }
        else if (test) say('疲労試験の途中です。くり返し力をかけています');
        else if (!dents.length) say('赤い所ほど引張が強く、疲労き裂が出やすい所です。上から押して球を当て、青（圧縮）に変えよう');
        else say(`圧縮に変わった止端 ${safe}/4、球の残り ${pct(left / BUD)}%` + (safe === 4 ? '。「疲労試験」で確かめよう' : left <= 0 ? '。球がなくなりました。「最初から」でやり直そう' : ''), safe === 4 ? 'ok' : left <= 0 ? 'ng' : '');
      } else if (goal === 'free') say(dents.length ? '球を当てた面が伸びて、その面がふくらむように曲がります（上の面に当てると山形、下の面に当てると谷形）' : '板の上か下を押したままにすると、押した所から球が飛びます。押したまま動かすと、好きな所に当てられます');
      else if (score >= 0.85) say(`形の一致 ${pts(score, 0.85)}%。合格です`, 'ok');
      else say(`形の一致 ${pts(score, 0.85)}%。${HINT[goal]}`);
    }, () => !!(test && !test.done) || balls.length > 0);
    autoBtn(card, async () => {
      const gv = goal === 'free' ? 'arc' : goal;
      card.querySelector(`[data-g="goal"][data-v="${gv}"]`).click(); await sleep(400);
      // ノズルは板の面から一定の距離に置く。S字とまっすぐは、上と下を交互に当てる（途中で大きく反って、面を取り違えないように）
      const sweep = (u0, u1, dir, sec) => { fire = true; return glide(sec, f => { const g = G(), x = g.x0 + (g.x1 - g.x0) * (u0 + (u1 - u0) * f); ptr = { x, y: yAt(g, x) - dir * 0.14 * g.h, hover: false }; }).then(() => { fire = false; }); };
      if (gv === 'arc') for (const [a, b] of [[0, 1], [1, 0], [0, 1]]) await sweep(a, b, 1, 1.1);
      else if (gv === 's') for (let k = 0; k < 3; k++) { await sweep(k % 2 ? 0.5 : 0, k % 2 ? 0 : 0.5, 1, 0.55); await sweep(k % 2 ? 1 : 0.5, k % 2 ? 0.5 : 1, -1, 0.55); }
      else if (gv === 'flat') for (let k = 0; k < 2; k++) { await sweep(k ? 0.45 : 0.1, k ? 0.1 : 0.45, 1, 0.34); await sweep(k ? 0.9 : 0.6, k ? 0.6 : 0.9, -1, 0.2); }
      else {
        for (const x of toes()) { fire = true; await glide(0.68, f => { const j = J(); ptr = { x: x + Math.sin(f * 17) * 2 * j.s, y: j.yr - 40 * j.s, hover: false }; }); fire = false; await sleep(150); }
        await sleep(300); testBtn.click(); await until(() => test && test.done, 4000);
      }
      ptr = null; await sleep(1200);
    });
    STATE['d-peen'] = () => ({ goal, score, left, shots, safe: toes().filter(x => sigAt(x) < 0).length, testDone: !!(test && test.done), pass: passed(), points: grade(), mid: w[N / 2], cover: top.reduce((a, n) => a + cov(n), 0) / N, under: bot.reduce((a, n) => a + cov(n), 0) / N, yc: G().yc / st.H, x0: 0.07, x1: 0.93 });
  })();

  // ---- 凝固割れ ----
  // 溶融池の後ろ半分の形 h(d) = (1-(d/a)^q)^(1/q)（a = 1.3 + 3.4v、q = 2 - 0.97v。v は溶接の速さ 0〜1）。
  // 柱状晶は溶融池の縁に垂直に育つとして、x = x0 + ∫h'² dd、y = h(d) をたどる。中心線（y = 0.15）での結晶の角度が 55°を超えたら
  // （v > 0.573）、中心線に割れを出す。トーチは押している所へ1秒に幅の 0.75 倍まで追いつき、その速さを幅の 0.7 倍/秒で割った値を v とする
  if (card('d-crack')) (function () {
    const card = document.getElementById('d-crack'), st = stage(card, 0.6), mark = scorer(st), say = sayer(card.querySelector('.out'));
    const YE = 0.04, M = 64, SEAM = 84, VREF = 0.7, LIMIT = 3;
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
    const SHC = []; for (let k = 0; k <= 20; k++) SHC.push(makeShape(k / 20));   // 速さ 0.05 刻みの形を先に作っておく
    const shapeOf = v => SHC[Math.round(clamp(v, 0, 1) * 20)], DMAX = SHC[20].d[M + 1];
    const R = rnd(10), GCOL = []; for (let k = 0; k < 16; k++) GCOL.push(`hsl(${(205 + 30 * R()) | 0},${(10 + 14 * R()) | 0}%,${(46 + 28 * R()) | 0}%)`);
    const lA = document.createElement('canvas'), lB = document.createElement('canvas'), ca = lA.getContext('2d'), cb = lB.getContext('2d');
    const cover = new Uint8Array(SEAM), crk = new Uint8Array(SEAM);
    let goal = 'free', smp = [], torch = null, ptr = null, down = false, vs = 0, v = 0, vShow = 0.3, ang = 0, now = 0, stroke = 0, t0 = -1, t1 = -1, anyCrack = false;
    const geo = () => { const W = st.W, H = st.H; return { W, H, s: W / 360, B: Math.max(0.016 * W, 7), sy: 0.72 * H, sx0: 0.08 * W, sx1: 0.92 * W, ix0: 0.6 * W, iy0: 0.05 * H, iw: 0.37 * W, ih: 0.4 * H }; };
    // 固まったビードを、下書きに1区間ぶん描く（A = ビード、B = 波目と割れ。波目は溶融池の後ろの縁の形）
    function paint(g, p, q) {
      const { W, B } = g, x1 = q.x * W, y1 = q.y * W;
      ca.fillStyle = ca.strokeStyle = '#a7b1c2'; ca.lineCap = 'round'; ca.lineWidth = 2 * B;
      if (p) { ca.beginPath(); ca.moveTo(p.x * W, p.y * W); ca.lineTo(x1, y1); ca.stroke(); } else { ca.beginPath(); ca.arc(x1, y1, B, 0, 7); ca.fill(); }
      if (q.r) {
        const S = shapeOf(q.v), c = Math.cos(q.a), sn = Math.sin(q.a), f = 0.94 * B;
        const pt = (dx, dy, first) => { const x = x1 + (dx * c - dy * sn) * f, y = y1 + (dx * sn + dy * c) * f; if (first) cb.moveTo(x, y); else cb.lineTo(x, y); };
        cb.strokeStyle = 'rgba(66,74,90,.5)'; cb.lineWidth = Math.max(0.7, 0.07 * B); cb.beginPath();
        for (let k = 0; k <= M; k += 4) pt(-S.d[k], S.h[k], k === 0);
        pt(-S.d[M + 1], 0, false);
        for (let k = M; k >= 0; k -= 4) pt(-S.d[k], -S.h[k], false);
        cb.stroke();
      }
      if (p && p.cr && q.cr) {
        const x0 = p.x * W, y0 = p.y * W, mx = (x0 + x1) / 2 - Math.sin(q.a) * q.j * 0.45 * B, my = (y0 + y1) / 2 + Math.cos(q.a) * q.j * 0.45 * B;
        cb.strokeStyle = '#141922'; cb.lineWidth = Math.max(1.1, 0.14 * B); cb.lineJoin = 'miter'; cb.beginPath(); cb.moveTo(x0, y0); cb.lineTo(mx, my); cb.lineTo(x1, y1); cb.stroke();
      }
    }
    function refit() {
      const g = geo(), d = st.cv.width / g.W;
      for (const [cv, cx] of [[lA, ca], [lB, cb]]) { cv.width = st.cv.width; cv.height = st.cv.height; cx.setTransform(d, 0, 0, d, 0, 0); }
      let p = null; for (const q of smp) { paint(g, p && p.k === q.k ? p : null, q); p = q; }
    }
    st.onfit = refit; refit();
    function reset() { smp = []; cover.fill(0); crk.fill(0); t0 = t1 = -1; anyCrack = false; torch = null; ca.clearRect(0, 0, st.W, st.H); cb.clearRect(0, 0, st.W, st.H); }
    const covered = () => { let n = 0; for (let i = 0; i < SEAM; i++) n += cover[i]; return n / SEAM; };
    function seam(g, p, q) {   // 継ぎ目の線がビードでおおわれたか（84 区切り）。前の点 p から q までを、細かく刻んで調べる
      const L = g.sx1 - g.sx0, x1 = q.x * g.W, y1 = q.y * g.W, x0 = p ? p.x * g.W : x1, y0 = p ? p.y * g.W : y1, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (0.5 * g.B)));
      for (let k = 1; k <= n; k++) {
        const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
        if (Math.abs(y - g.sy) > g.B) continue;
        for (let i = Math.max(0, Math.floor((x - 0.9 * g.B - g.sx0) / L * SEAM)); i <= Math.min(SEAM - 1, Math.floor((x + 0.9 * g.B - g.sx0) / L * SEAM)); i++) { cover[i] = 1; if (q.cr) crk[i] = 1; }
      }
      if (goal === 'seam') { const n = covered(); if (t0 < 0 && n > 0) t0 = now; if (t1 < 0 && n >= 0.97) t1 = now; }
    }
    // 点数: おおえた割合（97% で全部とみなす）から、割れた割合と、2秒を超えた分（1秒 20 点）を引き、割れがあればさらに 20 点引く。
    // こうすると、合格（割れなしで3秒以内）がちょうど 80 点以上になる
    const passed = tm => t1 >= 0 && !crk.some(x => x) && tm <= LIMIT;
    const grade = tm => { const c = crk.reduce((a, x) => a + x, 0) / SEAM; return clamp(pts(Math.min(1, covered() / 0.97) - c - 0.2 * Math.max(0, tm - 2) - (c ? 0.2 : 0), 0.8), 0, 100); };
    function addSample(g) {
      const S = shapeOf(v), p = smp[smp.length - 1], q = { x: torch.x / g.W, y: torch.y / g.W, a: ang, v, t: now, cr: S.th > 55, k: stroke, r: smp.length % 2 === 0, j: R() - 0.5 };
      smp.push(q); if (q.cr) anyCrack = true;
      const pp = p && p.k === q.k ? p : null; paint(g, pp, q); seam(g, pp, q);
    }
    group(card, 'goal', val => { goal = val; reset(); });
    buttons(card, '[data-a="reset"]', () => reset());
    drag(st, {
      down: p => { if (goal === 'seam' && t1 >= 0) reset(); ptr = { x: p.x, y: p.y, hover: false }; down = true; },
      move: (p, hov) => { ptr = { x: p.x, y: p.y, hover: hov }; },
      up: () => { down = false; },
      leave: () => { if (!down) ptr = null; }
    });
    // 右上の拡大図: いまの速さでの溶融池と柱状晶（どの結晶も同じ形を、横にずらして並べる）
    function inset(ctx, g, vv) {
      // いちばん速いときの溶融池でも、後ろに割れの見える所が 3 割残る大きさで描く
      const { ix0, iy0, iw, ih, s } = g, S = shapeOf(vv), xs = ix0 + iw * 0.84, B = Math.min(ih * 0.26, 0.68 * (xs - ix0) / DMAX), yc = iy0 + ih * 0.5, n = S.P.length, gEnd = S.G[n - 1] * B;
      ctx.save(); if (torch && torch.x > ix0 - 2 * g.B && torch.y < iy0 + ih + 2 * g.B) ctx.globalAlpha = 0.3;   // トーチが下に来たら、すかす
      ctx.save(); ctx.beginPath(); ctx.rect(ix0, iy0, iw, ih); ctx.clip();
      ctx.fillStyle = '#4a5670'; ctx.fillRect(ix0, iy0, iw, ih);
      ctx.fillStyle = '#8490a3'; ctx.fillRect(ix0, yc - B, xs - ix0, 2 * B);
      ctx.save(); ctx.beginPath(); ctx.rect(ix0, iy0, xs - ix0, ih); ctx.clip();   // 固まっているのは、溶融池のいちばん広い所より後ろだけ
      const sp = Math.max(3, 0.05 * iw); ctx.lineWidth = sp * 1.25; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      let ci = 0;
      for (let x0 = xs; x0 > ix0 - gEnd - sp; x0 -= sp) for (const sg of [1, -1]) {
        ctx.strokeStyle = GCOL[ci++ % GCOL.length]; ctx.beginPath();
        for (let k = 0; k < n; k++) { const x = x0 + S.G[k] * B, y = yc - sg * S.h[k] * B; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke();
      }
      ctx.restore();
      if (S.th > 55) { const R3 = rnd(5); ctx.strokeStyle = '#141922'; ctx.lineWidth = Math.max(1.2, 0.08 * B); ctx.beginPath(); for (let x = ix0; x <= xs - S.d[M + 1] * B; x += 3 * s) ctx.lineTo(x, yc + (R3() - 0.5) * 2.2 * s); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(xs, yc - B);
      for (let k = 0; k <= M; k++) ctx.lineTo(xs - S.d[k] * B, yc - S.h[k] * B);
      ctx.lineTo(xs - S.d[M + 1] * B, yc);
      for (let k = M; k >= 0; k--) ctx.lineTo(xs - S.d[k] * B, yc + S.h[k] * B);
      for (let i = 0; i <= 16; i++) { const ph = Math.PI / 2 - Math.PI * i / 16; ctx.lineTo(xs + 0.75 * B * Math.cos(ph), yc + B * Math.sin(ph)); }
      ctx.closePath();
      const pg = ctx.createLinearGradient(xs - S.a * B, 0, xs + 0.75 * B, 0); pg.addColorStop(0, '#ff7a2a'); pg.addColorStop(0.55, '#ffc861'); pg.addColorStop(1, '#fff3d0');
      ctx.fillStyle = pg; ctx.fill(); ctx.strokeStyle = 'rgba(255,240,200,.9)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = 'rgba(159,208,255,.6)'; ctx.lineWidth = 1; ctx.strokeRect(ix0 + 0.5, iy0 + 0.5, iw - 1, ih - 1);
      label(ctx, '拡大図（溶接の向き →）', ix0 + 5 * s, iy0 + 13 * s, 9.5 * s, '#f3f7fd');
      label(ctx, `結晶の角度 ${Math.round(S.th)}°`, ix0 + 5 * s, iy0 + ih - 5 * s, 9.5 * s, S.th > 55 ? '#ffb36b' : '#f3f7fd');
      ctx.restore();
    }
    loop(card, (dt, raw) => {
      const { ctx } = st, g = geo(), { W, H, s, B } = g;
      now += raw;
      if (down && ptr && raw > 0) {
        if (!torch) { torch = { x: ptr.x, y: ptr.y }; stroke++; vs = 0; v = 0; addSample(g); }
        const ox = torch.x, oy = torch.y, m = follow(torch, ptr.x, ptr.y, 0.75 * W, raw);
        if (m > 0.05 * s) ang = turn(ang, Math.atan2(torch.y - oy, torch.x - ox), Math.min(1, raw * 14));
        vs += (m / raw - vs) * (1 - Math.exp(-raw / 0.2)); v = clamp(vs / (VREF * W), 0, 1); vShow = v;
        const p = smp[smp.length - 1];
        if (Math.hypot(torch.x - p.x * W, torch.y - p.y * W) >= 0.25 * B) addSample(g);
      } else if (!down && torch) { torch = null; vs = 0; v = 0; }
      // 板（2枚の板の継ぎ目と、お題の点線）
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#56627a'); bg.addColorStop(1, '#3f4a60'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1; ctx.beginPath(); for (let y = 3; y < H; y += 5) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
      ctx.strokeStyle = 'rgba(20,26,38,.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, g.sy); ctx.lineTo(W, g.sy); ctx.stroke();
      if (goal === 'seam') {
        ctx.setLineDash([5 * s, 4 * s]); ctx.strokeStyle = 'rgba(255,214,120,.9)'; ctx.lineWidth = 1.6 * s; ctx.beginPath(); ctx.moveTo(g.sx0, g.sy); ctx.lineTo(g.sx1, g.sy); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); for (const x of [g.sx0, g.sx1]) { ctx.moveTo(x, g.sy - 1.6 * B); ctx.lineTo(x, g.sy + 1.6 * B); } ctx.stroke();
      }
      ctx.drawImage(lA, 0, 0, W, H); ctx.drawImage(lB, 0, 0, W, H);
      // 冷めかけのビードは赤く光る
      ctx.lineCap = 'round';
      for (let i = smp.length - 1; i > 0; i--) {
        const q = smp[i], age = now - q.t; if (age > 0.9) break;
        const p = smp[i - 1]; if (p.k !== q.k) continue;
        const hh = 1 - age / 0.9; ctx.strokeStyle = rgb(ramp(BEAD, 0.25 + 0.6 * hh), Math.min(1, 1.4 * hh)); ctx.lineWidth = 1.9 * B;
        ctx.beginPath(); ctx.moveTo(p.x * W, p.y * W); ctx.lineTo(q.x * W, q.y * W); ctx.stroke();
      }
      if (torch && down) {   // 溶融池とアーク（進む向きに回して描く）
        const S = shapeOf(v), c = Math.cos(ang), sn = Math.sin(ang), P = (dx, dy) => [torch.x + (dx * c - dy * sn) * B, torch.y + (dx * sn + dy * c) * B];
        ctx.beginPath(); let q = P(0, 1); ctx.moveTo(q[0], q[1]);
        for (let k = 0; k <= M; k++) { q = P(-S.d[k], S.h[k]); ctx.lineTo(q[0], q[1]); }
        q = P(-S.d[M + 1], 0); ctx.lineTo(q[0], q[1]);
        for (let k = M; k >= 0; k--) { q = P(-S.d[k], -S.h[k]); ctx.lineTo(q[0], q[1]); }
        for (let i = 0; i <= 16; i++) { const ph = -Math.PI / 2 + Math.PI * i / 16; q = P(0.75 * Math.cos(ph), Math.sin(ph)); ctx.lineTo(q[0], q[1]); }
        ctx.closePath();
        const gp = ctx.createRadialGradient(torch.x, torch.y, 0, torch.x, torch.y, (S.a + 0.5) * B); gp.addColorStop(0, '#fff3d0'); gp.addColorStop(0.35, '#ffc861'); gp.addColorStop(1, '#ff6a20');
        ctx.fillStyle = gp; ctx.fill(); ctx.strokeStyle = 'rgba(255,240,200,.9)'; ctx.lineWidth = Math.max(1, 0.1 * B); ctx.stroke();
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const ag = ctx.createRadialGradient(torch.x, torch.y, 0, torch.x, torch.y, 2.2 * B); ag.addColorStop(0, 'rgba(255,255,255,.95)'); ag.addColorStop(0.3, 'rgba(200,225,255,.45)'); ag.addColorStop(1, 'rgba(120,170,255,0)');
        ctx.fillStyle = ag; ctx.beginPath(); ctx.arc(torch.x, torch.y, 2.2 * B, 0, 7); ctx.fill(); ctx.restore();
      } else if (ptr && ptr.hover) {
        ctx.strokeStyle = 'rgba(243,247,253,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ptr.x, ptr.y, B, 0, 7);
        ctx.moveTo(ptr.x - 1.6 * B, ptr.y); ctx.lineTo(ptr.x + 1.6 * B, ptr.y); ctx.moveTo(ptr.x, ptr.y - 1.6 * B); ctx.lineTo(ptr.x, ptr.y + 1.6 * B); ctx.stroke();
      }
      inset(ctx, g, torch && down ? v : vShow);
      caption(ctx, st, '上から見た2枚の板');
      const tm = t0 < 0 ? 0 : (t1 >= 0 ? t1 : now) - t0;
      mark(goal === 'seam' ? grade(tm) : null, passed(tm));
      if (goal === 'seam') { label(ctx, `${tm.toFixed(1)} 秒`, g.sx0, g.sy + 2.2 * B + 8 * s, 12 * s, tm > LIMIT ? '#ffb36b' : '#f3f7fd'); label(ctx, '継ぎ目', g.sx1, g.sy - 1.8 * B, 10.5 * s, '#ffd98a', 'right'); }

      const S = shapeOf(torch && down ? v : vShow), th = Math.round(S.th);
      if (goal === 'seam') {
        const cr = crk.some(x => x);
        if (t1 >= 0) { if (cr) say(`${tm.toFixed(1)} 秒。速すぎて、継ぎ目の中心に割れが出ました。少しゆっくり引こう`, 'ng'); else if (tm > LIMIT) say(`${tm.toFixed(1)} 秒。割れはありませんが、${LIMIT} 秒を超えました。もう少し速く`, 'ng'); else say(`${tm.toFixed(1)} 秒で、割らずに継ぎ目をつなげました。合格です`, 'ok'); }
        else if (t0 < 0) say(`点線の継ぎ目を、端から端まで ${LIMIT} 秒以内に、割らずに溶接しよう（速すぎると割れる）`);
        else say(`継ぎ目 ${pct(covered())}%　${tm.toFixed(1)} 秒` + (cr ? '。割れが出ています' : ''), cr ? 'ng' : '');
      } else if (torch && down) say(`溶接の速さ ${pct(v)}%。中心線で結晶がぶつかる角度 ${th}°` + (S.th > 55 ? '。速すぎて割れます' : ''), S.th > 55 ? 'ng' : '');
      else if (!smp.length) say('板の上を押したまま動かすと、トーチがついてきて溶接のビードが引かれます');
      else if (anyCrack) say('黒い筋が割れです。速く動かした所ほど、結晶が中心で正面からぶつかって割れます', 'ng');
      else say('ゆっくり引くと、溶融池が丸くなり、結晶が溶接の向きへ曲がって育つので割れません');
    });
    autoBtn(card, async () => {
      card.querySelector('[data-g="goal"][data-v="seam"]').click(); await sleep(300);
      const run = async (u0, w0, u1, w1, vv) => {   // 幅と高さに対する割合で (u0, w0) から (u1, w1) へ、速さ vv で
        const g = geo(), xa = u0 * g.W, ya = w0 * g.H, xb = u1 * g.W, yb = w1 * g.H;
        ptr = { x: xa, y: ya, hover: false }; down = true;
        await glide(Math.hypot(xb - xa, yb - ya) / (vv * VREF * g.W), f => { ptr = { x: xa + (xb - xa) * f, y: ya + (yb - ya) * f, hover: false }; });
        await sleep(120); down = false; ptr = null; await sleep(500);
      };
      await run(0.08, 0.47, 0.52, 0.47, 0.95);
      await run(0.05, 0.72, 0.95, 0.72, 0.45);
      await sleep(900);
    });
    STATE['d-crack'] = () => { const tm = t0 < 0 ? 0 : (t1 >= 0 ? t1 : now) - t0, cr = crk.some(x => x); return { goal, cover: covered(), seamCrack: cr, crack: anyCrack, time: tm, done: t1 >= 0, pass: passed(tm), points: goal === 'seam' ? grade(tm) : null, v, n: smp.length, sy: 0.72 }; };
  })();

  // ---- 摩擦攪拌接合（FSW） ----
  // 工具（ピンの半径を1）から見た、回る円柱のまわりの理想的な流れ（画面と同じく y は下向き）:
  // u = -U + U(x²-y²)/r⁴ + Ωy/r²、v = 2Uxy/r⁴ - Ωx/r²。工具は画面の上で左回りに回り、進む向きの右側が前進側。
  // U = 送りの速さ（幅の 0.1 倍/秒を1）、Ω = 0.5〜5（つまみ）。比 K = Ω/2U が 0.8 より小さいと前進側に空洞を出し、
  // 4 を超える状態（遅すぎる・止まる）が合わせて 0.4 秒を超えると、熱が入りすぎてばりを出す（傾向の目安）。押し込んだ直後は 0.6 秒待つ
  if (card('d-fsw')) (function () {
    const card = document.getElementById('d-fsw'), st = stage(card, 0.6), mark = scorer(st), say = sayer(card.querySelector('.out')), rot = card.querySelector('input[type=range]');
    const SEAM = 88, LIMIT = 8, NP = 260, R = rnd(13);
    // 下書きは2枚: A = 混ぜた跡の地、B = 年輪の模様・空洞・ばり・抜き穴（後の区間の地に塗りつぶされないように、上に重ねる）
    const lA = document.createElement('canvas'), ca = lA.getContext('2d'), lB = document.createElement('canvas'), cb = lB.getContext('2d'), cover = new Uint8Array(SEAM), bad = new Uint8Array(SEAM), P = [];
    let goal = 'free', smp = [], holes = [], tool = null, ptr = null, down = false, plunge = 0, us = 0, ang = 0, phi = 0, hot = 0, now = 0, stroke = 0, ring = 0, t0 = -1, t1 = -1, nVoid = 0, nFlash = 0, Ushow = 1;
    const geo = () => { const W = st.W, H = st.H, Rs = Math.max(0.042 * W, 14); return { W, H, s: W / 360, Rs, Rp: 0.45 * Rs, sy: 0.6 * H, sx0: 0.08 * W, sx1: 0.92 * W }; };
    const Om = () => 0.5 + 4.5 * rot.value / 100;
    const vel = (x, y, U, O) => { const r2 = x * x + y * y, r4 = r2 * r2; return [-U + U * (x * x - y * y) / r4 + O * y / r2, 2 * U * x * y / r4 - O * x / r2]; };
    function spawn(p, init) {
      for (let k = 0; k < 30; k++) { p.x = init ? (R() * 2 - 1) * 4.8 : 4.4 + R() * 0.5; p.y = (R() * 2 - 1) * 3.3; const r2 = p.x * p.x + p.y * p.y; if (r2 > 1.2) break; }
      p.c = p.y > 0 ? 1 : 0; p.vx = p.vy = 0;
    }
    for (let i = 0; i < NP; i++) { const p = {}; spawn(p, true); P.push(p); }
    // 混ぜた跡を、下書きに1区間ぶん描く。年輪の模様は、1回転で進む長さごとに、工具の後ろ側の半円
    function paintS(g, p, q) {
      const { W, Rs, Rp, s } = g, x1 = q.x * W, y1 = q.y * W;
      ca.fillStyle = ca.strokeStyle = '#9ba7ba'; ca.lineCap = 'round'; ca.lineWidth = 2 * Rs;
      if (p) {
        const x0 = p.x * W, y0 = p.y * W, L = Math.hypot(x1 - x0, y1 - y0), pitch = clamp(Math.PI / q.K * Rp * 0.45, 1.6 * s, 0.9 * Rs);
        ca.beginPath(); ca.moveTo(x0, y0); ca.lineTo(x1, y1); ca.stroke();
        cb.strokeStyle = 'rgba(62,70,86,.4)'; cb.lineWidth = Math.max(0.7, 0.8 * s);
        let d = pitch - ring;
        for (; d <= L; d += pitch) { const f = L > 0 ? d / L : 1; cb.beginPath(); cb.arc(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 0.93 * Rs, q.a + Math.PI / 2, q.a + Math.PI * 1.5); cb.stroke(); }
        ring = L - (d - pitch);
      } else { ca.beginPath(); ca.arc(x1, y1, Rs, 0, 7); ca.fill(); ring = 0; }
      const nx = -Math.sin(q.a), ny = Math.cos(q.a);   // 進む向きの右（前進側）
      if (q.vd) { cb.fillStyle = 'rgba(8,10,16,.92)'; cb.beginPath(); cb.ellipse(x1 + nx * 0.5 * Rs, y1 + ny * 0.5 * Rs, 0.42 * Rs, 0.2 * Rs, q.a, 0, 7); cb.fill(); }
      if (q.fl) {
        cb.fillStyle = 'rgba(210,218,230,.95)';
        for (const sg of [-1, 1]) {
          const r = (1.2 + 1.6 * q.j) * s, bx = x1 + sg * nx * (Rs + r), by = y1 + sg * ny * (Rs + r);
          cb.beginPath(); for (let k = 0; k < 6; k++) { const an = q.a + k * 1.047, rr = r * (0.7 + 0.3 * ((k * 7 + Math.round(q.j * 10)) % 3)), x = bx + Math.cos(an) * rr * 1.5, y = by + Math.sin(an) * rr; if (k) cb.lineTo(x, y); else cb.moveTo(x, y); }
          cb.closePath(); cb.fill();
        }
      }
    }
    const hole = (g, h) => { cb.fillStyle = '#1d232c'; cb.beginPath(); cb.arc(h.x * g.W, h.y * g.W, 0.9 * g.Rp, 0, 7); cb.fill(); };
    function refit() {
      const g = geo(), d = st.cv.width / g.W;
      for (const [cv, cx] of [[lA, ca], [lB, cb]]) { cv.width = st.cv.width; cv.height = st.cv.height; cx.setTransform(d, 0, 0, d, 0, 0); }
      let p = null; for (const q of smp) { paintS(g, p && p.k === q.k ? p : null, q); p = q; }
      for (const h of holes) hole(g, h);
    }
    st.onfit = refit; refit();
    function reset() { smp = []; holes = []; cover.fill(0); bad.fill(0); t0 = t1 = -1; nVoid = nFlash = 0; tool = null; plunge = 0; ca.clearRect(0, 0, st.W, st.H); cb.clearRect(0, 0, st.W, st.H); }
    const covered = () => { let n = 0; for (let i = 0; i < SEAM; i++) n += cover[i]; return n / SEAM; };
    function seam(g, p, q) {   // 前の点 p から q までを、細かく刻んで調べる
      const L = g.sx1 - g.sx0, x1 = q.x * g.W, y1 = q.y * g.W, x0 = p ? p.x * g.W : x1, y0 = p ? p.y * g.W : y1, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (0.5 * g.Rs)));
      for (let k = 1; k <= n; k++) {
        const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
        if (Math.abs(y - g.sy) > 0.6 * g.Rs) continue;
        for (let i = Math.max(0, Math.floor((x - 0.8 * g.Rs - g.sx0) / L * SEAM)); i <= Math.min(SEAM - 1, Math.floor((x + 0.8 * g.Rs - g.sx0) / L * SEAM)); i++) { cover[i] = 1; if (q.vd || q.fl) bad[i] = 1; }
      }
      if (goal === 'seam') { const n = covered(); if (t0 < 0 && n > 0) t0 = now; if (t1 < 0 && n >= 0.97) t1 = now; }
    }
    // 点数: つなげた割合（97% で全部とみなす）から、欠陥の割合と、3秒を超えた分（1秒 4 点）を引き、欠陥があればさらに 20 点引く。
    // こうすると、合格（欠陥なしで8秒以内）がちょうど 80 点以上になる
    const passed = tm => t1 >= 0 && !bad.some(x => x) && tm <= LIMIT;
    const grade = tm => { const c = bad.reduce((a, x) => a + x, 0) / SEAM; return clamp(pts(Math.min(1, covered() / 0.97) - c - 0.04 * Math.max(0, tm - 3) - (c ? 0.2 : 0), 0.8), 0, 100); };
    function addSample(g, K, vd, fl) {
      const p = smp[smp.length - 1], q = { x: tool.x / g.W, y: tool.y / g.W, a: ang, K, vd, fl, k: stroke, t: now, j: R() };
      smp.push(q); if (vd) nVoid++; if (fl) nFlash++;
      const pp = p && p.k === q.k ? p : null; paintS(g, pp, q); seam(g, pp, q);
    }
    // 右上の拡大図: 工具のピンから見た材料の流れ。進む向きを右にそろえる（下が前進側）。工具が下に来たら、すかす
    function inset(ctx, g, U, O) {
      const { W, H, s, Rs, Rp } = g, ix0 = 0.6 * W, iy0 = 0.05 * H, iw = 0.37 * W, ih = 0.4 * H, cx = ix0 + 0.5 * iw, cy = iy0 + 0.56 * ih, k = Math.min(iw / 9.6, ih / 6.8), K = O / (2 * Math.max(U, 1e-3));
      ctx.save();
      if (tool && tool.x > ix0 - Rs && tool.y < iy0 + ih + Rs) ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#4a5670'; ctx.fillRect(ix0, iy0, iw, ih);
      ctx.save(); ctx.beginPath(); ctx.rect(ix0, iy0, iw, ih); ctx.clip();
      ctx.lineCap = 'round'; ctx.lineWidth = Math.max(1.2, 1.3 * s); const mm = 0.7 * k;
      for (const ci of [0, 1]) {   // 色の粒 = 材料。青は後退側、橙は前進側から来たもの
        ctx.strokeStyle = ci ? 'rgba(255,190,110,.95)' : 'rgba(130,190,255,.95)'; ctx.beginPath();
        for (const p of P) { if (p.c !== ci) continue; const x = cx + p.x * k, y = cy + p.y * k; let dx = p.vx * k * 0.07, dy = p.vy * k * 0.07; const m = Math.hypot(dx, dy); if (m > mm) { dx *= mm / m; dy *= mm / m; } ctx.moveTo(x, y); ctx.lineTo(x - dx, y - dy); }
        ctx.stroke();
      }
      if (K < 0.8 && U > 0.08) { ctx.fillStyle = 'rgba(8,10,16,.92)'; ctx.beginPath(); ctx.ellipse(cx - 1.35 * k, cy + 0.75 * k, 0.6 * k, 0.32 * k, -0.5, 0, 7); ctx.fill(); }   // 材料が回り込みきれない所（前進側の後ろ）
      ctx.strokeStyle = 'rgba(230,236,245,.45)'; ctx.lineWidth = 1; ctx.setLineDash([3 * s, 3 * s]); ctx.beginPath(); ctx.arc(cx, cy, Rs / Rp * k, 0, 7); ctx.stroke(); ctx.setLineDash([]);   // 肩の外周
      const pg = ctx.createRadialGradient(cx - 0.3 * k, cy - 0.3 * k, 0, cx, cy, k); pg.addColorStop(0, '#e8edf5'); pg.addColorStop(1, '#6c7a90');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(cx, cy, k, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(40,52,72,.8)'; ctx.lineWidth = Math.max(1, 1.1 * s); ctx.beginPath();
      for (let i = 0; i < 3; i++) { const an = -phi + i * 2.094; ctx.moveTo(cx + Math.cos(an) * 0.2 * k, cy + Math.sin(an) * 0.2 * k); ctx.lineTo(cx + Math.cos(an - 0.7) * 0.85 * k, cy + Math.sin(an - 0.7) * 0.85 * k); }
      ctx.stroke(); ctx.restore();
      ctx.fillStyle = 'rgba(40,48,66,.8)'; ctx.fillRect(ix0, iy0, iw, Math.max(17 * s, 16));   // 見出しの帯（流れの粒と重なっても読めるように）
      ctx.strokeStyle = 'rgba(159,208,255,.6)'; ctx.lineWidth = 1; ctx.strokeRect(ix0 + 0.5, iy0 + 0.5, iw - 1, ih - 1);
      label(ctx, '拡大図（進む向き →）', ix0 + 5 * s, iy0 + 13 * s, 9.5 * s, '#f3f7fd');
      label(ctx, '後退側', ix0 + iw - 5 * s, cy - 1.9 * k, 9.5 * s, '#9fd0ff', 'right');
      label(ctx, '前進側', ix0 + iw - 5 * s, cy + 1.9 * k + 9 * s, 9.5 * s, '#ffc98a', 'right');
      ctx.restore();
    }
    group(card, 'goal', val => { goal = val; reset(); });
    buttons(card, '[data-a="reset"]', () => reset());
    drag(st, {
      down: p => { if (goal === 'seam' && t1 >= 0) reset(); ptr = { x: p.x, y: p.y, hover: false }; down = true; },
      move: (p, hov) => { ptr = { x: p.x, y: p.y, hover: hov }; },
      up: () => { down = false; },
      leave: () => { if (!down) ptr = null; }
    });
    loop(card, (dt, raw) => {
      const { ctx } = st, g = geo(), { W, H, s, Rs, Rp } = g, O = Om();
      now += raw;
      if (down && ptr && raw > 0) {
        if (!tool) { tool = { x: ptr.x, y: ptr.y }; plunge = 0; hot = -0.6; us = 0; stroke++; }
        plunge = Math.min(1, plunge + raw / 0.3);
        const ox = tool.x, oy = tool.y, m = follow(tool, ptr.x, ptr.y, 0.45 * W, raw);   // 押し込んでいる間もついていく（押し込んだ後に追いつこうと急に動き、空洞が出ないように）
        if (m > 0.05 * s) ang = turn(ang, Math.atan2(tool.y - oy, tool.x - ox), Math.min(1, raw * 10));
        us += (m / raw - us) * (1 - Math.exp(-raw / 0.25));
        if (plunge >= 1) {
          const U = us / (0.1 * W), K = O / (2 * Math.max(U, 1e-3));
          hot = K > 4 ? hot + raw : Math.max(Math.min(hot, 0), hot - 2 * raw);
          const vd = U > 0.08 && K < 0.8, fl = hot > 0.4, p = smp[smp.length - 1];
          if (!p || p.k !== stroke || Math.hypot(tool.x - p.x * W, tool.y - p.y * W) >= 0.25 * Rp || (fl && now - p.t > 0.15)) addSample(g, K, vd, fl);
        }
      } else if (!down && tool) { if (plunge >= 1) { const h = { x: tool.x / W, y: tool.y / W }; holes.push(h); hole(g, h); } tool = null; plunge = 0; us = 0; }
      if (tool && plunge >= 1) Ushow = us / (0.1 * W);
      if (dt > 0) {   // 拡大図の材料の流れ（工具から見た座標で動かす。溶接していない間は、最後の送りの速さのまま）
        const U = Ushow, hh = dt * 0.6;
        for (const p of P) {
          const n = p.x * p.x + p.y * p.y < 2.6 ? 3 : 1, h = hh / n;
          for (let k = 0; k < n; k++) { const a = vel(p.x, p.y, U, O), b = vel(p.x + 0.5 * h * a[0], p.y + 0.5 * h * a[1], U, O); p.x += h * b[0]; p.y += h * b[1]; p.vx = b[0]; p.vy = b[1]; }
          const rr = p.x * p.x + p.y * p.y; if (rr < 1.0404) { const f = 1.02 / Math.sqrt(rr); p.x *= f; p.y *= f; }
          if (p.x < -4.9 || Math.abs(p.y) > 3.6) spawn(p, false);
        }
      }
      phi += dt * O * 1.4;
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#5a667c'); bg.addColorStop(1, '#46526a'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1; ctx.beginPath(); for (let y = 3; y < H; y += 5) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
      ctx.strokeStyle = 'rgba(20,26,38,.8)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(0, g.sy); ctx.lineTo(W, g.sy); ctx.stroke();
      if (goal === 'seam') {
        ctx.setLineDash([5 * s, 4 * s]); ctx.strokeStyle = 'rgba(255,214,120,.9)'; ctx.lineWidth = 1.6 * s; ctx.beginPath(); ctx.moveTo(g.sx0, g.sy); ctx.lineTo(g.sx1, g.sy); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); for (const x of [g.sx0, g.sx1]) { ctx.moveTo(x, g.sy - 1.3 * Rs); ctx.lineTo(x, g.sy + 1.3 * Rs); } ctx.stroke();
      }
      ctx.drawImage(lA, 0, 0, W, H); ctx.drawImage(lB, 0, 0, W, H);
      if (tool) {
        const c = Math.cos(ang), sn = Math.sin(ang), sh = Rs * (1 + 0.18 * (1 - plunge));   // 押し込む前は、少し大きく（手前に）見せる
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(tool.x + (2 + 5 * (1 - plunge)) * s, tool.y + (3 + 7 * (1 - plunge)) * s, sh, 0, 7); ctx.fill();
        const gr = ctx.createRadialGradient(tool.x - 0.3 * sh, tool.y - 0.3 * sh, 0, tool.x, tool.y, sh); gr.addColorStop(0, '#e8edf5'); gr.addColorStop(1, '#6c7a90');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(tool.x, tool.y, sh, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(40,52,72,.7)'; ctx.lineWidth = 1.3 * s; ctx.beginPath();   // 肩の渦巻きの溝（回っているのが分かるように）
        for (let k = 0; k < 3; k++) { const a0 = -phi + k * 2.094; for (let i = 0; i <= 10; i++) { const r = sh * (0.25 + 0.65 * i / 10), an = a0 - i * 0.22, x = tool.x + Math.cos(an) * r, y = tool.y + Math.sin(an) * r; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } }
        ctx.stroke();
        if (plunge >= 1) { label(ctx, '前進側', tool.x - sn * 3.9 * Rp, tool.y + c * 3.9 * Rp + 4 * s, 10 * s, '#ffc98a', 'center'); label(ctx, '後退側', tool.x + sn * 3.9 * Rp, tool.y - c * 3.9 * Rp + 4 * s, 10 * s, '#9fd0ff', 'center'); }
      } else if (ptr && ptr.hover) { ctx.strokeStyle = 'rgba(243,247,253,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ptr.x, ptr.y, Rs, 0, 7); ctx.stroke(); }
      inset(ctx, g, Ushow, O);
      caption(ctx, st, '上から見た2枚の板');
      const tm = t0 < 0 ? 0 : (t1 >= 0 ? t1 : now) - t0;
      mark(goal === 'seam' ? grade(tm) : null, passed(tm));
      if (goal === 'seam') label(ctx, `${tm.toFixed(1)} 秒`, g.sx0, g.sy + 1.6 * Rs + 12 * s, 12 * s, tm > LIMIT ? '#ffb36b' : '#f3f7fd');

      const U = us / (0.1 * W), K = O / (2 * Math.max(U, 1e-3)), kt = K > 9.9 ? '10 以上' : K.toFixed(1);
      if (goal === 'seam' && t1 >= 0) {
        const b = bad.some(x => x);
        if (b) say(`${tm.toFixed(1)} 秒。継ぎ目に欠陥が出ました（黒い空洞か、縁のばり）。回転と送りの比を 0.8〜4 に保とう`, 'ng');
        else if (tm > LIMIT) say(`${tm.toFixed(1)} 秒。欠陥はありませんが、${LIMIT} 秒を超えました。回転を上げて、もう少し速く`, 'ng');
        else say(`${tm.toFixed(1)} 秒で、欠陥なしでつなげました。合格です`, 'ok');
      } else if (tool && plunge >= 1) {
        const pre = goal === 'seam' && t0 >= 0 ? `継ぎ目 ${pct(covered())}%　${tm.toFixed(1)} 秒。` : '';
        if (U < 0.08) say(pre + (hot > 0.4 ? '止まったままなので熱が入りすぎ、縁にばりが出ています' : '工具が止まっています。押したまま動かして進めよう'), hot > 0.4 ? 'ng' : '');
        else say(pre + `回転と送りの比 ${kt}（0.8〜4 がよい）` + (K < 0.8 ? '。速すぎて、前進側に空洞が出ています' : hot > 0.4 ? '。遅すぎて熱が入りすぎ、ばりが出ています' : ''), K < 0.8 || hot > 0.4 ? 'ng' : '');
      } else if (tool) say('工具を押し込んでいます');
      else if (goal === 'seam') say(t0 >= 0 ? `継ぎ目 ${pct(covered())}%。押したまま続きを進めよう` : `点線の継ぎ目を、端から端まで ${LIMIT} 秒以内に、空洞もばりも出さずにつなごう`);
      else if (!smp.length) say('板の上を押したまま動かすと、回る工具が押し込まれ、材料をかき混ぜながら進みます');
      else say(nVoid ? '黒い所が空洞（トンネル欠陥）です。回転に対して速すぎると、材料が工具の後ろへ回り込みきれません' : nFlash ? '縁の白い粒がばりです。遅すぎたり止まったりすると、熱が入りすぎます' : '欠陥なしでつながりました。工具の後ろの半円の模様は、1回転ごとの跡です', nVoid || nFlash ? 'ng' : 'ok');
    });
    autoBtn(card, async () => {
      card.querySelector('[data-g="goal"][data-v="seam"]').click(); rot.value = 60; await sleep(300);
      const g = geo(), xa = 0.05 * g.W, xb = 0.95 * g.W;
      ptr = { x: xa, y: g.sy, hover: false }; down = true; await sleep(450);
      await glide((xb - xa) / (0.13 * g.W), f => { ptr = { x: xa + (xb - xa) * f, y: g.sy, hover: false }; });
      await sleep(150); down = false; ptr = null; await sleep(1000);
    });
    STATE['d-fsw'] = () => { const tm = t0 < 0 ? 0 : (t1 >= 0 ? t1 : now) - t0; return { goal, cover: covered(), voids: nVoid, flashes: nFlash, time: tm, done: t1 >= 0, pass: passed(tm), points: goal === 'seam' ? grade(tm) : null, K: Om() / (2 * Math.max(us / (0.1 * st.W), 1e-3)), sy: 0.6 }; };
  })();

  // ---- デジタルツイン ----
  // 4辺を支えた正方形の板に、おもり（点の荷重 P）を置く。たわみ w = P Σ sin(mπξ)sin(nπη)sin(mπx)sin(nπy)/(m²+n²)²（m, n ≤ 5）。
  // センサーの値には ±6% の誤差を入れる。ツインは 25×25 の候補の位置ごとに、測った値に最もよく合う P を閉じた式で求め、
  // 残差の最も小さい位置を、さらに細かく探して推定する。おもりの位置から 0.08 以内なら「当たり」
  if (card('d-twin')) (function () {
    const card = document.getElementById('d-twin'), st = stage(card, 0.63, 40), mark = scorer(st, '「当てっこ20回」で点数が出ます'), say = sayer(card.querySelector('.out'));
    const NM = 5, MN = NM * NM, NG = 64, GC = 25, MAXS = 4, HIT = 0.08;
    const KK = new Float64Array(MN); { let j = 0; for (let m = 1; m <= NM; m++) for (let n = 1; n <= NM; n++) KK[j++] = 1 / ((m * m + n * n) ** 2); }
    const basis = (x, y, out) => { let j = 0; for (let m = 1; m <= NM; m++) { const a = Math.sin(m * Math.PI * x); for (let n = 1; n <= NM; n++) out[j++] = a * Math.sin(n * Math.PI * y); } return out; };
    const load = (x, y) => { const b = basis(x, y, new Float64Array(MN)); for (let j = 0; j < MN; j++) b[j] *= KK[j]; return b; };
    const dot = (a, b) => { let s = 0; for (let j = 0; j < MN; j++) s += a[j] * b[j]; return s; };
    const CAND = []; for (let j = 0; j < GC; j++) for (let i = 0; i < GC; i++) { const x = 0.05 + 0.9 * (i + 0.5) / GC, y = 0.05 + 0.9 * (j + 0.5) / GC; CAND.push({ x, y, b: load(x, y) }); }
    const GRID = []; for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) GRID.push(basis((i + 0.5) / NG, (j + 0.5) / NG, new Float64Array(MN)));
    const offT = document.createElement('canvas'), offE = document.createElement('canvas'); offT.width = offT.height = offE.width = offE.height = NG;
    let wt = { x: 0.65, y: 0.28 }, sens = [[0.25, 0.5], [0.5, 0.5], [0.75, 0.5]], est = null, err = 0, mirror = false, dirty = true, dragW = false, msg = '', test = null, wmax = 1;
    const noise = (k, q) => 0.06 * Math.sin(5.3 + 2.1 * k + 9.7 * wt.x + 13.1 * wt.y + 4.3 * q[0] - 7.9 * q[1]);
    function paint(cv, lb, setMax) {
      const x = cv.getContext('2d'), im = x.createImageData(NG, NG), D = im.data, vals = new Float64Array(NG * NG);
      let m = 0; for (let c = 0; c < NG * NG; c++) { vals[c] = dot(GRID[c], lb); if (vals[c] > m) m = vals[c]; }
      if (setMax) wmax = m || 1;
      for (let c = 0; c < NG * NG; c++) { const col = ramp(SEQ, Math.round(clamp(vals[c] / wmax, 0, 1) * 7) / 7), k = 4 * c; D[k] = col[0]; D[k + 1] = col[1]; D[k + 2] = col[2]; D[k + 3] = 255; }
      x.putImageData(im, 0, 0);
    }
    function update() {
      const lb = load(wt.x, wt.y), SB = sens.map(q => basis(q[0], q[1], new Float64Array(MN))), mv = SB.map((b, k) => dot(b, lb) * (1 + noise(k, sens[k])));
      paint(offT, lb, true);
      if (sens.length >= 3) {
        let best = null;
        const tryAt = (x, y, b) => {
          b = b || load(x, y); let gm = 0, gg = 0, mm = 0;
          for (let k = 0; k < SB.length; k++) { const gv = dot(SB[k], b); gm += gv * mv[k]; gg += gv * gv; mm += mv[k] * mv[k]; }
          const r = gg > 1e-12 ? mm - gm * gm / gg : mm; if (!best || r < best.r) best = { r, x, y, P: gg > 1e-12 ? gm / gg : 0 };
        };
        for (const c of CAND) tryAt(c.x, c.y, c.b);
        for (let stp = 0.9 / GC / 2; stp > 0.002; stp /= 2) { const b0 = best; for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) if (dx || dy) tryAt(clamp(b0.x + dx * stp, 0.03, 0.97), clamp(b0.y + dy * stp, 0.03, 0.97)); }
        est = best; err = Math.hypot(est.x - wt.x, est.y - wt.y); mirror = err >= HIT && Math.hypot(est.x - wt.x, est.y - (1 - wt.y)) < HIT;
        const eb = load(est.x, est.y); for (let j = 0; j < MN; j++) eb[j] *= est.P; paint(offE, eb, false);
      } else est = null;
      dirty = false;
    }
    // センサーがほぼ一列か（いちばん離れた2つを結ぶ線から、どれも 0.05 以内）
    const inLine = () => { let i0 = 0, j0 = 1, dm = -1; for (let i = 0; i < sens.length; i++) for (let j = i + 1; j < sens.length; j++) { const d = Math.hypot(sens[i][0] - sens[j][0], sens[i][1] - sens[j][1]); if (d > dm) { dm = d; i0 = i; j0 = j; } } const [a1, b1] = sens[i0], [a2, b2] = sens[j0]; return sens.every(q => Math.abs((a2 - a1) * (b1 - q[1]) - (a1 - q[0]) * (b2 - b1)) / (dm || 1) < 0.05); };
    const geo = () => { const W = st.W, H = st.H, s = W / 360, P = Math.min(0.4 * W, 0.7 * H), lx = Math.max(0.06 * W, 34); return { W, H, s, P, lx, rx: 0.94 * W - P, py: (H + 40 + 0.05 * W - P) / 2 }; };   // 板の上に、点数の場所（40px + 幅の 0.05 倍）を空ける
    const onPlate = (g, p) => { const u = (p.x - g.lx) / g.P, v = (p.y - g.py) / g.P; return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { u, v } : null; };
    drag(st, {
      down: p => {
        if (test && !test.done) return;
        const g = geo(), q = onPlate(g, p); if (!q) return;
        if (test) test = null;
        if (Math.hypot(q.u - wt.x, q.v - wt.y) < 0.09) { dragW = true; return; }
        const i = sens.findIndex(r => Math.hypot(r[0] - q.u, r[1] - q.v) < 0.07);
        if (i >= 0) sens.splice(i, 1); else if (sens.length < MAXS) sens.push([clamp(q.u, 0.03, 0.97), clamp(q.v, 0.03, 0.97)]); else { msg = 'センサーは4つまでです。置いたセンサーを押すと外せます'; return; }
        msg = ''; dirty = true;
      },
      move: p => { if (!dragW) return; const g = geo(); wt = { x: clamp((p.x - g.lx) / g.P, 0.06, 0.94), y: clamp((p.y - g.py) / g.P, 0.06, 0.94) }; dirty = true; },
      up: () => { dragW = false; }
    });
    async function runTest() {
      if (test && !test.done) return;
      if (sens.length < 3) { msg = 'センサーを3つ以上置いてから、当てっこを始めよう'; return; }
      const rr = rnd(77); msg = ''; test = { k: 0, hits: [], done: false };
      for (let k = 0; k < 20; k++) { wt = { x: 0.1 + 0.8 * rr(), y: 0.1 + 0.8 * rr() }; update(); test.hits.push(err < HIT); test.k = k + 1; card.dispatchEvent(new Event('tk:wake')); await sleep(260); }
      test.done = true;
    }
    buttons(card, '[data-a="test"]', () => { runTest(); });
    buttons(card, '[data-a="clear"]', () => { if (test && !test.done) return; sens = []; test = null; msg = ''; dirty = true; });
    loop(card, () => {
      if (dirty) update();
      const { ctx, W, H } = st, g = geo(), s = g.s, P = g.P, at = (ox, q) => [ox + q.x * P, g.py + q.y * P];
      band(ctx, W, H);
      label(ctx, '本物の板（上から見る）', g.lx, g.py - 7 * s, 11 * s);
      label(ctx, 'デジタルツイン（計算の中）', g.rx, g.py - 7 * s, 11 * s);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(offT, g.lx, g.py, P, P);
      if (est) ctx.drawImage(offE, g.rx, g.py, P, P);
      else { ctx.fillStyle = 'rgba(4,11,29,.6)'; ctx.fillRect(g.rx, g.py, P, P); label(ctx, 'センサーが3つ以上で', g.rx + P / 2, g.py + P / 2 - 4 * s, 11 * s, 'rgba(180,198,226,.75)', 'center'); label(ctx, '推定を始めます', g.rx + P / 2, g.py + P / 2 + 12 * s, 11 * s, 'rgba(180,198,226,.75)', 'center'); }
      ctx.strokeStyle = 'rgba(109,182,255,.5)'; ctx.lineWidth = 1; ctx.strokeRect(g.lx + 0.5, g.py + 0.5, P, P); ctx.strokeRect(g.rx + 0.5, g.py + 0.5, P, P);
      for (const q of sens) for (const [ox, al] of [[g.lx, 1], [g.rx, 0.5]]) {
        const [x, y] = at(ox, { x: q[0], y: q[1] });
        ctx.fillStyle = `rgba(255,255,255,${al})`; ctx.beginPath(); ctx.arc(x, y, 4.2 * s, 0, 7); ctx.fill(); ctx.strokeStyle = `rgba(6,19,48,${al})`; ctx.lineWidth = 1.6 * s; ctx.stroke();
      }
      const [wx, wy] = at(g.lx, wt), wr = 0.06 * P;
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(wx + 2 * s, wy + 3 * s, wr, 0, 7); ctx.fill();
      const wg = ctx.createRadialGradient(wx - 0.35 * wr, wy - 0.35 * wr, 0, wx, wy, wr); wg.addColorStop(0, '#eef2f8'); wg.addColorStop(1, '#5a6579');
      ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 7); ctx.fill();
      label(ctx, 'おもり', wx, wy - wr - 4 * s, 10 * s, '#f3f7fd', 'center');
      if (est) {   // ツインの側: 推定した位置（点線の輪）と、本当の位置（うすい丸）
        const [tx, ty] = at(g.rx, wt), [ex, ey] = at(g.rx, est);
        ctx.fillStyle = 'rgba(238,242,248,.28)'; ctx.beginPath(); ctx.arc(tx, ty, wr, 0, 7); ctx.fill();
        if (err >= HIT) { ctx.setLineDash([3 * s, 3 * s]); ctx.strokeStyle = 'rgba(255,179,107,.9)'; ctx.lineWidth = 1.2 * s; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(ex, ey); ctx.stroke(); ctx.setLineDash([]); }
        ctx.strokeStyle = err < HIT ? '#9fe8a8' : '#ffb36b'; ctx.lineWidth = 2 * s; ctx.setLineDash([4 * s, 3 * s]); ctx.beginPath(); ctx.arc(ex, ey, wr * 1.15, 0, 7); ctx.stroke(); ctx.setLineDash([]);
        label(ctx, '推定', ex, ey - wr * 1.15 - 4 * s, 10 * s, err < HIT ? '#9fe8a8' : '#ffb36b', 'center');
      }
      if (test) for (let k = 0; k < 20; k++) {
        const x = W / 2 + (k - 9.5) * 10 * s, y = g.py + P + 11 * s;
        ctx.fillStyle = k < test.hits.length ? (test.hits[k] ? '#9fe8a8' : '#ffb36b') : 'rgba(255,255,255,.15)'; ctx.beginPath(); ctx.arc(x, y, 3.2 * s, 0, 7); ctx.fill();
      }
      label(ctx, '色: 明るいほど大きくたわむ。白い点はセンサー', W / 2, H - 5 * s, 10 * s, 'rgba(180,198,226,.75)', 'center');
      const hits = test ? test.hits.filter(Boolean).length : 0;
      mark(test ? hits * 5 : null, !!(test && test.done) && hits >= 18);   // 1回当たるごとに 5 点
      if (msg) say(msg, 'ng');
      else if (test && test.done) say(`20回中 ${hits}回当たりました。` + (hits >= 18 ? '合格です' : '18回以上で合格。センサーの置き場所を変えてみよう'), hits >= 18 ? 'ok' : 'ng');
      else if (test) say(`当てっこ ${test.k}/20　当たり ${hits}`);
      else if (!est) say('センサーが足りません。板のおもり以外の所を押して、3つ以上置こう', 'ng');
      else if (mirror) say(`推定の外れ ${pct(err)}%。上下を取り違えています（センサーが一列だと、上下の区別がつきません）`, 'ng');
      else if (err < HIT) say(`推定の外れ ${pct(err)}%。当たっています。おもりを動かしても当たるか、試してみよう`, 'ok');
      else if (inLine()) say(`推定の外れ ${pct(err)}%。センサーが一列に並んでいると、測った値だけでは位置が決まりません。並びをくずしてみよう`, 'ng');
      else say(`推定の外れ ${pct(err)}%。センサーの置き場所を変えてみよう`, 'ng');
    }, () => !!(test && !test.done));
    autoBtn(card, async () => {
      if (test && !test.done) return;
      sens = []; test = null; msg = ''; dirty = true; await sleep(300);
      for (const q of [[0.5, 0.2], [0.8, 0.5], [0.5, 0.8], [0.2, 0.5]]) { sens.push(q); dirty = true; await sleep(300); }   // 広いひし形（一列でも、真ん中に固まってもいない）
      await glide(1.8, f => { const a = f * 2 * Math.PI; wt = { x: 0.5 + 0.3 * Math.cos(a), y: 0.5 + 0.3 * Math.sin(a) }; dirty = true; });
      await runTest(); await sleep(800);
    });
    STATE['d-twin'] = () => ({ sensors: sens.length, err, mirror, est: !!est, test: test && { k: test.k, hits: test.hits.filter(Boolean).length, done: test.done }, pass: !!(test && test.done && test.hits.filter(Boolean).length >= 18), plate: (() => { const g = geo(); return [g.lx / g.W, g.py / g.H, g.P / g.W, g.P / g.H]; })(), wt: [wt.x, wt.y] });
  })();

  // ---- 金属AM ----
  // 台の板の上を 160 本の柱（高さ h、単位は1層の厚さ）に分け、押している間、トーチの下に毎秒 dh = 10·(σ0/σ)·exp(-d²/2σ²) だけ積もらせる
  // （d は柱の番号の差、σ = σ0(1 + T)、σ0 = 2.2）。熱い所ほど広く低く積もる。熱 T は積もらせた所で上がり、e^(-t/2.5) で冷め
  // （「待つ」の間は8倍速く）、横へ伝わる。T > 0.5 の所は高さがならされて流れる（だれ）。台の板の反りは、積んだ量に比例させて描く
  if (card('d-am')) (function () {
    const card = document.getElementById('d-am'), st = stage(card, 0.62), mark = scorer(st), say = sayer(card.querySelector('.out'));
    const NX = 160, S0 = 2.2, Q = 10, HMAX = 30;
    const h = new Float64Array(NX), T = new Float64Array(NX), tg = new Float64Array(NX), tmp = new Float64Array(NX);
    const TG = { wall: [[0.25, 0.75, 8]], steps: [[0.15, 0.38, 4], [0.38, 0.62, 8], [0.62, 0.85, 12]], pillars: [[0.2, 0.3, 14], [0.7, 0.8, 14]] };
    const START = { free: '押したまま左右に動かすと、トーチの下に金属が積もります', wall: '点線の壁に合わせて積もう。行ったり来たりして、1層ずつ', steps: '点線の階段に合わせて積もう。高い段ほど、何度も通る', pillars: '2本の柱を細く高く積もう。片方ずつ交互に積むと、冷める間ができます' };
    let goal = 'free', ptr = null, down = false, fire = false, tx = -1, waitT = 0, score = 0;
    const geo = () => { const W = st.W, H = st.H; return { W, H, s: W / 360, x0: 0.08 * W, x1: 0.92 * W, cw: 0.84 * W / NX, yp: 0.86 * H, hs: 0.021 * H }; };
    function reset() { h.fill(0); T.fill(0); waitT = 0; score = 0; }
    function setGoal(v) { goal = v; tg.fill(0); if (TG[v]) for (const [a, b, z] of TG[v]) for (let i = 0; i < NX; i++) { const u = (i + 0.5) / NX; if (u >= a && u < b) tg[i] = z; } reset(); }
    const maxOf = a => { let m = 0; for (let i = 0; i < NX; i++) if (a[i] > m) m = a[i]; return m; };
    group(card, 'goal', setGoal);
    buttons(card, '[data-a="reset"]', () => reset());
    buttons(card, '[data-a="wait"]', () => { waitT = 1.2; });
    drag(st, {
      down: p => { ptr = { x: p.x, y: p.y, hover: false }; tx = p.x; down = true; },
      move: (p, hov) => { ptr = { x: p.x, y: p.y, hover: hov }; },
      up: (p, type) => { down = false; if (type === 'mouse' && ptr) ptr.hover = true; else ptr = null; },   // 指を離したら、ノズルの絵は消す
      leave: () => { if (!down) ptr = null; }
    });
    loop(card, (dt, raw) => {
      const { ctx } = st, g = geo(), { W, H, s } = g;
      if (ptr) { if (tx < 0) tx = ptr.x; const d = ptr.x - tx; tx += Math.sign(d) * Math.min(Math.abs(d), 0.6 * W * raw); }
      const on = (down || fire) && tx >= g.x0 - 8 * s && tx <= g.x1 + 8 * s, ci = (tx - g.x0) / g.cw - 0.5;
      if (on && dt > 0) {
        const sg = S0 * (1 + clamp(T[clamp(Math.round(ci), 0, NX - 1)], 0, 1.2)), a = Q * dt * S0 / sg;
        for (let i = Math.max(0, Math.floor(ci - 4 * sg)); i <= Math.min(NX - 1, Math.ceil(ci + 4 * sg)); i++) { const d = i - ci; h[i] = Math.min(HMAX, h[i] + a * Math.exp(-d * d / (2 * sg * sg))); }
        for (let i = Math.max(0, Math.floor(ci - 16)); i <= Math.min(NX - 1, Math.ceil(ci + 16)); i++) { const d = i - ci; T[i] += 1.4 * dt * Math.exp(-d * d / 32); }
      }
      // 冷める・横へ伝わる・だれる（細かく刻んで安定に）
      const kc = waitT > 0 ? 8 : 1; if (waitT > 0) waitT -= dt;
      const nsub = Math.max(1, Math.ceil(dt / 0.008));
      for (let k = 0; k < nsub; k++) {
        const h1 = dt / nsub;
        tmp.set(T);
        for (let i = 0; i < NX; i++) { const l = tmp[Math.max(0, i - 1)], r = tmp[Math.min(NX - 1, i + 1)]; T[i] = clamp(tmp[i] + h1 * (25 * (l - 2 * tmp[i] + r) - kc * tmp[i] / 2.5), 0, 1.2); }
        for (let i = 0; i < NX - 1; i++) { const kk = Math.min(T[i], T[i + 1]) - 0.5; if (kk <= 0) continue; const f = Math.min(0.24, 30 * kk * h1) * (h[i] - h[i + 1]); h[i] -= f; h[i + 1] += f; }
      }
      let vol = 0, ae = 0, at = 0; for (let i = 0; i < NX; i++) { vol += h[i]; ae += Math.abs(h[i] - tg[i]); at += tg[i]; }
      if (at) score = clamp(1 - ae / at, 0, 1);
      const mh = maxOf(h), mT = maxOf(T), de = Math.min(0.07 * H, 0.0021 * vol * g.hs), xc = W / 2, half = 0.46 * W, ypl = x => g.yp - de * ((x - xc) / half) ** 2;
      band(ctx, W, H);
      caption(ctx, st, '横から見る（台の板の反りは拡大）', true);
      ctx.fillStyle = '#7b879b'; ctx.beginPath();
      for (let i = 0; i <= 40; i++) { const x = 0.04 * W + 0.92 * W * i / 40; if (i) ctx.lineTo(x, ypl(x)); else ctx.moveTo(x, ypl(x)); }
      for (let i = 40; i >= 0; i--) { const x = 0.04 * W + 0.92 * W * i / 40; ctx.lineTo(x, ypl(x) + 7 * s); }
      ctx.closePath(); ctx.fill();
      label(ctx, '台の板', 0.04 * W, g.yp + 21 * s, 10 * s);
      // 積んだ金属（層の線は、1層の厚さごと）
      const X = i => g.x0 + (i + 0.5) * g.cw, Y = i => ypl(X(i)) - h[i] * g.hs;
      ctx.beginPath(); ctx.moveTo(g.x0, ypl(g.x0)); for (let i = 0; i < NX; i++) ctx.lineTo(X(i), Y(i)); ctx.lineTo(g.x1, ypl(g.x1)); ctx.closePath();
      ctx.fillStyle = '#8f9bb0'; ctx.fill();
      if (mh > 1) {
        ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(40,48,62,.32)'; ctx.lineWidth = 1; ctx.beginPath();
        for (let k = 1; k <= mh; k++) for (let i = 0; i <= 24; i++) { const x = g.x0 + (g.x1 - g.x0) * i / 24, y = ypl(x) - k * g.hs; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.stroke(); ctx.restore();
      }
      ctx.strokeStyle = 'rgba(30,38,52,.5)'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < NX; i++) { if (i) ctx.lineTo(X(i), Y(i)); else ctx.moveTo(X(i), Y(i)); } ctx.stroke();
      for (let i = 0; i < NX; i++) { const t = T[i]; if (t < 0.06) continue; const y = Y(i); ctx.fillStyle = rgb(ramp(BEAD, 0.25 + 0.6 * Math.min(1, t)), Math.min(0.9, t)); ctx.fillRect(g.x0 + i * g.cw, y, g.cw + 0.6, (3 + 9 * Math.min(1, t)) * s); }   // 熱い所ほど赤く光る
      if (TG[goal]) {
        ctx.setLineDash([4 * s, 3 * s]); ctx.strokeStyle = 'rgba(255,214,120,.9)'; ctx.lineWidth = 1.4 * s; ctx.beginPath();
        for (let i = 0; i < NX; i++) {
          if (!tg[i]) continue;
          const xl = g.x0 + i * g.cw, xr = xl + g.cw, b = ypl(xl + g.cw / 2), y = b - tg[i] * g.hs;
          if (!i || !tg[i - 1]) { ctx.moveTo(xl, b); ctx.lineTo(xl, y); } else ctx.lineTo(xl, y);
          ctx.lineTo(xr, y); if (i === NX - 1 || !tg[i + 1]) ctx.lineTo(xr, b);
        }
        ctx.stroke(); ctx.setLineDash([]);
      }
      if (tx >= 0 && (ptr || fire)) {   // トーチ（下の面から少し上に浮かせる）
        const i = clamp(Math.round(ci), 0, NX - 1), yt = (tx >= g.x0 && tx <= g.x1 ? Y(i) : ypl(tx)) - 6 * s;
        ctx.fillStyle = '#3a4456'; ctx.fillRect(tx - 5 * s, yt - 32 * s, 10 * s, 22 * s);
        ctx.beginPath(); ctx.moveTo(tx - 5 * s, yt - 10 * s); ctx.lineTo(tx - 2 * s, yt - 2 * s); ctx.lineTo(tx + 2 * s, yt - 2 * s); ctx.lineTo(tx + 5 * s, yt - 10 * s); ctx.closePath(); ctx.fill();
        if (on) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          const r = ctx.createRadialGradient(tx, yt + 4 * s, 0, tx, yt + 4 * s, 18 * s); r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(0.3, 'rgba(255,200,120,.6)'); r.addColorStop(1, 'rgba(255,120,40,0)');
          ctx.fillStyle = r; ctx.beginPath(); ctx.arc(tx, yt + 4 * s, 18 * s, 0, 7); ctx.fill(); ctx.restore();
        }
      }
      mark(TG[goal] ? pts(score, 0.8) : null, score >= 0.8);
      if (!vol) say(START[goal]);
      else if (TG[goal]) { if (score >= 0.8) say(`形の一致 ${pts(score, 0.8)}%。合格です`, 'ok'); else say(`形の一致 ${pts(score, 0.8)}%` + (mT > 0.7 ? '。熱がたまって、積んだ金属が流れています。少し待とう' : ''), mT > 0.7 ? 'ng' : ''); }
      else say(`高さ ${mh.toFixed(1)} 層` + (mT > 0.7 ? '。熱がたまって、積んだ金属が流れています。少し待とう' : '。同じ所に続けて積むと、熱がたまって形がくずれます'), mT > 0.7 ? 'ng' : '');
    });
    autoBtn(card, async () => {
      card.querySelector('[data-g="goal"][data-v="wall"]').click(); await sleep(300);
      const g = geo(), xa = g.x0 + 0.25 * (g.x1 - g.x0) + 2 * g.cw, xb = g.x0 + 0.75 * (g.x1 - g.x0) - 2 * g.cw;
      ptr = { x: xa, y: 0, hover: false }; tx = xa;
      for (let k = 0; k < 8; k++) {
        const from = k % 2 ? xb : xa, to = k % 2 ? xa : xb;
        fire = true; await glide(Math.abs(to - from) / (0.3 * g.W), f => { ptr = { x: from + (to - from) * f, y: 0, hover: false }; }); fire = false;
        if (maxOf(T) > 0.55) { waitT = 1.2; await sleep(900); }
      }
      await sleep(600); ptr = null;
    });
    STATE['d-am'] = () => ({ goal, score, pass: !!TG[goal] && score >= 0.8, points: TG[goal] ? pts(score, 0.8) : null, maxH: maxOf(h), Tmax: maxOf(T), x0: 0.08, x1: 0.92 });
  })();
})();
