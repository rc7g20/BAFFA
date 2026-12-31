// ============================================================================
// 組別比較：使用者自訂組別（數量不限），各分頁並列比較，可選用統計檢定
//   每一組都用和單一資料相同的 Core 函式、只給該組的紀錄計算，
//   所以各組數字＝把左側篩選設成該組條件時的數字。
// ============================================================================
"use strict";
const cmpCfg = () => { const c = (S.settings.compare ||= {}); c.groups ||= []; c.alpha ||= 0.05; c.adj ||= "holm"; return c; };
const cmpOn = () => !!cmpCfg().on;
const cmpRedo = () => { markDirty(); renderTab(); };
const pick = (options, cur, fn) => h("select", { onchange: (e) => fn(e.target.value) }, options.map(([v, l]) => h("option", { value: v, selected: String(v) === String(cur) }, l)));

// ---------------------------------------------------------------- 組別設定（左欄）
const usedConds = (g) => g.conds.filter((c) => S.header.includes(c.col) && c.vals.length);
function autoGroupName(g) {
  return usedConds(g).map((c) => `${c.col} ${c.vals.slice(0, 4).map((v) => valText(c.col, v)).join("、")}${c.vals.length > 4 ? ` 等 ${c.vals.length} 項` : ""}`).join("；");
}
/** 目前勾選顯示、且有設定條件的組別；左側篩選先套用（rows），lost＝符合組別條件但被篩選排除的筆數 */
function cmpSets() {
  const seen = new Set(), inView = new Set(S.view);
  return cmpCfg().groups.filter((g) => !g.off && usedConds(g).length).map((g) => {
    const cs = usedConds(g).map((c) => [c.col, new Set(c.vals)]);
    const all = S.rows.filter((r) => cs.every(([col, vs]) => vs.has(r[col] ?? ""))), rows = all.filter((r) => inView.has(r));
    const base = String(g.name || "").trim() || autoGroupName(g); let name = base;
    for (let i = 2; seen.has(name); i++) name = `${base} (${i})`;
    seen.add(name);
    return { name, g, rows, lost: all.length - rows.length, desc: autoGroupName(g) };
  });
}
const cmpOpenConds = new Set();   // 展開中的條件（不存檔）
function buildCmpGroups() {
  const box = $("cmpBox"); if (!box) return;
  const C = cmpCfg(), skip = new Set(["流水號", "原代號", "備註", "數量", "GL", "WA", "WP", "WM", "1", "2", "3", "4", "5", "6", "7", "8"]);
  const redo = (rebuild) => { markDirty(); if (rebuild) buildCmpGroups(); if (C.on) renderTab(); };
  const condBox = (g, gi, c, ci) => {
    const known = S.header.includes(c.col), key = `${gi}/${c.col}`, n = new Map();
    if (known) for (const r of S.rows) { const v = r[c.col] ?? ""; n.set(v, (n.get(v) || 0) + 1); }
    const vals = [...n].sort((a, b) => String(a[0]).localeCompare(String(b[0]), "zh-Hant", { numeric: true }));
    const title = () => (!known ? `${c.col}：這份清單沒有此欄位，不採用` : `${c.col}：${c.vals.length ? c.vals.slice(0, 5).map((v) => valText(c.col, v)).join("、") + (c.vals.length > 5 ? ` 等 ${c.vals.length} 項` : "") : "尚未勾選（不限）"}`);
    const sum = h("span", {}, title());
    const list = h("div", { class: "vals" }, vals.map(([v, k]) => h("label", { "data-t": valText(c.col, v).toLowerCase() },
      h("input", { type: "checkbox", checked: c.vals.includes(v), onchange: (e) => {
        c.vals = e.target.checked ? [...c.vals, v] : c.vals.filter((x) => x !== v); sum.textContent = title(); nameIn.placeholder = autoGroupName(g) || "組名"; redo(false); } }),
      h("span", {}, valText(c.col, v)), h("span", { class: "cnt" }, k))));
    const nameIn = g._in;
    return h("details", { open: cmpOpenConds.has(key) ? true : null, ontoggle: (e) => { e.target.open ? cmpOpenConds.add(key) : cmpOpenConds.delete(key); } },
      h("summary", {}, sum),
      h("div", { class: "row small" },
        vals.length > 15 ? h("input", { type: "text", placeholder: "搜尋", style: { width: "90px" }, oninput: (e) => { const q = e.target.value.trim().toLowerCase(); for (const l of list.children) l.style.display = !q || l.dataset.t.includes(q) ? "" : "none"; } }) : null,
        h("button", { class: "mini", onclick: () => { c.vals = []; redo(true); } }, "全不選"),
        h("button", { class: "mini", title: "移除此條件", onclick: () => { g.conds.splice(ci, 1); redo(true); } }, "移除")),
      list);
  };
  const grpBox = (g, gi) => {
    const nameIn = h("input", { type: "text", value: g.name || "", placeholder: autoGroupName(g) || "組名", title: "組名（留空＝依條件自動命名）", onchange: (e) => { g.name = e.target.value.trim(); redo(false); } });
    Object.defineProperty(g, "_in", { value: nameIn, enumerable: false, configurable: true, writable: true });   // 不存檔
    const cols = S.header.filter((c) => !g.conds.some((x) => x.col === c) && !skip.has(c) && !/\.\d+$/.test(c));
    return h("div", { class: "cmpgrp" + (g.off ? " offg" : "") },
      h("div", { class: "ghead" },
        h("input", { type: "checkbox", checked: !g.off, title: "列入比較", onchange: (e) => { g.off = !e.target.checked; redo(true); } }), nameIn,
        h("button", { class: "mini", title: "上移", disabled: !gi, onclick: () => { C.groups.splice(gi - 1, 0, C.groups.splice(gi, 1)[0]); cmpOpenConds.clear(); redo(true); } }, "▲"),
        h("button", { class: "mini", title: "刪除這一組", onclick: () => { C.groups.splice(gi, 1); cmpOpenConds.clear(); redo(true); } }, "×")),
      g.conds.map((c, ci) => condBox(g, gi, c, ci)),
      h("select", { style: { fontSize: "12.5px" }, onchange: (e) => { if (!e.target.value) return; g.conds.push({ col: e.target.value, vals: [] }); cmpOpenConds.add(`${gi}/${e.target.value}`); redo(true); } },
        h("option", { value: "" }, g.conds.length ? "＋ 再加一個條件…" : "＋ 選擇欄位…"), cols.map((c) => h("option", { value: c }, c))));
  };
  box.replaceChildren(
    h("div", { class: "fhead" }, h("b", {}, "比較組別"), h("button", { class: "mini", onclick: () => {
      const last = C.groups[C.groups.length - 1];   // 沿用上一組的欄位，值重新勾選
      C.groups.push({ name: "", conds: last ? last.conds.map((c) => ({ col: c.col, vals: [] })) : [] });
      cmpOpenConds.clear(); (last ? last.conds : []).forEach((c) => cmpOpenConds.add(`${C.groups.length - 1}/${c.col}`)); redo(true);
    } }, "＋ 新增一組")),
    h("div", { class: "muted" }, "同一欄勾選多個值＝任一符合；不同欄＝都要符合。左側篩選先套用，再分組。"),
    ...C.groups.map(grpBox));
}

// ---------------------------------------------------------------- 分頁上方
function modeBar() {
  const C = cmpCfg();
  return h("div", { class: "modebar" }, segs([["", "單一資料"], ["1", "組別比較"]], C.on ? "1" : "", (v) => { C.on = !!v; if (v && cmpSets().length < 2) setSide(false); cmpRedo(); }),
    C.on ? h("span", { class: "muted" }, "組別在左側「比較組別」設定，所有分頁共用。") : null);
}
/** 兩組共有的紀錄數 */
const overlapOf = (a, b) => { const s = new Set(a.rows); return b.rows.reduce((n, r) => n + s.has(r), 0); };
async function renderCompare(tab, body) {
  const all = cmpSets(), C = cmpCfg();
  const nisp = (x) => Core.sum(x.rows, (r) => r._qty);
  if (all.length) body.append(card(null, makeTable([{ k: "組別" }, { k: "條件" }, { k: "筆數", f: "int" }, { k: "NISP", f: "int" }], all.map((x) => ({ 組別: x.name, 條件: x.desc, 筆數: x.rows.length, NISP: nisp(x) })), { name: `${S.site}_比較組別`, title: "比較的組別" })));
  const warn = [];
  for (const x of all) if (x.lost) warn.push(`「${x.name}」有 ${x.lost.toLocaleString()} 筆被左側「資料篩選」排除${x.rows.length ? "，未列入比較" : "，目前沒有任何紀錄。要比較這一組，請先在左側篩選把它勾回來"}。`);
  const sets = all.filter((x) => x.rows.length); let overlap = false;
  for (let i = 0; i < sets.length; i++) for (let j = i + 1; j < sets.length; j++) {
    const n = overlapOf(sets[i], sets[j]); if (n) { overlap = true; warn.push(`「${sets[i].name}」與「${sets[j].name}」有 ${n.toLocaleString()} 筆重疊（同一筆紀錄同時屬於兩組）。數據照常並列，但有重疊的組別不獨立，不做統計檢定。`); }
  }
  for (const w of warn) body.append(h("div", { class: "notice" }, w));
  if (sets.length < 2) {
    body.append(h("div", { class: "notice" }, `請在左側「比較組別」設定至少兩組有資料的組別（目前 ${sets.length} 組）。例如：第一組選「發掘區」並勾選 A、B、C，第二組勾選 E、H。`,
      C.groups.length ? null : h("button", { class: "mini", style: { marginLeft: "8px" }, onclick: () => { setSide(false); $("cmpBox").scrollIntoView({ block: "center" }); $("cmpBox").querySelector("button").click(); } }, "新增第一組")));
    return;
  }
  sets.overlap = (a, b) => overlapOf(a, b) > 0; sets.anyOverlap = overlap;
  await CMP[tab](body, sets);
}

// ---------------------------------------------------------------- 檢定共用元件
const fmtP = (p) => (p === null || p === undefined ? "" : p < 0.001 ? "<0.001" : p.toFixed(3));
const ADJ = [["holm", "Holm（建議）"], ["bonferroni", "Bonferroni"], ["none", "不校正"]];
/** 檢定選項列：methods＝[[值, 名稱]…]，第一個是建議方法；u.test 空白＝不採用 */
function testBar(u, methods, opts = {}) {
  const C = cmpCfg();
  if (u.test && !methods.some(([v]) => v === u.test)) u.test = methods[0][0];
  return h("div", { class: "row small" }, h("b", {}, "統計檢定 "), pick([["", "不採用"], ...methods], u.test || "", (v) => { u.test = v; cmpRedo(); }),
    u.test ? [
      h("span", {}, "　顯著水準 α ", h("input", { type: "number", min: 0.0001, max: 0.5, step: 0.01, value: C.alpha, style: { width: "72px" }, title: "所有分頁共用", onchange: (e) => { const v = Number(e.target.value); if (v > 0 && v <= 0.5) C.alpha = v; else toast("α 請填 0 到 0.5 之間的數字"); cmpRedo(); } })),
      h("span", {}, "　多重比較校正 ", pick(ADJ, C.adj, (v) => { C.adj = v; cmpRedo(); })),
      opts.unit ? h("span", {}, "　檢定的計數 ", pick([["qty", "NISP（數量加總）"], ["rows", "紀錄筆數"]], u.unit || "qty", (v) => { u.unit = v; cmpRedo(); })) : null,
      opts.extra || null] : null);
}
/** 檢定用的紀錄：以筆數計時每筆算 1 */
const unitSets = (sets, u) => (u.unit === "rows" ? sets.map((x) => ({ ...x, rows: x.rows.map((r) => Object.assign(Object.create(r), { _qty: 1 })) })) : sets);
const pairsOf = (sets) => sets.flatMap((a, i) => sets.slice(i + 1).map((b, k) => [i, i + 1 + k]));
/** 整體檢定＋（三組以上）兩兩比較。omni(): 結果或 null；pair(i, j): 結果。有重疊的組別不檢定 */
function runTests(sets, omni, pair) {
  const out = [], none = { skip: "組別有重疊，不檢定" }, C = cmpCfg();
  const add = (what, r, kind) => out.push({ 比較: what, r, kind });
  if (sets.length === 2) add(`${sets[0].name} — ${sets[1].name}`, sets.anyOverlap ? none : pair(0, 1), "one");
  else {
    if (omni) add("整體（全部組別）", sets.anyOverlap ? none : omni(), "one");
    for (const [i, j] of pairsOf(sets)) add(`${sets[i].name} — ${sets[j].name}`, sets.overlap(sets[i], sets[j]) ? none : pair(i, j), "pair");
  }
  const ps = out.filter((x) => x.kind === "pair"), adj = Stats.adjust(ps.map((x) => x.r.p ?? null), C.adj);
  out.forEach((x) => (x.padj = x.r.p ?? null)); ps.forEach((x, i) => (x.padj = adj[i]));
  return out;
}
const dfText = (d) => (d === null || d === undefined ? "" : [].concat(d).map((x) => fmtNum(x, 1)).join(", "));
const verdict = (p) => (p === null || p === undefined ? "" : p < cmpCfg().alpha ? "有顯著差異" : "未達顯著");
const TEST_COLS = (adj) => [{ k: "比較" }, { k: "方法", f: (v, r) => (r.r.skip ? `未檢定：${r.r.skip}` : r.r.method) },
  { k: "統計量", f: (v, r) => (r.r.skip || r.r.stat === null ? "" : `${r.r.statName} = ${fmtNum(r.r.stat, 3)}`) }, { k: "自由度", f: (v, r) => dfText(r.r.df) }, { k: "n", num: true, f: (v, r) => r.r.n ?? "" },
  { k: "p", num: true, f: (v, r) => fmtP(r.r.p) }, ...(adj ? [{ k: "padj", label: "校正後 p", num: true, f: (v) => fmtP(v) }] : []),
  { k: "效果量", f: (v, r) => (r.r.skip ? "" : `${r.r.effectName} = ${fmtNum(r.r.effect, 3)}${r.r.size ? `（${r.r.size}）` : ""}`) },
  { k: "結果", f: (v, r) => verdict(r.padj), cls: (r) => (r.padj !== null && r.padj < cmpCfg().alpha ? "sig" : "") }];
function testCard(tests, name, what, notes) {
  const C = cmpCfg(), adj = tests.some((x) => x.kind === "pair");
  return card(null, makeTable(TEST_COLS(adj), tests, { name: `${S.site}_組別檢定_${name}`, title: `統計檢定：${what}（α＝${C.alpha}${adj ? `；兩兩比較以${C.adj === "none" ? "未校正" : ` ${C.adj === "holm" ? "Holm" : "Bonferroni"} 法校正`}的 p 判定` : ""}）` }),
    h("div", { class: "muted", style: { marginTop: "6px" } }, notes.map((x) => h("div", {}, x))));
}
const NOTE_BASE = "「未達顯著」只表示沒有足夠證據說有差異，不代表各組相同。模擬與隨機排列使用固定種子，同樣的資料每次結果相同。";
const NOTE_R = "Mann–Whitney 的效果量 r（等級二系列相關）介於 −1 與 1：0＝兩組完全重疊，正值＝前一組的數值較大（較老）。";
const NOTE_NISP = "碎片可能來自同一隻動物，NISP 之間不完全獨立；件數很多時，很小的差別也會顯著，請和效果量一起判讀，也可改用「紀錄筆數」檢定作為對照。";
const NOTE_CHI = "2×2 用 Fisher 精確檢定；超過 20% 的期望值小於 5（或有小於 1 的）時，卡方檢定改用模擬 p 值；其餘用一般卡方檢定。效果量是偏差校正的 Cramér’s V：0＝組成相同，1＝完全不同。";
/** 圖下說明用的一句話 */
const testLine = (x) => (x.r.skip ? "" : `${x.r.method}：${x.r.stat === null ? "" : `${x.r.statName}=${fmtNum(x.r.stat, 2)}，`}${x.r.p < 0.001 ? "p<0.001" : `p=${fmtP(x.r.p)}`}，${x.r.effectName}=${fmtNum(x.r.effect, 2)}。`);
/** 件數表的檢定。rows＝[{name, vals:[各組件數]}]：整體、兩兩，以及逐列（該列對其餘合計） */
function countTests(rows, sets) {
  const m = rows.map((x) => x.vals), tests = runTests(sets, () => Stats.table(m), (i, j) => Stats.table(m.map((v) => [v[i], v[j]])));
  const by = new Map();
  if (rows.length > 2 && !sets.anyOverlap) {
    const tot = sets.map((_, j) => Core.sum(m, (v) => v[j])), mats = m.map((v) => [v, v.map((x, j) => tot[j] - x)]);
    const rs = mats.map((x) => Stats.table(x)), adj = Stats.adjust(rs.map((r) => r.p ?? null), cmpCfg().adj);
    rows.forEach((x, i) => by.set(x.name, { p: adj[i], dir: adj[i] !== null && adj[i] < cmpCfg().alpha ? dirText(mats[i], sets) : "" }));
  }
  return { tests, by };
}
function dirText(mat, sets) {
  const z = Stats.residuals(mat)[0], c = Stats.zCrit(cmpCfg().alpha);
  return [["偏高", (x) => x > c], ["偏低", (x) => x < -c]].map(([t, f]) => { const g = sets.filter((_, j) => f(z[j])).map((x) => x.name); return g.length ? `${g.join("、")} ${t}` : ""; }).filter(Boolean).join("；");
}
const rowTestCols = (by, key) => (by && by.size ? [{ k: "_p", label: "p（校正後）", num: true, f: (v, r) => fmtP(by.get(key(r))?.p), cls: (r) => ((by.get(key(r))?.p ?? 1) < cmpCfg().alpha ? "sig" : "") }, { k: "_d", label: "差異", f: (v, r) => by.get(key(r))?.dir || "" }] : []);
const NOTE_ROW = "表格中的「p（校正後）」逐列比較：這一列與其餘合計相比，各組的比例是否不同；「差異」依調整後標準化殘差列出偏高或偏低的組。";
/** 各組件數與百分比的欄位 */
const grpCols = (sets, nLabel, pLabel = "%") => sets.flatMap((x, i) => [{ k: "n" + i, label: `${x.name} ${nLabel}`, f: "int" }, { k: "p" + i, label: `${x.name} ${pLabel}`, f: "pct" }]);
const nNote = (sets, ns, unit) => `各組${/^[A-Za-z]/.test(unit) ? " " : ""}${unit}：${sets.map((x, i) => `${x.name} ${Number(ns[i]).toLocaleString()}`).join("、")}。`;
/** 圖中只畫合計最多的前 N 個 */
function topRows(rows, val, n) { const keep = new Set([...rows].sort((a, b) => val(b) - val(a)).slice(0, n)); return rows.filter((x) => keep.has(x)); }
const topCtl = (u) => h("span", {}, "　圖中只畫件數最多的 ", h("input", { type: "number", min: 1, value: u.top || 15, style: { width: "56px" }, onchange: (e) => { u.top = Math.max(1, Number(e.target.value) || 15); cmpRedo(); } }), " 個");
const CHI = [["chi", "卡方／Fisher 精確檢定（建議）"]];
const CMP = {};

// ===== 物種相 =====
CMP.fauna = (body, sets) => {
  const u = ui("fauna"), c = ui("cmp_fauna"); u.level ||= "物種"; c.value ||= "可鑑定百分比"; c.ident ??= true;
  const levels = Core.TAXON_LEVELS.filter((x) => x === "物種" || S.rows.some((r) => r[x])); if (!levels.includes(u.level)) u.level = "物種";
  const lvl = u.level, scopeCols = levels.filter((x) => x !== lvl), scoped = scopeCols.includes(u.scopeCol) && u.scopeVal;
  const cut = (rows) => (scoped ? rows.filter((r) => (r[u.scopeCol] ?? "") === u.scopeVal) : rows), G = levelGroups(lvl);
  const per = sets.map((x) => Core.fauna(cut(x.rows), G, lvl)), order = new Map(G.map((g) => [g.name, g.order]));
  const names = Core.uniq(per.flatMap((p) => p.table.map((x) => x.物種))).sort((a, b) => (order.get(a) ?? 9999) - (order.get(b) ?? 9999));
  const get = per.map((p) => new Map(p.table.map((x) => [x.物種, x]))), isId = (n) => !Core.NON_TAXON.test(n);
  const rows = names.map((n) => { const o = { 名稱: n, 合計: 0 }; per.forEach((p, i) => { const x = get[i].get(n); o["n" + i] = x ? x.NISP : 0; o["p" + i] = x ? x.百分比 : p.total ? 0 : null; o["i" + i] = isId(n) ? (x ? x.可鑑定百分比 : p.idTotal ? 0 : null) : null; o.合計 += o["n" + i]; }); return o; });
  // 檢定
  let T = null;
  if (c.test) {
    const pu = c.unit === "rows" ? get.map((m) => (n) => m.get(n)?.筆數 || 0) : get.map((m) => (n) => m.get(n)?.NISP || 0);
    T = countTests(names.filter((n) => !c.ident || isId(n)).map((n) => ({ name: n, vals: pu.map((f) => f(n)) })), sets);
  }
  const scopeTxt = scoped ? `（${u.scopeCol}＝${u.scopeVal}）` : "";
  const scopeVals = scopeCols.includes(u.scopeCol) ? [...Core.groupBy(sets.flatMap((x) => x.rows), (r) => r[u.scopeCol] ?? "")].map(([v, rs]) => [v, rs.length]).sort((a, b) => b[1] - a[1]) : [];
  body.append(card(null, h("div", { class: "row" },
    h("span", { class: "ctl" }, "計算欄位 ", pick(levels.map((x) => [x, x]), lvl, (v) => { u.level = v; cmpRedo(); })),
    h("span", { class: "ctl" }, "範圍 ", pick([["", "（全部）"], ...scopeCols.map((x) => [x, x])], u.scopeCol || "", (v) => { u.scopeCol = v; u.scopeVal = ""; cmpRedo(); })),
    scopeVals.length ? pick([["", "（請選擇）"], ...scopeVals.map(([v, n]) => [v, `${v || "（空白）"}（${n}）`])], u.scopeVal || "", (v) => { u.scopeVal = v; cmpRedo(); }) : null,
    h("label", {}, h("input", { type: "checkbox", checked: c.ident, onchange: (e) => { c.ident = e.target.checked; cmpRedo(); } }), " 圖與檢定只看可鑑定者（不含 UN／不明與體型分級）")), testBar(c, CHI, { unit: true })));
  const total = { 名稱: "合計" }; per.forEach((p, i) => { total["n" + i] = p.total; total["p" + i] = p.total ? 1 : null; total["i" + i] = p.idTotal ? 1 : null; });
  body.append(card(null, makeTable([{ k: "名稱", label: lvl }, ...sets.flatMap((x, i) => [{ k: "n" + i, label: `${x.name} NISP`, f: "int" }, { k: "p" + i, label: `${x.name} %`, f: "pct" }, { k: "i" + i, label: `${x.name} %（僅可鑑定）`, f: "pct" }]), ...rowTestCols(T && T.by, (r) => r.名稱)],
    rows, { total, name: `${S.site}_組別比較_${lvl}`, title: `${lvl}相：組別比較${scopeTxt}（NISP＝數量加總）`, maxHeight: "520px" })));
  if (T) body.append(testCard(T.tests, "物種相", `各組的${lvl}組成是否相同`, [`檢定對象：${c.ident ? "可鑑定者" : "全部名稱"}，以${c.unit === "rows" ? "紀錄筆數" : " NISP "}計。`, NOTE_CHI, NOTE_ROW, NOTE_NISP, NOTE_BASE]));
  const opts = h("div", { class: "row small" }, "數值 ", pick([["可鑑定百分比", "百分比（僅可鑑定）"], ["百分比", "百分比"], ["NISP", "NISP"]], c.value, (v) => { c.value = v; cmpRedo(); }), topCtl(c));
  const k = { NISP: "n", 百分比: "p", 可鑑定百分比: "i" }[c.value], shown = topRows(rows.filter((r) => (c.ident || c.value === "可鑑定百分比" ? isId(r.名稱) : true)), (r) => r.合計, c.top || 15);
  body.append(card("圖表", opts, chartCard("cmp_fauna", (type) => ({ type, categories: shown.map((r) => r.名稱), series: sets.map((x, i) => ({ name: x.name, values: shown.map((r) => r[k + i]) })), valueFormat: c.value === "NISP" ? "int" : "pct", pctMax1: true, defaultColorBy: "series",
    title: `${lvl}相：組別比較${scopeTxt}`, yLabel: c.value === "可鑑定百分比" ? "百分比（僅可鑑定）" : c.value, notes: [nNote(sets, per.map((p) => (c.value === "可鑑定百分比" ? p.idTotal : p.total)), c.value === "可鑑定百分比" ? "可鑑定 NISP" : "NISP"), T ? testLine(T.tests[0]) : ""].filter(Boolean) }), { types: ["bar", "hbar"] })));
};

// ===== MNI =====
CMP.mni = (body, sets) => {
  const c = ui("cmp_mni"); c.kind ||= "側別MNI"; c.value ||= "pct";
  const per = sets.map((x) => Core.mni(x.rows, S.cfg, S.groups, S.settings.mniOverride)), order = new Map(S.groups.map((g) => [g.name, g.order]));
  const names = Core.uniq(per.flatMap((p) => p.species.map((x) => x.物種))).sort((a, b) => (order.get(a) ?? 9999) - (order.get(b) ?? 9999));
  const get = per.map((p) => new Map(p.species.map((x) => [x.物種, x]))), side = c.kind === "側別MNI", tot = per.map((p) => (side ? p.totalSide : p.totalZone));
  const rows = names.map((n) => { const o = { 物種: n, 合計: 0 }; get.forEach((m, i) => { const x = m.get(n); o["n" + i] = x ? x[c.kind] : 0; o["p" + i] = tot[i] ? o["n" + i] / tot[i] : null; o["b" + i] = x ? x[side ? "側別依據" : "區位依據"] : ""; o.合計 += o["n" + i]; }); return o; });
  const T = c.test ? countTests(rows.map((r) => ({ name: r.物種, vals: sets.map((_, i) => r["n" + i]) })), sets) : null;
  body.append(card(null, h("div", { class: "row" }, segs([["側別MNI", "側別 MNI"], ["區位MNI", "區位 MNI"]], c.kind, (v) => { c.kind = v; cmpRedo(); }), h("label", {}, h("input", { type: "checkbox", checked: !!c.basis, onchange: (e) => { c.basis = e.target.checked; cmpRedo(); } }), " 顯示依據")),
    testBar(c, CHI), h("div", { class: "muted" }, "每一組各自重新計算 MNI，採計部位沿用「單一資料」的設定。合併組的 MNI 不等於各區 MNI 相加，也不能用百分比換算。")));
  const total = { 物種: "合計" }; tot.forEach((t, i) => { total["n" + i] = t; total["p" + i] = t ? 1 : null; });
  body.append(card(null, makeTable([{ k: "物種" }, ...sets.flatMap((x, i) => [{ k: "n" + i, label: `${x.name} MNI`, f: "int" }, { k: "p" + i, label: `${x.name} %`, f: "pct" }, ...(c.basis ? [{ k: "b" + i, label: `${x.name} 依據` }] : [])]), ...rowTestCols(T && T.by, (r) => r.物種)], rows,
    { total, name: `${S.site}_組別比較_${c.kind}`, title: `${c.kind}：組別比較`, maxHeight: "520px" })));
  if (T) body.append(testCard(T.tests, c.kind, "各組的物種組成（以 MNI 計）是否相同", ["MNI 是由骨骼件數推算出的最少個體數，不是直接觀察值，而且受分組大小影響（分得越細，合計越大）；檢定結果只適合作為參考。", NOTE_CHI, NOTE_ROW, NOTE_BASE]));
  const shown = topRows(rows, (r) => r.合計, c.top || 15), pct = c.value === "pct";
  body.append(card("圖表", h("div", { class: "row small" }, "數值 ", pick([["pct", "百分比"], ["n", "MNI"]], c.value, (v) => { c.value = v; cmpRedo(); }), topCtl(c)),
    chartCard("cmp_mni", (type) => ({ type, categories: shown.map((r) => r.物種), series: sets.map((x, i) => ({ name: x.name, values: shown.map((r) => r[(pct ? "p" : "n") + i]) })), valueFormat: pct ? "pct" : "int", pctMax1: true, defaultColorBy: "series",
      title: `${side ? "側別" : "區位"} MNI：組別比較`, yLabel: pct ? "MNI 百分比" : "MNI", notes: [nNote(sets, tot, "MNI 合計"), T ? testLine(T.tests[0]) : ""].filter(Boolean) }), { types: ["bar", "hbar"] })));
};

// ===== 骨骼部位 =====
CMP.elements = (body, sets) => {
  const sel = speciesSelect("elements", "Sus"), u = ui("elements"), c = ui("cmp_elements"), sp = u.sp; c.by ||= "el"; c.value ||= "pct";
  const hidden = new Set((u.hidden || {})[sp] || []), el = c.by === "el", calc = (ss) => ss.map((x) => Core.elements(x.rows.filter((r) => r._sp === sp && !hidden.has(r._el)), sp));
  const per = calc(sets), key = el ? "骨骼部位" : "骨骼區域", listOf = (p) => (el ? p.noSide : p.regions), info = new Map();
  for (const x of sets) for (const r of x.rows) if (r._sp === sp && !hidden.has(r._el)) { const k = el ? r._el : r._region; if (!info.has(k)) info.set(k, [r._regionIdx, el ? r._elIdx : 0, r._region]); }
  const names = [...info.keys()].sort((a, b) => info.get(a)[0] - info.get(b)[0] || info.get(a)[1] - info.get(b)[1] || a.localeCompare(b)), nameOf = (n) => (el ? zhEl(n) : n);
  const count = (ps) => names.map((n) => ps.map((p) => listOf(p).find((x) => x[key] === n)?.加總 || 0)), m = count(per);
  const rows = names.map((n, i) => { const o = { 名稱: n, 骨骼區域: info.get(n)[2] }; m[i].forEach((v, j) => { o["n" + j] = v; o["p" + j] = per[j].total ? v / per[j].total : null; }); return o; });
  const T = c.test ? countTests((c.unit === "rows" ? count(calc(unitSets(sets, c))) : m).map((vals, i) => ({ name: names[i], vals })), sets) : null;
  body.append(card(null, h("div", { class: "row" }, sel, segs([["el", "骨骼部位"], ["region", "骨骼區域"]], c.by, (v) => { c.by = v; cmpRedo(); })), testBar(c, CHI, { unit: true }),
    hidden.size ? h("div", { class: "notice" }, `已排除：${[...hidden].map(zhEl).join("、")}（在「單一資料」的骨骼部位頁設定；不列入合計、百分比與檢定）`) : null));
  const total = { 名稱: "合計", _t: true }; per.forEach((p, i) => { total["n" + i] = p.total; total["p" + i] = p.total ? 1 : null; });
  body.append(card(null, makeTable([...(el ? [{ k: "骨骼區域" }] : []), { k: "名稱", label: key, f: (v, r) => (r._t ? v : nameOf(v)) }, ...grpCols(sets, "NISP"), ...rowTestCols(T && T.by, (r) => r.名稱)], rows,
    { total, name: `${S.site}_組別比較_${key}_${sp}`, title: `${sp} ${key}：組別比較` })));
  if (T) body.append(testCard(T.tests, `${key}_${sp}`, `${sp} 的${key}組成在各組是否相同`, [NOTE_CHI, NOTE_ROW, NOTE_NISP, NOTE_BASE]));
  const pct = c.value === "pct";
  body.append(card("圖表", h("div", { class: "row small" }, "數值 ", pick([["pct", "百分比"], ["n", "NISP"]], c.value, (v) => { c.value = v; cmpRedo(); })),
    chartCard("cmp_elements_" + c.by, (type) => ({ type, sp, categories: names.map(nameOf), ...(el ? { catGroups: rows.map((r) => r.骨骼區域) } : {}), defaultColorBy: "series", series: sets.map((x, i) => ({ name: x.name, values: rows.map((r) => r[(pct ? "p" : "n") + i]) })), valueFormat: pct ? "pct" : "int", pctMax1: true,
      title: `${sp} ${key}：組別比較`, yLabel: pct ? "佔該組百分比" : "NISP", notes: [nNote(sets, per.map((p) => p.total), "NISP"), T ? testLine(T.tests[0]) : ""].filter(Boolean) }), { types: ["bar", "hbar"] })));
};

// ===== 性別 =====
CMP.sex = (body, sets) => {
  const sel = speciesSelect("sex", "Sus"), sp = ui("sex").sp, c = ui("cmp_sex"); c.value ||= "pct"; c.pool ||= "all";
  const per = sets.map((x) => Core.sex(x.rows, S.cfg, sp, S.settings.sexOverride).table), names = Core.uniq([...Core.SEX_ROWS, ...per.flatMap((t) => t.map((x) => x.性別))]);
  const n = (i, s) => per[i].find((x) => x.性別 === s)?.合計 || 0, tot = sets.map((_, i) => Core.sum(names, (s) => n(i, s)));
  const rows = names.map((s) => { const o = { 性別: s }; sets.forEach((_, i) => { o["n" + i] = n(i, s); o["p" + i] = tot[i] ? n(i, s) / tot[i] : null; }); return o; });
  const side = (i, s) => n(i, s) + (c.pool === "all" ? n(i, s + "?") : 0);
  const T = c.test ? countTests(["male", "female"].map((s) => ({ name: s, vals: sets.map((_, i) => side(i, s)) })), sets) : null;
  body.append(card(null, h("div", { class: "row" }, sel), testBar(c, CHI, { extra: h("span", {}, "　雌雄件數 ", pick([["all", "含疑似者"], ["sure", "只用確定者"]], c.pool, (v) => { c.pool = v; cmpRedo(); })) }), h("div", { class: "muted" }, "判定與修改沿用「單一資料」的性別頁。")));
  const total = { 性別: "合計" }; tot.forEach((t, i) => { total["n" + i] = t; total["p" + i] = t ? 1 : null; });
  body.append(card(null, makeTable([{ k: "性別", f: (v) => zhSex(v) }, ...grpCols(sets, "件數")], rows, { total, name: `${S.site}_組別比較_性別_${sp}`, title: `${sp} 性別結構：組別比較（每筆紀錄算 1）` })));
  if (T) body.append(testCard(T.tests, `性別_${sp}`, `${sp} 的雌雄比例在各組是否相同`, [`檢定的件數（雄性：雌性）：${sets.map((x, i) => `${x.name} ${side(i, "male")}：${side(i, "female")}`).join("、")}${c.pool === "all" ? "，疑似者併入該性別" : ""}。`, NOTE_CHI, "左右犬齒可能屬於同一個體，件數之間不完全獨立。", NOTE_BASE]));
  const pct = c.value === "pct";
  body.append(card("圖表", h("div", { class: "row small" }, "數值 ", pick([["pct", "百分比"], ["n", "件數"]], c.value, (v) => { c.value = v; cmpRedo(); })),
    chartCard("cmp_sex", (type) => ({ type, sp, categories: names.map(zhSex), defaultColorBy: "series", series: sets.map((x, i) => ({ name: x.name, values: rows.map((r) => r[(pct ? "p" : "n") + i]) })), valueFormat: pct ? "pct" : "int", pctMax1: true,
      title: `${sp} 性別結構：組別比較`, yLabel: pct ? "佔該組百分比" : "件數", notes: [nNote(sets, tot, "件數"), T ? testLine(T.tests[0]) : ""].filter(Boolean) }), { types: ["bar", "hbar"] })));
};

// ===== 年齡 =====
CMP.age = async (body, sets) => {
  const sel = speciesSelect("age", "Sus"), u = ui("age"), sp = u.sp, c = ui("cmp_age"); u.jaw ||= "全部"; u.sys ||= "Simplified-B"; u.axis ||= "age";
  const wait = h("div", { class: "muted" }, "讀取長表…"); body.append(wait);
  const longs = await longsFor(sp); wait.remove();
  const per = sets.map((x) => ageAssign(Core.age(x.rows, S.cfg, sp, Core.filterLongs(longs, x.rows, S.rows).longs).table.filter((r) => u.jaw === "全部" || (r.上下顎 || "不明") === u.jaw)));
  const hasOwn = S.rows.some((r) => r._sp === sp && r.年齡分級), sys = u.sys === "自訂" && !hasOwn ? "Simplified-B" : u.sys, own = sys === "自訂";
  const L = own ? Core.ownSystem(per.flat().map((r) => r.自訂), u.ownOrder || "") : Core.LEMOINE[sys], lab = (x) => ageLab(u, sys, L, x), sysName = own ? "自訂年齡分級" : sys;
  const summ = per.map((rs) => Core.lemoineSummary(rs.map((r) => r[sys]).filter(Boolean), own ? L : sys)), cnt = summ.map((s) => s.rows.map((r) => r.件數));
  const rows = L.order.map((k, i) => { const o = { 年齡組: k }; summ.forEach((s, j) => { o["n" + j] = s.rows[i].件數; o["p" + j] = s.n ? s.rows[i].死亡率 : null; o["s" + j] = s.n ? s.rows[i].存活率 : null; }); return o; });
  body.append(card(null, h("div", { class: "row" }, sel, h("span", { class: "ctl" }, "上下顎 ", pick(["全部", "下顎", "上顎", "不明"].map((v) => [v, v]), u.jaw, (v) => { u.jaw = v; cmpRedo(); })),
    h("span", { class: "ctl" }, "年齡組系統 "), segs([...Core.SYSTEMS.map((x) => [x, x]), ...(hasOwn ? [["自訂", "自訂（年齡分級欄）"]] : [])], sys, (v) => { u.sys = v; cmpRedo(); })),
  testBar(c, [["ks", "Kolmogorov–Smirnov：死亡年齡分布（建議）"], ["rank", "Mann–Whitney／Kruskal–Wallis：整體偏老或偏年輕"]]),
  h("div", { class: "muted" }, "磨耗對照、年齡組名稱與分級順序沿用「單一資料」的年齡頁。")));
  body.append(card(null, makeTable([{ k: "年齡組" }, ...(own ? [] : [{ k: "_e", label: "年齡估計", f: (v, r) => (r._t ? "" : lab(r.年齡組)) }]), ...sets.flatMap((x, i) => [{ k: "n" + i, label: `${x.name} 件數`, f: "int" }, { k: "p" + i, label: `${x.name} 死亡率`, f: "pct" }, { k: "s" + i, label: `${x.name} 存活率`, f: "pct" }])], rows,
    { total: Object.assign({ 年齡組: "合計", _t: true }, ...summ.map((s, i) => ({ ["n" + i]: s.n, ["p" + i]: s.n ? 1 : null }))), name: `${S.site}_組別比較_年齡_${sysName}_${sp}`, title: `${sp} 年齡結構：組別比較（${sysName}）` }),
  h("div", { class: "muted", style: { marginTop: "6px" } }, `${own ? "沒有年齡分級" : "無法判定年齡組"}而未列入：${sets.map((x, i) => `${x.name} ${per[i].length - summ[i].n} 件`).join("、")}。`)));
  let tests = null;
  if (c.test) {
    const exp = cnt.map((v) => v.flatMap((n, i) => new Array(n).fill(i))), surv = (i, at) => fmtPct(summ[i].rows[at].存活率);
    if (c.test === "ks") tests = runTests(sets, null, (i, j) => { const r = Stats.ksOrdered(cnt[i], cnt[j]); return r.skip ? r : { ...r, effectName: "最大差距", effect: r.stat, size: `在 ${lab(L.order[r.at])} 之後，存活率 ${surv(i, r.at)} 對 ${surv(j, r.at)}` }; });
    else tests = runTests(sets, () => Stats.kruskal(exp), (i, j) => Stats.mannWhitney(exp[i], exp[j]));
    body.append(testCard(tests, `年齡_${sysName}_${sp}`, `${sp} 的死亡年齡分布在各組是否相同`, [
      c.test === "ks" ? "Kolmogorov–Smirnov 比較兩條存活曲線的最大差距 D，年齡結構的任何不同（例如一組集中在青年、一組老幼都多）都可能測出；年齡組少、同分多，所以 p 值用隨機排列求。這個方法一次比兩組，三組以上時逐對比較並校正。"
        : "把年齡組當作由年輕到年老的次序。Mann–Whitney（兩組）與 Kruskal–Wallis（三組以上）比較整體是否偏老或偏年輕；兩組平均年齡相近、但分布形狀不同時測不出來。" + NOTE_R,
      "只用能判定年齡組的標本；同一隻動物的左右或上下顎可能重複計入，選「下顎」可減少重複。", NOTE_BASE]));
  }
  body.append(card("存活曲線／死亡率", h("div", { class: "row small" }, own ? null : ["X 軸類別 ", pick([["age", "年齡估計"], ["group", "年齡組"], ["both", "年齡組＋年齡估計"]], u.axis, (v) => { u.axis = v; cmpRedo(); })], h("span", { class: "muted" }, "折線圖＝存活曲線；長條圖＝各年齡組死亡率。")),
    chartCard("cmp_age", (type) => {
      const line = type === "line", ok = sets.map((x, i) => i).filter((i) => summ[i].n);
      return { type, sp, title: `${sp} ${line ? "存活曲線" : "死亡率"}（${sysName}）：組別比較`, xLabel: own || u.axis === "group" || (u.names || {})[sys] ? "年齡組" : "年齡估計", yLabel: line ? "存活率" : "死亡率", valueFormat: "pct", ...(line ? { yFixed: [0, 1] } : { defaultColorBy: "series" }),
        categories: [...(line ? ["出生"] : []), ...L.order.map(lab)], series: ok.map((i) => ({ name: sets[i].name, values: line ? [1, ...rows.map((r) => r["s" + i])] : rows.map((r) => r["p" + i]) })),
        notes: [nNote(sets, summ.map((s) => s.n), "件數"), tests && sets.length === 2 ? testLine({ r: { ...tests[0].r, size: "" } }) : ""].filter(Boolean) };
    }, { types: ["line", "bar"], defaults: { pointSize: 4, lineWidth: 2, fill: false, legend: "right" } })));
};

// ===== 表面痕 =====
CMP.marks = (body, sets) => {
  const sel = speciesSelect("marks", "Sus"), u = ui("marks"), sp = u.sp, c = ui("cmp_marks"); u.item ||= "切割"; c.by ||= "overall"; c.value ||= "pct"; c.cat ||= ""; c.hideZero ??= true;
  const map = (S.settings.markMap[u.item] ||= {}), cs = (ss) => ss.map((x) => ({ name: x.name, rows: x.rows, sp }));
  let R = Core.marksCompareSets(cs(sets), u.item, map, c.by === "overall" ? "el" : c.by, c.cat);
  if (c.cat && !R.cols.includes(c.cat)) { c.cat = ""; R = Core.marksCompareSets(cs(sets), u.item, map, c.by === "overall" ? "el" : c.by, ""); }
  const overall = c.by === "overall", catName = c.cat || "有紀錄", pct = c.value === "pct", nameOf = (x) => (c.by === "el" ? zhEl(x.名稱) : x.名稱), what = c.by === "region" ? "骨骼區域" : "骨骼部位", nOf = (x) => (c.cat ? x[c.cat] : x.有紀錄合計);
  // 檢定：有紀錄 vs 無紀錄；依部位時逐部位檢定
  let tests = null, by = null;
  if (c.test) {
    const Q = c.unit === "rows" ? Core.marksCompareSets(cs(unitSets(sets, c)), u.item, map, overall ? "el" : c.by, c.cat) : R, o = Q.overall, cell = (i) => [nOf(o[i]) || 0, o[i].總數 - (nOf(o[i]) || 0)], tb = (is) => Stats.table([0, 1].map((k) => is.map((i) => cell(i)[k])));
    tests = runTests(sets, () => tb(sets.map((_, i) => i)), (i, j) => tb([i, j]));
    if (!overall && !sets.anyOverlap) {
      // 沒有這個部位的組不列入該部位的檢定
      const mats = Q.parts.map((p) => { const ok = sets.filter((x) => p.v[x.name].tot > 0); return [ok, [ok.map((x) => p.v[x.name].n), ok.map((x) => p.v[x.name].tot - p.v[x.name].n)]]; });
      const rs = mats.map(([ok, m]) => (ok.length < 2 ? {} : Stats.table(m))), adj = Stats.adjust(rs.map((r) => r.p ?? null), cmpCfg().adj);
      by = new Map(Q.parts.map((p, i) => [p.名稱, { p: adj[i], dir: adj[i] !== null && adj[i] < cmpCfg().alpha ? dirText(mats[i][1], mats[i][0]) : "" }]));
    }
  }
  body.append(card(null, h("div", { class: "row" }, sel, segs(Core.MARK_ITEMS.map((x) => [x, x]), u.item, (v) => { u.item = v; cmpRedo(); })), testBar(c, CHI, { unit: true }), h("div", { class: "muted" }, "寫法歸類沿用「單一資料」的表面痕頁。")));
  body.append(card(null, makeTable([{ k: "物種", label: "組別" }, ...R.cols.flatMap((x) => [{ k: x, f: "int" }, { k: "p_" + x, label: `${x} %`, num: true, f: (v, r) => fmtPct(r.總數 ? r[x] / r.總數 : null) }]), { k: "有紀錄合計", f: "int" }, { k: "無紀錄", f: "int" }, { k: "總數", label: "總數(NISP)", f: "int" }, { k: "有紀錄百分比", f: "pct" }],
    R.overall, { name: `${S.site}_組別比較_${u.item}_${sp}`, title: `${sp} ${u.item}：組別比較（數量加總）` })));
  if (tests) body.append(testCard(tests, `${u.item}_${sp}`, `${sp} 有${u.item}（${catName}）的比例在各組是否相同`, [`比較「${catName}」與其餘件數，以${c.unit === "rows" ? "紀錄筆數" : " NISP "}計。`, NOTE_CHI, ...(by ? [`下方表格的「p（校正後）」是逐${what}比較各組的比例。`] : []), "各組的部位組成不同時，整體比例也會跟著不同；可改看「依骨骼部位」確認。", NOTE_NISP, NOTE_BASE]));
  const minN = Math.max(1, Number(c.min) || 1), okN = (x) => !pct || x.tot >= minN, set = (k) => (v) => { c[k] = v; cmpRedo(); };
  const opts = h("div", { class: "row small" }, "比較方式 ", pick([["overall", "整體"], ["region", "依骨骼區域"], ["el", "依骨骼部位"]], c.by, set("by")), "　數值 ", pick([["pct", "佔 NISP 百分比"], ["n", "件數"]], c.value, set("value")), "　檢定與部位比較的類別 ", pick([["", "全部有紀錄者"], ...R.cols.map((x) => [x, x])], c.cat, set("cat")),
    overall ? null : h("label", {}, h("input", { type: "checkbox", checked: c.hideZero, onchange: (e) => set("hideZero")(e.target.checked) }), ` 不顯示沒有紀錄的${what}`),
    overall || !pct ? null : h("span", {}, "　至少 ", h("input", { type: "number", min: 1, value: minN, style: { width: "56px" }, onchange: (e) => set("min")(e.target.value) }), " 件才畫"));
  const notes = [nNote(sets, R.overall.map((x) => x.總數), "NISP"), tests ? testLine(tests[0]) : ""].filter(Boolean), base = { sp, valueFormat: pct ? "pct" : "int", pctMax1: pct };
  if (overall) body.append(card("圖表", opts, chartCard("cmp_marks_" + u.item, (type) => ({ ...base, type, title: `${sp} ${u.item}：組別比較`, yLabel: pct ? "佔該組 NISP 百分比" : "NISP", notes, categories: sets.map((x) => x.name),
    series: R.cols.map((x) => ({ name: x, values: R.overall.map((r) => (pct ? (r.總數 ? r[x] / r.總數 : null) : r[x])) })) }), { types: ["bar", "hbar"], defaults: { stacked: true } })));
  else {
    const t = c.hideZero ? R.parts.filter((x) => sets.some((s) => x.v[s.name].n > 0 && okN(x.v[s.name]))) : R.parts;
    body.append(card("圖表", opts, chartCard("cmp_marks_part_" + u.item, (type) => ({ ...base, type, title: `${sp} ${u.item}${c.cat ? `（${c.cat}）` : ""}：組別比較`, yLabel: pct ? `佔該${what} NISP 百分比` : "NISP", notes: minN > 1 && pct ? [...notes, `只畫出該組至少有 ${minN} 件的${what}。`] : notes, categories: t.map(nameOf),
      ...(c.by === "el" ? { catGroups: t.map((x) => x.骨骼區域) } : {}), defaultColorBy: "series", series: sets.map((s) => ({ name: s.name, values: t.map((x) => (!pct ? x.v[s.name].n : okN(x.v[s.name]) ? x.v[s.name].pct : null)) })) }), { types: ["bar", "hbar"], defaults: { stacked: false } })),
    card(null, makeTable([{ k: "名稱", label: what, f: (v, r) => nameOf(r) }, ...sets.flatMap((s, i) => [{ k: "n" + i, label: `${s.name} ${catName}`, num: true, f: (v, r) => String(r.v[s.name].n) }, { k: "t" + i, label: `${s.name} NISP`, num: true, f: (v, r) => String(r.v[s.name].tot) }, { k: "p" + i, label: `${s.name} %`, num: true, f: (v, r) => fmtPct(r.v[s.name].pct) }]), ...rowTestCols(by, (r) => r.名稱)],
      R.parts, { name: `${S.site}_組別比較_${u.item}_${what}_${sp}`, title: `${sp} ${u.item}（${catName}）：依${what}比較` })));
  }
};

// ===== 臼齒測量 =====
CMP.molars = async (body, sets) => {
  const sel = speciesSelect("molars", "Sus"), u = ui("molars"), sp = u.sp, c = ui("cmp_molars"); u.tooth ||= "M1"; c.jaw ||= "下顎"; c.x ||= "GL"; c.y ||= "WA";
  const wait = h("div", { class: "muted" }, "讀取長表…"); body.append(wait);
  const longs = await longsFor(sp); wait.remove();
  const items = u.tooth === "unsure" ? Core.ALL_MI : Core.MOLAR_ITEMS[u.tooth], x = items.includes(c.x) ? c.x : items[0], y = items.includes(c.y) ? c.y : items[1];
  const per = sets.map((g) => molarRows(Core.molars(g.rows, S.cfg, sp, Core.filterLongs(longs, g.rows, S.rows).longs).records, u, items, c.jaw).used);
  const vals = (i, it, jaw) => per[i].filter((r) => r.上下顎 === jaw).map((r) => r[it]).filter((v) => v !== null && v !== undefined && !isNaN(v));
  const jaws = ["下顎", "上顎", ""].filter((j) => per.flat().some((r) => r.上下顎 === j)), lines = jaws.flatMap((jaw) => items.map((it) => ({ jaw, it, v: sets.map((_, i) => vals(i, it, jaw)) }))).filter((l) => l.v.some((v) => v.length));
  const welch = c.test === "welch", head = welch ? "平均" : "中位數";
  body.append(card(null, h("div", { class: "row" }, sel, segs([["M1", "M1"], ["M2", "M2"], ["M3", "M3"], ["unsure", "齒位不確定"]], u.tooth, (v) => { u.tooth = v; cmpRedo(); }), h("span", { class: "ctl" }, "上下顎 ", pick(["下顎", "上顎", "全部", "不明"].map((v) => [v, v]), c.jaw, (v) => { c.jaw = v; cmpRedo(); }))),
    testBar(c, [["rank", "Mann–Whitney／Kruskal–Wallis（建議）"], ["welch", "Welch t 檢定／變異數分析"]]), h("div", { class: "muted" }, "逐顆排除與 B 的採用方式沿用「單一資料」的臼齒頁。上下顎一律分開統計與檢定。")));
  if (!lines.length) { body.append(h("div", { class: "notice" }, "目前的條件下沒有測量值。")); return; }
  // 每個測量項目一個整體檢定，項目之間校正；三組以上另列兩兩比較
  if (c.test) {
    const om = (g) => (welch ? Stats.welch(g) : g.length === 2 ? Stats.mannWhitney(...g) : Stats.kruskal(g));
    lines.forEach((l) => { const ok = l.v.map((v, i) => i).filter((i) => l.v[i].length >= Stats.MIN_N); l.tests = runTests(sets, () => (ok.length < sets.length ? { skip: `有組別少於 ${Stats.MIN_N} 件` } : om(l.v)), (i, j) => om([l.v[i], l.v[j]])); });
    const adj = Stats.adjust(lines.map((l) => l.tests[0].r.p ?? null), cmpCfg().adj); lines.forEach((l, i) => (l.tests[0].padj = adj[i]));
  }
  const desc = lines.flatMap((l) => sets.map((g, i) => ({ 上下顎: l.jaw || "不明", 項目: l.it, 組別: g.name, ...(Core.describe(l.v[i]) || { n: 0 }), 中位數: Stats.median(l.v[i]) })));
  body.append(card(null, makeTable([{ k: "上下顎" }, { k: "項目" }, { k: "組別" }, { k: "n", f: "int" }, { k: "平均", f: "num" }, { k: "標準差", f: "num" }, { k: "中位數", f: "num" }, { k: "最小", f: "num" }, { k: "最大", f: "num" }], desc, { name: `${S.site}_組別比較_臼齒_${u.tooth}_${sp}`, title: `${sp} ${u.tooth === "unsure" ? "齒位不確定" : u.tooth}：組別比較（mm，不含排除者）`, maxHeight: "460px" })));
  if (c.test) {
    const C = cmpCfg(), flat = lines.flatMap((l) => l.tests.map((t) => ({ ...t, 測量: `${l.jaw || "不明"} ${l.it}`, 各組: l.v.map((v, i) => `${sets[i].name} ${v.length ? fmtNum(welch ? Core.sum(v) / v.length : Stats.median(v)) : "—"}`).join("、") })));
    body.append(card(null, makeTable([{ k: "測量" }, ...TEST_COLS(true).slice(0, 1), { k: "各組", label: `各組${head}` }, ...TEST_COLS(true).slice(1)], flat, { name: `${S.site}_組別檢定_臼齒_${u.tooth}_${sp}`, title: `統計檢定：各組的牙齒尺寸是否相同（α＝${C.alpha}）`, maxHeight: "460px" }),
      h("div", { class: "muted", style: { marginTop: "6px" } }, [
        welch ? "Welch t 檢定（兩組）與 Welch 變異數分析（三組以上）比較平均值，不假設各組變異數相等，但假設數值大致呈常態。" : "Mann–Whitney U（兩組）與 Kruskal–Wallis（三組以上）用等級比較，不假設常態，適合件數少、可能有離群值的測量資料。" + NOTE_R.replace("（較老）", ""),
        `校正方式：同時檢定多個測量項目時，各項目之間校正${sets.length > 2 ? "；兩兩比較在同一項目內校正" : ""}。GL、WA、WP、B 來自同一顆牙，彼此相關，校正後的結果偏保守。`, `每組至少 ${Stats.MIN_N} 件才檢定。同一個體的左右牙可能重複計入，件數之間不完全獨立。`, NOTE_BASE].map((t) => h("div", {}, t)))));
  }
  const setK = (k) => (v) => { c[k] = v; cmpRedo(); }, iopt = items.map((v) => [v, v]);
  body.append(card("圖表", h("div", { class: "row small" }, "X ", pick(iopt, x, setK("x")), "Y ", pick(iopt, y, setK("y")), h("span", { class: "muted" }, `（直方圖使用 X 項目）${jaws.length > 1 ? "　目前上下顎畫在同一張圖，建議在上方選下顎或上顎。" : ""}`)),
    chartCard("cmp_molars", (type) => {
      const hist = type === "hist", has = (r) => r[x] != null && (hist || r[y] != null), drawn = per.map((rs) => rs.filter(has)), l = jaws.length === 1 && c.test ? lines.find((q) => q.it === x) : null;
      const notes = [nNote(sets, drawn.map((d) => d.length), "件數"), ...(x === "B" || (!hist && y === "B") ? Core.bNotes(drawn.flat()) : []), hist && l ? `${x} ${testLine(l.tests[0])}` : ""].filter((t) => t && t.trim() !== x);
      const base = { type, sp, title: `${sp} ${c.jaw === "全部" ? "" : c.jaw}${u.tooth === "unsure" ? "齒位不確定" : ` ${u.tooth}`}：組別比較`.replace("  ", " "), xLabel: `${x} (mm)`, yLabel: hist ? "件數" : `${y} (mm)`, notes };
      return { ...base, series: sets.map((g, i) => (hist ? { name: g.name, values: drawn[i].map((r) => r[x]) } : { name: g.name, points: drawn[i].map((r) => ({ x: r[x], y: r[y], label: r.流水號 })) })) };
    }, { types: ["scatter", "hist"], defaults: { fillOpacity: 0.6, strokeWidth: 1, legend: "right" } })));
};
