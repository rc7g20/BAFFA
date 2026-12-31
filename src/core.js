// ============================================================================
// 計算核心：讀檔、名稱正規化、各項分析的計算規則（不含介面）
// ============================================================================
"use strict";
const Core = (() => {

  // ---------------------------------------------------------------- CSV
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(f); rows.push(row); row = []; f = "";
      } else f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return fromMatrix(rows.map((r, i) => ({ r: i + 1, cells: r })));
  }
  /** 試算表列（[{r:列號, cells:[...]}]）→ {header, rows}；第一個非空列為標題 */
  function fromMatrix(mrows) {
    const blank = (r) => !r.cells.some((x) => x !== undefined && x !== null && String(x).trim() !== "");
    const hi = mrows.findIndex((r) => !blank(r));
    if (hi < 0) return { header: [], rows: [] };
    // 重複欄名比照 pandas：第二個「齒位」→「齒位.1」；空白欄名 → 欄N
    const seen = {};
    const hc = mrows[hi].cells;
    const header = [];
    for (let j = 0; j < hc.length; j++) {
      let hd = String(hc[j] ?? "").replace(/\s+/g, " ").trim();
      if (!hd) hd = `欄${j + 1}`;
      if (seen[hd] === undefined) { seen[hd] = 0; header.push(hd); }
      else { seen[hd] += 1; header.push(`${hd}.${seen[hd]}`); }
    }
    const out = [];
    for (let k = hi + 1; k < mrows.length; k++) {
      const r = mrows[k];
      if (blank(r)) continue;
      const o = { _列號: r.r };
      header.forEach((hd, j) => { o[hd] = String(r.cells[j] ?? "").trim(); });
      out.push(o);
    }
    return { header, rows: out };
  }

  // ---------------------------------------------------------------- 欄位對照
  // 標準欄位 → 可能的原始欄名（不分大小寫）；required 為必要欄位
  const FIELDS = [
    { k: "物種", req: true, syn: ["辨識結果", "最細辨識結果", "辨識單元", "物種", "種", "species", "taxon", "taxa"], desc: "分析時使用的名稱（最細辨識結果）" },
    { k: "骨骼", req: true, syn: ["骨骼", "骨骼部位", "部位", "element", "bone", "skeletal element"] },
    { k: "數量", req: false, syn: ["數量", "qty", "nisp", "件數", "count", "n", "quantity"] },
    { k: "側", req: false, syn: ["側", "側別", "side"] },
    { k: "流水號", req: false, syn: ["流水號", "編號", "標本號", "id", "no", "no.", "specimen"] },
    { k: "備註", req: false, syn: ["備註", "note", "notes", "remark", "remarks", "說明", "comment", "comments"] },
    { k: "切割", req: false, syn: ["切割", "切割痕", "cut", "cutmark", "cut marks", "butchery"] },
    { k: "燒炙", req: false, syn: ["燒炙", "燒痕", "burn", "burning", "burnt"] },
    { k: "啃咬", req: false, syn: ["啃咬", "啃咬痕", "gnaw", "gnawing", "gnawed"] },
    { k: "重量", req: false, syn: ["重量", "weight", "wt", "重量(g)", "重量（g）", "weight (g)"] },
    { k: "性別", req: false, syn: ["性別", "sex"] },
    { k: "文化層", req: false, syn: ["文化層", "culture", "phase", "period"] },
    { k: "綱", req: false, syn: ["綱", "class"] },
    { k: "目", req: false, syn: ["目", "order"] },
    { k: "科", req: false, syn: ["科", "family"] },
    { k: "屬", req: false, syn: ["屬", "genus"] },
    { k: "種", req: false, syn: ["種", "物種", "species"], desc: "另有「辨識結果」欄時，只記到種的欄位" },
    // 牙齒（依物種分開記錄、一顆牙一列的清單）：有這些欄位時不必從備註判讀
    { k: "上下顎", req: false, syn: ["上下顎", "上/下", "上下", "上下顎別", "jaw", "upper/lower", "u/l"], desc: "U／L、上／下、upper／lower" },
    { k: "齒位", req: false, syn: ["齒位", "tooth", "tooth position", "齒種"], desc: "M1、P4、dP4…；也可寫 上M1、M¹、M₁" },
    { k: "萌發階段", req: false, syn: ["萌發階段", "stage", "萌發與磨耗", "磨耗", "磨耗階段", "wear", "wear stage", "tws"], desc: "Lemoine 分數或磨耗寫法（Grant a–n、C、V、E…）" },
    { k: "年齡分級", req: false, syn: ["年齡分級", "年齡級別", "年齡組", "年齡等級", "age class", "age group"], desc: "記錄者自己的年齡分級（可選擇改用）" },
    { k: "GL", req: false, syn: ["gl"], desc: "臼齒長" },
    { k: "WA", req: false, syn: ["wa"], desc: "前端最大寬" },
    { k: "WM", req: false, syn: ["wm"], desc: "中段最大寬（M3）" },
    { k: "WP", req: false, syn: ["wp"], desc: "後端最大寬" },
    { k: "B", req: false, syn: ["b", "bmax"], desc: "最大寬（早期資料）" },
  ];
  const RANKS = ["綱", "目", "科", "屬", "種"];
  const TAXON_LEVELS = [...RANKS, "辨識結果", "物種"];
  /** 回傳 {標準欄位: 原始欄名 | ""} */
  function detectFields(header, saved = {}) {
    const low = new Map(header.map((x) => [String(x).toLowerCase().trim(), x]));
    const out = {};
    for (const f of FIELDS) {
      if (saved[f.k] !== undefined && (saved[f.k] === "" || header.includes(saved[f.k]))) { out[f.k] = saved[f.k]; continue; }
      out[f.k] = "";
      for (const s of f.syn) if (low.has(s) && !(f.k === "種" && low.get(s) === out.物種)) { out[f.k] = low.get(s); break; }
    }
    return out;
  }
  /** 依對照在每列加上標準欄位（保留原欄位）；回傳缺少的必要欄位 */
  function applyFields(rows, map) {
    // 先取出所有原始值再寫入：標準欄名可能和另一個原始欄名相同（例如 辨識結果→物種、物種→種）
    const use = Object.entries(map).filter(([std, src]) => src && src !== std);
    for (const r of rows) { const v = use.map(([, src]) => r[src]); use.forEach(([std], i) => { r[std] = v[i]; }); }
    return FIELDS.filter((f) => f.req && !map[f.k]).map((f) => f.k);
  }

  function toCSV(header, rows) {
    const esc = (v) => {
      const s = v === null || v === undefined ? "" : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return "﻿" + [header.map(esc).join(",")].concat(rows.map((r) =>
      header.map((h) => esc(Array.isArray(r) ? r[header.indexOf(h)] : r[h])).join(","))).join("\r\n") + "\r\n";
  }

  // ---------------------------------------------------------------- 小工具
  const groupBy = (arr, keyFn) => {
    const m = new Map();
    for (const x of arr) { const k = keyFn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return m;
  };
  const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + f(x), 0);
  const uniq = (arr) => [...new Set(arr)];

  function qtyOf(v) {
    const m = /^(\d+(?:\.\d+)?)\+?$/.exec(String(v).trim());
    return m ? parseFloat(m[1]) : null;
  }

  // ---------------------------------------------------------------- 設定
  // 中文名稱沿用 Fauna_REC（獸骨辨識紀錄工具）的用詞；使用者可在 骨骼分類.csv 的「中文名稱」欄修改
  const DEFAULT_ELEMENTS = `標準名稱,中文名稱,別名,骨骼區域,部位順序,側別MNI
cranium,顱骨,skull;頭骨;顱骨;cran,顱部,2,N
maxilla,上顎骨,上顎;上頜,顱部,3,Y
premaxilla,前上顎骨,,顱部,4,Y
nasal,鼻骨,,顱部,5,N
zygomatic,顴骨,,顱部,6,N
mandible,下顎骨,下顎;下頜;mand,顱部,7,Y
hyoid,舌骨,,顱部,8,N
tooth,牙齒,牙齒,顱部,9,N
antler,鹿角,鹿角,顱部,10,N
atlas,寰椎,,軀幹,1,N
axis,樞椎,,軀幹,2,N
cervical,頸椎,cervical vertebra;頸椎,軀幹,3,N
thoracic,胸椎,thoracic vertebra;胸椎,軀幹,4,N
lumbar,腰椎,lumbar vertebra;腰椎,軀幹,5,N
sacrum,薦骨,薦椎;synsacrum,軀幹,6,N
caudal,尾椎,caudal vertebra;尾椎;尾骨,軀幹,7,N
vertebrae,脊椎,vertebra;脊椎,軀幹,8,N
rib,肋骨,肋骨,軀幹,9,N
sternum,胸骨,胸骨,軀幹,10,N
pelvis,骨盆,盆骨;骨盆;innominate;os coxae,軀幹,11,Y
ilium,髂骨,,軀幹,12,Y
ischium,坐骨,,軀幹,13,Y
pubis,恥骨,,軀幹,14,Y
scapula,肩胛骨,肩胛骨,近端多肉骨骼,1,Y
humerus,肱骨,肱骨,近端多肉骨骼,2,Y
radius,橈骨,橈骨,近端多肉骨骼,3,Y
ulna,尺骨,尺骨,近端多肉骨骼,4,Y
radio-ulna,橈尺骨,radioulna;radius+ulna;radius & ulna;radius and ulna,近端多肉骨骼,5,Y
femur,股骨,股骨,近端多肉骨骼,6,Y
patella,髕骨,髕骨,近端多肉骨骼,7,Y
tibia,脛骨,脛骨,近端多肉骨骼,8,Y
fibula,腓骨,腓骨,近端多肉骨骼,9,Y
tibio-fibula,脛腓骨,tibiofibula,近端多肉骨骼,10,Y
coracoid,烏喙骨,,近端多肉骨骼,11,Y
clavicle,鎖骨,,近端多肉骨骼,12,N
wishbone,叉骨,furcula,近端多肉骨骼,13,N
tibiotarsus,脛跗骨,,近端多肉骨骼,14,Y
carpus,腕骨,腕骨,遠端少肉骨骼,1,N
tarsus,跗骨,跗骨,遠端少肉骨骼,2,N
calcaneus,跟骨,跟骨,遠端少肉骨骼,3,Y
astragalus,距骨,距骨;talus,遠端少肉骨骼,4,Y
central tarsal,中央跗骨,centrotarsal;naviculocuboid;os centrotarsale;centrotarsale;navicular-cuboid,遠端少肉骨骼,5,Y
os malleolare,踝骨,malleolus,遠端少肉骨骼,6,Y
MC,掌骨,metacarpal;metacarpus;掌骨,遠端少肉骨骼,7,反芻類
MT,蹠骨,metatarsal;metatarsus;蹠骨,遠端少肉骨骼,8,反芻類
MP,掌蹠骨,metapodial;掌蹠骨,遠端少肉骨骼,9,N
carpometacarpus,腕掌骨,,遠端少肉骨骼,10,Y
tarsometatarsus,跗蹠骨,,遠端少肉骨骼,11,Y
phalanx,指（趾）節骨,phalanx*;指骨;趾骨;phalange;phalanges;phalanx 1;phalanx 2;phalanx 3;ph1;ph2;ph3;第一指骨;第二指骨;第三指骨,遠端少肉骨骼,12,N
sesamoid,籽骨,,遠端少肉骨骼,13,N
LB,肢骨碎片,long bone;long bone fragment;long bone fragments;長骨,其他,1,N
UN,不明碎片,unknown;un;fragment;fragments;frag;frags;indet;indet.;unidentified;不明;碎片,其他,2,N
`;
  const DEFAULT_ALIASES = `資料名稱,中文名,反芻類
Sus,豬,N
cervus,梅花鹿,Y
muntjac,羌,Y
獐,獐,Y
小鹿,小型鹿,Y
偶蹄目,偶蹄目,N
lupus,狗,N
Canis,狗,N
犬,狗,N
犬屬,狗,N
野豬屬,豬,N
Sus scrofa,豬,N
臺灣梅花鹿,梅花鹿,Y
台灣梅花鹿,梅花鹿,Y
Cervus nippon,梅花鹿,Y
鹿屬,梅花鹿,Y
山羌,羌,Y
麂屬,羌,Y
獐屬,獐,Y
水鹿屬,水鹿,Y
`;
  /** 分類對照：名稱（辨識結果或原始寫法）→ 上層分類。程式/設定/物種分類.csv 的內容優先，沒列到的用這份預設 */
  const DEFAULT_TAXA = `辨識結果,原始寫法,綱,目,科,屬,種,備註
哺乳綱,mammal;mammalia;哺乳類,哺乳綱,,,,,
野豬屬,Sus;豬,哺乳綱,偶蹄目,豬科,野豬屬,,
野豬,Sus scrofa,哺乳綱,偶蹄目,豬科,野豬屬,野豬,
鹿科,cervus;cervidae,哺乳綱,偶蹄目,鹿科,,,cervus 可能是指 cervidae，只到鹿科
小型鹿,小鹿,哺乳綱,偶蹄目,鹿科,,,只確認到鹿科
臺灣梅花鹿,台灣梅花鹿;梅花鹿;Cervus nippon,哺乳綱,偶蹄目,鹿科,鹿屬,臺灣梅花鹿,
臺灣水鹿,台灣水鹿;水鹿,哺乳綱,偶蹄目,鹿科,水鹿屬,臺灣水鹿,
山羌,muntjac;Muntiacus reevesi;羌,哺乳綱,偶蹄目,鹿科,麂屬,山羌,
獐,Hydropotes inermis,哺乳綱,偶蹄目,鹿科,獐屬,獐,
牛科,bovidae,哺乳綱,偶蹄目,牛科,,,
臺灣野山羊,台灣野山羊,哺乳綱,偶蹄目,牛科,鬣羚屬,臺灣野山羊,
有角下目,,哺乳綱,偶蹄目,,,,
犬,lupus;狗;Canis familiaris;Canis lupus familiaris,哺乳綱,食肉目,犬科,犬屬,犬,
犬屬,Canis,哺乳綱,食肉目,犬科,犬屬,,
獾屬,meles;狗獾(種未定),哺乳綱,食肉目,貂科,獾屬,,
歐亞水獺,Lutra lutra,哺乳綱,食肉目,貂科,水獺屬,歐亞水獺,
臺灣黑熊,台灣黑熊,哺乳綱,食肉目,熊科,棕熊屬,臺灣黑熊,
石虎,Prionailurus bengalensis;豹貓,哺乳綱,食肉目,貓科,豹貓屬,石虎,
食蟹獴,Herpestes urva;Urva urva;棕簑貓,哺乳綱,食肉目,獴科,食蟹獴屬,食蟹獴,
靈貓科,Viverridae,哺乳綱,食肉目,靈貓科,,,
白鼻心,Paguma larvata,哺乳綱,食肉目,靈貓科,花面狸屬,白鼻心,
麝香貓,Viverricula indica,哺乳綱,食肉目,靈貓科,小靈貓屬,麝香貓,
食肉目,carnivora,哺乳綱,食肉目,,,,
兔屬,lepus,哺乳綱,兔形目,兔科,兔屬,,
臺灣野兔,台灣野兔,哺乳綱,兔形目,兔科,兔屬,臺灣野兔,
囓齒目,rodent;rodentia;齧齒目,哺乳綱,囓齒目,,,,
倉鼠科,Cricetidae,哺乳綱,囓齒目,倉鼠科,,,
鼠科,Muridae,哺乳綱,囓齒目,鼠科,,,
大鼠屬,,哺乳綱,囓齒目,鼠科,大鼠屬,,
赤背條鼠,,哺乳綱,囓齒目,鼠科,姬鼠屬,赤背條鼠,
小黃腹鼠,,哺乳綱,囓齒目,鼠科,家鼠屬,小黃腹鼠,
鬼鼠,Bandicota indica,哺乳綱,囓齒目,鼠科,板齒鼠屬,鬼鼠,
人,homo;Homo sapiens,哺乳綱,靈長目,人科,人屬,人,
臺灣獼猴,台灣獼猴,哺乳綱,靈長目,獼猴科,獼猴屬,臺灣獼猴,
海豚科,Delphinidae,哺乳綱,鯨目,海豚科,,,
海洋哺乳類,海洋哺乳類生物,哺乳綱,,,,,只確認到哺乳綱
穿山甲,Manis pentadactyla,哺乳綱,鱗甲目,穿山甲科,穿山甲屬,穿山甲,
尖鼠科,Soricidae;鼩鼱,哺乳綱,鼩蝟目,尖鼠科,,,
鼩形目,,哺乳綱,鼩形目,,,,
鳥綱,aves;bird;鳥類,鳥綱,,,,,
雀形目,Passeri;Passeriformes,鳥綱,雀形目,,,,
雁鴨科,Anatidae,鳥綱,雁形目,雁鴨科,,,
雉科,Phasianidae,鳥綱,雞形目,雉科,,,
家雞,雞,鳥綱,雞形目,雉科,原雞屬,家雞,
環頸雉,,鳥綱,雞形目,雉科,雉屬,環頸雉,
藍腹鷴,,鳥綱,雞形目,雉科,鷴屬,藍腹鷴,
鰹鳥科,,鳥綱,鰹鳥目,鰹鳥科,,,
鴴科,Charadriidae,鳥綱,鴴形目,鴴科,,,
鷗科,Laridae,鳥綱,鴴形目,鷗科,,,
鳩鴿科,Columbidae,鳥綱,鴿形目,鳩鴿科,,,
鷺科,Ardeidae,鳥綱,鵜形目,鷺科,,,
紫鷺,,鳥綱,鵜形目,鷺科,蒼鷺屬,紫鷺,
信天翁屬,,鳥綱,鸌形目,信天翁科,信天翁屬,,
爬蟲綱,reptile;reptilia;爬蟲類,爬蟲綱,,,,,
龜鱉目,testudines;turtle,爬蟲綱,龜鱉目,,,,
有鱗目,squamata,爬蟲綱,有鱗目,,,,
蛇,snake;serpentes,爬蟲綱,有鱗目,,,,
兩生綱,兩棲類;兩生類;兩棲綱;amphibia;amphibian,兩生綱,,,,,
無尾目,Anura(蛙類);Anura;蛙;蛙類,兩生綱,無尾目,,,,
條鰭魚綱,fish;硬骨魚;Actinopterygii,條鰭魚綱,,,,,fish 都是硬骨魚
沙鮻科,,條鰭魚綱,刺尾鯛目,沙鮻科,,,
石首魚科,,條鰭魚綱,刺尾鯛目,石首魚科,,,
石鱸科,,條鰭魚綱,刺尾鯛目,石鱸科,,,
星雞魚,,條鰭魚綱,刺尾鯛目,石鱸科,雞魚屬,星雞魚,
笛鯛科,,條鰭魚綱,刺尾鯛目,笛鯛科,,,
鯛科,,條鰭魚綱,刺尾鯛目,鯛科,,,
棘鯛屬,,條鰭魚綱,刺尾鯛目,鯛科,棘鯛屬,,
鰏科,,條鰭魚綱,刺尾鯛目,鰏科,,,
胡瓜魚科,,條鰭魚綱,胡瓜魚目,胡瓜魚科,,,
隆頭魚科,,條鰭魚綱,隆頭魚目,隆頭魚科,,,
四齒魨科,,條鰭魚綱,魨形目,四齒魨科,,,
鯉科,,條鰭魚綱,鯉形目,鯉科,,,
鯔科,,條鰭魚綱,鯔形目,鯔科,,,
帶魚科,,條鰭魚綱,鯖形目,帶魚科,,,
鯖科,,條鰭魚綱,鯖形目,鯖科,,,
馬加鰆屬,,條鰭魚綱,鯖形目,鯖科,馬加鰆屬,,
鮪屬,,條鰭魚綱,鯖形目,鯖科,鮪屬,,
鯡科,,條鰭魚綱,鯡形目,鯡科,,,
鯷科,,條鰭魚綱,鯡形目,鯷科,,,
海鯰科,,條鰭魚綱,鯰形目,海鯰科,,,
斑海鯰,,條鰭魚綱,鯰形目,海鯰科,海鯰屬,斑海鯰,
內爾褶囊海鯰,,條鰭魚綱,鯰形目,海鯰科,褶囊海鯰屬,內爾褶囊海鯰,
鬍鯰科,,條鰭魚綱,鯰形目,鬍鯰科,,,
鰕虎科,,條鰭魚綱,鰕虎目,鰕虎科,,,
尖吻鱸科,,條鰭魚綱,鰺形目,尖吻鱸科,,,
牙鮃科,,條鰭魚綱,鰺形目,牙鮃科,,,
舌鰨科,,條鰭魚綱,鰺形目,舌鰨科,,,
鰺科,,條鰭魚綱,鰺形目,鰺科,,,
鰤屬,,條鰭魚綱,鰺形目,鰺科,鰤屬,,
鰻形目,,條鰭魚綱,鰻形目,,,,
牛尾魚科,,條鰭魚綱,鱸形目,牛尾魚科,,,
鮨科,,條鰭魚綱,鱸形目,鮨科,,,
鸚哥魚屬,,條鰭魚綱,鱸形目,鸚哥魚科,鸚哥魚屬,,
鶴鱵科,,條鰭魚綱,鶴鱵目,鶴鱵科,,,
軟骨魚綱,軟骨魚,軟骨魚綱,,,,,
鯊魚,shark;鯊,軟骨魚綱,,,,,只確認到軟骨魚綱
真鯊科,,軟骨魚綱,真鯊目,真鯊科,,,
真鯊屬,,軟骨魚綱,真鯊目,真鯊科,真鯊屬,,
砂錐齒鯊科,,軟骨魚綱,鯖鯊目,砂錐齒鯊科,,,
鼠鯊科,,軟骨魚綱,鯖鯊目,鼠鯊科,,,
食人鯊屬,,軟骨魚綱,鯖鯊目,鼠鯊科,食人鯊屬,,
鯖鯊屬,,軟骨魚綱,鯖鯊目,鼠鯊科,鯖鯊屬,,
魟科,,軟骨魚綱,鱝目,魟科,,,
軟甲綱,,軟甲綱,,,,,
十足目,,軟甲綱,十足目,,,,
海膽綱,,海膽綱,,,,,
雙殼綱,斧足綱;bivalvia,雙殼綱,,,,,
腹足綱,gastropoda,腹足綱,,,,,
`;
  const REGION_ORDER = ["顱部", "軀幹", "近端多肉骨骼", "遠端少肉骨骼", "其他"];

  const DEFAULT_SIDES = `原始寫法,歸入
Indet.,UN
Indet,UN
Indeterminate,UN
Unknown,UN
R/L,UN
L/R,UN
R or L,UN
N/A,-
NA,-
n/a,-
`;
  const DEFAULT_ZH = Object.fromEntries(parseCSV(DEFAULT_ELEMENTS).rows.map((r) => [r.標準名稱, r.中文名稱]));
  function makeConfig(elementsCSV, aliasesCSV, sidesCSV, taxaCSV) {
    let et = parseCSV(elementsCSV || DEFAULT_ELEMENTS).rows;
    // 頭骨與顱骨是同一種骨骼：1.4.0 以前的設定檔分成 skull、cranium 兩列，讀取時合併為 cranium
    const cra = et.find((r) => r.標準名稱 === "cranium"), sku = et.find((r) => r.標準名稱 === "skull");
    if (cra && sku) { et = et.filter((r) => r !== sku); cra.別名 = uniq(["skull", ...`${sku.別名 || ""};${cra.別名 || ""}`.split(";").map((x) => x.trim())].filter(Boolean)).join(";"); }
    for (const [std, a] of [["cranium", "cran"], ["mandible", "mand"]]) {   // 簡寫；使用者已另行歸類時以使用者的為準
      const e = et.find((r) => r.標準名稱 === std), used = et.some((r) => [r.標準名稱, ...String(r.別名 || "").split(";")].some((x) => x.trim().toLowerCase() === a));
      if (e && !used) e.別名 = [e.別名, a].filter(Boolean).join(";");
    }
    const al = parseCSV(aliasesCSV || DEFAULT_ALIASES).rows;
    const idx = {}, info = {}, zh = {};
    for (const r of et) {
      idx[r.標準名稱.toLowerCase()] = r.標準名稱;
      for (const a of [r.標準名稱, ...String(r.別名 || "").split(";")]) {
        const k = a.trim().toLowerCase(); if (!k) continue;
        idx[k] = r.標準名稱; idx[k.replace(/[\s\-_]+/g, "")] = r.標準名稱;
      }
      zh[r.標準名稱] = r.中文名稱 = String(r.中文名稱 || "").trim() || DEFAULT_ZH[r.標準名稱] || extraZh(r.標準名稱);   // 舊的設定檔沒有這一欄
      info[r.標準名稱] = { region: r.骨骼區域, order: Number(r.部位順序), mni: r.側別MNI };
    }
    for (const [std, z] of Object.entries(zh)) if (z && idx[z] === undefined) idx[z] = std;   // 清單直接寫中文名稱時也認得
    const sideMap = {};
    for (const r of parseCSV(DEFAULT_SIDES).rows.concat(sidesCSV ? parseCSV(sidesCSV).rows : [])) sideMap[String(r.原始寫法).trim().toUpperCase()] = r.歸入;
    return {
      elements: et, aliases: al, idx, info, zh, sideMap, taxa: makeTaxa(taxaCSV),
      ruminants: new Set(al.filter((r) => String(r.反芻類).toUpperCase() === "Y").map((r) => r.資料名稱)),
    };
  }

  /** 骨骼分類.csv 沒有單獨列出、或寫法比標準名稱更細者的中文名稱（只用於顯示，不影響歸類） */
  const EXTRA_ZH = {
    "phalange 1": "第一指（趾）節骨", "phalange 2": "第二指（趾）節骨", "phalange 3": "第三指（趾）節骨",
    "phalanx 1": "第一指（趾）節骨", "phalanx 2": "第二指（趾）節骨", "phalanx 3": "第三指（趾）節骨",
    ph1: "第一指（趾）節骨", ph2: "第二指（趾）節骨", ph3: "第三指（趾）節骨",
    synsacrum: "綜薦骨", "horn core": "角心", alveolar: "齒槽殘件", baculum: "陰莖骨",
    angular: "角骨", basioccipital: "基枕骨", basipterygium: "腰帶骨", ceratohyal: "角舌骨", "ceratohyal + urohyal (fused)": "角舌骨＋尾舌骨（癒合）",
    cleithrum: "匙骨", dentary: "齒骨", "dermal spine": "皮棘", exethmoid: "外篩骨", "gular plate": "喉板", hyomandibular: "舌頜骨", hypural: "尾下骨",
    opercle: "鰓蓋骨", opercular: "鰓蓋骨", otolith: "耳石", "palatinal teeth": "腭齒", palatinum: "腭骨", palatine: "腭骨", "pharyngeal teeth": "咽齒",
    posttemporal: "後顳骨", preopercular: "前鰓蓋骨", preopercle: "前鰓蓋骨", pterygiophore: "擔鰭骨", quadrate: "方骨", radial: "輻狀骨", scale: "鱗片", spine: "棘",
    supracleithrum: "上匙骨", urohyal: "尾舌骨", urostyle: "尾桿骨", rostrum: "吻部", shell: "龜殼", carapace: "背甲", plastron: "腹甲", chela: "螯",
    "dorsal fin": "背鰭", "rostral node": "吻軟骨", scutum: "鱗甲", scute: "鱗甲", sting: "尾刺", stings: "尾刺", fish: "魚骨",
  };

  const VERT_KEYS = [["cervical", /cervical|頸椎/i], ["thoracic", /thoracic|胸椎/i], ["lumbar", /lumbar|腰椎/i],
    ["sacrum", /sacr|薦椎/i], ["caudal", /caudal|尾椎/i]];

  /** 依序嘗試：原樣 → 去掉 *? → 去掉括號註記 → 去掉空白與連字號 → 去掉結尾數字（Phalange 1） */
  function nameTries(name) {
    const s = String(name || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!s) return [];
    const tries = [s, s.replace(/[*?？]+$/, "").trim()];
    tries.push(tries[1].replace(/\s*[(（][^)）]*[)）]\s*/g, " ").trim());
    tries.push(tries[2].replace(/[\s\-_]+/g, ""));
    tries.push(tries[2].replace(/\s*\d+$/, "").trim(), tries[3].replace(/\d+$/, ""));
    tries.push(tries[4].replace(/s$/, ""), tries[4].replace(/es$/, ""));
    tries.push(tries[2].replace(/\s+bones?$/, "").trim(), tries[2].replace(/\s+/g, ""));
    return tries.filter(Boolean);
  }
  function lookupElement(cfg, name) {
    const tries = nameTries(name);
    if (!tries.length) return "UN";
    for (const t of tries) if (cfg.idx[t] !== undefined) return cfg.idx[t];
    return null;
  }
  const extraZh = (name) => { for (const t of nameTries(name)) if (Object.hasOwn(EXTRA_ZH, t)) return EXTRA_ZH[t]; return ""; };
  /** 標準名稱的中文（程式內部與設定檔仍用標準名稱，只有顯示用中文）；沒有對應時傳回原名 */
  const elementZh = (cfg, std) => cfg.zh[std] || extraZh(std) || String(std ?? "");
  /** 清單原始寫法的中文：比標準名稱更細的寫法（例如 Phalange 1）保留細節；note 用來分辨脊椎類別；teeth＝這筆紀錄有牙齒 */
  const boneZh = (cfg, raw, note = "", teeth = false) => (String(raw ?? "").trim() ? extraZh(raw) || elementZh(cfg, toothedBone(normalizeElement(cfg, raw, note), teeth || craniumNote(note) === "maxilla")) : "");
  function isKnownElement(cfg, name) { return lookupElement(cfg, name) !== null; }
  function normalizeElement(cfg, name, note = "") {
    const s = String(name || "").replace(/\s+/g, " ").trim();
    const std = lookupElement(cfg, s);
    if (std === null) return s || "UN";
    if (std === "vertebrae" && note) {
      const hits = VERT_KEYS.filter(([, p]) => p.test(note)).map(([k]) => k);
      if (hits.length === 1) return hits[0];
    }
    return std;
  }
  function elementInfo(cfg, std) {
    const i = cfg.info[std];
    if (!i) return { region: "其他", regionIdx: 4, order: 999, mni: "N" };
    const ri = REGION_ORDER.indexOf(i.region);
    return { region: i.region, regionIdx: ri < 0 ? 99 : ri, order: i.order, mni: i.mni };
  }

  function normalizeSide(v, cfg = null) {
    const s = String(v ?? "").trim();
    if (cfg && cfg.sideMap && cfg.sideMap[s.toUpperCase()] !== undefined) return cfg.sideMap[s.toUpperCase()];
    const u = s.toUpperCase().replace(/[*?？]+$/, "").trim();
    if (["L", "LEFT", "左"].includes(u)) return "L";
    if (["R", "RIGHT", "右"].includes(u)) return "R";
    if (["AX", "AXIAL", "中"].includes(u)) return "Ax";
    if (["", "-", "—"].includes(u)) return "-";
    if (["UN", "?", "？"].includes(u)) return "UN";
    return s;
  }
  const SIDE_ORDER = { L: 0, R: 1, Ax: 2, "-": 3, UN: 4 };
  const sideIdx = (s) => (s in SIDE_ORDER ? SIDE_ORDER[s] : 5);

  const ZONE_COLS = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const zonesOf = (r) => ZONE_COLS.filter((c) => c in r && !["", "-"].includes(String(r[c]).trim()));

  // ---------------------------------------------------------------- 物種對照
  const SIZE_PAT = /sze|size/i;
  const NOT_ANIMAL = "非動物遺留";
  const NON_FAUNA = new Set(["陶", "石", "pottery", "stone", NOT_ANIMAL]);
  const NON_TAXON = /sze|size|^un$|^unknown$|^不明$|^indet/i;
  const IDENT_EXCL = /sze|size|^UN$|^unknown$|^不明$|^indet/i;

  /** 物種設定：groups = [{name, order, include, raws:[{raw,n,nisp}]}] */
  function defaultSpeciesGroups(rows, existing = null, col = "物種") {
    const cnt = new Map(), nisp = new Map();
    for (const r of rows) {
      const v = r[col] ?? "";
      cnt.set(v, (cnt.get(v) || 0) + 1);
      nisp.set(v, (nisp.get(v) || 0) + (qtyOf(r.數量) ?? 1));
    }
    const groups = existing ? existing.map((g) => ({ ...g, raws: g.raws.map((x) => ({ ...x })) })) : [];
    const known = new Map();
    groups.forEach((g) => g.raws.forEach((x) => known.set(x.raw, g)));
    // 已知名稱：更新筆數
    for (const g of groups) for (const x of g.raws) { x.n = cnt.get(x.raw) || 0; x.nisp = nisp.get(x.raw) || 0; }
    const newNames = [...cnt.keys()].filter((n) => !known.has(n));
    if (!newNames.length) return { groups, added: [] };
    const byLow = groupBy(newNames, (n) => n.toLowerCase());
    const fresh = [];
    for (const [low, names] of byLow) {
      // 若已有同小寫的群組，併入
      const exist = groups.find((g) => g.name.toLowerCase() === low || g.raws.some((x) => x.raw.toLowerCase() === low));
      const raws = names.map((n) => ({ raw: n, n: cnt.get(n), nisp: nisp.get(n) })).sort((a, b) => b.n - a.n);
      if (exist) { exist.raws.push(...raws); continue; }
      const cat = /^(un|unknown|unid|不明|indet\.?)$/.test(low) ? 3 : SIZE_PAT.test(low) ? 2 : NON_FAUNA.has(low) ? 4 : 1;
      fresh.push({ name: raws[0].raw, include: cat !== 4, raws, _cat: cat, _tot: sum(raws, (x) => x.nisp) });
    }
    fresh.sort((a, b) => a._cat - b._cat || b._tot - a._tot || a.name.localeCompare(b.name));
    let start = groups.length ? Math.max(...groups.map((g) => g.order)) + 1 : 1;
    for (const g of fresh) { g.order = start++; delete g._cat; delete g._tot; groups.push(g); }
    return { groups, added: newNames };
  }

  function groupsFromCSV(text) {
    const rows = parseCSV(text).rows;
    const m = new Map();
    for (const r of rows) {
      const name = r.合併名稱 || r.原始名稱;
      if (!m.has(name)) m.set(name, { name, order: Number(r.排序) || 999, include: String(r.納入動物相 || "Y").toUpperCase() !== "N", raws: [] });
      m.get(name).raws.push({ raw: r.原始名稱, n: Number(r.筆數) || 0, nisp: 0 });
    }
    return [...m.values()];
  }
  function groupsToCSV(groups) {
    const out = [];
    [...groups].sort((a, b) => a.order - b.order).forEach((g) => g.raws.forEach((x) =>
      out.push({ 原始名稱: x.raw, 合併名稱: g.name, 筆數: x.n, 排序: g.order, 納入動物相: g.include ? "Y" : "N" })));
    return toCSV(["原始名稱", "合併名稱", "筆數", "排序", "納入動物相"], out);
  }

  function resolveSpecies(cfg, groups, name) {
    const hit = cfg.aliases.find((a) => name === a.中文名 || name === a.資料名稱);
    if (hit) {
      const cands = cfg.aliases.filter((a) => a.中文名 === hit.中文名).map((a) => a.資料名稱);
      for (const c of [name, ...cands]) {
        const g = groups.find((g) => g.name === c) || groups.find((g) => g.raws.some((x) => x.raw === c));
        if (g) return g.name;
      }
    }
    const g = groups.find((g) => g.name === name) || groups.find((g) => g.name.toLowerCase() === String(name).toLowerCase())
      || groups.find((g) => g.raws.some((x) => x.raw.toLowerCase() === String(name).toLowerCase()));
    return g ? g.name : null;
  }

  // ---------------------------------------------------------------- 分類（由辨識結果往回填）
  const UNKNOWN_NAME = /^(|-|—|不明|未知|un|unid|unknown|indet\.?|n\/?a)$/i;
  const knownName = (v) => !UNKNOWN_NAME.test(String(v ?? "").trim());
  const taxKey = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  /** 名稱 → {name: 辨識結果, lv: [綱, 目, 科, 屬, 種]} */
  function makeTaxa(csv) {
    const idx = new Map();
    const list = [csv, DEFAULT_TAXA].filter(Boolean).flatMap((t) => parseCSV(t).rows)
      .map((r) => ({ name: r.辨識結果, raws: [r.辨識結果, ...String(r.原始寫法 || "").split(";")], lv: RANKS.map((c) => (knownName(r[c]) ? r[c] : "")) }))
      .filter((e) => e.name);
    for (const e of list) for (const x of e.raws) if (x.trim() && !idx.has(taxKey(x))) idx.set(taxKey(x), e);
    // 上層名稱本身也能查：鹿科 → 偶蹄目、哺乳綱
    for (const e of list) e.lv.forEach((v, i) => { if (v && !idx.has(taxKey(v))) idx.set(taxKey(v), { name: v, lv: e.lv.map((x, j) => (j <= i ? x : "")) }); });
    return idx;
  }
  function lookupTaxon(cfg, name) {
    if (!knownName(name)) return null;
    const s = String(name).trim();
    const hit = cfg.taxa.get(taxKey(s)) || cfg.taxa.get(taxKey(s.replace(/[*?？]+$/, "")));
    if (hit) return hit;
    if (NON_FAUNA.has(s.toLowerCase())) return { name: s, lv: RANKS.map(() => NOT_ANIMAL) };
    // 體型分級：名稱註明綱別時用該綱，否則為哺乳綱
    if (SIZE_PAT.test(s)) return { name: s, lv: [(/[\u4e00-\u9fff]+?綱/.exec(s) || ["哺乳綱"])[0], "", "", "", ""] };
    return null;
  }
  /** 填入綱、目、科、屬、種、辨識結果。清單已有的值不變；空白或「不明」的上層由最細的已知分類往回填，
   *  比辨識結果更細的階層才是「不明」。回傳對照表中查不到的名稱 [{name, n}] */
  function fillTaxa(rows, cfg) {
    const cache = new Map(), miss = new Map();
    const rankOf = (v) => RANKS.indexOf(String(v).trim().slice(-1));
    for (const r of rows) {
      const key = [...RANKS, "物種", "辨識結果"].map((c) => r[c] ?? "").join("\u0001");
      let o = cache.get(key);
      if (!o) {
        // 放錯階層的值（例如科欄填「偶蹄目」）視為未填
        const own = RANKS.map((c, i) => { const v = String(r[c] ?? "").trim(); const k = rankOf(v); return knownName(v) && !(k >= 0 && k < 4 && k !== i) ? v : ""; });
        const lv = [...own];
        const name = String(r.物種 ?? "").trim(), hit = lookupTaxon(cfg, name);
        const finest = [...own].reverse().find(Boolean) || "";
        for (const t of [hit, lookupTaxon(cfg, finest)]) {
          // 和清單已有的分類不一致時，以清單為準，不混用
          if (!t || t.lv.some((v, i) => v && lv[i] && v !== lv[i])) continue;
          t.lv.forEach((v, i) => { if (v && !lv[i]) lv[i] = v; });
        }
        const lowest = [...lv].reverse().find(Boolean) || "";
        const given = knownName(r.辨識結果) ? String(r.辨識結果).trim() : "";
        const result = given || (knownName(name) ? (hit && !finest ? hit.name : name) : lowest) || "不明";
        o = { lv: lv.map((v) => v || "不明"), result, miss: knownName(name) && !hit && !own.includes(name) && !finest ? name : "" };
        cache.set(key, o);
      }
      RANKS.forEach((c, i) => { r[c] = o.lv[i]; });
      r.辨識結果 = o.result;
      if (o.miss) miss.set(o.miss, (miss.get(o.miss) || 0) + 1);
    }
    return [...miss].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
  }

  // ---------------------------------------------------------------- 準備資料
  /** 一顆牙一列的牙齒專用清單：有上下顎欄，且同一流水號分成多列、各記一個齒位。
   *  （顎骨標本一列記多個齒位「P4 M1 M2」的清單不算，那一列仍是一件顎骨） */
  const SINGLE_TOOTH = /^d?(?:[ICPM]\d|C)$/i;
  const toothOfRow = (r) => { const p = splitPos(r.齒位).pos; return SINGLE_TOOTH.test(p) ? p : ""; };
  /** 齒位欄有記錄牙齒的列（備註中的文字不算） */
  const hasTooth = (r) => [r.齒位, r["齒位.1"]].some((v) => /[A-Za-z]|齒/.test(String(v ?? "")));
  /** 顱骨（cranium、skull、Cran）帶有牙齒時就是上顎骨（使用者定） */
  const toothedBone = (el, teeth) => (teeth && el === "cranium" ? "maxilla" : el);
  /** 顱骨的備註是否寫明上顎或齒位（使用者定，2026-12-30）。
      maxilla＝改歸上顎骨；unsure＝不確定（疑似上顎、maxilla or mandible、maxilla？）；pre＝前上顎骨；空字串＝沒有寫明。後三者維持顱骨 */
  function craniumNote(note) {
    let t = String(note ?? "").replace(/\s+/g, " ");
    const pre = /pre[\s-]*max|前上[顎頜]|門齒骨/i.test(t);
    t = t.replace(/pre[\s-]*max[a-z]*|前上[顎頜]骨?|門齒骨/gi, "◇");
    const MX = "(?:max+il[a-z]*|\\bmaxi?\\b\\.?|上[顎頜]骨?)";
    if (new RegExp(MX, "i").test(t)) {
      const unsure = [`(?:疑似|可能|prob[a-z]*\\.?|maybe|perhaps)\\s*[為是]?\\s*(?:[左右]側?)?\\s*${MX}`, `n[o']t fit (?:the )?${MX}`, `${MX}\\s*(?:bone)?\\s*[?？]`,
        `(?:\\bor\\b|或)\\s*${MX}`, `${MX}\\s*(?:bone)?\\s*(?:\\bor\\b|或)`, `${MX}\\s*(?:and|&|\\+|/)\\s*(?:mand|下[顎頜])`];
      return unsure.some((p) => new RegExp(p, "i").test(t)) ? "unsure" : "maxilla";
    }
    if (pre) return "pre";
    if (/mand|下[顎頜]|顱骨/i.test(t)) return "";   // 可能是下顎，或記錄者寫明是（近完整的）顱骨
    return /(?:^|[^A-Za-z0-9])(?:d?[IPM]|d?PM)\d(?!\d)|犬齒|門齒|臼齒/i.test(t) ? "maxilla" : "";
  }
  function isPerToothList(rows) {
    if (!rows.some((r) => r.上下顎)) return false;
    const first = new Map();
    for (const r of rows) {
      const p = toothOfRow(r); if (!p || !r.流水號) continue;
      if (!first.has(r.流水號)) first.set(r.流水號, p);
      else if (first.get(r.流水號) !== p) return true;
    }
    return false;
  }

  /** 為每列加上計算欄位；log 收集警示 */
  function prepare(rows, cfg, groups) {
    const log = [];
    const map = new Map(); const ord = new Map(); const inc = new Map();
    for (const g of groups) for (const x of g.raws) { map.set(x.raw, g.name); ord.set(g.name, g.order); inc.set(g.name, g.include); }
    const perTooth = isPerToothList(rows);
    for (const r of rows) {
      const q = qtyOf(r.數量);
      r._tooth = perTooth && !!toothOfRow(r);   // 這一列是牙齒，不是顎骨標本（不列入 MNI）
      if (q === null) log.push({ 類型: "數量非數字", 流水號: r.流水號, 原表列號: r._列號, 內容: `「${r.數量}」視為 1` });
      r._qty = q ?? 1;
      r._sp = map.get(r.物種) ?? r.物種;
      r._spOrder = ord.get(r._sp) ?? 9999;
      r._spInclude = inc.get(r._sp) ?? true;
      r._el = toothedBone(normalizeElement(cfg, r.骨骼, r.備註 || ""), hasTooth(r));
      r._elByNote = r._el === "cranium" && craniumNote(r.備註) === "maxilla";
      if (r._elByNote) { r._el = "maxilla"; log.push({ 類型: "顱骨依備註改歸上顎骨", 流水號: r.流水號, 原表列號: r._列號, 內容: String(r.備註) }); }
      const i = elementInfo(cfg, r._el);
      r._region = i.region; r._regionIdx = i.regionIdx; r._elIdx = i.order; r._mni = i.mni;
      r._side = normalizeSide(r.側, cfg);
    }
    return log;
  }

  /** 長表的一列在原始清單中對應的列：流水號相同；流水號重複時，再用物種與出土脈絡分辨 */
  const LONG_CTX = ["物種", "發掘區", "坑號", "大區", "小區", "層位", "現象號"];
  function rowsOfLong(byId, x) {
    let c = byId.get(x.流水號) || [];
    for (const k of LONG_CTX) {
      if (c.length < 2) break;
      const m = c.filter((r) => String(r[k] ?? "") === String(x[k] ?? ""));
      if (m.length) c = m;
    }
    return c;
  }
  /** 把清單的篩選套用到長表：只留下對應到 view（篩選後的列）的長表列。沒有篩選時原樣傳回。
      回傳 {longs, total, kept, orphan}；orphan＝流水號不在清單中、無法判斷是否符合篩選的列（有篩選時不採用） */
  function filterLongs(longs, view, rows) {
    const total = sum(Object.values(longs), (t) => t.length);
    if (view.length === rows.length) return { longs, total, kept: total, orphan: 0 };
    const byId = groupBy(rows, (r) => r.流水號), inView = new Set(view);
    const out = {}; let kept = 0, orphan = 0;
    for (const [bone, t] of Object.entries(longs)) {
      out[bone] = t.filter((x) => {
        const c = rowsOfLong(byId, x);
        if (!c.length) orphan += 1;
        return c.some((r) => inView.has(r));
      });
      kept += out[bone].length;
    }
    return { longs: out, total, kept, orphan };
  }

  /** 名稱提醒：清單寫法的意思有疑義的物種（依原始寫法，不分大小寫） */
  const SPECIES_NOTES = {
    cervus: "「cervus」的中文名沿用「梅花鹿」，但清單中的 cervus 可能是指鹿科（Cervidae），鑑定只到鹿科，不能直接當作確定的梅花鹿。",
  };
  /** 傳回這些原始寫法需要的提醒（不重複） */
  const speciesNotes = (raws) => uniq(raws.map((x) => SPECIES_NOTES[String(x ?? "").trim().toLowerCase()]).filter(Boolean));

  const spOrderMap = (groups) => new Map(groups.map((g) => [g.name, g.order]));

  // ---------------------------------------------------------------- 動物相
  /** col：計算的分類欄（預設物種）；groups：該欄的名稱合併與排序設定 */
  /** taxCols：另外列出的上層分類欄（例如 綱、目、科），只是說明欄位，不影響 NISP */
  function fauna(rows, groups, col = "物種", taxCols = []) {
    const ord = spOrderMap(groups);
    let use;
    if (col === "物種") use = rows.filter((r) => r._spInclude).map((r) => [r._sp, r]);
    else {
      const map = new Map(), inc = new Map();
      for (const g of groups) for (const x of g.raws) { map.set(x.raw, g.name); inc.set(g.name, g.include); }
      use = rows.map((r) => [map.get(r[col] ?? "") ?? (r[col] ?? ""), r]).filter(([k]) => inc.get(k) !== false);
    }
    const by = groupBy(use, (x) => x[0]);
    const hasW = rows.some((r) => r.重量 !== undefined && r.重量 !== "");
    const wOf = (r) => { const m = /^\s*(\d+(?:\.\d+)?)/.exec(String(r.重量 ?? "")); return m ? parseFloat(m[1]) : 0; };
    let t = [...by].map(([sp, xs]) => {
      const rs = xs.map((x) => x[1]);
      const o = { 物種: sp, NISP: sum(rs, (r) => r._qty), 筆數: rs.length };
      if (hasW) o.重量 = sum(rs, wOf);
      for (const c of taxCols) o["_tax_" + c] = taxOf(rs, c);
      return o;
    });
    t.sort((a, b) => (ord.get(a.物種) ?? 9999) - (ord.get(b.物種) ?? 9999) || b.NISP - a.NISP);
    const total = sum(t, (x) => x.NISP);
    const idTotal = sum(t.filter((x) => !IDENT_EXCL.test(x.物種)), (x) => x.NISP);
    t.forEach((x) => { x.百分比 = total ? x.NISP / total : 0; x.可鑑定百分比 = IDENT_EXCL.test(x.物種) ? null : (idTotal ? x.NISP / idTotal : 0); });
    const wTotal = hasW ? sum(t, (x) => x.重量) : null;
    if (hasW) t.forEach((x) => (x.重量百分比 = wTotal ? x.重量 / wTotal : 0));
    return { table: t, total, idTotal, hasW, wTotal };
  }

  /** 一群紀錄在某分類欄的值（依筆數多寡；不一致時以「／」相連） */
  function taxOf(rs, c) {
    const m = new Map();
    for (const r of rs) { const v = String(r[c] ?? "").trim(); if (v && v !== "-") m.set(v, (m.get(v) || 0) + 1); }
    return [...m].sort((a, b) => b[1] - a[1]).map((x) => x[0]).join("／");
  }

  // ---------------------------------------------------------------- MNI
  /** override: {物種: {骨骼: true/false}} */
  function mniEligible(r, cfg, override) {
    const o = override && override[r._sp] && override[r._sp][r._el];
    if (o === true || o === false) return o;
    return r._mni === "Y" || (r._mni === "反芻類" && cfg.ruminants.has(r._sp));
  }
  function mniDefault(cfg, sp, el) {
    const i = elementInfo(cfg, el);
    return i.mni === "Y" || (i.mni === "反芻類" && cfg.ruminants.has(sp));
  }

  function chromatic(sets) {
    const n = sets.length;
    if (!n) return 0;
    const adj = sets.map((a, i) => sets.map((b, j) => i !== j && a.some((z) => b.includes(z))));
    const zc = {};
    for (const s of sets) for (const z of s) zc[z] = (zc[z] || 0) + 1;
    const lower = Math.max(1, ...Object.values(zc));
    const order = [...Array(n).keys()].sort((a, b) => adj[b].filter(Boolean).length - adj[a].filter(Boolean).length);
    if (n > 80) {
      const color = {};
      for (const v of order) {
        const used = new Set(Object.keys(color).filter((u) => adj[v][u]).map((u) => color[u]));
        let c = 0; while (used.has(c)) c++; color[v] = c;
      }
      return Math.max(...Object.values(color)) + 1;
    }
    const can = (k) => {
      const color = new Array(n).fill(-1);
      const bt = (pos) => {
        if (pos === n) return true;
        const v = order[pos];
        const used = new Set();
        for (let u = 0; u < n; u++) if (adj[v][u] && color[u] >= 0) used.add(color[u]);
        const maxc = Math.max(-1, ...color) + 1;
        for (let c = 0; c < Math.min(k, maxc + 1); c++) {
          if (!used.has(c)) { color[v] = c; if (bt(pos + 1)) return true; color[v] = -1; }
        }
        return false;
      };
      return bt(0);
    };
    let k = lower; while (!can(k)) k++;
    return k;
  }

  /** 回傳 {species:[{物種,側別MNI,側別依據,區位MNI,區位依據}], detail:{物種:[部位列]}} */
  function mni(rows, cfg, groups, override) {
    const ord = spOrderMap(groups);
    const base = rows.filter((r) => r._spInclude && !NON_TAXON.test(r._sp));
    const skipped = uniq(rows.filter((r) => r._spInclude && NON_TAXON.test(r._sp)).map((r) => r._sp));
    const lr = base.filter((r) => !r._tooth && (r._side === "L" || r._side === "R"));   // 牙齒不列入 MNI
    const species = uniq(base.map((r) => r._sp)).sort((a, b) => (ord.get(a) ?? 9999) - (ord.get(b) ?? 9999));
    const detail = {}, summ = [];
    for (const sp of species) {
      const rs = lr.filter((r) => r._sp === sp);
      const byEl = groupBy(rs, (r) => r._el);
      const els = [];
      for (const [el, ers] of byEl) {
        const info = elementInfo(cfg, el);
        const row = { 骨骼部位: el, _ri: info.regionIdx, _oi: info.order, 預設: mniDefault(cfg, sp, el),
          納入: mniEligible(ers[0], cfg, override) };
        for (const s of ["L", "R"]) {
          const ss = ers.filter((r) => r._side === s);
          const zoned = ss.filter((r) => zonesOf(r).length);
          const sets = zoned.map(zonesOf);
          let mne = chromatic(sets);
          if (mne === 0 && ss.length) mne = 1;
          const zc = {};
          sets.forEach((st) => st.forEach((z) => (zc[z] = (zc[z] || 0) + 1)));
          row[s] = { n: ss.length, qty: sum(ss, (r) => r._qty), zoned: zoned.length, unzoned: ss.length - zoned.length, mne,
            zc, specimens: zoned.map((r, i) => ({ id: r.流水號, zones: sets[i].join("") })) };
        }
        row.側別最大 = Math.max(row.L.n, row.R.n);
        row.區位最大 = Math.max(row.L.mne, row.R.mne);
        els.push(row);
      }
      els.sort((a, b) => a._ri - b._ri || a._oi - b._oi || a.骨骼部位.localeCompare(b.骨骼部位));
      detail[sp] = els;
      const use = els.filter((e) => e.納入);
      const best = (key, sub) => {
        if (!use.length) return [1, "無可判側別骨骼，以出現計 1"];
        const m = Math.max(...use.map((e) => e[key]));
        if (m === 0) return [1, "無可判側別骨骼，以出現計 1"];
        const basis = [];
        for (const e of use) for (const s of ["L", "R"]) if (e[s][sub] === m) basis.push(`${elementZh(cfg, e.骨骼部位)} ${s === "L" ? "左" : "右"}`);
        return [m, basis.join("、")];
      };
      const [sm, sb] = best("側別最大", "n");
      const [zm, zb] = best("區位最大", "mne");
      summ.push({ 物種: sp, 側別MNI: sm, 側別依據: sb, 區位MNI: zm, 區位依據: zb });
    }
    const ts = sum(summ, (x) => x.側別MNI), tz = sum(summ, (x) => x.區位MNI);
    summ.forEach((x) => { x.側別百分比 = ts ? x.側別MNI / ts : 0; x.區位百分比 = tz ? x.區位MNI / tz : 0; });
    return { species: summ, detail, skipped, totalSide: ts, totalZone: tz, toothRows: base.filter((r) => r._tooth).length };
  }

  // ---------------------------------------------------------------- 骨骼部位
  function elements(rows, sp) {
    const rs = rows.filter((r) => r._sp === sp);
    const total = sum(rs, (r) => r._qty);
    const g = groupBy(rs, (r) => `${r._el}\u0001${r._side}`);
    let t = [...g.values()].map((x) => ({ 骨骼區域: x[0]._region, 骨骼部位: x[0]._el, 側別: x[0]._side, 加總: sum(x, (r) => r._qty),
      _ri: x[0]._regionIdx, _oi: x[0]._elIdx }));
    t.sort((a, b) => a._ri - b._ri || a._oi - b._oi || a.骨骼部位.localeCompare(b.骨骼部位) || sideIdx(a.側別) - sideIdx(b.側別));
    const reg = {};
    t.forEach((x) => (reg[x.骨骼區域] = (reg[x.骨骼區域] || 0) + x.加總));
    t.forEach((x) => { x.區域百分比 = x.加總 / reg[x.骨骼區域]; x.整體百分比 = total ? x.加總 / total : 0; });
    const regions = REGION_ORDER.filter((r) => r in reg).concat(Object.keys(reg).filter((r) => !REGION_ORDER.includes(r)))
      .map((r) => ({ 骨骼區域: r, 加總: reg[r], 整體百分比: total ? reg[r] / total : 0 }));
    const byEl = groupBy(t, (x) => x.骨骼部位);
    const noSide = [...byEl.values()].map((xs) => ({ 骨骼區域: xs[0].骨骼區域, 骨骼部位: xs[0].骨骼部位, 加總: sum(xs, (x) => x.加總) }));
    noSide.forEach((x) => { x.區域百分比 = x.加總 / reg[x.骨骼區域]; x.整體百分比 = total ? x.加總 / total : 0; });
    // 左右對照（只取有 L／R 的部位）
    const lr = new Map();
    for (const x of t) {
      if (x.側別 !== "L" && x.側別 !== "R") continue;
      const k = x.骨骼部位;
      if (!lr.has(k)) lr.set(k, { 骨骼區域: x.骨骼區域, 骨骼部位: k, L: 0, R: 0, _ri: x._ri, _oi: x._oi });
      lr.get(k)[x.側別] += x.加總;
    }
    const sides = [...lr.values()].sort((a, b) => a._ri - b._ri || a._oi - b._oi || a.骨骼部位.localeCompare(b.骨骼部位));
    const totL = sum(sides, (x) => x.L), totR = sum(sides, (x) => x.R);
    const regLR = {};
    sides.forEach((x) => { x.合計 = x.L + x.R; regLR[x.骨骼區域] = (regLR[x.骨骼區域] || 0) + x.合計; });
    sides.forEach((x) => { x.L百分比 = totL ? x.L / totL : 0; x.R百分比 = totR ? x.R / totR : 0; x.區域百分比 = x.合計 / regLR[x.骨骼區域]; });
    const nonLR = total - totL - totR;
    return { table: t, regions, noSide, total, sides, totL, totR, nonLR };
  }

  // ---------------------------------------------------------------- 性別
  const SEX_PAT = /\b(female|femal)\b|\bmale\b|雌|雄|(?<![a-zA-Z])公(?![分斤尺克里])|母(?![體岩語])/gi;
  const CANINE_PAT1 = /canine|tusk|犬齒|獠牙/i, CANINE_PAT2 = /(?<![A-Za-z])d?C(?![a-z])/;
  const UNCERTAIN_PAT = /[?？]|prob|possib|maybe|perhaps|可能|疑|或/i;
  const UPPER_PAT = /upper|上顎|上頜|上犬|maxill/i, LOWER_PAT = /lower|下顎|下頜|下犬|mandib/i;
  const SAME_IND = /同個體|同一個體|same individual/i;
  const UPPER_BONES = new Set(["maxilla", "premaxilla", "skull", "cranium"]), LOWER_BONES = new Set(["mandible"]);
  const SEX_ROWS = ["male", "male?", "female?", "female"];
  const SEX_ZH = { male: "雄性", "male?": "疑似雄性", "female?": "疑似雌性", female: "雌性" };   // 顯示用；設定檔仍存 male／female

  function jawFrom(cfg, text, bone) {
    const up = UPPER_PAT.test(text), low = LOWER_PAT.test(text);
    if (up && !low) return "上顎";
    if (low && !up) return "下顎";
    const b = normalizeElement(cfg, bone);
    if (UPPER_BONES.has(b)) return "上顎";
    if (LOWER_BONES.has(b)) return "下顎";
    return "";
  }

  function sexFromColumn(v) {
    const s = String(v ?? "").trim();
    if (!s || s === "-" || /^(n\/?a|un|unknown|indet\.?)$/i.test(s)) return null;
    const q = /[?？]/.test(s) || /prob|可能|疑/i.test(s);
    let sx = null;
    if (/^(f|female|femal|雌|母)/i.test(s.replace(/^(prob\.?|probably)\s*/i, ""))) sx = "female";
    else if (/^(m|male|雄|公)/i.test(s.replace(/^(prob\.?|probably)\s*/i, ""))) sx = "male";
    return sx ? sx + (q ? "?" : "") : null;
  }
  function analyseSexNote(cfg, note, bone) {
    const hits = [...note.matchAll(SEX_PAT)].map((m) => m[0]);
    if (!hits.length) return null;
    const sexes = uniq(hits.map((h) => (/^fem/i.test(h) || h === "雌" || h === "母" ? "female" : "male")));
    const sex = sexes.length === 1 ? sexes[0] : "矛盾";
    let uncertain = false;
    for (const ch of note.split(/[,，;；\n]/)) {
      if (!ch.trim()) continue;
      SEX_PAT.lastIndex = 0;
      if (new RegExp(SEX_PAT.source, "i").test(ch) && UNCERTAIN_PAT.test(ch)) uncertain = true;
    }
    const canine = CANINE_PAT1.test(note) || CANINE_PAT2.test(note);
    let jaw = jawFrom(cfg, note, bone);
    if (UPPER_PAT.test(note) && LOWER_PAT.test(note)) jaw = "不明";
    if (!jaw) jaw = "不明";
    return { 判定詞: hits.join("、"), 性別: sex + (uncertain && sex !== "矛盾" ? "?" : ""), 犬齒依據: canine ? "是" : "否",
      上下顎: jaw, 同個體註記: SAME_IND.test(note) ? "是" : "" };
  }

  /** override: {流水號: {採計:true/false, 性別, 上下顎}} */
  function sex(rows, cfg, sp, override = {}) {
    const det = [];
    for (const r of rows.filter((r) => r._sp === sp)) {
      let a = analyseSexNote(cfg, String(r.備註 || ""), r.骨骼);
      const cs = sexFromColumn(r.性別);
      if (cs) {
        const ctx = String(r.備註 || "") + " " + String(r.骨骼 || "");
        if (!a) {
          const jaw = jawFrom(cfg, String(r.備註 || ""), r.骨骼) || "不明";
          a = { 判定詞: "", 性別: cs, 犬齒依據: CANINE_PAT1.test(ctx) || CANINE_PAT2.test(ctx) ? "是" : "否", 上下顎: jaw, 同個體註記: SAME_IND.test(String(r.備註 || "")) ? "是" : "" };
        } else if (a.性別.replace("?", "") !== cs.replace("?", "")) a.性別 = "矛盾";
        else a.性別 = cs;
        a.判定詞 = [`性別欄：${r.性別}`, a.判定詞].filter(Boolean).join("、");
      }
      if (!a) continue;
      const cj = jawOfValue(r.上下顎); if (cj) a.上下顎 = cj;
      if (a.犬齒依據 === "否" && /^(d?C|canine|犬齒)$/i.test(splitPos(r.齒位).pos || String(r.齒位 ?? "").trim())) a.犬齒依據 = "是";
      const auto = a.犬齒依據 === "是" && a.性別 !== "矛盾";
      const reason = auto ? "" : a.性別 === "矛盾" ? "性別詞互相矛盾" : "未提到犬齒，不採計";
      const o = override[r.流水號] || {};
      det.push({ 原表列號: r._列號, 流水號: r.流水號, 骨骼: r.骨骼, 側: r.側, 數量: r.數量, 備註: r.備註, ...a,
        自動採計: auto, 不採計原因: reason,
        採計: o.採計 ?? auto, 性別_用: o.性別 || a.性別, 上下顎_用: o.上下顎 || a.上下顎, 已修改: Object.keys(o).length > 0 });
    }
    const tab = {};
    SEX_ROWS.forEach((s) => (tab[s] = { 上顎: 0, 下顎: 0, 不明: 0 }));
    for (const d of det.filter((d) => d.採計)) {
      if (!tab[d.性別_用]) tab[d.性別_用] = { 上顎: 0, 下顎: 0, 不明: 0 };
      const col = d.上下顎_用 === "上顎" || d.上下顎_用 === "下顎" ? d.上下顎_用 : "不明";
      tab[d.性別_用][col] += 1;
    }
    const table = Object.entries(tab).map(([k, v]) => ({ 性別: k, ...v, 合計: v.上顎 + v.下顎 + v.不明 }));
    return { table, detail: det };
  }

  // ---------------------------------------------------------------- 年齡
  const MAIN_TEETH = ["dp4", "P4", "M1", "M2", "M3"];
  const WEAR_NOTE_A = /\/\s*[a-nuv]\b|\/\s*\d\/\d|"[a-nuv]"|磨耗/, WEAR_NOTE_B = /stage|unerupt|erupt|crypt|wear/i;
  const isWearNote = (s) => WEAR_NOTE_A.test(s) || WEAR_NOTE_B.test(s);

  function normPos(p) {
    let s = String(p ?? "").trim();
    if (!s) return "";
    s = s.replace(/\s*(or|\/|、)\s*/gi, "/");
    s = s.replace(/^p\s*m\s*(\d)/i, "P$1");
    s = s.replace(/^d\s*p\s*(\d)/i, "dP$1");
    s = s.replace(/^([ipcm])(\d)/i, (m, a, b) => a.toUpperCase() + b);
    s = s.replace(/\/([ipcm])(\d)/gi, (m, a, b) => "/" + a.toUpperCase() + b);
    s = s.replace(/^(M\d)\/(\d)$/, "$1/M$2");
    return s;
  }
  const colOfPos = (p) => ({ dP4: "dp4", P4: "P4", M1: "M1", M2: "M2", M3: "M3" })[p] || null;
  const isNum = (v) => v !== "" && v !== null && v !== undefined && !isNaN(Number(v));

  // 上下顎欄的寫法 → 上顎／下顎（這一欄裡 L＝lower，不是左側）
  function jawOfValue(v) {
    const s = String(v ?? "").trim().replace(/[?？]+$/, "").trim();
    if (!s) return "";
    if (/^(u|up|upper|上|上顎|上頜|max|maxilla|maxillary|mx)$/i.test(s)) return "上顎";
    if (/^(l|lo|low|lower|下|下顎|下頜|mand|mandible|mandibular|md)$/i.test(s)) return "下顎";
    return "";
  }
  const SUP = { "¹": "1", "²": "2", "³": "3", "⁴": "4" }, SUB = { "₁": "1", "₂": "2", "₃": "3", "₄": "4" };
  /** 齒位寫法中帶的上下顎：上M1、M1下、上顎M1、M¹（上）、M₁（下）→ {pos, jaw} */
  function splitPos(p) {
    let s = String(p ?? "").trim(), jaw = "";
    const m = /^(上顎|上頜|下顎|下頜|上|下)\s*(.+)$/.exec(s) || /^(.+?)\s*(上顎|上頜|下顎|下頜|上|下)$/.exec(s);
    if (m) { const j = /^[上下]/.test(m[1]) ? m[1] : m[2]; jaw = j[0] === "上" ? "上顎" : "下顎"; s = /^[上下]/.test(m[1]) ? m[2] : m[1]; }
    if (/[¹²³⁴]/.test(s)) { jaw ||= "上顎"; s = s.replace(/[¹²³⁴]/g, (c) => SUP[c]); }
    if (/[₁₂₃₄]/.test(s)) { jaw ||= "下顎"; s = s.replace(/[₁₂₃₄]/g, (c) => SUB[c]); }
    return { pos: normPos(s), jaw };
  }
  /** 一列的上下顎：上下顎欄 → 齒位寫法 → 備註與骨骼名稱 */
  function jawOfRow(cfg, r, posRaw) {
    return jawOfValue(r.上下顎) || splitPos(posRaw).jaw || jawFrom(cfg, String(r.備註 || ""), r.骨骼);
  }
  /** 萌發階段／磨耗：第一組用「萌發階段」標準欄（沒有時用 stage），第二組用 stage.1 */
  const stageOf = (r, suf) => String((suf ? r["stage" + suf] : r.萌發階段 ?? r.stage) ?? "").trim();

  function collectTeeth(cfg, wide, longs, log) {
    const recs = [];
    for (const bone of ["mandible", "tooth", "maxilla"]) {
      const t = longs[bone];
      if (!t || !t.length || !("齒位" in t[0])) continue;
      for (const r of t) {
        let jaw = { upper: "上顎", lower: "下顎" }[String(r.上下顎 || "").toLowerCase()] || "";
        if (!jaw) jaw = jawFrom(cfg, "", r.骨骼);
        recs.push({ 流水號: r.流水號, 骨骼: r.骨骼, 上下顎: jaw, 齒位: normPos(r.齒位), 側別: r.側別 || "",
          磨耗: String(r.磨耗 || "").trim(), 來源: `長表_${bone}` });
      }
    }
    for (const suf of ["", ".1"]) {
      const pc = "齒位" + suf, wmc = "WM" + suf;
      for (const r of wide) {
        if (!(pc in r) || r[pc] === "") continue;
        let stage = stageOf(r, suf);
        const wm = String(r[wmc] || "").trim();
        if (!stage && wm && !isNum(wm)) {
          stage = wm;
          log.push({ 類型: "磨耗放在 WM 欄", 流水號: r.流水號, 原表列號: r._列號, 內容: `${pc}=${r[pc]}：WM 欄「${wm}」視為磨耗` });
        }
        recs.push({ 流水號: r.流水號, 骨骼: r.骨骼, 上下顎: jawOfRow(cfg, r, r[pc]), 齒位: splitPos(r[pc]).pos,
          側別: normalizeSide(r.側), 磨耗: stage, 來源: "原表齒位欄", 年齡分級: String(r.年齡分級 ?? "").trim() });
      }
    }
    return recs;
  }

  function age(rows, cfg, sp, longs) {
    const log = [];
    const wide = rows.filter((r) => r._sp === sp);
    const all = collectTeeth(cfg, wide, longs, log);
    let rec = all.filter((r) => r.磨耗 && r.齒位);
    // 記錄者自己的年齡分級（年齡分級欄）：同一流水號＋上下顎的值
    const own = new Map();
    for (const r of all) if (r.年齡分級) { const k = r.流水號 + "\u0001" + r.上下顎; if (!own.has(k)) own.set(k, []); if (!own.get(k).includes(r.年齡分級)) own.get(k).push(r.年齡分級); }
    for (const [k, v] of own) if (!rec.some((r) => r.流水號 + "\u0001" + r.上下顎 === k)) {
      const [id, jaw] = k.split("\u0001"); const r0 = all.find((r) => r.流水號 === id && r.上下顎 === jaw);
      rec.push({ ...r0, 齒位: "", 磨耗: "", 來源: "年齡分級欄" });
    }
    const seen = new Set();
    rec = rec.filter((r) => { const k = [r.流水號, r.上下顎, r.齒位, r.側別, r.磨耗, r.來源].join("|"); if (seen.has(k)) return false; seen.add(k); return true; });
    for (const [, d] of groupBy(rec, (r) => r.流水號)) {
      const known = uniq(d.map((r) => r.上下顎).filter(Boolean));
      if (known.length === 1) d.forEach((r) => { if (!r.上下顎) r.上下顎 = known[0]; });
    }
    const rowNo = new Map(); for (const r of rows) if (!rowNo.has(r.流水號)) rowNo.set(r.流水號, r._列號);
    const out = [];
    for (const [, d] of groupBy(rec, (r) => r.流水號 + "\u0001" + r.上下顎)) {
      const row = { 流水號: d[0].流水號, 骨骼: uniq(d.map((r) => r.骨骼)).join("、"), 上下顎: d[0].上下顎 };
      MAIN_TEETH.forEach((c) => (row[c] = ""));
      const other = [], conflicts = [];
      for (const [pos, dd] of groupBy(d, (r) => r.齒位)) {
        if (!pos) continue;
        const vals = []; const low = new Set();
        for (const x of dd) if (!low.has(x.磨耗.toLowerCase())) { low.add(x.磨耗.toLowerCase()); vals.push(x.磨耗); }
        const c = colOfPos(pos);
        if (c) {
          row[c] = vals.join("; ");
          if (vals.length > 1) conflicts.push(`${pos} 有多個磨耗值（${dd.map((x) => `${x.磨耗}[${x.來源}]`).join("、")}）`);
        } else other.push(`${pos}:${vals.join("/")}`);
      }
      row.其他齒位 = other.join("; ");
      row.側別 = uniq(d.map((r) => r.側別)).filter((s) => s && s !== "-").join("、");
      row.來源 = uniq(d.map((r) => r.來源)).join("、");
      const ov = own.get(row.流水號 + "\u0001" + row.上下顎) || own.get(row.流水號 + "\u0001") || [];
      row.年齡分級 = ov.length === 1 ? ov[0] : "";
      if (ov.length > 1) conflicts.push(`年齡分級不一致（${ov.join("、")}）`);
      row.檢查 = conflicts.join("；");
      row.原表列號 = rowNo.get(row.流水號) ?? "";
      out.push(row);
    }
    const jo = { 下顎: 0, 上顎: 1, "": 2 };
    out.sort((a, b) => jo[a.上下顎] - jo[b.上下顎] || String(a.流水號).localeCompare(String(b.流水號)));
    const got = new Set(rec.map((r) => r.流水號));
    const jawbones = new Set(["tooth", "mandible", "maxilla", "premaxilla", "skull", "cranium"]);
    const missing = wide.filter((r) => jawbones.has(normalizeElement(cfg, r.骨骼)) && isWearNote(String(r.備註 || "")) && !got.has(r.流水號))
      .map((r) => ({ 原表列號: r._列號, 流水號: r.流水號, 骨骼: r.骨骼, 側: r.側, 備註: r.備註 }));
    return { table: out, records: rec, missing, log };
  }

  // 磨耗等級排序（Grant 系統）：C → V → E → H → U → a…n；其他依字母
  const WEAR_ORDER = ["in crypt", "crypt", "cr", "c?", "unerupt", "unerupted", "v", "erupting", "er", "e?", "h", "1/2", "u", "unworn", "no wear",
    "a", "b", "c", "d", "e", "f", "g", "h1", "j", "k", "l", "m", "n"];
  function wearRank(w) {
    let s = String(w).trim();
    const up = { C: "crypt", V: "v", E: "erupting", H: "h", U: "u" };
    s = up[s] || s.toLowerCase();
    const i = WEAR_ORDER.indexOf(s);
    return i >= 0 ? i : 100;
  }


  // ---------------------------------------------------------------- Lemoine et al. 2014 年齡組
  // Table 1：0 未萌出；1 齒囊穿孔；2 齒囊中可見；3 齒冠礦化完成；4 萌出穿過骨；5 萌出一半；6 完全萌出無磨耗；
  //          7–19 = Grant TWS a、b、c、d、e、f、g、h、j、k、l、m、n；S（脫落）以 20 表示
  // Table 3：各年齡組 dP4、P4、M1、M2、M3 的分數範圍；「上顎/下顎」不同時寫成 "上/下"
  const LEMOINE = {
    Specific: {
      order: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
      ages: { 1: "≤1 個月", 2: "3–5 個月", 3: "6–8 個月", 4: "8–12 個月", 5: "12–16 個月", 6: "18–30 個月", 7: "30–52 個月", 8: "52–72 個月", 9: "72–96 個月", 10: ">96 個月" },
      t: {
        1: ["U-7", "U", "U-2", "U", "U"], 2: ["8-10", "U-3", "3-6", "U-2", "U"], 3: ["9-11", "U-3", "7-9", "2-3", "U-2"],
        4: ["11-S/11-15", "U-7", "9-11", "4-7", "U-3"], 5: ["S", "8-10", "9-12", "7-9", "2-4/2-5"], 6: ["S", "8-11", "10-12", "8-10", "4-8"],
        7: ["S", "8-12", "13-14", "8-11", "5-9"], 8: ["S", "10-13/9-13", "14-16", "10-13", "7-11"], 9: ["S", "11-14", "15-19", "12-16", "10-12"],
        10: ["S", "13-14", "18-19", "16-19", "12-15"],
      },
    },
    "Simplified-A": {
      order: ["A", "B", "C", "D", "E", "F", "G"],
      ages: { A: "≤1 個月", B: "3–8 個月", C: "8–12 個月", D: "12–16 個月", E: "18–52 個月", F: "52–96 個月", G: ">96 個月" },
      t: {
        A: ["U-7", "U", "U-2", "U", "U"], B: ["8-11", "U-3", "3-9", "U-3", "U-2"], C: ["11-S/11-15", "U-7", "9-11", "4-7", "U-3"],
        D: ["S", "8-10", "9-12", "7-9", "2-4/2-5"], E: ["S", "8-12", "10-14", "8-11", "4-9"], F: ["S", "10-14/9-14", "14-19", "10-16", "7-12"],
        G: ["S", "13-14", "18-19", "16-19", "12-15"],
      },
    },
    "Simplified-B": {
      order: ["I", "II", "III", "IV"],
      ages: { I: "0–12 個月", II: "12–52 個月", III: "52–96 個月", IV: ">96 個月" },
      t: {
        I: ["U-S/U-15", "U-7", "U-11", "U-7", "U-3"], II: ["S", "8-12", "9-14", "7-11", "2-9"],
        III: ["S", "10-14/9-14", "14-19", "10-16", "7-12"], IV: ["S", "13-14", "18-19", "16-19", "12-15"],
      },
    },
  };
  const LEM_TEETH = ["dp4", "P4", "M1", "M2", "M3"];
  const SYSTEMS = Object.keys(LEMOINE);
  const tokScore = (x) => (x === "U" ? 0 : x === "S" ? 20 : parseInt(x, 10));
  function rangeOf(txt) { const [a, b] = txt.split("-"); return [tokScore(a), tokScore(b ?? a)]; }
  // 預先解析：LEM[sys].r[cls][tooth] = {上顎:[lo,hi], 下顎:[lo,hi]}
  for (const sys of SYSTEMS) {
    const L = LEMOINE[sys]; L.r = {};
    for (const c of L.order) {
      L.r[c] = {};
      L.t[c].forEach((txt, i) => { const [mx, md] = txt.split("/"); L.r[c][LEM_TEETH[i]] = { 上顎: rangeOf(mx), 下顎: rangeOf(md ?? mx) }; });
    }
  }

  // 磨耗寫法 → Lemoine 分數（預設判讀；使用者可在網頁修改）
  const LETTER = { a: 7, b: 8, c: 9, d: 10, e: 11, f: 12, g: 13, h: 14, j: 15, k: 16, l: 17, m: 18, n: 19 };
  const WORDS = [
    [/^(u|unworn|unwear|no ?wear|unworn\.?)$/i, "6", "U：完全萌出、無磨耗"],
    [/^(in ?crypt|crypt|cr|c\?)$/i, "1-3", "齒囊中"],
    [/^(unerupt|unerupted|not erupted)$/i, "0-3", "未萌出（形成中）"],
    [/^(erupting|erupt|er|e\?)$/i, "4-5", "萌出中"],
    [/^(1\/2|½|half|half erupted)$/i, "5", "萌出一半"],
    [/^little ?\/ ?no wear$/i, "6-7", "幾乎無磨耗", true],
    [/^(slight|light|little) wear$/i, "7-8", "輕度磨耗（a–b）", true],
    [/^moderate wear$/i, "10-12", "中度磨耗（d–f）", true],
    [/^heavy wear$/i, "13-16", "重度磨耗（g–k）", true],
    [/^in wear$/i, "7-19", "已磨耗（等級不明）", true],
  ];
  function parseWearOne(s) {
    s = s.trim();
    if (!s) return null;
    for (const [re, expr, note, flag] of WORDS) if (re.test(s)) return { expr, note, flag: !!flag };
    if (/^\d{1,2}$/.test(s) && Number(s) <= 20) return { expr: String(Number(s)), note: "數字視為 Lemoine 分數" };
    if (/^[a-hj-n]$/.test(s)) return { expr: String(LETTER[s]), note: `Grant ${s}` };
    if (/^[a-hj-n]\d$/.test(s)) return { expr: String(LETTER[s[0]]), note: `Grant ${s[0]}（去掉 ${s[1]}）`, flag: true };
    const UP = { U: ["6", "U：未磨耗"], V: ["2", "V：齒囊中可見"], C: ["1-3", "C：齒囊中（也可能是磨耗 c）"], E: ["4-5", "E：萌出中（也可能是磨耗 e）"], H: ["5", "H：萌出一半"] };
    if (UP[s]) return { expr: UP[s][0], note: UP[s][1], flag: s === "C" || s === "E" };
    if (s === "v") return { expr: "2", note: "v：視為 V（齒囊中可見）", flag: true };
    if (/^[A-HJ-N]$/.test(s)) return { expr: String(LETTER[s.toLowerCase()]), note: `大寫，視為 Grant ${s.toLowerCase()}`, flag: true };
    return null;
  }
  /** 回傳 {expr, note, flag}；expr 空字串＝無法判讀 */
  function defaultWearScore(raw) {
    let s = String(raw ?? "").trim();
    if (!s) return { expr: "", note: "" };
    const q = /[?？]$/.test(s); if (q) s = s.replace(/[?？]+$/, "").trim();
    let r = parseWearOne(s);
    if (!r) {
      const m = /^(.+?)\s*(?:[-~–／\/、,，]|或|or)\s*(.+)$/i.exec(s);    // 例：f-g、d-e、cr-v、2或1
      if (m) {
        const a = parseWearOne(m[1]), b = parseWearOne(m[2]);
        if (a && b) {
          const sa = scoresOf(a.expr), sb = scoresOf(b.expr);
          r = { expr: `${Math.min(...sa, ...sb)}-${Math.max(...sa, ...sb)}`, note: a.note === b.note ? `${a.note}（${m[1]}～${m[2]}）` : `${a.note} 至 ${b.note}` };
        }
      }
    }
    if (!r) return { expr: "", note: "無法判讀，請填分數", flag: true };
    if (q) { r.flag = true; r.note += "（原寫法帶問號）"; }
    return r;
  }
  function scoresOf(expr) {
    const out = new Set();
    for (const part of String(expr ?? "").split(/[,，\s]+/).filter(Boolean)) {
      const m = /^(\d+|U|S)(?:\s*-\s*(\d+|U|S))?\+?$/i.exec(part.trim());
      if (!m) continue;
      const a = tokScore(m[1].toUpperCase()), b = m[2] ? tokScore(m[2].toUpperCase()) : a;
      for (let x = Math.min(a, b); x <= Math.max(a, b); x++) out.add(x);
    }
    return [...out];
  }
  function toothClasses(sys, tooth, jaw, scores) {
    const L = LEMOINE[sys];
    return L.order.filter((c) => {
      const r = L.r[c][tooth];
      const rs = jaw === "上顎" ? [r.上顎] : jaw === "下顎" ? [r.下顎] : [r.上顎, r.下顎];
      return scores.some((x) => rs.some(([lo, hi]) => x >= lo && x <= hi));
    });
  }
  /** 一列（一個流水號＋上下顎）判定年齡組：Lemoine et al. 2014 §3.2，各齒可能組別的眾數（唯一）即為年齡組 */
  function lemoineAssign(row, sys, scoreOfRaw) {
    const votes = new Map(), used = [];
    for (const t of LEM_TEETH) {
      const vals = String(row[t] || "").split(/;\s*/).filter(Boolean);
      if (!vals.length) continue;
      const sc = [...new Set(vals.flatMap((v) => scoresOf(scoreOfRaw(v))))];
      if (!sc.length) continue;
      const cls = toothClasses(sys, t, row.上下顎, sc);
      used.push({ t, cls });
      cls.forEach((c) => votes.set(c, (votes.get(c) || 0) + 1));
    }
    if (!used.length) return { cls: null, note: "無可判讀的齒位" };
    const order = LEMOINE[sys].order;
    const max = Math.max(0, ...votes.values());
    if (!max) return { cls: null, note: "各齒分數不在任何年齡組範圍", used };
    const top = order.filter((c) => votes.get(c) === max);
    if (top.length > 1) return { cls: null, note: `可能 ${top.join("/")}`, used };
    return { cls: top[0], note: max < used.length ? "牙齒間不完全一致（取眾數）" : "", used };
  }
  /** 記錄者自己的年齡分級：依 orderText（逗號分隔，由年輕到年老）排列；沒列到的值依字母／數字順序接在後面 */
  function ownSystem(values, orderText = "") {
    const vals = uniq(values.filter(Boolean));
    const given = String(orderText).split(/[,，、\s]+/).map((x) => x.trim()).filter(Boolean);
    const rest = vals.filter((v) => !given.includes(v)).sort((a, b) => a.localeCompare(b, "zh-Hant", { numeric: true }));
    const order = given.concat(rest);
    return { order, ages: Object.fromEntries(order.map((c) => [c, ""])), own: true };
  }
  /** sys：Lemoine 系統名稱，或 ownSystem() 的結果 */
  function lemoineSummary(assigned, sys) {
    const L = typeof sys === "string" ? LEMOINE[sys] : sys;
    const n = assigned.length;
    let cum = 0;
    const rows = L.order.map((c) => {
      const k = assigned.filter((x) => x === c).length;
      cum += k;
      return { 年齡組: c, 年齡估計: L.ages[c], 件數: k, 死亡率: n ? k / n : 0, 存活率: n ? 1 - cum / n : 0 };
    });
    return { rows, n };
  }

  // ---------------------------------------------------------------- 表面痕
  const MARK_ITEMS = ["切割", "燒炙", "啃咬"];
  function normMark(v) {
    let s = String(v ?? "").trim();
    if (["", "-", "—", "nan"].includes(s)) return "";
    s = s.replace(/\s*[\r\n]+\s*/g, "+");
    return s === "v" || s === "V" ? "v" : s;
  }
  /** mapping: {原始(已正規化)寫法: 歸入類別}；歸入為空字串 → 視為無紀錄 */
  /** sp 可以是一個物種，或物種陣列（合併計算） */
  function marks(rows, sp, item, mapping = {}) {
    const want = new Set([].concat(sp));
    const rs = rows.filter((r) => want.has(r._sp));
    const raw = new Map();
    for (const r of rs) {
      const v = normMark(r[item]);
      if (!v) continue;
      const e = raw.get(v) || { 原始寫法: v, 筆數: 0, 數量加總: 0 };
      e.筆數 += 1; e.數量加總 += r._qty; raw.set(v, e);
    }
    const cat = (v) => (v in mapping ? mapping[v] : v);
    const catTot = new Map();
    for (const r of rs) { const v = normMark(r[item]); if (!v) continue; const c = cat(v); if (c) catTot.set(c, (catTot.get(c) || 0) + r._qty); }
    const cols = [...catTot].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const byEl = groupBy(rs, (r) => r._el);
    const t = [...byEl.values()].map((xs) => {
      const row = { 骨骼部位: xs[0]._el, 骨骼區域: xs[0]._region, _ri: xs[0]._regionIdx, _oi: xs[0]._elIdx };
      cols.forEach((c) => (row[c] = 0));
      for (const r of xs) { const v = normMark(r[item]); if (!v) continue; const c = cat(v); if (c) row[c] += r._qty; }
      row.有紀錄合計 = sum(cols, (c) => row[c]);
      row.總數 = sum(xs, (r) => r._qty);
      row.無紀錄 = row.總數 - row.有紀錄合計;
      row.有紀錄百分比 = row.總數 ? row.有紀錄合計 / row.總數 : 0;
      return row;
    });
    t.sort((a, b) => a._ri - b._ri || a._oi - b._oi || a.骨骼部位.localeCompare(b.骨骼部位));
    const tot = { 骨骼部位: "合計" };
    cols.concat(["有紀錄合計", "總數", "無紀錄"]).forEach((c) => (tot[c] = sum(t, (x) => x[c])));
    tot.有紀錄百分比 = tot.總數 ? tot.有紀錄合計 / tot.總數 : 0;
    return { table: t, total: tot, cols, rawValues: [...raw.values()].sort((a, b) => b.數量加總 - a.數量加總) };
  }

  /** 不同物種的表面痕比較。各物種用 marks() 分別計算，所以數字與單一物種的結果相同。
      overall：每個物種一列；parts：每個部位（by="el"）或區域（by="region"）一列，v[物種] = {n: 有紀錄件數, tot: NISP, pct}。
      cat：只看某一類（空白＝全部有紀錄者）；該物種沒有這個部位時 pct 為 null */
  const marksCompare = (rows, sps, item, mapping = {}, by = "el", cat = "") => marksCompareSets(sps.map((sp) => ({ name: sp, rows, sp })), item, mapping, by, cat);
  /** 同上，但每一組可以有自己的紀錄（組別比較）：sets＝[{name: 組名, rows, sp: 物種}]，overall 的「物種」欄為組名 */
  function marksCompareSets(sets, item, mapping = {}, by = "el", cat = "") {
    const sps = sets.map((x) => x.name), per = sets.map((x) => ({ sp: x.name, res: marks(x.rows, x.sp, item, mapping) }));
    const tot = new Map();
    for (const { res } of per) for (const c of res.cols) tot.set(c, (tot.get(c) || 0) + res.total[c]);
    const cols = [...tot].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const overall = per.map(({ sp, res }) => ({ 物種: sp, ...Object.fromEntries(cols.map((c) => [c, res.total[c] || 0])),
      有紀錄合計: res.total.有紀錄合計, 無紀錄: res.total.無紀錄, 總數: res.total.總數, 有紀錄百分比: res.total.有紀錄百分比 }));
    const parts = new Map();
    for (const { sp, res } of per) for (const x of res.table) {
      const k = by === "region" ? x.骨骼區域 : x.骨骼部位;
      if (!parts.has(k)) parts.set(k, { 名稱: k, 骨骼區域: x.骨骼區域, _ri: x._ri, _oi: by === "region" ? 0 : x._oi, v: Object.fromEntries(sps.map((s) => [s, { n: 0, tot: 0, pct: null }])) });
      const c = parts.get(k).v[sp];
      c.n += cat ? x[cat] || 0 : x.有紀錄合計; c.tot += x.總數; c.pct = c.tot ? c.n / c.tot : null;
    }
    return { cols, overall, parts: [...parts.values()].sort((a, b) => a._ri - b._ri || a._oi - b._oi || String(a.名稱).localeCompare(String(b.名稱))) };
  }

  // ---------------------------------------------------------------- 臼齒測量
  const MOLAR_ITEMS = { M1: ["GL", "WA", "WP", "B"], M2: ["GL", "WA", "WP", "B"], M3: ["GL", "WA", "WM", "WP", "B"] };
  const ALL_MI = ["GL", "WA", "WM", "WP", "B"];
  const WIDTHS = ["WA", "WM", "WP"];
  const B_MARK = /[(（]\s*B\s*[)）]\s*$|^\s*B\s*[:：\/=]?\s*\d/i;   // 例：WA 欄寫「8.03(B)」「B: 15.03」＝這是 B，不是 WA

  // 換算 B 時比較的寬度：M1、M2 比 WA 與 WP；M3 的 WP 一定最小，只比 WA 與 WM
  const B_FROM = { M1: ["WA", "WP"], M2: ["WA", "WP"], M3: ["WA", "WM"] };
  /** 最大寬 B：有原始 B 用原始 B；否則取 B_FROM 中較大者。可比較的寬度只有一個時來源加 * */
  function deriveB(rec) {
    if (rec.B !== null && rec.B !== undefined) { rec.B來源 = "B"; return; }
    const have = (B_FROM[rec.齒位] || WIDTHS).filter((it) => rec[it] !== null && rec[it] !== undefined && !isNaN(rec[it]));
    if (!have.length) { rec.B = null; rec.B來源 = ""; return; }
    let best = have[0];
    for (const it of have) if (rec[it] > rec[best]) best = it;
    rec.B = rec[best];
    rec.B來源 = best + (have.length === 1 ? "*" : "");
  }
  /** 使用 B 繪圖時的說明文字 */
  function bNotes(recs) {
    const d = recs.filter((r) => r.B !== null && r.B !== undefined);
    const conv = d.filter((r) => r.B來源 && r.B來源 !== "B");
    const orig = d.length - conv.length;
    const notes = [];
    const m3 = conv.filter((r) => r.齒位 === "M3");
    if (conv.length > m3.length) notes.push("最大寬測量值(B)取自前端最大寬(WA)與後端最大寬(WP)中較大的測量值。");
    if (m3.length) notes.push(`${conv.length > m3.length ? "M3 的" : ""}最大寬測量值(B)取自前端最大寬(WA)與中段最大寬(WM)中較大的測量值。`);
    const wm = m3.filter((r) => r.B來源 === "WM");
    if (wm.length) notes.push(`其中 ${wm.length} 件 M3 的中段最大寬(WM)大於 WA，B 取自 WM。`);
    const one = conv.filter((r) => r.B來源.endsWith("*"));
    if (one.length) notes.push(`${one.length} 件只有一個可比較的寬度測量值（表中標 *），B 即為該值。`);
    if (conv.length && orig) notes.push(`另有 ${orig} 件為原始記錄的 B 值。`);
    return notes;
  }
  function cleanVal(v) {
    const s = String(v ?? "").trim();
    if (["", "-", "—", "x", "X", "NA", "na"].includes(s)) return [null, ""];
    if (isNum(s)) return [Number(s), ""];
    const m = /(\d+(?:\.\d+)?)/.exec(s);
    if (m && !/crad|unworn|^[a-z]$/i.test(s)) return [Number(m[1]), `原值「${s}」`];
    return [null, `非數值「${s}」略過`];
  }

  function molars(rows, cfg, sp, longs) {
    const wide = rows.filter((r) => r._sp === sp);
    const recs = [];
    for (const suf of ["", ".1"]) {
      const pc = "齒位" + suf;
      for (const r of wide) {
        if (!(pc in r) || r[pc] === "") continue;
        const rec = { 流水號: r.流水號, 骨骼: r.骨骼, 上下顎: jawOfRow(cfg, r, r[pc]), 側別: normalizeSide(r.側),
          齒位: splitPos(r[pc]).pos, 磨耗: stageOf(r, suf), 來源: "原表齒位欄", 檢查: [],
          坑號: r.坑號 || "", 層位: r.層位 || "", 文化層: r.文化層 || "", 原表列號: r._列號 };
        for (const it of ALL_MI) {
          let [v, note] = cleanVal(r[it + suf]);
          if (v !== null && it !== "B" && B_MARK.test(String(r[it + suf]))) {
            if (rec.B === null || rec.B === undefined) rec.B = v;
            rec.檢查.push(`${it} 欄「${String(r[it + suf]).trim()}」標註為 B，視為原始 B`);
            v = null; note = "";
          }
          if (it === "B" && v === null && rec.B !== undefined && rec.B !== null) { v = rec.B; }
          rec[it] = v;
          if (note) {
            if (it === "WM" && !rec.磨耗 && note.startsWith("非數值")) {
              rec.磨耗 = String(r[it + suf]).trim(); note = `WM 欄「${rec.磨耗}」視為磨耗`;
            }
            rec.檢查.push(`${it}：${note}`);
          }
        }
        recs.push(rec);
      }
    }
    const have = new Map(recs.map((r) => [r.流水號 + "|" + r.齒位, r]));
    const other = [];
    const ctx = new Map(); for (const r of rows) if (!ctx.has(r.流水號)) ctx.set(r.流水號, r);
    for (const bone of ["tooth", "mandible", "maxilla", "cranium"]) {   // cranium（上顎牙）只用於測量，不用於年齡
      const t = longs[bone];
      if (!t || !t.length) continue;
      const rs = t.filter((r) => r.測量項目);
      for (const [, d] of groupBy(rs, (r) => [r.流水號, r.齒位 || "", r.上下顎 || "", r.側別 || ""].join("\u0001"))) {
        const r0 = d[0];
        const pos = normPos(r0.齒位 || "");
        const meas = {}; d.forEach((x) => (meas[String(x.測量項目).toUpperCase()] = Number(x.測量值)));
        const std = Object.fromEntries(Object.entries(meas).filter(([k]) => ALL_MI.includes(k)));
        const oth = Object.entries(meas).filter(([k]) => !ALL_MI.includes(k));
        const c = ctx.get(r0.流水號) || {};
        const base = { 流水號: r0.流水號, 骨骼: bone, 上下顎: { upper: "上顎", lower: "下顎" }[String(r0.上下顎 || "").toLowerCase()] || jawFrom(cfg, "", bone),
          側別: r0.側別 || "", 齒位: pos, 磨耗: uniq(d.map((x) => x.磨耗 || "").filter(Boolean)).join("; "), 來源: `長表_${bone}`,
          坑號: c.坑號 || "", 層位: c.層位 || "", 文化層: c.文化層 || "", 原表列號: c._列號 ?? "" };
        if (oth.length && (pos in MOLAR_ITEMS || pos === "" || pos.includes("/") || pos.includes("?")))
          other.push({ ...base, 測量: oth.map(([k, v]) => `${k}=${v}`).join("、") });
        if (!Object.keys(std).length) continue;
        let k = r0.流水號 + "|" + pos;
        // 同一標本左右兩側（或上下顎）都有同一齒位：是不同的牙，分開記錄
        const d0 = have.get(k), diff = (a, b) => a && b && a !== b;
        if (d0 && d0.來源.startsWith("長表") && (diff(d0.側別, base.側別) || diff(d0.上下顎, base.上下顎))) k += `|${base.上下顎}${base.側別}`;
        if (have.has(k)) {
          const ex = have.get(k); const filled = [];
          for (const [it, v] of Object.entries(std)) {
            if (isNaN(v)) continue;
            if (ex[it] === null || ex[it] === undefined) { ex[it] = v; filled.push(`${it}=${v}`); }
            else if (Math.abs(ex[it] - v) > 0.005) ex.檢查.push(`長表數值不同：${it} 原表=${ex[it]}、長表=${v}`);
          }
          if (filled.length) { ex.檢查.push("由長表補入：" + filled.join("、")); ex.來源 = "原表齒位欄＋長表"; }
          continue;
        }
        const rec = { ...base, _key: k, 檢查: [] };
        ALL_MI.forEach((it) => (rec[it] = it in std && !isNaN(std[it]) ? std[it] : null));
        recs.push(rec); have.set(k, rec);
      }
    }
    recs.forEach(deriveB);
    // 疑似離群
    for (const pos of Object.keys(MOLAR_ITEMS)) for (const jaw of ["下顎", "上顎"]) for (const it of ALL_MI) {
      const g = recs.filter((r) => r.齒位 === pos && r.上下顎 === jaw && r[it] !== null && r[it] !== undefined);
      if (g.length < 5) continue;
      const v = g.map((r) => r[it]).sort((a, b) => a - b);
      const med = v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
      for (const r of g) { const ratio = r[it] / med; if (ratio < 0.75 || ratio > 1.25) { r.檢查.push(`${it} 疑似離群（中位數 ${med.toFixed(2)} 的 ${ratio.toFixed(2)} 倍）`); r._outlier = true; } }
    }
    recs.forEach((r) => (r.檢查 = r.檢查.join("；")));
    const jo = { 下顎: 0, 上顎: 1, "": 2 };
    recs.sort((a, b) => jo[a.上下顎] - jo[b.上下顎] || String(a.流水號).localeCompare(String(b.流水號)));
    return { records: recs, other };
  }

  function describe(vals) {
    const v = vals.filter((x) => x !== null && x !== undefined && !isNaN(x));
    if (!v.length) return null;
    const n = v.length, mean = sum(v) / n;
    const sd = n > 1 ? Math.sqrt(sum(v, (x) => (x - mean) ** 2) / (n - 1)) : null;
    return { n, 平均: mean, 標準差: sd, 最小: Math.min(...v), 最大: Math.max(...v) };
  }

  return {
    parseCSV, fromMatrix, taxOf, FIELDS, TAXON_LEVELS, detectFields, applyFields, isKnownElement, lookupElement, toCSV, groupBy, sum, uniq, qtyOf, makeConfig, normalizeElement, elementInfo, normalizeSide, zonesOf,
    defaultSpeciesGroups, groupsFromCSV, groupsToCSV, resolveSpecies, lookupTaxon, fillTaxa, prepare, filterLongs, speciesNotes, fauna, mni, mniDefault, chromatic,
    elements, sex, age, marks, marksCompare, marksCompareSets, molars, describe, normPos, normMark, wearRank, jawOfValue, splitPos, deriveB, bNotes,
    LEMOINE, SYSTEMS, defaultWearScore, scoresOf, toothClasses, lemoineAssign, lemoineSummary, ownSystem,
    MAIN_TEETH, MARK_ITEMS, MOLAR_ITEMS, ALL_MI, SEX_ROWS, SEX_ZH, elementZh, boneZh, craniumNote, REGION_ORDER, NON_TAXON, RANKS, DEFAULT_ELEMENTS, DEFAULT_ALIASES, DEFAULT_TAXA,
  };
})();
if (typeof module !== "undefined") module.exports = Core;
