# 前端依頁面拆分載入

- 日期：2026-12-15
- 狀態：完成
- 來源：自主開發 #287

## 目標
入口 JS 已到 242.8／250 kB（gzip），再加功能就會超過預算。改成依頁面拆分載入，拉開餘裕，同時不讓設計師首頁與案件頁變慢。

## 範圍
- 包含：`App.tsx` 除了首頁（案件列表）、案件頁、登入頁以外，其他頁面（分享頁與各種分享畫面、收支、月報、現金流、項目庫、LINE 對話、工作室、丈量、結算、報價、變更單、施工日誌、工班、排程、搜尋、詢問單等）改用 `React.lazy`；整個路由外包一層 `Suspense`，載入中顯示與登入檢查相同的「載入中…」。
- 包含：設計師登入確認後，在瀏覽器閒置時預先載入其他設計師頁面，在工地切頁不用等，網路斷掉時已載入的頁面照樣能開。
- 包含：新版部署後舊頁面檔案不見（伺服器回 `index.html`，模組載入失敗）時自動重新整理一次；30 秒內不再重新整理，改顯示既有的「畫面出了點問題」錯誤畫面；離線時不重新整理。
- 不包含：Service Worker（專案沒有）、改後端靜態檔案行為。

## 假設（重大決策）
- 首頁與案件頁留在入口：設計師最常開，不要多一次往返。業主連結因此仍會下載入口的設計師程式碼，但總量從約 243 kB 降到約 197 kB（入口 165 + 分享頁 32）。
- `npm run size` 意義不變：只計算 `dist/index.html` 引用的 JS／CSS（入口與其 modulepreload），另外列出延遲載入的 chunk 數與最大的 5 個，不列入預算。

## 技術設計
- `lib/lazyPage.ts`：`lazyPage(importer)` 回傳 lazy 元件並附 `preload()`（失敗靜默）；`loadPage` 在 import 失敗時呼叫 `reloadOnceAfterChunkError`（`sessionStorage` 的 `chunk-reload-at` 記時間）；`whenIdle` 用 `requestIdleCallback`，沒有時退回 2 秒計時。
- `RequireLogin` 新增選填 `onSignedIn`，確認登入後於閒置時呼叫；`App` 傳入預先載入設計師頁面的函式。

## 驗證方式
- 入口 JS：242.79 → 165.04 kB gzip；最大 lazy chunk：SharePage 32.3 kB、WithdrawSent 7.8 kB、ReceivablesPage 5.9 kB。
- `lazyPage.test.tsx`（舊檔不見重新整理一次、30 秒內不重複、過了再允許、離線不重新整理、仍失敗顯示錯誤畫面、預先載入失敗不重新整理）、`RequireLogin.test.tsx`（登入後才預先載入）、`App.test.tsx`（分享連結經延遲載入開啟、不檢查登入）、E2E `stale-chunk.spec.ts`（頁面檔回 HTML 時重新整理一次後開啟）；既有 E2E 全過。
