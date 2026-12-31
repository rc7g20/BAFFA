// ============================================================================
// 統計檢定（純函式，不碰 DOM；node 可 require）。以 R 核對過，見 CLAUDE.md
// ============================================================================
"use strict";
const Stats = (() => {
  const sum = (a) => a.reduce((x, y) => x + y, 0);

  // ---------------------------------------------------------------- 分布函數
  const LG = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
    x -= 1; let a = 0.99999999999980993; const t = x + 7.5;
    LG.forEach((c, i) => (a += c / (x + i + 1)));
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }
  /** 不完全 gamma 函數的上尾 Q(a, x) */
  function gammaQ(a, x) {
    if (!(x > 0)) return 1;
    const lead = Math.exp(-x + a * Math.log(x) - lgamma(a));
    if (x < a + 1) {
      let ap = a, d = 1 / a, s = d;
      for (let i = 0; i < 10000; i++) { ap += 1; d *= x / ap; s += d; if (Math.abs(d) < Math.abs(s) * 1e-15) break; }
      return Math.max(0, 1 - s * lead);
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, hh = d;
    for (let i = 1; i < 10000; i++) {
      const an = -i * (i - a); b += 2;
      d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
      d = 1 / d; const del = d * c; hh *= del; if (Math.abs(del - 1) < 1e-15) break;
    }
    return hh * lead;
  }
  const chi2P = (x, df) => gammaQ(df / 2, x / 2);              // 卡方上尾
  const normP2 = (z) => gammaQ(0.5, (z * z) / 2);              // 常態雙尾
  /** 正規化不完全 beta 函數 I_x(a, b) */
  function betaI(x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const lead = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    const cf = (x, a, b) => {
      let c = 1, d = 1 - ((a + b) * x) / (a + 1); if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let hh = d;
      for (let m = 1; m < 10000; m++) {
        let aa = (m * (b - m) * x) / ((a - 1 + 2 * m) * (a + 2 * m));
        d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; hh *= d * c;
        aa = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 1 + 2 * m));
        d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d;
        const del = d * c; hh *= del; if (Math.abs(del - 1) < 1e-15) break;
      }
      return hh;
    };
    return x < (a + 1) / (a + b + 2) ? (lead * cf(x, a, b)) / a : 1 - (lead * cf(1 - x, b, a)) / b;
  }
  const tP2 = (t, df) => betaI(df / (df + t * t), df / 2, 0.5);                    // t 雙尾
  const fP = (f, d1, d2) => (f <= 0 ? 1 : betaI(d2 / (d2 + d1 * f), d2 / 2, d1 / 2));   // F 上尾
  /** 雙尾 α 的常態臨界值 */
  function zCrit(alpha) { let lo = 0, hi = 40; for (let i = 0; i < 100; i++) { const m = (lo + hi) / 2; normP2(m) > alpha ? (lo = m) : (hi = m); } return (lo + hi) / 2; }

  // ---------------------------------------------------------------- 隨機（固定種子：同樣的資料每次結果相同）
  function rng(seed = 20261231) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  let LF = new Float64Array([0, 0]);
  function lfact(n) {      // ln(n!)，查表
    if (n >= LF.length) { const m = Math.max(n + 1, LF.length * 2), t = new Float64Array(m); t.set(LF); for (let i = LF.length; i < m; i++) t[i] = t[i - 1] + Math.log(i); LF = t; }
    return LF[n];
  }
  const hyperP = (x, n, K, N) => Math.exp(lfact(K) - lfact(x) - lfact(K - x) + lfact(N - K) - lfact(n - x) - lfact(N - K - n + x) - lfact(N) + lfact(n) + lfact(N - n));
  /** 超幾何分布抽樣：N 個中有 K 個成功，抽 n 個，傳回成功數（由眾數往兩側找） */
  function rHyper(n, K, N, rand) {
    const lo = Math.max(0, n + K - N), hi = Math.min(n, K);
    if (lo === hi) return lo;
    const mode = Math.min(hi, Math.max(lo, Math.floor(((n + 1) * (K + 1)) / (N + 2))));
    let u = rand(), up = mode, dn = mode, pu = hyperP(mode, n, K, N), pd = pu;
    u -= pu; if (u <= 0) return mode;
    for (;;) {
      let moved = false;
      if (up < hi) { pu *= ((K - up) * (n - up)) / ((up + 1) * (N - K - n + up + 1)); up += 1; u -= pu; if (u <= 0) return up; moved = true; }
      if (dn > lo) { pd *= (dn * (N - K - n + dn)) / ((K - dn + 1) * (n - dn + 1)); dn -= 1; u -= pd; if (u <= 0) return dn; moved = true; }
      if (!moved) return mode;   // 捨入誤差
    }
  }
  /** 固定列與欄合計，隨機產生列聯表 */
  function randTable(R, C, rand) {
    const left = R.slice(), out = R.map(() => new Array(C.length)); let N = sum(R);
    for (let j = 0; j < C.length; j++) {
      if (j === C.length - 1) { left.forEach((x, i) => (out[i][j] = x)); break; }
      let need = C[j], pool = N;
      for (let i = 0; i < R.length; i++) {
        const x = i === R.length - 1 ? need : need ? rHyper(need, left[i], pool, rand) : 0;
        out[i][j] = x; pool -= left[i]; left[i] -= x; need -= x;
      }
      N -= C[j];
    }
    return out;
  }
  const mcP = (hit, B) => (hit + 1) / (B + 1);

  // ---------------------------------------------------------------- 列聯表：卡方／Fisher
  const chiOf = (m, E) => { let x = 0; for (let i = 0; i < m.length; i++) for (let j = 0; j < m[i].length; j++) x += (m[i][j] - E[i][j]) ** 2 / E[i][j]; return x; };
  const cache = new Map();
  function memo(key, f) { if (cache.has(key)) return cache.get(key); const v = f(); if (cache.size > 4000) cache.clear(); cache.set(key, v); return v; }
  /** mat[列][欄] 為件數；欄＝組別。2×2 用 Fisher 精確檢定；期望值太小時以模擬求 p；其餘用卡方近似。
      太少而不能檢定時傳回 { skip: 原因 } */
  function table(mat0) {
    let m = mat0.map((r) => r.map((x) => Math.round(x || 0)));
    if (m.length && m[0].some((_, j) => !sum(m.map((r) => r[j])))) return { skip: "有組別沒有資料" };
    m = m.filter((r) => sum(r) > 0);
    if (m.length < 2) return { skip: "只有一個類別有資料" };
    if (m[0].length < 2) return { skip: "少於兩組" };
    return memo("T" + JSON.stringify(m), () => {
      const R = m.map(sum), C = m[0].map((_, j) => sum(m.map((r) => r[j]))), N = sum(R);
      const E = R.map((r) => C.map((c) => (r * c) / N)), x2 = chiOf(m, E), df = (R.length - 1) * (C.length - 1);
      // 效果量：偏差校正的 Cramér’s V（Bergsma 2013）。未校正的 V 在類別多、件數少時（例如 MNI）會虛高
      const cells = E.flat(), rr = R.length - (R.length - 1) ** 2 / (N - 1), cc = C.length - (C.length - 1) ** 2 / (N - 1), k = Math.min(rr, cc) - 1;
      const V = N > 1 && k > 0 ? Math.min(1, Math.sqrt(Math.max(0, x2 / N - df / (N - 1)) / k)) : 0;
      const base = { stat: x2, statName: "χ²", df, n: N, effect: V, effectName: "Cramér’s V", size: sizeOf(V * Math.sqrt(Math.min(R.length, C.length) - 1), [0.1, 0.3, 0.5]) };
      if (R.length === 2 && C.length === 2) return { ...base, statName: "", stat: null, df: null, method: "Fisher 精確檢定", p: fisher(m) };
      const sparse = cells.filter((x) => x < 5).length > 0.2 * cells.length || Math.min(...cells) < 1;
      if (!sparse) return { ...base, method: "卡方檢定", p: chi2P(x2, df) };
      // 期望值太小：固定邊際合計的蒙地卡羅模擬（同 R 的 chisq.test(simulate.p.value = TRUE)）
      const cost = sum(cells.map((x) => 6 + Math.sqrt(x))), B = Math.max(1999, Math.min(9999, Math.floor(3e7 / cost / 1000) * 1000 - 1));
      const rand = rng(); let hit = 0;
      for (let b = 0; b < B; b++) if (chiOf(randTable(R, C, rand), E) >= x2 * (1 - 1e-9)) hit += 1;
      return { ...base, method: `卡方檢定（模擬 ${B} 次）`, df: null, p: mcP(hit, B), sim: B };
    });
  }
  function fisher([[a, b], [c, d]]) {
    const K = a + b, n = a + c, N = a + b + c + d, p0 = hyperP(a, n, K, N) * (1 + 1e-7); let p = 0;
    for (let x = Math.max(0, n + K - N); x <= Math.min(n, K); x++) { const q = hyperP(x, n, K, N); if (q <= p0) p += q; }
    return Math.min(1, p);
  }
  /** 調整後標準化殘差：正＝該組在這一列偏高 */
  function residuals(mat) {
    const R = mat.map(sum), C = mat[0].map((_, j) => sum(mat.map((r) => r[j]))), N = sum(R);
    return mat.map((r, i) => r.map((x, j) => { const e = (R[i] * C[j]) / N, v = e * (1 - R[i] / N) * (1 - C[j] / N); return v > 0 ? (x - e) / Math.sqrt(v) : 0; }));
  }
  const sizeOf = (v, [a, b, c]) => (v < a ? "極小" : v < b ? "小" : v < c ? "中" : "大");

  // ---------------------------------------------------------------- 連續或有次序的數值
  const MIN_N = 3;      // 每組至少幾件才檢定
  const few = (gs) => (gs.length < 2 ? "少於兩組" : gs.some((g) => g.length < MIN_N) ? `有組別少於 ${MIN_N} 件` : "");
  function ranks(xs) {
    const idx = xs.map((x, i) => i).sort((a, b) => xs[a] - xs[b]), r = new Array(xs.length); let ties = 0;
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && xs[idx[j + 1]] === xs[idx[i]]) j++; const t = j - i + 1; for (let k = i; k <= j; k++) r[idx[k]] = (i + j) / 2 + 1; ties += t ** 3 - t; i = j + 1; }
    return { r, ties };
  }
  const shuffle = (a, rand) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  /** Mann–Whitney U（雙尾）。無同分且樣本小：精確；有同分且樣本小：隨機排列；其餘：常態近似（含同分與連續性校正） */
  function mannWhitney(x, y) {
    const bad = few([x, y]); if (bad) return { skip: bad };
    return memo("M" + JSON.stringify([x, y]), () => {
      const n1 = x.length, n2 = y.length, N = n1 + n2, { r, ties } = ranks(x.concat(y));
      const U = sum(r.slice(0, n1)) - (n1 * (n1 + 1)) / 2, mu = (n1 * n2) / 2, rb = (2 * U) / (n1 * n2) - 1;
      const base = { stat: U, statName: "U", df: null, n: N, effect: rb, effectName: "r", size: sizeOf(Math.abs(rb), [0.1, 0.3, 0.5]) };
      if (ties === N ** 3 - N) return { ...base, method: "Mann–Whitney U", p: 1 };
      if (!ties && n1 < 50 && n2 < 50) {
        // U 的精確分布：cnt[i][u] ＝ 前 j 個數中取 i 個時 U＝u 的組合數
        let cnt = Array.from({ length: n1 + 1 }, () => new Float64Array(n1 * n2 + 1)); cnt[0][0] = 1;
        for (let j = 1; j <= N; j++) for (let i = Math.min(n1, j); i >= 1; i--) { const add = j - i; if (add > n2) continue; for (let u = n1 * n2; u >= add; u--) cnt[i][u] += cnt[i - 1][u - add]; }
        const tot = cnt[n1].reduce((a, b) => a + b, 0), lo = Math.min(U, n1 * n2 - U); let p = 0;
        for (let u = 0; u <= lo; u++) p += cnt[n1][u];
        return { ...base, method: "Mann–Whitney U（精確）", p: Math.min(1, (2 * p) / tot) };
      }
      if (Math.min(n1, n2) < 10) {
        const B = 9999, rand = rng(), a = r.slice(), d0 = Math.abs(U - mu) - 1e-9; let hit = 0;
        for (let b = 0; b < B; b++) { shuffle(a, rand); let s = 0; for (let i = 0; i < n1; i++) s += a[i]; if (Math.abs(s - (n1 * (n1 + 1)) / 2 - mu) >= d0) hit += 1; }
        return { ...base, method: `Mann–Whitney U（隨機排列 ${B} 次）`, p: mcP(hit, B), sim: B };
      }
      const sd = Math.sqrt(((n1 * n2) / 12) * (N + 1 - ties / (N * (N - 1)))), z = Math.max(0, Math.abs(U - mu) - 0.5) / sd;
      return { ...base, method: "Mann–Whitney U", p: normP2(z) };
    });
  }
  /** Kruskal–Wallis：三組以上；有組別少於 5 件時用隨機排列 */
  function kruskal(gs) {
    const bad = few(gs); if (bad) return { skip: bad };
    return memo("K" + JSON.stringify(gs), () => {
      const N = sum(gs.map((g) => g.length)), { r, ties } = ranks(gs.flat()), c = 1 - ties / (N ** 3 - N);
      const H = (a) => { let i = 0, s = 0; for (const g of gs) { let t = 0; for (let k = 0; k < g.length; k++) t += a[i++]; s += (t * t) / g.length; } return ((12 / (N * (N + 1))) * s - 3 * (N + 1)) / c; };
      if (c <= 0) return { method: "Kruskal–Wallis", stat: 0, statName: "H", df: gs.length - 1, n: N, p: 1, effect: 0, effectName: "ε²", size: "極小" };
      const h = Math.max(0, H(r)), e2 = h / (N - 1), base = { stat: h, statName: "H", df: gs.length - 1, n: N, effect: e2, effectName: "ε²", size: sizeOf(e2, [0.01, 0.06, 0.14]) };
      if (gs.every((g) => g.length >= 5)) return { ...base, method: "Kruskal–Wallis", p: chi2P(h, gs.length - 1) };
      const B = 9999, rand = rng(), a = r.slice(); let hit = 0;
      for (let b = 0; b < B; b++) if (H(shuffle(a, rand)) >= h - 1e-9) hit += 1;
      return { ...base, df: null, method: `Kruskal–Wallis（隨機排列 ${B} 次）`, p: mcP(hit, B), sim: B };
    });
  }
  const meanVar = (g) => { const m = sum(g) / g.length; return [m, sum(g.map((x) => (x - m) ** 2)) / (g.length - 1)]; };
  /** Welch t 檢定（兩組）／Welch 變異數分析（三組以上）：不假設各組變異數相等 */
  function welch(gs) {
    const bad = few(gs); if (bad) return { skip: bad };
    const mv = gs.map(meanVar), n = gs.map((g) => g.length), N = sum(n), k = gs.length;
    if (mv.some(([, v]) => !(v > 0))) return { skip: "有組別的數值完全相同" };
    if (k === 2) {
      const [a, b] = [mv[0][1] / n[0], mv[1][1] / n[1]], t = (mv[0][0] - mv[1][0]) / Math.sqrt(a + b), df = (a + b) ** 2 / (a * a / (n[0] - 1) + b * b / (n[1] - 1));
      const sp = Math.sqrt(((n[0] - 1) * mv[0][1] + (n[1] - 1) * mv[1][1]) / (N - 2)), g = ((mv[0][0] - mv[1][0]) / sp) * (1 - 3 / (4 * (N - 2) - 1));
      return { method: "Welch t 檢定", stat: t, statName: "t", df, n: N, p: tP2(t, df), effect: g, effectName: "Hedges’ g", size: sizeOf(Math.abs(g), [0.2, 0.5, 0.8]) };
    }
    const w = mv.map(([, v], i) => n[i] / v), W = sum(w), mw = sum(mv.map(([m], i) => m * w[i])) / W, h = sum(w.map((x, i) => (1 - x / W) ** 2 / (n[i] - 1)));
    const F = sum(mv.map(([m], i) => w[i] * (m - mw) ** 2)) / (k - 1) / (1 + (2 * (k - 2) * h) / (k * k - 1)), d2 = (k * k - 1) / (3 * h);
    const gm = sum(gs.flat()) / N, ssb = sum(mv.map(([m], i) => n[i] * (m - gm) ** 2)), eta = ssb / (ssb + sum(mv.map(([, v], i) => v * (n[i] - 1))));
    return { method: "Welch 變異數分析", stat: F, statName: "F", df: [k - 1, d2], n: N, p: fP(F, k - 1, d2), effect: eta, effectName: "η²", size: sizeOf(eta, [0.01, 0.06, 0.14]) };
  }
  /** 兩組有次序的件數（由年輕到年老）的 Kolmogorov–Smirnov 檢定；同分多，所以 p 用固定邊際合計的隨機排列求 */
  function ksOrdered(a, b) {
    const n1 = sum(a), n2 = sum(b);
    if (n1 < MIN_N || n2 < MIN_N) return { skip: `有組別少於 ${MIN_N} 件` };
    return memo("S" + JSON.stringify([a, b]), () => {
      const D = (g) => { let c = 0, d = 0, best = 0, at = 0; for (let i = 0; i < a.length; i++) { c += g(i, 0) / n1; d += g(i, 1) / n2; if (Math.abs(c - d) > best + 1e-12) { best = Math.abs(c - d); at = i; } } return [best, at]; };
      const [d0, at] = D((i, j) => (j ? b[i] : a[i])), R = a.map((x, i) => x + b[i]), B = 9999, rand = rng(); let hit = 0;
      for (let k = 0; k < B; k++) { const t = randTable(R, [n1, n2], rand); if (D((i, j) => t[i][j])[0] >= d0 - 1e-9) hit += 1; }
      return { method: `Kolmogorov–Smirnov（隨機排列 ${B} 次）`, stat: d0, statName: "D", df: null, n: n1 + n2, p: mcP(hit, B), sim: B, at, effect: d0, effectName: "D", size: "" };
    });
  }

  // ---------------------------------------------------------------- 多重比較校正
  /** ps 可含 null（未檢定）；method：holm／bonferroni／none */
  function adjust(ps, method = "holm") {
    const idx = ps.map((p, i) => i).filter((i) => ps[i] !== null && ps[i] !== undefined), m = idx.length, out = ps.map(() => null);
    if (method === "none") idx.forEach((i) => (out[i] = ps[i]));
    else if (method === "bonferroni") idx.forEach((i) => (out[i] = Math.min(1, ps[i] * m)));
    else { let cur = 0; idx.sort((a, b) => ps[a] - ps[b]).forEach((i, k) => { cur = Math.max(cur, Math.min(1, ps[i] * (m - k))); out[i] = cur; }); }
    return out;
  }
  const median = (v) => { if (!v.length) return null; const s = v.slice().sort((a, b) => a - b), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

  return { table, residuals, mannWhitney, kruskal, welch, ksOrdered, adjust, zCrit, median, chi2P, normP2, tP2, fP, MIN_N };
})();
if (typeof module !== "undefined") module.exports = Stats;
