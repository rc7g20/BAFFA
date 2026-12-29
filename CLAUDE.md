# 獸骨資料分析工具：開發說明（給 Claude Code）

這份說明交接自 claude.ai 上的長對話（2026-10-27 起，專案「獸骨資料整理」）。開始修改前請先讀完。

## 這是什麼

- 動物考古獸骨清單的基礎分析工具，做成單一檔案的網頁應用程式（`index.html`，又稱 BAFFA），可離線使用，也可安裝成 PWA（電腦與平板）。
- 使用者是動物考古研究者（台灣遺址，十三行、石橋等）。介面與說明一律用**繁體中文**，不可出現簡體字。
- 部署：GitHub Pages，帳號 `rc7g20`，repo 為 `BAFFA`，網址 `https://rc7g20.github.io/BAFFA/`（另一個工具 Fauna_REC 在 `https://rc7g20.github.io/Fauna_REC/`）。
- **這個資料夾目前不是 git clone**：使用者是用 GitHub 網頁手動上傳檔案。若要改用 git，先問使用者 repo 名稱，再 clone 到別處或在此 `git init` 後連結遠端；不要自行 push。
- 頁面加了 `noindex` 等 meta 標記，避免被搜尋引擎收錄（`robots.txt` 在專案子路徑下其實無效，只是備用）。不要拿掉這些標記。

## 檔案與建置

```
GitHub版/
├─ index.html            ← 建置產物，不要直接改
├─ sw.js                 ← 離線快取（CACHE 版本字串）
├─ manifest.webmanifest, icons/, robots.txt, .nojekyll
├─ config/               ← 預設對照表範本（骨骼分類.csv、物種別名.csv、物種分類.csv）
└─ src/
   ├─ template.html      ← 頁面骨架與全部 CSS；含 <script>/*XLSX*/</script> 等佔位
   ├─ xlsx.js            ← xlsx 讀取（DecompressionStream，無外部函式庫；取自使用者的「獸骨測量值解析工具.html」）
   ├─ core.js            ← 計算核心（純函式，不碰 DOM；node 可 require）
   ├─ charts.js          ← 自製 SVG 圖表與 PNG／SVG 匯出
   ├─ ui.js              ← 介面、檔案讀寫、設定、各分頁
   └─ build.py           ← 把 src 組成 index.html
```

- 建置：`python src/build.py`（產生根目錄 `index.html`）。
- **每次發布前**：同時調高 `src/ui.js` 的 `APP_VERSION` 與 `sw.js` 的 `CACHE`（目前 1.3.1），否則已安裝的裝置拿不到新版。
- `E:\Briefcase\獸骨資料整理\獸骨資料分析工具.html` 是本機副本；改完建置後也複製一份過去。
- `E:\Briefcase\獸骨資料整理\程式\網頁工具\` 是**較舊**的原始碼副本（停在 1.2.0），以本資料夾的 `src/` 為準。
- `程式\zooarch\*.py`（Python 版）使用者已決定不再同步維護。

### 不可違反的限制

- 不使用任何外部函式庫或 CDN，必須單一檔案、離線可用。
- 資料只在瀏覽器中處理，不上傳。
- 要能在 Chrome／Edge（資料夾讀寫）、Safari／iPad、Android 平板、Firefox（選檔模式）運作；觸控裝置的按鈕要夠大（`@media (pointer:coarse)`）。

## 架構

- **Core**（core.js）：`parseCSV` → `fromMatrix`（重複欄名比照 pandas：第二個「齒位」變「齒位.1」）→ `detectFields`／`applyFields`（欄名同義詞表 `FIELDS`）→ `makeConfig`（骨骼分類、物種別名、側別對照）→ `defaultSpeciesGroups`（物種合併群組）→ `prepare`（每列加上 `_qty`、`_sp`、`_el`、`_region`、`_side` 等）→ 各分析函式：`fauna`、`mni`（含 `chromatic` 圖著色）、`elements`、`sex`、`age`＋`lemoineAssign`／`lemoineSummary`／`ownSystem`、`marks`、`molars`（含 `deriveB`、`bNotes`）。
- **Charts**（charts.js）：`render(spec, style)` 產生 SVG。圖型有 bar、hbar、line、scatter、hist。支援第一級分組（`spec.catGroups`）、依系列／分組／類別上色（`colorBy`）、非顏色填滿圖樣（`patterns`）、點形狀、虛線、`yFixed`、圖下註記等。匯出用 `toPNG`，會寫入 pHYs DPI；也可匯出 SVG。
- **UI**（ui.js）：
  - 全域狀態 `S`：`rows`、`view`（套用左側篩選後的資料）、`cfg`、`groups`、`settings`。
  - 每個分頁一個 `RENDER.<tab>`：fauna、mni、elements、sex、age、marks、molars、help。
  - `chartCard(key, specFn, opts)` 是圖表加樣式面板；`makeTable(cols, rows, opts)` 是表格加「複製」與「匯出 CSV」。
  - 檔案系統介面：`DirFS`（showDirectoryPicker，可寫）、`ListFS`（webkitdirectory 或直接選檔，唯讀）、`MemFS`（測試用）。
  - 唯讀或平板模式下，設定存在 localStorage（鍵名前綴 `za:`）。
  - 左側「資料篩選」可收合，狀態存在 `za:sideCollapsed`。

## 使用者定下的分析規則（改動前先和使用者確認）

- **NISP**：「數量」欄加總，非數字以 1 計並記入處理紀錄。物種名稱大小寫不同的自動合併。物種相可選計算欄位（綱／目／科／屬／種／辨識結果／物種，預設物種）與範圍（例如 綱＝鳥綱）。「表格加列」的上層分類只是說明欄，不重複計數。有重量欄時另列重量與重量百分比。
- **分類往回填**（`fillTaxa`、`DEFAULT_TAXA`；2026-12-28 使用者定）：清單只有物種欄時，由最細的「辨識結果」往回填上層，上層一定要填（野豬屬 → 豬科、偶蹄目、哺乳綱）；只有比辨識結果更細的階層才是「不明」（鹿科 → 屬、種不明）。欄名用「辨識結果」，不用「辨識單元」（讀取時仍認得）。清單已有的分類以清單為準，只補空白或「不明」。fish 都是硬骨魚（條鰭魚綱）；體型分級為哺乳綱，除非名稱註明綱別；小鹿 → 辨識結果「小型鹿」，只到鹿科；cervus 只到鹿科；muntjac、lupus 到種。分析仍以「物種」欄（清單寫法）計算，往回填不改變 NISP 與 MNI。
- **篩選**：左側「資料篩選」必須套用到所有分析。各分頁用 `S.view`；長表是整個遺址的資料，要先經過 `Core.filterLongs(longs, S.view, S.rows)` 才能傳給 `age`、`molars`（依流水號對應，流水號重複時再比物種、發掘區、坑號、層位等欄）。新增會讀長表的分析時也要這樣做。物種相頁的「範圍」只影響該頁。
- **側別 MNI**：只計 L／R 的成對骨骼，每筆紀錄算 1 件，不用數量加總，取同側同部位件數最大值。MC／MT 只對反芻類計算。頭骨、牙齒、肋骨、脊椎、指／趾骨、未分類的腕骨與跗骨、鹿角等排除。牙齒和肋骨、脊椎一樣不列入 MNI：一顆牙一列的清單（有上下顎欄，且同一流水號分成多列、各記一個齒位），骨骼欄寫 Mand／Cran 也視為牙齒（`_tooth`）；顎骨標本一列記多個齒位者仍是顎骨，照常計算。每個物種可在 MNI 頁另外勾選採計部位。體型分級與 UN 不算 MNI；沒有可判側別骨骼的物種以出現計 1。
- **區位 MNI**：同側同部位的標本，區位 1–8 有任一重疊即為不同骨，以重疊圖的著色數求最少骨數（MNE）。無區位紀錄的標本不增加 MNE；整個部位都沒有區位紀錄時記為 1。
- **骨骼部位**：區域依序為顱部（含牙齒、鹿角）→ 軀幹（含盆骨、尾椎）→ 近端多肉骨骼 → 遠端少肉骨骼 → 其他。預設不分側別、同區域同色；左右對照只看 L／R、同側同色。排除的部位不列入合計與百分比。
- **性別**（主要用於豬）：只自動採計犬齒判定（canine、tusk、犬齒、C）。有 ?／prob／可能 等字時記為 male?／female?。有 `sex` 欄時優先使用。每筆可手動修改。
- **年齡**：
  - 磨耗寫法先轉成 Lemoine 分數（可編輯對照）：0 未萌出、1–3 齒囊中、4 萌出、5 萌出一半、6 完全萌出無磨耗、7–19 = Grant a–n（無 i）。
  - 依 Lemoine et al. (2014) Table 3 判定 Specific／Simplified-A／Simplified-B，**使用者最常用 Simplified-B（預設）**。每列各齒可能組別的眾數唯一時才判定。只用 dP4、P4、M1、M2、M3，「M1/M2」這類不確定齒位不列入。
  - 存活曲線：「出生」100% → 0%，存活率＝100% 減去累計死亡率。可依文化層等欄分組比較，分組可合併、隱藏。
  - 清單有「年齡分級」欄時，可改用記錄者自己的分級。
- **表面痕**：空白與「-」為無紀錄，v／V 合併。寫法可歸類（燒炙特別需要）。
- **臼齒（豬）**：M1／M2 用 GL、WA、WP，M3 用 GL、WA、WM、WP。主要來源是原表兩組「齒位、GL、WA、WP、WM、stage」欄，長表只補缺。偏離中位數 25% 以上標為疑似離群，可逐顆排除。WA＝前端最大寬、WP＝後端最大寬、WM＝中段最大寬（只有 M3）；現行記錄用這三項，早期資料可能只有 B。B（最大寬）＝原始 B（B 欄、長表的 B，或寬度欄標註為 B，例如「8.03(B)」「B: 15.03」），否則 M1／M2 取 WA、WP 中較大者，M3 只比 WA 與 WM（`B_FROM`；只有 WP 時不換算），並標示來源，例如 13.03 (WP)；可比較的寬度只有一個時加 *，例如 12.94 (WA*)；以 B 繪圖時圖下自動加註。M3 的 WP 一定最小、WA 絕大多數大於 WM，出現 WM>WA 時另加說明。
  - 上顎牙的 cranium 長表**只用於測量，不用於年齡**（使用者定）。長表中同一標本左右兩側都有同一齒位時，視為不同的牙分開記錄（`_key`）。
- **尚未做**：豬隻體型（VSI、LSI），使用者說之後再定規則。

## 設定檔

- 每個遺址的 `分析結果/`：
  - `欄位對照.csv`
  - `物種對照表.csv`
  - `MNI部位設定.csv`
  - `表面痕歸類.csv`
  - `磨耗對照.csv`
  - `網頁工具設定.json`（篩選、性別修改、臼齒排除、圖表樣式、各分頁 UI 狀態、其他分類層級的群組）
  - 圖表與表格存在 `分析結果/圖表/`、`分析結果/表格/`。
- 所有遺址共用的 `程式/設定/`：`骨骼分類.csv`（標準名稱、別名、骨骼區域、部位順序、側別MNI = Y／N／反芻類）、`物種別名.csv`、`物種分類.csv`（辨識結果、原始寫法、綱、目、科、屬、種；內容優先於程式內建的 `DEFAULT_TAXA`，兩者與 `config/` 的副本要一起更新）、`側別對照.csv`。認不得的骨骼與側別寫法，在載入時跳出對話框處理，結果寫回這裡。

## 測試方式

- Core 可在 node 測：`const C = require('./src/core.js')`。
- 介面用 Playwright（Chromium）：開 `index.html` 後，以 `window.ZA.MemFS({路徑: 文字或 Blob}, "獸骨資料整理")` 搭配 `ZA.openRoot`、`ZA.loadSite(site, file, sheet)` 載入。設 `ZA.S.skipUnknownDlg = true` 可略過未知名稱對話框。
- 平板模式可用 `set_input_files('#pickFiles', [...])` 測。
- 測試資料：
  - `E:\Briefcase\獸骨資料整理\石橋\ShiQiao_ALL.csv`（有 `ShiQiao_ALL_測量長表_20261027/` 長表）
  - `E:\Briefcase\獸骨資料整理\十三行\十三行總紀錄_獸+魚_ABCDEFH區_20261028_揚-終版.xlsx`（31,530 筆，工作表1；欄名為 Qty、sex，另有綱目科屬與重量；有同名的 `_測量長表_20261030/` 長表）
  - `E:\Briefcase\獸骨資料整理\水堀頭\水堀頭牙齒體型與年齡-豬顎骨.xlsx`（97 筆，工作表「豬顎骨」；一顆牙一列的牙齒專用清單，有「上/下」與「年齡級別」欄）
- 參考值（石橋，未調整設定；2026-12-28 以 1.2.0 重新核對，結果相符）：全部物種 MNI 合計：側別 162、區位 81；Sus 側別 MNI 62，排除 mandible 後為 29；Lemoine 論文例 M1=18、M2=16、M3=11 → Specific 第 9 組。
- `石橋/分析結果/ShiQiao_ALL_01～08_*.xlsx` 是 2026-10-27 的 Python 版輸出，可當獨立基準逐格比對。1.2.0 只有臼齒不同，都來自後來加入的 B（最大寬）換算：多出 B 的離群標記，以及只有 B 值的 M3（A00396）。

## 已知問題與待辦

- `物種別名.csv` 的 cervus 中文名維持「梅花鹿」（使用者 2026-12-29 決定），但要提醒使用者 cervus 可能是指 cervidae、只到鹿科：提醒文字在 core.js 的 `SPECIES_NOTES`，由 `nameNotes` 顯示在各分頁上方（以清單原始寫法判斷）。
- `物種別名.csv` 的「反芻類」只影響 MC／MT 是否計入 MNI。「鹿科」「臺灣水鹿」「牛科」「台灣野山羊」沒有標，使用者表示無妨，維持現狀。
- 使用者的「獸骨測量值解析工具.html」以欄名當 key，原始清單有同名欄（兩組齒位…stage）時，寬表會被第二組覆蓋；它也不讀這些結構化欄位，並漏抓部分磨耗寫法（年齡頁的「可能遺漏」會列出）。本工具一律從原始清單讀列來避開這個問題。
- 磨耗寫法很雜（u／U、no wear、C／c 等大小寫歧義），預設判讀可能需要使用者確認（對照表中以橘色標示）。

## 與使用者合作

- 使用者通常想先討論再決定是否動手，不要一開口就大改。
- 回覆與介面文字用繁體中文；英文拼字用英式拼法。
- 規則有疑義（尤其分析方法）先問，不要自行假設。
