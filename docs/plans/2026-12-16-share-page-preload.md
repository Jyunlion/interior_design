# 業主分享連結預載分享頁程式檔

分享畫面後來依連結種類拆檔，只預載該種畫面，見 [money-page-reads](2026-12-23-money-page-reads.md)。

- 日期：2026-12-16
- 狀態：完成
- 來源：自主開發 #292

## 目標
#287 拆分頁面後，業主打開 `/s/` 連結要先下載入口 JS、執行完才下載分享頁 chunk（約 32 kB）與其共用 chunk，多一次往返；2026-12-10 評估過延遲載入的分享頁在 4G 變慢。另外伺服器對不存在的 `/assets/*` 回 `index.html`，舊頁面檔不見時瀏覽器拿到 HTML 才失敗。

## 範圍
- 包含：Go 靜態檔處理在 `/s/...` 回 `index.html` 時，於 `</head>` 前加上分享頁 chunk 與其靜態相依 chunk 的 `<link rel="modulepreload">`（若有 CSS 則加 stylesheet）；chunk 名稱從 Vite manifest（`build.manifest: true`，`dist/.vite/manifest.json`）讀取，不寫死 hash。
- 包含：不存在的 `assets/` 檔回 404（`Cache-Control: no-cache`），其他路徑照舊回 `index.html`。
- 包含：前端在 `/s/` 路徑先等分享頁模組載入（已預載，只差編譯）再 render，`lazyPage` 已載入的模組同步回傳，不再閃過 Suspense 載入畫面。
- 不包含：設計師頁面、API 資料預先抓取、Service Worker。

## 設計方向
- 不適用（無介面變更）。

## 假設（重大決策）
- 分享頁來源固定為 `src/pages/SharePage.tsx`（Go 常數 `sharePageSource`，測試確認檔案存在）；manifest 缺少或壞掉時照舊回原本的 `index.html`，不影響開啟。
- 量測發現只加 modulepreload 幾乎沒變快：React 的 Suspense 在顯示載入畫面後會延後約 300 ms 才換成內容。因此前端在 `/s/` 先等分享頁模組再 render，並讓 `lazyPage` 對已載入模組同步回傳。
- 預載後的 HTML（插入 [LINE 預覽標籤](2026-12-22-line-link-preview.md) 之前）依 `index.html` 修改時間與大小快取，新版部署換檔後自動重算；`index.html` 仍為 `no-cache`。

## 技術設計
- `backend/internal/httpapi/share_preload.go`：讀 manifest，從分享頁 key 遞迴收集 `imports`（略過 `isEntry` 的入口），產生 link 插入 `</head>` 前。
- `static.go`：`resolve` 對 `assets/` 下找不到的檔不再退回 `index.html`；`/s/` 路徑改走預載版本。
- `frontend/src/sharePage.ts`：分享頁 lazy 元件與 `isSharePath`；`main.tsx` 在分享路徑 `SharePage.preload().then(render)`；預載失敗時照常 render，`lazyPage` 的重新整理一次機制接手。

## 驗證方式
- Go：`share_preload_test.go`（分享連結預載正確 chunk、不含入口與其他頁面、gzip 與 no-cache、設計師路徑不變、新版部署後更新、manifest 缺少或壞掉時回原 HTML、`SharePage.tsx` 存在）、`spa_test.go`（缺少的 `assets/` 回 404）。
- 前端：`lazyPage.test.tsx`（預載後直接顯示、不出現載入畫面、只 import 一次）、`sharePage.test.ts`。
- E2E：`share-preload.spec.ts`（真實建置的 HTML 有預載且每個檔都存在、設計師頁沒有、缺檔 404）；`stale-chunk.spec.ts` 改由真伺服器回 404，並新增分享頁 chunk 不見時重新整理一次後報價單打開。
- 量測（Playwright，模擬 4G：延遲 150 ms、下載 9 Mbps，7 次取中位數，報價單分享連結到看見品項）：
  - 之前：HTML → 入口 JS → 分享頁＋7 個共用 chunk → `/api/share`，4 段往返，1433 ms。
  - 只靠前端等模組（無 manifest 時）：1348 ms。
  - 之後：HTML → 入口與分享頁 chunk 平行 → `/api/share`，3 段往返，878 ms（約快 39%）。請求數都是 13 個。
